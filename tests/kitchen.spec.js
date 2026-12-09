/* 廚房端驗收情境：AC-07、AC-08、AC-05 廚房那一側、AC-11-7、AC-11-8、D1、D2 */
const { test, expect } = require('@playwright/test');
const { resetDb, countOrders, getOrderRow, apiCreate, apiAdvance } = require('./helpers');

test.beforeEach(async () => { await resetDb(); });

const todo = (page) => page.locator('#todo .ticket');
const done = (page) => page.locator('#done .ticket');

test.describe('AC-07 新訂單出現在廚房頁', () => {
  test('AC-07-1 新訂單 5 秒內出現【成功】', async ({ page, request }) => {
    await page.goto('/kitchen.html');
    await expect(page.getByText('目前沒有待處理的訂單')).toBeVisible();
    const order = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    const t = todo(page).first();
    await expect(t).toBeVisible();
    await expect(t.locator('.table')).toHaveText('3 號桌');
    await expect(t.locator('.badge')).toHaveText('待接單');
    await expect(t.locator('li')).toHaveText(/牛肉麵\s*×1/);
    await expect(t.locator('.time')).toHaveText(new RegExp(`^#${order.id}・\\d{2}:\\d{2} 送出$`));
    await expect(t.getByRole('button', { name: '接單' })).toBeVisible();
    await expect(page.locator('#todoCount')).toHaveText('1 張');
  });

  test('AC-07-2 依送出時間排列【成功】', async ({ page, request }) => {
    await apiCreate(request, 5, [{ id: 2, qty: 1 }]);
    await apiCreate(request, 2, [{ id: 3, qty: 2 }]);
    await page.goto('/kitchen.html');
    await expect(todo(page)).toHaveCount(2);
    await expect(todo(page).nth(0).locator('.table')).toHaveText('5 號桌');
    await expect(todo(page).nth(0).locator('li')).toHaveText(/餛飩湯\s*×1/);
    await expect(todo(page).nth(1).locator('.table')).toHaveText('2 號桌');
    await expect(todo(page).nth(1).locator('li')).toHaveText(/滷肉飯\s*×2/);
  });

  test('AC-07-3 沒有待處理的訂單【空的】', async ({ page }) => {
    await page.goto('/kitchen.html');
    await expect(page.getByText('目前沒有待處理的訂單')).toBeVisible();
    await expect(page.locator('#todoCount')).toHaveText('0 張');
  });

  test('AC-07-4 廚房頁查詢時網路中斷【出錯】', async ({ page, request }) => {
    await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await apiCreate(request, 4, [{ id: 2, qty: 1 }]);
    await page.goto('/kitchen.html');
    await expect(todo(page)).toHaveCount(2);
    await page.route('**/api/orders', (route) => route.abort());
    await expect(page.getByText('連線中斷，重新連線中')).toBeVisible();
    await expect(todo(page)).toHaveCount(2);
    await page.unroute('**/api/orders');
    await apiCreate(request, 5, [{ id: 3, qty: 1 }]);
    await expect(page.getByText('連線中斷，重新連線中')).toBeHidden();
    await expect(todo(page)).toHaveCount(3);
  });
});

test.describe('AC-05、AC-08 接單、送餐、已完成區', () => {
  test('AC-05-1 廚房接單後卡片變準備中【成功】', async ({ page, request }) => {
    const order = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await page.goto('/kitchen.html');
    await todo(page).first().getByRole('button', { name: '接單' }).click();
    await expect(todo(page).first().locator('.badge')).toHaveText('準備中');
    await expect(todo(page).first().getByRole('button', { name: '已送餐' })).toBeVisible();
    const row = await getOrderRow(order.id);
    expect(row.status).toBe('preparing');
    expect(row.accepted_at).not.toBeNull();
  });

  test('AC-08-1、AC-08-3 送餐後移到已完成區，不能再操作【成功／被擋下】', async ({ page, request }) => {
    const order = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await apiAdvance(request, order.id, 'preparing');
    await page.goto('/kitchen.html');
    await todo(page).first().getByRole('button', { name: '已送餐' }).click();
    await expect(todo(page)).toHaveCount(0);
    await expect(done(page)).toHaveCount(1);
    await expect(done(page).first().locator('.badge')).toHaveText('已完成');
    await expect(done(page).first().getByRole('button')).toHaveCount(0);
    await expect(page.locator('#todoCount')).toHaveText('0 張');
    await expect(page.locator('#doneCount')).toHaveText('1 張');
    const row = await getOrderRow(order.id);
    expect(row.status).toBe('completed');
    expect(row.completed_at).not.toBeNull();
    expect(await countOrders()).toBe(1);
  });

  test('AC-08-2 還沒有已完成的訂單【空的】', async ({ page }) => {
    await page.goto('/kitchen.html');
    await expect(page.getByText('還沒有已完成的訂單')).toBeVisible();
    await expect(page.locator('#doneCount')).toHaveText('0 張');
  });
});

test.describe('AC-11 兩台平板同時操作', () => {
  test('AC-11-7 兩台平板同時接單【被擋下】', async ({ browser, request }) => {
    const order = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    const a = await (await browser.newContext()).newPage();
    const b = await (await browser.newContext()).newPage();
    await a.goto('/kitchen.html');
    await b.goto('/kitchen.html');
    await expect(todo(b).first().getByRole('button', { name: '接單' })).toBeVisible();
    await todo(a).first().getByRole('button', { name: '接單' }).click();
    await expect(todo(a).first().locator('.badge')).toHaveText('準備中');
    await todo(b).first().getByRole('button', { name: '接單' }).click();
    await expect(b.locator('#actionMsg')).toHaveText('這筆訂單已經接單');
    await expect(todo(b).first().locator('.badge')).toHaveText('準備中');
    const first = (await getOrderRow(order.id)).accepted_at;
    expect(first).not.toBeNull();
    expect((await getOrderRow(order.id)).accepted_at).toBe(first);
    expect(await countOrders()).toBe(1);
  });

  test('AC-11-8 兩台平板同時按已送餐【被擋下】', async ({ browser, request }) => {
    const order = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await apiAdvance(request, order.id, 'preparing');
    const a = await (await browser.newContext()).newPage();
    const b = await (await browser.newContext()).newPage();
    await a.goto('/kitchen.html');
    await b.goto('/kitchen.html');
    await expect(todo(b).first().getByRole('button', { name: '已送餐' })).toBeVisible();
    await todo(a).first().getByRole('button', { name: '已送餐' }).click();
    await expect(done(a)).toHaveCount(1);
    await todo(b).first().getByRole('button', { name: '已送餐' }).click();
    await expect(b.locator('#actionMsg')).toHaveText('這筆訂單已經送餐');
    await expect(done(b)).toHaveCount(1);
    await expect(todo(b)).toHaveCount(0);
    expect(await countOrders()).toBe(1);
  });
});

test.describe('D1、D2 第 9 章決定', () => {
  test('D1-1 同一桌送出第二張訂單【成功】', async ({ page, request }) => {
    const first = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await apiAdvance(request, first.id, 'preparing');
    await page.goto('/order.html');
    await page.selectOption('#tableNo', '3');
    await page.getByRole('button', { name: '紅茶 加一份' }).click();
    await page.getByRole('button', { name: '送出訂單' }).click();
    await expect(page).toHaveURL(/status\.html\?id=\d+/);
    const secondId = Number(new URL(page.url()).searchParams.get('id'));
    expect(secondId).not.toBe(first.id);
    await expect(page.locator('#orderTotal')).toHaveText('NT$30');
    const firstRow = await getOrderRow(first.id);
    expect(firstRow).toMatchObject({ status: 'preparing', total: 180 });
    expect(firstRow.order_items).toHaveLength(1);

    await page.goto('/kitchen.html');
    await expect(todo(page)).toHaveCount(2);
    await expect(todo(page).nth(0).locator('.table')).toHaveText('3 號桌');
    await expect(todo(page).nth(0).getByRole('button', { name: '已送餐' })).toBeVisible();
    await expect(todo(page).nth(1).locator('.table')).toHaveText('3 號桌');
    await expect(todo(page).nth(1).getByRole('button', { name: '接單' })).toBeVisible();
  });

  test('D2-1 廚房頁沒有退回、取消的操作【被擋下】', async ({ page, request }) => {
    const a = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await apiCreate(request, 4, [{ id: 2, qty: 1 }]);
    await apiAdvance(request, a.id, 'preparing');
    await page.goto('/kitchen.html');
    await expect(todo(page)).toHaveCount(2);
    await expect(page.getByRole('button', { name: /退回|取消/ })).toHaveCount(0);
    const res = await apiAdvance(request, a.id, 'cancelled');
    expect(res.status()).toBe(400);
    expect((await getOrderRow(a.id)).status).toBe('preparing');
    expect(await countOrders()).toBe(2);
  });
});
