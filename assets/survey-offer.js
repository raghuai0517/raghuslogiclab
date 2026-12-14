/* Survey tools offer code (FMB to DWG, Resurvey Correlation). © RLL – RaghusLogicLab.
   The visitor types a code (or opens the page with ?code=XXX); it is checked with the rll-pay worker
   (/coupon/check) as they type and remembered in this browser for all survey tools. The worker itself takes
   the % off when the order is made, so the discount can't be faked in the browser.
   Page API: RLL_OFFER.mount(el, {api, onchange}) · RLL_OFFER.pct · RLL_OFFER.code · RLL_OFFER.price(rupees)
             RLL_OFFER.mountAdmin(el, {api, token})                                                         */
(function () {
  'use strict';
  var KEY = 'rll.survey.code';
  var O = window.RLL_OFFER = { code: '', pct: 0 };
  var norm = function (c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 30); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  O.price = function (r) { return O.pct ? Math.round(r * (100 - O.pct)) / 100 : r; };
  O.rupees = function (n) { n = Number(n); return '₹' + (Math.round(n * 100) % 100 ? n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : n.toLocaleString('en-IN')); };
  function store(v) { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) {} }
  function stored() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }

  O.mount = function (el, opt) {
    el.innerHTML = '<div class="offer-row"><label class="offer-lab" for="offer-code">🎟️ Offer code <span class="te">ఆఫర్ కోడ్</span></label>' +
      '<div class="offer-in"><input id="offer-code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="30" placeholder="Enter code">' +
      '<button type="button" id="offer-x" class="offer-x" hidden aria-label="Remove offer code">✕</button></div></div>' +
      '<div class="offer-msg" id="offer-msg" role="status" aria-live="polite"></div>';
    var inp = el.querySelector('#offer-code'), msg = el.querySelector('#offer-msg'), x = el.querySelector('#offer-x');
    var seq = 0, timer = null;
    function set(code, pct, text, ok) {
      O.code = code; O.pct = pct;
      msg.innerHTML = text || ''; msg.className = 'offer-msg' + (ok ? ' ok' : text ? ' bad' : '');
      el.classList.toggle('on', pct > 0); x.hidden = !inp.value;
      if (opt.onchange) opt.onchange();
    }
    function check(v, quiet) {
      v = norm(v);
      if (!v) { set('', 0, ''); store(''); return; }
      if (v.length < 4) { set('', 0, ''); return; }
      var my = ++seq; if (!quiet) msg.textContent = 'Checking code…';
      opt.api('/coupon/check?code=' + encodeURIComponent(v)).then(function (r) {
        if (my !== seq) return;
        if (r && r.valid) { store(r.code); set(r.code, r.pct, '✔ <b>' + esc(r.code) + '</b> applied — <b>' + r.pct + '% OFF</b> the price below. <span class="te">కోడ్ వర్తించింది</span>', true); }
        else { if (stored() === v) store(''); set('', 0, quiet ? '' : '✖ This code is not valid. <span class="te">కోడ్ చెల్లదు</span>'); }
      }, function () { if (my === seq) set('', 0, quiet ? '' : 'Could not check the code. Check internet and try again.'); });
    }
    inp.addEventListener('input', function () {
      var p = inp.selectionStart; inp.value = inp.value.toUpperCase(); try { inp.setSelectionRange(p, p); } catch (e) {}
      x.hidden = !inp.value; clearTimeout(timer); timer = setTimeout(function () { check(inp.value); }, 450);
    });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { clearTimeout(timer); check(inp.value); } });
    x.addEventListener('click', function () { inp.value = ''; seq++; store(''); set('', 0, ''); inp.focus(); });
    var fromUrl = (location.search.match(/[?&]code=([^&#]+)/) || [])[1];
    var first = norm(fromUrl ? decodeURIComponent(fromUrl) : stored());
    if (first) { inp.value = first; x.hidden = false; check(first, !fromUrl); }
  };

  O.mountAdmin = function (el, opt) {
    el.innerHTML = '<b>🎟️ Offer code</b> <label>Code <input id="cp-code" type="text" maxlength="30" style="width:170px;text-transform:uppercase"></label>' +
      '<label>% off <input id="cp-pct" type="number" min="1" max="90" step="1" style="width:70px"></label>' +
      '<label><input id="cp-on" type="checkbox"> On</label> <button type="button" id="cp-save">Save code</button> <span class="muted" id="cp-msg">For both survey tools.</span>';
    var g = function (id) { return el.querySelector('#' + id); };
    opt.api('/coupon/admin', { token: opt.token }).then(function (r) {
      if (r && r.ok) { g('cp-code').value = r.code; g('cp-pct').value = r.pct; g('cp-on').checked = !!r.on; }
    }, function () {});
    g('cp-save').addEventListener('click', function () {
      var code = norm(g('cp-code').value), pct = Number(g('cp-pct').value);
      if (code.length < 4) { g('cp-msg').textContent = 'Code: at least 4 letters or digits.'; return; }
      if (!(pct >= 1 && pct <= 90)) { g('cp-msg').textContent = '% off: 1 to 90.'; return; }
      g('cp-msg').textContent = 'Saving…';
      opt.api('/coupon/admin', { token: opt.token, body: { code: code, pct: pct, on: g('cp-on').checked } }).then(function (r) {
        g('cp-msg').textContent = r && r.ok ? '✔ Saved: ' + r.code + ' = ' + r.pct + '% off, ' + (r.on ? 'ON' : 'OFF') + '.' : 'Could not save (' + ((r && r.error) || 'error') + ').';
      }, function () { g('cp-msg').textContent = 'Could not reach the server.'; });
    });
  };
})();
