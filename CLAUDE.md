# 年菜訂購單（臨時案子）交接說明

歡喜心集 2027 年菜線上訂購單。取代 Google Form：客戶下單 → 存資料庫 → 曉韻在後台查訂單與報表。**不線上收款**，後續由人工處理。

## 硬性規則
- 2026-12-14 起，本案資料庫搬到 ERP 的 Supabase 專案 **Dutton Digitalization Project**（ref: seqdgyytiuhnzrfkxxyy，區域 ap-northeast-2）的獨立 schema `nianchai`（原本在 happy-lamrim）。**只能動 `nianchai` schema，不得碰 ERP 的 `public` 或其他 schema**；`nianchai` 不開放給 PostgREST API，網站只透過資料庫角色 `nianchai_app`（`DATABASE_URL`，密碼由 Brandon 自己在 Supabase 設定並填入 Vercel）連線。
- 資料庫 schema 若有修改，必須同步更新 ER Diagram + Data Dictionary，兩份都要改：本 repo 的 `docs/er-and-data-dictionary.md`，以及 Claude 專案文件 `claude/nianchai-er-and-data-dictionary.md`。
- 專案結束時：先在後台匯出 Excel 存檔 → `DROP SCHEMA nianchai CASCADE; DROP ROLE nianchai_app;` → 刪除 Vercel 專案。

## 架構
- 部署：Vercel（無框架）。`public/` 為靜態頁，`api/` 為 serverless functions，`vercel.json` 設 outputDirectory=public。
- 函式區域固定在首爾 `icn1`（`vercel.json` 的 `regions`），與資料庫同區；`lib/db.js` 同時試 pooler 的 aws-0／aws-1 兩台主機，用先連上的（ERP 專案實際是 aws-0）。
- **Vercel Hobby 方案每次部署最多 12 個函式**：所以後台 API 集中在 `api/a/[action].js`、出貨 API 集中在 `api/s/[action].js`，實際處理程式在 `lib/handlers/admin|ship/*.js`；`vercel.json` 把 `/api/admin/:action`、`/api/ship/:action` rewrite 過去，對外網址不變。新增 API 時請加進路由表，不要在 `api/` 下新增檔案。目前共 4 個函式（`npm test` 會檢查 ≤ 12）。
- 瀏覽器不直接連 Supabase。所有讀寫經 `api/*`，以專用角色 `nianchai_app`（只能 SELECT distributors、SELECT/INSERT orders 與 order_items）連線。
- 環境變數（只放 Vercel，不進 git）：`DATABASE_URL`（nianchai_app 的連線字串，走 pooler）、`ADMIN_PASSWORD`（≥8 字元，曉韻後台密碼）、`SHIP_PASSWORD`（≥8 字元，出貨人員共用密碼）、`SESSION_SECRET`（≥32 字元）。
- 價目表：前台 `public/index.html` 內的 SETS/PICKS/ALL 是來源；`npm run catalog` 產生 `lib/catalog.json`，伺服器以它重算金額，不採信前端價格。**改價格/商品後必須重跑 `npm run catalog`。**
- 經銷商：網址 `?d=d01`～`d15`；無效或停用的代碼歸「直接下單」（distributor_id 為空）。新增經銷商＝在 `nianchai.distributors` 新增一筆（代碼格式 `d` + 2~3 位數字）。經銷商實際名稱由曉韻在後台「經銷商名稱」區塊填寫（`distributors.name`），只在後台與 Excel 顯示，訂購頁不顯示。
- 運費：宅配與 7-11 冷凍交貨便，單筆 ≤1800 收 225，>1800 免運；自取免運（`lib/order.js` 的 `shippingFee`，前台 `calc()` 同步）。
- 後台 `/admin.html`：單一共用密碼登入（HttpOnly cookie，12 小時）。分三個分頁（網址 #orders / #report / #dist）：
  - 訂單：篩選（經銷商／已刪除、完成狀態：全部／未完成／已完成）、搜尋、訂單列表（含狀態欄）與明細、標示已完成／改回未完成、刪除／復原、匯出 Excel（依目前篩選，含完成時間欄）。
  - 報表：總覽數字、各經銷商統計、商品彙總（有自己的經銷商篩選，與訂單頁互不影響）、匯出 Excel。
  - 設定（原「經銷商設定」）：可選到貨日期區間；預設說明；每家一列（名稱、專屬網址＋複製、說明文字使用預設／自訂＋編輯）。
  - Excel 匯出共 5 個工作表（訂單、商品明細、商品彙總、經銷商統計、各日期統計）。
- 後台登入防暴力猜測：同一來源 15 分鐘內錯 5 次即鎖（以最後一次成功登入後起算），全站 15 分鐘內錯 30 次全部暫停；紀錄在 `nianchai.login_attempts`。
- 訂購頁上方說明文字：後台「頁面上方說明文字」區塊可編輯預設說明（`settings.default_notice`）與各經銷商專屬說明（`distributors.notice`，空值 = 用預設）。訂購頁載入時呼叫 `/api/notice?d=代碼`（快取 30 秒）；頁面 HTML 內寫死的文字只是讀取失敗時的備援。格式：換行保留，`**文字**` 為紅色粗體，其他一律跳脫。
- 到貨日期：三種取貨方式都必選（下拉選單），標籤依取貨方式為希望到貨日／到店日／取貨日；可選區間存在 `settings.date_start/date_end`，後台「設定」分頁可改（`/api/admin/settings`，最多 60 天）；訂購頁由 `/api/notice` 取得區間，讀不到時用頁面內建的 2027-01-18～01-27 當備援；`/api/order` 以資料庫區間重新檢查（`lib/dates.js`）。後台訂單明細可修改到貨日期（`POST /api/admin/want-date {id, date}`，可設在區間外，已刪除的訂單不可改）；後台訂單頁有到貨日期篩選（w=YYYY-MM-DD / none），報表頁有「各日期統計」，商品彙總可依日期篩選；Excel 多一張「各日期統計」。
- 刪除訂單為「標記刪除」（`orders.deleted_at`），按兩次確認；已刪除的訂單不進列表、統計、匯出，可在篩選「已刪除的訂單」中復原。`nianchai_app` 只有 `deleted_at` 欄位的 UPDATE 權限，沒有 DELETE 權限。
- 資料庫連線：`lib/db.js` 會在 aws-0 / aws-1 兩個 pooler 主機間自動改試（實際可用的是另一個，不是環境變數裡寫的 aws-1）。

## 出貨流程（2026-12-13）
- 狀態：訂單成立 → 撿貨完成（`picked_at`）→ 已出貨（`shipped_at`，自取顯示「已取貨」）。原「已完成」= 已出貨。
- 後台「訂單」頁每筆前有勾選框（表頭為全選，只勾目前篩選結果；換篩選／搜尋會清空勾選，改狀態／日期後保留），按「列印勾選（n）」或訂單明細的「列印此訂單」→ `/print.html?ids=1,2,3`（只印指定 id；沒勾不能按）：一張訂單一張 A4、每張印 2 份；含 QR、訂單編號、到貨日期、經銷商、收件資料、商品勾選清單與金額、備註、列印時間。已刪除的訂單不印。QR 內容為 `/ship.html#o=訂單編號&d=列印時的到貨日期&t=列印時間`。
- 出貨頁 `/ship.html`（手機）：出貨密碼登入（cookie `nc_ship`，7 天；也接受後台登入）。只能查單、撿貨/出貨、上傳照片。先選「撿貨模式／出貨模式」，頁內相機連續掃描（jsQR），或手動輸入訂單編號；每張都要按一次大按鈕確認。
  - 已刪除、已出貨 → 擋下（已出貨可補拍物流單）；撿貨模式掃到已撿 → 提醒；出貨模式掃到未撿 → 黃色警告，確認後撿貨＋出貨一起寫入；到貨日期與紙本不同 → 只提醒。
  - 一定要有網路才能確認；API 為條件式更新，重複送出只記一次；前端在 2 分鐘內重送成功也視為成功。
  - 物流單照片：選擇性，每張訂單最多 5 張，手機端壓縮後存 `shipment_photos`（不用 Supabase Storage，避免需要專案最高權限金鑰）。
- 工作人員不能退回狀態；後台訂單明細可設為任一狀態（`POST /api/admin/status {id, status: new|picked|shipped}`）、看照片（`/api/admin/photo?id=`）。`/api/admin/complete` 為舊介面相容。
- 前端函式庫放在 `public/vendor/`（qrcode-generator MIT、jsQR Apache-2.0，授權見 LICENSES.txt）。

## 付款狀態（2026-12-15）
- 付款和出貨是兩條獨立的狀態，**付款不擋出貨**。`orders.paid_at`（已付款時間）＋`pay_note`（備註）；`distributors.monthly`＝月結經銷商。
- 顯示規則：paid_at 有值＝已付款；否則經銷商月結＝月結；其餘（含直接下單）＝未付款。SQL 寫在 `admin-query.js` 的 `PAY_SQL`，出貨頁的查詢（`lib/ship.js`）也用同一規則。
- 只有後台能改：訂單明細「標記已付款／改回未付款／儲存備註」、列表勾選後「標記已付款（n）」→ `POST /api/admin/paid { ids, paid?, note? }`；月結在「設定」頁勾選，和名稱一起存（`POST /api/admin/distributors { names, monthly }`）。
- 出貨頁對未付款只顯示黃色提醒；出貨單不印付款狀態。實收金額／折扣尚未做（Brandon 另外討論）。經銷商月結對帳留到 ERP。

## 經銷商折扣（2026-12-15）
- 曉韻在「設定」頁替經銷商填折扣（88 = 88 折，空白 = 不打折），手動開關，沒有起訖日。所有商品都打折，運費不打折。
- 計算在 `lib/order.js` 的 `price()`（訂購頁 `index.html` 有一份相同邏輯只做顯示，金額以伺服器為準）：折扣金額四捨五入；運費看**折後**金額（> 1800 免運）；若折後＋運費比不打折還貴，就不打折。
- 每張訂單存下單當下的 `discount`、`discount_amount`（快照）。`/api/notice` 回傳該經銷商目前的折扣（快取約 30 秒）。
- 2026-12-15 已依 Brandon 確認，將 d10、d11 當時全部 8 張有效訂單（N1211-0006、N1211-0008、N1213-0011、N1214-0013、N1214-0045～0048）補算 88 折，合計折扣 2,308 元，運費均未變。

## 經銷商查詢頁（2026-12-16）
- `/dist.html`：經銷商輸入曉韻發的查詢代碼（`distributors.access_code`）後，只看得到自己那家的有效訂單（含客人姓名電話地址、出貨與付款狀態、折扣），可篩選、可匯出 Excel；也看得到物流單照片（`/api/dist/photo?id=`，伺服器會再確認照片屬於該經銷商的未刪除訂單）。**不能修改，看不到後台備註、已刪除的訂單**。
- API：`/api/dist/login|logout|data|export` → rewrite 到 `api/d/[action].js`（第 5 個函式；動作 login／logout／data／export／photo）。登入 cookie `nc_dist`（30 天），內容含經銷商代碼與 `access_ver`，以 SESSION_SECRET 簽章（前綴 `dist|`，和後台 token 不能互換）；每次請求都回資料庫確認經銷商仍啟用、仍有代碼、版本相符。
- 經銷商代碼一律取自登入身分，**不採用網址上的 d 參數**；欄位白名單在 `lib/handlers/dist/data.js` 的 `FIELDS`。
- 錯代碼 5 次鎖 15 分鐘（`login_attempts` 以 `dist:` 前綴記錄，與後台、出貨分開計算；全站上限共用 `lib/login.js` 的 `lockedOut`）。
- 後台「設定」：每家「產生代碼／重新產生／停用」（`POST /api/admin/dist-code { code, action: 'new'|'clear' }`），重新產生和停用要按兩次確認，舊登入立刻失效；「複製代碼」只複製代碼，「複製通知文字」複製代碼＋網址的通知（代碼放第一行），複製後設定頁下方會顯示複製了什麼。

## 訂單列表分頁（2026-12-15）
- 前端分頁（資料仍一次讀回，上限 3000 筆）：預設每頁 50 筆，可選 20／50／100／全部（存在瀏覽器 localStorage `nc_psize`）。換篩選或搜尋回第 1 頁；改狀態、付款、日期等重新讀取時留在原頁。表頭「全選」只選本頁，換頁後勾選保留；上方統計、匯出 Excel 都是全部符合的訂單。

## 後台備註（2026-12-15）
- `orders.admin_note`（≤ 500 字）只給曉韻看：訂單明細可編輯（`POST /api/admin/note { id, note }`），列表編號下顯示 📝 摘要，搜尋框也搜得到，Excel 有「後台備註」欄。**不給客人、不印在出貨單、不顯示在出貨頁**（若之後要給出貨人員看，要另外決定）。

## 測試
`npm test`（單元、API、Excel、刪除、出貨，全部使用假資料庫）。

## 待確認（曉韻）
- 吉祥如意套組是否奶素（目前標奶素，內含豆酥鱈魚）。
