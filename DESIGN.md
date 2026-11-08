# FocusTube Redesign

Status: **approved** (decisions recorded in §9). Branch: `feature/redesign`, merged to
`main` once, at the end.

Goal: a calm, accessible interface that a first-time user understands without help,
in a **light and a dark theme**. The redesign replaces the whole look and structure
(navigation, tabs, layout, cards, buttons, spacing, typography), not only the colors.

**The rule that overrides everything below:** the redesign changes presentation and
layout only. No change to behavior, API calls, routing, data flow, server code, the
attention model, the camera/session flow, auto-refresh or permissions. Every handler,
effect, ref, route and API call stays exactly where it is; only JSX structure, classes
and markup semantics change. Where markup that logic depends on is involved (Watch
screen, auto-refreshed lists, modals), this document says so explicitly.

Contents:

0. [Current state](#0-current-state)
1. [Reference: what to adopt and what not to copy](#1-reference-what-to-adopt-and-what-not-to-copy)
2. [Design tokens and theming](#2-design-tokens-and-theming)
3. [Layout system](#3-layout-system)
4. [Reusable components](#4-reusable-components)
5. [Screen-by-screen plan](#5-screen-by-screen-plan)
6. [Implementation order](#6-implementation-order)
7. [Regression test plan](#7-regression-test-plan)
8. [Risks](#8-risks)
9. [Decisions](#9-decisions)

---

## 0. Current state

| Area | Today | Consequence |
|---|---|---|
| Theme | Dark only. About 395 hard-coded `slate-*` and 179 `indigo-*` classes; body colors are set in `index.html`, outside React. | Screens are migrated by hand to semantic tokens (§2). After that, both themes work with no per-screen dark styling. |
| Navigation | `Navbar.tsx`: a sticky top bar with 4 `NavLink`s, a profile button and logout. | Replaced by a collapsible right sidebar: the same 4 routes and the same two callbacks. |
| Styling stack | Tailwind v4 via `@tailwindcss/vite`, configured only through `index.css`. No `tailwind.config`. | Tokens go in `index.css` (`@theme inline` over CSS variables). No new library. |
| Existing utility names | `rounded-sm/md/lg/xl` are used 117 times, `font-black` 13 times, `dark:` 0 times. | New tokens use **new names** (`rounded-card`, `text-title`, ...) so unmigrated screens don't change. The font weights are trimmed only in the cleanup step. The `dark:` variant can safely be pointed at `data-theme`. |
| Font | Rubik from Google Fonts, set on `<body>`. | Keep (decision 10). |
| Icons | `lucide-react`. | Keep. Directional icons follow the RTL rule (§3.2). |
| Missing classes | `animate-fade-in` and `scrollbar-thin` are used in many views but defined nowhere, so they do nothing. | They stay undefined (defining them would change unmigrated screens). Migrated screens use the new `animate-enter`, which is opacity-only (Risk R1). |
| Threshold | **No shared constant.** `0.6` is hard-coded in `WatchView` (pause logic and label), `SessionChart`, `HistoryView`, `ClassStatsTab`. "High" starts at `0.7` in Watch and `0.75` in analytics. | `CONCENTRATION_THRESHOLD` / `CONCENTRATION_HIGH = 0.7` for presentation code only. The `0.6` literal in `WatchView` stays (decision 4). |
| Accessibility | 0 `htmlFor`; 1 element with a dialog role; 1 `focus-visible` style; 17 `title=` tooltips; class and history list items are clickable `<div>`s; `ClassTabs` has no arrow keys; Hebrew text with `uppercase tracking-wider`. | Fixed through the shared components (§4). Markup only; the handlers stay the same. |
| Native dialogs | `alert()` on class create error, account delete error, session create error and content delete error. | Kept (decision 7). |

---

## 1. Reference: what to adopt and what not to copy

The reference is a task-management screen ("Actions"). It has a solid blue vertical
sidebar on the left, with icons and small labels under them and an orange count badge
on one item. There's a white top bar with the logo, a "+ Create" pill, a bell and an
avatar, and a page header with a round icon badge, a title, a one-line description and
two pill actions (outlined "Export", filled "Create Action"). Under that are underlined
text tabs on the start side and icon toggles (list/grid, filter, sort) on the end side.
Below is a **list + details** layout: a column of white cards (a colored priority
ribbon, a round check, a bold title, label/value metadata rows, a priority pill, an
avatar and counters), where the **selected card has a blue border that connects to the
details panel**. The details panel has a filled "Complete" pill, an outlined "Edit
Action" pill and a "⋮" menu, and stacked sections "Checklist (12)", "Files (3)" and
"Comments (12)", each with "+" and a collapse chevron and an outlined full-width "View
All" pill. The background is a light grey canvas behind white cards with soft shadows.

### Adopt

| From the reference | In FocusTube |
|---|---|
| **Solid blue sidebar**, full height, with the active item clearly inverted | Right sidebar (RTL), `sidebar` token: `#1D5FD8` in light, deep navy in dark. Active item: a white pill with blue text (light) plus a bar indicator and bold text, so it's never color alone. |
| **Count badge on a nav item** (the orange "2") | Orange `CountBadge` with a dark number and a ring in the sidebar text color (the ring is needed: orange on blue is only 1.90:1). Used for the number of classes with pending join requests. |
| **Page header with a round icon badge, title and description line** | `PageHeader` with `icon`, `title`, a required `description` and up to two actions. |
| **Pill buttons**: filled primary + outlined secondary, each with an icon and text | `Button` variants `primary` / `secondary`, fully rounded, always with text. |
| **Underlined text tabs** on the start side, view controls on the end side | `Tabs` (underline, bold active) with an optional `endSlot` for controls. |
| **List + details, the selected card outlined in blue and "attached" to the panel** | `ListDetailLayout` + `SelectableListItem`: the selected item gets a 2px `primary` border and a notch on its inner edge toward the panel. Used in History and Classes. |
| **Details panel with action pills on top and titled sections with counts** | `Section` (title + count + actions) inside the details card. Examples: "סרטונים (6)" in a class, "אירועי עצירה (3)" in History. |
| **Label/value metadata rows** in small text | `MetaList` (`<dl>`): label in `ink-muted`, value in `ink`, at least 14px. |
| **Soft-shadowed white cards on a light grey canvas** | `canvas #F6F8FB` + white `surface` cards with `shadow-card` and a hairline border (decision 1). |
| **Outlined full-width "View All"** at the end of a long section | `Button variant="secondary" fullWidth` for "show more" lists (for example the teacher's long student list, if needed later). |

### Do not copy

| In the reference | Why not, and what instead |
|---|---|
| **Tiny text** (sidebar labels, metadata, counters at ~9–11px) | Minimum 12px for captions and 14px for metadata. In the collapsed sidebar the label moves into a tooltip instead of shrinking under the icon. |
| **Low-contrast grey metadata** and a "Low" priority pill with white text on light green | Every text pair passes AA in both themes (§2.3). Badges use a tint background with dark text, not white text on a pale fill. |
| **Color-only meaning** (the priority ribbon colors, the pill colors) | Every status has an icon and a word (§2.4). Scores show a level word next to the number. |
| **Icon-only controls** (list/grid toggle, filter, sort, "+", "⋮", the bell) | Buttons have visible text. Icon-only appears only in the collapsed sidebar (with tooltip + accessible name) and on modal close buttons (`aria-label`). |
| **A "⋮" menu that hides actions** | First-time users don't find hidden actions. Actions stay visible as text buttons (for example on the video card); if a card has too many, the extra ones go in a visible "עוד פעולות" button, not an unlabeled "⋮". |
| **The global top bar** (logo, "+ Create", bell, avatar) | FocusTube has no notifications or global create. The logo, user name, profile, theme and logout live in the sidebar (decision 3). A top bar exists only on mobile, to open the drawer. |
| **The dotted page background** | A plain canvas color: less noise, and the same token in both themes. |
| **Left-side sidebar** | Mirrored to the right for RTL (§3.2). |
| **Hover-only affordances** (today's play overlay on video cards) | Anything you need to act on is visible without hover and works on touch. |

---

## 2. Design tokens and theming

### 2.1 How tokens work

Three layers, all in `client/src/index.css`:

1. **Theme values:** CSS variables with an `--ft-` prefix, defined twice. The light
   values are on `:root` (the default) and the dark values on
   `:root[data-theme="dark"]`. This is the only place hex values exist.
2. **Tailwind tokens:** `@theme inline { --color-surface: var(--ft-surface); ... }`
   turns each variable into utilities (`bg-surface`, `text-ink`, `border-border-strong`,
   `shadow-card`, `rounded-card`, `text-title`, ...). `inline` keeps the `var()`
   reference, so switching `data-theme` re-colors everything with no rebuild and no
   per-component `dark:` classes.
3. **Components** use only these semantic utilities. **No hex, no `bg-white`, no
   `slate-*`/`indigo-*` in components.** The cleanup step (§6, step 12) enforces this
   by resetting Tailwind's default palette (`--color-*: initial`), so a leftover
   `bg-slate-900` would simply stop working and show up in review.

The `dark:` variant is redefined as `&:where([data-theme=dark], [data-theme=dark] *)`
for the rare case a component needs it (not for colors). It's unused today, so nothing
changes.

New radius and type names avoid the default names (`rounded-lg`, `text-xl`, ...) that
unmigrated screens use, so adding the tokens changes nothing until a screen opts in.

### 2.2 Color tokens, light and dark

**Neutrals**

| Token (utility suffix) | Light | Dark | Use |
|---|---|---|---|
| `canvas` | `#F6F8FB` | `#0B1120` | Page background behind cards |
| `surface` | `#FFFFFF` | `#141C2E` | Cards, modals, inputs, the mobile top bar |
| `surface-muted` | `#F1F5F9` | `#1C2639` | Stat tiles, neutral badges, disabled fields, table headers |
| `border` | `#E2E8F0` | `#2A3650` | Decorative card borders and dividers (not a control boundary) |
| `border-strong` | `#7B8AA0` | `#7A89A3` | Input/select/checkbox borders, outlined buttons |
| `ink` | `#0F172A` | `#E7ECF4` | Headings and body text |
| `ink-secondary` | `#475569` | `#B8C2D3` | Secondary text, metadata values |
| `ink-muted` | `#5B6B82` | `#98A6BC` | Helper lines, captions, placeholders, metadata labels |

**Primary (blue) and accent (orange)**

`#1D5FD8` and `#E8751A` are the light-theme accents. The dark values are lighter
versions of the same hues, so they pass AA on dark surfaces. A filled color uses its
`on-*` token for text: white on light-theme blue, dark navy on dark-theme blue.

| Token | Light | Dark | Use |
|---|---|---|---|
| `primary` | `#1D5FD8` | `#76A5F5` | Filled primary button, links, active tab underline, selected border, chart line |
| `primary-hover` | `#174CB0` | `#9ABDF8` | Hover/pressed filled primary |
| `primary-tint` | `#EAF1FC` | `#1A2D50` | Selected list item, info badge, hover on ghost buttons |
| `on-primary` | `#FFFFFF` | `#0B1120` | Text/icons on `primary` and `primary-hover` |
| `accent` | `#E8751A` | `#F09A50` | **Attention only** (decision 2): count badges, the "teacher"/"live" chips. Never a button |
| `on-accent` | `#0F172A` | `#0B1120` | The number/text inside an `accent` fill |
| `accent-ink` | `#9A4A0C` | `#F6AE72` | Orange-looking text, text on `accent-tint` |
| `accent-tint` | `#FDF1E7` | `#35240F` | Background of accent badges |
| `focus` | `#1D5FD8` | `#76A5F5` | Focus ring on canvas/surfaces |

**Status** (badges, alerts, inline notices). Each has an icon and a word as well (§2.4).

| Token | Light | Dark | Tint light | Tint dark | Meaning |
|---|---|---|---|---|---|
| `success` | `#15803D` | `#55C98F` | `#E8F6EE` | `#11301F` | Ready, saved, correct answer |
| `warning` | `#B45309` | `#F2B65A` | `#FEF3E2` | `#35270D` | Pending approval, cooldown |
| `danger` | `#B91C1C` | `#F58C8C` | `#FDECEC` | `#3D1A1F` | Flawed video, errors, wrong answer, destructive buttons |
| `info` | = `primary` | = `primary` | = `primary-tint` | = `primary-tint` | Processing, invitation, tips |
| `neutral` | = `ink-secondary` | = `ink-secondary` | = `surface-muted` | = `surface-muted` | Deleted video, removed from class |

Destructive buttons: `danger` fill with `on-danger` text (`#FFFFFF` light / `#0B1120`
dark); hover `danger-hover` (`#991B1B` / `#F8A9A9`).

**Concentration scores** (separate from status, so changing one never changes the
other):

| Token | Light | Dark | Tint light | Tint dark | Level word | Icon |
|---|---|---|---|---|---|---|
| `score-high` | `#15803D` | `#55C98F` | `#E8F6EE` | `#11301F` | "ריכוז גבוה" | `TrendingUp` |
| `score-mid` | `#975A06` | `#E9C35E` | `#FEF7E0` | `#302810` | "ריכוז בינוני" | `Minus` |
| `score-low` | `#B91C1C` | `#F58C8C` | `#FDECEC` | `#3D1A1F` | "ריכוז נמוך" | `TrendingDown` |
| none | `ink-muted` | `ink-muted` | `surface-muted` | `surface-muted` | "אין נתונים" | — |

(`score-mid` is `#975A06`, not `#A16207`: the lighter amber was 4.49:1 on
`surface-muted`, just under AA.)

**Sidebar** (its own family, because the light sidebar is a blue surface):

| Token | Light | Dark | Use |
|---|---|---|---|
| `sidebar` | `#1D5FD8` | `#0E1628` | Sidebar background |
| `sidebar-ink` | `#FFFFFF` | `#E7ECF4` | Item text and icons |
| `sidebar-hover` | `#174CB0` | `#18233A` | Item hover |
| `sidebar-active` | `#FFFFFF` | `#1A2D50` | Active item pill |
| `sidebar-active-ink` | `#1D5FD8` | `#9ABDF8` | Active item text |
| `sidebar-indicator` | `#FFFFFF` | `#9ABDF8` | The 3px bar beside the active item (white on blue 5.71; light blue on navy ≥ 7) |
| `sidebar-focus` | `#FFFFFF` | `#9ABDF8` | Focus ring inside the sidebar |

**Fixed media colors** (the same in both themes, decision on special cases):

| Token | Value | Use |
|---|---|---|
| `media` | `#000000` | The YouTube player frame and the camera preview: dark in both themes |
| `on-media` | `#FFFFFF` | Text/icons over the camera preview (the "no face" overlay, the "camera off" placeholder) |
| `media-overlay` | `rgb(0 0 0 / .72)` | The overlay behind that text |
| `scrim` | light `rgb(15 23 42 / .5)`, dark `rgb(0 0 0 / .65)` | Modal and drawer backdrop |

### 2.3 Contrast, measured in both themes

WCAG 2.x formula; AA needs **4.5:1** for normal text, **3:1** for large text and for UI
boundaries and focus indicators. All values were computed, not estimated. **0 failures.**

**Text** (4.5:1 required)

| Pair | Light | Dark |
|---|---|---|
| `ink` on canvas / surface / surface-muted | 16.78 / 17.85 / 16.30 | 15.87 / 14.33 / 12.77 |
| `ink-secondary` on canvas / surface / surface-muted | 7.12 / 7.58 / 6.92 | 10.49 / 9.47 / 8.44 |
| `ink-muted` on canvas / surface / surface-muted | 5.10 / 5.43 / 4.95 | 7.64 / 6.89 / 6.15 |
| `primary` (text, links) on canvas / surface / surface-muted | 5.36 / 5.71 / 5.21 | 7.60 / 6.86 / 6.11 |
| `accent-ink` on canvas / surface / surface-muted | 5.88 / 6.25 / 5.71 | 10.06 / 9.08 / 8.09 |
| `success` text on canvas / surface / surface-muted | 4.71 / 5.02 / 4.58 | 9.09 / 8.21 / 7.32 |
| `warning` text on canvas / surface / surface-muted | 4.72 / 5.02 / 4.58 | 10.41 / 9.40 / 8.38 |
| `danger` text on canvas / surface / surface-muted | 6.08 / 6.47 / 5.91 | 8.08 / 7.30 / 6.50 |
| `score-high` on canvas / surface / surface-muted | 4.71 / 5.02 / 4.58 | 9.09 / 8.21 / 7.32 |
| `score-mid` on canvas / surface / surface-muted | 5.22 / 5.55 / 5.07 | 11.15 / 10.06 / 8.97 |
| `score-low` on canvas / surface / surface-muted | 6.08 / 6.47 / 5.91 | 8.08 / 7.30 / 6.50 |
| `on-primary` on `primary` / `primary-hover` (filled button) | 5.71 / 7.79 | 7.60 / 9.87 |
| `primary` on `primary-tint` (selected item, info badge) | 5.02 | 5.52 |
| `ink` on `primary-tint` | 15.72 | 11.53 |
| `on-accent` on `accent` (count badge) | 5.94 | 8.47 |
| `accent-ink` on `accent-tint` (accent badge) | 5.63 | 7.95 |
| `success` / `warning` / `danger` on their tints | 4.50 / 4.58 / 5.66 | 6.91 / 8.02 / 6.60 |
| `on-danger` on `danger` / `danger-hover` (destructive button) | 6.47 / 8.31 | 8.08 / 10.08 |
| `ink-secondary` on `surface-muted` (neutral badge) | 6.92 | 8.44 |
| `score-high` / `score-mid` / `score-low` on their tints | 4.50 / 5.18 / 5.66 | 6.91 / 8.65 / 6.60 |
| `sidebar-ink` on `sidebar` / `sidebar-hover` | 5.71 / 7.79 | 15.21 / 13.21 |
| `sidebar-active-ink` on `sidebar-active` | 5.71 | 7.17 |

**UI boundaries and indicators** (3:1 required)

| Pair | Light | Dark |
|---|---|---|
| `border-strong` vs canvas / surface / surface-muted | 3.30 / 3.51 / 3.20 | 5.32 / 4.80 / 4.28 |
| `focus` ring vs canvas / surface / surface-muted | 5.36 / 5.71 / 5.21 | 7.60 / 6.86 / 6.11 |
| `sidebar-focus` ring vs `sidebar` | 5.71 | 9.46 |
| Chart line (`primary`) vs surface | 5.71 | 6.86 |
| Chart threshold line (`danger`) vs surface | 6.47 | 7.30 |
| `accent` fill vs surface | 3.00 | 7.64 |

**Accepted exceptions** (each one carries its meaning another way):

| Pair | Light | Dark | Why it's fine |
|---|---|---|---|
| `accent` fill vs canvas / surface-muted | 2.82 / 2.74 | 8.47 / 6.81 | The badge is identified by its dark number (5.94:1), not by its fill. |
| `accent` count badge vs `sidebar` | 1.90 | 8.11 | It gets a 2px ring in `sidebar-ink`, which separates it (5.71:1 in light). |
| `sidebar-active` pill vs `sidebar` (dark) | 5.71 | 1.32 | In dark, the active item also has the 3px bar in `sidebar-active-ink` (vs sidebar ≥ 7:1), bold text and `aria-current`. |
| `border` (decorative) | — | — | Cards are not controls; they're also separated by shadow and spacing. Controls use `border-strong`. |

The calculator lives in the scratchpad of the session that wrote this document. The
dark-mode audit (step 13) re-checks the shipped values with axe/Lighthouse.

### 2.4 Status mapping

Labels are the current strings; only their presentation changes.

| Where | Value | Badge |
|---|---|---|
| Video | `ready` "מוכן עם שאלות" | success + `CheckCircle` |
| Video | `processing` "מעבד שאלות..." | info + `Loader2` (spins; static under reduced motion) |
| Video | `questions_failed` "פגום" | danger + `AlertTriangle` |
| Video | `deleted` "סרטון שנמחק" | neutral + `Trash2` |
| Class video | soft-removed "הוסר מהכיתה" | neutral, outlined + `EyeOff` (a deleted video shows the more severe label, as today) |
| Membership | `pending` "ממתין לאישור" | warning + `Clock` |
| Membership | `invited` "הזמנה להצטרפות" | info + `Mail` |
| Class | teacher "כיתת מורה" / student "קבוצת תלמיד" | accent / neutral |
| Member | owner "מורה" / "יוצר/ת הקבוצה" | accent + `Crown` |
| Join requests | count | `CountBadge` (accent, dark number) |

### 2.5 Concentration threshold (presentation only)

`client/src/theme/score.ts`:

```ts
export const CONCENTRATION_THRESHOLD = 0.6; // will become 0.4 before submission (separate change)
export const CONCENTRATION_HIGH = 0.7;      // decision 3: the Watch screen's band, everywhere
export type ScoreLevel = 'high' | 'mid' | 'low' | 'none';
export const scoreLevel = (score: number | null | undefined): ScoreLevel => ...;
```

Presentation code reads only these: colors, the chart threshold line and its legend, the
"סף" labels, `ScoreBar`, `ScoreValue`, analytics. **The pause condition inside
`WatchView` keeps its own `0.6` literal** (decision 4), so changing the threshold to 0.4
later means editing this constant *and* that literal, in that separate change.

### 2.6 Typography, radius, shadows, spacing

**Font:** Rubik (decision 10), `--font-sans: 'Rubik', 'Segoe UI', 'Arial Hebrew', Arial,
sans-serif`. Numbers use `tabular-nums`, not `font-mono`. No `uppercase`/`tracking-wider`
on Hebrew. The Google Fonts request is trimmed to the weights in use (400/500/700) in the
cleanup step, after the last `font-black` is gone.

| Utility | Size / line-height | Weight | Use |
|---|---|---|---|
| `text-display` | 30 / 38 | 700 | Page title |
| `text-title` | 22 / 30 | 700 | Details-panel title, modal title |
| `text-heading` | 18 / 26 | 700 | Section heading |
| `text-body` | 16 / 26 | 400 | Body text |
| `text-small` | 14 / 22 | 400–500 | Metadata, buttons, tabs, labels |
| `text-caption` | 12 / 18 | 500 | Badges, chart axes. **Minimum size** |

| Utility | Value | Use |
|---|---|---|
| `rounded-field` | 8px | Inputs, badges' inner chips |
| `rounded-item` | 12px | List items, tab focus ring, menus |
| `rounded-card` | 16px | Cards |
| `rounded-dialog` | 20px | Modals, the video player frame |
| `rounded-full` | (built in) | Buttons (pills, as in the reference), badges, avatars |

| Utility | Light | Dark |
|---|---|---|
| `shadow-card` | `0 1px 2px rgb(15 23 42 / .06), 0 1px 3px rgb(15 23 42 / .08)` | `0 1px 2px rgb(0 0 0 / .4), 0 0 0 1px rgb(255 255 255 / .02)` |
| `shadow-raised` | `0 4px 12px rgb(15 23 42 / .08), 0 2px 4px rgb(15 23 42 / .06)` | `0 6px 16px rgb(0 0 0 / .45)` |
| `shadow-modal` | `0 20px 48px rgb(15 23 42 / .18)` | `0 24px 56px rgb(0 0 0 / .6)` |

In dark, shadows barely show, so cards rely on their `border` and the canvas/surface
difference; that's why `border` is never removed.

**Spacing:** Tailwind's 4px scale, using the subset 4, 8, 12, 16, 24, 32, 48. Sidebar
72px collapsed / 248px expanded; content max width 1200px; page padding 16 / 24 / 32px
(< 640 / ≥ 640 / ≥ 1024); card padding 16 (compact) / 24; touch targets ≥ 44×44px;
desktop buttons ≥ 36px high.

**Focus and motion:** a global `:focus-visible` outline (2px `focus`, offset 2px). Inside
the sidebar it uses `sidebar-focus`; on media surfaces it's white. Never `outline: none`
without a replacement. Motion is 150–200ms ease-out. `animate-enter` is an **opacity-only**
fade (Risk R1), and all of it is off under `prefers-reduced-motion`.

### 2.7 Theme selection (light / dark / system)

| Part | Detail |
|---|---|
| Preference | `'light' \| 'dark' \| 'system'`, default `'system'` |
| Storage | `localStorage['FocusTube_theme']`, read and written in `try/catch`. Blocked storage falls back to `system` |
| Resolved theme | `system` follows `prefers-color-scheme`, live (a `matchMedia` change listener while the preference is `system`) |
| Applied as | `document.documentElement.dataset.theme = 'light' \| 'dark'`, `style.colorScheme` (native controls and scrollbars match) and `<meta name="theme-color">` = the canvas color |
| No flash | A tiny inline `<script>` in `index.html` `<head>`, before any CSS or React, applies the stored preference. If storage or `matchMedia` throws, the CSS default (light) stays |
| Runtime | `client/src/theme/theme.ts` (read/resolve/apply, the same key and values as the inline script), `useTheme()` hook (preference, resolved theme, setter, system listener) |
| Control | `ThemeSwitcher` in the sidebar footer: a labeled radio group "ערכת צבעים" with three options, each with an icon **and text**: "בהיר", "כהה", "לפי המערכת". It uses `role="radiogroup"` and `aria-checked`, and arrow keys move the selection (RTL-aware). In the collapsed sidebar it's one button "ערכת צבעים: <current>" that opens the same group in a small popover |
| Special cases | `SessionChart` reads its colors from CSS variables (`var(--ft-primary)` etc. in SVG `stroke`/`fill`), so it follows the theme. Badges and score colors are token pairs. The player frame and the camera preview use `media` (dark in both). YouTube thumbnails are images and don't change |

---

## 3. Layout system

### 3.1 App shell

```
 ┌───────────────────────────────────────────────┬──────────┐
 │  (●)  כותרת העמוד               [משנית] [ראשית] │  ◉ FocusTube │  ← Brain icon + name
 │       שורת עזרה                                │──────────│
 │───────────────────────────────────────────────│ ▣ ספרייה   │  ← active: white pill + bar
 │  טאב פעיל   טאב   טאב                [פקדים]   │ ▢ הסרטונים │
 │  ═══════                                       │ ▢ כיתות ②  │  ← orange count badge
 │                                               │ ▢ היסטוריה │
 │   content (max 1200px)                        │          │
 │                                               │──────────│
 │                                               │ ערכת צבעים │  ← theme radio group
 │                                               │ ⓨ שם / פרופיל │
 │                                               │ ⎋ התנתק   │
 │                                               │ » כווץ    │
 └───────────────────────────────────────────────┴──────────┘
                     canvas                        sidebar (right = RTL start)
```

- `AppLayout` in `App.tsx` keeps its props and the profile-modal state; only its JSX
  changes (`<Navbar>` → `<AppShell>`).
- A skip link "דלג לתוכן הראשי" is the first focusable element and targets
  `<main id="main-content">`.
- The sidebar is sticky, full height, inside a flex row. **No `transform`, `filter` or
  `contain` on the shell or page wrappers** (Risk R1).

### 3.2 RTL

- Logical utilities only: `ms/me`, `ps/pe`, `start/end`, `text-start/end`,
  `border-s/e`, `rounded-s/e`. No `ml/mr/left/right/text-right` in new code. Flex and
  grid follow `dir="rtl"` (already on `<html>`), so the sidebar lands on the right.
- Directional icons point in the direction of travel in the reading direction:

| Meaning | Icon (RTL) |
|---|---|
| Back ("חזרה") | `ArrowRight` |
| Forward / open details (list row chevron) | `ChevronLeft` |
| Expand sidebar (grows toward the left) | `ChevronsLeft` |
| Collapse sidebar | `ChevronsRight` |

  `DirIcon` picks them from the document direction. Play/camera/trash are never mirrored.
- Arrow keys in tabs, segmented controls and the theme radio group: `ArrowLeft` = next,
  `ArrowRight` = previous (what the eye sees in RTL); Home/End go to the first/last.
- Tooltips of the collapsed rail open toward the page (the end side, left).
- Stay left-to-right: the YouTube player, chart time axes (`dir="ltr"` on the SVG). The
  Watch score bar keeps today's direction (it fills from the start/right).
- Emails, join codes and URLs keep `dir="ltr"`.

### 3.3 Collapsible right sidebar

| Behavior | Detail |
|---|---|
| Look | Solid `sidebar` color (blue in light, navy in dark), as in the reference |
| States | expanded (icon + text, 248px) / collapsed (icon only, 72px) |
| Default | Expanded at ≥ 1280px, collapsed below (decision 6), until the user chooses |
| Remembered | `localStorage['FocusTube_sidebar'] = 'expanded' \| 'collapsed'`, in `try/catch` |
| Toggle | Bottom button "כווץ תפריט" / "הרחב תפריט", with `aria-expanded` and `aria-controls` |
| Items | ספרייה, הסרטונים שלי, כיתות, היסטוריה: the same `NavLink`s and `to` values (`end` on Library). `aria-current="page"` comes from `NavLink` |
| Active item | `sidebar-active` pill + `sidebar-active-ink` text + bold + a 3px `sidebar-indicator` bar on the outer edge |
| Requests badge | Orange `CountBadge` on "כיתות": the number of classes the user owns with pending join requests. Data: the shell calls the existing `GET /api/classes` (read-only) on login and on each navigation; no polling |
| Collapsed | The text becomes the accessible name and a tooltip on hover **and** focus |
| Footer | Theme switcher (§2.7), avatar + name → profile ("פרופיל"), "התנתק" |
| Keyboard | Tab in order; Arrow Up/Down move between nav items |
| Mobile (< 768px) | A top bar (`surface`) with the Brain logo and a "תפריט" button opens the same sidebar as a **drawer from the right** (decision 5). It traps focus, closes on Esc, on the scrim and on navigation, and returns focus to "תפריט". The drawer is always expanded |

### 3.4 Page header

Like the reference: a round icon badge (`primary-tint` circle, `primary` icon), the
title (`text-display`) and a **required** one-line description (`ink-muted`) under it.
Up to two pill actions sit on the end side (outlined secondary, then filled primary),
and they wrap under the title on mobile. Drill-down screens add "חזרה" above the title.

### 3.5 Inner menus

- **Tabs:** text, 3px `primary` underline + bold `ink` for the active tab; inactive is
  `ink-secondary`. A 1px `border` line runs under the row. An optional icon and an
  optional `CountBadge`. View controls (sort, view mode) go in `endSlot`, with text.
- A helper line under the tab row describes the active tab.
- **Drill-down:** grid → detail with `DrillDownHeader` ("חזרה" + item name).
- **SegmentedControl** for two-way switches (the analytics "לפי תלמיד / לפי סרטון");
  pressing the active option returns to the overview, as today.

### 3.6 Cards, list + details

- Cards: `surface`, `border`, `rounded-card`, `shadow-card`.
- **List + details** (History, Classes): list on the start side (1/3), details card on
  the end side (2/3), stacked on < 1024px. The selected item has a 2px `primary` border,
  a `primary-tint` background and a small notch toward the panel, as in the reference.
  It has `aria-current="true"` too, so it's not color alone.
- List items and grid cards are real `<button>`/`<a>` elements; never a clickable `<div>`.
- A card with several actions (VideoCard) is not clickable as a whole: its actions are
  separate buttons (§5.3).
- Details sections: `Section` = heading + count ("(12)") + optional actions, separated by
  dividers, as in the reference's Checklist/Files/Comments.

### 3.7 Empty, loading, error states

`EmptyState` (icon in a tinted circle, title, one sentence, an action). `LoadingState`
(`role="status"`, keeps the height). Background refreshes stay silent; no new spinners.
Errors appear as an inline `Alert` where the content would be. `ActionNotice` keeps its
logic and renders an `Alert`.

### 3.8 Modals

`surface`, `rounded-dialog`, `shadow-modal`, `scrim` backdrop. Title + close button
(`aria-label="סגור"`), body, then a footer with the primary action at the end.
`role="dialog"`/`alertdialog`, `aria-modal`, `aria-labelledby`, initial focus, focus
trap, focus returned to the trigger. **Esc/scrim close only where a close button exists
today**; the question modal stays non-dismissible. The open/close state stays where it
is today (the class modals still turn auto-refresh off).

### 3.9 Forms

`FormField` = a visible `<label htmlFor>`, an optional hint, and an error tied with
`aria-describedby` + `aria-invalid`. Inputs are 44px high, `border-strong`,
`rounded-field`, `surface` background, with the focus ring. Placeholders never replace
labels. Native `required`, `type` and `disabled` conditions stay.

### 3.10 Badges

Pill, `text-caption`, a tint background + status text color, an icon + a word. A count
badge is an `accent` dot with an `on-accent` number and an `aria-label`.

---

## 4. Reusable components

Folder `client/src/components/ui/` (plus `theme/` for the theme runtime). None of them
fetches data or holds business state. Existing components keep their props and are
rebuilt on top of these, so callers don't change. No new libraries: tabs, tooltips, the
focus trap, the drawer and the theme switch are small and written by hand. The only
dependency I'd consider is `focus-trap`, if the hand-written trap misbehaves around the
YouTube iframe (Risk R3), and I'd ask first.

| Component | Props | Notes |
|---|---|---|
| `Button` | `variant: 'primary' \| 'secondary' \| 'ghost' \| 'danger'`, `size: 'sm' \| 'md' \| 'lg'`, `icon?`, `iconPosition?: 'start' \| 'end'`, `loading?`, `fullWidth?`, native button props | Pill shape, always text. No orange variant (decision 2). `loading` keeps the width, sets `aria-busy`, disables |
| `IconButton` | `icon`, `label` (required), native button props | Only the collapsed sidebar and modal close. `label` → `aria-label` + tooltip |
| `LinkButton` | `to`, `end?`, `Button` look props | A `Link` styled as a button |
| `Tooltip` | `label`, `side?: 'start' \| 'end' \| 'top' \| 'bottom'`, `children` | Hover **and** focus, Esc hides, `aria-describedby`. Replaces `title=` |
| `Card` | `as?`, `padding?: 'none' \| 'compact' \| 'default'`, `className?` | |
| `Section` | `title`, `count?`, `actions?`, `headingLevel?: 2 \| 3 \| 4`, `children` | The reference's "Checklist (12) +" |
| `MetaList` | `items: { label: string; value: ReactNode }[]` | `<dl>`, the reference's label/value rows |
| `PageHeader` | `title`, `description` (required), `icon?`, `actions?`, `back?: { label; onClick }` | |
| `Tabs` | `tabs: { id; label; icon?; badge? }[]`, `activeId`, `onChange`, `ariaLabel`, `idPrefix`, `endSlot?` | WAI-ARIA tabs, roving tabindex, RTL arrows, Home/End, manual activation |
| `TabPanel` | `idPrefix`, `id`, `children` | `role="tabpanel"`, linked to its tab |
| `SegmentedControl` | `options: { id; label; description?; icon? }[]`, `value: T \| null`, `onChange`, `ariaLabel` | `aria-pressed` toggle buttons |
| `DrillDownHeader` | `title`, `subtitle?`, `onBack`, `backLabel?`, `media?` | |
| `ListDetailLayout` | `list`, `detail`, `listLabel`, `detailLabel` | |
| `SelectableListItem` | `title`, `meta?`, `badges?`, `selected`, `onSelect`, `trailing?` | `<button>`, `aria-current`, the reference's selected border + notch |
| `Badge` | `tone: 'success' \| 'warning' \| 'danger' \| 'info' \| 'neutral' \| 'accent'`, `icon?`, `variant?: 'soft' \| 'outline'`, `children` | |
| `CountBadge` | `count`, `label`, `onSidebar?` | `onSidebar` adds the `sidebar-ink` ring |
| `VideoStatusBadge` | `status: Video['status'] \| 'removed'` | The §2.4 mapping, in one place |
| `ScoreValue` | `score: number \| null`, `size?: 'sm' \| 'md' \| 'xl'`, `showLevel?` | Number + level word + icon |
| `ScoreBar` | `score: number \| null`, `threshold?` | `role="meter"` with `aria-valuetext`; a visible threshold tick + "סף" label |
| `StatTile` | `icon`, `label`, `value`, `hint?` | |
| `EmptyState` | `icon`, `title`, `description`, `action?` | |
| `Spinner`, `LoadingState` | `label`, `minHeight?` | |
| `Alert` | `tone`, `title?`, `live?: 'polite' \| 'assertive'`, `children` | `assertive` → `role="alert"` |
| `Modal` | `isOpen`, `title`, `description?`, `onClose?` (absent = not dismissible), `size?`, `initialFocusRef?`, `footer?`, `role?`, `children` | Hand-written focus trap; rendered inline (no portal) |
| `ConfirmDialog` | `isOpen`, `title`, `body`, `confirmLabel`, `cancelLabel?`, `tone?`, `onConfirm`, `onCancel`, `busy?` | |
| `FormField` | `label`, `htmlFor`, `hint?`, `error?`, `required?`, `children` | |
| `TextInput`, `Textarea`, `Select`, `Checkbox` | native props + `invalid?` | |
| `SearchInput` | `value`, `onChange`, `label`, `placeholder?`, `onSubmit?` | |
| `FilterChips` | `options`, `value`, `onChange`, `ariaLabel` | `aria-pressed` toggles (the Library categories) |
| `Avatar` | `name`, `imageUrl?`, `tone?`, `size?` | Replaces the copy in `classes/StudentCard.tsx` when that screen migrates |
| `DirIcon` | `name: 'back' \| 'forward' \| 'expand' \| 'collapse'` | |
| `ThemeSwitcher` | `compact?` | Radio group (§2.7); uses `useTheme` |
| `VisuallyHidden` | `children` | Labels that are read but not shown |
| `AppShell` | `user`, `onLogout`, `onOpenProfile`, `children` | In `components/shell/` (not `ui/`, since it loads the requests count). Owns the collapsed state, the drawer, the skip link |
| `Sidebar` | `id`, `user`, `collapsed`, `classesWithRequests`, `onLogout`, `onOpenProfile`, `onToggle?` (rail), `onClose?` (drawer) | One component for the rail and the drawer |
| `useFocusTrap` | `(active, containerRef, { onEscape?, initialFocus? })` | Shared by `Modal` and the drawer |

`cn(...classes)` is a 3-line helper for joining class names, written by hand rather than
adding `clsx`.

---

## 5. Screen-by-screen plan

Each screen migrates to semantic tokens only, so it works in both themes with no extra
per-screen work. Each list below is also the regression checklist (§7).

### 5.1 Login and Register

A centered card (max 440px) with the Brain logo, a title, a helper line ("התחברו כדי
להמשיך מאיפה שהפסקתם" / "חשבון חדש לוקח פחות מדקה"), `FormField`s, a full-width primary
submit button and a text link to the other screen. Errors appear as an `Alert`. Optional
on ≥ 1024px: a side column with the three benefits from today's hero text. The theme
switcher also appears here (no sidebar on these pages), in the card footer.

**Unchanged:** `handleSubmit`, `api.login` → `api.getMe` (Register: `api.register` →
`api.login`), field state, `required`/`type`, the navigation callbacks with
`location.state`.

- [ ] Valid login → the return path (`getReturnPath`) or `/library`.
- [ ] Wrong password → the server message; the button recovers from loading.
- [ ] Register → logged in, lands on `/library` or the return path.
- [ ] Existing email / short password → the error.
- [ ] The links keep the return path; `/login` while logged in redirects.
- [ ] Keyboard: fields → submit → link; Enter submits.

### 5.2 App shell, sidebar, profile modal

§3.1–3.3. Profile modal: `Modal` with cards "שם מוצג", "שינוי סיסמה", and "מחיקת
חשבון" (danger-tinted, last).

**Unchanged:** routes, `handleLogout`, the `auth:unauthorized` listener, the profile
handlers, the inline delete confirmation, `alert()` on delete failure.

- [ ] Each nav item opens its route; the active item is marked (also on `/classes/:id`, `/history/:id`).
- [ ] Collapse/expand survives a reload; blocked storage falls back silently.
- [ ] Collapsed: tooltips on hover and focus; the screen reader reads the names.
- [ ] Theme: light/dark/system switch instantly, survive a reload, and there's no flash of the wrong theme on load; "system" follows an OS change live.
- [ ] Mobile drawer: opens, traps focus, Esc/scrim/navigation close it.
- [ ] Name change updates the sidebar; password change success/error; account deletion with confirmation logs out.
- [ ] Logout → `/login`; a 401 anywhere → login.
- [ ] The skip link jumps to the content.

### 5.3 Library, Add Video, VideoCard

`PageHeader` (icon `BookOpen`) "ספריית הסרטונים", helper "בחרו סרטון והתחילו לצפות.
המצלמה מודדת ריכוז ועוצרת לשאלת הבנה כשצריך", primary "הוסף סרטון יוטיוב". A toolbar
card with `SearchInput` + "חפש" (secondary) and `FilterChips`. A grid of `VideoCard`s
(1/2/3/4 columns at 0/640/1024/1440px). `AddVideoModal` → `Modal` + `FormField` +
`Alert`s.

VideoCard: a thumbnail (`rounded-item`) with `VideoStatusBadge` and duration, category
chips, title, the failure/unavailable explanation, and a footer: "צפה ולמד" (primary)
plus the secondary actions as outlined pills. The thumbnail/title `onWatch` stays where
it is today (Library/My Videos), with the title as the focusable button and the
thumbnail at `tabIndex={-1}`; class cards keep `disableCardClick`.

**Unchanged:** `fetchVideos`, `submittedFilterRef`, the category effect, submit-only
search, `useAutoRefresh` (off while the modal is open) with `keepIfSame`, the
add/update/delete updaters, the modal's submit and auto-close timer, and VideoCard's
processing poll, retry + cooldown, flawed delete and re-upload.

- [ ] Loads; the spinner only on the first load and on submitted searches.
- [ ] Search only on "חפש"/Enter; the category chips filter; "הכל" clears; the active chip is marked by more than color.
- [ ] Empty → the empty state with an action.
- [ ] Add: new → top; existing → moved to the top; invalid → error; auto-close.
- [ ] Processing → ready/flawed without reload; retry + cooldown countdown.
- [ ] "צפה ולמד", the title and the thumbnail open Watch.
- [ ] Another user's upload appears within the interval, no flicker; returning to the tab refreshes.

### 5.4 My Videos

As the Library without filters; `PageHeader` (icon `Video`) "הסרטונים שלי", helper
"סרטונים שהוספתם לחשבון שלכם. מכאן אפשר גם להסיר סרטון מהרשימה".

- [ ] Only my videos; the empty state.
- [ ] "הסר מהסרטונים שלי" with confirmation.
- [ ] "מחק סרטון פגום" with confirmation → gone or unavailable.
- [ ] "העלה מחדש" → processing.
- [ ] Retry/cooldown; auto-refresh off while the modal is open.

### 5.5 Classes

`PageHeader` (icon `Users`) "כיתות וקבוצות לימוד", helper "קבוצה אישית לארגון סרטונים,
או כיתת מורה למעקב אחר הריכוז של התלמידים", actions "הצטרף עם קוד כיתה" (secondary) and
"פתח כיתה חדשה" (primary). `ListDetailLayout`:

- **List:** `SelectableListItem` per class (name, category, `MetaList`-style member
  count, type badge, membership/request badges); selecting navigates to `/classes/:id`.
- **Details card** (the reference's right panel): `ClassHeader` (name, badges, owner,
  join code + "העתק"), then `Tabs` (סרטונים / תלמידים or משתתפים / נתוני צפייה) with a
  helper line, then the `TabPanel`.
- Join prompt, create/join modals: `Modal` + `FormField`s; the class type as two
  selectable cards (radio semantics); the privacy notice as an info `Alert` with its
  required checkbox.

Videos tab: the search with its result list; the class `VideoCard` grid. Faded cards get
a badge **and** the opacity. Teacher actions as text pills: "נתוני צפייה", "הסר מהכיתה"
(replacing today's icon-only trash), "שחזר לכיתה", "מחק לצמיתות מהכיתה" (→
`ConfirmDialog`, danger, with "לא ניתן לבטל פעולה זו").

Students tab: requests (approve primary, decline secondary) → add form (`FormField`) →
members (`StudentCard` grid for teacher classes, the list for student groups) → pending
invites. The remove button is always visible, with text.

Viewing Data: `SegmentedControl`, `StatTile` overview, grids with search/sort, details
with `DrillDownHeader`, `ScoreValue` instead of colored numbers, the chart toggle.

**Unchanged:** all `ClassesView` state, effects and handlers: `fetchClasses`,
`loadClassDetails`, the URL selection effect, `refreshClassesSilently` (off while the
modals are open; skipped while updating), `actionVersionRef`, `runClassAction`, the
`notice` anchors and auto-clear, `analyticsView`/`openAnalytics`, the
available/unavailable video effects, and the component `key`s.

Students:
- [ ] The list shows owned/member/invited/pending classes with the right badges.
- [ ] Join by code: wrong code → error in the modal; privacy required; uninvited → "ממתין לאישור".
- [ ] The invited join prompt joins.
- [ ] Student group: create, add video, one-step remove, members list.
- [ ] Student in a teacher class: watch; deleted = unavailable; soft-removed not listed; no Viewing Data tab.
- [ ] `/classes/:id` selects that class; `/classes` the first.

Teachers:
- [ ] Create a teacher class with emails; copy the code ("הועתק").
- [ ] The request badges match; approve/decline; the message appears next to the members section and fades.
- [ ] Add students, cancel an invite, remove a member.
- [ ] Videos: add; "הסר מהכיתה" → faded + "הוסר מהכיתה"; "שחזר לכיתה"; "מחק לצמיתות מהכיתה" with confirmation; deleted → "סרטון שנמחק" with data.
- [ ] The shortcuts open Viewing Data > By video / By student > the item.
- [ ] Viewing Data: overview; grids; search/sort; details + "חזרה"; pressing the active option → overview; the "no data" texts.
- [ ] The 5s refresh resets nothing (tab, detail, switcher, typed emails, video search).
- [ ] Keyboard: tabs with RTL arrows, Home/End; list items reachable.

### 5.6 History

`PageHeader` (icon `History`) "היסטוריית למידה וריכוז", helper "כל סשן צפייה נשמר כאן עם
גרף הריכוז והשאלות שנשאלו". `ListDetailLayout`: sessions as `SelectableListItem`s (title,
date, `ScoreValue` sm). The details card contains: a summary (`StatTile`s); a
`Section` "גרף ריכוז" with `SessionChart`; and a `Section` "אירועי עצירה ושאלות (n)"
with each event's time chip, question and outcome badge ("נענה נכון" / "תשובה שגויה" /
"נבחרה חזרה לאחור" / "המשך צפייה").

**Unchanged:** `fetchSessions`, the `/history` → first-session redirect, the
`requestedSessionId` effect, the chart props, the pause-event mapping (including commit
`23226bd`).

- [ ] `/history` → the newest session; `/history/:id` → that one; selecting changes the URL.
- [ ] Average, readings, chart with threshold line and markers, events with outcomes.
- [ ] No pauses → the "כל הכבוד" text; no sessions → the empty state.
- [ ] After a Watch session you land on its history page.
- [ ] Keyboard: the list is reachable; Enter opens.

### 5.7 SessionChart

Colors from CSS variables, so both themes work: line `primary`, area a `primary` gradient
at low opacity, grid `border`, threshold `danger` dashed **with its text label**. Pause
markers are colored by outcome **and** shaped (circle = correct answer, diamond = other).
The SVG gets `dir="ltr"`, `role="img"` and an `aria-label` summary. The threshold reads
`CONCENTRATION_THRESHOLD`. Axis labels are at least 12px. The props, the math and the
empty state are unchanged.

- [ ] The same data as before for a known session, in both themes.
- [ ] Threshold at 0.6; markers at the right times; the empty text.

### 5.8 Watch and QuestionModal (last)

Header: "חזרה לספרייה", the title, a session `Badge` ("סשן פעיל" accent / "הסשן לא
התחיל" neutral), then "התחל סשן" (primary) or "סיים סשן" (danger). Main column: the
player in a `media` frame (`rounded-dialog`), dark in both themes, and the flawed-video
`Alert`. Side column: the "מדד קשב חי" card (face `Badge`, `ScoreValue` xl, `ScoreBar`,
warmup `Alert`), and the "מצלמת מעקב" card (the preview in a `media` frame, the
"camera off" placeholder and "no face" overlay in `on-media` over `media-overlay`, the
enable button, the privacy note, the camera error `Alert`). Question modal: a
non-dismissible `Modal`; options as large buttons with a number; after answering, the
correct and chosen options are marked with an icon **and** a word ("התשובה הנכונה" /
"התשובה שלך"); the feedback `Alert`; the actions. The generic fallback gets the same
treatment.

**Must not change:**
- `<div id="youtube-player">`: same id, mounted from the first render, no React
  children, never conditional, keyed or moved.
- `<video ref={videoRef} playsInline muted>`: always mounted, hidden only with a class,
  and the mirror transform stays on the element.
- All handlers, refs, effects and dependencies; `onYouTubeIframeAPIReady`; ENDED → end
  session; the `0.6` pause literal (decision 4); the cooldown; the `QuestionModal` props,
  its internal state and its 1.8s timer; `answeredQuestionIds`; `onSessionEnded` →
  `/history/:id`.
- No overlay above the player that could catch clicks meant for the YouTube controls.

- [ ] Player loads; "התחל סשן" starts, plays and turns the camera on (prompt the first time).
- [ ] Denied camera → error; "הפעל מצלמה למדידת ריכוז" retries.
- [ ] Warmup %, then a score after about 10s; score, level word and bar update live.
- [ ] Face badge and overlay switch correctly.
- [ ] A drop pauses and asks (2 low readings, then a 60s cooldown).
- [ ] Correct → continues after about 1.8s; wrong → explanation, "חזור לתחילת הקטע" seeks to the segment start, "המשך" continues.
- [ ] "n/total" advances.
- [ ] Flawed video: the warning; the generic modal; "חזור לקטע" goes back 30s.
- [ ] "סיים סשן" or the video ending → the camera stops → the history page.
- [ ] "חזרה לספרייה" before and during a session (as today).
- [ ] Readings and pauses are saved (visible in History).
- [ ] Keyboard and focus in the modal; the camera light turns off after leaving.
- [ ] Both themes: the player and camera frames stay dark; the cards follow the theme.

### 5.9 Loading screen and fallbacks

`LoadingScreen` uses `canvas`/`ink` tokens (the eye in `primary`). `index.html` body
classes → `bg-canvas text-ink`. `WatchRoute`'s loading/error states use
`LoadingState`/`Alert` + a primary button.

- [ ] A hard reload shows the loading screen in the right theme, with no flash.
- [ ] `/watch/<unknown>` → the error + "חזרה לספרייה"; unknown routes redirect.

---

## 6. Implementation order

One commit per step on `feature/redesign`. Each step passes `npx tsc --noEmit` and
`docker compose up -d --build client` and is checked against its §5 list. Server code is
never touched. `feature/redesign` is merged to main **once, at the end** (decision 11),
so intermediate looks never reach main.

| # | Step | Files | Risk |
|---|---|---|---|
| 1 | **Tokens and base styles**: the `--ft-*` light and dark values, `@theme inline` utilities, the `dark:` variant, the global `:focus-visible`, `animate-enter` (opacity-only), reduced motion; `theme/score.ts`; `theme/theme.ts`; the no-flash inline script in `index.html` (`data-theme`, `color-scheme`, `theme-color`). | `index.css`, `index.html` (head script only), `theme/*` | Low. The only visible effects on unmigrated screens: the keyboard focus ring style, and native scrollbars/controls following the resolved theme (`color-scheme`) |
| 2 | **UI primitives** (§4 except the shell), `useTheme`, `ThemeSwitcher`, `cn`. Unused by screens. A dev-only preview page (`client/ui-preview.html`, `npm run dev` → `/ui-preview.html`) shows them in both themes; it's not part of the production build. | `components/ui/*`, `theme/useTheme.ts`, `ui-preview.html`, `src/ui-preview/*` | Low |
| 3 | **App shell + sidebar** (rail, drawer, theme switcher, requests badge, skip link); `Navbar.tsx` removed; `index.html` body → tokens. Unmigrated screens keep their old dark page through temporary legacy classes (`LEGACY_SCREEN_CLASSES` on `<main>`, `LegacyScreen` around login/register), removed as each screen migrates. | `App.tsx` (JSX only), `components/shell/*`, `index.html` | Medium |
| 4 | **Pilot: History + SessionChart**. Review the look here, in both themes. | `HistoryView`, `SessionChart` | Low |
| 5 | **VideoCard + Library + AddVideoModal** (check all three VideoCard users). | `VideoCard`, `LibraryView`, `AddVideoModal` | Medium |
| 6 | **My Videos**. | `MyVideosView` | Low |
| 7 | **Login and Register**. | `LoginView`, `RegisterView` | Low |
| 8 | **Profile modal**. | `ProfileModal` | Low |
| 9a–d | **Classes**: page + list/details + header + modals + join prompt → tabs + `ActionNotice` → Videos and Students tabs + `StudentCard` → Viewing Data. | `ClassesView` (JSX only), `components/classes/*` | Medium |
| 10 | **Watch screen**, checked line by line against §5.8. | `WatchView` (JSX only) | **High** |
| 11 | **Question modal**. | `QuestionModal` | **High** |
| 12 | **Cleanup**: reset the default palette (`--color-*: initial`), so any leftover `slate-*`/`indigo-*`/`white` fails visibly; remove `animate-fade-in`/`scrollbar-thin` uses; trim the font weights; the loading screen; update this document. | all | Low |
| 13 | **Dark mode audit**: every screen and modal in **both themes**, axe/Lighthouse contrast pass (0 failures), focus ring visible everywhere, charts and badges readable, the player/camera frames dark, no hard-coded colors (`grep -E "#[0-9a-fA-F]{3,6}\|bg-white\|slate-\|indigo-"` in `src/components` and `src/views` returns nothing). Fixes go in the tokens, not in screens. | tokens, any screen with a finding | Low |

Rule for steps 3–11: a diff that changes anything other than JSX structure, classes,
ARIA/semantic attributes, or imports of UI components is sent back. Handlers, effects,
state and API calls are copied as-is. Where a `<div onClick>` becomes a `<button>`, the
same handler is attached, and the item is checked for nested buttons.

---

## 7. Regression test plan

Manual only (decision 12), with two users: **A** (teacher) and **B** (student), in a
normal and a private window.

**After every step:** `npx tsc --noEmit`, `docker compose up -d --build client`, the
changed screens' lists in §5 **in both themes**, and the smoke test.

**Smoke test (5 minutes):** log in → Library → open a video → start a session (camera
on) → end it → its history page → Classes → switch the theme → log out.

**Full pass before the merge:**

| # | Flow | Users | Steps | Expected |
|---|---|---|---|---|
| R1 | Register and first login | new | Register, log out, log in | The Library both times; the name in the sidebar |
| R2 | Auth guard | A | Open `/history` logged out, log in | Back on `/history` |
| R3 | Expired session | A | Delete the token, click a page | Login |
| R4 | Library search/filters | A | Search; pick a category; "הכל" | Results match; the active chip is marked |
| R5 | Add video | A | New URL, the same URL, an invalid one | Processing → ready/flawed; no duplicate; an error |
| R6 | Flawed video | A | Retry, cooldown, delete from My Videos | Countdown; confirmation; removed/unavailable |
| R7 | Re-upload | A | "העלה מחדש" on an unavailable video | Processing → ready |
| R8 | Remove from My Videos | A | Remove, confirm | Gone from mine, still in the Library |
| R9 | Cross-user refresh | A + B | B adds a video | A sees it within ~5s, no flicker |
| R10 | Watch session | B | §5.8 list | All pass |
| R11 | History | B | The session from R10 | Chart, pauses and answers match |
| R12 | Student group | A | Create, add/remove a video, B joins by code | As before |
| R13 | Teacher join flow | A + B | Uninvited B joins, A approves | Pending → member; badges update |
| R14 | Invited student | A + B | A adds B's email; B opens the class | Join prompt → joined |
| R15 | Teacher videos | A + B | Add, soft-remove, restore, soft-remove + permanent delete | B sees / doesn't / does / doesn't; A sees the labels; data until the permanent delete |
| R16 | Teacher analytics | A + B | B watches; A uses both drill-downs and both shortcuts | Data matches; back buttons; "no data" texts |
| R17 | Refresh keeps state | A | Open a student detail, type emails, wait 15s | Nothing resets |
| R18 | Action messages | A | A class action, switch tab, wait | Next to the control, fades, doesn't carry over |
| R19 | Profile | A | Name, password (wrong/right), re-login | Works; the sidebar name updates |
| R20 | Delete account | throwaway | Delete, confirm | Logged out; login fails |
| R21 | Sidebar | A | Collapse, reload, expand; mobile drawer | Remembered; the drawer is accessible |
| R22 | Theme | A | Light, dark, system; reload in each; change the OS theme while on "system"; private window (blocked storage) | Instant switch; no flash on reload; live system follow; private window falls back to system |
| R23 | Keyboard only | A | R4, R5, R13 approve, R16, a Watch question, the theme switcher | Everything reachable; focus always visible |
| R24 | Screen reader (NVDA + Chrome) | A | Collapsed sidebar, tabs, a badge, the score meter, the question modal, the theme group | Names and states read in Hebrew |
| R25 | Zoom / small screens | A | 200% at 1280px; 320px | No horizontal page scroll; nothing cut |
| R26 | Reduced motion | A | OS setting on | No animations |
| R27 | Contrast | — | axe/Lighthouse on every screen, **both themes** | 0 contrast failures |

---

## 8. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | **`transform`/`filter` on a page wrapper turns `position: fixed` modals into page-relative ones** (AddVideoModal, the class modals and the question modal live inside the pages). | `animate-enter` is opacity-only; no `transform`/`filter`/`contain` on the shell or page wrappers. |
| R2 | **Watch loses the player or the camera** if `#youtube-player` or the `<video>` is unmounted/re-keyed. | §5.8 "must not change"; Watch last, in two commits. |
| R3 | **A focus trap fights the YouTube iframe.** | The question modal traps only inside itself; if needed, `focus-trap` (ask first). |
| R4 | **VideoCard is shared by three screens.** | Step 5 checks all three. |
| R5 | **Auto-refresh resets new components.** | No data-derived `key`s; stateless primitives; R17. |
| R6 | **A half-migrated look** between steps 3 and 13. | One merge at the end. |
| R7 | **`<div onClick>` → `<button>`** changes nesting rules. | Checked per item; same handler. |
| R8 | **Tooltips on touch.** | Below 768px the drawer is used and is always expanded. |
| R9 | **The orange accent is weak as a fill** in light (3.00 on surface, below 3 on canvas). | Always with a dark number/word; a ring on the sidebar (§2.3). |
| R10 | **Dark-mode leftovers:** a hex in an SVG, a `bg-white`, an image with a white background, third-party UI (the YouTube player, the camera permission prompt). | Charts read CSS variables; step 12 resets the default palette; step 13 audits every screen; the player and camera are deliberately dark in both themes; browser prompts follow `color-scheme`. |
| R11 | **The no-flash script and the runtime disagree** (different key or values). | One key (`FocusTube_theme`) and values documented in both files; R22 checks a reload in each mode. |
| R12 | **Merge conflicts with ongoing work** (History and Watch changed in `23226bd`). | Small commits; rebase on main before each screen; Watch last. |

---

## 9. Decisions

| # | Question | Decision |
|---|---|---|
| 1 | Page background | Near-white canvas `#F6F8FB` behind white cards |
| 2 | Orange buttons | None. Orange only for attention badges and chips |
| 3 | High-concentration band | `0.7` everywhere (as the Watch screen) |
| 4 | Threshold constant | `CONCENTRATION_THRESHOLD` (0.6, later 0.4) for presentation code only; the `0.6` literal in `WatchView` stays, and the switch to 0.4 is a separate change |
| 5 | Mobile navigation | A drawer from the right |
| 6 | Sidebar default | Expanded at ≥ 1280px, collapsed below |
| 7 | Native `alert()` | Kept |
| 8 | Reference image | Received; §1 rewritten from it (solid blue sidebar, icon page header, pill buttons, connected selected card, details sections) |
| 9 | Brand | Brain icon + "FocusTube" |
| 10 | Font | Rubik |
| 11 | Merge | `feature/redesign` → main once, at the end |
| 12 | Tests | Manual only for now |
| + | Themes | Light and dark from the same semantic tokens; light / dark / system (default system), stored in `localStorage`, a labeled radio group in the sidebar, no flash on load (§2.7). Dark mode is audited as the last step (step 13) |
