# 小森食堂 桌邊點餐系統

工作坊第 3 堂的實作成果。店名、菜單、桌號都是虛構的。規格見 `PRD.md`，驗收標準見 `驗收情境.md`，畫面參考 `prototype/`。

| 頁面 | 網址 | 誰用 |
|---|---|---|
| 客人點餐頁 | http://localhost:3000/order.html | 客人（手機） |
| 訂單狀態頁 | http://localhost:3000/status.html?id=訂單編號 | 客人（送出後自動進入） |
| 廚房頁 | http://localhost:3000/kitchen.html | 廚房（平板） |

## 1. 安裝

需要 Node.js 22 以上。在這個資料夾打開終端機：

```
npm install
npx playwright install chromium
```

第二行是安裝自動測試用的瀏覽器，只跑系統不測試可以省略。

## 2. 設定資料庫（Supabase）

Supabase 是雲端的資料庫服務。

1. 到 supabase.com 開一個專案（免費方案即可）。
2. 打開 SQL Editor，貼上 `db/schema.sql` 全部內容，按 Run。
3. 到 Project Settings 找到 Project URL 與 secret key（開頭 `sb_secret_`）。
4. 把 `.env.example` 複製成 `.env`，填入：
   - `SUPABASE_URL`：Project URL
   - `SUPABASE_SECRET_KEY`：secret key

金鑰只放在 `.env`，這個檔案不會被放進版本紀錄，也不會傳到網頁上。

## 3. 啟動

```
npm start
```

看到「小森食堂 點餐系統已啟動」就可以打開上面的網址。`.env` 沒設好時，畫面會說明缺哪一個設定。

## 4. 自動測試

```
npm test
```

測試會照 `驗收情境.md` 逐條檢查，共 60 個。**注意：每個測試開始前會清空所有訂單，並把所有餐點改回有供應。** 想保留的訂單請不要在同一個資料庫跑測試。

看測試報告：`npx playwright show-report`。

## 5. 店家怎麼設定「已售完」

這一版沒有菜單管理畫面。到 Supabase 的 Table Editor 打開 `menu_items` 資料表，把那項餐點的 `sold_out` 改成 `true`；恢復供應時改回 `false`。客人重新整理點餐頁就會看到。

## 檔案說明

| 檔案 | 內容 |
|---|---|
| `server.js` | 後端進入點 |
| `lib/validate.js` | 訂單內容檢查 |
| `lib/orders.js` | 菜單與訂單的讀寫、改狀態 |
| `lib/db.js` | 資料庫連線 |
| `db/schema.sql` | 建表語法與示範菜單 |
| `public/` | 三個網頁與樣式（`tokens.css`、`components.css` 從原型複製） |
| `tests/` | Playwright 自動測試 |

## API

| 方法與路徑 | 用途 |
|---|---|
| `GET /api/menu` | 菜單 |
| `POST /api/orders` | 建立訂單，內容 `{ tableNo, items: [{ id, qty }] }` |
| `GET /api/orders/:id` | 查一筆訂單 |
| `GET /api/orders` | 廚房清單：待處理與今天已完成 |
| `PATCH /api/orders/:id/status` | 改狀態，內容 `{ status: "preparing" 或 "completed" }` |

錯誤一律回 `{ "error": "原因" }`。
