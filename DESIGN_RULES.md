# Design rules / Règles de design

Rules every page, style and script of the site follows. They come from Material 3 Expressive (androidx Compose
Material 3 tokens, m3.material.io), WCAG 2.2 AA and the project's own rules. `tools/check_design.py` checks what can
be checked automatically, on every push (`.github/workflows/design-check.yml`) and before pushing by hand:

```
python3 tools/check_design.py
```

A CSS declaration that must break a rule on purpose carries `/* design-ok: <reason> */` in the same rule; the reason
says why (spec value, loading indicator, editorial moment).

## Checked by the script

| Rule | What | Why |
|---|---|---|
| `colour-token` | Colours (`#hex`, `rgb()`, `hsl()`) only in the token blocks (`:root`, dark theme); everywhere else `var(--md-*)` roles | one palette, light and dark from the same roles |
| `focus` | Never `outline: none` / `0` | keyboard users must see the focus (3 px ring) |
| `motion-token` | `transition` / `animation` durations and curves from `--md-motion-<fast\|default\|slow>-<spatial\|effects>` (+ `-ms`); spatial for position, size, corners, shape; effects for colour and opacity | official web curves of the M3 Expressive springs; effects never overshoot |
| `motion-loop` | `infinite` only for loading indicators, plus the two loops the owner asked for (15/12): the home hero's pink shape spins slowly, the donations glow breathes; both stop with reduced motion. A loop moves only `transform` or `opacity` (GPU compositor) and is the only animation of its property on that element: a looping box-shadow or custom property repaints the whole page at every frame (trace of 15/12) | M3: looping motion is reserved for loading |
| `shape-token` | `border-radius` from `--md-shape-*` (4, 8, 12, 16, 20, 28, 32, 48 px, full); organic shapes from the library (`assets/shapes.css`, `tools/shapes.py`) as `clip-path`, for decorative parts only | M3 corner scale and shape library |
| `type-scale` | `font-size` on the M3 type scale (11, 12, 14, 16, 22, 24, 28, 32, 36, 45, 57 px); `clamp()` only between two of them; larger sizes only for one editorial moment | M3 type scale |
| `inline-style` | No `style="…"` in `src/` pages; in scripts only a computed `width` (progress bars) | styles stay in the stylesheet, themes and tokens apply |
| `two-languages` | Every `<t>` and every `bi` element has its `<fr>` part | the site is English and French everywhere |
| `img-alt`, `img-size` | Every image has `alt`, `width` and `height` (a badge of unknown width: `height`) | screen readers; no layout shift |

## Checked by hand (or by `tools/site/checkall.js` of the vault)

- **Contrast**: text on its `on-*` role only; axe reports 0 violation (WCAG 2.2 AA) on every page, light and dark,
  desktop and mobile, before a push.
- **Targets**: anything clickable is at least 44 × 44 px.
- **Reduced motion** (system setting, e.g. Windows "Animation effects" off): `prefers-reduced-motion: reduce` sets
  every spatial duration to 0 (no movement, scaling, rotation or shape morph) and keeps the effects: entrances, menus
  and the theme change fade instead. Loops stop (the loading indicator shows one fixed shape).
- **State never by colour or shape alone**: a word or an icon says it too.
- **Expressive moments**: one or two per site (the home hero, the theme change); shapes of the library and editorial
  type are for those, not for text containers or action buttons.
- **Words**: plain words for everyone on the home page, technical details on the other pages; one name per thing; no
  dates or build hashes in states (they live in `tools/site.json` → `status`, without dates).
- **Nothing static**: versions, builds, numbers and states come from the data (`data/`, `tools/site.json`), never
  written in the pages.
- **No horizontal scroll** at 360 px; tables and code scroll inside their box.

## En bref (français)

Couleurs : seulement les rôles `var(--md-*)` (définis dans `:root`). Jamais `outline: none`. Mouvement : jetons
`--md-motion-*` (spatial pour bouger, effets pour couleur et opacité), boucles réservées au chargement ; sous
`prefers-reduced-motion` (ex. Windows « Effets d'animation » coupé), plus aucun mouvement mais les fondus restent. Coins : échelle `--md-shape-*` ; formes organiques de la bibliothèque M3 en
`clip-path`, décoratives seulement. Texte : échelle de type M3. Pas de `style="…"` dans les pages. Anglais et
français partout. Images avec `alt`, `width`, `height`. axe à 0, cibles de 44 px, pas d'état dit par la seule
couleur. Exception voulue : commentaire `/* design-ok: raison */`. Contrôle : `python3 tools/check_design.py`.
