// FMB (Bhunaksha Field Measurement Book) PDF -> DXF converter, metres at 1:1.
// Works in the browser and in Node. Needs MuPDF.js passed in, plus the DXF template text.

const LINK_M = 0.201168; // 1 link = 0.66 ft

const LAYER_NAMES = ['BOUNDARY', 'SUBDIVISION', 'DETAIL_LINES', 'STATION_MARK', 'CHAIN_LINE', 'CHAIN_DOTS',
  'WATER_FEATURE', 'WATER_FEATURE_DASHED', 'HATCH_LINES', 'HATCH_PATTERN', 'SYMBOLS', 'LABELS_BLACK', 'LABELS_RED',
  'LABELS_BLUE', 'SHEET_BORDER', 'FMB_TABLE', 'TITLE_TEXT', 'NORTH_ARROW', 'OTHER', 'BOUNDARY_AREA'];

const BLUE_C = [0, 0, 0.93], BLUE = [0, 0, 1], BLACK = [0, 0, 0], RED = [1, 0, 0], WHITE = [1, 1, 1];
const close = (a, b, tol = 0.06) => a && b && a.every((v, i) => Math.abs(v - b[i]) <= tol);
const median = (arr) => { const s = [...arr].sort((a, b) => a - b); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const TEL = /[ఀ-౿]/;

function toRGB(cs, color) {
  const n = cs ? cs.getNumberOfComponents() : color.length;
  if (n === 1) return [color[0], color[0], color[0]];
  if (n === 4) { const [c, m, y, k] = color; return [(1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k)]; }
  return [color[0], color[1], color[2]];
}

function walkPath(path, ctm) {
  const [a, b, c, d, e, f] = ctm;
  const T = (x, y) => [a * x + c * y + e, b * x + d * y + f];
  const subs = []; let cur = null, start = null, last = null;
  path.walk({
    moveTo(x, y) { if (cur && cur.length) subs.push(cur); last = T(x, y); start = last; cur = [last]; },
    lineTo(x, y) { last = T(x, y); cur.push(last); },
    curveTo(x1, y1, x2, y2, x3, y3) {
      const p0 = last, p1 = T(x1, y1), p2 = T(x2, y2), p3 = T(x3, y3);
      for (let i = 1; i <= 8; i++) {
        const t = i / 8, A = (1 - t) ** 3, B = 3 * t * (1 - t) ** 2, C = 3 * t * t * (1 - t), D = t ** 3;
        cur.push([A * p0[0] + B * p1[0] + C * p2[0] + D * p3[0], A * p0[1] + B * p1[1] + C * p2[1] + D * p3[1]]);
      }
      last = p3;
    },
    closePath() { if (cur && start && dist(cur[cur.length - 1], start) > 1e-9) cur.push(start); last = start; }
  });
  if (cur && cur.length) subs.push(cur);
  return subs;
}

const det = (m) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

// ---------------- polygon area from boundary segments (planar graph, outer faces) ----------------
function boundaryOutline(segs) {
  // node lines at intersections
  const pts = [];
  const S = segs.map(([p, q]) => ({ p, q, ts: [0, 1] }));
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
    const A = S[i], B = S[j];
    const r = [A.q[0] - A.p[0], A.q[1] - A.p[1]], s = [B.q[0] - B.p[0], B.q[1] - B.p[1]];
    const den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-12) continue;
    const qp = [B.p[0] - A.p[0], B.p[1] - A.p[1]];
    const t = (qp[0] * s[1] - qp[1] * s[0]) / den, u = (qp[0] * r[1] - qp[1] * r[0]) / den;
    const eps = 1e-7;
    if (t > -eps && t < 1 + eps && u > -eps && u < 1 + eps) { A.ts.push(Math.min(1, Math.max(0, t))); B.ts.push(Math.min(1, Math.max(0, u))); }
  }
  const key = (p) => Math.round(p[0] * 1000) + ',' + Math.round(p[1] * 1000);
  const nodes = new Map(); const adj = new Map();
  const node = (p) => { const k = key(p); if (!nodes.has(k)) { nodes.set(k, p); adj.set(k, new Set()); } return k; };
  for (const A of S) {
    const ts = [...new Set(A.ts.map(t => Math.round(t * 1e9) / 1e9))].sort((x, y) => x - y);
    for (let k = 0; k + 1 < ts.length; k++) {
      const p = [A.p[0] + (A.q[0] - A.p[0]) * ts[k], A.p[1] + (A.q[1] - A.p[1]) * ts[k]];
      const q = [A.p[0] + (A.q[0] - A.p[0]) * ts[k + 1], A.p[1] + (A.q[1] - A.p[1]) * ts[k + 1]];
      const a = node(p), b = node(q);
      if (a !== b) { adj.get(a).add(b); adj.get(b).add(a); }
    }
  }
  // prune dangling edges
  let changed = true;
  while (changed) {
    changed = false;
    for (const [k, nb] of adj) if (nb.size === 1) { const o = [...nb][0]; adj.get(o).delete(k); nb.clear(); changed = true; }
  }
  for (const [k, nb] of [...adj]) if (nb.size === 0) adj.delete(k);
  if (!adj.size) return { area: null, rings: [] };
  // trace faces with half-edges: next edge = most clockwise turn
  const ang = (a, b) => { const P = nodes.get(a), Q = nodes.get(b); return Math.atan2(Q[1] - P[1], Q[0] - P[0]); };
  const sorted = new Map();
  for (const [k, nb] of adj) sorted.set(k, [...nb].sort((x, y) => ang(k, x) - ang(k, y)));
  const used = new Set(); const faces = [];
  for (const [a, nb] of adj) for (const b of nb) {
    if (used.has(a + '>' + b)) continue;
    const ring = []; let u = a, v = b, guard = 0;
    while (!used.has(u + '>' + v) && guard++ < 100000) {
      used.add(u + '>' + v); ring.push(nodes.get(u));
      const lst = sorted.get(v); const i = lst.indexOf(u);
      const w = lst[(i - 1 + lst.length) % lst.length];
      u = v; v = w;
    }
    let A2 = 0; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; A2 += p[0] * q[1] - q[0] * p[1]; }
    faces.push({ ring, area: A2 / 2 });
  }
  // with y-up coordinates, bounded faces are CCW (positive) in this traversal; outer faces negative
  const outer = faces.filter(f => f.area < 0);
  const inner = faces.filter(f => f.area > 0);
  const area = inner.reduce((s, f) => s + f.area, 0);
  return { area, rings: outer.map(f => f.ring), faces: inner.map(f => f.ring) };
}

// ---------------- DXF writer ----------------
class DXF {
  constructor(template) {
    this.t = template;
    const m = template.match(/\$HANDSEED\r?\n\s*5\r?\n(\w+)/);
    this.h = parseInt(m[1], 16) + 16;
    this.out = [];
  }
  hd() { return (this.h++).toString(16).toUpperCase(); }
  g(code, val) { this.out.push(String(code).padStart(3, ' '), String(val)); }
  n(v) { return Number.isFinite(v) ? (Math.round(v * 1e6) / 1e6).toString() : '0'; }
  head(type, layer, extra) {
    this.g(0, type); this.g(5, this.hd()); this.g(330, '17'); this.g(100, 'AcDbEntity'); this.g(8, layer);
    if (extra) extra();
  }
  line(p, q, layer, opts = {}) {
    this.head('LINE', layer, () => { if (opts.lt) this.g(6, opts.lt); if (opts.lts) this.g(48, this.n(opts.lts)); });
    this.g(100, 'AcDbLine'); this.g(10, this.n(p[0])); this.g(20, this.n(p[1])); this.g(30, '0.0');
    this.g(11, this.n(q[0])); this.g(21, this.n(q[1])); this.g(31, '0.0');
  }
  lwpoly(pts, closed, layer, opts = {}) {
    this.head('LWPOLYLINE', layer, () => { if (opts.lt) this.g(6, opts.lt); if (opts.lts) this.g(48, this.n(opts.lts)); });
    this.g(100, 'AcDbPolyline'); this.g(90, pts.length); this.g(70, closed ? 1 : 0);
    for (const p of pts) { this.g(10, this.n(p[0])); this.g(20, this.n(p[1])); }
  }
  hatch(rings, layer, pattern) {
    this.head('HATCH', layer, () => { if (pattern) this.g(62, pattern.color || 5); });
    this.g(100, 'AcDbHatch'); this.g(10, '0.0'); this.g(20, '0.0'); this.g(30, '0.0');
    this.g(210, '0.0'); this.g(220, '0.0'); this.g(230, '1.0');
    this.g(2, pattern ? pattern.name : 'SOLID'); this.g(70, pattern ? 0 : 1); this.g(71, 0);
    this.g(91, rings.length);
    for (const r of rings) {
      this.g(92, 3); this.g(72, 0); this.g(73, 1); this.g(93, r.length);
      for (const p of r) { this.g(10, this.n(p[0])); this.g(20, this.n(p[1])); }
      this.g(97, 0);
    }
    this.g(75, 1); this.g(76, 1);
    if (pattern) {
      const s = pattern.scale;
      this.g(52, '0.0'); this.g(41, this.n(s)); this.g(77, 0); this.g(78, 1);
      if (pattern.name === 'ANSI31') {
        this.g(53, '45.0'); this.g(43, '0.0'); this.g(44, '0.0'); this.g(45, this.n(-2.2450640303 * s)); this.g(46, this.n(2.2450640303 * s)); this.g(79, 0);
      } else {
        this.g(53, '0.0'); this.g(43, '0.0'); this.g(44, '0.0'); this.g(45, this.n(3.175 * s)); this.g(46, this.n(3.175 * s)); this.g(79, 2);
        this.g(49, this.n(3.175 * s)); this.g(49, this.n(-3.175 * s));
      }
    }
    this.g(98, 0);
  }
  text(s, p, h, rot, layer, center) {
    this.head('TEXT', layer);
    this.g(100, 'AcDbText'); this.g(10, this.n(p[0])); this.g(20, this.n(p[1])); this.g(30, '0.0');
    this.g(40, this.n(h)); this.g(1, s.replace(/[\r\n]/g, ' '));
    if (rot) this.g(50, this.n(rot));
    this.g(7, 'ARIAL');
    if (center) this.g(72, 1);
    this.g(11, this.n(p[0])); this.g(21, this.n(p[1])); this.g(31, '0.0');
    this.g(100, 'AcDbText');
    if (center) this.g(73, 2);
  }
  solid(a, b, c, layer) {
    this.head('SOLID', layer); this.g(100, 'AcDbTrace');
    for (const [i, p] of [[0, a], [1, b], [2, c], [3, c]]) { this.g(10 + i, this.n(p[0])); this.g(20 + i, this.n(p[1])); this.g(30 + i, '0.0'); }
  }
  build(view) {
    let t = this.t;
    const ents = this.out.join('\n');
    t = t.replace(/(\n\s*2\r?\nENTITIES\r?\n)/, `$1${ents}\n`);
    t = t.replace(/(\$HANDSEED\r?\n\s*5\r?\n)\w+/, `$1${this.h.toString(16).toUpperCase()}`);
    t = t.replace('888888.0', this.n(view.cx)).replace('999999.0', this.n(view.cy)).replace('777777.0', this.n(view.h));
    return t;
  }
}

// ---------------- Telugu header translation ----------------
function translateHeader(lines) {
  const header = {}; const out = []; const untranslated = [];
  for (const L of lines) {
    const raw = L.text; const tt = raw.trim();
    if (!tt) continue;
    if (TEL.test(raw)) {
      let nw = null;
      if (/^[ా-ౖ]/.test(tt)) nw = null; // dangling vowel-sign fragment of a split word
      else if (tt.startsWith('జి')) nw = 'District :';
      else if (tt.startsWith('ల్లా') || tt.startsWith('ం.') || tt.startsWith('టారు')) nw = null;
      else if (tt.startsWith('మండలం')) nw = 'Mandal :';
      else if (tt.startsWith('గ్రామం')) nw = 'Village :';
      else if (tt.startsWith('సర్వే')) nw = 'Sy.No.';
      else if (tt.startsWith('విస్తీర్ణం')) nw = 'Extent :';
      else if (tt.startsWith('స్కేలు')) nw = 'Scale :';
      else if (tt.startsWith('నెల్లూరు')) { nw = 'Nellore'; header.district = nw; }
      else if (tt === 'తడ') { nw = 'Tada'; header.mandal = nw; }
      else if (tt.startsWith('కొండ')) { nw = 'Konduru (004)'; header.village = nw; }
      else if (tt.startsWith('పులివేండ్ర') || tt.startsWith('పులివెం')) { nw = 'Pulivendra (003)'; header.village = nw; }
      else if (tt.startsWith('ఎకరాల')) {
        const n = tt.match(/\d+/g) || []; if (n.length >= 2) { nw = `Acres ${n[0]}  Cents ${n[1]}`; header.acres = +n[0] + n[1] / 100; }
      } else if (tt.startsWith('హేక్') || tt.startsWith('హెక్')) {
        const all = (tt.match(/[\d.]+/g) || []).length >= 2 ? tt : (lines.find(x => x.text.trim().startsWith('టారు')) || {}).text || '';
        const n = all.match(/[\d.]+/g) || [];
        if (n.length >= 2) { nw = `Hectare ${n[0]}  Ares ${n[1]}`; header.ha = +n[0] + n[1] / 100; }
      } else untranslated.push(tt);
      if (!nw) continue;
      out.push({ ...L, text: nw });
    } else {
      let t = tt.split(/\s+/);
      if (t.length >= 2 && t[t.length - 1] === t[t.length - 2]) t = t.slice(0, -1);
      t = t.join(' ');
      if (t === '(004)' || t === '(003)') continue;
      out.push({ ...L, text: t });
    }
  }
  if (header.ha === undefined) for (const L of lines) {
    const m = L.text.trim().match(/^(\d+)\s+(\d+\.\d+)(?:\s+\d+\.\d+)?$/);
    if (m) { header.ha = +m[1] + m[2] / 100; break; }
  }
  return { header, out, untranslated };
}

// ---------------- main ----------------
export function convertFmb(mupdf, pdfBytes, template, opts = {}) {
  const doc = mupdf.Document.openDocument(pdfBytes, 'application/pdf');
  const page = doc.loadPage(0);
  const [bx0, by0, bx1, by1] = page.getBounds();
  const W = bx1 - bx0, H = by1 - by0;

  const strokes = [], fills = [], images = [], patterns = [];
  let lastClip = null, tileDepth = 0, curTile = null;
  const dev = new mupdf.Device({
    fillPath(path, evenOdd, ctm, cs, color, alpha) {
      if (tileDepth) return;
      if (!alpha) return;
      fills.push({ color: toRGB(cs, color), subs: walkPath(path, ctm) });
    },
    strokePath(path, st, ctm, cs, color, alpha) {
      if (tileDepth) return;
      if (!alpha) return;
      const sc = det(ctm); const dashes = st.getDashes();
      const dashed = !!(dashes && dashes.length && dashes.some(v => v > 0));
      strokes.push({ color: toRGB(cs, color), width: st.getLineWidth() * sc, dashed, dashLen: dashed ? dashes[0] * sc : 0, subs: walkPath(path, ctm) });
    },
    clipPath(path, evenOdd, ctm) { if (!tileDepth) lastClip = walkPath(path, ctm); },
    beginTile(area, view, xstep, ystep, ctm, id) {
      tileDepth++;
      if (tileDepth === 1) { curTile = { rings: lastClip, image: null, imgCtm: null }; patterns.push(curTile); }
      return 0;
    },
    endTile() { tileDepth = Math.max(0, tileDepth - 1); },
    fillImage(image, ctm, alpha) {
      if (tileDepth) { if (curTile && !curTile.image) { curTile.image = image; curTile.imgCtm = ctm; } return; }
      images.push({ w: image.getWidth(), h: image.getHeight(), ctm });
    },
  });
  page.run(dev, mupdf.Matrix.identity);

  // text lines
  const sjson = JSON.parse(page.toStructuredText('preserve-whitespace').asJSON());
  const lines = [];
  for (const b of sjson.blocks || []) for (const l of b.lines || []) {
    const bb = l.bbox; lines.push({ text: l.text || '', x0: bb.x, y0: bb.y, x1: bb.x + bb.w, y1: bb.y + bb.h, ox: l.x, oy: l.y, size: (l.font && l.font.size) || 10, dir: l.dir || [1, 0] });
  }
  const allText = lines.map(l => l.text).join(' ');

  // ---- scale ----
  const chains = strokes.filter(s => close(s.color, BLUE_C) && s.dashed);
  const cw = chains.length ? median(chains.map(s => s.width)) : null;
  const clen = [];
  for (const s of chains) for (const sp of s.subs) for (let i = 0; i + 1 < sp.length; i++) clen.push(dist(sp[i], sp[i + 1]));
  let tlen = [...new Set(lines.map(l => (l.text.trim().match(/^\((\d+)\)$/) || [])[1]).filter(Boolean).map(Number).filter(v => v >= 20))].sort((a, b) => a - b);
  let tableUsed = tlen.length > 0;
  if (!tlen.length && opts.chainLengths && opts.chainLengths.length) tlen = [...opts.chainLengths].sort((a, b) => a - b);

  let best = null;
  for (const L of clen) for (const N of tlen) {
    const r = N / L; const matched = [];
    for (const L2 of clen) {
      let be = 1, bv = 0;
      for (const N2 of tlen) { const e = Math.abs(N2 / L2 - r) / r; if (e < be) { be = e; bv = N2 / L2; } }
      if (be < 0.01) matched.push([be, bv, L2]);
    }
    if (!matched.length) continue;
    const key = [new Set(matched.map(m => Math.round(m[2] * 10))).size, new Set(matched.map(m => Math.round(m[1] * m[2]))).size, Math.round(matched.reduce((s, m) => s + m[1] * m[2], 0)), -matched.reduce((s, m) => s + m[0], 0)];
    let better = !best;
    if (best) for (let i = 0; i < key.length; i++) { if (key[i] > best.key[i]) { better = true; break; } if (key[i] < best.key[i]) break; }
    if (better) best = { hits: matched.length, K: median(matched.map(m => m[1])), key };
  }

  // scale note: "1 Inch = 1 Chain", "1/2 Inch = ...", "1 : 1584", or a bare "2500"/"900" after the Scale label
  let noteK = null, noteSrc = null;
  {
    let lpi = null;
    const m = allText.match(/(1\/\d+|1)\s*[Ii]nch\s*=\s*1\s*[Cc]hain/);
    if (m) lpi = 100 * (m[1].includes('/') ? +m[1].split('/')[1] : 1);
    const m2 = allText.match(/\b1\s*:\s*(\d{3,5})\b/);
    if (!lpi && m2) lpi = +m2[1] / 7.92;
    if (!lpi) {
      const lbl = lines.find(l => l.text.trim().startsWith('స్కేలు'));
      if (lbl) {
        const cand = lines.filter(l => /^\d{3,5}$/.test(l.text.trim()) && Math.abs((l.y0 + l.y1) / 2 - (lbl.y0 + lbl.y1) / 2) < 12 && l.x0 > lbl.x0);
        if (cand.length) lpi = +cand[0].text.trim() / 7.92;
      }
    }
    const bnd = strokes.filter(s => close(s.color, BLACK) && s.width > 1.6).map(s => s.width);
    const fit = cw ? cw / 1.5 : (bnd.length ? Math.max(...bnd) / 2.5 : null);
    if (lpi && fit) { noteK = lpi / 72 / fit; noteSrc = `scale note (${Math.round(lpi * 100) / 100} links per inch)`; }
  }

  let K, scaleSource, weakChains = false;
  if (opts.fixedK) { K = opts.fixedK; scaleSource = 'entered by user'; }
  else if (best && noteK && tableUsed && best.hits < 0.5 * clen.length && Math.abs(best.K - noteK) / noteK > 0.03) {
    K = noteK; scaleSource = noteSrc + `; only ${best.hits}/${clen.length} chain lines matched the table`;
    weakChains = true;
  }
  else if (best) { K = best.K; scaleSource = tableUsed ? `chain lines vs offset table (${best.hits}/${clen.length} agree)` : `chain lines vs entered lengths (${best.hits}/${clen.length} agree)`; }
  else if (noteK) { K = noteK; scaleSource = noteSrc; }
  else {
    return { ok: false, error: 'Could not work out the scale: no offset table and no readable scale note. Enter the chain lengths printed on the sketch, e.g. 1230, 1409.', needsInput: true, chains: clen.length };
  }
  const S = K * LINK_M;
  const T = (p) => [p[0] * S, (H - p[1]) * S];

  // ---- DXF ----
  const dxf = new DXF(template);
  const dashPt = chains.length ? chains[0].dashLen || 34.96 : 34.96;
  const stats = {};
  const bump = (k) => stats[k] = (stats[k] || 0) + 1;
  const boundarySegs = [], subSegs = [];

  const layerForStroke = (s) => {
    const col = s.color, w = s.width, r = w / (cw || 1.311);
    if (close(col, WHITE)) return null;
    if (close(col, BLACK)) {
      if (Math.abs(w - 0.6) < 0.02) return 'FMB_TABLE';
      if (Math.abs(w - 1.0) < 0.02) {
        const xs = s.subs.flat().map(p => p[0]), ys = s.subs.flat().map(p => p[1]);
        const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
        const closedRect = s.subs.some(sp => sp.length >= 4 && dist(sp[0], sp[sp.length - 1]) < 1e-6);
        return closedRect && bw > 300 && bh > 30 ? 'SHEET_BORDER' : 'FMB_TABLE';
      }
      if (r > 1.5) return 'BOUNDARY';
      if (r > 1.2) return 'STATION_MARK';
      if (r > 0.85) return 'SUBDIVISION';
      return 'DETAIL_LINES';
    }
    if (close(col, BLUE_C)) return s.dashed ? 'CHAIN_LINE' : (r < 0.85 ? 'CHAIN_DOTS' : 'CHAIN_LINE');
    if (close(col, BLUE, 0.25)) {
      const tiny = s.subs.every(sp => sp.length === 2 && dist(sp[0], sp[1]) < 2);
      if (tiny) return 'HATCH_LINES';
      return s.dashed ? 'WATER_FEATURE_DASHED' : 'WATER_FEATURE';
    }
    return 'OTHER';
  };

  let borderBottom = null, borderLeft = null;
  const preview = [];
  const PREV = { BOUNDARY: 1, SUBDIVISION: 1, CHAIN_LINE: 1, WATER_FEATURE: 1, WATER_FEATURE_DASHED: 1, SHEET_BORDER: 1, STATION_MARK: 1 };
  for (const s of strokes) {
    const lay = layerForStroke(s);
    if (!lay) continue;
    bump(lay);
    if (PREV[lay]) for (const sp of s.subs) if (sp.length >= 2) preview.push({ l: lay, p: sp.map(q => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]) });
    const o = {};
    if (lay === 'CHAIN_LINE' && s.dashed) { o.lt = 'FMB_CHAIN'; o.lts = dashPt * S; }
    else if (lay === 'WATER_FEATURE_DASHED') { o.lt = 'DASHED'; o.lts = 0.1; }
    if (lay === 'SHEET_BORDER') for (const sp of s.subs) for (const p of sp) { borderBottom = Math.max(borderBottom ?? -1e9, p[1]); borderLeft = Math.min(borderLeft ?? 1e9, p[0]); }
    for (const sp of s.subs) {
      if (sp.length < 2) continue;
      if (lay === 'BOUNDARY') for (let i = 0; i + 1 < sp.length; i++) boundarySegs.push([T(sp[i]), T(sp[i + 1])]);
      if (lay === 'SUBDIVISION') for (let i = 0; i + 1 < sp.length; i++) subSegs.push([T(sp[i]), T(sp[i + 1])]);
      const cad = sp.map(T);
      if (cad.length === 2) dxf.line(cad[0], cad[1], lay, o);
      else { const cl = dist(cad[0], cad[cad.length - 1]) < 1e-6; dxf.lwpoly(cl ? cad.slice(0, -1) : cad, cl, lay, o); }
    }
  }
  for (const f of fills) {
    const c = f.color;
    if (close(c, WHITE)) continue;
    let lay;
    if (close(c, RED, 0.2)) lay = 'LABELS_RED';
    else if (c[2] > 0.7 && c[0] < 0.4) lay = 'LABELS_BLUE';
    else if (close(c, BLACK)) lay = 'LABELS_BLACK';
    else lay = 'SYMBOLS';
    const rings = f.subs.filter(r => r.length >= 3).map(r => { const cad = r.map(T); return dist(cad[0], cad[cad.length - 1]) < 1e-9 ? cad.slice(0, -1) : cad; }).filter(r => r.length >= 3);
    if (!rings.length) continue;
    bump(lay); dxf.hatch(rings, lay, null);
    if (lay !== 'SYMBOLS' || rings.length < 40) preview.push({ l: lay, p: f.subs.filter(r => r.length >= 3).map(r => r.map(q => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10])), multi: true });
  }

  // tiling-pattern hatches
  let hatchCount = 0;
  for (const p of patterns) {
    if (!p.rings || !p.rings.length) continue;
    let kind = 'diag', periodPx = 8, pxDev = 1;
    if (p.image) {
      try {
        const pix = p.image.toPixmap();
        const w = pix.getWidth(), h = pix.getHeight(), n = pix.getNumberOfComponents() + (pix.getAlpha() ? 1 : 0), stride = pix.getStride();
        const px = pix.getPixels();
        const blue = (x, y) => { const o = y * stride + x * n; return px[o + 2] > 150 && px[o] < 120; };
        const rowsN = Math.min(h, 200), colsN = Math.min(w, 200);
        const rows = []; for (let y = 0; y < rowsN; y++) { let any = false; for (let x = 0; x < colsN; x++) if (blue(x, y)) { any = true; break; } rows.push(any); }
        if (rows.filter(Boolean).length < 0.6 * rows.length) {
          kind = 'dash';
          const ys = rows.map((r, y) => r && (y === 0 || !rows[y - 1]) ? y : -1).filter(y => y >= 0);
          periodPx = ys.length > 2 ? median(ys.slice(1).map((y, i) => y - ys[i])) : 8;
        } else {
          const yy = Math.floor(h / 2); const row = []; for (let x = 0; x < Math.min(w, 300); x++) row.push(blue(x, yy));
          const xs = row.map((r, x) => r && (x === 0 || !row[x - 1]) ? x : -1).filter(x => x >= 0);
          periodPx = (xs.length > 2 ? median(xs.slice(1).map((x, i) => x - xs[i])) : 8) / Math.SQRT2;
        }
        pxDev = Math.sqrt(Math.abs(p.imgCtm[0] * p.imgCtm[3] - p.imgCtm[1] * p.imgCtm[2]) / (w * h));
      } catch (e) { /* keep defaults */ }
    }
    const spacing = periodPx * pxDev * S;
    const rings = p.rings.filter(r => r.length >= 3).map(r => { const cad = r.map(T); return dist(cad[0], cad[cad.length - 1]) < 1e-9 ? cad.slice(0, -1) : cad; });
    if (!rings.length) continue;
    dxf.hatch(rings, 'HATCH_PATTERN', { name: kind === 'dash' ? 'DASH' : 'ANSI31', scale: spacing / 3.175, color: 5 });
    for (const r of p.rings) if (r.length >= 3) preview.push({ l: 'HATCH_PATTERN', p: r.map(q => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]) });
    hatchCount++;
  }
  stats.HATCH_PATTERN = hatchCount;

  // text
  const { header, out: tlines, untranslated } = translateHeader(lines);
  for (const l of tlines) {
    const ang = Math.atan2(-(l.dir[1] || 0), l.dir[0] || 1) * 180 / Math.PI;
    const h = l.size * 0.72 * S;
    if (l.y0 > 160 && l.size <= 7) dxf.text(l.text, T([(l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2]), h, ang, 'FMB_TABLE', true);
    else dxf.text(l.text, T([l.ox, l.oy]), h, ang, 'TITLE_TEXT', false);
  }

  // north arrow (the large embedded image)
  let north = null;
  for (const im of images) {
    if (im.w < 500) continue;
    const c = im.ctm; const xs = [c[4], c[4] + c[0], c[4] + c[2], c[4] + c[0] + c[2]], ys = [c[5], c[5] + c[1], c[5] + c[3], c[5] + c[1] + c[3]];
    const x0 = Math.min(...xs), x1 = Math.max(...xs), top = Math.min(...ys), bot = Math.max(...ys);
    if (x1 - x0 > 150 || bot - top > 150) continue;
    const cx = (x0 + x1) / 2, hg = bot - top;
    north = { cx, top, bot };
    const tip = T([cx, top]), bl = T([cx - hg * .28, top + hg * .62]), br = T([cx + hg * .28, top + hg * .62]), mid = T([cx, top + hg * .47]);
    dxf.lwpoly([tip, bl, mid, br], true, 'NORTH_ARROW'); dxf.solid(tip, mid, br, 'NORTH_ARROW');
    dxf.text('N', T([cx, bot - hg * .1]), hg * .25 * S, 0, 'NORTH_ARROW', true);
  }

  // area check
  const { area, rings: outerRings } = boundaryOutline(boundarySegs);
  // faces formed by boundary + sub-division lines, for the coloured preview (page coordinates)
  const back = (p) => [Math.round(p[0] / S * 10) / 10, Math.round((H - p[1] / S) * 10) / 10];
  let fields = [];
  try {
    const fr = boundaryOutline([...boundarySegs, ...subSegs]);
    fields = (fr.faces || []).map(r => r.map(back));
  } catch (e) { fields = []; }
  const outline = outerRings.map(r => r.map(back));
  const stations = [];
  for (const c of chains) for (const sp of c.subs) for (const q of [sp[0], sp[sp.length - 1]]) if (!stations.some(t => dist(t, q) < 2)) stations.push([Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]);
  for (const r of outerRings) dxf.lwpoly(r, true, 'BOUNDARY_AREA');
  const expected = header.ha ? header.ha * 10000 : (header.acres ? header.acres * 4046.8564 : null);
  const diffPct = area && expected ? 100 * (area - expected) / expected : null;

  const note = 'CAD drawing units: metres (1:1). Measurements on sketch are in links (1 link = 0.66 ft = 0.201168 m).' + (area ? `  Boundary area measured in CAD: ${area.toLocaleString('en-IN', { maximumFractionDigits: 1 })} sq.m (${(area / 10000).toFixed(4)} ha).` : '');
  dxf.text(note, T([(borderLeft ?? 40) + 7, (borderBottom ?? H - 40) + 30]), 7 * 0.72 * S, 0, 'TITLE_TEXT', false);

  // survey number: digits right of the "Sy.No." label, else from file name
  let survey = null;
  const lab = lines.find(l => l.text.trim().startsWith('సర్వే'));
  if (lab) {
    const inline = (lab.text.match(/(\d+[\w/-]*)\s*$/) || [])[1];
    if (inline) survey = inline;
    else {
      const c = lines.filter(l => /^\s*:?\s*\d+[\w/-]*\s*$/.test(l.text) && l.x0 > lab.x0 && Math.abs((l.y0 + l.y1) / 2 - (lab.y0 + lab.y1) / 2) < 14).sort((a, b) => a.x0 - b.x0);
      if (c.length) survey = c[0].text.replace(/[:\s]/g, '');
    }
  }

  // warnings
  const warnings = [];
  if (!area) warnings.push('Boundary did not close; the sketch may run off the page.');
  else if (diffPct !== null && Math.abs(diffPct) > 5) warnings.push(`Drawn area differs from the stated extent by ${diffPct.toFixed(1)}%.`);
  if (best && clen.length && best.hits <= 1 && !opts.fixedK) warnings.push('Scale rests on a single chain line.');
  if (weakChains) warnings.push('Most chain lines did not match the offset table (cut off at the page edge?); used the printed scale note.');
  else if (best && noteK && Math.abs(best.K - noteK) / noteK > 0.03 && !opts.fixedK) warnings.push(`Chain-line scale and scale note disagree by ${(100 * (best.K - noteK) / noteK).toFixed(1)}%.`);

  const view = { cx: W * S / 2, cy: H * S / 2, h: H * S * 1.05 };
  return {
    ok: true, dxf: dxf.build(view), preview, page: [W, H], fields, outline, stations, north, mPerPt: S, survey, header, K, scaleSource, noteK, hits: best ? best.hits : 0, chains: clen.length,
    tableLengths: tableUsed ? tlen.length : 0, area, expected, diffPct, warnings, untranslated, stats,
  };
}
