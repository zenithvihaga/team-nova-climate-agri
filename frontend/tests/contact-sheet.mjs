// Usage: node tests/contact-sheet.mjs <output.png> <columns> <name-prefix> [...prefix]
import { readdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
const [out, columns, ...prefixes] = process.argv.slice(2);
const files = readdirSync('.verify/screens').filter((f) => prefixes.some((p) => f.startsWith(p))).sort();
const cells = files
  .map((f) => `<figure style="margin:0"><img style="width:100%;border:2px solid #f0f" src="data:image/png;base64,${readFileSync(`.verify/screens/${f}`).toString('base64')}"><figcaption style="font:12px sans-serif">${f}</figcaption></figure>`)
  .join('');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.setContent(`<body style="margin:6px;display:grid;grid-template-columns:repeat(${columns},1fr);gap:6px">${cells}</body>`);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log(files.length, 'images');
