// Observes the public Google Antigravity homepage for design principles only. Nothing is copied.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

mkdirSync('.verify/reference', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const shot = (name) => page.screenshot({ path: `.verify/reference/${name}.png`, timeout: 60000 });
try {
  await page.goto('https://antigravity.google/', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForTimeout(15000);
  await shot('01-hero');
  await page.mouse.move(400, 420, { steps: 12 });
  await page.waitForTimeout(900);
  await shot('02-pointer-left');
  await page.mouse.move(1100, 600, { steps: 12 });
  await page.waitForTimeout(900);
  await shot('03-pointer-right');
  const nav = await page.evaluate(() =>
    [...document.querySelectorAll('header a, header button, nav a, nav button')]
      .map((el) => ({ text: el.innerText.trim(), x: el.getBoundingClientRect().x, y: el.getBoundingClientRect().y }))
      .filter((e) => e.text && e.y < 90)
  );
  console.log('header items:', nav.map((n) => n.text.replace(/\s+/g, ' ')).join(' | '));
  const trigger = nav.find((n) => /product|use case|resource/i.test(n.text));
  if (trigger) {
    await page.mouse.move(trigger.x + 20, trigger.y + 12, { steps: 8 });
    await page.waitForTimeout(1500);
    await shot('04-nav-hover');
  }
  for (const [i, y] of [900, 1900, 3200].entries()) {
    await page.mouse.wheel(0, y - (i ? [900, 1900, 3200][i - 1] : 0));
    await page.waitForTimeout(2500);
    await shot(`05-scroll-${i + 1}`);
  }
  console.log('canvas elements:', await page.locator('canvas').count());
} catch (error) {
  console.log('reference study stopped:', error.message.split('\n')[0]);
}
await browser.close();
