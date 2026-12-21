// Webbpush utan bibliotek: VAPID (RFC 8292) och nyttolastkryptering
// (RFC 8291, aes128gcm). Allt görs med nodes inbyggda crypto.
//
// Serverns VAPID-nyckelpar ligger i datakatalogen, utanför git. Den privata
// delen används bara för att signera ett kort intyg till pushtjänsten och
// skrivs aldrig ut någonstans. Nyttolasten krypteras mot nycklarna i
// webbläsarens prenumeration, så pushtjänsten — Googles, Mozillas eller
// Apples server, dit webbläsaren själv pekar — kan inte läsa innehållet.

import {
  createCipheriv,
  createECDH,
  createHash,
  createPrivateKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign as kryptoSignera,
} from 'node:crypto'
import { join } from 'node:path'
import { lasJson, serialisera, skrivJson } from './lagring.mjs'

const KURVA = 'prime256v1'
const JWT_TIMMAR = 11

function b64u(buf) {
  return Buffer.from(buf).toString('base64url')
}

function punktFrånJwk(jwk) {
  return Buffer.concat([
    Buffer.from([0x04]),
    Buffer.from(jwk.x, 'base64url'),
    Buffer.from(jwk.y, 'base64url'),
  ])
}

// Nyckelparet skapas en gång per installation. Den publika delen går ut till
// webbläsaren som applicationServerKey; den privata stannar på disken.
export async function vapidNycklar(dataDir) {
  const fil = join(dataDir, 'vapid.json')
  const sparad = await lasJson(fil, null)
  if (sparad?.privat?.d && sparad?.publik) {
    return { publik: sparad.publik, privat: sparad.privat }
  }
  return serialisera('vapid', async () => {
    const igen = await lasJson(fil, null)
    if (igen?.privat?.d && igen?.publik) return { publik: igen.publik, privat: igen.privat }
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: KURVA })
    const privat = privateKey.export({ format: 'jwk' })
    const publik = b64u(punktFrånJwk(publicKey.export({ format: 'jwk' })))
    await skrivJson(fil, { publik, privat })
    return { publik, privat }
  })
}

function signeraJwt(privatJwk, krav) {
  const huvud = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  const kropp = b64u(JSON.stringify(krav))
  const underlag = Buffer.from(`${huvud}.${kropp}`)
  const nyckel = createPrivateKey({ key: privatJwk, format: 'jwk' })
  // JWS vill ha r||s, inte DER.
  const signatur = kryptoSignera('sha256', underlag, { key: nyckel, dsaEncoding: 'ieee-p1363' })
  return `${huvud}.${kropp}.${b64u(signatur)}`
}

// RFC 8291 §3.4. Nyckelhärledningen följer specens ordning: först en
// gemensam hemlighet med webbläsarens nyckel, sedan innehållsnyckel och
// nonce ur den tillsammans med ett slumpat salt.
// `salt` och `privat` finns bara för att proven ska kunna återskapa
// exemplet i RFC 8291 §5. I drift slumpas båda.
export function krypteraNyttolast({ p256dh, auth, text, salt = randomBytes(16), privat = null }) {
  const mottagare = Buffer.from(p256dh, 'base64url')
  if (mottagare.length !== 65 || mottagare[0] !== 0x04) {
    throw new Error('Prenumerationens nyckel har fel form')
  }
  const hemlighet = Buffer.from(auth, 'base64url')
  if (hemlighet.length !== 16) throw new Error('Prenumerationens hemlighet har fel längd')

  const ecdh = createECDH(KURVA)
  let avsändare
  if (privat) {
    ecdh.setPrivateKey(privat)
    avsändare = ecdh.getPublicKey()
  } else {
    avsändare = ecdh.generateKeys()
  }
  const delad = ecdh.computeSecret(mottagare)

  const info = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    mottagare,
    avsändare,
  ])
  const ikm = Buffer.from(hkdfSync('sha256', delad, hemlighet, info, 32))
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16))
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12))

  // Padding-avgränsaren 0x02 markerar sista posten.
  const klartext = Buffer.concat([Buffer.from(text, 'utf8'), Buffer.from([0x02])])
  const chiffer = createCipheriv('aes-128-gcm', cek, nonce)
  const kryptotext = Buffer.concat([chiffer.update(klartext), chiffer.final(), chiffer.getAuthTag()])

  const huvud = Buffer.alloc(21)
  salt.copy(huvud, 0)
  huvud.writeUInt32BE(4096, 16)
  huvud.writeUInt8(avsändare.length, 20)
  return Buffer.concat([huvud, avsändare, kryptotext])
}

export function fingeravtryck(endpoint) {
  return createHash('sha256').update(String(endpoint)).digest('hex')
}

// Skickar ett meddelande till en prenumeration. Returnerar status; 404 och
// 410 betyder att webbläsaren inte längre vill ha något, och då ska
// prenumerationen tas bort.
export async function skickaPush({
  prenumeration,
  nycklar,
  text,
  ttl = 120,
  brådska = 'high',
  ämne = 'ting',
  hämta = fetch,
}) {
  const url = new URL(prenumeration.endpoint)
  if (url.protocol !== 'https:' && url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
    throw new Error('Pushadressen måste vara https')
  }
  const jwt = signeraJwt(nycklar.privat, {
    aud: url.origin,
    exp: Math.floor(Date.now() / 1000) + JWT_TIMMAR * 3600,
    sub: ämne,
  })
  const kropp = krypteraNyttolast({
    p256dh: prenumeration.p256dh,
    auth: prenumeration.auth,
    text,
  })
  const svar = await hämta(url.href, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${jwt}, k=${nycklar.publik}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(kropp.length),
      TTL: String(ttl),
      Urgency: brådska,
    },
    body: kropp,
  })
  return { status: svar.status, borttagen: svar.status === 404 || svar.status === 410 }
}
