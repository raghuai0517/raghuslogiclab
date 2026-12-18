/* Fill a form tab: put photos, signatures and text on PDF pages */
const Form = (() => {
  let pages = [], no = 0, obs = [], on = null, undo = [], ids = 0, pageBox;
  const cur = () => pages[no], one = () => obs.find(o => o.id === on);
  const snap = () => { undo.push(obs.map(o => ({ ...o }))); if (undo.length > 40) undo.shift(); $('fm-undo').disabled = false; };
  /* Text becomes a picture, so any language prints as typed */
  function textPic(o) {
    const fs = 120, f = `${o.kind === 'tick' ? 700 : 500} ${fs}px "Noto Sans","Noto Sans Telugu","Nirmala UI",Arial,sans-serif`, m = cx2(mk(1, 1)); m.font = f;
    const t = o.text || ' ', w = Math.min(8000, Math.ceil(m.measureText(t).width) + 8), c = mk(w, fs * 1.45), g = cx2(c); g.font = f; g.fillStyle = '#101a5c'; g.textBaseline = 'alphabetic'; g.fillText(t, 4, fs * 1.05); o.pic = c; o.url = c.toDataURL(); o.ar = c.width / c.height; return o;
  }
  /* x, y, w, h are in PDF points from the top left of the page */
  function put(o) {
    if (!cur()) throw say('Open the form first.');
    snap(); const p = cur(), n = obs.filter(q => q.page === no).length % 6;
    o.id = ++ids; o.page = no; o.ar = o.ar || o.pic.width / o.pic.height; if (!o.url) o.url = o.pic.toDataURL();
    if (o.h) o.w = o.h * o.ar; else o.h = o.w / o.ar;
    o.x = clamp(p.w * .5 - o.w / 2 + n * 12, 0, p.w - o.w); o.y = clamp(p.h * .35 + n * 12, 0, p.h - o.h); obs.push(o); on = o.id; draw();
  }
  async function add(files) {
    await openAnyForm(files); draw();
  }
  async function openAnyForm(files) {
    for (const f of files) {
      if (isPdf(f)) { const pdf = await openPdf(f); for (let i = 1; i <= pdf.doc.numPages; i++) { const pg = await pdf.doc.getPage(i), v = pg.getViewport({ scale: 1 }); pages.push({ pdf, i, w: v.width, h: v.height, rot: pg.rotate, name: f.name }); } }
      else { const c = await openImage(f, 3000), land = c.width > c.height, W = land ? 842 : 595, H = land ? 595 : 842, k = Math.min(W / c.width, H / c.height); pages.push({ img: c, w: c.width * k, h: c.height * k, name: f.name }); }
    }
  }
  async function pic(p) { return p.pic = p.pic || (p.img ? p.img : await pdfPage(p.pdf, p.i, 150, 2200)); }
  async function draw() {
    const p = cur(), v = $('fm-view');
    $('fm-no').textContent = p ? `Page ${no + 1} of ${pages.length}` : 'No form open'; $('fm-prev').disabled = !no; $('fm-next').disabled = no >= pages.length - 1; $('fm-save').disabled = !p; $('fm-undo').disabled = !undo.length;
    const o = one(); $('fm-sel').hidden = !o; if (o) { $('fm-val-f').hidden = !('text' in o) || o.kind === 'tick'; if (document.activeElement !== $('fm-val')) $('fm-val').value = o.text || ''; $('fm-size').value = o.w / p.w * 100; $('fm-every').disabled = pages.length < 2; }
    if (!p) { pageBox = null; v.replaceChildren(el('div', { className: 'empty' }, el('b', { textContent: 'Open the form to fill' }), el('span', { textContent: 'Then place the photo, signature, date and text where they belong. The rest of the PDF stays as it is.' }))); return; }
    if (!pageBox || pageBox.p !== p) {
      const c = await pic(p); if (cur() !== p) return; pageBox = el('div', { className: 'fpage' }, copyCanvas(c)); pageBox.p = p; v.replaceChildren(pageBox);
      pageBox.onpointerdown = e => { if (e.target.tagName === 'CANVAS') { on = null; draw(); } };
    }
    pageBox.querySelectorAll('.ob').forEach(e => e.remove());
    for (const o of obs) if (o.page === no) pageBox.append(node(o, p));
  }
  function where(d, o, p) { d.style.left = o.x / p.w * 100 + '%'; d.style.top = o.y / p.h * 100 + '%'; d.style.width = o.w / p.w * 100 + '%'; d.style.height = o.h / p.h * 100 + '%'; }
  function node(o, p) {
    const d = el('div', { className: 'ob' + (o.id === on ? ' on' : ''), tabIndex: 0 }, el('img', { src: o.url, alt: o.text || 'Placed picture' }), el('i')); where(d, o, p);
    d.onpointerdown = e => {
      e.preventDefault(); e.stopPropagation(); const size = e.target.tagName === 'I', k = p.w / pageBox.clientWidth, s = { x: e.clientX, y: e.clientY, ox: o.x, oy: o.y, w: o.w }; let moved = false;
      if (on !== o.id) { on = o.id; pageBox.querySelectorAll('.on').forEach(x => x.classList.remove('on')); d.classList.add('on'); }
      const mv = ev => { const dx = (ev.clientX - s.x) * k, dy = (ev.clientY - s.y) * k; if (!moved && Math.abs(dx) + Math.abs(dy) < 2) return; if (!moved) { snap(); moved = true; o = obs.find(q => q.id === o.id); }
        if (size) { o.w = clamp(s.w + (dx + dy * o.ar) / 2, 6, p.w); o.h = o.w / o.ar; } else { o.x = clamp(s.ox + dx, -o.w / 2, p.w - o.w / 2); o.y = clamp(s.oy + dy, -o.h / 2, p.h - o.h / 2); } where(d, o, p); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); draw(); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    };
    d.onkeydown = e => { const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (m) { e.preventDefault(); o.x += m[0] * 2; o.y += m[1] * 2; where(d, o, p); } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); } else if (e.key === 'Enter') { on = o.id; draw(); } };
    return d;
  }
  const del = () => { snap(); obs = obs.filter(o => o.id !== on); on = null; draw(); };
  async function build() {
    await pdfLib(); const { PDFDocument, rgb } = PDFLib, out = await PDFDocument.create(), open = new Map(), made = new Map();
    for (let n = 0; n < pages.length; n++) {
      const p = pages[n]; let pg, ox = 0, oy = 0;
      if (p.pdf && !p.pdf.locked && !p.rot) {
        try { if (!open.has(p.pdf)) open.set(p.pdf, await PDFDocument.load(p.pdf.bytes)); const src = open.get(p.pdf), form = src.getForm(); if (form.getFields().length && !src.flat) { src.flat = true; try { form.flatten(); } catch (e) {} } [pg] = await out.copyPages(src, [p.i - 1]); out.addPage(pg); const b = pg.getCropBox(); ox = b.x; oy = b.y; } catch (e) { pg = null; }
      }
      if (!pg) { const c = p.img || await pdfPage(p.pdf, p.i, 220); pg = out.addPage([p.w, p.h]); pg.drawImage(await out.embedJpg(await jpgBytes(white(c), .88)), { x: 0, y: 0, width: p.w, height: p.h }); }
      for (const o of obs.filter(o => o.page === n)) {
        if (!made.has(o.pic)) made.set(o.pic, o.kind === 'photo' ? await out.embedJpg(await jpgBytes(white(o.pic), .93)) : await out.embedPng(new Uint8Array(await (await toBlob(o.pic, 'image/png')).arrayBuffer())));
        pg.drawImage(made.get(o.pic), { x: ox + o.x, y: oy + p.h - o.y - o.h, width: o.w, height: o.h });
      }
    }
    return new Blob([await out.save()], { type: 'application/pdf' });
  }
  const photoW = 35 * PT;
  function init() {
    onFiles('fm-file', async f => { if (pages.length) { pages = []; obs = []; undo = []; no = 0; on = null; } await add(f); });
    onFiles('fm-photo', async f => put({ kind: 'photo', pic: await openImage(f[0], 1400), w: photoW }));
    onFiles('fm-sign', async f => put({ kind: 'sign', pic: trim(inkOnly(await openImage(f[0], 1400), true)), w: 45 * PT }));
    $('fm-pp').onclick = guard(() => { if (!cur()) throw say('Open the form first.'); put({ kind: 'photo', pic: Passport.photo(), w: Passport.size()[0] * PT }); });
    $('fm-text').onclick = guard(() => { put(textPic({ kind: 'text', text: 'Type here', h: 18 })); $('fm-val').focus(); $('fm-val').select(); });
    $('fm-date').onclick = guard(() => put(textPic({ kind: 'text', text: new Date().toLocaleDateString('en-GB').replace(/\//g, '-'), h: 18 })));
    $('fm-tick').onclick = guard(() => put(textPic({ kind: 'tick', text: '✓', h: 20 })));
    $('fm-val').onfocus = () => { if (one()) snap(); };
    $('fm-val').oninput = e => { const o = one(); if (!o) return; o.text = e.target.value; textPic(o); o.w = o.h * o.ar; draw(); };
    $('fm-size').onpointerdown = () => snap(); $('fm-size').oninput = e => { const o = one(); o.w = e.target.value / 100 * cur().w; o.h = o.w / o.ar; draw(); };
    $('fm-every').onclick = () => { const o = one(); snap(); pages.forEach((p, i) => { if (i !== no) obs.push({ ...o, id: ++ids, page: i }); }); toast(`Placed on all ${pages.length} pages`); };
    $('fm-del').onclick = del; $('fm-undo').onclick = () => { if (undo.length) obs = undo.pop(); if (!one()) on = null; draw(); };
    $('fm-prev').onclick = () => { no--; on = null; draw(); }; $('fm-next').onclick = () => { no++; on = null; draw(); };
    act('fm-save', async () => save(await build(), base(pages[0].name) + ' filled.pdf'));
    draw();
  }
  return { init, add, redraw: draw };
})();
