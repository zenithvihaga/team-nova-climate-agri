// Collects the English text that is actually rendered in each portal screen (demo data and
// numbers excluded), to drive and audit translation coverage.
// Usage: node tests/assets/collect-strings.mjs <lang: en|si|ta> <out.json>
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5373';
const [lang = 'en', out = '.verify/strings.json'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const found = new Map();

async function collect(page, screen) {
  await page.waitForTimeout(800);
  const texts = await page.evaluate(() => {
    const list = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = node.textContent.replace(/\s+/g, ' ').trim();
      if (text && node.parentElement.getClientRects().length) list.push(text);
    }
    for (const el of document.querySelectorAll('[placeholder]')) list.push(el.getAttribute('placeholder'));
    return list;
  });
  for (const text of texts) {
    if (!/[A-Za-z]{3,}/.test(text) || /NOVA-|@|^\+?\d/.test(text)) continue;
    if (!found.has(text)) found.set(text, screen);
  }
}

for (const [role, persona, tabs] of [
  ['farmer', 'Nimal Perera (Demo)', ['home', 'farm', 'weather', 'tasks', 'doctor', 'explorer', 'disaster', 'impact', 'profile']],
  ['officer', 'Sanduni Jayawardena (Demo Officer)', ['overview', 'map', 'crops', 'farmers', 'weather', 'sms', 'triage', 'supply', 'reports', 'profile']],
]) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${BASE}/signin`);
  if (role === 'officer') await page.getByRole('button', { name: 'Select Agricultural Officer Role' }).click();
  await page.getByText(persona).click();
  await page.waitForURL(`**/${role}/**`);
  for (const tab of tabs) {
    await page.goto(`${BASE}/${role}/${tab}`);
    // The demo persona may prefer another language; force the one being audited.
    await page.evaluate((value) => localStorage.setItem('nova_lang', value), lang);
    await page.reload();
    await collect(page, `${role}/${tab}`);
  }
  await page.close();
}
await browser.close();
writeFileSync(out, JSON.stringify(Object.fromEntries(found), null, 1));
console.log(`${lang}: ${found.size} strings containing Latin words`);
