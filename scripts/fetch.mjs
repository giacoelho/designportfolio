// Pulls the portfolio data from uxfolio and downloads every image it references
// into content/ (gitignored, never published unencrypted).
//
// Usage: UXFOLIO_PASSWORD='...' node scripts/fetch.mjs [shortId]
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const CONTENT = path.join(ROOT, 'content');
const IMAGES = path.join(CONTENT, 'images');
const shortId = process.argv[2] || 'giacoelho';
const password = process.env.UXFOLIO_PASSWORD;
if (!password) {
  console.error('Set UXFOLIO_PASSWORD');
  process.exit(1);
}

const MAX_WIDTH = 2400;

const res = await fetch(`https://uxfol.io/data/shortid/${shortId}?password=${encodeURIComponent(password)}`, {
  headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
});
if (!res.ok) throw new Error(`uxfolio responded ${res.status}`);
const data = await res.json();
if (!data.caseStudies?.length) throw new Error('No case studies returned — wrong password?');

// Drop bulky/irrelevant fields before saving.
const json = JSON.stringify(data, (k, v) => (k === 'thumbnailData' || k === 'fontNames' ? undefined : v), 1);
await fs.mkdir(IMAGES, { recursive: true });
await fs.writeFile(path.join(CONTENT, 'data.json'), json);

const urls = new Set();
JSON.parse(json, (k, v) => {
  if (typeof v === 'string' && /^https:\/\/uxfolio-prod\.s3[^"]+\.(webp|png|jpe?g|gif)$/i.test(v)) urls.add(v);
  return v;
});

const manifest = {};
let i = 0;
for (const url of urls) {
  i++;
  const id = crypto.createHash('sha256').update(url).digest('hex').slice(0, 16);
  const isGif = /\.gif$/i.test(url);
  const out = path.join(IMAGES, `${id}.${isGif ? 'gif' : 'webp'}`);
  try {
    await fs.access(out);
  } catch {
    const r = await fetch(url);
    if (!r.ok) {
      console.warn(`skip ${url}: ${r.status}`);
      continue;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    if (isGif) {
      await fs.writeFile(out, buf);
    } else {
      await sharp(buf).rotate().resize({ width: MAX_WIDTH, withoutEnlargement: true }).webp({ quality: 85 }).toFile(out);
    }
  }
  const meta = await sharp(out).metadata();
  manifest[url] = { file: path.basename(out), width: meta.width, height: meta.pageHeight || meta.height, mime: isGif ? 'image/gif' : 'image/webp' };
  process.stdout.write(`\r${i}/${urls.size} images`);
}
await fs.writeFile(path.join(CONTENT, 'images.json'), JSON.stringify(manifest, null, 1));
console.log(`\nSaved data.json and ${Object.keys(manifest).length} images to content/`);
