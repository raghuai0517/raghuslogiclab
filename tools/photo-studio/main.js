const TOOLS = { passport: Passport, card: Card, resize: Resize, form: Form, pdf: Pdf }; let tab = '';
function showTab(t) {
  if (!TOOLS[t]) t = 'passport'; const same = t === tab; tab = t;
  document.querySelectorAll('nav [data-tab]').forEach(b => { const on = b.dataset.tab === t; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && !same) b.parentNode.scrollTo({ left: b.offsetLeft - 40 }); });
  for (const k in TOOLS) $('t-' + k).hidden = k !== t;
  if (location.hash.slice(1) !== t) history.replaceState(null, '', '#' + t);
  if (!same) TOOLS[t].redraw();
}
for (const k in TOOLS) TOOLS[k].init();
document.querySelectorAll('nav [data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
document.querySelector('nav[role=tablist]').addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const k = Object.keys(TOOLS), n = k[(k.indexOf(tab) + d + k.length) % k.length]; showTab(n); document.querySelector(`[data-tab=${n}]`).focus(); });
addEventListener('hashchange', () => showTab(location.hash.slice(1)));
showTab(location.hash.slice(1));

let depth = 0; const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
addEventListener('dragenter', e => { if (hasFiles(e)) { depth++; document.body.classList.add('drop'); } });
addEventListener('dragleave', e => { if (hasFiles(e) && --depth <= 0) { depth = 0; document.body.classList.remove('drop'); } });
addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('drop', guard(async e => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; document.body.classList.remove('drop'); await TOOLS[tab].add([...e.dataTransfer.files]); }));
addEventListener('paste', guard(async e => { const f = [...(e.clipboardData ? e.clipboardData.files : [])]; if (f.length) { e.preventDefault(); await TOOLS[tab].add(f); } }));
addEventListener('resize', later(() => TOOLS[tab].redraw(), 200));
