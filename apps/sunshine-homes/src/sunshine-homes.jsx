import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import qrcode from "../../../assets/qrcode.js";   // MIT, the same QR library the website's tools use
import TE from "./te.js";                          // Telugu words for the resident screens

/* ================================================================== */
/*  Sunshine Homes — Community Super App (ADDA-style)                   */
/*  Resident + Committee login · Maintenance · Notices · Helpdesk       */
/*  Amenities · Admin                                                   */
/* ================================================================== */

/* --------------------- FIREBASE (LOGIN + DATA) -------------------- */
/*  Every person has a personal login: mobile number + their own password. The committee makes the logins in
    Admin → Logins. The committee has one login of its own. Who may read and change what is enforced by
    firestore.rules in the database itself, not by this code.
    If FIREBASE_CONFIG is null the app runs in DEMO mode: data stays in this browser. */
const FIREBASE_CONFIG = {
  // Firebase project "sunshine-homes" (web app "Sunshine Homes web"). These values are public by design;
  // access is protected by Firestore rules + phone sign-in, not by keeping this secret.
  apiKey: "AIzaSyA9x-wSqK9vvU647mgezMayfs3BbkTfUIk",
  authDomain: "sunshine-homes-d5e7b.firebaseapp.com",
  projectId: "sunshine-homes-d5e7b",
  storageBucket: "sunshine-homes-d5e7b.firebasestorage.app",
  messagingSenderId: "730379536822",
  appId: "1:730379536822:web:f9e19f374f0c947579d917",
};
/* Set FIREBASE_CONFIG = null to switch back to DEMO mode. */
const FIREBASE_VERSION = "13.1.0";
const LOGIN_DOMAIN = "sunshine-homes-d5e7b.firebaseapp.com";   // personal logins are p<mobile>.<n>@this
const ADMIN_LOGIN_EMAIL = "admin@" + LOGIN_DOMAIN;               // the committee's own login
const ADMIN_USER = { role: "admin", phone: "admin", name: "Committee", flat: "Committee" };
const SESSION_DAYS = 30;
const ADMIN_SESSION_DAYS = 7;    // the committee logs in again every week
const APP_LINK = "https://raghuslogiclab.com/apps/sunshine-homes/";

/* ---------------------------- LANGUAGE ---------------------------- */
// T("English text") gives the Telugu text when the resident has chosen Telugu. The committee screens stay in English.
let LANG = "en";
const T = (s, v) => {
  let out = (LANG === "te" && TE[s]) || s;
  if (v) Object.keys(v).forEach((k) => { out = out.split("{" + k + "}").join(v[k]); });
  return out;
};
const locale = () => (LANG === "te" ? "te-IN" : "en-IN");

const YEAR = new Date().getFullYear();
const NOW_MONTH = new Date().getMonth();
const FLOORS = [
  { name: "Ground Floor", flats: ["G1", "G2", "G3", "G4", "G5", "G6"] },
  { name: "First Floor", flats: ["F101", "F102", "F103", "F104", "F105", "F106"] },
  { name: "Second Floor", flats: ["F201", "F202", "F203", "F204", "F205", "F206"] },
  { name: "Third Floor", flats: ["F301", "F302", "F303", "F304", "F305", "F306"] },
  { name: "Fourth Floor", flats: ["F401", "F402", "F403", "F404", "F405", "F406"] },
];
const ALL_FLATS = FLOORS.flatMap((f) => f.flats);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SLOTS = ["Morning (6–11)", "Afternoon (12–4)", "Evening (5–10)"];
const ROLES = ["Owner", "Tenant", "Family member"];
const EXPENSE_CATS = ["Watchman salary", "Common power bill", "Lift service & repairs", "Generator diesel & service", "Cleaning & sanitation",
  "Water sump & tank cleaning", "Electrical & plumbing works", "Festival / events", "Stationery & misc", "Other"];
const INCOME_CATS = ["Builder contribution", "Donation", "Penalty / late fee", "Hall / terrace rent", "Refund", "Other"];
const PAY_MODES = ["Cash", "UPI", "Bank transfer", "Cheque"];
const DEFAULT_CONTACTS = [
  { name: "Security / Watchman", detail: "Main gate", phone: "" },
  { name: "Committee — President", detail: "Society matters", phone: "" },
  { name: "Committee — Treasurer", detail: "Maintenance & accounts", phone: "" },
  { name: "Emergency / Ambulance", detail: "24×7", phone: "108" },
  { name: "Police", detail: "24×7", phone: "100" },
  { name: "Fire", detail: "24×7", phone: "101" },
];

const START_YEAR = 2026;   // maintenance is counted from January of this year; unpaid months carry forward into later years
const YEARS = Array.from({ length: Math.max(1, YEAR - START_YEAR + 1) }, (_, i) => YEAR - i);   // newest first
const monthKey = (i, year = YEAR) => `${year}-${String(i + 1).padStart(2, "0")}`;
const isDue = (i, year = YEAR) => year < YEAR || (year === YEAR && i <= NOW_MONTH);
// Every month that has fallen due since START_YEAR, oldest first.
const DUE_MONTHS = [...YEARS].reverse().flatMap((y) => MONTHS.map((_, i) => i).filter((i) => isDue(i, y)).map((i) => monthKey(i, y)));
const inr = (n) => "₹" + new Intl.NumberFormat("en-IN").format(n || 0);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
const code4 = () => String(Math.floor(1000 + Math.random() * 9000));
const fmtDate = (t) => new Date(t).toLocaleDateString(locale(), { day: "numeric", month: "short" });
const fmtPhone = (p) => "+91 " + p.slice(0, 5) + " " + p.slice(5);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

const DEFAULTS = { upiId: "sunshinehomes@okicici", monthlyAmount: 1000, facilities: ["Terrace"], contacts: DEFAULT_CONTACTS,
  openingBalance: 0, openingDate: "", showAccounts: true };
// What someone types or pastes into the mobile box: "+91 98765 43210" and "098765…" both become 10 digits.
const typedPhone = (v) => { let d = String(v).replace(/\D/g, ""); if (d.length > 10) d = d.replace(/^(91|0)/, ""); return d.slice(0, 10); };
const slotName = (s) => { const [a, ...b] = s.split(" "); return T(a) + " " + b.join(" "); };
// A message meant for the person using the app (not a connection problem).
const userError = (msg) => { const e = new Error(msg); e.forUser = true; return e; };
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
  try {   // older phones
    const a = document.createElement("textarea"); a.value = text; a.style.position = "fixed"; a.style.opacity = "0";
    document.body.appendChild(a); a.select(); const ok = document.execCommand("copy"); a.remove(); return ok;
  } catch (e) { return false; }
}
// Stops a double tap from saving something twice.
function useBusy() {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const run = async (fn) => {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { await fn(); } finally { lock.current = false; setBusy(false); }
  };
  return [busy, run];
}
// Owner register: { F101: { name, phone } }. A mobile number is 10 digits without +91.
const cleanPhone = (p) => String(p || "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "").slice(-10);
const flatsOfPhone = (owners, phone) => ALL_FLATS.filter((f) => owners[f] && owners[f].phone && owners[f].phone === phone);
const toFlat = (f) => { const t = String(f || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, ""); return /^\d{3}$/.test(t) ? "F" + t : t; };
// Reads a one-time import link: base64url of [[flat, name, phone], …]
function readOwnersImport() {
  let raw = null;
  try { raw = sessionStorage.getItem("sh-owners-import"); } catch (e) {}
  if (!raw) return null;
  try {
    const json = decodeURIComponent(escape(atob(raw.replace(/-/g, "+").replace(/_/g, "/"))));
    const rows = JSON.parse(json).map(([f, n, p]) => ({ flat: toFlat(f), name: String(n || "").trim(), phone: cleanPhone(p) })).filter((r) => ALL_FLATS.includes(r.flat) && r.name);
    return rows.length ? rows : null;
  } catch (e) { return null; }
}
const clearOwnersImport = () => { try { sessionStorage.removeItem("sh-owners-import"); } catch (e) {} };
const fmtDay = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" }) : "");
const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
// Next voucher number for the cashbook: EXP-0001, INC-0001 …
const nextVoucher = (ledger, kind) => {
  const pre = kind === "income" ? "INC-" : "EXP-";
  const max = ledger.filter((e) => e.kind === kind).reduce((m, e) => Math.max(m, +String(e.voucher || "").replace(pre, "") || 0), 0);
  return pre + String(max + 1).padStart(4, "0");
};
// Money in and out. Maintenance counts once the committee has approved it.
// The committee's app works out the maintenance totals and saves them in "summary", so residents see the
// society's accounts without being able to read other flats' payments.
function maintSummary(payments, cfg) {
  const from = cfg.openingDate || "", months = {};
  let sinceOpening = 0;
  payments.forEach((p) => {
    if (p.status !== "approved") return;
    months[p.month] = (months[p.month] || 0) + (+p.amount || 0);
    if (ymd(p.decidedAt || p.submittedAt) >= from) sinceOpening += +p.amount || 0;
  });
  return { months, sinceOpening };
}
const sameSummary = (a, b) => !!a && a.sinceOpening === b.sinceOpening && Object.keys(a.months).length === Object.keys(b.months).length && Object.keys(b.months).every((k) => a.months[k] === b.months[k]);
function accountTotals(sum, ledger, cfg, year) {
  const inYear = (d) => !year || String(d).slice(0, 4) === String(year);
  const maint = Object.keys(sum.months).filter(inYear).reduce((s, k) => s + sum.months[k], 0);
  const income = ledger.filter((e) => e.kind === "income" && inYear(e.date)).reduce((s, e) => s + (+e.amount || 0), 0);
  const spent = ledger.filter((e) => e.kind === "expense" && inYear(e.date)).reduce((s, e) => s + (+e.amount || 0), 0);
  // Balance in hand = opening balance + money received on/after the opening date − money spent on/after it.
  const from = cfg.openingDate || "";
  const allMaint = sum.sinceOpening;
  const allIn = ledger.filter((e) => e.kind === "income" && e.date >= from).reduce((s, e) => s + (+e.amount || 0), 0);
  const allOut = ledger.filter((e) => e.kind === "expense" && e.date >= from).reduce((s, e) => s + (+e.amount || 0), 0);
  return { maint, income, spent, balance: (+cfg.openingBalance || 0) + allMaint + allIn - allOut };
}
const withDefaults = (c) => { const { adminPin, adminPinHash, ...rest } = c || {}; return { ...DEFAULTS, ...rest }; };

/* localStorage keys are prefixed so they never clash with other pages on the same website */
const LS_PREFIX = "sunshine-homes:";
const MODE = FIREBASE_CONFIG ? "online" : "demo";    // online = Firebase: password check + shared online data
const COLL = "sunshine";                              // Firestore collection that holds the app's data
const mem = {};   // used when the browser doesn't allow saving (private windows, previews)
/* Small things kept on this phone only: login session, language, text size, unfinished payment. */
const local = {
  get(k) { try { const v = localStorage.getItem(LS_PREFIX + "p:" + k); if (v) return JSON.parse(v); } catch (e) {} const m = mem[k]; return m ? JSON.parse(m) : null; },
  set(k, v) { const s = JSON.stringify(v); try { localStorage.setItem(LS_PREFIX + "p:" + k, s); } catch (e) { mem[k] = s; } },
  del(k) { delete mem[k]; try { localStorage.removeItem(LS_PREFIX + "p:" + k); } catch (e) {} },
};

/* ---------------------------- DATABASE ----------------------------- */
/* Where things are kept (who may read and write what is enforced by firestore.rules):
     sunshine/<key>  config, notices, ledger, owners, summary, sheetSync — one document each: { v: "<json>", at }
     members/<uid>   one per personal login: { phone, name, role, flat, flats, active, createdAt, lastLogin }
     logins/<phone>  { n } — which login a mobile number uses now (goes up when the committee gives a new password)
     payments/<id>   one per flat and month, with its own status, reason and decidedAt (only the committee can set those)
     refs/<12 digits>  a UPI reference number that has been used
     tickets/<id> · visitors/<id> · bookings/<date_slot_place>
     meta/receipts   { n } — the last receipt number given (ops marked num: true take the next one)
     meta/rev        changes with every save, so the Google Sheet script only copies when something is new
     roles/admin     { uid } — the one committee account
   api: get(path) · list(coll, where) · watch(path, cb, err) · watchAll(coll, where, cb, err) · commit(ops) · updateDoc(key, fn) */
const clean = (o) => { const r = {}; Object.keys(o).forEach((k) => { if (o[k] !== undefined) r[k] = o[k]; }); return r; };
const splitUp = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };
const isDenied = (e) => !!e && (e.code === "permission-denied" || e.code === "already-exists");

// If the internet drops in the middle, tell the person instead of waiting for ever.
function inTime(work) {
  const slow = new Promise((_, no) => setTimeout(() => { const e = new Error("timeout"); e.slow = true; no(e); }, 25000));
  return Promise.race([work, slow]);
}
const needNet = () => { if (typeof navigator !== "undefined" && navigator.onLine === false) throw new Error("offline"); };

const onlineApi = {
  async get(path) {
    const { fs, db } = await loadFirebase();
    const s = await fs.getDoc(fs.doc(db, path));
    return s.exists() ? s.data() : null;
  },
  async list(coll, where) {
    const { fs, db } = await loadFirebase();
    const base = fs.collection(db, coll);
    const s = await fs.getDocsFromServer(where ? fs.query(base, fs.where(where[0], where[1], where[2])) : base);
    return s.docs.map((d) => ({ ...d.data(), id: d.id }));
  },
  async watch(path, cb, err) {
    const { fs, db } = await loadFirebase();
    return fs.onSnapshot(fs.doc(db, path), (s) => cb(s.exists() ? s.data() : null), err);
  },
  async watchAll(coll, where, cb, err) {
    const { fs, db } = await loadFirebase();
    const base = fs.collection(db, coll);
    return fs.onSnapshot(where ? fs.query(base, fs.where(where[0], where[1], where[2])) : base, (s) => cb(s.docs.map((d) => ({ ...d.data(), id: d.id }))), err);
  },
  // All of these changes are saved together, or none of them. A transaction always waits for the server,
  // so nothing looks saved when it isn't.
  async commit(ops) {
    needNet();
    const { fs, db } = await loadFirebase();
    await inTime(fs.runTransaction(db, async (tx) => {
      const counter = fs.doc(db, "meta/receipts"), numbered = ops.some((o) => o.num);
      let n = 0;
      if (numbered) { const s = await tx.get(counter); n = s.exists() ? s.data().n : 0; }
      ops.forEach((o) => {
        const ref = fs.doc(db, o.path), data = o.num ? { ...o.data, no: ++n } : o.data;
        if (o.op === "delete") tx.delete(ref);
        else if (o.op === "update") tx.update(ref, clean(data));
        else tx.set(ref, clean(data));
      });
      if (numbered) tx.set(counter, { n });
      tx.set(fs.doc(db, "meta/rev"), { at: Date.now() });
    }));
  },
  async updateDoc(key, fn) {
    needNet();
    const { fs, db } = await loadFirebase();
    const ref = fs.doc(db, COLL + "/" + key);
    return inTime(fs.runTransaction(db, async (tx) => {
      const s = await tx.get(ref);
      const next = fn(s.exists() ? JSON.parse(s.data().v) : null);
      tx.set(ref, { v: JSON.stringify(next), at: Date.now() });
      return next;
    }));
  },
};

/* Demo: the same things kept in this browser only. */
const demo = { docs: null, subs: new Set() };
const demoDocs = () => { if (!demo.docs) demo.docs = local.get("db") || (typeof window !== "undefined" && window.__demoDocs) || {}; return demo.docs; };
const demoSave = (docs) => { demo.docs = docs; local.set("db", docs); demo.subs.forEach((f) => f()); };
const demoApi = {
  async get(path) { return demoDocs()[path] || null; },
  async list(coll, where) { let out = []; const un = await demoApi.watchAll(coll, where, (rows) => { out = rows; }); un(); return out; },
  async watch(path, cb) { const f = () => cb(demoDocs()[path] || null); demo.subs.add(f); f(); return () => demo.subs.delete(f); },
  async watchAll(coll, where, cb) {
    const ok = (d) => !where || (where[1] === "==" ? d[where[0]] === where[2] : d[where[0]] >= where[2]);
    const f = () => cb(Object.entries(demoDocs()).filter(([p, d]) => p.startsWith(coll + "/") && ok(d)).map(([p, d]) => ({ ...d, id: p.slice(coll.length + 1) })));
    demo.subs.add(f); f(); return () => demo.subs.delete(f);
  },
  async commit(ops) {
    await sleep(150);
    const next = { ...demoDocs() };
    let n = (next["meta/receipts"] || { n: 0 }).n;
    ops.map((o) => (o.num ? { ...o, data: { ...o.data, no: ++n } } : o)).forEach((o) => {
      if (o.op === "create" && next[o.path]) { const e = new Error("exists"); e.code = "already-exists"; throw e; }
      if (o.op === "delete") delete next[o.path];
      else next[o.path] = o.op === "update" ? { ...next[o.path], ...clean(o.data) } : clean(o.data);
    });
    demoSave({ ...next, "meta/receipts": { n } });
  },
  async updateDoc(key, fn) {
    const d = demoDocs()[COLL + "/" + key];
    const next = fn(d ? JSON.parse(d.v) : null);
    demoSave({ ...demoDocs(), [COLL + "/" + key]: { v: JSON.stringify(next), at: Date.now() } });
    return next;
  },
};
const api = MODE === "online" ? onlineApi : demoApi;

/* ------------------------- FIREBASE + LOGIN ------------------------ */
let fb = null;                 // { appMod, auth, mod, fs, db }
const dynImport = (u) => new Function("u", "return import(u)")(u);
const FB_ERR = {
  "auth/invalid-credential": "Incorrect password.",
  "auth/invalid-login-credentials": "Incorrect password.",
  "auth/wrong-password": "Incorrect password.",
  "auth/user-not-found": "Incorrect password.",
  "auth/too-many-requests": "Too many wrong attempts. Please wait a few minutes and try again.",
  "auth/network-request-failed": "Network error. Check your internet connection.",
  "auth/user-disabled": "This login has been turned off. Please contact the committee.",
};
const loginError = (e) => FB_ERR[e && e.code] || "Couldn't log in. Please try again.";

async function loadFirebase() {
  if (fb) return fb;
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
  const [appMod, mod, fs] = await Promise.all([
    dynImport(`${base}/firebase-app.js`), dynImport(`${base}/firebase-auth.js`), dynImport(`${base}/firebase-firestore.js`),
  ]);
  const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(FIREBASE_CONFIG);
  const auth = mod.getAuth(app);
  auth.languageCode = "en";
  fb = { appMod, auth, mod, fs, db: fs.getFirestore(app) };
  return fb;
}
async function firebaseUser() {
  const { auth, mod } = await loadFirebase();
  await new Promise((resolve) => {
    let un = null;
    un = mod.onAuthStateChanged(auth, () => { setTimeout(() => un && un(), 0); resolve(); });
  });
  return auth.currentUser;
}
async function firebaseSignOut() {
  try { if (fb) await fb.mod.signOut(fb.auth); } catch (e) {}
}
// Each personal login is a Firebase account with a made-up address built from the mobile number. No e-mail is ever sent.
const loginEmail = (phone, n) => `p${phone}.${n}@${LOGIN_DOMAIN}`;
// Passwords made by the app are 8 digits, shown as "4829 1736". Spaces typed in a number don't matter.
const tidyPassword = (pw) => (/^[\d\s]+$/.test(pw) ? pw.replace(/\s/g, "") : pw);
function newPassword() {
  const a = new Uint32Array(8); crypto.getRandomValues(a);
  return Array.from(a, (x) => x % 10).join("");
}

// Resident login. Gives { member } or { error }.
async function residentLogin(phone, password) {
  try {
    const entry = await api.get("logins/" + phone);
    if (!entry) return { error: "This mobile number has no login yet. Please ask the committee." };
    if (MODE === "demo") {
      await sleep(300);
      const all = demoDocs(); const p = Object.keys(all).find((x) => x.startsWith("members/") && all[x].phone === phone);
      return password.length >= 4 && p ? { member: { ...all[p], uid: p.slice(8) } } : { error: "Incorrect password." };
    }
    const { auth, mod } = await loadFirebase();
    const r = await mod.signInWithEmailAndPassword(auth, loginEmail(phone, entry.n), tidyPassword(password));
    const m = await api.get("members/" + r.user.uid);
    if (!m || !m.active) { await firebaseSignOut(); return { error: "This login has been turned off. Please contact the committee." }; }
    return { member: { ...m, uid: r.user.uid } };
  } catch (e) { return { error: e && /^auth\//.test(e.code || "") ? loginError(e) : "Couldn't reach the server. Please try again." }; }
}

// The first committee login registers its account as the committee. After that no other account is accepted,
// even one made later with the same address.
async function claimCommittee(uid) {
  const r = await api.get("roles/admin");
  if (r) return r.uid === uid;
  const { fs, db } = await loadFirebase();
  await fs.setDoc(fs.doc(db, "roles/admin"), { uid, at: Date.now() });
  return true;
}
async function committeeLogin(password) {
  if (MODE === "demo") { await sleep(300); return password.length >= 4 ? {} : { error: "Incorrect password." }; }
  try {
    const { auth, mod } = await loadFirebase();
    const r = await mod.signInWithEmailAndPassword(auth, ADMIN_LOGIN_EMAIL, password);
    if (await claimCommittee(r.user.uid)) return {};
    await firebaseSignOut();
    return { error: "This is not the registered committee account." };
  } catch (e) { return { error: e && /^auth\//.test(e.code || "") ? loginError(e) : "Couldn't reach the server. Please try again." }; }
}
// Anyone can change their own password after typing the present one.
async function changePassword(now, next) {
  if (MODE === "demo") { await sleep(300); return {}; }
  try {
    const { auth, mod } = await loadFirebase();
    await mod.signInWithEmailAndPassword(auth, auth.currentUser.email, tidyPassword(now));
    await mod.updatePassword(auth.currentUser, tidyPassword(next));
    return {};
  } catch (e) { return { error: e && e.code === "auth/weak-password" ? "Choose a longer password." : loginError(e) }; }
}

// Committee: makes a login (or a new password) for one person. The old login of that number stops working at once.
async function makeLogin(person) {
  const password = newPassword();
  const entry = await api.get("logins/" + person.phone);
  let n = ((entry && entry.n) || 0) + 1, id = "";
  if (MODE === "demo") id = "demo" + uid();
  else {
    needNet();
    const { appMod, mod } = await loadFirebase();
    // a second, separate connection, so the committee stays logged in
    const maker = mod.getAuth(appMod.getApps().find((a) => a.name === "maker") || appMod.initializeApp(FIREBASE_CONFIG, "maker"));
    for (let tries = 0; !id; tries++) {
      try { id = (await mod.createUserWithEmailAndPassword(maker, loginEmail(person.phone, n), password)).user.uid; }
      catch (e) {
        if (e && e.code === "auth/email-already-in-use" && tries < 20) { n++; continue; }   // left over from an attempt that was cut off
        if (e && /operation-not-allowed|admin-restricted/.test(e.code || "")) throw userError("Firebase doesn't allow new logins yet. Switch on “Enable create (sign-up)” in Authentication → Settings → User actions.");
        if (e && e.code === "auth/too-many-requests") throw userError("Firebase is busy. Wait a few minutes and try again.");
        throw e;
      }
    }
    try { await mod.signOut(maker); } catch (e) {}
  }
  const before = await api.list("members", ["phone", "==", person.phone]);   // read fresh, so an earlier login can never be left working
  const member = { phone: person.phone, name: person.name, role: person.role, flat: person.flat, flats: person.flats, active: true, createdAt: person.createdAt || Date.now(), lastLogin: 0 };
  await api.commit([
    ...before.map((m) => ({ op: "delete", path: "members/" + m.id })),
    { op: "set", path: "members/" + id, data: member },
    { op: "set", path: "logins/" + person.phone, data: { n } },
  ]);
  return { ...person, password: password.slice(0, 4) + " " + password.slice(4) };
}

/* ---------------------- MOVE FROM THE OLD APP ---------------------- */
/* Before January 2027 all payments were in one document, and so on. This copies them, once, to the new places.
   The old documents are left as they were. Safe to run again if it was cut off. */
async function moveOldData(say) {
  const old = {};
  for (const k of ["payments", "approvals", "tickets", "ticketStatus", "visitors", "bookings"]) {
    const d = await api.get(COLL + "/" + k); old[k] = d ? JSON.parse(d.v) : null;
  }
  const ap = old.approvals || {}, ts = old.ticketStatus || {};
  const ops = [], seen = {};
  const put = (path, data) => { if (seen[path]) return false; seen[path] = true; ops.push({ op: "set", path, data }); return true; };
  // receipt numbers stay as they were: every old entry in the order it was submitted
  const pays = [...(old.payments || [])].sort((a, b) => a.submittedAt - b.submittedAt).map((p, i) => { const a = ap[p.id] || {}; const { id, ...rest } = p; return { id, ...rest, amount: +p.amount || 0, status: a.status || "pending", decidedAt: a.at || null, reason: a.reason || null, no: i + 1 }; });
  put("meta/receipts", { n: pays.length });
  pays.forEach(({ id, ...p }) => {
    if (!put("payments/" + id, p)) throw userError(`Two old payments have the same number (${id}). Nothing was moved.`);
    if (/^\d{12}$/.test(p.ref || "") && p.status !== "rejected") put("refs/" + p.ref, { uid: "moved", flat: p.flat, at: p.submittedAt || 0 });
  });
  (old.tickets || []).forEach(({ id, ...x }) => put("tickets/" + id, { ...x, status: ts[id] || "open" }));
  (old.visitors || []).forEach(({ id, ...x }) => put("visitors/" + id, x));
  (old.bookings || []).forEach(({ id, ...x }) => { const b = bookingDoc(x); put("bookings/" + b.id, b.data); });
  let done = 0;
  for (const part of splitUp(ops, 200)) { await api.commit(part); done += part.length; say(`Moving… ${done} of ${ops.length}`); }
  // read everything back and compare before saying it is finished
  say("Checking…");
  const now = await api.list("payments");
  const byId = {}; now.forEach((p) => { byId[p.id] = p; });
  const wrong = pays.filter((p) => { const q = byId[p.id]; return !q || q.amount !== p.amount || q.status !== p.status || q.flat !== p.flat || q.month !== p.month; });
  if (wrong.length || now.length !== pays.length) throw userError(`The check failed: ${pays.length} payments before, ${now.length} now, ${wrong.length} different. Your old data is safe. Please try again.`);
  return { payments: pays.length, approved: pays.filter((p) => p.status === "approved").reduce((s, p) => s + p.amount, 0) };
}
// A booking's address is its date, time and place, so the same slot can't be taken twice.
function bookingDoc(b) {
  const s = Math.max(0, SLOTS.indexOf(b.slot)), fk = encodeURIComponent(b.fac).replace(/[^A-Za-z0-9]/g, "-");
  const { id, ...rest } = b;
  return { id: `${b.date}_${s}_${fk}`, data: { ...rest, s, fk } };
}

/* ------------------------------ BACKUP ----------------------------- */
const SHEETJS_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs";   // loaded only when a backup is downloaded
const pad2 = (n) => String(n).padStart(2, "0");
const stamp = (t) => { if (!t) return ""; const d = new Date(t); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const today = () => stamp(Date.now()).slice(0, 10);
const monthName = (key) => (key ? T(MONTHS[+key.slice(5) - 1]) + " " + key.slice(0, 4) : "");
const STATUS_LABEL = { approved: "Paid", pending: "Pending", rejected: "Rejected", none: "Unpaid", open: "Open", "in-progress": "In progress", resolved: "Resolved" };

function downloadBlob(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// One sheet per kind of data, in plain words the committee can read.
function backupSheets(d) {
  const users = Object.values(d.users || {}).sort((a, b) => ALL_FLATS.indexOf(a.flat) - ALL_FLATS.indexOf(b.flat));
  const byFlat = {};
  (d.payments || []).forEach((p) => { (byFlat[p.flat] = byFlat[p.flat] || []).push(p); });
  const dues = (year) => ALL_FLATS.map((f) => {
    const row = { Flat: f, Residents: users.filter((u) => u.flats.includes(f)).map((u) => u.name).join(", ") };
    MONTHS.forEach((m, i) => {
      const s = statusOf(d.payments || [], f, monthKey(i, year));
      row[m] = !isDue(i, year) && s === "none" ? "" : STATUS_LABEL[s] || s;
    });
    row[`Outstanding ${year} (₹)`] = owedBy(d.payments || [], f, d.cfg, year);
    row["Outstanding all years (₹)"] = owedBy(d.payments || [], f, d.cfg);
    return row;
  });
  return [
    ["Residents", users.map((u) => ({ Flat: u.flat, Name: u.name, Mobile: u.phone, Role: u.role, Joined: stamp(u.createdAt), "Last login": stamp(u.lastLogin) }))],
    ...YEARS.map((y) => [`Dues ${y}`, dues(y)]),
    ["Payments", (d.payments || []).slice().sort((a, b) => a.submittedAt - b.submittedAt).map((p) => ({ Flat: p.flat, Month: monthName(p.month), "Amount (₹)": p.amount, Payer: p.payer, Mobile: p.phone || "", "UPI ref": p.ref, Submitted: stamp(p.submittedAt), Status: STATUS_LABEL[p.status] || p.status, Decided: stamp(p.decidedAt) }))],
    ["Complaints", (d.tickets || []).slice().sort((a, b) => a.at - b.at).map((t) => ({ Flat: t.flat, "Raised by": t.by || "", Mobile: t.phone || "", Category: t.cat, Title: t.title, Details: t.desc || "", Raised: stamp(t.at), Status: STATUS_LABEL[t.status] || t.status }))],
    ["Notices", (d.notices || []).slice().sort((a, b) => a.at - b.at).map((n) => ({ Date: stamp(n.at), Category: n.cat, Title: n.title, Message: n.body }))],
    ["Visitors", (d.visitors || []).slice().sort((a, b) => a.at - b.at).map((v) => ({ Flat: v.flat, Visitor: v.name, Purpose: v.purpose, "Gate code": v.code, Status: v.status === "arrived" ? "Arrived" : "Expected", Created: stamp(v.at) }))],
    ["Bookings", (d.bookings || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1)).map((b) => ({ Flat: b.flat, Facility: b.fac, Date: b.date, Slot: b.slot, "Booked on": stamp(b.at) }))],
    ["Owners", ALL_FLATS.map((f) => ({ Flat: f, Owner: (d.owners || {})[f]?.name || "", Mobile: (d.owners || {})[f]?.phone || "", "Registered in app": users.filter((u) => u.flats.includes(f)).map((u) => u.name).join(", ") }))],
    ["Expenses & income", (d.ledger || []).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at)).map((e) => ({ Voucher: e.voucher, Date: e.date, Type: e.kind === "income" ? "Income" : "Expense", Category: e.cat, Description: e.desc || "", "Paid to / received from": e.party || "", Mode: e.mode, "Bill / ref": e.ref || "", "In (₹)": e.kind === "income" ? e.amount : "", "Out (₹)": e.kind === "expense" ? e.amount : "", "Entered": stamp(e.at) }))],
    ["Settings", [{ "UPI ID": d.cfg.upiId, "Monthly maintenance (₹)": d.cfg.monthlyAmount, "Backup taken": stamp(Date.now()) }]],
  ];
}

async function downloadExcelBackup(d) {
  const XLSX = await dynImport(SHEETJS_URL);
  const wb = XLSX.utils.book_new();
  backupSheets(d).forEach(([name, rows]) => {
    const ws = rows.length ? XLSX.utils.json_to_sheet(rows) : XLSX.utils.aoa_to_sheet([["(no entries yet)"]]);
    const cols = rows.length ? Object.keys(rows[0]) : ["x"];
    ws["!cols"] = cols.map((c) => ({ wch: Math.min(48, Math.max(c.length, ...rows.map((r) => String(r[c] ?? "").length)) + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  });
  XLSX.writeFile(wb, `sunshine-homes-backup-${today()}.xlsx`);
}

function downloadJsonBackup(raw) {
  const data = { app: "sunshine-homes", format: 1, exportedAt: new Date().toISOString(), data: raw };
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), `sunshine-homes-backup-${today()}.json`);
}

/* ------------------------------ styles ---------------------------- */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Sora:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap');
:root{
  --teal:#0B8479; --teal-d:#087066; --teal-bg:#E4F6F4; --coral:#D9402F; --coral-d:#E8513F;
  --ink:#16242E; --muted:#566570; --line:#E7EDF0; --bg:#F2F6F7; --card:#FFFFFF;
  --green:#12803B; --green-bg:#E5F4EA; --amber:#96600A; --amber-bg:#FCEFD4;
  --red:#C9302C; --red-bg:#FBE7E7; --blue:#1C62CC; --blue-bg:#E5EEFE; --grey:#CBD5DA;
}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
.wrap{font-family:'Plus Jakarta Sans','Noto Sans Telugu',sans-serif;color:var(--ink);background:var(--bg);min-height:100%}
.app{max-width:480px;margin:0 auto;min-height:100%;display:flex;flex-direction:column;position:relative;background:var(--bg)}
h1,h2,h3,.disp{font-family:'Sora','Noto Sans Telugu',sans-serif}
button,input,select,textarea{font-family:inherit}
button:focus-visible,a:focus-visible,.input:focus-visible{outline:3px solid #0A8C80;outline-offset:2px}
.fade{animation:up .42s cubic-bezier(.2,.7,.2,1) both}
@keyframes up{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}

/* top bar */
.top{background:linear-gradient(135deg,var(--teal) 0%,var(--teal-d) 100%);color:#fff;padding:18px 18px 20px;
  border-radius:0 0 24px 24px;box-shadow:0 8px 22px -12px rgba(15,140,128,.6)}
.top .brand{display:flex;align-items:center;gap:10px}
.top .logo{width:34px;height:34px;border-radius:10px;background:#fff;display:grid;place-items:center;font-size:19px;flex:none}
.top .bname{font-family:'Sora','Noto Sans Telugu',sans-serif;font-weight:700;font-size:17px;line-height:1}
.top .bsub{font-size:11px;opacity:.85;margin-top:2px}
.flatchip{margin-left:auto;background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.3);
  color:#fff;font:inherit;font-weight:600;font-size:13px;padding:7px 12px;border-radius:30px;cursor:pointer;display:flex;gap:6px;align-items:center}

.content{flex:1;padding:16px 14px 86px}
.greet{font-family:'Sora','Noto Sans Telugu',sans-serif;font-size:20px;font-weight:600;margin:4px 4px 2px}
.greet small{display:block;font-family:'Plus Jakarta Sans','Noto Sans Telugu',sans-serif;font-size:13px;color:var(--muted);font-weight:500;margin-top:3px}

.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px}
.card+.card{margin-top:13px}
.sec-h{font-family:'Sora','Noto Sans Telugu',sans-serif;font-weight:600;font-size:15px;margin:20px 4px 11px;display:flex;align-items:center;gap:8px}

/* auth */
.auth-hero{text-align:center;margin:14px 0 16px}
.auth-ic{width:66px;height:66px;border-radius:21px;background:var(--teal-bg);display:grid;place-items:center;font-size:31px;margin:0 auto 12px}
.auth-hero .greet{margin:0}
.phone-row{display:flex;gap:8px}
.pw-row{position:relative}
.pw-row .input{padding-right:64px}
.pw-row .linkbtn{position:absolute;right:13px;top:50%;transform:translateY(-50%)}
.demo-note{background:#FFFBEF;border:1px dashed #E8C976;border-radius:12px;padding:9px 12px;margin-top:12px;font-size:12px;color:#5b4a1d}
.cc{flex:none;display:flex;align-items:center;gap:5px;padding:0 12px;border:1.5px solid var(--line);border-radius:12px;background:#F7FAFB;font-weight:700;font-size:15px}
.err{color:var(--red);font-size:12.5px;font-weight:700;margin-top:10px}
.linkbtn{background:none;border:none;color:var(--teal-d);font:inherit;font-weight:700;font-size:13px;cursor:pointer;padding:0}
.linkbtn:disabled{color:var(--muted);cursor:default}
.avatar{width:54px;height:54px;border-radius:17px;background:linear-gradient(135deg,var(--teal),var(--teal-d));color:#fff;display:grid;place-items:center;font-family:'Sora','Noto Sans Telugu',sans-serif;font-weight:700;font-size:19px;flex:none}
.kv{display:flex;justify-content:space-between;align-items:center;padding:11px 0;border-bottom:1px solid var(--line);font-size:14px;font-weight:600}
.kv:last-child{border-bottom:none;padding-bottom:0}
.kv>span:first-child{color:var(--muted);font-weight:600;font-size:12.5px}
.secure{display:flex;gap:7px;align-items:center;justify-content:center;font-size:11.5px;color:var(--muted);margin-top:16px}

/* dues hero */
.dues-hero{background:linear-gradient(135deg,#1f2b33,#101b22);color:#fff;border:none}
.dues-hero .lab{font-size:12px;opacity:.7;font-weight:500}
.dues-hero .big{font-family:'Sora','Noto Sans Telugu',sans-serif;font-size:30px;font-weight:700;margin:4px 0 0}
.dues-hero .sub{font-size:12px;opacity:.8;margin-top:4px}

/* tile grid */
.tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.big-text .tiles{grid-template-columns:repeat(3,minmax(0,1fr))}
.tile{display:block;width:100%;font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:12px 6px 11px;text-align:center;cursor:pointer;position:relative}
.tile:active{transform:scale(.95)}
.tile .ic{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;font-size:21px;margin:0 auto 7px}
.tile .tl{display:block;font-size:12px;font-weight:600;line-height:1.25;color:var(--ink)}
.badge{position:absolute;top:7px;right:9px;background:var(--coral);color:#fff;font-size:10px;font-weight:700;
  min-width:17px;height:17px;border-radius:9px;display:grid;place-items:center;padding:0 4px}

/* generic ui */
.label{display:block;font-size:13px;color:var(--muted);font-weight:600;letter-spacing:.02em;margin:0 0 7px}
.input,select.input,textarea.input{width:100%;font-family:inherit;font-size:15px;color:var(--ink);background:#fff;
  border:1.5px solid var(--line);border-radius:12px;padding:12px 13px;outline:none}
.input:focus{border-color:var(--teal)}
.input.lock{background:#F1F5F6;color:#5a6b74;font-weight:600}
textarea.input{resize:vertical;min-height:78px}
.btn{width:100%;font-family:'Plus Jakarta Sans','Noto Sans Telugu',sans-serif;font-size:15px;font-weight:700;border:none;border-radius:13px;
  padding:14px;cursor:pointer;color:#fff;background:var(--teal);box-shadow:0 8px 16px -8px rgba(15,140,128,.7)}
.btn:active{transform:translateY(1px)}
.btn.coral{background:var(--coral);box-shadow:0 8px 16px -8px rgba(232,81,63,.6)}
.btn.ghost{background:#fff;color:var(--ink);border:1.5px solid var(--line);box-shadow:none}
.btn.sm{padding:10px 13px;font-size:13.5px;width:auto;min-height:44px}
a.btn{display:flex;align-items:center;justify-content:center;text-align:center;text-decoration:none}
.btn:disabled{opacity:.45}
.row{display:flex;gap:9px}
.back{background:none;border:none;color:var(--teal-d);font:inherit;font-weight:700;font-size:14px;cursor:pointer;padding:4px 0 10px;display:inline-flex;gap:5px;align-items:center}

.pill{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:700;padding:4px 9px;border-radius:20px}
.p-ok{background:var(--green-bg);color:var(--green)} .p-pend{background:var(--amber-bg);color:var(--amber)}
.p-no{background:#EEF2F4;color:var(--muted)} .p-rej{background:var(--red-bg);color:var(--red)}
.p-blue{background:var(--blue-bg);color:var(--blue)}

.floor-h{font-size:12px;color:var(--muted);font-weight:700;margin:15px 3px 8px;letter-spacing:.03em;text-transform:uppercase}
.flatgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.flat{background:#fff;border:1.5px solid var(--line);border-radius:13px;padding:13px 6px;text-align:center;font-weight:700;font-size:15px;cursor:pointer;position:relative}
.flat:active{transform:scale(.96)}
.flat .dot{width:7px;height:7px;border-radius:50%;position:absolute;top:8px;right:8px}
.flat.on{border-color:var(--teal);background:var(--teal-bg)}

.monthgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}
.mchip{border-radius:11px;padding:10px 3px;text-align:center;font-size:12px;font-weight:700;border:1.5px solid var(--line);background:#fff;cursor:pointer}
.mchip{font-family:inherit;color:var(--ink);min-height:44px}
.mchip small{display:block;font-size:10px;font-weight:700;margin-top:3px}
.mchip.due{border-color:#F0C2BC;color:var(--red)}
.monthgrid.three{grid-template-columns:repeat(3,minmax(0,1fr))}
.mchip.ok{background:var(--green-bg);border-color:#CFE9D7;color:var(--green)}
.mchip.pend{background:var(--amber-bg);border-color:#F1DDB2;color:var(--amber)}
.mchip.rej{background:var(--red-bg);border-color:#EFC9C9;color:var(--red)}

.dues-hero+.stat{margin-top:13px}
.stat{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.statbox{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:13px}
.statbox .n{font-family:'Sora','Noto Sans Telugu',sans-serif;font-size:22px;font-weight:700;line-height:1}
.statbox .l{font-size:11px;color:var(--muted);margin-top:5px;font-weight:500}

.tabs{display:flex;gap:5px;background:#E7EEF0;padding:4px;border-radius:13px;margin-bottom:13px;overflow-x:auto}
.tab{flex:none;white-space:nowrap;border:none;background:none;font:inherit;font-size:12.5px;font-weight:700;color:var(--muted);padding:8px 11px;border-radius:9px;cursor:pointer}
.tab.on{background:#fff;color:var(--ink);box-shadow:0 2px 7px -3px rgba(0,0,0,.25)}

.listcard{border:1px solid var(--line);border-radius:14px;padding:13px;background:#fff}
.listcard+.listcard{margin-top:10px}
.lc-top{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}
.lc-title{font-family:'Sora','Noto Sans Telugu',sans-serif;font-weight:600;font-size:15px}
.lc-meta{font-size:12.5px;color:var(--muted);margin-top:3px;line-height:1.5}
.lc-body{font-size:13.5px;color:#36454f;margin-top:8px;line-height:1.5}

.matrix-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:13px;background:#fff}
table.mx{border-collapse:collapse;font-size:11px;min-width:100%}
table.mx th,table.mx td{padding:6px 4px;text-align:center;border-bottom:1px solid #F0F4F5;white-space:nowrap}
table.mx th{color:var(--muted);font-weight:700;position:sticky;top:0;background:#F7FAFB}
table.mx td.fc,table.mx th.fc{position:sticky;left:0;background:#F7FAFB;font-weight:700;text-align:left;padding-left:10px;z-index:1}
.cell{width:13px;height:13px;border-radius:4px;display:inline-block}
.c-ok{background:var(--green)} .c-pend{background:#E89B12} .c-no{background:#DCE3E6} .c-rej{background:var(--red)}

table.mx.ledger-t{font-size:12.5px}
table.mx.ledger-t td,table.mx.ledger-t th{padding:8px 10px;text-align:right}
.seg{display:flex;gap:6px;margin-bottom:12px}
.seg .btn{flex:1;padding:10px 4px}
.mini{font-size:12px;color:var(--muted);margin-top:2px;line-height:1.5}
.row-it{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--line)}
.amt-in{color:var(--green);font-weight:700;font-family:'Sora','Noto Sans Telugu',sans-serif;white-space:nowrap}
.amt-out{color:var(--red);font-weight:700;font-family:'Sora','Noto Sans Telugu',sans-serif;white-space:nowrap}
.sheet-bg,.wrap.sheet-bg{position:fixed;top:0;right:0;bottom:0;left:0;background:rgba(10,30,30,.45);min-height:0;display:flex;align-items:flex-end;justify-content:center;z-index:60}
.sheet{width:100%;max-width:480px;max-height:92vh;overflow-y:auto;background:#fff;border-radius:22px 22px 0 0;padding:20px 18px calc(18px + env(safe-area-inset-bottom))}
.isteps{list-style:none;margin:16px 0;padding:0}
.isteps li{display:flex;gap:11px;align-items:flex-start;font-size:14.5px;font-weight:600;line-height:1.4;padding:7px 0}
.isteps li span{flex:none;width:26px;height:26px;border-radius:50%;background:var(--teal);color:#fff;display:grid;place-items:center;font-size:13px;font-weight:700}
.logo img{width:100%;height:100%;border-radius:inherit;display:block}
.bar-row{display:flex;align-items:center;gap:8px;margin:6px 0}
.bar-row .lab{width:30px;font-size:11px;color:var(--muted);font-weight:700}
.bar-track{flex:1;height:16px;background:#EDF2F3;border-radius:6px;overflow:hidden}
.bar-fill{display:block;height:100%;border-radius:6px;background:linear-gradient(90deg,var(--teal),var(--teal-d));min-width:2px}
.bar-row .val{width:60px;text-align:right;font-size:11px;font-weight:700}

.keypad{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}
.key{background:#fff;border:1.5px solid var(--line);border-radius:13px;padding:15px;font-size:20px;font-family:'Sora','Noto Sans Telugu',sans-serif;font-weight:600;cursor:pointer}
.key:active{background:var(--teal-bg)}
.key.fn{font-family:'Plus Jakarta Sans','Noto Sans Telugu',sans-serif;font-size:13px;color:var(--muted);font-weight:700}
.pindots{display:flex;gap:13px;justify-content:center;margin:16px 0 4px}
.pindot{width:14px;height:14px;border-radius:50%;border:2px solid var(--teal);background:#fff}
.pindot.f{background:var(--teal)}

.passcode{font-family:'Sora','Noto Sans Telugu',sans-serif;font-weight:700;font-size:30px;letter-spacing:.18em;color:var(--teal-d);text-align:center;
  background:var(--teal-bg);border:1.5px dashed var(--teal);border-radius:14px;padding:16px;margin-top:6px}
.legend{display:flex;flex-wrap:wrap;gap:11px;font-size:11px;color:var(--muted);margin-top:11px}
.legend span{display:inline-flex;align-items:center;gap:5px}
.note{font-size:13px;color:var(--muted);line-height:1.55;margin-top:9px}
.lockrow{display:flex;align-items:center;gap:7px;font-size:11px;color:#5a6b74;background:#F1F5F6;border:1px solid var(--line);padding:7px 10px;border-radius:10px;margin-top:8px}
.empty{text-align:center;color:var(--muted);font-size:13.5px;padding:24px 10px}
.toast{position:fixed;left:0;right:0;margin:0 auto;bottom:94px;background:var(--ink);color:#fff;padding:11px 19px;border-radius:30px;font-size:13.5px;font-weight:600;box-shadow:0 10px 30px -8px rgba(0,0,0,.45);z-index:80;animation:up .3s both;width:max-content;max-width:90%;text-align:center}

.card.warn{background:var(--amber-bg);border-color:#E9C987}
.cardbtn{display:block;width:100%;font:inherit;color:inherit;text-align:left;cursor:pointer}
.steph{display:flex;align-items:center;gap:10px;font-family:'Sora','Noto Sans Telugu',sans-serif;font-weight:600;font-size:16px;margin-bottom:10px}
.steph span{flex:none;width:28px;height:28px;border-radius:50%;background:var(--teal);color:#fff;display:grid;place-items:center;font-size:14px}
.prefs{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:13px}
.prefs>div{display:flex;background:rgba(0,0,0,.16);border-radius:11px;padding:3px}
.prefs button{border:none;background:none;color:#fff;font:inherit;font-weight:700;font-size:14px;min-height:38px;min-width:40px;padding:4px 12px;border-radius:9px;cursor:pointer}
.prefs button.on{background:#fff;color:var(--teal-d)}
.offline{background:#3B2A00;color:#FFE9B8;font-size:13px;font-weight:600;padding:9px 16px;text-align:center}
.check{display:flex;gap:11px;align-items:flex-start;width:100%;text-align:left;border:none;background:none;font:inherit;color:inherit;padding:10px 0;border-bottom:1px solid var(--line);cursor:pointer}
.check:last-of-type{border-bottom:none}
.check i{flex:none;font-style:normal;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:13px;font-weight:700;background:var(--green-bg);color:var(--green)}
.check.todo i{background:var(--amber-bg);color:var(--amber)}
@media (max-width:350px){.tiles{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (prefers-reduced-motion:reduce){.fade,.toast{animation:none}}
@media print{body:has(.receipt) #root,.lab-bar,.noprint{display:none!important}.wrap.sheet-bg{position:static;background:none}.sheet.receipt{max-height:none;padding:30px}}

/* bottom nav */
.nav{position:sticky;bottom:0;z-index:30;display:flex;background:#fff;border-top:1px solid var(--line);
  padding:8px 4px calc(8px + env(safe-area-inset-bottom));box-shadow:0 -6px 20px -14px rgba(0,0,0,.3)}
.navb{flex:1;border:none;background:none;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:3px;padding:4px;position:relative}
.navb .ni{font-size:20px;filter:grayscale(1);opacity:.65}
.navb .nl{font-size:11.5px;font-weight:700;color:var(--muted)}
.navb.on .ni{filter:none;opacity:1}
.navb.on .nl{color:var(--teal-d)}
.navb .nbadge{position:absolute;top:0;right:18%;background:var(--coral);color:#fff;font-size:9px;font-weight:700;min-width:15px;height:15px;border-radius:8px;display:grid;place-items:center;padding:0 3px}
`;

/* ------------------------------ helpers --------------------------- */
function statusOf(payments, flat, mKey) {
  const p = payments.filter((x) => x.flat === flat && x.month === mKey).sort((a, b) => b.submittedAt - a.submittedAt)[0];
  return p ? p.status : "none";
}
// Months still to be paid by a flat (all years, or one year), oldest first.
const unpaidMonths = (payments, flat, year) => DUE_MONTHS.filter((k) => (!year || k.slice(0, 4) === String(year)) && statusOf(payments, flat, k) !== "approved");
const owedBy = (payments, flat, cfg, year) => unpaidMonths(payments, flat, year).length * cfg.monthlyAmount;
// Dues from years before this one.
const arrearsOf = (payments, flat, cfg) => owedBy(payments, flat, cfg) - owedBy(payments, flat, cfg, YEAR);
// Months a resident can pay now: due, and not already paid or waiting for the committee. Oldest first.
const payableMonths = (payments, flat) => DUE_MONTHS.filter((k) => !["approved", "pending"].includes(statusOf(payments, flat, k)));
// One UPI payment can cover several months; those entries share a batch id and are shown and approved together.
function groupPayments(list) {
  const map = {};
  list.forEach((p) => { const key = (p.batch || p.id) + ":" + p.status; (map[key] = map[key] || []).push(p); });
  return Object.entries(map).map(([key, items]) => {
    items.sort((a, b) => (a.month < b.month ? -1 : 1));
    return { key, items, flat: items[0].flat, status: items[0].status, reason: items[0].reason, decidedAt: items[0].decidedAt, at: Math.min(...items.map((x) => x.submittedAt)), amount: items.reduce((s, x) => s + (+x.amount || 0), 0) };
  });
}
// "Nov 2026 – Jan 2027" when the months follow each other, otherwise a list.
function monthList(items) {
  const keys = [...new Set(items.map((x) => x.month))].sort();
  const n = (k) => +k.slice(0, 4) * 12 + +k.slice(5);
  const run = keys.length > 2 && keys.every((k, i) => !i || n(k) === n(keys[i - 1]) + 1);
  return run ? monthName(keys[0]) + " – " + monthName(keys[keys.length - 1]) : keys.map(monthName).join(", ");
}
// Given once, when the committee approves. The Google Sheet shows the same number.
const receiptNo = (p) => "RCPT-" + String(p.no || 0).padStart(4, "0");
function YearPick({ year, setYear, style }) {
  if (YEARS.length < 2) return null;
  return (
    <div className="seg" style={style}>
      {YEARS.slice().reverse().map((y) => <button key={y} type="button" className={"btn sm " + (y === year ? "" : "ghost")} aria-pressed={y === year} onClick={() => setYear(y)}>{y}</button>)}
    </div>
  );
}
function Pill({ s }) {
  const map = { approved: ["p-ok", "Paid"], pending: ["p-pend", "Pending"], rejected: ["p-rej", "Rejected"],
    open: ["p-rej", "Open"], "in-progress": ["p-pend", "In progress"], resolved: ["p-ok", "Resolved"],
    expected: ["p-blue", "Expected"], booked: ["p-ok", "Booked"] };
  const [cls, lbl] = map[s] || ["p-no", "Unpaid"];
  return <span className={"pill " + cls}>● {T(lbl)}</span>;
}

/* ============================== APP =============================== */
export default function App() {
  const [cfg, setCfg] = useState(DEFAULTS);
  const [cols, setCols] = useState({});               // payments, tickets, visitors, bookings, members: { kind: { part: rows } }
  const [notices, setNotices] = useState([]);
  const [oldUsers, setOldUsers] = useState({});       // people who used the old shared-password app (committee only)
  const [summary, setSummary] = useState(null);       // maintenance totals residents may see
  const [ledger, setLedger] = useState([]);           // expenses & other income (committee only)
  const [owners, setOwners] = useState({});           // flat → { name, phone } (committee only)
  const [sheetSync, setSheetSync] = useState(null);   // written by the Google Sheets sync script
  const [user, setUser] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState("home");
  const [toast, setToast] = useState("");
  const [loadErr, setLoadErr] = useState(false);
  const [ready, setReady] = useState(false);          // true once everything has been read after login

  const [lang, setLangState] = useState(() => local.get("lang") || "en");
  const [size, setSizeState] = useState(() => local.get("size") || 1);
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  const [pickedFlat, setPickedFlat] = useState(() => local.get("flat"));
  const [draft, setDraftState] = useState(() => { const d = local.get("payDraft"); return d && Date.now() - d.at < 3 * 86400000 ? d : null; });
  const [paying, setPaying] = useState(false);
  LANG = user && user.role === "admin" ? "en" : lang;
  const setLang = (v) => { local.set("lang", v); setLangState(v); };
  const setSize = (v) => { local.set("size", v); setSizeState(v); };
  const setDraft = (d) => { if (d) local.set("payDraft", d); else local.del("payDraft"); setDraftState(d); };
  const go = (to) => { setPaying(false); setTab(to); window.scrollTo(0, 0); };
  const goPay = () => { if (draft) pickFlat(draft.flat); setTab("dues"); setPaying(true); window.scrollTo(0, 0); };
  const pickFlat = (f) => { local.set("flat", f); setPickedFlat(f); setPaying(false); };
  useEffect(() => { try { document.documentElement.lang = LANG; } catch (e) {} }, [lang, user?.role]);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    // An app left open overnight into a new month must not keep showing last month's dues.
    const fresh = () => { const d = new Date(); if (!document.hidden && (d.getMonth() !== NOW_MONTH || d.getFullYear() !== YEAR)) location.reload(); };
    window.addEventListener("online", on); window.addEventListener("offline", off); document.addEventListener("visibilitychange", fresh);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); document.removeEventListener("visibilitychange", fresh); };
  }, []);

  const toastTimer = useRef(0);
  const flash = (m) => { setToast(m); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(""), Math.max(2600, String(m).length * 75)); };
  const saveProblem = (e) => T(e && e.forUser ? e.message : e && e.slow ? "No reply from the server. Check whether it was saved before you try again." : "Not saved. Check your internet and try again.");

  const boot = async () => {
    setLoaded(false); setLoadErr(false);
    const sess = local.get("session");
    try {
      if (sess && sess.exp > Date.now()) {
        const fu = MODE === "online" ? await firebaseUser() : null;
        if (sess.admin) { if (MODE === "demo" || (fu && fu.email === ADMIN_LOGIN_EMAIL && (await claimCommittee(fu.uid)))) setUser(ADMIN_USER); else local.del("session"); }
        else {
          const id = MODE === "online" ? fu && fu.uid : sess.uid;
          const m = id ? await api.get("members/" + id) : null;
          if (m && m.active) setUser({ ...m, uid: id }); else local.del("session");
        }
      } else if (sess) local.del("session");
    } catch (e) { if (isDenied(e)) local.del("session"); else setLoadErr(true); }
    setLoaded(true);
  };
  useEffect(() => { boot(); }, []);

  // A resident's own record: the committee can change their flats, or remove them.
  const isAdmin = user?.role === "admin";
  useEffect(() => {
    if (!user || isAdmin) return;
    let alive = true, un = null;
    api.watch("members/" + user.uid, (m) => { if (!alive) return; if (m && m.active) setUser((u) => (u && u.uid === user.uid ? { ...m, uid: user.uid } : u)); else signOut(true); }, () => {}).then((f) => { if (alive) un = f; else f(); }).catch(() => {});
    return () => { alive = false; un && un(); };
  }, [user?.uid, isAdmin]);

  // Everything else stays in sync live while someone is logged in. A resident only ever receives their own flats' records.
  const flatsKey = user && !isAdmin ? user.flats.join(",") : "";
  useEffect(() => {
    setReady(false); setLoadErr(false); setCols({});
    if (!user) return;
    let alive = true;
    const unsubs = [], wait = new Set();
    const track = (name, start) => {
      wait.add(name);
      start((fn) => (v) => { if (!alive) return; fn(v); if (wait.delete(name) && !wait.size) setReady(true); }, (e) => { if (alive) setLoadErr(true); })
        .then((un) => { if (alive) unsubs.push(un); else un(); }).catch(() => alive && setLoadErr(true));
    };
    const json = (fn) => (d) => { try { fn(d ? JSON.parse(d.v) : null); } catch (e) {} };
    const one = (key, fn) => track(key, (got, bad) => api.watch(COLL + "/" + key, got(json(fn)), bad));
    const many = (kind, part, where) => track(kind + part, (got, bad) => api.watchAll(kind, where, got((rows) => setCols((c) => ({ ...c, [kind]: { ...c[kind], [part]: rows } }))), bad));
    one("config", (v) => setCfg(withDefaults(v)));
    one("notices", (v) => setNotices(v || []));
    one("ledger", (v) => setLedger(v || []));
    one("summary", (v) => setSummary(v));
    if (isAdmin) {
      one("owners", (v) => setOwners(v || {})); one("sheetSync", (v) => setSheetSync(v)); one("users", (v) => setOldUsers(v || {}));
      ["payments", "tickets", "visitors", "bookings", "members"].forEach((k) => many(k, "all", null));
    } else {
      user.flats.forEach((f) => ["payments", "tickets", "visitors"].forEach((k) => many(k, f, ["flat", "==", f])));
      many("bookings", "all", ["date", ">=", ymd(Date.now())]);
    }
    return () => { alive = false; unsubs.forEach((un) => un()); };
  }, [user?.uid, user?.role === "admin", flatsKey]);
  const col = (k) => Object.values(cols[k] || {}).flat();
  const payments = col("payments"), tickets = col("tickets"), visitors = col("visitors"), bookings = col("bookings"), members = col("members").map((m) => ({ ...m, uid: m.id }));

  // save(fn) changes the newest saved copy and returns it, or false (with a message) if it couldn't be saved.
  // Nothing is shown as saved until the server has confirmed it.
  const mk = (setter, key, empty) => async (fn) => {
    try { const next = await api.updateDoc(key, (cur) => fn(cur || empty)); setter(next); return next; }
    catch (e) { flash(saveProblem(e)); return false; }
  };
  const commit = async (ops, denied) => {
    try { await api.commit(ops); return true; }
    catch (e) { flash(isDenied(e) && denied ? T(denied) : saveProblem(e)); return false; }
  };
  const changeCfg = mk((c) => setCfg(withDefaults(c)), "config", {});
  const saveCfg = (patch) => changeCfg((cur) => ({ ...cur, ...patch }));
  const addRow = (kind, { id, ...data }) => commit([{ op: "create", path: kind + "/" + id, data: { ...data, uid: user.uid } }], "Not accepted by the server. Please tell the committee.");
  // The committee's decision is written on the payment itself. A rejected payment frees its reference number, so it can be sent again.
  const decide = async (entries) => {
    const byId = {}; payments.forEach((p) => { byId[p.id] = p; });
    const ids = new Set(entries.map((e) => e.id)), refs = {};
    const ops = entries.map(({ id, status, reason }) => {
      const p = byId[id];
      if (p && /^\d{12}$/.test(p.ref || "")) refs[p.ref] = { op: status === "rejected" ? "delete" : "set", path: "refs/" + p.ref, data: { uid: p.uid || "committee", flat: p.flat, at: Date.now() } };
      return { op: "update", num: status === "approved" && !(p && p.no), path: "payments/" + id, data: { status, reason: reason || null, decidedAt: status === "pending" ? null : Date.now() } };
    });
    Object.keys(refs).forEach((k) => { if (refs[k].op === "set" || !payments.some((p) => p.ref === k && !ids.has(p.id) && p.status !== "rejected")) ops.push(refs[k]); });
    return commit(ops);
  };
  const markPaid = async (rows) => {
    for (const part of splitUp(rows, 200)) if (!(await commit(part.map(({ id, ...data }) => ({ op: "create", num: true, path: "payments/" + id, data: { ...data, status: "approved", decidedAt: Date.now(), reason: null } }))))) return false;
    return true;
  };
  const setTicketStatus = (id, status) => commit([{ op: "update", path: "tickets/" + id, data: { status } }]);
  // A resident's UPI payment for one or more months. The months and the reference number are saved together or not at all.
  const submitPayment = async ({ flat, months, payer, phone, ref }) => {
    const batch = uid(), at = Date.now();
    if (months.some((m) => ["approved", "pending"].includes(statusOf(payments, flat, m)))) return { error: "One of these months has already been sent or paid. Go back and check My Dues." };
    try {
      await api.commit([
        { op: "create", path: "refs/" + ref, data: { uid: user.uid, flat, at } },
        ...[...months].sort().map((month, n) => ({ op: "create", path: "payments/" + uid(), data: { batch, flat, month, amount: cfg.monthlyAmount, payer: payer.slice(0, 80), phone, ref, submittedAt: at + n, uid: user.uid, status: "pending" } })),
      ]);
      return {};
    } catch (e) { return { error: isDenied(e) ? "This reference number has already been used." : e && e.slow ? "No reply from the server. Check whether it was saved before you try again." : "Not saved. Check your internet and try again." }; }
  };
  const saveNotices = mk(setNotices, "notices", []);
  const saveLedger = mk(setLedger, "ledger", []);
  // When an owner's mobile changes, the flats that person's login can open change with it.
  const saveOwners = async (fn) => {
    const next = await mk(setOwners, "owners", {})(fn);
    if (!next) return false;
    const ops = members.filter((m) => m.role === "Owner").map((m) => { const f = flatsOfPhone(next, m.phone); return f.length && f.join() !== m.flats.join() ? { op: "update", path: "members/" + m.uid, data: { flats: f, flat: f.includes(m.flat) ? m.flat : f[0] } } : null; }).filter(Boolean);
    if (ops.length) await commit(ops);
    const gone = members.filter((m) => m.role === "Owner" && flatsOfPhone(owners, m.phone).length && !flatsOfPhone(next, m.phone).length);
    if (gone.length) setTimeout(() => flash(`${gone[0].name} is no longer on the owners list. Remove the login in Logins if they have left.`), 2700);
    return next;
  };
  const users = {}; members.forEach((m) => { users[m.phone] = m; });
  // everything for backups: a readable copy and the exact stored data
  const backupData = () => ({
    readable: { cfg, users, payments, tickets, notices, visitors, bookings, ledger, owners },
    raw: { format: 2, config: cfg, members, payments, tickets, notices, visitors, bookings, ledger, owners },
  });
  // Keeps the totals residents see up to date whenever the committee's app is open.
  useEffect(() => {
    if (!isAdmin || !ready || !cfg.movedAt) return;
    const now = maintSummary(payments, cfg);
    if (!sameSummary(summary, now)) mk(setSummary, "summary", {})(() => now);
  }, [isAdmin, ready, cols.payments, cfg.openingDate, cfg.movedAt]);

  // "Install app" button (Android / desktop Chrome); iPhone users get Share → Add to Home Screen instructions.
  const [installEvt, setInstallEvt] = useState(() => (typeof window !== "undefined" && window.__shInstall) || null);
  const [installHelp, setInstallHelp] = useState(false);
  const [installed, setInstalled] = useState(() => { try { return window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; } catch (e) { return false; } });
  useEffect(() => {
    const h = (e) => { e.preventDefault(); window.__shInstall = e; setInstallEvt(e); };
    const ready = () => window.__shInstall && setInstallEvt(window.__shInstall);
    const done = () => { setInstalled(true); setInstallEvt(null); setInstallHelp(false); window.__shInstall = null; flash("Installed ✓ — Sunshine Homes is on your home screen"); };
    window.addEventListener("beforeinstallprompt", h);
    window.addEventListener("sh-installable", ready);
    window.addEventListener("appinstalled", done);
    return () => { window.removeEventListener("beforeinstallprompt", h); window.removeEventListener("sh-installable", ready); window.removeEventListener("appinstalled", done); };
  }, []);
  // Android / desktop Chrome & Edge: the phone's own "Install app" box opens straight away and puts the icon on
  // the home screen. iPhone and in-app browsers (WhatsApp etc.) don't allow that, so we show simple steps.
  const install = async () => {
    const evt = installEvt || window.__shInstall;
    if (evt) {
      try { evt.prompt(); const r = await evt.userChoice; if (r && r.outcome === "accepted") { setInstalled(true); flash("Installing… the icon will appear on your home screen"); } }
      catch (e) { setInstallHelp(true); }
      setInstallEvt(null); window.__shInstall = null;
      return;
    }
    setInstallHelp(true);
  };
  const signIn = (member) => {
    const at = Date.now();
    local.set("session", { uid: member.uid, exp: at + SESSION_DAYS * 86400000 });
    api.commit([{ op: "update", path: "members/" + member.uid, data: { lastLogin: at } }]).catch(() => {});
    setUser({ ...member, lastLogin: at }); setTab("home");
    flash(member.lastLogin ? T("Logged in") : T("Welcome to Sunshine Homes, {name}!", { name: member.name.split(" ")[0] }));
  };
  const signInAdmin = () => {
    local.set("session", { admin: true, exp: Date.now() + ADMIN_SESSION_DAYS * 86400000 });
    setUser(ADMIN_USER); setTab("home"); flash("Logged in as committee");
  };
  const signOut = async (removed) => {
    local.del("session");
    setUser(null); setLoadErr(false);
    await firebaseSignOut();
    setDraft(null); local.del("flat"); setPickedFlat(null); setPaying(false);
    setTab("home");
    flash(T(removed === true ? "Your account was removed by the committee" : "Logged out"));
  };

  // An owner with several flats can switch between them.
  const myFlats = user && !isAdmin ? user.flats : [];
  const myFlat = myFlats.includes(pickedFlat) ? pickedFlat : user?.flat;
  const myDraft = draft && myFlats.includes(draft.flat) ? draft : null;
  const myOpenTix = tickets.filter((t) => t.flat === myFlat && t.status !== "resolved").length;
  const inApp = loaded && user && !isAdmin && ready;   // resident screens
  const inAdmin = loaded && user && isAdmin && ready;  // committee screens
  useEffect(() => { if (loaded && user && !isAdmin) clearOwnersImport(); }, [loaded, user?.phone]);
  const showAccounts = cfg.showAccounts !== false;

  return (
    <div className="wrap">
      <style>{CSS}</style>
      <div className="app">
        <div className="top">
          <div className="brand">
            <div className="logo"><img src="icon-192.png" alt="" /></div>
            <div>
              <div className="bname">Sunshine Homes</div>
              <div className="bsub">{T("Apartment Community App")}</div>
            </div>
            {inApp && myFlats.length === 1 && <button className="flatchip" onClick={() => go("profile")}>🏠 {myFlat}</button>}
            {inApp && myFlats.length > 1 && <select className="flatchip" aria-label={T("My flats")} value={myFlat} onChange={(e) => pickFlat(e.target.value)}>{myFlats.map((f) => <option key={f} value={f} style={{ color: "#16242E" }}>{f}</option>)}</select>}
            {inAdmin && <span className="flatchip" style={{ cursor: "default" }}>🛡️ Committee</span>}
          </div>
          {!isAdmin && (!inApp || tab === "home") && (
            <div className="prefs">
              <div role="group" aria-label="Language / భాష">
                <button className={lang === "en" ? "on" : ""} aria-pressed={lang === "en"} lang="en" onClick={() => setLang("en")}>English</button>
                <button className={lang === "te" ? "on" : ""} aria-pressed={lang === "te"} lang="te" onClick={() => setLang("te")}>తెలుగు</button>
              </div>
              <div role="group" aria-label={T("Text size")}>
                {[[1, 14], [1.15, 17], [1.3, 21]].map(([v, px]) => <button key={v} className={size === v ? "on" : ""} aria-pressed={size === v} style={{ fontSize: px }} onClick={() => setSize(v)}>{lang === "te" ? "అ" : "A"}</button>)}
              </div>
            </div>
          )}
        </div>
        {!online && <div className="offline" role="status">📶 {T("No internet. You can look, but nothing can be saved now.")}</div>}

        <div className={"content" + (size > 1 && !inAdmin ? " big-text" : "")} style={size > 1 && !inAdmin ? { zoom: size } : undefined}>
          {(!loaded || (user && !ready && !loadErr)) && <div className="empty">{T("Loading your community…")}</div>}

          {loaded && loadErr && !ready && (
            <div className="card fade" style={{ marginTop: 20, textAlign: "center" }}>
              <div style={{ fontSize: 34 }}>📶</div>
              <h3 style={{ margin: "8px 0 4px" }}>{T("Can't reach Sunshine Homes")}</h3>
              <p className="note" style={{ marginTop: 0 }}>{T("Check your internet connection and try again.")}</p>
              <button className="btn" style={{ marginTop: 12 }} onClick={() => location.reload()}>{T("Try again")}</button>
            </div>
          )}
          {loaded && !user && !loadErr && <Auth onDone={signIn} onAdmin={signInAdmin} />}
          {loaded && !user && !installed && <button className="btn ghost" style={{ marginTop: 12 }} onClick={install}>📲 {T("Install app on this phone")}</button>}

          {inAdmin && (
            <AdminPanel cfg={cfg} saveCfg={saveCfg} payments={payments} markPaid={markPaid} decide={decide}
              notices={notices} saveNotices={saveNotices} tickets={tickets} setTicketStatus={setTicketStatus}
              users={users} members={members} oldUsers={oldUsers} flash={flash} signOut={signOut} backupData={backupData}
              ledger={ledger} saveLedger={saveLedger} sheetSync={sheetSync} owners={owners} saveOwners={saveOwners} />
          )}

          {inApp && tab === "home" && (
            <Home user={user} flat={myFlat} cfg={cfg} payments={payments} notices={notices} tickets={tickets} pay={goPay} draft={myDraft} dropDraft={() => setDraft(null)}
              visitors={visitors} go={go} showAccounts={showAccounts} installed={installed} install={install} />
          )}
          {inApp && tab === "profile" && <Profile user={user} logout={signOut} myFlats={myFlats} flash={flash} />}
          {inApp && tab === "dues" && (
            <Dues key={myFlat} flat={myFlat} user={user} cfg={cfg} payments={payments} submitPayment={submitPayment} flash={flash}
              paying={paying} setPaying={(v) => { setPaying(v); window.scrollTo(0, 0); }} draft={myDraft} setDraft={setDraft} />
          )}
          {inApp && tab === "notices" && <Notices notices={notices} />}
          {inApp && tab === "help" && (
            <Helpdesk flat={myFlat} user={user} tickets={tickets} save={(row) => addRow("tickets", row)} flash={flash} />
          )}
          {inApp && tab === "visitors" && (
            <Visitors flat={myFlat} visitors={visitors} save={(row) => addRow("visitors", row)} arrived={(id) => commit([{ op: "update", path: "visitors/" + id, data: { status: "arrived" } }])} flash={flash} />
          )}
          {inApp && tab === "amenities" && (
            <Amenities flat={myFlat} bookings={bookings} save={(b) => { const d = bookingDoc(b); return commit([{ op: "create", path: "bookings/" + d.id, data: { ...d.data, uid: user.uid } }], "That time is already booked"); }}
              cancel={(id) => commit([{ op: "delete", path: "bookings/" + id }])} flash={flash} facilities={cfg.facilities || []} />
          )}
          {inApp && tab === "directory" && <Directory contacts={cfg.contacts || DEFAULT_CONTACTS} />}
          {inApp && tab === "accounts" && showAccounts && <SocietyAccounts summary={summary || { months: {}, sinceOpening: 0 }} ledger={ledger} cfg={cfg} />}
        </div>

        {inApp && (
          <div className="nav">
            {[["home", "🏠", "Home"], ["dues", "💳", "Dues"], ["notices", "📢", "Notices"],
              ["help", "🛠️", "Helpdesk", myOpenTix], ["profile", "👤", "Profile"]].map(([id, ic, lb, bd]) => (
              <button key={id} className={"navb" + (tab === id ? " on" : "")} onClick={() => go(id)}>
                {bd > 0 && <span className="nbadge">{bd}</span>}
                <span className="ni">{ic}</span><span className="nl">{T(lb)}</span>
              </button>
            ))}
          </div>
        )}

        {installHelp && <InstallHelp onClose={() => setInstallHelp(false)} />}
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>
    </div>
  );
}

/* ---------------------- AUTH (MOBILE + PASSWORD) ------------------- */
function Auth({ onDone, onAdmin }) {
  const [who, setWho] = useState("resident"); // resident | admin
  const [phone, setPhone] = useState("");
  const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const validPhone = /^[6-9]\d{9}$/.test(phone);

  const login = async () => {
    if (who === "resident" && !validPhone) return setErr(T("Enter a valid 10-digit mobile number."));
    if (!pw) return setErr(T("Enter the password."));
    setBusy(true); setErr("");
    const r = who === "admin" ? await committeeLogin(pw) : await residentLogin(phone, pw);
    if (r.error) { setBusy(false); return setErr(T(r.error)); }
    if (who === "admin") onAdmin(); else onDone(r.member);
  };
  const switchWho = (w) => { setWho(w); setErr(""); setPw(""); setShowPw(false); };

  const head = who === "admin"
    ? ["🛡️", "Committee login", "For the management committee only — enter the committee password."]
    : ["🔐", "Login", "Enter your mobile number and your own password."];

  return (
    <div className="fade">
      <div className="auth-hero">
        <div className="auth-ic">{head[0]}</div>
        <div className="greet">{T(head[1])}<small>{T(head[2])}</small></div>
      </div>

        <div className="tabs" role="tablist" style={{ marginBottom: 12 }}>
          <button type="button" role="tab" aria-selected={who === "resident"} className={"tab" + (who === "resident" ? " on" : "")} style={{ flex: 1 }} onClick={() => switchWho("resident")}>🏠 {T("Resident")}</button>
          <button type="button" role="tab" aria-selected={who === "admin"} className={"tab" + (who === "admin" ? " on" : "")} style={{ flex: 1 }} onClick={() => switchWho("admin")}>🛡️ {T("Committee")}</button>
        </div>

        <form className="card" onSubmit={(e) => { e.preventDefault(); if (!busy) login(); }}>
          {who === "resident" && (<>
          <label className="label" htmlFor="sh-mobile">{T("Mobile number")}</label>
          <div className="phone-row">
            <span className="cc">+91</span>
            <input id="sh-mobile" className="input" type="tel" inputMode="numeric" autoComplete="username"
              value={phone} placeholder="98765 43210" name="mobile"
              onChange={(e) => { setErr(""); setPhone(typedPhone(e.target.value)); }} />
          </div>
          </>)}
          {who === "admin" && <input type="hidden" name="username" autoComplete="username" value="committee" readOnly />}
          <label className="label" htmlFor="sh-pw" style={{ marginTop: who === "resident" ? 13 : 0 }}>{T(who === "admin" ? "Committee password" : "Password")}</label>
          <div className="pw-row">
            <input id="sh-pw" className="input" type={showPw ? "text" : "password"} autoComplete="current-password" name="password" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              value={pw} placeholder={T(who === "admin" ? "Committee password" : "Your password")}
              onChange={(e) => { setErr(""); setPw(e.target.value); }} />
            <button type="button" className="linkbtn" onClick={() => setShowPw((v) => !v)}>{T(showPw ? "Hide" : "Show")}</button>
          </div>
          {err && <div className="err" role="alert">{err}</div>}
          <button type="submit" className="btn" style={{ marginTop: 15 }} disabled={busy || (who === "resident" && !validPhone) || !pw}>
            {T(busy ? "Checking…" : who === "admin" ? "Login as committee" : "Login")}
          </button>
          {who === "resident" && <>
            <p className="note">{T("First time? The committee sends your password to you on WhatsApp.")}</p>
            <p className="note">{T("Forgot your password? Ask the committee for a new one.")}</p>
          </>}
          {MODE === "demo" && <div className="demo-note"><b>Demo:</b> any password with 4 or more characters works. Nothing is sent anywhere.</div>}
        </form>

      <div className="secure">🔒 {T("Your number is used only for login and society communication.")}</div>
    </div>
  );
}

/* ------------------------- INSTALL STEPS -------------------------- */
function InstallHelp({ onClose }) {
  const ua = navigator.userAgent || "";
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const inApp = /WhatsApp|FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|; wv\)/i.test(ua);
  let title, steps;
  if (inApp && ios) {
    title = "Open in Safari first";
    steps = ["Tap the ••• or Share button in this window", "Choose “Open in Safari”", "In Safari tap Share ⬆ → “Add to Home Screen” → Add"];
  } else if (inApp) {
    title = "Open in Chrome first";
    steps = ["Tap ⋮ (top right) in this window", "Choose “Open in Chrome” (or “Open in browser”)", "In Chrome tap “Install app on this phone”"];
  } else if (ios) {
    title = "Add to your iPhone home screen";
    steps = ["Tap the Share button ⬆ (bottom of Safari, or top right in Chrome)", "Scroll down and tap “Add to Home Screen”", "Tap “Add” — the Sunshine Homes icon appears on your home screen"];
  } else {
    title = "Add to your home screen";
    steps = ["Tap ⋮ (top right of Chrome)", "Tap “Install app” or “Add to Home screen”", "Tap “Install” — the Sunshine Homes icon appears on your home screen"];
  }
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet fade" role="dialog" aria-label={T(title)} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <img src="icon-192.png" alt="" width="52" height="52" style={{ borderRadius: 14 }} />
          <div><div className="lc-title" style={{ fontSize: 17 }}>{T(title)}</div><div className="mini">{T("Opens like an app — no app store needed.")}</div></div>
        </div>
        <ol className="isteps">{steps.map((s, i) => <li key={i}><span>{i + 1}</span>{T(s)}</li>)}</ol>
        {inApp && <button className="btn ghost sm" style={{ width: "100%", marginBottom: 9 }} onClick={() => copyText(APP_LINK)}>{T("Copy app link")}</button>}
        <button className="btn" onClick={onClose}>{T("OK, got it")}</button>
      </div>
    </div>
  );
}

/* ------------------------ HOW TO USE + SAFETY ---------------------- */
function Guide() {
  return (<>
    <div className="card">
      <p className="label">{T("How to use")}</p>
      <ol className="isteps" style={{ margin: "4px 0 0" }}>
        {["Pay maintenance: tap Pay now, choose the months, pay in your UPI app, then enter the 12-digit reference number.",
          "Get a receipt: when the committee approves, open My Dues and tap Receipt.",
          "Report a problem: open Helpdesk and tap Raise a complaint.",
          "Change language or text size at the top of the Home page."].map((s, i) => <li key={i}><span>{i + 1}</span>{T(s)}</li>)}
      </ol>
    </div>
    <div className="card">
      <p className="label">🔒 {T("Stay safe")}</p>
      {["Don't share your password with anyone.", "The committee never asks for your UPI PIN or OTP.", "Log out if this is someone else's phone."].map((s) => <p key={s} className="lc-body">• {T(s)}</p>)}
    </div>
  </>);
}

/* ----------------------------- PROFILE ---------------------------- */
function Profile({ user, logout, myFlats, flash }) {
  return (
    <div className="fade">
      <div className="greet">{T("My Profile")}</div>
      <div className="card" style={{ marginTop: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 13, marginBottom: 8 }}>
          <div className="avatar">{initials(user.name)}</div>
          <div><div className="lc-title" style={{ fontSize: 17 }}>{user.name}</div>
            <div className="lc-meta">{T(user.role)} · {T("Flat")} {user.flat}</div></div>
        </div>
        <div className="kv"><span>{T("Mobile")}</span><span>{fmtPhone(user.phone)}</span></div>
        <div className="kv"><span>{T(myFlats.length > 1 ? "My flats" : "Flat")}</span><span>{myFlats.join(", ")}</span></div>
        <div className="kv"><span>{T("Member since")}</span><span>{fmtDay(ymd(user.createdAt))}</span></div>
      </div>
      <ChangePassword min={8} flash={flash} />
      <div style={{ height: 13 }} />
      <Guide />
      <p className="note" style={{ margin: "11px 4px 0" }}>{T("Changed your number or flat? Tell the committee. They will give you a new login.")}</p>
      <button className="btn ghost" style={{ marginTop: 14, color: "var(--red)" }} onClick={logout}>{T("Log out")}</button>
    </div>
  );
}

/* ------------------------------ HOME ------------------------------ */
function Home({ user, flat, cfg, payments, notices, tickets, visitors, go, pay, draft, dropDraft, showAccounts, installed, install }) {
  const owed = owedBy(payments, flat, cfg);
  const arrears = arrearsOf(payments, flat, cfg);
  const checking = payments.filter((p) => p.flat === flat && p.status === "pending").reduce((s, p) => s + (+p.amount || 0), 0);
  const rejected = DUE_MONTHS.some((k) => statusOf(payments, flat, k) === "rejected");
  const canPay = payableMonths(payments, flat).length > 0;
  const myTix = tickets.filter((x) => x.flat === flat && x.status !== "resolved").length;
  const myVis = visitors.filter((v) => v.flat === flat && v.status === "expected").length;
  const latest = [...notices].sort((a, b) => b.at - a.at)[0];

  const tiles = [
    ["dues", "💳", "My Dues", "var(--teal-bg)", owed > 0 ? "!" : 0],
    ["notices", "📢", "Notices", "var(--amber-bg)", 0],
    ["help", "🛠️", "Helpdesk", "var(--blue-bg)", myTix],
    ["visitors", "🚪", "Visitors", "var(--red-bg)", myVis],
    ...((cfg.facilities || []).length ? [["amenities", "📅", "Book", "var(--green-bg)", 0]] : []),
    ["directory", "📇", "Contacts", "var(--teal-bg)", 0],
    ...(showAccounts ? [["accounts", "📒", "Accounts", "var(--amber-bg)", 0]] : []),
    ["profile", "📖", "How to use", "#EEF2F4", 0],
  ];

  return (
    <div className="fade">
      <div className="greet">{T("Hello, {name}", { name: user.name.split(" ")[0] })} 👋<small>{T("Flat {flat} · Sunshine Homes", { flat })}</small></div>

      {draft && (
        <div className="card warn" style={{ marginTop: 12 }}>
          <div className="lc-title">{T("Did you pay {amt}?", { amt: inr(draft.amount) })}</div>
          <div className="lc-body">{T("Enter the 12-digit UPI reference number to finish. Without it the committee can't record your payment.")}</div>
          <div className="row" style={{ marginTop: 11 }}>
            <button className="btn ghost sm" style={{ flex: 1 }} onClick={dropDraft}>{T("I didn't pay")}</button>
            <button className="btn sm" style={{ flex: 1 }} onClick={pay}>{T("Enter number")}</button>
          </div>
        </div>
      )}
      {rejected && !draft && (
        <button className="card warn cardbtn" style={{ marginTop: 12 }} onClick={() => go("dues")}>
          <div className="lc-title">{T("A payment was not accepted")}</div>
          <div className="lc-body">{T("See the reason in My Dues.")}</div>
        </button>
      )}

      <div className="card dues-hero" style={{ marginTop: 12 }}>
        <div className="lab">{T("Maintenance to pay")}</div>
        <div className="big">{inr(owed)}</div>
        {arrears > 0 && <div className="sub">{T("Includes {amt} from before {year}", { amt: inr(arrears), year: YEAR })}</div>}
        {checking > 0 && <div className="sub">{T("{amt} sent — the committee is checking", { amt: inr(checking) })}</div>}
        {owed === 0 && <div className="sub">{T("You're all paid up ✓")}</div>}
        {canPay && !draft && <button className="btn coral" style={{ marginTop: 13 }} onClick={pay}>{T("Pay now")}</button>}
      </div>

      <div className="sec-h">{T("Quick access")}</div>
      <div className="tiles">
        {tiles.map(([id, ic, lb, bg, bd]) => (
          <button key={id} className="tile" onClick={() => go(id)}>
            {bd ? <span className="badge">{bd}</span> : null}
            <span className="ic" style={{ background: bg }}>{ic}</span>
            <span className="tl">{T(lb)}</span>
          </button>
        ))}
      </div>

      {latest && (
        <>
          <div className="sec-h">{T("Latest notice")}</div>
          <button className="card cardbtn" onClick={() => go("notices")}>
            <div className="lc-top"><div className="lc-title">{latest.title}</div><span className="pill p-blue">{T(latest.cat)}</span></div>
            <div className="lc-meta">{fmtDate(latest.at)}</div>
            <div className="lc-body">{latest.body.length > 110 ? latest.body.slice(0, 110) + "…" : latest.body}</div>
          </button>
        </>
      )}
      {!installed && <button className="btn ghost" style={{ marginTop: 14 }} onClick={install}>📲 {T("Install app on this phone")}</button>}
    </div>
  );
}

/* ------------------------------ DUES ------------------------------ */
function Dues({ flat, user, cfg, payments, submitPayment, flash, paying, setPaying, draft, setDraft }) {
  const [year, setYear] = useState(YEAR);
  const [receipt, setReceipt] = useState(null);
  if (paying) return <PayForm key={flat} flat={flat} user={user} cfg={cfg} payments={payments} submitPayment={submitPayment} flash={flash} draft={draft} setDraft={setDraft} done={() => setPaying(false)} />;

  const groups = groupPayments(payments.filter((p) => p.flat === flat)).sort((a, b) => b.at - a.at);
  const paidMonths = MONTHS.filter((_, i) => statusOf(payments, flat, monthKey(i, year)) === "approved").length;
  const owed = owedBy(payments, flat, cfg);
  const arrears = arrearsOf(payments, flat, cfg);
  const canPay = payableMonths(payments, flat).length > 0;

  return (
    <div className="fade">
      <div className="greet">{T("My Dues")}<small>{T("Flat {flat} · {amt} a month", { flat, amt: inr(cfg.monthlyAmount) })}</small></div>
      <div className="card dues-hero" style={{ marginTop: 12 }}>
        <div className="lab">{T("To pay")}</div>
        <div className="big" style={{ color: owed ? "#FF8A7E" : "#7DE0C8" }}>{inr(owed)}</div>
        {arrears > 0 && <div className="sub">{T("{a} from before {year} + {b} for {year}", { a: inr(arrears), b: inr(owed - arrears), year: YEAR })}</div>}
        <div className="sub">{T("{n} of 12 months paid in {year}", { n: paidMonths, year })}</div>
        <button className={"btn " + (canPay ? "coral" : "")} style={{ marginTop: 14 }} onClick={() => setPaying(true)}>{T(canPay ? "Pay maintenance" : "Pay in advance")}</button>
      </div>

      <div className="card">
        <p className="label">{T("Month by month · {year}", { year })}</p>
        <YearPick year={year} setYear={setYear} />
        <div className="monthgrid">
          {MONTHS.map((m, i) => {
            const s = statusOf(payments, flat, monthKey(i, year));
            const cls = s === "approved" ? "ok" : s === "pending" ? "pend" : s === "rejected" ? "rej" : isDue(i, year) ? "due" : "";
            const lbl = s === "approved" ? "PAID" : s === "pending" ? "CHECKING" : s === "rejected" ? "REJECTED" : isDue(i, year) ? "DUE" : "—";
            return <div key={m} className={"mchip " + cls} style={{ cursor: "default" }}>{T(m)}<small>{T(lbl)}</small></div>;
          })}
        </div>
      </div>

      <div className="card">
        <p className="label">{T("Payments")}</p>
        {groups.length === 0 && <div className="empty">{T("No payments yet.")}</div>}
        {groups.map((g) => (
          <div key={g.key} className="row-it" style={{ alignItems: "flex-start" }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{inr(g.amount)} · {monthList(g.items)}</div>
              <div className="mini">{g.items[0].payer === "Committee entry" ? T("Entered by the committee") : T("Ref") + " " + (g.items[0].ref || "—")} · {fmtDate(g.at)}</div>
              {g.status === "rejected" && g.reason && <div className="mini" style={{ color: "var(--red)", fontWeight: 700 }}>{T("Reason")}: {T(g.reason)}</div>}
              {g.status === "approved" && <button className="linkbtn" style={{ marginTop: 6, padding: "4px 0" }} onClick={() => setReceipt(g)}>🧾 {T("Receipt")}</button>}
            </div>
            <Pill s={g.status} />
          </div>
        ))}
      </div>
      {receipt && <Receipt g={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}

/* ----------------------------- RECEIPT ---------------------------- */
function Receipt({ g, onClose }) {
  const p = g.items[0];
  const nos = g.items.map(receiptNo);
  const inOrder = nos.every((x, i) => !i || +x.slice(5) === +nos[i - 1].slice(5) + 1);
  const no = nos.length > 2 && inOrder ? nos[0] + " – " + nos[nos.length - 1] : nos.join(", ");
  const rows = [["Receipt no.", no], ["Flat", p.flat], ["For", monthList(g.items)], ["Amount", inr(g.amount)], ["Paid by", p.payer === "Committee entry" ? T("Entered by the committee") : p.payer], ["Ref", p.ref || "—"], ["Approved on", fmtDay(ymd(g.decidedAt || g.at))]];
  const text = "Sunshine Homes Apartment\n" + T("Maintenance receipt") + "\n" + rows.map(([k, v]) => T(k) + ": " + v).join("\n");
  // drawn directly on the page body so it always sits above the menu and prints alone
  return createPortal(
    <div className="wrap sheet-bg" onClick={onClose}>
      <div className="sheet receipt" role="dialog" aria-label={T("Maintenance receipt")} onClick={(e) => e.stopPropagation()}>
        <div style={{ textAlign: "center", marginBottom: 8 }}>
          <div className="disp" style={{ fontWeight: 700, fontSize: 18 }}>Sunshine Homes Apartment</div>
          <div className="mini">{T("Maintenance receipt")}</div>
        </div>
        {rows.map(([k, v]) => <div key={k} className="kv"><span>{T(k)}</span><span style={{ textAlign: "right" }}>{v}</span></div>)}
        <div className="noprint">
          <div className="row" style={{ marginTop: 14 }}>
            <a className="btn sm" style={{ flex: 1 }} href={"https://wa.me/?text=" + encodeURIComponent(text)} target="_blank" rel="noopener">{T("Share on WhatsApp")}</a>
            <button className="btn ghost sm" style={{ flex: 1 }} onClick={() => window.print()}>{T("Print / save as PDF")}</button>
          </div>
          <button className="btn ghost" style={{ marginTop: 9 }} onClick={onClose}>{T("Close")}</button>
        </div>
      </div>
    </div>
    , document.body);
}

/* --------------------------- PAY BY UPI --------------------------- */
function PayForm({ flat, user, cfg, payments, submitPayment, flash, done, draft, setDraft }) {
  const [busy, run] = useBusy();
  const due = payableMonths(payments, flat);   // unpaid and not already sent, oldest first
  const coming = MONTHS.map((_, i) => monthKey(i)).filter((k, i) => !isDue(i) && !["approved", "pending"].includes(statusOf(payments, flat, k)));
  const [adv, setAdv] = useState(due.length === 0 || (!!draft && draft.months.some((k) => coming.includes(k))));
  const [sel, setSel] = useState(() => (draft && draft.flat === flat ? draft.months : due));
  const [name, setName] = useState(user?.name || "");
  const [ref, setRef] = useState("");
  const [err, setErr] = useState("");
  const list = adv ? [...due, ...coming] : due;
  const chosen = list.filter((k) => sel.includes(k));
  const amount = chosen.length * cfg.monthlyAmount;
  const digits = ref.replace(/\D/g, "");
  const toggle = (k) => { setErr(""); setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k])); };
  const link = `upi://pay?pa=${encodeURIComponent(cfg.upiId).replace("%40", "@")}&pn=${encodeURIComponent(cfg.upiName || "Sunshine Homes")}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`${flat} maintenance ${chosen.length} month${chosen.length === 1 ? "" : "s"}`)}`;
  const qr = useMemo(() => { try { const q = qrcode(0, "M"); q.addData(link); q.make(); return q.createDataURL(5, 10); } catch (e) { return ""; } }, [link]);
  const started = () => setDraft({ flat, months: chosen, amount, at: Date.now() });   // remembered if the phone reloads the page
  const submit = () => run(async () => {
    setErr("");
    if (!chosen.length) return setErr(T("Choose at least one month"));
    if (!/^\d{12}$/.test(ref.replace(/\s/g, ""))) return setErr(T("The reference number must have exactly 12 digits. Don't use the long ID that starts with T."));
    if (!name.trim()) return setErr(T("Enter the name of the person who paid"));
    const r = await submitPayment({ flat, months: chosen, payer: name.trim(), phone: user?.phone, ref: digits });
    if (r.error) return setErr(T(r.error));
    setDraft(null); flash(T("Sent ✓ The committee will check and approve it.")); done();
  });
  return (
    <div className="fade">
      <button className="back" onClick={done}>‹ {T("Back")}</button>
      <div className="card">
        <div className="steph"><span>1</span>{T("Choose the months")}</div>
        <p className="note" style={{ margin: "0 0 10px" }}>{T(due.length ? "All unpaid months are selected. Tap a month to remove it." : "No unpaid months. You can choose coming months to pay in advance.")}</p>
        <div className="monthgrid three">
          {list.map((k) => <button key={k} type="button" aria-pressed={sel.includes(k)} className={"mchip " + (sel.includes(k) ? "ok" : "")} onClick={() => toggle(k)}>{sel.includes(k) ? "✓ " : ""}{monthName(k)}</button>)}
        </div>
        {!adv && coming.length > 0 && <button className="linkbtn" style={{ marginTop: 12 }} onClick={() => setAdv(true)}>{T("Show coming months (pay in advance)")}</button>}
        <div className="kv" style={{ marginTop: 10 }}><span>{chosen.length === 1 ? T("1 month") : T("{n} months", { n: chosen.length })}</span><span className="disp" style={{ fontSize: 22, color: "var(--ink)" }}>{inr(amount)}</span></div>
      </div>

      <div className="card">
        <div className="steph"><span>2</span>{T("Pay {amt}", { amt: inr(amount) })}</div>
        <div className="input lock" style={{ wordBreak: "break-all" }}>{cfg.upiId}</div>
        {cfg.upiName
          ? <div className="lockrow">✓ <span>{T("Check the name in your UPI app before paying:")} <b>{cfg.upiName}</b></span></div>
          : <div className="lockrow">⚠️ {T("The committee hasn't added the account name yet. Ask them before paying.")}</div>}
        <div className="row" style={{ marginTop: 11 }}>
          <button className="btn ghost sm" style={{ flex: 1 }} onClick={() => { if (chosen.length) started(); copyText(cfg.upiId).then((ok) => flash(ok ? T("UPI ID copied") : cfg.upiId)); }}>{T("Copy UPI ID")}</button>
          {chosen.length > 0
            ? <a className="btn sm" style={{ flex: 1 }} href={link} onClick={started}>{T("Open UPI app")}</a>
            : <button className="btn sm" style={{ flex: 1 }} disabled>{T("Open UPI app")}</button>}
        </div>
        {qr && chosen.length > 0 && <div style={{ textAlign: "center", marginTop: 12 }}>
          <img src={qr} alt="UPI QR code" width="170" height="170" />
          <div className="mini">{T("Or scan this code from another phone")}</div>
        </div>}
        <p className="note">{T("If the UPI app shows an error, copy the UPI ID and pay {amt} from inside PhonePe, Google Pay or Paytm.", { amt: inr(amount) })}</p>
      </div>

      <div className="card">
        <div className="steph"><span>3</span>{T("Enter the reference number")}</div>
        <p className="note" style={{ margin: "0 0 10px" }}>{T("After paying, open the payment in your UPI app and find the 12-digit UTR / UPI reference number.")}</p>
        <label className="label" htmlFor="sh-ref">{T("12-digit number")}</label>
        <input id="sh-ref" className="input" inputMode="numeric" autoComplete="off" value={ref} style={{ fontSize: 19, letterSpacing: ".06em" }}
          onChange={(e) => { setErr(""); setRef(e.target.value); }} placeholder="0000 0000 0000" />
        <div className="mini" style={digits.length === 12 ? { color: "var(--green)", fontWeight: 700 } : undefined}>{T("{n} of 12 digits", { n: digits.length })}{digits.length === 12 ? " ✓" : ""}</div>
        <label className="label" htmlFor="sh-payer" style={{ marginTop: 13 }}>{T("Paid by")}</label>
        <input id="sh-payer" className="input" value={name} onChange={(e) => setName(e.target.value)} />
        {err && <div className="err" role="alert">{err}</div>}
        <button className="btn" style={{ marginTop: 16 }} onClick={submit} disabled={busy || !chosen.length}>{T(busy ? "Please wait…" : "Send to committee")}</button>
        <p className="note">{T("Paid in cash? You don't need this page. Give it to the committee and they will mark it paid.")}</p>
      </div>
    </div>
  );
}

/* ----------------------------- NOTICES ---------------------------- */
function Notices({ notices }) {
  const list = [...notices].sort((a, b) => b.at - a.at);
  return (
    <div className="fade">
      <div className="greet">{T("Notice Board")}<small>{T("Announcements from your management committee.")}</small></div>
      <div style={{ marginTop: 12 }}>
        {list.length === 0 && <div className="empty">{T("No notices yet.")}</div>}
        {list.map((n) => (
          <div key={n.id} className="listcard">
            <div className="lc-top"><div className="lc-title">{n.title}</div><span className="pill p-blue">{T(n.cat)}</span></div>
            <div className="lc-meta">{fmtDate(n.at)}</div>
            <div className="lc-body" style={{ whiteSpace: "pre-wrap" }}>{n.body}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------- HELPDESK ---------------------------- */
function Helpdesk({ flat, user, tickets, save, flash }) {
  const [busy, run] = useBusy();
  const [open, setOpen] = useState(false);
  const [cat, setCat] = useState("Plumbing");
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const mine = tickets.filter((x) => x.flat === flat).sort((a, b) => b.at - a.at);
  const submit = () => run(async () => {
    if (!title.trim()) return flash(T("Write the problem in a few words"));
    const row = { id: uid(), flat, by: user.name, phone: user.phone, cat, title: title.trim().slice(0, 200), desc: desc.trim().slice(0, 2000), status: "open", at: Date.now() };
    if (!(await save(row))) return;
    flash(T("Complaint sent to the committee ✓")); setTitle(""); setDesc(""); setOpen(false);
  });
  return (
    <div className="fade">
      <div className="greet">{T("Helpdesk")}<small>{T("Raise and track complaints for flat {flat}.", { flat })}</small></div>
      {!open && <button className="btn" style={{ marginTop: 12 }} onClick={() => setOpen(true)}>{T("+ Raise a complaint")}</button>}
      {open && (
        <div className="card" style={{ marginTop: 12 }}>
          <label className="label" htmlFor="sh-tcat">{T("Category")}</label>
          <select id="sh-tcat" className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
            {["Plumbing", "Electrical", "Lift", "Housekeeping", "Security", "Parking", "Other"].map((c) => <option key={c} value={c}>{T(c)}</option>)}
          </select>
          <label className="label" htmlFor="sh-ttl" style={{ marginTop: 13 }}>{T("What is the problem?")}</label>
          <input id="sh-ttl" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={T("e.g. Leaking tap in kitchen")} />
          <label className="label" htmlFor="sh-tdesc" style={{ marginTop: 13 }}>{T("Details (optional)")}</label>
          <textarea id="sh-tdesc" className="input" value={desc} onChange={(e) => setDesc(e.target.value)} />
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn ghost sm" style={{ flex: 1 }} onClick={() => setOpen(false)}>{T("Cancel")}</button>
            <button className="btn sm" style={{ flex: 1 }} disabled={busy} onClick={submit}>{T(busy ? "Please wait…" : "Submit")}</button>
          </div>
        </div>
      )}
      <div style={{ marginTop: 13 }}>
        {mine.length === 0 && <div className="empty">{T("No complaints yet.")}</div>}
        {mine.map((x) => (
          <div key={x.id} className="listcard">
            <div className="lc-top"><div className="lc-title">{x.title}</div><Pill s={x.status} /></div>
            <div className="lc-meta">{T(x.cat)} · {fmtDate(x.at)}{x.by ? " · " + T("by {name}", { name: x.by }) : ""}</div>
            {x.desc && <div className="lc-body">{x.desc}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------- VISITORS ---------------------------- */
function Visitors({ flat, visitors, save, arrived, flash }) {
  const [busy, run] = useBusy();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("Guest");
  const mine = visitors.filter((v) => v.flat === flat).sort((a, b) => b.at - a.at);
  const add = () => run(async () => {
    if (!name.trim()) return flash(T("Enter visitor name"));
    const code = code4();
    const row = { id: uid(), flat, name: name.trim().slice(0, 100), purpose, code, status: "expected", at: Date.now() };
    if (!(await save(row))) return;
    flash(T("Gate pass created: {code}", { code })); setName(""); setOpen(false);
  });
  return (
    <div className="fade">
      <div className="greet">{T("Visitors")}<small>{T("Tell the gate who is coming and share the pass code.")}</small></div>
      {!open && <button className="btn" style={{ marginTop: 12 }} onClick={() => setOpen(true)}>{T("+ Add a visitor")}</button>}
      {open && (
        <div className="card" style={{ marginTop: 12 }}>
          <label className="label" htmlFor="sh-vn">{T("Visitor name")}</label>
          <input id="sh-vn" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={T("e.g. Ramesh (Plumber)")} />
          <label className="label" htmlFor="sh-vp" style={{ marginTop: 13 }}>{T("Purpose")}</label>
          <select id="sh-vp" className="input" value={purpose} onChange={(e) => setPurpose(e.target.value)}>
            {["Guest", "Delivery", "Cab", "Service / Repair", "Domestic help", "Other"].map((c) => <option key={c} value={c}>{T(c)}</option>)}
          </select>
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn ghost sm" style={{ flex: 1 }} onClick={() => setOpen(false)}>{T("Cancel")}</button>
            <button className="btn sm" style={{ flex: 1 }} disabled={busy} onClick={add}>{T(busy ? "Please wait…" : "Create pass")}</button>
          </div>
        </div>
      )}
      <div style={{ marginTop: 13 }}>
        {mine.length === 0 && <div className="empty">{T("No visitors yet.")}</div>}
        {mine.map((v) => (
          <div key={v.id} className="listcard">
            <div className="lc-top"><div className="lc-title">{v.name}</div>
              <span className={"pill " + (v.status === "arrived" ? "p-ok" : "p-blue")}>● {T(v.status === "arrived" ? "Arrived" : "Expected")}</span></div>
            <div className="lc-meta">{T(v.purpose)} · {fmtDate(v.at)}</div>
            <div className="passcode">{v.code}</div>
            {v.status !== "arrived" && <button className="btn ghost sm" style={{ width: "100%", marginTop: 10 }} onClick={() => arrived(v.id)}>{T("Mark as arrived")}</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

/* --------------------------- AMENITIES ---------------------------- */
function Amenities({ flat, bookings, save, cancel, flash, facilities }) {
  const [busy, run] = useBusy();
  const today = ymd(Date.now());
  const FACILITIES = facilities.length ? facilities : ["—"];
  const [fac, setFac] = useState(FACILITIES[0]);
  const [date, setDate] = useState(today);
  const [slot, setSlot] = useState(SLOTS[0]);
  const takenIn = (list, f, d, s) => list.some((b) => b.fac === f && b.date === d && b.slot === s);
  const book = () => run(async () => {
    if (!date) return flash(T("Pick a date"));
    if (!(await save({ flat, fac, date, slot, at: Date.now() }))) return;   // the database refuses a slot that is already taken
    flash(T("{fac} booked ✓", { fac: T(fac) }));
  });
  const mine = bookings.filter((b) => b.flat === flat).sort((a, b) => (a.date < b.date ? 1 : -1));
  const drop = async (id) => { if (await cancel(id)) flash(T("Booking cancelled")); };
  return (
    <div className="fade">
      <div className="greet">{T("Book")}<small>{T("Book common areas for your flat.")}</small></div>
      <div className="card" style={{ marginTop: 12 }}>
        <label className="label" htmlFor="sh-bf">{T("Place")}</label>
        <select id="sh-bf" className="input" value={fac} onChange={(e) => setFac(e.target.value)}>{FACILITIES.map((f) => <option key={f} value={f}>{T(f)}</option>)}</select>
        <label className="label" htmlFor="sh-bd" style={{ marginTop: 13 }}>{T("Date")}</label>
        <input id="sh-bd" className="input" type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} />
        <p className="label" style={{ marginTop: 13 }}>{T("Time")}</p>
        <div className="row" style={{ flexWrap: "wrap" }}>
          {SLOTS.map((s) => (
            <button key={s} aria-pressed={slot === s} className={"btn sm " + (slot === s ? "" : "ghost")} style={{ flex: "1 1 30%" }}
              disabled={takenIn(bookings, fac, date, s)} onClick={() => setSlot(s)}>{slotName(s)}</button>
          ))}
        </div>
        <button className="btn" style={{ marginTop: 14 }} disabled={busy || takenIn(bookings, fac, date, slot)} onClick={book}>{busy ? T("Please wait…") : takenIn(bookings, fac, date, slot) ? T("That time is already booked") : T("Book {fac}", { fac: T(fac) })}</button>
      </div>
      <div className="card">
        <p className="label">{T("My bookings")}</p>
        {mine.length === 0 && <div className="empty">{T("No bookings yet.")}</div>}
        {mine.map((b) => (
          <div key={b.id} className="row-it">
            <div><div style={{ fontWeight: 700, fontSize: 14 }}>{T(b.fac)}</div>
              <div className="mini">{fmtDay(b.date)} · {slotName(b.slot)}</div></div>
            {b.date >= today && <button className="btn ghost sm" style={{ color: "var(--red)" }} onClick={() => drop(b.id)}>{T("Cancel")}</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------- DIRECTORY --------------------------- */
function Directory({ contacts }) {
  const list = contacts.filter((c) => c.name);
  return (
    <div className="fade">
      <div className="greet">{T("Contacts")}<small>{T("Committee, security and emergency numbers. Tap to call.")}</small></div>
      <div style={{ marginTop: 12 }}>
        {list.map((c) => (
          <div key={c.name} className="listcard">
            <div className="lc-top"><div className="lc-title">{c.name}</div>
              {c.phone ? <a className="btn sm" href={"tel:" + c.phone.replace(/\s/g, "")}>📞 {c.phone}</a> : <span className="pill p-no">{T("Not added yet")}</span>}</div>
            {c.detail && <div className="lc-meta">{c.detail}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------ SOCIETY ACCOUNTS ------------------------ */
// What residents see: money in, money out and the balance — no personal details.
function SocietyAccounts({ summary, ledger, cfg }) {
  const [year, setYear] = useState(YEAR);
  const years = [...new Set([YEAR, ...ledger.map((e) => +e.date.slice(0, 4)), ...Object.keys(summary.months).map((k) => +k.slice(0, 4))])].filter(Boolean).sort((a, b) => b - a);
  const tot = accountTotals(summary, ledger, cfg, year);
  const rows = MONTHS.map((m, i) => {
    const k = `${year}-${pad2(i + 1)}`;
    const maint = summary.months[k] || 0;
    const inc = ledger.filter((e) => e.kind === "income" && e.date.slice(0, 7) === k).reduce((s, e) => s + (+e.amount || 0), 0);
    const out = ledger.filter((e) => e.kind === "expense" && e.date.slice(0, 7) === k).reduce((s, e) => s + (+e.amount || 0), 0);
    return { m, maint, inc, out };
  });
  const byCat = {};
  ledger.filter((e) => e.kind === "expense" && e.date.slice(0, 4) === String(year)).forEach((e) => { byCat[e.cat] = (byCat[e.cat] || 0) + (+e.amount || 0); });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const maxC = Math.max(1, ...cats.map((c) => c[1]));
  const recent = ledger.filter((e) => e.kind === "expense").sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at)).slice(0, 15);
  return (
    <div className="fade">
      <div className="greet">{T("Society Accounts")}<small>{T("All money received and spent, as recorded by the committee.")}</small></div>
      {years.length > 1 && <select className="input" aria-label="Year" style={{ marginTop: 12 }} value={year} onChange={(e) => setYear(+e.target.value)}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>}
      <div className="card dues-hero" style={{ marginTop: 12 }}>
        <div className="lab">{T("Balance in hand")}</div>
        <div className="big" style={{ color: tot.balance < 0 ? "#FF8A7E" : "#7DE0C8" }}>{tot.balance < 0 ? "−" : ""}{inr(Math.abs(tot.balance))}</div>
        <div className="sub">{cfg.openingDate ? T("Since {date} (opening {amt})", { date: fmtDay(cfg.openingDate), amt: inr(cfg.openingBalance) }) : T("All recorded entries")}</div>
      </div>
      <div className="stat">
        <div className="statbox"><div className="n">{inr(tot.maint)}</div><div className="l">{T("Maintenance {year}", { year })}</div></div>
        <div className="statbox"><div className="n">{inr(tot.income)}</div><div className="l">{T("Other income {year}", { year })}</div></div>
        <div className="statbox"><div className="n">{inr(tot.spent)}</div><div className="l">{T("Expenses {year}", { year })}</div></div>
        <div className="statbox"><div className="n" style={{ color: tot.maint + tot.income - tot.spent < 0 ? "var(--red)" : undefined }}>{inr(tot.maint + tot.income - tot.spent)}</div><div className="l">{T("Surplus {year}", { year })}</div></div>
      </div>
      <div className="card" style={{ marginTop: 13 }}>
        <p className="label">{T("Month by month · {year}", { year })}</p>
        <div className="matrix-wrap">
          <table className="mx ledger-t">
            <thead><tr><th className="fc">{T("Month")}</th><th>{T("In")}</th><th>{T("Out")}</th><th>{T("Net")}</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.m}><td className="fc">{T(r.m)}</td><td>{inr(r.maint + r.inc)}</td><td>{inr(r.out)}</td>
                <td style={{ color: r.maint + r.inc - r.out < 0 ? "var(--red)" : "var(--green)", fontWeight: 700 }}>{inr(r.maint + r.inc - r.out)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <p className="label">{T("Where the money went · {year}", { year })}</p>
        {cats.length === 0 && <div className="empty">{T("No expenses recorded yet.")}</div>}
        {cats.map(([c, v]) => (
          <div className="bar-row" key={c}><span className="lab" style={{ width: 120 }}>{T(c)}</span>
            <span className="bar-track"><span className="bar-fill" style={{ width: (v / maxC) * 100 + "%", background: "var(--coral)" }} /></span>
            <span className="val">{inr(v)}</span></div>
        ))}
      </div>
      <div className="card">
        <p className="label">{T("Latest expenses")}</p>
        {recent.length === 0 && <div className="empty">{T("No expenses recorded yet.")}</div>}
        {recent.map((e) => (
          <div key={e.id} className="row-it">
            <div><div style={{ fontWeight: 700, fontSize: 13.5 }}>{T(e.cat)}</div>
              <div className="mini">{fmtDay(e.date)} · {e.voucher}{e.desc ? " · " + e.desc : ""}</div></div>
            <span style={{ fontWeight: 700, fontFamily: "Sora", whiteSpace: "nowrap" }}>{inr(e.amount)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------ ADMIN ----------------------------- */
function AdminPanel({ cfg, saveCfg, payments, markPaid, decide, notices, saveNotices, tickets, setTicketStatus, users, members, oldUsers, flash, signOut, backupData,
  ledger, saveLedger, sheetSync, owners, saveOwners }) {
  const [tab, setTab] = useState("overview");
  const [importRows, setImportRows] = useState(() => readOwnersImport());
  const approved = payments.filter((p) => p.status === "approved");
  const pending = payments.filter((p) => p.status === "pending").sort((a, b) => a.submittedAt - b.submittedAt);
  const openTix = tickets.filter((t) => t.status !== "resolved");
  const waitingGroups = groupPayments(pending).length;
  const collected = approved.filter((p) => p.month.slice(0, 4) === String(YEAR)).reduce((s, p) => s + p.amount, 0);
  const arrears = ALL_FLATS.reduce((s, f) => s + arrearsOf(payments, f, cfg), 0);
  const arrearFlats = ALL_FLATS.filter((f) => arrearsOf(payments, f, cfg) > 0).length;
  const expectedSoFar = ALL_FLATS.length * (NOW_MONTH + 1) * cfg.monthlyAmount;
  const rate = expectedSoFar ? Math.round((collected / expectedSoFar) * 100) : 0;
  const residents = Object.values(users);
  const flatsReg = new Set(residents.map((u) => u.flat)).size;
  const acc = accountTotals(maintSummary(payments, cfg), ledger, cfg, YEAR);
  const thisMonth = ymd(Date.now()).slice(0, 7);
  const spentMonth = ledger.filter((e) => e.kind === "expense" && e.date.slice(0, 7) === thisMonth).reduce((s, e) => s + (+e.amount || 0), 0);

  return (
    <div className="fade">
      <div className="greet" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span>Committee · Admin</span>
        <button className="btn ghost sm" onClick={signOut}>Log out</button>
      </div>
      <div className="tabs" style={{ marginTop: 12 }}>
        {[["overview", "Overview"], ["approvals", `Payments${waitingGroups ? " (" + waitingGroups + ")" : ""}`], ["expenses", "Expenses"], ["markpaid", "Mark Paid"],
          ["logins", `Logins (${members.length})`], ["owners", "Flats & Owners"], ["accounts", "Dues Grid"], ["reports", "Reports"],
          ["help", `Helpdesk${openTix.length ? " (" + openTix.length + ")" : ""}`], ["notice", "Notices"], ["settings", "Settings"]].map(([id, lbl]) => (
          <button key={id} className={"tab" + (tab === id ? " on" : "")} onClick={() => setTab(id)}>{lbl}</button>
        ))}
      </div>

      {importRows && (
        <div className="card" style={{ borderColor: "#9FDDD4", background: "var(--teal-bg)" }}>
          <p className="label">Import owner details · {importRows.length} flats</p>
          <div style={{ maxHeight: 230, overflowY: "auto" }}>
            {importRows.map((r) => <div key={r.flat} className="kv" style={{ padding: "6px 0", fontSize: 13 }}><span>{r.flat}</span><span>{r.name} · {r.phone ? fmtPhone(r.phone) : "—"}</span></div>)}
          </div>
          <div className="row" style={{ marginTop: 11 }}>
            <button className="btn ghost sm" style={{ flex: 1 }} onClick={() => { clearOwnersImport(); setImportRows(null); }}>Cancel</button>
            <button className="btn sm" style={{ flex: 1 }} onClick={async () => {
              if (!(await saveOwners((cur) => { const next = { ...cur }; importRows.forEach((r) => { next[r.flat] = { name: r.name, phone: r.phone }; }); return next; }))) return;
              clearOwnersImport(); setImportRows(null); setTab("owners"); flash(`Owner details saved for ${importRows.length} flats`);
            }}>Save to app</button>
          </div>
          <p className="note">Saved only in the society's private database (and the Google Sheet) — not on the public website.</p>
        </div>
      )}

      {tab === "overview" && (
        <>
          {!cfg.movedAt && <MoveCard saveCfg={saveCfg} flash={flash} />}
          <Checklist cfg={cfg} owners={owners} users={users} notices={notices} sheetSync={sheetSync} go={setTab} />
          <div className="stat">
            <div className="statbox"><div className="n">{inr(collected)}</div><div className="l">Collected {YEAR}</div></div>
            <div className="statbox"><div className="n">{waitingGroups}</div><div className="l">Pending approval</div></div>
            <div className="statbox"><div className="n">{rate}%</div><div className="l">Collection rate {YEAR}</div></div>
            <div className="statbox"><div className="n">{openTix.length}</div><div className="l">Open complaints</div></div>
            <div className="statbox"><div className="n" style={{ color: acc.balance < 0 ? "var(--red)" : "var(--teal-d)" }}>{acc.balance < 0 ? "−" : ""}{inr(Math.abs(acc.balance))}</div><div className="l">Balance in hand</div></div>
            <div className="statbox"><div className="n">{inr(spentMonth)}</div><div className="l">Spent this month</div></div>
          </div>
          {arrears > 0 && (
            <div className="card" style={{ marginTop: 13 }} onClick={() => setTab("reports")}>
              <div className="lc-title">{inr(arrears)} still due from before {YEAR}</div>
              <div className="lc-meta">{arrearFlats} flat{arrearFlats > 1 ? "s" : ""} · tap to see who owes what.</div>
            </div>
          )}
          <SheetCard sheetSync={sheetSync} flash={flash} compact />
          <div className="card" style={{ marginTop: 13 }}>
            <p className="label">Summary</p>
            <p className="note" style={{ marginTop: 0 }}>{ALL_FLATS.length} flats · {residents.length} login(s) across {flatsReg} flat(s) · maintenance {inr(cfg.monthlyAmount)}/mo · expected so far in {YEAR} {inr(expectedSoFar)}. {pending.length ? `${waitingGroups} payment(s) await approval.` : "No payments awaiting approval."}</p>
          </div>
        </>
      )}

      {tab === "approvals" && <Approvals payments={payments} decide={decide} flash={flash} />}

      {tab === "markpaid" && <MarkPaid cfg={cfg} payments={payments} markPaid={markPaid} flash={flash} owners={owners} />}
      {tab === "expenses" && <Expenses ledger={ledger} save={saveLedger} flash={flash} />}
      {tab === "owners" && <Owners owners={owners} save={saveOwners} users={users} payments={payments} cfg={cfg} flash={flash} />}
      {tab === "logins" && <Logins members={members} owners={owners} oldUsers={oldUsers} flash={flash} moved={!!cfg.movedAt} />}
      {tab === "accounts" && <Accounts payments={payments} />}
      {tab === "reports" && <Reports payments={payments} cfg={cfg} ledger={ledger} owners={owners} />}
      {tab === "help" && <AdminHelp tickets={tickets} setTicketStatus={setTicketStatus} flash={flash} />}
      {tab === "notice" && <AdminNotices notices={notices} save={saveNotices} flash={flash} />}
      {tab === "settings" && <Settings cfg={cfg} saveCfg={saveCfg} flash={flash} backupData={backupData} sheetSync={sheetSync} />}
    </div>
  );
}

/* ------------------------- START-UP CHECKLIST --------------------- */
const SAMPLE_NOTICES = ["Water tank cleaning — Sat 9 AM", "Community Diwali get-together"];
function Checklist({ cfg, owners, users, notices, sheetSync, go }) {
  const [open, setOpen] = useState(false);
  const known = ALL_FLATS.filter((f) => owners[f] && owners[f].phone).length;
  const inAppFlats = ALL_FLATS.filter((f) => Object.values(users).some((u) => u.flats.includes(f))).length;
  const sheetOk = !!(sheetSync && sheetSync.at && !sheetSync.error && Date.now() - sheetSync.at < 40 * 60000);
  const backupOk = !!(cfg.lastBackupAt && Date.now() - cfg.lastBackupAt < 31 * 86400000);
  const sample = notices.some((n) => SAMPLE_NOTICES.includes(n.title));
  const items = [
    [!!cfg.upiName, "Check the UPI ID and add the account name", cfg.upiName ? `${cfg.upiId} · ${cfg.upiName}` : `Residents now pay to ${cfg.upiId}. Make sure this is the society's own UPI ID.`, "settings"],
    [(cfg.contacts || []).some((c) => /committee/i.test(c.name) && c.phone), "Add committee phone numbers", "Residents see these in Contacts.", "settings"],
    [!!cfg.openingDate, "Set the opening balance", "Without it, balance in hand isn't correct.", "settings"],
    [known === ALL_FLATS.length, `Owner mobile numbers: ${known} of ${ALL_FLATS.length}`, "Needed for WhatsApp reminders.", "owners"],
    [inAppFlats === ALL_FLATS.length, `Flats with a login: ${inAppFlats} of ${ALL_FLATS.length}`, "Make each login and send it on WhatsApp.", "logins"],
    ...(sample ? [[false, "Delete the sample notices", "The tank cleaning and Diwali notices came with the app.", "notice"]] : []),
    [sheetOk, "Google Sheet copy is running", sheetOk ? "Updated in the last 40 minutes." : "Not updated in the last 40 minutes.", "settings"],
    [backupOk, "Monthly backup", backupOk ? "Taken in the last 31 days." : "Download one from Settings.", "settings"],
  ];
  const left = items.filter((x) => !x[0]).length;
  const show = open ? items : items.filter((x) => !x[0]);
  return (
    <div className="card" style={{ marginBottom: 13 }}>
      <p className="label">{left ? `Get the app ready · ${left} to do` : "✓ The app is ready for all flats"}</p>
      {show.map(([ok, title, sub, to]) => (
        <button key={title} className={"check" + (ok ? "" : " todo")} onClick={() => go(to)}><i>{ok ? "✓" : "!"}</i>
          <span><b style={{ fontSize: 14 }}>{title}</b><span className="mini" style={{ display: "block" }}>{sub}</span></span></button>
      ))}
      {left < items.length && <button className="linkbtn" style={{ marginTop: 8, padding: "6px 0" }} onClick={() => setOpen((v) => !v)}>{open ? "Hide finished items" : `Show finished items (${items.length - left})`}</button>}
    </div>
  );
}

/* ------------------------ PAYMENT APPROVALS ----------------------- */
const REJECT_REASONS = ["Not received in the bank account", "Reference number doesn't match", "Amount doesn't match", "Already paid"];
function Approvals({ payments, decide, flash }) {
  const [busy, run] = useBusy();
  const [rejecting, setRejecting] = useState(null);
  const pending = groupPayments(payments.filter((p) => p.status === "pending")).sort((a, b) => a.at - b.at);
  const recent = groupPayments(payments.filter((p) => p.status !== "pending" && p.decidedAt)).sort((a, b) => b.decidedAt - a.decidedAt).slice(0, 10);
  const act = (g, status, reason) => run(async () => {
    if (!(await decide(g.items.map((p) => ({ id: p.id, status, reason }))))) return;
    setRejecting(null);
    flash(`${g.flat} · ${inr(g.amount)} ${status === "approved" ? "approved" : status === "rejected" ? "rejected" : "moved back to waiting"}`);
  });
  const sameRef = (g) => payments.find((p) => g.items[0].ref && p.ref === g.items[0].ref && p.status !== "rejected" && !g.items.some((x) => x.id === p.id));
  const paidTwice = (g) => g.items.filter((x) => payments.some((p) => p.flat === x.flat && p.month === x.month && p.status === "approved"));
  return (<>
    <div className="card">
      <p className="label">Waiting for approval</p>
      <p className="note" style={{ margin: "0 0 10px" }}>Approve only after you see this amount and reference number in the bank statement or UPI app.</p>
      {pending.length === 0 && <div className="empty">Nothing to approve ✓</div>}
      {pending.map((g) => {
        const p = g.items[0], dup = sameRef(g), twice = paidTwice(g);
        return (
          <div key={g.key} className="listcard">
            <div className="lc-title">{g.flat} · {inr(g.amount)}</div>
            <div className="lc-meta">{monthList(g.items)}{g.items.length > 1 ? ` (${g.items.length} months)` : ""}<br />Ref <b style={{ color: "var(--ink)" }}>{p.ref || "—"}</b><br />{p.payer}{p.phone ? " · " + fmtPhone(p.phone) : ""} · {new Date(g.at).toLocaleString("en-IN")}</div>
            {dup && <div className="err">⚠️ The same reference number was used by {dup.flat} for {monthName(dup.month)}.</div>}
            {twice.length > 0 && <div className="err">⚠️ Already marked paid: {twice.map((x) => monthName(x.month)).join(", ")}. Approving would count it twice.</div>}
            {rejecting === g.key ? (
              <div style={{ marginTop: 11 }}>
                <p className="label">Why? The resident will see this.</p>
                {REJECT_REASONS.map((x) => <button key={x} className="btn ghost sm" disabled={busy} style={{ width: "100%", marginBottom: 7, color: "var(--red)" }} onClick={() => act(g, "rejected", x)}>{x}</button>)}
                <button className="btn ghost sm" style={{ width: "100%" }} onClick={() => setRejecting(null)}>Cancel</button>
              </div>
            ) : (
              <div className="row" style={{ marginTop: 11 }}>
                <button className="btn ghost sm" style={{ flex: 1, color: "var(--red)" }} disabled={busy} onClick={() => setRejecting(g.key)}>✕ Reject</button>
                <button className="btn sm" style={{ flex: 1, background: "var(--green)" }} disabled={busy || twice.length > 0} onClick={() => act(g, "approved")}>✓ Approve</button>
              </div>
            )}
          </div>
        );
      })}
    </div>
    {recent.length > 0 && <div className="card">
      <p className="label">Recent decisions · undo a mistake here</p>
      {recent.map((g) => {
        const manual = g.items[0].payer === "Committee entry";
        return (
          <div key={g.key} className="row-it">
            <div style={{ minWidth: 0 }}><div style={{ fontWeight: 700, fontSize: 14 }}>{g.flat} · {inr(g.amount)}</div>
              <div className="mini">{monthList(g.items)} · {STATUS_LABEL[g.status]}{g.reason ? " · " + g.reason : ""}{manual ? " · committee entry" : ""}</div></div>
            {!(manual && g.status === "rejected") && <button className="btn ghost sm" disabled={busy} onClick={() => (manual ? act(g, "rejected", "Entered by mistake") : act(g, "pending"))}>Undo</button>}
          </div>
        );
      })}
    </div>}
  </>);
}

/* ------------------------- RESIDENT LOGINS ------------------------ */
// The committee makes each person's login. The app shows the password once, ready to send on WhatsApp to that person's own number.
function Logins({ members, owners, oldUsers, flash, moved }) {
  const [busy, run] = useBusy();
  const [q, setQ] = useState("");
  const [confirm, setConfirm] = useState(null);   // { uid, what: "remove" | "password" }
  const [made, setMade] = useState(null);
  const doneNow = useRef([]);   // made a moment ago, before the list has caught up
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: "", phone: "", flat: "", role: "Tenant" });
  const have = new Set([...members.map((m) => m.phone), ...(made ? [made.phone] : []), ...doneNow.current]);
  // owners from the owners list, plus people who used the old app, who don't have a login yet
  const todo = [], listed = new Set();
  ALL_FLATS.forEach((fl) => { const o = owners[fl]; if (o && o.phone && !have.has(o.phone) && !listed.has(o.phone)) { listed.add(o.phone); const flats = flatsOfPhone(owners, o.phone); todo.push({ name: o.name, phone: o.phone, role: "Owner", flat: flats[0], flats }); } });
  Object.values(oldUsers).forEach((u) => { if (!have.has(u.phone) && !listed.has(u.phone)) { listed.add(u.phone); todo.push({ name: u.name, phone: u.phone, role: u.role, flat: u.flat, flats: [u.flat], old: true, createdAt: u.createdAt }); } });
  const byFlat = (a, b) => ALL_FLATS.indexOf(a.flat) - ALL_FLATS.indexOf(b.flat) || a.name.localeCompare(b.name);
  todo.sort(byFlat);
  const ql = q.trim().toLowerCase();
  const match = (u) => !ql || (u.name + " " + u.flats.join(" ") + " " + u.phone).toLowerCase().includes(ql);
  const create = (person) => run(async () => {
    try { const ready = await makeLogin(person); doneNow.current.push(person.phone); setMade(ready); setConfirm(null); setAdding(false); setF({ name: "", phone: "", flat: "", role: "Tenant" }); window.scrollTo(0, 0); }
    catch (e) { flash(e && e.forUser ? e.message : "Couldn't make the login. Check your internet and try again."); }
  });
  const addOne = () => {
    const phone = cleanPhone(f.phone);
    if (f.name.trim().length < 2) return flash("Enter the name");
    if (!/^[6-9]\d{9}$/.test(phone)) return flash("Enter a 10-digit mobile number");
    if (!f.flat) return flash("Choose the flat");
    if (have.has(phone)) return flash("This mobile number already has a login");
    create({ name: f.name.trim(), phone, role: f.role, flat: f.flat, flats: f.role === "Owner" ? [...new Set([f.flat, ...flatsOfPhone(owners, phone)])] : [f.flat] });
  };
  const remove = (m) => run(async () => {
    try { await api.commit([{ op: "delete", path: "members/" + m.uid }, { op: "delete", path: "logins/" + m.phone }]); doneNow.current = doneNow.current.filter((x) => x !== m.phone); setConfirm(null); flash("Login removed"); }
    catch (e) { flash("Not removed. Check your internet and try again."); }
  });
  const text = made && `Sunshine Homes Apartment\n\n${made.name} · ${made.flats.join(", ")}\n${APP_LINK}\n\nMobile number: ${made.phone}\nPassword: ${made.password}\n\nThis password is only for you. Please don't share it. You can change it in the app under Profile.\n\nఈ పాస్‌వర్డ్ మీకు మాత్రమే. ఎవరికీ చెప్పకండి. యాప్‌లో ప్రొఫైల్‌లో మార్చుకోవచ్చు.`;
  return (
    <div>
      {made && (
        <div className="card" style={{ borderColor: "#9FDDD4", background: "var(--teal-bg)" }}>
          <p className="label">Login ready for {made.name} · {made.flats.join(", ")}</p>
          <div className="kv"><span>Mobile number</span><span>{fmtPhone(made.phone)}</span></div>
          <div className="passcode">{made.password}</div>
          <p className="note">Send it now. For safety the app doesn't keep this password, so it can't be shown again. If it is lost, make a new one.</p>
          <div className="row" style={{ marginTop: 10 }}>
            <a className="btn sm" style={{ flex: 1 }} href={`https://wa.me/91${made.phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener">Send on WhatsApp</a>
            <button className="btn ghost sm" style={{ flex: 1 }} onClick={() => copyText(text).then((ok) => flash(ok ? "Copied" : "Couldn't copy"))}>Copy message</button>
          </div>
          <button className="btn ghost sm" style={{ width: "100%", marginTop: 9 }} onClick={() => setMade(null)}>Done, I have sent it</button>
        </div>
      )}
      {!moved && <div className="card warn"><div className="lc-title">First move the old data</div><div className="lc-body">Open Overview and tap “Move the data”. Then come back here to make the logins.</div></div>}
      <div className="card">
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, flat or mobile" aria-label="Search" />
        {!adding && <button className="btn ghost sm" style={{ width: "100%", marginTop: 9 }} disabled={!moved} onClick={() => setAdding(true)}>+ Add a tenant or family member</button>}
        {adding && (
          <div className="listcard" style={{ marginTop: 11 }}>
            <input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Full name" aria-label="Full name" />
            <input className="input" style={{ marginTop: 8 }} type="tel" inputMode="numeric" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="Mobile number" aria-label="Mobile number" />
            <select className="input" style={{ marginTop: 8 }} value={f.flat} aria-label="Flat" onChange={(e) => setF({ ...f, flat: e.target.value })}><option value="">Choose the flat…</option>{ALL_FLATS.map((x) => <option key={x}>{x}</option>)}</select>
            <div className="seg" style={{ margin: "8px 0" }}>{ROLES.map((r) => <button key={r} className={"btn sm " + (f.role === r ? "" : "ghost")} aria-pressed={f.role === r} onClick={() => setF({ ...f, role: r })}>{r}</button>)}</div>
            <div className="row"><button className="btn ghost sm" style={{ flex: 1 }} onClick={() => setAdding(false)}>Cancel</button><button className="btn sm" style={{ flex: 1 }} disabled={busy} onClick={addOne}>{busy ? "Please wait…" : "Make login"}</button></div>
          </div>
        )}
      </div>
      <div className="card">
        <p className="label">No login yet · {todo.length}</p>
        {todo.length === 0 && <div className="empty">Everyone on the owners list has a login ✓</div>}
        {todo.filter(match).map((u) => (
          <div key={u.phone} className="row-it">
            <div style={{ minWidth: 0 }}><div style={{ fontWeight: 700, fontSize: 14 }}>{u.flats.join(", ")} · {u.name}</div>
              <div className="mini">{u.role} · {fmtPhone(u.phone)}{u.old ? " · used the old app, check before making a login" : ""}</div></div>
            <button className="btn sm" disabled={busy || !moved || !!made} onClick={() => create(u)}>Make login</button>
          </div>
        ))}
      </div>
      <div className="card">
        <p className="label">Have a login · {members.length}</p>
        {members.length === 0 && <div className="empty">No logins yet.</div>}
        {[...members].sort(byFlat).filter(match).map((m) => {
          const ask = confirm && confirm.uid === m.uid ? confirm.what : "";
          return (
            <div key={m.uid} style={{ borderBottom: "1px solid var(--line)", padding: "10px 0" }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{m.flats.join(", ")} · {m.name}</div>
              <div className="mini">{m.role} · {fmtPhone(m.phone)} · {m.lastLogin ? "last login " + fmtDate(m.lastLogin) : "has not logged in yet"}</div>
              {ask && <div className="err">{ask === "remove" ? "Remove this login? They can't use the app any more. Payments stay." : "Make a new password? The old one stops working at once."}</div>}
              <div className="row" style={{ marginTop: 8 }}>
                {ask
                  ? <><button className="btn ghost sm" style={{ flex: 1 }} onClick={() => setConfirm(null)}>Cancel</button>
                      <button className="btn sm" style={{ flex: 1, background: ask === "remove" ? "var(--red)" : undefined }} disabled={busy} onClick={() => (ask === "remove" ? remove(m) : create(m))}>{busy ? "Please wait…" : "Yes"}</button></>
                  : <><button className="btn ghost sm" style={{ flex: 1 }} disabled={!!made} onClick={() => setConfirm({ uid: m.uid, what: "password" })}>New password</button>
                      <button className="btn ghost sm" style={{ flex: 1, color: "var(--red)" }} onClick={() => setConfirm({ uid: m.uid, what: "remove" })}>Remove</button></>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------- CHANGE PASSWORD ------------------------ */
function ChangePassword({ min, flash, note }) {
  const [busy, run] = useBusy();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState("");
  const [next, setNext] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const save = () => run(async () => {
    setErr("");
    if (!now) return setErr(T("Enter your present password."));
    if (next.trim().length < min) return setErr(T("The new password needs at least {n} letters or numbers.", { n: min }));
    const r = await changePassword(now, next);
    if (r.error) return setErr(T(r.error));
    setNow(""); setNext(""); setOpen(false); flash(T("Password changed ✓"));
  });
  if (!open) return <button className="btn ghost" style={{ marginTop: 14 }} onClick={() => setOpen(true)}>{T("Change password")}</button>;
  return (
    <form className="card" style={{ marginTop: 13 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label className="label" htmlFor="sh-pnow">{T("Present password")}</label>
      <input id="sh-pnow" className="input" type={show ? "text" : "password"} autoComplete="current-password" value={now} onChange={(e) => setNow(e.target.value)} />
      <label className="label" htmlFor="sh-pnew" style={{ marginTop: 13 }}>{T("New password")}</label>
      <input id="sh-pnew" className="input" type={show ? "text" : "password"} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
      <button type="button" className="linkbtn" style={{ padding: "8px 0" }} onClick={() => setShow((v) => !v)}>{T(show ? "Hide" : "Show")}</button>
      {note && <p className="note">{note}</p>}
      {err && <div className="err" role="alert">{err}</div>}
      <div className="row" style={{ marginTop: 11 }}>
        <button type="button" className="btn ghost sm" style={{ flex: 1 }} onClick={() => setOpen(false)}>{T("Cancel")}</button>
        <button type="submit" className="btn sm" style={{ flex: 1 }} disabled={busy}>{T(busy ? "Please wait…" : "Change password")}</button>
      </div>
    </form>
  );
}

/* ------------------------- MOVE THE OLD DATA ---------------------- */
function MoveCard({ saveCfg, flash }) {
  const [busy, run] = useBusy();
  const [msg, setMsg] = useState("");
  const start = () => run(async () => {
    try {
      const r = await moveOldData(setMsg);
      if (!(await saveCfg({ movedAt: Date.now() }))) return setMsg("The data was moved, but the last step wasn't saved. Tap again.");
      flash(`Moved ✓ ${r.payments} payments, ${inr(r.approved)} approved`);
    } catch (e) { setMsg(e && e.forUser ? e.message : "Stopped: check your internet and tap again. Your old data is safe."); }
  });
  return (
    <div className="card warn" style={{ marginBottom: 13 }}>
      <div className="lc-title">Move the data to the new system</div>
      <div className="lc-body">Do this once. Payments, complaints, visitors and bookings are copied to their new places and checked. The old copy stays.</div>
      {msg && <div className="lc-body" role="status"><b>{msg}</b></div>}
      <button className="btn" style={{ marginTop: 12 }} disabled={busy} onClick={start}>{busy ? "Please wait…" : "Move the data"}</button>
    </div>
  );
}

/* -------------------------- FLATS & OWNERS ------------------------ */
function Owners({ owners, save, users, payments, cfg, flash }) {
  const [edit, setEdit] = useState(null);   // flat being edited
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [q, setQ] = useState("");
  const start = (f) => { setEdit(f); setName(owners[f]?.name || ""); setPhone(owners[f]?.phone || ""); };
  const saveOne = async () => {
    const ph = cleanPhone(phone);
    if (phone && !/^[6-9]\d{9}$/.test(ph)) return flash("Enter a 10-digit mobile number");
    if (!(await save((cur) => { const next = { ...cur }; if (name.trim()) next[edit] = { name: name.trim(), phone: ph }; else delete next[edit]; return next; }))) return;
    setEdit(null); flash(edit + " saved");
  };
  const owed = (f) => owedBy(payments, f, cfg);
  const [only, setOnly] = useState("all");
  const notIn = (f) => !Object.values(users).some((u) => u.flats.includes(f));
  const pass = (f) => (only === "all" ? true : only === "notin" ? notIn(f) : owed(f) > 0);
  const invite = `Sunshine Homes Apartment\n\nPlease use our society app to pay maintenance, see dues and raise complaints:\n${APP_LINK}\n\nLog in with your mobile number and your own password. The committee sends your password to you on WhatsApp.\n\nమెయింటెనెన్స్ చెల్లించడానికి, బకాయిలు చూడడానికి, ఫిర్యాదులు ఇవ్వడానికి మన సొసైటీ యాప్ వాడండి. మీ మొబైల్ నంబర్, మీ సొంత పాస్‌వర్డ్‌తో లాగిన్ అవ్వండి. పాస్‌వర్డ్ కమిటీ మీకు వాట్సాప్‌లో పంపుతుంది.`;
  const ql = q.trim().toLowerCase();
  const known = ALL_FLATS.filter((f) => owners[f]).length;
  const byOwner = {};
  ALL_FLATS.forEach((f) => { const o = owners[f]; if (o && o.phone) (byOwner[o.phone] = byOwner[o.phone] || []).push(f); });
  return (
    <div className="card">
      <p className="label">Flats & owners · {known}/{ALL_FLATS.length} recorded</p>
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search flat, owner or mobile" />
      <div className="seg" style={{ marginTop: 9, marginBottom: 0 }}>
        {[["all", "All"], ["notin", `Not in app (${ALL_FLATS.filter(notIn).length})`], ["due", `Dues (${ALL_FLATS.filter((f) => owed(f) > 0).length})`]].map(([id, lb]) => <button key={id} className={"btn sm " + (only === id ? "" : "ghost")} aria-pressed={only === id} onClick={() => setOnly(id)}>{lb}</button>)}
      </div>
      <a className="btn ghost sm" style={{ marginTop: 9 }} href={"https://wa.me/?text=" + encodeURIComponent(invite)} target="_blank" rel="noopener">Send the app link to the WhatsApp group</a>
      {FLOORS.map((fl) => {
        const flats = fl.flats.filter((f) => pass(f)).filter((f) => !ql || (f + " " + (owners[f]?.name || "") + " " + (owners[f]?.phone || "")).toLowerCase().includes(ql));
        if (!flats.length) return null;
        return (
          <div key={fl.name}>
            <div className="floor-h" style={{ marginTop: 12 }}>{fl.name}</div>
            {flats.map((f) => {
              const o = owners[f];
              const reg = Object.values(users).filter((u) => u.flats.includes(f));
              const due = owed(f);
              if (edit === f) return (
                <div key={f} className="listcard">
                  <div className="lc-title">{f}</div>
                  <input className="input" style={{ marginTop: 8 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="Owner name (empty = remove)" />
                  <input className="input" style={{ marginTop: 8 }} type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Mobile number" />
                  <div className="row" style={{ marginTop: 9 }}>
                    <button className="btn ghost sm" style={{ flex: 1 }} onClick={() => setEdit(null)}>Cancel</button>
                    <button className="btn sm" style={{ flex: 1 }} onClick={saveOne}>Save</button>
                  </div>
                </div>
              );
              return (
                <div key={f} className="row-it">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{f} · {o ? o.name : <span style={{ color: "var(--muted)" }}>Owner not added</span>}</div>
                    <div className="mini">
                      {o && o.phone ? fmtPhone(o.phone) : ""}{o && o.phone && byOwner[o.phone].length > 1 ? ` · ${byOwner[o.phone].length} flats` : ""}
                      <br />{reg.length ? "In app: " + reg.map((u) => u.name).join(", ") : "No login yet"} · {due ? <span style={{ color: "var(--red)" }}>due {inr(due)}</span> : <span style={{ color: "var(--green)" }}>paid up</span>}
                    </div>
                  </div>
                  <div className="row" style={{ flex: "none" }}>
                    {o && o.phone && <a href={"tel:+91" + o.phone}><button className="btn ghost sm">📞</button></a>}
                    {o && o.phone && <a href={"https://wa.me/91" + o.phone + "?text=" + encodeURIComponent(`Sunshine Homes: please open the society app https://raghuslogiclab.com/apps/sunshine-homes/ — log in with this mobile number and your own password.${due ? " Maintenance due for " + f + ": " + inr(due) + "." : ""}`)} target="_blank" rel="noopener"><button className="btn ghost sm">💬</button></a>}
                    <button className="btn ghost sm" onClick={() => start(f)}>Edit</button>
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
      <p className="note">Changing an owner's mobile here also changes which flats their login opens. 💬 opens WhatsApp with the app link (and any dues) ready to send.</p>
    </div>
  );
}

/* ---------------------------- EXPENSES ---------------------------- */
function Expenses({ ledger, save, flash }) {
  const [kind, setKind] = useState("expense");
  const cats = kind === "income" ? INCOME_CATS : EXPENSE_CATS;
  const [date, setDate] = useState(ymd(Date.now()));
  const [cat, setCat] = useState(EXPENSE_CATS[0]);
  const [desc, setDesc] = useState("");
  const [party, setParty] = useState("");
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState(PAY_MODES[0]);
  const [ref, setRef] = useState("");
  const [month, setMonth] = useState(ymd(Date.now()).slice(0, 7));
  const [confirm, setConfirm] = useState(null);
  const switchKind = (k) => { setKind(k); setCat((k === "income" ? INCOME_CATS : EXPENSE_CATS)[0]); };
  const [busy, run] = useBusy();
  const add = () => run(async () => {
    if (!date) return flash("Pick the date");
    if (date > ymd(Date.now())) return flash("The date can't be in the future");
    if (!amount || +amount <= 0) return flash("Enter the amount");
    if (cat === "Other" && !desc.trim()) return flash("Add a short description");
    let voucher = "";
    const row = { id: uid(), kind, date, cat, desc: desc.trim(), party: party.trim(), amount: Math.round(+amount * 100) / 100, mode, ref: ref.trim(), at: Date.now() };
    // the voucher number is taken at the moment of saving, so two entries never get the same one
    if (!(await save((cur) => { voucher = nextVoucher(cur, kind); return [...cur, { ...row, voucher }]; }))) return;
    flash(`${voucher} saved · ${inr(+amount)}`); setDesc(""); setParty(""); setAmount(""); setRef("");
    setMonth(date.slice(0, 7));
  });
  const del = async (id) => { if (await save((cur) => cur.filter((e) => e.id !== id))) { setConfirm(null); flash("Entry deleted"); } };
  const months = [...new Set([ymd(Date.now()).slice(0, 7), ...ledger.map((e) => e.date.slice(0, 7))])].sort().reverse();
  const shown = ledger.filter((e) => e.date.slice(0, 7) === month).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at));
  const mIn = shown.filter((e) => e.kind === "income").reduce((s, e) => s + (+e.amount || 0), 0);
  const mOut = shown.filter((e) => e.kind === "expense").reduce((s, e) => s + (+e.amount || 0), 0);
  return (
    <div>
      <div className="card">
        <div className="seg">
          <button className={"btn sm " + (kind === "expense" ? "" : "ghost")} style={kind === "expense" ? { background: "var(--coral)" } : {}} onClick={() => switchKind("expense")}>− Expense</button>
          <button className={"btn sm " + (kind === "income" ? "" : "ghost")} style={kind === "income" ? { background: "var(--green)" } : {}} onClick={() => switchKind("income")}>+ Other income</button>
        </div>
        <p className="label">Date</p>
        <input className="input" type="date" value={date} max={ymd(Date.now())} onChange={(e) => setDate(e.target.value)} />
        <p className="label" style={{ marginTop: 13 }}>Category</p>
        <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>{cats.map((c) => <option key={c}>{c}</option>)}</select>
        <p className="label" style={{ marginTop: 13 }}>Amount (₹)</p>
        <input className="input" type="number" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 10500" />
        <p className="label" style={{ marginTop: 13 }}>{kind === "income" ? "Received from" : "Paid to"}</p>
        <input className="input" value={party} onChange={(e) => setParty(e.target.value)} placeholder={kind === "income" ? "e.g. Builder" : "e.g. Watchman Ramaiah / APSPDCL"} />
        <p className="label" style={{ marginTop: 13 }}>Description</p>
        <input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={kind === "income" ? "e.g. Share for unsold flats, Nov" : "e.g. Nov salary / Meter 3631253000499 bill"} />
        <p className="label" style={{ marginTop: 13 }}>Paid by</p>
        <div className="row" style={{ flexWrap: "wrap" }}>
          {PAY_MODES.map((m) => <button key={m} className={"btn sm " + (mode === m ? "" : "ghost")} style={{ flex: "1 1 22%", padding: "9px 2px" }} onClick={() => setMode(m)}>{m}</button>)}
        </div>
        <p className="label" style={{ marginTop: 13 }}>Bill no. / UPI ref (optional)</p>
        <input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Receipt or transaction number" />
        <button className="btn" style={{ marginTop: 15, background: kind === "income" ? "var(--green)" : undefined }} disabled={busy} onClick={add}>
          Save {kind === "income" ? "income" : "expense"} · {nextVoucher(ledger, kind)}</button>
        <p className="note">Every entry gets a voucher number and goes to the Google Sheet with the next sync. Keep the paper bill with the same voucher number.</p>
      </div>
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <p className="label" style={{ margin: 0 }}>Cashbook</p>
          <select className="input" style={{ width: "auto", padding: "7px 10px" }} value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
        </div>
        <div className="kv"><span>Other income</span><span className="amt-in">{inr(mIn)}</span></div>
        <div className="kv"><span>Expenses</span><span className="amt-out">{inr(mOut)}</span></div>
        <div style={{ marginTop: 6 }}>
          {shown.length === 0 && <div className="empty">No entries in {monthName(month)}.</div>}
          {shown.map((e) => (
            <div key={e.id} className="row-it">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{e.cat}</div>
                <div className="mini">{e.voucher} · {fmtDay(e.date)} · {e.mode}{e.party ? " · " + e.party : ""}{e.desc ? <><br />{e.desc}</> : ""}{e.ref ? " · ref " + e.ref : ""}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className={e.kind === "income" ? "amt-in" : "amt-out"}>{e.kind === "income" ? "+" : "−"}{inr(e.amount)}</div>
                {confirm === e.id
                  ? <div className="row" style={{ marginTop: 5 }}><button className="btn ghost sm" onClick={() => setConfirm(null)}>Keep</button><button className="btn sm" style={{ background: "var(--red)" }} onClick={() => del(e.id)}>Delete</button></div>
                  : <button className="linkbtn" style={{ fontSize: 11, color: "var(--red)", marginTop: 4 }} onClick={() => setConfirm(e.id)}>Delete</button>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* --------------------------- MARK PAID ---------------------------- */
function MarkPaid({ cfg, payments, markPaid, flash, owners }) {
  const [busy, run] = useBusy();
  const [sure, setSure] = useState(false);
  const [how, setHow] = useState(PAY_MODES[0]);
  const [target, setTarget] = useState("");
  const [year, setYear] = useState(YEAR);
  const dueSel = (y) => Object.fromEntries(MONTHS.map((_, i) => [i, isDue(i, y)]));
  const [sel, setSel] = useState(() => dueSel(YEAR));
  const pickYear = (y) => { setSure(false); setYear(y); setSel(y === YEAR ? dueSel(y) : {}); };   // earlier years: tap the months yourself
  const [amt, setAmt] = useState(String(cfg.monthlyAmount));
  const toggle = (i) => { setSure(false); setSel((s) => ({ ...s, [i]: !s[i] })); };
  const chosen = MONTHS.map((_, i) => i).filter((i) => sel[i]);
  const flats = target === "ALL" ? ALL_FLATS : target ? [target] : [];
  const toCreate = []; let waiting = 0;
  flats.forEach((f) => chosen.forEach((i) => { const s = statusOf(payments, f, monthKey(i, year)); if (s === "pending") waiting++; else if (s !== "approved") toCreate.push({ f, i }); }));
  const apply = () => run(async () => {
    if (!target) return flash("Choose the flat first");
    if (chosen.length === 0) return flash("Pick at least one month");
    if (!amt || +amt <= 0) return flash("Enter a valid amount");
    if (toCreate.length === 0) return flash("Nothing to mark — already paid");
    if (!sure) return setSure(true);
    const stamp = Date.now(), batch = uid();
    const fresh = toCreate.map(({ f, i }, n) => ({ id: uid(), batch: batch + f, flat: f, month: monthKey(i, year), amount: +amt, payer: "Committee entry", ref: how, submittedAt: stamp + n }));
    const ok = await markPaid(fresh);
    setSure(false);
    if (ok) flash(`Marked ${fresh.length} month(s) as paid`);
    if (ok) setTarget("");
  });
  return (
    <div className="card">
      <p className="label">Record cash or other payments directly</p>
      <p className="label" style={{ marginTop: 6 }}>Flat</p>
      <select className="input" value={target} onChange={(e) => { setSure(false); setTarget(e.target.value); }}>
        <option value="">Choose the flat…</option>
        {FLOORS.map((fl) => <optgroup key={fl.name} label={fl.name}>{fl.flats.map((f) => <option key={f} value={f}>{f}{owners[f] ? " · " + owners[f].name : ""}</option>)}</optgroup>)}
        <option value="ALL">All {ALL_FLATS.length} flats together</option>
      </select>
      <p className="label" style={{ marginTop: 13 }}>Months to mark paid · {year}</p>
      <YearPick year={year} setYear={pickYear} />
      <div className="monthgrid">
        {MONTHS.map((m, i) => { const s = target && target !== "ALL" ? statusOf(payments, target, monthKey(i, year)) : "none"; return <button key={m} type="button" aria-pressed={!!sel[i]} className={"mchip " + (sel[i] ? "ok" : "")} onClick={() => toggle(i)}>{m}<small>{s === "approved" ? "PAID" : s === "pending" ? "WAITING" : sel[i] ? "✓" : "tap"}</small></button>; })}
      </div>
      <div className="row" style={{ marginTop: 9 }}>
        <button className="btn ghost sm" style={{ flex: 1 }} onClick={() => { setSure(false); setSel(Object.fromEntries(MONTHS.map((_, i) => [i, true]))); }}>Select all</button>
        <button className="btn ghost sm" style={{ flex: 1 }} onClick={() => { setSure(false); setSel({}); }}>Clear</button>
      </div>
      <p className="label" style={{ marginTop: 13 }}>Amount per month</p>
      <input className="input" type="number" value={amt} onChange={(e) => { setSure(false); setAmt(e.target.value); }} />
      <p className="label" style={{ marginTop: 13 }}>How was it paid?</p>
      <div className="row" style={{ flexWrap: "wrap" }}>{PAY_MODES.map((m) => <button key={m} type="button" aria-pressed={how === m} className={"btn sm " + (how === m ? "" : "ghost")} style={{ flex: "1 1 22%", padding: "9px 2px" }} onClick={() => setHow(m)}>{m}</button>)}</div>
      {target && <p className="note">Will mark <b>{toCreate.length}</b> month(s) paid{target === "ALL" ? " across all flats" : " for " + target} in {year}. Total ≈ <b>{inr(toCreate.length * (+amt || 0))}</b>. Already-paid months are skipped.{waiting ? ` ${waiting} month(s) are waiting in Payments — approve or reject them there.` : ""}</p>}
      {sure && <div className="err">Check once more: {target === "ALL" ? `ALL ${ALL_FLATS.length} flats` : target}, {toCreate.length} month(s), {inr(toCreate.length * (+amt || 0))}, {how}.</div>}
      <div className="row" style={{ marginTop: 10 }}>
        {sure && <button className="btn ghost" style={{ flex: 1 }} onClick={() => setSure(false)}>Cancel</button>}
        <button className="btn" style={{ flex: 2 }} disabled={busy || !target} onClick={apply}>{busy ? "Saving…" : sure ? "Yes, mark as paid" : "Mark as paid"}</button>
      </div>
    </div>
  );
}

/* --------------------------- ACCOUNTS ----------------------------- */
function Accounts({ payments }) {
  const [year, setYear] = useState(YEAR);
  return (
    <div className="card">
      <p className="label">Account monitoring · every flat × month · {year}</p>
      <YearPick year={year} setYear={setYear} />
      <div className="matrix-wrap">
        <table className="mx">
          <thead><tr><th className="fc">Flat</th>{MONTHS.map((m) => <th key={m}>{m}</th>)}</tr></thead>
          <tbody>
            {ALL_FLATS.map((f) => (
              <tr key={f}><td className="fc">{f}</td>
                {MONTHS.map((_, i) => { const s = statusOf(payments, f, monthKey(i, year)); const c = s === "approved" ? "c-ok" : s === "pending" ? "c-pend" : s === "rejected" ? "c-rej" : "c-no"; return <td key={i}><span className={"cell " + c} /></td>; })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="legend">
        <span><span className="cell c-ok" /> Paid</span><span><span className="cell c-pend" /> Pending</span>
        <span><span className="cell c-rej" /> Rejected</span><span><span className="cell c-no" /> Unpaid</span>
      </div>
    </div>
  );
}

/* ---------------------------- REPORTS ----------------------------- */
function Reports({ payments, cfg, ledger, owners }) {
  const [year, setYear] = useState(YEAR);
  const approved = payments.filter((p) => p.status === "approved" && p.month.slice(0, 4) === String(year));
  const byMonth = MONTHS.map((_, i) => approved.filter((p) => p.month === monthKey(i, year)).reduce((s, p) => s + p.amount, 0));
  const maxM = Math.max(1, ...byMonth);
  const total = byMonth.reduce((a, b) => a + b, 0);
  const byFloor = FLOORS.map((fl) => ({ name: fl.name, total: approved.filter((p) => fl.flats.includes(p.flat)).reduce((s, p) => s + p.amount, 0) }));
  const defaulters = ALL_FLATS.filter((f) => unpaidMonths(payments, f).length > 0);   // all years
  const acc = accountTotals(maintSummary(payments, cfg), ledger, cfg, year);
  const outByMonth = MONTHS.map((_, i) => ledger.filter((e) => e.kind === "expense" && e.date.slice(0, 7) === monthKey(i, year)).reduce((s, e) => s + (+e.amount || 0), 0));
  return (
    <div>
      <YearPick year={year} setYear={setYear} />
      <div className="card">
        <p className="label">Yearly report · {year}</p>
        <div style={{ fontFamily: "Sora", fontSize: 28, fontWeight: 700, color: "var(--teal-d)" }}>{inr(total)}</div>
        <div className="label" style={{ marginTop: 2 }}>Total approved collection</div>
        <div className="kv" style={{ marginTop: 8 }}><span>Other income</span><span className="amt-in">{inr(acc.income)}</span></div>
        <div className="kv"><span>Expenses</span><span className="amt-out">{inr(acc.spent)}</span></div>
        <div className="kv"><span>Surplus / deficit {year}</span><span style={{ fontWeight: 700, color: acc.maint + acc.income - acc.spent < 0 ? "var(--red)" : "var(--green)" }}>{inr(acc.maint + acc.income - acc.spent)}</span></div>
        <div className="kv"><span>Balance in hand</span><span style={{ fontWeight: 700 }}>{acc.balance < 0 ? "−" : ""}{inr(Math.abs(acc.balance))}</span></div>
      </div>
      <div className="card">
        <p className="label">Monthly expenses · {year}</p>
        {MONTHS.map((m, i) => (
          <div className="bar-row" key={m}><span className="lab">{m}</span>
            <span className="bar-track"><span className="bar-fill" style={{ width: (outByMonth[i] / Math.max(1, ...outByMonth)) * 100 + "%", background: "var(--coral)" }} /></span>
            <span className="val">{inr(outByMonth[i])}</span></div>
        ))}
      </div>
      <div className="card">
        <p className="label">Monthly collection · {year}</p>
        {MONTHS.map((m, i) => (
          <div className="bar-row" key={m}><span className="lab">{m}</span>
            <span className="bar-track"><span className="bar-fill" style={{ width: (byMonth[i] / maxM) * 100 + "%" }} /></span>
            <span className="val">{inr(byMonth[i])}</span></div>
        ))}
      </div>
      <div className="card">
        <p className="label">By floor · {year}</p>
        {byFloor.map((fl) => (
          <div key={fl.name} style={{ display: "flex", justifyContent: "space-between", padding: "9px 0", borderBottom: "1px solid var(--line)" }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>{fl.name}</span><span style={{ fontWeight: 700, fontFamily: "Sora" }}>{inr(fl.total)}</span></div>
        ))}
      </div>
      <div className="card">
        <p className="label">Defaulters · {defaulters.length} flat(s) · all unpaid months</p>
        {defaulters.length === 0 && <div className="empty">Everyone is up to date 🎉</div>}
        {defaulters.map((f) => { const n = unpaidMonths(payments, f).length; const a = arrearsOf(payments, f, cfg); return (
          <div key={f} className="kv"><span>{f}{owners[f] ? " · " + owners[f].name : ""}<div className="mini">{n} month{n > 1 ? "s" : ""}{a > 0 ? ` · ${inr(a)} from before ${YEAR}` : ""}</div></span><span className="amt-out">{inr(owedBy(payments, f, cfg))}</span></div>); })}
      </div>
    </div>
  );
}

/* ------------------------ ADMIN: HELPDESK ------------------------- */
function AdminHelp({ tickets, setTicketStatus, flash }) {
  const list = [...tickets].sort((a, b) => b.at - a.at);
  const setStatus = (id, status) => { setTicketStatus(id, status).then((ok) => ok && flash(status === "resolved" ? "Marked as resolved" : "Marked as in progress")); };
  return (
    <div className="card">
      <p className="label">All complaints</p>
      {list.length === 0 && <div className="empty">No complaints raised.</div>}
      {list.map((t) => (
        <div key={t.id} className="listcard">
          <div className="lc-top"><div className="lc-title">{t.flat} · {t.title}</div><Pill s={t.status} /></div>
          <div className="lc-meta">{t.cat} · {fmtDate(t.at)}{t.by ? " · " + t.by : ""}{t.phone ? " · " + fmtPhone(t.phone) : ""}</div>
          {t.desc && <div className="lc-body">{t.desc}</div>}
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn ghost sm" style={{ flex: 1 }} onClick={() => setStatus(t.id, "in-progress")}>In progress</button>
            <button className="btn sm" style={{ flex: 1, background: "var(--green)" }} onClick={() => setStatus(t.id, "resolved")}>Resolve</button>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------ ADMIN: NOTICES -------------------------- */
function AdminNotices({ notices, save, flash }) {
  const [cat, setCat] = useState("Notice");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, run] = useBusy();
  const [confirm, setConfirm] = useState(null);
  const post = () => run(async () => {
    if (!title.trim()) return flash("Add a title");
    const row = { id: uid(), cat, title: title.trim(), body: body.trim(), at: Date.now() };
    if (!(await save((cur) => [row, ...cur]))) return;
    flash("Notice posted"); setTitle(""); setBody("");
  });
  const del = async (id) => { if (await save((cur) => cur.filter((n) => n.id !== id))) { setConfirm(null); flash("Notice deleted"); } };
  return (
    <div>
      <div className="card">
        <p className="label">Post a notice</p>
        <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>{["Notice", "Event", "Emergency", "Maintenance"].map((c) => <option key={c}>{c}</option>)}</select>
        <input className="input" style={{ marginTop: 11 }} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
        <textarea className="input" style={{ marginTop: 11 }} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message to residents…" />
        <button className="btn" style={{ marginTop: 13 }} disabled={busy} onClick={post}>Publish notice</button>
      </div>
      <div className="card">
        <p className="label">Posted notices</p>
        {notices.length === 0 && <div className="empty">No notices.</div>}
        {[...notices].sort((a, b) => b.at - a.at).map((n) => (
          <div key={n.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
            <div><div style={{ fontWeight: 700, fontSize: 14 }}>{n.title}</div><div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>{n.cat} · {fmtDate(n.at)}</div></div>
            {confirm === n.id
              ? <div className="row"><button className="btn ghost sm" onClick={() => setConfirm(null)}>Keep</button><button className="btn sm" style={{ background: "var(--red)" }} onClick={() => del(n.id)}>Delete</button></div>
              : <button className="btn ghost sm" style={{ color: "var(--red)" }} onClick={() => setConfirm(n.id)}>Delete</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------- GOOGLE SHEET --------------------------- */
// The Google Apps Script (apps/sunshine-homes/sheets-sync/Code.gs) copies every record to the
// society's Google Sheet every 5 minutes and writes its status into the "sheetSync" document.
function SheetCard({ sheetSync, flash, compact }) {
  const [busy, setBusy] = useState(false);
  const s = sheetSync;
  const mins = s && s.at ? Math.round((Date.now() - s.at) / 60000) : null;
  const ok = s && !s.error && mins !== null && mins <= 40;
  const syncNow = async () => {
    if (!s || !s.webAppUrl) return;
    setBusy(true);
    try {
      const r = await fetch(s.webAppUrl + "?action=sync");
      const j = await r.json();
      flash(j.ok ? "Google Sheet updated ✓" : "Sync problem: " + (j.error || "unknown"));
    } catch (e) { window.open(s.webAppUrl + "?action=sync", "_blank"); }
    setBusy(false);
  };
  if (compact && !s) return null;
  return (
    <div className="card" style={{ marginTop: compact ? 13 : 0 }}>
      <p className="label">📗 Google Sheet (raghuslogiclab@gmail.com)</p>
      {!s && <p className="note" style={{ marginTop: 0 }}>Not connected yet. Follow “Connect the Google Sheet” in the setup guide — after that every payment, expense, resident and complaint is copied to the sheet automatically every 5 minutes.</p>}
      {s && <>
        <div className="kv"><span>Last copied</span><span className={"pill " + (ok ? "p-ok" : "p-pend")}>● {mins === null ? "—" : mins < 1 ? "just now" : mins < 60 ? mins + " min ago" : fmtDate(s.at) + " " + new Date(s.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span></div>
        {s.rows && <div className="kv"><span>Rows in sheet</span><span>{s.rows.payments || 0} payments · {s.rows.ledger || 0} expenses/income</span></div>}
        {s.error && <div className="err">Last sync problem: {s.error}</div>}
        <div className="row" style={{ marginTop: 11 }}>
          {s.url && <a href={s.url} target="_blank" rel="noopener" style={{ flex: 1 }}><button className="btn ghost sm" style={{ width: "100%" }}>Open sheet</button></a>}
          {s.webAppUrl && <button className="btn sm" style={{ flex: 1 }} disabled={busy} onClick={syncNow}>{busy ? "Syncing…" : "Sync now"}</button>}
        </div>
      </>}
    </div>
  );
}

/* ---------------------------- SETTINGS ---------------------------- */
function Settings({ cfg, saveCfg, flash, backupData, sheetSync }) {
  const [upi, setUpi] = useState(cfg.upiId);
  const [amt, setAmt] = useState(String(cfg.monthlyAmount));
  const [ob, setOb] = useState(String(cfg.openingBalance || 0));
  const [od, setOd] = useState(cfg.openingDate || "");
  const [fac, setFac] = useState((cfg.facilities || []).join(", "));
  const [contacts, setContacts] = useState(() => (cfg.contacts || DEFAULT_CONTACTS).map((c) => ({ ...c })));
  const setC = (i, k, v) => setContacts((cs) => cs.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  const [busy, setBusy] = useState("");
  const [upiName, setUpiName] = useState(cfg.upiName || "");
  const [upiSure, setUpiSure] = useState(false);
  const put = async (patch, msg) => { const ok = await saveCfg(patch); if (ok && msg) flash(msg); return ok; };
  const markBackup = () => saveCfg({ lastBackupAt: Date.now() });
  const saveUpi = async () => {
    if (!/^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9]+$/.test(upi.trim())) return flash("This doesn't look like a UPI ID (name@bank)");
    if (upiName.trim().length < 3) return flash("Enter the account name as it shows in the UPI app");
    if (!upiSure) return setUpiSure(true);
    if (await put({ upiId: upi.trim(), upiName: upiName.trim() }, "UPI details saved")) setUpiSure(false);
  };
  const excel = async () => {
    setBusy("excel");
    try { await downloadExcelBackup(backupData().readable); markBackup(); flash("Excel backup downloaded"); }
    catch (e) { flash("Couldn't make the Excel file — check your internet, or use the full backup"); }
    setBusy("");
  };
  const json = () => {
    try { downloadJsonBackup(backupData().raw); markBackup(); flash("Full backup downloaded"); }
    catch (e) { flash("Couldn't make the backup file"); }
  };
  const daysSince = cfg.lastBackupAt ? Math.floor((Date.now() - cfg.lastBackupAt) / 86400000) : null;
  return (
    <div>
      <div className="card">
        <p className="label">Where residents pay</p>
        <label className="label" htmlFor="sh-upi">UPI ID</label>
        <input id="sh-upi" className="input" autoCapitalize="none" autoCorrect="off" value={upi} onChange={(e) => { setUpiSure(false); setUpi(e.target.value); }} placeholder="name@bank" />
        <label className="label" htmlFor="sh-upin" style={{ marginTop: 13 }}>Account name shown in the UPI app</label>
        <input id="sh-upin" className="input" value={upiName} onChange={(e) => { setUpiSure(false); setUpiName(e.target.value); }} placeholder="Exactly as PhonePe or Google Pay shows it" />
        <p className="note">Pay ₹1 to this UPI ID yourself first and copy the name that appears. Residents are told to check this name before they pay.</p>
        {upiSure && <div className="err">All residents will pay to {upi.trim()} ({upiName.trim()}). Is every letter correct?</div>}
        <button className="btn" style={{ marginTop: 11 }} onClick={saveUpi}>{upiSure ? "Yes, save" : "Save UPI details"}</button>
      </div>
      <SheetCard sheetSync={sheetSync} flash={flash} />
      <div className="card">
        <p className="label">What residents see</p>
        <div className="kv"><span>Residents can see society accounts</span>
          <button className={"btn sm " + (cfg.showAccounts !== false ? "" : "ghost")} onClick={() => put({ showAccounts: cfg.showAccounts === false })}>{cfg.showAccounts !== false ? "On" : "Off"}</button></div>
        <p className="note">Residents see totals and expenses only, never another flat's payments or phone numbers. The database refuses anything else.</p>
      </div>
      <div className="card">
        <p className="label">Opening balance (cash in hand when you started)</p>
        <div className="row">
          <input className="input" type="number" value={ob} onChange={(e) => setOb(e.target.value)} placeholder="₹" />
          <input className="input" type="date" value={od} onChange={(e) => setOd(e.target.value)} />
        </div>
        <button className="btn" style={{ marginTop: 11 }} onClick={() => { if (!od) return flash("Pick the date of this balance"); put({ openingBalance: +ob || 0, openingDate: od }, "Opening balance saved"); }}>Save opening balance</button>
        <p className="note">Balance in hand = this amount + maintenance approved and other income from this date − expenses from this date.</p>
      </div>
      <div className="card">
        <p className="label">Contacts shown to residents</p>
        {contacts.map((c, i) => (
          <div key={i} style={{ borderBottom: "1px solid var(--line)", padding: "8px 0" }}>
            <div className="row">
              <input className="input" value={c.name} onChange={(e) => setC(i, "name", e.target.value)} placeholder="Name / role" />
              <input className="input" type="tel" value={c.phone} onChange={(e) => setC(i, "phone", e.target.value)} placeholder="Phone" />
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <input className="input" value={c.detail} onChange={(e) => setC(i, "detail", e.target.value)} placeholder="Note (e.g. Mon–Sat, 9–6)" />
              <button className="btn ghost sm" style={{ color: "var(--red)" }} onClick={() => setContacts((cs) => cs.filter((_, j) => j !== i))}>✕</button>
            </div>
          </div>
        ))}
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn ghost sm" style={{ flex: 1 }} onClick={() => setContacts((cs) => [...cs, { name: "", detail: "", phone: "" }])}>+ Add contact</button>
          <button className="btn sm" style={{ flex: 1 }} onClick={() => { put({ contacts: contacts.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), detail: c.detail.trim(), phone: c.phone.trim() })) }, "Contacts saved"); }}>Save contacts</button>
        </div>
        <p className="note">Residents see these in Contacts.</p>
      </div>
      <div className="card">
        <p className="label">Bookable common areas</p>
        <input className="input" value={fac} onChange={(e) => setFac(e.target.value)} placeholder="e.g. Terrace, Common hall" />
        <button className="btn" style={{ marginTop: 11 }} onClick={() => put({ facilities: fac.split(",").map((x) => x.trim()).filter(Boolean) }, "Saved")}>Save</button>
        <p className="note">Separate with commas. Leave empty to hide Amenities from residents.</p>
      </div>
      <div className="card">
        <p className="label">Backup</p>
        <div className="kv"><span>Last backup</span>
          <span className={"pill " + (daysSince !== null && daysSince <= 31 ? "p-ok" : "p-pend")}>● {cfg.lastBackupAt ? fmtDate(cfg.lastBackupAt) + (daysSince === 0 ? " (today)" : ` (${daysSince} day${daysSince === 1 ? "" : "s"} ago)`) : "Never"}</span></div>
        <button className="btn" style={{ marginTop: 12 }} disabled={!!busy} onClick={excel}>{busy === "excel" ? "Preparing Excel file…" : "⬇ Download Excel backup (.xlsx)"}</button>
        <button className="btn ghost" style={{ marginTop: 9 }} disabled={!!busy} onClick={json}>⬇ Download full backup (.json)</button>
        <p className="note">The Google Sheet above is your live copy. Also download a backup at least once a month and keep it safe. The Excel file has a sheet each for residents, dues by flat, payments, expenses & income, complaints, notices, visitors, bookings and settings. The full backup is an exact copy of everything, for restoring if ever needed.</p>
      </div>
      <div className="card">
        <p className="label">Monthly maintenance amount</p>
        <input className="input" type="number" value={amt} onChange={(e) => setAmt(e.target.value)} />
        <button className="btn" style={{ marginTop: 11 }} onClick={() => { if (!amt || +amt <= 0) return flash("Enter a valid amount"); put({ monthlyAmount: +amt }, "Amount updated"); }}>Save amount</button>
        <p className="note">Take care: unpaid months from earlier are also counted at the new amount.</p>
      </div>
      <div className="card">
        <p className="label">Committee login</p>
        <p className="note" style={{ margin: 0 }}>Share this password with committee members only. Change it when a member leaves the committee.</p>
        <ChangePassword min={10} flash={flash} note="After changing it, open the Google Sheet and choose 🌇 Sunshine Homes → Change committee password, or the sheet stops updating." />
      </div>
    </div>
  );
}
