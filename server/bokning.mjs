// Bokningslänkar: ägaren delar en länk, någon utanför ting väljer en ledig
// tid, och mötet hamnar i kalendern. Samma sak som Calendly, Cal.com och
// Microsoft Bookings gör.
//
// Den publika sidan nås utan inloggning. Det är, vid sidan av Drives
// delningslänkar, den enda delen av ting som gör det, så hela modulen är
// skriven med det för ögonen:
//
//   * Ursprungsskyddet rörs inte. `kontrolleraOrigin` i server/ting.mjs
//     körs före all routing och kräver att en skrivning kommer från ting:s
//     egen adress. Bokningssidan ÄR en sida på ting (/boka/<token>), så
//     dess egna anrop bär rätt Origin och släpps igenom — den som inte är
//     inloggad är ändå på ting:s egen origin. Ingen väg kringgår kontrollen,
//     och ett formulär på någon annans sajt kan fortfarande inte boka.
//   * Den publika sidan får aldrig se vad ägaren gör. `ledigaTider` svarar
//     med tider, aldrig med upptagna tider, titlar, deltagare eller orsak.
//     Allt som lämnar modulen utåt går genom `publikTyp` och `publikBokning`.
//   * Bokningsnyckeln lagras bara som sha256 och jämförs i konstant tid.
//     Den skickas i kroppen, aldrig i en adress, eftersom proxyn loggar
//     adressrader (se fynd 6 i sakerhet-granskning.md). Den loggas aldrig.
//   * Två som bokar samtidigt kan inte ta samma tid: kontrollen och
//     skrivningen ligger i samma `serialisera`-kö, och kön är gemensam för
//     alla bokningstyper så att överlappande resursgrupper också täcks.
//   * Taken per IP och per bokningstyp följer samma tänk som
//     `kontrolleraRate` i server/auth.mjs.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { join } from 'node:path'
import {
  giltigtId,
  lasJson,
  listaJson,
  nuIso,
  saneraEnkelText,
  saneraText,
  serialisera,
  skapaId,
  skrivJson,
  arDatum,
  arTid,
  normaliseraEpost,
} from './lagring.mjs'
import { lasAnvandare } from './personer.mjs'
import {
  bokningsfil,
  listaHändelser,
  lasHändelse,
  skapaHändelse,
  sparaHändelse,
  taBortHändelse,
} from './kalender.mjs'
import { fårBokaFör } from './arbetsgrupper.mjs'
import { läggTillDagar, minuterFrånMidnatt, skillnadDagar, tidFrånMinuter, veckodag } from '../web/kontor/tid.js'
import { instansFrånVäggtid, isoMedOffset, saneraTidszon, väggtidIZon } from '../web/kalender/tidszon.js'

const MAX_TYPER = 40
const MAX_RESURSER = 10
const MAX_DAGAR_PER_FRÅGA = 62
const MAX_TIDER_PER_SVAR = 2000
const MAX_FÖNSTER_PER_DAG = 4
const LÄNGD_MIN = 5
const LÄNGD_MAX = 480

function fel(status, meddelande) {
  throw Object.assign(new Error(meddelande), { status })
}

export function bokningstypMapp(dataDir) {
  return join(dataDir, 'bokningstyper')
}

export function bokningMapp(dataDir) {
  return join(dataDir, 'bokningar')
}

function profilMapp(dataDir) {
  return join(dataDir, 'bokningsprofiler')
}

function sha256(text) {
  return createHash('sha256').update(String(text)).digest('hex')
}

// --- Tak per IP och per bokningstyp -----------------------------------
// Samma tänk som auth.mjs: en hink per nyckel i ett glidande fönster, och
// bara minnet — en omstart nollställer, vilket är acceptabelt för ett tak
// som ska stoppa spam, inte skydda en hemlighet.

const hinkar = new Map()

export function nollställTak() {
  hinkar.clear()
}

export function kontrolleraTak(nyckel, tak, fönsterMs, nu = Date.now()) {
  const post = hinkar.get(nyckel)
  if (!post || nu - post.start > fönsterMs) {
    hinkar.set(nyckel, { start: nu, antal: 1 })
    if (hinkar.size > 5000) {
      for (const [k, v] of hinkar) if (nu - v.start > fönsterMs) hinkar.delete(k)
    }
    return 0
  }
  post.antal += 1
  if (post.antal > tak) return Math.max(1, Math.ceil((fönsterMs - (nu - post.start)) / 1000))
  return 0
}

// X-Forwarded-For sätter anroparen själv. Samma avvägning som auth.mjs och
// origin.mjs: huvudet läses bara när anropet kommer från den egna maskinen,
// alltså från den omvända proxyn, och då används det sista ledet.
export function klientadress(req) {
  const direkt = req?.socket?.remoteAddress || 'okänd'
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(direkt)) return direkt
  const led = String(req?.headers?.['x-forwarded-for'] ?? '')
    .split(',')
    .map((del) => del.trim())
    .filter(Boolean)
  return led.at(-1) ?? direkt
}

// --- Bokningsprofil per person ----------------------------------------
// Öppettider, framförhållning och — viktigast — samtycket till att alls
// bokas. Profilen ägs av personen själv; ingen annan skriver i den.

export const STANDARDDAGAR = { 1: [{ fran: '09:00', till: '17:00' }], 2: [{ fran: '09:00', till: '17:00' }], 3: [{ fran: '09:00', till: '17:00' }], 4: [{ fran: '09:00', till: '17:00' }], 5: [{ fran: '09:00', till: '17:00' }] }

function saneraFönster(indata) {
  if (!Array.isArray(indata)) return []
  const ut = []
  for (const post of indata.slice(0, MAX_FÖNSTER_PER_DAG)) {
    if (!arTid(post?.fran) || !arTid(post?.till)) continue
    if (minuterFrånMidnatt(post.till) <= minuterFrånMidnatt(post.fran)) continue
    ut.push({ fran: post.fran, till: post.till })
  }
  ut.sort((a, b) => a.fran.localeCompare(b.fran))
  // Överlappande fönster slås ihop, annars kan samma tid erbjudas två gånger.
  const slagna = []
  for (const post of ut) {
    const sist = slagna.at(-1)
    if (sist && minuterFrånMidnatt(post.fran) <= minuterFrånMidnatt(sist.till)) {
      if (post.till > sist.till) sist.till = post.till
      continue
    }
    slagna.push({ ...post })
  }
  return slagna
}

export function saneraDagar(indata, standard = null) {
  if (!indata || typeof indata !== 'object') return standard ? saneraDagar(standard) : {}
  const ut = {}
  for (let dag = 1; dag <= 7; dag += 1) {
    const fönster = saneraFönster(indata[dag] ?? indata[String(dag)])
    if (fönster.length) ut[dag] = fönster
  }
  return ut
}

function tal(värde, standard, min, max) {
  const n = Number(värde)
  if (!Number.isFinite(n)) return standard
  return Math.min(max, Math.max(min, Math.round(n)))
}

export function saneraProfil(indata, id) {
  return {
    id,
    typ: 'bokningsprofil',
    bokningsbar: indata?.bokningsbar === true,
    tidszon: saneraTidszon(indata?.tidszon),
    dagar: saneraDagar(indata?.dagar, STANDARDDAGAR),
    framforhallningTimmar: tal(indata?.framforhallningTimmar, 4, 0, 720),
    pausMinuter: tal(indata?.pausMinuter, 0, 0, 120),
    andrad: nuIso(),
  }
}

export async function lasProfil(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(join(profilMapp(dataDir), `${id}.json`))
  return post?.typ === 'bokningsprofil' ? post : null
}

export async function sparaProfil(dataDir, id, indata) {
  if (!giltigtId(id)) fel(400, 'Ogiltig person')
  return serialisera(`bokningsprofil:${id}`, async () => {
    const profil = saneraProfil({ ...(await lasProfil(dataDir, id)), ...indata }, id)
    await skrivJson(join(profilMapp(dataDir), `${id}.json`), profil)
    return profil
  })
}

// --- Bokningstyper ----------------------------------------------------

function typfil(dataDir, id) {
  return join(bokningstypMapp(dataDir), `${id}.json`)
}

async function saneraResurser(dataDir, indata, agare) {
  // Resurserna är en lista från början: en bokningslänk kan gälla flera
  // personer, och då måste alla vara lediga (Calendlys "collective").
  // Ägaren står alltid först och är alltid obligatorisk.
  const råa = Array.isArray(indata) ? indata : []
  const ut = [{ id: agare, valfri: false }]
  for (const post of råa.slice(0, MAX_RESURSER)) {
    const id = typeof post === 'string' ? post : post?.id
    if (!giltigtId(id) || ut.some((r) => r.id === id)) continue
    if (!(await lasAnvandare(dataDir, id))) fel(400, 'En av resurserna finns inte')
    // Behörigheten: att känna till ett person-id räcker inte. Personen
    // måste ha gjort sig bokningsbar i en arbetsgrupp som ägaren delar.
    if (!(await fårBokaFör(dataDir, agare, id))) {
      fel(403, 'Personen har inte gjort sig bokningsbar för dig')
    }
    const profil = await lasProfil(dataDir, id)
    if (!profil?.bokningsbar) fel(403, 'Personen har inte gjort sig bokningsbar för dig')
    ut.push({ id, valfri: (typeof post === 'object' && post?.valfri === true) })
  }
  return ut
}

export async function saneraTyp(dataDir, indata, bas) {
  const namn = saneraEnkelText(indata?.namn, 80)
  if (!namn) fel(400, 'Bokningstypen behöver ett namn')
  const resurser = indata?.resurser === undefined && bas.resurser
    ? bas.resurser
    : await saneraResurser(dataDir, indata?.resurser, bas.agare)
  return {
    id: bas.id,
    typ: 'bokningstyp',
    agare: bas.agare,
    namn,
    beskrivning: saneraText(indata?.beskrivning, 2000).trim(),
    plats: saneraEnkelText(indata?.plats, 200),
    langd: tal(indata?.langd, 30, LÄNGD_MIN, LÄNGD_MAX),
    token: bas.token,
    aktiv: indata?.aktiv === undefined ? bas.aktiv !== false : indata.aktiv !== false,
    kalender: giltigtId(indata?.kalender) ? indata.kalender : (bas.kalender ?? null),
    skapaMeet: indata?.skapaMeet === undefined ? bas.skapaMeet === true : indata.skapaMeet === true,
    resurser,
    tidszon: saneraTidszon(indata?.tidszon ?? bas.tidszon),
    dagar: saneraDagar(indata?.dagar ?? bas.dagar, STANDARDDAGAR),
    framforhallningTimmar: tal(indata?.framforhallningTimmar ?? bas.framforhallningTimmar, 4, 0, 720),
    horisontDagar: tal(indata?.horisontDagar ?? bas.horisontDagar, 30, 1, 365),
    pausMinuter: tal(indata?.pausMinuter ?? bas.pausMinuter, 0, 0, 120),
    maxPerDag: indata?.maxPerDag === null || indata?.maxPerDag === ''
      ? null
      : indata?.maxPerDag === undefined
        ? bas.maxPerDag ?? null
        : tal(indata.maxPerDag, 0, 0, 50) || null,
    version: bas.version,
    skapad: bas.skapad,
    andrad: bas.andrad,
  }
}

export async function lasTyp(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(typfil(dataDir, id))
  return post?.typ === 'bokningstyp' ? post : null
}

export async function listaTyper(dataDir, agare = null) {
  const alla = (await listaJson(bokningstypMapp(dataDir)))
    .filter((post) => post?.typ === 'bokningstyp' && giltigtId(post.id))
  const mina = agare ? alla.filter((post) => post.agare === agare) : alla
  return mina.sort((a, b) => String(a.namn).localeCompare(String(b.namn), 'sv'))
}

export async function hittaTypViaToken(dataDir, token) {
  if (typeof token !== 'string' || !/^[a-z0-9-]{20,64}$/.test(token)) return null
  const alla = await listaTyper(dataDir)
  return alla.find((post) => post.token === token) ?? null
}

export async function skapaTyp(dataDir, indata, agare) {
  if (!giltigtId(agare)) fel(403, 'Bara inloggade kan skapa bokningstyper')
  const nu = nuIso()
  const bas = {
    id: skapaId(),
    agare,
    token: skapaId(),
    aktiv: true,
    version: 1,
    skapad: nu,
    andrad: nu,
  }
  const post = await saneraTyp(dataDir, indata, bas)
  return serialisera('bokning', async () => {
    if ((await listaTyper(dataDir, agare)).length >= MAX_TYPER) fel(400, 'Du har redan för många bokningstyper')
    await skrivJson(typfil(dataDir, post.id), post)
    return post
  })
}

export async function sparaTyp(dataDir, id, indata, agare) {
  const befintlig = await lasTyp(dataDir, id)
  if (!befintlig) fel(404, 'Bokningstypen finns inte')
  if (befintlig.agare !== agare) fel(403, 'Bara ägaren ändrar bokningstypen')
  const post = await saneraTyp(dataDir, indata, {
    ...befintlig,
    version: befintlig.version + 1,
    andrad: nuIso(),
  })
  await skrivJson(typfil(dataDir, id), post)
  return post
}

export async function taBortTyp(dataDir, id, agare) {
  const befintlig = await lasTyp(dataDir, id)
  if (!befintlig) fel(404, 'Bokningstypen finns inte')
  if (befintlig.agare !== agare) fel(403, 'Bara ägaren tar bort bokningstypen')
  const { rm } = await import('node:fs/promises')
  await rm(typfil(dataDir, id), { force: true })
  return { borttagen: id }
}

// --- Bokningar --------------------------------------------------------

function bokningsfilväg(dataDir, id) {
  return join(bokningMapp(dataDir), `${id}.json`)
}

export async function lasBokning(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(bokningsfilväg(dataDir, id))
  return post?.typ === 'bokning' ? post : null
}

export async function listaBokningar(dataDir, { bokningstyp = null, status = null } = {}) {
  return (await listaJson(bokningMapp(dataDir)))
    .filter((post) => post?.typ === 'bokning' && giltigtId(post.id))
    .filter((post) => !bokningstyp || post.bokningstyp === bokningstyp)
    .filter((post) => !status || post.status === status)
    .sort((a, b) => `${a.datum}${a.tid}`.localeCompare(`${b.datum}${b.tid}`))
}

// --- Ledig tid --------------------------------------------------------

function snittAvFönster(a, b) {
  const ut = []
  for (const ett of a) {
    for (const två of b) {
      const fran = ett.fran > två.fran ? ett.fran : två.fran
      const till = ett.till < två.till ? ett.till : två.till
      if (minuterFrånMidnatt(fran) < minuterFrånMidnatt(till)) ut.push({ fran, till })
    }
  }
  return saneraFönster(ut)
}

// En person är upptagen av en händelse hon själv lagt in eller är deltagare
// i. Ingenting annat om händelsen läses här, och ingenting av den lämnar
// modulen: svaret utåt är bara ja eller nej per tidsfönster.
function berörPerson(händelse, personId) {
  return händelse.skapadAv === personId ||
    (händelse.deltagare ?? []).some((d) => d.id === personId)
}

function upptagnaIntervall(händelser, bokningar, personId) {
  const ut = []
  for (const h of händelser) {
    if (!berörPerson(h, personId)) continue
    if (h.helaDagen) {
      ut.push({ datum: h.startDatum, slutDatum: h.slutDatum, fran: '00:00', till: '24:00', heldag: true })
      continue
    }
    ut.push({
      datum: h.startDatum,
      slutDatum: h.slutDatum,
      fran: h.startTid ?? '00:00',
      till: h.slutTid ?? '24:00',
    })
  }
  for (const b of bokningar) {
    if (!(b.resurser ?? []).includes(personId)) continue
    ut.push({
      datum: b.datum,
      slutDatum: b.datum,
      fran: b.tid,
      till: tidFrånMinuter(minuterFrånMidnatt(b.tid) + b.langd),
      bokning: b.id,
    })
  }
  return ut
}

// Allt räknas i minuter från midnatt på ett datum. En händelse som sträcker
// sig över flera dygn täcker mellanliggande dygn helt.
function krockar(intervall, datum, start, slut) {
  for (const post of intervall) {
    if (datum < post.datum || datum > (post.slutDatum ?? post.datum)) continue
    const flerDygn = (post.slutDatum ?? post.datum) !== post.datum
    const från = datum === post.datum ? minuterFrånMidnatt(post.fran) ?? 0 : 0
    const till = !flerDygn || datum === post.slutDatum
      ? (post.till === '24:00' ? 1440 : minuterFrånMidnatt(post.till) ?? 1440)
      : 1440
    if (start < till && från < slut) return true
  }
  return false
}

function idagIZon(tidszon, nu) {
  return väggtidIZon(tidszon, nu).datum
}

// `utanBokning` räknar bort en viss bokning och dess händelse. Det behövs
// vid ombokning: den egna gamla tiden ska räknas som ledig, och den tid man
// står på just nu ska gå att välja igen utan att först avbokas.
export async function ledigaTider(dataDir, typ, { fran = '', till = '', nu = new Date(), utanBokning = null } = {}) {
  if (!typ?.aktiv) return { tidszon: typ?.tidszon ?? 'Europe/Stockholm', langd: typ?.langd ?? 30, dagar: [] }
  const tidszon = typ.tidszon
  const idag = idagIZon(tidszon, nu)
  const profiler = new Map()
  for (const resurs of typ.resurser) profiler.set(resurs.id, await lasProfil(dataDir, resurs.id))

  const framförhållning = Math.max(
    typ.framforhallningTimmar,
    ...[...profiler.values()].map((p) => p?.framforhallningTimmar ?? 0),
  )
  const paus = Math.max(typ.pausMinuter, ...[...profiler.values()].map((p) => p?.pausMinuter ?? 0))
  const tidigast = new Date(nu.getTime() + framförhållning * 3600_000)
  const sista = läggTillDagar(idag, typ.horisontDagar)

  let start = arDatum(fran) && fran > idag ? fran : idag
  let slut = arDatum(till) && till < sista ? till : sista
  if (slut < start) return { tidszon, langd: typ.langd, dagar: [] }
  if ((skillnadDagar(start, slut) ?? 0) > MAX_DAGAR_PER_FRÅGA) slut = läggTillDagar(start, MAX_DAGAR_PER_FRÅGA)

  const undantagsHändelse = utanBokning ? (await lasBokning(dataDir, utanBokning))?.handelse ?? null : null
  // En händelse kan börja dagen före och sträcka sig in i perioden.
  const händelser = (await listaHändelser(dataDir, { fran: läggTillDagar(start, -7), till: läggTillDagar(slut, 1) }))
    .filter((h) => !undantagsHändelse || h.id !== undantagsHändelse)
  const bokningar = (await listaBokningar(dataDir, { status: 'bokad' }))
    .filter((b) => !utanBokning || b.id !== utanBokning)
  const intervall = new Map()
  for (const resurs of typ.resurser) {
    intervall.set(resurs.id, upptagnaIntervall(händelser, bokningar, resurs.id))
  }

  const obligatoriska = typ.resurser.filter((r) => !r.valfri)
  const valfria = typ.resurser.filter((r) => r.valfri)
  const perDag = new Map()
  for (const b of bokningar) {
    if (b.bokningstyp !== typ.id) continue
    perDag.set(b.datum, (perDag.get(b.datum) ?? 0) + 1)
  }

  const dagar = []
  let antalTider = 0
  for (let datum = start; datum <= slut && antalTider < MAX_TIDER_PER_SVAR; datum = läggTillDagar(datum, 1)) {
    if (typ.maxPerDag && (perDag.get(datum) ?? 0) >= typ.maxPerDag) continue
    const dag = veckodag(datum)
    let fönster = typ.dagar[dag] ?? typ.dagar[String(dag)] ?? []
    if (!fönster.length) continue
    for (const resurs of obligatoriska) {
      const profil = profiler.get(resurs.id)
      if (!profil) continue
      fönster = snittAvFönster(fönster, profil.dagar[dag] ?? profil.dagar[String(dag)] ?? [])
      if (!fönster.length) break
    }
    if (!fönster.length) continue

    const tider = []
    for (const del of fönster) {
      const från = minuterFrånMidnatt(del.fran)
      const till2 = minuterFrånMidnatt(del.till)
      for (let minut = från; minut + typ.langd <= till2 && antalTider < MAX_TIDER_PER_SVAR; minut += typ.langd) {
        const tid = tidFrånMinuter(minut)
        const instans = instansFrånVäggtid(tidszon, datum, tid)
        if (!instans || instans < tidigast) continue
        const fri = (resursId) => !krockar(intervall.get(resursId) ?? [], datum, minut - paus, minut + typ.langd + paus)
        if (!obligatoriska.every((r) => fri(r.id))) continue
        if (valfria.length && !valfria.some((r) => fri(r.id))) continue
        tider.push({ tid, instans: isoMedOffset(tidszon, instans) })
        antalTider += 1
      }
    }
    if (tider.length) dagar.push({ datum, tider })
  }
  return { tidszon, langd: typ.langd, dagar }
}

// --- Det som får lämna servern utåt ------------------------------------

export function publikTyp(typ, värdnamn = []) {
  return {
    namn: typ.namn,
    beskrivning: typ.beskrivning,
    langd: typ.langd,
    plats: typ.plats,
    tidszon: typ.tidszon,
    horisontDagar: typ.horisontDagar,
    framforhallningTimmar: typ.framforhallningTimmar,
    flera: typ.resurser.length > 1,
    vardar: värdnamn.map((namn) => ({ namn })),
  }
}

// Den som bokat får se sin egen bokning, ingenting annat. Nyckeln följer
// aldrig med tillbaka och finns bara som hash på disk.
export function publikBokning(bokning, typ = null) {
  return {
    id: bokning.id,
    namn: bokning.namn,
    epost: bokning.epost,
    meddelande: bokning.meddelande,
    datum: bokning.datum,
    tid: bokning.tid,
    langd: bokning.langd,
    tidszon: bokning.tidszon,
    instans: bokning.instans,
    status: bokning.status,
    skapad: bokning.skapad,
    // Bokningstypens token följer med den egna bokningen: den som har
    // bokningsnyckeln kom in via just den länken och behöver den för att
    // kunna boka om. Inget nytt lämnas ut.
    ...(typ ? { bokningstyp: { namn: typ.namn, plats: typ.plats, langd: typ.langd, tidszon: typ.tidszon, token: typ.token } } : {}),
  }
}

function nyckelStämmer(given, hash) {
  if (typeof given !== 'string' || given.length < 20 || typeof hash !== 'string' || hash.length !== 64) return false
  const a = Buffer.from(sha256(given), 'hex')
  const b = Buffer.from(hash, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}

async function värdnamn(dataDir, typ) {
  const ut = []
  for (const resurs of typ.resurser) {
    const person = await lasAnvandare(dataDir, resurs.id)
    if (person?.namn) ut.push(person.namn)
  }
  return ut
}

// --- Att boka ---------------------------------------------------------

function kontrolleraUppgifter(indata) {
  const namn = saneraEnkelText(indata?.namn, 80)
  if (!namn) fel(400, 'Skriv ditt namn')
  const epost = normaliseraEpost(indata?.epost)
  if (!/^[^\s@]+@[^\s@.]+\.[^\s@]+$/.test(epost)) fel(400, 'Skriv en giltig e-postadress')
  return { namn, epost, meddelande: saneraText(indata?.meddelande, 2000).trim() }
}

// Allt som avgör om en tid är ledig läses om inne i kön, direkt före
// skrivningen. Kön heter 'bokning' för alla bokningstyper: två länkar kan
// dela en resurs, och då måste också de serialiseras mot varandra.
async function ledigEller409(dataDir, typ, datum, tid, { nu, utanBokning = null }) {
  const lediga = await ledigaTider(dataDir, typ, { fran: datum, till: datum, nu, utanBokning })
  const träff = lediga.dagar.find((d) => d.datum === datum)?.tider.find((t) => t.tid === tid)
  if (!träff) fel(409, 'Tiden är inte längre ledig. Välj en annan tid.')
  return träff
}

export async function boka(dataDir, token, indata, { nu = new Date() } = {}) {
  const uppgifter = kontrolleraUppgifter(indata)
  const datum = arDatum(indata?.datum) ? indata.datum : null
  const tid = arTid(indata?.tid) ? indata.tid : null
  if (!datum || !tid) fel(400, 'Välj en tid')
  const besökarzon = saneraTidszon(indata?.tidszon, '')

  return serialisera('bokning', async () => {
    const typ = await hittaTypViaToken(dataDir, token)
    if (!typ) fel(404, 'Bokningslänken finns inte')
    if (!typ.aktiv) fel(410, 'Bokningslänken är avstängd')
    const träff = await ledigEller409(dataDir, typ, datum, tid, { nu })

    // Vilka resurser som faktiskt bokas: alla obligatoriska, och den första
    // lediga av de valfria ("någon av dessa").
    const resurser = await väljResurser(dataDir, typ, datum, tid, nu)

    const nyckel = randomBytes(32).toString('base64url')
    const id = skapaId()
    const slutTid = tidFrånMinuter(minuterFrånMidnatt(tid) + typ.langd)
    const händelse = await skapaHändelse(dataDir, {
      titel: `${typ.namn} — ${uppgifter.namn}`,
      startDatum: datum,
      startTid: tid,
      slutDatum: datum,
      slutTid,
      plats: typ.plats,
      beskrivning: [
        `Bokad via ${typ.namn}.`,
        `${uppgifter.namn} <${uppgifter.epost}>`,
        uppgifter.meddelande,
      ].filter(Boolean).join('\n'),
      deltagare: resurser,
      kalender: typ.kalender ?? undefined,
      skapaMeet: typ.skapaMeet === true,
    }, { skapadAv: typ.agare })

    const bokning = {
      id,
      typ: 'bokning',
      bokningstyp: typ.id,
      handelse: händelse.id,
      resurser,
      namn: uppgifter.namn,
      epost: uppgifter.epost,
      meddelande: uppgifter.meddelande,
      datum,
      tid,
      langd: typ.langd,
      instans: träff.instans,
      tidszon: besökarzon || typ.tidszon,
      nyckelHash: sha256(nyckel),
      status: 'bokad',
      sekvens: 0,
      skapad: nuIso(),
      andrad: nuIso(),
    }
    await skrivJson(bokningsfilväg(dataDir, id), bokning)
    return { bokning, nyckel, typ, händelse }
  })
}

async function väljResurser(dataDir, typ, datum, tid, nu, utanBokning = null) {
  const obligatoriska = typ.resurser.filter((r) => !r.valfri).map((r) => r.id)
  const valfria = typ.resurser.filter((r) => r.valfri)
  if (!valfria.length) return obligatoriska
  const undantagsHändelse = utanBokning ? (await lasBokning(dataDir, utanBokning))?.handelse ?? null : null
  const händelser = (await listaHändelser(dataDir, { fran: läggTillDagar(datum, -7), till: läggTillDagar(datum, 1) }))
    .filter((h) => !undantagsHändelse || h.id !== undantagsHändelse)
  const bokningar = (await listaBokningar(dataDir, { status: 'bokad' }))
    .filter((b) => !utanBokning || b.id !== utanBokning)
  const start = minuterFrånMidnatt(tid)
  for (const resurs of valfria) {
    const upptagna = upptagnaIntervall(händelser, bokningar, resurs.id)
    if (!krockar(upptagna, datum, start - typ.pausMinuter, start + typ.langd + typ.pausMinuter)) {
      return [...obligatoriska, resurs.id]
    }
  }
  fel(409, 'Tiden är inte längre ledig. Välj en annan tid.')
}

export async function avboka(dataDir, id, nyckel, { orsak = '' } = {}) {
  return serialisera('bokning', async () => {
    const bokning = await lasBokning(dataDir, id)
    if (!bokning || !nyckelStämmer(nyckel, bokning.nyckelHash)) fel(404, 'Bokningen finns inte')
    if (bokning.status === 'avbokad') return { bokning, redan: true }
    const typ = await lasTyp(dataDir, bokning.bokningstyp)
    const händelse = bokning.handelse ? await lasHändelse(dataDir, bokning.handelse) : null
    // Ett möte, en post: händelsen har alla resurser som deltagare, så den
    // försvinner hos alla samtidigt när den tas bort.
    if (bokning.handelse) await taBortHändelse(dataDir, bokning.handelse)
    const uppdaterad = {
      ...bokning,
      status: 'avbokad',
      orsak: saneraEnkelText(orsak, 300),
      sekvens: (bokning.sekvens ?? 0) + 1,
      avbokad: nuIso(),
      andrad: nuIso(),
    }
    await skrivJson(bokningsfilväg(dataDir, id), uppdaterad)
    return { bokning: uppdaterad, typ, händelse }
  })
}

export async function bokaOm(dataDir, id, nyckel, indata, { nu = new Date() } = {}) {
  const datum = arDatum(indata?.datum) ? indata.datum : null
  const tid = arTid(indata?.tid) ? indata.tid : null
  if (!datum || !tid) fel(400, 'Välj en tid')
  return serialisera('bokning', async () => {
    const bokning = await lasBokning(dataDir, id)
    if (!bokning || !nyckelStämmer(nyckel, bokning.nyckelHash)) fel(404, 'Bokningen finns inte')
    if (bokning.status !== 'bokad') fel(410, 'Bokningen är avbokad')
    const typ = await lasTyp(dataDir, bokning.bokningstyp)
    if (!typ || !typ.aktiv) fel(410, 'Bokningslänken är avstängd')
    if (datum === bokning.datum && tid === bokning.tid) return { bokning, typ, oförändrad: true }

    const träff = await ledigEller409(dataDir, typ, datum, tid, { nu, utanBokning: id })
    const resurser = await väljResurser(dataDir, typ, datum, tid, nu, id)
    const slutTid = tidFrånMinuter(minuterFrånMidnatt(tid) + typ.langd)
    let händelse = bokning.handelse ? await lasHändelse(dataDir, bokning.handelse) : null
    if (händelse) {
      händelse = await sparaHändelse(dataDir, händelse.id, {
        ...händelse,
        startDatum: datum,
        startTid: tid,
        slutDatum: datum,
        slutTid,
        deltagare: resurser,
        version: händelse.version,
      })
    }
    const uppdaterad = {
      ...bokning,
      datum,
      tid,
      instans: träff.instans,
      resurser,
      sekvens: (bokning.sekvens ?? 0) + 1,
      andrad: nuIso(),
    }
    await skrivJson(bokningsfilväg(dataDir, id), uppdaterad)
    return { bokning: uppdaterad, typ, händelse }
  })
}

// --- ics till båda parter ---------------------------------------------

export async function bokningensIcs(dataDir, bokning, typ, { metod = 'REQUEST' } = {}) {
  const ägare = await lasAnvandare(dataDir, typ?.agare)
  const gäster = [bokning.epost]
  for (const resursId of bokning.resurser ?? []) {
    if (resursId === typ?.agare) continue
    const person = await lasAnvandare(dataDir, resursId)
    if (person?.epost) gäster.push(person.epost)
  }
  const händelse = bokning.handelse ? await lasHändelse(dataDir, bokning.handelse) : null
  const stomme = händelse ?? {
    id: bokning.handelse ?? bokning.id,
    titel: `${typ?.namn ?? 'Möte'} — ${bokning.namn}`,
    helaDagen: false,
    startDatum: bokning.datum,
    startTid: bokning.tid,
    slutDatum: bokning.datum,
    slutTid: tidFrånMinuter(minuterFrånMidnatt(bokning.tid) + bokning.langd),
    plats: typ?.plats ?? '',
    beskrivning: '',
  }
  return bokningsfil(stomme, {
    metod,
    arrangor: ägare?.epost ?? null,
    gaster: gäster,
    sekvens: bokning.sekvens ?? 0,
  })
}

export { sha256 as bokningsnyckelHash, nyckelStämmer }
