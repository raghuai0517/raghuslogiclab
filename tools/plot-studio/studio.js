/* Plot Studio — admin for real-estate project pages (raghuslogiclab.com/tools/plot-studio/).

   Storage: the site's own GitHub repo. Publishing makes ONE commit through the GitHub API (git blobs → tree → commit → move main),
   using a fine-grained access key the owner pastes once (kept in this browser only). GitHub Pages then serves the page in ~1 minute.

   Each project lives in sites/<slug>/:
     index.html  small page (title + share tags) that loads ../viewer.css and ../viewer.js — regenerated on every publish
     data.json   everything below
     media/      layout image (+ original PDF), film, poster, brochure, photos, documents
   sites/index.json lists all projects for this studio.

   data.json fields:
     v, slug, name, tagline, location, mapsQuery, about, highlights[], color, accent, unit ("sq yd"…), showPrices, labels ("zoom"|"always"|"never"),
     layout {img, w, h, pdf}, plots [{id, pts:[[x,y]×4] in layout-image pixels, size, area, facing, rate, price, status, note}],
     status: available | booked | sold | hold,
     cover, video {file, poster, youtube}, brochure {file, name, kb}, photos [{file, cap}], docs [{file, name, kb}],
     contacts [{name, role, phone, wa, email}] (the first contact receives WhatsApp enquiries), updated (ISO time of last publish)
*/
(function () {
  "use strict";
  var REPO = "raghuai0517/raghuslogiclab", BRANCH = "main", SITE = "https://raghuslogiclab.com";
  var API = ls("pstudio.api") || "https://api.github.com";
  var VIEWER_V = "1";
  var MAX_VIDEO = 45, MAX_DOC = 25; /* MB */
  var ST = { available: ["Available", "#1f9d55"], booked: ["Booked", "#e9a21c"], sold: ["Sold", "#c8423a"], hold: ["Not for sale", "#7c8794"] };
  var ORDER = ["available", "booked", "sold", "hold"];
  var FACINGS = ["", "North", "South", "East", "West", "North-East", "North-West", "South-East", "South-West"];
  var UNITS = ["sq yd", "sq ft", "sq m", "cents", "guntas", "acres"];
  var COLORS = [["#0f3b2e", "#d2a94f"], ["#12355b", "#f2b544"], ["#5b1a32", "#e8c07a"], ["#1d2b36", "#2fbf9b"], ["#3b2a1a", "#e09f3e"], ["#21412f", "#9bd17c"]];

  var main = document.getElementById("main"), $ = function (id) { return document.getElementById(id); };
  var token = ls("pstudio.token") || ss("pstudio.token") || "";
  var user = null, projects = [];
  var P = null;            /* project being edited */
  var pub = null;          /* JSON string of data as last published (null = never published) */
  var publishedFiles = {}; /* media paths that exist in the repo */
  var pending = {};        /* path -> Blob waiting to be published */
  var urls = {};           /* path -> object URL for pending blobs */
  var tab = "details";

  /* ---------------- small helpers ---------------- */
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  function ss(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { return null; } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function toast(m, ms) { var t = $("toast"); t.textContent = m; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(function () { t.hidden = true; }, ms || 3200); }
  function slugify(s) { return String(s).toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "project"; }
  function stamp() { var d = new Date(); return d.getFullYear().toString(36) + (d.getMonth() + 1) + d.getDate() + "-" + Date.now().toString(36).slice(-5); }
  function extOf(n) { var m = /\.([a-z0-9]{1,5})$/i.exec(n || ""); return m ? m[1].toLowerCase() : ""; }
  function safeName(n) { var e = extOf(n), b = String(n).replace(/\.[^.]*$/, ""); return slugify(b).slice(0, 40) + (e ? "." + e : ""); }
  function kb(b) { return Math.round(b.size / 1024); }
  function fmtKB(k) { return k > 1024 ? (k / 1024).toFixed(1) + " MB" : k + " KB"; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function src(path) { if (!path) return ""; if (urls[path]) return urls[path]; return "../../sites/" + P.slug + "/" + path; }
  function liveUrl(slug) { return SITE + "/sites/" + (slug || P.slug) + "/"; }
  function bump(id) { var m = /^(.*?)(\d+)(\D*)$/.exec(String(id)); if (!m) return String(id) + "1"; var n = String(+m[2] + 1); while (n.length < m[2].length) n = "0" + n; return m[1] + n + m[3]; }
  function waNum(p) { var d = String(p || "").replace(/\D/g, ""); if (d.length === 10) d = "91" + d; return d; }

  /* ---------------- IndexedDB for files not yet published ---------------- */
  var idbP = null;
  function idb() { if (!idbP) idbP = new Promise(function (res) { try { var r = indexedDB.open("pstudio", 1); r.onupgradeneeded = function () { r.result.createObjectStore("f"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { res(null); }; } catch (e) { res(null); } }); return idbP; }
  function idbDo(mode, fn) { return idb().then(function (db) { if (!db) return null; return new Promise(function (res) { var tx = db.transaction("f", mode), st = tx.objectStore("f"), out = fn(st); tx.oncomplete = function () { res(out && out.result !== undefined ? out.result : null); }; tx.onerror = function () { res(null); }; }); }); }
  function idbPut(k, v) { return idbDo("readwrite", function (s) { s.put(v, k); }); }
  function idbDel(k) { return idbDo("readwrite", function (s) { s.delete(k); }); }
  function idbKeys() { return idbDo("readonly", function (s) { return s.getAllKeys(); }); }
  function idbGet(k) { return idbDo("readonly", function (s) { return s.get(k); }); }

  function addPending(path, blob) { pending[path] = blob; if (urls[path]) URL.revokeObjectURL(urls[path]); urls[path] = URL.createObjectURL(blob); idbPut(P.slug + "|" + path, blob); }
  function dropFile(path) { if (!path) return; if (pending[path]) { delete pending[path]; idbDel(P.slug + "|" + path); } if (urls[path]) { URL.revokeObjectURL(urls[path]); delete urls[path]; } }

  /* ---------------- GitHub API ---------------- */
  function gh(method, path, body, accept) {
    return fetch(API + path, { method: method, headers: { "Authorization": "Bearer " + token, "Accept": accept || "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        if (r.status === 404 && method === "GET") return null;
        if (!r.ok) return r.text().then(function (t) { var m = t; try { m = JSON.parse(t).message; } catch (e) {} var er = new Error("GitHub " + r.status + ": " + m); er.status = r.status; throw er; });
        return accept && accept.indexOf("raw") > 0 ? r.text() : r.json();
      });
  }
  function readRepoFile(path) { return gh("GET", "/repos/" + REPO + "/contents/" + path + "?ref=" + BRANCH + "&t=" + Date.now(), null, "application/vnd.github.raw+json"); }
  function b64(blob) { return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(String(fr.result).split(",")[1] || ""); }; fr.onerror = rej; fr.readAsDataURL(blob); }); }
  function postBlob(blob, onProg) {
    return b64(blob).then(function (c) {
      return new Promise(function (res, rej) {
        var x = new XMLHttpRequest(); x.open("POST", API + "/repos/" + REPO + "/git/blobs");
        x.setRequestHeader("Authorization", "Bearer " + token); x.setRequestHeader("Accept", "application/vnd.github+json"); x.setRequestHeader("Content-Type", "application/json");
        x.upload.onprogress = function (e) { if (e.lengthComputable && onProg) onProg(e.loaded / e.total); };
        x.onload = function () { if (x.status >= 200 && x.status < 300) res(JSON.parse(x.responseText).sha); else { var m = x.responseText; try { m = JSON.parse(m).message; } catch (e) {} rej(new Error("Upload failed (" + x.status + "): " + m)); } };
        x.onerror = function () { rej(new Error("Network error while uploading. Check the internet connection and try again.")); };
        x.send(JSON.stringify({ content: c, encoding: "base64" }));
      });
    });
  }
  /* one commit with all files; retries if main moved meanwhile */
  function commit(files, deletes, message, log) {
    var shas = {}, i = 0;
    function upNext() {
      if (i >= files.length) return Promise.resolve();
      var f = files[i++], blob = f.blob || new Blob([f.text], { type: "text/plain" });
      log("Uploading " + f.path.split("/").pop() + " (" + fmtKB(kb(blob)) + ")", (i - 1) / files.length);
      return postBlob(blob, function (fr) { log(null, (i - 1 + fr) / files.length); }).then(function (sha) { shas[f.path] = sha; return upNext(); });
    }
    function attempt(n) {
      var head;
      return gh("GET", "/repos/" + REPO + "/git/ref/heads/" + BRANCH).then(function (r) { head = r.object.sha; return gh("GET", "/repos/" + REPO + "/git/commits/" + head); })
        .then(function (c) {
          var tree = files.map(function (f) { return { path: f.path, mode: "100644", type: "blob", sha: shas[f.path] }; })
            .concat(deletes.map(function (p) { return { path: p, mode: "100644", type: "blob", sha: null }; }));
          return gh("POST", "/repos/" + REPO + "/git/trees", { base_tree: c.tree.sha, tree: tree });
        })
        .then(function (t) { return gh("POST", "/repos/" + REPO + "/git/commits", { message: message, tree: t.sha, parents: [head] }); })
        .then(function (c) { return gh("PATCH", "/repos/" + REPO + "/git/refs/heads/" + BRANCH, { sha: c.sha }); })
        .catch(function (e) { if (n < 3 && (e.status === 422 || e.status === 409)) return attempt(n + 1); throw e; });
    }
    return upNext().then(function () { log("Saving to the website…", 1); return attempt(0); });
  }

  /* ---------------- start ---------------- */
  window.addEventListener("beforeunload", function (e) { if (P && dirty()) { e.preventDefault(); e.returnValue = ""; } });
  $("keybtn").onclick = function () { signInDialog(); };
  if (token) verify().then(home, function () { signInScreen("The saved GitHub key did not work. Paste a new one."); }); else signInScreen();

  function verify() {
    return gh("GET", "/repos/" + REPO).then(function (r) {
      if (!r || !r.permissions || !r.permissions.push) throw new Error("This key cannot write to the website repo.");
      return gh("GET", "/user").catch(function () { return null; }).then(function (u) { user = u; $("who").textContent = u && u.login ? "Signed in as " + u.login : "Signed in"; $("keybtn").classList.remove("hide"); });
    });
  }
  function keySteps() {
    return '<ol><li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com → Settings → Fine-grained tokens → Generate new token</a> (signed in as <b>raghuai0517</b>).</li>' +
      "<li>Token name: <code>Plot Studio</code>. Expiration: 1 year (or what you prefer).</li>" +
      "<li>Repository access: <b>Only select repositories</b> → <code>raghuslogiclab</code>.</li>" +
      "<li>Permissions → Repository permissions → <b>Contents: Read and write</b>. Leave everything else as it is.</li>" +
      "<li>Press <b>Generate token</b>, copy it (it starts with <code>github_pat_</code>) and paste it below.</li></ol>";
  }
  function signInScreen(msg) {
    $("pub").classList.add("hide");
    main.innerHTML = '<div class="signin"><div class="card" style="background:var(--brand);color:#fff;border:0"><h1 style="font-size:clamp(26px,3vw,36px)">Plot Studio</h1>' +
      '<p style="color:#ffffffd0;margin:8px 0 0">Make a professional page for each real-estate project: upload the plot layout (PDF or image), mark the plots, add the film, brochure, photos, documents and sales contacts, and update booked plots every day. Each project gets its own link, like <b>raghuslogiclab.com/sites/your-project/</b>.</p></div>' +
      '<div class="card"><h2 style="font-size:20px">Owner sign-in</h2><p class="muted">Publishing saves the project to the website, so this needs the site owner\'s GitHub access key. Make one once:</p>' + keySteps() +
      (msg ? '<p style="color:var(--danger);font-weight:700">' + esc(msg) + "</p>" : "") +
      '<div style="display:grid;gap:10px;margin-top:10px"><input type="password" id="tok" placeholder="github_pat_…" autocomplete="off">' +
      '<label style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" id="rem" checked> Remember on this device (use only on your own phone or computer)</label>' +
      '<button class="btn p" id="go">Sign in</button></div></div></div>';
    $("go").onclick = function () {
      var t = $("tok").value.trim(); if (!t) return;
      token = t; $("go").disabled = true; $("go").textContent = "Checking…";
      verify().then(function () { if ($("rem").checked) ls("pstudio.token", t); else ss("pstudio.token", t); home(); })
        .catch(function (e) { token = ""; signInScreen(e.message); });
    };
  }
  function signInDialog() {
    openDlg('<h2>GitHub key</h2><p class="muted">' + ($("who").textContent || "") + '</p><div class="row" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn dz" id="so">Sign out on this device</button><button class="btn" id="cl">Close</button></div>');
    $("so").onclick = function () { ls("pstudio.token", null); ss("pstudio.token", null); token = ""; closeDlg(); location.reload(); };
    $("cl").onclick = closeDlg;
  }

  /* ---------------- projects list ---------------- */
  function home() {
    P = null; $("pub").classList.add("hide");
    main.innerHTML = '<div class="empty"><p class="muted">Loading projects…</p></div>';
    readRepoFile("sites/index.json").then(function (t) { projects = t ? JSON.parse(t) : []; drawHome(); }, function (e) { main.innerHTML = '<div class="card">Could not read the projects list: ' + esc(e.message) + "</div>"; });
  }
  function drawHome() {
    var h = '<div class="phead"><div><h1>Your projects</h1><p class="muted" style="margin:4px 0 0">Open a project to edit it or update today\'s bookings.</p></div><button class="btn a" id="newp">+ New project</button></div>';
    if (!projects.length) h += '<div class="card empty"><div><h2 style="font-size:22px">No projects yet</h2><p class="muted">Start with the project name, then upload the plot layout.</p><button class="btn p" id="newp2">+ Create your first project</button></div></div>';
    else h += '<div class="plist">' + projects.map(function (p, i) {
      var t = p.plots || 0, a = p.available || 0, b = p.booked || 0, s = p.sold || 0;
      return '<div class="pc"><div class="th" style="' + (p.cover ? "background-image:url('../../sites/" + esc(p.slug) + "/" + esc(p.cover) + "')" : "") + '"></div><div class="bd"><h3>' + esc(p.name) + "</h3>" +
        '<div class="note">' + esc(p.location || "") + "</div>" +
        (t ? '<div class="bar"><i style="width:' + (a / t * 100) + '%;background:#1f9d55"></i><i style="width:' + (b / t * 100) + '%;background:#e9a21c"></i><i style="width:' + (s / t * 100) + '%;background:#c8423a"></i></div><div class="note">' + a + " available · " + b + " booked · " + s + " sold of " + t + "</div>" : '<div class="note">No plots marked yet</div>') +
        '<div class="note">Updated ' + esc(p.updated ? new Date(p.updated).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—") + "</div></div>" +
        '<div class="ac"><button class="btn sm p" data-ed="' + i + '" data-tab="bookings">Update bookings</button><button class="btn sm" data-ed="' + i + '" data-tab="details">Edit</button><a class="btn sm" href="' + esc(liveUrl(p.slug)) + '" target="_blank" rel="noopener">Open page ↗</a></div></div>';
    }).join("") + "</div>";
    main.innerHTML = h;
    [$("newp"), $("newp2")].forEach(function (b) { if (b) b.onclick = newProject; });
    main.querySelectorAll("[data-ed]").forEach(function (b) { b.onclick = function () { openProject(projects[+b.dataset.ed].slug, b.dataset.tab); }; });
  }
  function newProject() {
    openDlg('<h2>New project</h2><label class="f">Project name<input type="text" id="nn" placeholder="e.g. Pushkala\'s Balaji Township"></label>' +
      '<label class="f">Page address<small id="nu"></small><input type="text" id="ns" placeholder="balaji-township"></label><p class="note" id="nerr"></p>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" id="nc">Cancel</button><button class="btn p" id="nok">Create</button></div>');
    var touched = false;
    var upd = function () { if (!touched) $("ns").value = slugify($("nn").value); $("nu").textContent = SITE + "/sites/" + ($("ns").value || "…") + "/"; };
    $("nn").oninput = upd; $("ns").oninput = function () { touched = true; $("ns").value = $("ns").value.toLowerCase().replace(/[^a-z0-9-]/g, ""); upd(); }; upd();
    $("nc").onclick = closeDlg;
    $("nok").onclick = function () {
      var name = $("nn").value.trim(), slug = slugify($("ns").value || name);
      if (!name) { $("nerr").textContent = "Type the project name."; return; }
      if (projects.some(function (p) { return p.slug === slug; })) { $("nerr").textContent = "A project already uses this address. Change it."; return; }
      closeDlg();
      P = blank(name, slug); pub = null; publishedFiles = {}; pending = {}; tab = "details"; saveDraft(); editor();
    };
    setTimeout(function () { $("nn").focus(); }, 50);
  }
  function blank(name, slug) {
    return { v: 1, slug: slug, name: name, tagline: "", location: "", mapsQuery: "", about: "", highlights: [], color: COLORS[0][0], accent: COLORS[0][1], unit: "sq yd", showPrices: true, labels: "zoom",
      layout: null, plots: [], cover: "", video: { file: "", poster: "", youtube: "" }, brochure: null, photos: [], docs: [], contacts: [], updated: "" };
  }
  function openProject(slug, t) {
    main.innerHTML = '<div class="empty"><p class="muted">Opening project…</p></div>';
    readRepoFile("sites/" + slug + "/data.json").then(function (txt) {
      if (!txt) throw new Error("Project data not found.");
      var d = JSON.parse(txt); pub = JSON.stringify(d); publishedFiles = {}; mediaOf(d).forEach(function (f) { publishedFiles[f] = 1; });
      pending = {}; tab = t || "details";
      var draft = ls("pstudio.draft." + slug);
      P = d;
      return restorePending(slug).then(function (n) {
        if (draft && draft !== pub) {
          var dd = JSON.parse(draft);
          if ((dd._saved || "") > (d.updated || "")) {
            openDlg("<h2>Unpublished changes found</h2><p>This device has changes to <b>" + esc(d.name) + "</b> that were not published" + (n ? " (including " + n + " file" + (n > 1 ? "s" : "") + ")" : "") + ". Continue with them?</p>" +
              '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap"><button class="btn dz" id="dn">Discard them</button><button class="btn p" id="dy">Continue my changes</button></div>');
            $("dy").onclick = function () { delete dd._saved; P = dd; closeDlg(); editor(); };
            $("dn").onclick = function () { ls("pstudio.draft." + slug, null); Object.keys(pending).forEach(dropFile); closeDlg(); editor(); };
            return;
          }
        }
        editor();
      });
    }).catch(function (e) { main.innerHTML = '<div class="card">Could not open the project: ' + esc(e.message) + ' <button class="btn" id="bk">Back</button></div>'; $("bk").onclick = home; });
  }
  function restorePending(slug) {
    return idbKeys().then(function (keys) {
      keys = (keys || []).filter(function (k) { return String(k).indexOf(slug + "|") === 0; });
      return Promise.all(keys.map(function (k) { return idbGet(k).then(function (b) { if (b) { var p = k.slice(slug.length + 1); pending[p] = b; urls[p] = URL.createObjectURL(b); } }); })).then(function () { return keys.length; });
    });
  }
  function mediaOf(d) {
    var a = [];
    if (d.layout) { a.push(d.layout.img); if (d.layout.pdf) a.push(d.layout.pdf); }
    if (d.cover) a.push(d.cover);
    if (d.video) { if (d.video.file) a.push(d.video.file); if (d.video.poster) a.push(d.video.poster); }
    if (d.brochure) a.push(d.brochure.file);
    (d.photos || []).forEach(function (p) { a.push(p.file); }); (d.docs || []).forEach(function (p) { a.push(p.file); });
    return a.filter(Boolean);
  }
  function dirty() { return pub === null || JSON.stringify(strip(P)) !== JSON.stringify(strip(JSON.parse(pub))) || Object.keys(pending).length > 0; }
  function strip(d) { var c = clone(d); delete c.updated; delete c._saved; return c; }
  var draftT = 0;
  function saveDraft() { clearTimeout(draftT); draftT = setTimeout(function () { if (!P) return; var c = clone(P); c._saved = new Date().toISOString(); ls("pstudio.draft." + P.slug, JSON.stringify(c)); }, 300); pubBar(); }
  function changed() { saveDraft(); }

  /* ---------------- editor shell ---------------- */
  function editor() {
    var tabs = [["details", "Details"], ["layout", "Layout & plots"], ["media", "Film, brochure & photos"], ["contacts", "Contacts"], ["bookings", "Bookings"]];
    main.innerHTML = '<div class="ehead"><button class="btn sm" id="back">← Projects</button><h1>' + esc(P.name) + '</h1><div class="url">Page: <a href="' + esc(liveUrl()) + '" target="_blank" rel="noopener">' + esc(liveUrl().replace("https://", "")) + '</a><button class="btn sm" id="cpu">Copy link</button></div></div>' +
      '<div class="tabs" role="tablist">' + tabs.map(function (t) { return '<button role="tab" data-t="' + t[0] + '" aria-selected="' + (tab === t[0]) + '">' + t[1] + (t[0] === "layout" ? '<span class="n" id="npl">' + P.plots.length + "</span>" : t[0] === "contacts" ? '<span class="n" id="nct">' + P.contacts.length + "</span>" : "") + "</button>"; }).join("") + "</div>" +
      tabs.map(function (t) { return '<section class="pane' + (tab === t[0] ? " on" : "") + '" id="pane-' + t[0] + '"></section>'; }).join("");
    $("back").onclick = function () { if (dirty()) toast("Your unpublished changes are kept on this device", 4000); home(); };
    $("cpu").onclick = function () { copy(liveUrl()); };
    main.querySelector(".tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (!b) return; showTab(b.dataset.t); });
    $("pub").classList.remove("hide");
    showTab(tab);
  }
  function showTab(t) {
    tab = t;
    main.querySelectorAll(".tabs [data-t]").forEach(function (b) { b.setAttribute("aria-selected", b.dataset.t === t); });
    var cur = main.querySelector('.tabs [aria-selected="true"]'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest", inline: "nearest" });
    main.querySelectorAll(".pane").forEach(function (p) { p.classList.toggle("on", p.id === "pane-" + t); });
    ({ details: paneDetails, layout: paneLayout, media: paneMedia, contacts: paneContacts, bookings: paneBookings })[t]();
    pubBar();
  }
  function counts() { var c = { available: 0, booked: 0, sold: 0, hold: 0 }; P.plots.forEach(function (p) { c[ST[p.status] ? p.status : "available"]++; }); return c; }
  function pubBar() {
    if (!P) return;
    var c = counts(), d = dirty(), n = Object.keys(pending).length;
    $("pubst").innerHTML = (d ? '<b style="color:#b45309">' + (pub === null ? "Not published yet" : "Changes not published") + "</b>" + (n ? " · " + n + " file" + (n > 1 ? "s" : "") + " to upload" : "") : '<b style="color:#1f7a45">Published</b>' + (P.updated ? " · " + new Date(P.updated).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "")) +
      '<br><span class="note">' + ORDER.map(function (s) { return '<span class="dot" style="--c:' + ST[s][1] + '"></span>' + c[s] + " " + ST[s][0].toLowerCase(); }).join(" · ") + "</span>";
    $("btnPub").disabled = !d; $("btnView").disabled = pub === null;
    var a = $("npl"); if (a) a.textContent = P.plots.length; a = $("nct"); if (a) a.textContent = P.contacts.length;
  }
  $("btnView").onclick = function () { if (P) window.open(liveUrl(), "_blank", "noopener"); };
  $("btnPub").onclick = function () { publish(); };
  function copy(t) { try { navigator.clipboard.writeText(t).then(function () { toast("Copied: " + t); }, function () { toast(t, 6000); }); } catch (e) { toast(t, 6000); } }

  /* ---------------- Details ---------------- */
  function paneDetails() {
    var el = $("pane-details");
    el.innerHTML = '<div class="grid2"><div class="card" style="display:grid;gap:12px">' +
      fld("name", "Project name", P.name) + fld("tagline", "Short line under the name", P.tagline, "e.g. DTCP-approved plots beside Tada Junction, NH16") +
      fld("location", "Location (shown on the page)", P.location, "e.g. Tada, Tirupati district, Andhra Pradesh") +
      fld("mapsQuery", "Map search", P.mapsQuery, "Place name or coordinates, e.g. 13.5853, 79.9999", "Used for the map on the page. Leave blank to use the location above.") +
      '<label class="f">About the project<textarea id="d_about" placeholder="A few lines about the project, approvals, amenities…">' + esc(P.about) + "</textarea></label>" +
      '<label class="f">Highlights<small>One per line, e.g. "Next to Sri City" or "30 ft and 40 ft roads"</small><textarea id="d_hl">' + esc(P.highlights.join("\n")) + "</textarea></label></div>" +
      '<div style="display:grid;gap:14px;align-content:start"><div class="card" style="display:grid;gap:12px"><h3 style="font-size:17px">Look of the page</h3>' +
      '<div class="sw" id="sw">' + COLORS.map(function (c, i) { return '<button data-i="' + i + '" title="Colour set ' + (i + 1) + '" style="background:linear-gradient(135deg,' + c[0] + " 55%," + c[1] + ' 55%)"></button>'; }).join("") + "</div>" +
      '<div class="grid2"><label class="f">Main colour<input type="color" id="d_color" value="' + esc(P.color) + '" style="min-height:44px;width:100%"></label><label class="f">Accent colour<input type="color" id="d_accent" value="' + esc(P.accent) + '" style="min-height:44px;width:100%"></label></div></div>' +
      '<div class="card" style="display:grid;gap:12px"><h3 style="font-size:17px">Plots</h3>' +
      '<label class="f">Area unit<select id="d_unit">' + UNITS.map(function (u) { return "<option" + (u === P.unit ? " selected" : "") + ">" + u + "</option>"; }).join("") + "</select></label>" +
      '<label class="f">Plot numbers on the layout<select id="d_labels"><option value="zoom">Show when zoomed in</option><option value="always">Always show</option><option value="never">Never (the layout already shows them)</option></select></label>' +
      '<label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" id="d_sp"' + (P.showPrices !== false ? " checked" : "") + "> Show rates and prices to buyers</label></div>" +
      '<div class="card" style="display:grid;gap:8px"><h3 style="font-size:17px">Danger zone</h3><p class="note" style="margin:0">Delete this project page and all its files from the website.</p><button class="btn dz" id="delp"' + (pub === null ? " disabled" : "") + ">Delete project…</button></div></div></div>";
    $("d_labels").value = P.labels || "zoom";
    ["name", "tagline", "location", "mapsQuery"].forEach(function (k) { $("d_" + k).oninput = function () { P[k] = this.value; if (k === "name") main.querySelector(".ehead h1").textContent = P.name; changed(); }; });
    $("d_about").oninput = function () { P.about = this.value; changed(); };
    $("d_hl").oninput = function () { P.highlights = this.value.split("\n").map(function (s) { return s.trim(); }).filter(Boolean); changed(); };
    $("d_color").oninput = function () { P.color = this.value; changed(); };
    $("d_accent").oninput = function () { P.accent = this.value; changed(); };
    $("sw").onclick = function (e) { var b = e.target.closest("[data-i]"); if (!b) return; P.color = COLORS[+b.dataset.i][0]; P.accent = COLORS[+b.dataset.i][1]; $("d_color").value = P.color; $("d_accent").value = P.accent; changed(); };
    $("d_unit").onchange = function () { P.unit = this.value; changed(); };
    $("d_labels").onchange = function () { P.labels = this.value; changed(); };
    $("d_sp").onchange = function () { P.showPrices = this.checked; changed(); };
    $("delp").onclick = deleteProject;
  }
  function fld(k, label, v, ph, help) { return '<label class="f">' + label + (help ? "<small>" + help + "</small>" : "") + '<input type="text" id="d_' + k + '" value="' + esc(v || "") + '" placeholder="' + esc(ph || "") + '"></label>'; }

  /* ---------------- Layout & plot marking ---------------- */
  var E = { mode: "select", sel: [], vb: null, undo: [], cps: [], n: 1, next: "1", rev: false };
  function paneLayout() {
    var el = $("pane-layout");
    if (!P.layout) {
      el.innerHTML = '<div class="card"><div class="drop" id="ldrop"><b>Upload the plot layout</b><span class="muted">PDF or image (JPG, PNG). Tap to choose, or drop the file here.</span></div>' +
        '<p class="note">A PDF is turned into a sharp image for marking plots; the original PDF is also offered for download. <label style="display:inline-flex;gap:6px;align-items:center;font-weight:600">PDF page <input type="number" id="pdfpg" value="1" min="1" style="width:80px;min-height:36px"></label></p></div>';
      dropZone($("ldrop"), "application/pdf,image/*", false, loadLayout);
      return;
    }
    if (E.next === "1" && P.plots.length) E.next = bump(maxId());
    el.innerHTML = '<div class="lay"><div class="edwrap"><div class="etool">' +
      '<div class="seg" id="mode"><button data-m="select">Select / move</button><button data-m="box">Draw box</button><button data-m="corners">4 corners</button></div>' +
      '<label title="How many plots the box or 4-corner shape is split into">Plots <input type="number" id="en" min="1" max="60" value="' + E.n + '"></label>' +
      '<label title="Number for the next plot">Next no. <input type="text" id="enx" value="' + esc(E.next) + '"></label>' +
      '<label><input type="checkbox" id="erev"' + (E.rev ? " checked" : "") + "> Reverse</label>" +
      '<span class="sp"></span><button class="btn sm" id="eund" title="Undo">↶ Undo</button><button class="btn sm dz" id="edel" title="Delete selected">Delete</button>' +
      '<button class="btn sm" id="ezi">+</button><button class="btn sm" id="ezo">−</button><button class="btn sm" id="ezr">⤢</button></div>' +
      '<svg id="ed" viewBox="0 0 ' + P.layout.w + " " + P.layout.h + '" preserveAspectRatio="xMidYMid meet"></svg><div class="ehint" id="ehint"></div></div>' +
      '<div class="side"><div class="card" id="selp"></div>' +
      '<div class="card"><h3>Layout file</h3><p class="note" style="margin:0 0 8px">' + P.layout.w + " × " + P.layout.h + " px" + (P.layout.pdf ? " · original PDF offered for download" : "") + "</p>" +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><button class="btn sm" id="lrep">Replace layout…</button><label class="note" style="display:inline-flex;gap:4px;align-items:center">PDF page <input type="number" id="pdfpg" value="1" min="1" style="width:64px;min-height:36px;padding:2px 6px"></label>' + (P.layout.pdf ? '<button class="btn sm" id="lnopdf">Stop offering PDF</button>' : "") + "</div></div>" +
      '<div class="card"><h3>How to mark plots</h3><ol class="note" style="margin:0;padding-left:18px;display:grid;gap:4px">' +
      "<li><b>Draw box</b>: drag over a plot. Set <b>Plots</b> to 10 and drag over a whole straight row to make 10 plots at once.</li>" +
      "<li><b>4 corners</b>: for slanted rows or odd shapes, tap the 4 corners in order — along the front from the first plot to the last, then the back from the last to the first.</li>" +
      "<li>New plots stay selected: fill size, area and facing once for all of them on the right.</li>" +
      "<li><b>Select / move</b>: tap a plot, drag it, or drag its white corner dots. Shift-tap adds to the selection. Drag empty space to move around; pinch or scroll to zoom.</li></ol></div></div></div>";
    E.vb = E.vb && E.vbFor === P.layout.img ? E.vb : { x: 0, y: 0, w: P.layout.w, h: P.layout.h }; E.vbFor = P.layout.img;
    $("mode").onclick = function (e) { var b = e.target.closest("[data-m]"); if (b) setMode(b.dataset.m); };
    $("en").oninput = function () { E.n = Math.max(1, Math.min(60, Math.round(+this.value || 1))); };
    $("enx").oninput = function () { E.next = this.value.trim() || "1"; };
    $("erev").onchange = function () { E.rev = this.checked; };
    $("eund").onclick = undo; $("edel").onclick = delSel;
    $("ezi").onclick = function () { zoomEd(0.7); }; $("ezo").onclick = function () { zoomEd(1 / 0.7); };
    $("ezr").onclick = function () { E.vb = { x: 0, y: 0, w: P.layout.w, h: P.layout.h }; setVB(); };
    $("lrep").onclick = function () { pick("application/pdf,image/*", false, loadLayout); };
    if ($("lnopdf")) $("lnopdf").onclick = function () { dropFile(P.layout.pdf); P.layout.pdf = ""; changed(); paneLayout(); };
    edEvents(); setMode(E.mode); drawEd(); drawSel();
  }
  function maxId() { var best = "0", bn = 0; P.plots.forEach(function (p) { var m = /(\d+)\D*$/.exec(p.id); if (m && +m[1] >= bn) { bn = +m[1]; best = p.id; } }); return best; }
  function setMode(m) {
    E.mode = m; E.cps = [];
    $("mode").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.m === m); });
    var ed = $("ed"); ed.setAttribute("class", m);
    $("ehint").textContent = m === "box" ? "Drag a box over one plot, or over a straight row with Plots set to the number of plots in it." : m === "corners" ? "Tap the 4 corners: front first plot → front last plot → back last plot → back first plot. Drag to move around." : "Tap a plot to select it. Drag it or its corner dots to adjust. Drag empty space to move around.";
    drawEd();
  }
  function setVB() { var ed = $("ed"); if (ed) ed.setAttribute("viewBox", E.vb.x + " " + E.vb.y + " " + E.vb.w + " " + E.vb.h); drawHandles(); }
  function zoomEd(k, px, py) { var vb = E.vb; if (px == null) { px = vb.x + vb.w / 2; py = vb.y + vb.h / 2; } var nw = Math.min(P.layout.w * 1.5, Math.max(P.layout.w / 25, vb.w * k)); k = nw / vb.w; E.vb = { x: px - (px - vb.x) * k, y: py - (py - vb.y) * k, w: vb.w * k, h: vb.h * k }; setVB(); }
  function edPt(e) { var ed = $("ed"), m = ed.getScreenCTM(); var p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return [p.x, p.y]; }
  function unitPx() { var ed = $("ed"), r = ed.getBoundingClientRect(); return Math.max(E.vb.w / r.width, E.vb.h / r.height); }
  function drawEd() {
    var ed = $("ed"); if (!ed) return;
    var h = '<image href="' + esc(src(P.layout.img)) + '" x="0" y="0" width="' + P.layout.w + '" height="' + P.layout.h + '"/><g id="eplots">';
    h += P.plots.map(function (p, i) { var c = cen(p.pts); return '<g class="p' + (E.sel.indexOf(i) >= 0 ? " sel" : "") + '" data-i="' + i + '" style="--c:' + ST[p.status || "available"][1] + '"><polygon points="' + p.pts.map(function (q) { return q.join(","); }).join(" ") + '"/><text x="' + c[0] + '" y="' + c[1] + '" font-size="' + lblSize(p.pts) + '">' + esc(p.id) + "</text></g>"; }).join("");
    h += '</g><g id="ehand"></g><g id="eprev"></g>';
    ed.innerHTML = h; setVB();
  }
  function drawHandles() {
    var g = $("ehand"); if (!g) return;
    if (E.mode !== "select" || E.sel.length !== 1) { g.innerHTML = ""; return; }
    var r = 7 * unitPx();
    g.innerHTML = P.plots[E.sel[0]].pts.map(function (q, k) { return '<circle class="h" data-k="' + k + '" cx="' + q[0] + '" cy="' + q[1] + '" r="' + r + '"/>'; }).join("");
  }
  function drawPrev(shape) {
    var g = $("eprev"); if (!g) return;
    var r = 5 * unitPx(), h = "";
    if (shape) h += '<polygon class="pv" points="' + shape.map(function (q) { return q.join(","); }).join(" ") + '"/>';
    h += E.cps.map(function (q) { return '<circle class="cp" cx="' + q[0] + '" cy="' + q[1] + '" r="' + r + '"/>'; }).join("");
    g.innerHTML = h;
  }
  function snapshot() { E.undo.push(JSON.stringify(P.plots)); if (E.undo.length > 60) E.undo.shift(); }
  function undo() { if (!E.undo.length) { toast("Nothing to undo"); return; } P.plots = JSON.parse(E.undo.pop()); E.sel = []; changed(); drawEd(); drawSel(); }
  function delSel() { if (!E.sel.length) return; snapshot(); var s = E.sel.slice().sort(function (a, b) { return b - a; }); s.forEach(function (i) { P.plots.splice(i, 1); }); E.sel = []; changed(); drawEd(); drawSel(); toast(s.length + " plot" + (s.length > 1 ? "s" : "") + " deleted"); }
  function makePlots(a, b, c, d) {
    var n = E.n, out = [], ids = [];
    for (var k = 0; k < n; k++) {
      var t0 = k / n, t1 = (k + 1) / n;
      out.push([lerp(a, b, t0), lerp(a, b, t1), lerp(d, c, t1), lerp(d, c, t0)].map(function (q) { return [+q[0].toFixed(1), +q[1].toFixed(1)]; }));
    }
    if (E.rev) out.reverse();
    snapshot();
    var start = P.plots.length, id = E.next;
    out.forEach(function (pts) {
      while (P.plots.some(function (p) { return p.id === id; })) id = bump(id);
      P.plots.push({ id: id, pts: pts, size: "", area: "", facing: "", rate: "", price: "", status: "available", note: "" }); ids.push(id); id = bump(id);
    });
    E.next = id; $("enx").value = id;
    E.sel = out.map(function (_, k) { return start + k; });
    changed(); drawEd(); drawSel();
    toast(ids.length > 1 ? "Plots " + ids[0] + "–" + ids[ids.length - 1] + " added" : "Plot " + ids[0] + " added");
  }
  function edEvents() {
    var ed = $("ed"), ptr = new Map(), act = null, pinch = null;
    ed.addEventListener("wheel", function (e) { e.preventDefault(); var p = edPt(e); zoomEd(Math.exp(e.deltaY * 0.0015), p[0], p[1]); }, { passive: false });
    ed.addEventListener("pointerdown", function (e) {
      ed.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptr.size === 2) { act = null; pinch = null; drawPrev(null); return; }
      var p = edPt(e), h = e.target.closest(".h"), g = e.target.closest(".p");
      act = { start: p, sx: e.clientX, sy: e.clientY, moved: 0 };
      if (E.mode === "select") {
        if (h) { snapshot(); act.kind = "vertex"; act.k = +h.dataset.k; }
        else if (g) { var i = +g.dataset.i; if (e.shiftKey) { var at = E.sel.indexOf(i); if (at >= 0) E.sel.splice(at, 1); else E.sel.push(i); } else if (E.sel.indexOf(i) < 0) E.sel = [i]; act.kind = "move"; act.orig = E.sel.map(function (j) { return clone(P.plots[j].pts); }); drawEd(); drawSel(); }
        else act.kind = "pan";
      } else if (E.mode === "box") act.kind = "box"; else act.kind = "corner";
    });
    ed.addEventListener("pointermove", function (e) {
      var pv = ptr.get(e.pointerId); if (!pv) return; var cu = { x: e.clientX, y: e.clientY }; ptr.set(e.pointerId, cu);
      if (ptr.size === 2) { var a = Array.from(ptr.values()), d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), mid = { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 }; if (pinch) { panEd(mid.x - pinch.mid.x, mid.y - pinch.mid.y); var q = edPt({ clientX: mid.x, clientY: mid.y }); zoomEd(pinch.d / d, q[0], q[1]); } pinch = { d: d, mid: mid }; return; }
      if (!act) return;
      act.moved += Math.abs(cu.x - pv.x) + Math.abs(cu.y - pv.y);
      var p = edPt(e);
      if (act.kind === "pan" || (act.kind === "corner" && act.moved > 8)) { act.kind = "pan"; panEd(cu.x - pv.x, cu.y - pv.y); }
      else if (act.kind === "vertex") { P.plots[E.sel[0]].pts[act.k] = [+p[0].toFixed(1), +p[1].toFixed(1)]; redrawPlot(E.sel[0]); drawHandles(); }
      else if (act.kind === "move" && act.moved > 4) {
        if (!act.snap) { snapshot(); act.snap = 1; }
        var dx = p[0] - act.start[0], dy = p[1] - act.start[1];
        E.sel.forEach(function (j, n) { P.plots[j].pts = act.orig[n].map(function (q) { return [+(q[0] + dx).toFixed(1), +(q[1] + dy).toFixed(1)]; }); redrawPlot(j); }); drawHandles();
      } else if (act.kind === "box") { var s = act.start; drawPrev([[s[0], s[1]], [p[0], s[1]], [p[0], p[1]], [s[0], p[1]]]); act.end = p; }
    });
    function up(e) {
      if (!ptr.has(e.pointerId)) return; ptr.delete(e.pointerId); if (ptr.size < 2) pinch = null;
      if (ptr.size || !act) { if (!ptr.size) act = null; return; }
      var a = act; act = null;
      if (a.kind === "vertex" || (a.kind === "move" && a.snap)) { changed(); drawSel(); }
      else if (a.kind === "pan" && a.moved < 5 && E.mode === "select") { E.sel = []; drawEd(); drawSel(); }
      else if (a.kind === "box") {
        drawPrev(null); var s = a.start, t = a.end; if (!t) return;
        var w = Math.abs(t[0] - s[0]), h = Math.abs(t[1] - s[1]); if (w < 4 * unitPx() || h < 4 * unitPx()) return;
        var x0 = Math.min(s[0], t[0]), x1 = Math.max(s[0], t[0]), y0 = Math.min(s[1], t[1]), y1 = Math.max(s[1], t[1]);
        if (w >= h) makePlots([x0, y0], [x1, y0], [x1, y1], [x0, y1]); else makePlots([x0, y0], [x0, y1], [x1, y1], [x1, y0]);
      } else if (a.kind === "corner") {
        E.cps.push(a.start); drawPrev(E.cps.length > 1 ? E.cps : null);
        if (E.cps.length === 4) { var c = E.cps; E.cps = []; drawPrev(null); makePlots(c[0], c[1], c[2], c[3]); }
      }
    }
    ed.addEventListener("pointerup", up); ed.addEventListener("pointercancel", up);
    document.onkeydown = function (e) {
      if (tab !== "layout" || /input|textarea|select/i.test((e.target || {}).tagName || "")) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); delSel(); }
      if ((e.ctrlKey || e.metaKey) && e.key === "z") { e.preventDefault(); undo(); }
      if (e.key === "Escape") { E.cps = []; drawPrev(null); E.sel = []; drawEd(); drawSel(); }
    };
  }
  function panEd(dx, dy) { var u = unitPx(); E.vb.x -= dx * u; E.vb.y -= dy * u; setVB(); }
  function redrawPlot(i) { var g = $("eplots").querySelector('[data-i="' + i + '"]'); if (!g) return; var p = P.plots[i], c = cen(p.pts); g.querySelector("polygon").setAttribute("points", p.pts.map(function (q) { return q.join(","); }).join(" ")); var t = g.querySelector("text"); t.setAttribute("x", c[0]); t.setAttribute("y", c[1]); }
  function drawSel() {
    var el = $("selp"); if (!el) return;
    var s = E.sel.map(function (i) { return P.plots[i]; }).filter(Boolean);
    if (!s.length) { el.innerHTML = "<h3>Plot details</h3><p class=\"note\" style=\"margin:0\">Select a plot to fill its size, area, facing, rate and status. " + P.plots.length + " plots marked so far.</p>"; return; }
    var same = function (k) { var v = s[0][k]; return s.every(function (p) { return String(p[k]) === String(v); }) ? v : ""; };
    var multi = s.length > 1;
    el.innerHTML = "<h3>" + (multi ? s.length + " plots selected" : "Plot " + esc(s[0].id)) + "</h3>" + (multi ? '<p class="note" style="margin:0 0 8px">Whatever you type is set on all ' + s.length + " plots.</p>" : "") +
      '<div style="display:grid;gap:8px">' +
      (multi ? '<label class="f">Renumber from<small>Numbers the selected plots in order, e.g. 25 → 25, 26, 27…</small><div style="display:flex;gap:6px"><input type="text" id="s_ren" placeholder="e.g. 25"><button class="btn sm" id="s_rgo">Apply</button></div></label>' : '<label class="f">Plot number<input type="text" id="s_id" value="' + esc(s[0].id) + '"></label>') +
      '<div class="grid2" style="gap:8px;grid-template-columns:repeat(2,minmax(0,1fr))"><label class="f">Size<input type="text" id="s_size" value="' + esc(same("size")) + '" placeholder="30′ × 40′"></label>' +
      '<label class="f">Area (' + esc(P.unit) + ')<input type="number" id="s_area" value="' + esc(same("area")) + '" min="0" step="any"></label>' +
      '<label class="f">Facing<select id="s_facing">' + FACINGS.map(function (f) { return '<option value="' + f + '"' + (same("facing") === f ? " selected" : "") + ">" + (f || "—") + "</option>"; }).join("") + "</select></label>" +
      '<label class="f">Rate ₹/' + esc(P.unit) + '<input type="number" id="s_rate" value="' + esc(same("rate")) + '" min="0" step="any"></label></div>' +
      '<label class="f">Total price ₹<small>Leave blank to work it out from rate × area</small><input type="number" id="s_price" value="' + esc(same("price")) + '" min="0" step="any"></label>' +
      '<div><div class="f" style="font-size:14px;font-weight:600;margin-bottom:4px">Status</div><div class="stbtns" id="s_st">' + ORDER.map(function (k) { return '<button data-s="' + k + '" style="--c:' + ST[k][1] + '" aria-pressed="' + (same("status") === k) + '">' + ST[k][0] + "</button>"; }).join("") + "</div></div>" +
      '<label class="f">Note<input type="text" id="s_note" value="' + esc(same("note")) + '" placeholder="e.g. Corner plot, park facing"></label></div>';
    var setAll = function (k, v) { s.forEach(function (p) { p[k] = v; }); changed(); };
    ["size", "note"].forEach(function (k) { $("s_" + k).onchange = function () { setAll(k, this.value.trim()); }; });
    ["area", "rate", "price"].forEach(function (k) { $("s_" + k).onchange = function () { setAll(k, this.value === "" ? "" : +this.value); }; });
    $("s_facing").onchange = function () { setAll("facing", this.value); };
    $("s_st").onclick = function (e) { var b = e.target.closest("[data-s]"); if (!b) return; setAll("status", b.dataset.s); drawEd(); drawSel(); };
    if (!multi) $("s_id").onchange = function () { var v = this.value.trim(); if (!v) return; if (P.plots.some(function (p) { return p !== s[0] && p.id === v; })) { toast("Plot " + v + " already exists"); this.value = s[0].id; return; } s[0].id = v; changed(); drawEd(); drawSel(); };
    else $("s_rgo").onclick = function () {
      var id = $("s_ren").value.trim(); if (!id) return;
      var others = P.plots.filter(function (p) { return s.indexOf(p) < 0; }).map(function (p) { return p.id; });
      var ids = [], x = id; s.forEach(function () { ids.push(x); x = bump(x); });
      var clash = ids.filter(function (i) { return others.indexOf(i) >= 0; });
      if (clash.length) { toast("Already used: " + clash.slice(0, 5).join(", ")); return; }
      snapshot(); s.forEach(function (p, k) { p.id = ids[k]; }); E.next = bump(maxId()); changed(); drawEd(); drawSel();
    };
  }
  function lblSize(pts) { var xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; }); return Math.max(4, Math.min(Math.max.apply(0, xs) - Math.min.apply(0, xs), Math.max.apply(0, ys) - Math.min.apply(0, ys)) * 0.42).toFixed(1); }

  function loadLayout(files) {
    var f = files[0]; if (!f) return;
    var isPdf = f.type === "application/pdf" || extOf(f.name) === "pdf";
    busy("Preparing the layout…");
    (isPdf ? pdfToImage(f) : fileToImage(f, 4200, 0.9)).then(function (r) {
      var old = P.layout, path = "media/layout-" + stamp() + ".jpg";
      if (old) { dropFile(old.img); if (old.pdf) dropFile(old.pdf); }
      addPending(path, r.blob);
      var pdfPath = "";
      if (isPdf && f.size < MAX_DOC * 1048576) { pdfPath = "media/layout-" + stamp() + ".pdf"; addPending(pdfPath, f); }
      if (old && P.plots.length) { var kx = r.w / old.w, ky = r.h / old.h; P.plots.forEach(function (p) { p.pts = p.pts.map(function (q) { return [+(q[0] * kx).toFixed(1), +(q[1] * ky).toFixed(1)]; }); }); toast("Layout replaced. Existing plot marks were resized to fit — check them."); }
      P.layout = { img: path, w: r.w, h: r.h, pdf: pdfPath };
      E.vb = null; closeDlg(); changed(); paneLayout();
      if (!old) toast("Layout added. Now mark the plots — start with Draw box.", 5000);
    }).catch(function (e) { closeDlg(); toast("Could not read that file: " + e.message, 6000); });
  }
  var pdfjsP = null;
  function pdfjs() { if (!pdfjsP) pdfjsP = loadScript("../../assets/lib/pdf-3.11.174.min.js").then(function () { window.pdfjsLib.GlobalWorkerOptions.workerSrc = "../../assets/lib/pdf.worker-3.11.174.min.js"; return window.pdfjsLib; }); return pdfjsP; }
  function pdfToImage(file) {
    return Promise.all([pdfjs(), file.arrayBuffer()]).then(function (r) { return r[0].getDocument({ data: r[1], isEvalSupported: false }).promise; })
      .then(function (doc) {
        var pg = 1;
        if (doc.numPages > 1) pg = askPage(doc.numPages);
        return doc.getPage(pg);
      }).then(function (page) {
        var v = page.getViewport({ scale: 1 }), k = Math.min(4200 / Math.max(v.width, v.height), Math.sqrt(16e6 / (v.width * v.height)));
        var vp = page.getViewport({ scale: k }), c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        var ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
        return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () { return canvasBlob(c, 0.9); }).then(function (b) { return { blob: b, w: c.width, h: c.height }; });
      });
  }
  function askPage(n) { var v = $("pdfpg") ? +$("pdfpg").value : 1; return Math.max(1, Math.min(n, v || 1)); }
  function fileToImage(file, max, q) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () { var k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); canvasBlob(c, q).then(function (b) { res({ blob: b, w: c.width, h: c.height }); }); };
      im.onerror = function () { URL.revokeObjectURL(u); rej(new Error("not an image this browser can open")); };
      im.src = u;
    });
  }
  function canvasBlob(c, q) { return new Promise(function (res) { c.toBlob(function (b) { res(b); }, "image/jpeg", q); }); }
  function loadScript(s) { return new Promise(function (res, rej) { var e = document.createElement("script"); e.src = s; e.onload = res; e.onerror = function () { rej(new Error("could not load " + s)); }; document.head.appendChild(e); }); }

  /* ---------------- Media ---------------- */
  function paneMedia() {
    var el = $("pane-media"), v = P.video || (P.video = { file: "", poster: "", youtube: "" });
    el.innerHTML = '<div class="mgrid">' +
      '<div class="card"><h3 style="font-size:18px">Project film</h3><p class="note">Upload an MP4 up to ' + MAX_VIDEO + " MB, or paste a YouTube link for longer films.</p>" +
      (v.file ? '<video class="vprev" src="' + esc(src(v.file)) + '"' + (v.poster ? ' poster="' + esc(src(v.poster)) + '"' : "") + ' controls playsinline preload="metadata"></video><div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap"><button class="btn sm" id="vrep">Replace video</button><button class="btn sm dz" id="vdel">Remove video</button></div>'
        : '<div class="drop" id="vdrop"><b>Upload video</b><span class="muted">MP4 · up to ' + MAX_VIDEO + " MB</span></div>") +
      '<label class="f" style="margin-top:12px">YouTube link<small>Used when no video file is uploaded</small><input type="url" id="vyt" value="' + esc(v.youtube) + '" placeholder="https://youtu.be/…"></label></div>' +
      '<div class="card"><h3 style="font-size:18px">Brochure</h3><p class="note">PDF up to ' + MAX_DOC + " MB. Buyers get a big Download button.</p>" +
      (P.brochure ? '<div class="files"><div class="fi"><div class="ic">PDF</div><input type="text" id="bname" value="' + esc(P.brochure.name) + '"><span class="tag">' + fmtKB(P.brochure.kb || 0) + '</span><button class="btn sm dz" id="bdel">Remove</button></div></div><button class="btn sm" id="brep" style="margin-top:8px">Replace brochure</button>'
        : '<div class="drop" id="bdrop"><b>Upload brochure</b><span class="muted">PDF</span></div>') +
      '<h3 style="font-size:18px;margin-top:18px">Cover photo</h3><p class="note">The big picture at the top of the page. If empty, the first gallery photo is used.</p>' +
      (P.cover ? '<div class="tm" style="max-width:320px"><img src="' + esc(src(P.cover)) + '" alt=""><div class="tb2"><button id="crep">Replace</button><button id="cdel" title="Remove">🗑</button></div></div>' : '<div class="drop" id="cdrop"><b>Upload cover photo</b><span class="muted">JPG or PNG</span></div>') + "</div>" +
      '<div class="card" style="grid-column:1/-1"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h3 style="font-size:18px">Photos <span class="note">(' + P.photos.length + ")</span></h3><button class=\"btn sm p\" id=\"padd\">+ Add photos</button></div>" +
      '<p class="note">Site photos, amenities, entrance, roads. Large photos are made smaller automatically. Type a caption under each.</p>' +
      (P.photos.length ? '<div class="thumbs" id="pth">' + P.photos.map(function (p, i) { return '<div class="tm"><img src="' + esc(src(p.file)) + '" alt="" loading="lazy"><input type="text" data-cap="' + i + '" value="' + esc(p.cap) + '" placeholder="Caption"><div class="tb2"><button data-mv="' + i + '" data-d="-1" title="Move left">←</button><button data-del="' + i + '" title="Remove">🗑</button><button data-mv="' + i + '" data-d="1" title="Move right">→</button></div></div>'; }).join("") + "</div>" : '<div class="drop" id="pdrop" style="margin-top:10px"><b>Drop photos here</b><span class="muted">or tap to choose several</span></div>') + "</div>" +
      '<div class="card" style="grid-column:1/-1"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h3 style="font-size:18px">Other documents <span class="note">(' + P.docs.length + ")</span></h3><button class=\"btn sm p\" id=\"dadd\">+ Add documents</button></div>" +
      '<p class="note">Approval copies, price list, payment plan, specifications — PDF, Excel, Word or images up to ' + MAX_DOC + " MB each. Buyers can download them.</p>" +
      '<div class="files" id="dlist">' + P.docs.map(function (d, i) { return '<div class="fi"><div class="ic">' + esc(extOf(d.file).toUpperCase()) + '</div><input type="text" data-dn="' + i + '" value="' + esc(d.name) + '"><span class="tag">' + fmtKB(d.kb || 0) + '</span><button class="btn sm" data-dmv="' + i + '" title="Move up">↑</button><button class="btn sm dz" data-ddel="' + i + '">Remove</button></div>'; }).join("") + "</div></div></div>";
    var vpick = function () { pick("video/mp4,video/webm,video/quicktime", false, addVideo); };
    if ($("vdrop")) dropZone($("vdrop"), "video/mp4,video/webm,video/quicktime", false, addVideo);
    if ($("vrep")) $("vrep").onclick = vpick;
    if ($("vdel")) $("vdel").onclick = function () { dropFile(v.file); dropFile(v.poster); v.file = ""; v.poster = ""; changed(); paneMedia(); };
    $("vyt").onchange = function () { v.youtube = this.value.trim(); changed(); };
    var bpick = function (fs) { var f = fs[0]; if (!f) return; if (f.size > MAX_DOC * 1048576) { toast("Brochure is over " + MAX_DOC + " MB. Make the PDF smaller and try again.", 6000); return; } if (P.brochure) dropFile(P.brochure.file); var path = "media/brochure-" + stamp() + "." + (extOf(f.name) || "pdf"); addPending(path, f); P.brochure = { file: path, name: (P.brochure && P.brochure.name) || P.name + " brochure", kb: kb(f) }; changed(); paneMedia(); };
    if ($("bdrop")) dropZone($("bdrop"), "application/pdf", false, bpick);
    if ($("brep")) $("brep").onclick = function () { pick("application/pdf", false, bpick); };
    if ($("bdel")) $("bdel").onclick = function () { dropFile(P.brochure.file); P.brochure = null; changed(); paneMedia(); };
    if ($("bname")) $("bname").onchange = function () { P.brochure.name = this.value.trim() || "Project brochure"; changed(); };
    var cpick = function (fs) { if (!fs[0]) return; busy("Preparing photo…"); fileToImage(fs[0], 2200, 0.84).then(function (r) { if (P.cover) dropFile(P.cover); var path = "media/cover-" + stamp() + ".jpg"; addPending(path, r.blob); P.cover = path; closeDlg(); changed(); paneMedia(); }, function (e) { closeDlg(); toast(e.message); }); };
    if ($("cdrop")) dropZone($("cdrop"), "image/*", false, cpick);
    if ($("crep")) $("crep").onclick = function () { pick("image/*", false, cpick); };
    if ($("cdel")) $("cdel").onclick = function () { dropFile(P.cover); P.cover = ""; changed(); paneMedia(); };
    $("padd").onclick = function () { pick("image/*", true, addPhotos); };
    if ($("pdrop")) dropZone($("pdrop"), "image/*", true, addPhotos);
    var pth = $("pth");
    if (pth) {
      pth.addEventListener("change", function (e) { var i = e.target.dataset.cap; if (i != null) { P.photos[+i].cap = e.target.value.trim(); changed(); } });
      pth.addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b) return;
        if (b.dataset.del != null) { var i = +b.dataset.del; dropFile(P.photos[i].file); P.photos.splice(i, 1); }
        else if (b.dataset.mv != null) { var j = +b.dataset.mv, k = j + +b.dataset.d; if (k < 0 || k >= P.photos.length) return; var t = P.photos[j]; P.photos[j] = P.photos[k]; P.photos[k] = t; }
        changed(); paneMedia();
      });
    }
    $("dadd").onclick = function () { pick("", true, addDocs); };
    var dl = $("dlist");
    dl.addEventListener("change", function (e) { var i = e.target.dataset.dn; if (i != null) { P.docs[+i].name = e.target.value.trim() || "Document"; changed(); } });
    dl.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.ddel != null) { var i = +b.dataset.ddel; dropFile(P.docs[i].file); P.docs.splice(i, 1); }
      else if (b.dataset.dmv != null) { var j = +b.dataset.dmv; if (!j) return; var t = P.docs[j]; P.docs[j] = P.docs[j - 1]; P.docs[j - 1] = t; }
      changed(); paneMedia();
    });
  }
  function addVideo(fs) {
    var f = fs[0]; if (!f) return;
    if (f.size > MAX_VIDEO * 1048576) { toast("This video is " + (f.size / 1048576).toFixed(0) + " MB. The limit is " + MAX_VIDEO + " MB — upload it to YouTube and paste the link instead, or send a smaller copy.", 9000); return; }
    var v = P.video; dropFile(v.file); dropFile(v.poster);
    var path = "media/film-" + stamp() + "." + (extOf(f.name) || "mp4"); addPending(path, f); v.file = path; v.poster = "";
    changed(); paneMedia();
    posterFrom(f).then(function (b) { if (!b || v.file !== path) return; var pp = "media/poster-" + stamp() + ".jpg"; addPending(pp, b); v.poster = pp; changed(); if (tab === "media") paneMedia(); });
  }
  function posterFrom(f) {
    return new Promise(function (res) {
      var u = URL.createObjectURL(f), vd = document.createElement("video"); vd.muted = true; vd.playsInline = true; vd.preload = "auto"; vd.src = u;
      var done = function (b) { URL.revokeObjectURL(u); res(b); };
      vd.onloadeddata = function () { vd.currentTime = Math.min(3, (vd.duration || 6) / 3); };
      vd.onseeked = function () { try { var k = Math.min(1, 1280 / vd.videoWidth), c = document.createElement("canvas"); c.width = Math.round(vd.videoWidth * k); c.height = Math.round(vd.videoHeight * k); c.getContext("2d").drawImage(vd, 0, 0, c.width, c.height); canvasBlob(c, 0.82).then(done); } catch (e) { done(null); } };
      vd.onerror = function () { done(null); }; setTimeout(function () { done(null); }, 15000);
    });
  }
  function addPhotos(fs) {
    fs = Array.prototype.slice.call(fs).filter(function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif)$/i.test(f.name); });
    if (!fs.length) return;
    busy("Preparing " + fs.length + " photo" + (fs.length > 1 ? "s" : "") + "…");
    var i = 0, bad = 0;
    (function next() {
      if (i >= fs.length) { closeDlg(); changed(); paneMedia(); if (bad) toast(bad + " file(s) could not be opened"); return; }
      var f = fs[i++];
      fileToImage(f, 1920, 0.82).then(function (r) { var path = "media/photo-" + stamp() + "-" + i + ".jpg"; addPending(path, r.blob); P.photos.push({ file: path, cap: f.name.replace(/\.[^.]*$/, "").replace(/[_-]+/g, " ").replace(/^(img|dsc|pxl|whatsapp image)\b.*$/i, "") }); }, function () { bad++; }).then(next);
    })();
  }
  function addDocs(fs) {
    Array.prototype.forEach.call(fs, function (f) {
      if (f.size > MAX_DOC * 1048576) { toast(f.name + " is over " + MAX_DOC + " MB and was skipped", 6000); return; }
      var path = "media/doc-" + stamp() + "-" + safeName(f.name); addPending(path, f);
      P.docs.push({ file: path, name: f.name.replace(/\.[^.]*$/, "").replace(/[_-]+/g, " "), kb: kb(f) });
    });
    changed(); paneMedia();
  }

  /* ---------------- Contacts ---------------- */
  function paneContacts() {
    var el = $("pane-contacts");
    el.innerHTML = '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><div><h3 style="font-size:18px">Sales contacts</h3><p class="note" style="margin:2px 0 0">Shown on the page with Call and WhatsApp buttons. The <b>first</b> contact gets the WhatsApp enquiries from plot details and the enquiry form; use the arrows to change the order.</p></div><button class="btn p" id="cadd">+ Add contact</button></div>' +
      '<div class="ctl" id="ctl" style="margin-top:14px">' + (P.contacts.length ? P.contacts.map(function (c, i) {
        return '<div class="ct"><div class="av">' + esc((c.name || "?").trim().split(/\s+/).slice(0, 2).map(function (w) { return w[0]; }).join("").toUpperCase()) + "</div>" +
          '<input type="text" data-k="name" data-i="' + i + '" value="' + esc(c.name) + '" placeholder="Name">' +
          '<input type="text" data-k="role" data-i="' + i + '" value="' + esc(c.role) + '" placeholder="Role, e.g. Sales manager">' +
          '<input type="tel" data-k="phone" data-i="' + i + '" value="' + esc(c.phone) + '" placeholder="Phone, e.g. 98765 43210">' +
          '<label class="wa"><input type="checkbox" data-k="wa" data-i="' + i + '"' + (c.wa !== false ? " checked" : "") + "> WhatsApp</label>" +
          '<div class="mv"><button data-up="' + i + '" title="Move up" aria-label="Move up">↑</button><button data-cdel="' + i + '" title="Remove" aria-label="Remove">🗑</button></div>' +
          '<input type="email" data-k="email" data-i="' + i + '" value="' + esc(c.email || "") + '" placeholder="Email (optional)" style="grid-column:2/4">' +
          (i === 0 ? '<div class="main">★ Main contact — receives WhatsApp enquiries' + (c.phone && c.wa !== false ? " on +" + esc(waNum(c.phone)) : "") + "</div>" : "") + "</div>";
      }).join("") : '<p class="muted">No contacts yet. Add the people buyers should call.</p>') + "</div></div>";
    $("cadd").onclick = function () { P.contacts.push({ name: "", role: "", phone: "", wa: true, email: "" }); changed(); paneContacts(); var ins = $("ctl").querySelectorAll('[data-k="name"]'); ins[ins.length - 1].focus(); };
    var ctl = $("ctl");
    ctl.addEventListener("change", function (e) { var t = e.target, i = t.dataset.i, k = t.dataset.k; if (i == null) return; P.contacts[+i][k] = t.type === "checkbox" ? t.checked : t.value.trim(); changed(); if (k === "name" || k === "phone" || k === "wa") paneContacts(); });
    ctl.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.cdel != null) P.contacts.splice(+b.dataset.cdel, 1);
      else if (b.dataset.up != null) { var j = +b.dataset.up; if (!j) return; var t = P.contacts[j]; P.contacts[j] = P.contacts[j - 1]; P.contacts[j - 1] = t; }
      changed(); paneContacts();
    });
  }

  /* ---------------- Bookings ---------------- */
  var B = { set: "booked", q: "", changed: {} };
  function paneBookings() {
    var el = $("pane-bookings");
    if (!P.plots.length) { el.innerHTML = '<div class="card empty"><div><h3 style="font-size:20px">No plots yet</h3><p class="muted">Mark the plots on the layout first, or import a plot list from Excel.</p><div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn p" id="golay">Go to Layout &amp; plots</button><button class="btn" id="bimp0">Import from Excel</button></div></div></div>'; $("golay").onclick = function () { showTab("layout"); }; $("bimp0").onclick = importXlsx; return; }
    var old = {}; if (pub) JSON.parse(pub).plots.forEach(function (p) { old[p.id] = p.status; });
    var c = counts();
    el.innerHTML = '<div class="bk"><div><div class="bstats">' + ORDER.map(function (s) { return '<div style="--c:' + ST[s][1] + '"><b>' + c[s] + "</b>" + ST[s][0] + "</div>"; }).join("") + "</div>" +
      '<div class="card"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px"><span style="font-weight:700">Tap a plot to mark it</span><div class="seg" id="bset">' + ORDER.map(function (s) { return '<button data-s="' + s + '" aria-pressed="' + (B.set === s) + '">' + ST[s][0] + "</button>"; }).join("") + "</div>" +
      '<input type="search" id="bq" placeholder="Find plot" value="' + esc(B.q) + '" style="max-width:160px;margin-left:auto"></div>' +
      '<div class="chipg" id="chips">' + P.plots.map(function (p, i) { var s = ST[p.status] ? p.status : "available"; return '<button data-i="' + i + '" class="' + (s === "booked" ? "bk" : "") + (pub && old[p.id] !== undefined && old[p.id] !== p.status ? " chg" : "") + '" style="--c:' + ST[s][1] + '" title="Plot ' + esc(p.id) + " · " + ST[s][0] + '">' + esc(p.id) + "</button>"; }).join("") + "</div>" +
      '<p class="note" style="margin:10px 0 0">A white dot marks plots changed since the last publish. Press <b>Publish</b> at the bottom to update the live page.</p></div>' +
      '<details class="card" style="margin-top:14px"><summary style="font-weight:700;cursor:pointer;min-height:32px">Edit all plot details in a table</summary><div class="tsc"><table><thead><tr><th>Plot</th><th>Status</th><th>Size</th><th>Area (' + esc(P.unit) + ')</th><th>Facing</th><th>Rate ₹</th><th>Price ₹</th><th>Note</th></tr></thead><tbody id="tb">' +
      P.plots.map(function (p, i) { return "<tr><td><b>" + esc(p.id) + '</b></td><td><select data-i="' + i + '" data-k="status">' + ORDER.map(function (s) { return '<option value="' + s + '"' + (p.status === s ? " selected" : "") + ">" + ST[s][0] + "</option>"; }).join("") + "</select></td>" +
        '<td><input type="text" data-i="' + i + '" data-k="size" value="' + esc(p.size) + '"></td><td><input type="number" data-i="' + i + '" data-k="area" value="' + esc(p.area) + '" step="any"></td>' +
        '<td><select data-i="' + i + '" data-k="facing">' + FACINGS.map(function (f) { return '<option value="' + f + '"' + (p.facing === f ? " selected" : "") + ">" + (f || "—") + "</option>"; }).join("") + "</select></td>" +
        '<td><input type="number" data-i="' + i + '" data-k="rate" value="' + esc(p.rate) + '" step="any"></td><td><input type="number" data-i="' + i + '" data-k="price" value="' + esc(p.price) + '" step="any"></td><td><input type="text" data-i="' + i + '" data-k="note" value="' + esc(p.note) + '"></td></tr>'; }).join("") + "</tbody></table></div></details></div>" +
      '<div style="display:grid;gap:14px;align-content:start"><div class="card" style="display:grid;gap:10px"><h3 style="font-size:17px">Quick update</h3><p class="note" style="margin:0">Type plot numbers, for example <b>12, 15-20, 31</b>.</p><input type="text" id="bnums" placeholder="12, 15-20, 31">' +
      '<select id="bst">' + ORDER.map(function (s) { return '<option value="' + s + '"' + (s === "booked" ? " selected" : "") + ">Mark as " + ST[s][0] + "</option>"; }).join("") + '</select><button class="btn p" id="bgo">Apply</button><p class="note" id="bres" style="margin:0"></p></div>' +
      '<div class="card" style="display:grid;gap:10px"><h3 style="font-size:17px">Excel</h3><p class="note" style="margin:0">Import a plot list (columns like Plot No, Size, Area, Facing, Rate, Price, Status, Remarks) to fill details or statuses in one go, or download the current list.</p><button class="btn" id="bimp">Import Excel / CSV</button><button class="btn" id="bexp">Download plot list (Excel)</button></div></div></div>';
    $("bset").onclick = function (e) { var b = e.target.closest("[data-s]"); if (!b) return; B.set = b.dataset.s; $("bset").querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", x.dataset.s === B.set); }); };
    var filt = function () { var q = B.q.toLowerCase(); $("chips").querySelectorAll("button").forEach(function (b) { b.classList.toggle("off", !!q && P.plots[+b.dataset.i].id.toLowerCase().indexOf(q) !== 0); }); };
    $("bq").oninput = function () { B.q = this.value.trim(); filt(); }; filt();
    $("chips").onclick = function (e) {
      var b = e.target.closest("[data-i]"); if (!b) return; var p = P.plots[+b.dataset.i];
      p.status = p.status === B.set ? "available" : B.set; changed();
      var s = p.status; b.style.setProperty("--c", ST[s][1]); b.className = (s === "booked" ? "bk" : "") + (pub && old[p.id] !== undefined && old[p.id] !== s ? " chg" : ""); b.title = "Plot " + p.id + " · " + ST[s][0];
      var cc = counts(); el.querySelectorAll(".bstats b").forEach(function (x, k) { x.textContent = cc[ORDER[k]]; });
      toast("Plot " + p.id + ": " + ST[s][0], 1600);
    };
    $("tb").addEventListener("change", function (e) { var t = e.target, i = t.dataset.i, k = t.dataset.k; if (i == null) return; var v = t.value; P.plots[+i][k] = (k === "area" || k === "rate" || k === "price") ? (v === "" ? "" : +v) : v; changed(); if (k === "status") paneBookings(); });
    $("bgo").onclick = function () {
      var want = parseNums($("bnums").value), st = $("bst").value, hit = [], miss = [];
      want.forEach(function (id) { var p = P.plots.find(function (x) { return x.id.toLowerCase() === id.toLowerCase(); }); if (p) { p.status = st; hit.push(p.id); } else miss.push(id); });
      if (hit.length) changed();
      paneBookings(); $("bres").textContent = (hit.length ? hit.length + " plot(s) marked " + ST[st][0] + ". " : "") + (miss.length ? "Not found: " + miss.slice(0, 12).join(", ") + (miss.length > 12 ? "…" : "") : "");
    };
    $("bimp").onclick = importXlsx; $("bexp").onclick = exportXlsx;
  }
  function parseNums(t) {
    var out = [];
    String(t).split(/[\s,;]+/).filter(Boolean).forEach(function (part) {
      var m = /^([A-Za-z-]*)(\d+)\s*[-–to]+\s*\1?(\d+)$/.exec(part.replace(/\s+/g, ""));
      if (m && +m[3] >= +m[2] && +m[3] - +m[2] < 1000) { for (var n = +m[2]; n <= +m[3]; n++) out.push(m[1] + n); } else out.push(part);
    });
    return out;
  }
  var xlsxP = null;
  function xlsx() { if (!xlsxP) xlsxP = loadScript("../pahani-report/lib/xlsx.full.min.js").then(function () { return window.XLSX; }); return xlsxP; }
  function importXlsx() {
    pick(".xlsx,.xls,.csv", false, function (fs) {
      var f = fs[0]; if (!f) return;
      Promise.all([xlsx(), f.arrayBuffer()]).then(function (r) {
        var X = r[0], wb = X.read(r[1], { type: "array" }), rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "" });
        var hi = rows.findIndex(function (row) { return row.some(function (c) { return /plot/i.test(String(c)); }); }); if (hi < 0) throw new Error("No column with \"Plot\" in its heading was found.");
        var hd = rows[hi].map(function (c) { return String(c).toLowerCase(); });
        var col = function (re, not) { return hd.findIndex(function (h) { return re.test(h) && !(not && not.test(h)); }); };
        var C = { id: col(/plot/, /size|area|facing|status|rate|price/), size: col(/size|dimension|measure/), area: col(/area|extent|sq/, /rate|price/), facing: col(/fac/), rate: col(/rate|per/), price: col(/price|amount|value|total|cost/, /rate|per/), status: col(/status|booked|sold/), note: col(/note|remark/) };
        var upd = 0, add = 0, miss = [];
        snapshot();
        rows.slice(hi + 1).forEach(function (row) {
          var id = String(row[C.id] == null ? "" : row[C.id]).trim(); if (!id) return;
          var p = P.plots.find(function (x) { return x.id.toLowerCase() === id.toLowerCase(); });
          if (!p) { miss.push(id); return; }
          var g = function (k) { return C[k] >= 0 ? row[C[k]] : ""; };
          if (C.size >= 0 && g("size") !== "") p.size = String(g("size"));
          ["area", "rate", "price"].forEach(function (k) { var v = g(k); if (v !== "" && !isNaN(+String(v).replace(/[,₹\s]/g, ""))) p[k] = +String(v).replace(/[,₹\s]/g, ""); });
          if (C.facing >= 0 && g("facing")) { var fv = String(g("facing")).trim().toLowerCase(); var fm = FACINGS.find(function (x) { return x && (x.toLowerCase() === fv || x.toLowerCase().replace("-", "") === fv.replace(/[\s-]/g, "") || (fv.length <= 2 && x.split("-").map(function (w) { return w[0]; }).join("").toLowerCase() === fv)); }); p.facing = fm || String(g("facing")); }
          if (C.status >= 0 && g("status")) { var s = String(g("status")).toLowerCase(); p.status = /sold|regist/.test(s) ? "sold" : /book|advance|reserv|token/.test(s) ? "booked" : /hold|block|not/.test(s) ? "hold" : "available"; }
          if (C.note >= 0 && g("note") !== "") p.note = String(g("note"));
          upd++;
        });
        changed(); paneBookings();
        openDlg("<h2>Excel imported</h2><p><b>" + upd + "</b> plots updated from " + esc(f.name) + ".</p>" + (miss.length ? '<p class="note">' + miss.length + " plot number(s) in the file are not marked on the layout yet: " + esc(miss.slice(0, 30).join(", ")) + (miss.length > 30 ? "…" : "") + "</p>" : "") + '<button class="btn p" id="okx">OK</button>');
        $("okx").onclick = closeDlg;
      }).catch(function (e) { toast("Import failed: " + e.message, 7000); });
    });
  }
  function exportXlsx() {
    xlsx().then(function (X) {
      var rows = [["Plot No", "Status", "Size", "Area (" + P.unit + ")", "Facing", "Rate (₹/" + P.unit + ")", "Price (₹)", "Remarks"]].concat(P.plots.map(function (p) { return [p.id, ST[p.status] ? ST[p.status][0] : "Available", p.size, p.area, p.facing, p.rate, p.price || (p.rate && p.area ? p.rate * p.area : ""), p.note]; }));
      var ws = X.utils.aoa_to_sheet(rows); ws["!cols"] = [8, 12, 12, 12, 12, 14, 14, 24].map(function (w) { return { wch: w }; });
      var wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, "Plots"); X.writeFile(wb, P.slug + "-plots-" + new Date().toISOString().slice(0, 10) + ".xlsx");
    });
  }

  /* ---------------- Publish ---------------- */
  function pageHtml(d) {
    var title = d.name + (d.location ? " · " + d.location : ""), desc = d.tagline || ("Plots, layout, brochure and contacts for " + d.name + ".");
    var img = d.cover || (d.photos[0] && d.photos[0].file) || (d.video && d.video.poster) || (d.layout && d.layout.img) || "";
    var url = liveUrl(d.slug);
    return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<title>' + esc(title) + "</title>\n" +
      '<meta name="description" content="' + esc(desc) + '">\n<meta name="theme-color" content="' + esc(d.color) + '">\n<link rel="canonical" href="' + url + '">\n' +
      '<meta property="og:type" content="website">\n<meta property="og:site_name" content="' + esc(d.name) + '">\n<meta property="og:title" content="' + esc(d.name) + '">\n<meta property="og:description" content="' + esc(desc) + '">\n<meta property="og:url" content="' + url + '">\n' +
      (img ? '<meta property="og:image" content="' + url + esc(img) + '">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:image" content="' + url + esc(img) + '">\n' : "") +
      '<link rel="icon" href="../../favicon.svg" type="image/svg+xml">\n<link rel="preconnect" href="https://fonts.googleapis.com">\n<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;700;800&display=swap" rel="stylesheet">\n' +
      '<link rel="stylesheet" href="../viewer.css?v=' + VIEWER_V + '">\n<script defer src="../../assets/track.js?v=1"></script>\n</head>\n<body>\n<div id="app"><div class="load">Loading ' + esc(d.name) + '…</div></div>\n<noscript>Please turn on JavaScript to see this project page.</noscript>\n<script src="../viewer.js?v=' + VIEWER_V + '"></script>\n</body>\n</html>\n';
  }
  function publish() {
    if (!P.name.trim()) { toast("Add the project name first"); showTab("details"); return; }
    var d = clone(P); delete d._saved; d.updated = new Date().toISOString();
    var base = "sites/" + d.slug + "/", used = {}; mediaOf(d).forEach(function (f) { used[f] = 1; });
    var files = [], dels = [];
    Object.keys(pending).forEach(function (p) { if (used[p]) files.push({ path: base + p, blob: pending[p], rel: p }); });
    Object.keys(publishedFiles).forEach(function (p) { if (!used[p]) dels.push(base + p); });
    openDlg('<h2>Publishing…</h2><div class="prog"><i id="pg"></i></div><div class="plog" id="plog">Reading the projects list…</div>');
    var logEl = $("plog"), bar = $("pg");
    var log = function (m, fr) { if (m) logEl.textContent = m; if (fr != null) bar.style.width = Math.round(fr * 100) + "%"; };
    var c = counts();
    readRepoFile("sites/index.json").then(function (t) {
      var list = t ? JSON.parse(t) : [], e = { slug: d.slug, name: d.name, location: d.location, cover: d.cover || (d.photos[0] && d.photos[0].file) || (d.video && d.video.poster) || "", plots: d.plots.length, available: c.available, booked: c.booked, sold: c.sold, updated: d.updated };
      var at = list.findIndex(function (x) { return x.slug === d.slug; }); if (at >= 0) list[at] = e; else list.unshift(e);
      files.push({ path: base + "data.json", text: JSON.stringify(d, null, 1) });
      files.push({ path: base + "index.html", text: pageHtml(d) });
      files.push({ path: "sites/index.json", text: JSON.stringify(list, null, 1) });
      projects = list;
      var nf = files.filter(function (f) { return f.blob; }).length;
      return commit(files, dels, (pub === null ? "Plot Studio: publish " : "Plot Studio: update ") + d.name + (nf ? " (" + nf + " file" + (nf > 1 ? "s" : "") + ")" : "") + " — " + c.available + " available, " + c.booked + " booked, " + c.sold + " sold", log);
    }).then(function () {
      files.forEach(function (f) { if (f.rel) { idbDel(P.slug + "|" + f.rel); delete pending[f.rel]; } });
      Object.keys(pending).forEach(dropFile);
      P.updated = d.updated; pub = JSON.stringify(d); publishedFiles = {}; mediaOf(d).forEach(function (f) { publishedFiles[f] = 1; });
      ls("pstudio.draft." + P.slug, null); pubBar();
      var u = liveUrl();
      $("dlgbody").innerHTML = '<h2>Published ✓</h2><p>The page updates on the website within 1–2 minutes.</p><div class="big">' + esc(u.replace("https://", "")) + '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn p" href="' + esc(u) + '" target="_blank" rel="noopener">Open page ↗</a><button class="btn" id="pcp">Copy link</button><a class="btn g" href="https://wa.me/?text=' + encodeURIComponent(P.name + " — plots, layout and brochure: " + u) + '" target="_blank" rel="noopener">Share on WhatsApp</a><button class="btn" id="pok">Done</button></div>';
      $("pcp").onclick = function () { copy(u); }; $("pok").onclick = function () { closeDlg(); if (tab === "bookings") paneBookings(); };
    }).catch(function (e) {
      $("dlgbody").innerHTML = '<h2>Not published</h2><p style="color:var(--danger)">' + esc(e.message) + '</p><p class="note">Your changes are still here on this device. Check the internet connection and press Publish again.' + (e.status === 401 || e.status === 403 ? " The GitHub key may have expired: sign out from the GitHub key button and paste a new one." : "") + '</p><button class="btn p" id="pok">OK</button>';
      $("pok").onclick = closeDlg;
    });
  }
  function deleteProject() {
    openDlg("<h2>Delete " + esc(P.name) + "?</h2><p>This removes the page <b>" + esc(liveUrl().replace("https://", "")) + "</b> and all its files from the website. People who open the link will see an error.</p>" +
      '<label class="f">Type <b>DELETE</b> to confirm<input type="text" id="dcf"></label><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" id="dno">Cancel</button><button class="btn dz" id="dyes">Delete project</button></div>');
    $("dno").onclick = closeDlg;
    $("dyes").onclick = function () {
      if ($("dcf").value.trim() !== "DELETE") { toast("Type DELETE to confirm"); return; }
      var base = "sites/" + P.slug + "/", dels = Object.keys(publishedFiles).map(function (p) { return base + p; }).concat([base + "data.json", base + "index.html"]);
      $("dlgbody").innerHTML = '<h2>Deleting…</h2><div class="prog"><i id="pg"></i></div><div class="plog" id="plog"></div>';
      readRepoFile("sites/index.json").then(function (t) {
        var list = (t ? JSON.parse(t) : []).filter(function (x) { return x.slug !== P.slug; });
        return commit([{ path: "sites/index.json", text: JSON.stringify(list, null, 1) }], dels, "Plot Studio: delete " + P.name, function (m, f) { if (m) $("plog").textContent = m; if (f != null) $("pg").style.width = f * 100 + "%"; });
      }).then(function () { Object.keys(pending).forEach(dropFile); ls("pstudio.draft." + P.slug, null); closeDlg(); toast("Project deleted"); P = null; home(); })
        .catch(function (e) { $("dlgbody").innerHTML = '<h2>Not deleted</h2><p style="color:var(--danger)">' + esc(e.message) + '</p><button class="btn p" id="pok">OK</button>'; $("pok").onclick = closeDlg; });
    };
  }

  /* ---------------- ui bits ---------------- */
  function openDlg(h) { $("dlgbody").innerHTML = h; var d = $("dlg"); if (!d.open) { try { d.showModal(); } catch (e) { d.setAttribute("open", ""); } } }
  function closeDlg() { var d = $("dlg"); try { d.close(); } catch (e) { d.removeAttribute("open"); } }
  function busy(m) { openDlg('<h2 style="font-size:18px">' + esc(m) + '</h2><div class="prog"><i style="width:60%"></i></div>'); }
  function pick(accept, multi, cb) { var i = $("fpick"); i.value = ""; i.accept = accept; i.multiple = !!multi; i.onchange = function () { if (i.files.length) cb(i.files); }; i.click(); }
  function dropZone(el, accept, multi, cb) {
    el.tabIndex = 0; el.setAttribute("role", "button");
    el.onclick = function () { pick(accept, multi, cb); };
    el.onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(accept, multi, cb); } };
    el.ondragover = function (e) { e.preventDefault(); el.classList.add("over"); };
    el.ondragleave = function () { el.classList.remove("over"); };
    el.ondrop = function (e) { e.preventDefault(); el.classList.remove("over"); if (e.dataTransfer.files.length) cb(multi ? e.dataTransfer.files : [e.dataTransfer.files[0]]); };
  }
  function cen(pts) { var x = 0, y = 0; pts.forEach(function (p) { x += p[0]; y += p[1]; }); return [+(x / pts.length).toFixed(1), +(y / pts.length).toFixed(1)]; }
  function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
})();
