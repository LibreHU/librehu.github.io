#!/usr/bin/env python3
"""Builds the long pages of the site from src/*.html (no dependency, Python 3.8+).

Shorthand in the sources, expanded into the two languages the pages carry (CSS shows one):
  <t>English<fr>Français</t>                  -> <span lang="en">…</span><span lang="fr">…</span>
  <p class="x" bi>English<fr>Français</p>     -> <p class="x"><span lang="en">…</span><span lang="fr">…</span></p>
    (any tag: h1-h4, p, li, td, th, summary, figcaption…; one element, so ids and table columns stay single;
    the tag must not contain itself)
  {{head:<en title>|<fr title>|<description>}}, {{bar:<page>}}, {{foot}}: shared head, top app bar, footer.
  <div data-dyn="apps|zips|rom-summary|builds|changelog|can-cars|can-bars"></div>: filled at load time by
    assets/site.js from data/web.json, data/log.json, data/can-web.json (written here from data/releases.json,
    data/changelog.json, data/can.json and tools/site.json; the builds are also read live from the GitHub API).
  <a data-dl="zip:<id>|zip:<prefix>*|app:<id>[:<branch>]|build:<source>[:<version>]:<file pattern>" href="<fallback>">:
    links that site.js points at the current file (the href stays as written when the data cannot be read).
  {{can_n_<key>_<en|fr>}}: a CAN coverage number (data/can.json), refreshed by site.js.

Run from the repository root: python3 tools/build.py   (writes <name>.html next to index.html)
"""

import datetime
import collections
import html
import hashlib
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent

HEAD = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{en}</title>
<meta name="title-en" content="{en}">
<meta name="title-fr" content="{fr}">
<meta name="description" content="{desc}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#fef7ff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#141218" media="(prefers-color-scheme: dark)">
<link rel="icon" href="{up}assets/favicon.svg" type="image/svg+xml">
<link rel="preload" href="{up}assets/fonts/roboto-flex-latin.woff2" as="font" type="font/woff2" crossorigin>
<script>
  // Language and theme before drawing. Language: saved choice, else the browser's first French or English language,
  // else English. Theme: saved choice (light / dark), else the system's.
  (function () {{
    var l = null, t = null;
    try {{ l = localStorage.getItem("lang"); t = localStorage.getItem("theme"); }} catch (e) {{}}
    if (l !== "fr" && l !== "en") {{
      l = "en";
      var langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || "en"];
      for (var i = 0; i < langs.length; i++) {{
        var c = String(langs[i]).toLowerCase().slice(0, 2);
        if (c === "fr" || c === "en") {{ l = c; break; }}
      }}
    }}
    document.documentElement.setAttribute("data-lang", l);
    document.documentElement.lang = l;
    if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
  }})();
</script>
<link rel="stylesheet" href="{up}assets/shapes.css">
<link rel="stylesheet" href="{up}assets/style.css">
</head>
<body>"""

# Top app bar: the five main places; the others in the "More" menu (wide screens) and in the drawer (small screens).
NAV = [
    ("download.html", "Download", "Télécharger"),
    ("lineageos.html", "LineageOS", "LineageOS"),
    ("changelog.html", "Changelog", "Nouveautés"),
    ("docs.html", "Docs", "Docs"),
    ("tutorials.html", "Tutorials", "Tutos"),
]
MORE = [
    ("toolbox/index.html", "Toolbox", "Outils"),
    ("engine.html", "Engine", "Moteur"),
    ("developers.html", "Developers", "Développeurs"),
    ("screenshots/index.html", "Screenshots", "Captures"),
    ("headunits.html", "Head units", "Autoradios"),
    ("roadmap.html", "Roadmap", "Feuille de route"),
    ("thanks.html", "Thanks", "Remerciements"),
]

DISCORD = "https://discord.gg/aP4JZMavxB"
DISCORD_PATH = re.search(r'd="([^"]+)"', (ROOT / "assets" / "discord.svg").read_text()).group(1)
LIBERAPAY = "https://liberapay.com/DokT/donate"
LIBERAPAY_PATH = re.search(r'd="([^"]+)"', (ROOT / "assets" / "liberapay.svg").read_text()).group(1)

ICON = {
    "menu": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    "close": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    "down": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    "theme": '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3a9 9 0 1 0 0 18V3z"/><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
}


def link(up: str, href: str, en: str, fr: str, page: str, cls: str = "navlink") -> str:
    current = ' aria-current="page"' if "#" not in href and href == page else ""
    return f'<a class="{cls}" href="{up}{href}"{current}><span lang="en">{en}</span><span lang="fr">{fr}</span></a>'


def seg() -> str:
    return ('<div class="seg" role="group" aria-label="Language / Langue">'
            '<button type="button" data-lang="en" aria-pressed="false">EN</button>'
            '<button type="button" data-lang="fr" aria-pressed="false">FR</button></div>')


def bar(page: str, up: str) -> str:
    main = "\n      ".join(link(up, h, en, fr, page) for h, en, fr in NAV)
    more = "\n        ".join(f"<li>{link(up, h, en, fr, page, 'item')}</li>" for h, en, fr in MORE)
    in_more = ' has-current' if any("#" not in h and h == page for h, _, _ in MORE) else ""
    drawer = "\n    ".join(link(up, h, en, fr, page) for h, en, fr in NAV + MORE)
    brand = f'<a class="brand" href="{up}index.html"><img src="{up}assets/favicon.svg" alt="" width="32" height="32"> LibreHU</a>'
    return f"""
<a class="skip" href="#main"><span lang="en">Skip to content</span><span lang="fr">Aller au contenu</span></a>
<header class="appbar">
  <div class="wrap">
    <button class="icon-btn menu-btn" type="button" aria-controls="drawer" aria-expanded="false">{ICON["menu"]}<span class="sr">Menu</span></button>
    {brand}
    <nav class="primary" aria-label="Sections">
      {main}
      <div class="more">
        <button class="navlink{in_more}" type="button" aria-haspopup="true" aria-expanded="false" aria-controls="more-menu"><span lang="en">More</span><span lang="fr">Plus</span>{ICON["down"]}</button>
        <ul class="menu-surface" id="more-menu" hidden>
        {more}
        </ul>
      </div>
    </nav>
    {seg()}
    <button class="icon-btn theme-btn" type="button" aria-pressed="false">{ICON["theme"]}<span class="sr"><span lang="en">Dark theme</span><span lang="fr">Thème sombre</span></span></button>
    <a class="icon-btn liberapay-link" href="{LIBERAPAY}" rel="noopener" title="Liberapay"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="{LIBERAPAY_PATH}"/></svg><span class="sr"><span lang="en">Donate (Liberapay)</span><span lang="fr">Faire un don (Liberapay)</span></span></a>
    <a class="icon-btn discord-link" href="{DISCORD}" rel="noopener" title="Discord"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="{DISCORD_PATH}"/></svg><span class="sr">Discord</span></a>
  </div>
</header>
<div class="scrim" hidden></div>
<nav class="drawer" id="drawer" aria-label="Menu" aria-hidden="true">
  <div class="drawer-head">{brand}<button class="icon-btn drawer-close" type="button">{ICON["close"]}<span class="sr"><span lang="en">Close the menu</span><span lang="fr">Fermer le menu</span></span></button></div>
    {drawer}
  <div class="drawer-foot">{seg()}</div>
</nav>"""


def foot(up: str) -> str:
    links = [("https://github.com/LibreHU", "GitHub", "GitHub"), (DISCORD, "Discord", "Discord"),
             ("mailto:librehu@proton.me", "Contact", "Contact"), (LIBERAPAY, "Donate", "Faire un don"),
             (f"{up}docs.html", "Docs", "Docs"), (f"{up}tutorials.html", "Tutorials", "Tutos"),
             (f"{up}developers.html", "Developers", "Développeurs"), (f"{up}thanks.html", "Thanks", "Remerciements"),
             (f"{up}developers.html#licences", "Licence", "Licence"),
             (f"{up}legal.html", "Legal notice and privacy", "Mentions légales et confidentialité")]
    nav = "\n      ".join(f'<a href="{h}"{' class="donate"' if h == LIBERAPAY else ""}>{both(en, fr)}</a>' for h, en, fr in links)
    return f"""
<footer>
  <div class="wrap">
    <p><span lang="en">LibreHU — independent project, not affiliated with Jancar, Autochips, Google or Apple.</span><span lang="fr">LibreHU — projet indépendant, sans lien avec Jancar, Autochips, Google ou Apple.</span></p>
    <nav aria-label="Links / Liens">
      {nav}
    </nav>
  </div>
</footer>

<script src="{up}assets/lang.js"></script>
<script src="{up}assets/site.js"></script>
</body>
</html>
"""


INLINE = re.compile(r"<t>(.*?)<fr>(.*?)</t>", re.S)
BLOCK = re.compile(r"<(\w+)((?:\s(?!bi[\s>])[^\s>]+)*)\sbi((?:\s[^>]*)?)>(.*?)<fr>(.*?)</\1>", re.S)


def thanks_html(kind: str) -> str:
    """thanks.html from tools/site.json "thanks": the people cards, or the donors (a note while the list is empty)."""
    t = json.loads((ROOT / "tools" / "site.json").read_text(encoding="utf-8")).get("thanks", {})
    if kind == "donors":
        donors = t.get("donors", [])
        if not donors:
            return ('<p lang="en">The list is coming. Want to appear on it, or to stay anonymous? Say so on Discord or by mail '
                    'after your donation.</p><p lang="fr">La liste arrive. Vous voulez y apparaître, ou rester anonyme ? Dites-le '
                    'sur Discord ou par mail après votre don.</p>')
        items = "".join(f'<li><strong>{d["name"]}</strong>' + (f' : {both(*d["note"])}' if d.get("note") else "") + "</li>"
                        for d in donors)
        return f'<ul class="donors">{items}</ul>'
    out = []
    for p in t.get("people", []):
        if p.get("picture"):
            avatar = (f'<figure class="avatar"><img src="{p["picture"]}" alt="{p["name"]}" width="96" height="96" '
                      'loading="lazy"></figure>')
        else:
            avatar = f'<figure class="avatar letter" aria-hidden="true"><span>{p["letter"]}</span></figure>'
        tags = " · ".join(both(*x) for x in p.get("tags", []))
        done = "".join(f"<li>{both(*x)}</li>" for x in p.get("done", []))
        credit = f'<p class="credit muted">{both(*p["credit"])}</p>' if p.get("credit") else ""
        out.append(f'<article class="card person" id="{p["id"]}">{avatar}<div class="who"><h3>{p["name"]}</h3>'
                   f'<p class="handle">{p["handle"]}</p><p class="tags">{tags}</p></div><ul class="done">{done}</ul>'
                   f"{credit}</article>")
    return "\n".join(out)


def status_html(kind: str) -> str:
    """lineageos.html#status ("rom") and roadmap.html ("roadmap") from tools/site.json "status" (plain words, no date)."""
    st = json.loads((ROOT / "tools" / "site.json").read_text(encoding="utf-8")).get("status", {})
    if kind == "roadmap":
        cards = []
        for c in st.get("roadmap", []):
            body = f'<div data-dyn="{c["dyn"]}"></div>' if c.get("dyn") else f'<p>{both(*c["text"])}</p>'
            cards.append(f'<div class="card"><span class="status {c["state"]}">{both(*c["label"])}</span>'
                         f'<h3>{both(*c["title"])}</h3>{body}</div>')
        return '<div class="grid">' + "".join(cards) + "</div>"
    kinds = (("works", "done", ("works", "marche"), ("Tried on a unit", "Essayé sur un autoradio")),
             ("totry", "wip", ("to try", "à essayer"), ("In the builds, not confirmed yet", "Dans les builds, pas encore confirmé")),
             ("issues", "plan", ("known issues", "problèmes connus"), ("Still open", "Encore ouvert")))
    out = []
    for r in st.get("rom", []):
        cards = []
        for key, cls, chip, title in kinds:
            items = r.get(key) or []
            if not items:
                continue
            lis = "".join(f"<li>{both(*x)}</li>" for x in items)
            cards.append(f'<div class="card"><span class="status {cls}">{both(*chip)}</span><h4>{both(*title)}</h4>'
                         f'<ul class="plain">{lis}</ul></div>')
        out.append(f'<h3 id="status-{r["device"]}">{both(*r["name"])}</h3><div class="grid">' + "".join(cards) + "</div>")
    return "\n".join(out)


def repos_html() -> str:
    """developers.html#repos from the OTA catalogue (data/releases.json, refreshed hourly), tools/site.json "system"
    and "repos": a new app or system repository appears without editing the page."""
    conf = json.loads((ROOT / "tools" / "site.json").read_text(encoding="utf-8"))
    path = ROOT / "data" / "releases.json"
    rel = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    rows = {}

    def add(repo, what, branches):
        r = rows.setdefault(repo, {"what": [], "branches": []})
        if what and what not in r["what"]:
            r["what"].append(what)
        r["branches"] += [b for b in branches if b not in r["branches"] and not re.match(r"(ccr|claude)[-/]", b)]

    for a in rel.get("apps", []):
        if a["repo"].startswith("LibreHU/"):
            add(a["repo"], f'<code>{a["package"]}</code>' if a.get("package") else a["name"], a.get("branches", []))
    for s in conf.get("system", []):
        add(s["repo"], both(s["en"], s["fr"]), s.get("branches", []))
    for x in conf.get("repos", []):
        if "repo" in x:
            add(x["repo"], both(*x["what"]), x.get("branches", []))
    out = []
    for repo, r in rows.items():
        name = repo.split("/", 1)[1]
        branches = ", ".join(f"<code>{b}</code>" for b in r["branches"])
        out.append(f'<tr><td><a href="{WEB}/{repo}">{name}</a></td><td>{" · ".join(r["what"])}</td><td>{branches}</td></tr>')
    return "\n".join(out)


def expand(text: str, page: str) -> str:
    up = "../" * page.count("/")
    if "{{status_" in text:
        text = text.replace("{{status_rom}}", status_html("rom")).replace("{{status_roadmap}}", status_html("roadmap"))
    if "{{repos}}" in text:
        text = text.replace("{{repos}}", repos_html())
    if "{{thanks_" in text:
        text = text.replace("{{thanks_people}}", thanks_html("people")).replace("{{thanks_donors}}", thanks_html("donors"))

    def head(m):
        en, fr, desc = m.group(1).split("|", 2)
        return HEAD.format(en=en.strip(), fr=fr.strip(), desc=desc.strip(), up=up)

    text = re.sub(r"\{\{head:(.*?)\}\}", head, text, flags=re.S)
    text = re.sub(r"\{\{bar:(.*?)\}\}", lambda m: bar(m.group(1).strip(), up), text)
    text = text.replace("{{foot}}", foot(up)).replace("{{discord_path}}", DISCORD_PATH)
    text = text.replace("{{liberapay_path}}", LIBERAPAY_PATH)
    text = INLINE.sub(r'<span lang="en">\1</span><span lang="fr">\2</span>', text)
    while True:
        new = BLOCK.sub(lambda m: f'<{m.group(1)}{m.group(2)}{m.group(3)}><span lang="en">{m.group(4)}</span>'
                                  f'<span lang="fr">{m.group(5)}</span></{m.group(1)}>', text)
        if new == text:
            break
        text = new
    left = re.findall(r"<fr>|\sbi[\s>]|<t>", text)
    if left:
        sys.exit(f"{page}: unexpanded markup left: {left[:5]}")
    return text


# ---- Generated from the releases (tools/releases.py) -------------------------------------------------------------

WEB = "https://github.com"
MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
             "November", "December"]
MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre",
             "novembre", "décembre"]
DAYS_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
DAYS_FR = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]


def load(path: pathlib.Path):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def esc(text) -> str:
    return html.escape(str(text), quote=True)


def both(en: str, fr: str) -> str:
    return en if en == fr else f'<span lang="en">{en}</span><span lang="fr">{fr}</span>'


def short_date(iso: str) -> str:
    """2026-11-04T… -> 2026-11-04 / 04/11/2026."""
    if len(iso) < 10:
        return ""
    y, m, d = iso[:10].split("-")
    return both(f"{y}-{m}-{d}", f"{d}/{m}/{y}")


def app_version(b: dict) -> str:
    """Version as people read it: 1.4.2, 4.0.0-beta1, else v<versionCode> (the CI's commit count)."""
    name = b.get("versionName", "")
    if b.get("branch") and name.endswith("-" + b["branch"]):
        name = name[: -len(b["branch"]) - 1]
    name = re.sub(r"-\d+-g[0-9a-f]{6,}$", "", name)
    if re.match(r"^\d+(\.\d+)+", name):
        return name
    return f"v{b.get('versionCode', 0)}"


def zip_version(v: str) -> str:
    """r146-97311f83a -> r146; plain counters (1, 2…) and commit names are not shown."""
    v = re.sub(r"^(r\d+)-[0-9a-f]+$", r"\1", v or "")
    return v if re.match(r"^[rvb]\d", v) else ""


def tag(name: str) -> str:
    """Name in a changelog line: without LibreHU (service, Launcher, Apps…)."""
    return re.sub(r"\s+", " ", re.sub(r"\bLibreHU\b", "", name)).strip() or name


def components(rel: dict, conf: dict) -> dict:
    """Component id -> (English, French) name, in the order of the filter."""
    out = {}
    for a in sorted(rel["apps"], key=lambda a: (conf["apps"].get(a["id"], {}).get("order", 90), a["name"].lower())):
        n = conf["apps"].get(a["id"], {}).get("name", a["name"])
        out[a["id"]] = (n, n)
    for s in conf["system"]:
        out[s["id"]] = (s["en"], s["fr"])
    return out


# Where a car's model name ends: years (2016, 2010-2017, 2016~2023, Car Info's 102021 or 2008201803 codes,
# MODELYEAR-2021), now / all, a note in brackets, "compatible" (兼容), "whole range" (全系), a date (9月14日).
END_OF_MODEL = re.compile(
    r"^(?:(?:19[5-9]\d|20[0-4]\d)\d?(?:[-~/(].*)?|\d{6,}|(?:now|present|all|[-~])$|modelyear.*|\(.*|兼容.*|compatible.*|全系.*|.*月.*)$",
    re.IGNORECASE,
)
# Model names that look like years (Peugeot 2008…).
YEAR_LIKE_MODELS = {"1007", "2008", "3008", "4007", "4008", "5008"}
# Shown for a profile written for every model of a make (a key of its own, last in the list).
ALL_MODELS = "\uffff"


def car_display(name: str, c: dict):
    """(brand, model) shown for a car of a profile ("Renault Clio3 2005-2014, all trims" -> Renault, Clio 3); None
    for the catalogue's placeholders."""
    head = name.split(", ")[0]
    two = next((b for b in c.get("two_word_brands", []) if head.startswith(b + " ")), None)
    brand = two or head.split(" ")[0]
    rest = head[len(brand):].strip()
    m = re.match(r"^(.*?)(?:\s+(\d{2,4}(?:[-~]\S*)?)(?:\s*\(.*\))?)?$", rest)
    model = m.group(1) if m else rest
    shown = c["models"].get(f"{brand}|{model}", "")
    if shown is None:
        return None
    if shown:
        if "|" in shown:
            brand, shown = shown.split("|", 1)
        return brand, shown
    # The model ends at the years or a note (same rule as LibreHU Apps' filters, LibreHU-car-profiles
    # tools/build_packs.py make_model): "Santafe 20062012" -> Santafe, "Baojun560 MODELYEAR-2015-NOW" -> 560.
    rest = rest.split()
    if rest and rest[0].lower() == brand.lower():
        rest = rest[1:]
    kept = []
    for i, w in enumerate(rest):
        if (i > 0 or w not in YEAR_LIKE_MODELS) and END_OF_MODEL.match(w):
            break
        kept.append(w)
    kept = " ".join(kept).replace("_", " ").split()
    if not kept:
        return brand, ALL_MODELS  # "兼容 兼容": the profile is for every model of the make
    glued = re.sub(r"[^a-z]", "", brand.lower())
    if len(glued) >= 3 and kept[0].lower().startswith(glued) and len(kept[0]) - len(glued) >= 2 and kept[0].lower() != "gazelle":
        kept[0] = kept[0][len(glued):]
    words = []
    for w in kept:
        if w.isalpha() and (w.islower() or (w.isupper() and len(w) > 3)):
            w = w[:1].upper() + w[1:].lower()
        words.append(w)
    return brand, " ".join(words)


def two(en, fr=None) -> list:
    """[English, French] pair as the JSON files carry it (site.js shows both, CSS hides one)."""
    return [en, en if fr is None else fr]


def apps_data(rel: dict, conf: dict) -> list:
    """The download table: each app with its role and one button per edition (the latest build of each branch)."""
    def order(a):
        return conf["apps"].get(a["id"], {}).get("order", 90), a["name"].lower()

    out = []
    for a in sorted(rel["apps"], key=order):
        c = conf["apps"].get(a["id"], {})
        note = two(c["note"]) if c.get("note") else (two(c["note_en"], c["note_fr"]) if c.get("note_en") else None)
        builds = [] if a.get("tagged") else a.get("builds") or []
        files = []
        for b in builds:
            if b.get("label"):
                label = two(b["label"])
            elif len(builds) > 1:
                e = conf["editions"].get(b["branch"])
                label = two(e["en"], e["fr"]) if e else two(b["branch"])
            else:
                label = two("APK")
            files.append({"branch": b["branch"], "label": label, "url": b["url"], "version": app_version(b),
                          "date": (b.get("date") or "")[:10], "size": b.get("size", 0)})
        out.append({"id": a["id"], "name": c.get("name", a["name"]), "note": note,
                    "role": two(c["en"], c["fr"]) if "en" in c else two(a.get("description", "")),
                    "legacy": bool(c.get("ghost")), "releases": f"{WEB}/{a['repo']}/releases", "builds": files})
    return out


def zips_data(rel: dict, conf: dict) -> dict:
    """The zips table (categories, groups, one button per variant) and every zip by id (links data-dl="zip:<id>")."""
    index = rel["zips"]
    every = {z["id"]: z for z in index["zips"]}
    shown = [z for z in index["zips"] if not z.get("hidden")]
    groups = {}
    for z in shown:
        groups.setdefault(z.get("group") or z["id"], []).append(z)
    cats = []
    for cat in index["categories"]:
        subs = [s["id"] for s in cat.get("subcategories", [])]
        members = [(k, v) for k, v in groups.items() if v[0].get("category") == cat["id"]]
        if not members:
            continue
        members.sort(key=lambda kv: (conf["zip_groups"].get(kv[0], {}).get("order", 50),
                                     subs.index(kv[1][0]["subcategory"]) if kv[1][0].get("subcategory") in subs else 99,
                                     min(z.get("order", 999) for z in kv[1]), kv[0]))
        rows = []
        for key, items in members:
            g = conf["zip_groups"].get(key)
            title = two(g["en"], g["fr"]) if g else two(items[0].get("group_name") or items[0]["name"])
            ids = {z["id"] for z in items}
            files = []
            for z in sorted(items, key=lambda z: z.get("order", 999)):
                v = conf["zip_variants"].get(z["id"])
                label = two(v["en"], v["fr"]) if v else two(z["variant"] if z.get("variant") else "zip")
                files.append({"id": z["id"], "label": label, "url": z["url"], "version": zip_version(z.get("version", ""))})
                r = every.get(z.get("restore", ""))
                if r and r.get("hidden") and r["id"] not in ids:
                    files.append({"id": r["id"], "label": two("undo", "retour"), "url": r["url"], "version": "", "undo": True})
            rows.append({"title": title, "files": files})
        cats.append({"name": two(cat["name"], cat.get("name_fr", cat["name"])), "rows": rows})
    by_id = {z["id"]: {"url": z["url"], "version": zip_version(z.get("version", "")), "size": z.get("size", 0),
                       "hidden": bool(z.get("hidden"))} for z in index["zips"]}
    return {"categories": cats, "byId": by_id, "release": f"{WEB}/LibreHU/LibreHU-flashablesZips/releases/tag/zips"}


def builds_data(rel: dict, log: dict, conf: dict) -> dict:
    """Builds of the device repositories (site.json "builds"), with the commits of each ROM build since the one before
    it when the changelog follows that repository (branch lineage-<version>)."""
    bc = conf.get("builds", {})
    comp = {s["repo"]: s["id"] for s in conf["system"]}
    commits = [e for e in (log or {}).get("entries", []) if e.get("k") == "commit"]
    kinds = {s["id"]: s for s in bc.get("sources", [])}
    items = rel.get("builds") or []
    out = []
    for i, b in enumerate(items):
        src = kinds.get(b["source"], {})
        x = {k: b[k] for k in ("source", "version", "tag", "name", "pre", "date", "commit", "url", "body", "assets")}
        repo = bc["devices"][src["device"]]["repo"] if src else ""
        c = comp.get(repo)
        if src.get("kind") == "rom" and c:
            older = next((o for o in items[i + 1:] if o["source"] == b["source"] and o["version"] == b["version"]), None)
            if older:
                branch = f"lineage-{b['version']}"
                x["commits"] = [{"m": e["m"], "u": e.get("u", "")} for e in commits
                                if e["c"] == c and branch in e.get("b", []) and older["date"] < e["d"] <= b["date"]][:20]
        out.append(x)
    devices = {k: {"name": two(v["en"], v["fr"]), "releases": f"{WEB}/{v['repo']}/releases", "repo": v["repo"]}
               for k, v in bc.get("devices", {}).items()}
    sources = [dict({k: s[k] for k in ("id", "kind", "device", "match") if k in s}, versions=bool(s.get("versions")))
               for s in bc.get("sources", [])]
    return {"devices": devices, "order": list(devices), "sources": sources, "keep": bc.get("keep", 8), "list": out}


def log_data(rel: dict, log: dict, conf: dict) -> dict:
    """The changelog page: components (filter), and each entry ready to show (commit message, or version published)."""
    names = components(rel, conf)
    branches = {a["id"]: a["branches"] for a in rel["apps"]}
    branches.update({s["id"]: s.get("branches", []) for s in conf["system"]})
    system = [s["id"] for s in conf["system"]]
    # How a published version reads: TWRP builds ("releases" prefix), ROM builds ("roms" prefixes), the rest.
    twrps = {s["id"]: s.get("in_apps", True) for s in conf["system"] if s.get("releases")}
    roms = {s["id"] for s in conf["system"] if s.get("roms")}
    entries = [e for e in log["entries"] if not e.get("quiet") and e.get("c") in names]
    present = {e["c"] for e in entries}
    out = []
    for e in entries:
        x = {"d": e["d"][:10], "c": e["c"], "u": e.get("u", "")}
        if e["k"] == "release":
            v = str(e.get("v", ""))
            if e["c"] in twrps:
                stable = (two("stable, in LibreHU Apps", "stable, dans LibreHU Apps") if twrps[e["c"]]
                          else two("stable", "stable"))
                x["r"] = [two(v), stable if e.get("stable") else two("beta build", "build bêta")]
            elif e["c"] in roms:
                x["r"] = [two(f'{e.get("n", "")} ({v})'), two("test build", "build de test") if e.get("pre")
                          else two("build published", "build publiée")]
            elif e.get("g"):
                g = conf["zip_groups"].get(e["g"])
                n = two(g["en"], g["fr"]) if g else two(e.get("n", ""))
                ver = zip_version(v) or v
                x["r"] = [[f"{n[0]} {ver}", f"{n[1]} {ver}"], two("in LibreHU Apps", "dans LibreHU Apps")]
            else:
                x["r"] = [two(f"v{v}"), two("in LibreHU Apps", "dans LibreHU Apps")]
        else:
            x["m"] = e["m"]
            own = branches.get(e["c"], [])
            dev = "main" if "main" in own else (own[0] if own else "")
            if len(own) > 1 and dev not in e.get("b", []):
                x["br"] = ", ".join(e["b"])
        out.append(x)
    groups = [{"name": two("Apps", "Applis"), "ids": [c for c in names if c in branches and c not in system and c in present]},
              {"name": two("System", "Système"), "ids": [c for c in system if c in present]}]
    return {"names": {k: [tag(v[0]), tag(v[1]), v[0]] for k, v in names.items()}, "groups": groups, "entries": out}


def can_data(can: dict, conf: dict) -> dict:
    """Cars decoded with a CAN box (docs.html#can-cars): protocol rows, makes, models (tried on a car or not), since
    which service version."""
    c = conf["can"]
    tried = set(c.get("tried", []))
    rows, total, makes = [], 0, set()
    # One spelling per make ("LADA" and "Lada" are one): the most frequent one, as LibreHU Apps' filters show it.
    seen = {}
    for p in can["profiles"]:
        for car in p["cars"]:
            b = (car_display(car["name"], c) or [None])[0]
            if b:
                seen.setdefault(b.lower(), collections.Counter())[b] += 1
    spelling = {k: n.most_common(1)[0][0] for k, n in seen.items()}
    for p in sorted(can["profiles"], key=lambda p: (min([x["since"] for x in p["cars"]] or [0]), p["id"])):
        proto = re.search(r"\(([^()]+)\)\s*$", p["name"])
        proto = proto.group(1) if proto else p.get("box", "")
        dec = [c["messages"][m] for m in dict.fromkeys(p["messages"]) if m in c["messages"]]
        # Each item once: several messages can give the same thing ("Doors" and "Car info" both list doors).
        items = lambda i: ", ".join(dict.fromkeys(w for x in dec for w in x[i].split(", ")))
        what = two(items(0), items(1)) if dec else None
        brands = {}
        total += len(p["cars"])
        for car in p["cars"]:
            shown = car_display(car["name"], c)
            if not shown:
                continue
            brand, model = spelling[shown[0].lower()], shown[1]
            m = brands.setdefault(brand, {}).setdefault(model, {"since": car["since"], "tried": False})
            m["since"] = min(m["since"], car["since"])
            m["tried"] = m["tried"] or f'{p["id"]}|{car["name"]}' in tried
        out = []
        for brand in sorted(brands, key=str.lower):
            makes.add(brand)
            models = sorted(brands[brand].items(), key=lambda kv: kv[0].lower())
            counts = {}
            for _, v in models:
                counts[v["since"]] = counts.get(v["since"], 0) + 1
            base = max(counts, key=lambda k: (counts[k], k))
            shown = lambda n: two("all models", "tous modèles") if n == ALL_MODELS else n
            out.append([brand, [[shown(n), 1 if v["tried"] else 0] for n, v in models], base,
                        [[shown(n), v["since"]] for n, v in models if v["since"] != base]])
        rows.append({"proto": proto, "what": what, "makes": out})
    return {"cars": total, "makes": len(makes), "profiles": len(can["profiles"]), "service": can.get("service", ""),
            "rows": rows}


def can_numbers(can) -> dict:
    """The coverage numbers (home page bars, counts in the docs)."""
    c = dict((can or {}).get("coverage") or {})
    c["source"] = str(c.get("source", "")).split(" (")[0]
    return c


def write_json(name: str, data) -> None:
    """data/<name>, compact; unchanged data gives the same bytes (the hourly run commits only real changes)."""
    (ROOT / "data" / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n",
                                      encoding="utf-8")


def web_data() -> None:
    """data/web.json (downloads, builds, CAN numbers: every page), data/log.json (changelog page), data/can-web.json
    (cars table of the docs), read by assets/site.js at load time."""
    conf = load(ROOT / "tools" / "site.json")
    rel = load(ROOT / "data" / "releases.json")
    log = load(ROOT / "data" / "changelog.json") or {"entries": []}
    can = load(ROOT / "data" / "can.json")
    if rel is None:
        return
    write_json("web.json", {
        "apps": apps_data(rel, conf),
        "editions": [[k, two(v["en"], v["fr"])] for k, v in conf["editions"].items()],
        "zips": zips_data(rel, conf),
        "builds": builds_data(rel, log, conf),
        "can": can_numbers(can),
        "status": conf.get("status", {}),
        "community": rel.get("community", {}),
        "files": {k: {"url": v["url"], "size": v["size"], "date": v["date"][:10]}
                  for k, v in sorted((rel.get("files") or {}).items())},
    })
    write_json("log.json", log_data(rel, log, conf))
    if can:
        write_json("can-web.json", can_data(can, conf))


# Where a reader without JavaScript (or when data/ cannot be read) finds the same thing.
DYN_FALLBACK = {
    "apps": ("https://github.com/LibreHU", "The apps on GitHub", "Les applis sur GitHub"),
    "zips": (f"{WEB}/LibreHU/LibreHU-flashablesZips/releases/tag/zips", "The zips on GitHub", "Les zips sur GitHub"),
    "builds": (f"{WEB}/LibreHU/android_device_alps_ac8257_demo/releases", "The builds on GitHub", "Les builds sur GitHub"),
    "rom-summary": (f"{WEB}/LibreHU/android_device_alps_ac8257_demo/releases", "The builds on GitHub", "Les builds sur GitHub"),
    "changelog": ("https://github.com/LibreHU", "Commits on GitHub", "Commits sur GitHub"),
    "device-check": ("headunits.html", "Head units and what works", "Autoradios et ce qui marche"),
    "rom-changes": (f"{WEB}/LibreHU/android_device_alps_ac8257_demo/releases", "The builds on GitHub", "Les builds sur GitHub"),
    "can-cars": (f"{WEB}/LibreHU/LibreHU-car-profiles", "LibreHU-car-profiles on GitHub", "LibreHU-car-profiles sur GitHub"),
    "can-bars": (f"{WEB}/LibreHU/LibreHU-car-profiles", "LibreHU-car-profiles on GitHub", "LibreHU-car-profiles sur GitHub"),
}
DYN = re.compile(r'<div data-dyn="([\w-]+)"([^>]*)></div>')


def dynamic(text: str) -> str:
    """Empty <div data-dyn="…"></div> containers get a loading placeholder (replaced by assets/site.js) and a link for
    readers without JavaScript; numbers {{can_n_<key>_<en|fr>}} get their value now, refreshed by site.js."""
    def box(m):
        kind = m.group(1)
        href, en, fr = DYN_FALLBACK.get(kind, ("https://github.com/LibreHU", "GitHub", "GitHub"))
        return (f'<div data-dyn="{kind}"{m.group(2)} aria-busy="true" aria-live="polite">'
                '<div class="dyn-loading"><span class="m3-loader" role="progressbar" aria-label="Loading / Chargement"></span>'
                f'{both("Loading…", "Chargement…")}</div>'
                f'<noscript><p class="dyn-state"><a href="{href}">{both(en, fr)}</a></p></noscript></div>')

    text = DYN.sub(box, text)
    if "{{can_n_" in text:
        c = can_numbers(load(ROOT / "data" / "can.json"))
        for k in ("profiles", "cars", "generated", "guessed", "same_protocol", "own", "models", "beyond"):
            n = c.get(k, 0)
            for lang, v in (("en", f"{n:,}"), ("fr", f"{n:,}".replace(",", " "))):
                text = text.replace("{{can_n_" + k + "_" + lang + "}}", f'<span data-can="{k}" data-fmt="{lang}">{v}</span>')
    left = re.findall(r"\{\{[a-z_]+\}\}", text)
    if left:
        sys.exit(f"placeholders left: {left[:5]}")
    return text


SCROLLER = re.compile(r'(<h[1-6][^>]*>.*?</h[1-6]>)|<(div) class="(table|diagram)( [^"]*)?"((?:(?!tabindex)[^>])*)>|<(pre)>', re.S)
KIND = {"table": ("Table", "Tableau"), "diagram": ("Diagram", "Schéma"), "pre": ("Code", "Code")}


def heading_text(h: str) -> str:
    en = re.search(r'<span lang="en">(.*?)</span>', h, re.S)
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", en.group(1) if en else h)).strip()


def focusable(text: str) -> str:
    """Boxes that scroll sideways (tables, diagrams, code) can be reached and scrolled with the keyboard (WCAG 2.1.1),
    each one named after the heading above it (landmarks with distinct names)."""
    state = {"h": "", "used": {}}

    def sub(m):
        if m.group(1):
            state["h"] = heading_text(m.group(1))
            return m.group(0)
        kind = m.group(3) or "pre"
        en, fr = KIND[kind]
        name = f"{en} / {fr}" + (f": {state['h']}" if state["h"] else "")
        n = state["used"][name] = state["used"].get(name, 0) + 1
        label = esc(name + (f" ({n})" if n > 1 else ""))
        attrs = f' tabindex="0" role="region" aria-label="{label}"'
        if kind == "pre":
            return f"<pre{attrs}>"
        return f'<div class="{kind}{m.group(4) or ""}"{m.group(5) or ""}{attrs}>'

    text = SCROLLER.sub(sub, text)
    return re.sub(r"<main(?![^>]*\bid=)", '<main id="main"', text, count=1)


ASSETS = re.compile(r'(assets/(?:site|lang|lkpatch|lkpatch-page)\.js|assets/(?:style|shapes)\.css)"')


def versioned(text: str) -> str:
    """assets/x.js" -> assets/x.js?v=<content hash>": GitHub Pages lets browsers keep a file 10 min (max-age=600), so
    a page could run with the scripts or styles of the version before (a new data-dyn block then stayed on "Loading").
    The hash changes only with the file: same bytes, same pages."""
    def tag(m):
        h = hashlib.sha256((ROOT / m.group(1)).read_bytes()).hexdigest()[:10]
        return f'{m.group(1)}?v={h}"'
    return ASSETS.sub(tag, text)


def main() -> None:
    web_data()
    src = ROOT / "src"
    for path in sorted(src.rglob("*.html")):
        page = path.relative_to(src).as_posix()
        out = ROOT / page
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(versioned(focusable(dynamic(expand(path.read_text(encoding="utf-8"), page)))), encoding="utf-8")
        print("built", page)


if __name__ == "__main__":
    main()
