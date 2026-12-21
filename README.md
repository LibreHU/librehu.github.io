# librehu.github.io

LibreHU website, published by GitHub Pages at <https://librehu.github.io>.
Site de LibreHU, publié par GitHub Pages sur <https://librehu.github.io>.

| Page | Content |
|---|---|
| `index.html` | for everyone, in plain words: what it changes in the car, "does it work on my head unit?" (`tools/site.json` `status`), start in 3 steps, Discord, donations, FAQ |
| `download.html` | every download (apps and editions, TWRP, kernels and zips, LineageOS builds), detailed installation, compatibility of each app |
| `roadmap.html` | roadmap with the technical details (custom kernel, LineageOS, compatible cars, calls, other platforms) |
| `lineageos.html` | LineageOS ROMs (UJC201: 16.0, 17.1; JCAC10003: 15.1 to 17.1): status, builds of each head unit and version, TWRP and boot menu builds (read live from GitHub), vbmeta, installation with TWRP, updates, troubleshooting, back to stock |
| `docs.html` | user documentation of every app |
| `tutorials.html` | step-by-step tutorials |
| `developers.html` | technical reference: hardware, MCU and CAN protocols, service API, Bridge protocol, build, CI, kernel, TWRP, LineageOS, porting |
| `screenshots/` | gallery: one page per app |
| `headunits.html` | Android head unit chips, real and displayed Android versions, sources |
| `changelog.html` | every change of the apps, kernel, TWRP, ROMs and zips (commits, versions published), with a filter and a search |

## LibreHU Toolbox

[Tools and diagnostics](tools/toolbox/README.md) contains the offline application, the optional
[upload relay](tools/toolbox/DEPLOYMENT.md), tests and packaging. This repository owns the code.
The private diagnostics repository receives encrypted reports only. GitHub Pages does not run the relay.
The [published Toolbox](https://librehu.github.io/toolbox/index.html#logs) encrypts locally. Testers use **Send to LibreHU** without a GitHub account. The Worker forwards encrypted reports to the private repository.

[Outils et diagnostics](tools/toolbox/README.md) regroupe l’application hors ligne, le
[relais d’envoi](tools/toolbox/DEPLOYMENT.md) facultatif, les tests et la création du ZIP.
Le code est maintenu ici. Le dépôt privé de diagnostic reçoit uniquement les rapports chiffrés.
GitHub Pages n’exécute pas le relais. La [Toolbox publiée](https://librehu.github.io/toolbox/index.html#logs) chiffre les fichiers localement. Les testeurs utilisent **Envoyer à LibreHU** sans compte GitHub. Le Worker transmet les rapports chiffrés au dépôt privé.

Rebuild the Toolbox after changing its code or shared assets. Commit all generated files under `toolbox/`.
Après une modification des outils ou du thème commun, régénérer et versionner les fichiers de `toolbox/`.

```sh
(cd tools/toolbox && npm ci && npm run build && npm test && python3 package.py --pages)
```

## Sources and build

The pages are written in `src/` and expanded by `tools/build.py` (Python 3, no dependency) into the HTML files at the
root, which are committed (GitHub Pages serves them as is):

```
python3 tools/gallery.py   # src/screenshots/*.html from assets/shots/<app>/*.png and tools/shots.json
python3 tools/build.py     # src/**/*.html -> *.html
```

Shorthand in `src/` (see `tools/build.py`): `<t>English<fr>Français</t>` for inline text, `<p bi>English<fr>Français</p>`
for any element, `{{head:…}}`, `{{bar:<page>}}`, `{{foot}}` for the shared head, top app bar and footer. `build.py` also
makes every box that scrolls sideways (tables, diagrams, code) reachable with the keyboard, named after the heading
above it.

## Versions and changelog, updated every hour / Versions et nouveautés, mises à jour toutes les heures

The download tables of `index.html` and `changelog.html` come from what **LibreHU Apps** reads, so publishing an app,
a kernel or a zip updates the site with nothing to do by hand:

- `tools/releases.py` reads `catalog.json` of LibreHU-OTA-app (the apps and their branches), the `release.txt` of each
  `latest-<branch>` release (version, date, APK), `index.json` of the `zips` release of LibreHU-flashablesZips
  (TWRP, kernels, mods), the `twrp-build-<n>` releases and the commits of every repository (GitHub API). It writes
  `data/releases.json` (published now) and `data/changelog.json` (kept from run to run: commits seen, each version
  published since 04/11/2026). Commits left out: merges, documentation pushes (`[skip ci]`), and in the kernel the
  linux-stable fixes (author date before 09/2026).
- The same run reads the built-in car profiles of LibreHU service at its published commit into `data/can.json`
  (protocol, messages decoded, cars, the first service version of each car, kept from run to run; seeds in
  `tools/site.json` → `can` for the cars older than the table): the table of `docs.html#can-cars`.
- The same run reads the builds of the device repositories (ROMs, TWRP, boot menu of the UJC201 and the JCAC10003),
  as `tools/site.json` → `builds` describes them (a regular expression on the release tag; group 1 = the LineageOS
  version), into `data/releases.json` → `builds`. A new head unit or ROM version is one line there.
- `tools/build.py` writes from them the small files the pages read: `data/web.json` (apps, zips, device builds, CAN
  numbers), `data/log.json` (changelog) and `data/can-web.json` (cars table); `tools/site.json` adds what the site
  shows on top (English / French roles, order, editions, short names of the zips). An app added to the catalog appears
  with its catalog name until it gets a line there.

### Nothing written by hand in the pages / Rien d'écrit à la main dans les pages

Downloads, builds, versions, the changelog and the CAN numbers are **not in the HTML**: `assets/site.js` draws them
when the page opens.

| In `src/` | Drawn from |
|---|---|
| `<div data-dyn="apps">`, `"zips"` | `data/web.json` (download tables of `index.html`, edition picker kept in `localStorage`) |
| `<div data-dyn="builds" data-kind="rom">`, `"twrp,bootmenu"` | the **GitHub API, live** (`/repos/<device repo>/releases`, kept 15 min in `sessionStorage`), else `data/web.json`; head unit and version picker |
| `<div data-dyn="rom-summary">`, `"latest"` | same: the latest build of each head unit and version, the latest releases in the hero |
| `<div data-dyn="changelog">` | `data/log.json`: months, days, filter by component (`changelog.html#<id>`), search |
| `<div data-dyn="can-bars">`, `"can-cars">`, `{{can_n_<key>_<en\|fr>}}` | `data/web.json`, `data/can-web.json` |
| `<a data-dl="zip:<id>">`, `zip:<prefix>*`, `app:<id>[:<branch>]`, `build:<source>[:<version>]:<file regex>` | the current file; the `href` written in the page stays when the data cannot be read |

Each container shows a loading placeholder, then the data, an empty state or an error with a link to GitHub; readers
without JavaScript get that link (`<noscript>`). The live GitHub API is unauthenticated (60 requests an hour per
visitor's IP, one per device repository per 15 minutes here): when it refuses, the hourly copy is shown and the page
says so.

- `.github/workflows/releases.yml` runs both every hour (and on a push of `src/`, `tools/`), then commits `data/`
  (and the pages) if something changed. GitHub may delay scheduled runs and disables them after 60 days without activity in the
  repository ([docs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)):
  *Actions → Releases → Run workflow* starts one by hand.

## Theme / Thème

Material 3 Expressive, in one stylesheet (`assets/style.css`, no framework). Rules for every change, and the check
run on each push: [`DESIGN_RULES.md`](DESIGN_RULES.md) (`python3 tools/check_design.py`).


- colours: Google's **Material 3 baseline scheme** (the default theme, primary `#6750A4`), exact values of the
  androidx tokens (`ColorLightTokens.kt`, `ColorDarkTokens.kt`, `PaletteTokens.kt`), light and dark; *success* /
  *warning* roles harmonised with it (`@material/material-color-utilities` 0.4.0). The theme follows the system until
  the theme button is used (`localStorage` `theme`);
- type scale and shape scale (4 to 48 px, full) from the Compose Material 3 tokens (androidx);
- motion: the M3 Expressive springs as the **official web curves** (m3.material.io, Motion › Specs, "Web: Convert
  springs to curves": `--md-motion-<fast|default|slow>-<spatial|effects>`); spatial for movement, size and corners,
  effects for colour and opacity; `prefers-reduced-motion` (e.g. Windows "Animation effects" off) stops the movement
  and keeps the fades;
- shapes of the M3 Expressive library (cookie, sunny, soft burst, clover, pentagon, pill, oval…) as `clip-path`
  polygons with the same number of points, so they morph: generated by `tools/shapes.py` into `assets/shapes.css`;
  used for decorative parts only (hero, icons, step numbers, avatars) and for the **loading indicator** (the shape sequence and
  timing of the Compose `LoadingIndicator`); the theme change grows from the theme button (View Transitions);
- icons: Material Symbols Rounded (Apache 2.0, `LICENSES/Apache-2.0-MaterialSymbols.txt`), inline SVG;
- font **Roboto Flex** (variable, SIL OFL 1.1, `LICENSES/OFL-1.1-RobotoFlex.txt`), served from `assets/fonts/` (no
  request to a third party);
- components: top app bar (5 places + *More* menu; navigation drawer under 1100 px), segmented buttons (language,
  edition, head unit, version), filled / tonal / outlined / text buttons with shape morph on press, chips, cards,
  expansion panels, linear progress, skip link, visible focus ring (3 px).

## Languages / Langues

Both languages are in each page (`lang="en"` and `lang="fr"` elements); CSS shows one. A script in `<head>` picks it
before drawing: the saved choice (`localStorage`), else the browser's first French or English language
(`navigator.languages`), else English. Without JavaScript the page shows English.

## Screenshots

`assets/shots/<app>/` holds the PNGs of the **Screenshots** workflow of
[LibreHU-OTA-app](https://github.com/LibreHU/LibreHU-OTA-app/tree/main/screenshots) (Android 9 / 11 emulator,
1280 × 720, 160 dpi, French UI, published APKs). Titles and order: `tools/shots.json`.

## Discord

The top bar links to the official server (<https://discord.gg/aP4JZMavxB>); the home page shows its member count, read
every hour by `tools/releases.py` from Discord's public invite API (`community` in `data/releases.json`, then
`data/web.json`): the visitor's browser never contacts Discord. The server's own widget stays off (it would load
Discord in the page).

## Donations / Dons

The top bar (Liberapay icon), the home page (« Support the project » card, `#donate`) and the footer link to
<https://liberapay.com/DokT/donate>; the cards show the patron count (0 included), read every hour from
<https://liberapay.com/DokT/public.json> like the Discord count. No third-party script, image or request in the pages.
Logo: `assets/liberapay.svg` (Simple Icons, CC0).

## Privacy / Confidentialité

`legal.html` (footer link): legal notice (non-professional publisher, anonymous as French law allows, LCEN art. 1-1 II;
host GitHub, Inc.), data (nothing collected; GitHub logs IPs; `api.github.com` called live on a few pages), browser
storage (`localStorage` choices, `sessionStorage` cache of 15 minutes, no cookie: no consent banner, CNIL exemption for
interface personalisation), rights, trademarks, licences, accessibility. A new key in browser storage, a new
third-party host or a form: update that page in the same commit.

## Licence

Copyright (C) 2026 les contributeurs de LibreHU.

Le code du site (`tools/`, `assets/*.js`, `assets/*.css`) est sous **GNU AGPL v3 ou ultérieure** (`AGPL-3.0-or-later`, fichier [`LICENSE`](LICENSE)), avec les
[termes additionnels](LICENSE-ADDITIONAL-TERMS.md) de son article 7 : garder la mention « Basé sur LibreHU –
https://github.com/LibreHU » et marquer une version modifiée comme telle. Qui distribue une version modifiée, ou la
fait utiliser à distance, doit en donner le code source complet sous la même licence.

Les **textes et images** du site (`src/`, pages générées, `assets/img/`, `assets/shots/`, `screenshots/`, `data/`)
sont sous **CC BY-SA 4.0** ([`LICENSES/CC-BY-SA-4.0.txt`](LICENSES/CC-BY-SA-4.0.txt)) : citer LibreHU
(https://librehu.github.io) et partager une version modifiée sous la même licence. Les logos de Discord et de
Liberapay (`assets/discord.svg`, `assets/liberapay.svg`) restent à leurs titulaires.

