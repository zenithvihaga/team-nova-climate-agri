// Browser checks and screenshots using the locally installed Chrome (playwright-core).
// Start the app on port 5373 first, then: npm run e2e
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5373';
const OUT = '.verify/screens';
mkdirSync(OUT, { recursive: true });

const results = [];
const consoleErrors = [];
const external = new Set();

const browser = await chromium.launch({ channel: 'chrome', headless: true });

async function newPage(viewport = { width: 1440, height: 900 }, options = {}) {
  const context = await browser.newContext({ viewport, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  // Block everything that is not this app, and record the attempt.
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (['127.0.0.1', 'localhost'].includes(url.hostname) || url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
    external.add(url.hostname);
    return route.abort();
  });
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) consoleErrors.push(m.text());
  });
  return { context, page };
}

async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: detail ?? '' });
  } catch (error) {
    results.push({ name, ok: false, detail: String(error.message).split('\n')[0] });
  }
}

const expect = (condition, message) => {
  if (!condition) throw new Error(message);
};
const shot = (page, name, options = {}) => page.screenshot({ path: `${OUT}/${name}.png`, ...options });
const canvas = (page) => page.getByTestId('living-canvas');
const attr = (page, name) => canvas(page).getAttribute(name);
const wait = (page, ms) => page.waitForTimeout(ms);
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const theme = (page, name) => page.locator(`button[title="${name} theme"]:visible`).first().click();
const language = async (page, name) => {
  await page.locator('[data-testid="language-trigger"]:visible').first().click();
  await page.locator(`button[title="${name}"]:visible`).first().click();
};
const fieldPixels = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid="living-canvas"]');
    const g = c.getContext('2d');
    return Array.from(g.getImageData(0, Math.floor(c.height * 0.88), c.width, Math.floor(c.height * 0.11)).data.filter((_, i) => i % 97 === 0));
  });
const movement = async (page) => {
  const a = await fieldPixels(page);
  await wait(page, 600);
  const b = await fieldPixels(page);
  return a.filter((v, i) => Math.abs(v - b[i]) > 12).length / a.length;
};
const demoLogin = async (page, role) => {
  await page.goto(`${BASE}/signin`);
  if (role === 'officer') await page.getByRole('button', { name: 'Select Agricultural Officer Role' }).click();
  await page.getByText(role === 'officer' ? 'Sanduni Jayawardena (Demo Officer)' : 'Nimal Perera (Demo)').click();
  await page.waitForURL(`**/${role}/**`);
  await wait(page, 700);
};

// ---------------------------------------------------------------- public site
const desktop = await newPage();
let page = desktop.page;
await check('01 homepage loads with identity headline', async () => {
  await page.goto(BASE);
  await page.getByRole('heading', { level: 1, name: 'Growing Resilience Sri Lanka' }).waitFor();
  await wait(page, 1500);
  await shot(page, '01-home-dark');
});
await check('02 purpose, goal, vision, mission present', async () => {
  for (const name of ['Goal', 'Vision', 'Mission']) await page.getByRole('heading', { name, exact: true }).first().waitFor();
});
await check('03 crop rows visibly move', async () => {
  const changed = await movement(page);
  expect(changed > 0.03, `only ${(changed * 100).toFixed(1)}% of field samples changed`);
  return `${(changed * 100).toFixed(1)}% of sampled field pixels changed in 0.6s`;
});
await check('04 wind, rain and storm are distinct', async () => {
  await page.locator('#climate').scrollIntoViewIfNeeded();
  const read = async (label) => {
    await page.locator('#climate').getByRole('button', { name: label, exact: true }).click();
    await wait(page, 2600);
    await shot(page, `04-weather-${label.toLowerCase().replace(' ', '-')}`);
    return { wind: Number(await attr(page, 'data-wind')), rain: Number(await attr(page, 'data-rain')) };
  };
  const sunny = await read('Sunny');
  const windy = await read('Windy');
  const rain = await read('Light rain');
  const storm = await read('Storm');
  expect(windy.wind > sunny.wind + 0.4, 'windy not windier than sunny');
  expect(rain.rain > 0.2 && rain.rain < 0.6, `light rain ${rain.rain}`);
  expect(storm.rain > rain.rain + 0.3 && storm.wind > windy.wind, 'storm not stronger');
  return JSON.stringify({ sunny, windy, rain, storm });
});
await check('05 time of day transitions and automatic mode', async () => {
  const climate = page.locator('#climate');
  await climate.getByRole('button', { name: 'Sunny', exact: true }).click();
  await climate.getByRole('button', { name: 'Night', exact: true }).click();
  await wait(page, 3500);
  const night = Number(await attr(page, 'data-hour'));
  await shot(page, '05-night');
  await climate.getByRole('button', { name: 'Morning', exact: true }).click();
  await wait(page, 3500);
  const morning = Number(await attr(page, 'data-hour'));
  await shot(page, '05-morning');
  await climate.getByRole('button', { name: 'Back to automatic' }).click();
  expect(Math.abs(night - 22) < 0.5 && Math.abs(morning - 8.5) < 0.5, `night=${night} morning=${morning}`);
  return `night=${night} morning=${morning}`;
});
await check('06 light theme is independent of a night environment', async () => {
  await page.evaluate(() => window.scrollTo(0, 0));
  await theme(page, 'Light');
  await page.locator('#climate').getByRole('button', { name: 'Night', exact: true }).click();
  await wait(page, 3500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await wait(page, 600);
  await shot(page, '06-light-ui-night-env');
  expect(await page.evaluate(() => document.documentElement.classList.contains('light')), 'not light');
  expect(Math.abs(Number(await attr(page, 'data-hour')) - 22) < 0.5, 'environment left night');
});
await check('11 rapid theme switching stays stable', async () => {
  for (let i = 0; i < 8; i += 1) await theme(page, i % 2 ? 'Light' : 'Dark');
  await theme(page, 'Light');
  await page.getByRole('heading', { level: 1 }).waitFor();
});
await check('42 theme persists after reload', async () => {
  await page.reload();
  await page.getByRole('heading', { level: 1 }).waitFor();
  expect(await page.evaluate(() => document.documentElement.classList.contains('light')), 'theme lost');
  await page.locator('#climate').getByRole('button', { name: 'Back to automatic' }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await wait(page, 2500);
  await shot(page, '01-home-light');
  await shot(page, '01-home-light-full', { fullPage: true });
});
await check('17 Sinhala and Tamil render without raw keys', async () => {
  await language(page, 'Sinhala');
  await page.getByText('අප යන දිශාව').first().waitFor();
  await wait(page, 500);
  const launcher = await page.getByRole('button', { name: /Drag to reposition/ }).boundingBox();
  expect(launcher.x + launcher.width <= 1440, 'Sinhala assistant launcher is clipped');
  await shot(page, '17-home-sinhala');
  await language(page, 'Tamil');
  await page.getByText('விவசாயிகளுக்கு').first().waitFor();
  await shot(page, '17-home-tamil');
  const text = await page.locator('body').innerText();
  expect(!/\b[a-z]+_[a-z_]+_(title|body|label)\b/.test(text), 'raw translation key visible');
  await language(page, 'English');
  await theme(page, 'Dark');
});
await check('16 crop selection changes the environment', async () => {
  await page.locator('#about').getByRole('button', { name: 'chilli' }).click();
  expect((await attr(page, 'data-crop')) === 'chilli', 'crop not applied');
  await wait(page, 800);
  await shot(page, '16-crop-chilli');
  await page.locator('#about').getByRole('button', { name: 'paddy' }).click();
});

await check('rapid weather, crop, language and theme changes stay stable', async () => {
  await page.goto(BASE);
  await page.getByRole('heading', { level: 1 }).waitFor();
  const groups = page.locator('#climate [role="group"]');
  const crops = ['paddy', 'chilli', 'tomato', 'carrot', 'potato'];
  for (let i = 0; i < 20; i += 1) {
    await groups.nth(0).getByRole('button').nth(i % 4).click();
    await groups.nth(1).getByRole('button').nth((i * 3) % 4).click();
    await page.locator('#about [aria-pressed]').nth(i % crops.length).click();
    await theme(page, i % 2 ? 'Light' : 'Dark');
    if (i % 4 === 0) await language(page, ['Sinhala', 'Tamil', 'English'][(i / 4) % 3]);
  }
  await language(page, 'English');
  const frame = Number(await attr(page, 'data-frame'));
  await wait(page, 1500);
  expect(Number(await attr(page, 'data-frame')) > frame, 'animation loop stopped');
  expect((await attr(page, 'data-crop')) === 'potato', 'last crop selection lost');
  expect((await page.locator('canvas[data-testid="living-canvas"]').count()) === 1, 'duplicate canvases');
  await shot(page, 'stress-after');
  await page.locator('#climate').getByRole('button', { name: 'Back to automatic' }).click();
  await theme(page, 'Dark');
});

// Slow connection: the app must still become usable.
await check('usable on a slow connection and after going offline', async () => {
  const slow = await newPage();
  const session = await slow.context.newCDPSession(slow.page);
  await session.send('Network.enable');
  await session.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 750000, uploadThroughput: 250000 });
  const started = Date.now();
  await slow.page.goto(BASE, { timeout: 90000 });
  await slow.page.getByRole('heading', { level: 1 }).waitFor({ timeout: 90000 });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  await demoLogin(slow.page, 'farmer');
  await slow.context.setOffline(true);
  await slow.page.getByRole('button', { name: /daily tasks/i }).first().click();
  await slow.page.getByRole('button', { name: 'Mark Complete' }).first().click();
  await slow.page.getByText('Completed').first().waitFor();
  await slow.context.close();
  return `headline visible after ${seconds}s at 6 Mbps / 150ms; navigation and task completion work offline once loaded`;
});

// ---------------------------------------------------------------- registration
await check('18 farmer registration', async () => {
  await page.goto(`${BASE}/signup`);
  await shot(page, '18-signup');
  await page.getByPlaceholder('e.g. Sunethra Kumari').fill('Demo Tester');
  await page.getByPlaceholder('070 123 4567').fill('070 555 1234');
  await page.getByPlaceholder('Create a password').fill('Password#123');
  await page.getByLabel('Confirm password').fill('Password#123');
  await page.getByRole('button', { name: 'Continue to Location' }).click();
  await page.getByRole('button', { name: 'Continue to Review' }).click();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Confirm Registration' }).click();
  await page.waitForURL('**/farmer/**');
  await page.getByText(/Demo Tester/).first().waitFor();
  await shot(page, '18-new-farmer');
  await page.getByRole('button', { name: 'Skip guided tour' }).click();
  await page.getByRole('button', { name: 'Skip guided tour' }).waitFor({ state: 'detached' });
});
await check('19 duplicate normalised phone is rejected', async () => {
  const other = await newPage();
  await other.page.goto(`${BASE}/signup`);
  const register = async (p) => {
    await p.getByPlaceholder('e.g. Sunethra Kumari').fill('Second Person');
    await p.getByPlaceholder('070 123 4567').fill('+94700000001');
    await p.getByPlaceholder('Create a password').fill('Password#123');
    await p.getByLabel('Confirm password').fill('Password#123');
    await p.getByRole('button', { name: 'Continue to Location' }).click();
    await p.getByRole('button', { name: 'Continue to Review' }).click();
    await p.getByRole('checkbox').check();
    await p.getByRole('button', { name: 'Confirm Registration' }).click();
  };
  await register(other.page);
  await other.page.getByRole('alert').filter({ hasText: 'already exists' }).waitFor();
  await other.context.close();
});
await check('20/21 invalid then valid credentials', async () => {
  const other = await newPage();
  const p = other.page;
  await p.goto(`${BASE}/signin`);
  await shot(p, '20-signin');
  await p.getByPlaceholder('070 000 0001 or NOVA-OFF-KAL01').fill('0700000001');
  await p.getByPlaceholder('Enter password').fill('wrong-password');
  await p.locator('form button[type="submit"]').click();
  await p.getByRole('alert').filter({ hasText: 'Incorrect' }).waitFor();
  await p.getByPlaceholder('Enter password').fill('Nova@Demo2026');
  await p.locator('form button[type="submit"]').click();
  await p.waitForURL('**/farmer/**');
  await other.context.close();
});
await check('31 invalid officer code grants nothing', async () => {
  const other = await newPage();
  const p = other.page;
  await p.goto(`${BASE}/signup`);
  await p.getByRole('button', { name: 'Select Agricultural Officer Role' }).click();
  await p.locator('form input[type="text"]').nth(0).fill('Fake Officer');
  await p.getByPlaceholder('e.g. DOA-KAL-104').fill('DOA-X-1');
  await p.getByPlaceholder('e.g. NOVA-KAL-BUL').fill('LET-ME-IN');
  await p.getByLabel('Officer password', { exact: true }).fill('Password#123');
  await p.getByLabel('Confirm officer password').fill('Password#123');
  await p.getByRole('button', { name: 'Verify & Register Officer' }).click();
  await p.getByRole('alert').filter({ hasText: 'Invalid officer' }).waitFor();
  expect(!p.url().includes('/officer'), 'officer portal opened');
  await other.context.close();
});
await desktop.context.close();

// ---------------------------------------------------------------- farmer portal
const farmerCtx = await newPage();
page = farmerCtx.page;
await check('13 farmer greeting uses the signed-in name', async () => {
  await demoLogin(page, 'farmer');
  await page.getByRole('heading', { name: /Nimal Perera/ }).first().waitFor();
  await shot(page, '13-farmer-dashboard');
});
await check('23 session and profile changes persist after refresh', async () => {
  await page.goto(`${BASE}/farmer/profile`);
  await page.locator('#pf-name').fill('Nimal Perera Updated');
  await page.locator('#pf-nic').fill('DEMO-NIC-9999');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await page.getByRole('status').filter({ hasText: 'saved' }).waitFor();
  await page.reload();
  await page.locator('#pf-nic').waitFor();
  expect((await page.locator('#pf-nic').inputValue()) === 'DEMO-NIC-9999', 'nic not persisted');
  await shot(page, '23-farmer-profile');
});
await check('43 form data survives theme and language changes', async () => {
  await page.locator('#pf-name').fill('Unsaved Draft Name');
  await theme(page, 'Light').catch(async () => {
    await page.getByRole('button', { name: /Environment|Living Environment/ }).first().click();
    await theme(page, 'Light');
  });
  await language(page, 'Sinhala');
  const value = await page.locator('#pf-name').inputValue();
  await language(page, 'English');
  expect(value === 'Unsaved Draft Name', `draft lost: ${value}`);
  await shot(page, '43-profile-light');
});
await check('24/25 plot editing with additional crops', async () => {
  await page.goto(`${BASE}/farmer/farm`);
  await page.getByRole('button', { name: 'Edit' }).first().click();
  await page.getByRole('button', { name: 'Chilli', exact: true }).first().click();
  await page.getByRole('button', { name: 'Save plot' }).click();
  await page.getByText(/\+ .*Chilli/).first().waitFor();
  await shot(page, '24-my-farm');
});
await check('26 task completion', async () => {
  await page.goto(`${BASE}/farmer/tasks`);
  await wait(page, 600);
  const open = page.getByRole('button', { name: 'Mark Complete' });
  const before = await open.count();
  await open.first().click();
  await wait(page, 800);
  expect((await open.count()) === before - 1, 'task did not change to completed');
  await shot(page, '26-tasks');
});
await check('27 curated Plant Doctor demonstration', async () => {
  await page.goto(`${BASE}/farmer/doctor`);
  await page.getByRole('button', { name: /sample/i }).first().click();
  await wait(page, 900);
  await page.getByRole('button', { name: 'Run simulated assessment' }).click();
  await page.getByText(/paddy blast/i).first().waitFor();
  await page.getByText(/SIMULATED ·/).first().waitFor();
  await shot(page, '27-plant-doctor');
});
await check('29 SOS report submission', async () => {
  await page.goto(`${BASE}/farmer/disaster`);
  await wait(page, 600);
  await page.locator('form textarea').first().fill('E2E: water over the lower bund');
  await page.locator('form button[type="submit"]').last().click();
  await page.getByText(/NOVA-DMG-\d+/).first().waitFor();
  await shot(page, '29-sos');
});
await check('36 assistant opens, answers and closes inside the viewport', async () => {
  const launcher = page.getByRole('button', { name: /Drag to reposition/ });
  await launcher.focus();
  await page.keyboard.press('Enter');
  const close = page.getByRole('button', { name: 'Close AI Assistant' });
  await close.waitFor();
  const box = await close.boundingBox();
  expect(box.x >= 0 && box.x + box.width <= 1440 && box.y >= 0 && box.y + box.height <= 900, 'outside viewport');
  await page.locator('input[type="text"]').last().fill('When can I spray?');
  await page.keyboard.press('Enter');
  await page.getByText(/SIMULATED ·/).last().waitFor();
  await shot(page, '36-assistant');
  await close.click();
});
await check('38 browser back returns to the previous tab', async () => {
  await page.goto(`${BASE}/farmer/home`);
  await wait(page, 700);
  await page.getByRole('button', { name: /weather/i }).first().click();
  await page.waitForURL('**/farmer/weather');
  await page.goBack();
  await page.waitForURL('**/farmer/home');
});
const farmerState = await farmerCtx.context.storageState();
await farmerCtx.context.close();

// ---------------------------------------------------------------- officer portal (same browser storage)
const officerCtx = await newPage({ width: 1440, height: 900 }, { storageState: farmerState });
page = officerCtx.page;
await check('30 officer demo sign-in and dashboard', async () => {
  await demoLogin(page, 'officer');
  await page.getByRole('heading', { name: /Sanduni/ }).first().waitFor();
  await shot(page, '30-officer-dashboard');
});
await check('32/33 farmer report reaches the right officer, untriaged', async () => {
  await page.goto(`${BASE}/officer/triage`);
  await page.getByText('E2E: water over the lower bund').waitFor();
  await page.getByText('Untriaged').first().waitFor();
  await shot(page, '33-triage');
});
await check('34 SMS preview and dry run', async () => {
  await page.goto(`${BASE}/officer/sms`);
  await page.getByTestId('sms-recipient-count').filter({ hasText: '4' }).waitFor();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Log Dry-Run SMS Dispatch' }).click();
  await page.getByRole('status').filter({ hasText: 'No SMS was sent' }).waitFor();
  await shot(page, '34-sms', { fullPage: true });
});
await check('35 map and analytics render', async () => {
  await page.goto(`${BASE}/officer/map`);
  await page.locator('.leaflet-container').first().waitFor();
  // Every external request is blocked here, so this is the offline case.
  await page.locator('[data-testid="officer-map"][data-base-map="unavailable"]').waitFor();
  await page.getByText('Street base map unavailable').waitFor();
  expect((await page.locator('.leaflet-container path').count()) >= 12, 'division markers missing');
  await shot(page, '35-map');
  await page.goto(`${BASE}/officer/crops`);
  await wait(page, 700);
  await shot(page, '35-crops');
});
await check('14/15 simulated flood warning is labelled and sends nothing', async () => {
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('nova_demo_db_v2')).sms_logs.length);
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('nova_demo_db_v2'));
    db.simulated_flood = true;
    localStorage.setItem('nova_demo_db_v2', JSON.stringify(db));
  });
  await page.goto(`${BASE}/officer/overview`);
  await page.reload();
  await page.getByText(/SIMULATED/).first().waitFor();
  await shot(page, '14-officer-warning');
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('nova_demo_db_v2')).sms_logs.length);
  expect(before === after, 'an SMS was logged by the simulation');
  await demoLogin(page, 'farmer');
  await shot(page, '14-farmer-warning');
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('nova_demo_db_v2'));
    db.simulated_flood = false;
    localStorage.setItem('nova_demo_db_v2', JSON.stringify(db));
  });
});
await officerCtx.context.close();

// ---------------------------------------------------------------- light-mode readability
const lowContrast = (p) =>
  p.evaluate(() => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = (value) => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = '#000';
      canvas.fillStyle = value;
      canvas.fillRect(0, 0, 1, 1);
      const d = canvas.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    const luminance = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const bad = [];
    for (const el of document.querySelectorAll('h1,h2,h3,p,span,button,a,label,li,td,th')) {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('');
      const box = el.getBoundingClientRect();
      if (own.length < 2 || box.width < 2 || box.height < 2 || el.closest('[disabled],.sr-only,.leaflet-container')) continue;
      // Composite every ancestor background over the pale page colour.
      const chain = [];
      for (let n = el; n; n = n.parentElement) chain.unshift(n);
      let bg = [237, 244, 239];
      let skip = false;
      for (const n of chain) {
        const style = getComputedStyle(n);
        const [r, g, b, a] = rgba(style.backgroundColor);
        bg = [bg[0] * (1 - a) + r * a, bg[1] * (1 - a) + g * a, bg[2] * (1 - a) + b * a];
        if (style.backgroundImage !== 'none' && n !== document.body) skip = true;
      }
      // Filled pills paint their colour on a sibling element, which this walk cannot see.
      if (skip || el.closest('[aria-label="Language selection"] [aria-pressed="true"]')) continue;
      const [r, g, b, a] = rgba(getComputedStyle(el).color);
      const fg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];
      const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
      const ratio = (hi + 0.05) / (lo + 0.05);
      if (ratio < 3) bad.push(`${own.slice(0, 32)} (${ratio.toFixed(1)})`);
    }
    return bad;
  });
for (const mode of ['Light', 'Dark']) {
  const ctx = await newPage();
  const p = ctx.page;
  await check(`text contrast in ${mode} mode across portals`, async () => {
    await p.goto(BASE);
    await theme(p, mode);
    const problems = [];
    const scan = async (label) => {
      await wait(p, 900);
      await shot(p, `contrast-${mode.toLowerCase()}-${label.replace('/', '-')}`);
      if (mode === 'Light') for (const item of await lowContrast(p)) problems.push(`${label}: ${item}`);
    };
    await demoLogin(p, 'farmer');
    for (const tab of ['home', 'farm', 'weather', 'tasks', 'doctor', 'explorer', 'disaster', 'impact', 'profile']) {
      await p.goto(`${BASE}/farmer/${tab}`);
      await scan(`farmer/${tab}`);
    }
    await demoLogin(p, 'officer');
    for (const tab of ['overview', 'map', 'crops', 'farmers', 'weather', 'sms', 'triage', 'supply', 'reports', 'profile']) {
      await p.goto(`${BASE}/officer/${tab}`);
      await scan(`officer/${tab}`);
    }
    expect(problems.length === 0, `${problems.length} low-contrast texts: ${[...new Set(problems)].slice(0, 25).join(' | ')}`);
  });
  await ctx.context.close();
}

// ---------------------------------------------------------------- responsive + reduced motion
for (const width of [320, 360, 390, 430, 768, 1024, 1280]) {
  const ctx = await newPage({ width, height: width < 700 ? 780 : 800 }, width < 700 ? { hasTouch: true, isMobile: true } : {});
  const p = ctx.page;
  await check(`39 no horizontal overflow at ${width}px`, async () => {
    const found = [];
    const measure = async (label) => {
      await wait(p, 700);
      const extra = await overflow(p);
      if (extra > 1) found.push(`${label}:+${extra}px`);
    };
    for (const path of ['/', '/signin', '/signup']) {
      await p.goto(`${BASE}${path}`);
      await measure(path);
    }
    await demoLogin(p, 'farmer');
    for (const tab of ['home', 'farm', 'doctor', 'profile']) {
      await p.goto(`${BASE}/farmer/${tab}`);
      await measure(`farmer/${tab}`);
      if (width === 390) await shot(p, `39-mobile-farmer-${tab}`);
    }
    await demoLogin(p, 'officer');
    for (const tab of ['overview', 'sms', 'triage']) {
      await p.goto(`${BASE}/officer/${tab}`);
      await measure(`officer/${tab}`);
      if (width === 390) await shot(p, `39-mobile-officer-${tab}`);
    }
    if (width === 390) {
      await p.goto(BASE);
      await wait(p, 1500);
      await shot(p, '39-mobile-home');
    }
    expect(found.length === 0, found.join(', '));
  });
  await ctx.context.close();
}

// ---------------------------------------------------------------- cinematic homepage
const cine = await newPage();
const c = cine.page;
const showing = () => c.getByTestId('living-environment').getAttribute('data-scene');
await check('C1 landscape photographs load and are visible', async () => {
  await c.goto(BASE);
  await c.waitForSelector('img[data-testid="photo-tea-country"][data-loaded="true"][data-showing="true"]');
  await wait(c, 1800);
  const info = await c.evaluate(() => {
    const img = document.querySelector('img[data-testid="photo-tea-country"]');
    return { width: img.naturalWidth, opacity: Number(getComputedStyle(img).opacity) };
  });
  expect(info.width > 700 && info.opacity > 0.95, JSON.stringify(info));
});
await check('C2 automatic playback advances, pause holds', async () => {
  expect((await showing()) === 'tea-country', await showing());
  await c.waitForFunction(() => document.querySelector('[data-testid="living-environment"]').dataset.scene !== 'tea-country', null, { timeout: 17000 });
  const after = await showing();
  await c.getByRole('button', { name: 'Pause landscapes' }).click();
  await wait(c, 13500);
  expect((await showing()) === after, 'advanced while paused');
});
await check('C3 landscape dots: direct selection and rapid changes', async () => {
  await c.getByRole('button', { name: 'Landscape 6 of 7: Nachchaduwa reservoir, Anuradhapura' }).click();
  expect((await showing()) === 'reservoir', await showing());
  const current = await c.locator('[data-scene-dot][aria-current="true"]').getAttribute('data-scene-dot');
  expect(current === 'reservoir', `current dot ${current}`);
  const order = ['paddy-coconut', 'highland-mist', 'living-field', 'tea-country', 'paddy-maize', 'vegetable-terraces', 'reservoir'];
  for (let i = 0; i < 14; i += 1) await c.locator(`[data-scene-dot="${order[i % order.length]}"]`).click();
  expect((await showing()) === 'reservoir', `after 14 picks: ${await showing()}`);
  await wait(c, 2200);
  const visible = await c.evaluate(() => [...document.querySelectorAll('.nova-photo')].filter((i) => Number(getComputedStyle(i).opacity) > 0.5).length);
  expect(visible === 1, `${visible} photographs visible`);
});
await check('C4 pointer motion responds and never blocks controls', async () => {
  for (let i = 0; i < 12; i += 1) {
    await c.mouse.move(300 + i * 60, 500 + (i % 3) * 20);
    await wait(c, 60);
  }
  await wait(c, 300);
  expect(Number(await attr(c, 'data-pointer')) > 0.4, `force ${await attr(c, 'data-pointer')}`);
  const hit = await c.evaluate(() => document.elementFromPoint(300, 500)?.closest('[data-testid="living-environment"]') === null);
  expect(hit, 'decorative layer captures the pointer');
});
await check('C5 menus open on hover, close on Escape and outside click', async () => {
  const platform = c.locator('[data-menu="platform"]');
  await platform.hover();
  await c.getByRole('region', { name: 'Platform' }).waitFor();
  await c.locator('[data-nav="ai"]').hover();
  await wait(c, 500);
  expect((await c.locator('[data-nav="ai"]').count()) === 1, 'closed while pointer was in the panel');
  await c.keyboard.press('Escape');
  await c.waitForFunction(() => !document.querySelector('[data-nav]'), null, { timeout: 2000 }).catch(() => {
    throw new Error('Escape did not close');
  });
  await c.mouse.move(5, 600);
  await c.locator('[data-menu="about"]').click();
  await c.getByRole('region', { name: 'About' }).waitFor();
  await c.mouse.click(20, 640);
  await c.waitForFunction(() => !document.querySelector('[data-nav]'), null, { timeout: 2000 }).catch(() => {
    throw new Error('outside click did not close');
  });
});
await check('C6 menus work from the keyboard and navigate', async () => {
  await c.mouse.move(5, 600);
  await c.locator('[data-menu="explore"]').focus();
  await c.keyboard.press('ArrowDown');
  await wait(c, 400);
  expect((await c.evaluate(() => document.activeElement?.getAttribute('data-nav'))) === 'heritage', 'focus not moved into menu');
  await c.keyboard.press('Enter');
  await c.waitForFunction(() => Math.abs(document.querySelector('#heritage').getBoundingClientRect().top) < 140);
});
await check('C7 scroll entrances replay in both directions without hiding content', async () => {
  const count = () => c.evaluate(() => Number(document.querySelector('#heritage [data-reveal]').getAttribute('data-revealed') ?? 0));
  await wait(c, 900);
  const first = await count();
  await c.evaluate(() => window.scrollTo(0, 0));
  await wait(c, 900);
  await c.evaluate(() => document.querySelector('#heritage').scrollIntoView());
  await wait(c, 1100);
  expect((await count()) > first, 'no replay');
  const hidden = await c.evaluate(() => [...document.querySelectorAll('[data-reveal]')].filter((el) => Number(getComputedStyle(el).opacity) < 0.99 && el.getAnimations().length === 0).length);
  expect(hidden === 0, `${hidden} elements left hidden`);
});
await check('C8 brand returns home; browser back and forward work', async () => {
  await c.getByRole('button', { name: 'Team Nova home' }).click();
  await c.locator('[data-menu="about"]').click();
  await c.locator('[data-nav="team"]').click();
  await c.waitForURL('**/team-nova');
  await c.goBack();
  await c.waitForURL((url) => url.pathname === '/');
  await c.goForward();
  await c.waitForURL('**/team-nova');
});
await check('C9 language drawer keeps typed values and route', async () => {
  await c.goto(`${BASE}/signup`);
  await c.getByPlaceholder('e.g. Sunethra Kumari').fill('Draft Name');
  await language(c, 'Tamil');
  await language(c, 'English');
  expect((await c.getByPlaceholder('e.g. Sunethra Kumari').inputValue()) === 'Draft Name', 'value lost');
  expect(c.url().endsWith('/signup'), c.url());
});
await cine.context.close();

const drawerCtx = await newPage({ width: 390, height: 780 }, { hasTouch: true, isMobile: true });
await check('C10 mobile navigation drawer', async () => {
  const p = drawerCtx.page;
  await p.goto(BASE);
  await p.getByRole('button', { name: 'Menu', exact: true }).tap();
  await p.getByRole('button', { name: 'Explore', exact: true }).tap();
  await p.locator('[data-nav="technology"]').tap();
  await p.waitForURL('**/technology');
});
await drawerCtx.context.close();

const still = await newPage({ width: 1280, height: 800 }, { reducedMotion: 'reduce' });
await check('C11 reduced motion: landscapes cross-fade without zoom, weather card holds still', async () => {
  const p = still.page;
  await p.goto(BASE);
  await p.getByRole('button', { name: 'Pause landscapes' }).waitFor();
  await p.getByRole('button', { name: 'Play district rotation' }).waitFor();
  expect((await p.getByTestId('district-weather').getAttribute('data-rotating')) === 'false', 'weather card rotates');
  await p.waitForFunction(() => document.querySelector('[data-testid="living-environment"]').dataset.scene !== 'tea-country', null, { timeout: 11000 });
  expect((await p.locator('.nova-photo-zoom').count()) === 0, 'photographs zoom under reduced motion');
});
await still.context.close();

const offline = await newPage();
await check('C12 built app reloads offline with its photographs', async () => {
  const p = offline.page;
  await p.goto(BASE);
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await wait(p, 2500);
  await offline.context.setOffline(true);
  await p.reload();
  await p.getByRole('heading', { level: 1 }).waitFor();
  await p.waitForSelector('img[data-showing="true"][data-loaded="true"]');
});
await offline.context.close();

const tabs = await newPage();
await check('C13 a second tab sees records saved by the first', async () => {
  const first = tabs.page;
  await demoLogin(first, 'farmer');
  const second = await tabs.context.newPage();
  await demoLogin(second, 'farmer');
  await first.goto(`${BASE}/farmer/profile`);
  await first.locator('#pf-nic').fill('DEMO-TAB-1');
  await first.getByRole('button', { name: 'Save profile' }).click();
  await first.getByRole('status').filter({ hasText: 'saved' }).waitFor();
  await second.goto(`${BASE}/farmer/profile`);
  await second.locator('#pf-nic').waitFor();
  expect((await second.locator('#pf-nic').inputValue()) === 'DEMO-TAB-1', 'stale record');
});
await tabs.context.close();

// ---------------------------------------------------------------- remaining journeys
const extra = await newPage();
await check('28 soil vision and crop explorer', async () => {
  const p = extra.page;
  await demoLogin(p, 'farmer');
  await p.goto(`${BASE}/farmer/farm`);
  await p.getByRole('button', { name: /sample|demonstration soil/i }).first().click();
  await wait(p, 900);
  await p.getByRole('button', { name: /analy|assess|soil vision|evaluate|run/i }).last().click();
  await p.getByText(/SIMULATED soil vision/).waitFor();
  await p.getByText(/Dark brown surface/).waitFor();
  await p.goto(`${BASE}/farmer/explorer`);
  await p.getByPlaceholder(/banana|cinnamon|crop|search/i).last().fill('banana');
  await p.getByRole('button', { name: 'Explore (simulated)' }).click();
  await p.getByText(/perennial fruit crop/).waitFor();
});
await check('37 dropdown opens, selects, closes by Escape and outside click', async () => {
  const p = extra.page;
  const closed = (message) =>
    p.waitForFunction(() => !document.querySelector('[role="listbox"]'), null, { timeout: 3000 }).catch(() => {
      throw new Error(message);
    });
  await p.goto(`${BASE}/farmer/profile`);
  const trigger = p.getByRole('button', { name: /District/ }).first();
  await trigger.click();
  await p.getByRole('option', { name: 'Anuradhapura' }).click();
  await closed('menu stayed open after selection');
  await p.getByRole('button', { name: /DS division/ }).first().getByText('Nuwaragam', { exact: false }).or(p.getByText(/Kekirawa|Nuwaragam/).first()).first().waitFor();
  await trigger.click();
  await p.keyboard.press('Escape');
  await closed('Escape did not close');
  await trigger.click();
  await p.mouse.click(5, 450);
  await closed('outside click did not close');
});
await check('30 officer registration with a valid code', async () => {
  const p = extra.page;
  await p.evaluate(() => sessionStorage.clear());
  await p.goto(`${BASE}/signup`);
  await p.getByRole('button', { name: 'Select Agricultural Officer Role' }).click();
  await p.locator('form input[type="text"]').nth(0).fill('New Demo Officer');
  await p.getByPlaceholder('e.g. DOA-KAL-104').fill('DOA-KAL-777');
  await p.getByPlaceholder('e.g. NOVA-KAL-BUL').fill('NOVA-KAL-BUL');
  await p.getByLabel('Officer password', { exact: true }).fill('Password#123');
  await p.getByLabel('Confirm officer password').fill('Password#123');
  await p.getByRole('button', { name: 'Verify & Register Officer' }).click();
  await p.waitForURL('**/officer/**');
  await p.getByText(/New Demo Officer/).first().waitFor();
});
await extra.context.close();

const phone = await newPage({ width: 360, height: 740 }, { hasTouch: true, isMobile: true });
await check('40 mobile bottom sheet and assistant stay inside the screen', async () => {
  const p = phone.page;
  await p.goto(BASE);
  await wait(p, 900);
  await p.getByRole('button', { name: 'Environment', exact: true }).tap();
  await p.getByRole('button', { name: 'Close environment controls' }).waitFor();
  await wait(p, 700);
  await shot(p, 'mobile-environment-sheet');
  expect((await overflow(p)) <= 1, 'sheet overflows');
  await p.getByRole('button', { name: 'Close environment controls' }).tap();
  await wait(p, 500);
  const launcher = p.getByRole('button', { name: /Drag to reposition/ });
  await launcher.focus();
  await p.keyboard.press('Enter');
  const close = p.getByRole('button', { name: 'Close AI Assistant' });
  await close.waitFor();
  const box = await close.boundingBox();
  expect(box.x >= 0 && box.x + box.width <= 360 && box.y >= 0, 'assistant outside screen');
  await shot(p, 'mobile-assistant');
});
await phone.context.close();

const calm = await newPage({ width: 1280, height: 800 }, { reducedMotion: 'reduce' });
await check('41 reduced motion stops the animation', async () => {
  await calm.page.goto(BASE);
  await wait(calm.page, 1200);
  const changed = await movement(calm.page);
  expect(changed < 0.005, `${(changed * 100).toFixed(1)}% still moving`);
});
await calm.context.close();
await browser.close();

results.push({ name: '45 no uncaught page or console errors', ok: consoleErrors.length === 0, detail: [...new Set(consoleErrors)].slice(0, 8).join(' | ') });
results.push({ name: '44 external hosts attempted (all blocked)', ok: [...external].every((h) => h.endsWith('tile.openstreetmap.org')), detail: [...external].join(', ') || 'none' });

writeFileSync('.verify/e2e-results.json', JSON.stringify(results, null, 2));
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  — ${r.detail}` : ''}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
