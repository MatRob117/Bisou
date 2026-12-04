/* Calendrier Câlin — rendu du calendrier, partagé par la page publique et l'aperçu admin */
(function () {
"use strict";
var COLORS = ["#d63a63","#c8942e","#3f7d5c","#7b4bb7","#2f6fb3","#d9653b","#b3203f","#3d8c87"];
var TYPES = [["mot","Mot doux"],["photo","Photo"],["video","Vidéo"],["vocal","Vocal"],["musique","Musique"],["bon","Bon pour"],["enigme","Énigme"],["carte","Carte cadeau"]];
var SEAL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ffe3ea" d="M12 21s-7.5-4.6-9.5-9.2C1 8.2 3.4 4.5 7 4.5c2 0 3.6 1.2 5 3 1.4-1.8 3-3 5-3 3.6 0 6 3.7 4.5 7.3C19.5 16.4 12 21 12 21z"/></svg>';
var MASCOT = '<svg viewBox="0 0 120 110" aria-hidden="true"><ellipse cx="60" cy="104" rx="30" ry="5" fill="#0004"/><path d="M60 98C30 80 10 62 10 38 10 20 24 8 40 8c9 0 16 5 20 12 4-7 11-12 20-12 16 0 30 12 30 30 0 24-20 42-50 60z" fill="#ff6f91"/><path d="M28 22c-6 4-9 10-8 18" stroke="#fff8" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="44" cy="44" r="5" fill="#2b1520"/><circle cx="76" cy="44" r="5" fill="#2b1520"/><circle cx="46" cy="42" r="1.6" fill="#fff"/><circle cx="78" cy="42" r="1.6" fill="#fff"/><ellipse cx="34" cy="56" rx="7" ry="4" fill="#ff9bb3"/><ellipse cx="86" cy="56" rx="7" ry="4" fill="#ff9bb3"/><path d="M53 58c2-4 6-4 7 0 1-4 5-4 7 0-2 5-5 7-7 8-2-1-5-3-7-8z" fill="#b3203f"/></svg>';

function h(t, a) {
  var e = document.createElement(t);
  if (a) for (var n in a) { var v = a[n]; if (v == null || v === false) continue;
    if (n === "class") e.className = v; else if (n === "style") e.style.cssText = v;
    else if (n === "svg") e.innerHTML = v; else if (n.slice(0, 2) === "on") e.addEventListener(n.slice(2), v);
    else e.setAttribute(n, v === true ? "" : v); }
  for (var i = 2; i < arguments.length; i++) add(e, arguments[i]);
  return e;
}
function add(e, c) { if (c == null || c === false) return; if (Array.isArray(c)) { c.forEach(function (x) { add(e, x); }); return; } e.append(c.nodeType ? c : document.createTextNode(String(c))); }
function toast(m) { var t = h("div", { class: "toast", role: "status" }, m); document.body.append(t); setTimeout(function () { t.remove(); }, 3200); }
/* https, blob, ou chemin du même site (/m/…) ; jamais « // » (autre site) ni « \ » */
function safeUrl(u) { u = String(u || ""); return /^https:\/\//.test(u) || /^blob:/.test(u) || /^\/(?![\/\\])/.test(u) ? u : ""; }
function typeLabel(t) { for (var i = 0; i < TYPES.length; i++) if (TYPES[i][0] === t) return TYPES[i][1]; return ""; }
function defaultDoor(d) { return { color: COLORS[(d - 1) % COLORS.length], shape: "arch", sticker: "" }; }
function chime() { try { var A = window.AudioContext || window.webkitAudioContext; var ac = new A(); [784, 1047, 1319, 1568].forEach(function (f, i) { var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .11; o.type = "sine"; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + 1.3); o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 1.4); }); } catch (e) {} }
function buzz(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }
function copy(text, el) { try { navigator.clipboard.writeText(text).then(function () { toast("Copié"); }, function () { sel(el); }); } catch (e) { sel(el); } }
function sel(el) { try { var r = document.createRange(); r.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(r); toast("Texte sélectionné, copie-le"); } catch (e) {} }
var LS = { get: function (k, d) { try { var v = localStorage.getItem("cc-" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem("cc-" + k, JSON.stringify(v)); } catch (e) {} } };

function doorEl(d, door, state, onclick, extra) {
  door = door || defaultDoor(d);
  return h("button", { class: "door s-" + (door.shape || "arch") + (state ? " " + state : ""), style: "--c:" + (door.color || COLORS[0]), onclick: onclick, "aria-label": "Case " + d, type: "button" },
    h("span", { class: "face" }, door.sticker ? h("span", { class: "stk", "aria-hidden": "true" }, door.sticker) : null, h("span", { class: "num" }, d), extra || null));
}

/* provider: { meta, day(d), guess(d,a), gifts(), react(d,p)|null, opened:{get(),set(d)}, preview:bool } */
function renderCalendar(root, P) {
  var M = P.meta;
  root.replaceChildren();
  root.classList.toggle("comfort", !!M.comfort);
  var n = M.now, hour = M.hour || 0;
  var today = Date.UTC(n.y, n.m - 1, n.d), first = Date.UTC(M.year, 11, 1);
  var diff = Math.round((first - today) / 864e5);
  var before = diff > 0 || (diff === 0 && n.h < hour);
  var allOpen = M.days.every(function (x) { return x.unlocked; });
  root.append(h("header", { class: "hero" },
    h("div", { class: "eyebrow" }, "Calendrier de l'Avent"),
    h("h1", null, M.to ? "Pour " + M.to : "Pour toi"),
    M.from ? h("div", { class: "from" }, "de la part de " + M.from) : null,
    h("div", { class: "countdown" }, before ? (diff <= 1 ? "Première case " + (diff === 0 ? "aujourd'hui" : "demain") + " à " + hour + " h" : "Première case dans " + diff + " jours, le 1er décembre à " + hour + " h") : allOpen ? "Toutes les cases sont ouvertes. Joyeux Noël !" : "Une nouvelle case chaque matin à " + hour + " h")));
  var opened = P.opened.get();
  var g = h("div", { class: "doors" });
  M.days.forEach(function (x) {
    var d = x.d, op = !!opened[d], state = !x.unlocked ? "locked" : op ? "done" : "ready";
    var extra = state === "ready" ? [h("span", { class: "seal", svg: SEAL })] : state === "done" ? [h("span", { class: "tick" }, typeLabel(x.type))] : [h("span", { class: "lab" }, d + " déc.")];
    g.append(doorEl(d, x.door, state, function () {
      if (!x.unlocked) { toast("Patience… elle s'ouvre le " + d + " décembre à " + hour + " h."); return; }
      openCase(root, P, x, op);
    }, extra));
  });
  root.append(g);
  if (Object.keys(opened).length) {
    root.append(h("div", { style: "text-align:center;margin-top:20px" }, h("button", { class: "btn ghost", type: "button", onclick: function () { showGifts(P); } }, "Mes cadeaux")));
  }
}

function showGifts(P) {
  var scrim = h("div", { class: "scrim", onclick: function (e) { if (e.target === scrim) scrim.remove(); } });
  var g = h("div", { class: "gifts" }, h("p", { class: "muted" }, "Chargement…"));
  var sheet = h("div", { class: "sheet", role: "dialog", "aria-label": "Mes cadeaux" },
    h("div", { class: "sheet-head" }, h("h2", { style: "font-size:24px" }, "Mes cadeaux"), h("button", { class: "x", type: "button", onclick: function () { scrim.remove(); }, "aria-label": "Fermer" }, "×")), g);
  scrim.append(sheet); document.body.append(scrim);
  var opened = P.opened.get();
  P.gifts().then(function (list) {
    list = list.filter(function (x) { return opened[x.d]; });
    g.replaceChildren();
    if (!list.length) g.append(h("p", { class: "muted" }, "Tes bons et cartes cadeaux apparaîtront ici quand tu les auras découverts."));
    list.forEach(function (x) { g.append(giftBlock(x, x.d)); });
  }, function () { g.replaceChildren(h("p", { class: "muted" }, "Impossible de charger tes cadeaux pour le moment.")); });
}
function giftBlock(c, d) {
  if (c.type === "bon") return h("div", { class: "coupon" }, h("span", { class: "k" }, "BON POUR"), h("span", { class: "v" }, c.bon), d ? h("span", { class: "muted", style: "font-size:12px" }, "Case du " + d + " décembre") : null);
  var code = h("div", { class: "code" }, c.code);
  return h("div", { class: "gift" }, h("strong", null, c.giftName || "Carte cadeau"), code, h("button", { class: "btn", type: "button", style: "justify-self:start;background:#fff;color:#5a3a08", onclick: function () { copy(c.code, code); } }, "Copier le code"), d ? h("span", { style: "font-size:12px;opacity:.85" }, "Case du " + d + " décembre") : null);
}

function openCase(root, P, x, replay) {
  var d = x.d, dr = x.door || defaultDoor(d);
  var stage = h("div", { class: "stage", role: "dialog", "aria-label": "Case du " + d + " décembre" });
  function close() { stage.remove(); renderCalendar(root, P); }
  var closeBtn = h("button", { class: "close", type: "button", "aria-label": "Fermer", onclick: close }, "×");
  stage.append(closeBtn); document.body.append(stage);
  var contentP = P.day(d);
  if (replay) { reveal(); return; }
  var big = h("div", { class: "bigdoor trem s-" + (dr.shape || "arch"), style: "--c:" + dr.color },
    h("div", { class: "inside" }),
    h("div", { class: "leaf" }, dr.sticker ? h("span", { class: "leafstk", "aria-hidden": "true" }, dr.sticker) : null, h("span", { class: "num" }, d), h("span", { class: "seal", svg: SEAL })));
  var comfort = !!P.meta.comfort, R = 44, C = 2 * Math.PI * R;
  var ring = h("span", { svg: '<svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="' + R + '" stroke="#fff3"/><circle class="p" cx="48" cy="48" r="' + R + '" stroke="#f2cf7a" stroke-dasharray="' + C + '" stroke-dashoffset="' + C + '" stroke-linecap="round"/></svg>' });
  var hold = h("button", { class: "hold", type: "button" }, ring, comfort ? "Touche" : "Maintiens");
  var hint = h("div", { class: "hint" }, comfort ? "Touche le bouton pour ouvrir ta case" : "Garde le doigt appuyé pour briser le sceau");
  stage.append(h("div", { class: "hint" }, d + " décembre"), big, hold, hint);
  var raf = 0, start = 0, done = false, DUR = 1100, pc = ring.querySelector(".p");
  function step(t) { if (!start) start = t; var prog = Math.min(1, (t - start) / DUR); pc.setAttribute("stroke-dashoffset", C * (1 - prog)); if (prog >= 1) { finish(); return; } raf = requestAnimationFrame(step); }
  function down(e) { if (done) return; e.preventDefault(); if (comfort) { finish(); return; } start = 0; buzz(10); raf = requestAnimationFrame(step); }
  function up() { if (done || comfort) return; cancelAnimationFrame(raf); pc.setAttribute("stroke-dashoffset", C); }
  hold.addEventListener("pointerdown", down); hold.addEventListener("pointerup", up); hold.addEventListener("pointerleave", up); hold.addEventListener("pointercancel", up);
  hold.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  hold.addEventListener("keydown", function (e) { if (e.key === " " || e.key === "Enter") { e.preventDefault(); finish(); } });
  function finish() {
    if (done) return; done = true; cancelAnimationFrame(raf); hold.remove(); hint.remove();
    big.classList.remove("trem"); big.classList.add("crack"); buzz([20, 40, 30]);
    setTimeout(function () { big.classList.add("open"); chime(); var f = h("div", { class: "flash" }); document.body.append(f); setTimeout(function () { f.remove(); }, 950); }, 420);
    setTimeout(function () { P.opened.set(d); stage.replaceChildren(closeBtn); reveal(); }, 1400);
  }
  function reveal() {
    stage.append(h("div", { class: "mascot", svg: MASCOT }));
    var r = h("div", { class: "reveal" }, h("div", { class: "content" }, h("p", { class: "muted" }, "Ta surprise arrive…")));
    stage.append(r);
    contentP.then(function (c) {
      r.replaceChildren(contentEl(c, P));
      if (P.react) r.append(reactBox(d, P));
      r.append(h("button", { class: "btn gold", type: "button", style: "justify-self:center", onclick: close }, "Retour au calendrier"));
    }, function () {
      r.replaceChildren(h("div", { class: "content" }, h("p", null, "Impossible d'ouvrir cette case pour le moment. Vérifie ta connexion et réessaie.")), h("button", { class: "btn gold", type: "button", style: "justify-self:center", onclick: close }, "Retour"));
    });
  }
}

function contentEl(c, P) {
  var d = c.d;
  var box = h("div", { class: "content" }, h("div", { class: "day" }, d + " décembre"));
  var body = h("div", { style: "display:grid;gap:12px" });
  var ephKey = (P.key || "") + "eph-" + d;
  if (c.eph && !P.preview && LS.get(ephKey, 0)) { box.append(h("p", { class: "muted" }, "Cette case était éphémère. Son contenu s'est envolé, mais le souvenir reste.")); return box; }
  var textUsed = false, txt = c.text ? h("p", { class: c.hand ? "hand" : "" }, c.text) : null;
  switch (c.type) {
    case "photo": var src = safeUrl(c.photo); if (src) { if ((c.photoStyle || "polaroid") === "polaroid") { body.append(h("figure", { class: "polaroid" }, h("img", { src: src, alt: "" }), c.text ? h("figcaption", { class: "hand" }, c.text) : null)); textUsed = true; } else body.append(h("img", { class: "fullimg", src: src, alt: "" })); } break;
    case "video": var v = safeUrl(c.video); if (v) body.append(h("video", { src: v, controls: true, playsinline: true })); break;
    case "vocal": var a = safeUrl(c.audio); if (a) { var au = h("audio", { src: a, controls: true }); body.append(h("div", { class: "music" }, h("span", { class: "disc" }), h("div", { style: "flex:1;min-width:0;display:grid;gap:6px" }, h("strong", null, "Un message vocal pour toi"), au))); setTimeout(function () { var p = au.play(); if (p && p.catch) p.catch(function () {}); }, 300); } break;
    case "musique": var u = safeUrl(c.url); body.append(h("div", { class: "music" }, h("span", { class: "disc" }), h("div", { style: "display:grid;gap:6px;min-width:0" }, h("strong", null, c.urlLabel || "Une chanson pour toi"), u ? h("a", { class: "btn", href: u, target: "_blank", rel: "noopener noreferrer", style: "justify-self:start;text-decoration:none" }, "Écouter") : null))); break;
    case "bon": if (c.bon) body.append(giftBlock(c, 0)); break;
    case "carte": if (c.code) body.append(giftBlock(c, 0)); break;
    case "enigme": if (c.q) body.append(enigma(c, P)); break;
  }
  if (txt && !textUsed) body.append(txt);
  if (!body.childNodes.length) body.append(h("p", { class: "hand" }, "Un câlin rien que pour toi, aujourd'hui."));
  box.append(body);
  if (c.discreet) { var veil = h("button", { class: "veil", type: "button", onclick: function () { veil.remove(); } }, "Case discrète · touche pour révéler"); box.append(veil); }
  if (c.eph && !P.preview) {
    var left = 30, lab = h("div", { class: "eph" }, "Éphémère : disparaît dans 30 s"); box.append(lab); LS.set(ephKey, 1);
    var iv = setInterval(function () { left--; lab.textContent = "Éphémère : disparaît dans " + left + " s"; if (left <= 0 || !box.isConnected) { clearInterval(iv); if (box.isConnected) { body.replaceChildren(h("p", { class: "muted" }, "Pfiou, envolée.")); lab.remove(); } } }, 1000);
  }
  return box;
}

function enigma(c, P) {
  var d = c.d, wrap = h("div", { style: "display:grid;gap:10px" });
  var solvedKey = (P.key || "") + "solved-" + d;
  var q = function () { return h("strong", { style: "font-family:var(--f-display);font-size:20px;font-weight:400" }, c.q); };
  function win(r) { if (!P.preview) LS.set(solvedKey, r); wrap.replaceChildren(q(), h("div", { class: "coupon" }, h("span", { class: "k" }, "TROUVÉ : " + String(r.answer || "").toUpperCase()), h("span", { class: "v", style: "font-size:19px" }, r.reward || "Bravo !"))); }
  var saved = !P.preview && LS.get(solvedKey, null);
  if (saved) { setTimeout(function () { win(saved); }); return wrap; }
  var result = h("div");
  var input = h("input", { class: "inp", id: "enigma-" + d, placeholder: "Ta réponse", autocomplete: "off", onkeydown: function (e) { if (e.key === "Enter") check(); } });
  var btn = h("button", { class: "btn", type: "button", onclick: check }, "Valider");
  function check() {
    if (!input.value.trim()) return; btn.disabled = true;
    P.guess(d, input.value).then(function (r) { btn.disabled = false; if (r.ok) { buzz(30); chime(); win(r); } else result.replaceChildren(h("p", { class: "muted", style: "margin:0" }, "Pas tout à fait… essaie encore.")); },
      function () { btn.disabled = false; result.replaceChildren(h("p", { class: "muted", style: "margin:0" }, "Vérification impossible, réessaie.")); });
  }
  var hintEl = c.hint ? h("button", { class: "chip", type: "button", onclick: function () { hintEl.replaceWith(h("p", { class: "muted", style: "margin:0" }, "Indice : " + c.hint)); } }, "Un indice ?") : null;
  wrap.append(q(), c.mask ? h("div", { class: "mask", "aria-label": "Lettres à trouver" }, c.mask.replace(/ /g, "  ")) : null, h("div", { class: "row", style: "flex-wrap:nowrap" }, input, btn), result, hintEl);
  return wrap;
}

function reactBox(d, P) {
  var EMO = ["❤️", "🥹", "😂", "😘", "🎉"];
  var key = (P.key || "") + "react-" + d, mine = LS.get(key, {});
  var box = h("div", { class: "react" }, h("strong", null, "Réponds" + (P.meta.from ? " à " + P.meta.from : "")));
  var txt = h("input", { class: "inp", id: "react-" + d, placeholder: "Un petit mot en retour…", maxlength: 500 });
  var row = h("div", { class: "row" }, EMO.map(function (e) { return h("button", { class: "emo", type: "button", "aria-pressed": String(mine.emoji === e), "aria-label": "Réagir " + e, onclick: function () { mine.emoji = e; row.querySelectorAll(".emo").forEach(function (b) { b.setAttribute("aria-pressed", String(b.textContent === e)); }); } }, e); }));
  var send = h("button", { class: "btn gold", type: "button", onclick: function () {
    var t = txt.value.trim(); if (!mine.emoji && !t) return; send.disabled = true;
    P.react(d, { emoji: mine.emoji || "", text: t }).then(function () { LS.set(key, { emoji: mine.emoji }); txt.value = ""; send.textContent = "Envoyé"; toast("Ta réponse est partie"); setTimeout(function () { send.disabled = false; send.textContent = "Envoyer"; }, 2500); },
      function () { send.disabled = false; toast("Réponse impossible pour le moment."); });
  } }, "Envoyer");
  box.append(row, h("div", { class: "row", style: "flex-wrap:nowrap" }, txt, send));
  return box;
}

window.CC = { h: h, toast: toast, doorEl: doorEl, renderCalendar: renderCalendar, openCase: openCase, COLORS: COLORS, TYPES: TYPES, typeLabel: typeLabel, defaultDoor: defaultDoor, MASCOT: MASCOT, LS: LS, copy: copy };
})();
