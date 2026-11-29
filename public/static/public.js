(function () {
"use strict";
var h = CC.h, root = document.getElementById("app");
var slug = location.pathname.split("/")[2] || "";
var base = "/api/c/" + encodeURIComponent(slug);
function api(p, opt) {
  return fetch(base + p, opt).then(function (r) { if (!r.ok) throw r.status; return r.json(); });
}
function post(p, body) { return api(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
var key = "o-" + slug + "-";
var P = {
  key: key, preview: false, meta: null,
  day: function (d) { return api("/d/" + d); },
  guess: function (d, a) { return post("/d/" + d + "/guess", { answer: a }); },
  gifts: function () { return api("/gifts").then(function (r) { return r.gifts; }); },
  react: function (d, p) { return post("/d/" + d + "/react", p); },
  opened: { get: function () { return CC.LS.get(key + "opened", {}); }, set: function (d) { var m = CC.LS.get(key + "opened", {}); m[d] = 1; CC.LS.set(key + "opened", m); } }
};
function load() {
  api("").then(function (m) {
    P.meta = m;
    document.title = m.to ? "Pour " + m.to : "Calendrier de l'Avent";
    CC.renderCalendar(root, P);
  }, function (code) {
    root.replaceChildren(h("div", { class: "notfound" }, h("h1", { style: "font-size:28px" }, code === 404 ? "Calendrier introuvable" : "Oups"), h("p", null, code === 404 ? "Ce lien ne mène à aucun calendrier. Vérifie-le auprès de la personne qui te l'a envoyé." : "Le calendrier ne répond pas. Réessaie dans une minute.")));
  });
}
load();
// une nouvelle case peut s'ouvrir pendant que la page est ouverte
setInterval(function () { if (!document.querySelector(".stage,.scrim") && !document.hidden) load(); }, 5 * 60e3);
document.addEventListener("visibilitychange", function () { if (!document.hidden && !document.querySelector(".stage,.scrim")) load(); });
})();
