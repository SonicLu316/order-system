/* 小森食堂 點餐系統：後端進入點。提供 public/ 的網頁和 /api 的資料 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });

const PORT = Number(process.env.PORT) || 3000;

// 啟動前確認 .env 兩個變數都有填；缺的話用白話說明，然後停止
function checkEnv() {
  const missing = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY'].filter((k) => !process.env[k] || !process.env[k].trim());
  if (!missing.length) return;
  console.error('');
  console.error('伺服器沒有啟動：.env 少了這些設定');
  missing.forEach((k) => console.error('  - ' + k));
  console.error('');
  console.error('請在 order-system 資料夾把 .env.example 複製成 .env，');
  console.error('再填入 Supabase 專案的 Project URL（SUPABASE_URL）與 secret key（SUPABASE_SECRET_KEY）。');
  console.error('詳細步驟見 README.md。');
  process.exit(1);
}
checkEnv();

const express = require('express');
const { getMenu, createOrder, getOrder, listKitchen, advanceStatus } = require('./lib/orders');

const app = express();
app.use(express.json({ limit: '20kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// 根目錄直接帶到客人點餐頁
app.get('/', (_req, res) => res.redirect('/order.html'));

// 把網址上的訂單編號轉成數字；不是正整數就當作找不到
function parseId(raw) {
  return /^\d{1,15}$/.test(raw) ? Number(raw) : null;
}

// 包住每個 API：成功回 JSON，有狀態碼的錯誤回 { error }，其他錯誤回 500
function handle(fn, okStatus = 200) {
  return async (req, res) => {
    try {
      res.status(okStatus).json(await fn(req));
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      console.error(err.message);
      res.status(500).json({ error: '伺服器發生問題，請稍後再試' });
    }
  };
}

// 找不到訂單時用的錯誤
function notFound() {
  const e = new Error('找不到這筆訂單'); e.status = 404; return e;
}

app.get('/api/menu', handle(() => getMenu()));

app.post('/api/orders', handle((req) => createOrder(req.body), 201));

app.get('/api/orders', handle(() => listKitchen()));

app.get('/api/orders/:id', handle((req) => {
  const id = parseId(req.params.id);
  if (id === null) throw notFound();
  return getOrder(id);
}));

app.patch('/api/orders/:id/status', handle((req) => {
  const id = parseId(req.params.id);
  if (id === null) throw notFound();
  const to = req.body && typeof req.body === 'object' ? req.body.status : undefined;
  return advanceStatus(id, to);
}));

// 其他 /api 路徑
app.use('/api', (_req, res) => res.status(404).json({ error: '沒有這個功能' }));

// 請求內容不是正確的 JSON
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({ error: '訂單資料格式不正確' });
  }
  console.error(err.message);
  res.status(500).json({ error: '伺服器發生問題，請稍後再試' });
});

app.listen(PORT, () => {
  console.log(`小森食堂 點餐系統已啟動：http://localhost:${PORT}`);
  console.log(`  客人點餐頁 http://localhost:${PORT}/order.html`);
  console.log(`  廚房頁     http://localhost:${PORT}/kitchen.html`);
});
