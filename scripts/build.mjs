// Renders the portfolio and writes an encrypted static site to docs/ (served by GitHub Pages).
//
// Usage: SITE_PASSWORD='...' node scripts/build.mjs
//
// Everything that contains portfolio content (page HTML and every image) is encrypted with
// AES-256-GCM using a key derived from the password via PBKDF2-SHA256. Only the password gate,
// styles and client code are published in the clear.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { renderSite } from '../src/render.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const CONTENT = path.join(ROOT, 'content');
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'docs');
const CONFIG_FILE = path.join(ROOT, 'site.config.json');
const ITERATIONS = 600_000;

const password = process.env.SITE_PASSWORD;
if (!password) {
  console.error('Set SITE_PASSWORD');
  process.exit(1);
}

const data = JSON.parse(await fs.readFile(path.join(CONTENT, 'data.json'), 'utf8'));
const images = JSON.parse(await fs.readFile(path.join(CONTENT, 'images.json'), 'utf8'));

// The salt is public; keeping it stable lets returning visitors stay unlocked and keeps
// unchanged files byte-identical between builds.
let config;
try {
  config = JSON.parse(await fs.readFile(CONFIG_FILE, 'utf8'));
} catch {
  config = { salt: crypto.randomBytes(16).toString('base64'), iterations: ITERATIONS };
  await fs.writeFile(CONFIG_FILE, JSON.stringify(config, null, 2) + '\n');
}
const key = crypto.pbkdf2Sync(password, Buffer.from(config.salt, 'base64'), config.iterations, 32, 'sha256');
const hmac = (...parts) => {
  const h = crypto.createHmac('sha256', key);
  for (const p of parts) h.update(p);
  return h.digest();
};

// Deterministic (SIV-style) IV: identical plaintext => identical ciphertext, distinct plaintexts never share an IV.
function encrypt(plain) {
  const iv = hmac('iv:', plain).subarray(0, 12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, ct, cipher.getAuthTag()]);
}

const shortHash = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);

await fs.rm(OUT, { recursive: true, force: true });
await fs.mkdir(path.join(OUT, 'assets'), { recursive: true });

const written = new Map();
async function asset(url) {
  const meta = images[url];
  if (!meta) return null;
  if (!written.has(url)) {
    const name = hmac('name:', url).toString('hex').slice(0, 20) + '.bin';
    const plain = await fs.readFile(path.join(CONTENT, 'images', meta.file));
    await fs.writeFile(path.join(OUT, 'assets', name), encrypt(plain));
    written.set(url, { src: `assets/${name}`, mime: meta.mime, width: meta.width, height: meta.height });
  }
  return written.get(url);
}

// Pre-encrypt every image so the synchronous renderer can look them up.
const assetMap = {};
for (const url of Object.keys(images)) assetMap[url] = await asset(url);

// Pick light/dark hero text for "auto" heroes based on image brightness under the overlay.
const tones = {};
for (const c of data.caseStudies) {
  const hero = c.sections.find((s) => s.type === 'MainHeader');
  const url = hero?.image?.url;
  if (!url || !images[url] || hero.foregroundColorSettings?.option !== 'auto') continue;
  const { channels } = await sharp(path.join(CONTENT, 'images', images[url].file)).stats();
  const [r, g, b] = channels.map((ch) => ch.mean / 255);
  let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const ov = hero.overlaySettings?.overlay;
  if (ov) lum = lum * (1 - ov.a) + ((0.2126 * ov.r + 0.7152 * ov.g + 0.0722 * ov.b) / 255) * ov.a;
  // Threshold calibrated against uxfolio's own "auto" choice for these heroes.
  tones[url] = lum > 0.3 ? 'light-bg' : 'dark-bg';
  console.log(`hero ${c.name}: luminance ${lum.toFixed(2)} -> ${tones[url]}`);
}

const site = renderSite(data, (url) => assetMap[url] || null, (url) => tones[url] || 'dark-bg');
const contentBin = encrypt(Buffer.from(JSON.stringify(site)));
await fs.writeFile(path.join(OUT, 'content.bin'), contentBin);

const appJs = await fs.readFile(path.join(SRC, 'app.js'));
const stylesCss = await fs.readFile(path.join(SRC, 'styles.css'));
await fs.writeFile(path.join(OUT, 'app.js'), appJs);
await fs.writeFile(path.join(OUT, 'styles.css'), stylesCss);
await fs.copyFile(path.join(SRC, 'favicon.svg'), path.join(OUT, 'favicon.svg'));
await fs.writeFile(path.join(OUT, '.nojekyll'), '');

const siteConfig = {
  salt: config.salt,
  iterations: config.iterations,
  content: `content.bin?v=${shortHash(contentBin)}`,
};
const html = (await fs.readFile(path.join(SRC, 'index.html'), 'utf8'))
  .replace('{{CONFIG}}', JSON.stringify(siteConfig))
  .replace('{{APP_V}}', shortHash(appJs))
  .replace('{{STYLES_V}}', shortHash(stylesCss));
await fs.writeFile(path.join(OUT, 'index.html'), html);

console.log(`Built ${Object.keys(site.routes).length} pages and ${written.size} encrypted images into docs/`);
console.log('Routes:', Object.keys(site.routes).join(', '));
