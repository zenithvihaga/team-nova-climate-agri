// Re-encodes the downloaded originals to two WebP widths using Chrome's canvas, and writes the
// attribution manifest from the licence metadata captured at download time.
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const records = readFileSync('.verify/originals.jsonl', 'utf8').trim().split('\n').map((l) => JSON.parse(l));
mkdirSync('public/scenes', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
const sizes = [];
for (const { id } of records) {
  const source = `data:image/jpeg;base64,${readFileSync(`.verify/originals/${id}.jpg`).toString('base64')}`;
  for (const width of [1600, 828]) {
    const dataUrl = await page.evaluate(async ([src, w]) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const scale = Math.min(1, w / image.naturalWidth);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/webp', 0.74);
    }, [source, width]);
    const file = `public/scenes/${id}-${width}.webp`;
    writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
    sizes.push(`${file} ${(statSync(file).size / 1024).toFixed(0)} KB`);
  }
}
await browser.close();

const rows = records.map((r) =>
  `| \`${r.id}\` | ${r.title.replace('File:', '')} | ${r.creator} | [${r.license}](${r.license_url || r.source_url}) | [source](${r.source_url}) | ${r.original} |`
);
writeFileSync('public/scenes/ATTRIBUTION.md', `# Landscape photograph attribution

All photographs are from Wikimedia Commons. Changes made: resized and re-encoded to WebP; the website
applies colour grading, slow zoom/pan and decorative artwork on top at display time.
Location context comes from each file's Commons title and description and has not been independently surveyed.
CC BY-SA images remain under CC BY-SA, including these resized copies.

| Asset | Commons file | Creator | Licence | Link | Original size |
|---|---|---|---|---|---|
${rows.join('\n')}
`);
console.log(sizes.join('\n'));
