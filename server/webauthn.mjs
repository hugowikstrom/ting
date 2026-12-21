// WebAuthn utan bibliotek. ting har inga beroenden, så CBOR-avkodningen,
// COSE-nycklarna och signaturkontrollen är skrivna här.
//
// Det som kontrolleras följer W3C:s verifieringssteg för registrering
// (§7.1) och inloggning (§7.2): klientdatans typ, challenge och origin,
// rpIdHash, flaggan för användarnärvaro och signaturräknaren.
//
// Två algoritmer stöds: ES256 (-7, P-256) och RS256 (-257). ES256 är vad
// telefoner, Windows Hello och säkerhetsnycklar använder; RS256 finns med
// för äldre TPM-baserade Windows Hello. Attesteringen (att tillverkaren
// intygar vilken sorts enhet det är) kontrolleras inte — ting begär
// `attestation: "none"`, precis som Google och de flesta andra, eftersom
// intyget bara säger vilken modell enheten är och inte vem som håller i den.

import { createHash, createPublicKey, verify as kryptoVerifiera } from 'node:crypto'

const MAX_DJUP = 8
const MAX_POSTER = 4096
const MAX_CRED_ID = 1023

export class WebauthnFel extends Error {
  constructor(meddelande) {
    super(meddelande)
    this.name = 'WebauthnFel'
  }
}

function fel(text) {
  throw new WebauthnFel(text)
}

// ——— CBOR ———————————————————————————————————————————————————————————
// Bara det CTAP2:s kanoniska form använder: bestämda längder, inga
// flyttal, inga taggar. Obestämda längder avvisas i stället för att
// tolkas, så en avvikande kodning aldrig kan tolkas på två sätt.

function läsHuvud(buf, pos) {
  if (pos >= buf.length) fel('CBOR tar slut mitt i')
  const byte = buf[pos]
  const major = byte >> 5
  const info = byte & 31
  if (info < 24) return { major, värde: info, nästa: pos + 1 }
  if (info === 24) {
    if (pos + 2 > buf.length) fel('CBOR tar slut mitt i')
    return { major, värde: buf[pos + 1], nästa: pos + 2 }
  }
  if (info === 25) {
    if (pos + 3 > buf.length) fel('CBOR tar slut mitt i')
    return { major, värde: buf.readUInt16BE(pos + 1), nästa: pos + 3 }
  }
  if (info === 26) {
    if (pos + 5 > buf.length) fel('CBOR tar slut mitt i')
    return { major, värde: buf.readUInt32BE(pos + 1), nästa: pos + 5 }
  }
  if (info === 27) {
    if (pos + 9 > buf.length) fel('CBOR tar slut mitt i')
    const stor = buf.readBigUInt64BE(pos + 1)
    if (stor > BigInt(Number.MAX_SAFE_INTEGER)) fel('CBOR-tal för stort')
    return { major, värde: Number(stor), nästa: pos + 9 }
  }
  if (info === 31) fel('CBOR med obestämd längd stöds inte')
  fel('Ogiltigt CBOR-huvud')
}

function avkodaVid(buf, pos, djup = 0) {
  if (djup > MAX_DJUP) fel('CBOR för djupt nästlat')
  const { major, värde, nästa } = läsHuvud(buf, pos)
  switch (major) {
    case 0:
      return { värde, nästa }
    case 1:
      return { värde: -1 - värde, nästa }
    case 2: {
      if (nästa + värde > buf.length) fel('CBOR-byteföljd tar slut mitt i')
      return { värde: buf.subarray(nästa, nästa + värde), nästa: nästa + värde }
    }
    case 3: {
      if (nästa + värde > buf.length) fel('CBOR-text tar slut mitt i')
      return { värde: buf.toString('utf8', nästa, nästa + värde), nästa: nästa + värde }
    }
    case 4: {
      if (värde > MAX_POSTER || nästa + värde > buf.length) fel('CBOR-lista för lång')
      const lista = []
      let p = nästa
      for (let i = 0; i < värde; i += 1) {
        const post = avkodaVid(buf, p, djup + 1)
        lista.push(post.värde)
        p = post.nästa
      }
      return { värde: lista, nästa: p }
    }
    case 5: {
      if (värde > MAX_POSTER || nästa + värde * 2 > buf.length) fel('CBOR-karta för stor')
      const karta = new Map()
      let p = nästa
      for (let i = 0; i < värde; i += 1) {
        const nyckel = avkodaVid(buf, p, djup + 1)
        const post = avkodaVid(buf, nyckel.nästa, djup + 1)
        if (typeof nyckel.värde !== 'number' && typeof nyckel.värde !== 'string') {
          fel('CBOR-nyckel av okänd typ')
        }
        if (karta.has(nyckel.värde)) fel('Dubblerad CBOR-nyckel')
        karta.set(nyckel.värde, post.värde)
        p = post.nästa
      }
      return { värde: karta, nästa: p }
    }
    case 7:
      if (värde === 20) return { värde: false, nästa }
      if (värde === 21) return { värde: true, nästa }
      if (värde === 22) return { värde: null, nästa }
      if (värde === 23) return { värde: undefined, nästa }
      return fel('CBOR-flyttal stöds inte')
    default:
      return fel('CBOR-taggar stöds inte')
  }
}

// Avkodar ett helt CBOR-värde och kräver att ingenting ligger kvar efter.
export function avkodaCbor(buf) {
  const { värde, nästa } = avkodaVid(Buffer.from(buf), 0, 0)
  if (nästa !== buf.length) fel('Skräp efter CBOR-värdet')
  return värde
}

// ——— base64url ——————————————————————————————————————————————————————

export function tillBas64Url(buf) {
  return Buffer.from(buf).toString('base64url')
}

export function frånBas64Url(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]*$/.test(text)) fel('Ogiltig base64url')
  return Buffer.from(text, 'base64url')
}

function sha256(data) {
  return createHash('sha256').update(data).digest()
}

// ——— COSE-nycklar ———————————————————————————————————————————————————
// COSE_Key enligt RFC 8152, översatt till en JWK som nodes crypto förstår.
// Bara den publika nyckeln finns i svaret — ingen hemlighet passerar här.

const ALG_ES256 = -7
const ALG_RS256 = -257

function utanInledandeNollor(buf) {
  let i = 0
  while (i < buf.length - 1 && buf[i] === 0) i += 1
  return buf.subarray(i)
}

export function coseTillJwk(cose) {
  if (!(cose instanceof Map)) fel('Publika nyckeln är ingen CBOR-karta')
  const kty = cose.get(1)
  const alg = cose.get(3)
  if (alg !== ALG_ES256 && alg !== ALG_RS256) {
    fel('Enheten erbjuder ingen algoritm som ting stöder')
  }
  if (kty === 2) {
    if (alg !== ALG_ES256) fel('EC2-nyckel med oväntad algoritm')
    if (cose.get(-1) !== 1) fel('Bara kurvan P-256 stöds')
    const x = cose.get(-2)
    const y = cose.get(-3)
    if (!Buffer.isBuffer(x) || !Buffer.isBuffer(y) || x.length !== 32 || y.length !== 32) {
      fel('EC2-nyckeln har fel längd')
    }
    return { alg, jwk: { kty: 'EC', crv: 'P-256', x: tillBas64Url(x), y: tillBas64Url(y) } }
  }
  if (kty === 3) {
    if (alg !== ALG_RS256) fel('RSA-nyckel med oväntad algoritm')
    const n = cose.get(-1)
    const e = cose.get(-2)
    if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e)) fel('RSA-nyckeln saknar delar')
    if (n.length < 256 || n.length > 1024) fel('RSA-nyckeln har orimlig längd')
    return {
      alg,
      jwk: {
        kty: 'RSA',
        n: tillBas64Url(utanInledandeNollor(n)),
        e: tillBas64Url(utanInledandeNollor(e)),
      },
    }
  }
  return fel('Okänd nyckeltyp')
}

function nyckelFrånJwk(jwk) {
  try {
    return createPublicKey({ key: jwk, format: 'jwk' })
  } catch {
    return fel('Den sparade publika nyckeln går inte att läsa')
  }
}

// ES256-signaturen är DER-kodad, RS256 är PKCS#1 v1.5. Båda gör nodes
// inbyggda crypto; ingenting här rör den privata nyckeln, som aldrig
// lämnar enheten.
export function kontrolleraSignatur({ alg, jwk, data, signatur }) {
  const nyckel = nyckelFrånJwk(jwk)
  try {
    if (alg === ALG_ES256) {
      return kryptoVerifiera('sha256', data, { key: nyckel, dsaEncoding: 'der' }, signatur)
    }
    if (alg === ALG_RS256) {
      return kryptoVerifiera('sha256', data, nyckel, signatur)
    }
  } catch {
    return false
  }
  return false
}

// ——— authenticatorData ——————————————————————————————————————————————

export const FLAGGA_UP = 0x01 // användaren var närvarande
export const FLAGGA_UV = 0x04 // användaren verifierades (fingeravtryck, PIN)
export const FLAGGA_BE = 0x08 // nyckeln är säkerhetskopierad
export const FLAGGA_AT = 0x40 // nyckeldata följer med
export const FLAGGA_ED = 0x80 // tillägg följer med

export function tolkaAuthData(buf) {
  const data = Buffer.from(buf)
  if (data.length < 37) fel('authenticatorData är för kort')
  const flaggor = data[32]
  const post = {
    rpIdHash: data.subarray(0, 32),
    flaggor,
    närvarande: Boolean(flaggor & FLAGGA_UP),
    verifierad: Boolean(flaggor & FLAGGA_UV),
    säkerhetskopierad: Boolean(flaggor & FLAGGA_BE),
    räknare: data.readUInt32BE(33),
    credId: null,
    publikNyckel: null,
  }
  let pos = 37
  if (flaggor & FLAGGA_AT) {
    if (data.length < pos + 18) fel('Nyckeldata är avhuggen')
    pos += 16 // aaguid: vilken modell enheten är. Sparas inte.
    const längd = data.readUInt16BE(pos)
    pos += 2
    if (längd === 0 || längd > MAX_CRED_ID || data.length < pos + längd) fel('Nyckel-id har fel längd')
    post.credId = data.subarray(pos, pos + längd)
    pos += längd
    const nyckel = avkodaVid(data, pos, 0)
    post.publikNyckel = nyckel.värde
    pos = nyckel.nästa
  }
  if (flaggor & FLAGGA_ED) {
    // Tillägg används inte, men de måste kunna hoppas över.
    pos = avkodaVid(data, pos, 0).nästa
  }
  if (pos !== data.length) fel('Skräp efter authenticatorData')
  return post
}

// ——— klientdata ————————————————————————————————————————————————————

function tolkaKlientdata(rå, { typ, challenge, origin }) {
  let data
  try {
    data = JSON.parse(Buffer.from(rå).toString('utf8'))
  } catch {
    return fel('Klientdatan är ingen giltig JSON')
  }
  if (data?.type !== typ) fel('Klientdatan gäller något annat')
  // Challenge jämförs som base64url-text. Webbläsaren kodar den utan
  // utfyllnad, men en del äldre klienter tar med den.
  const given = String(data?.challenge ?? '').replace(/=+$/, '')
  if (!given || given !== challenge) fel('Fel eller utgången challenge')
  if (data?.origin !== origin) fel('Inloggningen kom från fel adress')
  if (data?.crossOrigin === true) fel('Inloggning i en inbäddad ram tillåts inte')
  return data
}

// ——— registrering ———————————————————————————————————————————————————

export function kontrolleraRegistrering({
  attestationObject,
  clientDataJSON,
  challenge,
  origin,
  rpId,
}) {
  tolkaKlientdata(clientDataJSON, { typ: 'webauthn.create', challenge, origin })
  const objekt = avkodaCbor(attestationObject)
  if (!(objekt instanceof Map)) fel('attestationObject är ingen CBOR-karta')
  const authData = objekt.get('authData')
  if (!Buffer.isBuffer(authData)) fel('attestationObject saknar authData')
  const tolkad = tolkaAuthData(authData)
  if (!tolkad.rpIdHash.equals(sha256(rpId))) fel('Nyckeln gäller en annan webbplats')
  if (!tolkad.närvarande) fel('Enheten bekräftade ingen användare')
  if (!tolkad.credId || !tolkad.publikNyckel) fel('Svaret saknar den nya nyckeln')
  const { alg, jwk } = coseTillJwk(tolkad.publikNyckel)
  return {
    credId: tillBas64Url(tolkad.credId),
    alg,
    jwk,
    räknare: tolkad.räknare,
    verifierad: tolkad.verifierad,
    säkerhetskopierad: tolkad.säkerhetskopierad,
  }
}

// ——— inloggning —————————————————————————————————————————————————————

export function kontrolleraInloggning({
  authenticatorData,
  clientDataJSON,
  signature,
  challenge,
  origin,
  rpId,
  alg,
  jwk,
  räknare = 0,
}) {
  tolkaKlientdata(clientDataJSON, { typ: 'webauthn.get', challenge, origin })
  const tolkad = tolkaAuthData(authenticatorData)
  if (!tolkad.rpIdHash.equals(sha256(rpId))) fel('Nyckeln gäller en annan webbplats')
  if (!tolkad.närvarande) fel('Enheten bekräftade ingen användare')
  const underlag = Buffer.concat([Buffer.from(authenticatorData), sha256(Buffer.from(clientDataJSON))])
  if (!kontrolleraSignatur({ alg, jwk, data: underlag, signatur: Buffer.from(signature) })) {
    fel('Signaturen stämmer inte')
  }
  // Räknaren ska gå framåt. Enheter som alltid skickar noll (de flesta
  // passkeys i molnet) har ingen räknare alls, och då finns inget att
  // jämföra — men börjar den räkna får den aldrig gå bakåt.
  if ((tolkad.räknare > 0 || räknare > 0) && tolkad.räknare <= räknare) {
    fel('Nyckelns räknare gick inte framåt — enheten kan vara kopierad')
  }
  return {
    räknare: tolkad.räknare,
    verifierad: tolkad.verifierad,
    säkerhetskopierad: tolkad.säkerhetskopierad,
  }
}
