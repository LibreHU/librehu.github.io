// LibreHU site: everything that changes with the releases is read when the page opens, nothing is written in the pages.
//
//   data/web.json      downloads (apps, zips), device builds, CAN numbers, Discord / Liberapay counts
//                      (tools/build.py, every hour by the CI)
//   data/log.json      the changelog                                         (same)
//   data/can-web.json  cars decoded with a CAN box                           (same)
//   GitHub API         the device builds (ROMs, TWRP, boot menu), live; the hourly copy above when it cannot be read
//
// Containers: <div data-dyn="apps|zips|latest|rom-summary|builds|changelog|can-bars|can-cars">, links
// <a data-dl="zip:<id>|zip:<prefix>*|app:<id>[:<branch>]|build:<source>[:<version>]:<file regex>|file:<id>">, numbers
// <span data-can="<key>" data-fmt="en|fr">. Both languages are written, CSS shows one (as in the pages).
(function () {
  "use strict";
  var script = document.currentScript;
  var ROOT = new URL("../", script ? script.src : location.href).href;
  var API = "https://api.github.com/repos/";
  var LIVE_TTL = 15 * 60 * 1000;
  var MONTHS = [["January", "janvier"], ["February", "février"], ["March", "mars"], ["April", "avril"], ["May", "mai"],
    ["June", "juin"], ["July", "juillet"], ["August", "août"], ["September", "septembre"], ["October", "octobre"],
    ["November", "novembre"], ["December", "décembre"]];
  var DAYS = [["Sunday", "dimanche"], ["Monday", "lundi"], ["Tuesday", "mardi"], ["Wednesday", "mercredi"],
    ["Thursday", "jeudi"], ["Friday", "vendredi"], ["Saturday", "samedi"]];

  // ---- Helpers ------------------------------------------------------------------------------------------------------

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function both(pair) {
    if (!pair) return "";
    return pair[0] === pair[1] ? esc(pair[0]) : '<span lang="en">' + esc(pair[0]) + '</span><span lang="fr">' + esc(pair[1]) + "</span>";
  }
  function t(en, fr) { return both([en, fr]); }
  function lang() { return document.documentElement.getAttribute("data-lang") === "fr" ? 1 : 0; }
  function date(iso) {
    if (!iso || iso.length < 10) return "";
    var y = iso.slice(0, 4), m = iso.slice(5, 7), d = iso.slice(8, 10);
    return t(y + "-" + m + "-" + d, d + "/" + m + "/" + y);
  }
  // Text of the current language only, for attributes (title): date() and size() give both languages in spans.
  function plain(html) {
    var d = document.createElement("div"), l = lang() ? "fr" : "en";
    d.innerHTML = html;
    d.querySelectorAll('[lang]:not([lang="' + l + '"])').forEach(function (x) { x.remove(); });
    return d.textContent;
  }
  function size(n) {
    if (!n) return "";
    if (n < 1e6) { var k = Math.max(1, Math.round(n / 1e3)); return t(k + " KB", k + " Ko"); }
    var v = n >= 1e8 ? Math.round(n / 1e6) : Math.round(n / 1e5) / 10;
    return t(v.toLocaleString("en") + " MB", v.toLocaleString("fr") + " Mo");
  }
  function num(n, fr) { return Number(n || 0).toLocaleString(fr ? "fr" : "en"); }
  function table(head, body, cls, label) {
    return '<div class="table" tabindex="0" role="region" aria-label="' + esc(label) + '"><table' + (cls ? ' class="' + cls + '"' : "") +
      "><thead><tr>" + head.map(function (h) { return "<th>" + h + "</th>"; }).join("") + "</tr></thead><tbody>" + body + "</tbody></table></div>";
  }
  function done(el, html) {
    el.innerHTML = html;
    el.removeAttribute("aria-busy");
    el.classList.add("dyn-in");
  }
  function failed(el, href, what) {
    done(el, '<p class="dyn-state error">' + t("Could not read the list. ", "Impossible de lire la liste. ") +
      '<a href="' + esc(href) + '">' + both(what) + "</a></p>");
  }
  function getJSON(path) {
    return fetch(ROOT + path, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(path + ": " + r.status);
      return r.json();
    });
  }
  var web = null;
  function getWeb() { return web || (web = getJSON("data/web.json")); }
  function store(kind, key, value) {
    try {
      if (value === undefined) return window[kind].getItem(key);
      window[kind].setItem(key, value);
    } catch (e) { return null; }
    return null;
  }
  // Segmented buttons (edition, head unit, version): one pressed, keyboard and pointer.
  function seg(label, items, current, attr) {
    return '<div class="seg" role="group" aria-label="' + esc(label) + '">' + items.map(function (it) {
      return '<button type="button" ' + attr + '="' + esc(it[0]) + '" aria-pressed="' + (it[0] === current) + '">' + it[1] + "</button>";
    }).join("") + "</div>";
  }

  // ---- Device builds: live from GitHub, else the hourly copy ----------------------------------------------------------

  function liveBuilds(b) {
    var repos = {};
    b.sources.forEach(function (s) { (repos[b.devices[s.device].repo] = repos[b.devices[s.device].repo] || []).push(s); });
    var extra = {};
    b.list.forEach(function (x) { extra[x.tag] = x.commits; });
    return Promise.all(Object.keys(repos).map(function (repo) {
      var key = "gh-releases:" + repo, cached = null;
      try { cached = JSON.parse(store("sessionStorage", key) || "null"); } catch (e) { cached = null; }
      if (cached && Date.now() - cached.t < LIVE_TTL) return cached.items;
      // At most 8 s: a blocked or hanging request falls back on the hourly copy instead of a loader left on screen.
      var ctl = window.AbortController ? new AbortController() : null;
      if (ctl) setTimeout(function () { ctl.abort(); }, 8000);
      return fetch(API + repo + "/releases?per_page=100", { headers: { Accept: "application/vnd.github+json" }, signal: ctl ? ctl.signal : undefined })
        .then(function (r) { if (!r.ok) throw new Error(repo + ": " + r.status); return r.json(); })
        .then(function (rel) {
          var items = [];
          rel.forEach(function (r) {
            if (r.draft) return;
            for (var i = 0; i < repos[repo].length; i++) {
              var s = repos[repo][i], m = new RegExp(s.match).exec(r.tag_name || "");
              if (!m) continue;
              items.push({ source: s.id, version: s.versions ? m[1] : "", tag: r.tag_name, name: r.name || r.tag_name,
                pre: !!r.prerelease, date: r.published_at || r.created_at || "", commit: r.target_commitish || "",
                url: r.html_url, body: (r.body || "").trim().slice(0, 2000),
                assets: (r.assets || []).map(function (a) { return { name: a.name, url: a.browser_download_url, size: a.size }; }) });
              break;
            }
          });
          store("sessionStorage", key, JSON.stringify({ t: Date.now(), items: items }));
          return items;
        });
    })).then(function (lists) {
      var all = [].concat.apply([], lists);
      all.forEach(function (x) { if (extra[x.tag]) x.commits = extra[x.tag]; });
      all.sort(function (a, c) { return a.date < c.date ? 1 : a.date > c.date ? -1 : 0; });
      return { list: all, live: true };
    });
  }
  var builds = null;
  function getBuilds() {
    return builds || (builds = getWeb().then(function (w) {
      return liveBuilds(w.builds).catch(function () { return { list: w.builds.list, live: false }; }).then(function (r) {
        r.conf = w.builds;
        return r;
      });
    }));
  }
  function sourceOf(conf, id) { return conf.sources.filter(function (s) { return s.id === id; })[0] || {}; }
  var MAIN = { rom: /\.zip$/i, twrp: /\.img$/i, bootmenu: /\.(zip|img)$/i };
  var WHAT = [
    [/\.zip$/i, "rom", "TWRP zip (system, boot, kernel modules): the one to install", "Zip TWRP (system, boot, modules du noyau) : celui à installer"],
    [/^system\.img\.zst$/i, "", "System image for fastboot (zstd: unpack first)", "Image system pour fastboot (zstd : à décompresser d'abord)"],
    [/^system\.img$/i, "", "System image", "Image system"],
    [/bootmenu.*\.img$/i, "", "Boot image with the boot menu (TWRP / Android / Fastboot)", "Image de boot avec le menu de démarrage (TWRP / Android / Fastboot)"],
    [/^boot.*\.img$/i, "", "Boot image", "Image de boot"],
    [/^twrp.*\.img$/i, "", "Recovery image: flash to recovery", "Image recovery : à flasher dans recovery"],
    [/SHA256SUMS|\.sha256$/i, "", "Checksums of the files", "Empreintes des fichiers"],
    [/^build\.prop$/i, "", "Build properties", "Propriétés du build"],
  ];
  function describe(name, kind) {
    for (var i = 0; i < WHAT.length; i++) {
      if (WHAT[i][0].test(name) && (!WHAT[i][1] || WHAT[i][1] === kind)) return t(WHAT[i][2], WHAT[i][3]);
    }
    return "";
  }
  function mainAsset(b, kind) {
    var re = MAIN[kind] || /\.zip$/i;
    return (b.assets || []).filter(function (a) { return re.test(a.name); })[0] || null;
  }
  function liveNote(live) {
    return '<p class="live-note">' + (live ? t("Read live from GitHub.", "Lu en direct sur GitHub.")
      : t("From the copy updated every hour (GitHub could not be read live).", "Depuis la copie mise à jour toutes les heures (GitHub n'a pas pu être lu en direct).")) + "</p>";
  }
  function kindName(kind, version) {
    if (kind === "rom") return "LineageOS " + version;
    return kind === "twrp" ? "TWRP" : t("Boot menu", "Menu de démarrage");
  }

  function renderBuildCard(b, src, h) {
    var main = mainAsset(b, src.kind);
    var files = (b.assets || []).slice().sort(function (x, y) { return (y === main) - (x === main); }).map(function (a) {
      return '<li class="' + (a === main ? "main" : "") + '"><a href="' + esc(a.url) + '"><code>' + esc(a.name) + "</code></a>" +
        '<span class="what">' + describe(a.name, src.kind) + '</span><span class="size">' + size(a.size) + "</span></li>";
    }).join("");
    var commits = b.commits && b.commits.length ? "<details><summary>" + t("Changes since the build before", "Changements depuis le build d'avant") +
      " (" + b.commits.length + ')</summary><ul class="commits">' + b.commits.map(function (c) {
        return '<li><a href="' + esc(c.u) + '" lang="en" class="keep-lang">' + esc(c.m) + "</a></li>";
      }).join("") + "</ul></details>" : "";
    var notes = b.body ? "<details><summary>" + t("Release notes", "Notes de version") + '</summary><p class="notes">' +
      esc(b.body) + "</p></details>" : "";
    return '<article class="build-card"><header><h' + h + '><a href="' + esc(b.url) + '">' + esc(b.tag) + "</a></h" + h + ">" +
      '<span class="badge-new">' + t("latest", "dernier") + '</span><span class="meta">' + date(b.date) +
      (b.pre ? " · " + t("test build", "build de test") : "") + "</span></header>" +
      '<ul class="files">' + files + "</ul>" + commits + notes + "</article>";
  }

  function renderBuilds(el) {
    var kinds = (el.getAttribute("data-kind") || "rom").split(",");
    getBuilds().then(function (r) {
      var conf = r.conf;
      var list = r.list.filter(function (b) { return kinds.indexOf(sourceOf(conf, b.source).kind) >= 0; });
      var devices = (conf.order || Object.keys(conf.devices)).filter(function (d) {
        return list.some(function (b) { return sourceOf(conf, b.source).device === d; });
      });
      if (!devices.length) {
        done(el, '<p class="dyn-state">' + t("No build published yet. ", "Aucun build publié pour l'instant. ") +
          '<a href="' + esc(conf.devices[Object.keys(conf.devices)[0]].releases) + '">GitHub</a></p>');
        return;
      }
      var state = { device: store("localStorage", "device") };
      if (devices.indexOf(state.device) < 0) state.device = devices[0];
      function draw() {
        var mine = list.filter(function (b) { return sourceOf(conf, b.source).device === state.device; });
        var groups = [];
        mine.forEach(function (b) {
          var k = b.source + "|" + b.version;
          if (groups.indexOf(k) < 0) groups.push(k);
        });
        groups.sort(function (a, c) {
          var x = a.split("|"), y = c.split("|");
          return kinds.indexOf(sourceOf(conf, x[0]).kind) - kinds.indexOf(sourceOf(conf, y[0]).kind) ||
            parseFloat(y[1] || 0) - parseFloat(x[1] || 0);
        });
        var key = "build-group:" + state.device + ":" + kinds.join(",");
        var group = state[key] || store("localStorage", key);
        if (groups.indexOf(group) < 0) group = groups[0];
        state[key] = group;
        var g = group.split("|"), src = sourceOf(conf, g[0]);
        var shown = mine.filter(function (b) { return b.source === g[0] && b.version === g[1]; });
        var html = devices.length > 1 ? '<div class="tabs">' + seg("Head unit / Autoradio", devices.map(function (d) {
          return [d, both(conf.devices[d].name)];
        }), state.device, "data-device") + "</div>" : "";
        if (groups.length > 1) {
          html += '<div class="tabs">' + seg("Version", groups.map(function (k) {
            var p = k.split("|");
            return [k, kindName(sourceOf(conf, p[0]).kind, p[1])];
          }), group, "data-group") + "</div>";
        }
        html += renderBuildCard(shown[0], src, el.getAttribute("data-h") || "3");
        if (shown.length > 1) {
          html += "<details><summary>" + t("Older builds", "Builds précédents") + " (" + (shown.length - 1) + ")</summary><ul>" +
            shown.slice(1).map(function (b) {
              var m = mainAsset(b, src.kind);
              return '<li><a href="' + esc(b.url) + '">' + esc(b.tag) + "</a> · " + date(b.date) +
                (m ? ' · <a href="' + esc(m.url) + '">' + esc(m.name) + "</a>" : "") + "</li>";
            }).join("") + "</ul></details>";
        }
        html += liveNote(r.live) + '<p><a class="btn text" href="' + esc(conf.devices[state.device].releases) + '">' +
          t("Every build on GitHub", "Tous les builds sur GitHub") + "</a></p>";
        done(el, html);
      }
      el.addEventListener("click", function (e) {
        var d = e.target.closest("[data-device]"), gb = e.target.closest("[data-group]");
        if (d) { state.device = d.getAttribute("data-device"); store("localStorage", "device", state.device); draw(); focusAgain(el, "[data-device]", state.device); }
        if (gb) {
          var key = "build-group:" + state.device + ":" + kinds.join(",");
          state[key] = gb.getAttribute("data-group"); store("localStorage", key, state[key]); draw();
          focusAgain(el, "[data-group]", state[key]);
        }
      });
      draw();
    }).catch(function () { failed(el, "https://github.com/LibreHU/android_device_alps_ac8257_demo/releases", ["The builds on GitHub", "Les builds sur GitHub"]); });
  }
  function focusAgain(el, sel, value) {
    var b = Array.prototype.filter.call(el.querySelectorAll(sel), function (x) {
      return x.getAttribute(sel.slice(1, -1)) === value;
    })[0];
    if (b) b.focus();
  }

  // Home page: the latest build of each head unit and LineageOS version, its zip one click away.
  function renderRomSummary(el) {
    getBuilds().then(function (r) {
      var seen = {}, cards = [];
      r.list.forEach(function (b) {
        var s = sourceOf(r.conf, b.source);
        if (s.kind !== "rom" || seen[b.source + b.version]) return;
        seen[b.source + b.version] = 1;
        var m = mainAsset(b, "rom");
        cards.push('<div class="card"><span class="tag">' + both(r.conf.devices[s.device].name) + "</span><h3>LineageOS " + esc(b.version) +
          '</h3><p class="meta">' + date(b.date) + " · <code>" + esc(b.tag.split("-").pop()) + '</code></p><p class="actions mt-16">' +
          (m ? '<a class="btn small" href="' + esc(m.url) + '">' + t("Download the zip", "Télécharger le zip") + " <small>" + size(m.size) + "</small></a>" : "") +
          '<a class="btn small text" href="lineageos.html#download">' + t("All files", "Tous les fichiers") + "</a></p></div>");
      });
      done(el, cards.length ? '<div class="grid">' + cards.join("") + "</div>" + liveNote(r.live) :
        '<p class="dyn-state">' + t("No build published yet.", "Aucun build publié pour l'instant.") + "</p>");
    }).catch(function () { failed(el, "lineageos.html#download", ["LineageOS page", "Page LineageOS"]); });
  }

  // ---- Apps, zips ------------------------------------------------------------------------------------------------------

  function renderApps(el) {
    getWeb().then(function (w) {
      var names = {}, editions = w.editions.map(function (e) { names[e[0]] = e[1]; return e[0]; });
      var edition = store("localStorage", "edition");
      if (editions.indexOf(edition) < 0) edition = editions[0];
      function draw() {
        var rows = w.apps.map(function (a) {
          var pick = a.builds.filter(function (b) { return b.branch === edition; })[0] || a.builds[0];
          var buttons = a.builds.length ? a.builds.map(function (b) {
            var primary = b === pick && !a.legacy;
            return '<a class="btn small' + (primary ? "" : " ghost") + '" href="' + esc(b.url) + '">' + both(b.label) + "</a>";
          }).join(" ") : '<a class="btn small ghost" href="' + esc(a.releases) + '">Releases</a>';
          var ver = pick ? '<a class="ver" href="changelog.html#' + esc(a.id) + '">' + esc(pick.version) + (pick.date ? " · " + date(pick.date) : "") + "</a>" : "";
          return '<tr id="app-' + esc(a.id) + '"><td><strong>' + esc(a.name) + "</strong>" + (a.note ? ' <span class="muted">(' + both(a.note) + ")</span>" : "") +
            ver + "</td><td>" + both(a.role) + '</td><td><div class="dl">' + buttons + "</div></td></tr>";
        }).join("");
        done(el, '<div class="edition-pick">' + seg("Edition / Édition", editions.map(function (k) { return [k, both(names[k])]; }), edition, "data-edition") +
          "<p>" + t("Your edition's build is the filled button.", "Le bouton plein est le build de votre édition.") + "</p></div>" +
          table([t("App", "Appli"), t("What it does", "Rôle"), t("Download (APK)", "Télécharger (APK)")], rows, "", "Apps / Applis"));
      }
      el.addEventListener("click", function (e) {
        var b = e.target.closest("[data-edition]");
        if (!b) return;
        edition = b.getAttribute("data-edition");
        store("localStorage", "edition", edition);
        draw();
        focusAgain(el, "[data-edition]", edition);
      });
      draw();
    }).catch(function () { failed(el, "https://github.com/LibreHU", ["The apps on GitHub", "Les applis sur GitHub"]); });
  }

  function renderZips(el) {
    getWeb().then(function (w) {
      var body = w.zips.categories.map(function (c) {
        return '<tr class="cat"><th colspan="2">' + both(c.name) + "</th></tr>" + c.rows.map(function (r) {
          return "<tr><td><strong>" + both(r.title) + '</strong></td><td><div class="dl">' + r.files.map(function (f, i) {
            return '<a class="btn small' + (i ? " ghost" : "") + '" href="' + esc(f.url) + '">' + both(f.label) +
              (f.version ? " <small>" + esc(f.version) + "</small>" : "") + "</a>";
          }).join(" ") + "</div></td></tr>";
        }).join("");
      }).join("");
      done(el, table([t("Zip", "Zip"), t("Download", "Télécharger")], body, "zips", "Zips"));
    }).catch(function () { failed(el, "https://github.com/LibreHU/LibreHU-flashablesZips/releases/tag/zips", ["The zips on GitHub", "Les zips sur GitHub"]); });
  }

  // Hero of the home page: what was published last.
  function renderLatest(el) {
    Promise.all([getWeb(), getBuilds()]).then(function (x) {
      var w = x[0], r = x[1], chips = [];
      var svc = w.apps.filter(function (a) { return a.id === "service"; })[0];
      if (svc && svc.builds[0]) chips.push(['download.html', "LibreHU service " + esc(svc.builds[0].version), svc.builds[0].date]);
      var firstOf = function (kind) {
        return r.list.filter(function (b) { var s = sourceOf(r.conf, b.source); return s.kind === kind && s.device === "ujc201"; })[0];
      };
      var tw = firstOf("twrp"), rom = firstOf("rom");
      if (tw) chips.push(["lineageos.html#download", "TWRP " + esc(tw.tag.replace(/^\D+/, "b")), tw.date]);
      if (rom) chips.push(["lineageos.html#download", "LineageOS " + esc(rom.version), rom.date]);
      done(el, chips.length ? '<p class="live-note latest">' + t("Latest:", "Dernières sorties :") + '</p><nav class="chips" aria-label="Latest / Dernières sorties">' +
        chips.map(function (c) { return '<a href="' + c[0] + '"><span>' + c[1] + (c[2] ? " · " + date(c[2]) : "") + "</span></a>"; }).join("") + "</nav>" : "");
    }).catch(function () { done(el, ""); });
  }

  // ---- Changelog -------------------------------------------------------------------------------------------------------

  function renderChangelog(el) {
    getJSON("data/log.json").then(function (log) {
      var LIMIT = 300;
      var state = { c: decodeURIComponent(location.hash.slice(1)), q: "", shown: LIMIT };
      if (!log.names[state.c]) state.c = "";
      function options() {
        var l = lang();
        return '<option value="">' + (l ? "Tout" : "Everything") + "</option>" + log.groups.map(function (g) {
          return g.ids.length ? '<optgroup label="' + esc(g.name[l]) + '">' + g.ids.map(function (id) {
            return '<option value="' + esc(id) + '"' + (id === state.c ? " selected" : "") + ">" + esc(log.names[id][l]) + "</option>";
          }).join("") + "</optgroup>" : "";
        }).join("");
      }
      var l0 = lang();
      done(el, '<div class="log-filter">' +
        '<label class="field sel"><span class="sr">' + t("Show", "Afficher") + '</span><select id="log-c">' + options() + "</select></label>" +
        '<label class="field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' +
        '<span class="sr">' + t("Search", "Rechercher") + '</span><input id="log-q" type="search" autocomplete="off" placeholder="' + (l0 ? "Rechercher" : "Search") + '"></label>' +
        '<span class="live-note" id="log-n" aria-live="polite"></span></div><div class="log" id="log-list"></div>');
      var sel = el.querySelector("#log-c"), q = el.querySelector("#log-q"), list = el.querySelector("#log-list"), count = el.querySelector("#log-n");
      function text(e) {
        return (e.m || (e.r ? e.r[0][0] + " " + e.r[1][0] + " " + e.r[0][1] + " " + e.r[1][1] : "")) + " " + log.names[e.c][2];
      }
      function draw() {
        var words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
        var match = log.entries.filter(function (e) {
          if (state.c && e.c !== state.c) return false;
          if (!words.length) return true;
          var s = text(e).toLowerCase();
          return words.every(function (w) { return s.indexOf(w) >= 0; });
        });
        count.innerHTML = t(num(match.length) + " entries", num(match.length, 1) + " entrées");
        var out = [], month = null, day = null;
        match.slice(0, state.shown).forEach(function (e) {
          if (e.d.slice(0, 7) !== month) {
            if (day) out.push("</ul>");
            month = e.d.slice(0, 7); day = null;
            var m = MONTHS[+e.d.slice(5, 7) - 1], y = e.d.slice(0, 4);
            out.push('<h2 class="month">' + t(m[0] + " " + y, m[1] + " " + y) + "</h2>");
          }
          if (e.d !== day) {
            if (day) out.push("</ul>");
            day = e.d;
            var dt = new Date(e.d + "T12:00:00Z"), w = DAYS[dt.getUTCDay()], mm = MONTHS[dt.getUTCMonth()], dd = dt.getUTCDate();
            out.push('<h3 class="day">' + t(w[0] + ", " + mm[0] + " " + dd, w[1] + " " + dd + " " + mm[1]) + "</h3><ul>");
          }
          var n = log.names[e.c];
          var label = '<span class="tag" title="' + esc(n[2]) + '">' + both([n[0], n[1]]) + "</span>";
          if (e.r) out.push('<li class="rel">' + label + '<a class="m" href="' + esc(e.u) + '"><strong>' + both(e.r[0]) + "</strong> " + both(e.r[1]) + "</a></li>");
          else out.push("<li>" + label + '<a class="m keep-lang" lang="en" href="' + esc(e.u) + '" title="' + esc(e.m) + '">' + esc(e.m) + "</a>" +
            (e.br ? ' <span class="br">(' + esc(e.br) + ")</span>" : "") + "</li>");
        });
        if (day) out.push("</ul>");
        if (!match.length) out.push('<p class="dyn-state">' + t("Nothing matches. Try another word or Everything.", "Rien ne correspond. Essayez un autre mot ou Tout.") + "</p>");
        if (match.length > state.shown) out.push('<p class="more-months"><button class="btn tonal" type="button" id="log-more">' + t("Show more", "Afficher plus") + "</button></p>");
        list.innerHTML = out.join("");
      }
      sel.addEventListener("change", function () {
        state.c = sel.value; state.shown = LIMIT;
        history.replaceState(null, "", state.c ? "#" + state.c : location.pathname);
        draw();
      });
      var timer = 0;
      q.addEventListener("input", function () {
        clearTimeout(timer);
        timer = setTimeout(function () { state.q = q.value; state.shown = LIMIT; draw(); }, 150);
      });
      list.addEventListener("click", function (e) {
        if (e.target.closest("#log-more")) { state.shown += LIMIT; draw(); }
      });
      document.addEventListener("librehu:lang", function () {
        sel.innerHTML = options();
        q.placeholder = lang() ? "Rechercher" : "Search";
      });
      draw();
    }).catch(function () { failed(el, "https://github.com/LibreHU", ["Commits on GitHub", "Commits sur GitHub"]); });
  }

  // ---- CAN: coverage bars, numbers, cars table -------------------------------------------------------------------------

  function pct(n, total) {
    var v = 100 * n / total, s = (v < 1 || (v >= 99 && v < 100)) ? v.toFixed(1) : v.toFixed(0);
    return [v, s + "%", s.replace(".", ",") + " %"];
  }
  function renderCanBars(el) {
    getWeb().then(function (w) {
      var c = w.can || {};
      if (!c.models) { done(el, ""); return; }
      var tried = c.tried || [];
      var rows = [[c.box_link || 0, "Link with the box", "Liaison avec le boîtier", "ok"],
        [(c.own || 0) + (c.same_protocol || 0), "Car decoded", "Voiture décodée", ""],
        [tried.length, "Tried on a car", "Essayée sur une voiture", ""]];
      var html = rows.map(function (r, i) {
        var p = pct(r[0], c.models);
        return '<div class="progress"><div class="label" id="can-bar-' + i + '">' + t(r[1], r[2]) + "<strong>" + t(p[1], p[2]) + '</strong></div><div class="bar ' + r[3] +
          '" role="progressbar" aria-labelledby="can-bar-' + i + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(p[0]) + '"><span style="width: ' + p[0].toFixed(1) + '%"></span></div></div>';
      }).join("");
      var list = esc(tried.join(", ")) || "-";
      html += '<p class="muted">' + t("Of the " + num(c.models) + " car models of Hiworld's catalogue (" + c.source + "): " + num(c.own) +
        " decoded by the car's own decoder, " + num(c.same_protocol) + " by the decoder of their box maker's protocol document; tried on a car: ",
        "Sur les " + num(c.models, 1) + " modèles de voitures du catalogue Hiworld (" + c.source + ") : " + num(c.own, 1) +
        " décodés par le décodeur de la voiture, " + num(c.same_protocol, 1) + " par celui du document de protocole de leur boîtier ; essayés sur une voiture : ") +
        list + ". " + t(num(c.cars) + " cars in " + num(c.profiles) + " profiles, " + num(c.generated) + " generated.",
          num(c.cars, 1) + " voitures dans " + num(c.profiles, 1) + " profils, dont " + num(c.generated, 1) + " générés.") +
        ' <a href="docs.html#can-cars">' + t("Which cars?", "Quelles voitures ?") + '</a> <a href="engine.html">' + t("How it works", "Comment ça marche") + "</a></p>";
      done(el, html);
    }).catch(function () { done(el, ""); });
  }
  function fillCanNumbers() {
    var slots = document.querySelectorAll("[data-can]");
    if (!slots.length) return;
    getWeb().then(function (w) {
      slots.forEach(function (s) {
        var v = (w.can || {})[s.getAttribute("data-can")];
        if (v != null) s.textContent = Number(v).toLocaleString(s.getAttribute("data-fmt") === "fr" ? "fr" : "en");
      });
    }).catch(function () {});
  }
  // Discord members and Liberapay patrons: read by the hourly CI (tools/releases.py), so the browser only talks to GitHub.
  // A count shows once it is known, zero included (a missing count would look broken).
  function fillCommunity() {
    var slots = document.querySelectorAll("[data-community]");
    if (!slots.length) return;
    getWeb().then(function (w) {
      slots.forEach(function (s) {
        var v = (w.community || {})[s.getAttribute("data-community")];
        if (typeof v !== "number") return;
        s.textContent = Number(v).toLocaleString(lang() ? "fr" : "en");
        var wrap = s.closest("[data-community-wrap]");
        if (wrap) wrap.hidden = false;
      });
    }).catch(function () {});
  }
  // A car model: a name, or [English, French] ("all models" of a make).
  function name(n) { return Array.isArray(n) ? both(n) : esc(n); }
  function renderCanCars(el) {
    getJSON("data/can-web.json").then(function (c) {
      var body = c.rows.map(function (r) {
        return '<tr class="cat"><th colspan="3">' + esc(r.proto) + (r.what ? ' <span class="what">' + both(r.what) + "</span>" : "") + "</th></tr>" +
          r.makes.map(function (m) {
            var names = m[1].map(function (x) {
              return name(x[0]) + (x[1] ? ' <span class="ok" title="tried on a car / essayée sur une voiture">✓</span>' : "");
            }).join(", ");
            var other = m[3].length ? "<br><small>" + m[3].map(function (x) { var n = Array.isArray(x[0]) ? x[0] : [x[0], x[0]]; return t(n[0] + ": v" + x[1], n[1] + " : v" + x[1]); }).join("; ") + "</small>" : "";
            return "<tr><td><strong>" + esc(m[0]) + "</strong></td><td>" + names + '</td><td class="since">v' + esc(m[2]) + other + "</td></tr>";
          }).join("");
      }).join("");
      done(el, '<p class="sub">' + t(num(c.cars) + " cars (years and trims apart) of " + num(c.makes) + " makes in " + num(c.profiles) +
        " profiles published by LibreHU-car-profiles (packs by make, downloaded by the service's CAN tab or LibreHU Apps), LibreHU service v" + c.service + ".",
        num(c.cars, 1) + " voitures (années et finitions à part) de " + num(c.makes, 1) + " marques dans " + num(c.profiles, 1) +
        " profils publiés par LibreHU-car-profiles (paquets par marque, téléchargés par l'onglet CAN du service ou LibreHU Apps), LibreHU service v" + c.service + ".") +
        "</p>" + table([t("Make", "Marque"), t("Models", "Modèles"), t("Since (service)", "Depuis (service)")], body, "cars", "Cars / Voitures"));
    }).catch(function () { failed(el, "https://github.com/LibreHU/LibreHU-car-profiles", ["LibreHU-car-profiles on GitHub", "LibreHU-car-profiles sur GitHub"]); });
  }

  // ---- LineageOS: what's new, from the published ROM builds (release notes + changes since the build before) --------

  function renderRomChanges(el) {
    getBuilds().then(function (r) {
      var roms = r.list.filter(function (b) { return sourceOf(r.conf, b.source).kind === "rom"; })
        .sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 12);
      if (!roms.length) throw new Error("no ROM build");
      done(el, '<div class="changes">' + roms.map(function (b) {
        var src = sourceOf(r.conf, b.source), dev = r.conf.devices[src.device];
        var commits = (b.commits || []).map(function (c) {
          return '<li><a href="' + esc(c.u) + '" lang="en" class="keep-lang">' + esc(c.m) + "</a></li>";
        }).join("");
        // Release notes are written in French by the ROM CI: marked so, and always shown.
        var notes = b.body ? "<details><summary>" + t("Release notes", "Notes de version") + '</summary><p class="notes keep-lang" lang="fr">' +
          esc(b.body) + "</p></details>" : "";
        return '<div class="card"><span class="tag">' + both(dev.name) + "</span>" +
          "<h3>LineageOS " + esc(b.version) + " · " + date(b.date) + "</h3>" +
          '<p class="meta">' + (b.pre ? t("Test build", "Build de test") + " · " : "") + '<a href="' + esc(b.url) + '"><code>' + esc(b.tag) + "</code></a></p>" +
          (commits ? "<ul>" + commits + "</ul>" : "") + notes + "</div>";
      }).join("") + "</div>" + liveNote(r.live));
    }).catch(function () { failed(el, "https://github.com/LibreHU/android_device_alps_ac8257_demo/releases", ["The builds on GitHub", "Les builds sur GitHub"]); });
  }

  // ---- Home: "Does it work on my head unit?" (site.json "status", no date written in the page) ------------------------

  function renderDeviceCheck(el) {
    getWeb().then(function (w) {
      var list = (w.status && w.status.devices) || [];
      if (!list.length) throw new Error("no status");
      var cur = store("localStorage", "check-device");
      if (!list.some(function (d) { return d.id === cur; })) cur = list[0].id;
      function answer(d) {
        var li = function (cls) { return function (x) { return '<li class="' + cls + '">' + both(x) + "</li>"; }; };
        var href = d.link[0];
        return '<div class="answer" aria-live="polite"><h3>' + both(d.name) + ' <span class="status ' + esc(d.state) + '">' + both(d.label) + "</span></h3>" +
          '<p class="how">' + both(d.how) + "</p><ul>" + (d.yes || []).map(li("yes")).join("") + (d.no || []).map(li("no")).join("") + "</ul>" +
          '<a class="btn tonal" href="' + esc(href) + '">' + t(d.link[1], d.link[2]) + "</a></div>";
      }
      function draw() {
        var d = list.filter(function (x) { return x.id === cur; })[0];
        done(el, '<div class="check"><div>' + seg(t("Head unit", "Autoradio"), list.map(function (x) { return [x.id, both(x.name)]; }), cur, "data-check") +
          "</div>" + answer(d) + "</div>");
      }
      draw();
      el.addEventListener("click", function (e) {
        var b = e.target.closest("[data-check]");
        if (!b || b.getAttribute("data-check") === cur) return;
        cur = b.getAttribute("data-check");
        store("localStorage", "check-device", cur);
        draw();
        var again = el.querySelector('[data-check="' + cur + '"]');
        if (again) again.focus();
      });
    }).catch(function () { failed(el, "headunits.html", ["Head units and what works", "Autoradios et ce qui marche"]); });
  }

  // ---- Home: hero screen picker (the shape behind the screen morphs with the choice) ----------------------------------

  function heroPicker() {
    var art = document.querySelector(".hx-art");
    if (!art) return;
    var img = art.querySelector(".hx-screen img"), shape = art.querySelector(".hx-shape");
    document.querySelectorAll("[data-shot]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (b.getAttribute("aria-pressed") === "true") return;
        document.querySelectorAll("[data-shot]").forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
        shape.className = "hx-shape " + (b.getAttribute("data-shape") || "");
        img.classList.add("swap");
        setTimeout(function () {
          img.src = b.getAttribute("data-shot");
          img.alt = b.getAttribute("data-alt-" + (lang() ? "fr" : "en"));
          img.classList.remove("swap");
        }, 160);
      });
    });
    document.addEventListener("librehu:lang", function () {
      var b = document.querySelector('[data-shot][aria-pressed="true"]');
      if (b) img.alt = b.getAttribute("data-alt-" + (lang() ? "fr" : "en"));
    });
  }

  // ---- Links that follow the releases ----------------------------------------------------------------------------------

  function resolveLinks() {
    var links = document.querySelectorAll("a[data-dl]");
    if (!links.length) return;
    var needBuilds = Array.prototype.some.call(links, function (a) { return a.getAttribute("data-dl").indexOf("build:") === 0; });
    Promise.all([getWeb(), needBuilds ? getBuilds() : null]).then(function (x) {
      var w = x[0], r = x[1];
      links.forEach(function (a) {
        var p = a.getAttribute("data-dl").split(":"), url = null, title = "";
        if (p[0] === "zip") {
          var ids = Object.keys(w.zips.byId).filter(function (id) {
            return p[1].slice(-1) === "*" ? id.indexOf(p[1].slice(0, -1)) === 0 && !w.zips.byId[id].hidden : id === p[1];
          });
          var z = ids.length ? w.zips.byId[ids[0]] : null;
          if (z) { url = z.url; title = z.version; }
        } else if (p[0] === "app") {
          var app = w.apps.filter(function (x) { return x.id === p[1]; })[0];
          var b = app && (app.builds.filter(function (x) { return x.branch === p[2]; })[0] || app.builds[0]);
          if (b) { url = b.url; title = b.version; }
        } else if (p[0] === "file") {
          var f = (w.files || {})[p[1]];
          if (f) { url = f.url; title = plain(date(f.date) + " · " + size(f.size)); }
        } else if (p[0] === "build" && r) {
          var re = new RegExp(p[p.length - 1]);
          var bd = r.list.filter(function (x) { return x.source === p[1] && (p.length < 4 || x.version === p[2]); })[0];
          var as = bd && bd.assets.filter(function (x) { return re.test(x.name); })[0];
          if (as) { url = as.url; title = bd.tag; }
        }
        if (url) {
          a.href = url;
          if (title) a.title = title;
        }
      });
    }).catch(function () {});
  }

  // ---- Steps per head unit: <div class="by-device"><section data-device="…"><h4>name</h4>…</section>…</div> ----------
  // One section shown, picked with segmented buttons (same choice as the home page's "Does it work on my head unit?").
  // Without JavaScript every section stays visible, each under its own title.

  function byDevice() {
    var groups = document.querySelectorAll(".by-device");
    if (!groups.length) return;
    var cur = store("localStorage", "check-device");
    function show(id) {
      groups.forEach(function (g) {
        var secs = g.querySelectorAll(":scope > section[data-device]");
        var has = Array.prototype.some.call(secs, function (x) { return x.getAttribute("data-device") === id; });
        var pick = has ? id : secs[0].getAttribute("data-device");
        secs.forEach(function (x) { x.hidden = x.getAttribute("data-device") !== pick; });
        g.querySelectorAll("[data-dev]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-dev") === pick)); });
      });
    }
    groups.forEach(function (g) {
      var secs = g.querySelectorAll(":scope > section[data-device]");
      if (secs.length < 2) return;
      var items = Array.prototype.map.call(secs, function (x) {
        var h = x.querySelector("h4");
        return [x.getAttribute("data-device"), h ? h.innerHTML : x.getAttribute("data-device")];
      });
      var bar = document.createElement("div");
      bar.className = "dev-pick";
      bar.innerHTML = seg(t("Head unit", "Autoradio"), items, items[0][0], "data-dev");
      g.insertBefore(bar, g.firstChild);
      g.classList.add("picked");
      bar.addEventListener("click", function (e) {
        var b = e.target.closest("[data-dev]");
        if (!b) return;
        cur = b.getAttribute("data-dev");
        store("localStorage", "check-device", cur);
        show(cur);
      });
    });
    show(cur);
  }

  // ---- Start --------------------------------------------------------------------------------------------------------------

  var RENDER = { apps: renderApps, zips: renderZips, latest: renderLatest, "rom-summary": renderRomSummary, builds: renderBuilds,
    changelog: renderChangelog, "can-bars": renderCanBars, "can-cars": renderCanCars, "device-check": renderDeviceCheck, "rom-changes": renderRomChanges };
  if (!window.fetch || !window.Promise) return;
  document.querySelectorAll("[data-dyn]").forEach(function (el) {
    var f = RENDER[el.getAttribute("data-dyn")];
    if (f) f(el);
    // A block this script does not know (a page newer than the script): its link instead of an endless loader.
    else failed(el, "https://github.com/LibreHU", ["On GitHub", "Sur GitHub"]);
  });
  resolveLinks();
  fillCanNumbers();
  fillCommunity();
  heroPicker();
  byDevice();
})();
