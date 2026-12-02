# devbox · toolkit (Svelte + Vite + TS)

The browser-based developer toolkit, migrated from a single hand-written HTML
file to a maintainable **Svelte 5 + Vite + TypeScript** project. Same Tokyo
Night theme, same "each tool is an independent module" architecture — now with
components, scoped styles, typed shared logic, and a build step that can still
emit **one self-contained offline HTML file**.

## Quick start

```bash
npm install
npm run dev          # dev server with hot reload  → http://localhost:5173
npm run build        # normal production build      → dist/
npm run single       # ONE self-contained file      → dist-single/index.html
npm run check        # type-check (svelte-check)
npm test             # fast node checks for the pure lib code (no browser)
npm run e2e          # browser tests against the built single file (see Testing)

npm run serve        # the whole app on the LAN (phone/tablet) → prints a QR code to scan
npm run serve:bg     # same, detached; npm run serve:stop to stop it
npm run qr           # just the QR: npm run qr [port|url]  (default 5173)
```

### Opening it on a phone

`npm run serve` prints the LAN URL as a QR code — scan it with the camera instead of
typing an IP. `npm run qr <port|url>` prints one for anything else. The **QR** tool
shows the same QR in the app (IP stamped in at build time, port editable). The port is pinned (`--strictPort`), so the server refuses to start on a
different port rather than leave the QR pointing at the wrong one. Several network
interfaces (VPN, Docker) → the first is used and the rest are listed.

### Live page

**live page ↗** (Markdown, Mermaid) opens a browser tab on this machine that follows
your edits, fed over postMessage — no server involved.

### Saved inputs

Markdown, MD Viewer and Mermaid keep named inputs: **save** names the current
text, the **saved** dropdown loads one back, **delete** removes it. They live in
`localStorage` per tool (`devbox.saves.<tool>`), separate from the one-shot
session restore, so they survive *discard* and are not offered at startup.

`dist-single/index.html` has all JS and CSS inlined — double-click it, works
offline, nothing leaves the tab. That preserves devbox's original zero-deploy
property while keeping a clean source tree.

## Project layout

```
src/
  main.ts                 # mounts <App>
  app.css                 # theme tokens (:root vars) + shared control styles
  App.svelte              # shell: sidebar + header + lazy/persistent panels
  components/
    Sidebar.svelte        # grouped nav, driven by the registry
  lib/
    tools.ts              # THE REGISTRY — the one place you add a tool
    html.ts               # H() escape + prettyJson()
    clipboard.ts          # copy() with non-secure-context fallback
    markdown.ts           # self-contained Markdown → HTML parser
    renderThemes.ts       # Markdown render palettes + mdStyles()
    diff.ts               # LCS line diff + word-level diff
    logs.ts               # log parsing / filtering / export
    json.ts columns.ts    # JSON helpers · delimited-text parsing & exports
    codec.ts time.ts      # base64/hex/JWT · epoch & date parsing
    htmlToMd.ts           # HTML → Markdown (DOMParser tree walk)
    session.ts            # autosave + restore-on-reopen (localStorage)
  tools/
    Markdown · Viewer · Diff · Logs · Json · Columns · Time · Codec · Html · Jwt   (.svelte)
scripts/
  *.check.ts              # node checks for lib code (session, columns, codec/time, json)
  e2e.mjs                 # Playwright tests of the built dist-single/index.html
  fixtures/               # pages used by e2e (Tailwind + Mermaid + tabs)
```

## Adding a tool (the whole workflow)

1. Create `src/tools/MyTool.svelte` — a normal component. Put its markup,
   logic and **scoped `<style>`** in that one file. Reuse shared helpers from
   `src/lib/` and the shared control classes (`.toolbar`, `.btn`, `.split`,
   `.pane`, …) from `app.css`.
2. Register it in `src/lib/tools.ts`:

   ```ts
   import MyTool from '../tools/MyTool.svelte'
   // …
   { id: 'mytool', name: 'My Tool', icon: '★', group: 'Data',
     desc: 'what it does', component: MyTool },
   ```

That's it. The sidebar entry, grouping, `#hash` routing and lazy-but-persistent
mounting are all automatic — nothing else changes. A `{ …, soon: true }` entry
(no `component`) renders as a greyed-out "soon" placeholder.

## Session save

Each tool autosaves its input to `localStorage` (debounced, and on `pagehide`).
Browsers don't allow a custom popup on close, so the prompt comes on **reopen**:
"Restore last session?" → restore / discard. Nothing mounts until you choose, so
a tool can't overwrite the saved session first. To make a tool persist, call
`restored('id')` for initial values and `$effect(() => track('id', {...}))`.

- **JWT is deliberately not saved** (tokens are credentials).
- Over ~4 MB the largest tool is dropped from the save and a warning shows in the footer.
  (Moving to IndexedDB would lift this; it would also make the restore gate async.)

## Tool notes

- **JSON** — validates with line/col (it locates the error itself, since newer engines omit the
  position), warns when an integer exceeds 2^53 (`JSON.parse` would round it) and then disables
  "use as input" so the original isn't overwritten.
- **Time** — a bare number is read as s / ms / µs / ns by size; the *number is* dropdown forces
  seconds or milliseconds (e.g. a pre-1973 date in ms).
- **JWT** — decodes only; signature is never verified. Expiry is judged at paste time.
- **MD Viewer** — opens/drops a `.md`, themes it, and "open as page ↗" serves it as its own tab
  (blob URL). Links with `javascript:` are neutralised in the renderer.
- **HTML** — preview in a sandboxed iframe (never `allow-same-origin`), with a **load** mode:
  `safe` (inline only, CSP blocks the network), `styles & images`, or `full (scripts)` (the
  default, so pages behave like opening the file; Tailwind/Mermaid pages need it). Even in full
  mode the page can't reach the app's saved data, but its scripts can use the network.
  The inline preview is only half the window wide, so responsive layouts differ — use
  **⤢ full width** or **open as page ↗** (own tab, same sandbox) for the true layout.
  HTML → Markdown walks the DOM; `<pre class="mermaid">` / `<div class="mermaid">` become
  ` ```mermaid ` fences. Unusual markup (nested tables, inline styles) is approximated.

- **YAML · JSON · TOML** — any-to-any via the `yaml` and `smol-toml` packages; "use as input"
  chains conversions. TOML has no null, so converting one is an error naming the path (the writer
  would otherwise drop it silently). Big TOML integers stay exact as strings in JSON/YAML.
- **SQL** — `sql-formatter`, any of its dialects. **Schema** — merges every sample row: a key
  missing from some rows becomes optional; string formats (date-time, uuid, email…) are detected;
  outputs JSON Schema, TypeScript interfaces, or a Postgres-flavoured `CREATE TABLE`.
- **Mermaid** — the library is bundled (works offline) and loads on first open; this is most of
  the file size (~5.8 MB). Labels are plain SVG text so PNG export works.
- **QR** — generate (UTF-8, SVG/PNG, colours) and read from a file, drop or paste (`jsqr`). No
  camera: `getUserMedia` is not dependable from `file://`.
- **Regex** — JS flavour. It runs on the main thread, so a catastrophic pattern can freeze the tab.
- **Hash / UUID** — SHA-1/256/384/512, HMAC and file hashing via `crypto.subtle`; UUID v4/v7;
  unbiased random strings. No MD5 (not in `crypto.subtle`). The HMAC key is never saved.
- **URL**, **Cron** (5 fields, or 6 with leading seconds; next runs in local time or UTC; `L`/`#`
  not supported) and **Text** (case conversion, line sort/dedupe, counts).

## Testing

```bash
npm test                                  # node:test over scripts/*.check.ts — no dependencies
npx playwright-core install chromium-headless-shell   # one time (or set PLAYWRIGHT_BROWSERS_PATH)
npm run e2e                               # builds dist-single, then drives it over file://
```

`e2e` covers session restore (and that nothing is written while the popup is open), JWT never
being saved, every tool's main path, the HTML sandbox/CSP/modes, a Tailwind + Mermaid fixture page,
and the MD Viewer's own-page output. Two tests load Mermaid from jsdelivr, so they need network.
Pure logic goes in a `src/lib/*.ts` file with no imports and gets a `scripts/<name>.check.ts`;
anything that needs the DOM is tested in `e2e.mjs`.

## Notes

- **Why the giant CSS block is gone:** each component owns its styles via
  Svelte's scoped `<style>`. Markup injected with `{@html}` (the diff table,
  rendered Markdown) is styled with `:global(...)` selectors inside the
  component so the scoping doesn't strip it.
- **State across tool switches** is preserved: `App.svelte` mounts a tool on
  first open and keeps it mounted (toggling `display`), mirroring the original
  lazy-mount behavior.
- `npm audit` flags a transitive dev-only dependency (`braces`) of the
  single-file build plugin. It runs only at build time and is not part of the
  shipped app.
