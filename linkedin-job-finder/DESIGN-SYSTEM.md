# Design system — LinkedIn Job Finder interface

All styles live in `public/styles.css`: **1. Tokens → 2. Base → 3. Layout → 4. Components → 5. Utilities**.
Rule: components use tokens only — no raw colors, sizes or spacing.

## Tokens

| Group | Tokens | Notes |
|---|---|---|
| Neutrals | `--color-bg`, `--color-surface`, `--color-surface-2`, `--color-border`, `--color-border-strong`, `--color-text`, `--color-text-muted` | Page, cards, inner panels, lines, text |
| Brand | `--color-primary`, `--color-primary-hover`, `--color-primary-soft`, `--color-text-on-primary` | Main actions, links, current step, selected tab |
| States | `--color-success(-soft)`, `--color-warning(-soft)`, `--color-danger(-soft)` | Strong tone for text/borders, soft tone for backgrounds |
| Favorite | `--color-favorite`, `--color-favorite-soft`, `--color-favorite-text`, `--gradient-favorite` | Warm tint for favorite-company rows; body text keeps full contrast |
| Focus | `--color-focus` | 3px focus ring on every interactive element |
| Type | `--text-xs` 12 · `--text-sm` 13 · `--text-md` 14 · `--text-lg` 16 · `--text-xl` 20; `--weight-semibold` 600 · `--weight-bold` 700 | Segoe UI / system; Cascadia Mono / Consolas for queries and log |
| Space | `--space-1` 4 · `-2` 8 · `-3` 12 · `-4` 16 · `-5` 24 · `-6` 32 | 4px scale |
| Shape | `--radius-sm` 6 · `-md` 10 · `-lg` 14 · `-pill` | Inputs · inner panels · cards · buttons/pills |
| Motion | `--motion-fast` 120ms · `--motion-base` 200ms | Turned off with `prefers-reduced-motion` |

Dark mode: the same tokens get dark values under `prefers-color-scheme: dark`. Nothing else changes.

## Components

| Component | Class | Variants / states | Accessibility |
|---|---|---|---|
| Button | `.btn` | `--primary` (one main action), `--secondary`, `--ghost`, `--danger` (Stop); sizes `--sm`, `--lg`; `:disabled`; `aria-busy="true"` shows a spinner while a request runs | Real `<button>`; visible focus ring |
| Status pill | `.status-pill` | `data-tone`: neutral, info, success, warning, danger; `data-live="true"` pulses while working | `role="status"` |
| Steps | `.steps > .step` | `data-state`: todo, current, done (✓) | `aria-current="step"` on the current step |
| Alert | `.alert` | `data-tone` as above, with icon ℹ ⚠ ✓ ✕ | Message is `aria-live="polite"` |
| Progress | `<progress>` in `.progress` | Searches done / total | Native progress, labelled |
| Stat | `.stats > .stat` | `.stat--highlight` for Matches | `<dl>` term/value pairs |
| Card | `.card`, `.card__header`, `.card__title`, `.card__hint` | — | Sections labelled by their heading |
| Field | `.field`, `.input`, `.select`, `.textarea`, `.form-message` | disabled (locked during a run); message `data-tone` success / warning / danger | Every input has a label |
| Query editor | `.query-list > .query-item` | Q number, text box, On/Off switch, Remove, character count; `.is-off` dims and strikes through a query that is off; "2 of 3 on" summary | Switch is `role="switch"` with `aria-checked`; buttons say which query; Ctrl+S saves |
| Switch | `.switch` | `aria-checked` true (green, On) / false (grey, Off); disabled while locked | Real `<button role="switch">`, labelled "Run query Qn" |
| Tabs | `.tabs > .tab[role=tab]` | `aria-selected`; count bubble `.count` | Arrow keys, Home, End move between tabs |
| Table | `.table-wrap > .table` | New rows flash green; long text clamped to 3 lines with Show more | Header cells `scope="col"`; scrolls inside its card |
| Badge | `.badge` | query id (tooltip = full query), `--source` for "From careers page", `--favorite` for "★ Favorite" | — |
| Favorite row | `tr.is-favorite`, `li.is-favorite` | Soft gradient over the whole row + gold edge on the first cell; legend swatch `.legend-swatch` | Never color alone: the ★ Favorite label says it too; filter by typing "favorite" |
| Field row | `.field-row`, `.field__hint`, `.input--narrow` | Date posted and Pages per search side by side | Hint linked with `aria-describedby` |
| Page nav | `.app-nav > .app-nav__link` | Search / Reports; current page is raised with the primary color | `aria-current="page"` on the current page; real links |
| Report links | `.report-links` | After a run: Open Excel report (primary), Open folder, All reports → | Result message is `aria-live` |
| Reports table | `.table` with `tr.is-latest`, `.report-number`, `.file-list` | Latest run has a blue edge and a Latest badge; match count in green, tabular numbers | Buttons name their action; downloads are real links |
| Excel report | (exceljs) | Arial 10, gray-900 text, gray-100 header with a gray-300 line, gray-200 row lines, blue links, amber-50 favorite rows with an amber-500 edge, no gridlines, frozen header + filters | Totals are formulas; header notes explain columns |
| Empty state | `.empty` | Text depends on phase and filter | — |

### Motion components (from the god-design library)

Rebuilt in plain CSS/JS from Magic UI (MIT) and Uiverse (MIT); see section 7 of `public/styles.css`. Calm by design: one moving thing per area, only while it means something.
Every one is switched off by the reduced-motion rule (and the number ticker checks it too).

| Component | Source | Where | Behaviour |
|---|---|---|---|
| Dot pattern | Magic UI `dot-pattern` | `.app-header::before`, both pages | 16px dot grid in `--color-dot`, faded out toward the left with a mask; static |
| Shimmer button | Magic UI `shimmer-button` | `.btn--shimmer` on Start / I'm logged in / Resume | A light runs round the 2px rim (turning conic gradient, `@property --sweep-angle`, 3.5s); off when disabled |
| Border beam | Magic UI `border-beam` | `.stats.is-live .stat--highlight` | Green-to-blue light travels round the Matches box only while the phase is `running` |
| Number ticker | Magic UI `number-ticker` | `tickTo()` in `app.js` on Jobs checked, Matches, Unchecked | Counts to the new value in 550ms (ease-out); Matches pops (`.is-bumped`) when it goes up |
| Dots loader | Uiverse `adamgiebl/thin-lionfish-5` | `#searchingDots` beside "Search 1 of 3" | Three 6px primary dots pulse while `running` |
| Blur fade | Magic UI `blur-fade` | `.layout` blocks | Blocks ease in once on load (450ms, 60ms apart, 6px rise + blur) |

## Usability rules used

1. **One clear next action.** Only the button for the next step is primary: Start → "I'm logged in" → Resume. Start is disabled while a run is active.
2. **Always show where you are.** Steps 1-2-3, the status pill, the alert, a progress bar, elapsed time, and the browser tab title (`(3) Searching — …`).
3. **Results never get lost.** Tabs for Matches, Unclear, Unchecked and Queries, with counts. A filter box and Download CSV.
4. **Settings are safe.** Unsaved changes are flagged, saved on Start, locked during a run, and the page warns before you close it with unsaved changes.
5. **Works on any screen.** Two columns on wide screens, one column on narrow screens; tables scroll inside their card.

## Do / Don't

| ✅ Do | ❌ Don't |
|---|---|
| Use one `.btn--primary` per area | Put two primary buttons side by side |
| Use `data-tone` for status color | Hard-code red/green in a component |
| Add new sizes to the token scale first | Use one-off pixel values |
| Keep long text clamped with Show more | Let one long cell stretch the table |

## Theme: Dev-tool dark (2026-12-12, god-design)

Section 8 at the end of `public/styles.css` sets the look, studied from Trigger.dev (its app UI is Apache-2.0). It changes only tokens and looks. HTML and JS are unchanged, so every feature works as before.

- Always dark: charcoal `#121317`, panels `#16181d` / `#1c1f25`, hairline borders `rgb(255 255 255 / 7%)`.
- One accent: lime `#a8ff53` (primary actions, current step, progress, switches); green `#41ff54` for Matches/success.
- Fonts: Geist / Satoshi / Geist Mono if installed, else Segoe UI and Cascadia. Mono for labels, numbers, queries and the log.
- Square-ish shapes (4-8px radius), glow only on the main action and the current step, faint grid in the header, grain over the page.
- To undo: delete section 8, or copy back the files in `ui-backup/2026-12-12-before-god-design/`.

## Run card: launch console (2026-12-12, god-design)

Section 9 of `public/styles.css` and `renderConsole()` in `public/app.js`. Backup of the files before this change: `ui-backup/2026-12-12-before-run-console/`.

| Piece | Started from | Behaviour |
|---|---|---|
| Ring gauge `#ring` | Magic UI animated-circular-progress-bar (MIT) | % of the run done (searches done + share of the current search's pages and jobs). Number counts up. Lime while working, green when all done, amber when paused or stopped, red on error. A faint light circles it while working. |
| Launch button `.btn--launch` | Magic UI pulsating-button + interactive-hover-button (MIT), on top of the shimmer button | Icon tile with ▶; a ping ring around the icon while it waits for you; on hover the icon and label slide 3px and a soft light follows the mouse; spinner in the tile while a search runs or a click is being sent. |
| Live status line `.alert.is-live` | Trigger.dev PulsingDot + TextShimmer (Apache-2.0) | While opening, searching or stopping: a pulsing dot replaces the icon and a light passes over the message. |
| Search track `#queryTrack`, page track `#pageTrack` | Trigger.dev run views (idea) | One segment per search and per page (up to 40). Done = filled, current = filling with a light passing over it, stopped = amber, all green when the run finished. Hover a search segment to see its query. |

The stat tiles are now three (Jobs checked, Matches, Unchecked); Page and Job on page moved to the page track's label. The native `<progress>` stays for screen readers (visually hidden); the ring and tracks are `aria-hidden`.

## Ultimate layer (2026-12-12, god-design)

Section 10 of `public/styles.css` plus `public/fx.js` (served by `src/server.ts`; restart the tool once after updating).
Backup of the files before this change: `ui-backup/2026-12-12-before-ultimate/`. Delete section 10, the hero blocks and `fx.js` to undo.

| Piece | Started from | Behaviour |
|---|---|---|
| Hero `.hero` + radar (both pages; hidden. Show with `UI_SETTINGS.showHeroBanner` in `src/config/search-config.ts`, then restart) | Magic UI aurora-text, React Bits Aurora (idea) | Big headline with a moving gradient word, drifting aurora, grid floor. On phones the lead and chips are hidden. |
| Particles `#heroParticles` | Magic UI particles | Canvas in `fx.js`; dots link to the pointer; stops when off screen, tab hidden or reduced motion. |
| Spotlight border | Magic UI magic-card, React Bits SpotlightCard | Cards, steps and hero light their border where the pointer is. |
| Scroll line | Magic UI scroll-progress | 2px line under the header. |
| Results | own | Coloured company monogram, row accent on hover, pill tabs, radar empty state. |
