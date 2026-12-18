/* Shared helpers: files, saving, print sheets, PDF libraries. Everything runs in the visitor's browser. */
const $ = id => document.getElementById(id);
const MM = 300 / 25.4, PT = 72 / 25.4;
const LIB = '../../assets/lib/';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const cx2 = (c, read) => c.getContext('2d', read ? { willReadFrequently: true } : undefined);
const copyCanvas = c => { const o = mk(c.width, c.height); cx2(o).drawImage(c, 0, 0); return o; };
const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; };
const raf = fn => { let t = 0; return () => { if (!t) t = requestAnimationFrame(() => { t = 0; fn(); }); }; };
const later = (fn, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };
const kb = n => n < 1024 * 1000 ? (n / 1024).toFixed(n < 102400 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
const base = n => (n || 'file').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _-]+/gu, ' ').trim().slice(0, 50) || 'file';

let toastT;
function toast(t, ms = 4500) { const b = $('toast'); b.textContent = t; b.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => b.hidden = true, ms); }
const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { if (e && e.quiet) return; console.error(e); toast(e && e.say || 'That did not work. Try again, or try another file.'); } };
const say = t => Object.assign(new Error(t), { say: t });

/* One click, one job: the button is off while it works */
function act(id, fn) {
  const b = $(id);
  b.addEventListener('click', guard(async e => { if (b.dataset.on) return; b.dataset.on = 1; b.disabled = true; try { await fn(e); } finally { delete b.dataset.on; b.disabled = false; } }));
}

const scripts = {};
const script = src => scripts[src] = scripts[src] || new Promise((ok, no) => { const s = el('script', { src }); s.onload = ok; s.onerror = () => { delete scripts[src]; no(say('A part of the tool did not download. Check the internet and try again.')); }; document.head.append(s); });

/* ---------- saved settings (choices only, never files or names) ---------- */
const Store = {
  all: (() => { try { return JSON.parse(localStorage.getItem('rll.photostudio.v1')) || {}; } catch (e) { return {}; } })(),
  get(k, d) { return k in this.all ? this.all[k] : d; },
  set(k, v) { this.all[k] = v; try { localStorage.setItem('rll.photostudio.v1', JSON.stringify(this.all)); } catch (e) {} }
};

/* ---------- opening files ---------- */
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
async function openImage(file, max = 2400) {
  let src, url;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) {
    url = URL.createObjectURL(file);
    src = new Image(); src.src = url;
    try { await src.decode(); } catch (x) { URL.revokeObjectURL(url); throw say(`“${file.name}” could not be opened. Use a JPG, PNG or WebP picture.`); }
  }
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height, k = Math.min(1, max / Math.max(w, h));
  const c = mk(w * k, h * k), g = cx2(c); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height);
  if (src.close) src.close(); if (url) URL.revokeObjectURL(url);
  return c;
}

function askPassword(name, wrong) {
  return new Promise(ok => {
    const d = $('pw'), i = $('pw-i');
    $('pw-t').textContent = (wrong ? 'That password did not open it. ' : '') + `Type the password for “${name}”.`;
    i.value = '';
    d.onclose = () => { const v = d.returnValue === 'ok' ? i.value : null; i.value = ''; ok(v); };
    d.returnValue = ''; d.showModal(); i.focus();
  });
}
$('pw-i').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('pw').close('ok'); } });

/* Returns {bytes, doc, name, locked}. Asks for the password when the PDF has one. */
async function openPdf(file) {
  await script(LIB + 'pdf-3.11.174.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc = LIB + 'pdf.worker-3.11.174.min.js';
  const bytes = new Uint8Array(await file.arrayBuffer());
  let locked = false, gaveUp = false;
  const task = pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false, useSystemFonts: true });
  task.onPassword = async (set, why) => {
    locked = true;
    const p = await askPassword(file.name, why === 2);
    if (p === null) { gaveUp = true; task.destroy(); } else set(p);
  };
  try { const doc = await task.promise; return { bytes, doc, name: file.name, locked }; }
  catch (e) { if (gaveUp) throw Object.assign(new Error('cancelled'), { quiet: true }); throw say(`“${file.name}” could not be opened as a PDF.`); }
}
async function pdfPage(pdf, no, dpi, maxSide = 3600, turn = 0) {
  const page = await pdf.doc.getPage(no), rotation = (page.rotate + turn) % 360;
  const v1 = page.getViewport({ scale: 1, rotation }), k = Math.min(dpi / 72, maxSide / Math.max(v1.width, v1.height));
  const v = page.getViewport({ scale: k, rotation }), c = mk(v.width, v.height), g = cx2(c);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: g, viewport: v }).promise;
  page.cleanup();
  c.ptW = v1.width; c.ptH = v1.height;
  return c;
}
/* Pictures and PDFs in, one canvas per picture or page out */
async function openAny(files, each, max = 3000) {
  let n = 0;
  for (const f of files) {
    if (isPdf(f)) { const p = await openPdf(f); for (let i = 1; i <= p.doc.numPages; i++) { await each(await pdfPage(p, i, 300, max), base(f.name) + (p.doc.numPages > 1 ? ' ' + i : ''), true); n++; } p.doc.destroy(); }
    else { await each(await openImage(f, max), base(f.name)); n++; }
  }
  return n;
}

/* ---------- saving ---------- */
function save(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(`Saved ${name} (${kb(blob.size)})`);
}
const toBlob = (c, type = 'image/jpeg', q = .95) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(say('The picture is too large for this browser.')), type, q));
/* Writes the DPI into the JPG so print software opens it at the right size */
async function jpg(c, q = .95, dpi = 300) {
  const b = new Uint8Array(await (await toBlob(c, 'image/jpeg', q)).arrayBuffer());
  if (b[2] === 0xff && b[3] === 0xe0 && b[6] === 0x4a) { b[13] = 1; b[14] = dpi >> 8; b[15] = dpi & 255; b[16] = dpi >> 8; b[17] = dpi & 255; }
  return new Blob([b], { type: 'image/jpeg' });
}
async function saveMany(files, zipName) {
  if (files.length === 1) return save(files[0].blob, files[0].name);
  await script(LIB + 'jszip-3.10.1.min.js');
  const z = new JSZip(), seen = {};
  for (const f of files) { let n = f.name; if (seen[n]) n = n.replace(/(\.\w+)$/, ` ${++seen[n]}$1`); else seen[n] = 1; z.file(n, f.blob); }
  save(await z.generateAsync({ type: 'blob' }), zipName);
}
const pdfLib = () => script(LIB + 'pdf-lib-1.17.1.min.js');
const white = c => { const o = mk(c.width, c.height), g = cx2(o); g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0); return o; };
const jpgBytes = async (c, q) => new Uint8Array(await (await jpg(c, q)).arrayBuffer());

/* Opens the PDF in a new tab for printing. The tab must open during the click, before the PDF is ready. */
async function printPdf(make) {
  const w = window.open('', '_blank');
  if (!w) throw say('The browser blocked the print tab. Use Save PDF and print that.');
  try { w.document.write('<p style="font:18px sans-serif;padding:20px">Preparing the print…</p>'); w.location = URL.createObjectURL(await make()); if (window.RLLT) RLLT.ev('print', 'Photo studio'); } catch (e) { w.close(); throw e; }
}

/* ---------- print sheets ---------- */
const PAPER = { a4: ['A4', 210, 297], p46: ['4 × 6 inch photo paper', 101.6, 152.4], p57: ['5 × 7 inch photo paper', 127, 177.8], a5: ['A5', 148, 210], p68: ['6 × 8 inch photo paper', 152.4, 203.2], a3: ['A3', 297, 420] };
/* Equal cells of w × h mm. Picks the paper direction that holds more. */
function fitGrid(PW, PH, w, h, gap, m) {
  const one = (pw, ph) => { const cols = Math.max(0, Math.floor((pw - 2 * m + gap + .01) / (w + gap))), rows = Math.max(0, Math.floor((ph - 2 * m + gap + .01) / (h + gap))); return { pw, ph, cols, rows, n: cols * rows, x0: (pw - cols * (w + gap) + gap) / 2, y0: m }; };
  const a = one(PW, PH), b = one(PH, PW);
  const g = b.n > a.n ? b : a;
  if (g.ph <= 210) g.y0 = Math.max(m, (g.ph - g.rows * (h + gap) + gap) / 2);
  return g;
}
/* cells: [{c: canvas, x, y, w, h}] in mm */
function drawSheet(page, pxPerMm, line) {
  const c = mk(page.pw * pxPerMm, page.ph * pxPerMm), g = cx2(c);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high';
  for (const i of page.cells) {
    const x = i.x * pxPerMm, y = i.y * pxPerMm, w = i.w * pxPerMm, h = i.h * pxPerMm;
    if (i.c) g.drawImage(i.c, x, y, w, h);
    if (line || !i.c) { g.strokeStyle = i.c ? '#9a9a9a' : '#d0d0d0'; g.lineWidth = Math.max(1, .1 * pxPerMm); if (!i.c) g.setLineDash([6, 6]); g.strokeRect(x, y, w, h); g.setLineDash([]); }
  }
  return c;
}
async function sheetsPdf(pages, line) {
  await pdfLib();
  const doc = await PDFLib.PDFDocument.create(), made = new Map();
  for (const p of pages) {
    const pg = doc.addPage([p.pw * PT, p.ph * PT]);
    for (const i of p.cells) {
      if (!i.c) continue;
      if (!made.has(i.c)) made.set(i.c, await doc.embedJpg(await jpgBytes(white(i.c), .95)));
      const box = { x: i.x * PT, y: (p.ph - i.y - i.h) * PT, width: i.w * PT, height: i.h * PT };
      pg.drawImage(made.get(i.c), box);
      if (line) pg.drawRectangle({ ...box, borderWidth: .3, borderColor: PDFLib.rgb(.6, .6, .6) });
    }
  }
  return new Blob([await doc.save()], { type: 'application/pdf' });
}
async function saveSheetsJpg(pages, line, name) {
  const out = [];
  for (let i = 0; i < pages.length; i++) out.push({ blob: await jpg(drawSheet(pages[i], MM, line), .93), name: pages.length > 1 ? `${name} ${i + 1}.jpg` : `${name}.jpg` });
  await saveMany(out, name + '.zip');
}
function showSheets(box, pages, line) {
  const wide = box.clientWidth || 700, tall = Math.max(420, innerHeight * .68);
  box.replaceChildren(...pages.map(p => {
    const many = pages.length > 1 ? .62 : 1, k = Math.min(wide / p.pw, tall * many / p.ph, 6.5), c = drawSheet(p, k * Math.min(2, devicePixelRatio || 1), line);
    c.style.width = p.pw * k + 'px'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Print sheet, ${p.pw} by ${p.ph} mm`);
    return c;
  }));
}

/* ---------- small controls ---------- */
function pressed(sel, key, val) { document.querySelectorAll(sel).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[key] === String(val)))); }
function choose(sel, key, fn) { document.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => fn(b.dataset[key]))); }
function onFiles(id, fn) { const i = $(id); i.addEventListener('change', guard(async () => { const f = [...i.files]; i.value = ''; if (f.length) await fn(f); })); }
function options(id, list, val) { $(id).replaceChildren(...list.map(([v, t]) => el('option', { value: v, textContent: t }))); $(id).value = val; if ($(id).selectedIndex < 0) $(id).selectedIndex = 0; }
function strip(id, items, sel, pick, pic) {
  $(id).hidden = !items.length;
  $(id).replaceChildren(...items.map((p, i) => { const b = el('button', { title: p.name, onclick: () => pick(i) }, pic(p)); b.setAttribute('aria-label', p.name); b.setAttribute('aria-pressed', String(i === sel)); return b; }));
}
const thumb = (c, s = 120) => { const k = s / Math.min(c.width, c.height), t = mk(c.width * k, c.height * k), g = cx2(t); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, t.width, t.height); return t; };

/* Drag, pinch, wheel. cb.pan(dx, dy), cb.zoom(factor, x, y) and cb.draw(x, y, start) all use canvas pixels. */
function gestures(c, cb) {
  const pts = new Map(); let last = null;
  const at = e => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * c.width / r.width, y: (e.clientY - r.top) * c.height / r.height }; };
  const sum = () => { const p = [...pts.values()], x = p.reduce((a, b) => a + b.x, 0) / p.length, y = p.reduce((a, b) => a + b.y, 0) / p.length; return { x, y, d: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 }; };
  c.addEventListener('pointerdown', e => { e.preventDefault(); c.focus({ preventScroll: true }); try { c.setPointerCapture(e.pointerId); } catch (x) {} pts.set(e.pointerId, at(e)); last = sum(); if (pts.size === 1 && cb.draw && cb.drawing()) cb.draw(last.x, last.y, true); });
  c.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, at(e)); const n = sum();
    if (pts.size === 1 && cb.draw && cb.drawing()) cb.draw(n.x, n.y, false);
    else { cb.pan(n.x - last.x, n.y - last.y); if (n.d && last.d) cb.zoom(n.d / last.d, n.x, n.y); }
    last = n;
  });
  const up = e => { if (!pts.delete(e.pointerId)) return; if (pts.size) last = sum(); else if (cb.end) cb.end(); };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  c.addEventListener('wheel', e => { e.preventDefault(); const p = at(e); cb.zoom(Math.exp(-e.deltaY * .0015), p.x, p.y); if (cb.end) cb.end(); }, { passive: false });
  c.addEventListener('keydown', e => { const d = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key]; if (d) { e.preventDefault(); cb.pan(...d); if (cb.end) cb.end(); } });
}

/* ---------- pixel work ---------- */
/* Running-sum box blur of a Float32 plane */
function box(src, w, h, r) {
  r = Math.max(1, Math.round(r));
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { const q = y * w; let s = 0, n = 0; for (let x = 0; x < Math.min(r, w); x++) { s += src[q + x]; n++; } for (let x = 0; x < w; x++) { if (x + r < w) { s += src[q + x + r]; n++; } t[q + x] = s / n; if (x - r >= 0) { s -= src[q + x - r]; n--; } } }
  for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = 0; y < Math.min(r, h); y++) { s += t[y * w + x]; n++; } for (let y = 0; y < h; y++) { if (y + r < h) { s += t[(y + r) * w + x]; n++; } o[y * w + x] = s / n; if (y - r >= 0) { s -= t[(y - r) * w + x]; n--; } } }
  return o;
}
/* Evens out shadows on paper. mode: clean keeps colour, bw gives black and white */
function cleanPaper(c, mode, bright = 0) {
  const g = cx2(c, true), w = c.width, h = c.height, im = g.getImageData(0, 0, w, h), d = im.data;
  if (mode === 'colour') { if (bright) { const k = 1 + bright / 100; for (let i = 0; i < d.length; i += 4) { d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; } g.putImageData(im, 0, 0); } return c; }
  /* paper brightness: brightest value in each small block, then blurred */
  const s = Math.max(4, Math.round(Math.max(w, h) / 160)), bw = Math.ceil(w / s), bh = Math.ceil(h / s), big = new Float32Array(bw * bh);
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4, v = .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2], b = (y / s | 0) * bw + (x / s | 0); if (v > big[b]) big[b] = v; }
  let m = new Float32Array(big); const R = 5;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { let v = 0; for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) { const a = y + j, b = x + k; if (a >= 0 && b >= 0 && a < bh && b < bw) v = Math.max(v, big[a * bw + b]); } m[y * bw + x] = v; }
  m = box(m, bw, bh, 4);
  const lo = mode === 'bw' ? .55 : .12, hi = mode === 'bw' ? .82 : .9, sh = bright / 300;
  for (let y = 0; y < h; y++) {
    const fy = clamp(y / s - .5, 0, bh - 1), y0 = fy | 0, y1 = Math.min(bh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = clamp(x / s - .5, 0, bw - 1), x0 = fx | 0, x1 = Math.min(bw - 1, x0 + 1), tx = fx - x0;
      const p = Math.max(40, (m[y0 * bw + x0] * (1 - tx) + m[y0 * bw + x1] * tx) * (1 - ty) + (m[y1 * bw + x0] * (1 - tx) + m[y1 * bw + x1] * tx) * ty), i = (y * w + x) * 4;
      if (mode === 'bw') { const v = clamp(((.3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2]) / p + sh - lo) / (hi - lo), 0, 1) * 255; d[i] = d[i + 1] = d[i + 2] = v; }
      else for (let k = 0; k < 3; k++) d[i + k] = clamp((d[i + k] / p + sh - lo) / (hi - lo), 0, 1) * 255;
    }
  }
  g.putImageData(im, 0, 0); return c;
}
/* Signature on paper -> dark ink. clear: see-through paper */
function inkOnly(src, clear) {
  const c = cleanPaper(copyCanvas(white(src)), 'bw'), g = cx2(c, true), o = cx2(white(src), true).getImageData(0, 0, c.width, c.height).data, im = g.getImageData(0, 0, c.width, c.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const ink = 1 - d[i] / 255, blue = o[i + 2] > o[i] + 22;
    const col = blue ? [16, 32, 130] : [12, 12, 16];
    if (clear) { d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = ink * 255; }
    else for (let k = 0; k < 3; k++) d[i + k] = 255 - ink * (255 - col[k]);
  }
  g.putImageData(im, 0, 0); return c;
}
/* Trims empty edges of a see-through picture */
function trim(c) {
  const d = cx2(c, true).getImageData(0, 0, c.width, c.height).data; let a = c.width, b = c.height, e = 0, f = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 90) { if (x < a) a = x; if (x > e) e = x; if (y < b) b = y; if (y > f) f = y; }
  if (e <= a || f <= b) return c;
  const p = 6; a = Math.max(0, a - p); b = Math.max(0, b - p); e = Math.min(c.width - 1, e + p); f = Math.min(c.height - 1, f + p);
  const o = mk(e - a + 1, f - b + 1); cx2(o).drawImage(c, -a, -b); return o;
}
