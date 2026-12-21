// Inloggning för den gemensamma arbetsytan. Sessioner ligger i minnet och
// lösenord hashas med scrypt. Alla inloggade ser samma data; sessionen avgör
// bara vem som är inloggad och används för författare och "skapad av".

import { kontrolleraOrigin as giltigtUrsprung } from './origin.mjs'
import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto'
import { promisify } from 'node:util'
import {
  hittaAnvandareViaEpost,
  lasAnvandare,
  listaAnvandare,
  publikAnvandare,
  skapaAnvandare,
  sparaAnvandare,
} from './personer.mjs'
import { join } from 'node:path'
import { lasJson, normaliseraEpost, saneraEnkelText, serialisera, skrivJson } from './lagring.mjs'
import { lasKropp, svara, SÄKERHETS_HUVUDEN } from './hjalp.mjs'
import { mejlInställningar, skicka as skickaBrev } from './smtp.mjs'
import { skicka as skickaSmsUt, smsInställningar } from './sms.mjs'
import { WebauthnFel } from './webauthn.mjs'
import {
  GODKÄNNANDE_MS,
  SMS_MS,
  maskeraNummer,
  normaliseraNummer,
  skapaInloggningsvagar,
} from './inloggningsvagar.mjs'

const scrypt = promisify(scryptCallback)
const COOKIE = 'ting_session'
const IDLE_MS = 7 * 24 * 60 * 60 * 1000
const MAX_MS = 30 * 24 * 60 * 60 * 1000
const FÖNSTER_MS = 15 * 60 * 1000
const MAX_PER_EPOST = 8
const MAX_PER_IP = 30
// Inloggningslänkar: högst så här många begärda per IP-adress och timme.
const LÄNK_FÖNSTER_MS = 60 * 60 * 1000
const LÄNKAR_PER_IP = 3

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 }

// Domänbaserad gruppåtkomst (simulerad e-postverifiering — se
// hanteraOffentlig nedan): en verifierad @nattviken.com-adress blir
// automatiskt medlem i theoffice-gruppen. Inget riktigt mejl skickas;
// koden returneras direkt i svaret på "begär"-anropet, markerat som
// demo-läge, för att visa flödet utan extern infrastruktur.
const DOMÄN_GRUPPER = { 'nattviken.com': 'theoffice' }
const KOD_TTL_MS = 10 * 60 * 1000

// Inloggningslänk: man anger bara sin e-post, får en engångslänk och blir
// inloggad. Enheten som öppnade länken blir "känd" och loggas in igen av sig
// själv, även efter en omstart (sessionerna ligger ju bara i minnet).
const LÄNK_TTL_MS = 15 * 60 * 1000
const ENHET_COOKIE = 'ting_enhet'
const ENHET_MS = 180 * 24 * 60 * 60 * 1000
const MAX_ENHETER_PER_ANVANDARE = 20

// Samma lokala utvecklingsrelä (Mailpit) som redan används av tunnelo/
// aiserver-projektet på den här maskinen — mail skickas "på riktigt" över
// SMTP men fastnar lokalt och lämnar aldrig datorn. Övrigt i ting är
// medvetet nollberoende-kod (se smtp.mjs), så det här kräver ingen ny
// npm-paket. Går att peka om via miljövariabler om relän flyttar.
const MEJL = mejlInställningar()
const kontrolleraOrigin = req => giltigtUrsprung(req, MEJL.publikUrl)
const SMTP_FRÅN = MEJL.från

// Alla utskick härifrån går samma väg: lokalt relä som standard, riktig
// mejlserver med kryptering och inloggning när ~/.config/ting/mejl.env finns.
function skickaUt({ till, ämne, text }) {
  return skickaBrev(MEJL, { till, ämne, text })
}

export async function hashLosenord(losenord) {
  const salt = randomBytes(16)
  const hash = await scrypt(String(losenord), salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
  })
  return [
    'scrypt',
    SCRYPT.N,
    SCRYPT.r,
    SCRYPT.p,
    salt.toString('base64url'),
    hash.toString('base64url'),
  ].join('$')
}

export async function verifieraLosenord(losenord, lagrad) {
  const delar = String(lagrad ?? '').split('$')
  if (delar.length !== 6 || delar[0] !== 'scrypt') return false
  const [, n, r, p, saltText, hashText] = delar
  try {
    const salt = Buffer.from(saltText, 'base64url')
    const förväntad = Buffer.from(hashText, 'base64url')
    const beräknad = await scrypt(String(losenord), salt, förväntad.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    })
    return förväntad.length === beräknad.length && timingSafeEqual(förväntad, beräknad)
  } catch {
    return false
  }
}

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function parseCookies(req) {
  const ut = new Map()
  const rå = req.headers.cookie
  if (!rå) return ut
  for (const del of String(rå).split(';')) {
    const lika = del.indexOf('=')
    if (lika < 0) continue
    const namn = del.slice(0, lika).trim()
    if (!namn) continue
    try {
      ut.set(namn, decodeURIComponent(del.slice(lika + 1).trim()))
    } catch {
      // En trasig cookie ska inte stoppa requesten.
    }
  }
  return ut
}

function ärSäker(req) {
  return Boolean(
    req.socket?.encrypted ||
    String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() === 'https' ||
    process.env.TING_SECURE_COOKIE === '1',
  )
}

function cookie(namn, värde, { maxAge, secure }) {
  return `${namn}=${encodeURIComponent(värde)}; Path=/; HttpOnly; SameSite=Lax; ` +
    `Max-Age=${maxAge}${secure ? '; Secure' : ''}`
}

function svaraMedCookie(res, status, kropp, setCookie) {
  const data = JSON.stringify(kropp)
  res.writeHead(status, {
    ...SÄKERHETS_HUVUDEN,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
    'Set-Cookie': setCookie,
  })
  res.end(data)
}

function tomMedCookie(res, status, setCookie) {
  res.writeHead(status, {
    ...SÄKERHETS_HUVUDEN,
    'Cache-Control': 'no-store',
    'Set-Cookie': setCookie,
  })
  res.end()
}

function omdirigera(res, plats) {
  res.writeHead(302, {
    ...SÄKERHETS_HUVUDEN,
    Location: plats,
    'Cache-Control': 'no-store',
  })
  res.end()
}

// Spärrarna mot lösenordsgissning och mot att mejla runt nycklas på den här
// adressen. X-Forwarded-For sätter vem som helst själv, så den litar vi bara
// på när anropet kommer från den egna maskinen, alltså från den omvända
// proxyn (samma avvägning som X-Forwarded-Host i origin.mjs). Proxyn lägger
// sitt led SIST, så det ledet är klientens adress; allt innan kan vara påhittat.
function klientIp(req) {
  const direkt = req.socket?.remoteAddress || 'okänd'
  if (!ärLoopback(req)) return direkt
  const led = String(req.headers['x-forwarded-for'] ?? '')
    .split(',')
    .map((del) => del.trim())
    .filter(Boolean)
  return led.at(-1) ?? direkt
}

function ärLoopback(req) {
  const adress = String(req.socket?.remoteAddress ?? '')
  return adress === '127.0.0.1' ||
    adress === '::1' ||
    adress === '::ffff:127.0.0.1'
}

function normaliseraNasta(varde) {
  if (typeof varde !== 'string') return '/'
  if (!varde.startsWith('/') || varde.startsWith('//')) return '/'
  if (varde.includes('\\')) return '/'
  try {
    const url = new URL(varde, 'http://ting.invalid')
    if (url.origin !== 'http://ting.invalid') return '/'
    return `${url.pathname}${url.search}`
  } catch {
    return '/'
  }
}

export function skapaAuth({
  dataDir,
  demo = false,
  testAnvandare = null,
  skicka = skickaUt,
  länkarPerIp = Number(process.env.TING_LANKAR_PER_IP) || LÄNKAR_PER_IP,
  klientLösenHash = MEJL.klientLösenHash,
  // SMS-vägen. Proven skickar in en egen låtsasleverantör; i drift går det
  // genom sms.mjs till den tjänst som ställts in i mejl.env.
  smsInställning = smsInställningar(),
  skickaSms = null,
  // Webbpush. Går att byta ut i proven så att ingenting lämnar maskinen.
  push = undefined,
  // Livslängder, inställbara för proven.
  godkannandeMs = undefined,
  smsMs = undefined,
} = {}) {
  const smsVäg = skickaSms
    ? { påslaget: true, skicka: skickaSms }
    : {
      påslaget: Boolean(smsInställning?.påslaget),
      skicka: ({ nummer, text }) => skickaSmsUt(smsInställning, { nummer, text }),
    }
  const vagar = skapaInloggningsvagar({
    dataDir,
    smsPåslaget: smsVäg.påslaget,
    skickaSms: smsVäg.skicka,
    ...(push ? { push } : {}),
    ...(godkannandeMs ? { godkannandeMs } : {}),
    ...(smsMs ? { smsMs } : {}),
  })
  vagar.sättPushÄmne(MEJL.publikUrl || `mailto:${SMTP_FRÅN}`)
  const utskick = new Map()
  const länkbegäran = new Map()
  const sessioner = new Map()
  const misslyckanden = new Map()
  const verifieringskoder = new Map()
  const länkar = new Map()
  // Vem som får skapa konto med bara sin e-post. Arbetsytan är gemensam —
  // alla inloggade ser allt — så standard är bara kända domäner.
  //   av       ingen självregistrering, länken fungerar bara för befintliga konton
  //   domaner  nya konton för adresser på kända domäner (standard)
  //   oppen    vem som helst med en e-postadress (standard i demokopian)
  const valdRegistrering = process.env.TING_REGISTRERING ?? MEJL.registrering
  const registrering = ['av', 'domaner', 'oppen'].includes(valdRegistrering)
    ? valdRegistrering
    : demo ? 'oppen' : 'domaner'
  const regDomäner = new Set([
    ...Object.keys(DOMÄN_GRUPPER),
    ...String(process.env.TING_REG_DOMANER ?? MEJL.regDomäner ?? '').split(',').map((d) => d.trim().toLowerCase()).filter(Boolean),
  ])
  const enhetsFil = join(dataDir, 'enheter.json')
  const mejlFångas = skicka === skickaUt && MEJL.fångas

  async function läsEnheter() {
    const data = await lasJson(enhetsFil, {})
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
  }

  // Bara hashen av enhetens hemlighet sparas, precis som för sessioner.
  async function kommIhågEnhet(anvandare, req) {
    const token = randomBytes(32).toString('base64url')
    await serialisera('enheter', async () => {
      const alla = await läsEnheter()
      const nu = Date.now()
      for (const [hash, post] of Object.entries(alla)) {
        if (nu - post.senast > ENHET_MS) delete alla[hash]
      }
      const egna = Object.entries(alla)
        .filter(([, post]) => post.anvandareId === anvandare.id)
        .sort((a, b) => a[1].senast - b[1].senast)
      while (egna.length >= MAX_ENHETER_PER_ANVANDARE) delete alla[egna.shift()[0]]
      alla[sha256(token)] = {
        anvandareId: anvandare.id,
        skapad: nu,
        senast: nu,
        agent: saneraEnkelText(req.headers['user-agent'], 200),
      }
      await skrivJson(enhetsFil, alla)
    })
    return token
  }

  async function glömEnhet(req) {
    const token = parseCookies(req).get(ENHET_COOKIE)
    if (!token) return
    await serialisera('enheter', async () => {
      const alla = await läsEnheter()
      if (!alla[sha256(token)]) return
      delete alla[sha256(token)]
      await skrivJson(enhetsFil, alla)
    })
  }

  // En känd enhet utan session (t.ex. efter omstart) får en ny session.
  async function anvandareFrånEnhet(req, res) {
    const token = parseCookies(req).get(ENHET_COOKIE)
    if (!token) return null
    const hash = sha256(token)
    const post = (await läsEnheter())[hash]
    if (!post || Date.now() - post.senast > ENHET_MS) return null
    const anvandare = await lasAnvandare(dataDir, post.anvandareId)
    if (!anvandare) return null
    await serialisera('enheter', async () => {
      const alla = await läsEnheter()
      if (!alla[hash]) return
      alla[hash].senast = Date.now()
      await skrivJson(enhetsFil, alla)
    })
    res.setHeader('Set-Cookie', cookie(COOKIE, skapaSession(anvandare), {
      maxAge: Math.floor(IDLE_MS / 1000),
      secure: ärSäker(req),
    }))
    return anvandare
  }

  // Adressen hamnar i inloggningslänken, och länken bär en token som loggar
  // in. Host-huvudet kommer från anroparen, så utan inställd TING_PUBLIK_URL
  // duger det bara för den lokala utvecklings- och demokopian — annars
  // skulle ett förfalskat Host kunna peka någon annans inloggningslänk till
  // en främmande domän. Svarar null när ingen adress går att lita på.
  function publikBas(req) {
    if (MEJL.publikUrl) return MEJL.publikUrl
    const host = String(req.headers.host ?? '')
    if (!ärLoopback(req) || !/^(127\.0\.0\.1|\[::1\]|localhost)(:\d+)?$/.test(host)) return null
    return `${ärSäker(req) ? 'https' : 'http'}://${host}`
  }
  let dummyHash = null
  let test = null

  function domänFrånEpost(epost) {
    return String(epost).split('@')[1]?.toLowerCase() ?? ''
  }

  function slumpaKod() {
    return String(randomBytes(4).readUInt32BE() % 1_000_000).padStart(6, '0')
  }

  function städaSessioner(nu = Date.now()) {
    for (const [nyckel, post] of sessioner) {
      if (nu - post.senast > IDLE_MS || nu - post.skapad > MAX_MS) {
        sessioner.delete(nyckel)
      }
    }
  }

  function sessionFrån(req) {
    const token = parseCookies(req).get(COOKIE)
    if (!token) return null
    const nyckel = sha256(token)
    const post = sessioner.get(nyckel)
    if (!post) return null
    const nu = Date.now()
    if (nu - post.senast > IDLE_MS || nu - post.skapad > MAX_MS) {
      sessioner.delete(nyckel)
      return null
    }
    post.senast = nu
    return post
  }

  async function anvandareFrån(req) {
    const session = sessionFrån(req)
    if (session) {
      const anvandare = await lasAnvandare(dataDir, session.anvandareId)
      if (anvandare) return anvandare
      sessioner.delete(session.nyckel)
    }
    if (test && ärLoopback(req)) return test
    return null
  }

  function skapaSession(anvandare) {
    const token = randomBytes(32).toString('base64url')
    const nyckel = sha256(token)
    const nu = Date.now()
    sessioner.set(nyckel, {
      nyckel,
      anvandareId: anvandare.id,
      skapad: nu,
      senast: nu,
    })
    return token
  }

  function räknaMisslyckande(ip, epost) {
    const nu = Date.now()
    const nycklar = [`ip:${ip}`, `epost:${ip}:${epost}`]
    for (const nyckel of nycklar) {
      const post = misslyckanden.get(nyckel)
      if (!post || nu - post.start > FÖNSTER_MS) {
        misslyckanden.set(nyckel, { antal: 1, start: nu })
      } else {
        post.antal += 1
      }
    }
  }

  function rensaMisslyckanden(ip, epost) {
    misslyckanden.delete(`epost:${ip}:${epost}`)
  }

  // Nytt konto för en verifierad e-postadress. Det allra första kontot blir
  // admin, annars finns ingen som kan sköta arbetsytan.
  async function skapaKonto(epost, namn = '') {
    const grupp = DOMÄN_GRUPPER[domänFrånEpost(epost)]
    const första = (await listaAnvandare(dataDir)).length === 0
    return skapaAnvandare(dataDir, {
      namn: namn || epost.split('@')[0],
      epost,
      ...(första ? { roll: 'admin' } : {}),
      ...(grupp ? { grupper: [grupp] } : {}),
      losenordHash: await hashLosenord(randomBytes(24).toString('hex')),
    })
  }

  function kontrolleraRate(ip, epost) {
    const nu = Date.now()
    const ipPost = misslyckanden.get(`ip:${ip}`)
    const epostPost = misslyckanden.get(`epost:${ip}:${epost}`)
    if (ipPost && nu - ipPost.start <= FÖNSTER_MS && ipPost.antal >= MAX_PER_IP) {
      return Math.ceil((FÖNSTER_MS - (nu - ipPost.start)) / 1000)
    }
    if (epostPost && nu - epostPost.start <= FÖNSTER_MS && epostPost.antal >= MAX_PER_EPOST) {
      return Math.ceil((FÖNSTER_MS - (nu - epostPost.start)) / 1000)
    }
    return 0
  }

  // ——— gemensamt för de nya inloggningsvägarna ————————————————————
  //
  // Alla tre vägarna ligger bakom samma spärr mot gissning som lösenordet:
  // `kontrolleraRate` före varje försök och `räknaMisslyckande` när det går
  // fel. En ny väg in utan hastighetsgräns vore ett steg bakåt.

  function svara429(res, vänta, text) {
    res.writeHead(429, {
      ...SÄKERHETS_HUVUDEN,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Retry-After': String(vänta),
    })
    res.end(JSON.stringify({ fel: text }))
    return { hanterad: true }
  }

  // Tak per timme på sådant som kostar: push till någons telefon och SMS.
  // Samma tanke som taket på tre inloggningslänkar — ingen ska kunna använda
  // ting för att störa någon annan.
  function taUtskick(nyckel, tak, fönster = LÄNK_FÖNSTER_MS) {
    const tid = Date.now()
    const tidigare = (utskick.get(nyckel) ?? []).filter((när) => tid - när < fönster)
    for (const [namn, tider] of utskick) {
      if (tider.every((när) => tid - när >= fönster)) utskick.delete(namn)
    }
    if (tidigare.length >= tak) {
      return { kvar: Math.ceil((fönster - (tid - tidigare[0])) / 1000) }
    }
    tidigare.push(tid)
    utskick.set(nyckel, tidigare)
    return { kvar: 0 }
  }

  // Adressen som passkeyn gäller. Webbläsaren har redan knutit sitt Origin
  // till värden (kontrolleraOrigin), så det räcker att bekräfta att det är
  // en adress där webbläsare alls tillåter passkeys: https, eller localhost
  // under utveckling.
  function passkeyUrsprung(req) {
    const rå = String(req.headers.origin ?? '')
    if (!rå || !kontrolleraOrigin(req)) return null
    let url
    try {
      url = new URL(rå)
    } catch {
      return null
    }
    if (url.protocol !== 'https:' && url.hostname !== 'localhost') return null
    return { origin: url.origin, rpId: url.hostname }
  }

  // Går passkeys alls att använda på den adress webbläsaren står på?
  // Webbläsare kräver https, och godtar därutöver localhost — men inte en
  // IP-adress, eftersom rpId måste vara ett domännamn.
  function passkeyMöjligtHär(req) {
    const värd = String(req.headers.host ?? '').split(':')[0]
    return ärSäker(req) || värd === 'localhost'
  }

  async function läsKroppJson(req, res, max = 64 * 1024) {
    try {
      return { data: JSON.parse(await lasKropp(req, max) || '{}') }
    } catch {
      return { svar: svara(res, 400, { fel: 'Ogiltig JSON' }) }
    }
  }

  function vägfel(res, fel) {
    if (fel instanceof WebauthnFel) return svara(res, 400, { fel: fel.message })
    if (fel?.status) return svara(res, fel.status, { fel: fel.message })
    throw fel
  }

  async function hanteraOffentlig(req, res, url, stig) {
    if (stig === '/api/autentisering/status' && req.method === 'GET') {
      const anvandare = await anvandareFrån(req) ?? await anvandareFrånEnhet(req, res)
      return {
        hanterad: true,
        svar: svara(res, 200, {
          inloggad: Boolean(anvandare),
          ...(anvandare ? { anvandare: publikAnvandare(anvandare) } : {}),
          demo,
          ...(klientLösenHash ? { klientlosen: true } : {}),
          // Vilka av de nya vägarna som alls går att erbjuda här. Frågan
          // till telefonen kräver att någon har registrerat en enhet, och
          // SMS kräver en inställd leverantör — annars visas de inte.
          vagar: {
            passkey: passkeyMöjligtHär(req),
            godkannande: await vagar.finnsNågonEnhet(),
            sms: smsVäg.påslaget,
          },
        }),
      }
    }

    if (stig === '/api/autentisering/jag') {
      if (req.method !== 'GET') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      return { hanterad: true, svar: svara(res, 200, { anvandare: publikAnvandare(anvandare) }) }
    }

    if (stig === '/api/autentisering/logga-in') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }

      let kropp
      try {
        kropp = JSON.parse(await lasKropp(req, 16 * 1024) || '{}')
      } catch {
        return { hanterad: true, svar: svara(res, 400, { fel: 'Ogiltig JSON' }) }
      }
      const epost = saneraEnkelText(kropp?.epost, 254).toLowerCase()
      const losenord = String(kropp?.losenord ?? '')
      if (!epost || !losenord) {
        return { hanterad: true, svar: svara(res, 400, { fel: 'E-post och lösenord krävs' }) }
      }

      const ip = klientIp(req)
      const vänta = kontrolleraRate(ip, epost)
      if (vänta) {
        res.writeHead(429, {
          ...SÄKERHETS_HUVUDEN,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'Retry-After': String(vänta),
        })
        res.end(JSON.stringify({ fel: 'För många försök. Vänta och försök igen.' }))
        return { hanterad: true }
      }

      let anvandare = await hittaAnvandareViaEpost(dataDir, epost)
      const giltig = anvandare
        ? await verifieraLosenord(losenord, anvandare.losenordHash)
        : await verifieraLosenord(losenord, dummyHash)
      // Det gemensamma lösenordet verifierar enheten utan mejl: rätt lösenord
      // plus en e-postadress räcker, och kontot skapas om det saknas.
      let viaGemensamt = false
      if ((!anvandare || !giltig) && klientLösenHash && await verifieraLosenord(losenord, klientLösenHash)) {
        const adress = normaliseraEpost(epost)
        if (!adress || (!anvandare && /\.(local|localhost|test|invalid)$/.test(adress))) {
          return { hanterad: true, svar: svara(res, 400, { fel: `Lösenordet stämmer, men ${epost} är ingen riktig e-postadress. Skriv din riktiga adress i fältet Din e-post och försök igen.` }) }
        }
        anvandare ??= await skapaKonto(adress)
        viaGemensamt = true
      }
      if (!anvandare || (!giltig && !viaGemensamt)) {
        räknaMisslyckande(ip, epost)
        return { hanterad: true, svar: svara(res, 401, { fel: 'Fel e-post eller lösenord' }) }
      }

      rensaMisslyckanden(ip, epost)
      const secure = ärSäker(req)
      const setCookie = [
        cookie(COOKIE, skapaSession(anvandare), { maxAge: Math.floor(IDLE_MS / 1000), secure }),
        // Enheten blir ihågkommen när den verifierats med det gemensamma lösenordet.
        ...(viaGemensamt
          ? [cookie(ENHET_COOKIE, await kommIhågEnhet(anvandare, req), { maxAge: Math.floor(ENHET_MS / 1000), secure })]
          : []),
      ]
      return {
        hanterad: true,
        svar: svaraMedCookie(res, 200, {
          anvandare: publikAnvandare(anvandare),
          demo,
        }, setCookie),
      }
    }

    if (stig === '/api/autentisering/verifiera/begar') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }

      let kropp
      try {
        kropp = JSON.parse(await lasKropp(req, 4 * 1024) || '{}')
      } catch {
        return { hanterad: true, svar: svara(res, 400, { fel: 'Ogiltig JSON' }) }
      }
      const epost = saneraEnkelText(kropp?.epost, 254).toLowerCase()
      if (!epost || !epost.includes('@')) {
        return { hanterad: true, svar: svara(res, 400, { fel: 'Ogiltig e-postadress' }) }
      }
      const domän = domänFrånEpost(epost)
      const grupp = DOMÄN_GRUPPER[domän]
      if (!grupp) {
        return {
          hanterad: true,
          svar: svara(res, 403, { fel: `Endast adresser på en känd domän (${Object.keys(DOMÄN_GRUPPER).join(', ')}) kan verifiera sig automatiskt.` }),
        }
      }

      const ip = klientIp(req)
      const vänta = kontrolleraRate(ip, epost)
      if (vänta) {
        res.writeHead(429, { ...SÄKERHETS_HUVUDEN, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': String(vänta) })
        res.end(JSON.stringify({ fel: 'För många försök. Vänta och försök igen.' }))
        return { hanterad: true }
      }

      const kod = slumpaKod()
      verifieringskoder.set(epost, { kod, grupp, utgång: Date.now() + KOD_TTL_MS })
      räknaMisslyckande(ip, epost)

      let skickat = false
      let skickatFel = null
      try {
        await skicka({
          till: epost,
          ämne: 'Din verifieringskod för theoffice',
          text: [
            `Hej!`,
            ``,
            `Din verifieringskod för theoffice (${grupp}) är: ${kod}`,
            ``,
            `Koden gäller i ${Math.round(KOD_TTL_MS / 60000)} minuter.`,
            `Bad du inte om den här koden kan du bortse från mejlet.`,
            ``,
            `— ${SMTP_FRÅN}`,
          ].join('\n'),
        })
        skickat = true
      } catch (fel) {
        // Faller tillbaka till att visa koden i svaret (samma som tidigare
        // rent simulerade läge) så flödet aldrig går sönder bara för att
        // det lokala SMTP-reläet (t.ex. Mailpit) inte råkar vara igång.
        skickatFel = fel.message
      }

      return {
        hanterad: true,
        svar: svara(res, 200, skickat
          ? {
            epost,
            grupp,
            demoLäge: false,
            meddelande: `Ett mejl med verifieringskod skickades till ${epost}.`,
          }
          : {
            epost,
            grupp,
            demoLäge: true,
            demoKod: kod,
            meddelande: `Kunde inte skicka riktigt e-postmeddelande (${skickatFel}) — koden visas här istället som reservväg.`,
          }),
      }
    }

    if (stig === '/api/autentisering/verifiera/bekrafta') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }

      let kropp
      try {
        kropp = JSON.parse(await lasKropp(req, 4 * 1024) || '{}')
      } catch {
        return { hanterad: true, svar: svara(res, 400, { fel: 'Ogiltig JSON' }) }
      }
      const epost = saneraEnkelText(kropp?.epost, 254).toLowerCase()
      const kod = saneraEnkelText(kropp?.kod, 10)
      const post = verifieringskoder.get(epost)
      if (!post || post.kod !== kod || Date.now() > post.utgång) {
        return { hanterad: true, svar: svara(res, 401, { fel: 'Fel eller utgången kod' }) }
      }
      verifieringskoder.delete(epost)

      let anvandare = await hittaAnvandareViaEpost(dataDir, epost)
      if (!anvandare) {
        const namn = saneraEnkelText(kropp?.namn, 120) || epost.split('@')[0]
        anvandare = await skapaAnvandare(dataDir, {
          namn,
          epost,
          grupper: [post.grupp],
          losenordHash: await hashLosenord(randomBytes(24).toString('hex')),
        })
      } else if (!anvandare.grupper?.includes(post.grupp)) {
        anvandare = await sparaAnvandare(dataDir, anvandare.id, {
          ...anvandare,
          grupper: [...(anvandare.grupper ?? []), post.grupp],
        }, { ärAdmin: true })
      }

      const token = skapaSession(anvandare)
      const setCookie = cookie(COOKIE, token, { maxAge: Math.floor(IDLE_MS / 1000), secure: ärSäker(req) })
      return {
        hanterad: true,
        svar: svaraMedCookie(res, 200, { anvandare: publikAnvandare(anvandare), demo }, setCookie),
      }
    }

    if (stig === '/api/autentisering/lank/begar') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      let kropp
      try {
        kropp = JSON.parse(await lasKropp(req, 4 * 1024) || '{}')
      } catch {
        return { hanterad: true, svar: svara(res, 400, { fel: 'Ogiltig JSON' }) }
      }
      const epost = normaliseraEpost(kropp?.epost)
      if (!epost) return { hanterad: true, svar: svara(res, 400, { fel: 'Ogiltig e-postadress' }) }

      const ip = klientIp(req)
      const vänta = kontrolleraRate(ip, epost)
      if (vänta) {
        res.writeHead(429, { ...SÄKERHETS_HUVUDEN, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': String(vänta) })
        res.end(JSON.stringify({ fel: 'För många försök. Vänta och försök igen.' }))
        return { hanterad: true }
      }
      räknaMisslyckande(ip, epost)

      // Högst tre länkar per IP-adress och timme, oavsett vilka adresser de
      // gäller, så att ingen kan använda ting för att mejla runt.
      const nuLänk = Date.now()
      const tidigare = (länkbegäran.get(ip) ?? []).filter((tid) => nuLänk - tid < LÄNK_FÖNSTER_MS)
      if (tidigare.length >= länkarPerIp) {
        const kvar = Math.ceil((LÄNK_FÖNSTER_MS - (nuLänk - tidigare[0])) / 1000)
        res.writeHead(429, { ...SÄKERHETS_HUVUDEN, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': String(kvar) })
        res.end(JSON.stringify({ fel: `Du har begärt ${länkarPerIp} länkar den senaste timmen. Använd den senaste länken i din e-post, eller försök igen om ${Math.ceil(kvar / 60)} minuter.` }))
        return { hanterad: true }
      }
      tidigare.push(nuLänk)
      länkbegäran.set(ip, tidigare)
      for (const [adress, tider] of länkbegäran) {
        if (tider.every((tid) => nuLänk - tid >= LÄNK_FÖNSTER_MS)) länkbegäran.delete(adress)
      }

      const finns = Boolean(await hittaAnvandareViaEpost(dataDir, epost))
      // Ett konto ska ha en adress som går att mejla. Interna toppdomäner är
      // inga brevlådor, så där skapas aldrig något nytt konto.
      if (!finns && /\.(local|localhost|test|invalid)$/.test(epost)) {
        return { hanterad: true, svar: svara(res, 400, { fel: `${epost} är en intern adress utan brevlåda. Ange en riktig e-postadress.` }) }
      }
      const fårSkapas = registrering === 'oppen' ||
        (registrering === 'domaner' && regDomäner.has(domänFrånEpost(epost)))
      // Samma svar oavsett om adressen får en länk eller inte, så att ingen
      // kan fråga sig fram till vilka som har konto.
      const meddelande = `Vi har skickat en inloggningslänk till ${epost}.`
      const svarKropp = {
        meddelande,
        ...(registrering === 'oppen' ? {} : {
          begransning: registrering === 'av'
            ? 'Länken skickas bara till adresser som redan har ett konto här.'
            : `Nya konton skapas bara för adresser på ${[...regDomäner].join(', ')}. Har du en annan adress och inget konto kommer det inget mejl.`,
        }),
        // Standardreläet (Mailpit på 1025) fångar allt lokalt. Då når mejlet
        // aldrig mottagaren, och det ska sidan kunna säga rakt ut.
        ...(mejlFångas ? { fangas: true } : {}),
        // Beror bara på domänen, inte på om kontot finns, så det röjer inget.
        ...(registrering === 'domaner' && !regDomäner.has(domänFrånEpost(epost)) ? { utanforDoman: true } : {}),
      }
      if (!finns && !fårSkapas) return { hanterad: true, svar: svara(res, 200, svarKropp) }

      const nu = Date.now()
      for (const [hash, post] of länkar) if (nu > post.utgång) länkar.delete(hash)
      const token = randomBytes(32).toString('base64url')
      länkar.set(sha256(token), {
        epost,
        namn: saneraEnkelText(kropp?.namn, 120),
        nasta: normaliseraNasta(kropp?.nasta),
        utgång: nu + LÄNK_TTL_MS,
      })
      const bas = publikBas(req)
      if (!bas) {
        länkar.delete(sha256(token))
        return {
          hanterad: true,
          svar: svara(res, 500, { fel: 'Serverns publika adress är inte inställd (TING_PUBLIK_URL). Be administratören ställa in den.' }),
        }
      }
      const länk = `${bas}/inloggning?lank=${token}`
      try {
        await skicka({
          till: epost,
          ämne: 'Din inloggningslänk till ting',
          text: [
            'Hej!',
            '',
            'Öppna länken för att komma in i ting:',
            länk,
            '',
            `Länken gäller i ${Math.round(LÄNK_TTL_MS / 60000)} minuter och fungerar en gång.`,
            'Enheten du öppnar den på blir ihågkommen, så du slipper logga in igen.',
            'Bad du inte om länken kan du bortse från mejlet.',
            '',
            `— ${SMTP_FRÅN}`,
          ].join('\n'),
        })
      } catch (fel) {
        console.error('auth: inloggningslänken kunde inte skickas:', fel.message)
        // Länken får aldrig lämnas ut i svaret utanför demokopian — då vore
        // e-posten inte längre ett bevis på vem man är.
        if (!demo) {
          länkar.delete(sha256(token))
          return { hanterad: true, svar: svara(res, 502, { fel: 'Kunde inte skicka mejlet just nu. Försök igen om en stund.' }) }
        }
      }
      return { hanterad: true, svar: svara(res, 200, { ...svarKropp, ...(demo ? { demoLank: länk } : {}) }) }
    }

    if (stig === '/api/autentisering/lank/bekrafta') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      let kropp
      try {
        kropp = JSON.parse(await lasKropp(req, 4 * 1024) || '{}')
      } catch {
        return { hanterad: true, svar: svara(res, 400, { fel: 'Ogiltig JSON' }) }
      }
      const hash = sha256(String(kropp?.token ?? ''))
      const post = länkar.get(hash)
      länkar.delete(hash)
      if (!post || Date.now() > post.utgång) {
        return { hanterad: true, svar: svara(res, 401, { fel: 'Länken är förbrukad eller för gammal. Be om en ny.' }) }
      }
      let anvandare = await hittaAnvandareViaEpost(dataDir, post.epost)
      const ny = !anvandare
      if (ny) anvandare = await skapaKonto(post.epost, post.namn)
      const secure = ärSäker(req)
      const setCookie = [
        cookie(COOKIE, skapaSession(anvandare), { maxAge: Math.floor(IDLE_MS / 1000), secure }),
        cookie(ENHET_COOKIE, await kommIhågEnhet(anvandare, req), { maxAge: Math.floor(ENHET_MS / 1000), secure }),
      ]
      return {
        hanterad: true,
        svar: svaraMedCookie(res, 200, { anvandare: publikAnvandare(anvandare), ny, nasta: post.nasta, demo }, setCookie),
      }
    }

    if (stig === '/api/autentisering/logga-ut') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const session = sessionFrån(req)
      if (session) sessioner.delete(session.nyckel)
      // Att logga ut gör också att enheten glöms — annars vore man inne igen direkt.
      await glömEnhet(req)
      const setCookie = [
        cookie(COOKIE, '', { maxAge: 0, secure: ärSäker(req) }),
        cookie(ENHET_COOKIE, '', { maxAge: 0, secure: ärSäker(req) }),
      ]
      return { hanterad: true, svar: tomMedCookie(res, 204, setCookie) }
    }

    // ——— passkeys ——————————————————————————————————————————————
    //
    // Registrering sker från säkerhetssidan när man redan är inloggad.
    // Inloggningen sker på inloggningssidan utan session. Verifieringen
    // ligger i webauthn.mjs; ingenting hemligt sparas.

    if (stig === '/api/autentisering/passkey' && req.method === 'GET') {
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      return { hanterad: true, svar: svara(res, 200, { passkeys: await vagar.listaPasskeys(anvandare.id) }) }
    }

    if (stig === '/api/autentisering/passkey/registrera/start') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      const ursprung = passkeyUrsprung(req)
      if (!ursprung) {
        return {
          hanterad: true,
          svar: svara(res, 400, { fel: 'Passkeys kräver https. På den här adressen går det inte.' }),
        }
      }
      const start = await vagar.startaPasskeyRegistrering(anvandare)
      return { hanterad: true, svar: svara(res, 200, { ...start, rpId: ursprung.rpId }) }
    }

    if (stig === '/api/autentisering/passkey/registrera') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      const ursprung = passkeyUrsprung(req)
      if (!ursprung) return { hanterad: true, svar: svara(res, 400, { fel: 'Passkeys kräver https.' }) }
      const { data, svar: fel400 } = await läsKroppJson(req, res)
      if (fel400) return { hanterad: true, svar: fel400 }
      try {
        const passkey = await vagar.sparaPasskey({
          anvandare,
          svar: data?.svar,
          namn: data?.namn,
          transporter: data?.transporter,
          origin: ursprung.origin,
          rpId: ursprung.rpId,
        })
        return { hanterad: true, svar: svara(res, 201, { passkey }) }
      } catch (fel) {
        return { hanterad: true, svar: vägfel(res, fel) }
      }
    }

    if (stig === '/api/autentisering/passkey/byt-namn') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      const { data, svar: fel400 } = await läsKroppJson(req, res, 4 * 1024)
      if (fel400) return { hanterad: true, svar: fel400 }
      const passkey = await vagar.bytNamnPasskey(anvandare.id, String(data?.id ?? ''), data?.namn)
      if (!passkey) return { hanterad: true, svar: svara(res, 404, { fel: 'Passkeyn finns inte' }) }
      return { hanterad: true, svar: svara(res, 200, { passkey }) }
    }

    if (stig === '/api/autentisering/passkey/ta-bort') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      const { data, svar: fel400 } = await läsKroppJson(req, res, 4 * 1024)
      if (fel400) return { hanterad: true, svar: fel400 }
      const borta = await vagar.taBortPasskey(anvandare.id, String(data?.id ?? ''))
      if (!borta) return { hanterad: true, svar: svara(res, 404, { fel: 'Passkeyn finns inte' }) }
      return { hanterad: true, svar: svara(res, 204, null) }
    }

    if (stig === '/api/autentisering/passkey/start') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const ip = klientIp(req)
      const vänta = kontrolleraRate(ip, 'passkey')
      if (vänta) return svara429(res, vänta, 'För många försök. Vänta och försök igen.')
      const ursprung = passkeyUrsprung(req)
      if (!ursprung) return { hanterad: true, svar: svara(res, 400, { fel: 'Passkeys kräver https.' }) }
      const start = vagar.startaPasskeyInloggning()
      return { hanterad: true, svar: svara(res, 200, { ...start, rpId: ursprung.rpId }) }
    }

    if (stig === '/api/autentisering/passkey/logga-in') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const ip = klientIp(req)
      const vänta = kontrolleraRate(ip, 'passkey')
      if (vänta) return svara429(res, vänta, 'För många försök. Vänta och försök igen.')
      const ursprung = passkeyUrsprung(req)
      if (!ursprung) return { hanterad: true, svar: svara(res, 400, { fel: 'Passkeys kräver https.' }) }
      const { data, svar: fel400 } = await läsKroppJson(req, res)
      if (fel400) return { hanterad: true, svar: fel400 }
      let löst
      try {
        löst = await vagar.lösInPasskey({
          id: data?.id,
          svar: data?.svar,
          origin: ursprung.origin,
          rpId: ursprung.rpId,
        })
      } catch (fel) {
        räknaMisslyckande(ip, 'passkey')
        return { hanterad: true, svar: vägfel(res, fel) }
      }
      const anvandare = await lasAnvandare(dataDir, löst.anvandareId)
      if (!anvandare) {
        räknaMisslyckande(ip, 'passkey')
        return { hanterad: true, svar: svara(res, 401, { fel: 'Kontot finns inte längre' }) }
      }
      rensaMisslyckanden(ip, 'passkey')
      const secure = ärSäker(req)
      const setCookie = [
        cookie(COOKIE, skapaSession(anvandare), { maxAge: Math.floor(IDLE_MS / 1000), secure }),
        cookie(ENHET_COOKIE, await kommIhågEnhet(anvandare, req), { maxAge: Math.floor(ENHET_MS / 1000), secure }),
      ]
      return {
        hanterad: true,
        svar: svaraMedCookie(res, 200, { anvandare: publikAnvandare(anvandare), demo }, setCookie),
      }
    }

    // ——— enheter som kan svara på frågan ——————————————————————

    if (stig === '/api/autentisering/push/nyckel' && req.method === 'GET') {
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      return { hanterad: true, svar: svara(res, 200, { nyckel: await vagar.nyckel() }) }
    }

    if (stig === '/api/autentisering/push/registrera') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      const { data, svar: fel400 } = await läsKroppJson(req, res, 8 * 1024)
      if (fel400) return { hanterad: true, svar: fel400 }
      try {
        const enhet = await vagar.sparaEnhet({
          anvandare,
          endpoint: data?.endpoint,
          p256dh: data?.p256dh,
          auth: data?.auth,
          namn: data?.namn,
          agent: req.headers['user-agent'],
        })
        return { hanterad: true, svar: svara(res, 201, { enhet }) }
      } catch (fel) {
        return { hanterad: true, svar: vägfel(res, fel) }
      }
    }

    if (stig === '/api/autentisering/push/ta-bort') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      const { data, svar: fel400 } = await läsKroppJson(req, res, 4 * 1024)
      if (fel400) return { hanterad: true, svar: fel400 }
      const borta = await vagar.taBortEnhet(anvandare.id, String(data?.id ?? ''))
      if (!borta) return { hanterad: true, svar: svara(res, 404, { fel: 'Enheten finns inte' }) }
      return { hanterad: true, svar: svara(res, 204, null) }
    }

    // ——— frågan till telefonen ————————————————————————————————
    //
    // "Logga in på X nu?" går ut till de enheter som har ting installerat
    // och gäller i två minuter. Ett nekande spärrar just det försöket.

    if (stig === '/api/autentisering/godkannande/begar') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const { data, svar: fel400 } = await läsKroppJson(req, res, 4 * 1024)
      if (fel400) return { hanterad: true, svar: fel400 }
      const epost = normaliseraEpost(data?.epost)
      if (!epost) return { hanterad: true, svar: svara(res, 400, { fel: 'Ogiltig e-postadress' }) }
      const ip = klientIp(req)
      const vänta = kontrolleraRate(ip, epost)
      if (vänta) return svara429(res, vänta, 'För många försök. Vänta och försök igen.')
      räknaMisslyckande(ip, epost)
      // Taket hindrar att någon skickar frågor i ett kör till en annans telefon.
      const tak = taUtskick(`godkann:${ip}`, 5)
      if (tak.kvar) {
        return svara429(res, tak.kvar, `Du har frågat fem gånger den senaste timmen. Försök igen om ${Math.ceil(tak.kvar / 60)} minuter.`)
      }
      const anvandare = await hittaAnvandareViaEpost(dataDir, epost)
      // Finns ingen registrerad enhet erbjuds vägen inte. Svaret säger bara
      // att den inte går, aldrig varför.
      if (!anvandare) return { hanterad: true, svar: svara(res, 200, { finns: false }) }
      try {
        const begäran = await vagar.begärGodkännande({
          anvandare,
          ip,
          agent: req.headers['user-agent'],
        })
        return { hanterad: true, svar: svara(res, 200, begäran) }
      } catch (fel) {
        return { hanterad: true, svar: vägfel(res, fel) }
      }
    }

    if (stig === '/api/autentisering/godkannande/status' && req.method === 'GET') {
      // Id:t är 256 slumpade bitar och hålls bara av webbläsaren som
      // frågade, så det går inte att gissa sig till någon annans svar.
      const svarPost = vagar.hämtaSvar(url.searchParams.get('id'))
      if (svarPost.status !== 'godkand') {
        return { hanterad: true, svar: svara(res, 200, { status: svarPost.status }) }
      }
      const anvandare = await lasAnvandare(dataDir, svarPost.anvandareId)
      if (!anvandare) return { hanterad: true, svar: svara(res, 200, { status: 'okand' }) }
      const secure = ärSäker(req)
      const setCookie = [
        cookie(COOKIE, skapaSession(anvandare), { maxAge: Math.floor(IDLE_MS / 1000), secure }),
        cookie(ENHET_COOKIE, await kommIhågEnhet(anvandare, req), { maxAge: Math.floor(ENHET_MS / 1000), secure }),
      ]
      return {
        hanterad: true,
        svar: svaraMedCookie(res, 200, {
          status: 'godkand',
          anvandare: publikAnvandare(anvandare),
          demo,
        }, setCookie),
      }
    }

    if (stig === '/api/autentisering/godkannande/fraga' && req.method === 'GET') {
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      const post = vagar.läsFrågaFörTelefon(url.searchParams.get('fraga'), anvandare.id)
      if (!post) return { hanterad: true, svar: svara(res, 404, { fel: 'Frågan gäller inte längre' }) }
      return { hanterad: true, svar: svara(res, 200, { fraga: vagar.publikFråga(post) }) }
    }

    if (stig === '/api/autentisering/godkannande/oppna' && req.method === 'GET') {
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      return { hanterad: true, svar: svara(res, 200, { fragor: vagar.öppnaFrågor(anvandare.id) }) }
    }

    if (stig === '/api/autentisering/godkannande/svara') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      const { data, svar: fel400 } = await läsKroppJson(req, res, 4 * 1024)
      if (fel400) return { hanterad: true, svar: fel400 }
      const val = data?.svar === 'godkann' ? 'godkann' : 'neka'
      const post = vagar.svaraPåFråga(data?.fraga, anvandare.id, val)
      if (!post) return { hanterad: true, svar: svara(res, 404, { fel: 'Frågan gäller inte längre' }) }
      return { hanterad: true, svar: svara(res, 200, { fraga: post }) }
    }

    // ——— SMS ————————————————————————————————————————————————————
    //
    // Svagast av de tre vägarna: ett nummer kan kapas eller vidarekopplas.
    // Mekanismen finns färdig; själva utskicket går genom sms.mjs.

    if (stig === '/api/autentisering/sms/nummer') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      if (!smsVäg.påslaget) return { hanterad: true, svar: svara(res, 503, { fel: 'SMS är inte påslaget på den här servern.' }) }
      const { data, svar: fel400 } = await läsKroppJson(req, res, 4 * 1024)
      if (fel400) return { hanterad: true, svar: fel400 }
      const nummer = normaliseraNummer(data?.nummer)
      if (!nummer) {
        return { hanterad: true, svar: svara(res, 400, { fel: 'Skriv numret med landskod, till exempel +46701234567.' }) }
      }
      // Taket gäller både adressen och kontot: ingen ska kunna använda ting
      // för att skicka SMS i mängd.
      const ip = klientIp(req)
      for (const [nyckel, tak] of [[`sms:${ip}`, 3], [`sms-konto:${anvandare.id}`, 3]]) {
        const koll = taUtskick(nyckel, tak)
        if (koll.kvar) {
          return svara429(res, koll.kvar, `Du har begärt tre SMS den senaste timmen. Försök igen om ${Math.ceil(koll.kvar / 60)} minuter.`)
        }
      }
      try {
        const start = await vagar.skickaKod({
          anvandareId: anvandare.id,
          nummer,
          syfte: 'bekrafta',
          text: (kod) => `${kod} är din kod för att koppla numret till ting. Koden gäller i ${Math.round(SMS_MS / 60000)} minuter.`,
        })
        return {
          hanterad: true,
          svar: svara(res, 200, { id: start.id, utgang: start.utgang, maskerat: maskeraNummer(nummer) }),
        }
      } catch (fel) {
        return { hanterad: true, svar: vägfel(res, fel) }
      }
    }

    if (stig === '/api/autentisering/sms/bekrafta') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      const { data, svar: fel400 } = await läsKroppJson(req, res, 4 * 1024)
      if (fel400) return { hanterad: true, svar: fel400 }
      const ip = klientIp(req)
      const vänta = kontrolleraRate(ip, anvandare.epost)
      if (vänta) return svara429(res, vänta, 'För många försök. Vänta och försök igen.')
      const löst = vagar.lösInKod(data?.id, data?.kod, 'bekrafta')
      if (löst.fel || löst.anvandareId !== anvandare.id) {
        räknaMisslyckande(ip, anvandare.epost)
        // 400 och inte 401: sessionen är i sin ordning, det är koden som är
        // fel. 401 skulle få gränssnittet att tro att man blivit utloggad.
        return { hanterad: true, svar: svara(res, 400, { fel: löst.fel ?? 'Koden gäller inte längre.' }) }
      }
      rensaMisslyckanden(ip, anvandare.epost)
      await vagar.sparaNummer(anvandare.id, löst.nummer)
      return { hanterad: true, svar: svara(res, 200, { maskerat: maskeraNummer(löst.nummer) }) }
    }

    if (stig === '/api/autentisering/sms/ta-bort') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      await vagar.taBortNummer(anvandare.id)
      return { hanterad: true, svar: svara(res, 204, null) }
    }

    if (stig === '/api/autentisering/sms/begar') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      if (!smsVäg.påslaget) return { hanterad: true, svar: svara(res, 200, { finns: false }) }
      const { data, svar: fel400 } = await läsKroppJson(req, res, 4 * 1024)
      if (fel400) return { hanterad: true, svar: fel400 }
      const epost = normaliseraEpost(data?.epost)
      if (!epost) return { hanterad: true, svar: svara(res, 400, { fel: 'Ogiltig e-postadress' }) }
      const ip = klientIp(req)
      const vänta = kontrolleraRate(ip, epost)
      if (vänta) return svara429(res, vänta, 'För många försök. Vänta och försök igen.')
      räknaMisslyckande(ip, epost)
      const tak = taUtskick(`sms:${ip}`, 3)
      if (tak.kvar) {
        return svara429(res, tak.kvar, `Du har begärt tre SMS den senaste timmen. Försök igen om ${Math.ceil(tak.kvar / 60)} minuter.`)
      }
      const anvandare = await hittaAnvandareViaEpost(dataDir, epost)
      const post = anvandare ? await vagar.läsNummer(anvandare.id) : null
      if (!anvandare || !post) return { hanterad: true, svar: svara(res, 200, { finns: false }) }
      try {
        const start = await vagar.skickaKod({
          anvandareId: anvandare.id,
          nummer: post.nummer,
          syfte: 'inloggning',
          text: (kod) => `${kod} är din inloggningskod till ting. Koden gäller i ${Math.round(SMS_MS / 60000)} minuter. Bad du inte om den ska du inte ange den.`,
        })
        return {
          hanterad: true,
          svar: svara(res, 200, { finns: true, id: start.id, utgang: start.utgang, maskerat: maskeraNummer(post.nummer) }),
        }
      } catch (fel) {
        return { hanterad: true, svar: vägfel(res, fel) }
      }
    }

    if (stig === '/api/autentisering/sms/logga-in') {
      if (req.method !== 'POST') return { hanterad: true, svar: svara(res, 405, { fel: 'Metoden stöds inte' }) }
      if (!kontrolleraOrigin(req)) return { hanterad: true, svar: svara(res, 403, { fel: 'Ogiltig origin' }) }
      const { data, svar: fel400 } = await läsKroppJson(req, res, 4 * 1024)
      if (fel400) return { hanterad: true, svar: fel400 }
      const ip = klientIp(req)
      const vänta = kontrolleraRate(ip, 'sms')
      if (vänta) return svara429(res, vänta, 'För många försök. Vänta och försök igen.')
      const löst = vagar.lösInKod(data?.id, data?.kod, 'inloggning')
      if (löst.fel) {
        räknaMisslyckande(ip, 'sms')
        return { hanterad: true, svar: svara(res, 401, { fel: löst.fel }) }
      }
      const anvandare = await lasAnvandare(dataDir, löst.anvandareId)
      if (!anvandare) {
        räknaMisslyckande(ip, 'sms')
        return { hanterad: true, svar: svara(res, 401, { fel: 'Kontot finns inte längre' }) }
      }
      rensaMisslyckanden(ip, 'sms')
      const secure = ärSäker(req)
      const setCookie = [
        cookie(COOKIE, skapaSession(anvandare), { maxAge: Math.floor(IDLE_MS / 1000), secure }),
        cookie(ENHET_COOKIE, await kommIhågEnhet(anvandare, req), { maxAge: Math.floor(ENHET_MS / 1000), secure }),
      ]
      return {
        hanterad: true,
        svar: svaraMedCookie(res, 200, { anvandare: publikAnvandare(anvandare), demo }, setCookie),
      }
    }

    // ——— översikten på säkerhetssidan ————————————————————————

    if (stig === '/api/autentisering/sakerhet' && req.method === 'GET') {
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      const nummer = await vagar.läsNummer(anvandare.id)
      return {
        hanterad: true,
        svar: svara(res, 200, {
          passkeys: await vagar.listaPasskeys(anvandare.id),
          enheter: await vagar.listaEnheter(anvandare.id),
          fragor: vagar.öppnaFrågor(anvandare.id),
          sms: {
            påslaget: smsVäg.påslaget,
            // Numret självt lämnar aldrig servern i gränssnittet — bara de
            // fyra sista siffrorna.
            maskerat: nummer ? maskeraNummer(nummer.nummer) : '',
            verifierad: nummer?.verifierad ?? null,
          },
          passkeyMöjligt: passkeyMöjligtHär(req),
        }),
      }
    }

    // Kontots egen export av inloggningsuppgifterna. Arbetsytans export
    // (/api/export) tar medvetet aldrig med konton eller autentisering, så
    // det här är stället där man ser vad ting sparar om ens inloggning.
    if (stig === '/api/autentisering/sakerhet/export' && req.method === 'GET') {
      const anvandare = await anvandareFrån(req)
      if (!anvandare) return { hanterad: true, svar: svara(res, 401, { fel: 'Inte inloggad' }) }
      const nummer = await vagar.läsNummer(anvandare.id)
      const kropp = JSON.stringify({
        konto: { id: anvandare.id, namn: anvandare.namn, epost: anvandare.epost },
        passkeys: await vagar.listaPasskeys(anvandare.id),
        enheter: await vagar.listaEnheter(anvandare.id),
        sms: nummer ? { nummer: nummer.nummer, verifierad: nummer.verifierad } : null,
        uttagen: new Date().toISOString(),
      }, null, 2)
      res.writeHead(200, {
        ...SÄKERHETS_HUVUDEN,
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(kropp),
        'Cache-Control': 'no-store',
        'Content-Disposition': 'attachment; filename="ting-inloggning.json"',
      })
      res.end(kropp)
      return { hanterad: true }
    }

    if (stig.startsWith('/api/autentisering/')) {
      return { hanterad: true, svar: svara(res, 404, { fel: 'Hittades inte' }) }
    }

    return { hanterad: false }
  }

  function ärPublikSida(stig) {
    // Externa delningslänkar är avsiktligt nåbara utan inloggning — åtkomst
    // styrs istället av den oguessbara token:en i sökvägen (se drive.mjs:
    // lösDelningstoken). Ingen annan Drive-/dokumentdata exponeras här.
    if (stig === '/dela' || stig.startsWith('/dela/')) return true
    if (stig === '/api/dela' || stig.startsWith('/api/dela/')) return true
    return stig === '/inloggning' ||
      stig === '/inloggning.html' ||
      stig === '/inloggning/' ||
      stig === '/inloggning/app.js' ||
      stig === '/inloggning/inloggning.css' ||
      stig === '/manifest.webmanifest' ||
      stig === '/service-worker.js' ||
      stig === '/ikon-192.png' ||
      stig === '/ikon-180.png' ||
      stig === '/ikon-512.png' ||
      stig === '/teman.js' ||
      stig === '/teman.css' ||
      stig === '/kontor/blommor.svg' ||
      stig === '/kontor/pixelvik.svg' ||
      stig === '/stil.css' ||
      stig === '/granssnitt.css'
  }

  async function krävInloggning(req, res, url, stig) {
    const anvandare = await anvandareFrån(req) ?? await anvandareFrånEnhet(req, res)
    if (anvandare) return { anvandare }
    if (ärPublikSida(stig)) return { publik: true }

    if (stig.startsWith('/api/')) {
      svara(res, 401, { fel: 'Inte inloggad' })
      return null
    }

    const ärSida = req.method === 'GET' || req.method === 'HEAD'
    const sistaDel = stig.split('/').pop() ?? ''
    const harÄndelse = sistaDel.includes('.')
    if (ärSida && (!harÄndelse || sistaDel.endsWith('.html'))) {
      const nasta = normaliseraNasta(`${url.pathname}${url.search}`)
      omdirigera(res, `/inloggning?nasta=${encodeURIComponent(nasta)}`)
      return null
    }
    if (ärSida) {
      svara(res, 404, { fel: 'Hittades inte' })
      return null
    }
    svara(res, 405, { fel: 'Metoden stöds inte' })
    return null
  }

  async function init() {
    dummyHash = await hashLosenord(randomBytes(24).toString('hex'))
    if (process.env.TING_TEST_LAGE === '1' && testAnvandare) {
      const epost = saneraEnkelText(testAnvandare, 254).toLowerCase()
      test = await hittaAnvandareViaEpost(dataDir, epost)
      if (!test) {
        throw new Error(`Testanvändaren ${epost} finns inte`)
      }
      console.warn(`ting: testinloggning aktiv för ${epost} (endast loopback)`)
    }
    const städning = setInterval(() => städaSessioner(), 60_000)
    städning.unref?.()
    return { demo, test: Boolean(test) }
  }

  return {
    init,
    hanteraOffentlig,
    krävInloggning,
    kontrolleraOrigin,
    hashLosenord,
    verifieraLosenord,
    skapaSession,
    anvandareFrån,
    publikAnvandare,
    vagar,
    stäng: () => {
      sessioner.clear()
      vagar.stäng()
    },
  }
}
