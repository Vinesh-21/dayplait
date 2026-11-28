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
  // Chromium is the engine behind the Windows app, WebKit the one behind the Mac app. The touch
  // projects are desktop browsers on a computer with a touch screen, never a phone or tablet.
  projects: ['chromium', 'webkit'].flatMap((engine) => {
    const desktop = devices[engine === 'chromium' ? 'Desktop Chrome' : 'Desktop Safari'];
    const touch = (name, viewport) => ({ name, testMatch: '**/touch.spec.js', use: { ...desktop, hasTouch: true, viewport } });
    return [
      { name: engine, testIgnore: '**/touch.spec.js', use: { ...desktop } },
      touch('touch-' + engine, { width: 1366, height: 768 }),
      touch('touch-' + engine + '-narrow', { width: 340, height: 700 }),
    ];
  }),
});
