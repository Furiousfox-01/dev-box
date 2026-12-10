---
name: devbox
description: A private, offline developer toolbox in quiet graphite with one iris accent.
colors:
  canvas: "#0e1013"
  sidebar: "#0a0b0d"
  surface: "#16191e"
  control: "#1d2127"
  hover: "#242931"
  hairline: "#252a31"
  hairline-strong: "#343a44"
  ink: "#e8ebf0"
  ink-soft: "#c3c9d3"
  ink-dim: "#8b94a3"
  iris: "#8b95ff"
  on-iris: "#0b0d1f"
  iris-soft: "#8b95ff1f"
  iris-ring: "#8b95ff59"
  violet: "#c792ea"
  info-blue: "#6cb6ff"
  ok-green: "#4ade80"
  warn-amber: "#fbbf24"
  error-rose: "#fb7185"
  syntax-teal: "#5eead4"
  syntax-orange: "#fb923c"
typography:
  title:
    fontFamily: "Inter Variable, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 650
    lineHeight: 1.45
    letterSpacing: "-0.2px"
  body:
    fontFamily: "Inter Variable, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "'cv11', 'ss01', 'tnum'"
  control:
    fontFamily: "Inter Variable, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "12.5px"
    fontWeight: 500
    lineHeight: 1.45
  label:
    fontFamily: "Inter Variable, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.45
    letterSpacing: "0"
  code:
    fontFamily: "JetBrains Mono Variable, ui-monospace, SF Mono, Menlo, Consolas, monospace"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.6
    fontFeature: "'calt' 0"
  meta:
    fontFamily: "Inter Variable, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "11.5px"
    fontWeight: 400
    lineHeight: 1.45
rounded:
  sm: "6px"
  tile: "7px"
  md: "8px"
  toast: "10px"
  dialog: "12px"
  pill: "999px"
spacing:
  xxs: "2px"
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  xxl: "20px"
components:
  button:
    backgroundColor: "{colors.control}"
    textColor: "{colors.ink-soft}"
    typography: "{typography.control}"
    rounded: "{rounded.sm}"
    padding: "0 11px"
    height: "30px"
  button-hover:
    backgroundColor: "{colors.hover}"
    textColor: "{colors.ink}"
  button-primary:
    backgroundColor: "{colors.iris}"
    textColor: "{colors.on-iris}"
    rounded: "{rounded.sm}"
    padding: "0 11px"
    height: "30px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.sm}"
  button-small:
    height: "24px"
    padding: "0 8px"
  input:
    backgroundColor: "{colors.control}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "30px"
  segmented:
    backgroundColor: "{colors.control}"
    rounded: "{rounded.sm}"
    padding: "2px"
  segmented-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    height: "26px"
  chip:
    backgroundColor: "{colors.iris-soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 10px"
    height: "26px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
  nav-item:
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "32px"
  nav-item-active:
    backgroundColor: "{colors.iris-soft}"
    textColor: "{colors.ink}"
  tool-tile:
    backgroundColor: "{colors.iris-soft}"
    textColor: "{colors.iris}"
    rounded: "{rounded.tile}"
    size: "28px"
---

# Design System: devbox

## Overview

**Creative North Star: "Graphite"**

devbox is a private workbench the owner opens mid-debug, so the system is a quiet, dense graphite surface that lets pasted logs, payloads and tokens carry all the colour. Graphite replaced the earlier "Flight Strip Bay" world at the owner's request, with full freedom to change everything including the theme; nothing from the strip, holder or bay vocabulary carries forward.

The surface is a stack of near-neutral cool greys (canvas, sidebar, surface, control) separated by hairlines rather than shadows. A single iris accent marks where you are and what will act: the active tool, the primary button, focus, the current sort, the selected cell. Status colours (green, amber, rose, info blue, violet) appear only where they carry meaning: log levels, claim validity, copy confirmations, syntax.

Dark is the default; a full light theme mirrors every token under `[data-theme=light]`. The theme is chosen before first paint from the saved choice, else the OS preference, and toggled from the tool header. Text sits at 13px Inter with tabular numerals; anything the user pasted or the tool produced is set in JetBrains Mono.

**Key Characteristics:**
- Tonal greys plus hairlines; shadows only on things that float or are opened.
- One iris accent for place, action and focus.
- Status colour as tinted fills with a dot or badge, never as solid blocks.
- Inter for the chrome, JetBrains Mono for data.
- Dense: 30px controls, 32px rows, 48px toolbar, 52px header.
- Every tool has two themes and a phone layout at 720px.

## Colors

Cool, low-chroma graphite neutrals with one blue-violet accent and a small set of status hues tuned to stay legible on both themes.

### Primary
- **Iris** (`iris`): the only accent. Primary buttons, active nav icon, tool icon tile, focus outline and input focus border, pane focus underline, sort indicator, selected cell outline, column resize grip, drop-target outline. In light it deepens to #4c56d6.
- **Iris Wash** (`iris-soft`, 12% iris): background of the active nav item, the tool icon tile, the selected palette row, and column chips.
- **Iris Ring** (`iris-ring`, 35% iris): the 3px focus halo around inputs and selects, and text selection.
- **On Iris** (`on-iris`): text on solid iris (white in light).

### Secondary
- **Violet** (`violet`): JSON keys, JWT claim tags, and the debug log level.

### Tertiary
- **Status set**: Ok Green (`ok-green`) for valid, copied and the autosave dot; Warn Amber (`warn-amber`) for warnings, dropped-save notices and find-in-tree matches (an 8% wash per match, 18% on the current one, 45% `mark` behind the matched text); Error Rose (`error-rose`) for errors, expired claims and hot fields; Info Blue (`info-blue`) for the info log level. Syntax Teal and Syntax Orange colour JSON booleans and numbers.

### Neutral
- **Canvas** (`canvas`): the main content background.
- **Sidebar** (`sidebar`): the navigation column, one step darker than canvas.
- **Surface** (`surface`): cards, result rows, the open log entry, dialogs, toast, active segment.
- **Control** (`control`): resting fill for buttons, inputs, selects, segmented tracks.
- **Hover** (`hover`): hover fill for buttons, nav items, rows.
- **Hairline / Hairline Strong** (`hairline`, `hairline-strong`): dividers and card borders; the stronger one for floating things and input hover.
- **Ink / Ink Soft / Ink Dim** (`ink`, `ink-soft`, `ink-dim`): primary text, control and nav text, secondary text. Ink Dim holds at least 4.5:1 on canvas, surface and control.

### Named Rules
**The One Iris Rule.** Iris marks place, action and focus only. It never decorates, never fills a large area, and never stands in for a status.

**The Tint, Not Block Rule.** Status colour is applied as a 6-14% `color-mix` wash with the full colour on a dot, badge text or border. A solid status-coloured block does not exist in this system.

**The Two Themes Rule.** Every colour is a variable defined for both `:root` (dark) and `[data-theme=light]`. A literal hex in chrome is a bug. The exceptions are the palette scrim and the stages that preview rendered output (QR, spreadsheet, HTML, diagram), which keep the paper of the thing they preview.

## Typography

**Display Font:** none; the system has no display tier.
**Body Font:** Inter Variable (with system-ui, -apple-system, Segoe UI, Roboto), embedded via @font-face so the offline single file needs no network.
**Label/Mono Font:** JetBrains Mono Variable (with ui-monospace, SF Mono, Menlo, Consolas), also embedded.

**Character:** Inter with `cv11` and `ss01` gives a crisp, neutral chrome; tabular numerals everywhere keep counts and timestamps aligned. JetBrains Mono with ligatures off (`calt` 0) sets every byte of user data exactly as typed.

### Hierarchy
- **Title** (650, 15px, -0.2px): the tool name in the header and the brand wordmark. The largest chrome text; the ⌘K query input also sits at 15px.
- **Body** (400, 13px, 1.45): base text.
- **Control** (500, 12.5px): buttons, selects, nav items, header description, toast.
- **Label** (600, 12px, sentence case): pane labels, card heads, JWT section labels, column headers.
- **Code** (400 mono, 12.5px, 1.6 in editors, 1.55 in cards): textareas, outputs, log lines, field values. Time values step up to 14.5px.
- **Meta** (400, 11.5px): footer, sidebar foot, palette key hints, log field names.

### Named Rules
**The Sentence Case Rule.** Labels are sentence case at 12px/600 with no tracking. The only uppercase text is the log level badge (10.5px/700, 0.3px), which is data, not a heading.

**The Data Is Mono Rule.** Anything pasted or produced is JetBrains Mono; anything that is chrome is Inter.

## Layout

A fixed app shell: a 232px sidebar (collapsible to a 60px icon rail), then a content column of header (52px), tool body, and footer (28px). Each tool owns its body: a 48px toolbar (8px 16px padding, 6px gaps, wraps) over either a split of panes divided by vertical hairlines, a scrolling list of cards (12px padding, 8px gaps), or a table.

Spacing runs on a tight 2/4/6/8/12/16/20px scale. Control height is 30px, list and nav rows 32-34px, pane labels 36px. Tools stay mounted once opened and are shown or hidden, never remounted.

Full view: any pane maximises to a fixed full-screen layer from a button injected into its label, and ⌘\ hides the sidebar, header and footer for the whole tool. Esc exits either.

At 720px and below the shell stacks: the sidebar becomes a top bar whose search button names the current tool and opens the picker, header and footer hide, split panes stack at 45vh each, and controls grow to 36px (segments to 32px, the picker button to 40px) for touch.

## Elevation & Depth

Flat by default. Depth comes from the tonal step between sidebar, canvas, surface and control, plus 1px hairlines. One shadow token exists, and it is reserved for things that float above the work or are opened from it.

### Shadow Vocabulary
- **Float** (`--shadow`; dark: `0 1px 0 #ffffff08 inset, 0 8px 24px #00000059`; light: `0 1px 2px #0000000d, 0 8px 24px #0000001a`): the ⌘K dialog, the toast, the opened log entry, the floating cell card, the exit-full-view button.
- **Segment lift** (`0 1px 2px #0000004d, 0 0 0 1px var(--border)`): the active segment only.
- **Focus halo** (`0 0 0 3px var(--ring)`): inputs and selects on focus.

### Named Rules
**The Opened Things Float Rule.** A surface gets the Float shadow only when it sits above the page or was opened from a row. Resting cards are a border and a fill, nothing more.

## Shapes

Gently rounded and consistent: 6px on controls, 7px on icon tiles, 8px on cards, 10px on the toast, 12px on the dialog, full pills for filter chips. Borders are 1px hairlines; controls rest borderless on a filled background and gain a border only on hover or focus. Status is drawn as 7px dots (filled on, hollow ring off). Icons are lucide, 14-16px at 1.75 stroke in navigation.

## Components

### Buttons
Soft filled, never outlined.
- **Shape:** gently rounded (6px), 30px tall, 12.5px/500, 6px icon gap.
- **Default:** control fill, ink-soft text; hover lifts to the hover fill and full ink; pressed nudges down 0.5px.
- **Primary:** solid iris with on-iris text at 600; hover brightens 8%.
- **Ghost:** transparent until hover. **Small:** 24px tall, 8px padding.
- **Confirm:** after a copy, the button turns green text on a 14% green wash.
- **Disabled:** control fill, dim text, 55% opacity.

### Chips
- **Column chips:** iris wash pill with a 30% iris border, mono 12px; toggled off they go hollow, dim and struck through.
- **Level pills:** pill tinted 12% of the level colour with a 30% border and a leading 7px dot; off turns the dot into a hollow ring.

### Cards / Containers
- **Corner Style:** 8px.
- **Background:** surface on a canvas.
- **Border:** 1px hairline; stronger hairline when opened or floating.
- **Head:** 34px row, 12px/600 dim label, hairline beneath, actions right.
- **Internal Padding:** 10-12px around mono content.

### Inputs / Fields
- **Style:** control fill, borderless, 6px radius, 30px tall, 10px padding; mono for text inputs.
- **Hover:** strong hairline border.
- **Focus:** iris border plus a 3px iris-ring halo.
- **Selects:** share the button shape with a drawn chevron.
- **Editor panes:** borderless, transparent textareas, 14px 16px padding, mono 12.5px/1.6.

### Navigation
- **Sidebar:** sidebar fill, groups Debug / Data / Convert / Code / Security; group names 11px/600 dim; items 32px with a 16px lucide icon in dim, hover fill on hover; the active item takes the iris wash, full ink, and an iris icon.
- **Find button:** a control-filled 32px field with a ⌘K keycap.
- **Rail:** 60px, icons only, group names collapse into hairlines.
- **Phone:** a top bar; the find button shows the current tool and opens the picker.

### Tool Header
A 28px icon tile (iris wash, iris icon, 7px radius), the tool name at Title, a hairline separator, the description in dim, and icon buttons on the right for theme toggle and full view.

### Pane Label
A 36px strip at 12px/600 dim above each pane, hairline beneath. When focus is inside the pane, the text goes full ink and a 1px iris underline appears. The full-view button sits at its right end.

### Segmented Control
Control-filled track with 2px padding; segments 26px, dim; the active one sits on surface with full ink and the segment lift.

### Command Palette (⌘K)
A 600px dialog 14vh from the top over a dark scrim: 12px radius, strong hairline, Float shadow. A 52px search field at 15px, then 40px result rows with a 26px icon tile, name and dim description; the highlighted row takes the iris wash and an iris icon. A meta-sized key hint closes it.

### Toast
Bottom-centred, surface fill, strong hairline, 10px radius, Float shadow, 12.5px text with a small inline action button. Rises 6px in over 0.18s.

### Log Entries
A dense mono list of 34px rows on hairlines with a dim line number, an uppercase level badge (tinted fill, level-coloured text), time, bold action and message. Error and fatal rows carry a 6% rose wash. The opened entry becomes an 8px card with a strong hairline and the Float shadow, holding a responsive field grid (min 220px columns, meta-size dim names over mono values, hot fields in rose).

### Data Table
Mono 12.5px cells, 32px tall, hairline grid, faint zebra (2.5% ink), sticky surface header with 12px/700 sort buttons. The sorted column carries a 2px iris underline; a 7px resize grip shows a 2px iris edge on hover or drag; the selected cell is outlined in iris. The selected cell opens as a floating card with an iris mono key and the Float shadow.

### Key/Value Card
One surface card, rows divided by hairlines: a dim label column and a mono value (Time at 14.5px, clickable to copy, iris on hover, green once copied; JWT claim tags in violet on a 3% ink wash). JWT time claims are separate rounded rows ending in a status: a 7px dot and 600 text in green or rose.

### Transaction Timeline (Logs › txns)
One 8px surface card per transaction id. Head: the id in mono, the id key in dim, an outcome pill (ok green, recovered amber, failed rose; 12% wash, full-colour text), then dim meta: event count, total span, and the gateway path joined by →. Below, a 1px hairline track with a 7px level-coloured dot per event placed by time offset. Steps are 30px mono rows: a dim `+offset`, a level dot, the bold action and message, and the latency bar on the right. The first failure takes a 7% rose wash, a 2px rose left rule and a small rose "first failure" tag.

### Latency Bar
A 4px rounded bar, log-scaled to the largest latency in view, beside the formatted value (`281 ms`, `28.0 s`) in dim mono. Rose from 2 s, amber from 1 s, iris below that. Text only on phone.

### JSON Tree
Mono 12.5px rows, 26px tall (32px on phone), indented 18px per level with hairline indent guides. A 16px chevron rotates 90° when open. Keys in violet, array indices in dim, values in the syntax colours, `null` italic dim. A folded node shows a dim one-line preview (`{a, b, c, …}`); every container carries a small surface-2 count pill (`4 keys`, `2 items`), and a node decoded from a JSON string adds an iris-wash "decoded string" pill. Hover fills the row and reveals 22px icon actions (copy value, copy path, filter to node) at the right; the selected row takes the iris wash with a 2px iris inset left edge, plus a 1px iris inset ring when the tree has keyboard focus. A footer strip shows the selected path in iris mono with copy actions. A find field and a `depth 0 1 2 3 all` segmented control sit in a bar above.

### JSON Diff Tree (Diff Viewer, both sides JSON)
The JSON Tree's rows, folding, find bar and indent guides, with one status per node: a 10px sign column (`+` green, `−` rose, `~` amber), added rows on a 10% green wash, removed rows on a 10% rose wash with struck-through text, changed leaves on a 9% amber wash showing the old value (rose chip, struck) → the new value (green chip). Containers holding changes carry an amber "N changes" pill and open by default; the open control adds a `changes` preset. Changed timestamps add an amber delta pill (`+7 m 0 s`) beside the time chip. Hover actions on a differing node add iris text buttons "← use A" / "use B →" (make the other side match), then copy path, A value, B value. In the text diff, the first row of each changed block shows the same two buttons as small floating surface pills at its right edge (always visible on touch screens). Every revert toasts with undo.

### Time Chip
An 18px pill after any value that reads as a timestamp, with an 11px clock icon and a relative time (`2 hours ago`, `in 1 day`) at 10.5px/500. Past is surface-2 with dim text; future is the iris wash with iris text. The title holds local and UTC time; click opens the Time tool with the value.

### Inline Decode Line
Under a field in an opened log entry: one dim 11.5px line (`JWT · HS256 · sub … · exp in 59 minutes`, or local time · relative) with a link-style iris action ("open in JWT", "open in Time").

## Do's and Don'ts

### Do:
- **Do** define every new chrome colour as a variable in both `:root` and `[data-theme=light]`.
- **Do** keep iris for place, action and focus: active nav, primary button, focus, sort, selection.
- **Do** show status as a 6-14% wash with a dot, badge or border in the full colour.
- **Do** use the Float shadow only for dialogs, toasts, opened entries and floating cards.
- **Do** set user data in JetBrains Mono and chrome in Inter, with tabular numerals.
- **Do** keep labels sentence case at 12px/600.
- **Do** give every tool a 720px layout with 36px touch controls.
- **Do** embed fonts and icons; the single offline file must not fetch anything.

### Don't:
- **Don't** add a second accent or use iris as decoration.
- **Don't** put solid status-coloured blocks or coloured left-edge stripes on rows or cards. The only edge marks are the 2px rule on the first-failure timeline step and on the selected JSON tree row, each paired with a wash.
- **Don't** add uppercase tracked labels or headings; the level badge is the only uppercase text.
- **Don't** shadow resting cards; use a hairline and a fill.
- **Don't** reintroduce Flight Strip Bay vocabulary (strips, holders, bay racks, edge bars).
- **Don't** load fonts or icons from a CDN.
