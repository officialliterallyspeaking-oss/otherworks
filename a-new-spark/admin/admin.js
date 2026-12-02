/* ==========================================================================
   A New Spark — admin tool (private page)
   Groups event photos by couple using reference photos labelled by the organiser.
   All face detection and matching runs in this browser tab (face-api.js,
   TensorFlow.js). Nothing is uploaded. Only the final grouping is exported.
   ========================================================================== */
(() => {
  'use strict';

  const CFG = Object.assign({ defaults: {}, event: {} }, window.ANS_ADMIN_CONFIG || {});
  const FLAME = '<svg class="flame" viewBox="0 0 24 32" aria-hidden="true"><path fill="currentColor" d="M12 1.5c.9 4.6 4.2 7 6.6 10.4C20.8 14.8 22 17.4 22 20.6 22 26.4 17.5 30.5 12 30.5S2 26.4 2 20.6c0-3.7 1.9-6.4 4-8.8.2 2.3 1.1 4 2.7 4.6C8.4 12.2 9.2 6.4 12 1.5z"/><path class="inner" d="M12.2 17.5c.4 2.1 2 3.1 3 4.7.6 1 .9 2 .9 3.1 0 2.9-1.8 4.9-4.1 4.9s-4.1-2-4.1-4.9c0-1.7.8-3 1.9-4.2.1 1 .5 1.8 1.2 2.1-.3-2 .1-4.2 1.2-5.7z"/><circle class="spark" cx="20.6" cy="4.2" r="1"/><circle class="spark" cx="4.6" cy="6.8" r=".8"/></svg>';
  const PLACEHOLDER = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  /* ------------------------------------------------------------------ */
  /* Small DOM helpers                                                   */
  /* ------------------------------------------------------------------ */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const yieldToUI = () => new Promise(r => setTimeout(r, 0));
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'htmlFor') el.htmlFor = v;
      else if (k in el && typeof v !== 'object' && typeof v !== 'function') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  function toast(msg, kind = '') {
    const t = h('div', { class: 'toast ' + (kind ? `toast--${kind}` : ''), text: msg });
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), 4500);
  }

  const fmtBytes = n => n > 1048576 ? `${(n / 1048576).toFixed(n > 104857600 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const slugify = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'photo';

  function downloadBlob(blob, filename) {
    const a = h('a', { href: URL.createObjectURL(blob), download: filename });
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  /* ------------------------------------------------------------------ */
  /* State + persistence                                                 */
  /* ------------------------------------------------------------------ */
  const state = {
    version: 1,
    step: 1,
    eventPhotos: [],        // uploads: { name, size, type } · imported: { name, imported:true, file, thumb, w, h }
    couples: [],            // { id, names, cover, refs: [{ id, name, blob|photoName, faces:[{role,box,score,size,desc}], status }] }
    settings: { threshold: CFG.defaults.threshold || 60, detector: CFG.defaults.detector || 'ssd' },
    results: {},            // photo name -> { w, h, faces: [{ box, score, size, desc, best, second, closeCall, skip }] }
    scan: { doneAt: null, scanned: 0, detector: null },
    manual: {},             // photo name -> { add: [coupleId], remove: [coupleId] }
    merged: {},             // old couple id -> id of the couple it was merged into (so a later photos.json import cannot bring it back)
    selected: { type: 'couple', id: null },
    approved: false,
    imported: null,
  };
  const blobs = new Map();      // photo name -> File (this session only)
  const thumbs = new Map();     // photo name -> Blob (small, this session only)
  const thumbURLs = new Map();  // photo name -> object URL
  const refURLs = new Map();    // ref id -> object URL
  const cropCache = new Map();  // refId:faceIdx -> dataURL
  const sel = new Set();        // review selection (photo names)
  const scan = { running: false, cancel: false };

  let modelsReady = false;
  let faceapi = null;

  const DB_NAME = 'a-new-spark-admin', STORE = 'kv';
  function idbOpen() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function idbGet(key) { const db = await idbOpen(); return new Promise((res, rej) => { const q = db.transaction(STORE, 'readonly').objectStore(STORE).get(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function idbSet(key, val) { const db = await idbOpen(); return new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(val, key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); }
  async function idbDel(key) { const db = await idbOpen(); return new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); }

  let saveTimer = null;
  function save() {
    const st = $('#saveStatus'); if (st) st.textContent = 'Saving…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try {
        await idbSet('state', { ...state, savedAt: Date.now() });
        if (st) st.textContent = 'Saved on this device ✓';
      } catch (e) { if (st) st.textContent = 'Could not save on this device'; }
    }, 500);
  }
  async function restore() {
    let saved = null;
    try { saved = await idbGet('state'); } catch (e) { saved = null; }
    if (!saved || saved.version !== 1) return false;
    for (const k of ['eventPhotos', 'couples', 'settings', 'results', 'scan', 'manual', 'merged', 'selected', 'approved', 'imported']) if (saved[k] !== undefined) state[k] = saved[k];
    if (!state.merged || typeof state.merged !== 'object') state.merged = {};
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* Couples & references                                                */
  /* ------------------------------------------------------------------ */
  const coupleById = id => state.couples.find(c => c.id === id);
  // Sort by family name, skipping the leading title (see the same rule in assets/js/app.js).
  const TITLE_RE = /^(?:(?:Deacon|Deaconess|Pastor|Pastor\s*\(Mrs\)|Mr|Mrs|Ms|Dr|Chief|Engr|Rev)\s+)+/i;
  const surnameOf = names => { const first = String(names || '').split(/\s*&\s*/)[0].trim(); return first.replace(TITLE_RE, '').trim() || first; };
  const sortedCouples = () => state.couples.slice().sort((a, b) => surnameOf(a.names).localeCompare(surnameOf(b.names), undefined, { sensitivity: 'base' }) || a.names.localeCompare(b.names, undefined, { sensitivity: 'base' }));
  function uniqueCoupleId(base) { let id = base, n = 2; while (coupleById(id)) id = `${base}-${n++}`; return id; }
  function namesFromFile(name) { return name.replace(/\.[^.]+$/, '').replace(/\s+and\s+/gi, ' & ').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function addCouple(names) {
    const c = { id: uniqueCoupleId(slugify(names || 'couple')), names: names || 'New couple', refs: [], cover: null };
    state.couples.push(c); save(); renderCouples(); return c;
  }
  function refImageSrc(ref) {
    if (ref.blob) { if (!refURLs.has(ref.id)) refURLs.set(ref.id, URL.createObjectURL(ref.blob)); return refURLs.get(ref.id); }
    if (ref.photoName) return thumbSrc(ref.photoName);
    return PLACEHOLDER;
  }
  function persons() {
    const map = new Map();
    for (const c of state.couples) for (const ref of c.refs) for (const f of (ref.faces || [])) {
      if (f.role !== 'husband' && f.role !== 'wife') continue;
      const key = c.id + '|' + f.role;
      if (!map.has(key)) map.set(key, { coupleId: c.id, role: f.role, descs: [] });
      map.get(key).descs.push(f.desc);
    }
    return [...map.values()].map(p => {
      const mean = new Float32Array(128);
      for (const d of p.descs) for (let i = 0; i < 128; i++) mean[i] += d[i];
      for (let i = 0; i < 128; i++) mean[i] /= p.descs.length;
      return { ...p, mean, n: p.descs.length };
    });
  }
  const labelledFaceCount = () => persons().reduce((n, p) => n + p.n, 0);
  const refsSignature = () => JSON.stringify(state.couples.map(c => [c.id, c.refs.map(r => (r.faces || []).map(f => f.role))]));

  /* ------------------------------------------------------------------ */
  /* Models                                                              */
  /* ------------------------------------------------------------------ */
  function setModelStatus(msg, isError) { const el = $('#modelStatus'); el.textContent = msg; el.style.borderLeftColor = isError ? 'var(--bad)' : 'var(--gold-500)'; }
  async function loadModels() {
    if (modelsReady) return true;
    if (!window.faceapi) { setModelStatus('The face-matching library could not be loaded. Check that admin/vendor/face-api.js exists.', true); throw new Error('face-api missing'); }
    faceapi = window.faceapi;
    setModelStatus('Loading the face model (about 13 MB, only the first time)…');
    const t0 = performance.now();
    try {
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(CFG.modelPath),
        faceapi.nets.ssdMobilenetv1.loadFromUri(CFG.modelPath),
        faceapi.nets.faceLandmark68Net.loadFromUri(CFG.modelPath),
        faceapi.nets.faceRecognitionNet.loadFromUri(CFG.modelPath),
      ]);
    } catch (e) {
      setModelStatus('Could not load the face model files from ' + CFG.modelPath + '. Make sure the admin/vendor/model folder was uploaded with the site.', true);
      throw e;
    }
    modelsReady = true;
    setModelStatus(`Face model ready in ${((performance.now() - t0) / 1000).toFixed(1)} s. Detection and matching run only in this browser.`);
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* Images                                                              */
  /* ------------------------------------------------------------------ */
  async function decodeImage(blob, maxEdge) {
    let bmp = null;
    try { bmp = await createImageBitmap(blob); }
    catch (e) {
      bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('Could not read image')); im.src = URL.createObjectURL(blob); });
    }
    const srcW = bmp.width, srcH = bmp.height;
    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH) || 1);
    const w = Math.max(1, Math.round(srcW * scale)), hgt = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = hgt;
    const ctx = canvas.getContext('2d'); ctx.drawImage(bmp, 0, 0, w, hgt);
    if (bmp.close) bmp.close();
    return { canvas, srcW, srcH };
  }
  function downscaleCanvas(src, maxEdge) {
    const scale = Math.min(1, maxEdge / Math.max(src.width, src.height));
    if (scale >= 1) return src;
    const c = document.createElement('canvas'); c.width = Math.round(src.width * scale); c.height = Math.round(src.height * scale);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  const canvasToBlob = (canvas, quality = 0.85, type = 'image/jpeg') => new Promise(res => canvas.toBlob(b => res(b), type, quality));

  async function detectFacesOnCanvas(canvas, detector) {
    const opts = detector === 'tiny'
      ? new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.5 })
      : new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 });
    const dets = await faceapi.detectAllFaces(canvas, opts).withFaceLandmarks().withFaceDescriptors();
    const W = canvas.width, H = canvas.height;
    return dets.map(d => {
      const b = d.detection.box;
      return { box: [b.x / W, b.y / H, b.width / W, b.height / H], score: d.detection.score, size: Math.round(b.width), desc: Float32Array.from(d.descriptor) };
    });
  }

  function thumbSrc(name) {
    if (thumbURLs.has(name)) return thumbURLs.get(name);
    if (thumbs.has(name)) { const u = URL.createObjectURL(thumbs.get(name)); thumbURLs.set(name, u); return u; }
    const entry = state.eventPhotos.find(p => p.name === name);
    if (entry && entry.imported) return '../' + entry.thumb;
    return PLACEHOLDER;
  }
  async function setThumb(img, name) {
    if (thumbURLs.has(name) || thumbs.has(name) || (state.eventPhotos.find(p => p.name === name) || {}).imported) { img.src = thumbSrc(name); return; }
    const blob = blobs.get(name); if (!blob) return;
    try {
      const d = await decodeImage(blob, 320);
      const tb = await canvasToBlob(d.downscale ? d.downscale : downscaleCanvas(d.canvas, 320), 0.8);
      d.canvas.width = d.canvas.height = 0;
      thumbs.set(name, tb);
      if (img.isConnected) img.src = thumbSrc(name);
    } catch (e) { /* leave placeholder */ }
  }

  function faceCropUrl(ref, faceIdx) {
    const key = ref.id + ':' + faceIdx;
    if (cropCache.has(key)) return cropCache.get(key);
    const face = ref.faces[faceIdx];
    const src = ref.blob || thumbs.get(ref.photoName) || blobs.get(ref.photoName);
    if (!src || !face) return PLACEHOLDER;
    (async () => {
      try {
        const d = await decodeImage(src, 480);
        const W = d.canvas.width, H = d.canvas.height;
        const [x, y, w, hh] = face.box; const pad = 0.22;
        const sx = Math.max(0, (x - pad * w) * W), sy = Math.max(0, (y - pad * hh) * H);
        const sw = Math.min(W - sx, w * (1 + 2 * pad) * W), sh = Math.min(H - sy, hh * (1 + 2 * pad) * H);
        const c = document.createElement('canvas'); c.width = 96; c.height = 96;
        const ctx = c.getContext('2d');
        const s = Math.max(96 / sw, 96 / sh);
        ctx.drawImage(d.canvas, sx, sy, sw, sh, (96 - sw * s) / 2, (96 - sh * s) / 2, sw * s, sh * s);
        d.canvas.width = d.canvas.height = 0;
        const url = c.toDataURL('image/jpeg', 0.85);
        cropCache.set(key, url);
        $$(`img[data-crop="${key}"]`).forEach(im => { im.src = url; });
      } catch (e) { /* ignore */ }
    })();
    return PLACEHOLDER;
  }

  /* ------------------------------------------------------------------ */
  /* Step 1: event photos                                                */
  /* ------------------------------------------------------------------ */
  const IMAGE_RE = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;
  function uniqueName(name, taken) {
    if (!taken.has(name)) return name;
    const m = name.match(/^(.*?)(\.[^.]+)?$/);
    let n = 2, candidate;
    do { candidate = `${m[1]} (${n++})${m[2] || ''}`; } while (taken.has(candidate));
    return candidate;
  }
  async function addEventFiles(fileList) {
    const files = Array.from(fileList).filter(f => f.type.startsWith('image/') || IMAGE_RE.test(f.name));
    if (!files.length) { toast('No image files were found in that selection.', 'warn'); return; }
    const heic = files.filter(f => /\.(heic|heif)$/i.test(f.name)).length;
    const taken = new Set(state.eventPhotos.map(p => p.name));
    const added = [];
    for (const f of files) {
      const name = uniqueName(f.name, taken); taken.add(name);
      const existing = state.eventPhotos.find(p => p.name === name && p.imported);
      if (existing) state.eventPhotos = state.eventPhotos.filter(p => p !== existing); // same name as a published entry: the upload takes over, manual grouping is kept
      blobs.set(name, f);
      state.eventPhotos.push({ name, size: f.size, type: f.type });
      added.push(name);
    }
    renderEventStats(); renderScanSummary(); save();
    if (heic) toast(`${heic} HEIC/HEIF photo${heic > 1 ? 's' : ''} selected. Most browsers cannot read HEIC; export them as JPG from your phone first.`, 'warn');
    await generateThumbs(added);
  }
  function renderEventStats() {
    const uploads = state.eventPhotos.filter(p => !p.imported);
    const imported = state.eventPhotos.length - uploads.length;
    $('#eventCount').textContent = uploads.length;
    $('#eventSize').textContent = fmtBytes(uploads.reduce((s, p) => s + (p.size || 0), 0));
    $('#clearEvents').hidden = state.eventPhotos.length === 0;
    $('#eventHint').textContent = uploads.length
      ? `${plural(uploads.length, 'photo')} ready${imported ? `, plus ${plural(imported, 'photo')} already published (from photos.json)` : ''}. Large photos are reduced for the website when you export.`
      : 'Tip: 100–400 photos works well. Large photos are automatically reduced for the website when you export.';
    updateStep1Hint();
  }
  async function generateThumbs(names) {
    const bar = $('#thumbProgress'); const todo = names.filter(n => !thumbs.has(n) && blobs.has(n));
    if (!todo.length) return;
    bar.hidden = false;
    for (let i = 0; i < todo.length; i++) {
      try {
        const d = await decodeImage(blobs.get(todo[i]), 320);
        thumbs.set(todo[i], await canvasToBlob(downscaleCanvas(d.canvas, 320), 0.8));
        d.canvas.width = d.canvas.height = 0;
      } catch (e) { /* skip */ }
      if (i % 4 === 3) { bar.firstElementChild.style.width = `${Math.round((i + 1) / todo.length * 100)}%`; await yieldToUI(); }
    }
    bar.hidden = true; bar.firstElementChild.style.width = '0';
  }

  /* ------------------------------------------------------------------ */
  /* Step 1: reference photos                                            */
  /* ------------------------------------------------------------------ */
  function updateStep1Hint() {
    const photos = state.eventPhotos.filter(p => !p.imported).length;
    const couples = state.couples.length, faces = labelledFaceCount();
    const missing = [];
    if (!photos) missing.push('add the event photos');
    if (!couples) missing.push('add at least one couple');
    else if (!faces) missing.push('mark at least one reference face as Husband or Wife');
    $('#step1Hint').textContent = missing.length ? `Before matching: ${missing.join(', ')}.` : `Ready: ${plural(photos, 'photo')}, ${plural(couples, 'couple')}, ${plural(faces, 'labelled reference face')}.`;
    $('#toStep2').disabled = missing.length > 0;
  }

  async function addReferenceFiles(couple, fileList) {
    const files = Array.from(fileList).filter(f => f.type.startsWith('image/') || IMAGE_RE.test(f.name));
    if (!files.length) return;
    const refs = files.map(f => ({ id: uid(), name: f.name, blob: f, faces: [], status: 'pending' }));
    couple.refs.push(...refs);
    renderCouples(); save();
    try { await loadModels(); } catch (e) { refs.forEach(r => { r.status = 'error'; }); renderCouples(); return; }
    for (const ref of refs) await detectRefFaces(ref);
  }

  async function detectRefFaces(ref) {
    ref.status = 'detecting'; renderCouples();
    try {
      const img = await decodeImage(ref.blob || blobs.get(ref.photoName), CFG.detectMax);
      const faces = await detectFacesOnCanvas(img.canvas, state.settings.detector);
      img.canvas.width = img.canvas.height = 0;
      ref.faces = faces.map(f => ({ role: null, box: f.box, score: f.score, size: f.size, desc: f.desc }));
      ref.status = 'done';
    } catch (e) { ref.status = 'error'; toast(`Could not read ${ref.name}: ${e.message}`, 'bad'); }
    renderCouples(); updateStep1Hint(); save();
    if (Object.keys(state.results).length) { applyMatching(); renderScanSummary(); }
  }

  async function seedReferences() {
    let manifest = [];
    try {
      const res = await fetch(CFG.referenceManifest);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      manifest = await res.json();
    } catch (e) { toast('The included reference photos could not be loaded.', 'bad'); return; }
    let added = 0;
    try { await loadModels(); } catch (e) { return; }
    for (const item of manifest) {
      if (!item || !item.file) continue;
      if (state.couples.some(c => c.id === item.id || c.names === item.names)) continue;
      try {
        const res = await fetch(item.file);
        if (!res.ok) continue;
        const blob = await res.blob();
        const couple = { id: uniqueCoupleId(item.id || slugify(item.names || item.file)), names: item.names || namesFromFile(item.file), refs: [{ id: uid(), name: item.file.split('/').pop(), blob, faces: [], status: 'pending' }], cover: null };
        state.couples.push(couple);
        renderCouples();
        await detectRefFaces(couple.refs[0]);
        added++;
      } catch (e) { /* skip */ }
    }
    $('#seedRefs').hidden = true;
    toast(added ? `Loaded ${plural(added, 'couple')}. Now mark each face as Husband or Wife.` : 'Nothing new to load.', added ? 'ok' : 'warn');
    updateStep1Hint(); save();
  }

  function renderCouples() {
    const list = $('#coupleList'); list.replaceChildren();
    const couples = sortedCouples();
    if (!couples.length) { list.appendChild(h('p', { class: 'hint', text: 'No couples yet. Add reference photos, or load the ones included with this site.' })); updateStep1Hint(); return; }
    for (const c of couples) {
      const row = h('div', { class: 'couple-row', dataset: { id: c.id } });
      const coverSrc = c.refs[0] ? refImageSrc(c.refs[0]) : PLACEHOLDER;
      const head = h('div', { class: 'couple-row__head' },
        h('img', { class: 'couple-row__cover', src: coverSrc, alt: '' }),
        h('div', { class: 'field', style: { flex: '1' } },
          h('label', { text: 'Couple name' }),
          h('input', { type: 'text', value: c.names, onchange: e => { c.names = e.target.value.trim() || c.names; save(); renderCouples(); } })),
        h('button', { class: 'btn btn--danger btn--sm', type: 'button', text: 'Delete', onclick: () => { if (confirm(`Remove ${c.names} and their reference photos?`)) { state.couples = state.couples.filter(x => x !== c); if (state.selected.id === c.id) state.selected.id = null; save(); renderCouples(); } } })
      );
      const refs = h('div', { class: 'refs' });
      for (const ref of c.refs) refs.appendChild(renderRef(c, ref));
      const addLabel = h('label', { class: 'btn btn--outline btn--sm', text: '+ Add photo for this couple' },
        h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: e => { addReferenceFiles(c, e.target.files); e.target.value = ''; } }));
      row.append(head, refs, addLabel);
      list.appendChild(row);
    }
    updateStep1Hint();
  }

  function renderRef(couple, ref) {
    const card = h('div', { class: 'ref' });
    card.appendChild(h('img', { src: refImageSrc(ref), alt: `Reference photo ${ref.name}`, loading: 'lazy' }));
    card.appendChild(h('div', { class: 'ref__name', text: ref.name, title: ref.name }));
    if (ref.status === 'pending' || ref.status === 'detecting') card.appendChild(h('div', { class: 'status', text: ref.status === 'pending' ? 'Waiting…' : 'Finding faces…' }));
    else if (ref.status === 'error') card.appendChild(h('div', { class: 'status', text: 'Could not read this photo', style: { color: 'var(--bad)' } }));
    else if (!ref.faces.length) card.appendChild(h('div', { class: 'status', text: 'No face found. Use a clearer photo.' }));
    else {
      const faces = h('div', { class: 'faces' });
      ref.faces.forEach((f, i) => {
        const sel = h('select', { 'aria-label': `Face ${i + 1} in ${ref.name}`, onchange: e => { f.role = e.target.value || null; save(); if (Object.keys(state.results).length) { applyMatching(); renderScanSummary(); } renderCouples(); updateStep1Hint(); } },
          h('option', { value: '', text: 'Who is this?' }), h('option', { value: 'husband', text: 'Husband' }), h('option', { value: 'wife', text: 'Wife' }));
        sel.value = f.role || '';
        faces.appendChild(h('div', { class: 'face ' + (f.role ? `face--${f.role}` : '') },
          h('img', { src: faceCropUrl(ref, i), alt: '', dataset: { crop: ref.id + ':' + i } }), sel));
      });
      card.appendChild(faces);
      card.appendChild(h('div', { class: 'status', text: `${plural(ref.faces.length, 'face')} found · tap each to mark` }));
    }
    card.appendChild(h('button', { class: 'btn btn--danger btn--sm', type: 'button', text: 'Remove photo', onclick: () => { couple.refs = couple.refs.filter(r => r !== ref); cropCache.clear(); save(); renderCouples(); } }));
    return card;
  }

  /* ------------------------------------------------------------------ */
  /* Import photos.json                                                  */
  /* ------------------------------------------------------------------ */
  // Couple ids from an imported photos.json that were merged into another couple earlier in this
  // session (or a previous one) must not come back: map them to the couple they became.
  const resolveImportedId = id => { const seen = new Set(); let cur = id; while (state.merged[cur] && !seen.has(cur)) { seen.add(cur); cur = state.merged[cur]; } return cur; };

  function importJson(data) {
    if (!data || !Array.isArray(data.photos)) { toast('That file does not look like a photos.json.', 'bad'); return; }
    state.imported = { event: data.event || null, savedAt: Date.now() };
    const uploadBases = new Set(state.eventPhotos.filter(p => !p.imported).map(p => p.name.toLowerCase()));
    let addedCouples = 0, addedPhotos = 0;
    for (const c of (data.couples || [])) {
      if (!c || !c.id) continue;
      const id = resolveImportedId(c.id);
      if (id !== c.id) continue; // merged away on purpose: do not bring it back
      if (!coupleById(c.id)) {
        const sameName = state.couples.find(x => x.names.trim().toLowerCase() === String(c.names || '').trim().toLowerCase());
        if (sameName) { state.merged[c.id] = sameName.id; continue; } // same couple, different id: treat as a merge
        state.couples.push({ id: uniqueCoupleId(c.id), names: String(c.names || c.id), refs: [], cover: c.cover || null }); addedCouples++;
      }
    }
    const ids = new Set(state.couples.map(c => c.id));
    state.eventPhotos = state.eventPhotos.filter(p => !p.imported);
    for (const p of data.photos) {
      if (!p || !p.file) continue;
      const base = p.file.split('/').pop();
      const coupleIds = [...new Set((p.couples || []).map(resolveImportedId))];
      if (uploadBases.has(base.toLowerCase())) {
        // the same photo is being re-uploaded: keep its previous grouping as a manual choice
        const m = state.manual[base] || (state.manual[base] = { add: [], remove: [] });
        for (const id of coupleIds) if (ids.has(id) && !m.add.includes(id)) m.add.push(id);
        continue;
      }
      const name = p.file;
      state.eventPhotos.push({ name, imported: true, file: p.file, thumb: p.thumb || null, w: p.w || 0, h: p.h || 0 });
      state.manual[name] = { add: coupleIds.filter(id => ids.has(id)), remove: [] };
      addedPhotos++;
    }
    renderEventStats(); renderCouples(); renderScanSummary(); save();
    toast(`Imported ${plural(addedPhotos, 'photo')} and ${plural(addedCouples, 'couple')} from photos.json.`, 'ok');
  }

  /* ------------------------------------------------------------------ */
  /* Step 2: scan + matching                                             */
  /* ------------------------------------------------------------------ */
  const CONF_POINTS = [[0.20, 99], [0.30, 92], [0.35, 85], [0.42, 65], [0.50, 45], [0.60, 25], [0.70, 10], [0.80, 3], [1.00, 0]];
  function distToConf(d) {
    if (d <= CONF_POINTS[0][0]) return CONF_POINTS[0][1];
    for (let i = 1; i < CONF_POINTS.length; i++) {
      const [x0, y0] = CONF_POINTS[i - 1], [x1, y1] = CONF_POINTS[i];
      if (d <= x1) return Math.round(y0 + (d - x0) / (x1 - x0) * (y1 - y0));
    }
    return 0;
  }

  function applyMatching() {
    const ps = persons();
    for (const r of Object.values(state.results)) {
      for (const f of r.faces) {
        f.best = null; f.second = null; f.closeCall = false;
        f.skip = f.size < CFG.minFacePx ? 'small' : null;
        if (f.skip || !ps.length) continue;
        const perCouple = new Map();
        for (const p of ps) {
          const d = faceapi ? faceapi.euclideanDistance(f.desc, p.mean) : euclid(f.desc, p.mean);
          const cur = perCouple.get(p.coupleId);
          if (!cur || d < cur.dist) perCouple.set(p.coupleId, { coupleId: p.coupleId, role: p.role, dist: d });
        }
        const ranked = [...perCouple.values()].sort((a, b) => a.dist - b.dist);
        if (ranked.length) {
          f.best = { ...ranked[0], conf: distToConf(ranked[0].dist) };
          if (ranked[1]) { f.second = { coupleId: ranked[1].coupleId, dist: ranked[1].dist }; f.closeCall = (ranked[1].dist - ranked[0].dist) < 0.04; }
        }
      }
    }
    save();
  }
  function euclid(a, b) { let s = 0; for (let i = 0; i < a.length; i++) { const t = a[i] - b[i]; s += t * t; } return Math.sqrt(s); }

  const uploadNames = () => state.eventPhotos.filter(p => !p.imported).map(p => p.name).sort((a, b) => a.localeCompare(b));
  const hasResults = () => Object.keys(state.results).length > 0;

  function stats() {
    const names = state.eventPhotos.map(p => p.name);
    let matched = 0, multi = 0, unsorted = 0, noFaces = 0, scanned = 0;
    for (const n of names) {
      const a = assignmentsFor(n);
      if (a.length) matched++; else unsorted++;
      if (a.length > 1) multi++;
      if (state.results[n]) { scanned++; if (!state.results[n].faces.length) noFaces++; }
    }
    return { total: names.length, scanned, matched, multi, unsorted, noFaces, uploads: names.length - state.eventPhotos.filter(p => p.imported).length };
  }

  function renderScanSummary() {
    const box = $('#scanSummary'); box.replaceChildren();
    const s = stats();
    const stat = (n, l) => h('div', { class: 'stat' }, h('b', { text: String(n) }), h('span', { text: l }));
    if (!s.total) return;
    box.append(stat(s.total, 'photos'), stat(labelledFaceCount(), 'reference faces'), stat(state.couples.length, 'couples'));
    if (hasResults()) box.append(stat(s.matched, 'matched'), stat(s.unsorted, 'unsorted'), stat(s.noFaces, 'no face found'));
    $('#reapply').hidden = !hasResults();
    $('#toStep3').disabled = !s.total;
    if (hasResults() && state.scan.sig && state.scan.sig !== refsSignature()) {
      box.appendChild(h('p', { class: 'hint', text: 'Reference faces changed since the scan, so the matches were re-applied with the new references. You do not need to scan again.' }));
    }
  }

  async function runScan(onlyNew) {
    if (scan.running) return;
    if (!blobs.size) { toast('Add the event photos first (step 1).', 'warn'); return; }
    if (!persons().length) { toast('Mark at least one reference face as Husband or Wife (step 1).', 'warn'); return; }
    try { await loadModels(); } catch (e) { return; }
    const detector = state.settings.detector;
    const all = uploadNames();
    const names = onlyNew ? all.filter(n => !state.results[n] || state.scan.detector !== detector) : all;
    if (!names.length) { applyMatching(); renderScanSummary(); toast('No new photos to scan. Matches were re-applied with the current references.', 'ok'); return; }
    scan.running = true; scan.cancel = false;
    $('#startScan').disabled = true; $('#cancelScan').hidden = false; $('#detector').disabled = true;
    const log = $('#scanLog'); log.hidden = false; log.textContent = '';
    const status = $('#scanStatus'), bar = $('#scanBar');
    const t0 = performance.now();
    let done = 0, faces = 0;
    for (const name of names) {
      if (scan.cancel) break;
      const blob = blobs.get(name);
      if (!blob) { log.textContent += `· ${name}: file missing\n`; continue; }
      try {
        const img = await decodeImage(blob, CFG.detectMax);
        const found = await detectFacesOnCanvas(img.canvas, detector);
        if (!thumbs.has(name)) { thumbs.set(name, await canvasToBlob(downscaleCanvas(img.canvas, 320), 0.8)); }
        img.canvas.width = img.canvas.height = 0;
        state.results[name] = { w: img.srcW, h: img.srcH, faces: found, detector, at: Date.now() };
        faces += found.length;
        if (!found.length) log.textContent += `· ${name}: no face found\n`;
      } catch (e) { log.textContent += `✗ ${name}: ${e.message}\n`; }
      done++;
      status.textContent = `Scanning ${done} / ${names.length}… (${name})`;
      bar.style.width = `${Math.round(done / names.length * 100)}%`;
      if (done % 2 === 0) await yieldToUI();
    }
    scan.running = false;
    $('#startScan').disabled = false; $('#cancelScan').hidden = true; $('#detector').disabled = false;
    state.scan = { doneAt: Date.now(), scanned: done, detector, sig: refsSignature() };
    applyMatching();
    renderScanSummary();
    const secs = Math.round((performance.now() - t0) / 1000);
    const s = stats();
    status.textContent = scan.cancel ? `Stopped after ${done} of ${names.length} photos.` : `Done: ${plural(done, 'photo')}, ${plural(faces, 'face')} in ${secs} s. ${s.matched} matched, ${s.unsorted} unsorted.`;
    if (scan.cancel) toast('Scan stopped. You can start again to continue with the remaining photos.', 'warn');
  }

  /* ------------------------------------------------------------------ */
  /* Assignments (auto + manual)                                         */
  /* ------------------------------------------------------------------ */
  function assignmentsFor(name) {
    const set = new Set();
    const r = state.results[name];
    if (r) for (const f of r.faces) if (f.best && !f.skip && f.best.conf >= state.settings.threshold) set.add(f.best.coupleId);
    const m = state.manual[name];
    if (m) { for (const id of m.add) set.add(id); for (const id of m.remove) set.delete(id); }
    return [...set].filter(id => coupleById(id));
  }
  function manualAdd(name, coupleId) { const m = state.manual[name] || (state.manual[name] = { add: [], remove: [] }); if (!m.add.includes(coupleId)) m.add.push(coupleId); m.remove = m.remove.filter(id => id !== coupleId); }
  function manualRemove(name, coupleId) { const m = state.manual[name] || (state.manual[name] = { add: [], remove: [] }); m.add = m.add.filter(id => id !== coupleId); if (!m.remove.includes(coupleId)) m.remove.push(coupleId); }
  const photosOf = coupleId => state.eventPhotos.map(p => p.name).filter(n => assignmentsFor(n).includes(coupleId)).sort((a, b) => a.localeCompare(b));
  function matchInfo(name) {
    const r = state.results[name];
    const info = { faces: 0, perCouple: {}, best: null, skipped: 0, hasResult: !!r };
    for (const f of (r ? r.faces : [])) {
      info.faces++;
      if (f.skip) { info.skipped++; continue; }
      if (!f.best) continue;
      const cur = info.perCouple[f.best.coupleId];
      if (!cur || f.best.conf > cur.conf) info.perCouple[f.best.coupleId] = { conf: f.best.conf, role: f.best.role, closeCall: f.closeCall };
      if (!info.best || f.best.conf > info.best.conf) info.best = f.best;
    }
    const m = state.manual[name];
    if (m) for (const id of m.add) { if (!info.perCouple[id]) info.perCouple[id] = { conf: null, manual: true }; else info.perCouple[id].manual = true; }
    return info;
  }

  /* ------------------------------------------------------------------ */
  /* Step 3: review                                                      */
  /* ------------------------------------------------------------------ */
  function selectReview(selObj) { state.selected = selObj; sel.clear(); renderReview(); save(); }

  function renderSideList() {
    const list = $('#sideList'); list.replaceChildren();
    const st = stats();
    const item = (label, count, target, opts = {}) => {
      const b = h('button', { class: 'side-item' + (opts.muted ? ' side-item--muted' : ''), type: 'button', onclick: () => selectReview(target) },
        h('span', { text: label, style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }), h('span', { class: 'count', text: String(count) }));
      if (isCurrent(target)) b.setAttribute('aria-current', 'true');
      return b;
    };
    const isCurrent = t => state.selected.type === t.type && (t.type !== 'couple' || state.selected.id === t.id);
    for (const c of sortedCouples()) list.appendChild(item(c.names, photosOf(c.id).length, { type: 'couple', id: c.id }));
    list.appendChild(item('Unsorted photos', st.unsorted, { type: 'unsorted' }, { muted: true }));
    list.appendChild(item('All photos', st.total, { type: 'all' }, { muted: true }));
  }

  function renderReview() {
    renderSideList();
    const s = state.selected;
    let names = [];
    const namesInput = $('#reviewNames'), actions = $('#reviewActions'), eyebrow = $('#reviewEyebrow'), meta = $('#reviewMeta');
    if (s.type === 'couple') {
      const c = coupleById(s.id);
      if (!c) { const first = sortedCouples()[0]; state.selected = first ? { type: 'couple', id: first.id } : { type: 'all' }; return renderReview(); }
      names = photosOf(c.id);
      namesInput.hidden = false; namesInput.value = c.names;
      actions.hidden = false;
      eyebrow.textContent = 'Couple';
      meta.textContent = names.length ? `${plural(names.length, 'photo')} · the star marks the cover photo shown on the Couples page.` : 'No photos yet. Use “+ Add photos” or lower the confidence in step 2.';
    } else if (s.type === 'unsorted') {
      names = state.eventPhotos.map(p => p.name).filter(n => assignmentsFor(n).length === 0).sort((a, b) => a.localeCompare(b));
      namesInput.hidden = true; actions.hidden = true; eyebrow.textContent = 'Unsorted';
      meta.textContent = names.length ? `${plural(names.length, 'photo')} matched nobody. Select photos and assign them to a couple.` : 'Every photo is with a couple. Nice work.';
    } else {
      names = state.eventPhotos.map(p => p.name).sort((a, b) => a.localeCompare(b));
      namesInput.hidden = true; actions.hidden = true; eyebrow.textContent = 'All photos';
      meta.textContent = `${plural(names.length, 'photo')} · select any to assign or remove.`;
    }
    const grid = $('#reviewGrid'); grid.replaceChildren();
    if (!names.length) {
      grid.appendChild(h('p', { class: 'hint', text: s.type === 'couple' ? 'No photos are grouped with this couple yet.' : 'Nothing to show here.' }));
    } else {
      const g = h('div', { class: 'photo-grid' });
      for (const n of names) g.appendChild(photoCard(n, s));
      grid.appendChild(g);
    }
    renderBulkbar();
    $('#approveBox').checked = state.approved;
    $('#toStep4').disabled = !state.approved;
  }

  function confBadge(m) {
    if (m.manual && m.conf == null) return h('span', { class: 'badge badge--neutral', text: 'Added by hand' });
    const kind = m.conf >= 80 ? 'ok' : m.conf >= 65 ? 'warn' : 'bad';
    const parts = [`${Math.round(m.conf)}%`];
    if (m.role) parts.push(m.role === 'husband' ? 'Husband' : 'Wife');
    if (m.manual) parts.push('· kept by hand');
    return h('span', { class: 'badge badge--' + kind, text: parts.join(' '), title: 'How confidently a face in this photo matched the reference faces.' });
  }

  function photoCard(name, view) {
    const entry = state.eventPhotos.find(p => p.name === name) || {};
    const info = matchInfo(name);
    const coupleId = view.type === 'couple' ? view.id : null;
    const couple = coupleId ? coupleById(coupleId) : null;
    const isCover = couple && couple.cover === name;
    const card = h('div', { class: 'photo-card' + (sel.has(name) ? ' is-selected' : '') + (isCover ? ' is-cover' : ''), dataset: { name } });
    const img = h('img', { alt: name, loading: 'lazy', decoding: 'async' });
    setThumb(img, name);
    card.appendChild(img);

    if (coupleId && state.results[name]) {
      for (const f of state.results[name].faces) {
        if (f.best && f.best.coupleId === coupleId && !f.skip && f.best.conf >= state.settings.threshold) {
          const [x, y, w, hh] = f.box;
          card.appendChild(h('div', { class: 'box', style: { left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${hh * 100}%` } }));
        }
      }
    }
    const cb = h('input', { type: 'checkbox', class: 'check', checked: sel.has(name), 'aria-label': `Select ${name}`, onchange: e => { if (e.target.checked) sel.add(name); else sel.delete(name); card.classList.toggle('is-selected', e.target.checked); renderBulkbar(); } });
    card.appendChild(cb);

    const meta = h('div', { class: 'photo-card__meta' });
    if (coupleId) {
      const m = info.perCouple[coupleId];
      meta.appendChild(m ? confBadge(m) : h('span', { class: 'badge badge--neutral', text: 'No scan' }));
    } else if (info.best && info.best.conf >= state.settings.threshold) {
      const c = coupleById(info.best.coupleId);
      const b = confBadge({ conf: info.best.conf, role: info.best.role });
      if (c) meta.appendChild(h('span', { class: 'badge badge--neutral', text: c.names, title: 'Best match' }));
      meta.appendChild(b);
    } else if (info.hasResult) meta.appendChild(h('span', { class: 'badge badge--neutral', text: info.faces ? `${plural(info.faces, 'face')}, no match` : 'No face found' }));
    else meta.appendChild(h('span', { class: 'badge badge--neutral', text: entry.imported ? 'Published earlier' : 'Not scanned' }));

    const tools = h('div', { class: 'photo-card__tools' });
    if (coupleId) {
      tools.appendChild(h('button', { class: 'tool' + (isCover ? ' tool--on' : ''), type: 'button', text: '★', title: 'Use as cover photo', 'aria-label': 'Use as cover photo', onclick: () => { couple.cover = isCover ? null : name; save(); renderReview(); } }));
      tools.appendChild(h('button', { class: 'tool', type: 'button', text: '✕', title: 'Remove from this couple', 'aria-label': 'Remove from this couple', onclick: () => { manualRemove(name, coupleId); save(); renderReview(); } }));
    }
    if (info.faces) {
      const target = coupleId || (info.best && coupleById(info.best.coupleId) ? info.best.coupleId : null);
      if (target) tools.appendChild(h('button', { class: 'tool', type: 'button', text: '☺', title: `Use these faces as a reference for ${coupleById(target).names}`, 'aria-label': 'Use faces as reference', onclick: () => openFaceDialog(name, target) }));
    }
    card.appendChild(tools);

    const flags = h('div', { class: 'photo-card__flags' });
    if (coupleId && info.perCouple[coupleId] && info.perCouple[coupleId].closeCall) flags.appendChild(h('span', { class: 'badge badge--warn', text: 'Close call', title: 'Another couple matched almost as well. Please double-check.' }));
    const assigned = assignmentsFor(name);
    if (assigned.length > 1) flags.appendChild(h('span', { class: 'badge badge--neutral', text: `${assigned.length} couples` }));
    if (info.skipped) flags.appendChild(h('span', { class: 'badge badge--neutral', text: `${info.skipped} small face${info.skipped > 1 ? 's' : ''} skipped` }));
    card.appendChild(h('div', { class: 'photo-card__file', text: name, title: name }));
    if (flags.childNodes.length) card.appendChild(flags);
    card.appendChild(meta);
    return card;
  }

  function renderBulkbar() {
    const bar = $('#bulkbar');
    bar.hidden = sel.size === 0;
    $('#selCount').textContent = String(sel.size);
    const select = $('#assignSelect'); select.replaceChildren(h('option', { value: '', text: 'Choose a couple…' }));
    for (const c of sortedCouples()) select.appendChild(h('option', { value: c.id, text: c.names }));
    const s = state.selected;
    $('#removeSelBtn').textContent = s.type === 'couple' ? 'Remove from this couple' : 'Remove all assignments';
  }

  function openPicker(coupleId) {
    const dlg = $('#pickerDialog'); const grid = $('#pickerGrid'); const search = $('#pickerSearch'); const picked = new Set();
    const current = new Set(photosOf(coupleId));
    let query = '';
    const draw = () => {
      grid.replaceChildren();
      const unsortedFirst = (a, b) => (assignmentsFor(a).length ? 1 : 0) - (assignmentsFor(b).length ? 1 : 0) || a.localeCompare(b);
      const names = state.eventPhotos.map(p => p.name).filter(n => !current.has(n) && (!query || n.toLowerCase().includes(query))).sort(unsortedFirst);
      $('#pickerHint').textContent = `${names.length} photos to choose from (unsorted first). Tick the ones that belong to ${coupleById(coupleId).names}.`;
      for (const n of names) {
        const card = h('div', { class: 'photo-card' + (picked.has(n) ? ' is-selected' : '') });
        const img = h('img', { alt: n, loading: 'lazy' }); setThumb(img, n);
        const cb = h('input', { type: 'checkbox', class: 'check', checked: picked.has(n), 'aria-label': `Select ${n}`, onchange: e => { if (e.target.checked) picked.add(n); else picked.delete(n); card.classList.toggle('is-selected', e.target.checked); $('#pickerCount').textContent = `${picked.size} selected`; } });
        const assigned = assignmentsFor(n);
        card.append(img, cb, h('div', { class: 'photo-card__file', text: n, title: n }), h('div', { class: 'photo-card__meta' }, assigned.length ? h('span', { class: 'badge badge--neutral', text: assigned.map(id => coupleById(id).names).join(', ') }) : h('span', { class: 'badge badge--ok', text: 'Unsorted' })));
        grid.appendChild(card);
      }
    };
    search.value = ''; query = ''; draw();
    search.oninput = () => { query = search.value.trim().toLowerCase(); draw(); };
    $('#pickerCount').textContent = '0 selected';
    $('#pickerAdd').onclick = () => {
      if (!picked.size) return;
      for (const n of picked) manualAdd(n, coupleId);
      save(); dlg.close(); renderReview(); toast(`Added ${plural(picked.size, 'photo')} to ${coupleById(coupleId).names}.`, 'ok');
    };
    dlg.showModal();
  }

  function openMerge(coupleId) {
    const c = coupleById(coupleId); const others = sortedCouples().filter(x => x.id !== coupleId);
    if (!others.length) { toast('There is no other couple to merge into.', 'warn'); return; }
    const selT = $('#mergeTarget'); selT.replaceChildren(...others.map(o => h('option', { value: o.id, text: o.names })));
    $('#mergeText').textContent = `All photos grouped with ${c.names} will move to the couple you choose, and ${c.names} will be removed. Their reference faces move too, which helps future matching.`;
    $('#mergeConfirm').onclick = () => {
      const target = selT.value; if (!target) return;
      for (const n of state.eventPhotos.map(p => p.name)) if (assignmentsFor(n).includes(coupleId)) manualAdd(n, target);
      const t = coupleById(target); t.refs.push(...c.refs);
      state.couples = state.couples.filter(x => x.id !== coupleId);
      state.merged[coupleId] = target;                                   // remember so a later photos.json import maps it to the target
      for (const [k, v] of Object.entries(state.merged)) if (v === coupleId) state.merged[k] = target;
      for (const n of state.eventPhotos.map(p => p.name)) { const m = state.manual[n]; if (m) m.add = m.add.map(id => id === coupleId ? target : id); }
      if (state.selected.type === 'couple' && state.selected.id === coupleId) state.selected = { type: 'couple', id: target };
      applyMatching(); save(); $('#mergeDialog').close(); renderReview();
      toast(`Merged into ${t.names}.`, 'ok');
    };
    $('#mergeDialog').showModal();
  }

  function openFaceDialog(name, coupleId) {
    const r = state.results[name]; if (!r || !r.faces.length) return;
    const couple = coupleById(coupleId);
    const existing = couple.refs.find(ref => ref.photoName === name);
    const roles = existing ? existing.faces.map(f => f.role) : r.faces.map(() => null);
    $('#faceDialogTitle').textContent = `Mark faces · ${couple.names}`;
    $('#faceDialogHint').textContent = `These are the faces found in ${name}. Mark the ones that belong to ${couple.names}; they will be added as extra reference faces for future matching.`;
    const wrap = $('#faceDialogFaces'); wrap.replaceChildren();
    const pseudo = { id: existing ? existing.id : uid(), photoName: name, faces: r.faces };
    const selects = [];
    r.faces.forEach((f, i) => {
      const selR = h('select', { 'aria-label': `Face ${i + 1}` }, h('option', { value: '', text: 'Not this couple' }), h('option', { value: 'husband', text: 'Husband' }), h('option', { value: 'wife', text: 'Wife' }));
      selR.value = roles[i] || '';
      selects.push(selR);
      wrap.appendChild(h('div', { class: 'face' + (roles[i] ? ` face--${roles[i]}` : '') }, h('img', { src: faceCropUrl(pseudo, i), alt: '', dataset: { crop: pseudo.id + ':' + i } }), h('span', { class: 'small muted', text: f.skip ? 'small face' : `${Math.round(f.score * 100)}% detected` }), selR));
    });
    $('#faceDialogSave').onclick = () => {
      const faces = r.faces.map((f, i) => ({ role: selects[i].value || null, box: f.box, score: f.score, size: f.size, desc: f.desc }));
      if (!faces.some(f => f.role)) { toast('Mark at least one face, or close this window.', 'warn'); return; }
      const ref = { id: pseudo.id, name: `${name} (from event photos)`, photoName: name, faces, status: 'done' };
      couple.refs = couple.refs.filter(x => x.id !== ref.id && x.photoName !== name);
      couple.refs.push(ref);
      cropCache.clear(); applyMatching(); save(); $('#faceDialog').close(); renderCouples(); renderReview();
      toast(`Reference faces added for ${couple.names}.`, 'ok');
    };
    $('#faceDialog').showModal();
  }

  /* ------------------------------------------------------------------ */
  /* Step 4: export                                                      */
  /* ------------------------------------------------------------------ */
  function buildExport() {
    const taken = new Set(state.eventPhotos.filter(p => p.imported).map(p => p.file.split('/').pop().toLowerCase()));
    const unique = base => { let site = base, n = 2; while (taken.has(site.toLowerCase())) site = base.replace(/\.jpg$/, '') + `-${n++}.jpg`; taken.add(site.toLowerCase()); return site; };
    const entries = [];
    for (const p of state.eventPhotos.filter(p => !p.imported).slice().sort((a, b) => a.name.localeCompare(b.name))) {
      const site = unique(slugify(p.name.replace(/\.[^.]+$/, '')) + '.jpg');
      entries.push({ key: p.name, siteFile: `photos/${site}`, thumb: `photos/thumbs/${site}`, w: (state.results[p.name] || {}).w || 0, h: (state.results[p.name] || {}).h || 0, couples: assignmentsFor(p.name), imported: false });
    }
    for (const p of state.eventPhotos.filter(p => p.imported)) {
      entries.push({ key: p.name, siteFile: p.file, thumb: p.thumb, w: p.w || 0, h: p.h || 0, couples: assignmentsFor(p.name), imported: true });
    }
    const couples = sortedCouples().map(c => {
      const photos = entries.filter(e => e.couples.includes(c.id));
      const coverEntry = c.cover ? entries.find(e => e.key === c.cover && e.couples.includes(c.id)) : null;
      return { id: c.id, names: c.names, cover: (coverEntry || photos[0] || {}).siteFile || null, count: photos.length };
    });
    return { entries, couples };
  }

  function renderExport() {
    const { entries, couples } = buildExport();
    const tbody = $('#exportTable'); tbody.replaceChildren();
    const withPhotos = couples.filter(c => c.count > 0), empty = couples.filter(c => !c.count);
    for (const c of withPhotos) tbody.appendChild(h('tr', null, h('td', { text: c.names }), h('td', { text: String(c.count) })));
    const unsorted = entries.filter(e => !e.couples.length).length;
    $('#exportSummary').textContent = `${plural(entries.length, 'photo')} (${entries.filter(e => e.imported).length} already published) · ${withPhotos.length} couples with photos` + (empty.length ? ` · ${empty.length} couple${empty.length > 1 ? 's' : ''} without photos will be left out` : '') + (unsorted ? ` · ${unsorted} photo${unsorted > 1 ? 's' : ''} unsorted (shown only under All Photos)` : '') + '.';
    const missing = entries.filter(e => !e.imported && !blobs.has(e.key)).length;
    $('#packStatus').textContent = missing ? `Note: ${missing} photo${missing > 1 ? 's are' : ' is'} not loaded in this session (for example after a reload). Choose the event photos again in step 1 to include them in the photo pack.` : '';
    $('#downloadPack').disabled = !entries.some(e => !e.imported);
  }

  function exportJson() {
    const { entries, couples } = buildExport();
    const event = Object.assign({}, CFG.event, (state.imported && state.imported.event) || {});
    const json = {
      event,
      couples: couples.filter(c => c.count > 0).map(c => ({ id: c.id, names: c.names, cover: c.cover })),
      photos: entries.map(e => ({ file: e.siteFile, thumb: e.thumb, w: e.w, h: e.h, couples: e.couples })),
    };
    return json;
  }

  async function buildPack(json) {
    if (!window.JSZip) { toast('The zip library could not be loaded.', 'bad'); return; }
    const { entries } = buildExport();
    const uploads = entries.filter(e => !e.imported && blobs.has(e.key));
    const zip = new JSZip();
    const bar = $('#packProgress'), status = $('#packStatus');
    bar.hidden = false; $('#downloadPack').disabled = true;
    for (let i = 0; i < uploads.length; i++) {
      const e = uploads[i];
      try {
        const d = await decodeImage(blobs.get(e.key), CFG.webMax);
        zip.file(e.siteFile, await canvasToBlob(d.canvas, 0.85));
        zip.file(e.thumb, await canvasToBlob(downscaleCanvas(d.canvas, CFG.thumbMax), 0.8));
        if (!e.w || !e.h) { const r = state.results[e.key] || (state.results[e.key] = { w: d.srcW, h: d.srcH, faces: [] }); r.w = d.srcW; r.h = d.srcH; }
        d.canvas.width = d.canvas.height = 0;
      } catch (err) { zip.file(`photos/_could-not-read/${e.key}.txt`, `This file could not be read: ${err.message}`); }
      if (i % 2 === 1) { bar.firstElementChild.style.width = `${Math.round((i + 1) / uploads.length * 100)}%`; status.textContent = `Preparing photo ${i + 1} of ${uploads.length}…`; await yieldToUI(); }
    }
    // refresh dimensions in the JSON that were discovered while preparing
    const finalJson = exportJson();
    zip.file('photos.json', JSON.stringify(finalJson, null, 2));
    status.textContent = 'Packing…';
    const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' }, meta => { bar.firstElementChild.style.width = `${meta.percent.toFixed(0)}%`; });
    downloadBlob(blob, 'a-new-spark-photos.zip');
    bar.hidden = true; $('#downloadPack').disabled = false;
    status.textContent = `Done: ${plural(uploads.length, 'photo')} packed. Copy the "photos" folder from the zip into the a-new-spark folder.`;
  }

  /* ------------------------------------------------------------------ */
  /* Steps                                                               */
  /* ------------------------------------------------------------------ */
  function go(n) {
    state.step = n;
    for (let i = 1; i <= 4; i++) { const p = $('#step' + i); if (p) p.hidden = i !== n; }
    $$('.step').forEach(b => {
      const s = +b.dataset.step;
      b.classList.toggle('is-done', s < n);
      if (s === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    if (n === 3) renderReview();
    if (n === 4) renderExport();
    if (n === 2) renderScanSummary();
    if (n === 1) { renderCouples(); renderEventStats(); }
    window.scrollTo({ top: 0 });
    save();
  }

  /* ------------------------------------------------------------------ */
  /* Gate                                                                */
  /* ------------------------------------------------------------------ */
  async function sha256Hex(text) {
    if (!window.crypto || !window.crypto.subtle) throw new Error('This browser cannot check the password on this address. Open the admin page with https:// or on localhost.');
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  async function unlock(password) {
    const hash = await sha256Hex(password);
    return hash === String(CFG.passwordSha256 || '').toLowerCase();
  }

  /* ------------------------------------------------------------------ */
  /* Init                                                                */
  /* ------------------------------------------------------------------ */
  function bind() {
    // gate
    $('#gateForm').addEventListener('submit', async e => {
      e.preventDefault();
      const input = $('#gatePassword'), err = $('#gateError');
      err.textContent = '';
      try {
        if (await unlock(input.value)) { sessionStorage.setItem('ans-admin-unlocked', '1'); input.value = ''; startApp(); }
        else err.textContent = 'That password is not right. Try again.';
      } catch (ex) { err.textContent = ex.message; }
    });
    // stepper + back buttons
    $$('.step').forEach(b => b.addEventListener('click', () => go(+b.dataset.step)));
    $$('[data-goto]').forEach(b => b.addEventListener('click', () => go(+b.dataset.goto)));
    $$('dialog [data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
    // step 1
    const dz = $('#dropzone');
    const pick = files => addEventFiles(files);
    $('#eventFiles').addEventListener('change', e => { pick(e.target.files); e.target.value = ''; });
    $('#eventFolder').addEventListener('change', e => { pick(e.target.files); e.target.value = ''; });
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('is-over'); }));
    dz.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) pick(e.dataTransfer.files); else if (e.dataTransfer && e.dataTransfer.items) { const items = Array.from(e.dataTransfer.items).filter(i => i.kind === 'file'); Promise.all(items.map(i => i.getAsFileSystemHandle ? i.getAsFileSystemHandle().catch(() => null) : null)).then(async handles => { const dir = handles.find(x => x && x.kind === 'directory'); if (dir) { const all = []; const walk = async d => { for await (const [nm, hnd] of d.entries()) { if (hnd.kind === 'file') { const f = await hnd.getFile(); if (f.type.startsWith('image/') || IMAGE_RE.test(f.name)) all.push(f); } else if (hnd.kind === 'directory' && !nm.startsWith('.')) await walk(hnd); } }; try { await walk(dir); if (all.length) pick(all); } catch (ex) { toast('Could not read that folder.', 'bad'); } } }); } });
    $('#clearEvents').addEventListener('click', () => { if (!confirm('Remove all event photos from this session? Your couples and reference photos stay.')) return; state.eventPhotos = state.eventPhotos.filter(p => p.imported); state.results = {}; for (const n of [...blobs.keys()]) { blobs.delete(n); thumbs.delete(n); } thumbs.clear(); thumbURLs.clear(); renderEventStats(); renderScanSummary(); save(); });
    $('#refFiles').addEventListener('change', e => {
      const files = Array.from(e.target.files); e.target.value = '';
      if (!files.length) return;
      const groups = new Map();
      for (const f of files) { const nm = namesFromFile(f.name); if (!groups.has(nm)) groups.set(nm, []); groups.get(nm).push(f); }
      (async () => { for (const [nm, fs] of groups) { const existing = state.couples.find(c => c.names === nm); const couple = existing || addCouple(nm); await addReferenceFiles(couple, fs); } })();
    });
    $('#addCouple').addEventListener('click', () => { const c = addCouple('New couple'); renderCouples(); const input = $(`.couple-row[data-id="${c.id}"] input`); if (input) { input.focus(); input.select(); } });
    $('#addCouple2').addEventListener('click', () => { const c = addCouple('New couple'); selectReview({ type: 'couple', id: c.id }); $('#reviewNames').focus(); $('#reviewNames').select(); });
    $('#seedRefs').addEventListener('click', seedReferences);
    $('#importJson').addEventListener('click', () => $('#importJsonFile').click());
    $('#importJsonFile').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { importJson(JSON.parse(await f.text())); } catch (ex) { toast('Could not read that file: ' + ex.message, 'bad'); } });
    $('#toStep2').addEventListener('click', () => go(2));
    // step 2
    const thr = $('#threshold'); thr.value = state.settings.threshold; $('#thresholdLabel').textContent = state.settings.threshold + '%';
    thr.addEventListener('input', () => { $('#thresholdLabel').textContent = thr.value + '%'; });
    thr.addEventListener('change', () => { state.settings.threshold = +thr.value; if (hasResults()) { applyMatching(); renderScanSummary(); } save(); });
    $('#detector').value = state.settings.detector;
    $('#detector').addEventListener('change', e => { state.settings.detector = e.target.value; save(); });
    $('#startScan').addEventListener('click', () => runScan(true));
    $('#cancelScan').addEventListener('click', () => { scan.cancel = true; });
    $('#reapply').addEventListener('click', () => { applyMatching(); renderScanSummary(); toast('Matches re-applied.', 'ok'); });
    $('#toStep3').addEventListener('click', () => go(3));
    // step 3
    $('#reviewNames').addEventListener('change', e => { const c = coupleById(state.selected.id); if (c) { c.names = e.target.value.trim() || c.names; save(); renderReview(); } });
    $('#addPhotosBtn').addEventListener('click', () => { if (state.selected.type === 'couple') openPicker(state.selected.id); });
    $('#mergeBtn').addEventListener('click', () => { if (state.selected.type === 'couple') openMerge(state.selected.id); });
    $('#deleteCoupleBtn').addEventListener('click', () => {
      const c = coupleById(state.selected.id); if (!c) return;
      if (!confirm(`Delete ${c.names}? Their photos go back to Unsorted.`)) return;
      state.couples = state.couples.filter(x => x.id !== c.id); state.selected = { type: 'couple', id: null }; save(); renderReview();
    });
    $('#assignBtn').addEventListener('click', () => { const t = $('#assignSelect').value; if (!t) { toast('Choose a couple first.', 'warn'); return; } for (const n of sel) manualAdd(n, t); sel.clear(); save(); renderReview(); toast('Assigned.', 'ok'); });
    $('#removeSelBtn').addEventListener('click', () => {
      const s = state.selected;
      for (const n of sel) { if (s.type === 'couple') manualRemove(n, s.id); else for (const id of assignmentsFor(n)) manualRemove(n, id); }
      sel.clear(); save(); renderReview();
    });
    $('#clearSelBtn').addEventListener('click', () => { sel.clear(); renderReview(); });
    $('#approveBox').addEventListener('change', e => { state.approved = e.target.checked; $('#toStep4').disabled = !state.approved; save(); });
    $('#toStep4').addEventListener('click', () => { if (state.approved) go(4); });
    // step 4
    $('#downloadJson').addEventListener('click', () => { downloadBlob(new Blob([JSON.stringify(exportJson(), null, 2)], { type: 'application/json' }), 'photos.json'); toast('photos.json downloaded.', 'ok'); });
    $('#downloadPack').addEventListener('click', () => buildPack());
    // top bar
    $('#resetAll').addEventListener('click', async () => { if (!confirm('Start over? This removes the couples, reference photos and matches saved on this device.')) return; try { await idbDel('state'); } catch (e) { /* ignore */ } sessionStorage.removeItem('ans-admin-unlocked'); location.reload(); });
  }

  async function startApp() {
    $('#gate').hidden = true; $('#app').hidden = false;
    setModelStatus('The face model loads when you first add reference photos or start a scan. Everything runs in this browser.');
    const restored = await restore();
    go(state.step || 1);
    renderCouples(); renderEventStats(); renderScanSummary();
    try { const r = await fetch(CFG.referenceManifest, { method: 'HEAD' }); $('#seedRefs').hidden = !(r.ok && !state.couples.length); } catch (e) { $('#seedRefs').hidden = true; }
    if (restored) {
      const s = stats();
      toast(`Restored your previous work: ${plural(state.couples.length, 'couple')}, ${plural(s.scanned, 'photo')} scanned. Choose the event photos again (step 1) to continue sorting or exporting.`, 'ok');
    }
  }

  async function init() {
    bind();
    $('#detector').value = state.settings.detector;
    if (sessionStorage.getItem('ans-admin-unlocked') === '1') startApp();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
