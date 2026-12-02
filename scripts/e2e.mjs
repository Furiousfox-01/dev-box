// Browser tests against the BUILT single file, opened from file:// (the main use case).
//   one-time:  npx playwright-core install chromium-headless-shell
//   run:       npm run e2e        (builds dist-single first)
import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const APP = pathToFileURL(new URL('../dist-single/index.html', import.meta.url).pathname).href
const FIXTURE = readFileSync(new URL('./fixtures/tabs-tailwind-mermaid.html', import.meta.url), 'utf8')
const MERMAID = 'https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.esm.min.mjs' // tests below need network

let failed = 0
const ok = (cond, msg) => {
  console.log((cond ? 'PASS ' : 'FAIL ') + msg)
  if (!cond) failed++
}

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(String(e)))

const nav = (n) => page.locator('aside nav a', { hasText: n }).first().click()
const box = (sel = 'textarea') => page.locator(sel + ':visible').first()
const ls = () => page.evaluate(() => localStorage.getItem('devbox.session'))
const json64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')

await page.goto(APP)
ok((await page.locator('.dlg').count()) === 0, 'no popup on a fresh start')

// ---------- session save ----------
await nav('JSON')
await box().fill('{"a":[1,2,{"b":null}],"c":"x"}')
ok((await page.locator('.jt .jk:visible').count()) > 0, 'JSON shows a coloured tree')
await nav('Base64 / Hex')
await box().fill('héllo ✓')
await nav('JWT Decoder')
await box().fill('aaa.bbb.ccc')
await page.waitForTimeout(700)
const saved = await ls()
ok(!!saved, 'session written to localStorage on file://')
ok(!saved.includes('aaa.bbb'), 'JWT token is never saved')

await page.reload()
ok((await page.locator('.toast', { hasText: 'restored' }).count()) === 1, 'restored-session toast appears (no popup)')
await nav('JSON')
ok((await box().inputValue()).includes('"c":"x"'), 'JSON input restored')
await nav('Base64 / Hex')
ok((await box().inputValue()) === 'héllo ✓', 'Base64 input restored (tool not opened first)')
await page.reload()
await page.click('.toast button:text-is("start fresh")')
await page.waitForLoadState()
ok(!((await ls()) ?? '').includes('"c":"x"'), 'start fresh drops the saved session')

// ---------- JSON ----------
await nav('JSON')
await box().fill('{"a":{"b":{"c":1}},"s":"{\\"x\\":2}"}')
const jrows = () => page.locator('.jt .jr:visible').count()
const jBefore = await jrows()
await page.locator('.jt .jr:visible .tw.open').nth(1).click()
ok((await jrows()) < jBefore, 'JSON tree: folding a node hides its children')
await page.click('.jt-bar button[title="expand everything"]')
await page.fill('.jt-find input', 'c')
ok((await page.locator('.jt .jr.hit:visible').count()) >= 1, 'JSON tree: search marks matches')
await page.fill('.jt-find input', '')
await box().fill(JSON.stringify({ created_at: new Date(Date.now() - 3.5 * 3600e3).toISOString(), id: 1764568800 }))
ok(/3 hours ago/.test(await page.locator('.jt .jtime:visible').innerText()), 'JSON tree: a timestamp gets a relative-time chip')
ok((await page.locator('.jt .jtime:visible').count()) === 1, 'JSON tree: a 10-digit id gets no chip')
await box().fill('{"a":{"b":{"c":1}},"s":"{\\"x\\":2}"}')
await page.click('label.chk:has-text("decode nested")')
ok((await page.locator('.jt .jtag:visible').count()) === 1, 'JSON tree: nested JSON strings decode')
await page.click('label.chk:has-text("decode nested")')
await box().fill('{\n  "a": 1,\n  "b": }')
ok((await page.locator('.msgline.err:visible').innerText()).includes('line 3'), 'JSON error shows line/col')
await box().fill('{"id":12345678901234567890}')
ok((await page.locator('.msgline.warn:visible').innerText()).includes('2^53'), 'big integer warning')
ok(await page.locator('button:visible:text-is("use as input")').isDisabled(), '"use as input" disabled when it would round')

// ---------- Time / Columns / Base64 ----------
await nav('Time')
await box('input[type=text]').fill('1700000000')
ok((await page.locator('table:visible').innerText()).includes('2023-11-14T22:13:20.000Z'), 'Time converts epoch seconds')
await page.selectOption('select:visible >> nth=0', 'ms')
ok((await page.locator('table:visible').innerText()).includes('1970-01-20'), 'Time unit override (ms)')
await nav('Columns')
await page.click('button:visible:text-is("sample")')
ok((await page.locator('tbody tr:visible').count()) === 4, 'Columns parses the sample (4 rows)')

// jq over a pasted JSON doc — the engine is inlined, so this must work offline from file://
const ES = JSON.stringify({ hits: { hits: [
  { _id: 'a', _source: { url: '/generateToken', latency: '432' } },
  { _id: 'b', _source: { url: '/pay', latency: '77' } },
] } })
const jqBox = 'input[placeholder=".hits.hits[]._source"]'
await box().fill(ES)
ok((await page.locator('thead:visible').innerText()).includes('hits.hits.0._source.url'), 'Columns flattens nested JSON into dotted columns')
await page.fill(jqBox, 'hits.hits._source')
ok((await page.locator('tbody tr:visible').count()) === 2, 'a dotted path picks nested rows without loading jq')
await page.fill(jqBox, '.hits.hits[]._source | select(.latency|tonumber > 400)')
let jqRows = 0
let jqText = ''
// first use loads the wasm engine, so give it room
for (let i = 0; i < 60 && !(jqRows === 1 && jqText.includes('/generateToken')); i++) {
  await page.waitForTimeout(500)
  jqRows = await page.locator('tbody tr:visible').count()
  jqText = await page.locator('tbody:visible').first().innerText().catch(() => '')
}
ok(jqRows === 1 && jqText.includes('/generateToken'), 'jq filter runs offline from the single file')
await page.fill(jqBox, '.hits | nosuchfn')
ok(await page.locator('.err:visible').first().innerText().then((t) => t.includes('nosuchfn')).catch(() => false), 'a jq error is reported, not an empty table')

// ---------- JWT ----------
await nav('JWT Decoder')
const now = Math.floor(Date.now() / 1000)
await box().fill(`${json64({ alg: 'none' })}.${json64({ exp: now + 3600 })}.s`)
ok((await page.locator('.good:visible').last().innerText()) === 'valid', 'JWT in the future is valid')
await box().fill(`${json64({ alg: 'none' })}.${json64({ exp: now - 3600 })}.s`)
ok((await page.locator('.bad:visible').innerText()) === 'expired', 'JWT in the past is expired (same mounted tool)')

// ---------- HTML tool ----------
await nav('HTML')
ok((await page.locator('select:visible').inputValue()) === 'full', 'HTML preview defaults to full mode')
await page.click('button:visible:text-is("sample")')
await page.click('button:visible:text-is("markdown")')
const md = await page.locator('.out.md:visible').innerText()
ok(md.includes('# Release notes') && md.includes('**3.4.1**') && md.includes('```js') && !md.includes('alert'), 'HTML → Markdown')
await page.click('button:visible:text-is("preview")')
ok((await page.frameLocator('iframe').locator('h1').innerText()) === 'Release notes', 'preview renders')
await page.selectOption('select:visible', 'safe')
const sbx = () => page.evaluate(() => document.querySelector('iframe').getAttribute('sandbox'))
ok((await sbx()) === '', 'safe mode: iframe fully sandboxed')
await page.selectOption('select:visible', 'full')
ok(!(await sbx()).includes('same-origin'), 'full mode never allows same-origin')

// CSP: remote resources blocked unless allowed; <header> must not fool the injector
const csp = []
page.on('console', (m) => m.text().includes('example.invalid') && m.text().includes('Content Security Policy') && csp.push(1))
const cspHits = async (html, mode) => {
  await page.selectOption('select:visible', mode)
  csp.length = 0
  await box().fill(html)
  await page.waitForTimeout(800)
  return csp.length
}
const img = '<img src="http://example.invalid/p.png">'
ok((await cspHits('<header>x</header>' + img, 'safe')) > 0, 'safe mode blocks remote img (fragment with <header>)')
ok((await cspHits('<html><head><title>t</title></head><body><header>x</header>' + img + '</body></html>', 'safe')) > 0, 'safe mode blocks remote img (full page)')
ok((await cspHits('<p>x</p>' + img, 'styles')) === 0, 'styles mode lets remote resources through')

// responsive layout: inline preview is half-width, full-width toggle + new tab are not
await page.selectOption('select:visible', 'full')
await box().fill('<style>#w{display:none}@media(min-width:900px){#w{display:block}}</style><p id="w">wide</p><p id="vw"></p><p id="iso"></p><script>vw.textContent=innerWidth;try{top.document.body;iso.textContent="LEAK"}catch(e){iso.textContent="isolated"}</script>')
await page.waitForTimeout(500)
const f = page.frameLocator('iframe')
ok(!(await f.locator('#w').isVisible()), 'inline preview uses the narrow layout')
await page.click('button:text-is("full width")')
await page.waitForTimeout(400)
ok(await f.locator('#w').isVisible(), 'full-width toggle gives the wide layout')
await page.click('button:text-is("full width")')
const [pop] = await Promise.all([ctx.waitForEvent('page'), page.click('button:text-is("open as page")')])
await pop.waitForLoadState()
const pf = pop.frameLocator('iframe')
await pf.locator('#vw').waitFor()
ok(await pf.locator('#w').isVisible(), 'open as page: wide layout')
ok((await pf.locator('#iso').innerText()) === 'isolated', 'open as page: still isolated from the app')
await pop.close()

// a real-world page: Tailwind CDN + Mermaid UMD + tabs
await box().fill(FIXTURE)
const [pop2] = await Promise.all([ctx.waitForEvent('page'), page.click('button:text-is("open as page")')])
await pop2.waitForLoadState()
const f2 = pop2.frameLocator('iframe')
await f2.locator('.mermaid svg').first().waitFor({ timeout: 20000 }).catch(() => {})
ok((await f2.locator('.mermaid svg').count()) === 2, 'Tailwind+Mermaid page: both diagrams render')
ok((await f2.locator('header').evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(255, 255, 255)', 'Tailwind+Mermaid page: styles applied')
await pop2.close()

// Mermaid: blocked in safe mode, renders in full mode, converts to a fence
await box().fill(`<html><body><pre class="mermaid">graph TD; A[Start] --> B[End]</pre><script type="module">import mermaid from '${MERMAID}'; mermaid.initialize({startOnLoad:true})</script></body></html>`)
await page.selectOption('select:visible', 'safe')
await page.waitForTimeout(1200)
ok((await f.locator('svg').count()) === 0, 'safe mode: Mermaid does not run')
await page.selectOption('select:visible', 'full')
await f.locator('pre.mermaid svg').waitFor({ timeout: 20000 }).catch(() => {})
ok((await f.locator('pre.mermaid svg').count()) === 1, 'full mode: Mermaid renders')
await page.click('button:visible:text-is("markdown")')
const mmd = await page.locator('.out.md:visible').innerText()
ok(mmd.includes('```mermaid') && mmd.includes('A[Start] --> B[End]'), 'Mermaid block converts to a ```mermaid fence')
await box().fill('<dl><dt>Term</dt><dd>Meaning</dd></dl><p>press <kbd>Ctrl</kbd></p>')
const dl = await page.locator('.out.md:visible').innerText()
ok(dl.includes('**Term**') && dl.includes('`Ctrl`'), 'definition terms and <kbd> convert')
await page.click('button:visible:text-is("preview")')

// ---------- MD Viewer ----------
const mdFile = join(tmpdir(), 'devbox-e2e.md')
writeFileSync(mdFile, '# Viewer Doc\n\nHello [bad](javascript:alert(1)) and [good](https://e.com)\n\n<script>window.__x=1</script>\n')
await nav('MD Viewer')
await page.setInputFiles('#vw-file', mdFile)
ok((await page.locator('.vw-doc h1:visible').innerText()) === 'Viewer Doc', 'viewer renders an opened file')
ok((await page.locator('.vw-doc a[href^="javascript"]').count()) === 0, 'javascript: links neutralised')
ok(!(await page.evaluate(() => window.__x)), 'raw <script> in Markdown does not run')
await page.selectOption('select:visible', 'dracula')
ok((await page.locator('.vw-doc').evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(40, 42, 54)', 'Dracula theme applied')
const [vp] = await Promise.all([ctx.waitForEvent('page'), page.click('button:text-is("open as page")')])
await vp.waitForLoadState()
ok((await vp.title()) === 'Viewer Doc', 'viewer page: title')
ok((await vp.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(40, 42, 54)', 'viewer page: chosen theme')
await vp.close()


// ---------- new tools ----------
const vis = (sel) => page.locator(sel + ':visible')
const outText = () => vis('pre.out').first().innerText()

await nav('YAML · JSON · TOML')
await box().fill('name: devbox\nserver:\n  port: 8080\ntags: [a, b]\n')
await page.locator('.seg:visible').nth(1).locator('button:text-is("toml")').click()
const toml = await outText()
ok(toml.includes('name = "devbox"') && toml.includes('[server]') && toml.includes('port = 8080'), 'Convert: YAML → TOML')
await page.click('button:visible:has-text("use as input")')
await page.locator('.seg:visible').nth(1).locator('button:text-is("json")').click()
ok(JSON.parse(await outText()).server.port === 8080, 'Convert: chain TOML → JSON via "use as input"')
await box().fill('{"a":null}')
await page.locator('.seg:visible').nth(1).locator('button:text-is("toml")').click()
ok((await vis('.msgline').first().innerText()).includes('no null'), 'Convert: TOML refuses null instead of dropping it')

await nav('SQL')
await box().fill('select a,b from t where x=1')
ok((await outText()).includes('SELECT') && (await outText()).includes('FROM'), 'SQL: formatted with upper-case keywords')

await nav('Schema')
await page.click('button:visible:text-is("sample")')
const sch = JSON.parse(await outText())
ok(sch.properties.created.format === 'date-time' && !sch.required.includes('note'), 'Schema: JSON Schema infers formats and optional keys')
await page.click('button:visible:text-is("TypeScript")')
ok((await outText()).includes('export interface Root'), 'Schema: TypeScript output')
await page.click('button:visible:text-is("SQL table")')
ok((await outText()).includes('CREATE TABLE'), 'Schema: SQL output')

await nav('Regex')
await page.click('button:visible:text-is("sample")')
ok((await vis('.stat').first().innerText()).includes('2 matches'), 'Regex: sample finds 2 matches')
ok((await vis('.hl mark').count()) === 2, 'Regex: matches highlighted')
await vis('input.pat').fill('(')
ok((await vis('.msgline').first().innerText()).length > 0, 'Regex: invalid pattern shows an error')

await nav('Hash / UUID')
await box().fill('abc')
await vis('.rows pre').first().waitFor()
ok((await page.locator('.rows pre:visible').nth(1).innerText()) === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'Hash: SHA-256 of "abc" (crypto.subtle works on file://)')
await page.click('button:visible:text-is("UUID & random")')
await page.click('button:visible:text-is("generate")')
const uu = (await vis('textarea').first().inputValue()).split('\n')
ok(uu.length === 5 && uu.every((x) => /^[0-9a-f-]{36}$/.test(x)), 'UUID: generates 5')

await nav('URL')
await page.click('button:visible:text-is("sample")')
ok((await page.locator('.kv input:visible').count()) === 8, 'URL: 4 params in editable rows')
await page.locator('.kv input:visible').nth(1).fill('changed')
ok((await vis('textarea').first().inputValue()).includes('q=changed'), 'URL: editing a param rewrites the URL')

await nav('Cron')
ok((await vis('p.desc').innerText()).includes('Monday through Friday'), 'Cron: describes the default expression')
ok((await page.locator('.runs > div:visible').count()) === 10, 'Cron: lists 10 next runs')
await vis('input.expr').fill('99 * * * *')
ok((await vis('.err').innerText()).includes('out of range'), 'Cron: bad expression shows why')

await nav('Text')
await box().fill('parseHTTPResponse')
ok((await vis('.rows pre').allInnerTexts()).includes('parse_http_response'), 'Text: snake_case')

await nav('QR')
ok(/^http:\/\/[\d.]+:5173\/$/.test(await box().inputValue()) && (await vis('.stage svg').count()) === 1, 'QR: opens on this machine IP:5173, QR shown')
await vis('input.p').fill('8080')
ok((await box().inputValue()).endsWith(':8080/'), 'QR: editing the port rewrites the address')
await box().fill('héllo https://example.com/?a=1')
await vis('.stage svg').waitFor()
const [dlq] = await Promise.all([page.waitForEvent('download'), page.click('button:visible:text-is("save .png")')])
const qrPng = join(tmpdir(), 'devbox-e2e-qr.png')
await dlq.saveAs(qrPng)
await page.click('button:visible:text-is("read from image")')
await page.setInputFiles('input[type=file]:visible', qrPng)
await page.waitForFunction(() => document.querySelector('pre.out:not(.dim)') && [...document.querySelectorAll('pre.out')].some((p) => p.offsetParent && p.textContent.includes('example.com')))
ok((await outText()) === 'héllo https://example.com/?a=1', 'QR: generate → save PNG → read it back')

const t0 = Date.now()
await nav('Mermaid')
await vis('.stage svg').waitFor({ timeout: 30000 })
ok(true, `Mermaid: first render ${Date.now() - t0} ms (offline, bundled)`)
const [dlm] = await Promise.all([page.waitForEvent('download'), page.click('button:visible:text-is("save .png")')])
const mmPng = join(tmpdir(), 'devbox-e2e-mm.png')
await dlm.saveAs(mmPng)
ok(readFileSync(mmPng).subarray(1, 4).toString() === 'PNG', 'Mermaid: PNG export')
await box().fill('flowchart TD\n  A --> ')
await page.waitForFunction(() => [...document.querySelectorAll('.msgline.err')].some((e) => e.offsetParent && e.textContent.length > 5))
ok((await page.locator('body > [id^=dmm]').count()) === 0, 'Mermaid: syntax error reported, no stray nodes in the page')

// ---------- saved inputs, live tab ----------
await box().fill('flowchart LR\n  Saved --> Diagram')
await vis('.stage svg').waitFor({ timeout: 30000 })
page.once('dialog', (d) => d.accept('my flow'))
await page.click('button:visible:text-is("save")')
await box().fill('flowchart TD\n  Other --> Thing')
await page.selectOption('select[title="load a saved input"]:visible', 'my flow')
ok((await box().inputValue()).includes('Saved --> Diagram'), 'Mermaid: a saved input is listed and loads back')

const [liveTab] = await Promise.all([page.waitForEvent('popup'), page.click('button:visible:text-is("live page")')])
await liveTab.locator('#dvb-root svg').waitFor({ timeout: 15000 })
ok((await liveTab.locator('#dvb-root svg').count()) === 1, 'Mermaid: live page opens with the diagram')
await box().fill('flowchart LR\n  Pushed --> Live')
ok(
  await liveTab
    .waitForFunction(() => document.querySelector('#dvb-root')?.textContent?.includes('Pushed'), null, { timeout: 15000 })
    .then(() => true)
    .catch(() => false),
  'Mermaid: editing pushes to the live page',
)
await liveTab.close()



await nav('CSV → XLSX')
await page.click('button:visible:text-is("sample")')
await page.locator('.sheet td:visible').first().waitFor()
const cells = await page.locator('.sheet tbody tr:nth-child(2) td:visible').allInnerTexts()
ok(cells.join('|') === '2|001|Ann Lee|Pune|1250.50|2024-03-01', 'XLSX: preview shows the sheet (leading zeros kept)')
ok((await page.locator('.sheet tr.hd').count()) === 1 && (await page.locator('.sheet th.ch').allInnerTexts()).join('') === 'ABCDE', 'XLSX: header row and column letters')
ok((await page.locator('.sheet tbody tr:nth-child(4) td:visible').nth(4).innerText()) === '15', 'XLSX: multi-line cell stays one row')
const [dlx] = await Promise.all([page.waitForEvent('download'), page.click('button:visible:text-is("save .xlsx")')])
const xp = join(tmpdir(), 'devbox-e2e.xlsx')
await dlx.saveAs(xp)
ok(readFileSync(xp).subarray(0, 2).toString() === 'PK', 'XLSX: downloads a zip')
await page.click('button:visible:text-is("clear")')
await page.setInputFiles('input[accept*=xlsx]', xp)
await page.waitForFunction(() => [...document.querySelectorAll('textarea')].some((t) => t.offsetParent && t.value.startsWith('id,name,city')))
ok((await box().inputValue()).includes('"Bo, Jr."') && (await box().inputValue()).includes('001'), 'XLSX: opening the .xlsx gives the CSV back')

// a session round trip for the new tools
await nav('Regex')
await vis('input.pat').fill('a+b')
await page.waitForTimeout(700)
await page.reload()
await nav('Regex')
ok((await vis('input.pat').inputValue()) === 'a+b', 'new tools: session restored')
await nav('Hash / UUID')
await page.click('button:visible:text-is("hash / HMAC")')
await vis('input.key').fill('topsecret')
await page.waitForTimeout(700)
ok(!(await ls()).includes('topsecret'), 'Hash: HMAC key is never saved')

// ---------- shell: ⌘K, Back, full view, clear-undo ----------
await page.keyboard.press('Meta+k')
await page.waitForSelector('[role=dialog] input')
await page.keyboard.type('jwt')
await page.keyboard.press('Enter')
await page.waitForTimeout(100)
ok((await page.locator('.tool-head h1').innerText()) === 'JWT Decoder', '⌘K jumps to a tool')
await nav('Columns')
await page.goBack()
ok((await page.locator('.tool-head h1').innerText()) === 'JWT Decoder', 'Back returns to the previous tool')
await page.click('.max-btn:visible >> nth=0')
ok((await page.locator('.maxed').count()) === 1, '⤢ maximises a pane')
await page.keyboard.press('Escape')
ok((await page.locator('.maxed').count()) === 0, 'Esc leaves full view')
await page.keyboard.press('Meta+\\')
ok((await page.locator('aside').count()) === 0, '⌘\\ hides the sidebar')
await page.keyboard.press('Escape')
await nav('JSON')
const g = page.locator('.gutter:visible').first()
const gb = await g.boundingBox()
const before = (await page.locator('.split:visible > .pane').first().boundingBox()).width
await page.mouse.move(gb.x + 1, gb.y + 200)
await page.mouse.down()
await page.mouse.move(gb.x - 150, gb.y + 200, { steps: 4 })
await page.mouse.up()
const after = (await page.locator('.split:visible > .pane').first().boundingBox()).width
ok(before - after > 100, 'dragging the divider resizes the input pane')
await page.reload()
await nav('JSON')
ok(Math.abs((await page.locator('.split:visible > .pane').first().boundingBox()).width - after) < 4, 'pane size is remembered')
await page.locator('.gutter:visible').first().dblclick()
ok(Math.abs((await page.locator('.split:visible > .pane').first().boundingBox()).width - before) < 4, 'double-click resets the divider')
await page.click('button[aria-label="stack panes"]')
const [p1, p2] = await page.locator('.split:visible > .pane').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top))
ok(p2 > p1 + 50, 'stack panes puts output under input')
await page.click('button[aria-label="panes side by side"]')
await box().fill('{"keep":"me"}')
await page.click('button:visible:text-is("clear")')
ok((await box().inputValue()) === '', 'clear empties the input')
await page.click('.toast button:text-is("undo")')
ok((await box().inputValue()) === '{"keep":"me"}', 'undo brings the cleared input back')

// ---------- group 1: logs timeline, paste anywhere, API client ----------
await nav('Log Viewer')
await page.click('[data-tool=logs] button:text-is("sample")')
await page.click('[data-tool=logs] .seg button:text-is("txns")')
await page.waitForTimeout(400)
ok(/recovered/i.test(await page.locator('[data-tool=logs]').innerText()), 'Logs: txn timeline shows the sample as recovered')
ok(/first failure/i.test(await page.locator('[data-tool=logs]').innerText()), 'Logs: txn timeline marks the first failure')
await page.click('[data-tool=logs] .seg button:text-is("list")')

const paste = (s) => page.evaluate((s) => { const dt = new DataTransfer(); dt.setData('text/plain', s)
  document.activeElement?.blur?.()
  document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) }, s)
const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIiwiZXhwIjoxNzAwMDAwMDAwfQ.sig'
await nav('JSON')
await paste(jwt)
await page.waitForFunction(() => location.hash === '#jwt')
ok((await page.locator('[data-tool=jwt] textarea').first().inputValue()) === jwt, 'paste anywhere: a JWT opens the JWT tool filled in')
await page.locator('.toast button').click()
await page.waitForFunction(() => location.hash === '#json')
ok(true, 'paste anywhere: back returns to the previous tool')
await paste('hello world'); await page.waitForTimeout(150)
ok((await page.evaluate(() => location.hash)) === '#json', 'paste anywhere: prose is ignored')

await nav('API client')
await page.click('button:has-text("import cURL")')
await page.fill('.curl textarea', `curl 'https://api.example.com/v1/pay' -H 'x-k: 1' --data-raw '{"a":1}'`)
await page.click('button:text-is("fill request")')
ok((await page.locator('select[aria-label="method"]').inputValue()) === 'POST', 'API: cURL import sets method')
ok((await page.locator('input[aria-label="URL"]').inputValue()) === 'https://api.example.com/v1/pay', 'API: cURL import sets URL')
await page.fill('input[aria-label="URL"]', 'https://localhost:1/x')
await page.locator('input[aria-label="URL"]').press('Control+Enter')
await page.waitForTimeout(500)
ok((await page.locator('.msgline.err:visible', { hasText: 'node scripts/proxy.mjs' }).count()) === 1, 'API: blocked fetch suggests the local helper')
await page.waitForTimeout(700)
ok((await ls()).includes('payment flow (sample)'), 'API: workflows persisted')

ok(pageErrors.length === 0, 'no uncaught page errors' + (pageErrors.length ? ': ' + pageErrors.join(' | ') : ''))
await browser.close()
console.log(failed ? `\n${failed} FAILED` : '\nall passed')
process.exit(failed ? 1 : 0)
