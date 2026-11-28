// Browser tests of the built app. Run `npm run build` first, then `npm run test:browser`.
// Once per computer: `npx playwright install chromium webkit`.
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: 'tests/browser',
  testMatch: '**/*.spec.js',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  timeout: 30000,
  projects: [
    // Chromium is the engine behind the Windows app, WebKit the one behind the Mac app
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
