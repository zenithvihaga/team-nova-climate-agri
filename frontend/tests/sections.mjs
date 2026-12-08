// Scrolls the homepage section by section and captures what a visitor actually sees.
import { chromium } from 'playwright-core';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5373';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (const [name, viewport, theme] of [['desk-dark', { width: 1440, height: 900 }, 'dark'], ['desk-light', { width: 1440, height: 900 }, 'light'], ['mobile-light', { width: 390, height: 780 }, 'light']]) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript((value) => localStorage.setItem('team_nova_theme_preference', value), theme);
  const page = await context.newPage();
  await page.goto(BASE);
  await page.waitForTimeout(1200);
  const count = await page.locator('[data-testid="home-sections"] > section').count();
  for (let i = 0; i < count; i += 1) {
    await page.locator('[data-testid="home-sections"] > section').nth(i).evaluate((el) => el.scrollIntoView({ behavior: 'instant', block: 'start' }));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `.verify/screens/section-${name}-${String(i + 1).padStart(2, '0')}.png` });
  }
  console.log(name, 'sections:', count);
  await context.close();
}
await browser.close();
