/* Playwright 設定：測試前自動啟動 npm start，所有測試依序跑（共用同一個資料庫） */
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 6_000 }, // 「5 秒內」：查詢間隔 5 秒加上一次請求，上限 6 秒
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npm start',
    url: 'http://localhost:3000/api/menu',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
