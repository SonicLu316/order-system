/* 後端驗收情境：AC-10、AC-11、D3-3（繞過畫面直接送請求） */
const { test, expect } = require('@playwright/test');
const { resetDb, countOrders, getOrderRow, setSoldOut, apiCreate, apiAdvance } = require('./helpers');

test.beforeEach(async () => { await resetDb(); });

// 送出建立訂單的請求，確認被 400 擋下、原因正確、資料庫沒有新增訂單
async function expectRejected(request, data, error) {
  const res = await request.post('/api/orders', { data });
  expect(res.status()).toBe(400);
  expect(await res.json()).toEqual({ error });
  expect(await countOrders()).toBe(0);
}

test.describe('AC-10 後端擋下不合規的訂單', () => {
  test('AC-10-1 合規的請求【成功】', async ({ request }) => {
    const res = await request.post('/api/orders', { data: { tableNo: 3, items: [{ id: 1, qty: 1 }] } });
    expect(res.status()).toBe(201);
    const order = await res.json();
    expect(order.id).toEqual(expect.any(Number));
    expect(await countOrders()).toBe(1);
    expect((await getOrderRow(order.id)).total).toBe(180);
  });

  test('AC-10-2 請求自帶假的價格或合計【成功】', async ({ request }) => {
    const res = await request.post('/api/orders', { data: { tableNo: 3, items: [{ id: 1, qty: 1, price: 1 }], total: 1 } });
    expect(res.status()).toBe(201);
    const row = await getOrderRow((await res.json()).id);
    expect(row.total).toBe(180);
    expect(row.order_items[0].price).toBe(180);
  });

  test('AC-10-3 數量 0【被擋下】', async ({ request }) => {
    await expectRejected(request, { tableNo: 3, items: [{ id: 1, qty: 0 }] }, '數量至少要 1');
  });

  test('AC-10-4 數量超過 20【被擋下】', async ({ request }) => {
    await expectRejected(request, { tableNo: 3, items: [{ id: 1, qty: 21 }] }, '單項最多 20 份');
  });

  test('AC-10-5 數量不是整數【被擋下】', async ({ request }) => {
    await expectRejected(request, { tableNo: 3, items: [{ id: 1, qty: 1.5 }] }, '數量要是 1～20 的整數');
    await expectRejected(request, { tableNo: 3, items: [{ id: 1, qty: 'abc' }] }, '數量要是 1～20 的整數');
  });

  test('AC-10-6 沒有桌號【被擋下】', async ({ request }) => {
    await expectRejected(request, { items: [{ id: 1, qty: 1 }] }, '請選擇桌號');
  });

  test('AC-10-7 桌號不在 1～10【被擋下】', async ({ request }) => {
    for (const tableNo of [0, 11, 3.5]) {
      await expectRejected(request, { tableNo, items: [{ id: 1, qty: 1 }] }, '請選擇桌號');
    }
  });

  test('AC-10-8 沒有任何餐點【被擋下】', async ({ request }) => {
    await expectRejected(request, { tableNo: 3, items: [] }, '請至少選一項餐點');
    await expectRejected(request, { tableNo: 3 }, '請至少選一項餐點');
  });

  test('AC-10-9 菜單上沒有的餐點【被擋下】', async ({ request }) => {
    await expectRejected(request, { tableNo: 3, items: [{ id: 99, qty: 1 }] }, '菜單上沒有這項餐點');
  });

  test('AC-10-10 合規與不合規的餐點混在一起【被擋下】', async ({ request }) => {
    await expectRejected(request, { tableNo: 3, items: [{ id: 1, qty: 1 }, { id: 99, qty: 1 }] }, '菜單上沒有這項餐點');
  });

  test('AC-10-11 同一項餐點重複出現【被擋下】', async ({ request }) => {
    await expectRejected(request, { tableNo: 3, items: [{ id: 1, qty: 1 }, { id: 1, qty: 1 }] }, '同一項餐點只能出現一次');
  });

  test('AC-10-12 請求內容不是正確的格式【被擋下】', async ({ request }) => {
    for (const body of ['not json', '']) {
      const res = await request.post('/api/orders', { headers: { 'Content-Type': 'application/json' }, data: body });
      expect(res.status()).toBe(400);
      expect(await res.json()).toEqual({ error: '訂單資料格式不正確' });
    }
    expect(await countOrders()).toBe(0);
  });
});

test.describe('AC-11 狀態只能照順序往下走一步', () => {
  // 確認改狀態被擋下、原因正確、狀態不變、資料庫沒有新增訂單
  async function expectStatusRejected(request, id, to, code, error, keep) {
    const before = await countOrders();
    const res = await apiAdvance(request, id, to);
    expect(res.status()).toBe(code);
    expect(await res.json()).toEqual({ error });
    if (keep) expect((await getOrderRow(id)).status).toBe(keep);
    expect(await countOrders()).toBe(before);
  }

  test('AC-11-1 照順序接單、送餐【成功】', async ({ request }) => {
    const o = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    expect((await apiAdvance(request, o.id, 'preparing')).status()).toBe(200);
    expect((await apiAdvance(request, o.id, 'completed')).status()).toBe(200);
    const row = await getOrderRow(o.id);
    expect(row.status).toBe('completed');
    expect(row.accepted_at).not.toBeNull();
    expect(row.completed_at).not.toBeNull();
  });

  test('AC-11-2 待接單直接改成已完成【被擋下】', async ({ request }) => {
    const o = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await expectStatusRejected(request, o.id, 'completed', 400, '狀態只能照順序往下走', 'pending');
  });

  test('AC-11-3 往回改【被擋下】', async ({ request }) => {
    const o = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await apiAdvance(request, o.id, 'preparing');
    await expectStatusRejected(request, o.id, 'pending', 400, '狀態只能照順序往下走', 'preparing');
  });

  test('AC-11-4 已完成的訂單再改【被擋下】', async ({ request }) => {
    const o = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await apiAdvance(request, o.id, 'preparing');
    await apiAdvance(request, o.id, 'completed');
    await expectStatusRejected(request, o.id, 'preparing', 400, '狀態只能照順序往下走', 'completed');
    await expectStatusRejected(request, o.id, 'pending', 400, '狀態只能照順序往下走', 'completed');
  });

  test('AC-11-5 改成不存在的狀態【被擋下】', async ({ request }) => {
    const o = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await expectStatusRejected(request, o.id, 'cancelled', 400, '沒有這個訂單狀態', 'pending');
  });

  test('AC-11-6 修改不存在的訂單【被擋下】', async ({ request }) => {
    await expectStatusRejected(request, 9999, 'preparing', 404, '找不到這筆訂單', null);
  });

  test('AC-11-7 兩個請求同時接單，只有一個成功【被擋下】', async ({ request }) => {
    const o = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    const results = await Promise.all([apiAdvance(request, o.id, 'preparing'), apiAdvance(request, o.id, 'preparing')]);
    const codes = results.map((r) => r.status()).sort();
    expect(codes).toEqual([200, 400]);
    const loser = results.find((r) => r.status() === 400);
    expect(await loser.json()).toEqual({ error: '這筆訂單已經接單' });
    expect(await countOrders()).toBe(1);
  });
});

test.describe('D3 已售完', () => {
  test('D3-3 繞過畫面點已售完的餐點【被擋下】', async ({ request }) => {
    await setSoldOut(5, true);
    await expectRejected(request, { tableNo: 3, items: [{ id: 5, qty: 1 }] }, '紅茶已售完');
  });
});
