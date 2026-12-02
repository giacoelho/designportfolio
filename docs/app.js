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

  // ---- Small moments of delight (all of them respect the reduced-motion setting) ----
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  async function unlockMoment() {
    const lock = gate.querySelector('.gate-lock');
    if (!lock) return;
    lock.classList.add('open');
    if (reduceMotion()) return wait(250);
    const colors = ['#6d43ba', '#07b9d4', '#e7b416', '#d6402f', '#1f7a4a'];
    for (let i = 0; i < 16; i++) {
      const dot = document.createElement('i');
      dot.className = 'gate-conf';
      dot.style.background = colors[i % colors.length];
      lock.append(dot);
      const angle = (Math.PI * 2 * i) / 16;
      const dist = 60 + Math.random() * 40;
      dot
        .animate(
          [
            { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
            { transform: `translate(${Math.cos(angle) * dist}px,${Math.sin(angle) * dist}px) rotate(${Math.random() * 360}deg) scale(0.4)`, opacity: 0 },
          ],
          { duration: 800, easing: 'cubic-bezier(.2,.8,.2,1)' },
        )
        .finished.then(() => dot.remove(), () => dot.remove());
    }
    await wait(750);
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
      await unlockMoment();
      gate.hidden = true;
      document.body.classList.remove('locked');
      start();
    } catch (err) {
      if (!(err instanceof DOMException)) console.error(err);
      error.hidden = false;
      form.classList.remove('shake');
      void form.offsetWidth;
      form.classList.add('shake');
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

  // Single-column text. Measure it at a narrow column (560px). Six or more lines there means there is
  // enough to balance across two columns (at least three lines each); anything shorter stays in one
  // wider column (760px) so it never breaks into a two-line stub.
  const MEASURE = 560;
  const MIN_FLOW_LINES = 6;
  function layoutSingleColumnText(root) {
    for (const rt of root.querySelectorAll('.cs .sec .grid > .cell:only-child .rt')) {
      if (rt.closest('.sec-header') || rt.closest('figcaption')) continue;
      const kids = [...rt.children];
      if (!kids.length || kids.every((k) => /^H[124]$/.test(k.tagName))) continue; // large statements stay full width
      rt.classList.remove('rt-flow', 'rt-measure');
      // A small heading may lead the paragraphs; it spans both columns when the text flows.
      const paras = kids.filter((k) => k.tagName === 'P');
      const others = kids.filter((k) => k.tagName !== 'P');
      if (!paras.length || !others.every((k) => /^H[34]$/.test(k.tagName))) {
        rt.classList.add('rt-measure');
        continue;
      }
      rt.classList.add('rt-probe');
      const wide = rt.getBoundingClientRect().width >= MEASURE - 1;
      const lh = parseFloat(getComputedStyle(paras[0]).lineHeight) || 29;
      const lines = Math.round(paras.reduce((n, k) => n + k.getBoundingClientRect().height, 0) / lh);
      rt.classList.remove('rt-probe');
      rt.classList.add(wide && lines >= MIN_FLOW_LINES ? 'rt-flow' : 'rt-measure');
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

  // ---- Delight: tiles, counters, progress, reveal, draw and palette ----
  const OUTCOMES = {
    '#/ai-first-open-source-design-system': '29 Web Components, free and open source',
    '#/ai-coinbase': '3 weeks, 7 AI tools, one daily game',
    '#/github-for-nonprofits': '45% fewer support tickets',
    '#/github-for-good-first-issue': 'Open-source projects matched by skill and impact',
    '#/uscis-design-system': 'One design system across 14 teams',
    '#/uscis-product-design': '50% less design-to-development time',
    '#/inkind-mobile-for-volunteers': 'Time logging and surveys for volunteer tutors',
  };

  const pill = document.createElement('div');
  pill.className = 'view-pill';
  pill.setAttribute('aria-hidden', 'true');
  pill.textContent = 'View';
  document.body.append(pill);

  function enhanceTiles(root) {
    for (const card of root.querySelectorAll('.tile, .related-card')) {
      const text = OUTCOMES[card.getAttribute('href')];
      const holder = card.querySelector('.tile-img, .related-img');
      if (!text || !holder || holder.querySelector('.tile-out')) continue;
      const out = document.createElement('span');
      out.className = 'tile-out';
      out.textContent = text;
      holder.append(out);
    }
  }

  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const card = e.target.closest?.('.tile, .related-card');
    if (!card) {
      pill.classList.remove('on');
      return;
    }
    pill.style.left = `${e.clientX}px`;
    pill.style.top = `${e.clientY}px`;
    pill.classList.add('on');
    const img = card.querySelector('.tile-img');
    if (card.classList.contains('tile') && img && !reduceMotion()) {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      img.style.transform = `perspective(900px) rotateY(${x * 6}deg) rotateX(${-y * 6}deg) translateY(-3px)`;
    }
  });
  document.addEventListener('pointerout', (e) => {
    const card = e.target.closest?.('.tile, .related-card');
    if (!card || card.contains(e.relatedTarget)) return;
    pill.classList.remove('on');
    const img = card.querySelector('.tile-img');
    if (img) img.style.transform = '';
  });
  window.addEventListener('scroll', () => pill.classList.remove('on'), { passive: true });

  // Numbers count up once, when they scroll into view. The real value stays in the text for assistive tech.
  const countIO = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        countIO.unobserve(entry.target);
        runCount(entry.target);
      }
    },
    { threshold: 0.5 },
  );
  function runCount(el) {
    const view = el.querySelector('[aria-hidden]');
    const to = Number(el.dataset.to);
    const suffix = el.dataset.suffix || '';
    const commas = el.dataset.commas === '1';
    const start = performance.now();
    const fmt = (v) => (commas ? v.toLocaleString('en-US') : String(v)) + suffix;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / 1200);
      view.textContent = fmt(Math.round(to * (1 - Math.pow(1 - t, 3))));
      if (t < 1) requestAnimationFrame(tick);
      else view.textContent = el.dataset.final;
    };
    requestAnimationFrame(tick);
  }
  function enhanceCounters(root) {
    if (reduceMotion()) return;
    for (const el of root.querySelectorAll('.cs-stats strong, .cs-result strong')) {
      const m = el.textContent.trim().match(/^(\d{1,3}(?:,\d{3})+|\d+)(\+|%| weeks)?$/);
      if (!m || Number(m[1].replace(/,/g, '')) < 2) continue;
      const final = el.textContent.trim();
      el.dataset.to = m[1].replace(/,/g, '');
      el.dataset.suffix = m[2] || '';
      el.dataset.commas = m[1].includes(',') ? '1' : '0';
      el.dataset.final = final;
      el.innerHTML = `<b class="sr-only">${final}</b><b aria-hidden="true">0${m[2] || ''}</b>`;
      countIO.observe(el);
    }
  }

  // Sections ease in as they arrive (never hide anything already on screen).
  const revealIO = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('in');
        revealIO.unobserve(entry.target);
      }
    },
    { threshold: 0.06 },
  );
  function enhanceReveal(root) {
    if (reduceMotion()) return;
    for (const sec of root.querySelectorAll('.cs main .sec')) {
      if (sec.getBoundingClientRect().top < innerHeight * 1.1) continue;
      sec.classList.add('rv');
      revealIO.observe(sec);
    }
  }

  // Reading progress bar and a numbered section rail.
  let progressEl = null;
  let railButtons = [];
  let railTargets = [];
  function buildProgress(root) {
    progressEl = null;
    railButtons = [];
    railTargets = [];
    const main = root.querySelector('.cs main');
    if (!main) return;
    const bar = document.createElement('div');
    bar.className = 'cs-progress';
    bar.setAttribute('aria-hidden', 'true');
    bar.innerHTML = '<i></i>';
    root.append(bar);
    progressEl = bar.firstElementChild;
    const heads = [...main.querySelectorAll('h2.sec-num')];
    if (heads.length < 3) return;
    const nav = document.createElement('nav');
    nav.className = 'cs-rail';
    nav.setAttribute('aria-label', 'Sections on this page');
    heads.forEach((h, i) => {
      const label = h.textContent.trim();
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', `Go to ${String(i + 1).padStart(2, '0')} ${label}`);
      b.innerHTML = `<i></i><span aria-hidden="true">${String(i + 1).padStart(2, '0')} ${label}</span>`;
      b.addEventListener('click', () => {
        h.setAttribute('tabindex', '-1');
        h.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
        h.focus({ preventScroll: true });
      });
      nav.append(b);
      railButtons.push(b);
      railTargets.push(h);
    });
    root.append(nav);
    updateProgress();
  }
  let progressQueued = false;
  function updateProgress() {
    progressQueued = false;
    if (!progressEl) return;
    const max = document.documentElement.scrollHeight - innerHeight;
    progressEl.style.width = `${max > 0 ? Math.min(100, (scrollY / max) * 100) : 0}%`;
    let active = -1;
    railTargets.forEach((h, i) => {
      if (h.getBoundingClientRect().top < innerHeight * 0.4) active = i;
    });
    railButtons.forEach((b, i) => b.setAttribute('aria-current', String(i === active)));
  }
  window.addEventListener(
    'scroll',
    () => {
      if (progressQueued) return;
      progressQueued = true;
      requestAnimationFrame(updateProgress);
    },
    { passive: true },
  );

  // Coinbase: draw something, get roasted.
  const ROASTS = [
    'Is it a cat? A potato? A tax form? We are going with potato.',
    'Bold use of negative space. Mostly negative.',
    'The AI studied this for a long time. It is still thinking.',
    'Museum-worthy, if the museum is a refrigerator.',
    '10 out of 10 for confidence. 3 out of 10 for giraffe.',
    'Somewhere, a toddler is feeling very seen.',
    'A confident line that never found its destination.',
  ];
  function wireDraw(root) {
    for (const box of root.querySelectorAll('[data-draw]')) {
      const cv = box.querySelector('canvas');
      const quote = box.querySelector('[data-quote]');
      const cx = cv.getContext('2d');
      let pen = '#26323a';
      let down = false;
      let moves = 0;
      let last = -1;
      cx.lineCap = cx.lineJoin = 'round';
      cx.lineWidth = 6;
      const pos = (e) => {
        const r = cv.getBoundingClientRect();
        return [((e.clientX - r.left) * cv.width) / r.width, ((e.clientY - r.top) * cv.height) / r.height];
      };
      cv.addEventListener('pointerdown', (e) => {
        down = true;
        cv.setPointerCapture(e.pointerId);
        const [x, y] = pos(e);
        cx.strokeStyle = pen;
        cx.beginPath();
        cx.moveTo(x, y);
        cx.lineTo(x + 0.1, y + 0.1);
        cx.stroke();
      });
      cv.addEventListener('pointermove', (e) => {
        if (!down) return;
        const [x, y] = pos(e);
        cx.lineTo(x, y);
        cx.stroke();
        moves++;
      });
      for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, () => (down = false));
      const say = (text) => {
        quote.textContent = text;
        quote.classList.remove('pop');
        void quote.offsetWidth;
        quote.classList.add('pop');
      };
      for (const b of box.querySelectorAll('.cs-draw-pens button')) {
        b.addEventListener('click', () => {
          for (const o of box.querySelectorAll('.cs-draw-pens button')) o.setAttribute('aria-pressed', 'false');
          b.setAttribute('aria-pressed', 'true');
          pen = b.dataset.color;
        });
      }
      box.querySelector('[data-clear]').addEventListener('click', () => {
        cx.clearRect(0, 0, cv.width, cv.height);
        moves = 0;
        say('Clean slate. Brave.');
      });
      box.querySelector('[data-roast]').addEventListener('click', () => {
        if (moves < 12) return say('That is not a drawing, it is a rumour of one.');
        let i;
        do i = Math.floor(Math.random() * ROASTS.length);
        while (i === last);
        last = i;
        say(ROASTS[i]);
      });
    }
  }

  // InKind: pick a palette colour, see it in the app and its contrast ratio.
  const luminance = (hex) => {
    const c = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const contrast = (a, b) => {
    const x = luminance(a);
    const y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  function wirePalette(root) {
    for (const box of root.querySelectorAll('[data-pal]')) {
      const phone = box.querySelector('.cs-phone');
      const note = box.querySelector('[data-note]');
      const buttons = [...box.querySelectorAll('.cs-pal-sw button')];
      const pick = (b) => {
        const hex = b.dataset.color;
        const name = b.querySelector('span').textContent;
        const white = contrast(hex, '#ffffff');
        const dark = contrast(hex, '#26323a');
        const textColor = white >= dark ? '#ffffff' : '#26323a';
        const ratio = Math.max(white, dark);
        const who = textColor === '#ffffff' ? 'white' : 'dark';
        const large = ratio < 4.5 && ratio >= 3;
        phone.style.setProperty('--a', hex);
        phone.style.setProperty('--on', textColor);
        phone.style.setProperty('--fs', large ? '19px' : '16px');
        note.textContent =
          ratio >= 4.5
            ? `${name} ${hex} with ${who} text is ${ratio.toFixed(1)} to 1, which passes WCAG AA for body text.`
            : large
              ? `${name} ${hex} with ${who} text is ${ratio.toFixed(1)} to 1. It passes AA for large text and interface elements only, so it is used for large bold labels and fills, never body copy.`
              : `${name} ${hex} with ${who} text is ${ratio.toFixed(1)} to 1, which fails AA. Do not put text on this colour.`;
        for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
      };
      for (const b of buttons) b.addEventListener('click', () => pick(b));
      pick(buttons[0]);
    }
  }

  // Buttons lean slightly toward a nearby mouse pointer.
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || reduceMotion()) return;
    for (const b of app.querySelectorAll('.btn')) {
      const r = b.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      b.style.transform = Math.hypot(dx, dy) < 110 ? `translate(${dx * 0.18}px,${dy * 0.28}px)` : '';
    }
  });

  function enhance(root) {
    enhanceTiles(root);
    enhanceCounters(root);
    enhanceReveal(root);
    buildProgress(root);
    wireDraw(root);
    wirePalette(root);
  }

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
    enhance(app);
    // Fonts may still be loading on a first visit, which changes line counts: measure again.
    relayout();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout);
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
