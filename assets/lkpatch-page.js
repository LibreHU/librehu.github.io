// LK patch page (lk-patch.html): reads the chosen file in the browser, patches it with assets/lkpatch.js and offers
// the result as a download. Nothing is uploaded. Both languages are written, CSS shows one (as in the pages).
(function () {
  "use strict";
  var input = document.getElementById("lk-file"), keep = document.getElementById("lk-keep"), out = document.getElementById("lk-out");
  if (!input || !out || !window.LKPatch) return;
  var urls = [];

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  function t(en, fr) { return '<span lang="en">' + esc(en) + '</span><span lang="fr">' + esc(fr) + "</span>"; }
  function hexs(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
  }
  function sha256(data) {
    if (!window.crypto || !crypto.subtle) return Promise.resolve("");
    return crypto.subtle.digest("SHA-256", data).then(hexs);
  }
  function link(data, name, cls) {
    var u = URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }));
    urls.push(u);
    return '<a class="btn ' + cls + '" href="' + u + '" download="' + name + '">' + t("Download " + name, "Télécharger " + name) + "</a>";
  }
  function read(file) {
    return function (offset, length) {
      return file.slice(offset, offset + length).arrayBuffer().then(function (b) { return new Uint8Array(b); });
    };
  }

  function run() {
    var file = input.files && input.files[0];
    urls.forEach(URL.revokeObjectURL);
    urls = [];
    if (!file) { out.innerHTML = ""; return; }
    out.innerHTML = '<p class="note info">' + t("Reading " + file.name + "…", "Lecture de " + file.name + "…") + "</p>";
    var stock;
    LKPatch.readInput(read(file), file.size).then(function (inp) {
      stock = inp;
      var lk = new LKPatch.LK(inp.data);
      LKPatch.patch(lk, keep && keep.checked);
      lk.apply();
      return Promise.all([sha256(inp.data), sha256(lk.data)]).then(function (h) { return [lk, h]; });
    }).then(function (r) {
      var lk = r[0], h = r[1];
      var from = stock.kind === "backup"
        ? t("LK partition found in the backup (offset 0x" + stock.offset.toString(16) + ", 0x" + stock.size.toString(16) + " bytes).",
            "Partition LK trouvée dans la sauvegarde (position 0x" + stock.offset.toString(16) + ", 0x" + stock.size.toString(16) + " octets).")
        : t("LK image read.", "Image LK lue.");
      var items = lk.edits.map(function (e) { return "<li>" + t(e.en, e.fr) + "</li>"; }).join("");
      out.innerHTML =
        '<p class="note info">' + from + " " + t("Every change was found once: the patched LK is ready.", "Chaque modification a été trouvée une fois : le LK patché est prêt.") + "</p>" +
        "<ul>" + items + "</ul>" +
        '<p class="dl-row">' + link(lk.data, "lk-librehu.bin", "") + (stock.kind === "backup" ? " " + link(stock.data, "lk-stock.bin", "tonal") : "") + "</p>" +
        (h[0] ? "<p><small>" + t("SHA-256 of your stock LK", "SHA-256 de votre LK d'origine") + ": <code>" + h[0] + "</code><br>" +
          t("SHA-256 of lk-librehu.bin", "SHA-256 de lk-librehu.bin") + ": <code>" + h[1] + "</code></small></p>" : "");
    }).catch(function (e) {
      var en = e && e.en ? e.en : String(e && e.message || e), fr = e && e.fr ? e.fr : en;
      out.innerHTML = '<p class="note warn"><strong>' + t("Not patched", "Pas patché") + "</strong> — " + t(en, fr) + ". " +
        t("Nothing was produced: keep your stock LK. If this LK was already modified, start from the one in your backup.",
          "Rien n'a été produit : gardez votre LK d'origine. Si ce LK était déjà modifié, repartez de celui de votre sauvegarde.") + "</p>";
    });
  }
  input.addEventListener("change", run);
  if (keep) keep.addEventListener("change", run);
})();
