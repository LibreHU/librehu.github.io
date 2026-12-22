// LK patch page (lk-patch.html): reads the chosen file in the browser, patches it with assets/lkpatch.js and offers
// the result as a download. Nothing is uploaded. Both languages are written, CSS shows one (as in the pages).
// Options = those of lkpatch.py: --keep-orange (lk-keep), --keep-counter (lk-counter), --logo-wait (lk-logo),
// --check (lk-check), -o (lk-name), with the same refusals.
(function () {
  "use strict";
  var input = document.getElementById("lk-file"), keep = document.getElementById("lk-keep"), check = document.getElementById("lk-check"),
    counter = document.getElementById("lk-counter"), logo = document.getElementById("lk-logo"),
    nameIn = document.getElementById("lk-name"), out = document.getElementById("lk-out");
  if (!input || !out || !window.LKPatch) return;
  var DEFAULT = "lk-librehu.bin", urls = [], runs = 0;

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
    return '<a class="btn ' + cls + '" href="' + u + '" download="' + esc(name) + '">' + t("Download " + name, "Télécharger " + name) + "</a>";
  }
  function read(file) {
    return function (offset, length) {
      return file.slice(offset, offset + length).arrayBuffer().then(function (b) { return new Uint8Array(b); });
    };
  }
  // -o: a file name only (a browser saves into its download folder); empty = the default name, as in Python
  function outName() {
    return (nameIn ? nameIn.value.trim() : "").split(/[\\/]/).pop() || DEFAULT;
  }
  function nameError(en, fr) { var e = new LKPatch.PatchError(en, fr); e.name = true; return e; }

  function run() {
    var file = input.files && input.files[0], id = ++runs;
    function on(el) { return !!(el && el.checked); }
    var opt = { patch: { keepOrange: on(keep), keepCounter: on(counter), logoWait: on(logo) }, check: !!(check && check.checked), name: outName() };
    if (nameIn) nameIn.disabled = opt.check;            // --check writes nothing: the name is not used
    urls.forEach(URL.revokeObjectURL);
    urls = [];
    if (!file) { out.innerHTML = ""; return; }
    out.innerHTML = '<p class="note info">' + t("Reading " + file.name + "…", "Lecture de " + file.name + "…") + "</p>";
    var stock, lk, info;
    LKPatch.readInput(read(file), file.size).then(function (inp) {
      stock = inp;
      lk = new LKPatch.LK(inp.data);
      info = LKPatch.patch(lk, opt.patch);
      if (!opt.check) {
        if (opt.name === file.name)
          throw nameError("output would overwrite the input", "le fichier produit aurait le nom de votre fichier d'origine");
        if (inp.kind === "backup" && opt.name === "lk-stock.bin")
          throw nameError("output would overwrite the stock copy lk-stock.bin (the way back)",
            "le fichier produit remplacerait la copie d'origine lk-stock.bin (le retour en arrière)");
        lk.apply();
      }
      return Promise.all([sha256(inp.data), opt.check ? "" : sha256(lk.data)]);
    }).then(function (h) {
      if (id !== runs) return;                          // an option changed meanwhile: the newer run draws
      var from = stock.kind === "backup"
        ? t("LK partition found in the backup (offset 0x" + stock.offset.toString(16) + ", 0x" + stock.size.toString(16) + " bytes).",
            "Partition LK trouvée dans la sauvegarde (position 0x" + stock.offset.toString(16) + ", 0x" + stock.size.toString(16) + " octets).")
        : t("LK image read.", "Image LK lue.");
      var verdict = opt.check
        ? t("Check OK: every change was found once. No file was made (check only).",
            "Vérification OK : chaque modification a été trouvée une fois. Aucun fichier n'a été fabriqué (vérification seule).")
        : t("Every change was found once: the patched LK is ready.", "Chaque modification a été trouvée une fois : le LK patché est prêt.");
      var items = lk.edits.map(function (e) { return "<li>" + t(e.en, e.fr) + "</li>"; }).join("");
      var log = LKPatch.report({ input: file.name, inp: stock, stockSha: h[0], lk: lk, info: info, check: opt.check, output: opt.name, outSha: h[1] });
      var uj = lk.soc !== "ac8257" ? "" : '<p class="note warn">' +
        t("UJC201 (AC8257): not tested on a unit. Write LK only, leave lk2 as it is, and keep your stock LK ready.",
          "UJC201 (AC8257) : pas essayé sur une unité. Écrivez seulement LK, laissez lk2 tel quel, et gardez votre LK d'origine sous la main.") +
        (stock.lk2 === false ? " " + t("In this backup, lk2 is not the same as LK.", "Dans cette sauvegarde, lk2 n'est pas identique à LK.") : "") + "</p>";
      out.innerHTML =
        '<p class="note info">' + from + " " + verdict + "</p>" + uj +
        "<ul>" + items + "</ul>" +
        (opt.check ? "" : '<p class="dl-row">' + link(lk.data, opt.name, "") + (stock.kind === "backup" ? " " + link(stock.data, "lk-stock.bin", "tonal") : "") + "</p>") +
        (h[0] ? "<p><small>" + t("SHA-256 of your stock LK:", "SHA-256 de votre LK d'origine :") + " <code>" + h[0] + "</code>" +
          (h[1] ? "<br>" + t("SHA-256 of " + opt.name + ":", "SHA-256 de " + opt.name + " :") + " <code>" + h[1] + "</code>" : "") + "</small></p>" : "") +
        '<details class="lk-log"><summary>' + t("Details for a help request (the lines of lkpatch.py)", "Détails pour une demande d'aide (les lignes de lkpatch.py)") +
        '</summary><pre tabindex="0" role="region" aria-label="lkpatch.py">' + esc(log) + "</pre></details>";
    }).catch(function (e) {
      if (id !== runs) return;
      var en = e && e.en ? e.en : String(e && e.message || e), fr = e && e.fr ? e.fr : en;
      out.innerHTML = '<p class="note warn"><strong>' + t("Not patched", "Pas patché") + "</strong> — " + t(en, fr) + ". " +
        (e && e.name === true
          ? t("Choose another file name in the options.", "Choisissez un autre nom de fichier dans les options.")
          : t("Nothing was produced: keep your stock LK. If this LK was already modified, start from the one in your backup.",
              "Rien n'a été produit : gardez votre LK d'origine. Si ce LK était déjà modifié, repartez de celui de votre sauvegarde.")) + "</p>";
    });
  }
  input.addEventListener("change", run);
  [keep, counter, logo, check, nameIn].forEach(function (el) { if (el) el.addEventListener("change", run); });
})();
