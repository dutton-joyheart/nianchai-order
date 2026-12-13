# 年菜訂購單（臨時案子）交接說明

歡喜心集 2027 年菜線上訂購單。取代 Google Form：客戶下單 → 存資料庫 → 曉韻在後台查訂單與報表。**不線上收款**，後續由人工處理。

## 硬性規則
- **不得動 ERP 資料庫**（Dutton Digitalization Project）。本案資料在 Supabase 專案 happy-lamrim（ref: yebpcfgszyonmzjcqhpq）的獨立 schema `nianchai`，**不得放進 `public`**，也不得碰課程網站的任何表。
- 資料庫 schema 若有修改，必須同步更新 ER Diagram + Data Dictionary，兩份都要改：本 repo 的 `docs/er-and-data-dictionary.md`，以及 Claude 專案文件 `claude/nianchai-er-and-data-dictionary.md`。
- 專案結束時：先在後台匯出 Excel 存檔 → `DROP SCHEMA nianchai CASCADE; DROP ROLE nianchai_app;` → 刪除 Vercel 專案。

## 架構
- 部署：Vercel（無框架）。`public/` 為靜態頁，`api/` 為 serverless functions，`vercel.json` 設 outputDirectory=public。
- 瀏覽器不直接連 Supabase。所有讀寫經 `api/*`，以專用角色 `nianchai_app`（只能 SELECT distributors、SELECT/INSERT orders 與 order_items）連線。
- 環境變數（只放 Vercel，不進 git）：`DATABASE_URL`（nianchai_app 的連線字串，走 pooler）、`ADMIN_PASSWORD`（≥8 字元，曉韻後台密碼）、`SESSION_SECRET`（≥32 字元）。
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
- 完成標記：`orders.completed_at`（空值 = 未完成），API `POST /api/admin/complete {id, done}`；已刪除的訂單不可標示；報表頁的統計不分是否完成。
- 刪除訂單為「標記刪除」（`orders.deleted_at`），按兩次確認；已刪除的訂單不進列表、統計、匯出，可在篩選「已刪除的訂單」中復原。`nianchai_app` 只有 `deleted_at` 欄位的 UPDATE 權限，沒有 DELETE 權限。
- 資料庫連線：`lib/db.js` 會在 aws-0 / aws-1 兩個 pooler 主機間自動改試（實際可用的是另一個，不是環境變數裡寫的 aws-1）。

## 測試
`npm test`（單元、API、Excel、刪除，全部使用假資料庫）。

## 待確認（曉韻）
- 吉祥如意套組是否奶素（目前標奶素，內含豆酥鱈魚）。
