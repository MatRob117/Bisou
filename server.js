// Calendrier Câlin — serveur sans dépendance (Node 20+)
// Données : dépôt GitHub privé (DATA_REPO + GITHUB_TOKEN), sinon dossier ./data en local.
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const PORT = +process.env.PORT || 3000;
const GH_TOKEN = process.env.GITHUB_TOKEN || "";
const GH_REPO = process.env.DATA_REPO || "";
const GH_BRANCH = process.env.DATA_BRANCH || "main";
const ADMIN_PATH = "/" + String(process.env.ADMIN_PATH || "").replace(/^\/+|\/+$/g, "");
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const SECRET = process.env.SESSION_SECRET || "";
const TZ = process.env.TZ_CAL || "Europe/Paris";
const MAX_UPLOAD = 25 * 1024 * 1024;
const PROD = process.env.NODE_ENV === "production" || !!process.env.RENDER;

const missing = [];
if (ADMIN_PATH.length < 9) missing.push("ADMIN_PATH (8 caractères min.)");
if (SECRET.length < 32) missing.push("SESSION_SECRET (32 caractères min.)");
if (PROD && (!GH_TOKEN || !GH_REPO)) missing.push("GITHUB_TOKEN et DATA_REPO");
if (missing.length) { console.error("Variables manquantes : " + missing.join(", ")); process.exit(1); }

/* ---------- fichiers statiques ---------- */
const PUB = path.join(__dirname, "public");
const read = (f) => fs.readFileSync(path.join(PUB, f));
const PAGES = { home: Buffer.from(read("home.html").toString("utf8").replaceAll("__ADMIN__", ADMIN_PATH)), public: read("public.html"), admin: Buffer.from(read("admin.html").toString("utf8").replace("__ADMIN__", ADMIN_PATH)) };
const ADMIN_JS = read("admin.js");
/* version des fichiers dans les URLs : un téléphone qui garde l'ancienne copie en cache recharge aussitôt la nouvelle */
const VER = crypto.createHash("sha1").update(fs.readdirSync(path.join(PUB, "static")).sort().map((f) => read("static/" + f)).concat([ADMIN_JS]).map(String).join("")).digest("hex").slice(0, 8);
for (const k of Object.keys(PAGES)) PAGES[k] = Buffer.from(PAGES[k].toString("utf8").replace(/(\/static\/(?:calendar\.js|style\.css))"/g, "$1?v=" + VER + '"').replace(/(admin\.js)"/g, "$1?v=" + VER + '"'));
const STATIC = {};
for (const f of fs.readdirSync(path.join(PUB, "static"))) STATIC[f] = read("static/" + f);
const MIME = { ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
  ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".mp4": "video/mp4", ".mov": "video/quicktime",
  ".webm": "video/webm", ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".weba": "audio/webm", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon" };

/* ---------- stockage ---------- */
class GitHubStore {
  constructor() { this.sha = new Map(); this.name = "github:" + GH_REPO; }
  url(p) { return `https://api.github.com/repos/${GH_REPO}/contents/${p.split("/").map(encodeURIComponent).join("/")}`; }
  h(extra) { return { Authorization: "Bearer " + GH_TOKEN, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "calendrier-calin", ...(extra || {}) }; }
  async meta(p) {
    const r = await fetch(this.url(p) + "?ref=" + GH_BRANCH, { headers: this.h() });
    if (r.status === 404) { this.sha.delete(p); return null; }
    if (!r.ok) throw new Error("github get " + r.status + " " + (await r.text()).slice(0, 160));
    const j = await r.json(); this.sha.set(p, j.sha); return j;
  }
  async getBuf(p) {
    const r = await fetch(this.url(p) + "?ref=" + GH_BRANCH, { headers: this.h({ Accept: "application/vnd.github.raw+json" }) });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("github raw " + r.status);
    return Buffer.from(await r.arrayBuffer());
  }
  async getText(p) { const j = await this.meta(p); if (!j) return null; /* meta() lève une erreur si GitHub ne répond pas : jamais de « fichier vide » par erreur */ if (j.content && j.encoding === "base64" && j.size < 900000) return Buffer.from(j.content, "base64").toString("utf8"); const b = await this.getBuf(p); return b ? b.toString("utf8") : null; }
  async putBuf(p, buf, msg) {
    if (!this.sha.has(p)) await this.meta(p);
    const body = { message: msg || "maj " + p, branch: GH_BRANCH, content: buf.toString("base64") };
    if (this.sha.has(p)) body.sha = this.sha.get(p);
    const r = await fetch(this.url(p), { method: "PUT", headers: this.h({ "Content-Type": "application/json" }), body: JSON.stringify(body) });
    if (r.status === 409 || r.status === 422) { this.sha.delete(p); throw Object.assign(new Error("conflit d'écriture sur " + p), { conflict: true }); }
    if (!r.ok) throw new Error("github put " + r.status + " " + (await r.text()).slice(0, 160));
    const j = await r.json(); this.sha.set(p, j.content.sha);
  }
  async del(p, msg) {
    if (!this.sha.has(p)) { const m = await this.meta(p); if (!m) return; }
    const r = await fetch(this.url(p), { method: "DELETE", headers: this.h({ "Content-Type": "application/json" }), body: JSON.stringify({ message: msg || "suppression " + p, branch: GH_BRANCH, sha: this.sha.get(p) }) });
    if (!r.ok && r.status !== 404) throw new Error("github delete " + r.status);
    this.sha.delete(p);
  }
  async list(dir) {
    const r = await fetch(this.url(dir) + "?ref=" + GH_BRANCH, { headers: this.h() });
    if (!r.ok) return [];
    const j = await r.json(); return Array.isArray(j) ? j.filter((x) => x.type === "file").map((x) => { this.sha.set(x.path, x.sha); return x.path; }) : [];
  }
}
class FileStore {
  constructor(dir) { this.dir = dir; this.name = "dossier " + dir; }
  f(p) { return path.join(this.dir, p); }
  async getBuf(p) { try { return await fsp.readFile(this.f(p)); } catch { return null; } }
  async getText(p) { const b = await this.getBuf(p); return b ? b.toString("utf8") : null; }
  async putBuf(p, buf) { await fsp.mkdir(path.dirname(this.f(p)), { recursive: true }); await fsp.writeFile(this.f(p), buf); }
  async del(p) { await fsp.rm(this.f(p), { force: true }); }
  async list(dir) { try { return (await fsp.readdir(this.f(dir))).map((n) => dir + "/" + n); } catch { return []; } }
}
const store = GH_TOKEN && GH_REPO ? new GitHubStore() : new FileStore(path.join(__dirname, "data"));

// Cache JSON + écritures en file par fichier (une seule instance Render)
const cache = new Map(), queues = new Map();
async function readJSON(p, def) {
  if (cache.has(p)) return structuredClone(cache.get(p));
  const t = await store.getText(p);
  let v = def;
  if (t != null) { try { v = JSON.parse(t); } catch { v = def; } }
  cache.set(p, v);
  return structuredClone(v);
}
function updateJSON(p, def, fn, msg) {
  const prev = queues.get(p) || Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    for (let attempt = 0; ; attempt++) {
      const cur = await readJSON(p, def);
      const out = await fn(cur);
      const val = out === undefined ? cur : out;
      try {
        await store.putBuf(p, Buffer.from(JSON.stringify(val, null, 1)), msg);
        cache.set(p, val);
        return structuredClone(val);
      } catch (e) {
        // le fichier a changé ailleurs : on relit la version à jour et on réapplique la modification
        cache.delete(p);
        if (!e.conflict || attempt >= 2) throw e;
      }
    }
  });
  queues.set(p, next);
  return next;
}
async function removeFile(p, msg) { cache.delete(p); await store.del(p, msg); }

// Médias : petit cache mémoire (max ~80 Mo)
const mediaCache = new Map(); let mediaBytes = 0;
async function getMedia(p) {
  if (mediaCache.has(p)) { const b = mediaCache.get(p); mediaCache.delete(p); mediaCache.set(p, b); return b; }
  const b = await store.getBuf(p);
  if (b && b.length < 30e6) { mediaCache.set(p, b); mediaBytes += b.length; for (const [k, v] of mediaCache) { if (mediaBytes < 80e6) break; mediaCache.delete(k); mediaBytes -= v.length; } }
  return b;
}

/* ---------- temps ---------- */
function nowParts() {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const p = {}; for (const x of f.formatToParts(new Date())) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute };
}
const stamp = (y, m, d, h) => ((y * 100 + m) * 100 + d) * 100 + h;
function isUnlocked(D, day) { const n = nowParts(); return stamp(n.y, n.m, n.d, n.h) >= stamp(D.year || n.y, 12, day, D.hour || 0); }

/* ---------- HTTP ---------- */
const SEC = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow", "X-Frame-Options": "DENY" };
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
function send(res, code, body, type, extra) { res.writeHead(code, { ...SEC, "Content-Type": type || "text/plain; charset=utf-8", ...(extra || {}) }); res.end(body); }
const json = (res, code, obj, extra) => send(res, code, JSON.stringify(obj), "application/json; charset=utf-8", { "Cache-Control": "no-store", ...(extra || {}) });
const html = (res, buf) => send(res, 200, buf, "text/html; charset=utf-8", { "Content-Security-Policy": CSP, "Cache-Control": "no-store" });
const notFound = (res) => send(res, 404, "Page introuvable.");
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on("data", (c) => { n += c.length; if (n > limit) { reject(Object.assign(new Error("too_large"), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks))); req.on("error", reject);
  });
}
async function readJson(req) { const b = await readBody(req, 2 * 1024 * 1024); try { return JSON.parse(b.toString("utf8") || "{}"); } catch { return {}; } }
const ip = (req) => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
const buckets = new Map();
function limited(key, max, ms) { const t = Date.now(); const b = buckets.get(key) || { n: 0, t }; if (t - b.t > ms) { b.n = 0; b.t = t; } b.n++; buckets.set(key, b); return b.n > max; }
setInterval(() => { const t = Date.now(); for (const [k, b] of buckets) if (t - b.t > 3600e3) buckets.delete(k); }, 600e3).unref();

/* ---------- comptes ---------- */
const USERS = "users.json", INDEX = "index.json", LOG = "log.json", SETTINGS = "settings.json";
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
function hashPw(pw, salt) { salt = salt || crypto.randomBytes(16).toString("hex"); return new Promise((res, rej) => crypto.scrypt(String(pw), salt, 64, { N: 16384 }, (e, k) => (e ? rej(e) : res({ salt, hash: k.toString("hex") })))); }
async function checkPw(u, pw) { const { hash } = await hashPw(pw, u.salt); const a = Buffer.from(hash, "hex"), b = Buffer.from(u.hash, "hex"); return a.length === b.length && crypto.timingSafeEqual(a, b); }
const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name || "", admin: u.role === "admin", mustChange: !!u.mustChange });
const tempPassword = () => { const w = ["flocon", "sapin", "bougie", "etoile", "renne", "neige", "cadeau", "lutin", "houx", "cannelle"]; return [0, 1, 2].map(() => w[crypto.randomInt(w.length)]).join("-") + "-" + crypto.randomInt(1000, 9999); };

async function ensureAdmin() {
  if (!ADMIN_EMAIL) return console.warn("ADMIN_EMAIL absent : aucun compte admin créé automatiquement.");
  const users = await readJSON(USERS, {});
  const ex = Object.values(users).find((u) => u.email === ADMIN_EMAIL);
  if (ex) { if (ex.role !== "admin") await updateJSON(USERS, {}, (all) => { all[ex.id].role = "admin"; }, "comptes : rôle admin pour " + ADMIN_EMAIL); return; }
  if (ADMIN_PASSWORD.length < 8) return console.warn("ADMIN_PASSWORD manquant (8 caractères min.) : compte admin non créé.");
  const id = crypto.randomUUID();
  const pw = await hashPw(ADMIN_PASSWORD);
  await updateJSON(USERS, {}, (all) => { all[id] = { id, email: ADMIN_EMAIL, name: "Admin", ...pw, sv: 0, role: "admin", mustChange: true, created: new Date().toISOString() }; }, "comptes : création de l'admin");
  console.log("Compte admin créé : " + ADMIN_EMAIL);
}
async function log(user, action, target) {
  updateJSON(LOG, [], (l) => { l.unshift({ at: new Date().toISOString(), by: user ? user.email : "système", action, target: target || "" }); return l.slice(0, 500); }, "journal : " + action).catch((e) => console.error("journal", e.message));
}

/* sessions signées : uid.sv.exp.mac */
const sign = (v) => crypto.createHmac("sha256", SECRET).update(v).digest("base64url");
function cookieFor(u) { const exp = Date.now() + 30 * 864e5; const v = `${u.id}.${u.sv || 0}.${exp}`; return `cc_s=${v}.${sign(v)}; Path=${ADMIN_PATH}; HttpOnly;${PROD ? " Secure;" : ""} SameSite=Strict; Max-Age=${30 * 86400}`; }
const clearCookie = `cc_s=; Path=${ADMIN_PATH}; Max-Age=0; HttpOnly; SameSite=Strict`;
async function currentUser(req) {
  const m = /(?:^|;\s*)cc_s=([^;]+)/.exec(req.headers.cookie || ""); if (!m) return null;
  const parts = m[1].split("."); if (parts.length !== 4) return null;
  const [uid, sv, exp, mac] = parts; const v = `${uid}.${sv}.${exp}`;
  const a = Buffer.from(mac), b = Buffer.from(sign(v));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b) || +exp < Date.now()) return null;
  const users = await readJSON(USERS, {}); const u = users[uid];
  if (!u || u.disabled || String(u.sv || 0) !== sv) return null;
  return u;
}

/* ---------- calendriers ---------- */
const SLUG_RE = /^[A-Za-z0-9_-]{6,40}$/, ID_RE = /^[0-9a-f-]{36}$/;
const calPath = (id) => `calendars/${id}.json`, reactPath = (id) => `reactions/${id}.json`;
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const newSlug = () => crypto.randomBytes(9).toString("base64url");
const isHttps = (u) => /^https:\/\//.test(String(u || ""));
const mediaPaths = (c) => [c.photo, c.video, c.audio].filter((p) => typeof p === "string" && p.startsWith("media/"));
function caseFilled(c) { return !!(c && (c.text || c.photo || c.video || c.audio || c.url || c.bon || c.q || c.code)); }
function defaultData() { const n = nowParts(); return { year: n.m === 12 && n.d > 24 ? n.y + 1 : n.y, to: "", from: "", rel: "amour", tone: "tendre", hour: 8, comfort: false, cases: {} }; }
const getCal = (id) => (ID_RE.test(id) ? readJSON(calPath(id), null) : Promise.resolve(null));
async function calBySlug(slug) { if (!SLUG_RE.test(slug)) return null; const idx = await readJSON(INDEX, {}); const id = Object.keys(idx).find((k) => idx[k].slug === slug); return id ? getCal(id) : null; }
function indexEntry(cal) { const D = cal.data || {}; return { slug: cal.slug, owner: cal.owner, to: D.to || "", from: D.from || "", year: D.year, filled: Object.values(D.cases || {}).filter(caseFilled).length, updated: cal.updated }; }
async function saveCal(cal, msg) { cal.updated = new Date().toISOString(); await updateJSON(calPath(cal.id), null, () => cal, msg); await updateJSON(INDEX, {}, (idx) => { idx[cal.id] = indexEntry(cal); }, "index : " + msg); return cal; }
const canEdit = (u, cal) => u && cal && (u.role === "admin" || cal.owner === u.id);

async function publicDay(cal, d) {
  const c = (cal.data.cases || {})[d] || {};
  const murl = (p) => (p ? "/m/" + cal.slug + "/" + d + "/" + path.basename(p) : "");
  const out = { d, type: c.type || "mot", text: c.text || "", hand: !!c.hand, discreet: !!c.discreet, eph: !!c.eph, photoStyle: c.photoStyle || "polaroid" };
  if (c.photo) out.photo = murl(c.photo);
  if (c.video) out.video = murl(c.video);
  if (c.audio) out.audio = murl(c.audio);
  if (out.type === "musique") { out.urlLabel = c.urlLabel || ""; out.url = isHttps(c.url) ? c.url : ""; }
  if (out.type === "bon") out.bon = c.bon || "";
  if (out.type === "carte") { out.giftName = c.giftName || ""; out.code = c.code || ""; }
  if (out.type === "enigme" && c.q) { out.q = c.q; out.hint = c.hint || ""; out.mask = String(c.a || "").split("").map((ch, i) => (/\s/.test(ch) ? " " : i === 0 || !/[\p{L}\p{N}]/u.test(ch) ? ch : "_")).join(""); }
  return out;
}
async function sendMedia(req, res, p) {
  const b = await getMedia(p); if (!b) return notFound(res);
  const type = MIME[path.extname(p).toLowerCase()] || "application/octet-stream";
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (range) {
    let s = range[1] === "" ? b.length - +range[2] : +range[1], e = range[1] !== "" && range[2] !== "" ? +range[2] : b.length - 1;
    if (s < 0 || s >= b.length || e < s) return send(res, 416, "", type, { "Content-Range": `bytes */${b.length}` });
    e = Math.min(e, b.length - 1);
    return send(res, 206, b.subarray(s, e + 1), type, { "Content-Range": `bytes ${s}-${e}/${b.length}`, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" });
  }
  send(res, 200, b, type, { "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" });
}

/* ---------- routes publiques ---------- */
async function handlePublic(req, res, parts) {
  if (parts[0] === "c" && parts.length === 2 && req.method === "GET") return SLUG_RE.test(parts[1]) ? html(res, PAGES.public) : notFound(res);
  if (parts[0] === "m" && parts.length === 4 && req.method === "GET") {
    const cal = await calBySlug(parts[1]); const d = +parts[2];
    if (!cal || !(d >= 1 && d <= 24) || !isUnlocked(cal.data, d)) return notFound(res);
    const c = (cal.data.cases || {})[d] || {};
    const p = mediaPaths(c).find((x) => path.basename(x) === parts[3]);
    return p ? sendMedia(req, res, p) : notFound(res);
  }
  if (parts[0] !== "api" || parts[1] !== "c") return notFound(res);
  const cal = await calBySlug(parts[2] || "");
  if (!cal) return json(res, 404, { error: "introuvable" });
  const D = cal.data || {};
  if (parts.length === 3 && req.method === "GET") {
    const n = nowParts(), days = [];
    for (let d = 1; d <= 24; d++) { const c = (D.cases || {})[d] || {}; const un = isUnlocked(D, d); days.push({ d, door: c.door || null, unlocked: un, type: un ? c.type || "mot" : undefined }); }
    return json(res, 200, { to: D.to || "", from: D.from || "", hour: D.hour || 0, year: D.year || n.y, comfort: !!D.comfort, now: n, days });
  }
  if (parts[3] === "gifts" && req.method === "GET") {
    const out = [];
    for (let d = 1; d <= 24; d++) { const c = (D.cases || {})[d]; if (c && isUnlocked(D, d) && ((c.type === "bon" && c.bon) || (c.type === "carte" && c.code))) out.push({ d, type: c.type, bon: c.bon, giftName: c.giftName, code: c.code }); }
    return json(res, 200, { gifts: out });
  }
  const d = +parts[4];
  if (parts[3] !== "d" || !(d >= 1 && d <= 24)) return json(res, 404, { error: "introuvable" });
  if (!isUnlocked(D, d)) return json(res, 403, { error: "verrouillée" });
  const c = (D.cases || {})[d] || {};
  if (parts.length === 5 && req.method === "GET") return json(res, 200, await publicDay(cal, d));
  if (parts[5] === "guess" && req.method === "POST") {
    if (limited("g:" + ip(req) + cal.id, 40, 600e3)) return json(res, 429, { error: "trop d'essais" });
    const b = await readJson(req); const ok = !!c.a && norm(b.answer) !== "" && norm(b.answer) === norm(c.a);
    return json(res, 200, ok ? { ok, answer: c.a, reward: c.reward || "Bravo !" } : { ok: false });
  }
  if (parts[5] === "react" && req.method === "POST") {
    if (limited("r:" + ip(req) + cal.id, 30, 3600e3)) return json(res, 429, { error: "trop de réponses" });
    const b = await readJson(req);
    const emoji = String(b.emoji || "").slice(0, 16), text = String(b.text || "").trim().slice(0, 500);
    if (!emoji && !text) return json(res, 400, { error: "vide" });
    await updateJSON(reactPath(cal.id), [], (l) => { l.push({ day: d, emoji, text, at: new Date().toISOString() }); return l.slice(-1000); }, `réponse case ${d}`);
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { error: "introuvable" });
}

/* ---------- espace créateur ---------- */
async function handleAdmin(req, res, sub) {
  if (sub.length === 0 && req.method === "GET") return html(res, PAGES.admin);
  if (sub.length === 1 && sub[0] === "admin.js" && req.method === "GET") return send(res, 200, ADMIN_JS, MIME[".js"], { "Cache-Control": "no-store" });
  const u = await currentUser(req);

  // médias pour l'éditeur et l'aperçu
  if (sub[0] === "m" && sub.length === 3 && req.method === "GET") {
    const cal = await getCal(sub[1]); if (!canEdit(u, cal)) return notFound(res);
    if (!/^[0-9a-f]{16}\.[a-z0-9]{2,5}$/.test(sub[2])) return notFound(res);
    return sendMedia(req, res, `media/${cal.id}/${sub[2]}`);
  }
  if (sub[0] !== "api") return notFound(res);
  const r = sub.slice(1), M = req.method;
  const settings = await readJSON(SETTINGS, { signup: true });

  if (r[0] === "login" && M === "POST") {
    if (limited("login:" + ip(req), 10, 900e3)) return json(res, 429, { error: "Trop de tentatives. Réessaie dans 15 minutes." });
    const b = await readJson(req); const email = String(b.email || "").trim().toLowerCase();
    const users = await readJSON(USERS, {}); const x = Object.values(users).find((y) => y.email === email);
    if (!x || !(await checkPw(x, b.password || ""))) return json(res, 401, { error: "E-mail ou mot de passe incorrect." });
    if (x.disabled) return json(res, 403, { error: "Ce compte est désactivé. Contacte l'administrateur." });
    await updateJSON(USERS, {}, (all) => { if (all[x.id]) all[x.id].lastLogin = new Date().toISOString(); }, "comptes : connexion");
    return json(res, 200, { user: publicUser(x) }, { "Set-Cookie": cookieFor(x) });
  }
  if (r[0] === "signup" && M === "POST") {
    if (!settings.signup) return json(res, 403, { error: "Les inscriptions sont fermées." });
    if (limited("signup:" + ip(req), 5, 3600e3)) return json(res, 429, { error: "Trop d'inscriptions. Réessaie plus tard." });
    const b = await readJson(req); const email = String(b.email || "").trim().toLowerCase(), pw = String(b.password || "");
    if (!EMAIL_RE.test(email)) return json(res, 400, { error: "Adresse e-mail invalide." });
    if (pw.length < 8) return json(res, 400, { error: "Mot de passe : 8 caractères minimum." });
    const users = await readJSON(USERS, {}); if (Object.values(users).some((y) => y.email === email)) return json(res, 409, { error: "Un compte existe déjà avec cette adresse." });
    const id = crypto.randomUUID(), hp = await hashPw(pw);
    const all = await updateJSON(USERS, {}, (a) => { a[id] = { id, email, name: String(b.name || "").slice(0, 40), ...hp, sv: 0, role: "user", created: new Date().toISOString(), lastLogin: new Date().toISOString() }; }, "comptes : inscription");
    log(all[id], "inscription", email);
    return json(res, 200, { user: publicUser(all[id]) }, { "Set-Cookie": cookieFor(all[id]) });
  }
  if (r[0] === "logout" && M === "POST") return json(res, 200, { ok: true }, { "Set-Cookie": clearCookie });
  if (r[0] === "config" && M === "GET") return json(res, 200, { signup: !!settings.signup });
  if (!u) return json(res, 401, { error: "non connecté" });
  if (r[0] === "me" && M === "GET") return json(res, 200, { user: publicUser(u), now: nowParts() });
  if (r[0] === "password" && M === "POST") {
    const b = await readJson(req);
    if (!(await checkPw(u, b.old || ""))) return json(res, 400, { error: "Mot de passe actuel incorrect." });
    if (String(b.password || "").length < 8) return json(res, 400, { error: "Nouveau mot de passe : 8 caractères minimum." });
    const hp = await hashPw(b.password);
    const all = await updateJSON(USERS, {}, (a) => { Object.assign(a[u.id], hp, { sv: (a[u.id].sv || 0) + 1, mustChange: false }); }, "comptes : mot de passe changé");
    log(u, "mot de passe changé", u.email);
    return json(res, 200, { user: publicUser(all[u.id]) }, { "Set-Cookie": cookieFor(all[u.id]) });
  }
  if (r[0] === "profile" && M === "POST") {
    const b = await readJson(req);
    await updateJSON(USERS, {}, (a) => { a[u.id].name = String(b.name || "").slice(0, 40); }, "comptes : profil");
    return json(res, 200, { ok: true });
  }

  /* --- administration --- */
  if (r[0] === "admin") {
    if (u.role !== "admin") return json(res, 403, { error: "Réservé à l'administrateur." });
    if (r[1] === "users" && r.length === 2 && M === "GET") {
      const users = await readJSON(USERS, {}), idx = await readJSON(INDEX, {});
      const count = {}; for (const e of Object.values(idx)) count[e.owner] = (count[e.owner] || 0) + 1;
      return json(res, 200, { users: Object.values(users).map((x) => ({ id: x.id, email: x.email, name: x.name || "", role: x.role, disabled: !!x.disabled, created: x.created, lastLogin: x.lastLogin || null, calendars: count[x.id] || 0, self: x.id === u.id })).sort((a, b) => String(a.created).localeCompare(String(b.created))) });
    }
    if (r[1] === "users" && r.length === 2 && M === "POST") {
      const b = await readJson(req); const email = String(b.email || "").trim().toLowerCase();
      if (!EMAIL_RE.test(email)) return json(res, 400, { error: "Adresse e-mail invalide." });
      const users = await readJSON(USERS, {}); if (Object.values(users).some((y) => y.email === email)) return json(res, 409, { error: "Un compte existe déjà avec cette adresse." });
      const pw = tempPassword(), id = crypto.randomUUID(), hp = await hashPw(pw);
      await updateJSON(USERS, {}, (a) => { a[id] = { id, email, name: String(b.name || "").slice(0, 40), ...hp, sv: 0, role: b.role === "admin" ? "admin" : "user", mustChange: true, created: new Date().toISOString() }; }, "comptes : création par l'admin");
      log(u, "compte créé", email);
      return json(res, 200, { ok: true, password: pw });
    }
    if (r[1] === "users" && r.length === 3 && M === "POST") {
      const b = await readJson(req); const users = await readJSON(USERS, {}); const t = users[r[2]];
      if (!t) return json(res, 404, { error: "Compte introuvable." });
      if (t.id === u.id && ["disable", "demote", "delete"].includes(b.action)) return json(res, 400, { error: "Tu ne peux pas faire ça sur ton propre compte." });
      let extra = {};
      if (b.action === "delete") {
        const idx = await readJSON(INDEX, {});
        if (Object.values(idx).some((e) => e.owner === t.id)) {
          if (!b.transfer) return json(res, 400, { error: "Ce compte a des calendriers. Transfère-les d'abord." });
          for (const id of Object.keys(idx).filter((k) => idx[k].owner === t.id)) { const cal = await getCal(id); if (cal) { cal.owner = u.id; await saveCal(cal, "transfert de " + t.email); } }
        }
        await updateJSON(USERS, {}, (a) => { delete a[t.id]; }, "comptes : suppression");
        log(u, "compte supprimé", t.email);
        return json(res, 200, { ok: true });
      }
      if (b.action === "reset") { const pw = tempPassword(); extra.password = pw; const hp = await hashPw(pw); await updateJSON(USERS, {}, (a) => { Object.assign(a[t.id], hp, { sv: (a[t.id].sv || 0) + 1, mustChange: true }); }, "comptes : réinitialisation"); log(u, "mot de passe réinitialisé", t.email); return json(res, 200, { ok: true, ...extra }); }
      const ch = { disable: { disabled: true }, enable: { disabled: false }, promote: { role: "admin" }, demote: { role: "user" } }[b.action];
      if (!ch) return json(res, 400, { error: "Action inconnue." });
      await updateJSON(USERS, {}, (a) => { Object.assign(a[t.id], ch); if (b.action === "disable") a[t.id].sv = (a[t.id].sv || 0) + 1; }, "comptes : " + b.action);
      log(u, { disable: "compte désactivé", enable: "compte réactivé", promote: "nommé admin", demote: "retiré des admins" }[b.action], t.email);
      return json(res, 200, { ok: true });
    }
    if (r[1] === "log" && M === "GET") return json(res, 200, { log: await readJSON(LOG, []) });
    if (r[1] === "settings" && M === "PUT") {
      const b = await readJson(req);
      await updateJSON(SETTINGS, { signup: true }, (s) => { s.signup = !!b.signup; }, "réglages");
      log(u, b.signup ? "inscriptions ouvertes" : "inscriptions fermées");
      return json(res, 200, { ok: true });
    }
    if (r[1] === "settings" && M === "GET") return json(res, 200, { settings, storage: store.name });
    return json(res, 404, { error: "introuvable" });
  }

  /* --- calendriers --- */
  if (r[0] === "calendars" && r.length === 1) {
    if (M === "GET") {
      const idx = await readJSON(INDEX, {}), users = await readJSON(USERS, {});
      const all = u.role === "admin" && new URL(req.url, "http://x").searchParams.get("all") === "1";
      const reacts = {};
      const list = Object.entries(idx).filter(([, e]) => all || e.owner === u.id).map(([id, e]) => ({ id, ...e, ownerEmail: (users[e.owner] || {}).email || "(compte supprimé)", mine: e.owner === u.id }));
      for (const c of list) reacts[c.id] = (await readJSON(reactPath(c.id), [])).length;
      list.forEach((c) => { c.replies = reacts[c.id]; });
      list.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
      return json(res, 200, { calendars: list });
    }
    if (M === "POST") {
      const b = await readJson(req);
      const cal = { id: crypto.randomUUID(), slug: newSlug(), owner: u.id, created: new Date().toISOString(), data: { ...defaultData(), to: String(b.to || "").slice(0, 80), from: u.name || "" } };
      await saveCal(cal, "nouveau calendrier");
      log(u, "calendrier créé", "Pour " + (cal.data.to || "…"));
      return json(res, 200, { calendar: cal });
    }
  }
  if (r[0] !== "calendars") return json(res, 404, { error: "introuvable" });
  const cal = await getCal(r[1] || "");
  if (!canEdit(u, cal)) return json(res, 404, { error: "introuvable" });
  const label = "Pour " + (cal.data.to || "…");
  const mediaMap = () => { const m = {}; for (const c of Object.values(cal.data.cases || {})) for (const p of mediaPaths(c)) m[p] = ADMIN_PATH + "/m/" + cal.id + "/" + path.basename(p); return m; };
  if (r.length === 2) {
    if (M === "GET") { const users = await readJSON(USERS, {}); return json(res, 200, { calendar: cal, media: mediaMap(), now: nowParts(), ownerEmail: (users[cal.owner] || {}).email || "" }); }
    if (M === "PUT") {
      const b = await readJson(req);
      if (!b.data || typeof b.data !== "object") return json(res, 400, { error: "données invalides" });
      if (b.rev != null && (cal.rev || 0) !== b.rev) return json(res, 409, { error: "Ce calendrier a été modifié ailleurs entre-temps. Recharge-le avant d'enregistrer, pour ne rien écraser.", rev: cal.rev || 0 });
      cal.rev = (cal.rev || 0) + 1;
      const before = new Set(); for (const c of Object.values(cal.data.cases || {})) mediaPaths(c).forEach((p) => before.add(p));
      cal.data = b.data;
      // les médias doivent appartenir à ce calendrier
      for (const c of Object.values(cal.data.cases || {})) for (const k of ["photo", "video", "audio"]) if (c[k] && !String(c[k]).startsWith(`media/${cal.id}/`)) c[k] = "";
      await saveCal(cal, "maj " + label);
      const after = new Set(); for (const c of Object.values(cal.data.cases || {})) mediaPaths(c).forEach((p) => after.add(p));
      for (const p of before) if (!after.has(p)) removeFile(p, "média retiré").catch(() => {});
      log(u, "calendrier modifié", label + (cal.owner !== u.id ? " (admin)" : ""));
      return json(res, 200, { calendar: cal, media: mediaMap() });
    }
    if (M === "DELETE") {
      for (const p of await store.list("media/" + cal.id)) await removeFile(p, "suppression calendrier").catch(() => {});
      await removeFile(reactPath(cal.id), "suppression calendrier").catch(() => {});
      await removeFile(calPath(cal.id), "suppression calendrier");
      await updateJSON(INDEX, {}, (idx) => { delete idx[cal.id]; }, "index : suppression");
      log(u, "calendrier supprimé", label);
      return json(res, 200, { ok: true });
    }
  }
  if (r[2] === "slug" && M === "POST") { cal.slug = newSlug(); await saveCal(cal, "nouveau lien"); log(u, "lien changé", label); return json(res, 200, { calendar: cal }); }
  if (r[2] === "owner" && M === "POST" && u.role === "admin") {
    const b = await readJson(req); const users = await readJSON(USERS, {}); const t = Object.values(users).find((x) => x.email === String(b.email || "").trim().toLowerCase());
    if (!t) return json(res, 404, { error: "Aucun compte avec cette adresse." });
    cal.owner = t.id; await saveCal(cal, "transfert"); log(u, "calendrier transféré à " + t.email, label);
    return json(res, 200, { ok: true });
  }
  if (r[2] === "upload" && M === "POST") {
    const type = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "audio/webm": "weba", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/mpeg": "mp3", "audio/ogg": "ogg", "audio/wav": "wav" }[type];
    if (!ext) return json(res, 415, { error: "Format non pris en charge (" + (type || "inconnu") + ")." });
    const buf = await readBody(req, MAX_UPLOAD);
    const name = crypto.randomBytes(8).toString("hex") + "." + ext, p = `media/${cal.id}/${name}`;
    await store.putBuf(p, buf, "média " + label);
    return json(res, 200, { path: p, url: ADMIN_PATH + "/m/" + cal.id + "/" + name });
  }
  if (r[2] === "reactions" && M === "GET") return json(res, 200, { reactions: (await readJSON(reactPath(cal.id), [])).map((x) => ({ day: x.day, emoji: x.emoji, text: x.text, created_at: x.at })).sort((a, b) => a.day - b.day || String(a.created_at).localeCompare(String(b.created_at))) });
  return json(res, 404, { error: "introuvable" });
}

/* ---------- serveur ---------- */
const server = http.createServer(async (req, res) => {
  try {
    const p = new URL(req.url, "http://x").pathname;
    if (p === "/healthz") return send(res, 200, "ok");
    if (p === "/" && req.method === "GET") return html(res, PAGES.home);
    if (p.startsWith("/static/")) { const f = p.slice(8); if (!STATIC[f]) return notFound(res);
      /* revalidation à chaque ouverture (ETag) : une mise à jour arrive tout de suite, sans retélécharger si rien n'a changé */
      const et = '"' + crypto.createHash("sha1").update(STATIC[f]).digest("hex").slice(0, 16) + '"';
      if (req.headers["if-none-match"] === et) return send(res, 304, "", MIME[path.extname(f)], { ETag: et, "Cache-Control": "no-cache" });
      return send(res, 200, STATIC[f], MIME[path.extname(f)] || "application/octet-stream", { ETag: et, "Cache-Control": "no-cache" }); }
    if (p === ADMIN_PATH || p.startsWith(ADMIN_PATH + "/")) return await handleAdmin(req, res, p.slice(ADMIN_PATH.length).split("/").filter(Boolean));
    return await handlePublic(req, res, p.split("/").filter(Boolean));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, e.code === 413 ? 413 : 500, { error: e.code === 413 ? "Fichier trop lourd (25 Mo max)." : "Erreur du serveur." });
  }
});
ensureAdmin().catch((e) => console.error("Compte admin :", e.message)).finally(() => {
  server.listen(PORT, () => console.log(`Calendrier Câlin sur le port ${PORT} · stockage : ${store.name}`));
});
