// Lists freely licensed Wikimedia Commons candidates with their licence metadata.
// Usage: node tests/assets/commons-search.mjs "query" ["query" ...]
const API = 'https://commons.wikimedia.org/w/api.php';
const HEADERS = { 'User-Agent': 'TeamNovaDemo/1.0 (offline prototype asset check)' };
const strip = (html) => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

for (const query of process.argv.slice(2)) {
  const url = new URL(API);
  url.search = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrsearch: `${query} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '14',
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '500',
  });
  let json;
  for (let attempt = 1; attempt <= 4 && !json; attempt += 1) {
    await new Promise((r) => setTimeout(r, attempt === 1 ? 4000 : 20000 * attempt));
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(90000) });
    if (res.ok) json = await res.json().catch(() => undefined);
  }
  if (!json) { console.log('rate limited, skipped: ' + query); continue; }
  console.log(`\n### ${query}`);
  for (const page of Object.values(json.query?.pages ?? {})) {
    const info = page.imageinfo?.[0];
    if (!info || info.mime !== 'image/jpeg' || info.width < 1900 || info.width < info.height * 1.25) continue;
    const meta = info.extmetadata ?? {};
    const licence = meta.LicenseShortName?.value ?? '?';
    if (!/^(CC0|CC BY|Public domain)/i.test(licence)) continue;
    console.log(`- ${page.title} | ${info.width}x${info.height} | ${licence} | ${strip(meta.Artist?.value).slice(0, 40)} | ${strip(meta.ImageDescription?.value).slice(0, 90)}`);
  }
}
