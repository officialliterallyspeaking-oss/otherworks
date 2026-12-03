/* ==========================================================================
   A New Spark — public gallery
   Reads photos.json (couples + photos) and renders the gallery following design.md.
   No face detection or biometric data exists anywhere in this file.
   ========================================================================== */
(() => {
  'use strict';

  const CONFIG = {
    dataUrl: 'photos.json',
    pageSize: 24,
  };

  const FLAME_SVG = '<svg class="flame" viewBox="0 0 24 32" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 1.5c.9 4.6 4.2 7 6.6 10.4C20.8 14.8 22 17.4 22 20.6 22 26.4 17.5 30.5 12 30.5S2 26.4 2 20.6c0-3.7 1.9-6.4 4-8.8.2 2.3 1.1 4 2.7 4.6C8.4 12.2 9.2 6.4 12 1.5z"/><path class="inner" d="M12.2 17.5c.4 2.1 2 3.1 3 4.7.6 1 .9 2 .9 3.1 0 2.9-1.8 4.9-4.1 4.9s-4.1-2-4.1-4.9c0-1.7.8-3 1.9-4.2.1 1 .5 1.8 1.2 2.1-.3-2 .1-4.2 1.2-5.7z"/></svg>';
  const DL_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const state = {
    data: null,
    dataError: null,
    photos: [],
    couples: [],
    byId: new Map(),
    byCouple: new Map(),
    route: { view: 'home' },
    allRendered: false,
    couplesRendered: false,
    shown: CONFIG.pageSize,
    allFilter: 'all',
    allShuffled: false,
    shuffledPhotos: [],
    search: '',
    alpha: 'ALL',
    featuredSlides: [],
    featuredIndex: 0,
    lb: { items: [], index: 0, pushed: false, zoomed: false, railKey: '' },
    defaultTitle: document.title,
    reduceMotion: false,
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const els = {
    topbar: $('#topbar'),
    progress: $('#pageProgress'),
    home: $('#homeView'),
    all: $('#allView'),
    couples: $('#couplesView'),
    couple: $('#coupleView'),
    notFound: $('#notFoundView'),
    heroImage: $('#heroImage'),
    heroSlideshowBtn: $('#heroSlideshowBtn'),
    railSlideshow: $('#railSlideshow'),
    mobileReelsBtn: $('#mobileReelsBtn'),
    featuredThumb: $('#featuredThumb'),
    featuredAvatars: $('#featuredAvatars'),
    featuredCounter: $('#featuredCounter'),
    featuredTitle: $('#featuredTitle'),
    featuredDesc: $('#featuredDesc'),
    featuredLink: $('#featuredLink'),
    featuredDots: $('#featuredDots'),
    featuredPrev: $('#featuredPrev'),
    featuredNext: $('#featuredNext'),
    spotlightThumb: $('#spotlightThumb'),
    gallerySummary: $('#gallerySummary'),
    galleryToolbar: $('#galleryToolbar'),
    galleryVisibleCount: $('#galleryVisibleCount'),
    shuffleGallery: $('#shuffleGallery'),
    panel: $('#galleryPanel'),
    search: $('#coupleSearch'),
    searchClear: $('#searchClear'),
    alphaBar: $('#alphaBar'),
    couplesGrid: $('#couplesGrid'),
    couplesCount: $('#couplesCount'),
    menuBtn: $('#menuBtn'),
    mobileMenu: $('#mobileMenu'),
    menuCountAll: $('#menuCountAll'),
    menuCountCouples: $('#menuCountCouples'),
    coupleTitle: $('#coupleTitle'),
    coupleMeta: $('#coupleMeta'),
    coupleGallery: $('#coupleGallery'),
    coupleNav: $('#coupleNav'),
    coupleCover: $('#coupleCover'),
    coupleCount: $('#coupleCount'),
    downloadAll: $('#downloadAll'),
    downloadAllLabel: $('#downloadAllLabel'),
    shareCoupleLink: $('#shareCoupleLink'),
    nfCode: $('#nfCode'),
    nfTitle: $('#nfTitle'),
    nfText: $('#nfText'),
    shareWhatsApp: $('#shareWhatsApp'),
    shareCopy: $('#shareCopy'),
    lightbox: $('#lightbox'),
    lbCounter: $('#lbCounter'),
    lbChips: $('#lbChips'),
    lbZoom: $('#lbZoom'),
    lbDownload: $('#lbDownload'),
    lbClose: $('#lbClose'),
    lbStage: $('#lbStage'),
    lbFrame: $('#lbFrame'),
    lbPrev: $('#lbPrev'),
    lbNext: $('#lbNext'),
    lbImage: $('#lbImage'),
    lbCaption: $('#lbCaption'),
    lbRail: $('#lbRail'),
    lbBar: $('#lbBar'),
  };

  state.reduceMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const motionOK = () => !state.reduceMotion;

  /* ------------------------------------------------------------------ */
  /* Data & Helpers                                                      */
  /* ------------------------------------------------------------------ */

  function thumbFor(file) {
    const i = file.lastIndexOf('/');
    return i >= 0 ? `${file.slice(0, i + 1)}thumbs/${file.slice(i + 1)}` : `thumbs/${file}`;
  }

  const TITLE_RE = /^(?:(?:Deacon|Deaconess|Pastor|Pastor\s*\(Mrs\)|Mr|Mrs|Ms|Dr|Chief|Engr|Rev)\s+)+/i;
  function surnameOf(names) {
    const first = String(names || '').split(/\s*&\s*/)[0].trim();
    return first.replace(TITLE_RE, '').trim() || first;
  }

  function initialOf(names) {
    const ch = surnameOf(names).charAt(0).toUpperCase();
    return /[A-Z]/.test(ch) ? ch : '#';
  }

  function plural(n, word) {
    return `${n} ${word}${n === 1 ? '' : 's'}`;
  }

  function basename(file) {
    return file.slice(file.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
  }

  function setImgWithFallback(img, primarySrc, fallbackSrc) {
    if (!img) return;
    img.referrerPolicy = 'no-referrer';
    img.src = primarySrc;
    if (fallbackSrc && fallbackSrc !== primarySrc) {
      img.addEventListener('error', () => {
        if (img.dataset.fallback) return;
        img.dataset.fallback = '1';
        img.src = fallbackSrc;
      }, { once: true });
    }
  }

  function normalise(raw) {
    const data = raw && typeof raw === 'object' ? raw : {};
    const couples = (Array.isArray(data.couples) ? data.couples : [])
      .filter(c => c && c.id)
      .map(c => ({
        id: String(c.id),
        names: String(c.names || c.id).trim(),
        cover: c.cover ? String(c.cover) : null,
      }))
      .sort((a, b) => (
        surnameOf(a.names).localeCompare(surnameOf(b.names), undefined, { sensitivity: 'base' })
        || a.names.localeCompare(b.names, undefined, { sensitivity: 'base' })
      ));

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

  function namesFor(p) {
    return p.couples.map(id => state.byId.get(id)).filter(Boolean).map(c => c.names);
  }

  function altFor(p) {
    if (p.alt) return p.alt;
    const names = namesFor(p);
    if (!names.length) return 'Candid moment at A New Spark couples dinner';
    if (names.length === 1) return `${names[0]} at A New Spark`;
    return `${names.slice(0, -1).join(', ')} with ${names[names.length - 1]} at A New Spark`;
  }

  function captionLabelFor(p) {
    const names = namesFor(p);
    if (!names.length) return 'Evening celebration';
    if (names.length === 1) return names[0];
    return `${names[0]} + ${names.length - 1}`;
  }

  function coverPhotoFor(couple) {
    const photos = state.byCouple.get(couple.id) || [];
    if (couple.cover) {
      const known = state.photos.find(p => p.file === couple.cover);
      if (known) return known;
      return { file: couple.cover, thumb: thumbFor(couple.cover), w: 0, h: 0, couples: [couple.id], alt: '' };
    }
    return photos[0] || null;
  }

  function applyEventMeta() {
    const n = state.photos.length;
    const c = state.couples.length;
    if (els.menuCountAll) els.menuCountAll.textContent = n ? `(${n})` : '';
    if (els.menuCountCouples) els.menuCountCouples.textContent = c ? `(${c})` : '';

    buildFeaturedSlides();
    renderFeaturedSlide(0);
  }

  const FEATURED_COUPLE_PROFILES = [
    {
      id: 'olalekan-ihinkalu',
      bio: 'Celebrated their 10th year wedding Anniversary and they are blessed with 2 children - Eden and Praise Ihinkalu.',
    },
    {
      id: 'oche-otorkpa',
      bio: 'They have been married for over 20 years and they are blessed with two children - Annabel. They are the current presiding Pastors in charge of the RCCG, City of Grace Youth Church, Lokoja, Kogi State, Nigeria.',
    },
    {
      id: 'odunayo',
      bio: 'They have been married for over 5 years and have been blessed with 2 children - baby Capacity. They are senior ministers in the Youth church.',
    },
    {
      id: 'olabode-ilesanmi',
      bio: 'They have been married for over 5 years and are blessed with Ireoluwa, they are MC of this year Couples Dinner.',
    },
    {
      id: 'folagbade',
      bio: 'Mr. Folagbade is the current CMD of the Kogi State Specialist Hospital, Lokoja, Kogi State. Mrs Folagbade is the CEO of LullisCakes. They have been married for over 20 years and have been blessed with 4 kids.',
    },
  ];

  function buildFeaturedSlides() {
    const widePool = state.photos.filter(p => p.w > p.h);
    const orderedCouples = [...state.couples].sort((a, b) => {
      const aCount = (state.byCouple.get(a.id) || []).length;
      const bCount = (state.byCouple.get(b.id) || []).length;
      return bCount - aCount || surnameOf(a.names).localeCompare(surnameOf(b.names));
    });

    const featuredItems = FEATURED_COUPLE_PROFILES
      .map(entry => {
        const couple = state.byId.get(entry.id);
        return couple ? { couple, bio: entry.bio } : null;
      })
      .filter(Boolean);

    const selected = featuredItems.length
      ? featuredItems
      : orderedCouples.slice(0, 5).map(couple => ({ couple, bio: '' }));

    const usedBackdrops = new Set();

    state.featuredSlides = selected.map(({ couple, bio }, idx) => {
      const couplePhotos = state.byCouple.get(couple.id) || [];
      const thumbPhoto = coverPhotoFor(couple) || couplePhotos[0] || state.photos[0];
      // Prefer a landscape frame for the full-bleed hero backdrop so faces compose naturally on the right
      let backdrop = couplePhotos.find(p => p.w > p.h && !usedBackdrops.has(p.file))
        || widePool.find(p => !usedBackdrops.has(p.file))
        || widePool[idx % Math.max(1, widePool.length)]
        || thumbPhoto;
      if (backdrop) usedBackdrops.add(backdrop.file);
      return { couple, bio, count: couplePhotos.length, thumbPhoto, backdrop };
    });

    if (els.spotlightThumb && orderedCouples[2]) {
      const spot = coverPhotoFor(orderedCouples[2]);
      if (spot) setImgWithFallback(els.spotlightThumb, spot.thumb, spot.file);
    }
  }

  function renderFeaturedSlide(index) {
    const slides = state.featuredSlides;
    if (!slides.length) return;
    const safeIdx = (index + slides.length) % slides.length;
    state.featuredIndex = safeIdx;
    const slide = slides[safeIdx];

    if (els.heroImage && slide.backdrop) {
      setImgWithFallback(els.heroImage, slide.backdrop.file, slide.backdrop.thumb);
    }
    if (els.featuredThumb && slide.thumbPhoto) {
      setImgWithFallback(els.featuredThumb, slide.thumbPhoto.thumb, slide.thumbPhoto.file);
    }
    if (els.railAvatar && slide.thumbPhoto) {
      setImgWithFallback(els.railAvatar, slide.thumbPhoto.thumb, slide.thumbPhoto.file);
    }
    if (els.railAvatarLink) {
      els.railAvatarLink.href = `#/couple/${encodeURIComponent(slide.couple.id)}`;
      els.railAvatarLink.setAttribute('data-tip', slide.couple.names);
    }

    if (els.featuredCounter) {
      els.featuredCounter.textContent = `${String(safeIdx + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`;
    }
    if (els.featuredTitle) els.featuredTitle.textContent = slide.couple.names;
    if (els.featuredDesc) {
      els.featuredDesc.textContent = slide.bio
        || `${plural(slide.count, 'photograph')} captured from portraits to evening dinner moments.`;
    }
    if (els.featuredLink) {
      els.featuredLink.href = `#/couple/${encodeURIComponent(slide.couple.id)}`;
    }

    if (els.featuredAvatars) {
      const frag = document.createDocumentFragment();
      const neighbours = [slides[(safeIdx + 1) % slides.length], slides[(safeIdx + 2) % slides.length]].filter(Boolean);
      neighbours.forEach(nb => {
        if (!nb.thumbPhoto) return;
        const dot = document.createElement('span');
        dot.className = 'dock-avatar-dot';
        const im = document.createElement('img');
        setImgWithFallback(im, nb.thumbPhoto.thumb, nb.thumbPhoto.file);
        im.alt = '';
        dot.appendChild(im);
        frag.appendChild(dot);
      });
      const plus = document.createElement('span');
      plus.className = 'dock-avatar-plus';
      plus.textContent = '+';
      frag.appendChild(plus);
      els.featuredAvatars.replaceChildren(frag);
    }

    if (els.featuredDots) {
      const frag = document.createDocumentFragment();
      slides.forEach((s, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'dock-dash' + (i === safeIdx ? ' is-active' : '');
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', i === safeIdx ? 'true' : 'false');
        b.setAttribute('aria-label', `Feature ${s.couple.names}`);
        b.addEventListener('click', () => renderFeaturedSlide(i));
        frag.appendChild(b);
      });
      els.featuredDots.replaceChildren(frag);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Router & Navigation                                                 */
  /* ------------------------------------------------------------------ */

  function parseHash() {
    const raw = location.hash;
    if (!raw || raw === '#' || raw === '#/' || raw === '#main') {
      return { view: 'home' };
    }
    if (!raw.startsWith('#/')) return state.route;
    const parts = raw.slice(2).split('/').filter(Boolean);
    if (parts.length === 0) return { view: 'home' };
    if (['all', 'photos', 'gallery'].includes(parts[0])) return { view: 'all' };
    if (parts[0] === 'couples' && parts.length === 1) return { view: 'couples' };
    if (parts[0] === 'couple' && parts[1]) {
      return { view: 'couple', id: decodeURIComponent(parts.slice(1).join('/')) };
    }
    return { view: 'notfound', path: raw };
  }

  function sameRoute(a, b) {
    return a.view === b.view && a.id === b.id && a.path === b.path && a.missingCouple === b.missingCouple;
  }

  function route() {
    const next = parseHash();
    const same = sameRoute(next, state.route);
    const viewChanged = next.view !== state.route.view;
    state.route = next;

    if (!same || next.view === 'home') render();
    else updateNav();

    if (viewChanged) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }

  function render() {
    const r = state.route;
    if (els.home) els.home.hidden = r.view !== 'home';
    if (els.all) els.all.hidden = r.view !== 'all';
    if (els.couples) els.couples.hidden = r.view !== 'couples';
    if (els.couple) els.couple.hidden = r.view !== 'couple';
    if (els.notFound) els.notFound.hidden = r.view !== 'notfound';

    if (r.view === 'home') {
      document.title = state.defaultTitle;
    } else if (r.view === 'all') {
      renderAllView();
      document.title = 'All photos · A New Spark';
    } else if (r.view === 'couples') {
      renderCouplesView();
      document.title = 'The couples · A New Spark';
    } else if (r.view === 'couple') {
      renderCouple(r.id);
    } else {
      renderNotFound(r);
      document.title = 'Page not found · A New Spark';
    }
    updateNav();
  }

  function updateNav() {
    if (els.topbar) {
      const solid = state.route.view !== 'home' || window.scrollY > 24;
      els.topbar.classList.toggle('is-solid', solid);
    }
    const links = {
      home: '.rail-btn[href="#/"]',
      all: '.rail-btn[href="#/all"]',
      couples: '.rail-btn[href="#/couples"]',
    };
    Object.entries(links).forEach(([key, sel]) => {
      const el = $(sel);
      if (!el) return;
      const active = state.route.view === key || (key === 'couples' && state.route.view === 'couple');
      if (active) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    });
  }

  function setMenu(open) {
    if (!els.mobileMenu || !els.menuBtn) return;
    els.mobileMenu.hidden = !open;
    els.menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    els.menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    els.menuBtn.classList.toggle('is-open', open);
    document.body.classList.toggle('no-scroll', open);
    if (open) {
      const firstLink = $('a', els.mobileMenu);
      if (firstLink) firstLink.focus();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Shared Components                                                   */
  /* ------------------------------------------------------------------ */

  function emptyState(title, text, actionLabel, actionFn) {
    const d = document.createElement('div');
    d.className = 'empty';
    d.innerHTML = `${FLAME_SVG}<h3></h3><p></p>`;
    $('h3', d).textContent = title;
    $('p', d).textContent = text;
    if (actionLabel && actionFn) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn--sm';
      b.textContent = actionLabel;
      b.addEventListener('click', actionFn);
      d.appendChild(b);
    }
    return d;
  }

  function coupleCardEl(c, displayIndex) {
    const n = (state.byCouple.get(c.id) || []).length;
    const cover = coverPhotoFor(c);
    const a = document.createElement('a');
    a.className = 'couple-card reveal' + (cover ? '' : ' couple-card--placeholder');
    a.href = `#/couple/${encodeURIComponent(c.id)}`;
    a.style.setProperty('--d', `${(displayIndex % 10) * 35}ms`);

    const media = document.createElement('div');
    media.className = 'couple-card__media';
    if (cover) {
      const img = document.createElement('img');
      setImgWithFallback(img, cover.thumb, cover.file);
      img.alt = `Portrait of ${c.names}`;
      img.loading = 'lazy';
      img.decoding = 'async';
      media.appendChild(img);
    } else {
      media.insertAdjacentHTML('beforeend', FLAME_SVG);
    }

    const num = document.createElement('span');
    num.className = 'couple-card__index';
    num.setAttribute('aria-hidden', 'true');
    num.textContent = String(displayIndex + 1).padStart(2, '0');
    media.appendChild(num);

    const body = document.createElement('div');
    body.className = 'couple-card__body';
    const name = document.createElement('div');
    name.className = 'couple-card__name';
    name.textContent = c.names;
    const meta = document.createElement('div');
    meta.className = 'couple-card__meta';
    meta.textContent = plural(n, 'photo');
    body.append(name, meta);

    a.append(media, body);
    return a;
  }

  function photoItem(p, list, i) {
    const alt = altFor(p);
    const a = document.createElement('a');
    a.className = 'masonry__item reveal';
    a.href = p.file;
    a.setAttribute('aria-label', `Open photo ${i + 1} of ${list.length}: ${alt}`);
    a.style.setProperty('--d', `${(i % 10) * 40}ms`);

    const img = document.createElement('img');
    setImgWithFallback(img, p.thumb, p.file);
    img.alt = alt;
    img.loading = 'lazy';
    img.decoding = 'async';
    if (p.w && p.h) {
      img.width = p.w;
      img.height = p.h;
    }
    a.appendChild(img);

    const cap = document.createElement('div');
    cap.className = 'masonry__caption';
    const names = document.createElement('span');
    names.className = 'masonry__names';
    names.textContent = captionLabelFor(p);

    const dl = document.createElement('a');
    dl.className = 'masonry__dl';
    dl.href = p.file;
    dl.setAttribute('download', `A-New-Spark-${basename(p.file)}.jpg`);
    dl.setAttribute('aria-label', `Download ${alt}`);
    dl.title = 'Download full resolution';
    dl.innerHTML = DL_SVG;
    dl.addEventListener('click', e => e.stopPropagation());

    cap.append(names, dl);
    a.appendChild(cap);

    a.addEventListener('click', e => {
      e.preventDefault();
      openLightbox(list, i);
    });
    return a;
  }

  /* ------------------------------------------------------------------ */
  /* All Photos View                                                     */
  /* ------------------------------------------------------------------ */

  function filteredAllPhotos() {
    const base = state.allShuffled && state.shuffledPhotos.length ? state.shuffledPhotos : state.photos;
    if (state.allFilter === 'couples') return base.filter(p => p.couples.length > 0);
    if (state.allFilter === 'candid') return base.filter(p => p.couples.length === 0);
    if (state.allFilter === 'landscape') return base.filter(p => p.w > p.h);
    return base;
  }

  function renderAllView() {
    if (!els.panel) return;
    state.allRendered = true;

    if (els.gallerySummary) {
      els.gallerySummary.textContent = state.photos.length
        ? `${plural(state.photos.length, 'photo')} from the evening${state.couples.length ? `, grouped for ${plural(state.couples.length, 'couple')}` : ''}. Click any frame to inspect in full screen or download.`
        : 'Photos from the evening will appear here.';
    }

    if (state.dataError) {
      els.panel.replaceChildren(
        emptyState('Photos are being prepared', 'The gallery is not available right now. Please check back a little later.')
      );
      if (els.galleryVisibleCount) els.galleryVisibleCount.textContent = '';
      return;
    }

    const photos = filteredAllPhotos();
    if (!photos.length) {
      els.panel.replaceChildren(
        emptyState('No matching photographs', 'Try switching to All Moments to view the complete evening reel.', 'Show all moments', () => {
          setAllFilter('all');
        })
      );
      if (els.galleryVisibleCount) els.galleryVisibleCount.textContent = '0 frames';
      return;
    }

    const visibleCount = Math.min(state.shown, photos.length);
    if (els.galleryVisibleCount) {
      els.galleryVisibleCount.textContent = `Showing ${visibleCount} of ${photos.length}`;
    }

    const grid = document.createElement('div');
    grid.className = 'masonry';
    photos.slice(0, visibleCount).forEach((p, i) => grid.appendChild(photoItem(p, photos, i)));

    const wrap = document.createElement('div');
    wrap.appendChild(grid);

    if (visibleCount < photos.length) {
      const more = document.createElement('div');
      more.className = 'load-more';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn--dark';
      b.textContent = `Load more (${photos.length - visibleCount} remaining)`;
      b.addEventListener('click', () => {
        const from = state.shown;
        state.shown = Math.min(photos.length, state.shown + CONFIG.pageSize);
        for (let i = from; i < state.shown; i++) {
          grid.appendChild(photoItem(photos[i], photos, i));
        }
        observeReveals(grid);
        if (els.galleryVisibleCount) {
          els.galleryVisibleCount.textContent = `Showing ${state.shown} of ${photos.length}`;
        }
        if (state.shown >= photos.length) more.remove();
        else b.textContent = `Load more (${photos.length - state.shown} remaining)`;
      });
      more.appendChild(b);
      wrap.appendChild(more);
    }

    els.panel.replaceChildren(wrap);
    observeReveals(els.panel);
  }

  function setAllFilter(filter) {
    state.allFilter = filter;
    state.shown = CONFIG.pageSize;
    $$('.segmented__btn', els.galleryToolbar).forEach(btn => {
      const active = btn.dataset.filter === filter;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    renderAllView();
  }

  function toggleShuffleGallery() {
    state.allShuffled = !state.allShuffled;
    if (state.allShuffled) {
      const copy = [...state.photos];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      state.shuffledPhotos = copy;
    } else {
      state.shuffledPhotos = [];
    }
    state.shown = CONFIG.pageSize;
    if (els.shuffleGallery) {
      els.shuffleGallery.textContent = state.allShuffled ? 'Original order' : 'Shuffle order';
      els.shuffleGallery.setAttribute('aria-pressed', state.allShuffled ? 'true' : 'false');
    }
    renderAllView();
  }

  /* ------------------------------------------------------------------ */
  /* Couples Directory View                                              */
  /* ------------------------------------------------------------------ */

  function renderAlphaBar() {
    if (!els.alphaBar || !state.couples.length) return;
    const letters = Array.from(new Set(state.couples.map(c => initialOf(c.names)))).sort();
    const frag = document.createDocumentFragment();

    const makeBtn = (key, label) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'alpha-btn' + (state.alpha === key ? ' is-active' : '');
      b.textContent = label;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', state.alpha === key ? 'true' : 'false');
      b.addEventListener('click', () => {
        state.alpha = key;
        renderAlphaBar();
        renderCouplesGrid();
      });
      return b;
    };

    frag.appendChild(makeBtn('ALL', 'All'));
    letters.forEach(ch => frag.appendChild(makeBtn(ch, ch)));
    els.alphaBar.replaceChildren(frag);
  }

  function renderCouplesView() {
    if (!state.couplesRendered) {
      state.couplesRendered = true;
      renderAlphaBar();
    }
    renderCouplesGrid();
  }

  function renderCouplesGrid() {
    if (!els.couplesGrid) return;
    if (els.search) els.search.disabled = !!state.dataError || !state.couples.length;
    if (els.searchClear) els.searchClear.hidden = !state.search.trim();

    if (state.dataError) {
      els.couplesGrid.replaceChildren(emptyState('Couples are being prepared', 'Please check back a little later.'));
      return;
    }
    if (!state.couples.length) {
      els.couplesGrid.replaceChildren(
        emptyState('No couples yet', 'Each couple will get their own gallery once the photos are sorted.')
      );
      return;
    }

    const q = state.search.trim().toLowerCase();
    const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    const nq = norm(q).trim();

    let list = state.couples;
    if (state.alpha !== 'ALL') {
      list = list.filter(c => initialOf(c.names) === state.alpha);
    }
    if (nq) {
      list = list.filter(c => c.names.toLowerCase().includes(q) || norm(c.names).includes(nq));
    }

    if (!list.length) {
      els.couplesGrid.replaceChildren();
      if (els.couplesCount) els.couplesCount.textContent = '0 couples shown';
      els.couplesGrid.appendChild(
        emptyState(
          'No couple found',
          state.search.trim()
            ? `Nothing matches “${state.search.trim()}”. Try another surname or reset filters.`
            : `No couples under “${state.alpha}”.`,
          'Reset filters',
          () => {
            state.search = '';
            state.alpha = 'ALL';
            if (els.search) els.search.value = '';
            renderAlphaBar();
            renderCouplesGrid();
            if (els.search) els.search.focus();
          }
        )
      );
      return;
    }

    if (els.couplesCount) {
      els.couplesCount.textContent = nq || state.alpha !== 'ALL'
        ? `Showing ${plural(list.length, 'couple')}`
        : `${plural(list.length, 'couple')} at the dinner`;
    }

    const frag = document.createDocumentFragment();
    list.forEach((c) => {
      const idx = state.couples.findIndex(item => item.id === c.id);
      frag.appendChild(coupleCardEl(c, idx >= 0 ? idx : 0));
    });
    els.couplesGrid.replaceChildren(frag);
    observeReveals(els.couplesGrid);
  }

  /* ------------------------------------------------------------------ */
  /* Couple Detail View                                                  */
  /* ------------------------------------------------------------------ */

  function renderCouple(id) {
    const couple = state.byId.get(id);
    if (!couple) {
      state.route = { view: 'notfound', path: `#/couple/${id}`, missingCouple: id };
      render();
      return;
    }
    const photos = state.byCouple.get(id) || [];
    document.title = `${couple.names} · A New Spark`;
    if (els.coupleTitle) els.coupleTitle.textContent = couple.names;
    if (els.coupleMeta) {
      els.coupleMeta.replaceChildren();
      const strong = document.createElement('strong');
      strong.textContent = plural(photos.length, 'photo');
      els.coupleMeta.append(
        strong,
        document.createTextNode(' · A New Spark, 28 November 2026 · RCCG City of Grace Youth Church, Lokoja')
      );
    }

    const coverPhoto = coverPhotoFor(couple);
    if (els.coupleCover) {
      els.coupleCover.replaceChildren();
      els.coupleCover.classList.toggle('couple-hero__cover--empty', !coverPhoto);
      if (coverPhoto) {
        const img = document.createElement('img');
        setImgWithFallback(img, coverPhoto.thumb, coverPhoto.file);
        img.alt = '';
        img.decoding = 'async';
        if (coverPhoto.w && coverPhoto.h) {
          img.width = coverPhoto.w;
          img.height = coverPhoto.h;
        }
        els.coupleCover.appendChild(img);
      }
    }

    if (els.coupleCount) {
      els.coupleCount.textContent = photos.length ? `Showing ${photos.length} of ${photos.length}` : '';
    }
    if (els.downloadAll) {
      els.downloadAll.hidden = !(photos.length && window.JSZip);
      els.downloadAll.onclick = () => downloadAll(couple, photos);
    }
    if (els.shareCoupleLink) {
      els.shareCoupleLink.onclick = () => copyLinkWithFeedback(els.shareCoupleLink, `${couple.names} · A New Spark`);
    }

    if (photos.length) {
      renderJustified(els.coupleGallery, photos);
    } else {
      els.coupleGallery.replaceChildren(
        emptyState('No photos yet', 'Photos of this couple have not been added yet. Please check back soon.')
      );
    }

    if (els.coupleNav) {
      els.coupleNav.replaceChildren();
      const idx = state.couples.findIndex(c => c.id === id);
      const prev = state.couples[idx - 1];
      const next = state.couples[idx + 1];

      const makeNavCard = (target, dirText) => {
        const a = document.createElement('a');
        a.className = 'couple-nav__link';
        a.href = `#/couple/${encodeURIComponent(target.id)}`;
        const cov = coverPhotoFor(target);
        if (cov) {
          const im = document.createElement('img');
          setImgWithFallback(im, cov.thumb, cov.file);
          im.alt = '';
          im.loading = 'lazy';
          a.appendChild(im);
        }
        const txt = document.createElement('div');
        const dir = document.createElement('span');
        dir.className = 'couple-nav__dir';
        dir.textContent = dirText;
        const nm = document.createElement('span');
        nm.className = 'couple-nav__name';
        nm.textContent = target.names;
        txt.append(dir, nm);
        a.appendChild(txt);
        return a;
      };

      if (prev) els.coupleNav.appendChild(makeNavCard(prev, '← Previous couple'));
      else els.coupleNav.appendChild(document.createElement('span'));
      if (next) els.coupleNav.appendChild(makeNavCard(next, 'Next couple →'));
    }

    observeReveals(els.coupleGallery);
  }

  function renderJustified(container, photos) {
    if (!container) return;
    container.replaceChildren();
    let W = container.clientWidth || container.getBoundingClientRect().width;
    if (!W) {
      const token = (container.__packToken = (container.__packToken || 0) + 1);
      if (!container.__packRetried) {
        container.__packRetried = true;
        requestAnimationFrame(() => {
          if (container.__packToken === token) renderJustified(container, photos);
        });
        return;
      }
      W = Math.max(320, (window.innerWidth || 1200) - 36);
    }
    container.__packRetried = false;

    const gap = W >= 1100 ? 16 : W >= 640 ? 14 : 10;
    const targetH = W >= 1100 ? 310 : W >= 640 ? 255 : Math.min(240, Math.round(W * 0.62));
    const ratio = p => (p.w && p.h) ? p.w / p.h : 2 / 3;
    const rows = [];
    let row = [];
    let sum = 0;

    for (const p of photos) {
      row.push(p);
      sum += ratio(p);
      if (targetH * sum + gap * (row.length - 1) >= W) {
        rows.push(row);
        row = [];
        sum = 0;
      }
    }
    if (row.length) rows.push(row);

    const frag = document.createDocumentFragment();
    rows.forEach((r, ri) => {
      const last = ri === rows.length - 1;
      const rowEl = document.createElement('div');
      rowEl.className = 'gallery-rows__row';
      const ratios = r.reduce((a, p) => a + ratio(p), 0);
      const fillH = (W - gap * (r.length - 1)) / ratios;
      const h = last ? Math.min(targetH, fillH) : fillH;
      if (last && Math.round(h * ratios + gap * (r.length - 1)) < W - 2) {
        rowEl.classList.add('gallery-rows__row--single');
      }

      const widths = r.map(p => Math.floor(h * ratio(p)));
      let remainder = Math.round(h * ratios + gap * (r.length - 1))
        - widths.reduce((a, b) => a + b, 0)
        - gap * (r.length - 1);
      const order = r.map((_, i) => i).sort((a, b) => widths[b] - widths[a]);
      for (let k = 0; remainder > 0 && order.length; k++, remainder--) {
        widths[order[k % order.length]] += 1;
      }

      const hPx = Math.round(h);
      r.forEach((p, i) => {
        const a = photoItem(p, photos, photos.indexOf(p));
        a.style.height = `${hPx}px`;
        a.style.width = `${widths[i]}px`;
        if (r.length === 1) {
          a.classList.add('masonry__item--single');
          const maxH = Math.min(targetH * 1.18, p.h || targetH, W / ratio(p));
          a.style.height = `${Math.round(maxH)}px`;
          a.style.width = `${Math.round(maxH * ratio(p))}px`;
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
    if (!els.downloadAll || !els.downloadAllLabel) return;
    const label = els.downloadAllLabel.textContent;
    const btn = els.downloadAll;
    btn.disabled = true;
    els.downloadAllLabel.textContent = 'Preparing…';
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
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      els.downloadAllLabel.textContent = 'Downloaded ✓';
    } catch (err) {
      els.downloadAllLabel.textContent = 'Could not prepare zip';
    }
    setTimeout(() => {
      els.downloadAllLabel.textContent = label;
      btn.disabled = false;
    }, 2500);
  }

  function renderNotFound(r) {
    if (!els.nfCode || !els.nfTitle || !els.nfText) return;
    if (r.missingCouple) {
      els.nfCode.textContent = 'Hmm';
      els.nfTitle.textContent = 'We couldn’t find that couple';
      els.nfText.textContent = 'They may have been renamed, or the link may be out of date. Browse the directory to find them.';
    } else {
      els.nfCode.textContent = '404';
      els.nfTitle.textContent = 'We couldn’t find that page';
      els.nfText.textContent = 'The link may be out of date. Head back to the gallery to keep browsing.';
    }
  }

  /* ------------------------------------------------------------------ */
  /* Museum Lightbox with Zoom & Filmstrip Rail                          */
  /* ------------------------------------------------------------------ */

  function setLightboxZoom(zoomed) {
    state.lb.zoomed = Boolean(zoomed);
    if (els.lbFrame) els.lbFrame.classList.toggle('is-zoomed', state.lb.zoomed);
    if (els.lbZoom) els.lbZoom.setAttribute('aria-pressed', state.lb.zoomed ? 'true' : 'false');
  }

  function renderLightboxRail() {
    if (!els.lbRail) return;
    const { items, index } = state.lb;
    const key = items.map(p => p.file).join('|');
    if (state.lb.railKey !== key) {
      state.lb.railKey = key;
      const frag = document.createDocumentFragment();
      items.forEach((p, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lb-rail-item';
        btn.setAttribute('aria-label', `Jump to photo ${i + 1}`);
        const img = document.createElement('img');
        setImgWithFallback(img, p.thumb, p.file);
        img.alt = '';
        img.loading = 'lazy';
        btn.appendChild(img);
        btn.addEventListener('click', () => {
          state.lb.index = i;
          renderLightbox();
        });
        frag.appendChild(btn);
      });
      els.lbRail.replaceChildren(frag);
    }

    const railBtns = $$('.lb-rail-item', els.lbRail);
    railBtns.forEach((btn, i) => {
      const active = i === index;
      btn.classList.toggle('is-active', active);
      if (active) {
        btn.scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', inline: 'center', block: 'nearest' });
      }
    });
    els.lbRail.hidden = items.length < 2;
  }

  function openLightbox(items, index) {
    if (!items.length || !els.lightbox) return;
    state.lb.items = items;
    state.lb.index = Math.max(0, Math.min(index, items.length - 1));
    setLightboxZoom(false);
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
    setLightboxZoom(false);

    const alt = altFor(p);
    if (els.lbImage) {
      setImgWithFallback(els.lbImage, p.file, p.thumb);
      els.lbImage.alt = alt;
    }
    if (els.lbCounter) els.lbCounter.textContent = `${index + 1} / ${items.length}`;
    if (els.lbCaption) els.lbCaption.textContent = alt;
    if (els.lbDownload) {
      els.lbDownload.href = p.file;
      els.lbDownload.setAttribute('download', `A-New-Spark-${basename(p.file)}.jpg`);
    }
    if (els.lbBar) els.lbBar.style.width = `${((index + 1) / items.length) * 100}%`;

    if (els.lbChips) {
      els.lbChips.replaceChildren(
        ...p.couples.map(id => {
          const c = state.byId.get(id);
          if (!c) return document.createDocumentFragment();
          const a = document.createElement('a');
          a.className = 'lb-couple-link';
          a.href = `#/couple/${encodeURIComponent(c.id)}`;
          a.textContent = c.names;
          a.addEventListener('click', () => closeLightbox(true));
          return a;
        })
      );
    }

    const one = items.length < 2;
    if (els.lbPrev) els.lbPrev.disabled = one;
    if (els.lbNext) els.lbNext.disabled = one;
    renderLightboxRail();

    [items[index + 1], items[index - 1]].forEach(n => {
      if (n) {
        const im = new Image();
        im.referrerPolicy = 'no-referrer';
        im.src = n.file;
      }
    });
  }

  function step(delta) {
    const n = state.lb.items.length;
    if (!n) return;
    state.lb.index = (state.lb.index + delta + n) % n;
    renderLightbox();
  }

  function closeLightbox(keepHistory) {
    if (!els.lightbox || !els.lightbox.open) return;
    if (keepHistory) state.lb.pushed = false;
    setLightboxZoom(false);
    els.lightbox.close();
  }

  function bindLightbox() {
    if (!els.lightbox) return;
    els.lightbox.setAttribute('tabindex', '-1');
    if (els.lbClose) els.lbClose.addEventListener('click', () => closeLightbox());
    if (els.lbPrev) els.lbPrev.addEventListener('click', () => step(-1));
    if (els.lbNext) els.lbNext.addEventListener('click', () => step(1));
    if (els.lbZoom) els.lbZoom.addEventListener('click', () => setLightboxZoom(!state.lb.zoomed));
    if (els.lbFrame) {
      els.lbFrame.addEventListener('click', e => {
        e.stopPropagation();
        setLightboxZoom(!state.lb.zoomed);
      });
    }
    if (els.lbStage) {
      els.lbStage.addEventListener('click', e => {
        if (e.target === els.lbStage) closeLightbox();
      });
    }
    els.lightbox.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      else if (e.key === 'Home') { e.preventDefault(); state.lb.index = 0; renderLightbox(); }
      else if (e.key === 'End') { e.preventDefault(); state.lb.index = state.lb.items.length - 1; renderLightbox(); }
      else if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); setLightboxZoom(!state.lb.zoomed); }
    });
    els.lightbox.addEventListener('close', () => {
      document.body.classList.remove('no-scroll');
      setLightboxZoom(false);
      if (state.lb.pushed) {
        state.lb.pushed = false;
        history.back();
      }
    });

    let sx = 0;
    let sy = 0;
    let tracking = false;
    if (els.lbStage) {
      els.lbStage.addEventListener('pointerdown', e => {
        if (state.lb.zoomed) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        tracking = true;
        sx = e.clientX;
        sy = e.clientY;
      });
      els.lbStage.addEventListener('pointerup', e => {
        if (!tracking) return;
        tracking = false;
        const dx = e.clientX - sx;
        const dy = e.clientY - sy;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
      });
      els.lbStage.addEventListener('pointercancel', () => { tracking = false; });
    }

    window.addEventListener('popstate', () => {
      if (els.lightbox.open) {
        state.lb.pushed = false;
        els.lightbox.close();
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Reveal on Scroll & Reading Progress                                 */
  /* ------------------------------------------------------------------ */

  let io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(entries => {
      for (const en of entries) {
        if (en.isIntersecting) {
          en.target.classList.add('is-visible');
          io.unobserve(en.target);
        }
      }
    }, { rootMargin: '0px 0px -4% 0px', threshold: 0.04 });
  }

  function observeReveals(root) {
    if (!root) return;
    const items = $$('.reveal', root).filter(el => !el.classList.contains('is-visible'));
    if (!io || !motionOK()) {
      items.forEach(el => el.classList.add('is-visible'));
      return;
    }
    items.forEach(el => io.observe(el));
  }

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

  /* ------------------------------------------------------------------ */
  /* Share & Events                                                      */
  /* ------------------------------------------------------------------ */

  async function copyLinkWithFeedback(btn, title) {
    const url = location.href;
    const isRail = btn.classList.contains('rail-btn');
    const prevLabel = isRail ? btn.getAttribute('data-tip') : btn.textContent;
    const showStatus = (msg) => {
      if (isRail) btn.setAttribute('data-tip', msg);
      else btn.textContent = msg;
    };
    try {
      if (navigator.share) {
        await navigator.share({ title: title || document.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      showStatus('Link copied ✓');
    } catch (err) {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showStatus('Link copied ✓');
      } catch (e) {
        showStatus('Copy failed');
      }
      ta.remove();
    }
    setTimeout(() => showStatus(prevLabel || 'Copy gallery link'), 2200);
  }

  function bindShare() {
    if (els.shareWhatsApp) {
      els.shareWhatsApp.addEventListener('click', () => {
        els.shareWhatsApp.href = `https://wa.me/?text=${encodeURIComponent(`${document.title} ${location.href}`)}`;
      });
    }
    if (els.shareCopy) {
      els.shareCopy.addEventListener('click', () => copyLinkWithFeedback(els.shareCopy));
    }
  }

  function openSlideshow() {
    const slide = state.featuredSlides[state.featuredIndex];
    const startPhoto = slide && slide.backdrop;
    const idx = startPhoto ? state.photos.findIndex(p => p.file === startPhoto.file) : 0;
    openLightbox(state.photos, idx >= 0 ? idx : 0);
  }

  function bindEvents() {
    window.addEventListener('hashchange', () => {
      if (els.mobileMenu && !els.mobileMenu.hidden) setMenu(false);
      route();
    });
    window.addEventListener('scroll', updateNav, { passive: true });

    if (els.menuBtn && els.mobileMenu) {
      els.menuBtn.addEventListener('click', () => setMenu(els.mobileMenu.hidden));
      els.mobileMenu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !els.mobileMenu.hidden) {
          setMenu(false);
          els.menuBtn.focus();
        }
      });
      const mq = window.matchMedia ? window.matchMedia('(min-width: 900px)') : null;
      if (mq) {
        const onChange = () => { if (mq.matches && !els.mobileMenu.hidden) setMenu(false); };
        if (mq.addEventListener) mq.addEventListener('change', onChange);
        else if (mq.addListener) mq.addListener(onChange);
      }
    }

    if (els.featuredPrev) {
      els.featuredPrev.addEventListener('click', () => renderFeaturedSlide(state.featuredIndex - 1));
    }
    if (els.featuredNext) {
      els.featuredNext.addEventListener('click', () => renderFeaturedSlide(state.featuredIndex + 1));
    }
    if (els.heroSlideshowBtn) els.heroSlideshowBtn.addEventListener('click', openSlideshow);
    if (els.railSlideshow) els.railSlideshow.addEventListener('click', openSlideshow);
    if (els.mobileReelsBtn) {
      els.mobileReelsBtn.addEventListener('click', () => {
        setMenu(false);
        openSlideshow();
      });
    }

    if (els.galleryToolbar) {
      $$('.segmented__btn', els.galleryToolbar).forEach(btn => {
        btn.addEventListener('click', () => setAllFilter(btn.dataset.filter || 'all'));
      });
    }
    if (els.shuffleGallery) {
      els.shuffleGallery.addEventListener('click', toggleShuffleGallery);
    }

    let searchTimer = null;
    if (els.search) {
      els.search.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          state.search = els.search.value;
          renderCouplesGrid();
        }, 110);
      });
    }
    if (els.searchClear) {
      els.searchClear.addEventListener('click', () => {
        state.search = '';
        if (els.search) {
          els.search.value = '';
          els.search.focus();
        }
        renderCouplesGrid();
      });
    }

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (state.route.view === 'couple' && state.byId.get(state.route.id)) {
          renderJustified(els.coupleGallery, state.byCouple.get(state.route.id) || []);
        }
      }, 120);
    });

    bindLightbox();
    bindShare();
    initProgress();
    document.documentElement.classList.add('js');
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
