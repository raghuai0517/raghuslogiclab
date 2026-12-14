// Coloured map-style rendering of a converted FMB sheet, as an SVG string.
// Used for the on-screen preview, the row thumbnails and the 4K PNG export.

const FIELD = ['#a9cf6e', '#d6e08c', '#8fc160', '#e5d47e', '#bcdb8f', '#d9c46c', '#9fcb7f', '#e8dea0', '#b5c86a', '#cfe3a6'];
const C = {
  paper: '#ebe6cf', paper2: '#e2dcc0', outside: '#d9d5bc', boundary: '#5a2f12', boundaryHi: '#c98a4b', sub: '#4b3a26',
  chain: '#d6127e', waterA: '#5cb3e0', waterB: '#2a73ad', waterLine: '#1f6ea8', stream: '#2f86c8', streamCore: '#9bd6f7',
  bldg: '#8b8178', bldgEdge: '#4d463f', red: '#c8102e', black: '#1d1d1b', blue: '#1d5fa8', halo: '#ffffff',
};
const r1 = (v) => Math.round(v * 10) / 10;
const pathOf = (pts, close) => 'M' + pts.map(p => r1(p[0]) + ' ' + r1(p[1])).join('L') + (close ? 'Z' : '');
const isClosed = (p) => p.length >= 4 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 0.5;
const polyArea = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], w = p[(i + 1) % p.length]; a += q[0] * w[1] - w[0] * q[1]; } return a / 2; };
function centroid(p) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < p.length; i++) { const q = p[i], w = p[(i + 1) % p.length], f = q[0] * w[1] - w[0] * q[1]; a += f; cx += (q[0] + w[0]) * f; cy += (q[1] + w[1]) * f; }
  return a ? [cx / (3 * a), cy / (3 * a)] : p[0];
}
function inside(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

export function sketchBox(r, withLabels = true) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const s of r.preview) {
    if (s.l === 'BOUNDARY' || s.l === 'CHAIN_LINE') for (const [x, y] of s.p) add(x, y);
  }
  if (x0 > x1) { x0 = 0; y0 = 0; x1 = r.page[0]; y1 = r.page[1]; }
  if (withLabels) {
    // labels that sit near the sketch (neighbour numbers, village names), not the far-off header
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) * 0.9 + 40, ry = (y1 - y0) * 0.9 + 40;
    for (const s of r.preview) if (s.multi && s.l.startsWith('LABELS')) for (const ring of s.p) for (const [x, y] of ring)
      if (Math.abs(x - cx) < rx && Math.abs(y - cy) < ry) add(x, y);
  }
  const pad = Math.max(x1 - x0, y1 - y0) * 0.07;
  return [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad];
}

function niceLength(target) {
  const steps = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];
  return steps.reduce((b, s) => Math.abs(s - target) < Math.abs(b - target) ? s : b, steps[0]);
}

// opts: {thumb, id, box:[x,y,w,h], width, height, title}
export function renderMap(r, opts = {}) {
  const id = opts.id || 'm';
  const L = opts.thumb ? { box: sketchBox(r, false), band: null } : layout(r, opts.export ? 'export' : 'screen');
  const box = L.box;
  const [bx, by, bw, bh] = box;
  const u = opts.export ? bh / 340 : Math.max(bw, bh) / 600; // one "pixel" at a 600 px wide view
  const P = (l) => r.preview.filter(s => s.l === l);
  const outline = (r.outline || []).filter(o => o.length >= 3);
  const inParcel = (pt) => outline.some(o => inside(pt, o));

  // ---- fields: faces inside the boundary, coloured so neighbours differ ----
  const faces = (r.fields || []).filter(f => f.length >= 3 && Math.abs(polyArea(f)) > 4);
  const ek = (a, b) => { const A = r1(a[0]) + ',' + r1(a[1]), B = r1(b[0]) + ',' + r1(b[1]); return A < B ? A + '|' + B : B + '|' + A; };
  const edgeOwners = new Map();
  faces.forEach((f, i) => { for (let k = 0; k < f.length; k++) { const key = ek(f[k], f[(k + 1) % f.length]); if (!edgeOwners.has(key)) edgeOwners.set(key, []); edgeOwners.get(key).push(i); } });
  const nbr = faces.map(() => new Set());
  for (const own of edgeOwners.values()) for (const a of own) for (const b of own) if (a !== b) nbr[a].add(b);
  const colour = [];
  const order = faces.map((f, i) => i).sort((a, b) => Math.abs(polyArea(faces[b])) - Math.abs(polyArea(faces[a])));
  for (const i of order) {
    const used = new Set([...nbr[i]].map(j => colour[j]).filter(v => v !== undefined));
    let c = (i * 3) % FIELD.length; for (let t = 0; t < FIELD.length && used.has(c); t++) c = (c + 1) % FIELD.length;
    colour[i] = c;
  }

  let defs = '', body = '';
  if (!opts.thumb) {
    defs += `<filter id="${id}-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${(0.9 / u).toFixed(4)}" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.3  0 0 0 0 0.2  0 0 0 0.16 0"/></filter>`;
    defs += `<filter id="${id}-shadow" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="${r1(1.6 * u)}" dy="${r1(2.2 * u)}" stdDeviation="${r1(2.2 * u)}" flood-color="#2b1a08" flood-opacity=".45"/></filter>`;
    defs += `<linearGradient id="${id}-water" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.waterA}"/><stop offset="1" stop-color="${C.waterB}"/></linearGradient>`;
    defs += `<pattern id="${id}-ripple" width="${r1(14 * u)}" height="${r1(7 * u)}" patternUnits="userSpaceOnUse"><path d="M0 ${r1(3.5 * u)} q${r1(3.5 * u)} ${r1(-2.4 * u)} ${r1(7 * u)} 0 t${r1(7 * u)} 0" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="${r1(0.8 * u)}"/></pattern>`;
    for (const a of [0, 35, 90, 135]) defs += `<pattern id="${id}-f${a}" width="${r1(5 * u)}" height="${r1(5 * u)}" patternUnits="userSpaceOnUse" patternTransform="rotate(${a})"><rect width="${r1(5 * u)}" height="${r1(5 * u)}" fill="none"/><line x1="0" y1="0" x2="0" y2="${r1(5 * u)}" stroke="#3d4a14" stroke-opacity=".16" stroke-width="${r1(1.4 * u)}"/></pattern>`;
    defs += `<radialGradient id="${id}-vig" cx=".5" cy=".5" r=".75"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#3b2a10" stop-opacity=".22"/></radialGradient>`;
  }

  // ground
  body += `<rect x="${r1(bx)}" y="${r1(by)}" width="${r1(bw)}" height="${r1(bh)}" fill="${C.paper}"/>`;
  if (!opts.thumb) body += `<rect x="${r1(bx)}" y="${r1(by)}" width="${r1(bw)}" height="${r1(bh)}" filter="url(#${id}-grain)"/>`;

  // parcel base (whole outline), then fields
  for (const o of outline) body += `<path d="${pathOf(o, true)}" fill="${FIELD[0]}"/>`;
  faces.forEach((f, i) => {
    const inP = !outline.length || inParcel(centroid(f));
    const fill = inP ? FIELD[colour[i]] : C.outside;
    body += `<path d="${pathOf(f, true)}" fill="${fill}"/>`;
    if (!opts.thumb && inP) body += `<path d="${pathOf(f, true)}" fill="url(#${id}-f${[0, 35, 90, 135][i % 4]})"/>`;
  });

  // water: closed blue outlines and pattern-hatched areas are ponds; open blue lines are streams
  const ponds = [...P('HATCH_PATTERN').map(s => s.p), ...P('WATER_FEATURE').filter(s => isClosed(s.p)).map(s => s.p)];
  for (const p of ponds) {
    body += `<path d="${pathOf(p, true)}" fill="${opts.thumb ? C.waterA : `url(#${id}-water)`}" stroke="${C.waterLine}" stroke-width="${r1(1.2 * u)}"/>`;
    if (!opts.thumb) body += `<path d="${pathOf(p, true)}" fill="url(#${id}-ripple)"/>`;
  }
  const streams = [...P('WATER_FEATURE').filter(s => !isClosed(s.p)), ...P('WATER_FEATURE_DASHED')];
  for (const s of streams) {
    body += `<path d="${pathOf(s.p)}" fill="none" stroke="${C.stream}" stroke-width="${r1(4.2 * u)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (!opts.thumb) body += `<path d="${pathOf(s.p)}" fill="none" stroke="${C.streamCore}" stroke-width="${r1(1.4 * u)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  // buildings and other grey symbols
  for (const s of P('SYMBOLS')) for (const ring of s.p) {
    if (!opts.thumb) body += `<path d="${pathOf(ring, true)}" transform="translate(${r1(1.6 * u)} ${r1(1.6 * u)})" fill="#000" fill-opacity=".25"/>`;
    body += `<path d="${pathOf(ring, true)}" fill="${C.bldg}" stroke="${C.bldgEdge}" stroke-width="${r1(0.8 * u)}"/>`;
  }

  // sub-division lines
  for (const s of P('SUBDIVISION')) body += `<path d="${pathOf(s.p)}" fill="none" stroke="${C.sub}" stroke-opacity=".85" stroke-width="${r1(1.3 * u)}" stroke-linecap="round"/>`;
  // chain lines
  for (const s of P('CHAIN_LINE')) body += `<path d="${pathOf(s.p)}" fill="none" stroke="${C.chain}" stroke-width="${r1(1.5 * u)}" stroke-dasharray="${r1(8 * u)} ${r1(5 * u)}" stroke-linecap="round"/>`;

  // boundary with shadow and a light inner edge
  const bnd = P('BOUNDARY').map(s => pathOf(s.p)).join('');
  if (bnd) {
    body += `<path d="${bnd}" fill="none" stroke="${C.boundary}" stroke-width="${r1((opts.thumb ? 5 : 3.4) * u)}" stroke-linecap="round" stroke-linejoin="round" ${opts.thumb ? '' : `filter="url(#${id}-shadow)"`}/>`;
    if (!opts.thumb) body += `<path d="${bnd}" fill="none" stroke="${C.boundaryHi}" stroke-width="${r1(1 * u)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  for (const s of P('STATION_MARK')) body += `<path d="${pathOf(s.p)}" fill="none" stroke="${C.black}" stroke-width="${r1(1.2 * u)}"/>`;

  if (!opts.thumb) {
    // survey stations at chain ends
    for (const [x, y] of r.stations || []) body += `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(3.2 * u)}" fill="#fff" stroke="${C.red}" stroke-width="${r1(1.6 * u)}"/>`;
    // labels from the sketch, with a white halo
    const lab = { LABELS_RED: C.red, LABELS_BLACK: C.black, LABELS_BLUE: C.blue };
    for (const l of Object.keys(lab)) {
      const d = P(l).map(s => s.p.map(ring => pathOf(ring, true)).join('')).join('');
      if (d) body += `<path d="${d}" fill="${lab[l]}" stroke="${C.halo}" stroke-width="${r1(1.5 * u)}" stroke-linejoin="round" paint-order="stroke"/>`;
    }
    // vignette
    body += `<rect x="${r1(bx)}" y="${r1(by)}" width="${r1(bw)}" height="${r1(bh)}" fill="url(#${id}-vig)"/>`;

    const [Bx, By, Bw, Bh] = L.band;
    const esc = (t) => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const north = (nx, ny, na) => `<g stroke="${C.black}" stroke-width="${r1(1 * u)}" stroke-linejoin="round"><circle cx="${r1(nx)}" cy="${r1(ny + na * .55)}" r="${r1(na * .62)}" fill="#fff" fill-opacity=".9"/>`
      + `<path d="M${r1(nx)} ${r1(ny)}L${r1(nx - na * .3)} ${r1(ny + na)}L${r1(nx)} ${r1(ny + na * .75)}Z" fill="#fff"/><path d="M${r1(nx)} ${r1(ny)}L${r1(nx + na * .3)} ${r1(ny + na)}L${r1(nx)} ${r1(ny + na * .75)}Z" fill="${C.black}"/></g>`
      + `<text x="${r1(nx)}" y="${r1(ny - 5 * u)}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${r1(na * .5)}" fill="${C.black}" stroke="#fff" stroke-width="${r1(2.5 * u)}" paint-order="stroke">N</text>`;
    const scalebar = (sx, sy, maxW) => {
      if (!r.mPerPt) return '';
      const Lm = niceLength(maxW * 0.8 * r.mPerPt), Lp = Lm / r.mPerPt, hh = 5 * u;
      let out = `<rect x="${r1(sx - 10 * u)}" y="${r1(sy - 22 * u)}" width="${r1(Lp + 40 * u)}" height="${r1(38 * u)}" rx="${r1(4 * u)}" fill="#fff" fill-opacity=".85"/>`;
      for (let k = 0; k < 4; k++) out += `<rect x="${r1(sx + k * Lp / 4)}" y="${r1(sy)}" width="${r1(Lp / 4)}" height="${r1(hh)}" fill="${k % 2 ? '#fff' : C.black}" stroke="${C.black}" stroke-width="${r1(0.8 * u)}"/>`;
      const t = (x, s2) => `<text x="${r1(x)}" y="${r1(sy - 6 * u)}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="${r1(10 * u)}" fill="${C.black}">${s2}</text>`;
      return out + t(sx, '0') + t(sx + Lp / 2, String(Lm / 2)) + t(sx + Lp, `${Lm} m`);
    };
    if (!opts.export) {
      body += scalebar(Bx + 22 * u, By + Bh * 0.62, Math.min(Bw * 0.4, 260 * u));
      body += north(Bx + Bw - 34 * u, By + Bh * 0.18, Math.min(30 * u, Bh * 0.6));
    } else {
      const m = 0.08 * Bw, innerW = Bw - 2 * m;
      body += north(Bx + Bw / 2, By + 26 * u, 34 * u);
      const lines = (opts.title || []).filter(Boolean);
      const longest = Math.max(1, ...lines.map((t, i) => t.length * (i ? 0.5 : 0.58)));
      const fs = Math.min(13 * u, (innerW - 24 * u) / longest), lh = fs * 1.4;
      const py = By + 82 * u, ph = lines.length * lh + 22 * u;
      body += `<rect x="${r1(Bx + m)}" y="${r1(py)}" width="${r1(innerW)}" height="${r1(ph)}" rx="${r1(6 * u)}" fill="#fff" fill-opacity=".9" stroke="${C.boundary}" stroke-width="${r1(1.2 * u)}"/>`;
      lines.forEach((t, i) => { body += `<text x="${r1(Bx + m + 12 * u)}" y="${r1(py + 12 * u + (i + 0.8) * lh)}" font-family="Arial, Helvetica, sans-serif" font-size="${r1(i ? fs * 0.86 : fs)}" font-weight="${i ? 400 : 700}" fill="${C.black}">${esc(t)}</text>`; });
      body += scalebar(Bx + m + 10 * u, py + ph + 40 * u, innerW - 40 * u);
      // key
      const key = [['Sub-division fields', FIELD[1], 'rect'], ['Water / pond', C.waterA, 'rect'], ['Stream / channel', C.stream, 'line'], ['Building', C.bldg, 'rect'], ['Chain line (survey)', C.chain, 'dash'], ['Boundary', C.boundary, 'line']];
      const ky = py + ph + 76 * u, kh = 14 * u;
      key.forEach(([label, col, kind], i) => {
        const y = ky + i * kh, x = Bx + m + 10 * u;
        if (kind === 'rect') body += `<rect x="${r1(x)}" y="${r1(y - 8 * u)}" width="${r1(18 * u)}" height="${r1(9 * u)}" rx="${r1(2 * u)}" fill="${col}" stroke="${C.sub}" stroke-width="${r1(0.6 * u)}"/>`;
        else body += `<line x1="${r1(x)}" y1="${r1(y - 3 * u)}" x2="${r1(x + 18 * u)}" y2="${r1(y - 3 * u)}" stroke="${col}" stroke-width="${r1(kind === 'line' ? 4 * u : 2 * u)}" ${kind === 'dash' ? `stroke-dasharray="${r1(5 * u)} ${r1(3 * u)}"` : ''}/>`;
        body += `<text x="${r1(x + 26 * u)}" y="${r1(y)}" font-family="Arial, Helvetica, sans-serif" font-size="${r1(9.5 * u)}" fill="${C.black}">${esc(label)}</text>`;
      });
    }
  }
  const size = opts.width ? ` width="${opts.width}" height="${opts.height}"` : '';
  return { vb: box, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.map(r1).join(' ')}"${size} preserveAspectRatio="xMidYMid meet"><defs>${defs}</defs>${body}</svg>` };
}

// Where the sketch, and the strip or side panel for decorations, go.
export function layout(r, mode) {
  const SB = sketchBox(r, true);
  const [x, y, w, h] = SB;
  if (mode === 'export') {
    const B = Math.max(h * 0.62, w * 0.42);
    let W = w + B, H = h;
    if (W / H < 16 / 9) W = H * 16 / 9; else H = W * 9 / 16;
    const box = [x - (W - B - w) / 2, y - (H - h) / 2, W, H];
    return { box, band: [box[0] + W - B, box[1], B, H] };
  }
  const strip = Math.max(w, h) * 0.13;
  return { box: [x, y, w, h + strip], band: [x, y + h, w, strip] };
}
