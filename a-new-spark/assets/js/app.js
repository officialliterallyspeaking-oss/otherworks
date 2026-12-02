/* ==========================================================================
   A New Spark — public gallery
   Reads photos.json (couples + photos) and renders the gallery. No face
   detection or biometric data exists anywhere in this file.
   ========================================================================== */
(() => {
  'use strict';

  const CONFIG = {
    dataUrl: 'photos.json',
    pageSize: 24,            // photos rendered before "Load more" (spec §3.5)
    quotesInterval: 7000,
  };

  const FLAME_SVG = '<svg class="flame" viewBox="0 0 24 32" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 1.5c.9 4.6 4.2 7 6.6 10.4C20.8 14.8 22 17.4 22 20.6 22 26.4 17.5 30.5 12 30.5S2 26.4 2 20.6c0-3.7 1.9-6.4 4-8.8.2 2.3 1.1 4 2.7 4.6C8.4 12.2 9.2 6.4 12 1.5z"/><path class="inner" d="M12.2 17.5c.4 2.1 2 3.1 3 4.7.6 1 .9 2 .9 3.1 0 2.9-1.8 4.9-4.1 4.9s-4.1-2-4.1-4.9c0-1.7.8-3 1.9-4.2.1 1 .5 1.8 1.2 2.1-.3-2 .1-4.2 1.2-5.7z"/><circle class="spark" cx="20.6" cy="4.2" r="1"/><circle class="spark" cx="4.6" cy="6.8" r=".8"/></svg>';

  const state = {
    data: null,
    dataError: null,
    photos: [],
    couples: [],
    byId: new Map(),
    byCouple: new Map(),
    route: { view: 'home' },
    homeRendered: false,
    shown: CONFIG.pageSize,
    search: '',
    lb: { items: [], index: 0, pushed: false },
    defaultTitle: document.title,
    reduceMotion: false,
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const els = {
    header: $('#siteHeader'),
    progress: $('#pageProgress'),
    embers: $('#heroEmbers'),
    home: $('#homeView'), couple: $('#coupleView'), notFound: $('#notFoundView'),
    hero: $('#hero'), heroImage: $('#heroImage'),
    gallerySummary: $('#gallerySummary'),
    panel: $('#galleryPanel'), search: $('#coupleSearch'), couplesGrid: $('#couplesGrid'), couplesCount: $('#couplesCount'),
    menuBtn: $('#menuBtn'), mobileMenu: $('#mobileMenu'), menuCountAll: $('#menuCountAll'), menuCountCouples: $('#menuCountCouples'),
    coupleTitle: $('#coupleTitle'), coupleMeta: $('#coupleMeta'), coupleGallery: $('#coupleGallery'), coupleNav: $('#coupleNav'),
    coupleCover: $('#coupleCover'), coupleCount: $('#coupleCount'), downloadAll: $('#downloadAll'), downloadAllLabel: $('#downloadAllLabel'),
    nfCode: $('#nfCode'), nfTitle: $('#nfTitle'), nfText: $('#nfText'),
    quoteCard: $('#quoteCard'), quoteDots: $('#quoteDots'),
    shareWhatsApp: $('#shareWhatsApp'), shareCopy: $('#shareCopy'),
    lightbox: $('#lightbox'), lbCounter: $('#lbCounter'), lbChips: $('#lbChips'), lbDownload: $('#lbDownload'), lbClose: $('#lbClose'),
    lbStage: $('#lbStage'), lbPrev: $('#lbPrev'), lbNext: $('#lbNext'), lbImage: $('#lbImage'), lbCaption: $('#lbCaption'),
  };

  state.reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------ */
  /* Data                                                                */
  /* ------------------------------------------------------------------ */

  function thumbFor(file) {
    const i = file.lastIndexOf('/');
    return i >= 0 ? file.slice(0, i + 1) + 'thumbs/' + file.slice(i + 1) : 'thumbs/' + file;
  }

  // Couples are listed by family name. Names read "Mr Ayodeji & Mrs Ayodeji" or
  // "Deacon Adetola Adedeji & Deaconess Adetola Adedeji", so the leading title has to be
  // skipped before comparing — otherwise every Deacon and Pastor sorts to the top.
  const TITLE_RE = /^(?:(?:Deacon|Deaconess|Pastor|Pastor\s*\(Mrs\)|Mr|Mrs|Ms|Dr|Chief|Engr|Rev)\s+)+/i;
  function surnameOf(names) {
    const first = String(names || '').split(/\s*&\s*/)[0].trim();     // the first person in the pair
    return first.replace(TITLE_RE, '').trim() || first;
  }

  function normalise(raw) {
    const data = raw && typeof raw === 'object' ? raw : {};
    const couples = (Array.isArray(data.couples) ? data.couples : [])
      .filter(c => c && c.id)
      .map(c => ({ id: String(c.id), names: String(c.names || c.id).trim(), cover: c.cover ? String(c.cover) : null }))
      .sort((a, b) => surnameOf(a.names).localeCompare(surnameOf(b.names), undefined, { sensitivity: 'base' }) || a.names.localeCompare(b.names, undefined, { sensitivity: 'base' }));

    const ids = new Set(couples.map(c => c.id));
    const photos = (Array.isArray(data.photos) ? data.photos : [])
      .filter(p => p && p.file)
      .map(p => ({
        file: String(p.file),
        thumb: p.thumb ? String(p.thumb) : thumbFor(String(p.file)),
        w: Number(p.w) || 0,
        h: Number(p.h) || 0,
        couples: Array.isArray(p.couples) ? p.couples.map(String).filter(id => ids.has(id)) : [],
        alt: p.alt ? String(p.alt) : '',
      }));

    state.data = data;
    state.couples = couples;
    state.photos = photos;
    state.byId = new Map(couples.map(c => [c.id, c]));
    state.byCouple = new Map(couples.map(c => [c.id, []]));
    photos.forEach(p => p.couples.forEach(id => state.byCouple.get(id).push(p)));
  }

  async function loadData() {
    try {
      const res = await fetch(CONFIG.dataUrl);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      normalise(await res.json());
    } catch (err) {
      state.dataError = err;
      normalise(null);
    }
    applyEventMeta();
  }

  function applyEventMeta() {
    const ev = (state.data && state.data.event) || null;
    if (ev && ev.hero) {
      els.heroImage.src = ev.hero;
    }
    els.heroImage.alt = 'A couple posing together at the A New Spark couples dinner';
    els.heroImage.addEventListener('error', () => els.hero.classList.add('hero--no-image'));
    const n = state.photos.length, c = state.couples.length;
    els.menuCountAll.textContent = n ? `(${n})` : '';
    els.menuCountCouples.textContent = c ? `(${c})` : '';
    // Hero stats + gallery section index, filled from the data (never hard-coded).
    const stats = $$('.hero__foot-item');
    if (stats[0]) stats[0].innerHTML = `<i></i>${plural(n, 'photograph')}`;
    if (stats[1]) stats[1].innerHTML = `<i></i>${plural(c, 'couple')}`;
    const idx = $('#galleryIndex'); if (idx) idx.textContent = String(n).padStart(2, '0');
    const gTitle = $('#galleryTitle');
    if (gTitle) gTitle.dataset.count = String(n);
  }

  function namesFor(p) {
    return p.couples.map(id => state.byId.get(id)).filter(Boolean).map(c => c.names);
  }

  // Alt text for a photo. With a pair, "A & B with C & D" reads naturally;
  // a couple's own gallery gets the plain name so it is not doubled up.
  function altFor(p) {
    if (p.alt) return p.alt;
    const names = namesFor(p);
    if (!names.length) return 'Guests at A New Spark couples dinner';
    if (names.length === 1) return `${names[0]} at A New Spark`;
    return `${names.slice(0, -1).join(', ')} with ${names[names.length - 1]} at A New Spark`;
  }

  function plural(n, word) { return `${n} ${word}${n === 1 ? '' : 's'}`; }

  /* ------------------------------------------------------------------ */
  /* Router                                                              */
  /* ------------------------------------------------------------------ */

  function parseHash() {
    const raw = location.hash;
    if (!raw || raw === '#' || raw === '#/') return { view: 'home' };
    if (!raw.startsWith('#/')) return state.route; // in-page anchor (#couples, #all, #evening, #main…) — native scroll
    const parts = raw.slice(2).split('/').filter(Boolean);
    // Legacy deep links: #/all and #/couples are now sections of the home page.
    if (parts.length === 0 || ['all', 'photos', 'gallery'].includes(parts[0])) return { view: 'home', section: 'all' };
    if (parts[0] === 'couples' && parts.length === 1) return { view: 'home', section: 'couples' };
    if (parts[0] === 'couple' && parts[1]) return { view: 'couple', id: decodeURIComponent(parts.slice(1).join('/')) };
    return { view: 'notfound', path: raw };
  }

  function sameRoute(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  function route() {
    const next = parseHash();
    const same = sameRoute(next, state.route);
    if (same && next.view !== 'home') { updateHeader(); return; }
    const viewChanged = next.view !== state.route.view;
    state.route = next;
    render();
    if (viewChanged) window.scrollTo({ top: 0, behavior: 'auto' });
    if (next.view === 'home' && next.section) scrollToSection(next.section, viewChanged);
  }

  function scrollToSection(id, instant) {
    const el = document.getElementById(id);
    if (!el) return;
    // Wait a frame so the grids have been laid out before measuring.
    requestAnimationFrame(() => el.scrollIntoView({ behavior: instant || state.reduceMotion ? 'auto' : 'smooth', block: 'start' }));
  }

  function render() {
    const r = state.route;
    els.home.hidden = r.view !== 'home';
    els.couple.hidden = r.view !== 'couple';
    els.notFound.hidden = r.view !== 'notfound';
    if (r.view === 'home') { renderHome(); document.title = state.defaultTitle; }
    else if (r.view === 'couple') renderCouple(r.id);
    else renderNotFound(r);
    updateHeader();
  }

  function updateHeader() {
    const solid = state.route.view !== 'home' || window.scrollY > 24;
    els.header.classList.toggle('is-solid', solid);
    const home = $('.nav-tab[href="#/"]');
    if (home) { if (state.route.view === 'home') home.setAttribute('aria-current', 'page'); else home.removeAttribute('aria-current'); }
  }

  function setMenu(open) {
    els.mobileMenu.hidden = !open;
    els.menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    els.menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    els.menuBtn.classList.toggle('is-open', open);
    document.body.classList.toggle('no-scroll', open);
    if (open) $('a', els.mobileMenu).focus();
  }

  /* ------------------------------------------------------------------ */
  /* Views                                                               */
  /* ------------------------------------------------------------------ */

  function emptyState(title, text, actionLabel, actionFn) {
    const d = document.createElement('div');
    d.className = 'empty';
    d.innerHTML = `${FLAME_SVG}<h3></h3><p></p>`;
    $('h3', d).textContent = title;
    $('p', d).textContent = text;
    if (actionLabel && actionFn) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn btn--outline btn--sm'; b.textContent = actionLabel;
      b.addEventListener('click', actionFn);
      d.appendChild(b);
    }
    return d;
  }

  function renderHome() {
    if (state.homeRendered) return;          // both sections stay rendered; search filters the couples grid in place
    state.homeRendered = true;
    state.shown = CONFIG.pageSize;
    renderCouplesGrid();
    renderAllGrid();
  }

  function photoItem(p, list, i) {
    const alt = altFor(p);
    const a = document.createElement('a');
    a.className = 'masonry__item reveal';
    a.href = p.file;
    a.setAttribute('aria-label', `Open photo ${i + 1} of ${list.length}: ${alt}`);
    a.style.setProperty('--d', `${(i % 10) * 45}ms`);

    const img = document.createElement('img');
    img.src = p.thumb;
    img.alt = alt;
    img.loading = 'lazy';
    img.decoding = 'async';
    if (p.w && p.h) { img.width = p.w; img.height = p.h; }
    // If a thumbnail is missing, fall back to the full-size file once.
    img.addEventListener('error', () => {
      if (img.dataset.fallback) return;
      img.dataset.fallback = '1';
      img.src = p.file;
    });
    a.appendChild(img);

    if (p.couples.length) {
      const chips = document.createElement('div');
      chips.className = 'masonry__chips';
      namesFor(p).slice(0, 3).forEach(n => {
        const s = document.createElement('span'); s.className = 'chip'; s.textContent = n; chips.appendChild(s);
      });
      if (p.couples.length > 3) { const s = document.createElement('span'); s.className = 'chip'; s.textContent = `+${p.couples.length - 3} more`; chips.appendChild(s); }
      a.appendChild(chips);
    }
    a.addEventListener('click', e => { e.preventDefault(); openLightbox(list, i); });
    return a;
  }

  function renderAllGrid() {
    const photos = state.photos;
    els.gallerySummary.textContent = photos.length
      ? `${plural(photos.length, 'photo')} from the evening${state.couples.length ? `, grouped for ${plural(state.couples.length, 'couple')}` : ''}. Tap any photo to view it larger.`
      : 'Photos from the evening will appear here.';
    if (state.dataError) {
      els.panel.replaceChildren(emptyState('Photos are being prepared', 'The gallery is not available right now. Please check back a little later.'));
      return;
    }
    if (!photos.length) {
      els.panel.replaceChildren(emptyState('No photos yet', 'Photos from the evening will appear here as soon as they are added.'));
      return;
    }
    const grid = document.createElement('div');
    grid.className = 'masonry';
    const visible = photos.slice(0, state.shown);
    visible.forEach((p, i) => grid.appendChild(photoItem(p, photos, i)));
    const wrap = document.createElement('div');
    wrap.appendChild(grid);
    if (state.shown < photos.length) {
      const more = document.createElement('div');
      more.className = 'load-more';
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn btn--dark';
      b.textContent = `Load more (${photos.length - state.shown} left)`;
      b.addEventListener('click', () => {
        const from = state.shown;
        state.shown = Math.min(photos.length, state.shown + CONFIG.pageSize);
        for (let i = from; i < state.shown; i++) grid.appendChild(photoItem(photos[i], photos, i));
        observeReveals(grid);
        if (state.shown >= photos.length) more.remove(); else b.textContent = `Load more (${photos.length - state.shown} left)`;
      });
      more.appendChild(b);
      wrap.appendChild(more);
    }
    els.panel.replaceChildren(wrap);
    observeReveals(els.panel);
  }

  function coverThumbFor(couple) {
    const photos = state.byCouple.get(couple.id) || [];
    if (couple.cover) {
      const known = state.photos.find(p => p.file === couple.cover);
      return known ? known.thumb : thumbFor(couple.cover);
    }
    return photos.length ? photos[0].thumb : null;
  }

  function renderCouplesGrid() {
    els.search.disabled = !!state.dataError || !state.couples.length;
    if (state.dataError) {
      els.couplesGrid.replaceChildren(emptyState('Couples are being prepared', 'Please check back a little later.'));
      return;
    }
    if (!state.couples.length) {
      els.couplesGrid.replaceChildren(emptyState('No couples yet', 'Each couple will get their own gallery once the photos are sorted.'));
      return;
    }
    const q = state.search.trim().toLowerCase();
    const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    const nq = norm(q).trim();
    let list = state.couples;
    if (nq) {
      list = state.couples.filter(c => c.names.toLowerCase().includes(q) || norm(c.names).includes(nq));
    }
    if (!list.length) {
      els.couplesGrid.replaceChildren();
      els.couplesCount.textContent = '';
      els.couplesGrid.appendChild(emptyState('No couple found', `Nothing matches “${state.search.trim()}”. Try a surname, or clear the search.`,
        'Clear search', () => { state.search = ''; els.search.value = ''; renderCouplesGrid(); els.search.focus(); }));
      return;
    }
    els.couplesCount.textContent = nq
      ? `${plural(list.length, 'couple')} found`
      : `${plural(list.length, 'couple')} at the dinner`;
    const grid = document.createDocumentFragment();
    list.forEach((c, i) => {
      const n = (state.byCouple.get(c.id) || []).length;
      const a = document.createElement('a');
      a.className = 'couple-card reveal' + (coverThumbFor(c) ? '' : ' couple-card--placeholder');
      a.href = `#/couple/${encodeURIComponent(c.id)}`;
      a.style.setProperty('--d', `${(i % 10) * 40}ms`);
      const thumb = coverThumbFor(c);
      if (thumb) {
        const img = document.createElement('img');
        img.src = thumb; img.alt = `Cover photo of ${c.names}`; img.loading = 'lazy'; img.decoding = 'async';
        a.appendChild(img);
      } else {
        a.insertAdjacentHTML('beforeend', FLAME_SVG);
      }
      const grad = document.createElement('div'); grad.className = 'couple-card__grad'; grad.setAttribute('aria-hidden', 'true');
      const body = document.createElement('div'); body.className = 'couple-card__body';
      const name = document.createElement('div'); name.className = 'couple-card__name'; name.textContent = c.names;
      const count = document.createElement('div'); count.className = 'couple-card__count'; count.textContent = plural(n, 'photo');
      body.append(name, count);
      const num = document.createElement('span'); num.className = 'couple-card__index'; num.setAttribute('aria-hidden', 'true');
      num.textContent = String(i + 1).padStart(2, '0');
      a.append(grad, body, num);
      grid.appendChild(a);
    });
    els.couplesGrid.replaceChildren(grid);
    observeReveals(els.couplesGrid);
  }

  function renderCouple(id) {
    const couple = state.byId.get(id);
    if (!couple) {
      state.route = { view: 'notfound', path: `#/couple/${id}`, missingCouple: id };
      render();
      return;
    }
    const photos = state.byCouple.get(id) || [];
    document.title = `${couple.names} · A New Spark`;
    els.coupleTitle.textContent = couple.names;
    els.coupleMeta.replaceChildren();
    const strong = document.createElement('strong');
    strong.textContent = plural(photos.length, 'photo');
    els.coupleMeta.append(strong, document.createTextNode(' · A New Spark, 28 November 2026 · RCCG City of Grace Youth Church, Lokoja'));

    // Cover: the couple's own portrait if they have one, otherwise their first photo.
    const coverPhoto = (couple.cover && photos.find(p => p.file === couple.cover)) || photos[0] || null;
    els.coupleCover.replaceChildren();
    els.coupleCover.classList.toggle('couple-hero__cover--empty', !coverPhoto);
    if (coverPhoto) {
      const img = document.createElement('img');
      img.src = coverPhoto.thumb; img.alt = ''; img.decoding = 'async';
      if (coverPhoto.w && coverPhoto.h) { img.width = coverPhoto.w; img.height = coverPhoto.h; }
      els.coupleCover.appendChild(img);
    }

    els.coupleCount.textContent = photos.length ? `Showing ${photos.length} of ${photos.length}` : '';
    els.downloadAll.hidden = !(photos.length && window.JSZip);
    els.downloadAll.onclick = () => downloadAll(couple, photos);

    if (photos.length) {
      renderJustified(els.coupleGallery, photos);
    } else {
      els.coupleGallery.replaceChildren(emptyState('No photos yet', 'Photos of this couple have not been added yet. Please check back soon.'));
    }

    els.coupleNav.replaceChildren();
    const idx = state.couples.findIndex(c => c.id === id);
    const prev = state.couples[idx - 1], next = state.couples[idx + 1];
    if (prev) {
      const a = document.createElement('a'); a.href = `#/couple/${encodeURIComponent(prev.id)}`;
      a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      a.appendChild(document.createTextNode(prev.names));
      els.coupleNav.appendChild(a);
    }
    if (next) {
      const a = document.createElement('a'); a.href = `#/couple/${encodeURIComponent(next.id)}`;
      a.appendChild(document.createTextNode(next.names));
      a.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>');
      els.coupleNav.appendChild(a);
    }
    observeReveals(els.coupleGallery);
  }

  /* Justified rows: pack photos into rows that fill the container width at a fixed height.
     Landscape shots take more width, portraits less; the last row keeps the normal height
     and a single photo is shown on its own, centred, never stretched. */
  function renderJustified(container, photos) {
    container.replaceChildren();
    let W = container.clientWidth || container.getBoundingClientRect().width;
    if (!W) {
      // Not laid out yet (view still hidden, or a background tab): retry on the next frames,
      // then fall back to the viewport width so the photos always render.
      const tries = (container.__packTries = (container.__packTries || 0) + 1);
      if (tries <= 3) {
        const token = (container.__packToken = (container.__packToken || 0) + 1);
        requestAnimationFrame(() => { if (container.__packToken === token) renderJustified(container, photos); });
        return;
      }
      W = Math.max(320, (window.innerWidth || 1200) - 32);
    }
    container.__packTries = 0;
    const gap = W >= 1100 ? 16 : W >= 640 ? 14 : 10;
    const targetH = W >= 1100 ? 300 : W >= 640 ? 250 : Math.min(240, Math.round(W * 0.62));
    const ratio = p => (p.w && p.h) ? p.w / p.h : 2 / 3;
    const rows = []; let row = [], sum = 0;
    for (const p of photos) {
      row.push(p); sum += ratio(p);
      if (targetH * sum + gap * (row.length - 1) >= W) { rows.push(row); row = []; sum = 0; }
    }
    if (row.length) rows.push(row);

    const frag = document.createDocumentFragment();
    rows.forEach((r, ri) => {
      const last = ri === rows.length - 1;
      const rowEl = document.createElement('div'); rowEl.className = 'gallery-rows__row';
      const ratios = r.reduce((a, p) => a + ratio(p), 0);
      // Height that makes this row exactly fill the width; the last row is not stretched beyond the target height.
      const fillH = (W - gap * (r.length - 1)) / ratios;
      const h = last ? Math.min(targetH, fillH) : fillH;
      // The trailing row keeps a natural height, so it may be narrower than the page: centre it.
      if (last && Math.round(h * ratios + gap * (r.length - 1)) < W - 2) rowEl.classList.add('gallery-rows__row--single');
      // Integer widths, with the rounding remainder spread so a full row is pixel-exact.
      const widths = r.map(p => Math.floor(h * ratio(p)));
      let remainder = Math.round(h * ratios + gap * (r.length - 1)) - widths.reduce((a, b) => a + b, 0) - gap * (r.length - 1);
      const order = r.map((_, i) => i).sort((a, b) => widths[b] - widths[a]);
      for (let k = 0; remainder > 0 && order.length; k++, remainder--) widths[order[k % order.length]] += 1;
      const hPx = Math.round(h);
      r.forEach((p, i) => {
        const a = photoItem(p, photos, photos.indexOf(p));
        a.style.height = `${hPx}px`;
        a.style.width = `${widths[i]}px`;
        if (r.length === 1) {
          a.classList.add('masonry__item--single');
          // One photo alone: keep its shape, cap the height, and never blow up a small source image.
          const maxH = Math.min(targetH * 1.15, (p.h || targetH), (W / ratio(p)));
          a.style.height = `${Math.round(maxH)}px`; a.style.width = `${Math.round(maxH * ratio(p))}px`;
        }
        a.style.setProperty('--d', `${Math.min(i, 6) * 45}ms`);
        rowEl.appendChild(a);
      });
      frag.appendChild(rowEl);
    });
    container.appendChild(frag);
    observeReveals(container);
  }

  async function downloadAll(couple, photos) {
    const label = els.downloadAllLabel.textContent;
    const btn = els.downloadAll;
    btn.disabled = true; els.downloadAllLabel.textContent = 'Preparing…';
    try {
      const zip = new window.JSZip();
      const folder = zip.folder('photos');
      let done = 0;
      for (const p of photos) {
        const res = await fetch(p.file);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        folder.file(p.file.split('/').pop(), await res.arrayBuffer());
        done++;
        els.downloadAllLabel.textContent = `Adding ${done} of ${photos.length}…`;
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${couple.names.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || couple.id}-a-new-spark.zip`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      els.downloadAllLabel.textContent = 'Downloaded ✓';
    } catch (err) {
      els.downloadAllLabel.textContent = 'Could not prepare zip';
    }
    setTimeout(() => { els.downloadAllLabel.textContent = label; btn.disabled = false; }, 2500);
  }

  function renderNotFound(r) {
    if (r.missingCouple) {
      els.nfCode.textContent = 'Hmm';
      els.nfTitle.textContent = 'We couldn’t find that couple';
      els.nfText.textContent = 'They may have been renamed, or the link may be out of date. Browse the full list to find them.';
    } else {
      els.nfCode.textContent = '404';
      els.nfTitle.textContent = 'We couldn’t find that page';
      els.nfText.textContent = 'The link may be out of date. Head back to the gallery to keep browsing.';
    }
  }

  /* ------------------------------------------------------------------ */
  /* Lightbox                                                            */
  /* ------------------------------------------------------------------ */

  function basename(file) { return file.slice(file.lastIndexOf('/') + 1).replace(/\.[^.]+$/, ''); }

  function openLightbox(items, index) {
    if (!items.length) return;
    state.lb.items = items;
    state.lb.index = Math.max(0, Math.min(index, items.length - 1));
    renderLightbox();
    if (!els.lightbox.open) {
      els.lightbox.showModal();
      document.body.classList.add('no-scroll');
      history.pushState({ lb: true }, '', location.href);
      state.lb.pushed = true;
      els.lightbox.focus({ preventScroll: true });
    }
  }

  function renderLightbox() {
    const { items, index } = state.lb;
    const p = items[index];
    if (!p) return;
    const alt = altFor(p);
    els.lbImage.src = p.file;
    els.lbImage.alt = alt;
    els.lbCounter.textContent = `${index + 1} / ${items.length}`;
    els.lbCaption.textContent = alt;
    els.lbDownload.href = p.file;
    els.lbDownload.setAttribute('download', `A-New-Spark-${basename(p.file)}.jpg`);
    const bar = $('#lbBar');
    if (bar) bar.style.width = `${((index + 1) / items.length) * 100}%`;
    els.lbChips.replaceChildren(...p.couples.map(id => {
      const c = state.byId.get(id);
      if (!c) return document.createDocumentFragment();
      const a = document.createElement('a');
      a.className = 'chip chip--solid'; a.href = `#/couple/${encodeURIComponent(c.id)}`; a.textContent = c.names;
      a.addEventListener('click', () => closeLightbox(true));
      return a;
    }));
    const one = items.length < 2;
    els.lbPrev.disabled = one;
    els.lbNext.disabled = one;
    [items[index + 1], items[index - 1]].forEach(n => { if (n) { const im = new Image(); im.src = n.file; } });
  }

  function step(delta) {
    const n = state.lb.items.length;
    if (!n) return;
    state.lb.index = (state.lb.index + delta + n) % n;
    renderLightbox();
  }

  function closeLightbox(keepHistory) {
    if (!els.lightbox.open) return;
    if (keepHistory) state.lb.pushed = false;
    els.lightbox.close();
  }

  function bindLightbox() {
    els.lightbox.setAttribute('tabindex', '-1');
    els.lbClose.addEventListener('click', () => closeLightbox());
    els.lbPrev.addEventListener('click', () => step(-1));
    els.lbNext.addEventListener('click', () => step(1));
    els.lbStage.addEventListener('click', e => { if (e.target === els.lbStage) closeLightbox(); });
    els.lightbox.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      else if (e.key === 'Home') { e.preventDefault(); state.lb.index = 0; renderLightbox(); }
      else if (e.key === 'End') { e.preventDefault(); state.lb.index = state.lb.items.length - 1; renderLightbox(); }
    });
    els.lightbox.addEventListener('close', () => {
      document.body.classList.remove('no-scroll');
      if (state.lb.pushed) { state.lb.pushed = false; history.back(); }
    });
    // Swipe (pointer events cover touch and mouse)
    let sx = 0, sy = 0, tracking = false;
    els.lbStage.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      tracking = true; sx = e.clientX; sy = e.clientY;
    });
    els.lbStage.addEventListener('pointerup', e => {
      if (!tracking) return;
      tracking = false;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    });
    els.lbStage.addEventListener('pointercancel', () => { tracking = false; });
    window.addEventListener('popstate', () => {
      if (els.lightbox.open) { state.lb.pushed = false; els.lightbox.close(); }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Reveal on scroll                                                    */
  /* ------------------------------------------------------------------ */

  let io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(entries => {
      for (const en of entries) {
        if (en.isIntersecting) { en.target.classList.add('is-visible'); io.unobserve(en.target); }
      }
    }, { rootMargin: '0px 0px -4% 0px', threshold: 0.04 });
  }
  function observeReveals(root) {
    const items = $$('.reveal', root).filter(el => !el.classList.contains('is-visible'));
    if (!io) { items.forEach(el => el.classList.add('is-visible')); return; }
    items.forEach(el => io.observe(el));
  }

  /* ------------------------------------------------------------------ */
  /* Quotes, share, header                                               */
  /* ------------------------------------------------------------------ */

  function bindQuotes() {
    const quotes = $$('.quote', els.quoteCard);
    if (quotes.length < 2) return;
    let current = 0, timer = null;
    const dots = quotes.map((_, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', `Show quote ${i + 1}`);
      b.addEventListener('click', () => { show(i); restart(); });
      els.quoteDots.appendChild(b);
      return b;
    });
    function show(i) {
      current = i;
      quotes.forEach((q, j) => q.classList.toggle('is-active', j === i));
      dots.forEach((d, j) => d.setAttribute('aria-selected', j === i ? 'true' : 'false'));
    }
    function restart() {
      if (timer) clearInterval(timer);
      if (!state.reduceMotion) timer = setInterval(() => show((current + 1) % quotes.length), CONFIG.quotesInterval);
    }
    els.quoteCard.addEventListener('pointerenter', () => timer && clearInterval(timer));
    els.quoteCard.addEventListener('pointerleave', restart);
    restart();
  }

  function bindShare() {
    const shareUrl = () => location.href;
    els.shareWhatsApp.addEventListener('click', () => {
      els.shareWhatsApp.href = `https://wa.me/?text=${encodeURIComponent(`${document.title} ${shareUrl()}`)}`;
    });
    els.shareCopy.addEventListener('click', async () => {
      const url = shareUrl();
      const label = els.shareCopy.textContent;
      try {
        if (navigator.share) { await navigator.share({ title: document.title, url }); return; }
        await navigator.clipboard.writeText(url);
        els.shareCopy.textContent = 'Link copied';
      } catch (err) {
        // Clipboard unavailable (http origin): fall back to a temporary input
        const ta = document.createElement('textarea');
        ta.value = url; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); els.shareCopy.textContent = 'Link copied'; } catch (e) { els.shareCopy.textContent = 'Copy failed'; }
        ta.remove();
      }
      setTimeout(() => { els.shareCopy.textContent = label; }, 2200);
    });
  }

  function bindEvents() {
    window.addEventListener('hashchange', () => { if (!els.mobileMenu.hidden) setMenu(false); route(); });
    window.addEventListener('scroll', updateHeader, { passive: true });
    // Mobile menu
    els.menuBtn.addEventListener('click', () => setMenu(els.mobileMenu.hidden));
    els.mobileMenu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !els.mobileMenu.hidden) { setMenu(false); els.menuBtn.focus(); } });
    const mq = window.matchMedia ? window.matchMedia('(min-width: 900px)') : null;
    if (mq) { const onChange = () => { if (mq.matches && !els.mobileMenu.hidden) setMenu(false); }; mq.addEventListener ? mq.addEventListener('change', onChange) : mq.addListener && mq.addListener(onChange); }
    // The justified gallery depends on the container width: re-pack on resize while a couple page is open.
    let rt = null;
    window.addEventListener('resize', () => {
      clearTimeout(rt);
      rt = setTimeout(() => { if (state.route.view === 'couple' && state.byId.get(state.route.id)) renderJustified(els.coupleGallery, state.byCouple.get(state.route.id) || []); }, 120);
    });
    let t = null;
    els.search.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(() => { state.search = els.search.value; renderCouplesGrid(); }, 120);
    });
    bindLightbox();
    bindQuotes();
    bindShare();
    initProgress();
    initEmbers();
    initTilt();
    initParallax();
    document.documentElement.classList.add('js');
    playHero();
    // The features are marked .reveal in the markup; the other blocks get it here.
    $$('.section-head, .evening__grid').forEach(el => { el.classList.add('reveal'); observeReveals(el); });
  }

  /* ------------------------------------------------------------------ */
  /* Motion & micro-interactions                                        */
  /* ------------------------------------------------------------------ */

  const motionOK = () => !state.reduceMotion;

  // Hero: embers rising from the flame band, plus the staggered entrance.
  function initEmbers() {
    if (!els.embers || !motionOK()) return;
    const total = window.matchMedia && window.matchMedia('(max-width: 640px)').matches ? 14 : 26;
    for (let i = 0; i < total; i++) {
      const e = document.createElement('span');
      e.className = 'ember';
      const size = 2 + Math.random() * 4;
      e.style.width = e.style.height = `${size}px`;
      e.style.left = `${Math.random() * 100}%`;
      e.style.setProperty('--drift', `${(Math.random() - 0.5) * 140}px`);
      e.style.animationDuration = `${9 + Math.random() * 12}s`;
      e.style.animationDelay = `${-Math.random() * 14}s`;
      els.embers.appendChild(e);
    }
  }

  function playHero() {
    const hero = els.hero;
    if (!hero || !motionOK()) return;
    // Arms the hidden-then-reveal styles only now, so no-JS and reduced-motion users always see the copy.
    document.documentElement.classList.add('js-anim');
    // The HTML is painted first; two frames later the entrance choreography is switched on.
    requestAnimationFrame(() => requestAnimationFrame(() => hero.classList.add('is-hero-in')));
  }

  // Thin gold progress bar tied to how far the page has been read.
  function initProgress() {
    if (!els.progress) return;
    let raf = null;
    const paint = () => {
      raf = null;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      els.progress.style.transform = `scaleX(${p})`;
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(paint); };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    paint();
  }

  // Pointer-tracked tilt + sheen for couple cards and the evening photo.
  function initTilt() {
    if (!motionOK() || !window.matchMedia) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const MAX = 7;
    document.addEventListener('pointermove', e => {
      const card = e.target.closest && e.target.closest('.couple-card, .tilt');
      if (!card) return;
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      card.style.setProperty('--ry', `${(px * MAX).toFixed(2)}deg`);
      card.style.setProperty('--rx', `${(-py * MAX).toFixed(2)}deg`);
    }, { passive: true });
    const reset = e => {
      const card = e.target.closest && e.target.closest('.couple-card, .tilt');
      if (!card) return;
      card.style.setProperty('--ry', '0deg');
      card.style.setProperty('--rx', '0deg');
    };
    document.addEventListener('pointerout', reset, { passive: true });
  }

  // Gentle parallax on the hero photograph while the hero is in view.
  function initParallax() {
    if (!motionOK() || !els.heroImage) return;
    let raf = null;
    const paint = () => {
      raf = null;
      const y = window.scrollY;
      if (y > window.innerHeight * 1.2) return;
      // Inline transform overrides the CSS breathe animation, so it has to carry the zoom too.
      els.heroImage.style.transform = `translate3d(0, ${(y * 0.1).toFixed(1)}px, 0) scale(1.06)`;
    };
    window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(paint); }, { passive: true });
  }

  /* ------------------------------------------------------------------ */
  async function init() {
    bindEvents();
    await loadData();
    route();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
