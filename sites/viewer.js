/* Plot Studio — public project page. Every sites/<slug>/index.html loads this file; it reads data.json from the same folder.
   data.json is written by tools/plot-studio/. Fields are described at the top of tools/plot-studio/studio.js. */
(function () {
  "use strict";
  var app = document.getElementById("app");
  var ST = { available: ["Available", "var(--av)"], booked: ["Booked", "var(--bk)"], sold: ["Sold", "var(--sd)"], hold: ["Not for sale", "var(--hd)"] };
  var ORDER = ["available", "booked", "sold", "hold"];
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function inr(n) { return "₹" + Math.round(n).toLocaleString("en-IN"); }
  function money(n) { return n >= 1e7 ? "₹" + (n / 1e7).toFixed(2).replace(/\.?0+$/, "") + " Cr" : n >= 1e5 ? "₹" + (n / 1e5).toFixed(2).replace(/\.?0+$/, "") + " L" : inr(n); }
  function waNum(p) { var d = String(p || "").replace(/\D/g, ""); if (d.length === 10) d = "91" + d; return d; }
  function telNum(p) { var d = String(p || "").replace(/[^\d+]/g, ""); return d; }
  function safeUrl(u) { u = String(u || ""); return /^(https?:)?\/\//i.test(u) || /^[\w.\/-]+$/.test(u) ? u : ""; }
  function ext(f) { var m = /\.([a-z0-9]+)$/i.exec(f || ""); return m ? m[1].toUpperCase() : "FILE"; }
  function ytId(u) { var m = /(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/.exec(u || ""); return m ? m[1] : ""; }
  var I = {
    phone: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6.6 10.8a15.2 15.2 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1L6.6 10.8Z"/></svg>',
    wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.2 1.4 2.5 1.6.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3Z"/></svg>',
    dl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14"/></svg>',
    pin: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg>'
  };

  fetch("data.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(render).catch(function () { app.innerHTML = '<div class="load">This project page could not be loaded. Please try again in a minute.</div>'; });

  function render(D) {
    var root = document.documentElement.style;
    if (D.color) root.setProperty("--brand", D.color), root.setProperty("--brandD", shade(D.color, -0.35));
    if (D.accent) root.setProperty("--acc", D.accent);
    var plots = D.plots || [], L = D.layout || null, unit = D.unit || "sq yd";
    var contacts = (D.contacts || []).filter(function (c) { return c && c.name; });
    var main = contacts[0] || null, waMain = main && main.wa !== false ? waNum(main.phone) : "";
    var photos = D.photos || [], docs = D.docs || [], hl = (D.highlights || []).filter(Boolean);
    var hasVid = D.video && (D.video.file || ytId(D.video.youtube));
    var cover = D.cover || (photos[0] && photos[0].file) || (D.video && D.video.poster) || "";
    var counts = { available: 0, booked: 0, sold: 0, hold: 0 };
    plots.forEach(function (p) { counts[p.status in counts ? p.status : "available"]++; });
    var upd = D.updated ? new Date(D.updated) : null;
    var updTxt = upd && !isNaN(upd) ? upd.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";
    var nav = [L && ["layout", "Plots"], hasVid && ["film", "Film"], photos.length && ["gallery", "Gallery"], (D.brochure || docs.length) && ["docs", "Brochure"], D.location && ["location", "Location"], ["contact", "Contact"]].filter(Boolean);
    document.title = D.name + (D.location ? " · " + D.location : "");

    var h = "";
    h += '<header class="bar"><div class="wrap"><div class="nm">' + esc(D.name) + '</div><nav>' + nav.map(function (n) { return '<a href="#' + n[0] + '">' + n[1] + "</a>"; }).join("") + "</nav>" +
      (main ? '<a class="cta" href="tel:' + esc(telNum(main.phone)) + '">Call ' + esc(main.phone) + "</a>" : "") + "</div></header>";
    h += '<section class="hero"' + (cover ? ' style="background-image:url(\'' + esc(safeUrl(cover)) + '\')"' : "") + '><div class="wrap"><h1>' + esc(D.name) + "</h1>" +
      (D.tagline ? "<p>" + esc(D.tagline) + "</p>" : "") + (D.location ? '<div class="loc">' + I.pin + esc(D.location) + "</div>" : "") +
      (plots.length ? '<div class="chips"><div class="stat"><b>' + counts.available + '</b><span>Plots available</span></div><div class="stat"><b>' + plots.length + '</b><span>Total plots</span></div>' + (counts.booked + counts.sold ? '<div class="stat"><b>' + (counts.booked + counts.sold) + '</b><span>Booked &amp; sold</span></div>' : "") + "</div>" : "") +
      '<div class="btns">' + (L ? '<a class="btn p" href="#layout">See available plots</a>' : "") + (hasVid ? '<a class="btn o" href="#film">▶ Watch film</a>' : "") +
      (D.brochure ? '<a class="btn o" href="' + esc(safeUrl(D.brochure.file)) + '" download>' + I.dl + "Brochure</a>" : "") + "</div></div></section>";

    if (L) {
      h += '<section class="s" id="layout"><div class="wrap"><h2>Plot layout</h2><p class="lead">Tap any plot to see its details' + (updTxt ? ". Bookings updated " + esc(updTxt) : "") + '.</p>' +
        '<div class="legend">' + ORDER.filter(function (s) { return s !== "hold" || counts.hold; }).map(function (s) { return '<span style="--c:' + ST[s][1] + '">' + ST[s][0] + "</span>"; }).join("") + "</div>" +
        '<div class="viewer" style="--ar:' + (L.w / L.h).toFixed(4) + '"><div class="stage"><div class="mapbox"><svg id="lay" class="lb-' + esc(D.labels || "zoom") + '" viewBox="0 0 ' + L.w + " " + L.h + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Plot layout"></svg>' +
        '<div class="tools"><button id="zi" aria-label="Zoom in">+</button><button id="zo" aria-label="Zoom out">−</button><button id="zr" aria-label="Reset view" style="font-size:15px">⤢</button></div>' +
        '<div class="hint">Drag to move · pinch or scroll to zoom · tap a plot</div></div><div id="sheet" hidden role="dialog" aria-label="Plot details"></div></div>' +
        '<aside class="side"><div class="stats">' + ["available", "booked", "sold"].map(function (s) { return '<div style="--c:' + ST[s][1] + '"><b>' + counts[s] + "</b>" + ST[s][0] + "</div>"; }).join("") + "</div>" +
        '<div><h4>Find a plot</h4><input id="q" type="search" placeholder="Plot number" autocomplete="off"></div>' +
        '<div><h4>Show</h4><div class="fch" id="fs">' + ORDER.filter(function (s) { return s !== "hold" || counts.hold; }).map(function (s) { return '<button data-s="' + s + '" aria-pressed="true">' + ST[s][0] + "</button>"; }).join("") + "</div></div>" +
        (facings(plots).length > 1 ? '<div><h4>Facing</h4><select id="ff"><option value="">Any facing</option>' + facings(plots).map(function (f) { return "<option>" + esc(f) + "</option>"; }).join("") + "</select></div>" : "") +
        '<div class="cnt" id="cnt"></div>' + (L.pdf ? '<a class="btn" href="' + esc(safeUrl(L.pdf)) + '" download>' + I.dl + "Layout PDF</a>" : "") +
        (updTxt ? '<div class="upd">Plot status updated on <b>' + esc(updTxt) + "</b></div>" : "") + "</aside></div></div></section>";
    }
    if (hl.length || D.about) {
      h += '<section class="s" id="about"><div class="wrap two"><div><h2>About the project</h2>' + (D.about ? '<p class="about">' + esc(D.about) + "</p>" : "") + "</div>" +
        (hl.length ? '<ul class="hl">' + hl.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" : "") + "</div></section>";
    }
    if (hasVid) {
      var yid = ytId(D.video.youtube);
      h += '<section class="film" id="film"><div class="wrap"><h2>Project film</h2><p class="lead" style="color:#ffffffb0">Watch the project film.</p><div class="vid">' +
        (D.video.file ? '<video src="' + esc(safeUrl(D.video.file)) + '"' + (D.video.poster ? ' poster="' + esc(safeUrl(D.video.poster)) + '"' : "") + ' controls playsinline preload="metadata"></video>'
          : '<iframe src="https://www.youtube-nocookie.com/embed/' + yid + '" title="Project film" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe>') + "</div></div></section>";
    }
    if (photos.length) {
      h += '<section class="s" id="gallery"><div class="wrap"><div class="ghead"><h2>Gallery</h2><div class="arrows"><button id="gp" aria-label="Previous">‹</button><button id="gn" aria-label="Next">›</button></div></div><p class="lead">Tap a photo to see it full size.</p><div class="gal" id="gal">' +
        photos.map(function (p, i) { return '<button data-i="' + i + '"><img src="' + esc(safeUrl(p.file)) + '" alt="' + esc(p.cap || D.name) + '" loading="lazy">' + (p.cap ? "<span>" + esc(p.cap) + "</span>" : "") + "</button>"; }).join("") + "</div></div></section>";
    }
    if (D.brochure || docs.length) {
      h += '<section class="s" id="docs"><div class="wrap"><h2>Brochure &amp; documents</h2><p class="lead">Download and keep a copy.</p><div class="docs">' +
        (D.brochure ? '<a class="doc big" href="' + esc(safeUrl(D.brochure.file)) + '" download><div class="ic">' + I.dl + '</div><div><b>' + esc(D.brochure.name || "Project brochure") + "</b><span>" + ext(D.brochure.file) + (D.brochure.kb ? " · " + size(D.brochure.kb) : "") + "</span></div></a>" : "") +
        docs.map(function (d) { return '<a class="doc" href="' + esc(safeUrl(d.file)) + '" download><div class="ic">' + ext(d.file) + "</div><div><b>" + esc(d.name || "Document") + "</b><span>" + ext(d.file) + (d.kb ? " · " + size(d.kb) : "") + "</span></div></a>"; }).join("") + "</div></div></section>";
    }
    if (D.location) {
      var mq = D.mapsQuery || D.location;
      h += '<section class="s" id="location"><div class="wrap two"><div><h2>Location</h2><p class="lead">' + esc(D.location) + '</p><a class="btn d" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(mq) + '" target="_blank" rel="noopener">' + I.pin + "Open in Google Maps</a></div>" +
        '<iframe class="map" title="Map" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://www.google.com/maps?q=' + encodeURIComponent(mq) + '&output=embed"></iframe></div></section>';
    }
    h += '<section class="s" id="contact"><div class="wrap"><h2>Contact us</h2><p class="lead">Call or WhatsApp the sales team for a site visit.</p>' +
      (contacts.length ? '<div class="ppl">' + contacts.map(function (c) {
        var w = c.wa !== false ? waNum(c.phone) : "";
        return '<div class="pp"><div class="av">' + esc(initials(c.name)) + "</div><h3>" + esc(c.name) + "</h3>" + (c.role ? '<div class="rl">' + esc(c.role) + "</div>" : "") +
          (c.phone ? '<div class="ph">' + esc(c.phone) + "</div>" : "") + (c.email ? '<div class="rl">' + esc(c.email) + "</div>" : "") +
          '<div class="row">' + (c.phone ? '<a class="btn d" href="tel:' + esc(telNum(c.phone)) + '">' + I.phone + "Call</a>" : "") +
          (w ? '<a class="btn g" href="https://wa.me/' + w + "?text=" + encodeURIComponent("Hello, I am interested in " + D.name + ".") + '" target="_blank" rel="noopener">' + I.wa + "WhatsApp</a>" : "") + "</div></div>";
      }).join("") + "</div>" : '<p class="lead">Contact details coming soon.</p>') +
      (waMain ? '<div class="enq"><div><h3>Send an enquiry</h3><p class="lead" style="margin:6px 0 0">Your message opens in WhatsApp to ' + esc(main.name) + ".</p></div>" +
        '<form id="enq"><input id="en" required placeholder="Your name" autocomplete="name"><input id="ep" placeholder="Your phone" inputmode="tel" autocomplete="tel">' +
        '<input id="eplot" placeholder="Plot number (optional)"><select id="ewhen"><option value="">Site visit?</option><option>This week</option><option>This weekend</option><option>Just information</option></select>' +
        '<button class="btn g">' + I.wa + "Send on WhatsApp</button></form></div>" : "") + "</div></section>";
    h += '<footer><div class="wrap"><div><b>' + esc(D.name) + "</b>" + (D.location ? "<br>" + esc(D.location) : "") + "</div><div>" + (updTxt ? "Updated " + esc(updTxt) + " · " : "") + 'Page by <a href="/" style="color:var(--acc)">RaghusLogicLab</a></div></div></footer>';
    h += '<div class="mbar">' + (main ? '<a class="btn d" href="tel:' + esc(telNum(main.phone)) + '">' + I.phone + "Call</a>" : "") + (waMain ? '<a class="btn g" href="https://wa.me/' + waMain + "?text=" + encodeURIComponent("Hello, I am interested in " + D.name + ".") + '" target="_blank" rel="noopener">' + I.wa + "WhatsApp</a>" : "") +
      (D.brochure ? '<a class="btn" href="' + esc(safeUrl(D.brochure.file)) + '" download>' + I.dl + "Brochure</a>" : (L ? '<a class="btn p" href="#layout">Plots</a>' : "")) + "</div>";
    h += '<div id="lb" hidden role="dialog" aria-label="Photo"><button class="lbx" aria-label="Close">×</button><button class="lbp" aria-label="Previous">‹</button><div><img alt=""><p></p></div><button class="lbn" aria-label="Next">›</button></div><div id="toast" hidden></div>';
    app.innerHTML = h;

    function toast(m) { var t = document.getElementById("toast"); t.textContent = m; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(function () { t.hidden = true; }, 3000); }

    /* gallery + lightbox */
    var gal = document.getElementById("gal");
    if (gal) {
      var step = function (d) { gal.scrollBy({ left: d * (gal.firstElementChild.getBoundingClientRect().width + 12), behavior: "smooth" }); };
      document.getElementById("gp").onclick = function () { step(-1); }; document.getElementById("gn").onclick = function () { step(1); };
      var lb = document.getElementById("lb"), li = 0;
      var show = function (i) { li = (i + photos.length) % photos.length; lb.querySelector("img").src = safeUrl(photos[li].file); lb.querySelector("img").alt = photos[li].cap || ""; lb.querySelector("p").textContent = photos[li].cap || ""; lb.hidden = false; };
      gal.addEventListener("click", function (e) { var b = e.target.closest("[data-i]"); if (b) show(+b.dataset.i); });
      lb.addEventListener("click", function (e) { if (e.target.closest(".lbx") || e.target === lb) lb.hidden = true; else if (e.target.closest(".lbp")) show(li - 1); else if (e.target.closest(".lbn")) show(li + 1); });
      document.addEventListener("keydown", function (e) { if (lb.hidden) return; if (e.key === "Escape") lb.hidden = true; if (e.key === "ArrowLeft") show(li - 1); if (e.key === "ArrowRight") show(li + 1); });
    }
    /* enquiry */
    var ef = document.getElementById("enq");
    if (ef) ef.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = function (id) { return document.getElementById(id).value.trim(); };
      var msg = "Hello, I am interested in " + D.name + "." + (v("eplot") ? "\nPlot: " + v("eplot") : "") + "\nName: " + v("en") + (v("ep") ? "\nPhone: " + v("ep") : "") + (v("ewhen") ? "\nSite visit: " + v("ewhen") : "");
      var a = document.createElement("a"); a.href = "https://wa.me/" + waMain + "?text=" + encodeURIComponent(msg); a.target = "_blank"; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
      toast("Opening WhatsApp…");
    });
    if (L) layoutViewer(D, plots, L, unit, main, waMain, toast);
  }

  function layoutViewer(D, plots, L, unit, main, waMain, toast) {
    var svg = document.getElementById("lay"), sheet = document.getElementById("sheet"), NS = "http://www.w3.org/2000/svg";
    svg.style.setProperty("--sw", "1.2");
    var g = '<image href="' + esc(safeUrl(L.img)) + '" x="0" y="0" width="' + L.w + '" height="' + L.h + '"/>';
    g += plots.map(function (p, i) {
      var c = cen(p.pts), s = ST[p.status] ? p.status : "available";
      return '<g class="pl" data-i="' + i + '" style="--c:' + ST[s][1] + '"><polygon points="' + p.pts.map(function (q) { return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join(" ") + '"/><text x="' + c[0].toFixed(1) + '" y="' + c[1].toFixed(1) + '" font-size="' + fit(p.pts).toFixed(1) + '">' + esc(p.id) + "</text></g>";
    }).join("");
    svg.innerHTML = g;
    var els = svg.querySelectorAll(".pl");
    var f = { st: {}, q: "", face: "" }, sel = -1;
    ORDER.forEach(function (s) { f.st[s] = true; });
    function match(p) { return f.st[ST[p.status] ? p.status : "available"] && (!f.q || String(p.id).toLowerCase().indexOf(f.q) === 0) && (!f.face || p.facing === f.face); }
    function draw() {
      var n = 0;
      plots.forEach(function (p, i) { var m = match(p); if (m) n++; els[i].setAttribute("class", "pl" + (m ? "" : " off") + (sel === i ? " sel" : "")); });
      document.getElementById("cnt").textContent = "Showing " + n + " of " + plots.length + " plots";
      drawSheet();
    }
    function drawSheet() {
      var p = plots[sel]; if (!p) { sheet.hidden = true; return; }
      var s = ST[p.status] ? p.status : "available";
      var total = p.price || (p.rate && p.area ? p.rate * p.area : 0);
      var rows = [p.size && ["Size", p.size], p.area && ["Area", p.area + " " + unit], p.facing && ["Facing", p.facing], D.showPrices !== false && p.rate && ["Rate", inr(p.rate) + " / " + unit], p.note && ["Note", p.note]].filter(Boolean);
      var msg = "Hello, I am interested in Plot " + p.id + " at " + D.name + ". Please share the details.";
      sheet.innerHTML = '<div class="sh"><h3>Plot ' + esc(p.id) + '</h3><span class="pill" style="--c:' + ST[s][1] + '">' + ST[s][0] + '</span><button class="x" id="cx" aria-label="Close">×</button></div>' +
        (rows.length ? "<dl>" + rows.map(function (r) { return "<dt>" + r[0] + "</dt><dd>" + esc(r[1]) + "</dd>"; }).join("") + "</dl>" : "<p class=\"lead\">Ask the sales team for this plot's details.</p>") +
        (D.showPrices !== false && total && s === "available" ? '<div style="font-size:13px;color:var(--mute)">Total price</div><p class="price">' + money(total) + "</p>" : "") +
        '<div class="row">' + (s === "available" && waMain ? '<a class="btn g" href="https://wa.me/' + waMain + "?text=" + encodeURIComponent(msg) + '" target="_blank" rel="noopener">' + I.wa + "Enquire</a>" : "") +
        (s === "available" && main ? '<a class="btn d" href="tel:' + esc(telNum(main.phone)) + '">' + I.phone + "Call</a>" : "") + '<button class="btn" id="cl">Copy link</button></div>';
      sheet.hidden = false;
    }
    function select(i, focus) {
      sel = i; try { history.replaceState(null, "", i >= 0 ? "#plot-" + encodeURIComponent(plots[i].id) : location.pathname + location.search); } catch (e) {}
      if (i >= 0 && focus) focusOn(i);
      draw();
      if (i >= 0) requestAnimationFrame(function () { if (matchMedia("(max-width:900px)").matches) sheet.scrollIntoView({ block: "nearest", behavior: "smooth" }); });
    }
    sheet.addEventListener("click", function (e) {
      var t = e.target.closest("button"); if (!t) return;
      if (t.id === "cx") select(-1);
      if (t.id === "cl") { var link = location.href.split("#")[0] + "#plot-" + encodeURIComponent(plots[sel].id); try { navigator.clipboard.writeText(link).then(function () { toast("Link to plot " + plots[sel].id + " copied"); }, function () { toast(link); }); } catch (er) { toast(link); } }
    });
    document.getElementById("fs").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; f.st[b.dataset.s] = !f.st[b.dataset.s]; b.setAttribute("aria-pressed", f.st[b.dataset.s]); draw(); });
    var ff = document.getElementById("ff"); if (ff) ff.onchange = function () { f.face = ff.value; draw(); };
    var q = document.getElementById("q");
    q.oninput = function () { f.q = q.value.trim().toLowerCase(); draw(); };
    q.onkeydown = function (e) { if (e.key !== "Enter") return; var i = plots.findIndex(function (p) { return String(p.id).toLowerCase() === f.q; }); if (i < 0) i = plots.findIndex(match); if (i >= 0) select(i, true); };

    /* pan & zoom on the viewBox */
    var B = { x: 0, y: 0, w: L.w, h: L.h }, vb = { x: 0, y: 0, w: L.w, h: L.h };
    function setVB() { svg.setAttribute("viewBox", vb.x + " " + vb.y + " " + vb.w + " " + vb.h); svg.classList.toggle("z", vb.w < B.w * 0.45); }
    function toSvg(cx, cy) { var m = svg.getScreenCTM(); if (!m) return { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 }; var pt = new DOMPoint(cx, cy).matrixTransform(m.inverse()); return { x: pt.x, y: pt.y }; }
    function zoomAt(px, py, k) { var nw = Math.min(B.w * 1.4, Math.max(B.w / 14, vb.w * k)); k = nw / vb.w; vb = { x: px - (px - vb.x) * k, y: py - (py - vb.y) * k, w: vb.w * k, h: vb.h * k }; setVB(); }
    function panBy(dx, dy) { var r = svg.getBoundingClientRect(), u = Math.max(vb.w / r.width, vb.h / r.height); vb.x -= dx * u; vb.y -= dy * u; setVB(); }
    function focusOn(i) { var c = cen(plots[i].pts), w = Math.min(vb.w, B.w / 3.2), hh = w * B.h / B.w; vb = { x: c[0] - w / 2, y: c[1] - hh / 2, w: w, h: hh }; setVB(); }
    document.getElementById("zi").onclick = function () { zoomAt(vb.x + vb.w / 2, vb.y + vb.h / 2, 0.7); };
    document.getElementById("zo").onclick = function () { zoomAt(vb.x + vb.w / 2, vb.y + vb.h / 2, 1 / 0.7); };
    document.getElementById("zr").onclick = function () { vb = { x: 0, y: 0, w: B.w, h: B.h }; setVB(); };
    svg.addEventListener("wheel", function (e) { e.preventDefault(); var p = toSvg(e.clientX, e.clientY); zoomAt(p.x, p.y, Math.exp(e.deltaY * 0.0015)); }, { passive: false });
    var ptr = new Map(), down = null, moved = 0, pinch = null;
    svg.addEventListener("pointerdown", function (e) { svg.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptr.size === 1) { var t = e.target.closest(".pl"); down = { i: t ? +t.dataset.i : -1 }; moved = 0; } else { down = null; pinch = null; } svg.classList.add("drag"); });
    svg.addEventListener("pointermove", function (e) {
      var pv = ptr.get(e.pointerId); if (!pv) return; var cu = { x: e.clientX, y: e.clientY }; ptr.set(e.pointerId, cu);
      if (ptr.size === 1) { moved += Math.abs(cu.x - pv.x) + Math.abs(cu.y - pv.y); if (moved > 6) panBy(cu.x - pv.x, cu.y - pv.y); }
      else if (ptr.size === 2) { var a = Array.from(ptr.values()), d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), mid = { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 }; if (pinch) { panBy(mid.x - pinch.mid.x, mid.y - pinch.mid.y); var p = toSvg(mid.x, mid.y); zoomAt(p.x, p.y, pinch.d / d); } pinch = { d: d, mid: mid }; }
    });
    function up(e) { if (!ptr.has(e.pointerId)) return; ptr.delete(e.pointerId); if (ptr.size < 2) pinch = null; if (!ptr.size) { svg.classList.remove("drag"); if (down && moved <= 6) select(down.i); down = null; } }
    svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && sel >= 0) select(-1); });
    setVB();
    var m = /^#plot-(.+)$/.exec(location.hash), start = m ? plots.findIndex(function (p) { return String(p.id) === decodeURIComponent(m[1]); }) : -1;
    if (start >= 0) { sel = start; focusOn(start); }
    draw();
  }

  function cen(pts) { var x = 0, y = 0; pts.forEach(function (p) { x += p[0]; y += p[1]; }); return [x / pts.length, y / pts.length]; }
  function fit(pts) { var xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; }); var w = Math.max.apply(0, xs) - Math.min.apply(0, xs), h = Math.max.apply(0, ys) - Math.min.apply(0, ys); return Math.max(4, Math.min(w, h) * 0.42); }
  function facings(pl) { var s = {}; pl.forEach(function (p) { if (p.facing) s[p.facing] = 1; }); return Object.keys(s).sort(); }
  function initials(n) { return String(n).trim().split(/\s+/).slice(0, 2).map(function (w) { return w[0]; }).join("").toUpperCase(); }
  function size(kb) { return kb > 1024 ? (kb / 1024).toFixed(1) + " MB" : Math.round(kb) + " KB"; }
  function shade(hex, k) { var m = /^#?([\da-f]{6})$/i.exec(hex || ""); if (!m) return hex; var n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; var f = function (c) { return Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k); }; return "#" + [f(r), f(g), f(b)].map(function (c) { return ("0" + c.toString(16)).slice(-2); }).join(""); }
})();
