/* Passport photo tab */
const Passport = (() => {
  const SIZES = [['35x45', '35 × 45 mm, passport size'], ['51x51', '51 × 51 mm, 2 × 2 inch'], ['25x35', '25 × 35 mm, PAN card form'], ['20x25', '20 × 25 mm, stamp size'], ['33x48', '33 × 48 mm'], ['40x50', '40 × 50 mm'], ['50x70', '50 × 70 mm'], ['custom', 'Other size']];
  const COLOURS = [['', 'Original'], ['#ffffff', 'White'], ['#d8e9f8', 'Pale blue'], ['#5b9fe0', 'Sky blue'], ['#1f5fb4', 'Blue'], ['#c9252b', 'Red'], ['#d9d9d9', 'Grey']];
  const S = Object.assign({ size: '35x45', w: 35, h: 45, border: true, text: false, paper: 'p46', gap: 2, skip: 0, custom: '#8fc1a9' }, Store.get('pp', {}));
  S.skip = 0;
  let people = [], sel = 0, brush = 'move', pages = [], engine, jobs = {}, jobId = 0;
  const keep = () => Store.set('pp', S);
  const size = () => S.size === 'custom' ? [clamp(+S.w || 35, 10, 200), clamp(+S.h || 45, 10, 280)] : S.size.split('x').map(Number);
  const cur = () => people[sel];
  const ed = $('pp-ed');

  /* ---------- sample drawing (no real person) ---------- */
  function sample() {
    const body = mk(900, 1160), g = cx2(body), E = (x, y, rx, ry, f, r = 0) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, rx, ry, r, 0, 7); g.fill(); };
    const P = (f, d) => { g.fillStyle = f; g.fill(new Path2D(d)); };
    P('#20150f', 'M252 420C236 190 350 118 452 118C566 118 668 196 650 426C662 560 676 690 640 800L262 800C226 690 240 556 252 420Z');
    P('#b87650', 'M372 600H530V840C530 900 372 900 372 840Z'); P('#a0623f', 'M372 690C420 740 482 740 530 690V740C480 790 420 790 372 740Z');
    P('#8f1d3f', 'M60 1160C70 930 150 860 372 800C400 872 500 872 530 800C750 860 830 930 840 1160Z');
    P('#e3b04b', 'M352 806L372 798C400 872 500 872 530 798L550 806C520 900 380 900 352 806Z'); P('#e3b04b', 'M110 968C190 900 260 880 330 872L336 890C260 900 190 920 104 990Z');
    E(268, 470, 26, 48, '#b87650', -.1); E(634, 470, 26, 48, '#b87650', .1);
    P('#c98860', 'M276 400C276 250 350 206 451 206C552 206 626 250 626 400C630 560 560 704 451 704C342 704 272 560 276 400Z');
    P('#20150f', 'M262 452C256 250 350 176 455 178C566 176 650 250 640 452C626 350 566 292 470 262C400 330 300 342 262 452Z');
    g.lineCap = 'round'; g.strokeStyle = '#2a1a12'; g.lineWidth = 13; for (const d of ['M330 404Q370 378 412 398', 'M492 398Q534 378 574 404']) g.stroke(new Path2D(d));
    for (const x of [372, 532]) { P('#fff', `M${x - 38} 450Q${x} 418 ${x + 38} 450Q${x} 476 ${x - 38} 450Z`); E(x, 447, 17, 17, '#2b170d'); E(x + 5, 441, 5, 5, '#fff'); g.lineWidth = 6; g.stroke(new Path2D(`M${x - 40} 450Q${x} 414 ${x + 40} 450`)); }
    g.strokeStyle = '#a0623f'; g.lineWidth = 8; g.stroke(new Path2D('M428 546Q451 564 476 546'));
    P('#a33b3b', 'M392 612Q430 596 451 604Q474 596 512 612Q451 656 392 612Z'); g.strokeStyle = '#7d2626'; g.lineWidth = 4; g.stroke(new Path2D('M394 612Q451 626 510 612'));
    E(451, 356, 9, 9, '#8f1d3f'); E(266, 536, 8, 8, '#e3b04b'); E(636, 536, 8, 8, '#e3b04b');
    const src = mk(900, 1160), s = cx2(src); s.fillStyle = '#b9b0a2'; s.fillRect(0, 0, 900, 1160); s.drawImage(body, 0, 0);
    const p = blank('Sample drawing', src); p.sample = true; p.bg = '#5b9fe0'; p.roi = { x: 0, y: 0, w: 900, h: 1160, k: 1 };
    p.mask = copyCanvas(body); p.work = copyCanvas(src); p.dirty = true;
    p.face = { eyes: { x: 451, y: 448 }, chin: { x: 451, y: 704 }, w: 350 }; p.crown = 118;
    return p;
  }
  const blank = (name, src) => ({ name, src, bg: '', cx: src.width / 2, cy: src.height / 2, s: src.height, rot: 0, smooth: 0, bright: 0, contrast: 0, warm: 0, copies: 8, undo: [], label: '', date: '' });

  /* ---------- finding the face ---------- */
  let faceReady;
  const faceLib = () => faceReady = faceReady || (async () => {
    await script('engine/face-api.js');
    await faceapi.nets.tinyFaceDetector.loadFromUri('engine'); await faceapi.nets.faceLandmark68Net.loadFromUri('engine');
  })().catch(e => { faceReady = null; throw e; });
  async function findFace(p) {
    await faceLib();
    let r = null;
    for (const inputSize of [416, 608, 224]) { r = await faceapi.detectAllFaces(p.src, new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold: .4 })).withFaceLandmarks(); if (r.length) break; }
    if (!r || !r.length) return false;
    r.sort((a, b) => b.detection.box.area - a.detection.box.area);
    const q = r[0].landmarks.positions.map(v => ({ x: v.x, y: v.y })), mid = a => ({ x: a.reduce((s, v) => s + v.x, 0) / a.length, y: a.reduce((s, v) => s + v.y, 0) / a.length });
    const L = mid(q.slice(36, 42)), R = mid(q.slice(42, 48));
    p.face = { pts: q, eyes: mid([L, R]), chin: q[8], w: Math.hypot(q[16].x - q[0].x, q[16].y - q[0].y), tilt: Math.atan2(R.y - L.y, R.x - L.x) };
    return true;
  }
  function frameFace(p) {
    const [w, h] = size(), asp = w / h;
    if (!p.face) { p.s = Math.min(p.src.height, p.src.width / asp); p.cx = p.src.width / 2; p.cy = p.s / 2; p.rot = 0; return; }
    const f = p.face, d = Math.hypot(f.eyes.x - f.chin.x, f.eyes.y - f.chin.y), t = clamp(f.tilt || 0, -.35, .35), u = { x: Math.sin(t), y: -Math.cos(t) };
    let up = d * 1.22;
    if (p.mask && p.roi) {           /* top of the hair, from the cut-out */
      const k = p.roi.k, m = cx2(p.mask, true).getImageData(0, 0, p.mask.width, p.mask.height);
      for (let a = d * .7; a < d * 1.9; a += Math.max(1, d / 80)) {
        let hit = 0; for (let b = -.5; b <= .5; b += .1) { const x = (f.eyes.x + u.x * a - u.y * b * f.w - p.roi.x) * k | 0, y = (f.eyes.y + u.y * a + u.x * b * f.w - p.roi.y) * k | 0; if (x >= 0 && y >= 0 && x < m.width && y < m.height && m.data[(y * m.width + x) * 4 + 3] > 128) hit++; }
        if (!hit) { up = a; break; }
      }
    }
    const head = up + d, top = .09, crown = { x: f.eyes.x + u.x * up, y: f.eyes.y + u.y * up };
    p.s = head / (asp > .9 ? .62 : .68);
    /* keep the bottom of the frame inside the picture when there is room to */
    const room = p.src.height - crown.y; if (p.s * (1 - top) > room) p.s = Math.max(head / .82, room / (1 - top));
    p.rot = t; p.cx = crown.x - u.x * p.s * (.5 - top); p.cy = crown.y - u.y * p.s * (.5 - top);
  }
  async function autoFit(p, quiet) {
    busy('Finding the face');
    try { if (!p.face && !await findFace(p) && !quiet) toast('No face found. Drag the photo into place.'); } finally { busy(); }
    frameFace(p);
  }

  /* ---------- background cut-out ---------- */
  function ask(w, h, data) {
    if (!engine) {
      engine = new Worker('engine/matte-worker.js');
      engine.onmessage = e => { const m = e.data; if (m.progress != null) { busy(m.progress < 1 ? 'Downloading the cut-out tool, first time only' : 'Cutting out the person', m.progress); return; } const j = jobs[m.id]; delete jobs[m.id]; if (j) m.error ? j.no(Object.assign(new Error(m.error), { say: 'The background could not be removed. Check the internet and try again.' })) : j.ok(m.alpha); };
      engine.onerror = e => { for (const k in jobs) { jobs[k].no(Object.assign(new Error(e.message || 'worker'), { say: 'The cut-out tool did not start. Try the latest Chrome, Edge, Firefox or Safari.' })); delete jobs[k]; } engine = null; };
    }
    return new Promise((ok, no) => { const id = ++jobId; jobs[id] = { ok, no }; engine.postMessage({ id, w, h, data }, [data.buffer]); });
  }
  async function cutOut(p) {
    busy('Cutting out the person');
    try {
      if (!p.face) await findFace(p).catch(() => 0);
      /* work on the head and shoulders when the person is small in the picture */
      let r = { x: 0, y: 0, w: p.src.width, h: p.src.height };
      if (p.face) { const f = p.face, w = f.w; const x0 = Math.max(0, f.eyes.x - 3 * w), x1 = Math.min(r.w, f.eyes.x + 3 * w), y0 = Math.max(0, f.eyes.y - 2 * w), y1 = Math.min(r.h, f.eyes.y + 4.6 * w); r = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; }
      const k0 = Math.min(512 / Math.min(r.w, r.h), 1024 / Math.max(r.w, r.h)), W = Math.max(64, Math.round(r.w * k0 / 32) * 32), H = Math.max(64, Math.round(r.h * k0 / 32) * 32);
      const small = mk(W, H), g = cx2(small, true); g.imageSmoothingQuality = 'high'; g.drawImage(p.src, r.x, r.y, r.w, r.h, 0, 0, W, H);
      const alpha = await ask(W, H, g.getImageData(0, 0, W, H).data);
      const im = new ImageData(W, H); for (let i = 0; i < alpha.length; i++) im.data[i * 4 + 3] = clamp((alpha[i] - 10) * 1.09, 0, 255); g.putImageData(im, 0, 0);
      const k = Math.min(1, 1500 / Math.max(r.w, r.h)), mw = Math.round(r.w * k), mh = Math.round(r.h * k);
      p.roi = { ...r, k };
      p.mask = mk(mw, mh); const mg = cx2(p.mask, true); mg.imageSmoothingQuality = 'high'; mg.drawImage(small, 0, 0, mw, mh);
      p.work = mk(mw, mh); const wg = cx2(p.work, true); wg.drawImage(p.src, r.x, r.y, r.w, r.h, 0, 0, mw, mh);
      cleanEdges(wg, mg, mw, mh);
      p.dirty = true; p.undo = [];
    } finally { busy(); }
  }
  /* Takes the old wall colour out of hair and edges: soft pixels borrow the nearest solid colour */
  function cleanEdges(wg, mg, w, h) {
    const im = wg.getImageData(0, 0, w, h), d = im.data, a = mg.getImageData(0, 0, w, h).data, n = w * h, r = Math.max(2, Math.round(Math.max(w, h) / 130));
    const A = new Float32Array(n); for (let i = 0; i < n; i++) A[i] = a[i * 4 + 3] > 242 ? 1 : 0;
    const bA = box(box(A, w, h, r), w, h, r);
    for (let c = 0; c < 3; c++) {
      const P = new Float32Array(n); for (let i = 0; i < n; i++) P[i] = d[i * 4 + c] * A[i];
      const b = box(box(P, w, h, r), w, h, r);
      for (let i = 0; i < n; i++) { const q = a[i * 4 + 3] / 255; if (q < .96 && q > .01 && bA[i] > .004) { const t = Math.min(1, (1 - q) * 1.5); d[i * 4 + c] = d[i * 4 + c] * (1 - t) + b[i] / bA[i] * t; } }
    }
    wg.putImageData(im, 0, 0);
  }
  function layer(p) {
    if (p.dirty || !p.cut) { p.cut = p.cut || mk(p.work.width, p.work.height); const g = cx2(p.cut); g.globalCompositeOperation = 'copy'; g.drawImage(p.work, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(p.mask, 0, 0); g.globalCompositeOperation = 'source-over'; p.dirty = false; }
    return p.cut;
  }

  /* ---------- drawing one photo ---------- */
  function place(g, p, W, H) { const k = H / p.s; g.setTransform(1, 0, 0, 1, W / 2, H / 2); g.rotate(-p.rot); g.scale(k, k); g.translate(-p.cx, -p.cy); }
  function render(p, W, H, quick) {
    const sub = mk(W, H), g = cx2(sub, true); g.imageSmoothingQuality = 'high'; place(g, p, W, H);
    if (p.bg && p.mask) g.drawImage(layer(p), p.roi.x, p.roi.y, p.roi.w, p.roi.h); else g.drawImage(p.src, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    if ((p.smooth && !quick) || p.bright || p.contrast || p.warm) {
      const im = g.getImageData(0, 0, W, H);
      if (p.smooth && !quick) skin(im, W, H, p);
      const lut = [0, 1, 2].map(c => { const t = new Uint8ClampedArray(256), gam = Math.pow(2, -p.bright / 50), con = 1 + p.contrast / 100, wa = (c === 0 ? 1 : c === 2 ? -1 : .15) * p.warm * .45; for (let i = 0; i < 256; i++) t[i] = (Math.pow(i / 255, gam) * 255 - 128) * con + 128 + wa; return t; });
      const d = im.data; for (let i = 0; i < d.length; i += 4) { d[i] = lut[0][d[i]]; d[i + 1] = lut[1][d[i + 1]]; d[i + 2] = lut[2][d[i + 2]]; }
      g.putImageData(im, 0, 0);
    }
    const out = mk(W, H), o = cx2(out); o.fillStyle = p.bg || '#fff'; o.fillRect(0, 0, W, H); o.drawImage(sub, 0, 0);
    const name = p.label, date = p.date;
    if (S.text && (name || date)) {
      const rows = [name, date].filter(Boolean), fs = Math.round(H * .058), bh = Math.round(fs * (rows.length * 1.18 + .3));
      o.fillStyle = '#fff'; o.fillRect(0, H - bh, W, bh); o.fillStyle = '#000'; o.textAlign = 'center'; o.textBaseline = 'middle';
      rows.forEach((t, i) => { o.font = `600 ${fs}px "Noto Sans","Noto Sans Telugu",Arial,sans-serif`; o.fillText(t, W / 2, H - bh + fs * (.75 + i * 1.18), W * .94); });
    }
    if (S.border) { const b = Math.max(2, Math.round(.25 * W / size()[0])); o.strokeStyle = '#000'; o.lineWidth = b; o.strokeRect(b / 2, b / 2, W - b, H - b); }
    return out;
  }
  /* Evens skin tone and small marks; eyes, brows and lips stay sharp */
  function skin(im, w, h, p) {
    const d = im.data, n = w * h, st = p.smooth / 100, r = Math.max(2, h * .017), eps = Math.pow(7 + 17 * st, 2);
    const M = new Float32Array(n), Y = new Float32Array(n), YY = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const R = d[j], G = d[j + 1], B = d[j + 2], y = .299 * R + .587 * G + .114 * B, cb = 128 - .169 * R - .331 * G + .5 * B, cr = 128 + .5 * R - .419 * G - .081 * B;
      Y[i] = y; YY[i] = y * y; M[i] = d[j + 3] > 128 && y > 35 && cb > 75 && cb < 132 && cr > 131 && cr < 182 ? 1 : 0;
    }
    if (p.face) {
      const c = mk(w, h), g = cx2(c, true); place(g, p, w, h);
      const f = p.face, F = f.w; g.fillStyle = '#f00'; g.beginPath(); g.ellipse((f.eyes.x + f.chin.x) / 2, (f.eyes.y + f.chin.y) / 2 + F * .1, F * .95, F * 1.5, f.tilt || 0, 0, 7); g.fill();
      if (f.pts) { g.fillStyle = g.strokeStyle = '#000'; g.lineJoin = g.lineCap = 'round'; g.lineWidth = F * .045; for (const [a, b] of [[17, 22], [22, 27], [36, 42], [42, 48], [48, 60], [31, 36]]) { g.beginPath(); f.pts.slice(a, b).forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.closePath(); g.fill(); g.stroke(); } }
      const q = g.getImageData(0, 0, w, h).data; for (let i = 0; i < n; i++) M[i] *= q[i * 4] / 255 * q[i * 4 + 3] / 255;
    }
    const m = box(M, w, h, h * .006), mY = box(Y, w, h, r), mYY = box(YY, w, h, r);
    for (let c = 0; c < 3; c++) {
      const C = new Float32Array(n), YC = new Float32Array(n); for (let i = 0; i < n; i++) { C[i] = d[i * 4 + c]; YC[i] = C[i] * Y[i]; }
      const mC = box(C, w, h, r), mYC = box(YC, w, h, r), a = new Float32Array(n), b = new Float32Array(n);
      for (let i = 0; i < n; i++) { const v = mYY[i] - mY[i] * mY[i]; a[i] = (mYC[i] - mY[i] * mC[i]) / (v + eps); b[i] = mC[i] - a[i] * mY[i]; }
      const A = box(a, w, h, r), B = box(b, w, h, r), k = Math.min(1, st * 1.15) * .9;
      for (let i = 0; i < n; i++) if (m[i] > .01) d[i * 4 + c] = C[i] + (A[i] * Y[i] + B[i] - C[i]) * k * m[i];
    }
  }

  /* ---------- screen ---------- */
  function busy(t, f) { $('pp-busy').hidden = !t; if (t) { $('pp-busy').firstChild.textContent = t; const i = $('pp-busy').querySelector('i'); i.hidden = f == null || f >= 1; i.firstChild.style.width = (f || 0) * 100 + '%'; } }
  const pxSize = () => size().map(v => Math.round(v * MM));
  function drawEd(quick) {
    const p = cur(), [W, H] = pxSize(), k = Math.min(1, 900 / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k);
    if (ed.width !== w || ed.height !== h) { ed.width = w; ed.height = h; }
    const box = ed.parentNode.clientWidth - 24, s = Math.min(box / w, 340 / h); ed.style.width = w * s + 'px'; ed.style.height = h * s + 'px';
    cx2(ed).drawImage(render(p, w, h, quick), 0, 0);
  }
  function drawSheets() {
    const [w, h] = size(), [PW, PH] = [PAPER[S.paper][1], PAPER[S.paper][2]], gap = clamp(+S.gap || 0, 0, 20), [W, H] = pxSize();
    const g = fitGrid(PW, PH, w, h, gap, 3); pages = [];
    $('pp-fill').disabled = !g.n;
    if (!g.n) { $('pp-sheets').replaceChildren(); $('pp-info').textContent = 'This photo is larger than the paper. Choose bigger paper or a smaller photo.'; return; }
    const list = Array(clamp(S.skip | 0, 0, g.n - 1)).fill(null);
    for (const p of people) { if (!p.copies) continue; const c = render(p, W, H); for (let i = 0; i < Math.min(200, p.copies); i++) list.push(c); }
    for (let i = 0; i < Math.max(1, list.length); i += g.n) pages.push({ pw: g.pw, ph: g.ph, cells: list.slice(i, i + g.n).map((c, j) => ({ c, x: g.x0 + (j % g.cols) * (w + gap), y: g.y0 + (j / g.cols | 0) * (h + gap), w, h })) });
    showSheets($('pp-sheets'), pages, false);
    const n = list.filter(Boolean).length;
    $('pp-info').textContent = `${n} photo${n === 1 ? '' : 's'} of ${w} × ${h} mm on ${pages.length} sheet${pages.length > 1 ? 's' : ''}. This paper holds ${g.n}.`;
    return g;
  }
  const sheetsSoon = later(() => drawSheets(), 160), edSoon = raf(() => drawEd(true)), edFull = later(() => drawEd(), 140);
  const changed = () => { edSoon(); edFull(); sheetsSoon(); };
  function controls() {
    const p = cur();
    strip('pp-strip', people, sel, i => { sel = i; setBrush('move'); all(); }, q => thumb(render(q, ...pxSize().map(v => Math.round(v * .4)), true)));
    $('pp-sample').hidden = !p.sample;
    $('pp-zoom').value = zoomVal(p); $('pp-rot').value = p.rot * 180 / Math.PI; $('pp-rot-o').textContent = (p.rot * 180 / Math.PI).toFixed(1) + '°';
    for (const k of ['smooth', 'bright', 'contrast', 'warm']) { $('pp-' + k).value = p[k]; $('pp-' + k + '-o').textContent = p[k]; }
    $('pp-copies').value = p.copies; $('pp-name').value = p.label; $('pp-date').value = p.date;
    $('pp-size').value = S.size; $('pp-custom').hidden = S.size !== 'custom'; $('pp-w').value = S.w; $('pp-h').value = S.h;
    $('pp-border').checked = S.border; $('pp-strip-on').checked = S.text; $('pp-text').hidden = !S.text;
    $('pp-paper').value = S.paper; $('pp-gap').value = S.gap; $('pp-skip').value = S.skip;
    document.querySelectorAll('#pp-bg [data-c]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === p.bg)));
    $('pp-brushes').hidden = !(p.bg && p.mask); $('pp-ainote').hidden = !!engine; $('pp-undo').disabled = !p.undo.length;
    $('pp-del').disabled = !!p.sample;
  }
  function all() { controls(); drawEd(); drawSheets(); }
  const zoomRange = p => { const [w, h] = size(), full = Math.max(p.src.height, p.src.width * h / w); return [full * 1.3, full / 14]; };
  const zoomVal = p => { const [a, b] = zoomRange(p); return clamp(Math.log(a / p.s) / Math.log(a / b) * 100, 0, 100); };
  const setZoom = (p, s) => { const [a, b] = zoomRange(p); p.s = clamp(s, b, a); };
  function setBrush(b) { brush = b; pressed('[data-brush]', 'brush', b); ed.style.cursor = b === 'move' ? 'grab' : 'crosshair'; }
  async function setBg(c) { const p = cur(); if (c && !p.mask) await cutOut(p); p.bg = c; if (c && !p.framed) { p.framed = true; if (p.face && !p.moved) frameFace(p); } all(); }

  async function add(files) {
    files = files.filter(f => !isPdf(f)); if (!files.length) throw say('Add JPG, PNG or WebP photos here.');
    const bg = cur() && !cur().sample ? cur().bg : '', copies = cur() ? cur().copies : 8;
    for (const f of files) {
      const p = blank(base(f.name), await openImage(f, 2200)); p.copies = copies;
      if (people[0] && people[0].sample) people = [];
      people.push(p); sel = people.length - 1; frameFace(p); all();
      try { await autoFit(p, files.length > 1); } catch (e) { console.error(e); toast('The face finder did not load. Drag the photo into place.'); }
      if (bg) { p.bg = ''; await setBg(bg); } else all();
    }
  }
  function toSrc(p, x, y) { const k = p.s / ed.height, dx = (x - ed.width / 2) * k, dy = (y - ed.height / 2) * k, c = Math.cos(p.rot), s = Math.sin(p.rot); return { x: p.cx + dx * c - dy * s, y: p.cy + dx * s + dy * c }; }
  let lastDab;
  function dab(x, y, start) {
    const p = cur(); if (!p.mask) return;
    const q = toSrc(p, x, y), k = p.roi.k, X = (q.x - p.roi.x) * k, Y = (q.y - p.roi.y) * k, R = +$('pp-brush').value * (ed.height / 531) * p.s / ed.height * k / 2, g = cx2(p.mask);
    if (start) { p.undo.push([copyCanvas(p.mask), copyCanvas(p.work)]); if (p.undo.length > 6) p.undo.shift(); lastDab = null; }
    const from = lastDab || { x: X, y: Y }, n = Math.max(1, Math.ceil(Math.hypot(X - from.x, Y - from.y) / (R * .35)));
    for (let i = 1; i <= n; i++) {
      const a = from.x + (X - from.x) * i / n, b = from.y + (Y - from.y) * i / n, gr = g.createRadialGradient(a, b, R * .6, a, b, R); gr.addColorStop(0, '#000'); gr.addColorStop(1, '#0000');
      g.globalCompositeOperation = brush === 'erase' ? 'destination-out' : 'source-over'; g.fillStyle = gr; g.fillRect(a - R, b - R, 2 * R, 2 * R);
      if (brush === 'keep') { const w = cx2(p.work); w.save(); w.beginPath(); w.arc(a, b, R, 0, 7); w.clip(); w.drawImage(p.src, p.roi.x, p.roi.y, p.roi.w, p.roi.h, 0, 0, p.work.width, p.work.height); w.restore(); }
    }
    g.globalCompositeOperation = 'source-over'; lastDab = { x: X, y: Y }; p.dirty = true; $('pp-undo').disabled = false; edSoon();
  }
  function autoLight(p) {
    const [W, H] = [180, Math.round(180 * size()[1] / size()[0])], keepv = [p.bright, p.contrast, p.warm]; p.bright = p.contrast = p.warm = 0;
    const t = S.text, b = S.border; S.text = S.border = false; const c = render(p, W, H, true); S.text = t; S.border = b;
    const d = cx2(c, true).getImageData(W * .32, H * .3, W * .36, H * .3).data, v = []; let rr = 0, bb = 0;
    for (let i = 0; i < d.length; i += 4) { v.push(.3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2]); rr += d[i]; bb += d[i + 2]; }
    v.sort((x, y) => x - y); const m = v[v.length >> 1], sp = v[v.length * .9 | 0] - v[v.length * .1 | 0];
    p.bright = clamp(Math.round(50 * Math.log2(Math.log(m / 255) / Math.log(clamp(m + (158 - m) * .6, 60, 190) / 255))), -30, 40);
    p.contrast = sp < 55 ? 12 : sp > 130 ? -8 : 4; p.warm = rr / bb > 1.9 ? -12 : rr / bb < 1.08 ? 10 : 0;
    if (keepv.join() === [p.bright, p.contrast, p.warm].join()) toast('The light already looks right.');
  }

  const fname = () => people.filter(p => p.copies).length === 1 ? base(people.find(p => p.copies).label || people.find(p => p.copies).name) + ' passport photos' : 'Passport photos';
  const needPhoto = () => { if (!pages.some(p => p.cells.some(c => c.c))) throw say('There are no photos on the sheet. Set the copies to 1 or more.'); };

  function init() {
    options('pp-size', SIZES, S.size); options('pp-paper', Object.entries(PAPER).map(([k, v]) => [k, v[0]]), S.paper);
    $('pp-bg').append(...COLOURS.map(([c, t]) => { const b = el('button', { title: t, textContent: c ? '' : t, className: c ? '' : 'txt' }); if (c) { b.style.setProperty('--c', c); b.setAttribute('aria-label', t); } b.dataset.c = c; b.onclick = guard(() => setBg(c)); return b; }));
    const pick = el('input', { type: 'color', value: S.custom, title: 'Any colour', id: 'pp-any' }); pick.setAttribute('aria-label', 'Any other background colour'); pick.onchange = guard(() => { S.custom = pick.value; keep(); return setBg(pick.value); }); $('pp-bg').append(pick);
    people = [sample()]; frameFace(people[0]); const [w, h] = size(); people[0].copies = fitGrid(PAPER[S.paper][1], PAPER[S.paper][2], w, h, +S.gap || 0, 3).n || 8;
    onFiles('pp-file', add);
    gestures(ed, {
      drawing: () => brush !== 'move', draw: dab,
      pan(dx, dy) { const p = cur(), k = p.s / ed.height, c = Math.cos(p.rot), s = Math.sin(p.rot); p.cx -= (dx * c - dy * s) * k; p.cy -= (dx * s + dy * c) * k; p.moved = true; edSoon(); },
      zoom(f, x, y) { const p = cur(), a = toSrc(p, x, y); setZoom(p, p.s / f); const b = toSrc(p, x, y); p.cx += a.x - b.x; p.cy += a.y - b.y; p.moved = true; $('pp-zoom').value = zoomVal(p); edSoon(); },
      end() { edFull(); sheetsSoon(); }
    });
    $('pp-zoom').oninput = e => { const p = cur(), [a, b] = zoomRange(p); p.s = a * Math.pow(b / a, e.target.value / 100); p.moved = true; changed(); };
    $('pp-rot').oninput = e => { cur().rot = e.target.value * Math.PI / 180; $('pp-rot-o').textContent = (+e.target.value).toFixed(1) + '°'; changed(); };
    for (const k of ['smooth', 'bright', 'contrast', 'warm']) $('pp-' + k).oninput = e => { cur()[k] = +e.target.value; $('pp-' + k + '-o').textContent = e.target.value; changed(); };
    act('pp-auto', async () => { const p = cur(); p.moved = false; await autoFit(p); all(); });
    $('pp-reset').onclick = () => { const p = cur(); Object.assign(p, { smooth: 0, bright: 0, contrast: 0, warm: 0, moved: false }); if (!p.sample) p.bg = ''; frameFace(p); setBrush('move'); all(); };
    $('pp-del').onclick = () => { people.splice(sel, 1); sel = Math.max(0, sel - 1); if (!people.length) { people = [sample()]; frameFace(people[0]); } setBrush('move'); all(); };
    $('pp-light').onclick = () => { autoLight(cur()); controls(); changed(); };
    choose('[data-brush]', 'brush', setBrush);
    $('pp-undo').onclick = () => { const p = cur(), u = p.undo.pop(); if (u) { [p.mask, p.work] = u; p.dirty = true; all(); } };
    const resize = () => { people.forEach(p => { if (!p.moved) frameFace(p); }); keep(); all(); };
    $('pp-size').onchange = e => { S.size = e.target.value; resize(); };
    $('pp-w').onchange = e => { S.w = clamp(+e.target.value || 35, 10, 200); resize(); }; $('pp-h').onchange = e => { S.h = clamp(+e.target.value || 45, 10, 280); resize(); };
    $('pp-border').onchange = e => { S.border = e.target.checked; keep(); all(); };
    $('pp-strip-on').onchange = e => { S.text = e.target.checked; if (S.text) people.forEach(p => { if (!p.date) p.date = new Date().toLocaleDateString('en-GB').replace(/\//g, '-'); }); keep(); all(); };
    $('pp-name').oninput = e => { cur().label = e.target.value; changed(); }; $('pp-date').oninput = e => { cur().date = e.target.value; changed(); };
    $('pp-paper').onchange = e => { S.paper = e.target.value; keep(); drawSheets(); };
    $('pp-gap').onchange = e => { S.gap = clamp(+e.target.value || 0, 0, 20); keep(); drawSheets(); };
    $('pp-skip').oninput = e => { S.skip = Math.max(0, e.target.value | 0); sheetsSoon(); };
    const copies = n => { cur().copies = clamp(n | 0, 0, 200); $('pp-copies').value = cur().copies; drawSheets(); };
    $('pp-copies').onchange = e => copies(+e.target.value); $('pp-minus').onclick = () => copies(cur().copies - 1); $('pp-plus').onclick = () => copies(cur().copies + 1);
    $('pp-fill').onclick = () => { const g = drawSheets(), other = people.reduce((a, p) => a + (p === cur() ? 0 : p.copies), 0) + (S.skip | 0), left = g.n - other % g.n; copies(left || g.n); };
    act('pp-pdf', async () => { needPhoto(); save(await sheetsPdf(pages), fname() + '.pdf'); });
    act('pp-print', () => { needPhoto(); return printPdf(() => sheetsPdf(pages)); });
    act('pp-jpg', async () => { needPhoto(); await saveSheetsJpg(pages, false, fname()); });
    act('pp-one', async () => save(await jpg(photo(), .95), base(cur().label || cur().name) + ' photo.jpg'));
    $('pp-to').onclick = () => { Resize.take(photo(), base(cur().label || cur().name)); showTab('resize'); };
    all();
  }
  const photo = () => render(cur(), ...pxSize());
  return { init, add, photo, redraw: all, size };
})();
