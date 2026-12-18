/* Photo and signature tab: exact size in pixels or cm, inside a KB limit */
const Resize = (() => {
  /* name, width, height, unit, dpi, min KB, max KB, signature */
  const PRE = [['Photo 200 × 230 px, 20 to 50 KB', 200, 230, 'px', 200, 20, 50, 0], ['Signature 140 × 60 px, 10 to 20 KB', 140, 60, 'px', 200, 10, 20, 1], ['Photo 3.5 × 4.5 cm, under 50 KB', 3.5, 4.5, 'cm', 200, '', 50, 0], ['Signature 4 × 2 cm, 10 to 20 KB', 4, 2, 'cm', 200, 10, 20, 1], ['Photo 300 × 400 px, under 100 KB', 300, 400, 'px', 200, '', 100, 0], ['Square 600 × 600 px, under 240 KB', 600, 600, 'px', 300, '', 240, 0], ['Same shape, under 100 KB', '', '', 'px', 200, '', 100, 0], ['Same shape, under 200 KB', '', '', 'px', 200, '', 200, 0], ['Own size', null]];
  const S = Object.assign({ pre: 0, w: 200, h: 230, unit: 'px', dpi: 200, min: 20, max: 50, fit: 'fill', type: 'jpg', ink: false }, Store.get('rs', {}));
  let list = [], sel = 0, turn = 0, view, info; const cur = () => list[sel], keep = () => Store.set('rs', S);
  const px = v => { v = +v; if (!v || v < 0) return 0; return Math.round(S.unit === 'px' ? v : v * ({ cm: 1 / 2.54, mm: 1 / 25.4, in: 1 })[S.unit] * S.dpi); };
  function dims(it) {
    let w = px(S.w), h = px(S.h); const a = it.src.width / it.src.height;
    if (!w && !h) { w = it.src.width; h = it.src.height; } else if (!w) w = Math.round(h * a); else if (!h) h = Math.round(w / a);
    return [clamp(w, 8, 6000), clamp(h, 8, 6000)];
  }
  function draw(it, W, H) {
    const sign = S.ink || S.type === 'clear'; let src = it.src;
    if (sign) { const key = S.type === 'clear'; if (it.inkKey !== key) { const t = trim(inkOnly(it.src, true)); it.ink = key ? t : white(t); it.inkKey = key; } src = it.ink; }
    const c = mk(W, H), g = cx2(c); g.imageSmoothingQuality = 'high'; if (S.type !== 'clear') { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); }
    const k0 = (S.fit === 'fill' ? Math.max : Math.min)(W / src.width, H / src.height), k = k0 * it.z, w = src.width * k, h = src.height * k;
    if (S.fit === 'fill') { it.x = clamp(it.x, -(w - W) / 2 / W, (w - W) / 2 / W); it.y = clamp(it.y, -(h - H) / 2 / H, (h - H) / 2 / H); }
    /* halve in steps so small results stay sharp */
    let s = src, sw = s.width; while (sw * .5 > w && s.width > 16) { const t = mk(s.width / 2, s.height / 2); cx2(t).drawImage(s, 0, 0, t.width, t.height); s = t; sw = s.width; }
    g.drawImage(s, W / 2 - w / 2 + it.x * W, H / 2 - h / 2 + it.y * H, w, h); return c;
  }
  /* Adds an empty JPG comment so the file reaches the smallest size a form accepts */
  async function pad(blob, want) { const b = new Uint8Array(await blob.arrayBuffer()); let need = want - b.length; const segs = []; while (need > 0) { const n = clamp(need, 4, 65000), s = new Uint8Array(n); s[0] = 255; s[1] = 254; s[2] = n - 2 >> 8; s[3] = n - 2 & 255; s.fill(32, 4); segs.push(s); need -= n; } return new Blob([b.slice(0, 2), ...segs, b.slice(2)], { type: 'image/jpeg' }); }
  async function make(it) {
    const min = (+S.min || 0) * 1024, max = (+S.max || 0) * 1000; /* 1 KB = 1000 bytes, so it passes whichever way a portal counts */ let [W, H] = dims(it), note = ''; const free = !px(S.w) && !px(S.h);
    if (S.type !== 'jpg') { let c = draw(it, W, H), b = await toBlob(c, 'image/png'); while (max && b.size > max && free && W > 60) { W = Math.round(W * .85); H = Math.round(H * .85); c = draw(it, W, H); b = await toBlob(c, 'image/png'); } if (max && b.size > max) note = 'too big'; return { c, b, note }; }
    for (;;) {
      const c = draw(it, W, H); let b = await jpg(c, .95, S.dpi);
      if (max && b.size > max) { let lo = .05, hi = .95; b = null; for (let i = 0; i < 8; i++) { const q = (lo + hi) / 2, t = await jpg(c, q, S.dpi); if (t.size <= max) { b = t; b.q = q; lo = q; } else hi = q; } if ((!b || b.q < .4) && free && W > 100) { W = Math.round(W * .85); H = Math.round(H * .85); continue; } if (!b) { b = await jpg(c, .05, S.dpi); note = 'too big'; } }
      if (min && b.size < min) { const t = await jpg(c, 1, S.dpi); if (t.size >= min && (!max || t.size <= max)) b = t; else { if (t.size < min) b = t; b = await pad(b, min + 60); } }
      return { c, b, note };
    }
  }
  const fileName = it => base(it.name) + (S.ink || S.type === 'clear' ? ' signature' : '') + (S.type === 'jpg' ? '.jpg' : '.png');
  async function show() {
    const it = cur(), v = $('rs-view'), my = ++turn;
    for (const b of ['rs-save', 'rs-all', 'rs-rot', 'rs-del']) $(b).disabled = !it; $('rs-all').hidden = list.length < 2;
    if (!it) { view = null; v.replaceChildren(el('div', { className: 'empty' }, el('b', { textContent: 'Add a photo or a signature' }), el('span', { textContent: 'Pick the size and the KB limit the form asks for. The file is made to fit both.' }))); $('rs-info').textContent = ''; return; }
    const r = await make(it); if (my !== turn) return; it.done = r;
    if (!view || !view.isConnected) {
      view = el('canvas', { tabIndex: 0 }); view.setAttribute('aria-label', 'Result. Drag to move the picture inside the frame'); view.style.touchAction = 'none'; view.style.cursor = 'grab'; v.replaceChildren(view);
      gestures(view, { pan(dx, dy) { const t = cur(); t.x += dx / view.width; t.y += dy / view.height; quick(); }, zoom(f) { const t = cur(); t.z = clamp(t.z * f, 1, 5); $('rs-zoom').value = t.z * 100; quick(); }, end: soon });
    }
    paint(r.c);
    const ok = r.note !== 'too big'; $('rs-info').textContent = ok ? `${r.c.width} × ${r.c.height} px, ${kb(r.b.size)}` : `${kb(r.b.size)} is the smallest this size can go. Use fewer pixels or a higher KB limit.`;
  }
  function paint(c) { view.width = c.width; view.height = c.height; cx2(view).drawImage(c, 0, 0); const k = Math.min(($('rs-view').clientWidth || 400) / c.width, innerHeight * .6 / c.height, Math.max(1, 420 / Math.max(c.width, c.height))); view.style.width = c.width * k + 'px'; view.style.background = S.type === 'clear' ? 'repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/20px 20px' : '#fff'; }
  const quick = raf(() => { const it = cur(); if (it && view) paint(draw(it, ...dims(it))); }), soon = later(guard(show), 150);
  function all() {
    $('rs-preset').value = S.pre; for (const k of ['w', 'h', 'unit', 'dpi', 'min', 'max', 'type']) $('rs-' + k).value = S[k] ?? ''; $('rs-ink').checked = S.ink; pressed('[data-fit]', 'fit', S.fit);
    $('rs-zoom').value = cur() ? cur().z * 100 : 100; $('rs-dpi').disabled = S.unit === 'px';
    strip('rs-strip', list, sel, i => { sel = i; all(); }, p => thumb(p.src)); return guard(show)();
  }
  const put = (src, name) => { list.push({ name, src, x: 0, y: 0, z: 1 }); sel = list.length - 1; };
  async function add(files) { files = files.filter(f => !isPdf(f)); if (!files.length) throw say('Add JPG, PNG or WebP pictures here. For a PDF, use the PDF tab.'); for (const f of files) put(await openImage(f, 3000), f.name); all(); }
  function init() {
    options('rs-preset', PRE.map((p, i) => [i, p[0]]), S.pre); onFiles('rs-file', add);
    $('rs-preset').onchange = e => { S.pre = +e.target.value; const p = PRE[S.pre]; if (p[1] !== null) { [, S.w, S.h, S.unit, S.dpi, S.min, S.max] = p; S.ink = !!p[7]; S.fit = p[7] ? 'pad' : 'fill'; if (S.type === 'clear' || S.type === 'png') S.type = 'jpg'; list.forEach(i => { i.x = i.y = 0; i.z = 1; }); } keep(); all(); };
    for (const k of ['w', 'h', 'dpi', 'min', 'max']) $('rs-' + k).oninput = e => { S[k] = k === 'dpi' ? clamp(+e.target.value || 200, 72, 600) : e.target.value; S.pre = PRE.length - 1; $('rs-preset').value = S.pre; keep(); soon(); };
    $('rs-unit').onchange = e => { S.unit = e.target.value; S.pre = PRE.length - 1; keep(); all(); }; $('rs-type').onchange = e => { S.type = e.target.value; keep(); all(); }; $('rs-ink').onchange = e => { S.ink = e.target.checked; keep(); all(); };
    choose('[data-fit]', 'fit', f => { S.fit = f; list.forEach(i => { i.x = i.y = 0; }); keep(); all(); });
    $('rs-zoom').oninput = e => { if (cur()) { cur().z = e.target.value / 100; quick(); soon(); } };
    $('rs-rot').onclick = () => { const it = cur(), s = it.src, c = mk(s.height, s.width), g = cx2(c); g.translate(s.height, 0); g.rotate(Math.PI / 2); g.drawImage(s, 0, 0); it.src = c; it.inkKey = undefined; it.x = it.y = 0; all(); };
    $('rs-del').onclick = () => { list.splice(sel, 1); sel = Math.max(0, sel - 1); all(); };
    act('rs-save', async () => { const r = await make(cur()); save(r.b, fileName(cur())); });
    act('rs-all', async () => { const o = []; for (const it of list) o.push({ blob: (await make(it)).b, name: fileName(it) }); await saveMany(o, 'Resized.zip'); });
    all();
  }
  return { init, add, redraw: all, take(c, name) { put(c, name); all(); } };
})();
