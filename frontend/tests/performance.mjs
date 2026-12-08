// Local measurement of the built app: LCP, CLS, long tasks and animation frame rate.
import { chromium } from 'playwright-core';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5373';
const headless = process.env.HEADED !== '1';
const browser = await chromium.launch({ channel: 'chrome', headless });
for (const [name, viewport, cpu] of [['desktop 1440x900', { width: 1440, height: 900 }, 1], ['mobile 390x780, 4x CPU slowdown', { width: 390, height: 780 }, 4]]) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const session = await context.newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  await page.addInitScript(() => {
    window.__m = { lcp: 0, cls: 0, long: 0 };
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__m.lcp = e.startTime))).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => l.getEntries().forEach((e) => !e.hadRecentInput && (window.__m.cls += e.value))).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((l) => (window.__m.long += l.getEntries().length)).observe({ type: 'longtask', buffered: true });
  });
  await page.goto(BASE);
  await page.waitForTimeout(4000);
  const canvas = page.getByTestId('living-canvas');
  const first = Number(await canvas.getAttribute('data-frame'));
  await page.waitForTimeout(5000);
  const fps = (Number(await canvas.getAttribute('data-frame')) - first) / 5;
  const m = await page.evaluate(() => window.__m);
  console.log(`${name} (${headless ? 'headless' : 'headed'}): LCP ${(m.lcp / 1000).toFixed(2)}s, CLS ${m.cls.toFixed(3)}, long tasks ${m.long}, field ~${fps.toFixed(0)} fps`);
  await context.close();
}
await browser.close();
