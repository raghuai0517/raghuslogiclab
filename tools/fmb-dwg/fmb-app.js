/*
  RaghusLogicLab — FMB to DWG Converter (tools/fmb-dwg/)
  Everything runs in the visitor's browser; the FMB PDFs are never uploaded.
  Free: conversion check, coloured map preview, 4K map image.
  Paid (per sheet, Razorpay through the rll-pay worker, /fmb/*): the DWG / DXF files. The worker returns the key
  that opens tpl.enc (DXF template) and dwg.enc (DWG writer) only for a paid order; the admin gets it free.
  Prices (offer + regular) are set by the admin in the admin bar. Setup: payment-worker/SETUP-FMB.md
*/
import { convertFmb } from './fmb.js?v=1';
import { renderMap } from './mapview.js?v=1';
import { makeZip } from './zip.js?v=1';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const OFFER = window.RLL_OFFER || { pct: 0, code: '', price: (r) => r };
const rupees = (n) => OFFER.rupees ? OFFER.rupees(n) : '₹' + Number(n).toLocaleString('en-IN');
const effPrice = () => OFFER.price(state.price);
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const raf = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
const jget = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const jset = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const track = (name) => { try { if (window.RLLT) window.RLLT.ev('download', name); } catch (e) {} };
const DAYMS = 86400000, PENDING = 'rll.fmb.pending', PAID = 'rll.fmb.paid', ADMTOK = 'rll.fmb.admintok';
const ENC_V = '1';
// Preview runs need a DXF template only to satisfy the writer; the real one (tpl.enc) is unlocked after payment.
const STUB = '  9\n$HANDSEED\n  5\n100\n  0\nSECTION\n  2\nENTITIES\n  0\nENDSEC\n  0\nEOF\n';

const items = []; let selected = null; let mupdf = null; let queue = Promise.resolve();
const state = { price: null, mrp: null, ready: false, admin: null, busy: false };

/* ---------- status + overlay ---------- */
function status(html, ok) { const s = $('status'); s.innerHTML = html || ''; s.className = 'status' + (html ? (ok ? ' ok' : ' bad') : ''); }
function ov(show, title, sub, frac) {
  $('ov').hidden = !show; if (!show) return;
  if (title != null) $('ov-t').textContent = title;
  if (sub != null) $('ov-s').textContent = sub;
  if (frac != null) $('ov-bar').style.width = Math.round(frac * 100) + '%';
}

/* ---------- engines ---------- */
const ready = (async () => {
  $('engine').textContent = 'Loading the PDF reader… (first time about 10 MB)';
  mupdf = await import('./lib/mupdf/mupdf.js');
  $('engine').innerHTML = '<b>Ready.</b> Choose or drop FMB PDFs. <span class="te">FMB PDF లను ఎంచుకోండి.</span>';
})().catch(e => { $('engine').innerHTML = `<span class="bad">The converter could not load (${esc(e.message)}). Reload the page.</span>`; throw e; });

/* ---------- paid parts: DXF template + DWG writer ---------- */
let unlocked = null;
function hexBytes(h) { const o = new Uint8Array(h.length / 2); for (let i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16); return o; }
async function fetchBytes(url, label, onp) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error('Could not load ' + label + '.');
  const total = +r.headers.get('content-length') || 0;
  if (!r.body || !total) return new Uint8Array(await r.arrayBuffer());
  const rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (onp) onp(got / total); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
async function unlock(keyHex) {
  if (unlocked && unlocked.key === keyHex) return unlocked;
  if (!/^[0-9a-f]{64}$/.test(String(keyHex || ''))) throw new Error('No unlock key.');
  if (!(window.crypto && crypto.subtle)) throw new Error('This browser cannot open the download. Please use Chrome.');
  const key = await crypto.subtle.importKey('raw', hexBytes(keyHex), 'AES-GCM', false, ['decrypt']);
  const open = async (buf) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12)));
  ov(true, 'Loading the DWG writer…', 'DWG రైటర్ లోడ్ అవుతోంది (first time about 12 MB)', 0.05);
  const [tpl, dwg] = await Promise.all([
    fetchBytes('tpl.enc?v=' + ENC_V, 'the DXF template'),
    fetchBytes('dwg.enc?v=' + ENC_V, 'the DWG writer', f => ov(true, null, null, 0.05 + f * 0.6)),
  ]);
  const template = new TextDecoder().decode(await open(tpl));
  const wasmBinary = await open(dwg);
  if (!window.createDxf2Dwg) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'dxf2dwg.js?v=1'; s.onload = res; s.onerror = () => rej(new Error('Could not load the DWG writer.')); document.head.appendChild(s); });
  const W = await window.createDxf2Dwg({ wasmBinary, print: () => {}, printErr: () => {} });
  unlocked = { key: keyHex, template, W };
  return unlocked;
}
function toDwg(W, dxf) {
  W.FS.writeFile('/in.dxf', dxf);
  try { W.FS.unlink('/out.dwg'); } catch (e) {}
  const rc = W.ccall('fmb_dxf_to_dwg', 'number', ['string', 'string'], ['/in.dxf', '/out.dwg']);
  if (rc) throw new Error('DWG writer error ' + rc);
  const out = W.FS.readFile('/out.dwg'); W.FS.unlink('/in.dxf'); W.FS.unlink('/out.dwg');
  return out;
}

/* ---------- convert (free check + preview) ---------- */
async function fingerprint(bytes) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...h.slice(0, 10)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const surveyFromName = (n) => { const m = n.match(/(\d+)(?!.*\d)/); return m ? m[1] : null; };
const parseLengths = (s) => (s.match(/\d+(\.\d+)?/g) || []).map(Number).filter(v => v >= 10);
function optsFor(it) { return it.lengths && it.lengths.length ? { chainLengths: it.lengths } : {}; }

function convertItem(it) {
  it.status = 'working'; render();
  queue = queue.then(async () => {
    await ready; await raf();
    try {
      if (!it.fp) it.fp = await fingerprint(it.bytes);
      const r = convertFmb(mupdf, it.bytes, STUB, optsFor(it));
      if (!r.ok) { it.status = 'needs'; it.res = null; it.error = r.error; }
      else {
        delete r.dxf;
        it.res = r; it.thumbSvg = null;
        it.survey = r.survey || surveyFromName(it.name) || it.name.replace(/\.pdf$/i, '');
        it.status = 'done';
        if (!selected || selected === it) { selected = it; renderView.last = null; }
      }
    } catch (e) { it.status = 'error'; it.error = e.message || String(e); }
    render();
  });
  return queue;
}
function addFiles(list, keep) {
  const pdfs = [...list].filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
  const ps = [];
  for (const f of pdfs) {
    const it = { id: Math.random().toString(36).slice(2), name: f.name, status: 'queued' };
    items.push(it);
    ps.push(f.arrayBuffer().then(b => { it.bytes = new Uint8Array(b); return convertItem(it); }));
  }
  render();
  return Promise.all(ps);
}

/* ---------- payments (rll-pay worker) ---------- */
const PCFG = window.RLL_PAY_CONFIG || {};
const TEST = /[?&]paytest=1(&|$)/.test(location.search);
const API = String((TEST ? PCFG.testApiUrl : PCFG.apiUrl) || PCFG.apiUrl || '').trim().replace(/\/+$/, '');
function api(path, opt = {}) {
  const h = { 'Content-Type': 'application/json' };
  if (opt.token) h.Authorization = 'Bearer ' + opt.token;
  return fetch(API + path, { method: opt.body ? 'POST' : 'GET', headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined, cache: 'no-store' }).then(r => r.json());
}
function paidList() { const now = Date.now(); return (jget(PAID) || []).filter(p => p && p.orderId && now - p.at < DAYMS); }
function paidOrderFor(fp) { const p = paidList().find(p => (p.fps || []).includes(fp)); return p ? p.orderId : null; }
function isPaid(it) { return !!(state.admin || (it.fp && paidOrderFor(it.fp))); }
function addPaid(orderId, fps) { const l = paidList().filter(p => p.orderId !== orderId); l.push({ orderId, fps, at: Date.now() }); jset(PAID, l.slice(-30)); }

function waitPaid(orderId, seconds) {
  const until = Date.now() + seconds * 1000;
  return (function loop() {
    return api('/fmb/status?order=' + encodeURIComponent(orderId)).then(s => {
      if (s && (s.key || s.status === 'expired' || s.status === 'used_up')) return s;
      if (Date.now() > until) return s || {};
      return wait(3000).then(loop);
    }, () => Date.now() > until ? {} : wait(3000).then(loop));
  })();
}
let checkoutLoading = null;
function loadCheckout() {
  if (typeof window.Razorpay === 'function') return Promise.resolve();
  if (!checkoutLoading) checkoutLoading = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => typeof window.Razorpay === 'function' ? res() : rej(new Error('checkout_missing'));
    s.onerror = () => rej(new Error('Could not open the payment window. Check your internet connection.'));
    document.head.appendChild(s);
  }).catch(e => { checkoutLoading = null; throw e; });
  return checkoutLoading;
}

/* files kept in this browser (IndexedDB) while paying, so a reload after PhonePe / GPay can finish the download */
function idb(mode, fn) {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no idb'));
    const o = indexedDB.open('rll-fmb', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('f');
    o.onerror = () => rej(o.error);
    o.onsuccess = () => { const tx = o.result.transaction('f', mode), q = fn(tx.objectStore('f')); tx.oncomplete = () => { res(q && q.result); o.result.close(); }; tx.onerror = () => rej(tx.error); };
  });
}
const keepFiles = (list) => idb('readwrite', st => st.put(list.map(it => ({ name: it.name, buf: it.bytes, lengths: it.lengths || null })), 'pending')).catch(() => {});
const keptFiles = () => idb('readonly', st => st.get('pending')).catch(() => null);
const dropFiles = () => idb('readwrite', st => st.delete('pending')).catch(() => {});

async function payFor(list) {
  const o = await api('/fmb/order', { body: { vid: window.RLLT && RLLT.vid ? RLLT.vid() : '', sheets: list.map(it => ({ survey: String(it.survey), fp: it.fp })), code: OFFER.code || '' } });
  if (!o || !o.ok) throw new Error(o && o.error === 'not_set' ? 'Payments are being switched on. Please try again later.' : 'Could not start the payment (' + ((o && o.error) || 'error') + ').');
  const fps = list.map(it => it.fp);
  jset(PENDING, { orderId: o.orderId, fps, at: Date.now() });
  await keepFiles(list); await loadCheckout();
  ov(false);
  const s = await new Promise(resolve => {
    let done = false; const finish = (x) => { if (!done) { done = true; resolve(x || {}); } };
    const rz = new window.Razorpay({
      key: o.keyId, order_id: o.orderId, amount: o.amount, currency: o.currency || 'INR',
      name: 'RaghusLogicLab', description: `FMB to DWG · ${list.length} sheet${list.length > 1 ? 's' : ''}${o.pct ? ` · code ${o.code} −${o.pct}%` : ''}`.slice(0, 60),
      theme: { color: '#ff2ec4' },
      handler: (resp) => {
        ov(true, 'Confirming payment…', 'చెల్లింపు నిర్ధారిస్తున్నాం', 0.2);
        api('/fmb/verify', { body: { orderId: o.orderId, paymentId: resp.razorpay_payment_id, signature: resp.razorpay_signature } })
          .then(v => v && v.key ? v : waitPaid(o.orderId, 90), () => waitPaid(o.orderId, 90)).then(finish);
      },
      modal: { ondismiss: () => waitPaid(o.orderId, 6).then(finish) },
    });
    rz.open();
  });
  if (!s.key) { status('Payment not completed. If money was taken, keep this page open or come back to it: the DWG files download as soon as Razorpay confirms. <span class="te">చెల్లింపు పూర్తి కాలేదు.</span>'); return null; }
  addPaid(o.orderId, s.fps && s.fps.length ? s.fps : fps); jset(PENDING, null); dropFiles();
  return s.key;
}

/* ---------- build + save the files ---------- */
function saveFile(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
}
function uniqueNames(list) {
  const seen = {};
  return list.map(it => { let n = `FMB_Sy${String(it.survey).replace(/[^\w.-]+/g, '_')}`; if (seen[n]) n += '_' + (++seen[n]); else seen[n] = 1; return [it, n]; });
}
async function produce(list, keyHex) {
  const u = await unlock(keyHex);
  const withDxf = $('withDxf').checked, enc = new TextEncoder(), entries = [];
  let i = 0;
  for (const [it, n] of uniqueNames(list)) {
    ov(true, `Writing DWG ${++i} of ${list.length}…`, `Sy.No. ${it.survey}`, 0.65 + 0.35 * (i - 1) / list.length); await raf();
    const r = convertFmb(mupdf, it.bytes, u.template, optsFor(it));
    if (!r.ok) throw new Error(`Sy.No. ${it.survey}: ${r.error}`);
    entries.push({ name: n + '.dwg', data: toDwg(u.W, r.dxf) });
    if (withDxf) entries.push({ name: n + '.dxf', data: enc.encode(r.dxf) });
  }
  ov(true, 'Saving…', '', 1);
  if (entries.length === 1) saveFile(new Blob([entries[0].data], { type: 'application/acad' }), entries[0].name);
  else {
    const d = new Date(), stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    saveFile(makeZip(entries), list.length === 1 ? `FMB_Sy${list[0].survey}.zip` : `FMB_DWG_${list.length}_sheets_${stamp}.zip`);
  }
  track(`FMB DWG · ${list.length} sheet${list.length > 1 ? 's' : ''} · Sy ${list.slice(0, 6).map(it => it.survey).join(', ')}`);
  status(`✔ Downloaded ${list.length} DWG file${list.length > 1 ? 's' : ''}${withDxf ? ' with DXF' : ''}. Open in AutoCAD; units are metres at 1:1.`, true);
}
async function getFiles(list) {
  if (!list.length || state.busy) return;
  state.busy = true; render();
  try {
    if (state.admin) { await produce(list, state.admin.key); return; }
    if (!state.ready) { status('✖ Online payment is not available right now. Please try again in a little while. <span class="te">చెల్లింపు ప్రస్తుతం అందుబాటులో లేదు.</span>'); return; }
    const paid = list.filter(isPaid), unpaid = list.filter(it => !isPaid(it));
    let key = null;
    if (paid.length) {
      ov(true, 'Checking your payment…', '', 0.1);
      const s = await api('/fmb/status?order=' + encodeURIComponent(paidOrderFor(paid[0].fp))).catch(() => null);
      if (s && s.key) key = s.key;
      else { unpaid.push(...paid); paid.length = 0; }
    }
    if (unpaid.length) { ov(true, 'Opening payment…', 'చెల్లింపు తెరుస్తున్నాం', 0.1); key = await payFor(unpaid); if (!key) return; }
    await produce(list, key);
  } catch (e) { console.error(e); status('✖ ' + esc(e.message || e)); }
  finally { ov(false); state.busy = false; render(); }
}

/* back from PhonePe / GPay: finish a paid order */
async function resume() {
  const p = jget(PENDING);
  if (!p || !p.orderId || Date.now() - p.at > 2 * 3600000 || !API) { if (p) jset(PENDING, null); return; }
  status('Checking your payment… <span class="te">మీ చెల్లింపు పరిశీలిస్తున్నాం…</span>');
  const s = await waitPaid(p.orderId, 25);
  if (!s.key) { status('Your last payment was not confirmed yet. If money was taken, reopen this page in a few minutes — the DWG files download once Razorpay confirms.'); return; }
  addPaid(p.orderId, s.fps && s.fps.length ? s.fps : p.fps); jset(PENDING, null);
  const kept = await keptFiles();
  if (kept && kept.length) {
    const before = items.length;
    await addFiles(kept.map(k => new File([k.buf], k.name, { type: 'application/pdf' })));
    kept.forEach((k, j) => { if (k.lengths && items[before + j]) items[before + j].lengths = k.lengths; });
    dropFiles();
    const list = items.slice(before).filter(it => it.status === 'done' && isPaid(it));
    if (list.length) { await getFiles(list); return; }
  }
  status('✔ Payment received. Add the same FMB PDFs again and press Download — they are free for 24 hours on this phone or computer.', true);
}

/* ---------- 4K map image (free) ---------- */
function titleLines(it) {
  const r = it.res, h = r.header || {};
  return [[`Sy.No. ${it.survey}`, h.village].filter(Boolean).join(' · '),
    [h.mandal && h.mandal + ' Mandal', h.district && h.district + ' District'].filter(Boolean).join(', '),
    r.expected ? `Stated extent ${(r.expected / 10000).toFixed(4)} ha` : '',
    r.area ? `Drawn area ${(r.area / 10000).toFixed(4)} ha` : 'Boundary open on the sheet',
    'raghuslogiclab.com'];
}
async function save4k(it) {
  const btn = $('v4k'), label = btn.textContent; btn.disabled = true; btn.textContent = 'Rendering…';
  try {
    const { svg } = renderMap(it.res, { id: 'x4', export: true, width: 3840, height: 2160, title: titleLines(it) });
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('image did not render')); img.src = url; });
    const cv = document.createElement('canvas'); cv.width = 3840; cv.height = 2160;
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#ebe6cf'; ctx.fillRect(0, 0, 3840, 2160); ctx.drawImage(img, 0, 0, 3840, 2160);
    URL.revokeObjectURL(url);
    saveFile(await new Promise(res => cv.toBlob(res, 'image/png')), `FMB_Sy${it.survey}_map_4K.png`);
    track(`FMB map 4K · Sy ${it.survey}`);
  } catch (e) { status('✖ Could not make the 4K image: ' + esc(e.message || e)); }
  finally { btn.disabled = false; btn.textContent = label; }
}

/* ---------- admin ---------- */
function adminToken() {
  const t = jget(ADMTOK) || jget('rll.pahani.admintok'); if (t) return t;
  const s = jget('ap26.session'); return s && s.token && String(s.token).indexOf('demo.') !== 0 ? s.token : null;
}
async function loadConfig() {
  if (!API) { state.ready = false; render(); return; }
  try { const c = await api('/fmb/config'); state.ready = !!(c && c.ok && c.ready); state.price = c && c.price; state.mrp = c && c.mrp; }
  catch (e) { state.ready = false; }
  render();
}
async function loadAdmin(tok) {
  tok = tok || adminToken();
  if (!tok || !API) return false;
  try {
    const r = await api('/fmb/admin', { token: tok });
    if (r && r.ok && r.admin) { state.admin = { token: tok, key: r.key, email: r.email }; state.price = r.price; state.mrp = r.mrp; state.ready = true; if (OFFER.mountAdmin) OFFER.mountAdmin($('cpadmin'), { api, token: tok }); }
    else { state.admin = null; if (jget(ADMTOK) === tok) jset(ADMTOK, null); }
  } catch (e) { state.admin = null; }
  render(); return !!state.admin;
}
$('adm-open').addEventListener('click', () => {
  if (state.admin) { $('adminbar').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  $('adminlogin').hidden = !$('adminlogin').hidden; if (!$('adminlogin').hidden) $('adm-pass').focus();
});
$('adm-login').addEventListener('click', async () => {
  const pw = $('adm-pass').value; if (!pw) return;
  $('adm-msg').textContent = 'Checking…';
  try {
    const r = await api('/dsc/admin/login', { body: { password: pw } });
    if (r && r.ok && r.token) {
      jset(ADMTOK, r.token); $('adm-pass').value = '';
      if (await loadAdmin(r.token)) { $('adminlogin').hidden = true; $('adm-msg').textContent = ''; status('✔ Admin mode: downloads are free for you and you can change the prices above.', true); $('adminbar').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      else $('adm-msg').textContent = 'Signed in, but FMB payments are not switched on in the worker yet (FMB_KEY).';
    } else $('adm-msg').textContent = r && r.error === 'locked' ? 'Too many wrong tries. Wait 15 minutes.' : r && r.error === 'bad_password' ? 'Wrong password.' + (r.left != null ? ' ' + r.left + ' tries left.' : '') : 'Could not sign in (' + ((r && r.error) || 'error') + ').';
  } catch (e) { $('adm-msg').textContent = 'Could not reach the server. Check internet and try again.'; }
});
$('adm-pass').addEventListener('keydown', e => { if (e.key === 'Enter') $('adm-login').click(); });
$('adm-save').addEventListener('click', async () => {
  const price = Number($('adm-price').value), mrp = Number($('adm-mrp').value);
  if (!(price >= 1 && price <= 100000)) { $('adm-pmsg').textContent = 'Offer price: ₹1 to ₹1,00,000.'; return; }
  if (!(mrp >= price && mrp <= 100000)) { $('adm-pmsg').textContent = 'Regular price must be at least the offer price.'; return; }
  $('adm-pmsg').textContent = 'Saving…';
  try {
    const r = await api('/fmb/admin/config', { token: state.admin.token, body: { price, mrp } });
    if (r && r.ok) { state.price = r.price; state.mrp = r.mrp; render(); $('adm-pmsg').textContent = `✔ Saved. Customers now see ${rupees(r.mrp)} struck out and pay ${rupees(r.price)} per DWG.`; }
    else $('adm-pmsg').textContent = r && r.error === 'signed_out' ? 'Session ended — sign in again.' : 'Could not save (' + ((r && r.error) || 'error') + ').';
  } catch (e) { $('adm-pmsg').textContent = 'Could not reach the server.'; }
});
$('adm-out').addEventListener('click', () => { jset(ADMTOK, null); state.admin = null; render(); status('Signed out of admin mode.', true); });

/* ---------- render ---------- */
function priceTag(n) {
  if (!state.price) return '';
  const p = effPrice(), off = state.mrp > p ? Math.round(100 * (1 - p / state.mrp)) : 0;
  return (off ? `<s>${rupees(state.mrp * n)}</s> ` : '') + `<b>${rupees(Math.round(p * n * 100) / 100)}</b>`;
}
function areaCell(r) {
  if (!r) return '';
  if (r.area == null) return '<span class="warn">Boundary open</span><span class="sub">sketch may run off the page</span>';
  if (r.diffPct == null) return `${Math.round(r.area).toLocaleString('en-IN')} m²<span class="sub">no extent printed</span>`;
  const d = r.diffPct;
  return `<span class="${Math.abs(d) > 5 ? 'warn' : 'okc'}">${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}%</span><span class="sub">vs stated extent</span>`;
}
function scaleCell(r) {
  if (!r) return '';
  const src = r.scaleSource.startsWith('chain lines vs offset') ? 'offset table' : r.scaleSource.startsWith('chain lines vs entered') ? 'your lengths' : r.scaleSource.startsWith('scale note') ? 'scale note' : 'entered';
  return `${r.K.toFixed(3)} links/pt<span class="sub">${esc(src)}${r.hits ? `, ${r.hits}/${r.chains} chains` : ''}</span>`;
}
function render() {
  const done = items.filter(i => i.status === 'done'), unpaid = done.filter(i => !isPaid(i));
  const ep = effPrice(), off = state.mrp > ep ? Math.round(100 * (1 - ep / state.mrp)) : 0;
  // price banner
  $('price').innerHTML = state.admin ? '<b>Admin</b> · downloads are free for you'
    : state.ready && state.price ? `${state.mrp > ep ? `<s>${rupees(state.mrp)}</s>` : ''}${OFFER.pct && ep < state.price ? `<span class="was">${rupees(state.price)}</span>` : ''}<b>${rupees(ep)}</b><span class="per">per DWG${OFFER.pct ? ' with code ' + esc(OFFER.code) : ''}</span>${off ? `<span class="off">${off}% OFF</span>` : ''}`
    : '<span class="muted">Online payment opens soon</span>';
  // all button
  const all = $('getAll');
  all.disabled = !done.length || state.busy;
  all.innerHTML = !done.length ? 'Download DWG' : state.admin ? `⬇ Download all ${done.length} (admin · free)`
    : unpaid.length ? `⬇ Pay ${priceTag(unpaid.length)} &amp; download ${done.length > 1 ? 'all ' + done.length : 'DWG'}` : `⬇ Download ${done.length > 1 ? 'all ' + done.length : 'DWG'} (paid)`;
  // summary
  const work = items.filter(i => i.status === 'queued' || i.status === 'working').length;
  const flag = done.filter(i => i.res.warnings.length).length, need = items.filter(i => i.status === 'needs' || i.status === 'error').length;
  $('summary').innerHTML = items.length ? [`<span><b>${done.length}</b>ready</span>`, work ? `<span><b>${work}</b>checking</span>` : '', flag ? `<span class="warn"><b>${flag}</b>to look at</span>` : '', need ? `<span class="bad"><b>${need}</b>need input</span>` : ''].join('') : '';
  $('empty').hidden = items.length > 0; $('tbl').hidden = !items.length;
  $('rows').innerHTML = items.map(it => {
    const r = it.res; let st = '', thumb = '<span class="thumb"></span>', act = '';
    if (it.status === 'queued' || it.status === 'working') st = '<span class="sub">Checking…</span>';
    else if (it.status === 'error') st = `<span class="bad">Failed</span><span class="sub">${esc(it.error)}</span>`;
    else if (it.status === 'needs') st = `<span class="bad">Scale not found</span><span class="sub">Type the chain lengths printed on the sketch</span><span class="need"><input inputmode="numeric" placeholder="e.g. 1230, 1409, 722" id="len_${it.id}" value="${esc((it.lengths || []).join(', '))}" aria-label="Chain lengths for ${esc(it.name)}"><button class="mini" data-retry="${it.id}">Check</button></span>`;
    else {
      st = r.warnings.length ? `<span class="warn">Look at</span><span class="sub">${esc(r.warnings[0])}</span>` : '<span class="okc">Ready</span>';
      if (!it.thumbSvg) it.thumbSvg = renderMap(r, { thumb: true, id: 't' + it.id }).svg;
      thumb = `<span class="thumb" aria-hidden="true">${it.thumbSvg}</span>`;
      act = `<button class="mini buy" data-get="${it.id}" ${state.busy ? 'disabled' : ''}>${state.admin ? 'Download' : isPaid(it) ? 'Download' : state.price ? priceTag(1) : 'Get DWG'}</button>`;
    }
    const title = it.status === 'done' ? `<span class="sy">Sy.No. ${esc(it.survey)}</span><span class="sub">${esc([(r.header && r.header.village), it.name].filter(Boolean).join(' · '))}</span>` : `<span class="sy">${esc(it.name)}</span>`;
    return `<tr data-id="${it.id}" class="${selected === it ? 'sel' : ''}"><td>${thumb}</td><td>${title}</td><td>${scaleCell(r)}</td><td>${areaCell(r)}</td><td>${st}</td><td>${act}</td></tr>`;
  }).join('');
  // admin bar
  $('adminbar').hidden = !state.admin;
  if (state.admin) { $('adm-who').textContent = state.admin.email || 'admin'; if (document.activeElement !== $('adm-price')) $('adm-price').value = state.price ?? ''; if (document.activeElement !== $('adm-mrp')) $('adm-mrp').value = state.mrp ?? ''; }
  $('adm-open').textContent = state.admin ? 'Admin ✔' : 'Admin login';
  renderView();
}
function renderView() {
  const it = selected;
  if (!it || it.status !== 'done') return;
  const r = it.res;
  if (renderView.last !== it) {
    $('map').innerHTML = renderMap(r, { id: 'mv' }).svg;
    const sv = $('map').querySelector('svg'); sv.setAttribute('role', 'img'); sv.setAttribute('aria-label', `Coloured map of survey number ${it.survey}`);
    renderView.last = it;
  }
  $('vtitle').textContent = `Sy.No. ${it.survey}`;
  ['v4k', 'vfull', 'vget'].forEach(id => $(id).hidden = false);
  $('vget').disabled = state.busy;
  $('vget').innerHTML = state.admin || isPaid(it) ? '⬇ Download this DWG' : state.price ? `⬇ Get this DWG · ${priceTag(1)}` : '⬇ Get this DWG';
  const h = r.header || {};
  const facts = [['Village', h.village || '—'], ['Stated extent', r.expected ? `${(r.expected / 10000).toFixed(4)} ha` : '—'], ['Drawn area', r.area ? `${(r.area / 10000).toFixed(4)} ha` : 'open boundary'],
    ['Difference', r.diffPct == null ? '—' : `${r.diffPct >= 0 ? '+' : '−'}${Math.abs(r.diffPct).toFixed(2)}%`], ['Scale', `${r.K.toFixed(4)} links per point`], ['Scale from', r.scaleSource]];
  $('facts').innerHTML = facts.map(([k, v], i) => `<div><dt>${esc(k)}</dt><dd class="${i === 3 ? 'big' : ''}">${esc(v)}</dd></div>`).join('');
  $('vwarn').textContent = r.warnings.join(' ');
}

/* ---------- events ---------- */
$('pick').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
const drop = $('drop');
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => addFiles(e.dataTransfer.files));
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { if (!drop.contains(e.target)) { e.preventDefault(); addFiles(e.dataTransfer.files); } });
$('rows').addEventListener('click', e => {
  const g = e.target.closest('[data-get]'), rt = e.target.closest('[data-retry]');
  if (g) { getFiles([items.find(i => i.id === g.dataset.get)]); return; }
  if (rt) { const it = items.find(i => i.id === rt.dataset.retry); it.lengths = parseLengths($('len_' + it.id).value); if (it.lengths.length) convertItem(it); return; }
  if (e.target.closest('input')) return;
  const tr = e.target.closest('tr[data-id]'); if (!tr) return;
  const it = items.find(i => i.id === tr.dataset.id); if (it && it.status === 'done') { selected = it; render(); if (innerWidth < 900) $('view').scrollIntoView({ behavior: 'smooth' }); }
});
$('rows').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.need input')) e.target.nextElementSibling.click(); });
$('getAll').addEventListener('click', () => getFiles(items.filter(i => i.status === 'done')));
$('vget').addEventListener('click', () => { if (selected && selected.status === 'done') getFiles([selected]); });
$('v4k').addEventListener('click', () => { if (selected && selected.status === 'done') save4k(selected); });
$('vfull').addEventListener('click', async () => { try { document.fullscreenElement ? await document.exitFullscreen() : await $('view').requestFullscreen(); } catch (e) { status('Full screen is not available in this browser.'); } });
document.addEventListener('fullscreenchange', () => { $('vfull').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });

/* ---------- start ---------- */
render();
if (OFFER.mount) OFFER.mount($('offer'), { api, onchange: () => render() });
loadConfig().then(() => loadAdmin()).then(resume);
