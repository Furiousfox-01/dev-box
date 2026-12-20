/** Key pairs with WebCrypto: read PEM / base64 DER / JWK (PKCS#8, PKCS#1, SEC1, SPKI, X.509 cert),
 *  derive the public key, convert, fingerprint, check a pair, generate. Nothing leaves the tab. Node-checkable. */

const subtle = globalThis.crypto.subtle

/* ---------- tiny DER reader / writer ---------- */

type Node = { tag: number; body: Uint8Array; raw: Uint8Array; end: number }

function read(b: Uint8Array, p = 0): Node {
  const tag = b[p]
  let len = b[p + 1]
  let q = p + 2
  if (tag === undefined || len === undefined) throw new Error('not a DER key')
  if (len & 0x80) {
    const n = len & 0x7f
    if (!n || n > 4) throw new Error('not a DER key')
    len = 0
    for (let i = 0; i < n; i++) len = len * 256 + b[q++]
  }
  if (q + len > b.length) throw new Error('DER is truncated')
  return { tag, body: b.subarray(q, q + len), raw: b.subarray(p, q + len), end: q + len }
}

function kids(n: Node): Node[] {
  const out: Node[] = []
  for (let p = 0; p < n.body.length; ) {
    const c = read(n.body, p)
    out.push(c)
    p = c.end
  }
  return out
}

const cat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((s, x) => s + x.length, 0))
  let o = 0
  for (const x of parts) (out.set(x, o), (o += x.length))
  return out
}

function tlv(tag: number, ...parts: Uint8Array[]): Uint8Array {
  const body = cat(parts)
  const len: number[] = []
  for (let n = body.length; n; n = Math.floor(n / 256)) len.unshift(n & 255)
  return cat([Uint8Array.of(tag, ...(body.length < 128 ? [body.length] : [0x80 | len.length, ...len])), body])
}

export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
const unhex = (h: string) => Uint8Array.from(h.match(/../g)!, (x) => parseInt(x, 16))

/* ---------- algorithms ---------- */

const OID = { rsa: '2a864886f70d010101', ec: '2a8648ce3d0201', ed25519: '2b6570', x25519: '2b656e' }
const CURVES: Record<string, string> = { '2a8648ce3d030107': 'P-256', '2b81040022': 'P-384', '2b81040023': 'P-521' }
const RSA_ALG = tlv(0x30, tlv(6, unhex(OID.rsa)), Uint8Array.of(5, 0))

type Alg = { name: string; imp: RsaHashedImportParams | EcKeyImportParams | Algorithm; priv: KeyUsage[]; pub: KeyUsage[] }

const SIG: Pick<Alg, 'priv' | 'pub'> = { priv: ['sign'], pub: ['verify'] }
function alg(kind: string, curve?: string): Alg {
  if (kind === 'RSA') return { name: 'RSA', imp: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, ...SIG }
  if (kind === 'EC') {
    if (!curve) throw new Error('unsupported EC curve (P-256, P-384, P-521 only)')
    return { name: `EC ${curve}`, imp: { name: 'ECDSA', namedCurve: curve }, ...SIG }
  }
  if (kind === 'Ed25519') return { name: 'Ed25519', imp: { name: 'Ed25519' }, ...SIG }
  if (kind === 'X25519') return { name: 'X25519', imp: { name: 'X25519' }, priv: ['deriveBits'], pub: [] }
  throw new Error(`unsupported key type ${kind}`)
}

/** AlgorithmIdentifier SEQUENCE → Alg */
function algOf(id: Node): Alg {
  const [oid, param] = kids(id)
  const o = hex(oid.body)
  if (o === OID.rsa) return alg('RSA')
  if (o === OID.ec) return alg('EC', param?.tag === 6 ? CURVES[hex(param.body)] : undefined)
  if (o === OID.ed25519) return alg('Ed25519')
  if (o === OID.x25519) return alg('X25519')
  throw new Error(o === '2a864886f70d01010a' ? 'RSA-PSS keys are not supported (WebCrypto reads them as plain RSA only)' : 'unsupported key algorithm')
}

/* ---------- input → PKCS#8 / SPKI ---------- */

type Raw = { private: true; der: Uint8Array; source: string } | { private: false; der: Uint8Array; source: string }

/** Classify DER by shape, not by the PEM label, and wrap legacy formats. */
function classify(der: Uint8Array): Raw {
  const top = read(der)
  if (top.tag !== 0x30) throw new Error('not a DER key')
  const c = kids(top)
  const t = c.map((x) => x.tag).join(',')
  if (t.startsWith('2,48,4')) return { private: true, der, source: 'PKCS#8' }
  if (t === '48,3') return { private: false, der, source: 'SPKI' }
  if (t === '48,48,3') {
    const tbs = kids(c[0])
    const spki = tbs[(tbs[0].tag === 0xa0 ? 1 : 0) + 5]
    if (spki?.tag !== 0x30) throw new Error('could not find the public key in this certificate')
    return { private: false, der: spki.raw, source: 'X.509 certificate' }
  }
  if (c.every((x) => x.tag === 2)) {
    if (c.length === 2) return { private: false, der: tlv(0x30, RSA_ALG, tlv(3, Uint8Array.of(0), der)), source: 'PKCS#1' }
    if (c.length >= 9) return { private: true, der: tlv(0x30, tlv(2, Uint8Array.of(0)), RSA_ALG, tlv(4, der)), source: 'PKCS#1' }
  }
  if (t.startsWith('2,4')) {
    const params = c.find((x) => x.tag === 0xa0)
    if (!params) throw new Error('SEC1 EC key without a curve; export it with its parameters')
    const curve = kids(params)[0].raw
    return { private: true, der: tlv(0x30, tlv(2, Uint8Array.of(0)), tlv(0x30, tlv(6, unhex(OID.ec)), curve), tlv(4, der)), source: 'SEC1' }
  }
  throw new Error('unrecognised key structure')
}

export const b64 = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}
const unb64 = (s: string) => {
  const t = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0))
}

export const pem = (label: string, der: Uint8Array) => `-----BEGIN ${label}-----\n${b64(der).replace(/.{64}/g, '$&\n').replace(/\n$/, '')}\n-----END ${label}-----\n`

export interface Key {
  private: boolean
  source: string
  /** 'RSA 2048', 'EC P-256', 'Ed25519' */
  alg: string
  pub: CryptoKey
  priv?: CryptoKey
}

const PRIVATE_JWK = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth']
const bare = (j: JsonWebKey) => {
  const { alg: _a, use: _u, key_ops: _k, ext: _e, ...rest } = j as JsonWebKey & { use?: string }
  return rest
}

/** Read any supported key text. Throws a readable message on failure. */
export async function loadKey(text: string): Promise<Key> {
  const s = text.trim()
  if (!s) throw new Error('empty')
  let a: Alg
  let source: string
  let priv: CryptoKey | undefined
  let pub: CryptoKey

  if (s.startsWith('{')) {
    let j: JsonWebKey
    try {
      j = JSON.parse(s)
    } catch {
      throw new Error('not valid JSON')
    }
    if ('keys' in j && Array.isArray((j as { keys: unknown[] }).keys)) j = (j as { keys: JsonWebKey[] }).keys[0]
    a = alg(j.kty === 'OKP' ? j.crv ?? '' : j.kty ?? '', j.crv)
    source = 'JWK'
    if (j.d) priv = await subtle.importKey('jwk', bare(j), a.imp, true, a.priv)
    else pub = await subtle.importKey('jwk', bare(j), a.imp, true, a.pub)
  } else {
    let der: Uint8Array
    const m = s.match(/-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/)
    if (m) {
      if (/ENCRYPTED/.test(m[1]) || /Proc-Type:[^\n]*ENCRYPTED/.test(m[2]))
        throw new Error('this key is password-protected; decrypt it first: openssl pkey -in key.pem -out plain.pem')
      if (m[1] === 'OPENSSH PRIVATE KEY') throw new Error('OpenSSH key format; convert first: ssh-keygen -p -m PKCS8 -f <keyfile>')
      der = unb64(m[2].split('\n').filter((l) => !l.includes(':')).join(''))
    } else if (/^[A-Za-z0-9+/=_\s-]+$/.test(s)) der = unb64(s)
    else throw new Error('paste a PEM block, base64 DER or a JWK')
    const raw = classify(der)
    a = algOf(kids(read(raw.der))[raw.private ? 1 : 0])
    source = raw.source
    if (raw.private) priv = await subtle.importKey('pkcs8', raw.der as BufferSource, a.imp, true, a.priv)
    else pub = await subtle.importKey('spki', raw.der as BufferSource, a.imp, true, a.pub)
  }

  // the public half of a private key: its JWK minus the private fields
  if (priv) {
    const j = bare(await subtle.exportKey('jwk', priv))
    for (const k of PRIVATE_JWK) delete (j as Record<string, unknown>)[k]
    pub = await subtle.importKey('jwk', j, a.imp, true, a.pub)
  }
  let name = a.name
  if (name === 'RSA') {
    const n = unb64((await subtle.exportKey('jwk', pub!)).n!)
    name = `RSA ${(n.length - (n[0] === 0 ? 1 : 0)) * 8}`
  }
  return { private: !!priv, source, alg: name, pub: pub!, priv }
}

export const spkiOf = async (k: Key) => new Uint8Array(await subtle.exportKey('spki', k.pub))

export interface Fingerprint { hex: string; b64: string }
export async function fingerprint(k: Key): Promise<Fingerprint> {
  const d = new Uint8Array(await subtle.digest('SHA-256', (await spkiOf(k)) as BufferSource))
  return { hex: hex(d).replace(/..(?!$)/g, '$&:'), b64: b64(d) }
}

/** True when both keys share one public key (each may be private, public or a cert). */
export async function samePair(a: Key, b: Key): Promise<boolean> {
  return hex(await spkiOf(a)) === hex(await spkiOf(b))
}

export interface Out { label: string; text: string; secret: boolean }

/** Every useful encoding of the key (public first). */
export async function outputs(k: Key): Promise<Out[]> {
  const spki = await spkiOf(k)
  const rsa = k.alg.startsWith('RSA')
  const json = (j: JsonWebKey) => JSON.stringify(bare(j), null, 2)
  const out: Out[] = [{ label: 'public key · PEM (SPKI)', text: pem('PUBLIC KEY', spki), secret: false }]
  if (rsa) out.push({ label: 'public key · PEM (PKCS#1)', text: pem('RSA PUBLIC KEY', kids(read(spki))[1].body.subarray(1)), secret: false })
  out.push({ label: 'public key · base64 DER (one line)', text: b64(spki), secret: false })
  out.push({ label: 'public key · JWK', text: json(await subtle.exportKey('jwk', k.pub)), secret: false })
  if (k.priv) {
    const p8 = new Uint8Array(await subtle.exportKey('pkcs8', k.priv))
    out.push({ label: 'private key · PEM (PKCS#8)', text: pem('PRIVATE KEY', p8), secret: true })
    if (rsa) out.push({ label: 'private key · PEM (PKCS#1)', text: pem('RSA PRIVATE KEY', kids(read(p8))[2].body), secret: true })
    out.push({ label: 'private key · JWK', text: json(await subtle.exportKey('jwk', k.priv)), secret: true })
  }
  return out
}

export const GEN = ['RSA 2048', 'RSA 3072', 'RSA 4096', 'EC P-256', 'EC P-384', 'EC P-521', 'Ed25519', 'X25519'] as const
export type GenAlg = (typeof GEN)[number]

/** A fresh key pair, returned as a loaded private key. */
export async function generate(g: GenAlg): Promise<Key> {
  const [kind, size] = g.split(' ')
  const a = alg(kind, kind === 'EC' ? size : undefined)
  const params = kind === 'RSA' ? { ...(a.imp as RsaHashedImportParams), modulusLength: +size, publicExponent: Uint8Array.of(1, 0, 1) } : a.imp
  const pair = (await subtle.generateKey(params, true, [...a.priv, ...a.pub])) as CryptoKeyPair
  return loadKey(pem('PRIVATE KEY', new Uint8Array(await subtle.exportKey('pkcs8', pair.privateKey))))
}

/* ---------- RSA encrypt / decrypt ---------- */

export const PADS = ['RSA-OAEP SHA-256', 'RSA-OAEP SHA-1', 'PKCS#1 v1.5'] as const
export type Pad = (typeof PADS)[number]

const big = (b: Uint8Array) => BigInt('0x' + (hex(b) || '0'))
const toBytes = (x: bigint, len: number) => unhex(x.toString(16).padStart(len * 2, '0'))
function modpow(b: bigint, e: bigint, m: bigint) {
  let r = 1n
  for (b %= m; e; e >>= 1n, b = (b * b) % m) if (e & 1n) r = (r * b) % m
  return r
}
const FAILED = 'decryption failed: wrong key, or encrypted with a different padding (try another)'

async function rsaJwk(k: Key, priv: boolean) {
  if (!k.alg.startsWith('RSA')) throw new Error(`${k.alg} keys can't encrypt; use an RSA key (EC and Ed25519 keys only sign or agree on keys)`)
  if (priv && !k.priv) throw new Error('decrypting needs the private key; this is a public key')
  const j = bare(await subtle.exportKey('jwk', priv ? k.priv! : k.pub))
  const n = unb64(j.n!)
  return { j, len: n.length - (n[0] === 0 ? 1 : 0) }
}
const oaep = (pad: Pad) => ({ name: 'RSA-OAEP', hash: pad.endsWith('256') ? 'SHA-256' : 'SHA-1' })

export async function encrypt(k: Key, pad: Pad, msg: Uint8Array): Promise<Uint8Array> {
  const { j, len } = await rsaJwk(k, false)
  const max = pad === 'PKCS#1 v1.5' ? len - 11 : len - 2 * (pad.endsWith('256') ? 32 : 20) - 2
  if (msg.length > max) throw new Error(`message is ${msg.length} bytes; ${k.alg} with ${pad} fits at most ${max} (choose JWE output for larger payloads)`)
  if (pad !== 'PKCS#1 v1.5') {
    const key = await subtle.importKey('jwk', j, oaep(pad), false, ['encrypt'])
    return new Uint8Array(await subtle.encrypt({ name: 'RSA-OAEP' }, key, msg as BufferSource))
  }
  // RSAES-PKCS1-v1_5 (RFC 8017 §7.2): WebCrypto lacks it, so 0x00 0x02 <non-zero random> 0x00 <msg>, then m^e mod n
  const ps = crypto.getRandomValues(new Uint8Array(len - msg.length - 3))
  for (let i = 0; i < ps.length; i++) while (!ps[i]) ps[i] = crypto.getRandomValues(new Uint8Array(1))[0]
  return toBytes(modpow(big(cat([Uint8Array.of(0, 2), ps, Uint8Array.of(0), msg])), big(unb64(j.e!)), big(unb64(j.n!))), len)
}

/** Raw RSA ciphertext → plaintext. */
async function rsaDecrypt(k: Key, pad: Pad, c: Uint8Array): Promise<Uint8Array> {
  const { j, len } = await rsaJwk(k, true)
  if (c.length !== len) throw new Error(`ciphertext is ${c.length} bytes; a ${k.alg} key expects exactly ${len}`)
  if (pad !== 'PKCS#1 v1.5') {
    const key = await subtle.importKey('jwk', j, oaep(pad), false, ['decrypt'])
    try {
      return new Uint8Array(await subtle.decrypt({ name: 'RSA-OAEP' }, key, c as BufferSource))
    } catch {
      throw new Error(FAILED)
    }
  }
  // ponytail: plain modpow without CRT, ~0.1s for RSA 4096; local tool, so no timing-attack concern
  const em = toBytes(modpow(big(c), big(unb64(j.d!)), big(unb64(j.n!))), len)
  const z = em.indexOf(0, 2)
  if (em[0] !== 0 || em[1] !== 2 || z < 10) throw new Error(FAILED)
  return em.slice(z + 1)
}

/** Ciphertext text → bytes, forgiving about how it was copied: JSON quotes and escapes, URL encoding, 0x / colons in hex. */
function readCipher(text: string, len: number): Uint8Array {
  let s = text.trim()
  if (/^"[\s\S]*"$/.test(s)) try { s = JSON.parse(s) } catch {}
  s = s.replace(/\\\//g, '/').replace(/\\[nr]/g, '')
  if (/%[0-9a-f]{2}/i.test(s)) try { s = decodeURIComponent(s) } catch {}
  s = s.replace(/\s+/g, '')
  const h = s.replace(/^0x/i, '').replace(/:/g, '')
  if (/^[0-9a-f]+$/i.test(h) && h.length === len * 2) return unhex(h)
  const bad = s.match(/[^A-Za-z0-9+/=_-]/)
  if (bad) throw new Error(`ciphertext has '${bad[0]}' at position ${bad.index! + 1}; expected base64, base64url, hex or a JWE token`)
  try {
    return unb64(s)
  } catch {
    throw new Error('ciphertext base64 has a bad length or padding; was it cut off?')
  }
}

/** Raw RSA ciphertext as base64, base64url or hex. */
export async function decrypt(k: Key, pad: Pad, text: string): Promise<Uint8Array> {
  const { len } = await rsaJwk(k, true)
  return rsaDecrypt(k, pad, readCipher(text, len))
}

/* ---------- JWE compact (RFC 7516): RSA wraps a random AES-GCM key ---------- */

const JWE_ALG: Record<string, Pad> = { 'RSA-OAEP-256': 'RSA-OAEP SHA-256', 'RSA-OAEP': 'RSA-OAEP SHA-1', RSA1_5: 'PKCS#1 v1.5' }
const b64u = (b: Uint8Array) => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const utf8 = (s: string) => new TextEncoder().encode(s)

export const isJwe = (s: string) => /^[\w-]+\.[\w-]+\.[\w-]+\.[\w-]*\.[\w-]+$/.test(s.trim())

export async function decryptJwe(k: Key, text: string): Promise<{ header: Record<string, unknown>; payload: Uint8Array }> {
  const [h, ek, iv, ct, tag] = text.trim().split('.')
  let header: Record<string, string>
  try {
    header = JSON.parse(new TextDecoder().decode(unb64(h)))
  } catch {
    throw new Error('JWE header is not valid JSON')
  }
  const pad = JWE_ALG[header.alg]
  if (!pad) throw new Error(`JWE alg "${header.alg}" is not supported (RSA-OAEP-256, RSA-OAEP, RSA1_5)`)
  if (!/^A(128|256)GCM$/.test(header.enc)) throw new Error(`JWE enc "${header.enc}" is not supported (A128GCM, A256GCM)`)
  let cek: Uint8Array
  const wrapped = unb64(ek)
  const { len } = await rsaJwk(k, true)
  if (wrapped.length !== len) throw new Error(`this JWE was encrypted for an RSA ${wrapped.length * 8} key; the private key here is ${k.alg}${header.kid ? ` (JWE key id "${header.kid}")` : ''}`)
  try {
    cek = await rsaDecrypt(k, pad, wrapped)
  } catch (e) {
    throw new Error(`could not unwrap the JWE content key with this private key (${e instanceof Error ? e.message : e})`)
  }
  const key = await subtle.importKey('raw', cek as BufferSource, 'AES-GCM', false, ['decrypt'])
  let out: Uint8Array
  try {
    out = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) as BufferSource, additionalData: utf8(h) }, key, cat([unb64(ct), unb64(tag)]) as BufferSource))
  } catch {
    throw new Error('JWE content failed its integrity check: the token was altered or truncated')
  }
  if (header.zip === 'DEF') out = new Uint8Array(await new Response(new Blob([out as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
  return { header, payload: out }
}

export const JWE_ENC = ['A256GCM', 'A128GCM'] as const

/** Compact JWE; alg follows the chosen RSA padding. */
export async function encryptJwe(k: Key, pad: Pad, msg: Uint8Array, enc: (typeof JWE_ENC)[number] = 'A256GCM'): Promise<string> {
  const alg = Object.keys(JWE_ALG).find((a) => JWE_ALG[a] === pad)!
  const h = b64u(utf8(JSON.stringify({ alg, enc })))
  const cek = crypto.getRandomValues(new Uint8Array(enc === 'A128GCM' ? 16 : 32))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(h) }, key, msg as BufferSource))
  return [h, b64u(await encrypt(k, pad, cek)), b64u(iv), b64u(ct.slice(0, -16)), b64u(ct.slice(-16))].join('.')
}

/* ---------- nested tokens: JWS ⊃ JSON ⊃ JWE, JWE ⊃ JWS, … ---------- */

const jsonOf = (s: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(new TextDecoder().decode(unb64(s)))
    return v && typeof v === 'object' ? v : null
  } catch {
    return null
  }
}

/** Compact JWS: three parts and a header carrying an alg. */
export const isJws = (s: string) => {
  const p = s.trim().split('.')
  return p.length === 3 && /^[\w-]+$/.test(p[0]) && /^[\w-]*$/.test(p[1]) && /^[\w-]*$/.test(p[2]) && typeof jsonOf(p[0])?.alg === 'string'
}

const text = (b: Uint8Array) => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b)
  } catch {
    return hex(b)
  }
}

/** Peel every layer: decrypt JWEs with `k`, decode JWS payloads (signatures NOT verified), and look inside JSON
 *  string fields that hold tokens, swapping each for what it opens to. null when `input` is not a token. */
export async function openToken(k: Key, input: string): Promise<{ steps: string[]; value: unknown } | null> {
  const t = input.trim()
  if (!isJwe(t) && !isJws(t)) return null
  const steps: string[] = []
  const open = async (s: string, depth: number, at: string): Promise<unknown> => {
    if (depth > 6) return s
    const v = s.trim()
    if (isJwe(v)) {
      let r
      try {
        r = await decryptJwe(k, v)
      } catch (e) {
        throw new Error(`${at ? at + ': ' : ''}${e instanceof Error ? e.message : e}`)
      }
      steps.push(`${at ? at + ' → ' : ''}JWE ${r.header.alg} + ${r.header.enc}`)
      return open(text(r.payload), depth + 1, '')
    }
    if (isJws(v)) {
      const [h, p] = v.split('.')
      steps.push(`${at ? at + ' → ' : ''}JWS ${jsonOf(h)!.alg} (signature not verified)`)
      return open(text(unb64(p)), depth + 1, '')
    }
    let j: unknown
    try {
      j = JSON.parse(v)
    } catch {
      return s
    }
    const walk = async (x: unknown, path: string): Promise<unknown> => {
      if (typeof x === 'string' && (isJwe(x) || isJws(x))) return open(x, depth + 1, path)
      if (Array.isArray(x)) return Promise.all(x.map((y, i) => walk(y, `${path}[${i}]`)))
      if (x && typeof x === 'object') {
        const o: Record<string, unknown> = {}
        for (const [key, y] of Object.entries(x)) o[key] = await walk(y, path ? `${path}.${key}` : key)
        return o
      }
      return x
    }
    return walk(j, '')
  }
  return { steps, value: await open(t, 0, '') }
}
