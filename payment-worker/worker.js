/**
 * RaghusLogicLab payment worker (Cloudflare Workers, free plan)
 * 1) Paid PDF downloads (Aadhaar tools) — unchanged:
 *   POST /order    {tool, item}                      -> creates a ₹10 Razorpay order
 *   POST /verify   {orderId, paymentId, signature}   -> checks the payment (signature + Razorpay API)
 *   GET  /status?order=order_xxx                     -> paid yet? (used when the customer comes back from PhonePe / GPay)
 *   POST /consume  {orderId}                        -> marks the order's one PDF as delivered
 *   POST /webhook  (Razorpay -> worker)              -> backup confirmation straight from Razorpay
 *
 * 2) AP DSC 2026 Exam Hall membership (Google sign-in + paid access for N days):
 *   GET  /dsc/config                                 -> public: price (₹) and validity days
 *   POST /dsc/login   {credential, profile?}         -> Google ID token -> session token (+ creates the account)
 *   GET  /dsc/me                                     -> account, access, and the content key while access is active
 *   POST /dsc/profile {name, phone, district, post}  -> sign-up details
 *   POST /dsc/order                                  -> Razorpay order at the admin's price
 *   POST /dsc/verify  {orderId, paymentId, signature}-> confirms payment, adds the validity days
 *   GET  /dsc/status?order=order_xxx                 -> paid yet? (UPI app round trip)
 *   GET  /dsc/admin                                  -> admin: settings + members
 *   POST /dsc/admin/config {price, days}             -> admin: set price (₹) and validity (days)
 *   POST /dsc/admin/grant  {email, days}             -> admin: add days by hand (0 or negative = remove access)
 *   POST /dsc/admin/login  {password}                -> admin sign-in with the admin password (5 wrong tries = 15 min lock)
 *   GET  /dsc/admin/logs?kind=login|trial            -> admin: sign-in / payment log, free-trial visitor log
 *   POST /dsc/trial  {vid, ev, post, kind, src}      -> free-trial page reports a visit (no login; text/plain body)
 *   (/dsc/* calls send "Authorization: Bearer <session token>")
 *
 * 3) Pahani Village Report (tools/pahani-report/) — paid Excel download, admin-only PDF / print:
 *   GET  /pahani/config                              -> public: Excel price (₹)
 *   POST /pahani/order  {vid, village, surveys}      -> Razorpay order at the admin's price (default ₹500)
 *   POST /pahani/verify {orderId, paymentId, signature} -> confirms payment, returns the Excel unlock key
 *   GET  /pahani/status?order=order_xxx              -> paid yet? (UPI app round trip); returns the key while the
 *                                                       order is fresh (24 h after payment, 30 unlocks)
 *   GET  /pahani/admin                               -> admin: price + Excel and admin (PDF / print) keys
 *   POST /pahani/admin/config {price}                -> admin: set the Excel price (₹1 – ₹1,00,000)
 *   (admin = the same admin password / admin Gmail session as the DSC admin panel)
 *
 * 3b) FMB to DWG converter (tools/fmb-dwg/) — paid DWG download, price per sheet:
 *   GET  /fmb/config                                 -> public: offer price and regular price (₹ per sheet)
 *   POST /fmb/order  {vid, sheets:[{survey, fp}]}    -> Razorpay order for N sheets at the offer price (default ₹40 each)
 *   POST /fmb/verify {orderId, paymentId, signature} -> confirms payment, returns the DWG unlock key and the paid sheets
 *   GET  /fmb/status?order=order_xxx                 -> paid yet? returns the key while fresh (24 h, 60 unlocks)
 *   GET  /fmb/admin                                  -> admin: prices + unlock key (admin converts free)
 *   POST /fmb/admin/config {price, mrp}              -> admin: set offer price and regular (struck-out) price
 *
 * 3c) Resurvey Correlation Check & 9(2) Notices (tools/resurvey-correlation/) — paid downloads, price per village:
 *   GET  /rs/config                                  -> public: offer price and regular price (₹ per village)
 *   POST /rs/order  {vid, village, fp, rows, lps}    -> Razorpay order for one village statement (default ₹99, regular ₹200)
 *   POST /rs/verify {orderId, paymentId, signature}  -> confirms payment, returns the download unlock key
 *   GET  /rs/status?order=order_xxx                  -> paid yet? returns the key while fresh (24 h, 80 unlocks)
 *   GET  /rs/admin                                   -> admin: prices + unlock key (admin downloads free)
 *   POST /rs/admin/config {price, mrp}               -> admin: set offer price and regular (struck-out) price
 *   (the unlock key is derived from FMB_KEY, so no extra secret is needed)
 *
 * 3d) Survey tools offer code (FMB to DWG + Resurvey): a code typed on the page takes a % off the offer price.
 *   GET  /coupon/check?code=XXX                      -> {valid, pct}; default code RAGHUSLOGICLAB = 50% off
 *   GET  /coupon/admin                               -> admin: current code, % and on/off
 *   POST /coupon/admin {code, pct, on}               -> admin: change the code, the % or switch it off
 *   /fmb/order and /rs/order take {code}; the worker checks it and halves (etc.) the amount itself.
 *   (admin = the same admin password / admin Gmail session as the DSC admin panel)
 *
 * 3e) TIF to CAD converter (tools/tif-to-cad/) — paid downloads, one price per drawing, with a FREE on/off switch:
 *   GET  /tif/config                                 -> public: price (₹ per drawing) and whether downloads are free now
 *   POST /tif/free   {fp}                            -> returns the download unlock key, only while FREE is switched on
 *   POST /tif/order  {vid, name, fp}                 -> Razorpay order for one drawing (default ₹20)
 *   POST /tif/verify {orderId, paymentId, signature} -> confirms payment, returns the unlock key
 *   GET  /tif/status?order=order_xxx                 -> paid yet? returns the key while fresh (24 h, 60 unlocks)
 *   GET  /tif/admin                                  -> admin: price, FREE switch + unlock key (admin downloads free)
 *   POST /tif/admin/config {price?, free?}           -> admin: set the price and / or switch FREE on or off
 *
 * 3g) 9(2) notice maker on landproofap.com (/notices/) — paid PDF, one price per village, with a FREE on/off switch:
 *   GET  /ntc/config                                 -> public: price (₹ per village) and whether the PDF is free now
 *   POST /ntc/free                                   -> returns the PDF unlock key, only while FREE is switched on
 *   POST /ntc/order  {village, fp, notices}          -> Razorpay order for one village (default ₹10)
 *   POST /ntc/verify {orderId, paymentId, signature} -> confirms payment, returns the unlock key
 *   GET  /ntc/status?order=order_xxx                 -> paid yet? returns the key while fresh (24 h, 100 unlocks)
 *   GET  /ntc/admin                                  -> admin: price, FREE switch + unlock key (admin prints free)
 *   POST /ntc/admin/config {price?, free?}           -> admin: set the price and / or switch FREE on or off
 *   FREE is ON until the admin switches it off the first time.
 *
 * 3f) Plan to 3D Home (apps/plan-to-3d/) — free preview, paid downloads, one price per home, with a FREE on/off switch:
 *   GET  /plan3d/config                              -> public: price (₹ per home) and whether downloads are free now
 *   POST /plan3d/free                                -> returns the download unlock key, only while FREE is switched on
 *   POST /plan3d/order  {vid, fp, area}              -> Razorpay order for one home (default ₹100)
 *   POST /plan3d/verify {orderId, paymentId, signature} -> confirms payment, returns the unlock key
 *   GET  /plan3d/status?order=order_xxx              -> paid yet? returns the key while fresh (24 h, 60 unlocks)
 *   GET  /plan3d/admin                               -> admin: price, FREE switch + unlock key (admin downloads free)
 *   POST /plan3d/admin/config {price?, free?}        -> admin: set the price and / or switch FREE on or off
 *
 * 4) Site visits and downloads (whole raghuslogiclab.com, needs the D1 binding DB):
 *   POST /t  {vid, ev, path, title, item, ref, tok, pay, src}  -> assets/track.js reports a page view / download / print
 *   GET  /site/admin/summary?days=30                 -> admin: totals, daily chart, top pages/downloads, places, devices
 *   GET  /site/admin/visitors?days=30                -> admin: one row per visitor
 *   GET  /site/admin/visitor?vid=xxxx                -> admin: everything one visitor did (newest first)
 *   GET  /site/admin/events?kind=all|dl|paid&days=30 -> admin: activity, downloads, payments
 *   (admin = the same admin password / admin Gmail session as the DSC admin panel)
 *
 * Settings (Worker > Settings > Variables and Secrets):
 *   RZP_KEY_ID          text    rzp_live_xxxxxxxx
 *   RZP_KEY_SECRET      secret  (from Razorpay > Account & Settings > API Keys)
 *   RZP_WEBHOOK_SECRET  secret  (the secret you type when creating the webhook)
 *   PRICE_PAISE         text    1000            (= ₹10, PDF downloads)
 *   ALLOWED_ORIGINS     text    https://raghuslogiclab.com,https://www.raghuslogiclab.com
 *   GOOGLE_CLIENT_ID    text    xxxxxxxx.apps.googleusercontent.com
 *   ADMIN_EMAILS        text    admin Gmail address(es), comma separated
 *   SESSION_SECRET      secret  long random text (signs the login sessions)
 *   DSC_CONTENT_KEY     secret  the content key printed when the site was built
 *   DSC_SERVER_FILES    text    "1" = never send DSC_CONTENT_KEY to browsers; paid files are unlocked
 *                               here, per signed-in member, through GET /dsc/file (see SETUP-DSC.md)
 *   DSC_FILES_ORIGIN    text    optional, where the .enc files live (default https://raghuslogiclab.com)
 *   ADMIN_PASSWORD      secret  password for "Admin login" on the sign-in page
 *   PAHANI_KEY          secret  Pahani Village Report unlock secret (given in the Claude chat; never in the repo)
 *   FMB_KEY             secret  FMB to DWG converter unlock secret (given in the Claude chat; never in the repo)
 *   TIF_KEY             secret  TIF to CAD converter unlock secret (given in the Claude chat; never in the repo)
 *   PLAN3D_KEY          secret  Plan to 3D Home unlock secret (given in the Claude chat; never in the repo)
 * Bindings: KV namespace bound as ORDERS; D1 database bound as DB (site visits and downloads, kept 180 days).
 */
const RZP = "https://api.razorpay.com/v1";
const TTL = 60 * 60 * 24 * 30; // keep order records 30 days
const SESSION_DAYS = 30;
const DAY = 86400000;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const cors = corsHeaders(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
      const p = url.pathname;
      if (p === "/webhook" && req.method === "POST") return await webhook(req, env);
      if (p === "/order" && req.method === "POST") return json(await createOrder(await body(req), env), cors);
      if (p === "/verify" && req.method === "POST") return json(await verify(await body(req), env), cors);
      if (p === "/status" && req.method === "GET") return json(await status(url.searchParams.get("order"), env), cors);
      if (p === "/consume" && req.method === "POST") return json(await consume(await body(req), env), cors);
      if (p === "/dsc/file" && req.method === "GET") return await dscFile(req, url, env, cors);
      if (p.startsWith("/dsc/")) return json(await dsc(p, req, url, env), cors);
      if (p.startsWith("/pahani/")) return json(await pahani(p, req, url, env), cors);
      if (p.startsWith("/fmb/")) return json(await fmb(p, req, url, env), cors);
      if (p.startsWith("/rs/")) return json(await rs(p, req, url, env), cors);
      if (p.startsWith("/tif/")) return json(await tif(p, req, url, env), cors);
      if (p.startsWith("/ntc/")) return json(await ntc(p, req, url, env), cors);
      if (p.startsWith("/plan3d/")) return json(await plan3d(p, req, url, env), cors);
      if (p.startsWith("/coupon/")) return json(await coupon(p, req, url, env), cors);
      if (p === "/t" && req.method === "POST") return json(await siteHit(req, env), cors);
      if (p.startsWith("/site/")) return json(await site(p, req, url, env), cors);
      return json({ ok: false, error: "not_found" }, cors, 404);
    } catch (e) {
      return json({ ok: false, error: "server_error" }, cors, 500);
    }
  },
};

/* ================= PDF downloads (unchanged) ================= */
async function createOrder(b, env) {
  const amount = Number(env.PRICE_PAISE || 1000);
  const tool = clip(b.tool, 40), item = clip(b.item, 40), vid = okVid(b.vid);
  const r = await rzp(env, "/orders", {
    method: "POST",
    body: JSON.stringify({ amount, currency: "INR", receipt: "rll_" + Date.now(), notes: { tool, item } }),
  });
  if (!r.id) return { ok: false, error: "order_failed" };
  await save(env, r.id, { status: "created", amount, tool, item, vid, created: now() });
  return { ok: true, orderId: r.id, amount, currency: "INR", keyId: env.RZP_KEY_ID };
}

async function verify(b, env) {
  const rec = await load(env, b.orderId);
  if (!rec) return { ok: false, error: "unknown_order" };
  if (rec.status !== "created") return { ok: true, status: rec.status };
  const expected = await hmacHex(env.RZP_KEY_SECRET, b.orderId + "|" + b.paymentId);
  if (!b.signature || !safeEqual(expected, String(b.signature))) return { ok: false, error: "bad_signature" };
  const p = await rzp(env, "/payments/" + encodeURIComponent(b.paymentId));
  return await markIfPaid(env, b.orderId, rec, p);
}

async function status(orderId, env) {
  const rec = await load(env, orderId);
  if (!rec) return { ok: false, error: "unknown_order" };
  if (rec.status !== "created") return { ok: true, status: rec.status };
  // Webhook not here yet? Ask Razorpay directly.
  const list = await rzp(env, "/orders/" + encodeURIComponent(orderId) + "/payments");
  const p = (list.items || []).find((x) => x.status === "captured");
  return p ? await markIfPaid(env, orderId, rec, p) : { ok: true, status: "created" };
}

async function consume(b, env) {
  const rec = await load(env, b.orderId);
  if (!rec) return { ok: false, error: "unknown_order" };
  if (rec.kind === "dsc" || rec.kind === "pahani" || rec.kind === "fmb" || rec.kind === "rs" || rec.kind === "tif" || rec.kind === "p3d" || rec.kind === "ntc") return { ok: false, error: "not_a_pdf_order" };
  if (rec.status === "delivered") return { ok: false, error: "already_used", deliveredAt: rec.delivered };
  if (rec.status !== "paid") return { ok: false, error: "not_paid" };
  rec.status = "delivered"; rec.delivered = now();
  await save(env, b.orderId, rec);
  return { ok: true, status: "delivered" };
}

async function webhook(req, env) {
  const raw = await req.text(); // verify the raw body before parsing
  const sig = req.headers.get("X-Razorpay-Signature") || "";
  const expected = await hmacHex(env.RZP_WEBHOOK_SECRET, raw);
  if (!safeEqual(expected, sig)) return new Response("bad signature", { status: 400 });
  const ev = JSON.parse(raw);
  if (ev.event === "payment.captured" || ev.event === "order.paid") {
    const p = ev.payload && ev.payload.payment && ev.payload.payment.entity;
    if (p && p.order_id) {
      const rec = await load(env, p.order_id);
      if (rec && rec.status === "created") await markIfPaid(env, p.order_id, rec, p);
    }
  }
  return new Response("ok", { status: 200 });
}

async function markIfPaid(env, orderId, rec, p) {
  if (!p || p.order_id !== orderId) return { ok: false, error: "payment_mismatch" };
  if (Number(p.amount) !== Number(rec.amount) || p.currency !== "INR") return { ok: false, error: "wrong_amount" };
  if (p.status === "authorized") return { ok: true, status: "created", note: "capturing" };
  if (p.status !== "captured") return { ok: false, error: "not_captured", paymentStatus: p.status };
  rec.status = "paid"; rec.paymentId = p.id; rec.method = p.method || ""; rec.paid = now();
  const em = String(p.email || "").toLowerCase();
  if (em && !/@razorpay\.com$/.test(em)) rec.payerEmail = clip(em, 80);
  if (p.contact) rec.payerPhone = clip(p.contact, 20);
  await save(env, orderId, rec);
  await sitePaid(env, orderId, rec);
  if (rec.kind === "dsc") await grantPaid(env, orderId, rec);
  return { ok: true, status: "paid" };
}

/* ================= Pahani Village Report ================= */
const PAHANI_FRESH = DAY; // after payment the Excel can be unlocked again for 24 hours (same village file, re-downloads)
async function pahaniCfg(env) {
  const c = (await env.ORDERS.get("pahani:cfg", "json")) || {};
  return { pricePaise: Number(c.pricePaise) || Number(env.PAHANI_PRICE_PAISE) || 50000, updated: c.updated || "", by: c.by || "" };
}
async function pahaniKeys(env) {
  if (!env.PAHANI_KEY) return null;
  return { xl: await hmacHex(env.PAHANI_KEY, "pahani-xl"), adm: await hmacHex(env.PAHANI_KEY, "pahani-admin") };
}
async function pahaniUnlock(env, orderId, rec) {
  const paidAt = Date.parse(rec.paid || 0);
  if (!(paidAt && Date.now() - paidAt < PAHANI_FRESH)) return { ok: true, status: "expired" };
  if ((rec.unlocks || 0) >= 30) return { ok: true, status: "used_up" };
  const k = await pahaniKeys(env);
  if (!k) return { ok: false, error: "not_set" };
  rec.unlocks = (rec.unlocks || 0) + 1;
  await save(env, orderId, rec);
  return { ok: true, status: "paid", key: k.xl, until: new Date(paidAt + PAHANI_FRESH).toISOString(), village: rec.village || "" };
}
async function pahani(p, req, url, env) {
  if (p === "/pahani/config") { const c = await pahaniCfg(env); return { ok: true, price: c.pricePaise / 100, ready: !!env.PAHANI_KEY }; }
  if (p === "/pahani/order" && req.method === "POST") {
    if (!env.PAHANI_KEY) return { ok: false, error: "not_set" };
    const b = await body(req), c = await pahaniCfg(env);
    const village = clip(String(b.village || "").trim(), 60), vid = okVid(b.vid);
    const r = await rzp(env, "/orders", {
      method: "POST",
      body: JSON.stringify({ amount: c.pricePaise, currency: "INR", receipt: "pahani_" + Date.now(), notes: { tool: "pahani-report", item: "Excel", village } }),
    });
    if (!r.id) return { ok: false, error: "order_failed" };
    await save(env, r.id, { kind: "pahani", status: "created", amount: c.pricePaise, village, surveys: Math.round(Number(b.surveys)) || 0, vid, created: now() });
    return { ok: true, orderId: r.id, amount: c.pricePaise, currency: "INR", keyId: env.RZP_KEY_ID };
  }
  if (p === "/pahani/verify" && req.method === "POST") {
    const b = await body(req);
    const rec = await load(env, b.orderId);
    if (!rec || rec.kind !== "pahani") return { ok: false, error: "unknown_order" };
    const r = await verify(b, env);
    if (!(r.ok && r.status === "paid")) return r;
    return await pahaniUnlock(env, b.orderId, await load(env, b.orderId));
  }
  if (p === "/pahani/status") {
    const id = url.searchParams.get("order");
    const rec = await load(env, id);
    if (!rec || rec.kind !== "pahani") return { ok: false, error: "unknown_order" };
    if (rec.status === "created") {
      const r = await status(id, env);
      if (!(r.ok && r.status === "paid")) return r;
    }
    return await pahaniUnlock(env, id, await load(env, id));
  }
  const email = await sessionEmail(req, env);
  if (!email) return { ok: false, error: "signed_out" };
  if (!isAdmin(email, env)) return { ok: false, error: "not_admin" };
  if (p === "/pahani/admin") {
    const c = await pahaniCfg(env), k = await pahaniKeys(env);
    if (!k) return { ok: false, error: "not_set", price: c.pricePaise / 100 };
    return { ok: true, admin: true, email, price: c.pricePaise / 100, updated: c.updated, by: c.by, key: k.xl, adminKey: k.adm };
  }
  if (p === "/pahani/admin/config" && req.method === "POST") {
    const b = await body(req);
    const price = Math.round(Number(b.price) * 100);
    if (!(price >= 100 && price <= 10000000)) return { ok: false, error: "bad_price" };
    await env.ORDERS.put("pahani:cfg", JSON.stringify({ pricePaise: price, updated: now(), by: email }));
    return { ok: true, price: price / 100 };
  }
  return { ok: false, error: "not_found" };
}

/* ================= FMB to DWG converter ================= */
const FMB_FRESH = DAY; // after payment the same sheets can be downloaded again for 24 hours
async function fmbCfg(env) {
  const c = (await env.ORDERS.get("fmb:cfg", "json")) || {};
  const pricePaise = Number(c.pricePaise) || Number(env.FMB_PRICE_PAISE) || 4000;
  const mrpPaise = Math.max(pricePaise, Number(c.mrpPaise) || Number(env.FMB_MRP_PAISE) || 10000);
  return { pricePaise, mrpPaise, updated: c.updated || "", by: c.by || "" };
}
async function fmbKey(env) { return env.FMB_KEY ? await hmacHex(env.FMB_KEY, "fmb-dwg") : null; }
async function fmbUnlock(env, orderId, rec) {
  const paidAt = Date.parse(rec.paid || 0);
  if (!(paidAt && Date.now() - paidAt < FMB_FRESH)) return { ok: true, status: "expired" };
  if ((rec.unlocks || 0) >= 60) return { ok: true, status: "used_up" };
  const key = await fmbKey(env);
  if (!key) return { ok: false, error: "not_set" };
  rec.unlocks = (rec.unlocks || 0) + 1;
  await save(env, orderId, rec);
  return { ok: true, status: "paid", key, count: rec.count || 1, fps: rec.fps || [], until: new Date(paidAt + FMB_FRESH).toISOString() };
}
async function fmb(p, req, url, env) {
  if (p === "/fmb/config") { const c = await fmbCfg(env); return { ok: true, price: c.pricePaise / 100, mrp: c.mrpPaise / 100, ready: !!env.FMB_KEY }; }
  if (p === "/fmb/order" && req.method === "POST") {
    if (!env.FMB_KEY) return { ok: false, error: "not_set" };
    const b = await body(req), c = await fmbCfg(env);
    const sheets = Array.isArray(b.sheets) ? b.sheets.slice(0, 200) : [];
    const count = sheets.length;
    if (!count) return { ok: false, error: "no_sheets" };
    const fps = sheets.map((x) => clip(x && x.fp, 24).replace(/[^a-z0-9]/gi, "")).filter(Boolean);
    const surveys = sheets.map((x) => clip(x && x.survey, 16)).filter(Boolean);
    const cp = await couponFor(env, b.code);
    const amount = discounted(c.pricePaise * count, cp.pct), vid = okVid(b.vid);
    const r = await rzp(env, "/orders", {
      method: "POST",
      body: JSON.stringify({ amount, currency: "INR", receipt: "fmb_" + Date.now(), notes: { tool: "fmb-dwg", item: count + " DWG", surveys: surveys.slice(0, 20).join(",").slice(0, 200), code: cp.code || "-" } }),
    });
    if (!r.id) return { ok: false, error: "order_failed" };
    await save(env, r.id, { kind: "fmb", status: "created", amount, count, surveys, fps, vid, code: cp.code, pct: cp.pct, created: now() });
    return { ok: true, orderId: r.id, amount, count, currency: "INR", keyId: env.RZP_KEY_ID, code: cp.code, pct: cp.pct };
  }
  if (p === "/fmb/verify" && req.method === "POST") {
    const b = await body(req);
    const rec = await load(env, b.orderId);
    if (!rec || rec.kind !== "fmb") return { ok: false, error: "unknown_order" };
    const r = await verify(b, env);
    if (!(r.ok && r.status === "paid")) return r;
    return await fmbUnlock(env, b.orderId, await load(env, b.orderId));
  }
  if (p === "/fmb/status") {
    const id = url.searchParams.get("order");
    const rec = await load(env, id);
    if (!rec || rec.kind !== "fmb") return { ok: false, error: "unknown_order" };
    if (rec.status === "created") {
      const r = await status(id, env);
      if (!(r.ok && r.status === "paid")) return r;
    }
    return await fmbUnlock(env, id, await load(env, id));
  }
  const email = await sessionEmail(req, env);
  if (!email) return { ok: false, error: "signed_out" };
  if (!isAdmin(email, env)) return { ok: false, error: "not_admin" };
  if (p === "/fmb/admin") {
    const c = await fmbCfg(env), key = await fmbKey(env);
    if (!key) return { ok: false, error: "not_set", price: c.pricePaise / 100, mrp: c.mrpPaise / 100 };
    return { ok: true, admin: true, email, price: c.pricePaise / 100, mrp: c.mrpPaise / 100, updated: c.updated, by: c.by, key };
  }
  if (p === "/fmb/admin/config" && req.method === "POST") {
    const b = await body(req);
    const price = Math.round(Number(b.price) * 100), mrp = Math.round(Number(b.mrp) * 100);
    if (!(price >= 100 && price <= 10000000)) return { ok: false, error: "bad_price" };
    if (!(mrp >= price && mrp <= 10000000)) return { ok: false, error: "bad_mrp" };
    await env.ORDERS.put("fmb:cfg", JSON.stringify({ pricePaise: price, mrpPaise: mrp, updated: now(), by: email }));
    return { ok: true, price: price / 100, mrp: mrp / 100 };
  }
  return { ok: false, error: "not_found" };
}

/* ================= Resurvey Correlation Check & 9(2) Notices ================= */
const RS_FRESH = DAY; // after payment the same village can be downloaded again for 24 hours
async function rsCfg(env) {
  const c = (await env.ORDERS.get("rs:cfg", "json")) || {};
  const pricePaise = Number(c.pricePaise) || Number(env.RS_PRICE_PAISE) || 9900;
  const mrpPaise = Math.max(pricePaise, Number(c.mrpPaise) || Number(env.RS_MRP_PAISE) || 20000);
  return { pricePaise, mrpPaise, updated: c.updated || "", by: c.by || "" };
}
async function rsKey(env) { return env.FMB_KEY ? await hmacHex(env.FMB_KEY, "resurvey-92") : null; }
async function rsUnlock(env, orderId, rec) {
  const paidAt = Date.parse(rec.paid || 0);
  if (!(paidAt && Date.now() - paidAt < RS_FRESH)) return { ok: true, status: "expired" };
  if ((rec.unlocks || 0) >= 80) return { ok: true, status: "used_up" };
  const key = await rsKey(env);
  if (!key) return { ok: false, error: "not_set" };
  rec.unlocks = (rec.unlocks || 0) + 1;
  await save(env, orderId, rec);
  return { ok: true, status: "paid", key, fp: rec.fp || "", village: rec.village || "", until: new Date(paidAt + RS_FRESH).toISOString() };
}
async function rs(p, req, url, env) {
  if (p === "/rs/config") { const c = await rsCfg(env); return { ok: true, price: c.pricePaise / 100, mrp: c.mrpPaise / 100, ready: !!env.FMB_KEY }; }
  if (p === "/rs/order" && req.method === "POST") {
    if (!env.FMB_KEY) return { ok: false, error: "not_set" };
    const b = await body(req), c = await rsCfg(env);
    const fp = clip(b.fp, 40).replace(/[^a-z0-9]/gi, "");
    if (!fp) return { ok: false, error: "no_file" };
    const village = clip(b.village, 60), rows = Math.max(0, Math.round(Number(b.rows) || 0)), lps = Math.max(0, Math.round(Number(b.lps) || 0));
    const cp = await couponFor(env, b.code);
    const amount = discounted(c.pricePaise, cp.pct), vid = okVid(b.vid);
    const r = await rzp(env, "/orders", {
      method: "POST",
      body: JSON.stringify({ amount, currency: "INR", receipt: "rs_" + Date.now(), notes: { tool: "resurvey-correlation", item: "Village downloads", village: village || "-", rows: String(rows), lps: String(lps), code: cp.code || "-" } }),
    });
    if (!r.id) return { ok: false, error: "order_failed" };
    await save(env, r.id, { kind: "rs", status: "created", amount, fp, village, rows, lps, vid, code: cp.code, pct: cp.pct, created: now() });
    return { ok: true, orderId: r.id, amount, currency: "INR", keyId: env.RZP_KEY_ID, code: cp.code, pct: cp.pct };
  }
  if (p === "/rs/verify" && req.method === "POST") {
    const b = await body(req);
    const rec = await load(env, b.orderId);
    if (!rec || rec.kind !== "rs") return { ok: false, error: "unknown_order" };
    const r = await verify(b, env);
    if (!(r.ok && r.status === "paid")) return r;
    return await rsUnlock(env, b.orderId, await load(env, b.orderId));
  }
  if (p === "/rs/status") {
    const id = url.searchParams.get("order");
    const rec = await load(env, id);
    if (!rec || rec.kind !== "rs") return { ok: false, error: "unknown_order" };
    if (rec.status === "created") {
      const r = await status(id, env);
      if (!(r.ok && r.status === "paid")) return r;
    }
    return await rsUnlock(env, id, await load(env, id));
  }
  const email = await sessionEmail(req, env);
  if (!email) return { ok: false, error: "signed_out" };
  if (!isAdmin(email, env)) return { ok: false, error: "not_admin" };
  if (p === "/rs/admin") {
    const c = await rsCfg(env), key = await rsKey(env);
    if (!key) return { ok: false, error: "not_set", price: c.pricePaise / 100, mrp: c.mrpPaise / 100 };
    return { ok: true, admin: true, email, price: c.pricePaise / 100, mrp: c.mrpPaise / 100, updated: c.updated, by: c.by, key };
  }
  if (p === "/rs/admin/config" && req.method === "POST") {
    const b = await body(req);
    const price = Math.round(Number(b.price) * 100), mrp = Math.round(Number(b.mrp) * 100);
    if (!(price >= 100 && price <= 10000000)) return { ok: false, error: "bad_price" };
    if (!(mrp >= price && mrp <= 10000000)) return { ok: false, error: "bad_mrp" };
    await env.ORDERS.put("rs:cfg", JSON.stringify({ pricePaise: price, mrpPaise: mrp, updated: now(), by: email }));
    return { ok: true, price: price / 100, mrp: mrp / 100 };
  }
  return { ok: false, error: "not_found" };
}

/* ================= TIF to CAD converter ================= */
const TIF_FRESH = DAY; // after payment the same drawing can be downloaded again (every format) for 24 hours
async function tifCfg(env) {
  const c = (await env.ORDERS.get("tif:cfg", "json")) || {};
  return { pricePaise: Number(c.pricePaise) || Number(env.TIF_PRICE_PAISE) || 2000, free: c.free === true, updated: c.updated || "", by: c.by || "" };
}
async function tifKey(env) { return env.TIF_KEY ? await hmacHex(env.TIF_KEY, "tif-cad") : null; }
async function tifUnlock(env, orderId, rec) {
  const paidAt = Date.parse(rec.paid || 0);
  if (!(paidAt && Date.now() - paidAt < TIF_FRESH)) return { ok: true, status: "expired" };
  if ((rec.unlocks || 0) >= 60) return { ok: true, status: "used_up" };
  const key = await tifKey(env);
  if (!key) return { ok: false, error: "not_set" };
  rec.unlocks = (rec.unlocks || 0) + 1;
  await save(env, orderId, rec);
  return { ok: true, status: "paid", key, fp: rec.fp || "", until: new Date(paidAt + TIF_FRESH).toISOString() };
}
async function tif(p, req, url, env) {
  if (p === "/tif/config") { const c = await tifCfg(env); return { ok: true, price: c.pricePaise / 100, free: c.free, ready: !!env.TIF_KEY }; }
  if (p === "/tif/free" && req.method === "POST") {
    const c = await tifCfg(env);
    if (!c.free) return { ok: false, error: "not_free", price: c.pricePaise / 100 };
    const key = await tifKey(env);
    return key ? { ok: true, free: true, key } : { ok: false, error: "not_set" };
  }
  if (p === "/tif/order" && req.method === "POST") {
    if (!env.TIF_KEY) return { ok: false, error: "not_set" };
    const b = await body(req), c = await tifCfg(env);
    if (c.free) return { ok: false, error: "free_now" }; // never charge while the FREE switch is on
    const fp = clip(b.fp, 40).replace(/[^a-z0-9]/gi, "");
    if (!fp) return { ok: false, error: "no_file" };
    const name = clip(b.name, 60), vid = okVid(b.vid);
    const r = await rzp(env, "/orders", {
      method: "POST",
      body: JSON.stringify({ amount: c.pricePaise, currency: "INR", receipt: "tif_" + Date.now(), notes: { tool: "tif-to-cad", item: "CAD files", drawing: name || "-" } }),
    });
    if (!r.id) return { ok: false, error: "order_failed" };
    await save(env, r.id, { kind: "tif", status: "created", amount: c.pricePaise, fp, name, vid, created: now() });
    return { ok: true, orderId: r.id, amount: c.pricePaise, currency: "INR", keyId: env.RZP_KEY_ID };
  }
  if (p === "/tif/verify" && req.method === "POST") {
    const b = await body(req);
    const rec = await load(env, b.orderId);
    if (!rec || rec.kind !== "tif") return { ok: false, error: "unknown_order" };
    const r = await verify(b, env);
    if (!(r.ok && r.status === "paid")) return r;
    return await tifUnlock(env, b.orderId, await load(env, b.orderId));
  }
  if (p === "/tif/status") {
    const id = url.searchParams.get("order");
    const rec = await load(env, id);
    if (!rec || rec.kind !== "tif") return { ok: false, error: "unknown_order" };
    if (rec.status === "created") {
      const r = await status(id, env);
      if (!(r.ok && r.status === "paid")) return r;
    }
    return await tifUnlock(env, id, await load(env, id));
  }
  const email = await sessionEmail(req, env);
  if (!email) return { ok: false, error: "signed_out" };
  if (!isAdmin(email, env)) return { ok: false, error: "not_admin" };
  if (p === "/tif/admin") {
    const c = await tifCfg(env), key = await tifKey(env);
    return { ok: true, admin: true, email, price: c.pricePaise / 100, free: c.free, updated: c.updated, by: c.by, ready: !!key, key: key || "" };
  }
  if (p === "/tif/admin/config" && req.method === "POST") {
    const b = await body(req), c = await tifCfg(env);
    let price = c.pricePaise;
    if (b.price !== undefined) { price = Math.round(Number(b.price) * 100); if (!(price >= 100 && price <= 10000000)) return { ok: false, error: "bad_price" }; }
    if (b.free !== undefined && typeof b.free !== "boolean") return { ok: false, error: "bad_free" };
    const free = b.free === undefined ? c.free : b.free;
    await env.ORDERS.put("tif:cfg", JSON.stringify({ pricePaise: price, free, updated: now(), by: email }));
    return { ok: true, price: price / 100, free };
  }
  return { ok: false, error: "not_found" };
}

/* ================= 9(2) notice maker (landproofap.com) ================= */
const NTC_FRESH = DAY; // after payment the same village can be printed again (corrections included) for 24 hours
async function ntcCfg(env) {
  const c = (await env.ORDERS.get("ntc:cfg", "json")) || {};
  return { pricePaise: Number(c.pricePaise) || Number(env.NTC_PRICE_PAISE) || 1000, free: c.free !== false, updated: c.updated || "", by: c.by || "" };
}
async function ntcKey(env) { return env.NTC_KEY ? await hmacHex(env.NTC_KEY, "notice-92") : null; }
async function ntcUnlock(env, orderId, rec) {
  const paidAt = Date.parse(rec.paid || 0);
  if (!(paidAt && Date.now() - paidAt < NTC_FRESH)) return { ok: true, status: "expired" };
  if ((rec.unlocks || 0) > 99) return { ok: true, status: "used_up" };
  const key = await ntcKey(env);
  if (!key) return { ok: false, error: "not_set" };
  rec.unlocks = (rec.unlocks || 0) + 1;
  await save(env, orderId, rec);
  return { ok: true, status: "paid", key, fp: rec.fp || "", until: new Date(paidAt + NTC_FRESH).toISOString() };
}
async function ntc(p, req, url, env) {
  if (p === "/ntc/config") { const c = await ntcCfg(env); return { ok: true, price: c.pricePaise / 100, free: c.free, ready: !!env.NTC_KEY }; }
  if (p === "/ntc/free" && req.method === "POST") {
    const c = await ntcCfg(env);
    if (!c.free) return { ok: false, error: "not_free", price: c.pricePaise / 100 };
    const key = await ntcKey(env);
    return key ? { ok: true, free: true, key } : { ok: false, error: "not_set" };
  }
  if (p === "/ntc/order" && req.method === "POST") {
    if (!env.NTC_KEY) return { ok: false, error: "not_set" };
    const b = await body(req), c = await ntcCfg(env);
    if (c.free) return { ok: false, error: "free_now" }; // never charge while the FREE switch is on
    const fp = clip(b.fp, 40).replace(/[^a-z0-9]/gi, "");
    if (!fp) return { ok: false, error: "no_file" };
    const village = clip(b.village, 60), notices = Math.max(0, Math.min(99999, Math.round(Number(b.notices)) || 0));
    const r = await rzp(env, "/orders", {
      method: "POST",
      body: JSON.stringify({ amount: c.pricePaise, currency: "INR", receipt: "ntc_" + Date.now(), notes: { tool: "landproof-9-2-notices", item: "9(2) notices PDF", village: village || "-" } }),
    });
    if (!r.id) return { ok: false, error: "order_failed" };
    await save(env, r.id, { kind: "ntc", status: "created", amount: c.pricePaise, fp, village, notices, created: now() });
    return { ok: true, orderId: r.id, amount: c.pricePaise, currency: "INR", keyId: env.RZP_KEY_ID };
  }
  if (p === "/ntc/verify" && req.method === "POST") {
    const b = await body(req);
    const rec = await load(env, b.orderId);
    if (!rec || rec.kind !== "ntc") return { ok: false, error: "unknown_order" };
    const r = await verify(b, env);
    if (!(r.ok && r.status === "paid")) return r;
    return await ntcUnlock(env, b.orderId, await load(env, b.orderId));
  }
  if (p === "/ntc/status") {
    const id = url.searchParams.get("order");
    const rec = await load(env, id);
    if (!rec || rec.kind !== "ntc") return { ok: false, error: "unknown_order" };
    if (rec.status === "created") {
      const r = await status(id, env);
      if (!(r.ok && r.status === "paid")) return r;
    }
    return await ntcUnlock(env, id, await load(env, id));
  }
  const email = await sessionEmail(req, env);
  if (!email) return { ok: false, error: "signed_out" };
  if (!isAdmin(email, env)) return { ok: false, error: "not_admin" };
  if (p === "/ntc/admin") {
    const c = await ntcCfg(env), key = await ntcKey(env);
    return { ok: true, admin: true, email, price: c.pricePaise / 100, free: c.free, updated: c.updated, by: c.by, ready: !!key, key: key || "" };
  }
  if (p === "/ntc/admin/config" && req.method === "POST") {
    const b = await body(req), c = await ntcCfg(env);
    let price = c.pricePaise;
    if (b.price !== undefined) { price = Math.round(Number(b.price) * 100); if (!(price >= 100 && price <= 10000000)) return { ok: false, error: "bad_price" }; }
    if (b.free !== undefined && typeof b.free !== "boolean") return { ok: false, error: "bad_free" };
    const free = b.free === undefined ? c.free : b.free;
    await env.ORDERS.put("ntc:cfg", JSON.stringify({ pricePaise: price, free, updated: now(), by: email }));
    return { ok: true, price: price / 100, free };
  }
  return { ok: false, error: "not_found" };
}

/* ================= Plan to 3D Home ================= */
const P3D_FRESH = DAY; // after payment the same home can be downloaded again (file and pictures) for 24 hours
async function p3dCfg(env) {
  const c = (await env.ORDERS.get("p3d:cfg", "json")) || {};
  return { pricePaise: Number(c.pricePaise) || Number(env.PLAN3D_PRICE_PAISE) || 10000, free: c.free === true, updated: c.updated || "", by: c.by || "" };
}
async function p3dKey(env) { return env.PLAN3D_KEY ? await hmacHex(env.PLAN3D_KEY, "plan-3d") : null; }
async function p3dUnlock(env, orderId, rec) {
  const paidAt = Date.parse(rec.paid || 0);
  if (!(paidAt && Date.now() - paidAt < P3D_FRESH)) return { ok: true, status: "expired" };
  if ((rec.unlocks || 0) >= 60) return { ok: true, status: "used_up" };
  const key = await p3dKey(env);
  if (!key) return { ok: false, error: "not_set" };
  rec.unlocks = (rec.unlocks || 0) + 1;
  await save(env, orderId, rec);
  return { ok: true, status: "paid", key, fp: rec.fp || "", until: new Date(paidAt + P3D_FRESH).toISOString() };
}
async function plan3d(p, req, url, env) {
  if (p === "/plan3d/config") { const c = await p3dCfg(env); return { ok: true, price: c.pricePaise / 100, free: c.free, ready: !!env.PLAN3D_KEY }; }
  if (p === "/plan3d/free" && req.method === "POST") {
    const c = await p3dCfg(env);
    if (!c.free) return { ok: false, error: "not_free", price: c.pricePaise / 100 };
    const key = await p3dKey(env);
    return key ? { ok: true, free: true, key } : { ok: false, error: "not_set" };
  }
  if (p === "/plan3d/order" && req.method === "POST") {
    if (!env.PLAN3D_KEY) return { ok: false, error: "not_set" };
    const b = await body(req), c = await p3dCfg(env);
    if (c.free) return { ok: false, error: "free_now" }; // never charge while the FREE switch is on
    const fp = clip(b.fp, 40).replace(/[^a-z0-9]/gi, "");
    if (!fp) return { ok: false, error: "no_home" };
    const sqft = Math.min(99999, Math.max(0, Math.round(Number(b.area)) || 0)), vid = okVid(b.vid);
    const r = await rzp(env, "/orders", {
      method: "POST",
      body: JSON.stringify({ amount: c.pricePaise, currency: "INR", receipt: "p3d_" + Date.now(), notes: { tool: "plan-to-3d", item: "3D home", size: sqft ? sqft + " sq ft" : "-" } }),
    });
    if (!r.id) return { ok: false, error: "order_failed" };
    await save(env, r.id, { kind: "p3d", status: "created", amount: c.pricePaise, fp, sqft, vid, created: now() });
    return { ok: true, orderId: r.id, amount: c.pricePaise, currency: "INR", keyId: env.RZP_KEY_ID };
  }
  if (p === "/plan3d/verify" && req.method === "POST") {
    const b = await body(req);
    const rec = await load(env, b.orderId);
    if (!rec || rec.kind !== "p3d") return { ok: false, error: "unknown_order" };
    const r = await verify(b, env);
    if (!(r.ok && r.status === "paid")) return r;
    return await p3dUnlock(env, b.orderId, await load(env, b.orderId));
  }
  if (p === "/plan3d/status") {
    const id = url.searchParams.get("order");
    const rec = await load(env, id);
    if (!rec || rec.kind !== "p3d") return { ok: false, error: "unknown_order" };
    if (rec.status === "created") {
      const r = await status(id, env);
      if (!(r.ok && r.status === "paid")) return r;
    }
    return await p3dUnlock(env, id, await load(env, id));
  }
  const email = await sessionEmail(req, env);
  if (!email) return { ok: false, error: "signed_out" };
  if (!isAdmin(email, env)) return { ok: false, error: "not_admin" };
  if (p === "/plan3d/admin") {
    const c = await p3dCfg(env), key = await p3dKey(env);
    return { ok: true, admin: true, email, price: c.pricePaise / 100, free: c.free, updated: c.updated, by: c.by, ready: !!key, key: key || "" };
  }
  if (p === "/plan3d/admin/config" && req.method === "POST") {
    const b = await body(req), c = await p3dCfg(env);
    let price = c.pricePaise;
    if (b.price !== undefined) { price = Math.round(Number(b.price) * 100); if (!(price >= 100 && price <= 10000000)) return { ok: false, error: "bad_price" }; }
    if (b.free !== undefined && typeof b.free !== "boolean") return { ok: false, error: "bad_free" };
    const free = b.free === undefined ? c.free : b.free;
    await env.ORDERS.put("p3d:cfg", JSON.stringify({ pricePaise: price, free, updated: now(), by: email }));
    return { ok: true, price: price / 100, free };
  }
  return { ok: false, error: "not_found" };
}

/* ================= Survey tools offer code ================= */
const COUPON_DEFAULT = { code: "RAGHUSLOGICLAB", pct: 50, on: true };
const normCode = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 30);
async function couponCfg(env) {
  const c = (await env.ORDERS.get("coupon:survey", "json")) || {};
  return { code: normCode(c.code || COUPON_DEFAULT.code), pct: Number.isFinite(Number(c.pct)) && c.pct !== undefined ? Number(c.pct) : COUPON_DEFAULT.pct,
    on: c.on === undefined ? COUPON_DEFAULT.on : !!c.on, updated: c.updated || "", by: c.by || "" };
}
async function couponFor(env, code) {
  const k = normCode(code);
  if (!k) return { code: "", pct: 0 };
  const c = await couponCfg(env);
  return c.on && c.code && k === c.code && c.pct > 0 ? { code: c.code, pct: c.pct } : { code: "", pct: 0 };
}
function discounted(paise, pct) { return pct > 0 ? Math.max(100, Math.round(paise * (100 - pct) / 100)) : paise; }
async function coupon(p, req, url, env) {
  if (p === "/coupon/check") {
    const cp = await couponFor(env, url.searchParams.get("code"));
    return { ok: true, valid: cp.pct > 0, code: cp.code, pct: cp.pct };
  }
  const email = await sessionEmail(req, env);
  if (!email) return { ok: false, error: "signed_out" };
  if (!isAdmin(email, env)) return { ok: false, error: "not_admin" };
  if (p === "/coupon/admin" && req.method === "GET") { const c = await couponCfg(env); return { ok: true, ...c }; }
  if (p === "/coupon/admin" && req.method === "POST") {
    const b = await body(req);
    const code = normCode(b.code), pct = Math.round(Number(b.pct));
    if (code.length < 4) return { ok: false, error: "bad_code" };
    if (!(pct >= 1 && pct <= 90)) return { ok: false, error: "bad_pct" };
    await env.ORDERS.put("coupon:survey", JSON.stringify({ code, pct, on: !!b.on, updated: now(), by: email }));
    return { ok: true, ...(await couponCfg(env)) };
  }
  return { ok: false, error: "not_found" };
}

/* ================= AP DSC 2026 membership ================= */
async function dsc(p, req, url, env) {
  if (p === "/dsc/config") { const c = await dscCfg(env); return { ok: true, price: c.pricePaise / 100, days: c.days }; }
  if (p === "/dsc/login" && req.method === "POST") return await dscLogin(await body(req), env, req);
  if (p === "/dsc/admin/login" && req.method === "POST") return await adminLogin(await body(req), req, env);
  if (p === "/dsc/trial" && req.method === "POST") return await trialPing(req, env);

  const email = await sessionEmail(req, env);
  if (!email) return { ok: false, error: "signed_out" };
  const admin = isAdmin(email, env);

  if (p === "/dsc/me") return await dscMe(email, env);
  if (p === "/dsc/profile" && req.method === "POST") {
    const u = await getUser(env, email);
    if (!u) return { ok: false, error: "no_account" };
    applyProfile(u, await body(req));
    await putUser(env, u);
    return { ok: true, user: publicUser(u, admin) };
  }
  if (p === "/dsc/order" && req.method === "POST") return await dscOrder(email, env);
  if (p === "/dsc/verify" && req.method === "POST") {
    const b = await body(req);
    const rec = await load(env, b.orderId);
    if (!rec || rec.kind !== "dsc" || rec.email !== email) return { ok: false, error: "unknown_order" };
    const r = await verify(b, env);
    return r.ok && (r.status === "paid") ? await dscMe(email, env) : r;
  }
  if (p === "/dsc/status") {
    const id = url.searchParams.get("order");
    const rec = await load(env, id);
    if (!rec || rec.kind !== "dsc" || rec.email !== email) return { ok: false, error: "unknown_order" };
    const r = await status(id, env);
    return r.ok && r.status === "paid" ? await dscMe(email, env) : r;
  }

  if (!admin) return { ok: false, error: "not_admin" };
  if (p === "/dsc/admin") {
    const users = [];
    let cursor;
    do {
      const l = await env.ORDERS.list({ prefix: "dsc:u:", cursor });
      for (const k of l.keys) users.push({ email: k.name.slice(6), ...(k.metadata || {}) });
      cursor = l.list_complete ? null : l.cursor;
    } while (cursor && users.length < 5000);
    users.sort((a, b) => String(b.created || "").localeCompare(String(a.created || "")));
    const c = await dscCfg(env);
    return { ok: true, price: c.pricePaise / 100, days: c.days, updated: c.updated || "", users };
  }
  if (p === "/dsc/admin/logs") {
    const kind = url.searchParams.get("kind") === "trial" ? "dsc:t:" : "dsc:l:";
    const out = [];
    let cursor;
    do {
      const l = await env.ORDERS.list({ prefix: kind, cursor, limit: 1000 });
      for (const k of l.keys) out.push(k.metadata || {});
      cursor = l.list_complete ? null : l.cursor;
    } while (cursor && out.length < 3000);
    return { ok: true, kind: url.searchParams.get("kind") || "login", items: out };
  }
  if (p === "/dsc/admin/user") {
    const u = await getUser(env, String(url.searchParams.get("email") || "").toLowerCase());
    return u ? { ok: true, user: u } : { ok: false, error: "no_account" };
  }
  if (p === "/dsc/admin/config" && req.method === "POST") {
    const b = await body(req);
    const price = Math.round(Number(b.price) * 100), days = Math.round(Number(b.days));
    if (!(price >= 100 && price <= 10000000)) return { ok: false, error: "bad_price" };
    if (!(days >= 1 && days <= 3650)) return { ok: false, error: "bad_days" };
    const c = { pricePaise: price, days, updated: now(), by: email };
    await env.ORDERS.put("dsc:cfg", JSON.stringify(c));
    return { ok: true, price: price / 100, days };
  }
  if (p === "/dsc/admin/grant" && req.method === "POST") {
    const b = await body(req);
    const who = String(b.email || "").trim().toLowerCase();
    const days = Math.round(Number(b.days));
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(who)) return { ok: false, error: "bad_email" };
    if (!Number.isFinite(days) || Math.abs(days) > 3650) return { ok: false, error: "bad_days" };
    const u = (await getUser(env, who)) || newUser(who, {});
    if (days > 0) u.until = extend(u.until, days);
    else u.until = days === 0 ? now() : new Date(Math.max(Date.now(), Date.parse(u.until || 0) + days * DAY)).toISOString();
    (u.log = u.log || []).push({ at: now(), by: email, days, kind: "admin" });
    await putUser(env, u);
    return { ok: true, user: publicUser(u, false) };
  }
  return { ok: false, error: "not_found" };
}

async function dscLogin(b, env, req) {
  const g = await verifyGoogle(String(b.credential || ""), env);
  if (!g) return { ok: false, error: "bad_google_token" };
  const email = g.email.toLowerCase();
  let u = await getUser(env, email);
  const isNew = !u;
  if (!u) u = newUser(email, g);
  u.name = u.name || g.name || ""; u.picture = g.picture || u.picture || ""; u.lastLogin = now();
  if (b.profile) applyProfile(u, b.profile);
  if (b.vid && /^[a-z0-9]{6,20}$/.test(String(b.vid))) u.vid = String(b.vid);
  await putUser(env, u);
  await logEvent(env, req, { t: isNew ? "signup" : "login", e: email, n: u.name, m: "google", v: u.vid || "" });
  await siteRow(env, req, { vid: u.vid || "", ev: "signin", path: "/tools/ap-dsc-2026/", title: "AP DSC 2026 Exam Hall", item: isNew ? "New account" : "Sign-in", email });
  const token = await makeSession(email, env);
  const me = await dscMe(email, env, u);
  return { ...me, token, isNew, needsProfile: !u.phone };
}

async function dscMe(email, env, u) {
  u = u || (await getUser(env, email));
  if (!u) return { ok: false, error: "no_account" };
  const admin = isAdmin(email, env);
  const c = await dscCfg(env);
  const active = admin || Date.parse(u.until || 0) > Date.now();
  const out = { ok: true, user: publicUser(u, admin), active, price: c.pricePaise / 100, days: c.days };
  if (active) {
    if (env.DSC_SERVER_FILES === "1") out.serverFiles = true; // the key never leaves the worker
    else out.key = env.DSC_CONTENT_KEY || "";
  }
  return out;
}

/* Paid content unlocked per request: only for a signed-in member whose access is active.
   Returns the AES-decrypted file (still gzip-compressed; the browser un-gzips it), so the
   worker does very little CPU work and DSC_CONTENT_KEY is never sent to anyone. */
let dscKeyP = null, dscKeyRaw = "";
function dscKey(env) {
  if (!dscKeyP || dscKeyRaw !== env.DSC_CONTENT_KEY) {
    dscKeyRaw = env.DSC_CONTENT_KEY;
    dscKeyP = crypto.subtle.importKey("raw", b64ToBytes(dscKeyRaw), "AES-GCM", false, ["decrypt"]);
  }
  return dscKeyP;
}
function b64ToBytes(t) { const bin = atob(String(t).trim()); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
async function dscFile(req, url, env, cors) {
  const deny = (status, error) => json({ ok: false, error }, cors, status);
  if (env.DSC_SERVER_FILES !== "1") return deny(404, "not_enabled");
  if (!env.DSC_CONTENT_KEY) return deny(500, "not_set");
  const email = await sessionEmail(req, env);
  if (!email) return deny(401, "signed_out");
  const u = await getUser(env, email);
  const active = isAdmin(email, env) || !!(u && Date.parse(u.until || 0) > Date.now());
  if (!active) return deny(403, "not_active");
  const f = String(url.searchParams.get("f") || "");
  if (!/^(?:[a-z0-9_-]+\/){0,3}[a-z0-9_-]+\.(?:enc|txt)$/i.test(f)) return deny(400, "bad_file");
  const origin = String(env.DSC_FILES_ORIGIN || "https://raghuslogiclab.com").replace(/\/+$/, "");
  const r = await fetch(origin + "/tools/ap-dsc-2026/" + f, { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) return deny(r.status === 404 ? 404 : 502, "fetch_failed");
  let buf = new Uint8Array(await r.arrayBuffer());
  if (/\.txt$/i.test(f)) buf = b64ToBytes(new TextDecoder().decode(buf));
  let plain;
  try { plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, await dscKey(env), buf.slice(12)); }
  catch (e) { return deny(500, "decrypt_failed"); }
  return new Response(plain, { headers: { ...cors, "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

async function dscOrder(email, env) {
  const u = await getUser(env, email);
  if (!u) return { ok: false, error: "no_account" };
  const c = await dscCfg(env);
  const r = await rzp(env, "/orders", {
    method: "POST",
    body: JSON.stringify({ amount: c.pricePaise, currency: "INR", receipt: "dsc_" + Date.now(), notes: { tool: "ap-dsc-2026", email, days: String(c.days) } }),
  });
  if (!r.id) return { ok: false, error: "order_failed" };
  await save(env, r.id, { kind: "dsc", status: "created", amount: c.pricePaise, days: c.days, email, created: now() });
  return { ok: true, orderId: r.id, amount: c.pricePaise, currency: "INR", keyId: env.RZP_KEY_ID, days: c.days,
    prefill: { name: u.name || "", email, contact: u.phone || "" } };
}

async function grantPaid(env, orderId, rec) {
  if (rec.granted) return;
  const u = (await getUser(env, rec.email)) || newUser(rec.email, {});
  u.payments = u.payments || [];
  if (!u.payments.some((x) => x.orderId === orderId)) {
    u.until = extend(u.until, rec.days || 365);
    u.paidTotal = (u.paidTotal || 0) + rec.amount / 100;
    u.payments.push({ orderId, paymentId: rec.paymentId || "", amount: rec.amount / 100, days: rec.days, at: now() });
    await putUser(env, u);
    await logEvent(env, null, { t: "paid", e: u.email, n: u.name, a: rec.amount / 100, dy: rec.days });
  }
  rec.granted = now();
  await save(env, orderId, rec);
}

/* ---------- accounts ---------- */
async function dscCfg(env) {
  const c = (await env.ORDERS.get("dsc:cfg", "json")) || {};
  return { pricePaise: Number(c.pricePaise) || Number(env.DSC_PRICE_PAISE) || 19900, days: Number(c.days) || Number(env.DSC_DAYS) || 365, updated: c.updated };
}
function newUser(email, g) {
  return { email, name: g.name || "", picture: g.picture || "", phone: "", district: "", post: "", created: now(), until: "", payments: [], paidTotal: 0 };
}
function applyProfile(u, b) {
  if (b.name != null) u.name = clip(String(b.name).trim(), 80) || u.name;
  if (b.phone != null) u.phone = clip(String(b.phone).replace(/[^\d+]/g, ""), 15);
  if (b.district != null) u.district = clip(String(b.district).trim(), 40);
  if (b.post != null) u.post = clip(String(b.post).trim(), 40);
  // DPDP: keep a record of the notice version the member accepted and their 18+ confirmation
  if (b.consent && typeof b.consent === "object" && b.consent.v)
    u.consent = { v: clip(b.consent.v, 20), age18: !!b.consent.age18, at: now() };
}
function publicUser(u, admin) {
  return { email: u.email, name: u.name, picture: u.picture, phone: u.phone, district: u.district, post: u.post,
    created: u.created, until: u.until || "", admin: !!admin, payments: (u.payments || []).length };
}
const getUser = (env, email) => (email ? env.ORDERS.get("dsc:u:" + email, "json") : null);
function putUser(env, u) {
  const metadata = { name: clip(u.name, 60), phone: u.phone || "", district: clip(u.district, 30), post: clip(u.post, 30),
    created: u.created, until: u.until || "", paid: u.paidTotal || 0, n: (u.payments || []).length, v: u.vid || "" };
  return env.ORDERS.put("dsc:u:" + u.email, JSON.stringify(u), { metadata });
}
function extend(until, days) {
  const base = Math.max(Date.now(), Date.parse(until || 0) || 0);
  return new Date(base + days * DAY).toISOString();
}
function adminEmails(env) {
  const l = String(env.ADMIN_EMAILS || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
  return l.length ? l : ["admin@raghuslogiclab.com"];
}
function isAdmin(email, env) { return adminEmails(env).includes(email); }

/* ---------- admin password ---------- */
async function adminLogin(b, req, env) {
  if (!env.ADMIN_PASSWORD) return { ok: false, error: "not_set" };
  const ip = req.headers.get("CF-Connecting-IP") || "unknown";
  const lk = "dsc:lock:" + ip;
  const lock = (await env.ORDERS.get(lk, "json")) || { n: 0, at: 0 };
  const fresh = Date.now() - lock.at < 15 * 60000;
  if (fresh && lock.n >= 5) return { ok: false, error: "locked" };
  const good = safeEqual(await hmacHex("rll-admin", String(b.password || "")), await hmacHex("rll-admin", env.ADMIN_PASSWORD));
  if (!good) {
    await env.ORDERS.put(lk, JSON.stringify({ n: (fresh ? lock.n : 0) + 1, at: Date.now() }), { expirationTtl: 3600 });
    await logEvent(env, req, { t: "admin-fail", e: "", n: "", m: "password" });
    return { ok: false, error: "bad_password", left: Math.max(0, 4 - (fresh ? lock.n : 0)) };
  }
  if (lock.n) await env.ORDERS.delete(lk);
  const email = adminEmails(env)[0];
  const u = (await getUser(env, email)) || newUser(email, { name: "Admin" });
  u.lastLogin = now();
  await putUser(env, u);
  await logEvent(env, req, { t: "admin", e: email, n: u.name, m: "password" });
  const token = await makeSession(email, env, 7);
  return { ...(await dscMe(email, env, u)), token };
}

/* ---------- logs (kept 180 days) ---------- */
const LOG_TTL = 60 * 60 * 24 * 180;
function place(req) {
  const cf = (req && req.cf) || {};
  return { c: clip(cf.city || "", 40), r: clip(cf.region || "", 40), co: clip(cf.country || "", 4) };
}
function device(req) {
  const ua = (req && req.headers.get("User-Agent")) || "";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iPhone/iPad" : /Windows/i.test(ua) ? "Windows" : /Mac OS/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Other";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return br ? os + " · " + br : os;
}
const rev = (n, w) => String(Math.pow(10, w) - 1 - n).padStart(w, "0");
async function logEvent(env, req, m) {
  try {
    const meta = { ...m, at: now(), ...place(req), d: req ? device(req) : "" };
    const key = "dsc:l:" + rev(Date.now(), 13) + ":" + Math.random().toString(36).slice(2, 6);
    await env.ORDERS.put(key, "1", { metadata: meta, expirationTtl: LOG_TTL });
  } catch (e) {}
}
function istDate() {
  const d = new Date(Date.now() + 5.5 * 3600000);
  return d.toISOString().slice(0, 10);
}
async function trialPing(req, env) {
  let b = {};
  try { b = JSON.parse(await req.text()); } catch (e) { return { ok: false }; }
  const vid = String(b.vid || "");
  if (!/^[a-z0-9]{6,20}$/.test(vid)) return { ok: false };
  const ev = ["open", "test", "unlock"].includes(b.ev) ? b.ev : "open";
  const date = istDate();
  const key = "dsc:t:" + rev(Number(date.replace(/-/g, "")), 8) + ":" + vid;
  const old = await env.ORDERS.getWithMetadata(key);
  const m = old && old.metadata ? old.metadata : { vid, date, first: now(), tests: 0, unlocks: 0, w: 0, ...place(req), d: device(req), src: b.src === "app" ? "app" : "web" };
  if (m.w >= 15) return { ok: true, capped: true }; // keep KV writes low
  if (ev === "test") m.tests++;
  if (ev === "unlock") m.unlocks++;
  if (b.post) m.post = clip(b.post, 32);
  if (ev === "test" && b.kind) m.k = clip(b.kind, 12);
  m.last = now(); m.w++;
  await env.ORDERS.put(key, "1", { metadata: m, expirationTtl: LOG_TTL });
  return { ok: true };
}

/* ================= Site visits and downloads (D1) ================= */
const SITE_KEEP_DAYS = 180;
const EVENTS = ["view", "download", "print", "open", "click"];
let schemaReady = false;
async function db(env) {
  if (!env.DB) return null;
  if (!schemaReady) {
    await env.DB.batch([
      env.DB.prepare("CREATE TABLE IF NOT EXISTS hits (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, day TEXT NOT NULL, vid TEXT, ev TEXT NOT NULL, path TEXT, title TEXT, item TEXT, ref TEXT, email TEXT, pay TEXT, amount REAL, contact TEXT, city TEXT, region TEXT, country TEXT, device TEXT, src TEXT)"),
      env.DB.prepare("CREATE INDEX IF NOT EXISTS hits_day ON hits(day, ev)"),
      env.DB.prepare("CREATE INDEX IF NOT EXISTS hits_vid ON hits(vid, day)"),
    ]);
    schemaReady = true;
  }
  return env.DB;
}
function okVid(v) { v = String(v || ""); return /^[a-z0-9]{6,20}$/.test(v) ? v : ""; }
function istDay(offsetDays) { return new Date(Date.now() + 5.5 * 3600000 + (offsetDays || 0) * DAY).toISOString().slice(0, 10); }
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|whatsapp|curl|wget|python|monitor/i;

async function siteRow(env, req, r) {
  try {
    const d = await db(env);
    if (!d) return false;
    const pl = place(req);
    await d.prepare("INSERT INTO hits (at, day, vid, ev, path, title, item, ref, email, pay, amount, contact, city, region, country, device, src) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(now(), istDay(), r.vid || "", r.ev, clip(r.path, 160), clip(r.title, 120), clip(r.item, 160), clip(r.ref, 80),
        clip(r.email, 80), clip(r.pay, 40), r.amount == null ? null : Number(r.amount), clip(r.contact, 20),
        pl.c, pl.r, pl.co, req ? device(req) : "", clip(r.src, 8)).run();
    return true;
  } catch (e) { return false; }
}

async function siteHit(req, env) {
  if (!env.DB) return { ok: false, error: "no_db" };
  if (BOT.test(req.headers.get("User-Agent") || "")) return { ok: true, skipped: "bot" };
  let b = {};
  try { const raw = await req.text(); if (raw.length > 4000) return { ok: false }; b = JSON.parse(raw); } catch (e) { return { ok: false }; }
  const vid = okVid(b.vid);
  const ev = EVENTS.includes(b.ev) ? b.ev : "";
  if (!vid || !ev) return { ok: false };
  const d = await db(env);
  const n = await d.prepare("SELECT COUNT(*) AS n FROM hits WHERE vid = ? AND day = ?").bind(vid, istDay()).first();
  if (n && n.n >= 400) return { ok: true, capped: true }; // one visitor can't flood the log
  let email = "";
  if (b.tok) { const e = await sessionEmail({ headers: new Headers({ Authorization: "Bearer " + String(b.tok).slice(0, 600) }) }, env); if (e) email = e; }
  let ref = "";
  try { if (b.ref) { const h = new URL(String(b.ref)).hostname.replace(/^www\./, ""); if (!/raghuslogiclab\.com$/.test(h)) ref = h; } } catch (e) {}
  const path = String(b.path || "/").replace(/\/index\.html$/i, "/") || "/";
  const ok = await siteRow(env, req, { vid, ev, path, title: b.title, item: b.item, ref, email, pay: b.pay, src: b.src === "app" ? "app" : "web" });
  return { ok };
}

async function sitePaid(env, orderId, rec) {
  if (rec.kind === "dsc") {
    const u = await getUser(env, rec.email);
    return siteRow(env, null, { vid: (u && u.vid) || "", ev: "paid", path: "/tools/ap-dsc-2026/", title: "AP DSC 2026 Exam Hall",
      item: "Membership · " + (rec.days || "") + " days", email: rec.email, pay: rec.paymentId || orderId, amount: rec.amount / 100, contact: rec.payerPhone || (u && u.phone) || "" });
  }
  if (rec.kind === "pahani") {
    return siteRow(env, null, { vid: rec.vid || "", ev: "paid", path: "/tools/pahani-report/", title: "Pahani Village Report",
      item: "Excel · " + (rec.village || "village") + (rec.surveys ? " · " + rec.surveys + " survey nos" : ""), email: rec.payerEmail || "",
      pay: rec.paymentId || orderId, amount: rec.amount / 100, contact: rec.payerPhone || "" });
  }
  if (rec.kind === "fmb") {
    return siteRow(env, null, { vid: rec.vid || "", ev: "paid", path: "/tools/fmb-dwg/", title: "FMB to DWG Converter",
      item: "DWG · " + (rec.count || 1) + " sheet" + (rec.count > 1 ? "s" : "") + (rec.surveys && rec.surveys.length ? " · Sy " + rec.surveys.slice(0, 8).join(", ") : "") + (rec.code ? " · code " + rec.code : ""),
      email: rec.payerEmail || "", pay: rec.paymentId || orderId, amount: rec.amount / 100, contact: rec.payerPhone || "" });
  }
  if (rec.kind === "rs") {
    return siteRow(env, null, { vid: rec.vid || "", ev: "paid", path: "/tools/resurvey-correlation/", title: "Resurvey Correlation & 9(2) Notices",
      item: "Village downloads · " + (rec.village || "village") + (rec.lps ? " · " + rec.lps + " LPs" : "") + (rec.code ? " · code " + rec.code : ""),
      email: rec.payerEmail || "", pay: rec.paymentId || orderId, amount: rec.amount / 100, contact: rec.payerPhone || "" });
  }
  if (rec.kind === "tif") {
    return siteRow(env, null, { vid: rec.vid || "", ev: "paid", path: "/tools/tif-to-cad/", title: "TIF to CAD Converter",
      item: "CAD files · " + (rec.name || "drawing"), email: rec.payerEmail || "", pay: rec.paymentId || orderId, amount: rec.amount / 100, contact: rec.payerPhone || "" });
  }
  if (rec.kind === "ntc") {
    return siteRow(env, null, { vid: "", ev: "paid", path: "landproofap.com/notices/", title: "9(2) Notice Maker (LandProof)",
      item: "Notices PDF · " + (rec.village || "village") + (rec.notices ? " · " + rec.notices + " notices" : ""), email: rec.payerEmail || "", pay: rec.paymentId || orderId, amount: rec.amount / 100, contact: rec.payerPhone || "" });
  }
  if (rec.kind === "p3d") {
    return siteRow(env, null, { vid: rec.vid || "", ev: "paid", path: "/apps/plan-to-3d/", title: "Plan to 3D Home",
      item: "3D home" + (rec.sqft ? " · " + rec.sqft + " sq ft" : ""), email: rec.payerEmail || "", pay: rec.paymentId || orderId, amount: rec.amount / 100, contact: rec.payerPhone || "" });
  }
  const name = String(rec.tool || "").replace(/\.html$/, "").replace(/-/g, " ");
  return siteRow(env, null, { vid: rec.vid || "", ev: "paid", path: "/tools/" + (rec.tool || ""), title: name.charAt(0).toUpperCase() + name.slice(1), item: rec.item || "PDF",
    email: rec.payerEmail || "", pay: rec.paymentId || orderId, amount: rec.amount / 100, contact: rec.payerPhone || "" });
}

async function site(p, req, url, env) {
  const email = await sessionEmail(req, env);
  if (!email) return { ok: false, error: "signed_out" };
  if (!isAdmin(email, env)) return { ok: false, error: "not_admin" };
  const d = await db(env);
  if (!d) return { ok: false, error: "no_db" };
  const days = Math.min(SITE_KEEP_DAYS, Math.max(1, Math.round(Number(url.searchParams.get("days")) || 30)));
  const from = istDay(1 - days);
  const all = async (sql, ...args) => (await d.prepare(sql).bind(...args).all()).results || [];
  const DL = "ev IN ('download','print')";

  if (p === "/site/admin/summary") {
    await d.prepare("DELETE FROM hits WHERE day < ?").bind(istDay(-SITE_KEEP_DAYS)).run();
    const tot = (since) => d.prepare(`SELECT COUNT(DISTINCT vid) AS visitors, SUM(ev='view') AS views, SUM(${DL}) AS downloads, SUM(ev='paid') AS payments, SUM(CASE WHEN ev='paid' THEN amount ELSE 0 END) AS amount FROM hits WHERE day >= ?`).bind(since).first();
    const [today, week, month, range, online] = await Promise.all([
      tot(istDay()), tot(istDay(-6)), tot(istDay(-29)), tot(from),
      d.prepare("SELECT COUNT(DISTINCT vid) AS n FROM hits WHERE day = ? AND at >= ?").bind(istDay(), new Date(Date.now() - 5 * 60000).toISOString()).first(),
    ]);
    const [daily, pages, downloads, places, devices, refs] = await Promise.all([
      all(`SELECT day, COUNT(DISTINCT vid) AS visitors, SUM(ev='view') AS views, SUM(${DL}) AS downloads FROM hits WHERE day >= ? GROUP BY day ORDER BY day`, from),
      all("SELECT path, MAX(title) AS title, COUNT(*) AS n, COUNT(DISTINCT vid) AS visitors FROM hits WHERE day >= ? AND ev = 'view' GROUP BY path ORDER BY n DESC LIMIT 20", from),
      all(`SELECT path, MAX(title) AS title, COUNT(*) AS n, COUNT(DISTINCT vid) AS visitors FROM hits WHERE day >= ? AND ${DL} GROUP BY path ORDER BY n DESC LIMIT 20`, from),
      all("SELECT city, region, country, COUNT(DISTINCT vid) AS visitors FROM hits WHERE day >= ? GROUP BY city, region, country ORDER BY visitors DESC LIMIT 20", from),
      all("SELECT device, COUNT(DISTINCT vid) AS visitors FROM hits WHERE day >= ? AND device <> '' GROUP BY device ORDER BY visitors DESC LIMIT 12", from),
      all("SELECT ref, COUNT(DISTINCT vid) AS visitors FROM hits WHERE day >= ? AND ref <> '' GROUP BY ref ORDER BY visitors DESC LIMIT 12", from),
    ]);
    return { ok: true, days, from, today, week, month, range, online: (online && online.n) || 0, daily, pages, downloads, places, devices, refs };
  }
  if (p === "/site/admin/visitors") {
    const items = await all(`SELECT vid, MIN(at) AS first, MAX(at) AS last, COUNT(DISTINCT day) AS days, SUM(ev='view') AS views, SUM(${DL}) AS downloads, SUM(ev='paid') AS payments,
      COUNT(DISTINCT CASE WHEN ev='view' THEN path END) AS pages, MAX(email) AS email, MAX(contact) AS contact, MAX(city) AS city, MAX(region) AS region, MAX(country) AS country, MAX(device) AS device, MAX(src) AS src
      FROM hits WHERE day >= ? AND vid <> '' GROUP BY vid ORDER BY last DESC LIMIT 2000`, from);
    return { ok: true, days, items };
  }
  if (p === "/site/admin/visitor") {
    const vid = okVid(url.searchParams.get("vid"));
    if (!vid) return { ok: false, error: "bad_vid" };
    return { ok: true, vid, items: await all("SELECT at, ev, path, title, item, ref, email, pay, amount, contact, city, region, country, device, src FROM hits WHERE vid = ? ORDER BY id DESC LIMIT 1000", vid) };
  }
  if (p === "/site/admin/events") {
    const kind = url.searchParams.get("kind");
    const where = kind === "dl" ? DL : kind === "paid" ? "ev = 'paid'" : "1=1";
    return { ok: true, days, kind: kind || "all", items: await all(`SELECT at, vid, ev, path, title, item, ref, email, pay, amount, contact, city, region, country, device, src FROM hits WHERE day >= ? AND ${where} ORDER BY id DESC LIMIT 3000`, from) };
  }
  return { ok: false, error: "not_found" };
}

/* ---------- sessions (HMAC-signed, 30 days) ---------- */
async function makeSession(email, env, days) {
  const payload = b64u(new TextEncoder().encode(JSON.stringify({ e: email, x: Date.now() + (days || SESSION_DAYS) * DAY })));
  return payload + "." + (await hmacHex(env.SESSION_SECRET, payload));
}
async function sessionEmail(req, env) {
  const h = req.headers.get("Authorization") || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  const [payload, sig] = tok.split(".");
  if (!payload || !sig || !env.SESSION_SECRET) return null;
  if (!safeEqual(await hmacHex(env.SESSION_SECRET, payload), sig)) return null;
  try {
    const d = JSON.parse(new TextDecoder().decode(unb64u(payload)));
    return d.x > Date.now() ? String(d.e) : null;
  } catch (e) { return null; }
}

/* ---------- Google ID token check (RS256, Google's public keys) ---------- */
let gKeys = null, gKeysAt = 0;
async function googleKeys(force) {
  if (!force && gKeys && Date.now() - gKeysAt < 3600000) return gKeys;
  const r = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  gKeys = (await r.json()).keys || []; gKeysAt = Date.now();
  return gKeys;
}
async function verifyGoogle(cred, env) {
  const parts = cred.split(".");
  if (parts.length !== 3 || !env.GOOGLE_CLIENT_ID) return null;
  let header, claims;
  try {
    header = JSON.parse(new TextDecoder().decode(unb64u(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(unb64u(parts[1])));
  } catch (e) { return null; }
  if (header.alg !== "RS256") return null;
  let jwk = (await googleKeys()).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await googleKeys(true)).find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, unb64u(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) return null;
  const nowS = Date.now() / 1000;
  if (!["accounts.google.com", "https://accounts.google.com"].includes(claims.iss)) return null;
  if (claims.aud !== env.GOOGLE_CLIENT_ID) return null;
  if (!(claims.exp > nowS - 60)) return null;
  if (!claims.email || claims.email_verified === false || claims.email_verified === "false") return null;
  return claims;
}

/* ---------- helpers ---------- */
async function rzp(env, path, init = {}) {
  const r = await fetch(RZP + path, {
    ...init,
    headers: { Authorization: "Basic " + btoa(env.RZP_KEY_ID + ":" + env.RZP_KEY_SECRET), "Content-Type": "application/json" },
  });
  return r.json();
}
async function hmacHex(secret, msg) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret || ""), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return [...new Uint8Array(sig)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function b64u(bytes) {
  let s = ""; for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64u(s) {
  s = String(s).replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "=";
  const bin = atob(s); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function load(env, id) {
  if (!/^order_[A-Za-z0-9]{6,30}$/.test(String(id || ""))) return null;
  return env.ORDERS.get(id, "json");
}
const save = (env, id, rec) => env.ORDERS.put(id, JSON.stringify(rec), { expirationTtl: TTL });
async function body(req) { try { return await req.json(); } catch (e) { return {}; } }
const clip = (v, n) => String(v == null ? "" : v).slice(0, n);
const now = () => new Date().toISOString();
function corsHeaders(req, env) {
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim());
  // landproofap.com may use only the 9(2) notice maker and the admin login
  const path = new URL(req.url).pathname;
  if (path.startsWith("/ntc/") || path === "/dsc/admin/login") allowed.push("https://landproofap.com", "https://www.landproofap.com");
  const origin = req.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0] || "",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    Vary: "Origin",
  };
}
function json(obj, headers, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { ...headers, "Content-Type": "application/json" } });
}
