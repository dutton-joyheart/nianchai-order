# 年菜訂購單 — ER Diagram 與 Data Dictionary

> 臨時案子，資料庫位於 Supabase 專案 happy-lamrim（課程網站專案）的獨立 schema `nianchai`。
> 與 ERP（Dutton Digitalization Project）完全無關。專案結束時：先匯出訂單 Excel，再執行 `DROP SCHEMA nianchai CASCADE;` 並 `DROP ROLE nianchai_app;`。
> 任何 schema 修改都要同步更新本文件（GitHub `docs/er-and-data-dictionary.md` 與 Claude 專案文件 `claude/nianchai-er-and-data-dictionary.md` 兩份保持一致）。

## 變更紀錄
- 2026-12-09：建立 distributors、orders、order_items；預建 d01～d10。
- 2026-12-11：新增經銷商 d11～d15（資料新增，schema 未變）。
- 2026-12-13：`nianchai_app` 新增 orders.want_date 的 UPDATE 權限（後台修改希望日期）。
- 2026-12-13：settings 新增 `date_start`、`date_end`（可選希望日期區間，後台可改）；orders.want_date 改為下單必填（由 API 檢查，資料庫仍可為空以相容舊訂單）；新增 want_date 索引。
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

  distributors {
    smallint id PK
    text code UK "d01~d15"
    boolean is_active
    timestamptz created_at
    text name "nullable，實際名稱"
    text notice "nullable，空值 = 用預設說明"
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
    timestamptz completed_at "nullable，完成時間"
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
| want_date | date | 希望日期（宅配為到貨日、7-11 為到店日、自取為取貨日）。下單必填，須落在 settings 的 date_start～date_end 之間（API 檢查）；後台可修改（可設在區間外）；空值 = 未指定 |
| zip, address | text | 宅配郵遞區號與地址 |
| store1_name, store1_no | text | 7-11 門市①店名、店號 |
| store2_name, store2_no | text | 7-11 備選門市②店名、店號 |
| note | text | 備註 |
| subtotal | integer | 商品小計（伺服器依價目表重算，不採用前端數字） |
| shipping_fee | integer | 運費（宅配或 7-11 冷凍交貨便，小計 ≤ 1800 收 225；超過 1800 或自取為 0） |
| total | integer | 總計 |
| created_at | timestamptz | 下單時間 |
| completed_at | timestamptz | 後台標示完成的時間；空值 = 未完成。可改回未完成（設回空值）。已刪除的訂單不可標示 |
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

### nianchai.login_attempts（後台登入嘗試）
| 欄位 | 型別 | 說明 |
|---|---|---|
| id | bigint PK | 自動編號 |
| ip | text | 來源 IP（Vercel 的 x-real-ip / x-forwarded-for） |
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
- `date_start`、`date_end` — 可選希望日期區間（YYYY-MM-DD，最多 60 天）；訂購頁日期選單與頁首「陸續出貨」日期依此產生。

## 存取控制
- schema 不開放給 PostgREST（anon / authenticated 無 usage 權限）。
- 唯一使用者：資料庫角色 `nianchai_app`（Vercel 伺服器端使用）：SELECT distributors，且只能 UPDATE 其 `name`、`notice` 欄位；SELECT/UPDATE settings；SELECT/INSERT orders、order_items、login_attempts；只能 UPDATE orders 的 `deleted_at`、`completed_at`、`want_date` 欄位；沒有 DELETE 權限；對 `public` 的任何表無權限；已開 RLS。
- 瀏覽器不直接連 Supabase，所有讀寫經由 Vercel API；刪除／復原、修改說明文字須後台登入；公開 API 只有下單（`/api/order`）與讀取說明（`/api/notice`）。
