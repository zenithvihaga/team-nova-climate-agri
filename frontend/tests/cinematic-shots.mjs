// Visual review captures for the public experience. Usage: node tests/cinematic-shots.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5373';
const OUT = '.verify/cinematic';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];

async function open(viewport, theme = 'dark') {
  const context = await browser.newContext({ viewport });
  await context.addInitScript((value) => localStorage.setItem('team_nova_theme_preference', value), theme);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.goto(BASE);
  await page.waitForSelector('img[data-showing="true"][data-loaded="true"]', { timeout: 30000 });
  await page.waitForTimeout(1800);
  return { context, page };
}
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const next = async (page) => {
  await page.getByRole('button', { name: 'Next landscape' }).click();
  await page.waitForTimeout(2600);
};

const desktop = await open({ width: 1440, height: 900 });
const p = desktop.page;
await p.getByRole('button', { name: 'Pause landscapes' }).click();
await shot(p, '01-tea-dark');
for (const name of ['02-paddy-coconut', '03-vegetable', '04-highland', '05-paddy-maize', '06-reservoir', '07-living-field']) {
  await next(p);
  await shot(p, name);
}
await next(p);
await p.locator('[data-menu="platform"]').hover();
await p.waitForTimeout(700);
await shot(p, '08-menu-platform');
await p.locator('[data-menu="explore"]').hover();
await p.waitForTimeout(700);
await shot(p, '09-menu-explore');
await p.keyboard.press('Escape');
await p.mouse.move(700, 880);
await p.getByTestId('language-trigger').first().click();
await p.waitForTimeout(600);
await shot(p, '10-language');
await p.keyboard.press('Escape');
await p.getByRole('button', { name: 'Environment', exact: true }).click();
await p.waitForTimeout(700);
await shot(p, '11-environment-panel');
await p.getByRole('button', { name: 'Close environment controls' }).click();
const setEnv = async (label, value) => {
  await p.getByRole('button', { name: 'Environment', exact: true }).click();
  await p.getByTestId('environment-panel').getByRole('button', { name: new RegExp(label) }).first().click();
  await p.getByRole('option', { name: value, exact: true }).click();
  await p.getByRole('button', { name: 'Close environment controls' }).click();
};
await setEnv('Time of day', 'Night');
await p.waitForTimeout(3500);
await shot(p, '12-night');
await setEnv('Time of day', 'Midday');
await setEnv('Weather', 'Thunderstorm');
await p.waitForTimeout(3500);
await shot(p, '13-storm');
await p.mouse.move(380, 420, { steps: 20 });
await p.waitForTimeout(300);
await shot(p, '14-pointer');
await desktop.context.close();

const light = await open({ width: 1440, height: 900 }, 'light');
await shot(light.page, '15-tea-light');
await light.page.locator('#heritage').scrollIntoViewIfNeeded();
await light.page.evaluate(() => document.querySelector('#heritage').scrollIntoView());
await light.page.waitForTimeout(1500);
await shot(light.page, '16-heritage-light');
await light.context.close();

for (const [width, height] of [[390, 780], [320, 700]]) {
  const mobile = await open({ width, height });
  await shot(mobile.page, `17-mobile-${width}`);
  await mobile.page.getByRole('button', { name: 'Menu', exact: true }).click();
  await mobile.page.waitForTimeout(600);
  await shot(mobile.page, `18-mobile-${width}-drawer`);
  await mobile.page.getByRole('button', { name: 'Close menu' }).click();
  await mobile.page.getByRole('button', { name: 'Environment', exact: true }).click();
  await mobile.page.waitForTimeout(700);
  await shot(mobile.page, `19-mobile-${width}-environment`);
  await mobile.context.close();
}
await browser.close();
console.log('errors:', errors.length ? [...new Set(errors)].join(' | ') : 'none');
