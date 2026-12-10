// Sequential frames that demonstrate continuous motion, a crossfade and pointer response.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5373';
mkdirSync('.verify/motion', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(BASE);
await page.waitForSelector('img[data-showing="true"][data-loaded="true"]');
await page.waitForTimeout(1500);
await page.getByRole('button', { name: 'Pause landscapes' }).click();

const region = { x: 0, y: 700, width: 720, height: 200 };
const grab = () => page.screenshot({ clip: region });
const changed = async (a, b) =>
  page.evaluate(async ([x, y]) => {
    const load = async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height).data;
    };
    const [p, q] = [await load(x), await load(y)];
    let count = 0;
    for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 30) count += 1;
    return `${((count / (p.length / 4)) * 100).toFixed(1)}%`;
  }, [a.toString('base64'), b.toString('base64')]);

const frames = [];
for (let i = 0; i < 4; i += 1) {
  frames.push(await grab());
  await page.screenshot({ path: `.verify/motion/idle-${i + 1}.png`, clip: region });
  await page.waitForTimeout(700);
}
console.log('idle motion between frames 0.7s apart:', await changed(frames[0], frames[1]), await changed(frames[1], frames[2]), await changed(frames[2], frames[3]));

await page.getByRole('button', { name: 'Next landscape' }).click();
for (const [i, ms] of [100, 600, 600, 700].entries()) {
  await page.waitForTimeout(ms);
  await page.screenshot({ path: `.verify/motion/xfade-${i + 1}.png` });
}
await page.mouse.move(300, 300);
await page.mouse.move(1100, 420, { steps: 30 });
await page.screenshot({ path: '.verify/motion/zz-pointer.png' });
console.log('pointer force:', await page.getByTestId('living-canvas').getAttribute('data-pointer'));
await browser.close();
