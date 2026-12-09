/* 菜單與訂單的資料存取：建立、查詢、改狀態 */
const { getDb } = require('./db');
const { validateOrder } = require('./validate');

const STATUSES = ['pending', 'preparing', 'completed'];
const PREV = { preparing: 'pending', completed: 'preparing' }; // 每個狀態的前一步
const TIME_FIELD = { preparing: 'accepted_at', completed: 'completed_at' };
const ORDER_SELECT = 'id, table_no, status, total, created_at, accepted_at, completed_at, order_items(id, menu_item_id, name, price, qty)';

// 帶狀態碼的錯誤，讓路由知道要回 400 還是 404
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// 資料庫出錯時丟出一般錯誤（路由會回 500）
function check(res) {
  if (res.error) throw new Error('資料庫錯誤：' + res.error.message);
  return res.data;
}

// 把資料庫的欄位名稱轉成前端用的名稱
function toOrder(row) {
  return {
    id: row.id,
    tableNo: row.table_no,
    status: row.status,
    total: row.total,
    createdAt: row.created_at,
    acceptedAt: row.accepted_at,
    completedAt: row.completed_at,
    items: (row.order_items || [])
      .sort((a, b) => a.id - b.id)
      .map((l) => ({ id: l.menu_item_id, name: l.name, price: l.price, qty: l.qty })),
  };
}

// 讀菜單（含已售完），依排序欄位
async function getMenuRows() {
  return check(await getDb().from('menu_items').select('id, name, price, sort_order, sold_out').order('sort_order'));
}

// 給客人頁的菜單
async function getMenu() {
  const rows = await getMenuRows();
  return rows.map((m) => ({ id: m.id, name: m.name, price: m.price, soldOut: m.sold_out }));
}

// 建立訂單：先檢查、照菜單重算金額，再用資料庫函數一次寫入訂單與品項
async function createOrder(body) {
  const menu = await getMenuRows();
  const v = validateOrder(body, menu);
  if (v.error) throw new HttpError(400, v.error);
  const id = check(await getDb().rpc('create_order', { p_table_no: v.tableNo, p_items: v.lines, p_total: v.total }));
  return getOrder(id);
}

// 查一筆訂單；查不到丟 404
async function getOrder(id) {
  const row = check(await getDb().from('orders').select(ORDER_SELECT).eq('id', id).maybeSingle());
  if (!row) throw new HttpError(404, '找不到這筆訂單');
  return toOrder(row);
}

// 算出今天（台灣時間）零點的 UTC 時間
function startOfTodayTaipei() {
  const tw = new Date(Date.now() + 8 * 3600 * 1000);
  return new Date(Date.UTC(tw.getUTCFullYear(), tw.getUTCMonth(), tw.getUTCDate()) - 8 * 3600 * 1000).toISOString();
}

// 廚房頁清單：待處理（全部）與今天完成的，都依送出時間排列
async function listKitchen() {
  const db = getDb();
  const [todo, done] = await Promise.all([
    db.from('orders').select(ORDER_SELECT).in('status', ['pending', 'preparing']).order('created_at').order('id'),
    db.from('orders').select(ORDER_SELECT).eq('status', 'completed').gte('completed_at', startOfTodayTaipei()).order('created_at').order('id'),
  ]);
  return { todo: check(todo).map(toOrder), done: check(done).map(toOrder) };
}

// 改狀態：只能往下走一步；用「目前還是前一步才更新」避免兩台平板同時按
async function advanceStatus(id, to) {
  if (!STATUSES.includes(to)) throw new HttpError(400, '沒有這個訂單狀態');
  const db = getDb();

  if (PREV[to]) {
    const updated = check(await db.from('orders')
      .update({ status: to, [TIME_FIELD[to]]: new Date().toISOString() })
      .eq('id', id).eq('status', PREV[to])
      .select('id'));
    if (updated.length) return getOrder(id);
  }

  // 沒有更新成功：查目前狀態，說清楚原因
  const current = await getOrder(id); // 不存在會丟 404
  if (current.status === to && to === 'preparing') throw new HttpError(400, '這筆訂單已經接單');
  if (current.status === to && to === 'completed') throw new HttpError(400, '這筆訂單已經送餐');
  throw new HttpError(400, '狀態只能照順序往下走');
}

module.exports = { getMenu, createOrder, getOrder, listKitchen, advanceStatus, HttpError };
