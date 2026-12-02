// Local CORS helper for the API client. No dependencies.
//   node scripts/proxy.mjs [port]      (default 8787, listens on 127.0.0.1 only)
// POST /send {method,url,headers,body} -> performs the request -> {status,statusText,headers,body,ms}
import { createServer } from 'node:http'

const port = +(process.argv[2] || 8787)
// only devbox pages may drive it: file:// (Origin "null") and localhost dev servers. A random website you visit may not.
// ponytail: sandboxed iframes also send Origin "null"; add a shared token if that ever matters
const allowed = (o) => !o || o === 'null' || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(o)
// connection-level headers fetch refuses or sets itself
const DROP = new Set(['host', 'connection', 'content-length', 'keep-alive', 'transfer-encoding', 'upgrade', 'expect'])

createServer(async (req, res) => {
  const origin = req.headers.origin
  const reply = (code, obj) => {
    res.writeHead(code, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': origin || '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Private-Network': 'true',
      Vary: 'Origin',
    })
    res.end(obj === undefined ? '' : JSON.stringify(obj))
  }
  if (!allowed(origin)) return reply(403, { error: `origin ${origin} not allowed` })
  if (req.method === 'OPTIONS') return reply(204)
  if (req.method !== 'POST' || req.url !== '/send') return reply(404, { error: 'POST /send' })
  try {
    let raw = ''
    for await (const c of req) raw += c
    const { method = 'GET', url, headers = {}, body } = JSON.parse(raw)
    if (!/^https?:\/\//i.test(url || '')) return reply(400, { error: 'url must start with http:// or https://' })
    const h = Object.fromEntries(Object.entries(headers).filter(([k]) => !DROP.has(k.toLowerCase())))
    const t = performance.now()
    const r = await fetch(url, { method, headers: h, body: method === 'GET' || method === 'HEAD' ? undefined : body, redirect: 'manual' })
    const text = await r.text()
    reply(200, { status: r.status, statusText: r.statusText, headers: Object.fromEntries(r.headers), body: text, ms: Math.round(performance.now() - t) })
    console.log(`${method} ${url} -> ${r.status}`)
  } catch (e) {
    reply(502, { error: String(e?.cause?.message || e?.message || e) })
  }
}).listen(port, '127.0.0.1', () => console.log(`devbox API helper on http://127.0.0.1:${port} (Ctrl-C to stop)`))
