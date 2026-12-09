/* 客人端驗收情境：AC-01～AC-06、AC-09、D3（點餐頁、訂單狀態頁） */
const { test, expect } = require('@playwright/test');
const { resetDb, countOrders, getOrderRow, setSoldOut, setAllSoldOut, apiCreate, apiAdvance, pick } = require('./helpers');

test.beforeEach(async () => { await resetDb(); });

const submit = (page) => page.getByRole('button', { name: /送出訂單|送出中/ });

test.describe('AC-01 菜單的載入中、成功、空的、出錯', () => {
  test('AC-01-1 菜單載入成功【成功】', async ({ page }) => {
    let release;
    const gate = new Promise((r) => { release = r; });
    await page.route('**/api/menu', async (route) => { await gate; await route.continue(); });
    await page.goto('/order.html');
    await expect(page.getByText('菜單載入中')).toBeVisible();
    release();
    const items = page.locator('.menu-item');
    await expect(items).toHaveCount(5);
    const expected = [['牛肉麵', 'NT$180'], ['餛飩湯', 'NT$90'], ['滷肉飯', 'NT$60'], ['燙青菜', 'NT$50'], ['紅茶', 'NT$30']];
    for (let i = 0; i < 5; i++) {
      await expect(items.nth(i).locator('.name')).toHaveText(expected[i][0]);
      await expect(items.nth(i).locator('.price')).toHaveText(expected[i][1]);
      await expect(items.nth(i).locator('.qty')).toHaveText('0');
      await expect(items.nth(i).getByRole('button', { name: /減一份/ })).toBeDisabled();
    }
    await expect(page.locator('#tableNo')).toHaveValue('');
    await expect(page.locator('#tableNo option')).toHaveText(['請選擇桌號', ...Array.from({ length: 10 }, (_, i) => `${i + 1} 號桌`)]);
  });

  test('AC-01-2 菜單是空的【空的】', async ({ page }) => {
    await page.route('**/api/menu', (route) => route.fulfill({ json: [] }));
    await page.goto('/order.html');
    await expect(page.getByText('今天的餐點都賣完了')).toBeVisible();
    await expect(submit(page)).toBeDisabled();
  });

  test('AC-01-3 菜單載入失敗【出錯】', async ({ page }) => {
    await page.route('**/api/menu', (route) => route.abort());
    await page.goto('/order.html');
    await expect(page.getByText('菜單載入失敗')).toBeVisible();
    await expect(page.getByText('連不上伺服器，請確認網路後再試一次。')).toBeVisible();
    await expect(page.getByRole('button', { name: '重試' })).toBeVisible();
    await expect(submit(page)).toBeDisabled();
  });

  test('AC-01-4 載入失敗後按重試【成功】', async ({ page }) => {
    await page.route('**/api/menu', (route) => route.abort());
    await page.goto('/order.html');
    await expect(page.getByText('菜單載入失敗')).toBeVisible();
    await page.unroute('**/api/menu');
    let release;
    const gate = new Promise((r) => { release = r; });
    await page.route('**/api/menu', async (route) => { await gate; await route.continue(); });
    await page.getByRole('button', { name: '重試' }).click();
    await expect(page.getByText('菜單載入中')).toBeVisible();
    release();
    await expect(page.locator('.menu-item')).toHaveCount(5);
  });
});

test.describe('AC-02 還沒選餐點時「送出訂單」停用', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/order.html');
    await expect(page.locator('.menu-item')).toHaveCount(5);
  });

  test('AC-02-1 還沒選任何餐點【空的】', async ({ page }) => {
    await page.selectOption('#tableNo', '3');
    await expect(page.locator('#sumCount')).toHaveText('還沒選餐點');
    await expect(page.locator('#sumTotal')).toHaveText('NT$0');
    await expect(submit(page)).toBeDisabled();
  });

  test('AC-02-2 選了一項餐點【成功】', async ({ page }) => {
    await pick(page, null, { 牛肉麵: 1 });
    await expect(page.getByLabel('牛肉麵 數量')).toHaveText('1');
    await expect(page.locator('#sumCount')).toHaveText('已選 1 份');
    await expect(page.locator('#sumTotal')).toHaveText('NT$180');
    await expect(submit(page)).toBeEnabled();
  });

  test('AC-02-3 合計金額即時更新（兩種餐點）【成功】', async ({ page }) => {
    await pick(page, null, { 牛肉麵: 1, 紅茶: 2 });
    await expect(page.locator('#sumCount')).toHaveText('已選 3 份');
    await expect(page.locator('#sumTotal')).toHaveText('NT$240');
  });

  test('AC-02-4 合計金額即時更新（三種餐點）【成功】', async ({ page }) => {
    await pick(page, null, { 滷肉飯: 2, 燙青菜: 1, 餛飩湯: 1 });
    await expect(page.locator('#sumCount')).toHaveText('已選 4 份');
    await expect(page.locator('#sumTotal')).toHaveText('NT$260');
  });

  test('AC-02-5 把數量全部減到 0【空的】', async ({ page }) => {
    await pick(page, null, { 牛肉麵: 1 });
    await page.getByRole('button', { name: '牛肉麵 減一份' }).click();
    await expect(page.getByLabel('牛肉麵 數量')).toHaveText('0');
    await expect(page.locator('#sumCount')).toHaveText('還沒選餐點');
    await expect(page.locator('#sumTotal')).toHaveText('NT$0');
    await expect(submit(page)).toBeDisabled();
  });

  test('AC-02-6 單項到 20 份不能再加【被擋下】', async ({ page }) => {
    await pick(page, null, { 牛肉麵: 20 });
    await expect(page.getByRole('button', { name: '牛肉麵 加一份' })).toBeDisabled();
    await expect(page.getByLabel('牛肉麵 數量')).toHaveText('20');
    await expect(page.locator('#sumTotal')).toHaveText('NT$3600');
    expect(await countOrders()).toBe(0);
  });
});

test.describe('AC-03 沒選桌號就送出', () => {
  test('AC-03-1 沒選桌號就按送出【被擋下】', async ({ page }) => {
    const posts = [];
    page.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url()); });
    await page.goto('/order.html');
    await pick(page, null, { 牛肉麵: 1 });
    await submit(page).click();
    await expect(page.locator('#tableErr')).toBeVisible();
    await expect(page.locator('#tableErr')).toHaveText('請選擇桌號');
    await expect(page.locator('#tableNo')).toHaveClass(/error/);
    await expect(page).toHaveURL(/order\.html/);
    await expect(page.getByLabel('牛肉麵 數量')).toHaveText('1');
    expect(posts).toHaveLength(0);
    expect(await countOrders()).toBe(0);
  });

  test('AC-03-2 補選桌號後送出【成功】', async ({ page }) => {
    await page.goto('/order.html');
    await pick(page, null, { 牛肉麵: 1 });
    await submit(page).click();
    await expect(page.locator('#tableErr')).toBeVisible();
    await page.selectOption('#tableNo', '3');
    await expect(page.locator('#tableErr')).toBeHidden();
    await submit(page).click();
    await expect(page).toHaveURL(/status\.html\?id=\d+/);
  });
});

test.describe('AC-04 送出成功後顯示訂單', () => {
  test('AC-04-1 送出一筆訂單【成功】', async ({ page }) => {
    await page.goto('/order.html');
    await pick(page, 3, { 牛肉麵: 1 });
    await page.route('**/api/orders', async (route) => { await new Promise((r) => setTimeout(r, 300)); await route.continue(); });
    await submit(page).click();
    await expect(page.getByRole('button', { name: '送出中' })).toBeDisabled();
    await expect(page).toHaveURL(/status\.html\?id=\d+/);
    const id = Number(new URL(page.url()).searchParams.get('id'));
    await expect(page.locator('#statusBadge')).toHaveText('待接單');
    await expect(page.locator('#statusText')).toHaveText('訂單已送出，等廚房接單');
    await expect(page.locator('#orderNo')).toHaveText(`訂單編號 #${id}`);
    await expect(page.getByText(/^3 號桌・\d{2}:\d{2} 送出$/)).toBeVisible();
    await expect(page.locator('.rows .r').first()).toHaveText(/牛肉麵 ×1\s*NT\$180/);
    await expect(page.locator('#orderTotal')).toHaveText('NT$180');
    const row = await getOrderRow(id);
    expect(row).toMatchObject({ table_no: 3, status: 'pending', total: 180 });
    expect(row.order_items).toHaveLength(1);
    expect(row.order_items[0]).toMatchObject({ name: '牛肉麵', price: 180, qty: 1 });
  });

  test('AC-04-2 多品項訂單由後端重算金額【成功】', async ({ page }) => {
    await page.goto('/order.html');
    await pick(page, 5, { 牛肉麵: 1, 紅茶: 2 });
    await submit(page).click();
    await expect(page).toHaveURL(/status\.html\?id=\d+/);
    await expect(page.locator('.rows .r').nth(0)).toHaveText(/牛肉麵 ×1\s*NT\$180/);
    await expect(page.locator('.rows .r').nth(1)).toHaveText(/紅茶 ×2\s*NT\$60/);
    await expect(page.locator('#orderTotal')).toHaveText('NT$240');
    const id = Number(new URL(page.url()).searchParams.get('id'));
    expect((await getOrderRow(id)).total).toBe(240);
  });

  test('AC-04-3 連按兩次送出【被擋下】', async ({ page }) => {
    await page.goto('/order.html');
    await pick(page, 3, { 牛肉麵: 1 });
    await page.route('**/api/orders', async (route) => { await new Promise((r) => setTimeout(r, 500)); await route.continue(); });
    await submit(page).dblclick();
    await expect(page).toHaveURL(/status\.html\?id=\d+/);
    await page.waitForTimeout(1000);
    expect(await countOrders()).toBe(1);
  });

  test('AC-04-4 重新整理訂單狀態頁【成功】', async ({ page, request }) => {
    const order = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await page.goto(`/status.html?id=${order.id}`);
    await expect(page.locator('#orderNo')).toHaveText(`訂單編號 #${order.id}`);
    await page.reload();
    await expect(page.locator('#orderNo')).toHaveText(`訂單編號 #${order.id}`);
    await expect(page.locator('#statusText')).toHaveText('訂單已送出，等廚房接單');
    await expect(page.locator('#orderTotal')).toHaveText('NT$180');
  });

  test('AC-04-5 打開不存在的訂單編號【空的】', async ({ page, request }) => {
    await page.goto('/status.html?id=9999');
    await expect(page.getByText('找不到這筆訂單')).toBeVisible();
    await page.getByRole('link', { name: '回到點餐頁' }).click();
    await expect(page).toHaveURL(/order\.html/);
    const res = await request.get('/api/orders/9999');
    expect(res.status()).toBe(404);
    expect(await res.json()).toEqual({ error: '找不到這筆訂單' });
  });

  for (const url of ['/status.html', '/status.html?id=abc']) {
    test(`AC-04-6 網址沒有訂單編號或編號不是數字：${url}【被擋下】`, async ({ page }) => {
      await page.goto(url);
      await expect(page.getByText('找不到這筆訂單')).toBeVisible();
      await expect(page.getByRole('link', { name: '回到點餐頁' })).toBeVisible();
      expect(await countOrders()).toBe(0);
    });
  }
});

test.describe('AC-05、AC-06 狀態頁跟著廚房更新', () => {
  test('AC-05-1 廚房接單後 5 秒內顯示準備中【成功】', async ({ page, request }) => {
    const order = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await page.goto(`/status.html?id=${order.id}`);
    await expect(page.locator('#statusText')).toHaveText('訂單已送出，等廚房接單');
    expect((await apiAdvance(request, order.id, 'preparing')).status()).toBe(200);
    await expect(page.locator('#statusBadge')).toHaveText('準備中');
    await expect(page.locator('#statusText')).toHaveText('準備中');
    await expect(page.locator('.steps .s.on')).toHaveCount(2);
    expect((await getOrderRow(order.id)).accepted_at).not.toBeNull();
  });

  test('AC-05-2 狀態頁查詢時網路中斷【出錯】', async ({ page, request }) => {
    const order = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await page.goto(`/status.html?id=${order.id}`);
    await expect(page.locator('#statusText')).toHaveText('訂單已送出，等廚房接單');
    await page.route('**/api/orders/*', (route) => route.abort());
    await expect(page.getByText('連線中斷，重新連線中')).toBeVisible();
    await expect(page.locator('#statusText')).toHaveText('訂單已送出，等廚房接單');
    await page.unroute('**/api/orders/*');
    await apiAdvance(request, order.id, 'preparing');
    await expect(page.getByText('連線中斷，重新連線中')).toBeHidden();
    await expect(page.locator('#statusText')).toHaveText('準備中');
  });

  test('AC-05-3 客人端不能改狀態【被擋下】', async ({ page, request }) => {
    const order = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await page.goto(`/status.html?id=${order.id}`);
    await expect(page.locator('#statusText')).toBeVisible();
    await expect(page.locator('button')).toHaveCount(0);
    expect((await getOrderRow(order.id)).status).toBe('pending');
    expect(await countOrders()).toBe(1);
  });

  test('AC-06-1 廚房送餐完成【成功】', async ({ page, request }) => {
    const order = await apiCreate(request, 3, [{ id: 1, qty: 1 }]);
    await apiAdvance(request, order.id, 'preparing');
    await page.goto(`/status.html?id=${order.id}`);
    await expect(page.locator('#statusText')).toHaveText('準備中');
    await apiAdvance(request, order.id, 'completed');
    await expect(page.locator('#statusText')).toHaveText('訂單已完成，請到櫃檯結帳 NT$180');
    await expect(page.locator('.steps .s.on')).toHaveCount(3);
    const gets = [];
    page.on('request', (r) => { if (r.url().includes('/api/orders/')) gets.push(r.url()); });
    await page.waitForTimeout(6000);
    expect(gets).toHaveLength(0); // 停止查詢
    expect((await getOrderRow(order.id)).completed_at).not.toBeNull();
    await page.getByRole('link', { name: '再點一張' }).click();
    await expect(page).toHaveURL(/order\.html/);
  });
});

test.describe('AC-09 送出時連不上後端', () => {
  test('AC-09-1、AC-09-2 送出失敗保留內容，恢復後再送【出錯→成功】', async ({ page }) => {
    await page.goto('/order.html');
    await pick(page, 3, { 牛肉麵: 1, 紅茶: 2 });
    await page.route('**/api/orders', (route) => route.abort());
    await submit(page).click();
    await expect(page.getByText('送出失敗，請再試一次')).toBeVisible();
    await expect(page.locator('#tableNo')).toHaveValue('3');
    await expect(page.getByLabel('牛肉麵 數量')).toHaveText('1');
    await expect(page.getByLabel('紅茶 數量')).toHaveText('2');
    await expect(page.locator('#sumTotal')).toHaveText('NT$240');
    await expect(page.getByRole('button', { name: '送出訂單' })).toBeEnabled();
    expect(await countOrders()).toBe(0);

    await page.unroute('**/api/orders');
    await submit(page).click();
    await expect(page).toHaveURL(/status\.html\?id=\d+/);
    expect(await countOrders()).toBe(1);
  });

  test('AC-09-3 後端回 400 時顯示原因【被擋下】', async ({ page }) => {
    await page.goto('/order.html');
    await pick(page, 3, { 牛肉麵: 1 });
    await page.route('**/api/orders', (route) => route.fulfill({ status: 400, json: { error: '請至少選一項餐點' } }));
    await submit(page).click();
    await expect(page.locator('#submitErr')).toHaveText('請至少選一項餐點');
    await expect(page.locator('#tableNo')).toHaveValue('3');
    await expect(page.getByLabel('牛肉麵 數量')).toHaveText('1');
    expect(await countOrders()).toBe(0);
  });
});

test.describe('D3 單一餐點已售完', () => {
  test('D3-1 有一項已售完【成功】', async ({ page }) => {
    await setSoldOut(5, true);
    await page.goto('/order.html');
    const tea = page.locator('.menu-item', { hasText: '紅茶' });
    await expect(tea.getByText('已售完')).toBeVisible();
    await expect(page.getByRole('button', { name: '紅茶 加一份' })).toBeDisabled();
    for (const name of ['牛肉麵', '餛飩湯', '滷肉飯', '燙青菜']) {
      await expect(page.getByRole('button', { name: `${name} 加一份` })).toBeEnabled();
    }
  });

  test('D3-2 五項全部已售完【空的】', async ({ page }) => {
    await setAllSoldOut(true);
    await page.goto('/order.html');
    await expect(page.getByText('今天的餐點都賣完了')).toBeVisible();
    await expect(submit(page)).toBeDisabled();
  });

  test('D3-4 選好之後才被設成已售完【被擋下】', async ({ page }) => {
    await page.goto('/order.html');
    await pick(page, 3, { 牛肉麵: 1, 紅茶: 2 });
    await setSoldOut(5, true);
    await submit(page).click();
    await expect(page.locator('#submitErr')).toHaveText('紅茶已售完，已從你的餐點中移除');
    await expect(page.locator('.menu-item', { hasText: '紅茶' }).getByText('已售完')).toBeVisible();
    await expect(page.getByLabel('紅茶 數量')).toHaveText('0');
    await expect(page.getByLabel('牛肉麵 數量')).toHaveText('1');
    await expect(page.locator('#sumTotal')).toHaveText('NT$180');
    expect(await countOrders()).toBe(0);
  });

  test('D3-5 恢復供應【成功】', async ({ page }) => {
    await setSoldOut(5, true);
    await page.goto('/order.html');
    await expect(page.getByRole('button', { name: '紅茶 加一份' })).toBeDisabled();
    await setSoldOut(5, false);
    await page.reload();
    await expect(page.locator('.menu-item', { hasText: '紅茶' }).getByText('已售完')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '紅茶 加一份' })).toBeEnabled();
  });
});
