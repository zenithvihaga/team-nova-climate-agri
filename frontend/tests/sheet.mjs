// Usage: node tests/sheet.mjs <dir> <out.png> <columns> <prefix> [...prefix]
import { readdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
const [dir, out, columns, ...prefixes] = process.argv.slice(2);
const cells = readdirSync(dir).filter((f) => prefixes.some((p) => f.startsWith(p))).sort()
  .map((f) => `<figure style="margin:0"><img style="width:100%;border:2px solid #f0f" src="data:image/png;base64,${readFileSync(`${dir}/${f}`).toString('base64')}"><figcaption style="font:13px sans-serif">${f}</figcaption></figure>`).join('');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.setContent(`<body style="margin:6px;display:grid;grid-template-columns:repeat(${columns},1fr);gap:6px;align-items:start">${cells}</body>`);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
