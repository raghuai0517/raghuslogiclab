/* PDF tab: join, sort, turn, shrink, convert */
const Pdf = (() => {
  let list = []; const grey = () => $('pf-grey').checked;
  async function add(files) {
    for (const f of files) {
      if (isPdf(f)) { const pdf = await openPdf(f); for (let i = 1; i <= pdf.doc.numPages; i++) { list.push({ pdf, i, turn: 0, name: f.name, th: await pdfPage(pdf, i, 40, 320) }); if (i % 8 === 0) draw(); } }
      else { const img = await openImage(f, 3000); list.push({ img, turn: 0, name: f.name, th: thumb(img, 200) }); }
      draw();
    }
  }
  function draw() {
    const v = $('pf-view');
    for (const b of ['pf-save', 'pf-jpg', 'pf-clear']) $(b).disabled = !list.length;
    if (!list.length) { v.style.display = 'grid'; v.replaceChildren(el('div', { className: 'empty', style: 'grid-column:1/-1' }, el('b', { textContent: 'Add PDFs or pictures' }), el('span', { textContent: 'Join them, turn pages, get under a size limit, or save pages as JPG.' }))); $('pf-info').textContent = ''; return; }
    v.replaceChildren(...list.map((p, i) => {
      const c = copyCanvas(p.th); if (p.turn) c.style.transform = `rotate(${p.turn}deg)${p.turn % 180 ? ' scale(.75)' : ''}`;
      const b = (t, label, fn, off) => { const x = el('button', { textContent: t, title: label, onclick: fn, disabled: !!off }); x.setAttribute('aria-label', `${label}, page ${i + 1}`); return x; };
      const mv = d => () => { [list[i], list[i + d]] = [list[i + d], list[i]]; draw(); };
      return el('div', { className: 'th' }, el('div', { className: 'pic' }, c), el('small', { textContent: `${i + 1}. ${p.name}` }), el('div', { className: 'row' }, b('‹', 'Move earlier', mv(-1), !i), b('⟳', 'Turn', () => { p.turn = (p.turn + 90) % 360; draw(); }), b('×', 'Remove', () => { list.splice(i, 1); draw(); }), b('›', 'Move later', mv(1), i === list.length - 1)));
    }));
    $('pf-info').textContent = `${list.length} page${list.length > 1 ? 's' : ''}`;
  }
  function turned(c, t) { if (!t) return c; const s = t % 180 ? mk(c.height, c.width) : mk(c.width, c.height), g = cx2(s); g.translate(s.width / 2, s.height / 2); g.rotate(t * Math.PI / 180); g.drawImage(c, -c.width / 2, -c.height / 2); return s; }
  /* One page as a picture, with its page size in points */
  async function flat(p, dpi) {
    let c, w, h;
    if (p.pdf) { c = await pdfPage(p.pdf, p.i, dpi, 5000, p.turn); w = c.ptW; h = c.ptH; }
    else {
      const s = turned(p.img, p.turn), land = s.width > s.height, A = land ? [841.89, 595.28] : [595.28, 841.89], k = Math.min(A[0] / s.width, A[1] / s.height); let iw = s.width * k, ih = s.height * k;
      [w, h] = $('pf-page').value === 'a4' ? A : [iw, ih]; const q = Math.min(dpi / 72, s.width / iw * 1.0001); c = mk(w * q, h * q); const g = cx2(c); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(s, (w - iw) / 2 * q, (h - ih) / 2 * q, iw * q, ih * q);
    }
    if (grey()) cleanPaper(c, 'bw'); return { c, w, h };
  }
  async function pictures(dpi, q) { const d = await PDFLib.PDFDocument.create(); for (const p of list) { const f = await flat(p, dpi); d.addPage([f.w, f.h]).drawImage(await d.embedJpg(await jpgBytes(f.c, q)), { x: 0, y: 0, width: f.w, height: f.h }); f.c.width = 1; } return d.save(); }
  async function full() {
    const { PDFDocument, degrees } = PDFLib, out = await PDFDocument.create(), open = new Map();
    for (const p of list) {
      if (p.pdf && !p.pdf.locked) { try { if (!open.has(p.pdf)) open.set(p.pdf, await PDFDocument.load(p.pdf.bytes)); const [pg] = await out.copyPages(open.get(p.pdf), [p.i - 1]); if (p.turn) pg.setRotation(degrees((pg.getRotation().angle + p.turn) % 360)); out.addPage(pg); continue; } catch (e) { console.warn(e); } }
      const f = await flat(p, p.pdf ? 220 : 300); out.addPage([f.w, f.h]).drawImage(await out.embedJpg(await jpgBytes(f.c, .9)), { x: 0, y: 0, width: f.w, height: f.h });
    }
    return out.save();
  }
  const LEVELS = [[200, .8], [150, .75], [150, .55], [120, .5], [100, .42], [85, .36], [72, .3], [60, .22], [50, .15]];
  async function build() {
    await pdfLib(); const v = $('pf-kb').value, max = (v === 'x' ? +$('pf-kbx').value : +v) * 1000;
    let b = grey() ? await pictures(200, .7) : await full(); if (!max || b.length <= max) return b;
    /* guess from the sizes so far, then step down until it fits */
    for (let i = 0; i < LEVELS.length; i++) { $('pf-info').textContent = `Shrinking, try ${i + 1}…`; b = await pictures(...LEVELS[i]); if (b.length <= max) return b; if (b.length > max * 5) i++; }
    const e = say(`The smallest possible is ${kb(b.length)}. Remove some pages or choose a higher limit.`); throw e;
  }
  function init() {
    onFiles('pf-file', add); $('pf-clear').onclick = () => { list = []; draw(); };
    $('pf-kb').onchange = e => $('pf-kbx-f').hidden = e.target.value !== 'x';
    act('pf-save', async () => { try { toast('Making the PDF…', 60000); save(new Blob([await build()], { type: 'application/pdf' }), base(list[0].name) + (new Set(list.map(p => p.name)).size > 1 ? ' joined' : ' new') + '.pdf'); } finally { $('pf-info').textContent = `${list.length} page${list.length > 1 ? 's' : ''}`; } });
    act('pf-jpg', async () => { toast('Making the pictures…', 60000); const o = []; for (let i = 0; i < list.length; i++) { const f = await flat(list[i], 200); o.push({ blob: await jpg(f.c, .88, 200), name: `${base(list[i].name)} page ${i + 1}.jpg` }); } await saveMany(o, 'Pages.zip'); });
    draw();
  }
  return { init, add, redraw: draw };
})();
