// Top app bar and page chrome: language, theme, "More" menu, navigation drawer, Discord counts, contents of long pages.
// The language and theme are chosen in the page's <head> (before drawing) and kept in localStorage.
(function () {
  var html = document.documentElement;
  function save(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  // Old links to sections that left the home page (14/12/2026): send them to their new page.
  var MOVED = { "#download": "download.html", "#install": "download.html#install", "#compat": "download.html#compat",
    "#roadmap": "roadmap.html", "#features": "#what" };
  if (/(^|\/)(index\.html)?$/.test(location.pathname) && MOVED[location.hash]) {
    var to = MOVED[location.hash];
    if (to.charAt(0) === "#") location.hash = to; else location.replace(to);
  }

  // Language (EN / FR segmented buttons, in the bar and in the drawer).
  function setLang(lang) {
    html.setAttribute("data-lang", lang);
    html.lang = lang;
    document.querySelectorAll(".seg button[data-lang]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
    });
    var t = document.querySelector('meta[name="title-' + lang + '"]');
    if (t) document.title = t.content;
    document.dispatchEvent(new CustomEvent("librehu:lang"));
  }
  document.querySelectorAll(".seg button[data-lang]").forEach(function (b) {
    b.addEventListener("click", function () { save("lang", b.dataset.lang); setLang(b.dataset.lang); });
  });
  setLang(html.getAttribute("data-lang") || "en");

  // Theme: follows the system until the button is used, then light / dark as chosen.
  var themeBtn = document.querySelector(".theme-btn");
  var system = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function dark() {
    var t = html.getAttribute("data-theme");
    return t ? t === "dark" : !!(system && system.matches);
  }
  function showTheme() { if (themeBtn) themeBtn.setAttribute("aria-pressed", String(dark())); }
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      var next = dark() ? "light" : "dark";
      var apply = function () { html.setAttribute("data-theme", next); save("theme", next); showTheme(); };
      var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!document.startViewTransition || still) { apply(); return; }
      // The new theme grows as a circle from the button (M3 Expressive: slow spatial movement, standard scheme).
      var r = themeBtn.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      html.style.setProperty("--vt-x", x + "px");
      html.style.setProperty("--vt-y", y + "px");
      html.style.setProperty("--vt-r", Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + "px");
      document.startViewTransition(apply);
    });
  }
  if (system && system.addEventListener) system.addEventListener("change", showTheme);
  showTheme();

  // Bar raised once the page scrolls.
  var bar = document.querySelector(".appbar");
  if (bar) {
    var onScroll = function () { bar.classList.toggle("scrolled", window.scrollY > 4); };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  // "More" menu (wide screens): opens on click, closes on Escape, outside click or after choosing.
  var moreBtn = document.querySelector(".more > button");
  var menu = document.getElementById("more-menu");
  function closeMenu(focus) {
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    menu.classList.remove("open");
    moreBtn.setAttribute("aria-expanded", "false");
    if (focus) moreBtn.focus();
  }
  if (moreBtn && menu) {
    moreBtn.addEventListener("click", function () {
      if (!menu.hidden) { closeMenu(false); return; }
      menu.hidden = false;
      menu.classList.add("open");
      moreBtn.setAttribute("aria-expanded", "true");
      var first = menu.querySelector("a");
      if (first) first.focus();
    });
    menu.addEventListener("keydown", function (e) {
      var items = Array.prototype.slice.call(menu.querySelectorAll("a"));
      var i = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
      if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    });
    document.addEventListener("click", function (e) { if (!e.target.closest(".more")) closeMenu(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMenu(true); });
  }

  // Navigation drawer (small screens): modal, with a scrim; Escape or the scrim closes it.
  var menuBtn = document.querySelector(".menu-btn");
  var drawer = document.getElementById("drawer");
  var scrim = document.querySelector(".scrim");
  function setDrawer(open) {
    if (!drawer) return;
    drawer.classList.toggle("open", open);
    drawer.setAttribute("aria-hidden", String(!open));
    if ("inert" in drawer) drawer.inert = !open;
    menuBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      scrim.hidden = false;
      requestAnimationFrame(function () { scrim.classList.add("open"); });
      var cur = drawer.querySelector('[aria-current="page"]') || drawer.querySelector("a");
      if (cur) cur.focus();
    } else {
      scrim.classList.remove("open");
      setTimeout(function () { if (!drawer.classList.contains("open")) scrim.hidden = true; }, 250);
    }
  }
  if (menuBtn && drawer && scrim) {
    if ("inert" in drawer) drawer.inert = true;
    menuBtn.addEventListener("click", function () { setDrawer(true); });
    scrim.addEventListener("click", function () { setDrawer(false); menuBtn.focus(); });
    drawer.querySelector(".drawer-close").addEventListener("click", function () { setDrawer(false); menuBtn.focus(); });
    drawer.addEventListener("click", function (e) { if (e.target.closest("a")) setDrawer(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && drawer.classList.contains("open")) { setDrawer(false); menuBtn.focus(); }
    });
  }
})();

// Discord: member and online counts from the public invite (shown only when the request works).
(function () {
  var slots = document.querySelectorAll("[data-discord]");
  if (!slots.length || !window.fetch) return;
  fetch("https://discord.com/api/v10/invites/aP4JZMavxB?with_counts=true")
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (!d || d.approximate_member_count == null) return;
      slots.forEach(function (el) {
        var v = el.dataset.discord === "online" ? d.approximate_presence_count : d.approximate_member_count;
        el.textContent = String(v);
        var wrap = el.closest("[data-discord-counts]");
        if (wrap) wrap.hidden = false;
      });
    })
    .catch(function () {});
})();

// Contents of long pages: folded on small screens, folded again after following a link; the section on screen marked.
(function () {
  var toc = document.querySelector(".toc details");
  if (!toc || !window.matchMedia) return;
  var small = window.matchMedia("(max-width: 900px)");
  if (small.matches) toc.open = false;
  toc.addEventListener("click", function (e) {
    if (small.matches && e.target.closest("a")) toc.open = false;
  });
  if (!window.IntersectionObserver) return;
  var links = {};
  toc.querySelectorAll('a[href^="#"]').forEach(function (a) { links[decodeURIComponent(a.getAttribute("href").slice(1))] = a; });
  var seen = new IntersectionObserver(function (items) {
    items.forEach(function (it) {
      if (!it.isIntersecting) return;
      var a = links[it.target.id];
      if (!a) return;
      toc.querySelectorAll("a.active").forEach(function (x) { x.classList.remove("active"); });
      a.classList.add("active");
    });
  }, { rootMargin: "-80px 0px -70% 0px" });
  Object.keys(links).forEach(function (id) {
    var el = document.getElementById(id);
    if (el) seen.observe(el);
  });
})();
