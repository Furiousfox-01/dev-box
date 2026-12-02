/** Turning what you typed into something a phone camera will act on. */

// anything with a real scheme is already openable; a bare secret with a colon in it is not
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:\/\/\S/i
const APP_SCHEME = /^(mailto|tel|sms|smsto|otpauth|upi|geo|magnet|bitcoin|ethereum|facetime|wifi):\S/i
const HOSTISH = /^(?:(?:[a-z0-9-]+\.)+[a-z]{2,}|localhost|(?:\d{1,3}\.){3}\d{1,3})(?::\d{1,5})?(?:[/?#]\S*)?$/i

/** The openable URL `raw` means, or null when it is just text. */
export function toUrl(raw: string): string | null {
  const s = raw.trim()
  if (!s || /\s/.test(s)) return null // a line of prose is text, not a link
  if (URL_SCHEME.test(s) || APP_SCHEME.test(s)) return s
  if (HOSTISH.test(s)) return 'http://' + s // 192.168.1.5:5173, example.com/x
  return null
}

/** `http://host:port/path` from three separately edited fields. */
export function hostUrl(host: string, port: string | number, path = ''): string {
  const h = String(host)
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '') // pasted a whole URL into the host box
    .replace(/[/?#].*$/, '')
    .replace(/:\d*$/, '') // port lives in its own field
  if (!h) return ''
  const p = String(port).replace(/\D/g, '').slice(0, 5)
  const tail = path.trim().replace(/^\/+/, '')
  return 'http://' + h + (p ? ':' + p : '') + '/' + tail
}

/** Hosts that mean "this very device", so the QR is useless on a phone. */
export function isLoopback(url: string): boolean {
  const h = url.match(/^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i)?.[1]?.toLowerCase()
  return h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '[::1]'
}

/** What the QR should carry: a link if it is one, else the text verbatim. */
export function payloadOf(raw: string): { data: string; url: string | null } {
  const url = toUrl(raw)
  return { data: url ?? raw, url }
}
