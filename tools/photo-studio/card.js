/* ID card and scan tab */
const Card = (() => {
  const S = Object.assign({ mode: 'id', look: 'colour', round: false, line: true, tall: false, paper: 'a4' }, Store.get('cd', {}));
  let sets = { id: [], doc: [] }, sel = 0, pages = [], bright = 0, hold = -1;
  const items = () => sets[S.mode], cur = () => items()[sel], keep = () => Store.set('cd', S), ed = $('cd-ed');
  const CW = () => S.tall ? [54, 85.6] : [85.6, 54];
  const whole = c => [[0, 0], [c.width, 0], [c.width, c.height], [0, c.height]];

  /* Finds a card or page that stands out from the table: border colour -> largest different shape -> its corners */
  function find(src) {
    const k = 240 / Math.max(src.width, src.height), w = Math.round(src.width * k), h = Math.round(src.height * k), c = mk(w, h), g = cx2(c, true); g.drawImage(src, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, n = w * h, ed = [[], [], []];
    for (let i = 0; i < n; i++) { const x = i % w, y = i / w | 0; if (x < 4 || y < 4 || x > w - 5 || y > h - 5) for (let j = 0; j < 3; j++) ed[j].push(d[i * 4 + j]); }
    const med = ed.map(a => a.sort((p, q) => p - q)[a.length >> 1]), D = new Float32Array(n);
    for (let i = 0; i < n; i++) D[i] = Math.hypot(d[i * 4] - med[0], d[i * 4 + 1] - med[1], d[i * 4 + 2] - med[2]);
    const B = box(D, w, h, 1), hist = new Array(256).fill(0); B.forEach(v => hist[Math.min(255, v | 0)]++);
    let sum = 0, tot = 0, best = 0, thr = 30, wB = 0, sB = 0; hist.forEach((v, i) => { sum += i * v; tot += v; });
    for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB || wB === tot) continue; sB += t * hist[t]; const v = wB * (tot - wB) * Math.pow(sB / wB - (sum - sB) / (tot - wB), 2); if (v > best) { best = v; thr = t; } }
    thr = Math.max(16, thr * .7);
    const lab = new Int32Array(n), st = []; let top = null;
    for (let i = 0, id = 0; i < n; i++) { if (lab[i] || B[i] < thr) continue; id++; let size = 0, q = { a: 1e9, b: -1e9, c: -1e9, d: 1e9 }, P = []; st.push(i); lab[i] = id;
      while (st.length) { const j = st.pop(), x = j % w, y = j / w | 0; size++; if (x + y < q.a) { q.a = x + y; P[0] = [x, y]; } if (x - y > q.b) { q.b = x - y; P[1] = [x, y]; } if (x + y > q.c) { q.c = x + y; P[2] = [x, y]; } if (x - y < q.d) { q.d = x - y; P[3] = [x, y]; }
        if (x && !lab[j - 1] && B[j - 1] >= thr) st.push(j - 1), lab[j - 1] = id; if (x < w - 1 && !lab[j + 1] && B[j + 1] >= thr) st.push(j + 1), lab[j + 1] = id; if (y && !lab[j - w] && B[j - w] >= thr) st.push(j - w), lab[j - w] = id; if (y < h - 1 && !lab[j + w] && B[j + w] >= thr) st.push(j + w), lab[j + w] = id; }
      if (!top || size > top.size) top = { size, P }; }
    if (!top) return null;
    const P = top.P, area = Math.abs(P.reduce((a, p, i) => { const q = P[(i + 1) % 4]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    if (area < n * .08 || area > n * .97 || top.size < area * .35) return null;
    return P.map(([x, y], i) => [clamp((x + (i === 1 || i === 2 ? 1 : 0)) / k, 0, src.width), clamp((y + (i > 1 ? 1 : 0)) / k, 0, src.height)]);
  }
  /* Straightens the four-corner area to W × H */
  function warp(src, p, W, H) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p, dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, det = dx1 * dy2 - dx2 * dy1 || 1e-9;
    const g = (dx3 * dy2 - dx2 * dy3) / det, h = (dx1 * dy3 - dx3 * dy1) / det, a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
    /* shrink first when the picture is much larger than the result, so text stays smooth */
    const span = Math.max(Math.hypot(x1 - x0, y1 - y0) / W, Math.hypot(x3 - x0, y3 - y0) / H), f = span > 1.6 ? 1.2 / span : 1, s = f < 1 ? mk(src.width * f, src.height * f) : src;
    if (f < 1) { const q = cx2(s); q.imageSmoothingQuality = 'high'; q.drawImage(src, 0, 0, s.width, s.height); }
    const sw = s.width, sh = s.height, sd = cx2(s, true).getImageData(0, 0, sw, sh).data, out = mk(W, H), og = cx2(out, true), im = og.createImageData(W, H), o = im.data;
    for (let v = 0, i = 0; v < H; v++) { const V = (v + .5) / H; for (let u = 0; u < W; u++, i += 4) {
      const U = (u + .5) / W, q = g * U + h * V + 1, X = clamp((a * U + b * V + x0) / q * f - .5, 0, sw - 1.001), Y = clamp((d * U + e * V + y0) / q * f - .5, 0, sh - 1.001), ix = X | 0, iy = Y | 0, fx = X - ix, fy = Y - iy, j = (iy * sw + ix) * 4, r = ix < sw - 1 ? 4 : 0, dn = iy < sh - 1 ? sw * 4 : 0;
      for (let c = 0; c < 3; c++) o[i + c] = (sd[j + c] * (1 - fx) + sd[j + r + c] * fx) * (1 - fy) + (sd[j + dn + c] * (1 - fx) + sd[j + dn + r + c] * fx) * fy;
      o[i + 3] = 255; } }
    og.putImageData(im, 0, 0); return out;
  }
  function result(it) {
    const key = JSON.stringify([it.pts, S.look, bright, S.mode, S.round, S.tall]);
    if (it.key === key) return it.out;
    let c;
    if (S.mode === 'id') {
      const [w, h] = CW(); c = cleanPaper(warp(it.src, it.pts, Math.round(w * 400 / 25.4), Math.round(h * 400 / 25.4)), S.look, bright);
      if (S.round) { const g = cx2(c); g.globalCompositeOperation = 'destination-in'; g.beginPath(); g.roundRect ? g.roundRect(0, 0, c.width, c.height, 3.18 * 400 / 25.4) : g.rect(0, 0, c.width, c.height); g.fill(); g.globalCompositeOperation = 'source-over'; c = white(c); }
    } else {
      const p = it.pts, w = (Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) + Math.hypot(p[2][0] - p[3][0], p[2][1] - p[3][1])) / 2, h = (Math.hypot(p[3][0] - p[0][0], p[3][1] - p[0][1]) + Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1])) / 2;
      let a = w / h; if (Math.abs(a - 210 / 297) < .09) a = 210 / 297; if (Math.abs(a - 297 / 210) < .16) a = 297 / 210;
      const long = Math.min(2340, Math.max(w, h, 900)); c = cleanPaper(warp(it.src, it.pts, Math.round(a < 1 ? long * a : long), Math.round(a < 1 ? long : long / a)), S.look, bright);
    }
    it.key = key; return it.out = c;
  }
  function drawEd(zoomAt) {
    const it = cur(); $('cd-edit').hidden = !it; if (!it) return;
    const maxW = Math.max(200, ed.parentNode.clientWidth - 24), k = Math.min(maxW / it.src.width, 380 / it.src.height), dpr = Math.min(2, devicePixelRatio || 1), pad = 14;
    it.k = (k * (maxW - 2 * pad) / maxW); it.pad = pad; const w = it.src.width * it.k + 2 * pad, h = it.src.height * it.k + 2 * pad;
    ed.width = w * dpr; ed.height = h * dpr; ed.style.width = w + 'px'; ed.style.height = h + 'px';
    const g = cx2(ed); g.scale(dpr, dpr); g.fillStyle = '#555'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.drawImage(it.src, pad, pad, w - 2 * pad, h - 2 * pad);
    const P = it.pts.map(([x, y]) => [x * it.k + pad, y * it.k + pad]);
    g.fillStyle = '#0007'; g.beginPath(); g.rect(0, 0, w, h); P.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); g.fill('evenodd');
    g.strokeStyle = '#ffcd12'; g.lineWidth = 2.5; g.beginPath(); P.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); g.stroke();
    P.forEach((p, i) => { g.beginPath(); g.arc(...p, 10, 0, 7); g.fillStyle = i === hold ? '#ffcd12' : '#cf1f1a'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); });
    if (zoomAt != null) { /* magnifier in the far corner */
      const [x, y] = it.pts[zoomAt], R = 52, mx = P[zoomAt][0] < w / 2 ? w - R - 6 : R + 6, my = P[zoomAt][1] < h / 2 ? h - R - 6 : R + 6, z = Math.max(2.5 * it.k, .6);
      g.save(); g.beginPath(); g.arc(mx, my, R, 0, 7); g.clip(); g.fillStyle = '#555'; g.fill(); g.drawImage(it.src, mx - x * z, my - y * z, it.src.width * z, it.src.height * z); g.strokeStyle = '#cf1f1a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(mx - R, my); g.lineTo(mx + R, my); g.moveTo(mx, my - R); g.lineTo(mx, my + R); g.stroke(); g.restore(); g.beginPath(); g.arc(mx, my, R, 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
    }
  }
  function layout() {
    const list = items(); pages = [];
    if (S.mode === 'doc') { for (const it of list) { const c = result(it), land = c.width > c.height, [pw, ph] = land ? [297, 210] : [210, 297], k = Math.min(pw / c.width, ph / c.height), w = c.width * k, h = c.height * k; pages.push({ pw, ph, cells: [{ c, x: (pw - w) / 2, y: (ph - h) / 2, w, h }] }); } return; }
    const [w, h] = CW(), out = list.map(result), n = clamp($('cd-copies').value | 0, 1, 50);
    if (S.paper === 'card') { for (let i = 0; i < n; i++) for (const c of out) pages.push({ pw: w, ph: h, cells: [{ c, x: 0, y: 0, w, h }] }); return; }
    const [, PW, PH] = PAPER[S.paper], gap = 5; let g = fitGrid(PW, PH, w, h, gap, 4);
    if (S.paper === 'a4' && !S.tall) g = { pw: 210, ph: 297, cols: 2, rows: 4, n: 8, x0: (210 - 2 * w - gap) / 2, y0: 12 };
    const cells = []; for (let i = 0; i < n; i++) cells.push(...out);
    if (g.n) for (let i = 0; i < cells.length; i += g.n) pages.push({ pw: g.pw, ph: g.ph, cells: cells.slice(i, i + g.n).map((c, j) => ({ c, x: g.x0 + (j % g.cols) * (w + gap), y: g.y0 + (j / g.cols | 0) * (h + gap), w, h })) });
  }
  const line = () => S.mode === 'id' && S.line && S.paper !== 'card';
  function draw() {
    const id = S.mode === 'id';
    if (!items().length) { pages = []; const e = el('div', { className: 'empty' }, el('b', { textContent: id ? 'Add the front and back of a card' : 'Add photos of the pages' }), el('span', { textContent: id ? 'It prints at the real card size, 85.6 × 54 mm. A PDF works too, and it can have a password.' : 'Pages are straightened and cleaned, then saved as one A4 PDF.' })); $('cd-sheets').replaceChildren(e); $('cd-info').textContent = ''; }
    else { layout(); showSheets($('cd-sheets'), pages, line()); $('cd-info').textContent = id ? (pages.length ? `Cards print at ${CW().join(' × ')} mm. Print at 100% or “Actual size”.` : 'The card does not fit this paper.') : `${pages.length} page${pages.length > 1 ? 's' : ''}`; }
    for (const b of ['cd-pdf', 'cd-jpg', 'cd-print']) $(b).disabled = !pages.length;
  }
  const soon = later(draw, 120);
  function all() {
    const id = S.mode === 'id'; sel = clamp(sel, 0, Math.max(0, items().length - 1));
    pressed('[data-mode]', 'mode', S.mode); pressed('[data-look]', 'look', S.look); $('cd-title').textContent = id ? 'Front and back' : 'Pages';
    $('cd-idopts').hidden = !id; $('cd-copies-f').hidden = !id; $('cd-paper').closest('.f').hidden = !id;
    $('cd-round').checked = S.round; $('cd-line').checked = S.line; $('cd-tall').checked = S.tall;
    strip('cd-strip', items(), sel, i => { sel = i; all(); }, p => thumb(p.src)); drawEd(); draw(); $('cd-up').disabled = sel < 1;
  }
  async function add(files) {
    await openAny(files, async (src, name, flat) => { items().push({ name, src, pts: !flat && find(src) || whole(src) }); sel = items().length - 1; });
    all();
  }
  function init() {
    options('cd-paper', [...Object.entries(PAPER).filter(([k]) => k !== 'a3').map(([k, v]) => [k, v[0]]), ['card', 'PVC card, one per page']], S.paper);
    onFiles('cd-file', add);
    const at = e => { const r = ed.getBoundingClientRect(), it = cur(); return [(e.clientX - r.left - it.pad) / it.k, (e.clientY - r.top - it.pad) / it.k]; }; let off;
    ed.addEventListener('pointerdown', e => { const it = cur(), q = at(e); e.preventDefault(); ed.setPointerCapture(e.pointerId); let b = 1e9; it.pts.forEach((p, i) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < b) { b = d; hold = i; } }); if (b * it.k > 60) { hold = -1; return; } off = [it.pts[hold][0] - q[0], it.pts[hold][1] - q[1]]; drawEd(hold); });
    ed.addEventListener('pointermove', e => { if (hold < 0) return; const it = cur(), q = at(e); it.pts[hold] = [clamp(q[0] + off[0], 0, it.src.width), clamp(q[1] + off[1], 0, it.src.height)]; drawEd(hold); });
    const up = () => { if (hold < 0) return; hold = -1; drawEd(); soon(); }; ed.addEventListener('pointerup', up); ed.addEventListener('pointercancel', up);
    choose('[data-mode]', 'mode', m => { S.mode = m; sel = 0; if (m === 'doc' && S.look === 'colour') S.look = 'clean'; else if (m === 'id') S.look = 'colour'; keep(); all(); });
    choose('[data-look]', 'look', m => { S.look = m; keep(); all(); });
    $('cd-bright').oninput = e => { bright = +e.target.value; soon(); };
    for (const k of ['round', 'line', 'tall']) $('cd-' + k).onchange = e => { S[k] = e.target.checked; keep(); draw(); };
    $('cd-paper').onchange = e => { S.paper = e.target.value; keep(); draw(); }; $('cd-copies').oninput = soon;
    $('cd-find').onclick = () => { const p = find(cur().src); if (p) { cur().pts = p; drawEd(); draw(); } else toast('The edges are not clear. Drag the dots onto the corners.'); };
    $('cd-whole').onclick = () => { cur().pts = whole(cur().src); drawEd(); draw(); };
    $('cd-rot').onclick = () => { const it = cur(), s = it.src, c = mk(s.height, s.width), g = cx2(c); g.translate(s.height, 0); g.rotate(Math.PI / 2); g.drawImage(s, 0, 0); const q = it.pts.map(([x, y]) => [s.height - y, x]); it.pts = [q[3], q[0], q[1], q[2]]; it.src = c; it.key = ''; all(); };
    $('cd-dup').onclick = () => { const it = cur(); items().splice(sel + 1, 0, { name: it.name, src: it.src, pts: it.pts.map(p => [...p]) }); sel++; all(); toast('Added again. Drag the dots to the other side of the card.'); };
    $('cd-up').onclick = () => { const a = items(); [a[sel - 1], a[sel]] = [a[sel], a[sel - 1]]; sel--; all(); };
    $('cd-del').onclick = () => { items().splice(sel, 1); all(); };
    const name = () => S.mode === 'id' ? 'ID card print' : 'Scan';
    act('cd-pdf', async () => save(await sheetsPdf(pages, line()), name() + '.pdf')); act('cd-print', () => printPdf(() => sheetsPdf(pages, line())));
    act('cd-jpg', async () => { if (S.mode === 'id') return saveSheetsJpg(pages, line(), name()); const o = []; for (const it of items()) o.push({ blob: await jpg(result(it), .9, 200), name: base(it.name) + ' scan.jpg' }); await saveMany(o, 'Scans.zip'); });
    all();
  }
  return { init, add, redraw: all, find, warp };
})();
