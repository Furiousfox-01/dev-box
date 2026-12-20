// run: node --test scripts/keys.check.ts
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { loadKey, outputs, samePair, fingerprint, generate, GEN } from '../src/lib/keys.ts'

// throwaway test fixtures (openssl): a SEC1 EC key and the self-signed cert made from it
const SEC1 = `-----BEGIN EC PRIVATE KEY-----
MHcCAQEEIPK8RTDghb4mhoLPse9Z9eztQiv8NwP9ssxqlasbCyq/oAoGCCqGSM49
AwEHoUQDQgAES+SzklXuIFIwUmpcQgDmDPn9f5zxOV7x54ZRfPJKWoox5qrBoUNv
kmTuE9eyLqVUvftfhqrPz7Jv7gT2IuZG1w==
-----END EC PRIVATE KEY-----`
const CERT = `-----BEGIN CERTIFICATE-----
MIIBGjCBwgIJAPdspZ06pIwKMAoGCCqGSM49BAMCMBYxFDASBgNVBAMMC2RldmJv
eC10ZXN0MB4XDTI2MTIwNzExMDI1MloXDTM2MTIwNDExMDI1MlowFjEUMBIGA1UE
AwwLZGV2Ym94LXRlc3QwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAARL5LOSVe4g
UjBSalxCAOYM+f1/nPE5XvHnhlF88kpaijHmqsGhQ2+SZO4T17IupVS9+1+Gqs/P
sm/uBPYi5kbXMAoGCCqGSM49BAMCA0cAMEQCIGxGigfCY8Vf7KUPgd9KBq4BwUlh
49Z72JerT5ffPzAbAiA9hqrknOaJ/q2SugcKkdRZR9U4XKtfZi5ZQN3/CP3T2Q==
-----END CERTIFICATE-----`

// SEC1 private + cert: same pair
const ec = await loadKey(SEC1)
assert.equal(ec.source, 'SEC1')
assert.equal(ec.alg, 'EC P-256')
assert.ok(ec.private)
const cert = await loadKey(CERT)
assert.equal(cert.source, 'X.509 certificate')
assert.ok(!cert.private)
assert.ok(await samePair(ec, cert), 'cert belongs to the key')

// RSA PKCS#1 in, every output reads back as the same key
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
const p1 = rsa.privateKey.export({ type: 'pkcs1', format: 'pem' }) as string
const k = await loadKey(p1)
assert.equal(k.source, 'PKCS#1')
assert.equal(k.alg, 'RSA 2048')
const outs = await outputs(k)
assert.deepEqual(outs.map((o) => o.label), [
  'public key · PEM (SPKI)', 'public key · PEM (PKCS#1)', 'public key · base64 DER (one line)', 'public key · JWK',
  'private key · PEM (PKCS#8)', 'private key · PEM (PKCS#1)', 'private key · JWK',
])
assert.equal(outs[1].text.trim(), (rsa.publicKey.export({ type: 'pkcs1', format: 'pem' }) as string).trim(), 'PKCS#1 public matches node')
assert.equal(outs[5].text.trim(), p1.trim(), 'PKCS#1 private round-trips byte for byte')
for (const o of outs) assert.ok(await samePair(k, await loadKey(o.text)), 'reads back: ' + o.label)
assert.equal((await fingerprint(k)).hex, (await fingerprint(await loadKey(outs[2].text))).hex)
assert.match((await fingerprint(k)).hex, /^([0-9a-f]{2}:){31}[0-9a-f]{2}$/)

// mismatch
assert.equal(await samePair(k, ec), false)
assert.equal(await samePair(k, await loadKey(generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'pem' }) as string)), false)

// JWK set + extra fields that WebCrypto would reject
const jwk = { ...(rsa.publicKey.export({ format: 'jwk' }) as object), alg: 'RS512', use: 'enc', kid: 'x' }
assert.ok(await samePair(k, await loadKey(JSON.stringify({ keys: [jwk] }))))

// generate every algorithm; private and derived public form a pair
for (const g of GEN.filter((g) => g !== 'RSA 4096' && g !== 'RSA 3072')) {
  const key = await generate(g)
  assert.equal(key.alg, g)
  const pub = await loadKey((await outputs(key))[0].text)
  assert.ok(await samePair(key, pub), 'generated pair ' + g)
}

// errors are readable
await assert.rejects(loadKey('-----BEGIN ENCRYPTED PRIVATE KEY-----\nAAAA\n-----END ENCRYPTED PRIVATE KEY-----'), /password-protected/)
await assert.rejects(loadKey('-----BEGIN OPENSSH PRIVATE KEY-----\nAAAA\n-----END OPENSSH PRIVATE KEY-----'), /OpenSSH/)
await assert.rejects(loadKey('hello world!'), /PEM block/)
await assert.rejects(loadKey('AAAA'), /DER|structure/)
// encrypt / decrypt: round trips, and node's own crypto agrees in both directions
import { encrypt, decrypt, PADS, b64 } from '../src/lib/keys.ts'
import { publicEncrypt, privateDecrypt, constants } from 'node:crypto'
const pubOnly = await loadKey(outs[0].text)
const msg = new TextEncoder().encode('card 4111 1111 1111 1111 ✓')
const utf8big = new TextEncoder().encode('x✓'.repeat(2000))
const NODE = { 'RSA-OAEP SHA-256': [constants.RSA_PKCS1_OAEP_PADDING, 'sha256'], 'RSA-OAEP SHA-1': [constants.RSA_PKCS1_OAEP_PADDING, 'sha1'], 'PKCS#1 v1.5': [constants.RSA_PKCS1_PADDING, undefined] } as const
for (const pad of PADS) {
  const c = await encrypt(pubOnly, pad, msg)
  assert.equal(c.length, 256)
  assert.deepEqual(await decrypt(k, pad, b64(c)), msg, 'round trip ' + pad)
  const [padding, oaepHash] = NODE[pad]
  assert.deepEqual(new Uint8Array(privateDecrypt({ key: rsa.privateKey, padding, oaepHash }, c)), msg, 'node decrypts ours ' + pad)
  const theirs = publicEncrypt({ key: rsa.publicKey, padding, oaepHash }, msg)
  assert.deepEqual(await decrypt(k, pad, theirs.toString('hex')), msg, 'we decrypt node hex ' + pad)
}
await assert.rejects(decrypt(k, 'RSA-OAEP SHA-1', b64(await encrypt(k, 'RSA-OAEP SHA-256', msg))), /different padding/)
await assert.rejects(decrypt(pubOnly, 'PKCS#1 v1.5', 'AAAA'), /private key/)
await assert.rejects(encrypt(k, 'RSA-OAEP SHA-256', new Uint8Array(191)), /at most 190/)
await assert.rejects(encrypt(ec, 'RSA-OAEP SHA-256', msg), /RSA key/)
await assert.rejects(decrypt(k, 'PKCS#1 v1.5', 'AAAA'), /expects exactly 256/)

// forgiving ciphertext input + pointed errors
const c64 = b64(await encrypt(pubOnly, 'RSA-OAEP SHA-256', msg))
assert.deepEqual(await decrypt(k, 'RSA-OAEP SHA-256', JSON.stringify(c64).replace(/\//g, '\\/')), msg, 'JSON-quoted with escaped slashes')
assert.deepEqual(await decrypt(k, 'RSA-OAEP SHA-256', encodeURIComponent(c64)), msg, 'URL-encoded')
await assert.rejects(decrypt(k, 'RSA-OAEP SHA-256', c64.slice(0, 20) + '.' + c64.slice(20)), /'\.' at position 21/)

// JWE: a token built by node (RSA-OAEP-256 + A128GCM, like a gateway sends) decrypts
import { createCipheriv, randomBytes } from 'node:crypto'
import { deflateRawSync } from 'node:zlib'
import { isJwe, decryptJwe, encryptJwe } from '../src/lib/keys.ts'
const u = (b: Buffer) => b.toString('base64url')
function nodeJwe(payload: Buffer, header: object, bits = 128) {
  const h = u(Buffer.from(JSON.stringify(header)))
  const cek = randomBytes(bits / 8), iv = randomBytes(12)
  const c = createCipheriv(`aes-${bits}-gcm`, cek, iv).setAAD(Buffer.from(h))
  const ct = Buffer.concat([c.update(payload), c.final()])
  const ek = publicEncrypt({ key: rsa.publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, cek)
  return [h, u(ek), u(iv), u(ct), u(c.getAuthTag())].join('.')
}
const body = JSON.stringify({ card: '4111111111111111', amount: 100 })
const tok = nodeJwe(Buffer.from(body), { alg: 'RSA-OAEP-256', enc: 'A128GCM' })
assert.ok(isJwe(tok) && !isJwe(c64))
const got = await decryptJwe(k, tok)
assert.equal(got.header.enc, 'A128GCM')
assert.equal(new TextDecoder().decode(got.payload), body, 'node JWE decrypts')
const z = await decryptJwe(k, nodeJwe(deflateRawSync(body), { alg: 'RSA-OAEP-256', enc: 'A256GCM', zip: 'DEF' }, 256))
assert.equal(new TextDecoder().decode(z.payload), body, 'zip DEF inflates')
await assert.rejects(decryptJwe(k, tok.replace(/\.([\w-])([\w-]*)$/, (_, a, b) => '.' + (a === 'A' ? 'B' : 'A') + b)), /integrity/)
await assert.rejects(decryptJwe(ec, tok), /use an RSA key/)
for (const pad of PADS) {
  const mine = await encryptJwe(pubOnly, pad, utf8big)
  assert.deepEqual((await decryptJwe(k, mine)).payload, utf8big, 'JWE round trip ' + pad)
}
const t128 = await encryptJwe(pubOnly, 'RSA-OAEP SHA-256', msg, 'A128GCM')
assert.equal(JSON.parse(Buffer.from(t128.split('.')[0], 'base64url').toString()).enc, 'A128GCM')
assert.deepEqual((await decryptJwe(k, t128)).payload, msg, 'A128GCM round trip')

// Click to Pay shape: JWS(RS256) { encryptedPayload: JWE(RSA-OAEP-256, A128GCM), maskedCard } opens in one go
import { createSign } from 'node:crypto'
import { openToken, isJws } from '../src/lib/keys.ts'
const signer = generateKeyPairSync('rsa', { modulusLength: 2048 })
const card = { token: '5204730000006257', expiry: '12/32' }
const inner = nodeJwe(Buffer.from(JSON.stringify(card)), { kid: 'agentpay', enc: 'A128GCM', alg: 'RSA-OAEP-256' })
const jh = u(Buffer.from(JSON.stringify({ iss: 'https:\\/\\/mastercard.com', alg: 'RS256', kid: 'mc' })))
const jp = u(Buffer.from(JSON.stringify({ srcCorrelationId: 'c1', encryptedPayload: inner, maskedCard: { panLastFour: '4595' } })))
const jws = `${jh}.${jp}.${u(createSign('RSA-SHA256').update(jh + '.' + jp).sign(signer.privateKey))}`
assert.ok(isJws(jws) && !isJws(inner) && !isJws('a.b.c'))
const opened = await openToken(k, jws)
assert.deepEqual(opened!.steps, ['JWS RS256 (signature not verified)', 'encryptedPayload → JWE RSA-OAEP-256 + A128GCM'])
assert.deepEqual((opened!.value as any).encryptedPayload, card, 'field replaced by its decrypted JSON')
assert.equal((opened!.value as any).maskedCard.panLastFour, '4595', 'other fields kept')
assert.equal(await openToken(k, c64), null, 'raw ciphertext is not a token')
const k4096 = await loadKey(generateKeyPairSync('rsa', { modulusLength: 3072 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string)
await assert.rejects(openToken(k4096, jws), /encryptedPayload: this JWE was encrypted for an RSA 2048 key; the private key here is RSA 3072 \(JWE key id "agentpay"\)/)
console.log('keys ok')
