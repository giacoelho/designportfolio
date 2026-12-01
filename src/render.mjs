// Turns the uxfolio JSON into HTML fragments for each route of the site.
// Images are referenced through `asset(url)` so the build can swap in encrypted files.

const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const stripTags = (html = '') =>
  String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

export const slugify = (s) =>
  String(s)
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const isPlaceholder = (url) => !url || url.startsWith('/example_project_images');

// Rich text from uxfolio is trusted author content, but make sure external links open safely.
function richText(html = '') {
  return String(html)
    .replace(/<p><\/p>/g, '<p>&nbsp;</p>')
    .replace(/<a (?![^>]*target=)/g, '<a target="_blank" rel="noopener noreferrer" ');
}

const SOCIAL_ICONS = {
  linkedin:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.75h4v11H3v-11zm7 0h3.8v1.6h.06c.53-1 1.84-2.06 3.79-2.06 4.05 0 4.8 2.67 4.8 6.14v7.32h-4v-6.49c0-1.55-.03-3.54-2.16-3.54-2.16 0-2.49 1.69-2.49 3.43v6.6h-4v-11z"/></svg>',
  instagram:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.2c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.42.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.72 3.72 0 0 1-1.38-.9 3.72 3.72 0 0 1-.9-1.38c-.16-.42-.36-1.06-.41-2.23C2.21 15.58 2.2 15.2 2.2 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.06-.36 2.23-.41C8.42 2.21 8.8 2.2 12 2.2zm0 4.86a4.94 4.94 0 1 0 0 9.88 4.94 4.94 0 0 0 0-9.88zm0 8.15a3.21 3.21 0 1 1 0-6.42 3.21 3.21 0 0 1 0 6.42zm5.14-9.5a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 0 0 0-2.3z"/></svg>',
  github:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.58 9.58 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2z"/></svg>',
};

export function renderSite(data, asset, heroTone = () => 'dark-bg') {
  const portfolio = data.portfolio;
  const user = data.user || {};
  const email = user.contactEmail || '';
  const pages = [...data.portfolioPages].sort((a, b) => a.order - b.order);
  const projects = [...data.caseStudies].filter((c) => !c.draft).sort((a, b) => a.order - b.order);

  const pageRoute = (p) => (p.type === 'home' ? '/' : `/${slugify(p.name)}`);
  const projectRoute = (c) => `/${slugify(c.name)}`;

  function img(url, { alt = '', cls = '', eager = false, attrs = '' } = {}) {
    const a = asset(url);
    if (!a) return '';
    // Transparent placeholder with the real aspect ratio until the decrypted image arrives.
    const ph = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${a.width} ${a.height}'%3E%3C/svg%3E`;
    return `<img class="enc ${cls}" src="${ph}" data-enc="${a.src}" data-mime="${a.mime}" width="${a.width}" height="${a.height}" alt="${esc(alt)}"${eager ? ' data-eager' : ''} ${attrs}>`;
  }

  function media(m, { altFallback = '' } = {}) {
    if (!m || isPlaceholder(m.url)) return '';
    if (m.type === 'Video') {
      return `<div class="video"><iframe src="${esc(m.url)}" title="${esc(altFallback || 'Video')}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`;
    }
    const tag = img(m.url, { alt: m.altTag || stripTags(m.caption) || altFallback });
    if (!tag) return '';
    const mode = m.displayMode || 'default';
    const cap = m.caption ? `<figcaption class="rt">${richText(m.caption)}</figcaption>` : '';
    return `<figure class="media mode-${mode}">${tag}${cap}</figure>`;
  }

  function text(t) {
    if (!t?.text) return '';
    const align = t.style?.textAlign ? ` style="text-align:${t.style.textAlign}"` : '';
    return `<div class="rt"${align}>${richText(t.text)}</div>`;
  }

  function sectionStyle(s) {
    const st = s.styleSettings || {};
    const css = [];
    if (st.paddingTop != null) css.push(`--pt:${Math.max(0, st.paddingTop)}px`);
    if (st.paddingBottom != null) css.push(`--pb:${Math.max(0, st.paddingBottom)}px`);
    const bg = s.backgroundSettings?.backgroundColor;
    if (bg && /^#/.test(bg) && bg.toUpperCase() !== '#FFFFFF') css.push(`background:${bg}`);
    return css.join(';');
  }

  // Lays out a section's non-spacer modules on the 12-column grid.
  function grid(s, renderModule, extraClass = '') {
    const modules = (s.layoutSettings?.modules || [])
      .filter((m) => m.type !== 'SPACER')
      .sort((a, b) => a.gridSettings.columnStart - b.gridSettings.columnStart);
    const cells = modules
      .map((m) => {
        const inner = renderModule(m);
        if (!inner) return '';
        const g = m.gridSettings;
        const bleed = g.isFullBleed ? ' bleed' : '';
        return `<div class="cell cell-${m.type.toLowerCase()}${bleed}" style="--cs:${g.columnStart};--ce:${g.columnEnd}">${inner}</div>`;
      })
      .join('');
    if (!cells) return '';
    return `<section class="sec sec-${s.type.toLowerCase()} ${extraClass}" style="${sectionStyle(s)}"><div class="grid">${cells}</div></section>`;
  }

  function renderSection(s, ctx) {
    const cs = s.contentSettings || {};
    switch (s.type) {
      case 'MainHeader':
        return hero(s, ctx);
      case 'Header':
        return grid(s, () => text(s.title));
      case 'Columns': {
        const byId = Object.fromEntries((s.columns || []).map((c) => [c.columnId, c]));
        return grid(s, (m) => {
          const col = byId[m.referencedColumnId];
          if (!col) return '';
          const parts = [];
          if (cs.showMedia) parts.push(media(col.media));
          if (cs.showText !== false) parts.push(text(col.text));
          if (cs.flipped) parts.reverse();
          return parts.join('');
        });
      }
      case 'General': {
        const byId = Object.fromEntries((s.contentModules || []).map((c) => [c.moduleId, c]));
        return grid(s, (m) => {
          const c = byId[m.moduleId];
          if (!c) return '';
          if (c.type === 'MEDIA') return cs.showMedia === false ? '' : media(c.media);
          if (c.type === 'TEXT' || c.type === 'TITLE') return cs.showText === false ? '' : text(c.text);
          return '';
        });
      }
      case 'Stat': {
        const items = (s.statItems || [])
          .map(
            (it) =>
              `<div class="stat"><div class="stat-value">${stripTags(it.data?.text)}</div><div class="stat-desc">${stripTags(it.description?.text)}</div></div>`,
          )
          .join('');
        return `<section class="sec sec-stat" style="${sectionStyle(s)}"><div class="grid"><div class="cell" style="--cs:1;--ce:13"><div class="stats">${items}</div></div></div></section>`;
      }
      case 'Cta':
        return grid(s, () => {
          const btn =
            s.cta?.show && s.cta.url
              ? `<p class="cta-wrap"><a class="btn" href="${esc(s.cta.url)}" target="_blank" rel="noopener noreferrer">${esc(s.cta.title || 'Learn more')}</a></p>`
              : '';
          return `${text(s.title)}${text(s.subtitle)}${btn}`;
        }, 'sec-cta');
      case 'ContactForm':
        return grid(s, () => contactForm(s));
      case 'ProjectGrid':
        return `<section class="sec sec-projects" style="${sectionStyle(s)}"><div class="tiles">${projects.map(tile).join('')}</div></section>`;
      default:
        return '';
    }
  }

  function hero(s, ctx) {
    const bgUrl = s.image?.url;
    const o = s.overlaySettings || {};
    const ov = o.overlay;
    const overlay = ov ? `rgba(${ov.r},${ov.g},${ov.b},${ov.a})` : 'rgba(0,0,0,0)';
    const blur = o.blur || 0;
    const auto = s.foregroundColorSettings?.option === 'auto';
    const tone = auto ? heroTone(bgUrl, ov) : 'dark-bg';
    const a = bgUrl && asset(bgUrl);
    const bg = a
      ? `<div class="hero-bg enc-bg" data-enc="${a.src}" data-mime="${a.mime}" style="--blur:${blur * 1.5}px"></div>`
      : '';
    const align = s.title?.style?.textAlign || 'center';
    const mod = (s.layoutSettings?.modules || []).find((m) => m.type === 'TITLE');
    const g = mod?.gridSettings || { columnStart: 3, columnEnd: 11 };
    const gradient = ctx.gradient ? '<div class="hero-gradient"></div>' : '';
    return `<section class="hero tone-${tone}" style="--overlay:${overlay};text-align:${align}">${bg}<div class="hero-overlay"></div>${gradient}
      <div class="grid hero-grid"><div class="cell" style="--cs:${g.columnStart};--ce:${g.columnEnd}">
        <h1 class="hero-title">${stripTags(s.title?.text) ? esc(stripTags(s.title.text)) : esc(ctx.name)}</h1>
        ${s.subtitle?.text ? `<p class="hero-sub">${esc(stripTags(s.subtitle.text))}</p>` : ''}
      </div></div></section>`;
  }

  function contactForm(s) {
    const greeting = stripTags(s.title?.text) || 'Hi,';
    const signoff = stripTags(s.subtitle?.text) || 'Best,';
    return `<form class="contact" data-email="${esc(email)}" data-greeting="${esc(greeting)}" data-signoff="${esc(signoff)}">
      <p class="contact-greeting">${esc(greeting)}</p>
      <label>Email<input type="email" name="email" placeholder="Your email" required autocomplete="email"></label>
      <label>Name<input type="text" name="name" placeholder="Your name" required autocomplete="name"></label>
      <label>Message<textarea name="message" rows="8" placeholder="Write your message here..." required></textarea></label>
      <button class="btn" type="submit">${esc(s.cta?.title || 'Send email')}</button>
      <p class="contact-note">This opens your email app. You can also write directly to <a href="mailto:${esc(email)}">${esc(email)}</a>.</p>
    </form>`;
  }

  function tile(c) {
    return `<a class="tile" href="#${projectRoute(c)}">
      <div class="tile-img">${img(c.image?.url, { alt: c.name })}</div>
      <h2 class="tile-title">${esc(c.name)}</h2>
      ${c.subtitle ? `<p class="tile-sub">${esc(c.subtitle)}</p>` : ''}
    </a>`;
  }

  function sidebar(activeRoute) {
    const socials = (portfolio.socialLinks || [])
      .filter((l) => l.url && SOCIAL_ICONS[l.type])
      .map(
        (l) =>
          `<li><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(l.type)}">${SOCIAL_ICONS[l.type]}</a></li>`,
      )
      .join('');
    const nav = pages
      .map((p) => {
        const r = pageRoute(p);
        return `<a href="#${r}"${r === activeRoute ? ' aria-current="page"' : ''}>${esc(p.name.trim())}</a>`;
      })
      .join('');
    const desc = richText(portfolio.description || '');
    return `<aside class="side">
      <div class="side-bar">
        <a class="side-brand" href="#/">${esc(user.name || '')}</a>
        <button class="side-burger" type="button" aria-label="Menu" aria-expanded="false"><span></span><span></span><span></span></button>
      </div>
      <div class="side-body">
        ${portfolio.image?.url ? `<div class="side-avatar">${img(portfolio.image.url, { alt: user.name || '', eager: true })}</div>` : ''}
        ${socials ? `<ul class="side-social">${socials}</ul>` : ''}
        <div class="side-desc">${desc}</div>
      </div>
      <nav class="side-nav" aria-label="Main">${nav}</nav>
    </aside>`;
  }

  const routes = {};

  for (const p of pages) {
    const route = pageRoute(p);
    const body = p.sections.map((s) => renderSection(s, {})).join('\n');
    routes[route] = {
      title: p.type === 'home' ? `${titleCase(user.name)} — Portfolio` : `${p.name.trim()} — ${titleCase(user.name)}`,
      html: `<div class="pf pf-${p.type}">${sidebar(route)}<main class="pf-main" id="main">${body}</main></div>`,
    };
  }

  projects.forEach((c, i) => {
    const route = projectRoute(c);
    const ctx = { name: c.name, gradient: c.settings?.displayOptions?.gradient };
    const ts = Object.fromEntries((c.settings?.textStyles || []).map((t) => [t.type, t]));
    const vars = Object.entries(ts)
      .flatMap(([k, t]) => [
        `--${k}-size:${t.size}px`,
        `--${k}-lh:${t.lineHeight}px`,
        `--${k}-weight:${t.fontWeight === 'bold' ? 700 : t.fontWeight === 'normal' ? 400 : t.fontWeight}`,
        `--${k}-style:${t.fontStyle}`,
        `--${k}-color:${t.color}`,
      ])
      .join(';');
    const body = c.sections.map((s) => renderSection(s, ctx)).join('\n');
    const related = [1, 2, 3].map((n) => projects[(i + n) % projects.length]).filter((r) => r !== c);
    const relatedHtml = related.length
      ? `<section class="related" aria-labelledby="related-heading"><h2 id="related-heading">See more of my work</h2><div class="related-grid">${related
          .map(
            (r) => `<a class="related-card" href="#${projectRoute(r)}">
              <div class="related-img">${img(r.image?.url, { alt: r.name })}</div>
              <h3>${esc(r.name)}</h3>${r.subtitle ? `<p>${esc(r.subtitle)}</p>` : ''}</a>`,
          )
          .join('')}</div></section>`
      : '';
    routes[route] = {
      title: `${c.name} — ${titleCase(user.name)}`,
      html: `<div class="cs" style="${vars}">
        <header class="cs-nav"><a href="#/"><strong>${esc(user.name || '')}</strong><em>${esc(user.title || '')}</em></a></header>
        <main id="main">${body}</main>
        ${relatedHtml}
      </div>`,
    };
  });

  return { routes, defaultTitle: routes['/']?.title };
}

function titleCase(s = '') {
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}
