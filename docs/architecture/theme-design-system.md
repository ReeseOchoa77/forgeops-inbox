# ForgeOps theme design system

Unified Light / Dark appearance tokens for the web app (`apps/web`).

## Architecture

- Tokens: `apps/web/src/theme/theme-vars.css` (`--fo-*` CSS variables)
- JS accessors: `apps/web/src/theme/tokens.ts` (`fo`, `toneColors`)
- Runtime: `ThemeProvider` + `data-theme` on `<html>`
- Preference: user-scoped `localStorage` — **Light** or **Dark** only
- Boot: blocking script in `apps/web/index.html` (anti-flash)

Do not introduce a second token system. Prefer `fo.*` / `var(--fo-*)` over raw hex.

## Surface hierarchy

| Level | Token | Role |
|-------|--------|------|
| 0 | `--fo-bg-app` | Application canvas |
| 1 | `--fo-bg-sidebar` | Navigation chrome |
| 1–2 | `--fo-bg-card` | Primary page panels / cards |
| 2 | `--fo-bg-nested` | Nested table headers / inset areas |
| 3 | `--fo-bg-elevated` | Menus, popovers, elevated dialogs |

Use spacing and subtle borders before stacking brighter nested backgrounds.

## Semantic status

Use `toneColors(tone)` for badges and tinted chips:

`info` | `success` | `warning` | `danger` | `pending` | `accent` | `neutral`

Each tone provides `fg`, `bg`, and `border` that adapt to Light and Dark.

## Intentional exceptions

- **Opened email viewer** (`MessageDetailView`): wrapped in `ForcedLightScope` (`data-theme="light"` + `data-fo-theme-scope="light"`). Re-applies the Light `--fo-*` palette locally so the reader stays Light while the rest of the app (sidebar, inbox list, etc.) keeps the global theme. Does **not** change `<html data-theme>` or stored preference. Remove the wrapper when a designed Dark email reader is ready.
- **Email HTML / plain body**: rendered inside `.email-content-surface` (always light reading surface). Do not recolor third-party HTML or invert images.
- **Solid accent badges** (e.g. Urgent priority): use `--fo-text-on-solid` on saturated fills.
- **Chart series**: `--fo-chart-1`…`5` stay distinguishable; do not collapse to one hue.

## Palettes (canonical)

### Light

- Canvas `#F4F5F7`, card `#FFFFFF`, nested `#F8F9FB`
- Text primary `#1B1F27`, secondary `#4A5565`, muted `#7A8494`
- Border `#E2E5EA`, accent `#5C7CFA`
- Sidebar remains dark graphite `#15191F` for brand continuity

### Dark

- Canvas `#101318`, sidebar `#15191F`, card `#1A1F27`, elevated `#222832`
- Hover `#292F3A`, selected `#252E3D`, border `#2C333E`
- Text primary `#E2E8F0`, secondary `#A0AAB8`, muted `#85909F`
- Accent `#7C9CE0`
- Success / warning / danger / info use muted tinted backgrounds (not light-mode pastels)

## Preference

System mode is **not** supported. Legacy stored `"system"` values migrate to Light.
