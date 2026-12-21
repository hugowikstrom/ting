import { filÄndrad } from './soksignal.mjs'
// Kalender: händelser i lokal tid utan tidszoner. Deltagare
// löses mot den gemensamma katalogen och sparas som en läsbar ögonblicksbild.

import { join } from 'node:path'
import {
  arDatum,
  arTid,
  giltigtId,
  lasJson,
  listaJson,
  nuIso,
  saneraEnkelText,
  saneraText,
  serialisera,
  skapaId,
  skrivJson,
} from './lagring.mjs'
import { lasPerson } from './personer.mjs'
import { lasRum, skapaRum } from './moten.mjs'
import { läggTillDagar, minuterFrånMidnatt, skillnadDagar, tidFrånMinuter, veckodag } from '../web/kontor/tid.js'
import {
  MAX_ANTAL,
  flyttaUndantag,
  förskjutSerie,
  månadsreglerFör,
  saneraSerie,
  serieTillfällen,
  tillfälleNummer,
} from '../web/kalender/serie.js'

function fel(status, meddelande) {
  throw Object.assign(new Error(meddelande), { status })
}

const SVAR_VARDEN = new Set(['ja', 'nej', 'kanske'])
const SVAR_PAMINNELSEVAL = new Set([5, 10, 15, 30, 60, 1440])

function saneraSvar(indata) {
  const ut = {}
  if (!indata || typeof indata !== 'object') return ut
  for (const [personId, svar] of Object.entries(indata)) {
    if (giltigtId(personId) && SVAR_VARDEN.has(svar)) ut[personId] = svar
  }
  return ut
}

export function kalenderMapp(dataDir) {
  return join(dataDir, 'kalender')
}

export async function lösDeltagare(dataDir, lista) {
  if (!Array.isArray(lista)) return []
  const ut = []
  const sedda = new Set()
  for (const post of lista.slice(0, 50)) {
    const id = typeof post === 'string' ? post : post?.id
    if (!giltigtId(id) || sedda.has(id)) continue
    const person = await lasPerson(dataDir, id)
    if (!person) continue
    sedda.add(id)
    ut.push({
      id: person.id,
      typ: person.typ,
      namn: person.namn,
      epost: person.epost,
    })
  }
  return ut
}

// --- Flera kalendrar ---------------------------------------------------
// Kalendrarna är gemensamma för arbetsytan, precis som händelserna. Listan
// ligger i en egen fil bredvid händelserna; filnamnet är inget giltigt id och
// kan därför aldrig förväxlas med en händelse. En händelse utan kalender, eller
// med en kalender som har tagits bort, hör till den första (Arbetsytan).

export const STANDARDKALENDER = 'arbetsytan'
const MAX_KALENDRAR = 20
// Mönstret är kalenderns kännetecken utöver färgen, så att kalendrar går att
// skilja åt också i gråskala.
const MÖNSTER = ['hel', 'streckad', 'prickad', 'dubbel']
const KALENDERFÄRGER = ['#1a73e8', '#188038', '#d93025', '#9334e6', '#007b83', '#b06000', '#616161']

function kalenderfil(dataDir) {
  return join(kalenderMapp(dataDir), '_kalendrar.json')
}

function saneraFärg(värde) {
  return typeof värde === 'string' && /^#[0-9a-f]{6}$/i.test(värde) ? värde.toLowerCase() : null
}

async function läsKalenderlista(dataDir) {
  const sparad = await lasJson(kalenderfil(dataDir))
  const lista = Array.isArray(sparad?.lista) ? sparad.lista.filter((k) => giltigtId(k?.id) && k.namn) : []
  if (!lista.some((k) => k.id === STANDARDKALENDER)) {
    lista.unshift({ id: STANDARDKALENDER, namn: 'Arbetsytan', farg: KALENDERFÄRGER[0], monster: MÖNSTER[0] })
  }
  return lista
}

export async function listaKalendrar(dataDir) {
  return läsKalenderlista(dataDir)
}

function ändraKalendrar(dataDir, fn) {
  return serialisera('kalender-lista', async () => {
    const lista = await läsKalenderlista(dataDir)
    const resultat = await fn(lista)
    await skrivJson(kalenderfil(dataDir), { typ: 'kalendrar', lista })
    return { ...resultat, kalendrar: lista }
  })
}

function kalendernamn(lista, indata, egetId = null) {
  const namn = saneraEnkelText(indata?.namn, 60)
  if (!namn) fel(400, 'Kalendern behöver ett namn')
  if (lista.some((k) => k.id !== egetId && k.namn.toLowerCase() === namn.toLowerCase())) {
    fel(409, 'Det finns redan en kalender med det namnet')
  }
  return namn
}

export async function skapaKalender(dataDir, indata) {
  return ändraKalendrar(dataDir, (lista) => {
    if (lista.length >= MAX_KALENDRAR) fel(400, `Högst ${MAX_KALENDRAR} kalendrar`)
    const upptagna = new Set(lista.map((k) => k.monster))
    const kalender = {
      id: skapaId(),
      namn: kalendernamn(lista, indata),
      farg: saneraFärg(indata?.farg) ?? KALENDERFÄRGER[lista.length % KALENDERFÄRGER.length],
      monster: MÖNSTER.find((m) => !upptagna.has(m)) ?? MÖNSTER[lista.length % MÖNSTER.length],
    }
    lista.push(kalender)
    return { kalender }
  })
}

export async function sparaKalender(dataDir, id, indata) {
  return ändraKalendrar(dataDir, (lista) => {
    const kalender = lista.find((k) => k.id === id)
    if (!kalender) fel(404, 'Kalendern finns inte')
    if (indata?.namn !== undefined) kalender.namn = kalendernamn(lista, indata, id)
    if (indata?.farg !== undefined) kalender.farg = saneraFärg(indata.farg) ?? kalender.farg
    if (MÖNSTER.includes(indata?.monster)) kalender.monster = indata.monster
    return { kalender }
  })
}

// Händelserna ligger kvar och visas i Arbetsytan: de skrivs inte om, utan
// en okänd kalender tolkas som standardkalendern när de läses.
export async function taBortKalender(dataDir, id) {
  if (id === STANDARDKALENDER) fel(400, 'Arbetsytans kalender kan inte tas bort')
  return ändraKalendrar(dataDir, (lista) => {
    const index = lista.findIndex((k) => k.id === id)
    if (index < 0) fel(404, 'Kalendern finns inte')
    lista.splice(index, 1)
    return {}
  })
}

async function giltigKalender(dataDir, id) {
  if (!giltigtId(id) || id === STANDARDKALENDER) return null
  return (await läsKalenderlista(dataDir)).some((k) => k.id === id) ? id : null
}

// Ett upprepningsslutdatum som ligger före seriens (nya) startdatum gör att
// serien inte får några förekomster alls - hela serien skulle tyst försvinna
// ur alla vyer utan felmeddelande. Hellre avvisa.
function saneraUpprepningMedGräns(indata, startDatum) {
  const upprepning = saneraSerie(indata, startDatum)
  if (upprepning?.slutDatum && upprepning.slutDatum < startDatum) {
    fel(400, 'Upprepningens slutdatum ligger före startdatumet')
  }
  return upprepning
}

function saneraHändelse(indata, {
  id,
  version,
  skapad,
  andrad,
  skapadAv = null,
  deltagare = [],
  svar = {},
}) {
  const titel = saneraEnkelText(indata?.titel, 300)
  if (!titel) fel(400, 'Händelsen behöver en titel')
  if (!arDatum(indata?.startDatum)) fel(400, 'Ogiltigt startdatum')
  const heldag = indata?.helaDagen === true
  const slutDatum = arDatum(indata?.slutDatum) ? indata.slutDatum : indata.startDatum
  if (slutDatum < indata.startDatum) fel(400, 'Slutdatum ligger före startdatum')

  let startTid = null
  let slutTid = null
  if (!heldag) {
    startTid = arTid(indata?.startTid) ? indata.startTid : '09:00'
    slutTid = arTid(indata?.slutTid) ? indata.slutTid : '10:00'
    if (slutDatum === indata.startDatum && slutTid <= startTid) {
      fel(400, 'Sluttiden måste ligga efter starttiden')
    }
  }

  const upprepning = saneraUpprepningMedGräns(indata?.upprepning, indata.startDatum)
  const angivna = upprepning ? indata.undantag ?? [] : []
  if (!Array.isArray(angivna) || !angivna.every(arDatum)) fel(400, 'Ange högst 365 giltiga undantagsdatum')
  const undantag = [...new Set(angivna)].sort()
  if (undantag.length > 365) fel(400, 'Ange högst 365 giltiga undantagsdatum')

  const händelse = {
    id,
    typ: 'handelse',
    titel,
    helaDagen: heldag,
    startDatum: indata.startDatum,
    startTid,
    slutDatum,
    slutTid,
    plats: saneraEnkelText(indata?.plats, 200),
    beskrivning: saneraText(indata?.beskrivning, 5000).trim(),
    deltagare,
    moteRum: giltigtId(indata?.moteRum) ? indata.moteRum : null,
    farg: saneraFärg(indata?.farg),
    upprepning,
    undantag,
    paminnelseMinuter: SVAR_PAMINNELSEVAL.has(Number(indata?.paminnelseMinuter))
      ? Number(indata.paminnelseMinuter)
      : null,
    svar: saneraSvar(svar),
    skapadAv: skapadAv ?? null,
    version,
    skapad,
    andrad,
  }
  // Valfria fält skrivs bara när de används, så att äldre händelser och
  // nya utan kalender eller ursprung ser likadana ut på disk.
  if (giltigtId(indata?.kalender) && indata.kalender !== STANDARDKALENDER) händelse.kalender = indata.kalender
  const icsUid = saneraEnkelText(indata?.icsUid, 300)
  if (icsUid) händelse.icsUid = icsUid
  return händelse
}

function medMöteslänk(post) {
  return post.moteRum
    ? { ...post, moteLank: `/meet?rum=${encodeURIComponent(post.moteRum)}` }
    : { ...post, moteLank: null }
}

export async function listaHändelser(dataDir, {
  fran = '',
  till = '',
} = {}) {
  const kända = new Set((await läsKalenderlista(dataDir)).map((k) => k.id))
  const poster = (await listaJson(kalenderMapp(dataDir)))
    .filter((post) => post.typ === 'handelse' && giltigtId(post.id))
    .map((post) => ({ ...post, kalender: kända.has(post.kalender) ? post.kalender : STANDARDKALENDER }))

  // Expandera bara till konkreta förekomster när perioden är avgränsad
  // (kalendervyerna). En obegränsad fråga (t.ex. full ICS-export) behåller
  // seriens enda post - där uttrycks upprepningen som RRULE istället.
  const bunden = Boolean(fran && till)
  const expanderade = poster.flatMap((post) => {
    if (!post.upprepning || !bunden) {
      if (fran && post.slutDatum < fran) return []
      if (till && post.startDatum > till) return []
      return [post]
    }
    const spannDagar = skillnadDagar(post.startDatum, post.slutDatum) ?? 0
    // Ta med förekomster som redan pågår när vyn börjar.
    const frånStart = läggTillDagar(fran, -spannDagar)
    const undantag = new Set(post.undantag)
    const tillfällen = serieTillfällen(post.startDatum, post.upprepning, frånStart, till)
    return tillfällen.filter(start => !undantag.has(start)).map((start) => ({
      ...post,
      startDatum: start,
      slutDatum: spannDagar > 0 ? läggTillDagar(start, spannDagar) : start,
      serieStart: post.startDatum,
      serieSlut: post.slutDatum,
      virtuellInstans: start !== post.startDatum,
    }))
  })

  expanderade.sort((a, b) =>
    a.startDatum.localeCompare(b.startDatum) ||
    String(a.startTid ?? '').localeCompare(String(b.startTid ?? '')) ||
    a.titel.localeCompare(b.titel, 'sv'))
  return expanderade.map(medMöteslänk)
}

export async function lasHändelse(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(join(kalenderMapp(dataDir), `${id}.json`))
  return post?.typ === 'handelse' ? medMöteslänk(post) : null
}

async function rumFörHändelse(dataDir, indata, befintlig, skapadAv) {
  if (indata?.moteRum) {
    const rum = await lasRum(dataDir, indata.moteRum)
    if (!rum) fel(400, 'Mötesrummet finns inte')
    return rum.id
  }
  if (indata?.skapaMeet === true) {
    if (befintlig?.moteRum) return befintlig.moteRum
    const rum = await skapaRum(dataDir, {
      namn: saneraEnkelText(indata?.titel, 160) || befintlig?.titel || 'Möte',
      skapadAv,
    })
    return rum.id
  }
  if (indata?.skapaMeet === false) return null
  return befintlig?.moteRum ?? null
}

export async function skapaHändelse(dataDir, indata, { skapadAv = null, inbjudan = null } = {}) {
  const deltagare = await lösDeltagare(dataDir, indata?.deltagare)
  const rum = await rumFörHändelse(dataDir, indata, null, skapadAv)
  const kalender = await giltigKalender(dataDir, indata?.kalender)
  return serialisera('kalender-skapande', async () => {
    const nu = nuIso()
    const händelse = saneraHändelse(
      { ...indata, moteRum: rum, kalender },
      {
        id: skapaId(),
        version: 1,
        skapad: nu,
        andrad: nu,
        skapadAv,
        deltagare,
      },
    )
    if (inbjudan) händelse.inbjudan = inbjudan
    await skrivJson(join(kalenderMapp(dataDir), `${händelse.id}.json`), händelse)
    return medMöteslänk(händelse)
  })
}

function versionskontroll(befintlig, indata) {
  if (befintlig?.typ !== 'handelse') fel(404, 'Händelsen finns inte')
  if (!Number.isInteger(indata?.version) || indata.version !== befintlig.version) {
    const konflikt = Object.assign(new Error('Händelsen har ändrats'), { status: 409 })
    konflikt.aktuell = medMöteslänk(befintlig)
    throw konflikt
  }
}

// När en serie flyttas eller får en ny regel utan att undantagen anges ska
// ett avbokat tillfälle förbli avbokat: det följer med till sin nya dag.
function serieEfterÄndring(befintlig, indata) {
  if (!befintlig.upprepning) return {}
  const nyStart = arDatum(indata?.startDatum) ? indata.startDatum : befintlig.startDatum
  const ut = {}
  if (indata?.upprepning === undefined && nyStart !== befintlig.startDatum) {
    ut.upprepning = förskjutSerie(befintlig.upprepning, befintlig.startDatum, nyStart)
  }
  const nySerie = saneraSerie(ut.upprepning ?? (indata?.upprepning === undefined ? befintlig.upprepning : indata.upprepning), nyStart)
  if (indata?.undantag === undefined && nySerie && befintlig.undantag?.length) {
    ut.undantag = flyttaUndantag(befintlig.startDatum, befintlig.upprepning, nyStart, nySerie, befintlig.undantag)
  }
  return ut
}

export async function sparaHändelse(dataDir, id, indata) {
  return serialisera(`kalender:${id}`, async () => {
    const befintlig = await lasJson(join(kalenderMapp(dataDir), `${id}.json`))
    versionskontroll(befintlig, indata)
    const deltagare = indata?.deltagare === undefined
      ? befintlig.deltagare ?? []
      : await lösDeltagare(dataDir, indata.deltagare)
    const rum = await rumFörHändelse(dataDir, indata, befintlig, befintlig.skapadAv)
    const kalender = await giltigKalender(dataDir, indata?.kalender === undefined ? befintlig.kalender : indata.kalender)
    const händelse = saneraHändelse(
      { ...befintlig, ...indata, ...serieEfterÄndring(befintlig, indata), moteRum: rum, kalender },
      {
        id,
        version: befintlig.version + 1,
        skapad: befintlig.skapad,
        svar: befintlig.svar,
        andrad: nuIso(),
        skapadAv: befintlig.skapadAv,
        deltagare,
      },
    )
    if (befintlig.inbjudan) händelse.inbjudan = befintlig.inbjudan
    else if (deltagare.length || befintlig.sekvens != null || befintlig.deltagare?.length) händelse.sekvens = (befintlig.sekvens ?? 0) + 1
    await skrivJson(join(kalenderMapp(dataDir), `${id}.json`), händelse)
    return medMöteslänk(händelse)
  })
}

// Ändra ett enda tillfälle i en serie, eller det tillfället och alla
// följande. Serien behåller sitt id; det ändrade blir en egen händelse.
//   omfattning "tillfalle": tillfället avbokas i serien och ersätts av en
//     fristående händelse.
//   omfattning "foljande": serien slutar dagen före och en ny serie börjar.
// `indata.tillfalle` är tillfällets ursprungliga datum; `indata.startDatum`
// och övriga fält beskriver den nya händelsen.
export async function sparaDelAvSerie(dataDir, id, indata, { skapadAv = null } = {}) {
  const omfattning = indata?.omfattning
  if (omfattning !== 'tillfalle' && omfattning !== 'foljande') fel(400, 'Ogiltig omfattning')
  return serialisera(`kalender:${id}`, async () => {
    const stig = join(kalenderMapp(dataDir), `${id}.json`)
    const befintlig = await lasJson(stig)
    versionskontroll(befintlig, indata)
    if (!befintlig.upprepning) fel(400, 'Händelsen är ingen serie')
    const datum = indata.tillfalle
    const nummer = tillfälleNummer(befintlig.startDatum, befintlig.upprepning, datum)
    if (nummer < 0 || (befintlig.undantag ?? []).includes(datum)) fel(400, 'Tillfället finns inte i serien')
    if (omfattning === 'foljande' && nummer === 0) fel(400, 'Det första tillfället ändras med hela serien')

    const { version, omfattning: _o, tillfalle: _t, id: _id, ...fält } = indata
    const nyStart = arDatum(fält.startDatum) ? fält.startDatum : datum
    const spann = skillnadDagar(befintlig.startDatum, befintlig.slutDatum) ?? 0
    const grund = {
      ...befintlig,
      startDatum: nyStart,
      slutDatum: läggTillDagar(nyStart, spann),
      ...fält,
      icsUid: undefined,
    }
    const kvar = { ...befintlig }
    if (omfattning === 'tillfalle') {
      grund.upprepning = null
      grund.undantag = []
      kvar.undantag = [...new Set([...(befintlig.undantag ?? []), datum])].sort()
    } else {
      const gammal = befintlig.upprepning
      let ny = fält.upprepning === undefined ? förskjutSerie(gammal, datum, nyStart) : fält.upprepning
      if (fält.upprepning === undefined && gammal.antal) ny = { ...ny, antal: gammal.antal - nummer }
      grund.upprepning = ny
      const nySanerad = saneraSerie(ny, nyStart)
      grund.undantag = nySanerad
        ? flyttaUndantag(datum, gammal, nyStart, nySanerad, (befintlig.undantag ?? []).filter((d) => d >= datum))
        : []
      kvar.upprepning = { ...gammal, slutDatum: läggTillDagar(datum, -1) }
      if (gammal.antal) kvar.upprepning.antal = nummer
      kvar.undantag = (befintlig.undantag ?? []).filter((d) => d < datum)
    }

    const deltagare = fält.deltagare === undefined
      ? befintlig.deltagare ?? []
      : await lösDeltagare(dataDir, fält.deltagare)
    const rum = await rumFörHändelse(dataDir, fält, befintlig, befintlig.skapadAv)
    const kalender = await giltigKalender(dataDir, fält.kalender === undefined ? befintlig.kalender : fält.kalender)
    const nu = nuIso()
    const händelse = saneraHändelse({ ...grund, moteRum: rum, kalender }, {
      id: skapaId(),
      version: 1,
      skapad: nu,
      andrad: nu,
      skapadAv: skapadAv ?? befintlig.skapadAv,
      deltagare,
      svar: befintlig.svar,
    })
    const serie = saneraHändelse(kvar, {
      id,
      version: befintlig.version + 1,
      skapad: befintlig.skapad,
      andrad: nu,
      skapadAv: befintlig.skapadAv,
      deltagare: befintlig.deltagare ?? [],
      svar: befintlig.svar,
    })
    await skrivJson(join(kalenderMapp(dataDir), `${händelse.id}.json`), händelse)
    if (befintlig.inbjudan) serie.inbjudan = befintlig.inbjudan
    else if (serie.deltagare.length) serie.sekvens = (befintlig.sekvens ?? 0) + 1
    await skrivJson(stig, serie)
    return { handelse: medMöteslänk(händelse), serie: medMöteslänk(serie) }
  })
}

export async function taBortHändelse(dataDir, id, version = null) {
  return serialisera(`kalender:${id}`, async () => {
    const befintlig = await lasJson(join(kalenderMapp(dataDir), `${id}.json`))
    if (befintlig?.typ !== 'handelse') return false
    if (version !== null && version !== befintlig.version) fel(409, 'Händelsen har ändrats. Läs in kalendern igen.')
    const { rm } = await import('node:fs/promises')
    await rm(join(kalenderMapp(dataDir), `${id}.json`), { force: true })
    filÄndrad(join(kalenderMapp(dataDir), `${id}.json`))
    return true
  })
}

export async function sättSvar(dataDir, id, personId, svar, frånFil = null) {
  if (!giltigtId(personId)) fel(400, 'Ogiltig person')
  if (!SVAR_VARDEN.has(svar) && svar !== null) fel(400, 'Ogiltigt svar')
  return serialisera(`kalender:${id}`, async () => {
    const befintlig = await lasJson(join(kalenderMapp(dataDir), `${id}.json`))
    if (befintlig?.typ !== 'handelse') fel(404, 'Händelsen finns inte')
    if (frånFil && deltagareFörSvar(befintlig, frånFil.post, frånFil.jag)?.id !== personId) fel(400, 'Svaret matchar inte mötet')
    const ärDeltagare = (befintlig.deltagare ?? []).some((d) => d.id === personId)
    if (!ärDeltagare) fel(403, 'Du är inte inbjuden till händelsen')
    const svarKarta = { ...(befintlig.svar ?? {}) }
    if (svar === null) delete svarKarta[personId]
    else svarKarta[personId] = svar
    const uppdaterad = {
      ...befintlig,
      svar: svarKarta,
      version: befintlig.version + 1,
      andrad: nuIso(),
    }
    await skrivJson(join(kalenderMapp(dataDir), `${id}.json`), uppdaterad)
    return medMöteslänk(uppdaterad)
  })
}

// --- ICS-import -------------------------------------------------------

function icsAvveckla(text) {
  // Rader som fortsätter med ett inledande mellanslag/tab hör ihop med
  // föregående rad (RFC 5545 "line folding").
  return String(text ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .reduce((rader, rad) => {
      if ((rad.startsWith(' ') || rad.startsWith('\t')) && rader.length) {
        rader[rader.length - 1] += rad.slice(1)
      } else if (rad.trim()) {
        rader.push(rad)
      }
      return rader
    }, [])
}

function icsUnescape(text) {
  // Måste ske i ett enda vänster-till-höger-pass: separata sekventiella
  // replace-anrop kan läsa om en redan avkodad bakstreck på nytt (t.ex. ett
  // textfält som slutar på en bokstavlig bakstreck följt av "n" avkodas fel
  // till en bakstreck + radbrytning istället för bakstreck + "n").
  return String(text ?? '').replace(/\\(.)/g, (_, tecken) => {
    if (tecken === 'n' || tecken === 'N') return '\n'
    if (tecken === ',' || tecken === ';' || tecken === '\\') return tecken
    return `\\${tecken}`
  })
}

// Delar "NAMN;PARAM=...:värde" vid det första kolonet som inte står inom
// citattecken. Outlook skriver gärna tidszoner som TZID="(UTC+01:00) Berlin".
function delaRad(rad) {
  let citat = false
  for (let i = 0; i < rad.length; i += 1) {
    if (rad[i] === '"') citat = !citat
    else if (rad[i] === ':' && !citat) return [rad.slice(0, i), rad.slice(i + 1)]
  }
  return null
}

// Beskrivningar från Google och Outlook kan vara HTML. Kalendern visar ren
// text, så länkar skrivs ut och övriga taggar tas bort.
function textUtanHtml(text) {
  if (!/<\/?(a|b|i|u|br|p|div|span|ul|ol|li|strong|em|html|body|font|h[1-6]|script|style)\b[^>]*>/i.test(text)) return text
  const tecken = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" }
  return text
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<a\b[^>]*\bhref\s*=\s*["']?(https?:[^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/gi,
      (_, adress, etikett) => {
        const ren = etikett.replace(/<[^>]*>/g, '').trim()
        return !ren || ren === adress ? adress : `${ren} (${adress})`
      })
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, namn) => tecken[namn])
    .replace(/\n{3,}/g, '\n\n')
}

// Kalendern har ett gemensamt lokalt klockslag. Flytande tider behålls.
// UTC och namngivna zoner översätts till svensk väggtid vid import.
const klockor = new Map()

function klocka(zon) {
  // Den lokala QuickJS-kärnan lånar tidszonerna från webbläsaren.
  if (typeof Intl === 'undefined') return { format: ms => globalThis.zontid(zon, ms) }
  // En formaterare är dyr att skapa och en fil nämner samma zon tusentals gånger.
  if (!klockor.has(zon)) {
    if (klockor.size > 200) klockor.clear()
    klockor.set(zon, new Intl.DateTimeFormat('sv-SE', {
      timeZone: zon, dateStyle: 'short', timeStyle: 'medium',
    }))
  }
  return klockor.get(zon)
}

const svenskTid = klocka('Europe/Stockholm')

// Outlook och Exchange namnger tidszoner på Windows-vis. Tabellen täcker de
// zoner som brukar förekomma; övriga okända namn gör att tiden inte tolkas.
const WINDOWSZONER = {
  'W. Europe Standard Time': 'Europe/Berlin',
  'Central Europe Standard Time': 'Europe/Budapest',
  'Central European Standard Time': 'Europe/Warsaw',
  'Romance Standard Time': 'Europe/Paris',
  'GMT Standard Time': 'Europe/London',
  'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'FLE Standard Time': 'Europe/Helsinki',
  'GTB Standard Time': 'Europe/Bucharest',
  'E. Europe Standard Time': 'Europe/Chisinau',
  'Turkey Standard Time': 'Europe/Istanbul',
  'Russian Standard Time': 'Europe/Moscow',
  'Israel Standard Time': 'Asia/Jerusalem',
  'South Africa Standard Time': 'Africa/Johannesburg',
  'Arabian Standard Time': 'Asia/Dubai',
  'India Standard Time': 'Asia/Kolkata',
  'China Standard Time': 'Asia/Shanghai',
  'Singapore Standard Time': 'Asia/Singapore',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'Korea Standard Time': 'Asia/Seoul',
  'AUS Eastern Standard Time': 'Australia/Sydney',
  'New Zealand Standard Time': 'Pacific/Auckland',
  'Eastern Standard Time': 'America/New_York',
  'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver',
  'US Mountain Standard Time': 'America/Phoenix',
  'Pacific Standard Time': 'America/Los_Angeles',
  'Alaskan Standard Time': 'America/Anchorage',
  'Hawaiian Standard Time': 'Pacific/Honolulu',
  'Atlantic Standard Time': 'America/Halifax',
  'E. South America Standard Time': 'America/Sao_Paulo',
  'Argentina Standard Time': 'America/Argentina/Buenos_Aires',
  UTC: 'UTC',
  'Coordinated Universal Time': 'UTC',
}

function zonnamn(fält) {
  const rå = /;TZID=(?:"([^"]+)"|([^;:]+))/i.exec(fält)
  const namn = (rå?.[1] ?? rå?.[2] ?? '').trim()
  if (!namn) return ''
  if (WINDOWSZONER[namn]) return WINDOWSZONER[namn]
  // Äldre program skriver zonen som en sökväg: /mozilla.org/20050126_1/Europe/Stockholm
  const sökväg = /\/([A-Z][A-Za-z]+\/[A-Za-z_\/-]+)$/.exec(namn)
  return sökväg && namn.startsWith('/') ? sökväg[1] : namn
}

function tolkaIcsDatumTid(värde, fält = '') {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(String(värde ?? '').trim())
  if (!m) return null
  const [, år, månad, dag, h, min, sek, utc] = m
  const datum = `${år}-${månad}-${dag}`
  if (!arDatum(datum)) return null
  if (h === undefined) return { datum, tid: null, helDag: true }
  const tid = h + ':' + min
  if (!arTid(tid) || Number(sek) > 59) return null
  const zon = zonnamn(fält)
  if (!utc && !zon) return { datum, tid, helDag: false }
  const lokal = datum + ' ' + tid + ':' + sek
  const mål = Date.parse(lokal.replace(' ', 'T') + 'Z')
  if (!Number.isFinite(mål)) return null
  let stämpel = mål
  if (!utc) {
    // Utgå från föregående dags offset så att den första förekomsten
    // väljs när ett klockslag upprepas på hösten.
    let format
    try { format = klocka(zon) } catch { return null }
    stämpel -= 86400000
    for (let i = 0; i < 3; i++) {
      const visad = format.format(stämpel)
      if (!visad) return null
      if (visad === lokal) break
      stämpel += mål - Date.parse(visad.replace(' ', 'T') + 'Z')
    }
    if (format.format(stämpel) !== lokal) return null
  }
  const svensk = svenskTid.format(stämpel)
  return { datum: svensk.slice(0, 10), tid: svensk.slice(11, 16), helDag: false }
}

// En serie kan bara behållas om klockslaget är detsamma i Sverige året om.
// Det gäller flytande tid och zoner som följer samma klocka som Stockholm
// (Berlin, Paris, Oslo och så vidare), men inte UTC eller New York.
function gårSomSvenskTid(värde, fält) {
  if (String(värde).endsWith('Z')) return false
  const zon = zonnamn(fält)
  if (!zon) return true
  const år = Number(String(värde).slice(0, 4)) || 2026
  try {
    const format = klocka(zon)
    return [Date.UTC(år, 0, 15, 12), Date.UTC(år, 6, 15, 12), Date.UTC(år, 2, 29, 12), Date.UTC(år, 9, 27, 12)]
      .every((ms) => format.format(ms) === svenskTid.format(ms))
  } catch {
    return false
  }
}

function tolkaVaraktighet(värde) {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(värde ?? '').trim())
  if (!m) return null
  const [, v = 0, d = 0, h = 0, min = 0] = m
  const minuter = ((Number(v) * 7 + Number(d)) * 24 + Number(h)) * 60 + Number(min)
  return minuter > 0 && minuter <= 366 * 1440 ? minuter : null
}

const ICS_FREKVENS = { dag: 'DAILY', vecka: 'WEEKLY', manad: 'MONTHLY', ar: 'YEARLY' }
const ICS_DAGAR = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']

// Översätter en RRULE till tings serier. Regler som ting inte kan återge
// exakt ger null, och händelsen importeras då som ett enda tillfälle i
// stället för att bli en serie med fel dagar.
function tolkaSerie(regel, startDatum) {
  const fält = {}
  for (const del of String(regel).split(';')) {
    const [namn, värde] = del.split('=')
    if (!namn || värde === undefined || !/^[\w,+-]+$/.test(värde)) return null
    fält[namn.toUpperCase()] = värde.toUpperCase()
  }
  const kända = ['FREQ', 'INTERVAL', 'UNTIL', 'COUNT', 'BYDAY', 'BYSETPOS', 'BYMONTHDAY', 'BYMONTH', 'WKST']
  if (Object.keys(fält).some((namn) => !kända.includes(namn))) return null
  let typ = Object.keys(ICS_FREKVENS).find(t => ICS_FREKVENS[t] === fält.FREQ)
  const intervall = Number(fält.INTERVAL ?? 1)
  if (!typ || !Number.isInteger(intervall) || intervall < 1 || intervall > 365) return null
  const slutDatum = fält.UNTIL ? tolkaIcsDatumTid(fält.UNTIL)?.datum ?? null : null
  if (fält.UNTIL && !arDatum(slutDatum)) return null
  const serie = { typ, intervall, slutDatum }

  if (fält.COUNT !== undefined) {
    const antal = Number(fält.COUNT)
    if (!Number.isInteger(antal) || antal < 1) return null
    // Fler tillfällen än ting räknar behandlas som en serie utan slut.
    if (antal <= MAX_ANTAL) serie.antal = antal
  }

  const startdag = veckodag(startDatum)
  const start = { dag: Number(startDatum.slice(8)), månad: Number(startDatum.slice(5, 7)) }
  const dagar = fält.BYDAY ? fält.BYDAY.split(',') : []

  if (typ === 'dag' || typ === 'vecka') {
    if (fält.BYSETPOS || fält.BYMONTHDAY || fält.BYMONTH) return null
    if (dagar.length) {
      const nummer = dagar.map((d) => ICS_DAGAR.indexOf(d) + 1)
      if (nummer.includes(0) || !nummer.includes(startdag)) return null
      // "Varje dag, måndag till fredag" är en veckoserie med valda dagar.
      if (typ === 'dag' && intervall !== 1) return null
      if (typ === 'dag' && nummer.length === 7) return serie
      serie.typ = typ = 'vecka'
      if (nummer.length > 1) {
        if (intervall > 1 && fält.WKST && fält.WKST !== 'MO') return null
        serie.veckodagar = [...new Set(nummer)].sort((a, b) => a - b)
      }
    }
    return serie
  }

  if (typ === 'manad') {
    if (fält.BYMONTH) return null
    if (dagar.length) {
      if (dagar.length !== 1 || fält.BYMONTHDAY) return null
      const m = /^([+-]?\d)?(MO|TU|WE|TH|FR|SA|SU)$/.exec(dagar[0])
      const ordning = Number(m?.[1] ?? fält.BYSETPOS)
      if (!m || (m[1] && fält.BYSETPOS)) return null
      const regel = { ordning, veckodag: ICS_DAGAR.indexOf(m[2]) + 1 }
      // Regeln måste stämma med startdagen, annars börjar serien en annan dag.
      if (!månadsreglerFör(startDatum).some((r) => r.ordning === regel.ordning && r.veckodag === regel.veckodag)) return null
      serie.manadsregel = regel
      return serie
    }
    if (fält.BYSETPOS) return null
    if (fält.BYMONTHDAY !== undefined) {
      const dag = Number(fält.BYMONTHDAY)
      // Tings månadsserie tar sista dagen i korta månader, så "sista dagen"
      // kan återges när serien börjar den 31:a. Dag 29 och 30 skiljer sig.
      if (dag === -1 ? start.dag !== 31 : dag !== start.dag || dag > 28) return null
    }
    return serie
  }

  if (dagar.length || fält.BYSETPOS) return null
  if (fält.BYMONTH !== undefined && Number(fält.BYMONTH) !== start.månad) return null
  if (fält.BYMONTHDAY !== undefined && Number(fält.BYMONTHDAY) !== start.dag) return null
  return serie
}

// Gränser som håller en fientlig eller trasig fil från att uppta servern.
const MAX_TOLKADE = 5000
const MAX_UNDANTAG_I_FIL = 1000
const MAX_HTML = 8000

// Läser filens händelser en och en, utan att jämföra dem med varandra.
const deltagarsvar = { ja: 'ACCEPTED', nej: 'DECLINED', kanske: 'TENTATIVE' }

function adress(värde) {
  const text = värde?.replace(/^mailto:/i, '').toLowerCase()
  return /^[a-z0-9._+-]+@[a-z0-9.-]+$/.test(text ?? '') ? text : null
}

function deltagareFörSvar(möte, post, jag) {
  if (!jag?.id || möte?.skapadAv !== jag.id || post.arrangör !== adress(jag.epost) ||
      !post.arrangör || post.ändratTillfälle || post.uid !== möte.id + '@ting' ||
      (post.sekvens ?? 0) !== (möte.sekvens ?? 0) || post.gäster?.length !== 1) return
  const gäst = post.gäster[0]
  if (gäst.svar) return möte.deltagare.find(d => adress(d.epost) === gäst.epost)
}

export function tolkaICS(text) {
  const rader = icsAvveckla(text)
  const händelser = []
  let aktuell = null
  const metod = rader.find(rad => /^METHOD:/i.test(rad))?.trim().toUpperCase().slice(7)
  let regel, förenkla, felTid, djup, varaktighet, larm

  for (const rad of rader) {
    const märke = rad.trim().toUpperCase()
    if (märke === 'BEGIN:VEVENT' && !aktuell) {
      aktuell = metod ? { metod } : {}
      regel = null
      förenkla = false
      felTid = false
      djup = 0
      varaktighet = null
      larm = false
      continue
    }
    if (märke === 'END:VEVENT') {
      if (aktuell?.metod === 'REPLY') {
        händelser.push(aktuell)
        if (händelser.length >= MAX_TOLKADE) break
      } else if (aktuell?.titel && (aktuell.startDatum || felTid)) {
        if (aktuell.startDatum && !aktuell.slutDatum && varaktighet) {
          if (aktuell.helaDagen) {
            aktuell.slutDatum = läggTillDagar(aktuell.startDatum, Math.max(0, Math.ceil(varaktighet / 1440) - 1))
            aktuell.slutTid = null
          } else {
            const slut = minuterFrånMidnatt(aktuell.startTid) + varaktighet
            aktuell.slutDatum = läggTillDagar(aktuell.startDatum, Math.floor(slut / 1440))
            aktuell.slutTid = tidFrånMinuter(slut)
          }
        }
        // Utan sluttid får mötet kalenderns vanliga timme, även över midnatt.
        if (aktuell.startTid && !aktuell.slutDatum) {
          const slut = minuterFrånMidnatt(aktuell.startTid) + 60
          aktuell.slutDatum = slut >= 1440 ? läggTillDagar(aktuell.startDatum, 1) : aktuell.startDatum
          aktuell.slutTid = tidFrånMinuter(slut)
        }
        const serie = regel && !förenkla && aktuell.startDatum ? tolkaSerie(regel, aktuell.startDatum) : null
        if (serie) aktuell.upprepning = serie
        if (aktuell.beskrivning) aktuell.beskrivning = textUtanHtml(aktuell.beskrivning.slice(0, MAX_HTML)).trim().slice(0, 5000)
        händelser.push({ ...aktuell, felTid, förenklad: Boolean(regel && !serie) })
        if (händelser.length >= MAX_TOLKADE) break
      }
      aktuell = null
      continue
    }
    if (!aktuell) continue
    if (märke.startsWith('BEGIN:')) {
      djup++
      larm = djup === 1 && märke === 'BEGIN:VALARM'
    }
    if (märke.startsWith('END:')) djup--
    if (märke.startsWith('BEGIN:') || märke.startsWith('END:')) continue

    const delad = delaRad(rad)
    if (!delad) continue
    const [nyckelDel, värde] = delad
    const nyckel = nyckelDel.split(';')[0].toUpperCase()

    if (djup) {
      // Första larmet blir påminnelsen, om ting har ett motsvarande val.
      if (larm && nyckel === 'TRIGGER' && aktuell.paminnelseMinuter === undefined) {
        const före = /^-P/.test(värde) ? tolkaVaraktighet(värde.slice(1)) : null
        if (SVAR_PAMINNELSEVAL.has(före)) aktuell.paminnelseMinuter = före
      }
      continue
    }

    if (nyckel === 'ORGANIZER') aktuell.arrangör = adress(värde)
    else if (nyckel === 'SEQUENCE') aktuell.sekvens = /^\d{1,9}$/.test(värde) ? Number(värde) : -1
    else if (nyckel === 'ATTENDEE' && adress(värde)) {
      const status = /;PARTSTAT=([A-Z-]+)/i.exec(nyckelDel)?.[1]?.toUpperCase()
      const svar = Object.keys(deltagarsvar).find(k => deltagarsvar[k] === status)
      aktuell.gäster ??= []
      if (aktuell.gäster.length < 500) aktuell.gäster.push({ epost: adress(värde), svar })
    }
    else if (nyckel === 'SUMMARY') aktuell.titel = icsUnescape(värde).slice(0, 300)
    else if (nyckel === 'LOCATION') aktuell.plats = icsUnescape(värde).slice(0, 200)
    else if (nyckel === 'DESCRIPTION') aktuell.beskrivning = icsUnescape(värde).slice(0, 20000)
    else if (nyckel === 'UID') aktuell.uid = värde.trim().slice(0, 250)
    else if (nyckel === 'STATUS') aktuell.inställd = värde.trim().toUpperCase() === 'CANCELLED'
    else if (nyckel === 'RRULE') regel = värde.trim()
    else if (nyckel === 'DURATION') varaktighet = tolkaVaraktighet(värde)
    else if (nyckel === 'RECURRENCE-ID') {
      aktuell.tillfälle = tolkaIcsDatumTid(värde, nyckelDel)?.datum ?? null
      aktuell.ändratTillfälle = true
    } else if (nyckel === 'EXDATE') {
      aktuell.undantag ??= []
      for (const del of värde.split(',', MAX_UNDANTAG_I_FIL)) {
        if (aktuell.undantag.length >= MAX_UNDANTAG_I_FIL) break
        const t = tolkaIcsDatumTid(del, nyckelDel)
        if (t) aktuell.undantag.push(t.datum)
        else förenkla = true
      }
    } else if (nyckel === 'DTSTART') {
      if (!gårSomSvenskTid(värde.trim(), nyckelDel)) förenkla = true
      const t = tolkaIcsDatumTid(värde, nyckelDel)
      if (!t) felTid = true
      if (t) { aktuell.startDatum = t.datum; aktuell.startTid = t.tid; aktuell.helaDagen = t.helDag }
    } else if (nyckel === 'DTEND') {
      const t = tolkaIcsDatumTid(värde, nyckelDel)
      if (!t) felTid = true
      if (t) {
        // Heldagshändelsers DTEND är exklusivt i iCalendar (dagen efter).
        aktuell.slutDatum = t.helDag ? icsDatumMinusEnDag(t.datum) : t.datum
        aktuell.slutTid = t.tid
      }
    }
  }
  return händelser
}

function icsDatumMinusEnDag(datumStr) {
  const [år, månad, dag] = datumStr.split('-').map(Number)
  const dt = new Date(Date.UTC(år, månad - 1, dag - 1))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

// Sätter ihop filens händelser till det som ska importeras: ett ändrat
// tillfälle (RECURRENCE-ID) tas ur sin serie och blir en egen händelse,
// inställda och otolkbara poster märks med skälet till att de hoppas över.
export function granskaICS(text) {
  const poster = tolkaICS(text).map((post) => ({ ...post, hoppaÖver: null }))
  const serier = new Map()
  for (const post of poster) {
    if (post.uid && post.upprepning && !post.ändratTillfälle) serier.set(post.uid, post)
  }
  for (const post of poster) {
    if (post.metod === 'REPLY') continue
    if (post.ändratTillfälle) {
      const serie = serier.get(post.uid)
      if (serie && post.tillfälle) (serie.undantag ??= []).push(post.tillfälle)
      delete post.upprepning
      post.förenklad = false
    }
    if (post.felTid) post.hoppaÖver = 'Tiden gick inte att tolka'
    else if (post.inställd || post.metod === 'CANCEL') post.hoppaÖver = 'Inställd'
    else if (post.slutDatum && (post.slutDatum < post.startDatum ||
      (!post.helaDagen && post.slutDatum === post.startDatum && post.slutTid <= post.startTid))) {
      post.hoppaÖver = 'Slutet ligger före starten'
    } else if (post.helaDagen && post.slutDatum && post.slutDatum < post.startDatum) {
      post.hoppaÖver = 'Slutet ligger före starten'
    }
    if (post.helaDagen && !post.slutDatum) post.slutDatum = post.startDatum
  }
  for (const post of poster) {
    if (!post.undantag) continue
    post.undantag = post.upprepning ? [...new Set(post.undantag)].sort().slice(0, 365) : []
    if (!post.undantag.length) delete post.undantag
  }
  return poster
}

// Nyckeln som känner igen en händelse från samma fil nästa gång den importeras.
function ursprungsnyckel(post) {
  if (!post.uid) return ''
  return post.ändratTillfälle ? `${post.uid}#${post.tillfälle ?? post.startDatum}` : post.uid
}

function innehållsnyckel(post) {
  return [post.titel, post.startDatum, post.helaDagen ? '' : post.startTid, post.slutDatum, post.helaDagen ? '' : post.slutTid].join('|')
}

// Vad en import skulle göra, utan att göra det. Varje post får ett index som
// används för att välja vilka som ska importeras.
export async function förhandsgranskaICS(dataDir, text, jag = null) {
  const poster = granskaICS(text)
  const befintliga = (await listaJson(kalenderMapp(dataDir))).filter((post) => post.typ === 'handelse')
  const ursprung = new Set(befintliga.map((post) => post.icsUid).filter(Boolean))
  const egna = new Map(befintliga.map(post => [post.id + '@ting', post]))
  const innehåll = new Set(befintliga.map(innehållsnyckel))
  const sedda = new Set()
  return poster.map((post, index) => {
    if (post.metod === 'REPLY') {
      const möte = egna.get(post.uid)
      const person = deltagareFörSvar(möte, post, jag)
      return { index, metod: post.metod, titel: person ? möte.titel : 'Mötessvar',
        plats: person ? `${person.epost} · ${post.gäster[0].svar} · Kontrollera avsändaren innan du godkänner` : '',
        hoppaÖver: person ? null : 'Matchar ingen aktuell inbjudan från dig' }
    }
    const nyckel = ursprungsnyckel(post)
    const iFilen = nyckel && sedda.has(nyckel)
    if (nyckel) sedda.add(nyckel)
    return {
      ...post,
      index,
      dubblett: !post.hoppaÖver && Boolean(
        iFilen || (nyckel && (ursprung.has(nyckel) || egna.has(nyckel))) ||
        innehåll.has(innehållsnyckel({ ...post, slutDatum: post.slutDatum || post.startDatum })),
      ),
    }
  })
}

const MAX_IMPORT = 200

// Utan `välj` importeras allt som går att importera. Med `välj` (index från
// förhandsgranskningen) importeras bara de valda.
export async function importeraICS(dataDir, text, { skapadAv = null, välj = null, kalender = null, jag = null } = {}) {
  const tolkade = granskaICS(text)
  let skapade = 0
  let förenklade = 0
  let behandlade = 0
  for (const [index, h] of tolkade.entries()) {
    if (välj && !välj.has(index)) continue
    if (behandlade >= MAX_IMPORT) break
    behandlade += 1
    if (h.hoppaÖver) continue
    try {
      if (h.metod === 'REPLY') {
        // Ett filbaserat svar kräver ett aktivt val av mötesägaren.
        const id = h.uid?.replace(/@ting$/, '')
        if (!välj || !giltigtId(id)) continue
        const person = deltagareFörSvar(await lasHändelse(dataDir, id), h, jag)
        if (!person) continue
        await sättSvar(dataDir, id, person.id, h.gäster[0].svar, { post: h, jag })
        skapade++
        continue
      }
      const inbjudan = h.metod === 'REQUEST' && h.uid && h.arrangör && jag?.id &&
        !h.ändratTillfälle && (h.sekvens ?? 0) >= 0 && h.arrangör !== adress(jag.epost)
        ? { arrangör: h.arrangör, uid: h.uid, sekvens: h.sekvens ?? 0,
            vidarebefordrad: !h.gäster?.some(g => g.epost === adress(jag.epost)) }
        : null
      await skapaHändelse(dataDir, {
        deltagare: inbjudan ? [jag.id] : [],
        titel: h.titel,
        upprepning: h.upprepning,
        undantag: h.undantag,
        helaDagen: Boolean(h.helaDagen),
        startDatum: h.startDatum,
        startTid: h.startTid,
        slutDatum: h.slutDatum || h.startDatum,
        slutTid: h.slutTid,
        plats: h.plats,
        beskrivning: h.beskrivning,
        paminnelseMinuter: h.paminnelseMinuter,
        icsUid: ursprungsnyckel(h),
        kalender,
      }, { skapadAv, inbjudan })
      skapade += 1
      if (h.förenklad) förenklade += 1
    } catch (fel) {
      if (fel.status !== 400) throw fel
    }
  }
  return { skapade, förenklade, totalt: välj ? välj.size : tolkade.length }
}

function icsEscape(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

function icsRad(etikett, värde) {
  if (!värde) return ''
  return `${etikett}:${icsEscape(värde)}\r\n`
}

function icsDatumPlusEnDag(datumStr) {
  const [år, månad, dag] = datumStr.split('-').map(Number)
  const dt = new Date(Date.UTC(år, månad - 1, dag + 1))
  return `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(dt.getUTCDate()).padStart(2, '0')}`
}

function icsStämpel() {
  return `${nuIso().replace(/[-:]/g, '').replace(/\.\d+/, '')}`
}

function icsLarm(minuter) {
  if (!minuter) return ''
  const före = minuter % 1440 === 0 ? `P${minuter / 1440}D` : minuter % 60 === 0 ? `PT${minuter / 60}H` : `PT${minuter}M`
  return `BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Påminnelse\r\nTRIGGER:-${före}\r\nEND:VALARM\r\n`
}

export function mötesfil(post, metod, jag) {
  const egen = adress(jag?.epost)
  if (!egen || !jag.id) fel(403, 'E-postadress saknas')
  const svar = post.svar?.[jag.id]
  const inbjudan = post.inbjudan
  let rader
  if (metod === 'REQUEST' && !inbjudan && post.skapadAv === jag.id) {
    const gäster = [...new Set(post.deltagare.map(d => adress(d.epost)).filter(Boolean))]
    if (!gäster.length) fel(400, 'Deltagare med e-postadress saknas')
    rader = [`ORGANIZER:mailto:${egen}`, ...gäster.map(e => `ATTENDEE;RSVP=TRUE:mailto:${e}`)]
  } else if (metod === 'REPLY' && inbjudan && post.skapadAv === jag.id && svar &&
      post.deltagare.some(d => d.id === jag.id)) {
    rader = [`ORGANIZER:mailto:${inbjudan.arrangör}`, `ATTENDEE;PARTSTAT=${deltagarsvar[svar]}:mailto:${egen}`]
  } else fel(403, 'Kan inte skapa mötesfilen')
  const uid = inbjudan?.uid ?? post.id + '@ting'
  rader.unshift('UID:' + uid, 'SEQUENCE:' + (inbjudan?.sekvens ?? post.sekvens ?? 0))
  // Ett svar ska aldrig lämna ut lokala anteckningar eller andra gäster.
  const kort = metod === 'REPLY'
    ? ['BEGIN:VEVENT', 'DTSTAMP:' + icsStämpel(), ...rader, 'END:VEVENT', ''].map(vikRad).join('\r\n')
    : genereraICS({ ...post, paminnelseMinuter: null })
    .replace(/^UID:.*$/m, () => rader.map(vikRad).join('\r\n'))
  return 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//ting//kalender//SV\r\nMETHOD:' + metod +
    '\r\n' + kort + 'END:VCALENDAR\r\n'
}

export function genereraICS(handelse) {
  if (!handelse) return ''
  let kort = 'BEGIN:VEVENT\r\n'
  kort += `UID:${handelse.id}@ting\r\n`
  kort += `DTSTAMP:${icsStämpel()}\r\n`
  if (handelse.helaDagen) {
    kort += `DTSTART;VALUE=DATE:${handelse.startDatum.replace(/-/g, '')}\r\n`
    kort += `DTEND;VALUE=DATE:${icsDatumPlusEnDag(handelse.slutDatum)}\r\n`
  } else {
    kort += `DTSTART:${handelse.startDatum.replace(/-/g, '')}T${(handelse.startTid ?? '09:00').replace(':', '')}00\r\n`
    kort += `DTEND:${handelse.slutDatum.replace(/-/g, '')}T${(handelse.slutTid ?? '10:00').replace(':', '')}00\r\n`
  }
  kort += icsRad('SUMMARY', handelse.titel)
  kort += icsRad('LOCATION', handelse.plats)
  kort += icsRad('DESCRIPTION', handelse.beskrivning)
  const rrule = icsRRule(handelse.upprepning, handelse.helaDagen)
  if (rrule) {
    kort += `RRULE:${rrule}\r\n`
    for (const datum of handelse.undantag ?? []) {
      const dag = datum.replace(/-/g, '')
      kort += handelse.helaDagen
        ? `EXDATE;VALUE=DATE:${dag}\r\n`
        : `EXDATE:${dag}T${handelse.startTid.replace(':', '')}00\r\n`
    }
  }
  if (!handelse.helaDagen) kort += icsLarm(handelse.paminnelseMinuter)
  kort += 'END:VEVENT\r\n'
  return kort.split('\r\n').map(vikRad).join('\r\n')
}

function vikRad(rad) {
  let ut = ''
  let längd = 0
  for (const tecken of rad) {
    const byte = Buffer.byteLength(tecken)
    if (längd + byte > 75) {
      ut += '\r\n '
      längd = 1
    }
    ut += tecken
    längd += byte
  }
  return ut
}

function icsRRule(upprepning, heldag) {
  const frekvens = ICS_FREKVENS[upprepning?.typ]
  if (!frekvens) return ''
  let rad = `FREQ=${frekvens}`
  if (upprepning.intervall > 1) rad += `;INTERVAL=${upprepning.intervall}`
  if (upprepning.antal) rad += `;COUNT=${upprepning.antal}`
  if (upprepning.slutDatum) rad += `;UNTIL=${upprepning.slutDatum.replace(/-/g, '')}${heldag ? '' : 'T235959'}`
  if (upprepning.veckodagar?.length) rad += `;BYDAY=${upprepning.veckodagar.map((d) => ICS_DAGAR[d - 1]).join(',')}`
  if (upprepning.manadsregel) rad += `;BYDAY=${upprepning.manadsregel.ordning}${ICS_DAGAR[upprepning.manadsregel.veckodag - 1]}`
  return rad
}

// En bokningslänk skickar samma möte till båda parter, så att det hamnar
// rätt även i Outlook eller Google Kalender. Arrangören är kalenderns ägare
// och gästen den som bokat; en bokning är alltid arrangörens eget möte och
// behöver därför inte mötesfil():s regler för svar på en inbjudan. Samma
// vikning, escaping och UID som resten av ics-utbytet, så att en avbokning
// (METHOD:CANCEL med en högre SEQUENCE) tar bort rätt post hos mottagaren.
export function bokningsfil(handelse, { metod = 'REQUEST', arrangor = null, gaster = [], sekvens = 0 } = {}) {
  if (!handelse) return ''
  const arrangörsadress = adress(arrangor)
  const rader = [
    `UID:${handelse.id}@ting`,
    `SEQUENCE:${Number.isInteger(sekvens) && sekvens >= 0 ? sekvens : 0}`,
    ...(arrangörsadress ? [`ORGANIZER:mailto:${arrangörsadress}`] : []),
    ...[...new Set(gaster.map(adress).filter(Boolean))].map((e) => `ATTENDEE;RSVP=FALSE:mailto:${e}`),
    ...(metod === 'CANCEL' ? ['STATUS:CANCELLED'] : []),
  ]
  const kort = genereraICS({ ...handelse, paminnelseMinuter: handelse.paminnelseMinuter ?? null })
    .replace(/^UID:.*$/m, () => rader.map(vikRad).join('\r\n'))
  return 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//ting//kalender//SV\r\nCALSCALE:GREGORIAN\r\nMETHOD:' +
    metod + '\r\n' + kort + 'END:VCALENDAR\r\n'
}

export function genereraICSKatalog(handelser) {
  return 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//ting//kalender//SV\r\nCALSCALE:GREGORIAN\r\n' +
    handelser.map(genereraICS).join('') +
    'END:VCALENDAR\r\n'
}
