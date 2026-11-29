/* AP DSC 2026 Notification widget — RaghusLogicLab
   Pink / black tiles: zone-wise vacancy search (zone, district, post, management) and notification search.
   Needs notice-data.js (window.DSCN) loaded first.
   Put any of these on a page:
     <div id="dscNoticeBar"></div>   short pink-black banner that links to the full section
     <section id="dscNotice" data-mode="embed"></section>   full widget (data-mode="page" on the standalone page)
   Filters can be preset in the URL: ?zone=4&post=sgt&mg=g&q=kurnool&tab=search&nq=age
   No cookies, no storage, nothing is sent anywhere except the optional RLLT page-event log. */
(function () {
  "use strict";
  var D = window.DSCN;
  if (!D || window.__dscNotice) return;
  window.__dscNotice = 1;

  var me = document.currentScript && document.currentScript.src;
  var BASE = me ? me.replace(/[^\/]*$/, "") : "../ap-dsc-2026-notification/";
  var PAGE = BASE + "index.html";
  var PDF = BASE + D.pdf;
  var ZR = ["", "I", "II", "III", "IV", "V", "VI"];
  var POSTS = D.posts;
  var SHORT = ["Lang-I", "Hindi", "English", "Maths", "PS", "BS", "Social", "PE"];

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(n) { return Number(n).toLocaleString("en-IN"); }
  function norm(s) { return String(s || "").toLowerCase().replace(/[.,()\/\-–]/g, " ").replace(/\s+/g, " ").trim(); }
  function isTe(w) { return /[\u0C00-\u0C7F]/.test(w); }
  /* Latin words match at the start of a word (age is not found in percentage); Telugu words match anywhere */
  function has(hay, w) { return isTe(w) ? hay.indexOf(w) >= 0 : (" " + hay).indexOf(" " + w) >= 0; }
  function reEsc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function sum(a, from, to) { var t = 0; for (var i = from; i <= to; i++) t += a[i]; return t; }
  function ev(kind, what) { try { if (window.RLLT) RLLT.ev(kind, what); } catch (e) {} }
  function today() {
    try { return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
    catch (e) { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  }
  function dmy(iso) { var p = iso.split("-"); return p[2] + "." + p[1] + "." + p[0]; }
  function days(a, b) { return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5); }

  /* value of one column for a district: i = 0..8, "sa" (SA total) or "all"; mg = both | g | m */
  function val(d, i, mg) {
    var g = d.g, m = d.m || [0, 0, 0, 0, 0, 0, 0, 0, 0], a = 0;
    function pick(arr) { return i === "all" ? sum(arr, 0, 8) : i === "sa" ? sum(arr, 0, 7) : arr[i]; }
    if (mg !== "m") a += pick(g);
    if (mg !== "g") a += pick(m);
    return a;
  }
  function postIdx(k) { if (k === "all" || k === "sa") return k; for (var i = 0; i < POSTS.length; i++) if (POSTS[i].k === k) return POSTS[i].i; return "all"; }
  function postLabel(k) { if (k === "all") return "All posts"; if (k === "sa") return "All School Assistant posts"; for (var i = 0; i < POSTS.length; i++) if (POSTS[i].k === k) return POSTS[i].n; return k; }
  function mgLabel(mg) { return mg === "g" ? "Govt / ZP / MP schools" : mg === "m" ? "Municipal schools" : "Govt / ZP / MP + Municipal"; }

  var TOT = { g: 0, m: 0, sa: 0, sgt: 0 };
  D.districts.forEach(function (d) {
    d.hay = norm(d.n + " " + d.k + " " + d.al) + " " + d.te;
    TOT.g += val(d, "all", "g"); TOT.m += val(d, "all", "m");
    TOT.sa += val(d, "sa", "both"); TOT.sgt += val(d, 8, "both");
  });
  TOT.all = TOT.g + TOT.m;

  /* ---------- state (URL presets) ---------- */
  var S = { zone: 0, post: "all", mg: "both", q: "", hide: false, sort: "order", view: "tiles", tab: "vac", nq: "", open: {} };
  try {
    var u = new URLSearchParams(location.search);
    var z = parseInt(u.get("zone"), 10); if (z >= 1 && z <= 6) S.zone = z;
    var p = u.get("post"); if (p && (p === "sa" || postIdx(p) !== "all")) S.post = p;
    var m = u.get("mg"); if (m === "g" || m === "m") S.mg = m;
    if (u.get("q")) S.q = u.get("q").slice(0, 60);
    if (u.get("nq")) { S.nq = u.get("nq").slice(0, 80); S.tab = "search"; }
    var t = u.get("tab"); if (/^(vac|search|dates|rules)$/.test(t || "")) S.tab = t;
  } catch (e) {}

  /* ---------- application status line ---------- */
  function status() {
    var t = today();
    if (t < D.applyFrom) return { hot: 0, txt: "Applications open on " + dmy(D.applyFrom) };
    if (t <= D.applyTo) {
      var left = days(t, D.applyTo);
      if (left === 0) return { hot: 1, txt: "Last day to apply — today, " + dmy(D.applyTo) };
      if (left === 1) return { hot: 1, txt: "Last date tomorrow — " + dmy(D.applyTo) };
      return { hot: 1, txt: left + " days left to apply · last date " + dmy(D.applyTo) };
    }
    for (var i = 0; i < D.schedule.length; i++) {
      var s = D.schedule[i];
      if (s.d && s.e && t >= s.d && t <= s.e) return { hot: 0, txt: "Now: " + s.t + " (till " + dmy(s.e) + ")" };
      if (s.d && s.d >= t) return { hot: 0, txt: "Applications closed · Next: " + s.t + " — " + dmy(s.d) };
    }
    return { hot: 0, txt: "Exams over · watch the official website for the key and merit list" };
  }

  /* ---------- CSS (scoped to .dn / .dnb, always pink on black) ---------- */
  var CSS = [
    ".dn,.dnb{--k:#0B0A0F;--k2:#141119;--k3:#1D1824;--ln:#3A2331;--pk:#FF4F9A;--pk2:#F0679B;--pkd:#B5195A;--tx:#F7F2F6;--mu:#B9ADBC;--hf:var(--f-head,'Archivo','Noto Sans','Noto Sans Telugu',system-ui,sans-serif);--bf:var(--f-body,'Noto Sans','Noto Sans Telugu',system-ui,sans-serif);color:var(--tx);font-family:var(--bf)}",
    ".dn *,.dnb *{box-sizing:border-box}",
    ".dnb{max-width:1180px;margin:4px auto 0;padding:0 16px}",
    ".dnb a.dnb-in{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;background:linear-gradient(100deg,#0B0A0F 0%,#1a0f17 60%,#2a0f1f 100%);border:1px solid var(--pkd);border-left:5px solid var(--pk);border-radius:12px;padding:10px 14px;text-decoration:none;color:var(--tx);box-shadow:0 6px 22px rgba(181,25,90,.18)}",
    ".dnb a.dnb-in:hover{border-color:var(--pk)}",
    ".dnb b{font:800 15px/1.2 var(--hf)}.dnb .dnb-s{color:var(--mu);font-size:13.5px}.dnb .dnb-go{margin-left:auto;color:var(--pk);font-weight:800;font-size:14px;white-space:nowrap}",
    ".dn-dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--pk);box-shadow:0 0 0 0 rgba(255,79,154,.7);animation:dnp 1.8s infinite;flex:none}",
    "@keyframes dnp{70%{box-shadow:0 0 0 9px rgba(255,79,154,0)}100%{box-shadow:0 0 0 0 rgba(255,79,154,0)}}",
    "@media (prefers-reduced-motion:reduce){.dn-dot{animation:none}}",
    ".dn-hot{color:#FFD1E5;background:rgba(255,79,154,.16);border:1px solid rgba(255,79,154,.5);border-radius:999px;padding:2px 10px;font-weight:700;font-size:13px}",
    ".dn{max-width:1180px;margin:8px auto 28px;padding:0 16px;scroll-margin-top:12px}",
    ".dn-box{background:var(--k);border:1px solid var(--ln);border-radius:18px;overflow:hidden;box-shadow:0 14px 40px rgba(11,10,15,.35)}",
    ".dn-hd{padding:20px 22px 16px;background:radial-gradient(120% 140% at 100% 0%,rgba(255,79,154,.22),transparent 55%),var(--k);border-bottom:1px solid var(--ln)}",
    ".dn-eye{font:700 12px/1.2 var(--hf);letter-spacing:.12em;text-transform:uppercase;color:var(--pk)}",
    ".dn-hd h2{font:800 clamp(22px,3.6vw,32px)/1.15 var(--hf);margin:8px 0 2px;color:#fff}",
    ".dn-te{color:var(--mu);font-weight:600;margin:0 0 10px;font-size:15px}",
    ".dn-ref{color:var(--mu);font-size:12.5px;margin:0 0 12px}",
    ".dn-stat{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 14px}",
    ".dn-facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(142px,1fr));gap:10px;margin:0 0 14px}",
    ".dn-fact{background:linear-gradient(160deg,var(--k3),var(--k2));border:1px solid var(--ln);border-radius:12px;padding:10px 12px}",
    ".dn-fact{min-width:0}.dn-fact b{display:block;font:800 21px/1.1 var(--hf);color:var(--pk);white-space:nowrap}.dn-fact span{font-size:12.5px;color:var(--mu)}",
    ".dn-acts{display:flex;flex-wrap:wrap;gap:8px}",
    ".dn-btn{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:8px 14px;border-radius:10px;border:1px solid var(--pk);background:var(--pk);color:#14060d;font:700 14px/1.2 var(--bf);text-decoration:none;cursor:pointer}",
    ".dn-btn:hover{background:#ff6aab}.dn-btn.ghost{background:transparent;color:var(--pk)}.dn-btn.ghost:hover{background:rgba(255,79,154,.1)}",
    ".dn-note{margin:12px 0 0;font-size:12.5px;color:var(--mu);border-left:3px solid var(--pkd);padding:4px 0 4px 10px}",
    ".dn-note b{color:var(--tx)}",
    ".dn-tabs{display:flex;overflow-x:auto;border-bottom:1px solid var(--ln);background:var(--k2);scrollbar-width:none}",
    ".dn-tabs::-webkit-scrollbar{display:none}",
    ".dn-tabs button{flex:1 0 auto;border:0;background:transparent;color:var(--mu);font:700 14.5px/1.2 var(--bf);padding:14px 16px;cursor:pointer;border-bottom:3px solid transparent;white-space:nowrap}",
    ".dn-tabs button small{display:block;font-weight:500;font-size:11.5px;margin-top:2px}",
    ".dn-tabs button[aria-selected=true]{color:#fff;border-bottom-color:var(--pk);background:linear-gradient(to bottom,transparent,rgba(255,79,154,.10))}",
    ".dn-pane{padding:18px 22px 22px}",
    ".dn-h3{font:800 16px/1.3 var(--hf);margin:0 0 10px;color:#fff}",
    ".dn-zones{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:10px;margin:0 0 16px}",
    ".dn-tile{position:relative;display:flex;flex-direction:column;justify-content:flex-start;align-items:flex-start;text-align:left;background:linear-gradient(160deg,var(--k3),var(--k2));border:1px solid var(--ln);border-radius:14px;padding:12px;color:var(--tx);cursor:pointer;font:inherit;transition:border-color .15s,transform .15s}",
    ".dn-tile:hover{border-color:var(--pk);transform:translateY(-1px)}",
    ".dn-tile .zn{font:800 13px/1.2 var(--hf);letter-spacing:.06em;text-transform:uppercase;color:var(--pk)}",
    ".dn-tile .big{display:block;font:800 26px/1.1 var(--hf);margin:6px 0 2px;color:#fff}",
    ".dn-tile .sm{display:block;font-size:12px;color:var(--mu);line-height:1.35}",
    ".dn-tile[aria-pressed=true]{background:var(--pk);border-color:var(--pk);color:#14060d}",
    ".dn-tile[aria-pressed=true] .zn,.dn-tile[aria-pressed=true] .big,.dn-tile[aria-pressed=true] .sm{color:#14060d}",
    ".dn-f{display:grid;grid-template-columns:minmax(0,1.4fr) repeat(3,minmax(0,1fr));gap:10px;margin:0 0 10px}",
    ".dn-f label{display:block;font-size:12px;font-weight:700;color:var(--mu);margin:0 0 4px;letter-spacing:.02em}",
    ".dn input[type=search],.dn select{width:100%;min-height:42px;border-radius:10px;border:1px solid var(--ln);background:var(--k2);color:var(--tx);font:500 15px/1.2 var(--bf);padding:8px 12px}",
    ".dn select option{background:#141119;color:#F7F2F6}",
    ".dn input[type=search]:focus,.dn select:focus,.dn button:focus-visible,.dn a:focus-visible,.dnb a:focus-visible{outline:2px solid var(--pk);outline-offset:2px}",
    ".dn-row2{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin:0 0 12px;font-size:13.5px;color:var(--mu)}",
    ".dn-row2 label{display:inline-flex;align-items:center;gap:6px;cursor:pointer}",
    ".dn-row2 input{accent-color:#FF4F9A;width:16px;height:16px}",
    ".dn-seg{display:inline-flex;border:1px solid var(--ln);border-radius:10px;overflow:hidden}",
    ".dn-seg button{border:0;background:transparent;color:var(--mu);font:700 13px/1 var(--bf);padding:9px 12px;cursor:pointer}",
    ".dn-seg button[aria-pressed=true]{background:var(--pk);color:#14060d}",
    ".dn-sp{flex:1}",
    ".dn-sum{background:linear-gradient(100deg,rgba(255,79,154,.14),transparent);border:1px solid var(--ln);border-left:4px solid var(--pk);border-radius:12px;padding:10px 14px;margin:0 0 14px;font-size:14.5px}",
    ".dn-sum b{color:var(--pk);font:800 20px/1 var(--hf)}",
    ".dn-dist{display:grid;grid-template-columns:repeat(auto-fill,minmax(178px,1fr));gap:10px}",
    ".dn-dist .dn-tile{cursor:default}.dn-dist .dn-tile:hover{transform:none}",
    ".dn-dist .te{display:block;font-size:12.5px;color:var(--mu);margin-top:1px}",
    ".dn-dist .nm{font:800 15px/1.25 var(--hf);color:#fff;display:block;padding-right:44px}",
    ".dn-dist .zb{position:absolute;top:10px;right:10px;font:800 11px/1 var(--hf);color:var(--pk);border:1px solid var(--pkd);border-radius:999px;padding:4px 7px}",
    ".dn-dist .zero{opacity:.55}",
    ".dn-dist .bd{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}",
    ".dn-chip{display:inline-block;font-size:11.5px;font-weight:700;color:#FFD1E5;background:rgba(255,79,154,.12);border:1px solid rgba(255,79,154,.35);border-radius:999px;padding:2px 8px}",
    ".dn-tw{overflow-x:auto;border:1px solid var(--ln);border-radius:12px}",
    ".dn table{border-collapse:collapse;width:100%;font-size:13.5px;min-width:860px}",
    ".dn th,.dn td{padding:8px 9px;text-align:right;border-bottom:1px solid #2a1d26;white-space:nowrap}",
    ".dn th{background:#1a1420;color:var(--mu);font-weight:700;font-size:12px;position:sticky;top:0}",
    ".dn th:first-child,.dn td:first-child{text-align:left;position:sticky;left:0;background:#0f0d13;z-index:1}",
    ".dn th:first-child{background:#1a1420;z-index:2}",
    ".dn td.zc{text-align:center;color:var(--pk);font-weight:700}",
    ".dn tr.dr{cursor:pointer}.dn tr.dr:hover td{background:#17121c}.dn tr.dr:hover td:first-child{background:#17121c}",
    ".dn .hl{background:rgba(255,79,154,.16)!important;color:#fff;font-weight:800}",
    ".dn td.z0{color:#5d5262}",
    ".dn tfoot td{font-weight:800;color:#fff;background:#1a1420!important;border-bottom:0}",
    ".dn tr.dx td{background:#120f16;text-align:left;white-space:normal;color:var(--mu);font-size:13px}",
    ".dn-empty{padding:18px;text-align:center;color:var(--mu);border:1px dashed var(--ln);border-radius:12px}",
    ".dn-tools{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;align-items:center}",
    ".dn-tools input{flex:1 1 260px;min-height:38px;border-radius:10px;border:1px solid var(--ln);background:var(--k2);color:var(--tx);padding:6px 10px;font-size:13px}",
    ".dn-chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 14px}",
    ".dn-chips button{border:1px solid var(--ln);background:var(--k2);color:var(--tx);border-radius:999px;padding:6px 12px;font:600 13px/1.2 var(--bf);cursor:pointer}",
    ".dn-chips button:hover{border-color:var(--pk);color:var(--pk)}",
    ".dn-cnt{font-size:13px;color:var(--mu);margin:0 0 10px}",
    ".dn-cl{display:grid;gap:10px}",
    ".dn-card{background:linear-gradient(160deg,var(--k3),var(--k2));border:1px solid var(--ln);border-radius:14px;padding:14px 16px}",
    ".dn-card h4{margin:0 0 6px;font:800 16px/1.3 var(--hf);color:#fff;display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 10px}",
    ".dn-card h4 .te{font:600 13px/1.3 var(--bf);color:var(--mu)}",
    ".dn-cno{font:800 11.5px/1 var(--hf);color:#14060d;background:var(--pk);border-radius:6px;padding:4px 7px;letter-spacing:.04em}",
    ".dn-card p{margin:0 0 6px;font-size:14.5px;line-height:1.55;color:#E9E1E8}",
    ".dn-card ul{margin:2px 0 6px;padding-left:20px;font-size:14.5px;line-height:1.55;color:#E9E1E8}",
    ".dn mark{background:#FF4F9A;color:#14060d;border-radius:3px;padding:0 2px}",
    ".dn-ans{border:1px solid var(--pk);background:linear-gradient(120deg,rgba(255,79,154,.22),rgba(11,10,15,.6));border-radius:14px;padding:14px 16px;margin:0 0 12px}",
    ".dn-ans .k{font:700 12px/1.2 var(--hf);letter-spacing:.1em;text-transform:uppercase;color:var(--pk)}",
    ".dn-ans .v{font:800 28px/1.1 var(--hf);color:#fff;margin:6px 0 4px}",
    ".dn-ans p{margin:0 0 8px;color:#E9E1E8;font-size:14px}",
    ".dn-tl{list-style:none;margin:0;padding:0;display:grid;gap:10px}",
    ".dn-tl li{display:grid;grid-template-columns:150px 1fr auto;gap:12px;align-items:center;background:linear-gradient(160deg,var(--k3),var(--k2));border:1px solid var(--ln);border-radius:12px;padding:12px 14px}",
    ".dn-tl .d{font:800 14px/1.3 var(--hf);color:var(--pk)}",
    ".dn-tl .t{font-weight:600}.dn-tl .t small{display:block;color:var(--mu);font-weight:500}",
    ".dn-tl .st{font:800 11px/1 var(--hf);letter-spacing:.06em;text-transform:uppercase;border-radius:999px;padding:5px 9px;border:1px solid var(--ln);color:var(--mu)}",
    ".dn-tl li.now{border-color:var(--pk)}.dn-tl li.now .st{background:var(--pk);color:#14060d;border-color:var(--pk)}",
    ".dn-tl li.done{opacity:.6}",
    ".dn-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}",
    ".dn-grid .dn-card table{min-width:0;font-size:13.5px}",
    ".dn-grid .dn-card td,.dn-grid .dn-card th{position:static;background:transparent;padding:6px 4px;white-space:normal}",
    ".dn-grid .dn-card td:first-child,.dn-grid .dn-card th:first-child{background:transparent}",
    ".dn-lnk{background:none;border:0;padding:0;color:var(--pk);font:700 13px/1.4 var(--bf);cursor:pointer;text-decoration:underline}",
    ".dn-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}",
    "@media (max-width:860px){.dn-f{grid-template-columns:1fr 1fr}.dn-f>div:first-child{grid-column:1/-1}}",
    "@media (max-width:560px){.dn-hd,.dn-pane{padding-left:14px;padding-right:14px}.dn,.dnb{padding:0 10px}.dn-tl li{grid-template-columns:1fr auto}.dn-tl .d{grid-column:1/-1}.dn-dist{grid-template-columns:1fr 1fr}.dn-dist .nm{padding-right:0;font-size:14px}.dn-dist .zb{position:static;display:inline-block;margin-top:6px}.dnb .dnb-go{margin-left:0}}",
    "@media print{.dn-tabs,.dn-acts,.dn-tools,.dnb{display:none!important}.dn-box{box-shadow:none}}"
  ].join("\n");
  function addCss() {
    if (document.getElementById("dn-css")) return;
    var st = document.createElement("style"); st.id = "dn-css"; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  /* ---------- banner ---------- */
  function renderBar(host) {
    var s = status();
    host.className = "dnb";
    host.innerHTML = '<a class="dnb-in" href="#dscNotice"><span class="dn-dot" aria-hidden="true"></span>' +
      '<b>AP DSC 2026 Notification out · ' + num(TOT.all) + ' teacher posts</b>' +
      '<span class="dnb-s">' + esc(s.txt) + ' · <span lang="te">నోటిఫికేషన్ విడుదల</span></span>' +
      '<span class="dnb-go">Zone-wise vacancies ↓</span></a>';
    host.querySelector("a").addEventListener("click", function (e) {
      var t = document.getElementById("dscNotice");
      if (t) { e.preventDefault(); t.scrollIntoView({ behavior: "smooth", block: "start" }); }
    });
  }

  /* ---------- full widget ---------- */
  var root, mode;
  function renderMain(host) {
    root = host; mode = host.getAttribute("data-mode") || "embed";
    host.classList.add("dn");
    var s = status();
    var acts = '<a class="dn-btn" href="' + esc(D.site) + '" target="_blank" rel="noopener">Apply on official site ↗</a>' +
      '<a class="dn-btn ghost" href="' + esc(PDF) + '" download data-dl="pdf">Notification PDF ↓</a>' +
      (mode === "embed" ? '<a class="dn-btn ghost" href="' + esc(PAGE) + '">Open full page ↗</a>'
                        : '<a class="dn-btn ghost" href="../ap-dsc-2026/index.html">Practise: AP DSC 2026 Exam Hall →</a>');
    host.innerHTML =
      '<div class="dn-box">' +
      '<header class="dn-hd">' +
        '<div class="dn-eye">Notification · ' + esc(dmy("2026-11-05")) + ' · APTRT-2026</div>' +
        '<h2>AP DSC 2026 Notification</h2>' +
        '<p class="dn-te" lang="te">ఏపీ డీఎస్సీ 2026 నోటిఫికేషన్ – జోన్, జిల్లా, పోస్టు వారీగా ఖాళీలు</p>' +
        '<p class="dn-ref">' + esc(D.ref) + ' · ' + esc(D.go) + '</p>' +
        '<div class="dn-stat"><span class="dn-dot" aria-hidden="true"></span><span class="' + (s.hot ? "dn-hot" : "dn-ref") + '" style="margin:0">' + esc(s.txt) + '</span></div>' +
        '<div class="dn-facts">' +
          fact(num(TOT.all), "Total posts") + fact(num(TOT.sgt), "SGT posts") + fact(num(TOT.sa), "School Assistant") +
          fact(num(TOT.g), "Govt / ZP / MP") + fact(num(TOT.m), "Municipal") + fact("₹" + num(D.fee), "Fee per post") +
          fact(dmy(D.cbtFrom), "CBT from") +
        '</div>' +
        '<div class="dn-acts">' + acts + '</div>' +
        '<p class="dn-note"><b>Independent summary — not an official website.</b> RaghusLogicLab is not connected with the School Education Department or any government office. Figures are taken from the notification PDF; always check the official website <a href="' + esc(D.site) + '" target="_blank" rel="noopener" style="color:#FF4F9A">tet2dsc.apcfss.in</a> before you apply.</p>' +
      '</header>' +
      '<div class="dn-tabs" role="tablist" aria-label="Notification sections">' +
        tab("vac", "Zone-wise vacancies", "జోన్ వారీ ఖాళీలు") + tab("search", "Search notification", "నోటిఫికేషన్ శోధన") +
        tab("dates", "Schedule", "షెడ్యూల్") + tab("rules", "Eligibility", "అర్హతలు") +
      '</div>' +
      '<div class="dn-pane" id="dn-pane" role="tabpanel" aria-live="polite"></div>' +
      '</div>';
    host.querySelector(".dn-tabs").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-tab]"); if (!b) return;
      setTab(b.getAttribute("data-tab"));
    });
    host.querySelector(".dn-tabs").addEventListener("keydown", function (e) {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      var tabs = ["vac", "search", "dates", "rules"], i = tabs.indexOf(S.tab);
      i = (i + (e.key === "ArrowRight" ? 1 : 3)) % 4; setTab(tabs[i]);
      host.querySelector('button[data-tab="' + tabs[i] + '"]').focus();
    });
    host.addEventListener("click", function (e) {
      var a = e.target.closest("[data-dl]"); if (a) ev("download", a.getAttribute("data-dl") === "pdf" ? "AP DSC 2026 Notification PDF" : "AP DSC 2026 vacancies CSV");
      var g = e.target.closest("[data-go]");
      if (g) {
        var o = JSON.parse(g.getAttribute("data-go"));
        S.zone = o.zone || 0; S.post = o.post || "all"; S.q = o.q || ""; S.mg = "both"; S.hide = false; S.view = "tiles";
        setTab("vac"); root.scrollIntoView({ behavior: "smooth", block: "start" }); return;
      }
      var l = e.target.closest(".dn-lnk[data-q]");
      if (l) { S.nq = l.getAttribute("data-q"); setTab("search"); }
    });
    setTab(S.tab, true);
  }
  function fact(b, s) { return '<div class="dn-fact"><b>' + esc(b) + '</b><span>' + esc(s) + '</span></div>'; }
  function tab(k, en, te) { return '<button type="button" role="tab" data-tab="' + k + '" id="dn-t-' + k + '" aria-controls="dn-pane"><span>' + en + '</span><small lang="te">' + te + '</small></button>'; }
  function setTab(k, first) {
    S.tab = k;
    [].forEach.call(root.querySelectorAll(".dn-tabs button"), function (b) {
      var on = b.getAttribute("data-tab") === k; b.setAttribute("aria-selected", on ? "true" : "false"); b.tabIndex = on ? 0 : -1;
    });
    $("#dn-pane", root).setAttribute("aria-labelledby", "dn-t-" + k);
    if (k === "vac") paneVac(); else if (k === "search") paneSearch(); else if (k === "dates") paneDates(); else paneRules();
    if (!first) ev("open", "DSC notification: " + k);
  }

  /* ---------- tab 1: zone-wise vacancies ---------- */
  function paneVac() {
    var pane = $("#dn-pane", root);
    var postOpts = '<option value="all">All posts</option><option value="sgt">SGT – Secondary Grade Teacher</option><option value="sa">SA – all subjects</option>' +
      POSTS.filter(function (p) { return p.k !== "sgt"; }).map(function (p) { return '<option value="' + p.k + '">' + esc(p.s.replace("SA ", "SA – ")) + '</option>'; }).join("");
    pane.innerHTML =
      '<h3 class="dn-h3">Pick a zone <span style="color:#B9ADBC;font-weight:600" lang="te">· జోన్ ఎంచుకోండి</span></h3>' +
      '<div class="dn-zones" id="dn-zones"></div>' +
      '<div class="dn-f">' +
        '<div><label for="dn-q">Search district <span lang="te">(జిల్లా పేరు)</span></label><input type="search" id="dn-q" placeholder="e.g. Kurnool, Vizag, నెల్లూరు" autocomplete="off"></div>' +
        '<div><label for="dn-post">Post</label><select id="dn-post">' + postOpts + '</select></div>' +
        '<div><label for="dn-mg">Management</label><select id="dn-mg"><option value="both">Both (Govt + Municipal)</option><option value="g">Govt / ZP / MP schools</option><option value="m">Municipal schools</option></select></div>' +
        '<div><label for="dn-sort">Sort</label><select id="dn-sort"><option value="order">Notification order</option><option value="most">Most posts first</option><option value="az">District A–Z</option></select></div>' +
      '</div>' +
      '<div class="dn-row2"><label><input type="checkbox" id="dn-hide"> Hide districts with 0 posts</label><span class="dn-sp"></span>' +
        '<span class="dn-seg" role="group" aria-label="View"><button type="button" data-view="tiles">Tiles</button><button type="button" data-view="table">Full table</button></span></div>' +
      '<div class="dn-sum" id="dn-sum"></div>' +
      '<div id="dn-res"></div>' +
      '<div class="dn-tools"><button type="button" class="dn-btn ghost" id="dn-csv" data-dl="csv">Download this list (CSV / Excel)</button>' +
        '<button type="button" class="dn-btn ghost" id="dn-share">Copy link to this view</button><input id="dn-link" readonly hidden aria-label="Link to this view"></div>' +
      '<p class="dn-note">Teacher posts here are <b>district cadre</b>: you are selected against the posts of the district you apply for, with 95% for local candidates (clause 32.1). Zones (AP Local Cadres Order 2025) are shown only to group districts. Tap a row in the full table to see the Govt / Municipal split.</p>';
    $("#dn-q", pane).value = S.q; $("#dn-post", pane).value = S.post; $("#dn-mg", pane).value = S.mg;
    $("#dn-sort", pane).value = S.sort; $("#dn-hide", pane).checked = S.hide;
    $("#dn-q", pane).addEventListener("input", function () { S.q = this.value; drawVac(); });
    $("#dn-post", pane).addEventListener("change", function () { S.post = this.value; drawVac(); });
    $("#dn-mg", pane).addEventListener("change", function () { S.mg = this.value; drawVac(); });
    $("#dn-sort", pane).addEventListener("change", function () { S.sort = this.value; drawVac(); });
    $("#dn-hide", pane).addEventListener("change", function () { S.hide = this.checked; drawVac(); });
    pane.querySelector(".dn-seg").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; S.view = b.getAttribute("data-view"); drawVac(); });
    $("#dn-zones", pane).addEventListener("click", function (e) { var b = e.target.closest("button[data-z]"); if (!b) return; S.zone = +b.getAttribute("data-z"); drawVac(); });
    $("#dn-res", pane).addEventListener("click", function (e) {
      var r = e.target.closest("tr[data-k]"); if (!r) return;
      var k = r.getAttribute("data-k"); S.open[k] = !S.open[k]; drawVac();
    });
    $("#dn-res", pane).addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var r = e.target.closest("tr[data-k]"); if (!r) return; e.preventDefault();
      var k = r.getAttribute("data-k"); S.open[k] = !S.open[k]; drawVac();
      var again = $('#dn-res tr[data-k="' + k + '"]', root); if (again) again.focus();
    });
    $("#dn-csv", pane).addEventListener("click", csv);
    $("#dn-share", pane).addEventListener("click", share);
    drawVac();
  }

  function matchQ(d, q) {
    q = norm(q); if (!q) return true;
    return q.split(" ").every(function (w) { return has(d.hay, w); }) || d.te.indexOf(q) >= 0;
  }
  function filtered() {
    var pi = postIdx(S.post);
    var list = D.districts.filter(function (d) {
      if (S.zone && d.z !== S.zone) return false;
      if (!matchQ(d, S.q)) return false;
      if (S.hide && !val(d, pi, S.mg)) return false;
      return true;
    });
    if (S.sort === "most") list = list.slice().sort(function (a, b) { return val(b, pi, S.mg) - val(a, pi, S.mg); });
    else if (S.sort === "az") list = list.slice().sort(function (a, b) { return a.n.localeCompare(b.n); });
    return list;
  }

  function drawVac() {
    var pane = $("#dn-pane", root); if (!pane || S.tab !== "vac") return;
    var pi = postIdx(S.post);
    /* zone tiles */
    var zh = '<button type="button" class="dn-tile" data-z="0" aria-pressed="' + (S.zone === 0) + '"><span class="zn">All zones</span><span class="big">' +
      num(D.districts.reduce(function (t, d) { return t + val(d, pi, S.mg); }, 0)) + '</span><span class="sm">26 districts</span></button>';
    D.zones.forEach(function (z) {
      var ds = D.districts.filter(function (d) { return d.z === z.z; });
      var t = ds.reduce(function (a, d) { return a + val(d, pi, S.mg); }, 0);
      zh += '<button type="button" class="dn-tile" data-z="' + z.z + '" aria-pressed="' + (S.zone === z.z) + '" title="' + esc(ds.map(function (d) { return d.n; }).join(", ")) + '">' +
        '<span class="zn">' + z.n + ' <span lang="te" style="font-weight:600;letter-spacing:0">· ' + z.te + '</span></span><span class="big">' + num(t) + '</span>' +
        '<span class="sm">' + esc(ds.map(function (d) { return d.k === "asr" ? "ASR" : d.k === "konaseema" ? "Konaseema" : d.k === "nellore" ? "Nellore" : d.n; }).join(" · ")) + '</span></button>';
    });
    $("#dn-zones", pane).innerHTML = zh;
    [].forEach.call(pane.querySelectorAll(".dn-seg button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-view") === S.view ? "true" : "false"); });

    var list = filtered();
    var tot = list.reduce(function (a, d) { return a + val(d, pi, S.mg); }, 0);
    var tg = S.mg === "m" ? 0 : list.reduce(function (a, d) { return a + val(d, pi, "g"); }, 0);
    var tm = S.mg === "g" ? 0 : list.reduce(function (a, d) { return a + val(d, pi, "m"); }, 0);
    var where = (S.zone ? "Zone " + ZR[S.zone] : "All zones") + (S.q ? ' · “' + S.q + '”' : "");
    $("#dn-sum", pane).innerHTML = '<b>' + num(tot) + '</b> ' + (S.post === "all" ? "posts" : esc(postLabel(S.post)) + " posts") + ' · ' + esc(where) + ' · ' + esc(mgLabel(S.mg)) +
      ' · ' + list.length + ' district' + (list.length === 1 ? "" : "s") +
      (S.mg === "both" ? '<br><span style="color:#B9ADBC;font-size:13px">Govt / ZP / MP ' + num(tg) + ' + Municipal ' + num(tm) + '</span>' : "");

    var res = $("#dn-res", pane);
    if (!list.length) { res.innerHTML = '<div class="dn-empty">No district matches. Clear the search or pick “All zones”.</div>'; return; }
    res.innerHTML = S.view === "table" ? table(list, pi) : tiles(list, pi);
  }

  function tiles(list, pi) {
    return '<div class="dn-dist">' + list.map(function (d) {
      var v = val(d, pi, S.mg), chips = "";
      if (S.post === "all" || S.post === "sa") {
        for (var i = 0; i < 9; i++) {
          if (S.post === "sa" && i === 8) break;
          var c = val(d, i, S.mg); if (c) chips += '<span class="dn-chip">' + (i === 8 ? "SGT" : SHORT[i]) + ' ' + c + '</span>';
        }
      } else if (S.mg === "both") {
        chips = '<span class="dn-chip">Govt ' + val(d, pi, "g") + '</span>' + (d.m ? '<span class="dn-chip">Mun ' + val(d, pi, "m") + '</span>' : '<span class="dn-chip">No municipal posts</span>');
      }
      return '<div class="dn-tile' + (v ? "" : " zero") + '"><span class="zb">Z-' + ZR[d.z] + '</span><span class="nm">' + esc(d.n) + '</span><span class="te" lang="te">' + d.te + '</span>' +
        '<span class="big">' + num(v) + '</span><span class="sm">' + esc(S.post === "all" ? "posts" : postLabel(S.post)) + '</span>' +
        (chips ? '<div class="bd">' + chips + '</div>' : "") + '</div>';
    }).join("") + '</div>';
  }

  function table(list, pi) {
    var hlc = function (i) { return pi === "all" ? i === "tot" : pi === "sa" ? (i === "sa" || (typeof i === "number" && i < 8)) : i === pi; };
    var h = '<div class="dn-tw"><table><thead><tr><th scope="col">District</th><th scope="col" style="text-align:center">Zone</th>';
    SHORT.forEach(function (s, i) { h += '<th scope="col"' + (hlc(i) ? ' class="hl"' : "") + '>SA ' + s + '</th>'; });
    h += '<th scope="col"' + (hlc("sa") ? ' class="hl"' : "") + '>SA total</th><th scope="col"' + (hlc(8) ? ' class="hl"' : "") + '>SGT</th><th scope="col"' + (hlc("tot") ? ' class="hl"' : "") + '>Total</th></tr></thead><tbody>';
    var T = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    list.forEach(function (d) {
      var r = []; for (var i = 0; i < 9; i++) { r[i] = val(d, i, S.mg); T[i] += r[i]; }
      var sa = sum(r, 0, 7), all = sa + r[8];
      h += '<tr class="dr" data-k="' + d.k + '" tabindex="0" aria-expanded="' + (!!S.open[d.k]) + '"><td><b>' + esc(d.n) + '</b> <span lang="te" style="color:#B9ADBC;font-size:12px">' + d.te + '</span></td><td class="zc">' + ZR[d.z] + '</td>';
      for (i = 0; i < 8; i++) h += '<td class="' + (hlc(i) ? "hl " : "") + (r[i] ? "" : "z0") + '">' + r[i] + '</td>';
      h += '<td class="' + (hlc("sa") ? "hl" : "") + '"><b>' + sa + '</b></td><td class="' + (hlc(8) ? "hl" : "") + '"><b>' + r[8] + '</b></td><td class="' + (hlc("tot") ? "hl" : "") + '"><b>' + all + '</b></td></tr>';
      if (S.open[d.k]) h += '<tr class="dx"><td colspan="13">' + split(d) + '</td></tr>';
    });
    var tsa = sum(T, 0, 7);
    h += '</tbody><tfoot><tr><td>Total (' + list.length + ')</td><td></td>';
    for (var j = 0; j < 8; j++) h += '<td' + (hlc(j) ? ' class="hl"' : "") + '>' + T[j] + '</td>';
    h += '<td' + (hlc("sa") ? ' class="hl"' : "") + '>' + tsa + '</td><td' + (hlc(8) ? ' class="hl"' : "") + '>' + T[8] + '</td><td' + (hlc("tot") ? ' class="hl"' : "") + '>' + (tsa + T[8]) + '</td></tr></tfoot></table></div>';
    return h;
  }
  function split(d) {
    function line(arr, label) {
      if (!arr) return '<div><b style="color:#fff">' + label + ':</b> not in this table (no posts)</div>';
      var parts = []; for (var i = 0; i < 8; i++) if (arr[i]) parts.push("SA " + SHORT[i] + " " + arr[i]);
      if (arr[8]) parts.push("SGT " + arr[8]);
      return '<div><b style="color:#fff">' + label + ':</b> ' + (parts.length ? esc(parts.join(" · ")) : "0 posts") + ' — <b style="color:#FF4F9A">' + sum(arr, 0, 8) + '</b></div>';
    }
    return line(d.g, "Govt / ZP / MP (Table A)") + line(d.m, "Municipal (Table B)");
  }

  function csv() {
    var list = filtered(), rows = [["District", "District (Telugu)", "Zone"].concat(SHORT.map(function (s) { return "SA " + s; }), ["SA total", "SGT", "Total"])];
    list.forEach(function (d) {
      var r = []; for (var i = 0; i < 9; i++) r.push(val(d, i, S.mg));
      rows.push([d.n, d.te, "Zone " + ZR[d.z]].concat(r.slice(0, 8), [sum(r, 0, 7), r[8], sum(r, 0, 8)]));
    });
    rows.push([]); rows.push(["Management: " + mgLabel(S.mg)]); rows.push(["Source: " + D.ref + " (tet2dsc.apcfss.in) · via raghuslogiclab.com"]);
    var txt = "﻿" + rows.map(function (r) { return r.map(function (c) { c = String(c == null ? "" : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(","); }).join("\r\n");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
    a.download = "AP-DSC-2026-vacancies" + (S.zone ? "-zone-" + ZR[S.zone] : "") + (S.post !== "all" ? "-" + S.post : "") + ".csv";
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function viewUrl() {
    var p = [];
    if (S.zone) p.push("zone=" + S.zone);
    if (S.post !== "all") p.push("post=" + S.post);
    if (S.mg !== "both") p.push("mg=" + S.mg);
    if (S.q) p.push("q=" + encodeURIComponent(S.q));
    var u = new URL(PAGE, location.href).href.replace(/index\.html$/, "");
    return u + (p.length ? "?" + p.join("&") : "");
  }
  function share() {
    var url = viewUrl(), inp = $("#dn-link", root), btn = $("#dn-share", root);
    inp.hidden = false; inp.value = url; inp.select();
    var done = function () { btn.textContent = "Link copied ✓"; setTimeout(function () { btn.textContent = "Copy link to this view"; }, 2000); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () {});
    else { try { document.execCommand("copy"); done(); } catch (e) {} }
  }

  /* ---------- tab 2: notification search ---------- */
  var CHIPS = [["Age limit", "age"], ["Fee", "fee"], ["Last date", "last date"], ["Qualifying marks", "qualifying marks"], ["TET marks", "tet"],
    ["Local 95%", "local"], ["EWS", "ews"], ["Sports quota", "sports"], ["PwBD", "pwbd"], ["Preferences", "preference"], ["Hall ticket", "hall ticket"],
    ["Exam medium", "medium"], ["Normalization", "normalization"], ["Certificates", "certificates"], ["Kurnool SGT", "Kurnool SGT"], ["Zone IV SA Maths", "zone 4 maths"]];
  var STOP = { the: 1, of: 1, for: 1, in: 1, and: 1, a: 1, an: 1, to: 1, is: 1, what: 1, how: 1, much: 1, many: 1, are: 1, on: 1, at: 1, me: 1, show: 1, dsc: 1, ap: 1, "2026": 1, posts: 1, post: 1, vacancies: 1, vacancy: 1, ఖాళీలు: 1, పోస్టులు: 1, ఎన్ని: 1 };
  CLA_INIT();
  function CLA_INIT() { D.clauses.forEach(function (c) { c.hay = norm(c.c + " " + c.t + " " + c.k + " " + c.b) + " " + c.te; }); }

  function paneSearch() {
    var pane = $("#dn-pane", root);
    pane.innerHTML =
      '<label for="dn-nq" class="dn-h3" style="display:block">Search the notification <span style="color:#B9ADBC;font-weight:600" lang="te">· నోటిఫికేషన్‌లో వెతకండి</span></label>' +
      '<input type="search" id="dn-nq" placeholder="Try: age limit, fee, EWS, sports quota, Kurnool SGT, zone 4 maths, వయస్సు" autocomplete="off">' +
      '<div class="dn-chips">' + CHIPS.map(function (c) { return '<button type="button" data-q="' + esc(c[1]) + '">' + esc(c[0]) + '</button>'; }).join("") + '</div>' +
      '<div id="dn-ans"></div><p class="dn-cnt" id="dn-cnt"></p><div class="dn-cl" id="dn-cl"></div>';
    var inp = $("#dn-nq", pane); inp.value = S.nq;
    inp.addEventListener("input", function () { S.nq = this.value; drawSearch(); });
    pane.querySelector(".dn-chips").addEventListener("click", function (e) { var b = e.target.closest("button[data-q]"); if (!b) return; S.nq = b.getAttribute("data-q"); inp.value = S.nq; drawSearch(); });
    drawSearch();
  }

  /* find districts / posts / zone named in a free-text query */
  function entities(q) {
    var n = " " + norm(q) + " ", used = [], ds = [], ps = [], zone = 0;
    var zm = n.match(/ zone ?(vi|iv|v|iii|ii|i|[1-6]) /) || n.match(/ జోన్ ?(vi|iv|v|iii|ii|i|[1-6]) /);
    if (zm) { var r = zm[1]; zone = /^\d$/.test(r) ? +r : ZR.indexOf(r.toUpperCase()); used.push("zone", "జోన్", r); }
    D.districts.forEach(function (d) {
      var names = [norm(d.n), d.k].concat(d.al ? d.al.split(" ") : []).filter(function (x) { return x && x.length > 2; });
      var hit = names.filter(function (x) { return n.indexOf(" " + x + " ") >= 0; })[0] || (q.indexOf(d.te) >= 0 ? d.te : null);
      if (!hit && norm(d.n).indexOf(" ") > 0 && n.indexOf(" " + norm(d.n) + " ") >= 0) hit = norm(d.n);
      if (hit) { ds.push(d); used = used.concat(hit.split(" ")); }
    });
    POSTS.forEach(function (p) {
      var hit = p.al.split(" ").filter(function (x) { return x.length > 1 && n.indexOf(" " + x + " ") >= 0; });
      if (hit.length) { ps.push(p); used = used.concat(hit); }
    });
    if (!ps.length && / (sa|school assistant) /.test(n)) { ps.push({ k: "sa", n: "All School Assistant posts" }); used.push("sa", "school", "assistant"); }
    return { ds: ds, ps: ps, zone: zone, used: used };
  }

  function drawSearch() {
    var pane = $("#dn-pane", root); if (!pane || S.tab !== "search") return;
    var q = S.nq.trim(), en = q ? entities(q) : { ds: [], ps: [], zone: 0, used: [] };
    /* answer card for district / post / zone questions */
    var ans = "";
    var rest = norm(q).split(" ").filter(function (w) { return w && !STOP[w] && en.used.indexOf(w) < 0; });
    var showAns = en.ds.length || en.zone || (en.ps.length && !rest.length);
    if (!showAns) en.used = [];
    if (showAns) {
      var posts = en.ps.length ? en.ps : [{ k: "all", n: "All posts" }];
      var ds = en.ds.length ? en.ds : D.districts.filter(function (d) { return !en.zone || d.z === en.zone; });
      var lines = posts.slice(0, 3).map(function (p) {
        var pi = postIdx(p.k);
        var g = ds.reduce(function (a, d) { return a + val(d, pi, "g"); }, 0), m = ds.reduce(function (a, d) { return a + val(d, pi, "m"); }, 0);
        return { p: p, g: g, m: m };
      });
      var where = en.ds.length ? en.ds.map(function (d) { return d.n; }).join(" + ") : en.zone ? "Zone " + ZR[en.zone] + " (" + ds.map(function (d) { return d.n; }).join(", ") + ")" : "All districts";
      ans = '<div class="dn-ans"><div class="k">Vacancies · ' + esc(where) + '</div>' + lines.map(function (l) {
        return '<div class="v">' + num(l.g + l.m) + ' <span style="font-size:15px;font-weight:700;color:#FFD1E5">' + esc(l.p.n) + '</span></div><p>Govt / ZP / MP ' + num(l.g) + ' + Municipal ' + num(l.m) + '</p>';
      }).join("") +
        '<button type="button" class="dn-btn" data-go=\'' + esc(JSON.stringify({ zone: en.ds.length === 1 ? 0 : en.zone, post: posts[0].k, q: en.ds.length === 1 ? en.ds[0].n : "" })) + '\'>Show in zone-wise vacancies →</button></div>';
    }
    $("#dn-ans", pane).innerHTML = ans;

    var words = norm(q).split(" ").filter(function (w) { return w && !STOP[w] && en.used.indexOf(w) < 0; });
    var te = q.split(/\s+/).filter(function (w) { return /[\u0C00-\u0C7F]/.test(w) && !STOP[w] && en.used.indexOf(w) < 0; });
    words = words.filter(function (w) { return !isTe(w); }).concat(te);
    var list, note = "";
    if (!words.length) {
      list = q && ans ? [] : D.clauses;
      note = q && ans ? 'Search other words (age, fee, reservation…) to see the matching clauses.' : "All " + D.clauses.length + " clauses of the notification, in plain words.";
    } else {
      var sc = D.clauses.map(function (c) { var s = 0; words.forEach(function (w) { if (has(c.hay, w)) s++; if (has(norm(c.t + " " + c.k), w) || c.te.indexOf(w) >= 0) s += .5; }); return { c: c, s: s }; });
      var all = sc.filter(function (x) { return words.every(function (w) { return has(x.c.hay, w); }); });
      if (all.length) { list = all.sort(function (a, b) { return b.s - a.s; }).map(function (x) { return x.c; }); note = list.length + " clause" + (list.length === 1 ? "" : "s") + " match “" + q + "”"; }
      else {
        list = sc.filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s; }).map(function (x) { return x.c; }).slice(0, 8);
        note = list.length ? "No clause has every word; closest matches:" : "Nothing found for “" + q + "”. Try a simpler word, e.g. age, fee, marks, reservation.";
      }
    }
    $("#dn-cnt", pane).textContent = note;
    $("#dn-cl", pane).innerHTML = list.map(function (c) { return clause(c, words); }).join("");
  }
  function hl(text, words) {
    if (!words.length) return esc(text);
    var re = new RegExp("(" + words.slice().sort(function (a, b) { return b.length - a.length; }).map(function (w) { return (isTe(w) ? "" : "\\b") + reEsc(w); }).join("|") + ")", "gi");
    return String(text).split(re).map(function (part, i) { return i % 2 ? "<mark>" + esc(part) + "</mark>" : esc(part); }).join("");
  }
  function clause(c, words) {
    var body = "", ul = [];
    c.b.split("\n").forEach(function (ln) {
      if (/^• /.test(ln)) { ul.push("<li>" + hl(ln.slice(2), words) + "</li>"); return; }
      if (ul.length) { body += "<ul>" + ul.join("") + "</ul>"; ul = []; }
      body += "<p>" + hl(ln, words) + "</p>";
    });
    if (ul.length) body += "<ul>" + ul.join("") + "</ul>";
    return '<article class="dn-card"><h4><span class="dn-cno">' + (c.c === "—" ? "NOTE" : "CLAUSE " + esc(c.c)) + '</span>' + hl(c.t, words) + ' <span class="te" lang="te">' + esc(c.te) + '</span></h4>' + body +
      (c.vac ? '<button type="button" class="dn-btn ghost" data-go=\'{"zone":0}\'>Open zone-wise vacancies →</button>' : "") + '</article>';
  }

  /* ---------- tab 3: schedule ---------- */
  function paneDates() {
    var t = today(), nextSet = false;
    var h = '<h3 class="dn-h3">Tentative schedule <span style="color:#B9ADBC;font-weight:600" lang="te">· తాత్కాలిక షెడ్యూల్</span></h3><ol class="dn-tl">';
    D.schedule.forEach(function (s) {
      var cls = "", st = "Upcoming";
      if (s.d) {
        var end = s.e || s.d;
        if (t > end) { cls = "done"; st = "Done"; }
        else if (t >= s.d) { cls = "now"; st = s.e ? "Now" : "Today"; nextSet = true; }
        else if (!nextSet) { cls = "now"; st = "Next"; nextSet = true; }
      } else st = "Later";
      var when = s.d ? dmy(s.d) + (s.e ? " – " + dmy(s.e) : "") : s.w;
      h += '<li class="' + cls + '"><span class="d">' + esc(when) + '</span><span class="t">' + esc(s.t) + '<small lang="te">' + esc(s.te) + '</small></span><span class="st">' + st + '</span></li>';
    });
    h += '</ol><p class="dn-note">Dates are from the notification and may change. Exam sessions can be added or reduced depending on the number of applicants (clause 17). Check <b>tet2dsc.apcfss.in</b> for the detailed exam schedule.</p>';
    $("#dn-pane", root).innerHTML = h;
  }

  /* ---------- tab 4: eligibility at a glance ---------- */
  function paneRules() {
    function card(title, te, inner, q) {
      return '<div class="dn-card"><h4>' + title + ' <span class="te" lang="te">' + te + '</span></h4>' + inner +
        (q ? '<button type="button" class="dn-lnk" data-q="' + esc(q) + '">Read the clause →</button>' : "") + '</div>';
    }
    var h = '<div class="dn-grid">' +
      card("Age limit", "వయోపరిమితి", '<table><tbody><tr><td>General (as on 01.07.2026)</td><td><b>18 – 44</b></td></tr><tr><td>SC / ST / BC / EWS</td><td><b>up to 49</b></td></tr><tr><td>PwBD</td><td><b>up to 54</b></td></tr><tr><td>Ex-servicemen</td><td>service + 3 yrs off</td></tr></tbody></table>', "age") +
      card("Minimum qualifying marks", "కనీస అర్హత మార్కులు", '<p style="font-size:13px">On TRT 80% + TET 20% aggregate (SA except PE, SGT)</p><table><tbody><tr><td>OC &amp; EWS</td><td><b>40%</b></td></tr><tr><td>BC (A–E)</td><td><b>35%</b></td></tr><tr><td>SC / ST / PwBD</td><td><b>30%</b></td></tr></tbody></table>', "qualifying marks") +
      card("TET pass marks (out of 150)", "టెట్ పాస్ మార్కులు", '<table><tbody><tr><td>OC / EWS</td><td><b>90</b></td></tr><tr><td>BC</td><td><b>75</b></td></tr><tr><td>SC / ST / PwBD / Ex-servicemen</td><td><b>60</b></td></tr></tbody></table><p style="font-size:13px">APTET or CTET</p>', "tet") +
      card("Fee and dates", "ఫీజు, తేదీలు", '<table><tbody><tr><td>Fee per post</td><td><b>₹1,000</b></td></tr><tr><td>Apply</td><td><b>11.11 – 30.11.2026</b></td></tr><tr><td>Hall tickets</td><td><b>14.12.2026</b></td></tr><tr><td>CBT</td><td><b>from 20.12.2026</b></td></tr></tbody></table>', "fee") +
      card("Reservation", "రిజర్వేషన్", '<p>95% of posts for <b>local candidates</b>; 5% open to all on merit. Vertical: SC (I–III), ST, BC (A–E), EWS. Horizontal: PwBD, ex-servicemen, women, sportspersons. Sports quota 3%.</p>', "reservation") +
      card("Exam medium", "పరీక్షా మాధ్యమం", '<p>English + the medium you choose. SA (Physical Education): English and Telugu only. Qualifications must be held as on <b>05.11.2026</b>.</p>', "medium") +
      '</div><p class="dn-note">Summary only. Post-wise qualifications and the exam pattern are in the Information Bulletin and G.O.Ms.No.52 on the official website.</p>';
    $("#dn-pane", root).innerHTML = h;
  }

  /* ---------- start ---------- */
  function start() {
    var bar = document.getElementById("dscNoticeBar"), main = document.getElementById("dscNotice");
    if (!bar && !main) return;
    addCss();
    if (bar) renderBar(bar);
    if (main) renderMain(main);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
