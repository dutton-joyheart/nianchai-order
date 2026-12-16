# 年菜訂購單 — ER Diagram 與 Data Dictionary

> 資料庫位於 ERP 的 Supabase 專案 Dutton Digitalization Project（ref: seqdgyytiuhnzrfkxxyy）的獨立 schema `nianchai`（2026-12-14 從 happy-lamrim 搬來），與 ERP 的 `public` 各表沒有關聯。若要結束本案：先匯出訂單 Excel，再執行 `DROP SCHEMA nianchai CASCADE;` 並 `DROP ROLE nianchai_app;`。
> 任何 schema 修改都要同步更新本文件（GitHub `docs/er-and-data-dictionary.md` 與 Claude 專案文件 `claude/nianchai-er-and-data-dictionary.md` 兩份保持一致）。

## 變更紀錄
- 2026-12-16：經銷商查詢。distributors 新增 `access_code`（查詢代碼，8 碼小寫英數，唯一）、`access_ver`（版本，重新產生或停用時 +1，讓舊登入失效）；`nianchai_app` 新增這兩欄的 UPDATE 權限。
- 2026-12-15：orders 新增 `admin_note`（後台備註，最多 500 字）；`nianchai_app` 新增該欄位的 UPDATE 權限。
- 2026-12-15：經銷商折扣。distributors 新增 `discount`（50～99，88 = 88 折；空值 = 不打折）；orders 新增 `discount`（下單當下的折扣，快照）、`discount_amount`（折扣金額，預設 0）；`nianchai_app` 新增 distributors.discount 的 UPDATE 權限（orders 的折扣欄位只在下單時寫入）。
- 2026-12-15：付款狀態。orders 新增 `paid_at`（已付款時間）、`pay_note`（付款備註，最多 100 字）；distributors 新增 `monthly`（月結經銷商）；新增 paid_at 索引；`nianchai_app` 新增這三個欄位的 UPDATE 權限。付款與出貨狀態互不影響，不擋出貨。
- 2026-12-14：整個 `nianchai` schema（結構、RLS 政策、權限、資料）從 happy-lamrim 搬到 Dutton Digitalization Project；ERP 內 distributors 的欄位實體順序為 name、notice（內容不變）。為避免與搬移期間的訂單撞號，訂單序號往後跳 30（下一張為 0044）。
- 2026-12-13：出貨流程。orders 新增 `picked_at`（撿貨完成）、`shipped_at`（已出貨），取代 `completed_at`（已移除；原「已完成」= 已出貨）；新增約束 shipped_at 不為空時 picked_at 也不得為空；新增 `shipment_photos`（物流單照片）。
- 2026-12-09：建立 distributors、orders、order_items；預建 d01～d10。
- 2026-12-11：新增經銷商 d11～d15（資料新增，schema 未變）。
- 2026-12-13：`nianchai_app` 新增 orders.want_date 的 UPDATE 權限（後台修改到貨日期）。
- 2026-12-13：settings 新增 `date_start`、`date_end`（可選到貨日期區間，後台可改）；orders.want_date 改為下單必填（由 API 檢查，資料庫仍可為空以相容舊訂單）；新增 want_date 索引。
- 2026-12-12：orders 新增 `completed_at`（訂單完成標記）；`nianchai_app` 新增該欄位的 UPDATE 權限。
- 2026-12-10：orders 新增 `deleted_at`（標記刪除）；`nianchai_app` 新增 `deleted_at` 欄位的 UPDATE 權限。
- 2026-12-10：新增 login_attempts（後台登入嘗試紀錄，防暴力猜密碼）。
- 2026-12-11：distributors 新增 `name`（經銷商實際名稱，僅後台與 Excel 顯示）。
- 2026-12-11：distributors 新增 `notice`（經銷商專屬說明）；新增 settings（預設說明 `default_notice`）。

## ER Diagram

```mermaid
erDiagram
  distributors ||--o{ orders : "來源經銷商（可為空 = 直接下單）"
  orders ||--|{ order_items : "包含"
  orders ||--o{ shipment_photos : "物流單照片（最多 5 張）"

  distributors {
    smallint id PK
    text code UK "d01~d15"
    boolean is_active
    timestamptz created_at
    text name "nullable，實際名稱"
    text notice "nullable，空值 = 用預設說明"
    boolean monthly "月結經銷商，預設 false"
    smallint discount "nullable，88 = 88 折"
    text access_code UK "nullable，經銷商查詢代碼"
    integer access_ver "查詢登入版本"
  }
  orders {
    bigint id PK
    text order_no UK "N<MMDD>-<流水號>"
    smallint distributor_id FK "nullable"
    text ship_method
    text orderer_name
    text orderer_phone
    text orderer_email
    boolean receiver_same
    text receiver_name
    text receiver_phone
    date want_date
    text zip
    text address
    text store1_name
    text store1_no
    text store2_name
    text store2_no
    text note
    integer subtotal
    integer shipping_fee
    integer total
    timestamptz created_at
    timestamptz deleted_at "nullable，標記刪除"
    timestamptz picked_at "nullable，撿貨完成時間"
    timestamptz shipped_at "nullable，出貨時間"
    timestamptz paid_at "nullable，已付款時間"
    text pay_note "nullable，付款備註"
    smallint discount "nullable，下單時的折扣"
    integer discount_amount "折扣金額，預設 0"
    text admin_note "nullable，後台備註"
  }
  order_items {
    bigint id PK
    bigint order_id FK
    text item_code
    text item_name
    integer unit_price
    integer qty
    integer line_total
  }
  login_attempts {
    bigint id PK
    text ip
    boolean ok
    timestamptz at
  }
  shipment_photos {
    bigint id PK
    bigint order_id FK
    text mime
    bytea data
    timestamptz created_at
  }
  settings {
    text key PK
    text value
    timestamptz updated_at
  }
```

（login_attempts、settings 為獨立表，與其他表無關聯。）

## Data Dictionary

### nianchai.distributors（經銷商）
| 欄位 | 型別 | 說明 |
|---|---|---|
| id | smallint PK | 自動編號 |
| code | text UNIQUE | 經銷商代碼，格式 `d` + 2~3 位數字（目前 d01~d15），用於專屬網址 `?d=代碼` |
| name | text | 經銷商實際名稱（最多 50 字，可空白）；曉韻在後台填寫，只在後台與 Excel 顯示，客戶看不到 |
| is_active | boolean | 是否啟用；停用後該代碼的訂單歸「直接下單」 |
| created_at | timestamptz | 建立時間 |
| notice | text | 訂購頁上方說明文字（最多 1000 字）；空值 = 顯示預設說明（settings.default_notice）。支援換行，`**文字**` 顯示為紅色粗體 |
| discount | smallint | 經銷商折扣（50～99，88 = 88 折；空值 = 不打折）。曉韻在後台「設定」填寫，手動開關（沒有自動起訖日）。只影響之後的新訂單 |
| access_code | text UNIQUE | 經銷商查詢代碼（8 碼，去掉 i l o 0 1；顯示為 xxxx-xxxx）。曉韻在「設定」產生後發給經銷商，經銷商在 `/dist.html` 輸入即可查看自己的訂單；空值 = 未發／已停用 |
| access_ver | integer | 查詢登入版本（預設 0）。每次產生、重新產生或停用代碼都 +1；經銷商的登入 cookie 帶著版本，不相符就失效 |
| monthly | boolean | 是否為月結經銷商（預設 false）。月結經銷商的訂單在未標記已付款時，付款狀態顯示「月結」，不算未收款，出貨頁也不提醒。曉韻在後台「設定」勾選 |

### nianchai.orders（訂單）
| 欄位 | 型別 | 說明 |
|---|---|---|
| id | bigint PK | 自動編號 |
| order_no | text UNIQUE | 訂單編號，`N` + 台北日期 MMDD + `-` + 4 位流水號 |
| distributor_id | smallint FK | 來源經銷商；空值 = 直接下單（沒帶代碼或代碼無效） |
| ship_method | text | 快遞宅配 / 7-11 冷凍交貨便 / 自取 |
| orderer_name, orderer_phone, orderer_email | text | 訂購人（email 選填） |
| receiver_same | boolean | 收件人是否同訂購人 |
| receiver_name, receiver_phone | text | 收件人（同訂購人時由伺服器複製訂購人資料） |
| want_date | date | 到貨日期（宅配為到貨日、7-11 為到店日、自取為取貨日）。下單必填，須落在 settings 的 date_start～date_end 之間（API 檢查）；後台可修改（可設在區間外）；空值 = 未指定 |
| zip, address | text | 宅配郵遞區號與地址 |
| store1_name, store1_no | text | 7-11 門市①店名、店號 |
| store2_name, store2_no | text | 7-11 備選門市②店名、店號 |
| note | text | 備註 |
| subtotal | integer | 商品小計（伺服器依價目表重算，不採用前端數字） |
| shipping_fee | integer | 運費（宅配或 7-11 冷凍交貨便，**折扣後**金額 ≤ 1800 收 225；超過 1800 或自取為 0）。若打折後加運費反而比不打折貴，該訂單以不打折計（discount 為空、discount_amount 為 0） |
| total | integer | 總計 |
| created_at | timestamptz | 下單時間 |
| picked_at | timestamptz | 撿貨完成時間；空值 = 尚未撿貨 |
| shipped_at | timestamptz | 出貨時間（自取為取貨時間）；空值 = 尚未出貨。不為空時 picked_at 也必須不為空（直接出貨時兩者同時寫入） |
| discount | smallint | 下單當下該經銷商的折扣（快照；空值 = 沒打折）。之後改經銷商設定不影響已成立的訂單 |
| discount_amount | integer | 折扣金額 = round(subtotal × (100 − discount) / 100)；沒打折為 0。total = subtotal − discount_amount + shipping_fee |
| admin_note | text | 後台備註（最多 500 字）：曉韻處理訂單時記錄特殊需求或狀態。只有後台看得到（列表顯示 📝 摘要、可搜尋、匯出 Excel），客人與出貨頁看不到；已刪除的訂單也可以改 |
| paid_at | timestamptz | 標記已付款的時間；空值 = 未付款（或月結）。只有後台能改；已付款再標記一次會保留原時間；可改回未付款（設回空值）。不影響出貨 |
| pay_note | text | 付款備註（最多 100 字，例：匯款末五碼、現金），可空白 |
| deleted_at | timestamptz | 後台刪除的時間；空值 = 有效訂單。已刪除的訂單不進列表、統計、匯出，可復原（設回空值）。不做實體刪除 |

### nianchai.order_items（訂單明細）
| 欄位 | 型別 | 說明 |
|---|---|---|
| id | bigint PK | 自動編號 |
| order_id | bigint FK | 所屬訂單（ON DELETE CASCADE；實務上不做實體刪除） |
| item_code | text | 商品代碼（S1、P1、A01…） |
| item_name | text | 下單當時的商品名稱（快照） |
| unit_price | integer | 下單當時的單價（快照） |
| qty | integer | 數量 1~99 |
| line_total | integer | 小計 = unit_price × qty |

付款狀態由 paid_at 與經銷商 monthly 推得：paid_at 有值 = 已付款；否則經銷商為月結 = 月結；其餘（含直接下單）= 未付款。出貨頁對「未付款」只顯示提醒，不擋出貨。

訂單狀態由 picked_at / shipped_at 推得：兩者皆空 = 訂單成立；picked_at 有值、shipped_at 空 = 撿貨完成；shipped_at 有值 = 已出貨。出貨人員只能往前推進（API 以條件式更新，重複送出只記一次）；後台可設為任一狀態。

### nianchai.shipment_photos（物流單照片）
| 欄位 | 型別 | 說明 |
|---|---|---|
| id | bigint PK | 自動編號 |
| order_id | bigint FK | 所屬訂單（ON DELETE CASCADE） |
| mime | text | image/jpeg、image/png、image/webp |
| data | bytea | 照片內容（手機端壓縮，最長邊 1600px；資料庫上限 1.5MB／張） |
| created_at | timestamptz | 上傳時間 |

每張訂單最多 5 張（API 檢查）；已刪除的訂單不可上傳。照片含客戶個資，只有後台登入者可檢視（`/api/admin/photo`）。

### nianchai.login_attempts（後台登入嘗試）
| 欄位 | 型別 | 說明 |
|---|---|---|
| id | bigint PK | 自動編號 |
| ip | text | 來源 IP（Vercel 的 x-real-ip / x-forwarded-for）；出貨頁登入加前綴 `ship:`，與後台分開計算鎖定 |
| ok | boolean | 是否登入成功 |
| at | timestamptz | 嘗試時間 |

規則：同一 IP 在 15 分鐘內、最後一次成功登入之後錯 5 次即鎖；全站 15 分鐘內錯 30 次全部暫停。

### nianchai.settings（系統設定）
| 欄位 | 型別 | 說明 |
|---|---|---|
| key | text PK | 設定名稱 |
| value | text | 設定值（最多 1000 字） |
| updated_at | timestamptz | 最後修改時間 |

目前的設定：
- `default_notice` — 訂購頁上方的預設說明文字；無代碼網址、未另設說明的經銷商都顯示這則。
- `date_start`、`date_end` — 可選到貨日期區間（YYYY-MM-DD，最多 60 天）；訂購頁日期選單與頁首「陸續出貨」日期依此產生。

## 存取控制
- schema 不開放給 PostgREST（anon / authenticated 無 usage 權限）。
- 唯一使用者：資料庫角色 `nianchai_app`（Vercel 伺服器端使用）：SELECT distributors，且只能 UPDATE 其 `name`、`notice`、`monthly`、`discount`、`access_code`、`access_ver` 欄位；SELECT/UPDATE settings；SELECT/INSERT orders、order_items、login_attempts、shipment_photos；只能 UPDATE orders 的 `deleted_at`、`picked_at`、`shipped_at`、`want_date`、`paid_at`、`pay_note`、`admin_note` 欄位；沒有 DELETE 權限；對 `public` 的任何表無權限；已開 RLS。
- 瀏覽器不直接連 Supabase，所有讀寫經由 Vercel API；刪除／復原、修改說明文字須後台登入；公開 API 只有下單（`/api/order`）與讀取說明（`/api/notice`）。
