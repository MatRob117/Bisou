(function () {
"use strict";
var h = CC.h, toast = CC.toast, root = document.getElementById("app");
var BASE = location.pathname.replace(/\/+$/, "").replace(/\/admin\.js$/, ""), API = BASE + "/api";
var SHAPES = [["arch","Arche"],["square","Carrée"],["round","Ronde"],["ticket","Ticket"]];
var STICKERS = ["","❄️","⭐","🎄","🎁","💌","🦌","🍪","☃️","🔔","🥐","🔑","❤️","🌙"];
var RELS = [["amour","Mon amour"],["maman","Ma maman"],["papa","Mon papa"],["grands-parents","Mes grands-parents"],["enfant","Mon enfant"],["ami","Un·e ami·e"]];
var TONES = [["tendre","Tendre"],["drole","Drôle"],["poetique","Poétique"],["complice","Complice"]];
var IDEAS = {
 amour:{tendre:["Le souvenir de notre premier rendez-vous, raconté de mon côté.","Bon pour : une soirée sans téléphone, rien que nous deux.","Trois choses que tu fais sans t'en rendre compte et que j'adore.","Bon pour : un massage de vingt minutes, minuté par toi."],drole:["Bon pour : gagner une dispute, au choix, sans discuter.","Le classement officiel de tes ronflements cette année.","Bon pour : je fais la vaisselle trois soirs d'affilée."],poetique:["Une phrase que j'ai écrite en pensant à toi, ce matin.","La chanson qui passait quand j'ai compris que je t'aimais."],complice:["Énigme : où aura lieu notre rendez-vous secret samedi ?","Bon pour : un dîner où c'est toi qui choisis tout."]},
 maman:{tendre:["Merci pour les goûters du mercredi, je m'en souviens encore.","Bon pour : un après-midi rien qu'à nous deux."],drole:["Bon pour : je t'appelle sans que tu aies à me le rappeler.","Les phrases que tu disais tout le temps et que je répète maintenant."],poetique:["Ce que ta voix au téléphone me fait les jours gris."],complice:["Énigme : quel est le plat que je rate à chaque fois ?"]},
 papa:{tendre:["Merci de m'avoir appris à faire du vélo sans les petites roues.","Bon pour : une balade ensemble, ton itinéraire."],drole:["Le top 3 de tes blagues les plus nulles (je les adore).","Bon pour : je ne touche pas au thermostat pendant une semaine."],poetique:["Ce que j'ai appris en te regardant bricoler."],complice:["Énigme : quelle voiture avions-nous quand j'avais 6 ans ?"]},
 "grands-parents":{tendre:["Une photo de toute la famille réunie.","Bon pour : un déjeuner du dimanche, c'est moi qui cuisine.","Je pense fort à vous ce matin."],drole:["Le jeu de cartes où vous gagnez toujours : revanche à Noël !"],poetique:["Les vacances chez vous, telles que je m'en souviens."],complice:["Énigme : dans quelle ville vous êtes-vous rencontrés ?"]},
 enfant:{tendre:["Bon pour : une histoire en plus ce soir.","Je suis fier de toi, et voilà pourquoi."],drole:["Bon pour : une bataille de chatouilles géante.","Bon pour : choisir le dessert du dîner."],poetique:["Une petite chanson pour s'endormir."],complice:["Énigme : quel animal fait « hou hou » la nuit ?"]},
 ami:{tendre:["Merci d'être là, même quand je disparais trois semaines."],drole:["Bon pour : un verre, c'est moi qui paie (pour une fois).","Le souvenir le plus gênant de nos vacances."],poetique:["Ce que notre amitié m'a appris cette année."],complice:["Énigme : où avons-nous raté le dernier train ?"]}
};

function api(p, opt) {
  opt = opt || {};
  var o = { method: opt.method || "GET", headers: {}, credentials: "same-origin" };
  if (opt.body !== undefined) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(opt.body); }
  return fetch(API + p, o).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (j) { if (r.status === 401 && !/^\/(login|signup|config|password)$/.test(p)) { showLogin(); throw j; } if (!r.ok) throw j; return j; });
  });
}
function upload(calId, blob, onProgress) {
  return new Promise(function (res, rej) {
    var x = new XMLHttpRequest();
    x.open("POST", API + "/calendars/" + calId + "/upload");
    x.setRequestHeader("Content-Type", (blob.type || "application/octet-stream").split(";")[0]);
    x.upload.onprogress = function (e) { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    x.onload = function () { var j = {}; try { j = JSON.parse(x.responseText); } catch (e) {} if (x.status === 200) res(j); else rej(j); };
    x.onerror = function () { rej({ error: "Connexion interrompue." }); };
    x.send(blob);
  });
}
function shrink(file) { return new Promise(function (res) { if (!/^image\/(jpeg|png|webp)/.test(file.type)) { res(file); return; } var img = new Image(), u = URL.createObjectURL(file); img.onload = function () { var s = Math.min(1, 1800 / Math.max(img.width, img.height)); var cv = document.createElement("canvas"); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u); cv.toBlob(function (b) { res(b || file); }, "image/jpeg", .86); }; img.onerror = function () { res(file); }; img.src = u; }); }

/* ---------- connexion ---------- */
var ME = null, listTab = "mine";
function clearBar() { var b = document.querySelector(".savebar"); if (b) b.remove(); }
function showLogin(mode) {
  root.className = ""; clearBar(); ME = null;
  mode = mode || "login";
  var email = h("input", { class: "inp", type: "email", id: "email", autocomplete: "username", placeholder: "toi@exemple.fr" });
  var name = h("input", { class: "inp", id: "name", autocomplete: "name", placeholder: "Ton prénom" });
  var pw = h("input", { class: "inp", type: "password", id: "pw", autocomplete: mode === "login" ? "current-password" : "new-password", placeholder: mode === "login" ? "Mot de passe" : "8 caractères minimum" });
  var err = h("p", { class: "danger", style: "margin:0;min-height:1.5em" });
  var switchLink = h("p", { class: "muted", style: "margin:0;text-align:center;font-size:14px" });
  var form = h("form", { class: "login", onsubmit: function (e) { e.preventDefault(); err.textContent = "";
    var body = { email: email.value, password: pw.value }; if (mode === "signup") body.name = name.value;
    api("/" + mode, { method: "POST", body: body }).then(function (r) { ME = r.user; afterLogin(); }, function (j) { err.textContent = (j && j.error) || "Connexion impossible."; }); } },
    h("div", { style: "width:64px;justify-self:center", svg: CC.MASCOT }),
    h("h1", { style: "font-size:28px;text-align:center" }, mode === "login" ? "Espace créateur" : "Créer un compte"),
    mode === "signup" ? h("label", { class: "f" }, "Prénom", name) : null,
    h("label", { class: "f" }, "E-mail", email), h("label", { class: "f" }, "Mot de passe", pw), err,
    h("button", { class: "btn", type: "submit" }, mode === "login" ? "Se connecter" : "Créer mon compte"), switchLink);
  root.replaceChildren(form); email.focus();
  api("/config").then(function (c) {
    if (!c.signup) return;
    switchLink.replaceChildren(mode === "login" ? "Pas encore de compte ? " : "Déjà un compte ? ", h("a", { href: "#", style: "color:var(--rose);font-weight:700", onclick: function (e) { e.preventDefault(); showLogin(mode === "login" ? "signup" : "login"); } }, mode === "login" ? "Créer un compte" : "Se connecter"));
  }, function () {});
}
function afterLogin() { if (ME.mustChange) showPassword(true); else showList(); }
function showPassword(forced) {
  clearBar();
  var old = h("input", { class: "inp", type: "password", id: "old", autocomplete: "current-password" });
  var pw = h("input", { class: "inp", type: "password", id: "newpw", autocomplete: "new-password", placeholder: "8 caractères minimum" });
  var pw2 = h("input", { class: "inp", type: "password", id: "newpw2", autocomplete: "new-password" });
  var err = h("p", { class: "danger", style: "margin:0;min-height:1.5em" });
  root.replaceChildren(h("form", { class: "login", onsubmit: function (e) { e.preventDefault(); err.textContent = "";
    if (pw.value !== pw2.value) { err.textContent = "Les deux mots de passe ne correspondent pas."; return; }
    api("/password", { method: "POST", body: { old: old.value, password: pw.value } }).then(function (r) { ME = r.user; toast("Mot de passe changé."); showList(); }, function (j) { err.textContent = (j && j.error) || "Changement impossible."; }); } },
    h("h1", { style: "font-size:26px;text-align:center" }, forced ? "Choisis ton mot de passe" : "Changer de mot de passe"),
    forced ? h("p", { class: "muted", style: "margin:0;text-align:center" }, "Tu utilises un mot de passe provisoire. Remplace-le avant de continuer.") : null,
    h("label", { class: "f" }, forced ? "Mot de passe provisoire" : "Mot de passe actuel", old),
    h("label", { class: "f" }, "Nouveau mot de passe", pw), h("label", { class: "f" }, "Confirme le nouveau mot de passe", pw2), err,
    h("button", { class: "btn", type: "submit" }, "Enregistrer"),
    forced ? null : h("button", { class: "btn ghost", type: "button", onclick: showList }, "Annuler")));
  old.focus();
}

/* ---------- liste et administration ---------- */
function linkFor(slug) { return location.origin + "/c/" + slug; }
function topBar() {
  return h("div", { class: "bar topbar" }, h("div", { class: "brand" }, h("span", { style: "width:28px;display:inline-block", svg: CC.MASCOT }), "Calendrier Câlin"),
    h("button", { class: "btn ghost small", type: "button", onclick: accountSheet, "aria-label": "Mon compte" }, "Mon compte"));
}
function accountSheet() {
  var scrim = h("div", { class: "scrim", onclick: function (e) { if (e.target === scrim) scrim.remove(); } });
  scrim.append(h("div", { class: "sheet", role: "dialog", "aria-label": "Mon compte" },
    h("div", { class: "sheet-head" }, h("h2", { style: "font-size:22px" }, "Mon compte"), h("button", { class: "x", type: "button", onclick: function () { scrim.remove(); }, "aria-label": "Fermer" }, "×")),
    h("p", { style: "margin:0;overflow-wrap:anywhere" }, ME.email, ME.admin ? h("span", { class: "muted" }, " · admin") : null),
    h("button", { class: "btn ghost", type: "button", onclick: function () { scrim.remove(); showPassword(false); } }, "Changer de mot de passe"),
    h("button", { class: "btn", type: "button", onclick: function () { scrim.remove(); api("/logout", { method: "POST" }).then(function () { showLogin(); }); } }, "Se déconnecter")));
  document.body.append(scrim);
}
function showList() {
  root.className = ""; clearBar(); S = null;
  var tabs = [["mine", "Mes calendriers"]];
  if (ME.admin) tabs.push(["all", "Tous les calendriers"], ["users", "Comptes"], ["log", "Journal"], ["settings", "Réglages"]);
  var body = h("div", null, h("p", { class: "muted" }, "Chargement…"));
  root.replaceChildren(topBar(), tabs.length > 1 ? h("div", { class: "tabs", role: "tablist", style: "margin-bottom:16px" }, tabs.map(function (t) { return h("button", { role: "tab", type: "button", "aria-selected": String(listTab === t[0]), onclick: function () { listTab = t[0]; showList(); } }, t[1]); })) : null, body);
  if (listTab === "users" && ME.admin) return adminUsers(body);
  if (listTab === "log" && ME.admin) return adminLog(body);
  if (listTab === "settings" && ME.admin) return adminSettings(body);
  var all = listTab === "all" && ME.admin;
  api("/calendars" + (all ? "?all=1" : "")).then(function (r) {
    var name = h("input", { class: "inp", id: "new-to", placeholder: "Prénom de la personne", style: "flex:1" });
    var list = h("div", { class: "callist" });
    body.replaceChildren(all ? null : h("form", { class: "row", style: "margin-bottom:16px;flex-wrap:nowrap", onsubmit: function (e) { e.preventDefault();
        api("/calendars", { method: "POST", body: { to: name.value.trim() } }).then(function (x) { openEditor(x.calendar.id); }, function () { toast("Création impossible."); }); } },
        name, h("button", { class: "btn", type: "submit" }, "Nouveau calendrier")), list);
    if (!r.calendars.length) list.append(h("p", { class: "muted" }, all ? "Aucun calendrier sur le site." : "Aucun calendrier pour l'instant. Écris un prénom et crée ton premier calendrier."));
    if (r.calendars.length) list.before(h("p", { class: "muted swipe-hint" }, "Astuce : fais glisser un calendrier vers la gauche pour le supprimer."));
    r.calendars.forEach(function (c) {
      list.append(swipeRow(c, h("div", { class: "calrow" },
        h("div", { style: "display:grid;gap:2px;min-width:0" }, h("span", { class: "who" }, "Pour " + (c.to || "(sans nom)")),
          h("span", { class: "muted", style: "font-size:13px" }, c.filled + " / 24 cases · " + c.replies + " réponse" + (c.replies > 1 ? "s" : "") + " · " + c.year + (all ? " · " + c.ownerEmail : ""))),
        h("div", { class: "row" },
          h("button", { class: "btn ghost", type: "button", onclick: function (e) { CC.copy(linkFor(c.slug), e.target); } }, "Copier le lien"),
          h("button", { class: "btn", type: "button", onclick: function () { openEditor(c.id); } }, "Ouvrir")))));
    });
  }, function () { body.replaceChildren(h("p", { class: "danger" }, "Impossible de charger les calendriers.")); });
}
/* Glisser vers la gauche pour révéler « Supprimer » (avec confirmation). */
var openSwipe = null;
function swipeRow(c, row) {
  var REVEAL = 96, x0 = 0, y0 = 0, dx = 0, raw = 0, base = 0, drag = false, decided = false, moved = false, pid = null;
  var del = h("button", { class: "swipe-del", type: "button", tabindex: "-1", "aria-hidden": "true", onclick: function () { ask(); } }, h("span", { "aria-hidden": "true" }, "🗑"), "Supprimer");
  var wrap = h("div", { class: "swipe" }, del, row);
  function set(x, anim) { row.style.transition = anim ? "transform .22s ease" : "none"; row.style.transform = x ? "translateX(" + x + "px)" : ""; del.style.opacity = Math.min(1, -x / REVEAL); dx = x; }
  function close() { set(0, true); if (openSwipe === close) openSwipe = null; }
  function open() { if (openSwipe && openSwipe !== close) openSwipe(); set(-REVEAL, true); openSwipe = close; del.removeAttribute("tabindex"); }
  function ask() {
    confirmBox("Supprimer le calendrier pour " + (c.to || "(sans nom)") + " ?", "Supprimer", function () {
      wrap.classList.add("removing");
      api("/calendars/" + c.id, { method: "DELETE" }).then(function () { toast("Calendrier supprimé."); wrap.style.height = wrap.offsetHeight + "px"; requestAnimationFrame(function () { wrap.classList.add("gone"); }); setTimeout(showList, 260); },
        function (j) { wrap.classList.remove("removing"); close(); toast((j && j.error) || "Suppression impossible."); });
    }, { danger: true, note: "Ses cases, ses photos, vidéos, vocaux et les réponses reçues seront effacés définitivement. Le lien ne marchera plus.", oncancel: close });
  }
  row.addEventListener("pointerdown", function (e) {
    if (e.button > 0) return; pid = e.pointerId; x0 = e.clientX; y0 = e.clientY; base = dx; raw = dx; drag = true; decided = false; moved = false;
  });
  row.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== pid) return; var mx = e.clientX - x0, my = e.clientY - y0;
    if (!decided) { if (Math.abs(mx) < 8 && Math.abs(my) < 8) return; decided = true; if (Math.abs(my) > Math.abs(mx)) { drag = false; return; } moved = true; try { row.setPointerCapture(pid); } catch (_) {} }
    raw = Math.min(0, base + mx); var x = raw; if (x < -REVEAL) x = -REVEAL + (x + REVEAL) / 3; set(x, false);
  });
  function end(e) {
    if (!drag || (e && e.pointerId !== pid)) return; drag = false; if (!moved) return;
    if (raw < -wrap.offsetWidth * 0.55) { set(-REVEAL, true); ask(); } else if (dx < -REVEAL / 2) open(); else close();
  }
  row.addEventListener("pointerup", end); row.addEventListener("pointercancel", end);
  row.addEventListener("click", function (e) { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } else if (dx) { e.preventDefault(); e.stopPropagation(); close(); } }, true);
  return wrap;
}
document.addEventListener("pointerdown", function (e) { if (openSwipe && !e.target.closest(".swipe")) openSwipe(); });
function fmtDate(s) { return s ? new Date(s).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "jamais"; }
function showSecret(title, pw, note) {
  var scrim = h("div", { class: "scrim" }), code = h("code", null, pw);
  scrim.append(h("div", { class: "sheet", role: "alertdialog" }, h("h2", { style: "font-size:22px" }, title),
    h("div", { class: "linkbox" }, code, h("button", { class: "btn", type: "button", onclick: function () { CC.copy(pw, code); } }, "Copier")),
    h("p", { class: "muted", style: "margin:0" }, note),
    h("div", { class: "row", style: "justify-content:flex-end" }, h("button", { class: "btn", type: "button", onclick: function () { scrim.remove(); } }, "C'est noté"))));
  document.body.append(scrim);
}
function adminUsers(body) {
  api("/admin/users").then(function (r) {
    var email = h("input", { class: "inp", type: "email", id: "nu-email", placeholder: "E-mail", style: "flex:2;min-width:160px" });
    var name = h("input", { class: "inp", id: "nu-name", placeholder: "Prénom", style: "flex:1;min-width:100px" });
    var role = h("select", { class: "inp", id: "nu-role", style: "flex:0 0 auto;width:auto" }, h("option", { value: "user" }, "Créateur"), h("option", { value: "admin" }, "Admin"));
    var list = h("div", { class: "callist" });
    body.replaceChildren(
      h("form", { class: "panel", style: "margin-bottom:16px", onsubmit: function (e) { e.preventDefault();
        api("/admin/users", { method: "POST", body: { email: email.value, name: name.value, role: role.value } }).then(function (x) {
          showSecret("Compte créé pour " + email.value, x.password, "Donne ce mot de passe provisoire à la personne. Elle devra le changer à sa première connexion. Il ne sera plus affiché."); showList();
        }, function (j) { toast((j && j.error) || "Création impossible."); }); } },
        h("h3", { style: "font-size:18px" }, "Créer un compte"), h("div", { class: "row" }, email, name, role, h("button", { class: "btn", type: "submit" }, "Créer"))),
      list);
    r.users.forEach(function (x) {
      function act(action, extra) { return api("/admin/users/" + x.id, { method: "POST", body: Object.assign({ action: action }, extra || {}) }); }
      var btns = h("div", { class: "row" });
      btns.append(h("button", { class: "btn ghost", type: "button", onclick: function () { confirmBox("Réinitialiser le mot de passe de " + x.email + " ?", "Réinitialiser", function () { act("reset").then(function (y) { showSecret("Nouveau mot de passe provisoire", y.password, "Transmets-le à " + x.email + ". Il devra le changer à sa prochaine connexion."); }); }); } }, "Réinitialiser"));
      if (!x.self) {
        btns.append(h("button", { class: "btn ghost", type: "button", onclick: function () { act(x.role === "admin" ? "demote" : "promote").then(showList, function (j) { toast(j.error || "Action impossible."); }); } }, x.role === "admin" ? "Retirer admin" : "Nommer admin"));
        btns.append(h("button", { class: "btn ghost", type: "button", onclick: function () { act(x.disabled ? "enable" : "disable").then(showList, function (j) { toast(j.error || "Action impossible."); }); } }, x.disabled ? "Réactiver" : "Désactiver"));
        btns.append(h("button", { class: "btn ghost danger", type: "button", onclick: function () { confirmBox("Supprimer le compte " + x.email + " ?" + (x.calendars ? " Ses " + x.calendars + " calendrier(s) te seront transférés." : ""), "Supprimer", function () { act("delete", { transfer: true }).then(function () { toast("Compte supprimé."); showList(); }, function (j) { toast(j.error || "Suppression impossible."); }); }); } }, "Supprimer"));
      }
      list.append(h("div", { class: "calrow", style: x.disabled ? "opacity:.6" : "" },
        h("div", { style: "display:grid;gap:2px;min-width:0" }, h("span", { class: "who", style: "font-size:17px;overflow-wrap:anywhere" }, x.email + (x.self ? " (toi)" : "")),
          h("span", { class: "muted", style: "font-size:13px" }, (x.role === "admin" ? "Admin" : "Créateur") + (x.disabled ? " · désactivé" : "") + " · " + x.calendars + " calendrier" + (x.calendars > 1 ? "s" : "") + " · dernière connexion : " + fmtDate(x.lastLogin))),
        btns));
    });
  }, function () { body.replaceChildren(h("p", { class: "danger" }, "Impossible de charger les comptes.")); });
}
function adminLog(body) {
  api("/admin/log").then(function (r) {
    var box = h("div", { class: "replies" });
    if (!r.log.length) box.append(h("p", { class: "muted" }, "Aucune modification enregistrée pour l'instant."));
    r.log.forEach(function (x) { box.append(h("div", { class: "reply" }, h("div", { style: "min-width:0;display:grid;gap:2px" }, h("strong", null, x.action + (x.target ? " · " + x.target : "")), h("span", { class: "muted", style: "font-size:12px" }, x.by + " · " + fmtDate(x.at))))); });
    body.replaceChildren(h("p", { class: "muted", style: "margin-top:0" }, "Les 500 dernières actions sur le site."), box);
  }, function () { body.replaceChildren(h("p", { class: "danger" }, "Impossible de charger le journal.")); });
}
function adminSettings(body) {
  api("/admin/settings").then(function (r) {
    body.replaceChildren(h("div", { class: "panel" },
      h("label", { class: "check" }, h("input", { type: "checkbox", id: "signup", checked: !!r.settings.signup, onchange: function (e) { api("/admin/settings", { method: "PUT", body: { signup: e.target.checked } }).then(function () { toast(e.target.checked ? "Inscriptions ouvertes." : "Inscriptions fermées."); }); } }),
        "Inscriptions ouvertes : tout le monde peut créer un compte depuis la page d'accueil du site"),
      h("p", { class: "muted", style: "margin:0;font-size:13px" }, "Fermées, seuls les comptes que tu crées dans l'onglet Comptes peuvent se connecter."),
      h("p", { class: "muted", style: "margin:0;font-size:13px" }, "Données enregistrées dans : " + r.storage)));
  });
}

/* ---------- éditeur ---------- */
var CAL = null, S = null, MEDIA = {}, NOW = null, savedJSON = "", tab = "cases", simDay = null, previewOpened = {};
function openEditor(id) {
  root.replaceChildren(h("p", { class: "muted" }, "Chargement…"));
  api("/calendars/" + id).then(function (r) {
    CAL = r.calendar; CAL.ownerEmail = r.ownerEmail; S = CAL.data || {}; S.cases = S.cases || {}; MEDIA = r.media || {}; NOW = r.now; savedJSON = JSON.stringify(S); tab = "cases"; simDay = null; previewOpened = {};
    render();
  }, function () { toast("Calendrier introuvable."); showList(); });
}
function dirty() { return JSON.stringify(S) !== savedJSON; }
function cs(d) { var c = S.cases[d]; if (!c) c = S.cases[d] = { type: "mot", text: "" }; if (!c.door) c.door = CC.defaultDoor(d); return c; }
function filled(c) { return !!(c && (c.text || c.photo || c.video || c.audio || c.url || c.bon || c.q || c.code)); }
window.addEventListener("beforeunload", function (e) { if (S && dirty()) { e.preventDefault(); e.returnValue = ""; } });

function render() {
  root.className = "";
  root.replaceChildren();
  var tabs = [["cases","Les cases"],["settings","Pour qui"],["replies","Réponses"],["preview","Aperçu"]];
  root.append(h("div", { class: "bar editbar" },
    h("button", { class: "btn ghost small", type: "button", onclick: function () { if (dirty()) { confirmBox("Quitter sans enregistrer ?", "Quitter", showList); } else showList(); } }, "‹ Mes calendriers"),
    h("div", { class: "tabs", role: "tablist" }, tabs.map(function (t) { return h("button", { role: "tab", type: "button", "aria-selected": String(tab === t[0]), onclick: function () { tab = t[0]; render(); } }, t[1]); }))));
  root.append(h("h1", { style: "font-size:28px;margin-bottom:4px" }, "Pour " + (S.to || "…")));
  if (ME && CAL.owner !== ME.id) root.append(h("p", { class: "muted", style: "margin:0 0 12px;font-size:13px" }, "Calendrier de " + (CAL.ownerEmail || "?") + " · tu le modifies en tant qu'admin"));
  else root.append(h("div", { style: "height:8px" }));
  if (tab === "cases") viewCases(); else if (tab === "settings") viewSettings(); else if (tab === "replies") viewReplies(); else viewPreview();
  saveBar();
}
function saveBar() {
  var old = document.querySelector(".savebar"); if (old) old.remove();
  var d = dirty();
  document.body.append(h("div", { class: "savebar" }, h("span", { class: "note" }, d ? "Modifications non enregistrées" : "Tout est enregistré"), h("button", { class: "btn", type: "button", disabled: !d, onclick: save }, "Enregistrer")));
}
function save() {
  var snap = JSON.stringify(S);
  api("/calendars/" + CAL.id, { method: "PUT", body: { data: S, rev: CAL.rev || 0 } }).then(function (r) { if (r && r.media) MEDIA = r.media; if (r && r.calendar) CAL.rev = r.calendar.rev; savedJSON = snap; saveBar(); toast("Enregistré. La personne voit la nouvelle version."); }, function (j) { if (j && j.rev != null) { confirmBox((j.error || "Modifié ailleurs."), "Recharger", function () { savedJSON = JSON.stringify(S); openEditor(CAL.id); }); } else toast("Enregistrement impossible. Réessaie."); });
}
function confirmBox(msg, label, onok, opt) {
  opt = opt || {};
  var scrim = h("div", { class: "scrim" });
  function cancel() { scrim.remove(); if (opt.oncancel) opt.oncancel(); }
  scrim.addEventListener("click", function (e) { if (e.target === scrim) cancel(); });
  scrim.append(h("div", { class: "sheet", role: "alertdialog" }, h("h2", { style: "font-size:22px" }, msg),
    opt.note ? h("p", { class: "muted", style: "margin:0" }, opt.note) : null,
    h("div", { class: "row", style: "justify-content:flex-end" }, h("button", { class: "btn ghost", type: "button", onclick: cancel }, "Annuler"), h("button", { class: "btn" + (opt.danger ? " btn-danger" : ""), type: "button", onclick: function () { scrim.remove(); onok(); } }, label))));
  document.body.append(scrim);
}

function viewCases() {
  var n = 0; for (var d = 1; d <= 24; d++) if (filled(S.cases[d])) n++;
  root.append(h("div", { class: "row", style: "justify-content:space-between;margin-bottom:12px" }, h("h2", { style: "font-size:20px" }, "24 cases à remplir"), h("span", { class: "muted", style: "font-size:13px" }, n + " / 24 remplies")));
  var g = h("div", { class: "doors" });
  for (var i = 1; i <= 24; i++) (function (d) { var c = cs(d);
    g.append(CC.doorEl(d, c.door, "", function () { editCase(d); }, [h("span", { class: "edit-dot" + (filled(c) ? "" : " empty") }), h("span", { class: "lab" }, filled(c) ? CC.typeLabel(c.type) : "à remplir")]));
  })(i);
  root.append(g);
}

function viewSettings() {
  function field(lbl, el) { return h("label", { class: "f" }, lbl, el); }
  function txt(k, ph) { return h("input", { class: "inp", id: "set-" + k, value: S[k] || "", placeholder: ph, oninput: function (e) { S[k] = e.target.value; saveBar(); } }); }
  function selectEl(k, opts) { return h("select", { class: "inp", id: "set-" + k, onchange: function (e) { S[k] = k === "hour" ? +e.target.value : e.target.value; saveBar(); } }, opts.map(function (o) { return h("option", { value: o[0], selected: String(S[k]) === String(o[0]) }, o[1]); })); }
  var hours = []; for (var i = 0; i < 24; i++) hours.push([i, i + " h 00"]);
  var link = linkFor(CAL.slug), code = h("code", null, link);
  root.append(h("div", { class: "panel" },
    h("h3", { style: "font-size:19px" }, "Lien à envoyer"),
    h("div", { class: "linkbox" }, code, h("button", { class: "btn", type: "button", onclick: function () { CC.copy(link, code); } }, "Copier")),
    h("p", { class: "muted", style: "margin:0;font-size:13px" }, "Envoie ce lien par SMS, WhatsApp ou mail. La personne n'a pas besoin de compte. Elle ne verra jamais cet espace."),
    h("div", { class: "row" }, h("a", { class: "btn ghost", href: link, target: "_blank", rel: "noopener", style: "text-decoration:none" }, "Ouvrir comme elle"),
      h("button", { class: "btn ghost", type: "button", onclick: function () { confirmBox("Changer le lien ? L'ancien ne marchera plus.", "Changer", function () { api("/calendars/" + CAL.id + "/slug", { method: "POST" }).then(function (r) { CAL.slug = r.calendar.slug; render(); toast("Nouveau lien créé."); }); }); } }, "Changer le lien"))));
  var p = h("div", { class: "panel", style: "margin-top:14px" });
  p.append(h("div", { class: "grid2" }, field("Pour", txt("to", "Prénom de la personne")), field("De la part de", txt("from", "Ton prénom"))));
  p.append(h("div", { class: "grid2" }, field("C'est pour…", selectEl("rel", RELS)), field("Ton des idées", selectEl("tone", TONES))));
  p.append(h("div", { class: "grid2" }, field("Heure d'ouverture (heure de Paris)", selectEl("hour", hours)), field("Année", h("input", { class: "inp", type: "number", id: "set-year", min: 2024, max: 2100, value: S.year, oninput: function (e) { S.year = +e.target.value || S.year; saveBar(); } }))));
  p.append(h("label", { class: "check" }, h("input", { type: "checkbox", id: "set-comfort", checked: !!S.comfort, onchange: function (e) { S.comfort = e.target.checked; saveBar(); } }), "Mode grand confort : gros caractères, ouverture d'un simple toucher"));
  root.append(p);
  if (ME && ME.admin) { var te = h("input", { class: "inp", type: "email", id: "transfer", placeholder: "E-mail du nouveau propriétaire", style: "flex:1" });
    root.append(h("form", { class: "panel", style: "margin-top:14px", onsubmit: function (e) { e.preventDefault(); api("/calendars/" + CAL.id + "/owner", { method: "POST", body: { email: te.value } }).then(function () { toast("Calendrier transféré."); openEditor(CAL.id); }, function (j) { toast((j && j.error) || "Transfert impossible."); }); } },
      h("h3", { style: "font-size:19px" }, "Propriétaire"), h("p", { class: "muted", style: "margin:0;font-size:13px" }, "Actuellement : " + (CAL.ownerEmail || "?")), h("div", { class: "row", style: "flex-wrap:nowrap" }, te, h("button", { class: "btn ghost", type: "submit" }, "Transférer")))); }
  root.append(h("div", { class: "panel", style: "margin-top:14px" }, h("h3", { style: "font-size:19px" }, "Zone sensible"),
    h("div", null, h("button", { class: "btn ghost danger", type: "button", onclick: function () { confirmBox("Supprimer ce calendrier, ses photos et ses réponses ?", "Supprimer", function () { api("/calendars/" + CAL.id, { method: "DELETE" }).then(function () { savedJSON = JSON.stringify(S); toast("Calendrier supprimé."); showList(); }); }); } }, "Supprimer ce calendrier"))));
}

function viewReplies() {
  var box = h("div", { class: "replies" }, h("p", { class: "muted" }, "Chargement…"));
  root.append(box);
  api("/calendars/" + CAL.id + "/reactions").then(function (r) {
    box.replaceChildren();
    if (!r.reactions.length) { box.append(h("p", { class: "muted" }, "Pas encore de réponse. Elles apparaîtront ici dès que la personne réagira à une case.")); return; }
    r.reactions.forEach(function (x) {
      var when = new Date(x.created_at).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
      box.append(h("div", { class: "reply" }, h("span", { class: "d" }, x.day), h("div", { style: "min-width:0" }, x.emoji ? h("div", { style: "font-size:22px" }, x.emoji) : null, x.text ? h("p", { style: "margin:0;overflow-wrap:anywhere" }, x.text) : null, h("div", { class: "muted", style: "font-size:12px" }, when))));
    });
  }, function () { box.replaceChildren(h("p", { class: "danger" }, "Impossible de charger les réponses.")); });
}

/* aperçu : mêmes écrans que la personne, avec un jour simulé */
function previewContent(d) {
  var c = cs(d), out = { d: d, type: c.type || "mot", text: c.text || "", hand: !!c.hand, discreet: !!c.discreet, eph: !!c.eph, photoStyle: c.photoStyle || "polaroid",
    photo: MEDIA[c.photo] || "", video: MEDIA[c.video] || "", audio: MEDIA[c.audio] || "", url: c.url, urlLabel: c.urlLabel, bon: c.bon, giftName: c.giftName, code: c.code };
  if (c.type === "enigme" && c.q) { out.q = c.q; out.hint = c.hint; out.mask = String(c.a || "").split("").map(function (ch, i) { return /\s/.test(ch) ? " " : (i === 0 || !/[\p{L}\p{N}]/u.test(ch)) ? ch : "_"; }).join(""); }
  return out;
}
function norm(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
function previewProvider() {
  var now = simDay ? { y: S.year, m: 12, d: simDay, h: 23 } : NOW;
  var stampNow = ((now.y * 100 + now.m) * 100 + now.d) * 100 + now.h;
  var days = []; for (var d = 1; d <= 24; d++) { var c = cs(d); var un = stampNow >= ((S.year * 100 + 12) * 100 + d) * 100 + (S.hour || 0); days.push({ d: d, door: c.door, unlocked: un, type: c.type }); }
  return {
    key: "preview-", preview: true,
    meta: { to: S.to, from: S.from, hour: S.hour || 0, year: S.year, comfort: !!S.comfort, now: now, days: days },
    day: function (d) { return Promise.resolve(previewContent(d)); },
    guess: function (d, a) { var c = cs(d); return Promise.resolve(norm(a) && norm(a) === norm(c.a) ? { ok: true, answer: c.a, reward: c.reward || "Bravo !" } : { ok: false }); },
    gifts: function () { var l = []; for (var d = 1; d <= 24; d++) { var c = S.cases[d]; if (c && ((c.type === "bon" && c.bon) || (c.type === "carte" && c.code))) l.push({ d: d, type: c.type, bon: c.bon, giftName: c.giftName, code: c.code }); } return Promise.resolve(l); },
    react: null,
    opened: { get: function () { return previewOpened; }, set: function (d) { previewOpened[d] = 1; } }
  };
}
function viewPreview() {
  var slider = h("input", { type: "range", min: 0, max: 24, value: simDay || 0, id: "sim", style: "flex:1;min-width:140px", oninput: function (e) { simDay = +e.target.value || null; render(); } });
  root.append(h("div", { class: "banner" }, h("span", null, "Aperçu : ", h("strong", null, simDay ? "on est le " + simDay + " décembre" : "aujourd'hui")), slider, h("button", { class: "btn ghost", type: "button", onclick: function () { previewOpened = {}; render(); } }, "Refermer tout")));
  var holder = h("div");
  root.append(holder);
  var P = previewProvider();
  var orig = CC.renderCalendar;
  orig(holder, P);
}

/* ---------- édition d'une case ---------- */
function editCase(d) {
  var c = cs(d);
  var scrim = h("div", { class: "scrim", onclick: function (e) { if (e.target === scrim) close(); } });
  var sheet = h("div", { class: "sheet", role: "dialog", "aria-label": "Case du " + d });
  scrim.append(sheet); document.body.append(scrim);
  var recorder = null;
  function close() { if (recorder && recorder.state === "recording") recorder.stop(); scrim.remove(); render(); }
  function changed() { saveBar(); }
  function draw() {
    sheet.replaceChildren();
    sheet.append(h("div", { class: "sheet-head" }, h("h2", { style: "font-size:24px" }, d + " décembre"), h("button", { class: "x", type: "button", onclick: close, "aria-label": "Fermer" }, "×")));
    sheet.append(h("div", { class: "row", role: "group", "aria-label": "Type de surprise" }, CC.TYPES.map(function (t) { return h("button", { class: "chip", type: "button", "aria-pressed": String(c.type === t[0]), onclick: function () { c.type = t[0]; changed(); draw(); } }, t[1]); })));
    var f = h("div", { style: "display:grid;gap:10px" });
    function inp(k, lbl, ph, area) { var el = h(area ? "textarea" : "input", { class: "inp", id: "c-" + k, placeholder: ph || "", oninput: function (e) { c[k] = e.target.value; changed(); } }); el.value = c[k] || ""; return h("label", { class: "f" }, lbl, el); }
    if (c.type === "photo") {
      f.append(mediaField("photo", "image/*", "Choisir une photo"));
      f.append(h("div", { class: "row" }, [["polaroid", "Polaroïd"], ["full", "Plein cadre"]].map(function (o) { return h("button", { class: "chip", type: "button", "aria-pressed": String((c.photoStyle || "polaroid") === o[0]), onclick: function () { c.photoStyle = o[0]; changed(); draw(); } }, o[1]); })));
    }
    if (c.type === "video") f.append(mediaField("video", "video/*", "Choisir une vidéo"));
    if (c.type === "vocal") f.append(mediaField("audio", "audio/*", "Choisir un fichier audio"), recField());
    if (c.type === "musique") { f.append(inp("urlLabel", "Titre", "La chanson de notre premier été")); f.append(inp("url", "Lien (Spotify, YouTube, Deezer…)", "https://")); }
    if (c.type === "bon") f.append(inp("bon", "Bon pour…", "Un petit-déj au lit"));
    if (c.type === "enigme") { f.append(inp("q", "Question", "Où nous sommes-nous rencontrés ?")); f.append(inp("a", "Réponse attendue (les accents et majuscules ne comptent pas)", "Le marché de Noël")); f.append(inp("hint", "Indice (facultatif)", "Il faisait très froid")); f.append(inp("reward", "Message quand c'est trouvé", "Bravo ! On y retourne ce soir.")); }
    if (c.type === "carte") { f.append(inp("giftName", "Nom de la carte", "Carte cadeau ciné · 25 €")); f.append(inp("code", "Code à copier", "ABCD-1234")); }
    f.append(inp("text", c.type === "mot" ? "Ton mot doux" : "Petit mot qui accompagne (facultatif)", "Écris ce que tu veux lui dire…", true));
    f.append(h("div", { class: "row" }, h("button", { class: "btn ghost", type: "button", onclick: pioche }, "Pioche une idée")));
    [["hand", "Écriture manuscrite"], ["discreet", "Case discrète : contenu flouté jusqu'à un toucher"], ["eph", "Case éphémère : visible 30 secondes, une seule fois"]].forEach(function (o) {
      f.append(h("label", { class: "check" }, h("input", { type: "checkbox", checked: !!c[o[0]], onchange: function (e) { c[o[0]] = e.target.checked; changed(); } }), o[1]));
    });
    sheet.append(f);
    var dr = c.door;
    var sw = h("div", { class: "swatches" }, CC.COLORS.map(function (col) { return h("button", { class: "sw", type: "button", style: "background:" + col, "aria-label": "Couleur " + col, "aria-pressed": String(dr.color === col), onclick: function () { dr.color = col; changed(); draw(); } }); }),
      h("input", { type: "color", value: dr.color, "aria-label": "Autre couleur", style: "width:34px;height:30px;border:0;background:none;padding:0", onchange: function (e) { dr.color = e.target.value; changed(); draw(); } }));
    sheet.append(h("div", { class: "panel" }, h("h3", { style: "font-size:18px" }, "Habille la porte"),
      h("div", { class: "split" }, h("div", { class: "mini" }, CC.doorEl(d, dr, "", null)),
        h("div", null, sw,
          h("div", { class: "row" }, SHAPES.map(function (s) { return h("button", { class: "chip", type: "button", "aria-pressed": String(dr.shape === s[0]), onclick: function () { dr.shape = s[0]; changed(); draw(); } }, s[1]); })),
          h("div", { class: "row" }, STICKERS.map(function (s) { return h("button", { class: "chip", type: "button", "aria-pressed": String((dr.sticker || "") === s), onclick: function () { dr.sticker = s; changed(); draw(); }, "aria-label": s ? "Sticker " + s : "Sans sticker" }, s || "Aucun"); }))))));
    sheet.append(h("div", { class: "row", style: "justify-content:space-between" },
      h("button", { class: "btn ghost", type: "button", onclick: function () { var P = previewProvider(); P.meta.days[d - 1].unlocked = true; CC.openCase(document.createElement("div"), P, P.meta.days[d - 1], false); } }, "Voir ce qu'elle verra"),
      h("div", { class: "row" },
        h("button", { class: "btn ghost", type: "button", disabled: d === 1, "aria-label": "Case précédente", onclick: function () { scrim.remove(); editCase(d - 1); } }, "‹"),
        h("button", { class: "btn ghost", type: "button", disabled: d === 24, "aria-label": "Case suivante", onclick: function () { scrim.remove(); editCase(d + 1); } }, "›"),
        h("button", { class: "btn", type: "button", onclick: close }, "OK"))));
  }
  function mediaField(k, accept, label) {
    var has = !!c[k], status = h("span", { class: "muted", style: "font-size:13px" });
    var input = h("input", { type: "file", accept: accept, hidden: true, onchange: function (e) { var file = e.target.files[0]; if (file) send(k, file, status); } });
    var prev = null, url = MEDIA[c[k]];
    if (has && url) prev = k === "photo" ? h("img", { src: url, alt: "", style: "max-height:160px;border-radius:10px;justify-self:start" }) : k === "video" ? h("video", { src: url, controls: true, playsinline: true, style: "max-height:200px" }) : h("audio", { src: url, controls: true });
    return h("div", { style: "display:grid;gap:8px" }, prev, h("div", { class: "row" }, h("button", { class: "btn ghost", type: "button", onclick: function () { input.click(); } }, has ? "Remplacer" : label), has ? h("button", { class: "btn ghost", type: "button", onclick: function () { c[k] = ""; changed(); draw(); } }, "Retirer") : null, status, input));
  }
  function send(k, file, status) {
    status.textContent = "Préparation…";
    (k === "photo" ? shrink(file) : Promise.resolve(file)).then(function (blob) {
      if (blob.size > 25 * 1024 * 1024) throw { error: "Fichier trop lourd (25 Mo max)." };
      return upload(CAL.id, blob, function (p) { status.textContent = "Envoi " + Math.round(p * 100) + " %"; });
    }).then(function (r) { c[k] = r.path; MEDIA[r.path] = r.url; changed(); draw(); toast("Fichier ajouté. Pense à enregistrer."); }, function (j) { status.textContent = (j && j.error) || "Envoi impossible."; });
  }
  function recField() {
    if (!window.MediaRecorder || !navigator.mediaDevices) return null;
    var status = h("span", { class: "muted", style: "font-size:13px" });
    var btn = h("button", { class: "btn", type: "button", onclick: function () {
      if (recorder && recorder.state === "recording") { recorder.stop(); return; }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        var chunks = [], type = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
        recorder = new MediaRecorder(stream, { mimeType: type });
        recorder.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
        recorder.onstop = function () { stream.getTracks().forEach(function (t) { t.stop(); }); btn.replaceChildren("Enregistrer un vocal"); send("audio", new Blob(chunks, { type: type }), status); };
        recorder.start(); btn.replaceChildren(h("span", { class: "rec" }, h("span", { class: "dot" }), "Arrêter"));
      }, function () { status.textContent = "Micro refusé. Autorise-le dans ton navigateur."; });
    } }, "Enregistrer un vocal");
    return h("div", { class: "row" }, btn, status);
  }
  function pioche() {
    var pool = IDEAS[S.rel] || IDEAS.amour, list = (pool[S.tone] || []).concat(pool.tendre || []);
    var idea = list[Math.floor(Math.random() * list.length)] || "";
    if (/^Bon pour : /.test(idea)) { c.type = "bon"; c.bon = idea.replace(/^Bon pour : /, ""); } else if (/^Énigme : /.test(idea)) { c.type = "enigme"; c.q = idea.replace(/^Énigme : /, ""); } else c.text = idea;
    changed(); draw();
  }
  draw();
}

/* ---------- démarrage ---------- */
api("/me").then(function (r) { ME = r.user; afterLogin(); }, function () { showLogin(location.hash === "#inscription" ? "signup" : "login"); });
})();
