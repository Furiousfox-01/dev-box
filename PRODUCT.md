# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
One person: the owner, a backend payments engineer (Euler/Juspay). They open it mid-debug to inspect production-like logs, JSON payloads, JWTs, timestamps and API responses, and keep a few tools open across a working session. Personal toolkit, not shared with a team.

## Product Purpose
A private, offline developer toolbox. It replaces the dozen single-purpose websites (JSON formatters, jwt.io, epoch converters, diff sites) the owner would otherwise paste sensitive data into. Success means reaching for devbox first, because it is safe and already fits the work.

## Positioning
- Private/offline: it is safe to paste production secrets, tokens, card data and logs into it, because nothing leaves the tab.
- Fits the owner's work: it is tuned to Euler-style JSON logs and to payment debugging (for example, it surfaces log tags like `action` / `event_type`).
- Remembers work: session autosave restores open tools and inputs, and named saves sit alongside that.

## Operating Context
- It runs as `dist-single/index.html` (double-clicked, file://), or `npm run dev`, or `npm run serve` on the LAN for the owner's phone (opened via the QR tool).
- Inputs are real log files downloaded from internal log tooling, UAT/VPN API responses, and tokens.

## Capabilities and Constraints
- 22 tools in a registry (`src/lib/tools.ts`), grouped Debug / Data / Convert / Code / Security, built with Svelte 5 + Vite + TS. Pasting with nothing focused routes the text to the matching tool.
- **Must never break:**
  - The offline single file: `npm run single` produces one self-contained HTML that works with no server.
  - Nothing leaves the tab: no third-party servers, analytics or CDN fetches for user data.
  - Phone use: usable, not merely viewable, on a phone over the LAN.
- API client (decided): requests go out only when the owner presses send or runs a workflow, straight from the browser, or through the optional local helper `node scripts/proxy.mjs` (127.0.0.1 only, refuses other web origins) when CORS blocks the browser. No Chrome extension.

## Evidence on Hand
- Real usage: Euler API log exports (e.g. `RUPAY_RESPONSE_DECODE_FAILED` investigations).
- No testimonials or users beyond the owner; don't fabricate any.

## Product Principles
1. Privacy is the product. Nothing is sent off the machine on devbox's own initiative; the only outbound traffic is a request the owner explicitly sends from the API client.
2. Tuned to the owner's real debugging work over generic coverage.
3. It always works: offline, from one file, on laptop and phone.
4. It remembers. Losing typed or pasted input is a bug.
