// Calendrier Câlin — serveur sans dépendance (Node 20+)
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const PORT = +process.env.PORT || 3000;
const SB_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_KEY || "";
const ADMIN_PATH = "/" + String(process.env.ADMIN_PATH || "").replace(/^\/+|\/+$/g, "");
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const TZ = process.env.TZ_CAL || "Europe/Paris";
const BUCKET = "media";
const MAX_UPLOAD = 50 * 1024 * 1024;

if (!SB_URL || !SB_KEY || ADMIN_PATH.length < 9 || ADMIN_PASSWORD.length < 8) {
  console.error("Variables manquantes : SUPABASE_URL, SUPABASE_SERVICE_KEY, ADMIN_PATH (8 caractères min.), ADMIN_PASSWORD (8 caractères min.)");
  process.exit(1);
}

/* ---------- fichiers statiques ---------- */
const PUB = path.join(__dirname, "public");
const read = (f) => fs.readFileSync(path.join(PUB, f));
const PAGES = { public: read("public.html"), admin: Buffer.from(read("admin.html").toString("utf8").replace("__ADMIN__", ADMIN_PATH)) };
const ADMIN_JS = read("admin.js");
const STATIC = {};
for (const f of fs.readdirSync(path.join(PUB, "static"))) STATIC[f] = read("static/" + f);
const MIME = { ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml" };

/* ---------- Supabase ---------- */
async function sb(p, opt = {}) {
  const r = await fetch(SB_URL + "/rest/v1/" + p, {
    method: opt.method || "GET",
    headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json", Prefer: "return=representation" },
    body: opt.body ? JSON.stringify(opt.body) : undefined,
  });
  const t = await r.text();
  if (!r.ok) throw new Error("supabase " + r.status + " " + t.slice(0, 200));
  return t ? JSON.parse(t) : null;
}
async function storageUpload(p, buf, type) {
  const r = await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${p}`, {
    method: "POST", headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": type, "x-upsert": "true" }, body: buf,
  });
  if (!r.ok) throw new Error("upload " + r.status + " " + (await r.text()).slice(0, 200));
}
async function storageSign(paths) {
  paths = [...new Set(paths.filter(Boolean))];
  if (!paths.length) return {};
  const r = await fetch(`${SB_URL}/storage/v1/object/sign/${BUCKET}`, {
    method: "POST", headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 6 * 3600, paths }),
  });
  if (!r.ok) return {};
  const out = {};
  for (const x of await r.json()) if (x.signedURL) out[x.path] = SB_URL + "/storage/v1" + x.signedURL;
  return out;
}
async function storageDelete(prefixes) {
  if (!prefixes.length) return;
  await fetch(`${SB_URL}/storage/v1/object/${BUCKET}`, {
    method: "DELETE", headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes }),
  }).catch(() => {});
}
async function storageList(prefix) {
  const r = await fetch(`${SB_URL}/storage/v1/object/list/${BUCKET}`, {
    method: "POST", headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ prefix, limit: 1000 }),
  });
  return r.ok ? (await r.json()).map((o) => prefix + "/" + o.name) : [];
}

/* ---------- temps ---------- */
function nowParts() {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const p = {};
  for (const x of f.formatToParts(new Date())) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute };
}
const stamp = (y, m, d, h) => ((y * 100 + m) * 100 + d) * 100 + h;
function isUnlocked(cal, day) {
  const n = nowParts();
  return stamp(n.y, n.m, n.d, n.h) >= stamp(cal.year || n.y, 12, day, cal.hour || 0);
}

/* ---------- helpers HTTP ---------- */
const SEC_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Frame-Options": "DENY",
};
function csp() {
  return `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: ${SB_URL}; media-src 'self' blob: ${SB_URL}; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`;
}
function send(res, code, body, type, extra) {
  res.writeHead(code, { ...SEC_HEADERS, "Content-Type": type || "text/plain; charset=utf-8", ...(extra || {}) });
  res.end(body);
}
const json = (res, code, obj, extra) => send(res, code, JSON.stringify(obj), "application/json; charset=utf-8", { "Cache-Control": "no-store", ...(extra || {}) });
const html = (res, buf) => send(res, 200, buf, "text/html; charset=utf-8", { "Content-Security-Policy": csp(), "Cache-Control": "no-store" });
const notFound = (res) => send(res, 404, "Page introuvable.");
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on("data", (c) => { n += c.length; if (n > limit) { reject(Object.assign(new Error("too_large"), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
async function readJson(req) { const b = await readBody(req, 2 * 1024 * 1024); try { return JSON.parse(b.toString("utf8") || "{}"); } catch { return {}; } }
const ip = (req) => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();

/* limite de débit simple en mémoire */
const buckets = new Map();
function limited(key, max, windowMs) {
  const t = Date.now(); const b = buckets.get(key) || { n: 0, t };
  if (t - b.t > windowMs) { b.n = 0; b.t = t; }
  b.n++; buckets.set(key, b);
  return b.n > max;
}
setInterval(() => { const t = Date.now(); for (const [k, b] of buckets) if (t - b.t > 3600e3) buckets.delete(k); }, 600e3).unref();

/* ---------- session admin ---------- */
const sign = (v) => crypto.createHmac("sha256", SECRET).update(v).digest("base64url");
function makeCookie() {
  const exp = String(Date.now() + 30 * 864e5);
  return `cc_admin=${exp}.${sign(exp)}; Path=${ADMIN_PATH}; HttpOnly; Secure; SameSite=Strict; Max-Age=${30 * 86400}`;
}
function isAdmin(req) {
  const m = /(?:^|;\s*)cc_admin=([^;]+)/.exec(req.headers.cookie || "");
  if (!m) return false;
  const [exp, mac] = m[1].split(".");
  if (!exp || !mac || +exp < Date.now()) return false;
  const a = Buffer.from(mac), b = Buffer.from(sign(exp));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function safeEq(a, b) {
  const x = crypto.createHash("sha256").update(String(a)).digest(), y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

/* ---------- données ---------- */
const SLUG_RE = /^[A-Za-z0-9_-]{6,40}$/;
const UUID_RE = /^[0-9a-f-]{36}$/;
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
async function calBySlug(slug) {
  if (!SLUG_RE.test(slug)) return null;
  const r = await sb(`calendars?slug=eq.${encodeURIComponent(slug)}&select=id,slug,data`);
  return r && r[0] ? r[0] : null;
}
async function calById(id) {
  if (!UUID_RE.test(id)) return null;
  const r = await sb(`calendars?id=eq.${id}&select=id,slug,data,created_at`);
  return r && r[0] ? r[0] : null;
}
const mediaPaths = (c) => [c.photo, c.video, c.audio].filter((p) => p && typeof p === "string" && !/^https?:/.test(p));
function caseFilled(c) { return !!(c && (c.text || c.photo || c.video || c.audio || c.url || c.bon || c.q || c.code)); }
const isHttps = (u) => /^https:\/\//.test(String(u || ""));

async function publicDay(cal, d) {
  const c = (cal.data.cases || {})[d] || {};
  const urls = await storageSign(mediaPaths(c));
  const out = {
    d, type: c.type || "mot", text: c.text || "", hand: !!c.hand, discreet: !!c.discreet, eph: !!c.eph,
    photoStyle: c.photoStyle || "polaroid",
  };
  if (c.photo) out.photo = urls[c.photo] || "";
  if (c.video) out.video = urls[c.video] || "";
  if (c.audio) out.audio = urls[c.audio] || "";
  if (out.type === "musique") { out.urlLabel = c.urlLabel || ""; out.url = isHttps(c.url) ? c.url : ""; }
  if (out.type === "bon") out.bon = c.bon || "";
  if (out.type === "carte") { out.giftName = c.giftName || ""; out.code = c.code || ""; }
  if (out.type === "enigme" && c.q) {
    out.q = c.q; out.hint = c.hint || "";
    out.mask = String(c.a || "").split("").map((ch, i) => (/\s/.test(ch) ? " " : i === 0 || !/[\p{L}\p{N}]/u.test(ch) ? ch : "_")).join("");
  }
  return out;
}

/* ---------- routes publiques ---------- */
async function handlePublic(req, res, url, parts) {
  // /c/:slug
  if (parts[0] === "c" && parts.length === 2 && req.method === "GET") {
    if (!SLUG_RE.test(parts[1])) return notFound(res);
    return html(res, PAGES.public);
  }
  if (parts[0] !== "api" || parts[1] !== "c") return notFound(res);
  const cal = await calBySlug(parts[2] || "");
  if (!cal) return json(res, 404, { error: "introuvable" });
  const D = cal.data || {};
  if (parts.length === 3 && req.method === "GET") {
    const n = nowParts();
    const days = [];
    for (let d = 1; d <= 24; d++) {
      const c = (D.cases || {})[d] || {};
      const un = isUnlocked(D, d);
      days.push({ d, door: c.door || null, unlocked: un, type: un ? c.type || "mot" : undefined });
    }
    return json(res, 200, { to: D.to || "", from: D.from || "", hour: D.hour || 0, year: D.year || n.y, comfort: !!D.comfort, now: n, days });
  }
  if (parts[3] === "gifts" && req.method === "GET") {
    const out = [];
    for (let d = 1; d <= 24; d++) {
      const c = (D.cases || {})[d];
      if (c && isUnlocked(D, d) && ((c.type === "bon" && c.bon) || (c.type === "carte" && c.code))) out.push({ d, type: c.type, bon: c.bon, giftName: c.giftName, code: c.code });
    }
    return json(res, 200, { gifts: out });
  }
  const d = +parts[4];
  if (parts[3] !== "d" || !(d >= 1 && d <= 24)) return json(res, 404, { error: "introuvable" });
  if (!isUnlocked(D, d)) return json(res, 403, { error: "verrouillée" });
  const c = (D.cases || {})[d] || {};
  if (parts.length === 5 && req.method === "GET") return json(res, 200, await publicDay(cal, d));
  if (parts[5] === "guess" && req.method === "POST") {
    if (limited("g:" + ip(req) + cal.id, 40, 600e3)) return json(res, 429, { error: "trop d'essais" });
    const b = await readJson(req);
    const ok = !!c.a && norm(b.answer) === norm(c.a) && norm(b.answer) !== "";
    return json(res, 200, ok ? { ok, answer: c.a, reward: c.reward || "Bravo !" } : { ok: false });
  }
  if (parts[5] === "react" && req.method === "POST") {
    if (limited("r:" + ip(req) + cal.id, 30, 3600e3)) return json(res, 429, { error: "trop de réponses" });
    const b = await readJson(req);
    const emoji = String(b.emoji || "").slice(0, 16), text = String(b.text || "").trim().slice(0, 500);
    if (!emoji && !text) return json(res, 400, { error: "vide" });
    await sb("reactions", { method: "POST", body: { calendar_id: cal.id, day: d, emoji, text } });
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { error: "introuvable" });
}

/* ---------- routes admin ---------- */
function defaultData() {
  const n = nowParts();
  return { year: n.m === 12 && n.d > 24 ? n.y + 1 : n.y, to: "", from: "", rel: "amour", tone: "tendre", hour: 8, comfort: false, cases: {} };
}
const newSlug = () => crypto.randomBytes(9).toString("base64url");

async function handleAdmin(req, res, url, sub) {
  if (sub.length === 0 && req.method === "GET") return html(res, PAGES.admin);
  if (sub.length === 1 && sub[0] === "admin.js" && req.method === "GET") return send(res, 200, ADMIN_JS, MIME[".js"], { "Cache-Control": "no-store" });
  if (sub[0] !== "api") return notFound(res);
  const route = sub.slice(1);

  if (route[0] === "login" && req.method === "POST") {
    if (limited("login:" + ip(req), 8, 900e3)) return json(res, 429, { error: "Trop de tentatives. Réessaie dans 15 minutes." });
    const b = await readJson(req);
    if (!safeEq(b.password || "", ADMIN_PASSWORD)) return json(res, 401, { error: "Mot de passe incorrect." });
    return json(res, 200, { ok: true }, { "Set-Cookie": makeCookie() });
  }
  if (route[0] === "logout" && req.method === "POST") return json(res, 200, { ok: true }, { "Set-Cookie": `cc_admin=; Path=${ADMIN_PATH}; Max-Age=0; HttpOnly; Secure; SameSite=Strict` });
  if (!isAdmin(req)) return json(res, 401, { error: "non connecté" });
  if (route[0] === "me") return json(res, 200, { ok: true, now: nowParts() });

  if (route[0] === "calendars" && route.length === 1) {
    if (req.method === "GET") {
      const rows = await sb("calendars?select=id,slug,data,created_at&order=created_at.desc");
      const counts = await sb("reactions?select=calendar_id");
      const cnt = {}; for (const r of counts || []) cnt[r.calendar_id] = (cnt[r.calendar_id] || 0) + 1;
      return json(res, 200, { calendars: rows.map((r) => ({ id: r.id, slug: r.slug, to: r.data.to || "", from: r.data.from || "", year: r.data.year, filled: Object.values(r.data.cases || {}).filter(caseFilled).length, replies: cnt[r.id] || 0 })) });
    }
    if (req.method === "POST") {
      const b = await readJson(req);
      const data = { ...defaultData(), to: String(b.to || "").slice(0, 80) };
      const r = await sb("calendars", { method: "POST", body: { slug: newSlug(), data } });
      return json(res, 200, { calendar: r[0] });
    }
  }
  const cal = route[0] === "calendars" ? await calById(route[1] || "") : null;
  if (!cal) return json(res, 404, { error: "introuvable" });

  if (route.length === 2) {
    if (req.method === "GET") {
      const paths = []; for (const c of Object.values(cal.data.cases || {})) paths.push(...mediaPaths(c));
      return json(res, 200, { calendar: cal, media: await storageSign(paths), now: nowParts() });
    }
    if (req.method === "PUT") {
      const b = await readJson(req);
      if (!b.data || typeof b.data !== "object") return json(res, 400, { error: "données invalides" });
      const r = await sb(`calendars?id=eq.${cal.id}`, { method: "PATCH", body: { data: b.data } });
      return json(res, 200, { calendar: r[0] });
    }
    if (req.method === "DELETE") {
      await storageDelete(await storageList(cal.id));
      await sb(`calendars?id=eq.${cal.id}`, { method: "DELETE" });
      return json(res, 200, { ok: true });
    }
  }
  if (route[2] === "slug" && req.method === "POST") {
    const r = await sb(`calendars?id=eq.${cal.id}`, { method: "PATCH", body: { slug: newSlug() } });
    return json(res, 200, { calendar: r[0] });
  }
  if (route[2] === "upload" && req.method === "POST") {
    const type = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "audio/webm": "webm", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/ogg": "ogg", "audio/wav": "wav", "audio/x-m4a": "m4a" }[type];
    if (!ext) return json(res, 415, { error: "Format non pris en charge (" + (type || "inconnu") + ")." });
    const buf = await readBody(req, MAX_UPLOAD);
    const p = `${cal.id}/${crypto.randomBytes(8).toString("hex")}.${ext}`;
    await storageUpload(p, buf, type);
    const urls = await storageSign([p]);
    return json(res, 200, { path: p, url: urls[p] || "" });
  }
  if (route[2] === "reactions" && req.method === "GET") {
    const rows = await sb(`reactions?calendar_id=eq.${cal.id}&select=day,emoji,text,created_at&order=day.asc,created_at.asc`);
    return json(res, 200, { reactions: rows });
  }
  return json(res, 404, { error: "introuvable" });
}

/* ---------- serveur ---------- */
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    const p = url.pathname;
    if (p === "/healthz") return send(res, 200, "ok");
    if (p.startsWith("/static/")) {
      const f = p.slice(8);
      if (!STATIC[f]) return notFound(res);
      return send(res, 200, STATIC[f], MIME[path.extname(f)] || "application/octet-stream", { "Cache-Control": "public, max-age=3600" });
    }
    if (p === ADMIN_PATH || p.startsWith(ADMIN_PATH + "/")) {
      return await handleAdmin(req, res, url, p.slice(ADMIN_PATH.length).split("/").filter(Boolean));
    }
    return await handlePublic(req, res, url, p.split("/").filter(Boolean));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, e.code === 413 ? 413 : 500, { error: e.code === 413 ? "Fichier trop lourd (50 Mo max)." : "Erreur du serveur." });
  }
});
server.listen(PORT, () => console.log("Calendrier Câlin sur le port " + PORT));
