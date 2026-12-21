// De tre nya vägarna in i ting, vid sidan av mejllänken och kontorets
// lösenord:
//
//   1. passkey     — telefonens fingeravtryck eller ansikte i stället för
//                    lösenord. Verifieringen ligger i webauthn.mjs.
//   2. godkännande — en fråga till ting på telefonen: "Logga in på X nu?"
//                    Skickas med webbpush, se webbpush.mjs.
//   3. sms         — en engångskod till ett bekräftat nummer. Själva
//                    utskicket görs av ett utbytbart lager, se sms.mjs.
//
// Modulen äger lagringen och reglerna. Rutterna och sessionerna ligger kvar
// i auth.mjs, som också sätter hastighetsspärrarna.
//
// Ingenting hemligt sparas: av en passkey bara nyckel-id, den publika
// nyckeln och räknaren; av en enhet dess pushadress (som behövs för att
// kunna skicka) och av SMS-vägen själva numret (som behövs för att kunna
// ringa ut). Inget av det skrivs någonsin i en logg.

import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { join } from 'node:path'
import { lasJson, saneraEnkelText, serialisera, skrivJson } from './lagring.mjs'
import { fingeravtryck, skickaPush, vapidNycklar } from './webbpush.mjs'
import {
  kontrolleraInloggning,
  kontrolleraRegistrering,
  tillBas64Url,
} from './webauthn.mjs'

// Frågan till telefonen upphör att gälla efter två minuter.
export const GODKÄNNANDE_MS = 2 * 60 * 1000
// En engångskod i ett SMS gäller i fem minuter.
export const SMS_MS = 5 * 60 * 1000
const CHALLENGE_MS = 5 * 60 * 1000
const MAX_PASSKEYS = 20
const MAX_PUSHENHETER = 10
const MAX_CHALLENGE = 500
const MAX_ÖPPNA_FRÅGOR = 3
const MAX_SMS_FÖRSÖK = 5

function nu() {
  return Date.now()
}

function sha256(text) {
  return createHash('sha256').update(String(text)).digest('hex')
}

// Jämför två koder utan att läckta tider avslöjar hur många tecken som stämde.
function lika(a, b) {
  const x = Buffer.from(String(a))
  const y = Buffer.from(String(b))
  return x.length === y.length && timingSafeEqual(x, y)
}

export function webblasareFrånAgent(agent) {
  const text = String(agent ?? '')
  const namn = /Edg\//.test(text) ? 'Edge'
    : /OPR\/|Opera/.test(text) ? 'Opera'
    : /Firefox\//.test(text) ? 'Firefox'
    : /Chrome\//.test(text) ? 'Chrome'
    : /Safari\//.test(text) ? 'Safari'
    : ''
  const system = /Android/.test(text) ? 'Android'
    : /iPhone|iPad|iPod/.test(text) ? 'iOS'
    : /Mac OS X|Macintosh/.test(text) ? 'Mac'
    : /Windows/.test(text) ? 'Windows'
    : /Linux/.test(text) ? 'Linux'
    : ''
  if (!namn && !system) return 'okänd webbläsare'
  if (!system) return namn
  return namn ? `${namn} på ${system}` : system
}

// Ingen uppslagstjänst anropas — ting frågar aldrig någon utomstående var en
// besökare finns. Privata adresser känns igen, övriga visas som de är.
export function platsFrånIp(ip) {
  const adress = String(ip ?? '')
  if (['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(adress)) return 'den här datorn'
  const v4 = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(adress)
  if (v4) {
    const a = Number(v4[1])
    const b = Number(v4[2])
    if (a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)) {
      return 'samma nätverk'
    }
  }
  if (/^(fd|fe80)/i.test(adress)) return 'samma nätverk'
  return adress || 'okänd plats'
}

// Fyra siffror som visas både där man loggar in och i frågan på telefonen.
// Stämmer de inte överens är det någon annan som försöker.
function kontrollkod() {
  return String(randomBytes(4).readUInt32BE() % 10000).padStart(4, '0')
}

function smskod() {
  return String(randomBytes(4).readUInt32BE() % 1_000_000).padStart(6, '0')
}

// E.164 med plus och 8–15 siffror. Vi normaliserar bort mellanslag och
// bindestreck så att samma nummer alltid ser likadant ut.
export function normaliseraNummer(värde) {
  const text = String(värde ?? '').replace(/[\s\-().]/g, '')
  if (!/^\+[1-9]\d{7,14}$/.test(text)) return null
  return text
}

export function maskeraNummer(nummer) {
  const text = String(nummer ?? '')
  if (text.length < 4) return ''
  return `••• ${text.slice(-4)}`
}

export function skapaInloggningsvagar({
  dataDir,
  skickaSms = null,
  smsPåslaget = false,
  push = skickaPush,
  // Livslängderna är inställbara bara för att proven ska kunna visa att en
  // fråga och en kod faktiskt upphör att gälla.
  godkannandeMs = GODKÄNNANDE_MS,
  smsMs = SMS_MS,
}) {
  const passkeyFil = join(dataDir, 'passkeys.json')
  const pushFil = join(dataDir, 'pushenheter.json')
  const smsFil = join(dataDir, 'sms-nummer.json')
  const challenges = new Map()
  // Avsändaren i VAPID-intyget. auth.mjs sätter den till serverns publika
  // adress när den är känd.
  let pushÄmne = 'mailto:ting@localhost'
  function sättPushÄmne(värde) {
    pushÄmne = värde
  }
  const frågor = new Map()
  const smsKoder = new Map()

  async function läsKarta(fil) {
    const data = await lasJson(fil, {})
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
  }

  // ——— challenges ————————————————————————————————————————————————

  function skapaChallenge(syfte, anvandareId = null) {
    const tid = nu()
    for (const [nyckel, post] of challenges) if (tid > post.utgång) challenges.delete(nyckel)
    // Taket hindrar att någon fyller minnet med obesvarade challenges.
    if (challenges.size >= MAX_CHALLENGE) {
      const äldst = [...challenges.entries()].sort((a, b) => a[1].utgång - b[1].utgång)[0]
      if (äldst) challenges.delete(äldst[0])
    }
    const challenge = randomBytes(32).toString('base64url')
    challenges.set(challenge, { syfte, anvandareId, utgång: tid + CHALLENGE_MS })
    return challenge
  }

  // En challenge gäller en gång. Det är det som gör att ett upprepat svar
  // från en avlyssnad inloggning inte kan användas igen.
  function taChallenge(challenge, syfte) {
    const post = challenges.get(challenge)
    if (!post) return null
    challenges.delete(challenge)
    if (post.syfte !== syfte || nu() > post.utgång) return null
    return post
  }

  // ——— passkeys ——————————————————————————————————————————————————

  function publikPasskey(credId, post) {
    return {
      id: credId,
      namn: post.namn,
      skapad: post.skapad,
      senast: post.senast ?? null,
      sakerhetskopierad: Boolean(post.sakerhetskopierad),
      transporter: Array.isArray(post.transporter) ? post.transporter : [],
    }
  }

  async function listaPasskeys(anvandareId) {
    const alla = await läsKarta(passkeyFil)
    return Object.entries(alla)
      .filter(([, post]) => post.anvandareId === anvandareId)
      .sort((a, b) => b[1].skapad - a[1].skapad)
      .map(([credId, post]) => publikPasskey(credId, post))
  }

  async function startaPasskeyRegistrering(anvandare) {
    const alla = await läsKarta(passkeyFil)
    const egna = Object.entries(alla).filter(([, post]) => post.anvandareId === anvandare.id)
    return {
      challenge: skapaChallenge('registrera', anvandare.id),
      // Enheter som redan har en nyckel för kontot ska inte lägga till en till.
      uteslut: egna.map(([credId, post]) => ({
        id: credId,
        transporter: Array.isArray(post.transporter) ? post.transporter : [],
      })),
      anvandare: {
        id: Buffer.from(anvandare.id, 'utf8').toString('base64url'),
        namn: anvandare.epost,
        visningsnamn: anvandare.namn || anvandare.epost,
      },
      fullt: egna.length >= MAX_PASSKEYS,
    }
  }

  async function sparaPasskey({ anvandare, svar, namn, transporter, origin, rpId }) {
    const challenge = läsChallengeUrKlientdata(svar?.clientDataJSON)
    const post = challenge && taChallenge(challenge, 'registrera')
    if (!post || post.anvandareId !== anvandare.id) {
      const fel = new Error('Registreringen tog för lång tid. Försök igen.')
      fel.status = 400
      throw fel
    }
    const kontrollerad = kontrolleraRegistrering({
      attestationObject: Buffer.from(String(svar?.attestationObject ?? ''), 'base64url'),
      clientDataJSON: Buffer.from(String(svar?.clientDataJSON ?? ''), 'base64url'),
      challenge,
      origin,
      rpId,
    })
    return serialisera('passkeys', async () => {
      const alla = await läsKarta(passkeyFil)
      if (alla[kontrollerad.credId]) {
        const fel = new Error('Den här enheten har redan en passkey här.')
        fel.status = 409
        throw fel
      }
      const egna = Object.entries(alla).filter(([, p]) => p.anvandareId === anvandare.id)
      if (egna.length >= MAX_PASSKEYS) {
        const fel = new Error(`Högst ${MAX_PASSKEYS} passkeys per konto. Ta bort en först.`)
        fel.status = 409
        throw fel
      }
      alla[kontrollerad.credId] = {
        anvandareId: anvandare.id,
        alg: kontrollerad.alg,
        jwk: kontrollerad.jwk,
        raknare: kontrollerad.räknare,
        namn: saneraEnkelText(namn, 60) || 'Namnlös enhet',
        skapad: nu(),
        senast: null,
        sakerhetskopierad: kontrollerad.säkerhetskopierad,
        transporter: Array.isArray(transporter)
          ? transporter.map((t) => saneraEnkelText(t, 20)).filter(Boolean).slice(0, 6)
          : [],
      }
      await skrivJson(passkeyFil, alla)
      return publikPasskey(kontrollerad.credId, alla[kontrollerad.credId])
    })
  }

  async function bytNamnPasskey(anvandareId, credId, namn) {
    return serialisera('passkeys', async () => {
      const alla = await läsKarta(passkeyFil)
      const post = alla[credId]
      if (!post || post.anvandareId !== anvandareId) return null
      post.namn = saneraEnkelText(namn, 60) || 'Namnlös enhet'
      await skrivJson(passkeyFil, alla)
      return publikPasskey(credId, post)
    })
  }

  async function taBortPasskey(anvandareId, credId) {
    return serialisera('passkeys', async () => {
      const alla = await läsKarta(passkeyFil)
      const post = alla[credId]
      if (!post || post.anvandareId !== anvandareId) return false
      delete alla[credId]
      await skrivJson(passkeyFil, alla)
      return true
    })
  }

  function startaPasskeyInloggning() {
    return { challenge: skapaChallenge('inloggning') }
  }

  // Verifierar ett inloggningssvar och returnerar vilket konto nyckeln hör
  // till. Anroparen skapar sessionen.
  async function lösInPasskey({ id, svar, origin, rpId }) {
    const credId = String(id ?? '')
    const alla = await läsKarta(passkeyFil)
    const post = alla[credId]
    const challenge = läsChallengeUrKlientdata(svar?.clientDataJSON)
    const challengePost = challenge && taChallenge(challenge, 'inloggning')
    if (!challengePost) {
      const fel = new Error('Inloggningen tog för lång tid. Försök igen.')
      fel.status = 400
      throw fel
    }
    if (!post) {
      const fel = new Error('Nyckeln är inte känd här.')
      fel.status = 401
      throw fel
    }
    // userHandle är kontots id. Skickar enheten med det ska det stämma.
    const handle = svar?.userHandle
      ? Buffer.from(String(svar.userHandle), 'base64url').toString('utf8')
      : null
    if (handle && handle !== post.anvandareId) {
      const fel = new Error('Nyckeln hör till ett annat konto.')
      fel.status = 401
      throw fel
    }
    const kontrollerad = kontrolleraInloggning({
      authenticatorData: Buffer.from(String(svar?.authenticatorData ?? ''), 'base64url'),
      clientDataJSON: Buffer.from(String(svar?.clientDataJSON ?? ''), 'base64url'),
      signature: Buffer.from(String(svar?.signature ?? ''), 'base64url'),
      challenge,
      origin,
      rpId,
      alg: post.alg,
      jwk: post.jwk,
      räknare: post.raknare ?? 0,
    })
    await serialisera('passkeys', async () => {
      const färska = await läsKarta(passkeyFil)
      if (!färska[credId]) return
      färska[credId].raknare = kontrollerad.räknare
      färska[credId].senast = nu()
      färska[credId].sakerhetskopierad = kontrollerad.säkerhetskopierad
      await skrivJson(passkeyFil, färska)
    })
    return { anvandareId: post.anvandareId, verifierad: kontrollerad.verifierad }
  }

  // ——— enheter för frågan till telefonen ————————————————————————

  function publikEnhet(id, post) {
    return {
      id,
      namn: post.namn,
      webblasare: post.webblasare,
      skapad: post.skapad,
      senast: post.senast ?? null,
    }
  }

  async function nyckel() {
    return (await vapidNycklar(dataDir)).publik
  }

  async function listaEnheter(anvandareId) {
    const alla = await läsKarta(pushFil)
    return Object.entries(alla)
      .filter(([, post]) => post.anvandareId === anvandareId)
      .sort((a, b) => b[1].skapad - a[1].skapad)
      .map(([id, post]) => publikEnhet(id, post))
  }

  async function finnsNågonEnhet() {
    const alla = await läsKarta(pushFil)
    return Object.keys(alla).length > 0
  }

  async function sparaEnhet({ anvandare, endpoint, p256dh, auth, namn, agent }) {
    let url
    try {
      url = new URL(String(endpoint))
    } catch {
      const fel = new Error('Enhetens pushadress är ogiltig.')
      fel.status = 400
      throw fel
    }
    if (!['https:', 'http:'].includes(url.protocol)) {
      const fel = new Error('Enhetens pushadress är ogiltig.')
      fel.status = 400
      throw fel
    }
    if (Buffer.from(String(p256dh ?? ''), 'base64url').length !== 65 ||
        Buffer.from(String(auth ?? ''), 'base64url').length !== 16) {
      const fel = new Error('Enhetens nycklar har fel form.')
      fel.status = 400
      throw fel
    }
    const id = fingeravtryck(url.href)
    return serialisera('pushenheter', async () => {
      const alla = await läsKarta(pushFil)
      const egna = Object.entries(alla)
        .filter(([nyckeln, post]) => post.anvandareId === anvandare.id && nyckeln !== id)
        .sort((a, b) => a[1].skapad - b[1].skapad)
      while (egna.length >= MAX_PUSHENHETER) delete alla[egna.shift()[0]]
      alla[id] = {
        anvandareId: anvandare.id,
        endpoint: url.href,
        p256dh: String(p256dh),
        auth: String(auth),
        namn: saneraEnkelText(namn, 60) || 'Den här enheten',
        webblasare: webblasareFrånAgent(agent),
        skapad: alla[id]?.skapad ?? nu(),
        senast: alla[id]?.senast ?? null,
      }
      await skrivJson(pushFil, alla)
      return publikEnhet(id, alla[id])
    })
  }

  async function taBortEnhet(anvandareId, id) {
    return serialisera('pushenheter', async () => {
      const alla = await läsKarta(pushFil)
      const post = alla[id]
      if (!post || post.anvandareId !== anvandareId) return false
      delete alla[id]
      await skrivJson(pushFil, alla)
      return true
    })
  }

  async function glömEnheter(ider) {
    if (!ider.length) return
    await serialisera('pushenheter', async () => {
      const alla = await läsKarta(pushFil)
      let ändrat = false
      for (const id of ider) {
        if (alla[id]) {
          delete alla[id]
          ändrat = true
        }
      }
      if (ändrat) await skrivJson(pushFil, alla)
    })
  }

  // ——— frågan: "Logga in på X nu?" ————————————————————————————

  function publikFråga(post) {
    return {
      fraga: post.fraga,
      kontrollkod: post.kontrollkod,
      plats: post.plats,
      ip: post.ip,
      webblasare: post.webblasare,
      skapad: post.skapad,
      utgang: post.utgång,
      status: aktuellStatus(post),
    }
  }

  function aktuellStatus(post) {
    if (post.status === 'vantar' && nu() > post.utgång) return 'utgangen'
    return post.status
  }

  function städaFrågor() {
    const tid = nu()
    for (const [id, post] of frågor) {
      // Besvarade frågor ligger kvar en stund så att webbläsaren hinner
      // hämta svaret, sedan försvinner de.
      if (tid > post.utgång + godkannandeMs) frågor.delete(id)
    }
  }

  async function begärGodkännande({ anvandare, ip, agent }) {
    städaFrågor()
    const enheter = (await läsKarta(pushFil))
    const egna = Object.entries(enheter).filter(([, post]) => post.anvandareId === anvandare.id)
    if (!egna.length) return { finns: false }

    const öppna = [...frågor.values()].filter(
      (post) => post.anvandareId === anvandare.id && aktuellStatus(post) === 'vantar',
    )
    if (öppna.length >= MAX_ÖPPNA_FRÅGOR) {
      const fel = new Error('Det finns redan en obesvarad fråga på telefonen. Svara på den först.')
      fel.status = 429
      throw fel
    }

    const tid = nu()
    const post = {
      // Hemligheten som löser ut sessionen hålls bara av webbläsaren som
      // frågade. Telefonen får ett eget, kortare id — då kan ett läckt
      // pushmeddelande aldrig i sig ge någon en session.
      id: randomBytes(32).toString('base64url'),
      fraga: randomUUID(),
      anvandareId: anvandare.id,
      kontrollkod: kontrollkod(),
      ip,
      plats: platsFrånIp(ip),
      webblasare: webblasareFrånAgent(agent),
      skapad: tid,
      utgång: tid + godkannandeMs,
      status: 'vantar',
    }
    frågor.set(post.id, post)
    frågor.set(post.fraga, post)

    const nycklarna = await vapidNycklar(dataDir)
    const text = JSON.stringify({
      typ: 'godkannande',
      fraga: post.fraga,
      kontrollkod: post.kontrollkod,
      plats: post.plats,
      webblasare: post.webblasare,
      utgang: post.utgång,
    })
    const borttagna = []
    let nådda = 0
    await Promise.all(egna.map(async ([id, enhet]) => {
      try {
        const svar = await push({
          prenumeration: enhet,
          nycklar: nycklarna,
          text,
          ttl: Math.max(1, Math.floor(godkannandeMs / 1000)),
          ämne: pushÄmne,
        })
        if (svar.borttagen) borttagna.push(id)
        else nådda += 1
      } catch {
        // En enhet som inte går att nå ska inte stoppa de andra. Felet
        // loggas inte: pushadressen är en hemlighet.
      }
    }))
    await glömEnheter(borttagna)
    if (!nådda) {
      frågor.delete(post.id)
      frågor.delete(post.fraga)
      return { finns: false }
    }
    return {
      finns: true,
      id: post.id,
      kontrollkod: post.kontrollkod,
      utgang: post.utgång,
      enheter: nådda,
    }
  }

  function läsFrågaMedId(id) {
    städaFrågor()
    const post = frågor.get(String(id ?? ''))
    if (!post || post.id !== String(id)) return null
    return post
  }

  function läsFrågaFörTelefon(fraga, anvandareId) {
    städaFrågor()
    const post = frågor.get(String(fraga ?? ''))
    if (!post || post.fraga !== String(fraga) || post.anvandareId !== anvandareId) return null
    return post
  }

  function öppnaFrågor(anvandareId) {
    städaFrågor()
    const sedda = new Set()
    const ut = []
    for (const post of frågor.values()) {
      if (sedda.has(post.fraga) || post.anvandareId !== anvandareId) continue
      sedda.add(post.fraga)
      if (aktuellStatus(post) !== 'vantar') continue
      ut.push(publikFråga(post))
    }
    return ut.sort((a, b) => b.skapad - a.skapad)
  }

  function svaraPåFråga(fraga, anvandareId, svar) {
    const post = läsFrågaFörTelefon(fraga, anvandareId)
    if (!post) return null
    if (aktuellStatus(post) !== 'vantar') return publikFråga(post)
    // Ett nekande spärrar just det här inloggningsförsöket för gott.
    post.status = svar === 'godkann' ? 'godkand' : 'nekad'
    post.besvarad = nu()
    return publikFråga(post)
  }

  // Status hämtas av webbläsaren som väntar. Ett godkännande kan bara
  // hämtas en gång; sedan är frågan förbrukad.
  function hämtaSvar(id) {
    const post = läsFrågaMedId(id)
    if (!post) return { status: 'okand' }
    const status = aktuellStatus(post)
    if (status !== 'godkand') return { status }
    frågor.delete(post.id)
    frågor.delete(post.fraga)
    return { status, anvandareId: post.anvandareId }
  }

  // ——— SMS ————————————————————————————————————————————————————————

  async function läsNummer(anvandareId) {
    const alla = await läsKarta(smsFil)
    return alla[anvandareId] ?? null
  }

  async function sparaNummer(anvandareId, nummer) {
    return serialisera('sms-nummer', async () => {
      const alla = await läsKarta(smsFil)
      alla[anvandareId] = { nummer, verifierad: nu(), andrad: nu() }
      await skrivJson(smsFil, alla)
      return alla[anvandareId]
    })
  }

  async function taBortNummer(anvandareId) {
    return serialisera('sms-nummer', async () => {
      const alla = await läsKarta(smsFil)
      if (!alla[anvandareId]) return false
      delete alla[anvandareId]
      await skrivJson(smsFil, alla)
      return true
    })
  }

  function städaKoder() {
    const tid = nu()
    for (const [id, post] of smsKoder) if (tid > post.utgång) smsKoder.delete(id)
  }

  // Ett SMS med engångskod. `syfte` är antingen att bekräfta ett nytt nummer
  // eller att logga in. Koden står aldrig i svaret och aldrig i en logg.
  async function skickaKod({ anvandareId, nummer, syfte, text }) {
    if (!smsPåslaget || !skickaSms) {
      const fel = new Error('SMS är inte påslaget på den här servern.')
      fel.status = 503
      throw fel
    }
    städaKoder()
    const kod = smskod()
    const id = randomBytes(24).toString('base64url')
    smsKoder.set(id, {
      kod,
      syfte,
      anvandareId,
      nummer,
      försök: 0,
      utgång: nu() + smsMs,
    })
    await skickaSms({ nummer, text: text(kod) })
    return { id, utgang: nu() + smsMs }
  }

  // Koden gäller en gång. Fem felaktiga försök bränner den.
  function lösInKod(id, kod, syfte) {
    städaKoder()
    const post = smsKoder.get(String(id ?? ''))
    if (!post || post.syfte !== syfte) return { fel: 'Koden gäller inte längre. Be om en ny.' }
    if (nu() > post.utgång) {
      smsKoder.delete(String(id))
      return { fel: 'Koden gäller inte längre. Be om en ny.' }
    }
    const given = saneraEnkelText(kod, 10)
    if (!lika(given, post.kod)) {
      post.försök += 1
      if (post.försök >= MAX_SMS_FÖRSÖK) {
        smsKoder.delete(String(id))
        return { fel: 'För många felaktiga koder. Be om en ny.' }
      }
      return { fel: 'Fel kod. Försök igen.' }
    }
    smsKoder.delete(String(id))
    return { anvandareId: post.anvandareId, nummer: post.nummer }
  }

  function stäng() {
    challenges.clear()
    frågor.clear()
    smsKoder.clear()
  }

  return {
    // passkeys
    listaPasskeys,
    startaPasskeyRegistrering,
    sparaPasskey,
    bytNamnPasskey,
    taBortPasskey,
    startaPasskeyInloggning,
    lösInPasskey,
    // enheter och frågan
    nyckel,
    listaEnheter,
    finnsNågonEnhet,
    sparaEnhet,
    taBortEnhet,
    begärGodkännande,
    läsFrågaFörTelefon,
    öppnaFrågor,
    svaraPåFråga,
    hämtaSvar,
    publikFråga,
    sättPushÄmne,
    // sms
    läsNummer,
    sparaNummer,
    taBortNummer,
    skickaKod,
    lösInKod,
    stäng,
  }
}

// Klientdatan bär challenge:n. Den läses här för att kunna slå upp vilken
// challenge svaret gäller — själva kontrollen att den stämmer görs sedan i
// webauthn.mjs mot samma värde, så ingenting godtas på den här grunden.
function läsChallengeUrKlientdata(bas64) {
  try {
    const data = JSON.parse(Buffer.from(String(bas64 ?? ''), 'base64url').toString('utf8'))
    const challenge = String(data?.challenge ?? '').replace(/=+$/, '')
    return /^[A-Za-z0-9_-]{16,128}$/.test(challenge) ? challenge : null
  } catch {
    return null
  }
}

export { sha256 as hashText, tillBas64Url }
