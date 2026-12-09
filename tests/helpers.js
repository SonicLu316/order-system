/* 測試用小工具：直接連資料庫清空訂單、設定售完、數訂單筆數 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { createClient } = require('@supabase/supabase-js');

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// 資料庫出錯就讓測試失敗
function check(res) {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

// 清空所有訂單，並把所有餐點改回有供應
async function resetDb() {
  check(await db.from('orders').delete().gte('id', 0));
  check(await db.from('menu_items').update({ sold_out: false }).gte('id', 0));
}

// 數資料庫裡有幾筆訂單
async function countOrders() {
  const res = await db.from('orders').select('id', { count: 'exact', head: true });
  if (res.error) throw new Error(res.error.message);
  return res.count;
}

// 讀一筆訂單的原始資料（含品項）
async function getOrderRow(id) {
  return check(await db.from('orders').select('*, order_items(*)').eq('id', id).single());
}

// 設定某項餐點是否已售完
async function setSoldOut(menuId, soldOut) {
  check(await db.from('menu_items').update({ sold_out: soldOut }).eq('id', menuId));
}

// 設定全部餐點是否已售完
async function setAllSoldOut(soldOut) {
  check(await db.from('menu_items').update({ sold_out: soldOut }).gte('id', 0));
}

// 透過 API 建立一筆訂單，回傳訂單資料
async function apiCreate(request, tableNo, items) {
  const res = await request.post('/api/orders', { data: { tableNo, items } });
  if (res.status() !== 201) throw new Error('建立訂單失敗：' + (await res.text()));
  return res.json();
}

// 透過 API 改訂單狀態
async function apiAdvance(request, id, status) {
  return request.patch(`/api/orders/${id}/status`, { data: { status } });
}

// 在點餐頁選桌號和餐點；items 例如 { 牛肉麵: 1, 紅茶: 2 }
async function pick(page, tableNo, items) {
  if (tableNo) await page.selectOption('#tableNo', String(tableNo));
  for (const [name, qty] of Object.entries(items)) {
    for (let i = 0; i < qty; i++) await page.getByRole('button', { name: `${name} 加一份` }).click();
  }
}

module.exports = { db, resetDb, countOrders, getOrderRow, setSoldOut, setAllSoldOut, apiCreate, apiAdvance, pick };
