/* Resurvey Correlation Check & 9(2) Notices — page code. © RLL – RaghusLogicLab.
   Checking logic lives in resurvey-core.js. Everything runs in the browser.
   Free: loading, checking, on-screen tables and the notice preview (marked PREVIEW).
   Paid (one payment per village, Razorpay through the rll-pay worker, /rs/*): Excel check report, CSV / copy,
   9(2) notice printing and the notice register. The worker returns the key that opens pro.enc only for a paid
   order; the admin gets it free. Prices: admin bar. Setup: payment-worker/SETUP-FMB.md */
(function () {
'use strict';

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const colLetter = i => { let s = ''; i++; while (i > 0){ const m = (i-1) % 26; s = String.fromCharCode(65+m) + s; i = Math.floor((i-1)/26); } return s; };
const GOVT = /govt|government|poramboke|panchayat|ప్రభుత్వ|పోరంబోకు/i;
const STORE = 'rll.resurvey.v1';
const NFIELDS = ['n-village','n-mandal','n-district','n-prefix','n-officer','n-desig','n-vs','n-vro','n-auth','n-days','n-mode','n-lang'];

const state = {
  sourceName:'', isSample:true, sheets:[], sheet:'', rows:[], headerRow:0, headers:[], map:{},
  result:null, sev:'all', check:'all', q:'', tab:'issues',
  notices:[], off:new Set(), cur:0, skipped:{err:0, govt:0, noOwner:0},
  fileBuf:null, fp:'', sig:[]
};
let currentGet = null;

/* ---------- loading ---------- */
function opts(){
  return {
    uOld:$('u-old').value, uNew:$('u-new').value,
    tolPct:Number($('tol-pct').value)||0, tolAbsCents:Number($('tol-abs').value)||0,
    nameThr:Number($('name-thr').value), fillMerged:$('fill').checked
  };
}
function initSelects(){
  for (const id of ['u-old','u-new']) $(id).innerHTML = Object.entries(UNITS).map(([k,u]) => `<option value="${k}">${esc(u.label)}</option>`).join('');
}
function guessUnits(){
  const h = k => state.map[k] >= 0 ? normHeader(state.headers[state.map[k]]) : '';
  const pick = s => /hect|\bha\b/.test(s) ? 'ha' : /sq\.?\s*(m|mt)/.test(s) ? 'sqm' : /sq\.?\s*y/.test(s) ? 'sqyd' : /cent/.test(s) && !/ac/.test(s) ? 'cents' : 'ac';
  $('u-old').value = pick(h('oldExt'));
  $('u-new').value = pick(h('lpExt') || h('portion'));
}
function loadRows(rows, name, isSample){
  state.rows = rows; state.sourceName = name; state.isSample = isSample;
  state.off = new Set(); state.cur = 0;
  setHeader(detectHeaderRow(rows), true);
}
function setHeader(idx, remap){
  state.headerRow = Math.max(0, Math.min(idx, Math.max(0, state.rows.length-1)));
  state.headers = (state.rows[state.headerRow] || []).map(cellStr);
  const maxLen = state.rows.reduce((m,r) => Math.max(m, (r||[]).length), 0);
  while (state.headers.length < maxLen) state.headers.push('');
  $('hdr').value = state.headerRow + 1;
  if (remap){ state.map = autoMap(state.headers); guessUnits(); }
  renderSource(); renderMap(); run();
}
function renderSource(){
  const n = Math.max(0, state.rows.length - state.headerRow - 1);
  $('source').innerHTML = (state.isSample ? '<span class="badge">Example data</span>' : '') +
    `<span><b>${esc(state.sourceName)}</b></span><span class="muted">${n} rows below the header</span>` +
    (state.isSample ? '<span class="muted">Made-up village. Upload your own statement to check real data.</span>' : '');
  const sel = $('sheet');
  sel.innerHTML = state.sheets.map(s => `<option${s===state.sheet?' selected':''}>${esc(s)}</option>`).join('');
  sel.disabled = state.sheets.length < 2;
}
function renderMap(){
  const opt = i => `<option value="${i}">${colLetter(i)} · ${esc(state.headers[i] || '(no title)')}</option>`;
  $('mapgrid').innerHTML = FIELDS.map(f => {
    const v = state.map[f.k];
    return `<label class="f${f.req && v < 0 ? ' missing' : ''}" for="m-${f.k}">${esc(f.en)}${f.req ? ' <span class="req">*</span>' : ''} <span class="te">${f.te}</span>
      <select id="m-${f.k}" data-k="${f.k}"><option value="-1">Not in file</option>${state.headers.map((_,i) => opt(i)).join('')}</select></label>`;
  }).join('');
  FIELDS.forEach(f => { $('m-'+f.k).value = String(state.map[f.k]); });
  $('mapgrid').querySelectorAll('select').forEach(s => s.addEventListener('change', e => {
    const k = e.target.dataset.k, v = Number(e.target.value);
    if (v >= 0) for (const kk in state.map) if (kk !== k && state.map[kk] === v) state.map[kk] = -1;
    state.map[k] = v; renderMap(); run();
  }));
}
function readWorkbook(buf, name){
  if (typeof XLSX === 'undefined'){
    if (/\.csv$/i.test(name)) return {sheets:['CSV'], get:() => parseCSV(new TextDecoder().decode(buf))};
    throw new Error('The Excel reader did not load. Reload the page, or save the sheet as CSV and try again.');
  }
  const wb = XLSX.read(buf, {type:'array'});
  return {sheets:wb.SheetNames, get:s => XLSX.utils.sheet_to_json(wb.Sheets[s], {header:1, raw:true, defval:'', blankrows:true})};
}
function parseCSV(text){
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++){
    const ch = text[i];
    if (q){ if (ch === '"'){ if (text[i+1] === '"'){ cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ','){ row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r'){ if (ch === '\r' && text[i+1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur !== '' || row.length){ row.push(cur); rows.push(row); }
  return rows.map(r => r.map(c => { const t = c.replace(/^﻿/,'').trim(); return t !== '' && /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : t; }));
}
function bestSheet(names, get){
  let best = names[0], bestScore = -1;
  for (const n of names){
    const rows = get(n), h = detectHeaderRow(rows);
    const sc = headerScore(rows[h] || []) * 1000 + Math.min(rows.length, 999);
    if (sc > bestScore){ bestScore = sc; best = n; }
  }
  return best;
}
async function onFile(file){
  $('loaderr').hidden = true;
  try {
    const buf = await file.arrayBuffer();
    const wb = readWorkbook(buf, file.name);
    state.fileBuf = buf; state.fp = await fileFp(buf);
    currentGet = wb.get; state.sheets = wb.sheets; state.sheet = bestSheet(wb.sheets, wb.get);
    state.sev = 'all'; state.check = 'all'; state.q = ''; $('q').value = '';
    loadRows(wb.get(state.sheet), file.name, false);
    if (!$('n-village').value){ const v = file.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').replace(/correlation|statement|resurvey/ig,'').trim(); if (v && v.length < 40) $('n-village').value = v; buildNotices(); }
    toast('Loaded ' + file.name);
  } catch (e){
    $('loaderr').textContent = 'Could not read this file. ' + (e && e.message ? e.message : '');
    $('loaderr').hidden = false;
  }
}
function loadSample(){
  currentGet = null; state.sheets = ['Sheet1']; state.sheet = 'Sheet1'; state.sev = 'all'; state.check = 'all'; state.fileBuf = null; state.fp = 'sample';
  loadRows(SAMPLE, 'Kondapalem (V) correlation statement', true);
}

/* ---------- check results ---------- */
function run(){
  DISP = $('disp').value;
  state.result = analyse(state.rows, state.headerRow, state.map, opts());
  const req = FIELDS.filter(f => f.req && state.map[f.k] < 0);
  if (req.length) state.result.missingMap = req.map(f => f.en);
  state.sig = state.result.syList.filter(x => x.old !== null && x.old !== undefined && isFinite(x.old)).map(x => x.key + '|' + x.old.toFixed(2));
  renderResults();
  buildNotices();
  renderPay();
}
const SEV_LABEL = {error:'Error', warning:'Warning', info:'Info'};
const STATUS = {ok:['ok','Matches'], mismatch:['error','Mismatch'], unresolved:['warning','Needs part extent'], incomplete:['error','Data missing']};
const statusPill = s => { const [c,l] = STATUS[s] || ['info', s]; return `<span class="pill ${c}">${l}</span>`; };
function renderResults(){
  const R = state.result, c = R.counts;
  const card = (n, l, cls) => `<div class="card ${cls}"><b>${n}</b><span>${l}</span></div>`;
  $('tiles').innerHTML = card(R.recs.length, 'Rows checked', '') + card(R.syList.length, 'Survey numbers', '') + card(R.lpList.length, 'LP numbers', '') +
    card(c.error, c.error === 1 ? 'Error to fix' : 'Errors to fix', c.error ? 'err' : 'ok') +
    card(c.warning, c.warning === 1 ? 'Warning to verify' : 'Warnings to verify', c.warning ? 'warn' : 'ok');
  const diff = R.totalNew - R.totalOld, pct = R.totalOld ? diff / R.totalOld * 100 : 0, o = opts();
  const within = Math.abs(diff) <= Math.max(o.tolAbsCents*0.01, o.tolPct/100*R.totalOld) + 1e-9;
  let tot = `<b>Village total</b><span>Old ${fmt(R.totalOld)}</span><span>New ${fmt(R.totalNew)}</span><span>Difference ${fmtSigned(diff)} (${signed(pct,2)}%)</span><span class="pill ${within?'ok':'warning'}">${within?'Within allowed difference':'Outside allowed difference'}</span>`;
  const notes = [];
  if (R.filled) notes.push(`${R.filled} merged-cell row${R.filled>1?'s':''} filled from above`);
  if (R.skipped) notes.push(`${R.skipped} total or blank row${R.skipped>1?'s':''} skipped`);
  if (R.missingMap) notes.push(`<span class="err-text">Match a column for: ${R.missingMap.map(esc).join(', ')}</span>`);
  if (notes.length) tot += `<span class="muted">${notes.join(' · ')}</span>`;
  $('totals').innerHTML = tot;
  $('t-issues').textContent = `Problems (${R.issues.length})`;
  $('t-sy').textContent = `By survey number (${R.syList.length})`;
  $('t-lp').textContent = `By LP number (${R.lpList.length})`;
  const chips = [['all','All',R.issues.length],['error','Errors',c.error],['warning','Warnings',c.warning],['info','For information',c.info]];
  $('sevchips').innerHTML = chips.map(([k,l,n]) => `<button type="button" class="chip" data-sev="${k}" aria-pressed="${state.sev===k}">${l} · ${n}</button>`).join('');
  $('sevchips').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { state.sev = b.dataset.sev; renderResults(); }));
  const present = [...new Set(R.issues.map(i => i.check))];
  if (state.check !== 'all' && !present.includes(state.check)) state.check = 'all';
  $('checkfilter').innerHTML = '<option value="all">All checks</option>' + Object.entries(CHECKS).filter(([k]) => present.includes(k)).map(([k,l]) => `<option value="${k}"${state.check===k?' selected':''}>${esc(l)} (${R.issues.filter(i=>i.check===k).length})</option>`).join('');
  renderIssues(); renderSy(); renderLp();
}
function rowList(rows){
  if (!rows || !rows.length) return '–';
  const out = []; let s = rows[0], p = rows[0];
  for (let k = 1; k <= rows.length; k++){
    const v = rows[k];
    if (v === p + 1){ p = v; continue; }
    out.push(s === p ? String(s) : `${s}–${p}`); s = p = v;
  }
  return out.join(', ');
}
function renderIssues(){
  const R = state.result, q = state.q.toLowerCase();
  if (!R.issues.length){ $('tbl-issues').innerHTML = '<tbody><tr><td>No problems found with the current settings.</td></tr></tbody>'; return; }
  const list = R.issues.filter(i => (state.sev === 'all' || i.sev === state.sev) && (state.check === 'all' || i.check === state.check) && (!q || (i.sy + ' ' + i.lp + ' ' + i.msg).toLowerCase().includes(q)));
  const LIMIT = 1500;
  let h = '<thead><tr><th>Level</th><th>Check</th><th>Old Sy.No</th><th>LP No</th><th>What to look at</th><th>Excel rows</th></tr></thead><tbody>';
  for (const i of list.slice(0, LIMIT)) h += `<tr class="sev-${i.sev}"><td><span class="pill ${i.sev}">${SEV_LABEL[i.sev]}</span></td><td>${esc(CHECKS[i.check])}</td><td>${esc(i.sy||'–')}</td><td>${esc(i.lp||'–')}</td><td class="detail">${esc(i.msg)}</td><td class="rows">${esc(rowList(i.rows))}</td></tr>`;
  if (!list.length) h += '<tr><td colspan="6" class="muted">Nothing matches this filter.</td></tr>';
  if (list.length > LIMIT) h += `<tr><td colspan="6" class="muted">Showing ${LIMIT} of ${list.length}. The Excel report has all of them.</td></tr>`;
  $('tbl-issues').innerHTML = h + '</tbody>';
}
function renderSy(){
  const R = state.result, q = $('q-sy').value.trim().toLowerCase(), only = $('only-sy').checked;
  const list = R.syList.filter(s => (!q || s.key.toLowerCase().includes(q)) && (!only || s.status !== 'ok' || R.issueKeys.sy.has(s.key)));
  let h = '<thead><tr><th>Old Sy.No</th><th class="n">Old extent</th><th>LP numbers</th><th class="n">New extent</th><th class="n">Difference</th><th>Status</th><th>Excel rows</th></tr></thead><tbody>';
  for (const s of list){
    const flag = s.status === 'ok' && R.issueKeys.sy.has(s.key);
    h += `<tr><td>${esc(s.key)}</td><td class="n">${fmt(s.old)}</td><td>${esc([...s.lps].join(', ') || '–')}</td><td class="n">${s.unknown ? '?' : fmt(s.newSum)}</td><td class="n">${s.diff !== undefined ? fmtSigned(s.diff) + ' (' + signed(s.pct,1) + '%)' : '–'}</td><td>${statusPill(s.status)}${flag ? ' <span class="pill warning">See problems</span>' : ''}</td><td class="rows">${esc(rowList(s.rows))}</td></tr>`;
  }
  if (!list.length) h += '<tr><td colspan="7" class="muted">Nothing to show.</td></tr>';
  $('tbl-sy').innerHTML = h + '</tbody>';
}
function renderLp(){
  const R = state.result, q = $('q-lp').value.trim().toLowerCase(), only = $('only-lp').checked;
  const list = R.lpList.filter(l => (!q || (l.lp + ' ' + l.owners.join(' ')).toLowerCase().includes(q)) && (!only || l.status !== 'ok' || R.issueKeys.lp.has(l.lp)));
  let h = '<thead><tr><th>LP No</th><th class="n">LP extent</th><th>Old Sy.Nos</th><th class="n">Parts total</th><th>Pattadar after resurvey</th><th>Classification</th><th>Status</th><th>Excel rows</th></tr></thead><tbody>';
  for (const l of list){
    const flag = l.status === 'ok' && R.issueKeys.lp.has(l.lp);
    h += `<tr><td>${esc(l.lp)}</td><td class="n">${fmt(l.ext)}</td><td>${esc([...l.sys].join(', ') || '–')}</td><td class="n">${l.status==='unresolved' ? '?' : fmt(l.partSum)}</td><td>${esc(l.owners.join('; ') || '–')}</td><td>${esc(l.types.join(', ') || '–')}</td><td>${statusPill(l.status)}${flag ? ' <span class="pill warning">See problems</span>' : ''}</td><td class="rows">${esc(rowList(l.rows))}</td></tr>`;
  }
  if (!list.length) h += '<tr><td colspan="8" class="muted">Nothing to show.</td></tr>';
  $('tbl-lp').innerHTML = h + '</tbody>';
}

/* ---------- files out ---------- */
function download(data, filename, mime){
  const blob = data instanceof Blob ? data : new Blob([data], {type: mime || 'application/octet-stream'});
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
}
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
function baseName(){ return (state.isSample ? 'example-village' : state.sourceName.replace(/\.[^.]+$/,'')).replace(/[^\wఀ-౿-]+/g,'_').slice(0,60) || 'statement'; }
const TEMPLATE = [['Old Sy.No','Sub Div','RSR Extent (Ac)','Webland Pattadar Name','Khata No','LP No','LP Extent (Ac)','Correlated Extent (Ac)','Resurvey Pattadar Name','Land Classification'],
  ['12','1',1.51,'Pattadar name as in 1B','101','45',1.49,1.49,'Pattadar name after resurvey','Patta']];

/* ---------- 9(2) notices ---------- */
const acStr = ac => (ac === null || ac === undefined || !isFinite(ac)) ? '–' : (Math.abs(ac*100 - Math.round(ac*100)) < 1e-6 ? ac.toFixed(2) : ac.toFixed(3));
const haStr = ac => (ac === null || ac === undefined || !isFinite(ac)) ? '–' : (ac*HA_PER_AC).toFixed(4);
const bi = (t, e) => `<span class="t">${t}</span><span class="t e"> / </span><span class="e">${e}</span>`;
const blank = (v, w) => v ? esc(v) : `<span class="blank" style="min-width:${w||60}px">&nbsp;</span>`;
function cfg(){
  const d = $('n-date').value;
  return {
    village:$('n-village').value.trim(), mandal:$('n-mandal').value.trim(), district:$('n-district').value.trim(),
    date: d ? d.split('-').reverse().join('-') : '', prefix:$('n-prefix').value, start:Math.max(1, Math.floor(Number($('n-start').value)||1)),
    officer:$('n-officer').value.trim(), desig:$('n-desig').value.trim() || 'Mandal Surveyor', vs:$('n-vs').value.trim(), vro:$('n-vro').value.trim(),
    auth:$('n-auth').value.trim(), days:$('n-days').value.trim(), mode:$('n-mode').value, lang:$('n-lang').value,
    skipErr:$('n-skiperr').checked, skipGovt:$('n-skipgovt').checked, rll:$('n-rll').checked
  };
}
function lpInfos(R){
  return R.lpList.map(l => {
    const parts = R.pairs.filter(p => p.lp === l.lp).map(p => { const s = R.bySy.get(p.key); return {key:p.key, old:s ? s.old : null, part:p.part}; }).sort((a,b) => coll.compare(a.key, b.key));
    const names = [];
    for (const o of l.owners) for (const n of splitNames(o)) if (!names.some(x => normName(x) === normName(n))) names.push(n);
    return {
      lp:l.lp, ext:l.ext, parts, names, types:l.types,
      khatas:[...new Set(l.recs.map(r => r.khata).filter(Boolean))],
      err: l.ext === null || R.errKeys.lp.has(l.lp) || [...l.sys].some(k => R.errKeys.sy.has(k)),
      govt: l.types.some(t => GOVT.test(t)) || l.owners.some(o => GOVT.test(o))
    };
  });
}
function buildNotices(){
  if (!state.result) return;
  const c = cfg(), infos = lpInfos(state.result);
  const sk = {err:0, govt:0, noOwner:0};
  const use = infos.filter(i => {
    if (c.skipErr && i.err){ sk.err++; return false; }
    if (c.skipGovt && i.govt){ sk.govt++; return false; }
    if (!i.names.length){ sk.noOwner++; return false; }
    return true;
  });
  let list = [];
  if (c.mode === 'lp'){
    list = use.map(i => ({id:'lp:' + i.lp, names:i.names, khatas:i.khatas, lps:[i]}));
  } else {
    const by = new Map();
    for (const i of use) for (const n of i.names){
      const k = normName(n);
      if (!by.has(k)) by.set(k, {id:'ow:' + k, names:[n], khatas:new Set(), lps:[]});
      const g = by.get(k); g.lps.push(i); i.khatas.forEach(x => g.khatas.add(x));
    }
    list = [...by.values()].map(g => ({...g, khatas:[...g.khatas]})).sort((a,b) => coll.compare(a.names[0], b.names[0]));
  }
  list.forEach((n, i) => { n.no = c.prefix + String(c.start + i).padStart(3, '0'); });
  state.notices = list; state.skipped = sk;
  if (state.cur >= list.length) state.cur = 0;
  renderNoticeList(); renderPreview(); saveCfg();
}
function selected(){ return state.notices.filter(n => !state.off.has(n.id)); }
function renderNoticeList(){
  const q = $('n-q').value.trim().toLowerCase(), sk = state.skipped, sel = selected();
  const parts = [`<b>${state.notices.length}</b> notice${state.notices.length === 1 ? '' : 's'} ready, <b>${sel.length}</b> ticked for printing.`];
  const left = [];
  if (sk.err) left.push(`${sk.err} LP${sk.err>1?'s':''} with errors`);
  if (sk.govt) left.push(`${sk.govt} Government LP${sk.govt>1?'s':''}`);
  if (sk.noOwner) left.push(`${sk.noOwner} LP${sk.noOwner>1?'s':''} with no pattadar name`);
  if (left.length) parts.push('Left out: ' + left.join(', ') + '.');
  $('n-status').innerHTML = parts.join(' ');
  $('n-status').className = 'status' + (left.length && !state.notices.length ? '' : ' ok');
  const shown = state.notices.map((n, idx) => ({n, idx})).filter(({n}) => !q || (n.no + ' ' + n.names.join(' ') + ' ' + n.lps.map(l => 'lp ' + l.lp + ' ' + l.parts.map(p => p.key).join(' ')).join(' ')).toLowerCase().includes(q));
  $('n-list').innerHTML = shown.length ? shown.map(({n, idx}) => {
    const ext = n.lps.reduce((a, l) => a + (l.ext || 0), 0);
    const sys = [...new Set(n.lps.flatMap(l => l.parts.map(p => p.key)))];
    return `<div class="nitem${idx === state.cur ? ' cur' : ''}" role="listitem" data-idx="${idx}">
      <input type="checkbox" aria-label="Print notice ${esc(n.no)}" data-id="${esc(n.id)}"${state.off.has(n.id) ? '' : ' checked'}>
      <div><b>${esc(n.names.join(', '))}</b><div class="meta">LP ${esc(n.lps.map(l => l.lp).join(', '))} · Sy.No ${esc(sys.join(', '))} · ${acStr(ext)} Ac</div></div>
      <span class="no">${esc(n.no)}</span></div>`;
  }).join('') : `<div class="nitem"><span></span><span class="muted">${state.notices.length ? 'No notice matches the search.' : 'No notices yet. Clear the errors in step 3 or untick "Leave out LPs that still have errors".'}</span><span></span></div>`;
  renderPay();
  $('n-reg').disabled = pay.busy || !state.notices.length;
}
function noticeHTML(n, c, clean){
  const V = esc(c.village), names = n.names.map(esc).join(', ');
  const vil = c.village ? V : blank('', 90);
  let rows = '', sno = 0, totAc = 0;
  for (const l of n.lps){
    totAc += l.ext || 0;
    const span = Math.max(1, l.parts.length);
    const type = esc(l.types.join(', ') || '–');
    (l.parts.length ? l.parts : [{key:'–', old:null, part:null}]).forEach((p, i) => {
      sno++;
      rows += `<tr><td>${sno}</td><td>${esc(p.key)}</td><td>${acStr(p.old)}</td><td>${acStr(p.part)}</td>` +
        (i === 0 ? `<td rowspan="${span}"><b>${esc(l.lp)}</b></td><td rowspan="${span}"><b>${acStr(l.ext)}</b></td><td rowspan="${span}">${haStr(l.ext)}</td><td rowspan="${span}">${type}</td>` : '') + '</tr>';
    });
  }
  rows += `<tr class="tot"><td colspan="5" style="text-align:right">${bi('మొత్తం','Total')}</td><td>${acStr(totAc)}</td><td>${haStr(totAc)}</td><td></td></tr>`;
  const joint = c.mode === 'owner' ? n.lps.filter(l => l.names.length > 1).map(l => `LP ${esc(l.lp)}: ${l.names.filter(x => normName(x) !== normName(n.names[0])).map(esc).join(', ')}`) : [];
  const days = c.days ? esc(c.days) : blank('', 30);
  const auth = c.auth ? esc(c.auth) : blank('', 120);
  const lpNos = n.lps.map(l => esc(l.lp)).join(', ');
  return `<article class="notice lang-${c.lang}">${clean ? '' : '<div class="pvmark" aria-hidden="true"><span>PREVIEW</span><span>ప్రివ్యూ · raghuslogiclab.com</span></div>'}
  <div class="gov">
    <div class="l1">${bi('ఆంధ్రప్రదేశ్ ప్రభుత్వము','GOVERNMENT OF ANDHRA PRADESH')}</div>
    <div class="l2">${bi('సర్వే, సెటిల్‌మెంట్స్ మరియు భూ రికార్డుల శాఖ','Department of Survey, Settlements and Land Records')}</div>
    <div class="l3">${bi(`${c.mandal ? esc(c.mandal) : blank('',70)} మండలం, ${c.district ? esc(c.district) : blank('',70)} జిల్లా`, `${c.mandal ? esc(c.mandal) : blank('',70)} Mandal, ${c.district ? esc(c.district) : blank('',70)} District`)}</div>
  </div>
  <div class="ttl">
    <div class="te1 t">ఆంధ్రప్రదేశ్ సర్వే మరియు సరిహద్దుల చట్టం, 1923 లోని సెక్షన్ 9(2) ప్రకారం నోటీసు</div>
    <div class="en1 e">NOTICE UNDER SECTION 9(2) OF THE ANDHRA PRADESH SURVEY AND BOUNDARIES ACT, 1923</div>
    <div class="small">${bi('భూముల రీసర్వే','Land Resurvey')}</div>
  </div>
  <div class="meta">
    <div><b>${bi('నోటీసు సంఖ్య','Notice No.')}:</b> ${esc(n.no)}</div>
    <div><b>${bi('తేదీ','Date')}:</b> ${blank(c.date, 80)}</div>
    <div><b>${bi('గ్రామం','Village')}:</b> ${vil}</div>
  </div>
  <div class="to">
    <div><b>${bi('గ్రహీత','To')}:</b> <span class="nm">${names}</span></div>
    <div>${bi('ఖాతా సంఖ్య','Khata No.')}: ${blank(n.khatas.join(', '), 60)} &nbsp;·&nbsp; ${bi('ఎల్.పి. సంఖ్య','LP No.')}: ${lpNos} &nbsp;·&nbsp; ${bi('గ్రామం','Village')}: ${vil}</div>
  </div>
  <p class="t">${vil} గ్రామములో ఆంధ్రప్రదేశ్ సర్వే మరియు సరిహద్దుల చట్టం, 1923 ప్రకారం భూముల రీసర్వే నిర్వహించడమైనది. సదరు చట్టంలోని సెక్షన్ 9(1) ప్రకారం సర్వే అధికారి నిర్ణయించిన మీ భూమి సరిహద్దులు మరియు విస్తీర్ణం వివరాలు క్రింద ఇవ్వబడినవి.</p>
  <p class="e">Resurvey of lands in ${vil} village has been carried out under the Andhra Pradesh Survey and Boundaries Act, 1923. The boundaries and extent of your land, as decided by the survey officer under Section 9(1) of the Act, are given below.</p>
  <table>
    <colgroup><col style="width:6%"><col style="width:12%"><col style="width:12%"><col style="width:14%"><col style="width:11%"><col style="width:13%"><col style="width:12%"><col style="width:20%"></colgroup>
    <thead><tr>
      <th><span class="t">క్ర.సం.</span><span class="e">S.No</span></th>
      <th><span class="t">పాత సర్వే నం.</span><span class="e">Old Sy.No</span></th>
      <th><span class="t">పాత విస్తీర్ణం (ఎ.)</span><span class="e">Old extent (Ac)</span></th>
      <th><span class="t">ఎల్.పి.లో చేరిన భాగం (ఎ.)</span><span class="e">Part in this LP (Ac)</span></th>
      <th><span class="t">ఎల్.పి. నం.</span><span class="e">LP No</span></th>
      <th><span class="t">ఎల్.పి. విస్తీర్ణం (ఎ.)</span><span class="e">LP extent (Ac)</span></th>
      <th><span class="t">విస్తీర్ణం (హె.)</span><span class="e">Extent (Ha)</span></th>
      <th><span class="t">భూమి వర్గీకరణ</span><span class="e">Classification</span></th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>
  ${joint.length ? `<p>${bi('ఉమ్మడి పట్టాదారులు','Joint pattadars')}: ${joint.join('; ')}</p>` : ''}
  <p class="t">పై వివరాలపై మీకు ఏదైనా అభ్యంతరం ఉన్నట్లయితే, ఈ నోటీసు అందిన తేదీ నుండి ${days} రోజులలోపు సదరు చట్టంలోని సెక్షన్ 11 ప్రకారం ${auth} వారికి అప్పీలు దాఖలు చేసుకొనవచ్చును. నిర్ణీత గడువులోపు అప్పీలు దాఖలు కానిచో, పై వివరాలను మీరు అంగీకరించినట్లుగా భావించి తుది రికార్డులు తయారు చేయబడును. అప్పీలుతో పాటు మీ పట్టాదారు పాసు పుస్తకము, దస్తావేజులు మరియు ఇతర ఆధారాల నకళ్ళు జతపరచగలరు.</p>
  <p class="e">If you have any objection to the above details, you may file an appeal under Section 11 of the Act before the ${auth} within ${days} days from the date of receipt of this notice. If no appeal is filed within this period, the above details will be treated as accepted by you and the final records will be prepared accordingly. Please enclose copies of your pattadar passbook, title deeds and other supporting documents with the appeal.</p>
  <div class="sig">
    <div><b>${blank(c.vs, 100)}</b>${bi('గ్రామ సర్వేయర్','Village Surveyor')}</div>
    <div><b>${blank(c.vro, 100)}</b>${bi('గ్రామ రెవెన్యూ అధికారి','Village Revenue Officer')}</div>
    <div><b>${blank(c.officer, 100)}</b>${bi('సర్వే అధికారి','Survey Officer')}, ${esc(c.desig)}</div>
  </div>
  <div class="cut"><div class="ack">
    <div class="h">${bi('నోటీసు అందినట్లు రశీదు','ACKNOWLEDGEMENT')}</div>
    <div>${bi(`నోటీసు సంఖ్య ${esc(n.no)} (ఎల్.పి. సంఖ్య ${lpNos}, ${vil} గ్రామం) నాకు అందినది.`, `I have received Notice No. ${esc(n.no)} (LP No. ${lpNos}, ${vil} village).`)}</div>
    <div class="ln"><span>${bi('పేరు','Name')}:</span><span>${bi('సంతకం / వేలిముద్ర','Signature / Thumb impression')}:</span><span>${bi('తేదీ','Date')}:</span><span>${bi('మొబైల్','Mobile')}:</span></div>
    <div class="modes"><b>${bi('అందజేసిన విధానం','Mode of service')}:</b> <span>☐ ${bi('స్వయంగా','In person')}</span><span>☐ ${bi('రిజిస్టర్డ్ పోస్ట్','RPAD')}</span><span>☐ ${bi('అతికించుట','Affixture')}</span><span>☐ ${bi('వాట్సాప్ / ఎస్.ఎం.ఎస్.','WhatsApp / SMS')}</span></div>
    <div class="ln"><span>${bi('అందజేసిన వారు','Served by')} (VRO / VS):</span><span>${bi('సంతకం','Signature')}:</span></div>
  </div></div>
  ${c.rll ? '<div class="rll">© RLL – RaghusLogicLab</div>' : ''}
</article>`;
}
function renderPreview(){
  const n = state.notices[state.cur];
  $('pv-title').textContent = n ? `Preview · ${n.no} (${state.cur + 1} of ${state.notices.length})` : 'Preview';
  $('pv-scale').innerHTML = n ? noticeHTML(n, cfg()) : '<div class="notice"><p class="muted">No notice to show.</p></div>';
  $('pv-prev').disabled = state.cur <= 0; $('pv-next').disabled = state.cur >= state.notices.length - 1;
  fitPreview();
}
function fitPreview(){
  const box = $('pv-box'), sc = $('pv-scale'), el = sc.firstElementChild;
  if (!el) return;
  const s = Math.min(1, (box.clientWidth - 20) / el.offsetWidth);
  sc.style.transform = `scale(${s})`;
  box.style.height = Math.ceil(el.offsetHeight * s + 20) + 'px';
}
function saveCfg(){ try { const o = {}; NFIELDS.forEach(id => o[id] = $(id).value); localStorage.setItem(STORE, JSON.stringify(o)); } catch (e) {} }
function loadCfg(){ try { const o = JSON.parse(localStorage.getItem(STORE) || 'null'); if (o) NFIELDS.forEach(id => { if (o[id] != null && $(id)) $(id).value = o[id]; }); } catch (e) {} }

/* ---------- paid downloads (rll-pay worker, /rs/*) ---------- */
const DAYMS = 86400000, PENDING = 'rll.rs.pending', PAID = 'rll.rs.paid', ADMTOK = 'rll.rs.admintok', ENC_V = '1';
const pay = { price: null, mrp: null, ready: false, admin: null, busy: false, pro: null };
const PCFG = window.RLL_PAY_CONFIG || {};
const TEST = /[?&]paytest=1(&|$)/.test(location.search);
const API = String((TEST ? PCFG.testApiUrl : PCFG.apiUrl) || PCFG.apiUrl || '').trim().replace(/\/+$/, '');
const wait = ms => new Promise(r => setTimeout(r, ms));
const OFFER = window.RLL_OFFER || {pct:0, code:'', price: r => r};
const rupees = n => OFFER.rupees ? OFFER.rupees(n) : '₹' + Number(n).toLocaleString('en-IN');
const effPrice = () => OFFER.price(pay.price);
function jget(k){ try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e){ return null; } }
function jset(k, v){ try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function api(path, o = {}){
  const h = {'Content-Type':'application/json'};
  if (o.token) h.Authorization = 'Bearer ' + o.token;
  return fetch(API + path, {method: o.body ? 'POST' : 'GET', headers: h, body: o.body ? JSON.stringify(o.body) : undefined, cache:'no-store'}).then(r => r.json());
}
async function fileFp(buf){
  try { const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf)); return [...d.slice(0, 10)].map(b => b.toString(16).padStart(2, '0')).join(''); }
  catch (e){ let h = 5381; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 7) h = ((h << 5) + h + b[i]) | 0; return 'h' + (h >>> 0).toString(36) + b.length.toString(36); }
}
const hexBytes = h => { const o = new Uint8Array(h.length / 2); for (let i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16); return o; };
async function unlockPro(keyHex){
  if (pay.pro) return pay.pro;
  if (!/^[0-9a-f]{64}$/.test(String(keyHex || ''))) throw new Error('No unlock key');
  if (!(window.crypto && crypto.subtle)) throw new Error('This browser cannot open the download. Please use Chrome.');
  const r = await fetch('pro.enc?v=' + ENC_V, {cache:'no-cache'});
  if (!r.ok) throw new Error('Could not load the download module.');
  const buf = await r.arrayBuffer();
  const key = await crypto.subtle.importKey('raw', hexBytes(keyHex), 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv:new Uint8Array(buf.slice(0, 12))}, key, buf.slice(12));
  (new Function(new TextDecoder().decode(plain)))();
  pay.pro = window.RS_PRO({state, $, opts, rowList, SEV_LABEL, STATUS, baseName, selected, cfg, noticeHTML, acStr, haStr, download, XLSX_MIME});
  return pay.pro;
}

/* A payment covers the village file it was made for, and corrected versions of the same village
   (at least 60% of its survey numbers with the same old extent) for 24 hours in this browser. */
function paidList(){ const now = Date.now(); return (jget(PAID) || []).filter(p => p && p.orderId && now - p.at < DAYMS); }
function paidEntry(){
  if (!state.fp) return null;
  const mine = new Set(state.sig);
  return paidList().find(p => {
    if ((p.fps || []).includes(state.fp)) return true;
    if (mine.size < 3 || !p.sig || !p.sig.length) return false;
    let same = 0; for (const k of p.sig) if (mine.has(k)) same++;
    return same / Math.max(mine.size, p.sig.length) >= 0.6;
  }) || null;
}
function addPaid(orderId, village){
  const l = paidList(), old = l.find(p => p.orderId === orderId);
  const fps = [...new Set([...(old && old.fps || []), state.fp].filter(Boolean))].slice(-12);
  const rest = l.filter(p => p.orderId !== orderId);
  rest.push({orderId, fps, sig: state.sig.slice(0, 3000), village: village || $('n-village').value.trim(), at: old ? old.at : Date.now()});
  jset(PAID, rest.slice(-20));
}
function waitPaid(orderId, seconds){
  const until = Date.now() + seconds * 1000;
  return (function loop(){
    return api('/rs/status?order=' + encodeURIComponent(orderId)).then(s => {
      if (s && (s.key || s.status === 'expired' || s.status === 'used_up')) return s;
      if (Date.now() > until) return s || {};
      return wait(3000).then(loop);
    }, () => Date.now() > until ? {} : wait(3000).then(loop));
  })();
}
let checkoutLoading = null;
function loadCheckout(){
  if (typeof window.Razorpay === 'function') return Promise.resolve();
  if (!checkoutLoading) checkoutLoading = new Promise((res, rej) => {
    const sc = document.createElement('script'); sc.src = 'https://checkout.razorpay.com/v1/checkout.js';
    sc.onload = () => typeof window.Razorpay === 'function' ? res() : rej(new Error('checkout_missing'));
    sc.onerror = () => rej(new Error('Could not open the payment window. Check your internet connection.'));
    document.head.appendChild(sc);
  }).catch(e => { checkoutLoading = null; throw e; });
  return checkoutLoading;
}
/* the statement is kept in this browser (IndexedDB) while paying, so a reload after PhonePe / GPay can finish */
function idb(mode, fn){
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no idb'));
    const o = indexedDB.open('rll-resurvey', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('f');
    o.onerror = () => rej(o.error);
    o.onsuccess = () => { const tx = o.result.transaction('f', mode), q = fn(tx.objectStore('f')); tx.oncomplete = () => { res(q && q.result); o.result.close(); }; tx.onerror = () => rej(tx.error); };
  });
}
const keepFile = () => idb('readwrite', st => st.put({name: state.sourceName, buf: state.fileBuf, sheet: state.sheet, hdr: state.headerRow}, 'pending')).catch(() => {});
const keptFile = () => idb('readonly', st => st.get('pending')).catch(() => null);
const dropFile = () => idb('readwrite', st => st.delete('pending')).catch(() => {});

function payMsg(html, ok){ const m = $('paymsg'); m.innerHTML = html || ''; m.hidden = !html; m.className = 'status' + (ok ? ' ok' : ''); }
async function payNow(action){
  const R = state.result;
  const o = await api('/rs/order', {body: {vid: window.RLLT && RLLT.vid ? RLLT.vid() : '', village: $('n-village').value.trim() || state.sourceName, code: OFFER.code || '', fp: state.fp, rows: R ? R.recs.length : 0, lps: R ? R.lpList.length : 0}});
  if (!o || !o.ok) throw new Error(o && o.error === 'not_set' ? 'Payments are being switched on. Please try again later.' : 'Could not start the payment (' + ((o && o.error) || 'error') + ').');
  jset(PENDING, {orderId: o.orderId, fp: state.fp, action, at: Date.now()});
  await keepFile(); await loadCheckout();
  const s = await new Promise(resolve => {
    let done = false; const finish = x => { if (!done){ done = true; resolve(x || {}); } };
    const rz = new window.Razorpay({
      key: o.keyId, order_id: o.orderId, amount: o.amount, currency: o.currency || 'INR',
      name: 'RaghusLogicLab', description: ('Resurvey 9(2) · ' + ($('n-village').value.trim() || 'village') + (o.pct ? ' · code ' + o.code + ' −' + o.pct + '%' : '')).slice(0, 60),
      theme: {color: '#00f0ff'},
      handler: resp => {
        payMsg('Confirming payment… <span class="te">చెల్లింపు నిర్ధారిస్తున్నాం…</span>', true);
        api('/rs/verify', {body: {orderId: o.orderId, paymentId: resp.razorpay_payment_id, signature: resp.razorpay_signature}})
          .then(v => v && v.key ? v : waitPaid(o.orderId, 90), () => waitPaid(o.orderId, 90)).then(finish);
      },
      modal: {ondismiss: () => waitPaid(o.orderId, 6).then(finish)}
    });
    rz.open();
  });
  if (!s.key){ payMsg('Payment not completed. If money was taken, keep this page open or come back to it: the downloads open as soon as Razorpay confirms. <span class="te">చెల్లింపు పూర్తి కాలేదు.</span>'); return null; }
  addPaid(o.orderId); jset(PENDING, null); dropFile();
  return s.key;
}
async function keyFor(action){
  if (pay.admin) return pay.admin.key;
  const p = paidEntry();
  if (p){
    const s = await api('/rs/status?order=' + encodeURIComponent(p.orderId)).catch(() => null);
    if (s && s.key){ addPaid(p.orderId, p.village); return s.key; }
  }
  if (!pay.ready) throw new Error('Online payment is not available right now. Please try again in a little while. <span class="te">చెల్లింపు ప్రస్తుతం అందుబాటులో లేదు.</span>');
  return await payNow(action);
}
async function paid(action){
  if (pay.busy) return;
  if (!state.result){ toast('Load a correlation statement first'); return; }
  if (state.isSample && !pay.admin){
    payMsg('The example village (Kondapalem) is only to look at. Load your own village statement in step 1 — checking and the notice preview are free; the downloads are ' + (pay.price ? priceTag() + ' per village' : 'paid') + '. <span class="te">మీ గ్రామ స్టేట్‌మెంట్ అప్‌లోడ్ చేయండి.</span>', true);
    $('h1s').scrollIntoView({behavior:'smooth', block:'start'});
    return;
  }
  pay.busy = true; renderPay();
  try {
    if (!(pay.pro && (pay.admin || paidEntry()))){
      const key = await keyFor(action);
      if (!key) return;
      await unlockPro(key);
    }
    doAction(action);
  } catch (e){ console.error(e); payMsg('✖ ' + (e && e.message ? e.message : e)); }
  finally { pay.busy = false; renderPay(); }
}
function doAction(action){
  const P = pay.pro;
  if (action === 'xlsx') P.xlsx();
  else if (action === 'csv') P.csv();
  else if (action === 'register') P.register();
  else if (action === 'print'){ if (!P.print()) toast('Tick at least one notice'); }
  else if (action === 'copy'){
    const t = P.tsv();
    navigator.clipboard.writeText(t).then(() => { toast('Problems copied. Paste into Excel or WhatsApp.'); $('copybox').hidden = true; },
      () => { const b = $('copybox'); b.value = t; b.hidden = false; b.focus(); b.select(); toast('Select all in the box below and copy'); });
  }
  if (window.RLLT && RLLT.track && !state.isSample) try { RLLT.track('Resurvey ' + action + ' · ' + ($('n-village').value.trim() || state.sourceName)); } catch (e) {}
  if (!pay.admin) payMsg('✔ Downloads are open for this village for 24 hours on this phone or computer — corrected versions of the same statement too. <span class="te">ఈ గ్రామానికి 24 గంటలు డౌన్‌లోడ్‌లు ఉచితం.</span>', true);
}
/* back from PhonePe / GPay: finish a paid order */
async function resume(){
  const p = jget(PENDING);
  if (!p || !p.orderId || Date.now() - p.at > 2 * 3600000 || !API){ if (p) jset(PENDING, null); return; }
  payMsg('Checking your payment… <span class="te">మీ చెల్లింపు పరిశీలిస్తున్నాం…</span>', true);
  const s = await waitPaid(p.orderId, 25);
  if (!s.key){ payMsg('Your last payment was not confirmed yet. If money was taken, reopen this page in a few minutes — the downloads open once Razorpay confirms.'); return; }
  const kept = await keptFile();
  if (kept && kept.buf){
    await onFile(new File([kept.buf], kept.name || 'statement.xlsx'));
    if (kept.sheet && state.sheets.includes(kept.sheet) && kept.sheet !== state.sheet && currentGet){ state.sheet = kept.sheet; $('sheet').value = kept.sheet; loadRows(currentGet(kept.sheet), state.sourceName, false); }
    dropFile();
  }
  if (state.fp !== p.fp) state.fp = p.fp; // file not kept: still remember the order for the same statement
  addPaid(p.orderId); jset(PENDING, null);
  try { await unlockPro(s.key); } catch (e) {}
  renderPay();
  payMsg('✔ Payment received. Downloads are open for this village for 24 hours: press the button again. <span class="te">చెల్లింపు అందింది — మళ్ళీ బటన్ నొక్కండి.</span>', true);
}

/* ---------- prices + admin ---------- */
function adminToken(){
  const t = jget(ADMTOK) || jget('rll.fmb.admintok') || jget('rll.pahani.admintok'); if (t) return t;
  const s = jget('ap26.session'); return s && s.token && String(s.token).indexOf('demo.') !== 0 ? s.token : null;
}
async function loadConfig(){
  if (!API){ pay.ready = false; renderPay(); return; }
  try { const c = await api('/rs/config'); pay.ready = !!(c && c.ok && c.ready); pay.price = c && c.price; pay.mrp = c && c.mrp; }
  catch (e){ pay.ready = false; }
  renderPay();
}
async function loadAdmin(tok){
  tok = tok || adminToken();
  if (!tok || !API) return false;
  try {
    const r = await api('/rs/admin', {token: tok});
    if (r && r.ok && r.admin){ pay.admin = {token: tok, key: r.key, email: r.email}; pay.price = r.price; pay.mrp = r.mrp; pay.ready = true; if (OFFER.mountAdmin) OFFER.mountAdmin($('cpadmin'), {api, token: tok}); }
    else { pay.admin = null; if (jget(ADMTOK) === tok) jset(ADMTOK, null); }
  } catch (e){ pay.admin = null; }
  renderPay(); return !!pay.admin;
}
function priceTag(){ const p = effPrice(); return pay.price ? `${pay.mrp > p ? `<s>${rupees(pay.mrp)}</s> ` : ''}${rupees(p)}` : ''; }
function renderPay(){
  const ep = effPrice(), off = pay.mrp > ep ? Math.round((1 - ep / pay.mrp) * 100) : 0;
  $('price').innerHTML = pay.admin ? '<b>Admin</b> <span class="muted">· downloads are free for you</span>'
    : pay.price ? `${pay.mrp > ep ? `<s>${rupees(pay.mrp)}</s>` : ''}${OFFER.pct && ep < pay.price ? `<span class="was">${rupees(pay.price)}</span>` : ''}<b>${rupees(ep)}</b><span class="per">per village${OFFER.pct ? ' with code ' + esc(OFFER.code) : ''}</span>${off ? `<span class="off">${off}% OFF</span>` : ''}`
    : `<span class="muted">${API ? (pay.ready === false && pay.price === null ? 'Loading price…' : 'Payments not available right now') : 'Payments not set up'}</span>`;
  const unlocked = !!pay.admin || (!state.isSample && !!paidEntry());
  const tag = unlocked || state.isSample ? '' : (pay.price ? ` <span class="ptag">${priceTag()}</span>` : '');
  $('btn-xlsx').innerHTML = 'Download check report (Excel)' + tag;
  $('n-reg').innerHTML = 'Notice register (Excel) <span class="te">రిజిస్టర్</span>' + tag;
  const sel = selected().length;
  $('n-print').innerHTML = `Print / Save as PDF (${sel}) <span class="te">ప్రింట్</span>` + tag;
  const badge = $('unlockstate');
  if (pay.admin) badge.innerHTML = '🔑 Admin · all downloads free';
  else if (state.isSample) badge.innerHTML = `👀 Example village · load your own statement to download${pay.price ? ' · ' + priceTag() + ' per village' : ''}`;
  else if (paidEntry()){ const p = paidEntry(); badge.innerHTML = `✔ Paid · open until ${new Date(p.at + DAYMS).toLocaleString('en-IN', {hour:'2-digit', minute:'2-digit', day:'numeric', month:'short'})}`; }
  else badge.innerHTML = pay.price ? `🔒 Downloads for this village: ${priceTag()} · one payment` : '🔒 Downloads need a payment';
  badge.className = 'unlock ' + (unlocked ? 'on' : 'off');
  [$('btn-xlsx'), $('btn-csv'), $('btn-copy'), $('n-reg')].forEach(b => b.disabled = pay.busy || !state.result);
  $('n-print').disabled = pay.busy || !sel;
  $('adminbar').hidden = !pay.admin;
  if (pay.admin){
    $('adm-who').textContent = pay.admin.email || 'admin';
    if (document.activeElement !== $('adm-price')) $('adm-price').value = pay.price ?? '';
    if (document.activeElement !== $('adm-mrp')) $('adm-mrp').value = pay.mrp ?? '';
  }
}
$('adm-open').addEventListener('click', () => {
  if (pay.admin){ $('adminbar').scrollIntoView({behavior:'smooth', block:'center'}); return; }
  $('adminlogin').hidden = !$('adminlogin').hidden; if (!$('adminlogin').hidden) $('adm-pass').focus();
});
$('adm-login').addEventListener('click', async () => {
  const pw = $('adm-pass').value; if (!pw) return;
  $('adm-msg').textContent = 'Checking…';
  try {
    const r = await api('/dsc/admin/login', {body: {password: pw}});
    if (r && r.ok && r.token){
      jset(ADMTOK, r.token); $('adm-pass').value = '';
      if (await loadAdmin(r.token)){ $('adminlogin').hidden = true; $('adm-msg').textContent = ''; payMsg('✔ Admin mode: downloads are free for you and you can change the prices.', true); $('adminbar').scrollIntoView({behavior:'smooth', block:'center'}); }
      else $('adm-msg').textContent = 'Signed in, but these payments are not switched on in the worker yet.';
    } else $('adm-msg').textContent = r && r.error === 'locked' ? 'Too many wrong tries. Wait 15 minutes.' : r && r.error === 'bad_password' ? 'Wrong password.' + (r.left != null ? ' ' + r.left + ' tries left.' : '') : 'Could not sign in (' + ((r && r.error) || 'error') + ').';
  } catch (e){ $('adm-msg').textContent = 'Could not reach the server. Check internet and try again.'; }
});
$('adm-pass').addEventListener('keydown', e => { if (e.key === 'Enter') $('adm-login').click(); });
$('adm-save').addEventListener('click', async () => {
  const price = Number($('adm-price').value), mrp = Number($('adm-mrp').value);
  if (!(price >= 1 && price <= 100000)){ $('adm-pmsg').textContent = 'Offer price: ₹1 to ₹1,00,000.'; return; }
  if (!(mrp >= price && mrp <= 100000)){ $('adm-pmsg').textContent = 'Regular price must be at least the offer price.'; return; }
  $('adm-pmsg').textContent = 'Saving…';
  try {
    const r = await api('/rs/admin/config', {token: pay.admin.token, body: {price, mrp}});
    if (r && r.ok){ pay.price = r.price; pay.mrp = r.mrp; renderPay(); $('adm-pmsg').textContent = `✔ Saved. Customers now see ${rupees(r.mrp)} struck out and pay ${rupees(r.price)} per village.`; }
    else $('adm-pmsg').textContent = r && r.error === 'signed_out' ? 'Session ended — sign in again.' : 'Could not save (' + ((r && r.error) || 'error') + ').';
  } catch (e){ $('adm-pmsg').textContent = 'Could not reach the server.'; }
});
$('adm-out').addEventListener('click', () => { jset(ADMTOK, null); pay.admin = null; renderPay(); payMsg('Signed out of admin mode.', true); });

/* ---------- misc ---------- */
let toastTimer;
function toast(msg){ const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600); }
function setTab(t){ [['issues','t-issues','p-issues'],['sy','t-sy','p-sy'],['lp','t-lp','p-lp']].forEach(([k,tb,p]) => { $(tb).setAttribute('aria-selected', String(k===t)); $(p).hidden = k !== t; }); }

initSelects(); loadCfg();
if (!$('n-date').value) $('n-date').value = new Date().toISOString().slice(0,10);
const drop = $('drop');
['dragenter','dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave','drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) onFile(f); });
$('file').addEventListener('change', e => { const f = e.target.files[0]; if (f) onFile(f); e.target.value = ''; });
$('btn-sample').addEventListener('click', loadSample);
$('sheet').addEventListener('change', e => { if (!currentGet) return; state.sheet = e.target.value; loadRows(currentGet(state.sheet), state.sourceName, false); });
$('hdr').addEventListener('change', e => setHeader((Number(e.target.value)||1) - 1, true));
['u-old','u-new','tol-pct','tol-abs','name-thr','disp','fill'].forEach(id => $(id).addEventListener('change', run));
$('checkfilter').addEventListener('change', e => { state.check = e.target.value; renderIssues(); });
$('q').addEventListener('input', e => { state.q = e.target.value; renderIssues(); });
$('q-sy').addEventListener('input', renderSy); $('only-sy').addEventListener('change', renderSy);
$('q-lp').addEventListener('input', renderLp); $('only-lp').addEventListener('change', renderLp);
$('t-issues').addEventListener('click', () => setTab('issues'));
$('t-sy').addEventListener('click', () => setTab('sy'));
$('t-lp').addEventListener('click', () => setTab('lp'));
$('btn-csv').addEventListener('click', () => paid('csv'));
$('btn-xlsx').addEventListener('click', () => paid('xlsx'));
$('btn-template').addEventListener('click', () => {
  if (typeof XLSX === 'undefined'){ download('\ufeff' + TEMPLATE.map(r => r.join(',')).join('\r\n'), 'correlation-statement-template.csv', 'text/csv'); return; }
  const wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet(TEMPLATE);
  ws['!cols'] = TEMPLATE[0].map(h => ({wch: Math.max(12, h.length + 2)}));
  XLSX.utils.book_append_sheet(wb, ws, 'Correlation');
  download(XLSX.write(wb, {bookType:'xlsx', type:'array'}), 'correlation-statement-template.xlsx', XLSX_MIME);
});
$('btn-copy').addEventListener('click', () => paid('copy'));
NFIELDS.concat(['n-date','n-start','n-skiperr','n-skipgovt','n-rll']).forEach(id => $(id).addEventListener(/^(n-mode|n-lang|n-skiperr|n-skipgovt|n-rll|n-date)$/.test(id) ? 'change' : 'input', () => { if (id === 'n-mode') state.off = new Set(); buildNotices(); }));
$('n-q').addEventListener('input', renderNoticeList);
$('n-all').addEventListener('click', () => { state.off = new Set(); renderNoticeList(); });
$('n-none').addEventListener('click', () => { state.off = new Set(state.notices.map(n => n.id)); renderNoticeList(); });
$('n-list').addEventListener('change', e => { const id = e.target.dataset && e.target.dataset.id; if (!id) return; if (e.target.checked) state.off.delete(id); else state.off.add(id); renderNoticeList(); });
$('n-list').addEventListener('click', e => { if (e.target.tagName === 'INPUT') return; const it = e.target.closest('.nitem[data-idx]'); if (!it) return; state.cur = Number(it.dataset.idx); renderNoticeList(); renderPreview(); });
$('pv-prev').addEventListener('click', () => { if (state.cur > 0){ state.cur--; renderNoticeList(); renderPreview(); } });
$('pv-next').addEventListener('click', () => { if (state.cur < state.notices.length - 1){ state.cur++; renderNoticeList(); renderPreview(); } });
$('n-print').addEventListener('click', () => { if (!selected().length){ toast('Tick at least one notice'); return; } paid('print'); });
$('n-reg').addEventListener('click', () => paid('register'));
window.addEventListener('resize', fitPreview);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitPreview);

loadSample();
if (OFFER.mount) OFFER.mount($('offer'), {api, onchange: renderPay});
loadConfig().then(() => loadAdmin()).then(resume);
})();
