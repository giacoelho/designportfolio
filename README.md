# designportfolio

A static, password-protected rebuild of Gia Coelho's design portfolio (originally hosted on uxfolio), published with GitHub Pages from the `docs/` folder.

## How the password protection works

GitHub Pages only serves static files, so protection is done with client-side encryption rather than a server check:

- At build time every page and every image is encrypted with **AES-256-GCM**. The key is derived from the site password with **PBKDF2-SHA256 (600,000 iterations)** and a public salt (`site.config.json`).
- The published `docs/` folder contains only the password gate, styles, client code and ciphertext (`content.bin`, `assets/*.bin`). Nothing readable about the portfolio is in the repository or served to visitors without the password.
- In the browser, `app.js` derives the key from the entered password with WebCrypto, decrypts the content, and decrypts images on demand as they scroll into view. A wrong password fails GCM authentication and shows an error.
- After a successful unlock the derived key is remembered in `localStorage`, so returning visitors on the same browser aren't asked again. Clearing site data locks it again.

The unencrypted source content lives in `content/`, which is gitignored and never committed.

## Updating the site

Requires Node 20+.

```sh
npm install

# 1. Pull the latest portfolio data and images from uxfolio into content/ (gitignored)
UXFOLIO_PASSWORD='…' npm run fetch

# 2. Render and encrypt into docs/
SITE_PASSWORD='…' npm run build

# 3. Preview at http://localhost:8080
npm run serve
```

Commit `docs/` and push to `main`; GitHub Pages redeploys automatically.

To change the password, rebuild with a new `SITE_PASSWORD`. To also invalidate every browser that's already unlocked, delete `site.config.json` before building so a new salt is generated.

## Layout

| Path | Purpose |
| --- | --- |
| `scripts/fetch.mjs` | Downloads portfolio JSON and images (optimized to WebP) into `content/` |
| `src/render.mjs` | Converts uxfolio's section/grid JSON into HTML |
| `scripts/build.mjs` | Renders, encrypts, and writes the static site to `docs/` |
| `src/index.html`, `src/app.js`, `src/styles.css` | Password gate, client-side decryption/router, and styles |
| `scripts/serve.mjs` | Local preview server |
