// Client for the encrypted portfolio: password gate, decryption, routing and image loading.
(() => {
  const cfg = window.SITE;
  const STORE_KEY = `giadesign:key:${cfg.salt}`;
  const gate = document.getElementById('gate');
  const app = document.getElementById('app');
  const form = gate.querySelector('form');
  const input = form.querySelector('input[type=password]');
  const button = form.querySelector('button');
  const error = form.querySelector('.gate-error');

  const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const bytesToB64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));

  let key = null;
  let site = null;

  async function deriveKey(password) {
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt: b64ToBytes(cfg.salt), iterations: cfg.iterations },
      material,
      { name: 'AES-GCM', length: 256 },
      true,
      ['decrypt'],
    );
  }

  async function decrypt(buffer, k = key) {
    const bytes = new Uint8Array(buffer);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, k, bytes.slice(12));
  }

  let contentBuffer = null;
  async function loadContent(k) {
    contentBuffer ||= await fetch(cfg.content).then((r) => {
      if (!r.ok) throw new Error(`content ${r.status}`);
      return r.arrayBuffer();
    });
    const plain = await decrypt(contentBuffer, k);
    return JSON.parse(new TextDecoder().decode(plain));
  }

  async function tryStoredKey() {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return false;
    try {
      const k = await crypto.subtle.importKey('raw', b64ToBytes(raw), 'AES-GCM', true, ['decrypt']);
      site = await loadContent(k);
      key = k;
      return true;
    } catch {
      localStorage.removeItem(STORE_KEY);
      return false;
    }
  }

  function showGate() {
    document.body.classList.add('locked');
    gate.hidden = false;
    input.focus();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.hidden = true;
    button.disabled = true;
    button.textContent = 'Unlocking…';
    try {
      const k = await deriveKey(input.value);
      site = await loadContent(k);
      key = k;
      try {
        localStorage.setItem(STORE_KEY, bytesToB64(await crypto.subtle.exportKey('raw', k)));
      } catch {}
      gate.hidden = true;
      document.body.classList.remove('locked');
      start();
    } catch (err) {
      if (!(err instanceof DOMException)) console.error(err);
      error.hidden = false;
      input.select();
    } finally {
      button.disabled = false;
      button.textContent = 'Enter';
    }
  });

  // ---- Encrypted image loading ----
  const blobCache = new Map();
  function loadBlobUrl(src, mime) {
    if (!blobCache.has(src)) {
      blobCache.set(
        src,
        fetch(src)
          .then((r) => r.arrayBuffer())
          .then((buf) => decrypt(buf))
          .then((plain) => URL.createObjectURL(new Blob([plain], { type: mime }))),
      );
    }
    return blobCache.get(src);
  }

  async function reveal(el) {
    try {
      const url = await loadBlobUrl(el.dataset.enc, el.dataset.mime);
      if (el.tagName === 'IMG') {
        el.src = url;
      } else {
        el.style.backgroundImage = `url("${url}")`;
      }
      el.classList.add('loaded');
    } catch (err) {
      console.error('image failed', el.dataset.enc, err);
    }
  }

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          io.unobserve(entry.target);
          reveal(entry.target);
        }
      }
    },
    { rootMargin: '1200px 0px' },
  );

  function hydrateImages(root) {
    for (const el of root.querySelectorAll('[data-enc]')) {
      if (el.hasAttribute('data-eager') || el.classList.contains('enc-bg')) reveal(el);
      else io.observe(el);
    }
  }

  // ---- Page behaviours ----
  // Case study pages ship with only a small name link; give them the same top-level
  // navigation as the main pages: a fixed bar on desktop, a hamburger overlay on mobile.
  function buildCaseStudyNav(root, route) {
    const old = root.querySelector('.cs-nav');
    if (!old) return;
    const home = new DOMParser().parseFromString(site.routes['/'].html, 'text/html');
    const brand = home.querySelector('.side-brand')?.textContent || '';
    const links = [...home.querySelectorAll('.side-nav a')]
      .map((a) => `<a href="${a.getAttribute('href')}">${a.innerHTML}</a>`)
      .join('');
    const bar = document.createElement('header');
    bar.className = 'cs-nav';
    bar.innerHTML = `<a class="cs-brand" href="#/">${brand}</a>
      <button class="cs-burger" type="button" aria-label="Menu" aria-expanded="false" aria-controls="cs-menu"><span></span><span></span><span></span></button>
      <nav class="cs-links" id="cs-menu" aria-label="Main">${links}</nav>`;
    const burger = bar.querySelector('.cs-burger');
    const setOpen = (open) => {
      bar.classList.toggle('open', open);
      burger.setAttribute('aria-expanded', String(open));
      document.body.classList.toggle('menu-open', open);
    };
    burger.addEventListener('click', () => setOpen(!bar.classList.contains('open')));
    bar.addEventListener('keydown', (e) => e.key === 'Escape' && setOpen(false));
    bar.querySelector('.cs-links').addEventListener('click', (e) => e.target.closest('a') && setOpen(false));
    old.replaceWith(bar);
  }

  function wire(root) {
    buildCaseStudyNav(root, currentRoute());
    // The home page is named "Design" in the source data; label it "Work" in the navigation.
    for (const a of root.querySelectorAll('.side-nav a[href="#/"], .cs-links a[href="#/"]')) a.textContent = 'Work';
    const side = root.querySelector('.side');
    const burger = root.querySelector('.side-burger');
    if (side && burger) {
      burger.addEventListener('click', () => {
        const open = side.classList.toggle('open');
        burger.setAttribute('aria-expanded', String(open));
        document.body.classList.toggle('menu-open', open);
      });
      side.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && side.classList.contains('open')) {
          side.classList.remove('open');
          burger.setAttribute('aria-expanded', 'false');
          document.body.classList.remove('menu-open');
          burger.focus();
        }
      });
    }
    for (const f of root.querySelectorAll('form.contact')) {
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const d = new FormData(f);
        const { email, greeting, signoff } = f.dataset;
        const subject = `Portfolio inquiry from ${d.get('name')}`;
        const body = `${greeting}\n\n${d.get('message')}\n\n${signoff}\n${d.get('name')}\n${d.get('email')}`;
        window.location.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      });
    }
  }

  // Single-column text: keep it to a readable measure. If it runs to four or more lines at that
  // measure, flow it into two balanced columns instead (never fewer than two lines per column).
  const MEASURE = 560;
  function layoutSingleColumnText(root) {
    for (const rt of root.querySelectorAll('.cs .sec .grid > .cell:only-child .rt')) {
      if (rt.closest('.sec-header') || rt.closest('figcaption')) continue;
      const kids = [...rt.children];
      if (!kids.length || kids.every((k) => /^H[124]$/.test(k.tagName))) continue; // large statements stay full width
      rt.classList.remove('rt-flow');
      rt.classList.add('rt-measure');
      const onlyParagraphs = kids.every((k) => k.tagName === 'P');
      if (!onlyParagraphs) continue;
      const narrow = rt.getBoundingClientRect().width >= MEASURE - 1 && getComputedStyle(rt).maxWidth !== 'none';
      if (!narrow) continue;
      const lh = parseFloat(getComputedStyle(kids[0]).lineHeight) || 29;
      const lines = Math.round(kids.reduce((n, k) => n + k.getBoundingClientRect().height, 0) / lh);
      if (lines >= 4) {
        rt.classList.remove('rt-measure');
        rt.classList.add('rt-flow');
      }
    }
  }

  let layoutTimer = null;
  const relayout = () => {
    clearTimeout(layoutTimer);
    layoutTimer = setTimeout(() => layoutSingleColumnText(app), 150);
  };
  window.addEventListener('resize', relayout);
  window.addEventListener('load', relayout);
  // Line counts depend on the web font, so measure again once it has loaded.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);

  // ---- Router ----
  function currentRoute() {
    const path = decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
    return site.routes[path] ? path : '/';
  }

  function focusPage() {
    const target = app.querySelector('main h1, main h2') || app.querySelector('main');
    if (!target) return;
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }

  // The skip link must not change the hash, because the hash is the page route.
  document.querySelector('.skip')?.addEventListener('click', (e) => {
    e.preventDefault();
    const main = app.querySelector('main');
    if (!main) return;
    main.setAttribute('tabindex', '-1');
    main.focus();
  });

  let lastRoute = null;
  function render() {
    const route = currentRoute();
    const page = site.routes[route];
    document.body.classList.remove('menu-open');
    app.innerHTML = page.html;
    document.title = page.title;
    hydrateImages(app);
    wire(app);
    layoutSingleColumnText(app);
    if (route !== lastRoute) window.scrollTo(0, 0);
    // After moving to another page, put keyboard and screen reader focus at the top of the new content.
    if (lastRoute !== null && route !== lastRoute) focusPage();
    lastRoute = route;
  }

  function start() {
    const skip = document.querySelector('.skip');
    if (skip) skip.hidden = false;
    window.addEventListener('hashchange', render);
    render();
  }

  (async () => {
    if (await tryStoredKey()) start();
    else showGate();
  })();
})();
