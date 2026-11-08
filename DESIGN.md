# FocusTube Redesign Proposal

Status: proposal, no code changed yet. Branch: `feature/redesign`.

Goal: a light, calm, more accessible interface that a first-time user understands
without help. The redesign replaces the whole look and structure (navigation, tabs,
layout, cards, buttons, spacing, typography), not only the colors.

**The rule that overrides everything below:** the redesign changes presentation and
layout only. No change to behavior, API calls, routing, data flow, server code, the
attention model, the camera/session flow, auto-refresh or permissions. Every handler,
effect, ref, route and API call stays exactly where it is; only JSX structure,
classes and markup semantics change. Where a change touches markup that logic depends
on (Watch screen, auto-refreshed lists, modals), this document says so explicitly.

Contents:

1. [Reference: what to adopt and what not to copy](#1-reference-what-to-adopt-and-what-not-to-copy)
2. [Design tokens](#2-design-tokens)
3. [Layout system](#3-layout-system)
4. [Reusable components](#4-reusable-components)
5. [Screen-by-screen plan](#5-screen-by-screen-plan)
6. [Implementation order](#6-implementation-order)
7. [Regression test plan](#7-regression-test-plan)
8. [Risks and open questions](#8-risks-and-open-questions)

---

## 0. Current state (what I found in the code)

Things that shape the plan:

| Area | Today | Consequence for the redesign |
|---|---|---|
| Theme | Dark only. About 395 hard-coded `slate-*` and 179 `indigo-*` classes across the views; body colors are set in `index.html`, outside React. | Tokens first, then each screen migrated by hand. `index.html` and `LoadingScreen` change too. |
| Navigation | `Navbar.tsx`: a sticky top bar with 4 `NavLink`s, a profile button and logout. | Replaced by a collapsible right sidebar. The same 4 routes and the same two callbacks. |
| Styling stack | Tailwind v4 via `@tailwindcss/vite`, configured only through `index.css` (`@import "tailwindcss"`). No `tailwind.config`. | Tokens go in an `@theme` block in `index.css`, which generates classes like `bg-primary`. No new library. |
| Font | Rubik from Google Fonts, set on `<body>` in `index.html`. Supports Hebrew. | Keep Rubik and move it into the theme (`--font-sans`). |
| Icons | `lucide-react`. | Keep. Directional icons get an RTL rule (§3.2). |
| Missing classes | `animate-fade-in` and `scrollbar-thin` are used in many views but defined nowhere, so they do nothing today. | If `animate-fade-in` gets defined, it must be **opacity only** (see Risk R1). |
| Concentration threshold | **No shared constant.** `0.6` is hard-coded in `WatchView` (pause logic and the label), `SessionChart` (default and legend text), `HistoryView` and `ClassStatsTab`. The "high" color band is `0.7` in Watch but `0.75` in teacher analytics. | A presentation constant is proposed (§2.6). Unifying the high band is an open question (Q3). |
| Accessibility | 0 `htmlFor` (14 `<label>`s; only the wrapping checkbox labels are associated). 1 element with a dialog role. 1 `focus-visible` style. 17 `title=` tooltips, which don't work with the keyboard. Class list items and history list items are clickable `<div>`s, so they can't be reached by keyboard. `ClassTabs` has the tab roles but no arrow-key navigation and no `aria-controls`. Hebrew text gets `uppercase tracking-wider` in many places, which does nothing in Hebrew. | Fixed through the shared components (§4). These are markup changes; the click handlers stay the same. |
| Native dialogs | `alert()` is used for: class create error, account delete error, session create error, content delete error. | Keep as-is (changing them changes behavior). Open question Q7. |
| Mobile | The top bar wraps on small screens; there's no mobile navigation pattern. | Drawer from the right (§3.3). |

---

## 1. Reference: what to adopt and what not to copy

Note: the reference image did not come through with the request, so this section works
from the written description (narrow vertical sidebar, light background, white rounded
cards with soft shadows, text tabs with an underline, list + details panel, status
badges, a filled primary and an outlined secondary button). If the image shows more,
I'll update this section.

**Adopt:**

- **A narrow vertical sidebar** as the single place for main navigation, mirrored to
  the right for RTL. Icons only when collapsed, icons + text when expanded.
- **A light canvas with white cards**, soft shadow plus a hairline border, and generous
  radius. One card is one "thing" (a video, a class, a session, a student).
- **Text tabs with an underline** for sub-sections inside a page. This replaces today's
  filled pill tabs.
- **List + details** where the user picks one item from many and reads about it:
  History (sessions) and Classes (class list). Not for the Library.
- **Status badges** with a tint background, an icon and a text label.
- **Exactly two button weights for most actions:** a filled primary (one per area) and
  an outlined secondary. Destructive actions get their own danger style.

**Do not copy:**

- **Low-contrast grey text and hairline-only boundaries.** These look clean in a mockup
  but fail WCAG. All text here meets AA (§2.1), and form controls get a 3:1 border.
- **Icon-only buttons in the content area.** The reference style suggests them, but
  rule 8 asks for text. Icon-only appears only in the collapsed sidebar (with an
  accessible label and tooltip) and in modal close buttons (with `aria-label`).
- **Color-coded status without text.** Every badge and score level carries a word and
  an icon.
- **Dense dashboards.** FocusTube's first-time users are students: one primary action
  per screen, a helper line under every page header, empty states that say what to do
  next.
- **Hover-only affordances.** Today, the play overlay on video cards appears only on
  hover. Anything you need to act on must be visible without hover, and work on touch.
- **The left-to-right layout itself.** Everything is mirrored (§3.2), except the time
  axis of charts and the video player, which stay left-to-right by convention.

---

## 2. Design tokens

All tokens live in `client/src/index.css` under Tailwind v4 `@theme`, so they become
utility classes (`bg-surface`, `text-ink-muted`, `border-border-strong`, ...). No raw
hex values in components.

### 2.1 Color palette (light theme only)

Contrast ratios were computed with the WCAG 2.x formula. AA requires 4.5:1 for normal
text, 3:1 for large text (≥ 24px, or ≥ 18.66px bold) and 3:1 for UI component
boundaries and focus indicators.

**Neutrals**

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `canvas` | `#F6F8FB` | Page background behind cards (see Q1: pure white is possible) | — |
| `surface` | `#FFFFFF` | Cards, sidebar, modals, inputs | — |
| `surface-muted` | `#F1F5F9` | Stat tiles, table headers, disabled fields | — |
| `border` | `#E2E8F0` | Decorative card borders and dividers. Not a control boundary, so it doesn't need 3:1 | — |
| `border-strong` | `#7B8AA0` | Input, select, checkbox and outlined-button borders | 3.51 on white, 3.30 on canvas ✅ (UI 3:1) |
| `ink` | `#0F172A` | Headings and body text | 17.85 on white ✅ AAA |
| `ink-secondary` | `#475569` | Secondary text, metadata | 7.58 on white, 7.12 on canvas ✅ AAA |
| `ink-muted` | `#5B6B82` | Helper lines, captions, placeholders | 5.43 on white, 5.10 on canvas ✅ AA |

`#64748B` (Tailwind `slate-500`) is **not** used for text: it's 4.76 on white but only
4.47 on the canvas, which fails. `#6B7A90` failed as a placeholder (4.36). Both are
replaced by `ink-muted`.

**Primary: blue `#1D5FD8`**

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `primary` | `#1D5FD8` | Filled primary buttons, links, active tab underline, focus ring, active sidebar item | White on blue 5.71 ✅ AA; blue text on white 5.71 ✅ AA; as focus ring 5.71 ✅ |
| `primary-hover` | `#174CB0` | Hover/pressed state of filled primary | White on it 7.79 ✅ AAA |
| `primary-tint` | `#EAF1FC` | Active sidebar item background, selected list item, info badge | Blue text on tint 5.02 ✅ AA |

**Accent: orange `#E8751A`**

White text on `#E8751A` is **3.00:1, which fails AA for normal text**, and so does
orange text on white. Orange is therefore split into three tokens:

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `accent` | `#E8751A` | Fills and indicators only, **with dark text** (`ink`): the pending-requests count, the "teacher" chip, highlights | `ink` on accent 5.94 ✅ AA; as a non-text indicator 3.00 ✅ (UI 3:1, exactly at the limit, so never the only signal) |
| `accent-strong` | `#B85A0F` | Filled accent button **with white text** (if one is needed, see Q2) | White on it 4.66 ✅ AA |
| `accent-ink` | `#9A4A0C` | Orange-looking *text*, and text on the orange tint | 6.25 on white, 5.63 on tint ✅ AA |
| `accent-tint` | `#FDF1E7` | Background of accent badges | — |

`#BA5C13` is the lightest shade of the same hue that still passes 4.5 with white
(4.54). `#B85A0F` adds a small safety margin.

**Role of each accent:** blue means "act / you are here" (primary actions, current
page, current tab, focus). Orange means "needs your attention" (pending requests, an
invitation, a teacher marker, the live-session indicator). They never mean the same
thing, so a user can learn them.

### 2.2 Status colors

Used by badges, inline notices and alerts. Every status also has an icon and a word.

| Token | Text | Tint | Text on white | Text on tint | Meaning |
|---|---|---|---|---|---|
| `success` | `#15803D` | `#E8F6EE` | 5.02 ✅ | 4.50 ✅ | Ready, saved, correct answer |
| `warning` | `#B45309` | `#FEF3E2` | 5.02 ✅ | 4.58 ✅ | Pending approval, cooldown, processing problem |
| `danger` | `#B91C1C` | `#FDECEC` | 6.47 ✅ | 5.66 ✅ | Flawed video, error, wrong answer, destructive buttons (white on danger 6.47 ✅) |
| `info` | `primary` | `primary-tint` | 5.71 ✅ | 5.02 ✅ | Processing, invitation, tips |
| `neutral` | `ink-secondary` | `surface-muted` | 7.58 ✅ | 6.92 ✅ | Deleted video, removed from class, inactive |

Mapping of the existing statuses (labels unchanged, these are the strings in the code
today):

| Where | Value | Badge |
|---|---|---|
| Video | `ready` "מוכן עם שאלות" | success + `CheckCircle` |
| Video | `processing` "מעבד שאלות..." | info + spinning `Loader2` (spinner respects reduced motion) |
| Video | `questions_failed` "פגום" | danger + `AlertTriangle` |
| Video | `deleted` "סרטון שנמחק" / "הסרטון אינו זמין עקב מחיקה" | neutral + `Trash2` |
| Class video | soft-removed "הוסר מהכיתה" | neutral, outlined + `EyeOff` (a deleted video shows the more severe "סרטון שנמחק", as today) |
| Class membership | `pending` "ממתין לאישור" | warning + `Clock` |
| Class membership | `invited` "הזמנה להצטרפות" | info + `Mail` |
| Class | teacher "כיתת מורה" / student "קבוצת תלמיד" | accent (dark text) / neutral |
| Member | owner "מורה" / "יוצר/ת הקבוצה" | accent + `Crown` |
| Join requests | count | accent dot with a number (dark text) |

### 2.3 Concentration-score colors (separate from status)

Scores have their own token family, so a change to "danger" never changes what a "low
score" looks like, and the reverse.

| Token | Text | Tint | Contrast | Level word | Icon |
|---|---|---|---|---|---|
| `score-high` | `#15803D` | `#E8F6EE` | 5.02 on white, 4.50 on tint ✅ | "ריכוז גבוה" | `TrendingUp` |
| `score-mid` | `#A16207` | `#FEF7E0` | 4.92 on white, 4.59 on tint ✅ | "ריכוז בינוני" | `Minus` |
| `score-low` | `#B91C1C` | `#FDECEC` | 6.47 on white ✅ | "ריכוז נמוך" | `TrendingDown` |
| `score-none` | `ink-muted` | `surface-muted` | 5.43 ✅ | "אין נתונים" | — |

**Tie to the threshold.** A new presentation-only module, `client/src/theme/score.ts`:

```ts
// The low-concentration threshold the Watch screen pauses at. Presentation code
// (colors, chart line, labels) reads it from here instead of repeating 0.6.
export const CONCENTRATION_THRESHOLD = 0.6;
export const CONCENTRATION_HIGH = 0.75; // see open question Q3 (Watch uses 0.7 today)

export type ScoreLevel = 'high' | 'mid' | 'low' | 'none';
export const scoreLevel = (score: number | null | undefined): ScoreLevel =>
  score == null ? 'none'
  : score >= CONCENTRATION_HIGH ? 'high'
  : score >= CONCENTRATION_THRESHOLD ? 'mid'
  : 'low';
```

Used by `ScoreValue`, `ScoreBar`, `SessionChart` (threshold line, legend text) and the
analytics tab. **The pause condition in `WatchView` (`reading.score < 0.6`) is not
touched by default.** Replacing that literal with the constant is behavior-neutral (same
value), but it is Watch logic, so it waits for your decision (Q4).

### 2.4 Typography

- **Font:** Rubik (already loaded, good Hebrew coverage, clear digits). Load only the
  weights in use, `400;500;700`, instead of the full `300..900` italic range: smaller
  download, same look. Fallback: `'Rubik', 'Segoe UI', 'Arial Hebrew', Arial, sans-serif`.
- **Numbers:** scores and counts use `tabular-nums` (`font-variant-numeric`) instead of
  today's `font-mono`, so they align without switching to a monospace face.
- **Scale (rem, base 16px):**

| Token | Size / line-height | Weight | Use |
|---|---|---|---|
| `text-display` | 30 / 38 | 700 | Page title (one per page) |
| `text-title` | 22 / 30 | 700 | Card title in a details panel, modal title |
| `text-heading` | 18 / 26 | 700 | Section heading inside a card |
| `text-body` | 16 / 26 | 400 | Body text (Hebrew reads better at 1.6 line-height) |
| `text-small` | 14 / 22 | 400–500 | Metadata, buttons, tabs, form labels |
| `text-caption` | 12 / 18 | 500 | Badges, chart axis labels. **Minimum size; no `text-[10px]` / `text-[11px]` as today** |

- No `uppercase` or `tracking-wider` on Hebrew text; they do nothing for Hebrew and
  hurt mixed text.

### 2.5 Radius, shadows, spacing

| Token | Value | Use |
|---|---|---|
| `radius-sm` | 8px | Badges, inputs, small buttons |
| `radius-md` | 12px | Buttons, list items, tabs' focus ring |
| `radius-lg` | 16px | Cards |
| `radius-xl` | 20px | Modals, the video player frame |
| `radius-full` | 9999px | Avatars, count dots |
| `shadow-card` | `0 1px 2px rgb(15 23 42 / .06), 0 1px 3px rgb(15 23 42 / .08)` | Resting card |
| `shadow-raised` | `0 4px 12px rgb(15 23 42 / .08), 0 2px 4px rgb(15 23 42 / .06)` | Hovered/selected card, dropdowns, tooltip |
| `shadow-modal` | `0 20px 48px rgb(15 23 42 / .18)` | Modals |

**Spacing:** Tailwind's default 4px scale; the layout uses a fixed subset so screens
feel consistent: `4, 8, 12, 16, 24, 32, 48`.

| Layout measure | Value |
|---|---|
| Sidebar width | collapsed 72px / expanded 248px |
| Content max width | 1200px, centered in the area next to the sidebar |
| Page padding | 16px (< 640px), 24px (≥ 640px), 32px (≥ 1024px) |
| Card padding | 16px (compact), 24px (default) |
| Gap between cards | 16px (grid), 12px (list) |
| Minimum hit target | 44×44px for touch, 36px height for desktop buttons |

### 2.6 Focus, motion

- **Focus:** a global `:focus-visible { outline: 2px solid var(--color-primary);
  outline-offset: 2px; }`, plus `ring` utilities for components with radius. On dark
  surfaces (the video player frame, the camera preview) the ring is white. Focus is
  never removed (`outline: none` without a replacement is not allowed).
- **Motion:** 150–200ms ease-out for hover/press, 200ms for drawer/modal enter. Every
  animation is turned off under `prefers-reduced-motion: reduce` (the loading eye
  already does this). `animate-fade-in` is defined as an **opacity-only** keyframe
  (Risk R1).

---

## 3. Layout system

### 3.1 App shell

```
 ┌──────────────────────────────────────────────┬─────────┐
 │                                              │ ◉ Focus │  ← logo + name (expanded)
 │   Page header: title + helper line           │─────────│
 │   [secondary]  [primary]                     │ ▣ ספרייה │  ← active: blue tint + bar + bold
 │──────────────────────────────────────────────│ ▢ הסרטונים│
 │                                              │ ▢ כיתות  │
 │   Page content (max 1200px)                  │ ▢ היסטוריה│
 │                                              │         │
 │                                              │─────────│
 │                                              │ ⓨ שם    │  ← user name → opens profile
 │                                              │ ⎋ התנתק │
 │                                              │ «  כווץ │  ← toggle
 └──────────────────────────────────────────────┴─────────┘
                          canvas                  sidebar (right, RTL start)
```

- `AppLayout` in `App.tsx` keeps its job and props (`currentUser`, `onLogout`,
  `onUserUpdated`, `onAccountDeleted`, the profile modal state). Only its JSX changes:
  `<Navbar>` becomes `<AppShell>` with `<Sidebar>`, and `<Outlet>` is rendered inside
  `<main id="main-content">`.
- A **skip link** ("דלג לתוכן הראשי") as the first focusable element, targeting `#main-content`.
- The sidebar is `position: sticky; top: 0; height: 100vh` inside a flex row. **No
  `transform`, `filter` or `contain` on the shell or page wrappers** (Risk R1: they would
  break every `position: fixed` modal inside the pages).
- Routes, `ProtectedRoute`, `WatchRoute` and the loading screen logic are unchanged.
  `LoadingScreen` gets light colors only.

### 3.2 RTL rules

The document is already `<html lang="he" dir="rtl">`. The plan relies on that instead
of writing mirrored CSS by hand.

- **Layout:** use logical utilities only: `ms-*`/`me-*`, `ps-*`/`pe-*`, `start-*`/`end-*`,
  `text-start`/`text-end`, `border-s`/`border-e`, `rounded-s-*`/`rounded-e-*`. No
  `ml-`/`mr-`/`left-`/`right-`/`text-right` in new code. Flex and grid already follow
  `dir`, so the sidebar placed first in the flex row lands on the right.
- **Sidebar position:** the "start" side (right). Tooltips of the collapsed rail open
  toward the **end** (left), into the page.
- **Directional icons**, one rule: icons point in the direction of travel *in the
  reading direction*.

| Meaning | Icon in RTL |
|---|---|
| Back / return ("חזרה") | `ArrowRight` (as today in Watch and analytics) |
| Forward / open details / "next" chevron in a list row | `ChevronLeft` (as today in History) |
| Expand sidebar (it grows toward the left) | `ChevronsLeft` |
| Collapse sidebar | `ChevronsRight` |
| Previous / next in a sequence | `ChevronRight` / `ChevronLeft` |

  A tiny helper, `<DirIcon name="back" />`, picks the icon from `document.dir`, so a
  future LTR page doesn't need edits. Non-directional icons (play, camera, trash) are
  never mirrored. The **play** triangle keeps pointing right: it's a media convention,
  not text direction.
- **Keyboard arrows in tabs and segmented controls:** in RTL, `ArrowLeft` moves to the
  **next** item and `ArrowRight` to the previous one, matching what the eye sees.
- **Numbers and mixed text:** emails, join codes and URLs keep `dir="ltr"` (as today).
  Scores like `0.75` render correctly in RTL and need no wrapper.
- **What stays left-to-right:** the YouTube player, chart time axes (time grows
  left→right, the universal convention; the SVG gets `dir="ltr"`), and the score bar in
  Watch. The score bar is a gauge, not a timeline; today it fills from the right
  (start) with the "0.0" label on the right. That stays as it is.
- **Spacing:** the 4px scale is symmetric, so nothing to mirror. Asymmetric padding
  (for example an icon on one side of a button) uses `ps`/`pe`.

### 3.3 Collapsible right sidebar

| Behavior | Detail |
|---|---|
| States | `expanded` (icon + text, 248px) and `collapsed` (icon only, 72px) |
| Toggle | A button at the bottom of the sidebar, text "כווץ תפריט" / "הרחב תפריט" (visible when expanded; aria-label when collapsed), `aria-expanded`, `aria-controls="app-sidebar"` |
| Remembered | `localStorage['FocusTube_sidebar'] = 'expanded' \| 'collapsed'`, read and written inside `try/catch` (blocked storage just falls back to the default). Same `FocusTube_` prefix as the existing keys |
| First visit | Expanded at ≥ 1280px, collapsed below (Q6) |
| Items | ספרייה (`BookOpen`), הסרטונים שלי (`Video`), כיתות (`Users`), היסטוריה (`History`): the same 4 `NavLink`s and `to` values as `Navbar`. `NavLink` already sets `aria-current="page"` |
| Active item | `primary-tint` background, `primary` text, bold, and a 3px bar on the inner edge. That's three signals, not only color |
| Collapsed labels | Each item keeps its text in an `aria-label`. A tooltip (§4) appears on **hover and keyboard focus**, positioned toward the page |
| Footer | User avatar + `display_name` → `onOpenProfile` ("פרופיל"), then "התנתק" → `onLogout`. Both show text when expanded and use tooltips when collapsed |
| Keyboard | Tab moves through the items in order. Arrow Up/Down move between nav items (roving focus inside `<nav aria-label="ניווט ראשי">`) as a convenience; Tab still works |
| Mobile (< 768px) | No rail. A top bar with the logo and a "תפריט" button (text + icon) opens the same sidebar as a **drawer from the right**, with a dimmed backdrop. It traps focus, closes on Esc, on backdrop click and on navigation, and returns focus to the "תפריט" button. The drawer is always expanded |
| Watch page | The sidebar stays (consistent navigation), but the user can collapse it for a bigger player. The page doesn't force it closed, since that would be a behavior change |

### 3.4 Page header

Every screen starts with the same block:

```
[← חזרה]                                   (only on drill-down / Watch)
כותרת העמוד                                 text-display
שורת עזרה: מה עושים כאן ומה כדאי לעשות קודם    text-body, ink-muted (max 70ch)
                            [פעולה משנית] [פעולה ראשית]   (start-aligned on mobile, end on desktop)
```

The helper line is mandatory. It's the main help for first-time users. Proposed texts
are in the screen plans (§5).

### 3.5 Inner menus (tabs) and drill-downs

- **Tabs:** text tabs with a 3px `primary` underline on the active tab, plus bold
  `ink` text (inactive: `ink-secondary`, regular weight). There's a 1px `border` line
  under the whole tab row. Optional icon before the text; an optional count badge after
  it (accent with dark text, for example join requests). Full WAI-ARIA tabs pattern
  (§4, `Tabs`).
- **Helper line under the tab row** describes the active tab in one sentence (for
  example, Viewing Data: "נתוני ריכוז מצרפיים בלבד, ללא וידאו או נקודות פנים").
- **Drill-down** (as the teacher analytics does today): grid → detail, with a
  `DrillDownHeader` showing "חזרה" (`ArrowRight`) and the item name. Back is always a
  button with text, never a browser-only back.
- **Segmented control** for a two-way switch inside a tab (the analytics "לפי תלמיד /
  לפי סרטון"). Toggle buttons with `aria-pressed`. Pressing the active one returns to
  the overview, exactly as today.

### 3.6 Cards

- `surface` background, `border`, `radius-lg`, `shadow-card`.
- **Interactive cards** (class list, session list, student/video grids) are a real
  `<button>` or `<a>`, or contain one that covers the card; never a clickable `<div>`.
  Hover gives `shadow-raised`; selected gives a `primary` border + `primary-tint`
  background + `aria-current` / `aria-pressed`.
- **Cards with several actions** (VideoCard) are **not** clickable as a whole. Today's
  thumbnail and title `onClick → onWatch` stays as is in the Library and My Videos (it's
  current behavior), but it gets proper semantics: the title becomes the button/link, and
  the thumbnail is a second hit area with `tabIndex={-1}` so keyboard users don't hit two
  stops for the same action. Class video cards keep `disableCardClick`.
- **Video card anatomy:** thumbnail (16:9, `radius-md`) with the status badge in the
  start corner and the duration in the end corner. Then category chips, title (2 lines),
  failure/unavailable explanation, and a footer with the primary action ("צפה ולמד",
  filled) and secondary actions (outlined).

### 3.7 Empty states, loading, errors

- **Empty state:** icon in a tinted circle, a one-line title, a one-sentence explanation
  of what happens here, and the action that fills it (for example "הוסף סרטון ראשון").
  All existing empty-state texts are kept, restyled.
- **Loading:** a `Spinner` + text in `role="status"` (as today), with a min height so the
  page doesn't jump. Background refreshes stay silent, as the auto-refresh requires; no
  new spinner is added anywhere.
- **Errors:** an inline `Alert` (danger tint, icon, text, `role="alert"`) in the place
  where the content would be. The existing `ActionNotice` keeps its logic (anchor,
  auto-clear) and gets `Alert` styling.

### 3.8 Modals

- Light: `surface`, `radius-xl`, `shadow-modal`, backdrop `rgb(15 23 42 / .5)`.
- Header with the title (`text-title`) and a close button with `aria-label="סגור"`;
  body; footer with actions (primary at the end, cancel as secondary).
- `role="dialog"` (or `alertdialog` for confirmations), `aria-modal="true"`,
  `aria-labelledby`, initial focus on the first field or the safest button, focus
  trapped while open, focus returned to the trigger on close.
- **Esc and backdrop close only where a close button exists today.** The question modal
  has no close button today, so it does **not** get Esc or backdrop close; that would
  change the session flow.
- Modal open/close state stays in the same components as today; only the markup
  changes. (Example: the create/join class modals keep `isCreateModalOpen` /
  `isJoinModalOpen`, which also turn the auto-refresh off.)

### 3.9 Forms

- `FormField` = a visible `<label htmlFor>` above the control, an optional hint, an
  optional error with `aria-describedby` and `aria-invalid`.
- Inputs are 44px high, with `border-strong` (3:1), `radius-sm` and a blue focus ring.
  Placeholders use `ink-muted` and never replace the label (today's join-code and
  add-video fields rely partly on placeholders).
- Required fields: the native `required` attributes stay as they are (it's behavior).
  Labels get a visible "(חובה)" word, not only an asterisk.
- Submit buttons keep `type="submit"` and their disabled conditions.

### 3.10 Badges

Pill shape (`radius-full`), `text-caption`, 4px/8px padding, tint background + text
color from §2.2, a leading icon and a text label. A count-only badge (join requests) is
a dot with a number and an `aria-label` ("3 בקשות הצטרפות").

---

## 4. Reusable components

New folder `client/src/components/ui/`. None of them does data fetching or holds
business state; they receive everything through props. Existing components
(`VideoCard`, `ClassTabs`, `StudentCard`, `ActionNotice`, `SessionChart`, ...) keep
their props and are rebuilt on top of these primitives, so callers don't change.

| Component | Props | Notes |
|---|---|---|
| `Button` | `variant: 'primary' \| 'secondary' \| 'ghost' \| 'danger' \| 'accent'`, `size: 'sm' \| 'md' \| 'lg'`, `icon?: LucideIcon`, `iconPosition?: 'start' \| 'end'`, `loading?: boolean`, `fullWidth?`, plus every native `<button>` prop | Always has visible text. `loading` shows a spinner, keeps the width, sets `aria-busy` and disables. Primary = filled blue; secondary = outlined (`border-strong`, `primary` text); danger = filled `danger`; accent = filled `accent-strong` + white (only if Q2 says yes) |
| `IconButton` | `icon`, `label: string` (required), `tooltip?: boolean`, native button props | Only for the collapsed sidebar and modal close. `label` becomes the `aria-label` and the tooltip text |
| `LinkButton` | `to`, plus `Button`'s look props | A `NavLink`/`Link` styled as a button, for real navigation |
| `Tooltip` | `label: string`, `side?: 'start' \| 'end' \| 'top' \| 'bottom'`, `children` | CSS + a little state, no library. Shows on hover **and** focus, hides on Esc, and is linked with `aria-describedby`. Replaces the 17 `title=` attributes |
| `Card` | `as?: 'div' \| 'section' \| 'article' \| 'li'`, `padding?: 'none' \| 'compact' \| 'default'`, `interactive?`, `selected?`, `className?` | Interactive cards still need a real button/link inside (§3.6) |
| `CardHeader` | `title`, `description?`, `actions?` | |
| `PageHeader` | `title`, `description` (required), `actions?: ReactNode`, `back?: { label: string; onClick: () => void }` | `description` is required on purpose (§3.4) |
| `Tabs` | `tabs: { id: T; label: string; icon?: LucideIcon; badge?: number }[]`, `activeId: T`, `onChange: (id: T) => void`, `ariaLabel: string`, `idPrefix: string`, `helperText?: string` | WAI-ARIA tabs: `role="tablist"/"tab"`, `aria-selected`, `aria-controls`, roving `tabIndex`, Arrow keys (RTL-aware), Home/End. Activation on Enter/Space (manual activation, so arrowing through tabs doesn't fire `onChange`; today a click is the only trigger) |
| `TabPanel` | `id`, `labelledBy`, `children` | `role="tabpanel"`, `tabIndex={0}` |
| `ClassTabs` (kept) | unchanged: `tabs`, `activeTab`, `onChange` | Becomes a thin wrapper around `Tabs`, so `ClassesView` doesn't change |
| `SegmentedControl` | `options: { id: T; label: string; description?: string; icon? }[]`, `value: T \| null`, `onChange: (id: T) => void`, `ariaLabel` | Toggle buttons with `aria-pressed`. The caller decides what "press the active one" means |
| `DrillDownHeader` | `title`, `subtitle?`, `onBack: () => void`, `backLabel?: string` (default "חזרה"), `media?: ReactNode` | |
| `ListDetailLayout` | `list: ReactNode`, `detail: ReactNode`, `listLabel: string`, `detailLabel: string` | Two columns on ≥ 1024px (list at the start, the right side, 1/3 width); stacked below. Pure layout |
| `SelectableListItem` | `title`, `meta?: ReactNode`, `badges?: ReactNode`, `selected: boolean`, `onSelect: () => void`, `trailing?: ReactNode` | A `<button>` with `aria-current={selected}`; chevron `ChevronLeft`. Replaces the clickable `<div>`s in History and Classes |
| `Badge` | `tone: 'success' \| 'warning' \| 'danger' \| 'info' \| 'neutral' \| 'accent'`, `icon?: LucideIcon`, `variant?: 'soft' \| 'outline'`, `children` | Text is required |
| `CountBadge` | `count: number`, `label: string` | `aria-label={label}` |
| `VideoStatusBadge` | `status: Video['status'] \| 'removed'` | The mapping table in §2.2 lives here, once |
| `ScoreValue` | `score: number \| null`, `size?: 'sm' \| 'md' \| 'xl'`, `showLevel?: boolean` | Number (2 decimals, `tabular-nums`) + level word + icon, colored with `score-*`. Uses `scoreLevel()` |
| `ScoreBar` | `score: number \| null`, `threshold?: number` (default `CONCENTRATION_THRESHOLD`) | Track, fill and a **visible threshold tick** with the text "סף 0.6". `role="meter"`, `aria-valuemin=0`, `aria-valuemax=1`, `aria-valuenow`, `aria-valuetext` ("0.72, ריכוז בינוני") |
| `StatTile` | `icon`, `label`, `value: ReactNode`, `hint?` | The 4 overview tiles, the History summary, the analytics chips |
| `EmptyState` | `icon`, `title`, `description`, `action?: ReactNode` | |
| `LoadingState` / `Spinner` | `label: string`, `minHeight?` | `role="status"` |
| `Alert` | `tone`, `title?`, `children`, `live?: 'polite' \| 'assertive'` | `assertive` → `role="alert"`, otherwise `role="status"` |
| `ActionNotice` (kept) | unchanged | Renders an `Alert`; its anchor/auto-clear logic doesn't move |
| `Modal` | `isOpen`, `title`, `description?`, `onClose?: () => void` (**no `onClose` = not dismissible**), `size?: 'sm' \| 'md' \| 'lg'`, `initialFocusRef?`, `footer?`, `role?: 'dialog' \| 'alertdialog'`, `children` | Focus trap and focus return by hand (~40 lines, no library). Renders inline (no portal), so the DOM position and event order stay as today |
| `ConfirmDialog` | `isOpen`, `title`, `body`, `confirmLabel`, `cancelLabel?`, `tone?: 'danger' \| 'primary'`, `onConfirm`, `onCancel`, `busy?` | For the class "מחק לצמיתות" dialog. Inline confirmations (remove member, delete content, delete flawed video, delete account) stay inline, since changing them is a flow change; they are restyled |
| `FormField` | `label`, `htmlFor`, `hint?`, `error?`, `required?`, `children` | |
| `TextInput`, `Textarea`, `Select`, `Checkbox` | native props + `invalid?` | Thin styled wrappers; `value`/`onChange` pass straight through |
| `SearchInput` | `value`, `onChange`, `label`, `placeholder?`, `onSubmit?` | Visible or visually-hidden label (never placeholder-only) |
| `FilterChips` | `options: string[]`, `value: string`, `onChange`, `ariaLabel` | The Library categories: toggle buttons with `aria-pressed`, not tabs (they filter one list; they don't switch panels) |
| `Avatar` (moved) | unchanged (`name`, `imageUrl?`, `tone?`, `size?`) | From `classes/StudentCard.tsx` to `ui/` |
| `DirIcon` | `name: 'back' \| 'forward' \| 'expand' \| 'collapse'`, `className?` | §3.2 |
| `AppShell` | `user`, `onLogout`, `onOpenProfile`, `children` | Owns the sidebar collapsed state and the localStorage access |
| `Sidebar` | `user`, `collapsed`, `onToggle`, `onLogout`, `onOpenProfile`, `onNavigate?` (closes the mobile drawer) | |
| `SidebarNavItem` | `to`, `end?`, `icon`, `label`, `collapsed`, `badge?` | |
| `MobileTopBar` | `onOpenMenu`, `menuButtonRef` | |

**No new libraries.** Tabs, tooltips, the focus trap, the drawer and the toggle are all
small and well understood, and writing them keeps the bundle and the dependency list as
they are. The only case where I'd suggest a dependency is the focus trap, if the
hand-written one turns out unreliable around the YouTube iframe (Risk R3). That would be
`focus-trap` (no React wrapper), and I'd ask first.

---

## 5. Screen-by-screen plan

Each screen lists what changes, what must not change, and the functions to verify after
restyling. The checklists are also the regression tests in §7.

### 5.1 Login (`LoginView`) and Register (`RegisterView`)

**Layout:** a centered white card (max 440px) on the canvas, with the logo above it. The
card holds the title, a helper line ("התחברו כדי להמשיך מאיפה שהפסקתם" / "חשבון חדש
לוקח פחות מדקה"), the `FormField`s, a primary full-width submit button, and a text link
to the other screen. Optional on ≥ 1024px: a second column with three short benefit
lines (camera measures concentration, automatic pause, comprehension questions) taken
from the current hero text. Errors appear as an `Alert` above the fields.

**Unchanged:** `handleSubmit`, `api.login` → `api.getMe` (and `api.register` → `api.login`
for Register), field state, `type`s, `required`, the `onNavigateTo…` callbacks that keep
`location.state`.

**Verify:**
- [ ] Login with valid credentials lands on the page you came from (`getReturnPath`), otherwise `/library`.
- [ ] Wrong password shows the server's error message; the button turns back from loading.
- [ ] Register with a new email logs in automatically and lands on `/library` (or the return path).
- [ ] Register with an existing email or a short password (< 8) shows the error.
- [ ] Links between login and register keep the return path.
- [ ] Opening `/login` while logged in redirects away.
- [ ] Keyboard only: Tab order is fields → submit → link; Enter submits.

### 5.2 App shell, sidebar, profile modal (`App.tsx`, `Navbar` → `Sidebar`, `ProfileModal`)

**Layout:** §3.1 / §3.3. The profile modal becomes a `Modal` with three sections as
cards: "שם מוצג", "שינוי סיסמה", and "מחיקת חשבון" (a danger-tinted card at the bottom).

**Unchanged:** the four routes and the `end` prop on Library, `handleLogout` (server
logout, then token removal, then `/login`), the `auth:unauthorized` listener, the
profile handlers (`api.updateMe`, `api.changePassword`, `api.deleteAccount` → logout),
the inline delete confirmation, and the `alert()` on delete failure.

**Verify:**
- [ ] Each sidebar item opens its route; the active item is marked (also on `/classes/:id` and `/history/:id`).
- [ ] Collapse/expand works, survives a reload (localStorage), and falls back silently when storage is blocked (private window).
- [ ] Collapsed: every item has a tooltip on hover and on keyboard focus, and the screen reader reads its name.
- [ ] Mobile width: the "תפריט" drawer opens, traps focus, closes on Esc, on backdrop click and on navigation.
- [ ] The user name opens the profile modal; changing the name updates it in the sidebar right away.
- [ ] Change password: success message; wrong current password shows the error.
- [ ] Delete account: needs the confirmation step, then logs out.
- [ ] Logout returns to `/login`; Back doesn't reopen protected pages.
- [ ] The skip link jumps to the main content.
- [ ] An expired token (401 on any call) returns to login.

### 5.3 Library (`LibraryView`, `AddVideoModal`, `VideoCard`)

**Layout:** `PageHeader` "ספריית הסרטונים" with a helper line ("בחרו סרטון והתחילו
לצפות. המצלמה מודדת ריכוז ועוצרת לשאלת הבנה כשצריך") and the primary action "הוסף
סרטון יוטיוב". Today's big gradient hero becomes this header; its text is kept, shorter.
Below: a toolbar card with `SearchInput` + "חפש" (secondary) and `FilterChips` for the
categories. Then a responsive grid of `VideoCard`s (1 / 2 / 3 / 4 columns at 0 / 640 /
1024 / 1440px). The add-video modal becomes a `Modal` with a `FormField` and the
success / already-exists / error states as `Alert`s.

**Unchanged:** `fetchVideos` and `submittedFilterRef`, the category effect, the search
submit (search runs on submit, not while typing), `useAutoRefresh` (disabled while the
modal is open) with `keepIfSame`, the `handleVideoAdded/Updated/Deleted` updaters, the
`AddVideoModal` submit and its auto-close timer, `VideoCard`'s processing poll, its retry
and cooldown countdown, the flawed-video delete with confirmation, and re-upload.

**Verify:**
- [ ] The list loads; the spinner shows only on the first load and on submitted searches.
- [ ] Search runs only on "חפש"/Enter; typing alone doesn't filter.
- [ ] Each category chip filters, and "הכל" clears the filter; the active chip is marked by more than color.
- [ ] Empty result shows the empty state with "הוסף סרטון חדש כעת".
- [ ] Add video: a valid URL adds it to the top; an existing video moves to the top without a duplicate; an invalid URL shows the error; the modal closes on its own after success.
- [ ] A new video shows "מעבד שאלות..." and turns "מוכן עם שאלות" or "פגום" without a reload.
- [ ] Flawed video: the failure reason shows; "נסה שוב ליצור שאלות" works, and the cooldown countdown counts down.
- [ ] "צפה ולמד", the title and the thumbnail all open Watch for that video.
- [ ] A video uploaded by another user appears within the refresh interval, without flicker or scroll jump.
- [ ] Switching tabs and returning triggers a refresh.

### 5.4 My Videos (`MyVideosView`)

**Layout:** the same as the Library, without filters. `PageHeader` "הסרטונים שלי"
("סרטונים שהוספתם לחשבון שלכם. מכאן אפשר גם להסיר סרטון מהרשימה") with the primary
action "הוסף סרטון חדש". `VideoCard` with `showDelete`.

**Unchanged:** `fetchMyVideos`, `refreshMyVideosQuietly` after a permanent flawed-video
delete, `useAutoRefresh` with scope `mine`, the delete/remove handlers.

**Verify:**
- [ ] Only my videos are listed; the empty state has "הוסף סרטון ראשון".
- [ ] "הסר מהסרטונים שלי" asks for confirmation and removes the card.
- [ ] "מחק סרטון פגום" (only on my flawed videos) asks for confirmation, then the card disappears or becomes "unavailable".
- [ ] An unavailable (deleted) video shows the explanation; "העלה מחדש" turns it into "processing".
- [ ] Retry on a flawed video and the cooldown, as in the Library.
- [ ] Auto-refresh off while the add modal is open, on after closing.

### 5.5 Classes (`ClassesView` and `components/classes/*`)

**Layout:** `PageHeader` "כיתות וקבוצות לימוד" ("קבוצה אישית לארגון סרטונים, או כיתת
מורה למעקב אחר הריכוז של התלמידים") with "הצטרף עם קוד כיתה" (secondary) and "פתח
כיתה חדשה" (primary). Then a `ListDetailLayout`:

- **List (start column):** "הכיתות שלי (n)", with each class as a `SelectableListItem`:
  name, category, member count, the class-type badge and the membership/request badges
  (§2.2). Selecting navigates to `/classes/:id` as today.
- **Details:** `ClassHeader` becomes a card (name, type badge, category, owner, join
  code with a "העתק" text button and a copied state). Below it come the underlined
  `Tabs` (סרטונים / תלמידים or משתתפים / נתוני צפייה), the helper line, and the
  `TabPanel`.
- **Join prompt** (invited/pending): a card in place of the tabs, unchanged in content.
- **Create / Join modals:** `Modal` + `FormField`s; the class type becomes two large
  selectable cards (radio semantics) with one sentence each; the privacy notice stays a
  tinted info box with its required checkbox.

**Videos tab:** the add-video search as a `SearchInput` with its dropdown list (a
listbox look; keyboard Esc closes, as today). Then the grid of class `VideoCard`s.
Faded cards ("סרטון שנמחק" / "הוסר מהכיתה") get the neutral badge **and** the opacity,
so it's not just the fade. Teacher actions are text buttons in the footer ("נתוני
צפייה", "שחזר לכיתה", "מחק לצמיתות מהכיתה"), and the soft-remove gets text too
("הסר מהכיתה", an outlined button instead of today's icon-only trash in the corner). The
permanent delete uses `ConfirmDialog` (danger), with the existing text and "לא ניתן
לבטל פעולה זו".

**Students tab:** order unchanged (requests → add form → members → pending invites).
Requests as cards with "אישור" (primary) and "דחייה" (secondary). The add form uses a
`FormField` around the textarea. Members: the existing `StudentCard` grid (teacher
class) or list (student group), restyled. The remove button stays always visible, with
text.

**Viewing Data tab:** the `SegmentedControl` (two options with descriptions), the
overview `StatTile`s, the student/video grids with search and sort, and the details with
`DrillDownHeader`. Per-video rows show `ScoreValue` (number + level word) instead of
color only. The chart toggle and `SessionChart` stay as they are, restyled.

**Unchanged:** everything in `ClassesView` state and effects: `fetchClasses`,
`loadClassDetails`, the URL-driven selection effect, `refreshClassesSilently`
(`useAutoRefresh` off while the create/join modals are open, skipped while
`isUpdatingClass`), `actionVersionRef`, `runClassAction` and every handler, the
`notice` state with its anchors and auto-clear, `analyticsView` and `openAnalytics`, the
available-videos and unavailable-items effects, the component `key`s (they control
what resets on a class change). Permissions stay as the server sends them (`membership`,
`role`).

**Verify (students):**
- [ ] The class list shows owned, member, invited and pending classes with the right badges.
- [ ] Join with a code: wrong code shows the error inside the modal; the privacy checkbox is required; a teacher class with an uninvited student shows "ממתין לאישור".
- [ ] Invited class: the join prompt with the privacy checkbox joins the class.
- [ ] Student group: create, add a video, remove a video (one step), members list.
- [ ] As a student of a teacher class: the videos are watchable; deleted ones show as unavailable; soft-removed ones are not listed; there's no "נתוני צפייה" tab.
- [ ] Opening `/classes/:id` directly selects that class; `/classes` selects the first.

**Verify (teachers):**
- [ ] Create a teacher class with student emails; the join code copies, and the "הועתק" state appears.
- [ ] The requests badge on the tab and in the list matches the number of requests; approve and decline work, and the message appears next to the members section and fades.
- [ ] Add students by email; cancel an invite; remove a member (inline confirmation).
- [ ] Videos: add from the search; "הסר מהכיתה" fades the card with "הוסר מהכיתה"; "שחזר לכיתה" restores it; "מחק לצמיתות מהכיתה" asks first, then removes it; a deleted video shows "סרטון שנמחק" and its data.
- [ ] "נתוני צפייה" on a video card opens Viewing Data > By video > that video.
- [ ] A student card in the Students tab opens Viewing Data > By student > that student.
- [ ] Viewing Data: the overview by default; the switcher shows the grids; search and sort; details with "חזרה"; pressing the active option returns to the overview; the "no data" texts.
- [ ] A 5-second auto-refresh does not reset the open tab, the open detail, the switcher, the typed emails or the add-video search.
- [ ] Action messages appear next to their control and fade by themselves, and don't carry over to another tab or class.
- [ ] Keyboard: tabs with arrows (RTL direction), Home/End; class list items reachable by Tab.

### 5.6 History (`HistoryView`)

**Layout:** `PageHeader` "היסטוריית למידה וריכוז" ("כל סשן צפייה נשמר כאן עם גרף
הריכוז והשאלות שנשאלו"). `ListDetailLayout`: the sessions as `SelectableListItem`s
(title, date, `ScoreValue` sm). The details as cards: a summary card (title, date,
`StatTile`s for the average score and readings count), a chart card (`SessionChart`), and
a pause-events card (each event: time chip, question, and an outcome `Badge` with an
icon and a word: "נענה נכון" / "תשובה שגויה" / "נבחרה חזרה לאחור" / "המשך צפייה").

**Unchanged:** `fetchSessions`, the redirect from `/history` to the first session, the
`requestedSessionId` → `loadSessionDetails` effect, the chart props and the pause-event
mapping (including the latest commit "chnge history review and end of session").

**Verify:**
- [ ] `/history` opens the newest session; `/history/:id` opens that one; selecting a session changes the URL.
- [ ] The details show the average, the readings count, the chart with the threshold line and pause markers, and every pause event with the right outcome.
- [ ] A session without pauses shows the "כל הכבוד" text; no sessions shows the empty state.
- [ ] After ending a Watch session you land on its history page.
- [ ] Keyboard: the session list is reachable by Tab, and Enter opens a session.

### 5.7 Session chart (`SessionChart`, used by History and Viewing Data)

**Changes:** light colors from tokens (line `primary`, area a `primary-tint` gradient,
grid `border`, threshold line `danger` dashed **with its label text**, pause markers
colored by outcome **and** shaped differently: a circle for a correct answer, a diamond
for other events). The SVG gets `dir="ltr"`, `role="img"` and an `aria-label` summary
("גרף ריכוז: ממוצע 0.72, 3 עצירות"). The threshold value comes from
`CONCENTRATION_THRESHOLD` in the legend, the line and the default prop. Axis labels are at
least 12px.

**Unchanged:** the props, the coordinate math, the empty state.

**Verify:**
- [ ] History chart and analytics chart render the same data as before (compare a known session).
- [ ] The threshold line sits at 0.6; pause markers sit at the right times.
- [ ] The empty readings text shows when there's no data.

### 5.8 Watch (`WatchView`, `QuestionModal`), last

**Layout:**
- `PageHeader` with back ("חזרה לספרייה"), the video title, and a session status
  `Badge` ("סשן פעיל", accent with dark text, or "הסשן לא התחיל"). The primary action is
  "התחל סשן" (primary) or "סיים סשן" (danger).
- Main column: the player in a `radius-xl` dark frame (dark on purpose: video looks
  better on black, and it's the one dark area of the app). Under it, the flawed-video
  `Alert` (warning).
- Side column (start side): a "מדד קשב חי" card with the face-status `Badge` (icon +
  text), `ScoreValue` xl (number + level word), `ScoreBar` with the threshold tick, and
  the warmup progress as `Alert` info with the percentage. Then the "מצלמת מעקב" card
  with the preview, the "המצלמה כבויה" placeholder, the no-face overlay, the enable
  button, the privacy note and the camera error `Alert`.
- **Question modal:** a light `Modal` (`lg`), **not dismissible** (no `onClose`): the
  header shows the segment title and the "n/total" chip; then the question text, the 4
  options as large buttons with a number badge. After answering, the correct and wrong
  options are marked with an icon **and** a word ("התשובה הנכונה" / "התשובה שלך"), not
  only green/red. Then the feedback `Alert` and the "חזור לתחילת הקטע" / "המשך" actions.
  The generic fallback modal gets the same treatment.

**Must not change (enforced in review):**
- `<div id="youtube-player">` keeps its id, stays mounted from the first render, and has
  no React children. The YouTube API replaces it with an iframe. It must not be
  conditionally rendered, keyed, or moved between parents across renders.
- `<video ref={videoRef} playsInline muted>` stays mounted at all times, hidden with a
  class (`hidden`/`block`) as today and never unmounted, because `handleEnableCamera`
  needs `videoRef.current` in the same click that starts the session. The mirror
  `-scale-x-100` stays on the video element (a CSS transform on the element itself is
  fine).
- Every handler, ref, effect and its dependencies, and the `onYouTubeIframeAPIReady`
  hook stay untouched. Also the `onStateChange` ENDED → end session, the pause
  condition, the cooldown, the `QuestionModal` props and its 1.8s auto-continue timer,
  the `answeredQuestionIds` logic, and `onSessionEnded` → `/history/:id`.
- The question modal stays rendered by `WatchView` exactly when `isPausedByTracker` is
  true; its internal state (`selectedIndex`, `isSubmitted`) and the reset calls stay.
- No new overlay above the player that could catch clicks meant for the YouTube controls.

**Verify:**
- [ ] The player loads and plays; "התחל סשן" starts a session, plays the video and turns the camera on automatically (permission prompt the first time).
- [ ] If camera permission is denied, the error shows and "הפעל מצלמה למדידת ריכוז" retries.
- [ ] Warmup shows the percentage, then a score appears after about 10 seconds.
- [ ] The score, level word and bar update live; the face badge switches between "פנים מזוהות" and "לא זוהו פנים", and the overlay appears.
- [ ] Looking away for a while pauses the video and opens a question (2 low readings in a row, then a 60s cooldown before the next one).
- [ ] Correct answer: green feedback, then playback continues after about 1.8s. Wrong answer: the explanation, then "חזור לתחילת הקטע" seeks to the segment start, and "המשך" just continues.
- [ ] Question numbering "n/total" advances during the session.
- [ ] A flawed video: the warning shows; a drop opens the generic modal; "חזור לקטע" goes back 30 seconds.
- [ ] "סיים סשן" stops the camera, ends the session and opens its history page; the video ending on its own does the same.
- [ ] "חזרה לספרייה" works before and during a session (same behavior as today).
- [ ] Readings and pause events are saved (check the history page of that session).
- [ ] Keyboard: answers reachable by Tab, focus moves into the modal when it opens, and returns afterwards.
- [ ] Camera indicator light turns off after leaving the page.

### 5.9 Loading screen and fallbacks (`App.tsx`)

**Changes:** light background, the eye animation in `primary`, `index.html` body classes
and `theme-color` → light. The "טוען סרטון..." and "לא צוין סרטון לצפייה" states in
`WatchRoute` use `LoadingState` / `Alert` + a primary button.

**Verify:**
- [ ] A hard reload shows the light loading screen, then the right page.
- [ ] `/watch/<unknown id>` shows the error and "חזרה לספרייה".
- [ ] An unknown route redirects to `/library` (logged in) or `/login`.

---

## 6. Implementation order

Each step is one commit on `feature/redesign` (or a short branch merged into it), passes
`tsc --noEmit` and `docker compose up -d --build client`, and is checked against its
screen's list in §5. Server code is never touched, so only the client container needs
rebuilding.

During the migration, screens that are not done yet are still dark while the new shell is
light. To avoid a half-dark site on `main`, **merge `feature/redesign` to `main` only
when step 12 is done** (see Q12 for the alternative).

| # | Step | Files | Risk |
|---|---|---|---|
| 1 | **Tokens and base styles**: `@theme` tokens, font into the theme with only the weights in use, global `:focus-visible`, opacity-only `animate-fade-in`, `scrollbar-thin`, reduced-motion rules, `theme/score.ts` (not yet used). | `index.css`, `theme/score.ts` | Low: adds classes, nothing uses them yet |
| 2 | **UI primitives** from §4, unused yet, with one internal preview route **only in dev** (`import.meta.env.DEV`) to look at them, or no route at all. | `components/ui/*` | Low |
| 3 | **App shell and sidebar** (desktop rail, mobile drawer, localStorage, skip link). `Navbar.tsx` is removed. Body/`index.html` go light; the content screens are still dark inside cards for now. | `App.tsx` (JSX only), `components/ui/AppShell`, `Sidebar*`, `index.html` | Medium: every page sits inside it |
| 4 | **Pilot: History** + `SessionChart`. Exercises page header, list + details, `SelectableListItem`, badges, stat tiles, chart tokens, empty and loading states. Read-only screen, so it's low risk. Review the look here before continuing. | `HistoryView`, `SessionChart` | Low |
| 5 | **VideoCard + Library + AddVideoModal** (VideoCard is shared, so check the Library, My Videos and class videos together). | `VideoCard`, `LibraryView`, `AddVideoModal` | Medium |
| 6 | **My Videos**. | `MyVideosView` | Low |
| 7 | **Login and Register**. | `LoginView`, `RegisterView` | Low |
| 8 | **Profile modal** (first real use of `Modal`). | `ProfileModal` | Low |
| 9a | **Classes: page, list + details, header, create/join modals, join prompt**. | `ClassesView` (JSX only), `ClassHeader`, `ClassJoinPrompt` | Medium |
| 9b | **Classes: tabs** (`ClassTabs` → `Tabs`), `ActionNotice` → `Alert`. | `ClassTabs`, `ActionNotice` | Low |
| 9c | **Classes: Videos tab and Students tab**, `StudentCard`. | `ClassVideosTab`, `ClassStudentsTab`, `StudentCard` | Medium |
| 9d | **Classes: Viewing Data tab**. | `ClassStatsTab` | Medium |
| 10 | **Watch screen** (layout, live score, camera card). Logic reviewed line by line against §5.8. | `WatchView` (JSX only) | **High** |
| 11 | **Question modal**. | `QuestionModal` | **High** |
| 12 | **Cleanup and audit**: remove leftover dark classes (`grep -E "slate-9|indigo-"` should find nothing), loading screen, full keyboard pass, axe/Lighthouse pass, 320px and 200% zoom pass, update this document with any deviations. | all | Low |

Rule for steps 3–11: a diff that changes anything other than JSX structure, classes,
ARIA/semantic attributes, or imports of UI components is sent back. Handlers, effects,
state and API calls are copied as-is. Where a click target changes element (a `<div
onClick>` becoming a `<button>`), the same handler is attached, and the item is checked
for nested buttons.

---

## 7. Regression test plan

There's no client test runner in the project today. Adding one (Vitest, Playwright)
would be a new dependency, so it's not part of this plan (see Q13). Testing is manual,
with the two-user setup used for the earlier class features: user **A** (teacher) and
user **B** (student), two browsers or one normal + one private window.

**Run after every step:** `npx tsc --noEmit`, `docker compose up -d --build client`, the
checklist of the changed screen(s) in §5, and the smoke test below.

**Smoke test (5 minutes):** log in → Library loads → open a video → start a session
(camera on) → end it → the history page of that session opens → Classes loads → log out.

**Full pass (before merging to main):**

| # | Flow | Users | Steps | Expected |
|---|---|---|---|---|
| R1 | Register and first login | new | Register, log out, log in | Lands on the Library both times; the name appears in the sidebar |
| R2 | Auth guard | A | Open `/history` logged out; log in | Returns to `/history` after login |
| R3 | Expired session | A | Delete the token in storage, click any page | Back to login |
| R4 | Library search and filters | A | Search a word, then pick a category, then "הכל" | Results match; the active chip is marked |
| R5 | Add video | A | Add a new URL, the same URL again, an invalid URL | Processing → ready/flawed without reload; no duplicate; error shown |
| R6 | Flawed video | A | Retry; wait for the cooldown; delete the flawed video from My Videos | Cooldown counts down; confirmation; card goes away or shows unavailable |
| R7 | Re-upload | A | On an unavailable video, "העלה מחדש" | Becomes "processing", then ready |
| R8 | Remove from My Videos | A | Remove a video, confirm | Card gone; still in the Library |
| R9 | Cross-user refresh | A + B | B adds a video | A sees it in the Library within ~5s, no flicker |
| R10 | Watch session | B | Full §5.8 list | All pass |
| R11 | History | B | Open the session from R10 | Chart, pauses and answers match what happened |
| R12 | Student group | A | Create a group, add/remove a video, invite B by code | Works as before |
| R13 | Teacher class join flow | A + B | A creates a teacher class without B's email; B joins by code; A approves | B pending, then member; the badge counts update on A's side |
| R14 | Invited student | A + B | A adds B's email; B opens the class | Join prompt with privacy; joins directly |
| R15 | Teacher videos | A + B | A adds a video; soft-removes it; restores it; soft-removes and deletes for good | B sees it, not, again, not; A sees faded with labels; data stays until the permanent delete |
| R16 | Teacher analytics | A + B | B watches a class video; A opens Viewing Data, both drill-downs and both shortcuts | Data matches; back buttons; "no data" texts |
| R17 | Auto-refresh keeps state | A | Open a student detail, type in the email box, wait 15s | Nothing resets |
| R18 | Action messages | A | Do any class action, switch tabs, wait | The message appears next to the control, fades, doesn't carry over |
| R19 | Profile | A | Change name, change password (wrong and right), log out and in with the new password | Works; the name updates in the sidebar |
| R20 | Delete account | throwaway | Delete with confirmation | Logged out; login fails |
| R21 | Sidebar | A | Collapse, reload, expand; mobile width drawer | State remembered; drawer accessible |
| R22 | Keyboard only | A | Do R4, R5, R13 (approve), R16 and a Watch question with keyboard only | Everything reachable; focus always visible; tabs work with arrows |
| R23 | Screen reader spot check (NVDA + Chrome) | A | Sidebar collapsed, tabs, a badge, the score meter, the question modal | Names and states are read in Hebrew |
| R24 | Zoom and small screens | A | 200% zoom at 1280px; 320px width | No horizontal page scroll; nothing cut off |
| R25 | Reduced motion | A | OS setting on | No animations; spinners don't spin, or are replaced by text |
| R26 | Contrast | — | axe DevTools / Lighthouse on every screen | 0 contrast failures |

---

## 8. Risks and open questions

### Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | **`transform` on a page wrapper breaks the fixed modals.** `AddVideoModal`, the class modals and the question modal are `position: fixed` *inside* the page component. A `transform` (or `filter`) on any ancestor makes "fixed" relative to that ancestor. A fade-in that uses `translateY` on the page wrapper would put the modals inside the page instead of over the screen. | `animate-fade-in` is opacity-only; no `transform`/`filter`/`contain` on the shell or page wrappers (written into §3.1 and checked in review). |
| R2 | **The Watch screen loses the player or the camera** if a re-structure unmounts or re-keys `#youtube-player` or the `<video>` element. | §5.8 "must not change" list; Watch is redesigned last, in two separate commits, each checked with the full §5.8 list. |
| R3 | **A focus trap fights the YouTube iframe.** Focus can disappear into the iframe. | The question modal traps focus only inside itself, and the iframe is outside it. If the hand-written trap misbehaves, consider `focus-trap` (ask first). |
| R4 | **`VideoCard` is shared** by three screens with different props (`showDelete`, `disableCardClick`, `extraActions`). | Step 5 checks the Library, My Videos and class videos together. |
| R5 | **Auto-refresh and new components.** A component that keys on data, or keeps internal state derived from props, can reset or flicker every 5s. | No `key` derived from data that refreshes; new primitives are stateless (except `Tabs` focus and `Tooltip` visibility). R17 tests it. |
| R6 | **A half-migrated look** (light shell, dark screens) between steps 3 and 12. | Merge to main only at the end (Q12). |
| R7 | **Changing clickable `<div>`s to `<button>`s** changes nesting rules (a button can't contain another button) and the default styles. | Checked per item; the click handler stays the same. |
| R8 | **Hebrew labels in the collapsed rail and tooltips on touch.** Touch has no hover. | On touch, the collapsed rail is not used: below 768px it's the drawer, which is always expanded. |
| R9 | **The orange `accent` passes 3:1 only exactly** (3.00) as an indicator. | It's never the only signal (always with text, a number or an icon). Darker `accent-strong` when it needs to stand alone. |
| R10 | **Merge conflicts with ongoing work** (History and Watch just changed in `23226bd`). | Small commits; rebase on main before each screen step; Watch last. |

### Open questions for you

1. **Page background:** pure white everywhere (your decision 4), or the near-white
   canvas `#F6F8FB` behind white cards? With pure white, cards need a stronger border
   to stand out. I recommend the canvas, and every number above already accounts for it.
2. **Orange buttons:** should any button be orange? If yes: dark text on `#E8751A`
   (5.94) or white text on the slightly darker `#B85A0F` (4.66)? My suggestion: no
   orange buttons. Orange marks "attention" (badges, chips), and blue stays the only
   action color.
3. **The "high concentration" band:** Watch colors scores green from `0.7`, teacher
   analytics from `0.75`. Which one should both use? (The visual change is small, but it
   is a different number on screen.)
4. **Shared threshold constant:** use `CONCENTRATION_THRESHOLD` only in presentation
   code (my default), or also replace the `0.6` literal in the `WatchView` pause
   condition? The value is the same, so behavior doesn't change, but it's Watch logic.
5. **Mobile navigation:** a drawer from the right (my proposal) or a bottom tab bar? The
   drawer keeps one navigation component; a bottom bar is faster with one hand but takes
   space from the player.
6. **Sidebar default** on the first visit: expanded on wide screens (≥ 1280px) and
   collapsed below, or always one of them?
7. **Native `alert()`** in four error paths: keep them (no behavior change), or replace
   them with inline `Alert`s in a later, separate change?
8. **Reference image:** it didn't arrive with the request. Is there anything specific
   in it (sidebar logo position, card density, header style) I should match?
9. **Brand mark:** keep the `Brain` icon + "FocusTube" in the sidebar, or use the eye
   from the favicon and the loading screen for consistency?
10. **Font:** keep Rubik (no change, already Hebrew-friendly), or try Heebo/Assistant?
11. **Dark mode later?** The tokens make it possible, but it's out of scope for now
    (decision 1). Confirm that it's fine to leave the player frame dark on purpose.
12. **Merge strategy:** one merge of `feature/redesign` at the end (my recommendation),
    or one PR per step to main, accepting a mixed look for a while?
13. **Automated UI tests:** worth adding Playwright later for R1–R21 (a new dev
    dependency), or keep the manual plan?
