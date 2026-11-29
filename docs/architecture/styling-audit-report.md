# ForgeOps styling audit report

**Date:** 2026-03-23  
**Scope:** Web UI theme system + route/component token migration (Light / Dark only)  
**Out of scope:** Business logic, matcher/JI algorithms, DB, API contracts, email HTML mutation

---

## 1. Existing styling architecture

| Layer | Location | Role |
|-------|----------|------|
| CSS variables | `apps/web/src/theme/theme-vars.css` | Canonical Light/Dark semantic `--fo-*` tokens on `html[data-theme]` |
| JS accessors | `apps/web/src/theme/tokens.ts` | `fo`, `toneColors()`, preference types |
| Runtime | `ThemeProvider`, `apply-theme.ts`, `index.html` boot script | Apply preference, anti-flash |
| Chrome CSS | `apps/web/src/index.css` | Sidebar, buttons, tables, email surface, shared chrome |
| Shared badges | `apps/web/src/components/Badges.tsx` | Status/type badges via `toneColors` |
| Preference UI | `AppearancePicker` | Compact Light / Dark only (no System) |

No CSS inversion filters. No duplicate token systems.

---

## 2. Inconsistencies discovered (pre-migration)

- Hundreds of hardcoded hex pastels (`#f3f4f6`, `#e5e7eb`, `#1a1a2e`, status greens/reds/blues) in views and panels
- Light-mode greys (`#ddd` / `#eee` / `#ccc`) used as borders — invisible hierarchy issues in Dark
- Status colors inconsistent across Inbox, Jobs, Review, Evaluation
- Nested cards stacking brighter backgrounds without shared surface levels
- Modal overlays / shadows using one-off `rgba(...)` values
- Dashboard leftover `#4caf50` / `#c5cae9` / `#f5f5f5`
- AI Control Center ad-hoc success/danger hex

---

## 3. Final Light palette (selected tokens)

| Token | Value |
|-------|-------|
| `--fo-bg-app` | `#F4F5F7` |
| `--fo-bg-sidebar` | `#15191F` |
| `--fo-bg-card` | `#FFFFFF` |
| `--fo-bg-nested` | `#F8F9FB` |
| `--fo-bg-hover` | `#F0F2F5` |
| `--fo-bg-selected` | `#E8EEF8` |
| `--fo-text-primary` | `#1B1F27` |
| `--fo-text-secondary` | `#4A5565` |
| `--fo-text-muted` | `#7A8494` |
| `--fo-border` | `#E2E5EA` |
| `--fo-accent` | `#5C7CFA` |
| `--fo-success` / bg | `#2F7A4A` / `#E6F3EB` |
| `--fo-warning` / bg | `#B86A1C` / `#F7EEDD` |
| `--fo-danger` / bg | `#C24B52` / `#F6E8EA` |
| `--fo-info` / bg | `#3B6CC4` / `#E7EEF8` |

Full set: see `theme-vars.css` (`:root` / `html[data-theme='light']`).

---

## 4. Final Dark palette (selected tokens)

| Token | Value |
|-------|-------|
| `--fo-bg-app` | `#101318` |
| `--fo-bg-sidebar` | `#15191F` |
| `--fo-bg-card` | `#1A1F27` |
| `--fo-bg-elevated` | `#222832` |
| `--fo-bg-hover` | `#292F3A` |
| `--fo-bg-selected` | `#252E3D` |
| `--fo-border` | `#2C333E` |
| `--fo-text-primary` | `#E2E8F0` |
| `--fo-text-secondary` | `#A0AAB8` |
| `--fo-text-muted` | `#85909F` |
| `--fo-accent` | `#7C9CE0` |
| `--fo-success` / bg | `#6CBF91` / `#20352D` |
| `--fo-warning` / bg | `#D4AD68` / `#352E23` |
| `--fo-danger` / bg | `#D77C82` / `#38252B` |
| `--fo-info` / bg | `#7C9CE0` / `#243044` |

Aligned with the proposed graphite industrial direction; primary buttons in Dark use accent fill + dark foreground.

---

## 5. Semantic token categories

Surfaces: `bg-app`, `bg-sidebar`, `bg-card`, `bg-elevated`, `bg-nested`, `bg-subtle`, `bg-muted`, `bg-input`, `bg-hover`, `bg-selected`, `bg-disabled`, `bg-modal`, `bg-tooltip`, `bg-overlay`, `bg-email-surface`

Typography: `text-primary`, `text-secondary`, `text-muted`, `text-disabled`, `text-inverse`, `text-on-solid`, `text-link`, `text-brand`, `input-placeholder`

Borders: `border`, `border-strong`, `border-subtle`, `border-focus`, `divider`

Interactive: `accent`, `accent-soft`, `accent-hover`, `focus`, `btn-primary-*`

Status: success / warning / danger / info / neutral / pending (+ bg / border where applicable)

Charts: `chart-1`…`5`, `chart-grid`, `chart-axis`

JS helper: `toneColors(tone)` → `{ fg, bg, border }`

---

## 6. Shared components updated

- `Badges.tsx` — full `toneColors` migration
- `AppearancePicker` — compact Light/Dark segmented control
- Global `index.css` — buttons, tables, empty states, sidebar, status dots, focus
- Shared panels/modals: Job assign, CRM, evaluation, mailboxes, compose, file preview overlays, searchable selects, etc. (consume `--fo-*`)

---

## 7. Route / subtab audit checklist

Legend: **Code** = hardcoded colors migrated to tokens · **Visual** = rendered and inspected in-browser this session

| Route / area | Nested tabs / surfaces | Code | Visual |
|--------------|------------------------|------|--------|
| Auth / login | Google/Microsoft brand SVGs preserved | Yes | **No** |
| Dashboard | Overview cards, metrics, Appearance | Yes | **No** |
| Inbox (`MessagesView`) | List, unread, filters, mass actions | Yes | **No** |
| Message detail | Thread, attachments, panels | Yes | **No** |
| Tasks | List, filters, create | Yes | **No** |
| Calendar | Grid, event editor | Yes | **No** |
| Active Bids | List, folder analysis | Yes | **No** |
| Jobs list | Table, create modal | Yes | **No** |
| Job detail | overview, scope, rfqs, schedule, changes, procurement, deliveries, billing, intelligence, emails, tasks, documents, activity, settings | Yes | **No** |
| Job Intelligence panel | Summaries / evidence UI | Yes | **No** |
| Workspace | mailboxes, team | Yes | **No** |
| Company Data | customers, vendors, jobs, contacts, aliases, documents, senders, imports | Yes | **No** |
| Intelligence Lab | catalog, job-matcher eval/overview/pipeline/instructions/test | Yes | **No** |
| Job Matcher Evaluation panel | Emails/Jobs/Diagnostics/inspector/metrics/restore | Yes | **No** |
| AI Control Center | subsystem cards, toggles | Yes | **No** |
| Email Classification (Review) | queue, history | Yes | **No** |
| Email Analysis | modes / folders | Yes | **No** |
| Settings | placeholder | Yes | **No** |
| Worker Jobs | tables, detail drawer | Yes | **No** |
| Platform Admin | admin tables | Yes | **No** |
| Folders / Sender evidence / Connections / Data import | nested admin surfaces | Yes | **No** |

**Visual verification:** Not completed this session — no local authenticated app instance was available for browser/screenshot pass. Do not treat Visual as done.

---

## 8. Hardcoded colors removed / replaced

- Structural greys, pastels, status hex, short `#ddd`/`#eee`/`#ccc`, and common overlay/shadow `rgba` values mapped to `--fo-*` across ~79 web files
- Remaining app hex inventory (excluding HTML entities false positives): **Google/Microsoft logo SVG fills only**

---

## 9. Intentional hardcoded exceptions

1. **Email HTML body** (`.email-content-surface` / `.email-html-body`): fixed light reading surface (`#fff` / `#222` / link `#06c`) — do not theme-invert third-party HTML
2. **OAuth brand logos** in `App.tsx` (Google / Microsoft SVG fills)
3. Theme token **definitions** themselves in `theme-vars.css`

---

## 10. Accessibility

- Dark text avoids pure white; surfaces avoid pure black
- Status uses muted tinted backgrounds + distinct foregrounds + labels/icons via badges
- Focus ring: `--fo-focus` / `--fo-border-focus`
- Contrast: palette targets WCAG AA for primary/secondary text on card/app surfaces; **full automated contrast audit of every chip combination not run**
- Keyboard focus styles retained in shared chrome CSS

---

## 11. Screenshots

None captured (app not running / not authenticated in this session).

---

## 12. Files modified

~79 files under `apps/web` (theme + views + components + `index.css` + `index.html`) plus docs:

- `docs/architecture/theme-design-system.md`
- `docs/architecture/styling-audit-report.md` (this file)

No backend / Prisma / matcher logic changes.

---

## 13. Test results

| Check | Result |
|-------|--------|
| `apps/web` theme unit tests (`theme.test.ts`) | **6/6 passed** |
| Monorepo `npm run typecheck` | **passed** |
| `@forgeops/web` production `vite build` | **passed** |

---

## 14a. Dark-mode white surface enforcement (follow-up)

**Root cause:** prior hex→token migration mapped inactive control backgrounds `#fff` to `--fo-text-on-solid` (always `#ffffff`), and some selected chips used `--fo-text-primary` as a fill (near-white in Dark).

**Corrections:**
- All application-owned `background: … var(--fo-text-on-solid)` → `var(--fo-bg-card)`
- Selected fills using `var(--fo-text-primary)` → `var(--fo-btn-primary-bg)` (+ `btn-primary-fg` for label)
- `imageCardBackground` default → `var(--fo-bg-card)`
- File preview chrome → always-dark `--fo-bg-sidebar` / sidebar text tokens
- TipTap `.ProseMirror`, dark autofill, and `option` native control hardening in `index.css`
- Appearance selected segment → `--fo-bg-elevated`

**Intentional white:** `.email-html-body` / `--fo-bg-email-surface` only.

## 14. Remaining visual inconsistencies (known)

- Some one-off `rgba` shadows may remain outside the mapped set
- Active tab text uses `--fo-btn-primary-bg` (graphite in Light, accent in Dark) — intentional but dual-personality
- Primary buttons that hardcode `color: var(--fo-text-on-solid)` instead of `--fo-btn-primary-fg` may diverge slightly from token intent in Dark
- Dense evaluation tables may still feel “busy”; semantic distinction preserved over flattening
- **Full Light+Dark interactive visual QA still required** before calling the UI “visually complete”

---

## 15. How to finish visual QA locally

1. `APP_ENV=development` + local docker DB/Redis per `docs/DEPLOYMENT.md`
2. `npm run dev:web` (and API)
3. Toggle Appearance Light/Dark on Dashboard
4. Walk every nav item + Job tabs + Intelligence evaluation + AI Control Center
5. Spot-check email HTML remains light-on-light inside `.email-content-surface`
