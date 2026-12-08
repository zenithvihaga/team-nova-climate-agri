// Downloads Commons files at a given width and prints their licence metadata as JSON lines.
// Usage: node tests/assets/commons-fetch.mjs <outDir> <width> "id=File:Title.jpg" ...
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const API = 'https://commons.wikimedia.org/w/api.php';
const HEADERS = { 'User-Agent': 'TeamNovaDemo/1.0 (offline prototype asset check)' };
const [outDir, width, ...items] = process.argv.slice(2);
const strip = (html) => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(outDir, { recursive: true });

async function get(url, as) {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await pause(attempt === 1 ? 2500 : 15000 * attempt);
    try {
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(240000) });
      if (res.ok) return as === 'json' ? await res.json() : Buffer.from(await res.arrayBuffer());
      console.error(`attempt ${attempt}: HTTP ${res.status}`);
    } catch (error) {
      console.error(`attempt ${attempt}: ${error.message}`);
    }
  }
  return null;
}

for (const item of items) {
  const cut = item.indexOf('=');
  const id = item.slice(0, cut);
  const title = item.slice(cut + 1);
  const target = `${outDir}/${id}.jpg`;
  const url = new URL(API);
  url.search = new URLSearchParams({ action: 'query', format: 'json', titles: title, prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: width });
  const json = await get(url, 'json');
  const info = Object.values(json?.query?.pages ?? {})[0]?.imageinfo?.[0];
  if (!info) { console.error(`no info for ${title}`); continue; }
  if (!existsSync(target)) {
    const bytes = await get(info.thumburl, 'bytes');
    if (!bytes) continue;
    writeFileSync(target, bytes);
  }
  const meta = info.extmetadata ?? {};
  console.log(JSON.stringify({
    id, title, source_url: info.descriptionurl, creator: strip(meta.Artist?.value), license: meta.LicenseShortName?.value,
    license_url: meta.LicenseUrl?.value ?? '', description: strip(meta.ImageDescription?.value).slice(0, 160),
    original: `${info.width}x${info.height}`, gps: meta.GPSLatitude ? `${meta.GPSLatitude.value},${meta.GPSLongitude.value}` : '',
  }));
}
