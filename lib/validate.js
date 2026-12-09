/* 訂單內容檢查：畫面擋過一次，後端再擋一次（PRD 6.6、6.7） */

const MSG = {
  format: '訂單資料格式不正確',
  table: '請選擇桌號',
  noItems: '請至少選一項餐點',
  notOnMenu: '菜單上沒有這項餐點',
  qtyInt: '數量要是 1～20 的整數',
  qtyMin: '數量至少要 1',
  qtyMax: '單項最多 20 份',
  duplicate: '同一項餐點只能出現一次',
};

// 檢查客人送來的訂單；不合規回傳 { error }，合規回傳 { tableNo, lines, total }（金額由菜單重算）
function validateOrder(body, menu) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: MSG.format };

  const { tableNo, items } = body;
  if (!Number.isInteger(tableNo) || tableNo < 1 || tableNo > 10) return { error: MSG.table };
  if (!Array.isArray(items) || items.length === 0) return { error: MSG.noItems };

  const seen = new Set();
  const lines = [];
  for (const it of items) {
    if (!it || typeof it !== 'object') return { error: MSG.notOnMenu };
    const m = menu.find((x) => x.id === it.id);
    if (!Number.isInteger(it.id) || !m) return { error: MSG.notOnMenu };
    if (!Number.isInteger(it.qty)) return { error: MSG.qtyInt };
    if (it.qty < 1) return { error: MSG.qtyMin };
    if (it.qty > 20) return { error: MSG.qtyMax };
    if (seen.has(m.id)) return { error: MSG.duplicate };
    seen.add(m.id);
    lines.push({ menu_item_id: m.id, name: m.name, price: m.price, qty: it.qty, soldOut: m.sold_out });
  }

  const soldOut = lines.filter((l) => l.soldOut);
  if (soldOut.length) return { error: soldOut.map((l) => l.name).join('、') + '已售完' };

  const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
  return { tableNo, lines: lines.map(({ soldOut: _s, ...l }) => l), total };
}

module.exports = { validateOrder, MSG };
