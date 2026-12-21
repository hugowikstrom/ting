import { filÄndrad } from './soksignal.mjs'
// Projekt: enkel projektplanering med gnattschema. Varje projekt äger en
// lista uppgifter (med start/slut/framsteg/beroenden/tilldelade personer) så
// att gnattvyn kan rendera alla rader utan att fråga flera filer. Samma
// lagrings- och versionsmönster som rita.mjs/presentation.mjs.

import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  giltigtId,
  nuIso,
  saneraEnkelText,
  saneraEnum,
  saneraFarg,
  saneraText,
  arDatum,
} from './lagring.mjs'
import { lasPerson } from './personer.mjs'
import { projektrader } from '../web/projekt/csv.js'
import { projektläge } from '../web/projekt/lage.js'
import {
  saneraKommentarer,
  anslutDokumentStrom,
  kopplaBortDokumentStrom,
  aviseraDokumentSparat,
  skrivDokumentHeartbeat,
} from './dokument.mjs'

// Strömfunktionerna är generiska (nyckel = valfritt id) — se kommentaren i
// presentation.mjs/rita.mjs där samma återanvändning görs.
// Urvalet finns bara medan den autentiserade fliken är ansluten.
// Namn och färger kommer från den befintliga visare-händelsen.
const strömmar = new Map()

function skrivMarkering(svar, klientId, uppgift) {
  svar.write(`event: markering\ndata: ${JSON.stringify({ klientId, uppgift })}\n\n`)
}

export function anslutProjektStrom(id, { klientId, anvandare, svar }) {
  // anslutDokumentStrom stänger anslutningen och svarar null när klient-id:t
  // redan används av någon annan användare. Då registreras ingen flik här.
  if (!anslutDokumentStrom(id, { klientId, anvandare, svar })) return
  const flikar = strömmar.get(id) ?? new Map()
  strömmar.set(id, flikar)
  flikar.set(klientId, { svar, ägare: anvandare.id, uppgift: null })
  for (const [annan, flik] of flikar) {
    if (flik.uppgift) skrivMarkering(svar, annan, flik.uppgift)
  }
}

export function markeraProjekt(id, ägare, { klientId, uppgift }) {
  const flikar = strömmar.get(id)
  const flik = flikar?.get(klientId)
  if (!flik || flik.ägare !== ägare) return false
  if (uppgift !== null && !giltigtId(uppgift)) throw fel(400, 'Ogiltig uppgift')
  if (uppgift === flik.uppgift) return true
  flik.uppgift = uppgift
  for (const annan of flikar.values()) {
    if (annan !== flik) skrivMarkering(annan.svar, klientId, uppgift)
  }
  return true
}

export function kopplaBortProjektStrom(id, klientId, svar) {
  const flikar = strömmar.get(id)
  if (flikar?.get(klientId)?.svar !== svar) return
  flikar.delete(klientId)
  if (!flikar.size) strömmar.delete(id)
  kopplaBortDokumentStrom(id, klientId, svar)
}
export const aviseraProjektSparat = aviseraDokumentSparat
export const skrivProjektHeartbeat = skrivDokumentHeartbeat

const MAX_UPPGIFTER = 500
const MAX_FASER = 50
const STATUSAR = ['ej-paborjad', 'pagar', 'klar']
const TYPER = ['uppgift', 'milstolpe']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function fel(status, meddelande) {
  return Object.assign(new Error(meddelande), { status })
}

const köer = new Map()

function serialisera(id, fn) {
  const föregående = köer.get(id) ?? Promise.resolve()
  const resultat = föregående.then(fn, fn)
  const säkrad = resultat.catch(() => {})
  köer.set(id, säkrad)
  säkrad.finally(() => {
    if (köer.get(id) === säkrad) köer.delete(id)
  })
  return resultat
}

function idEllerNy(varde) {
  return typeof varde === 'string' && UUID.test(varde) ? varde : randomUUID()
}

function heltal(varde, min, max, standard) {
  const n = Math.round(Number(varde))
  if (!Number.isFinite(n)) return standard
  return Math.min(max, Math.max(min, n))
}

// Samma mönster som kalenderns lösDeltagare: en id-eller-objekt-lista löses
// mot den gemensamma personkatalogen (interna ting-användare + externa
// kontakter) och sparas som en läsbar ögonblicksbild.
export async function lösTilldelade(dataDir, lista) {
  if (!Array.isArray(lista)) return []
  const ut = []
  const sedda = new Set()
  for (const post of lista.slice(0, 50)) {
    const id = typeof post === 'string' ? post : post?.id
    if (id != null) {
      if (!giltigtId(id) || sedda.has(id)) continue
      const person = await lasPerson(dataDir, id)
      if (!person) continue
      sedda.add(id)
      ut.push({ id: person.id, typ: person.typ, namn: person.namn, epost: person.epost })
      continue
    }
    // Inte i katalogen ännu — inbjuden via e-post (personvaljarens
    // tillåtEpost-läge). Samma princip som personvaljare.js förväntar sig.
    const epost = typeof post?.epost === 'string' ? post.epost.trim().toLowerCase() : ''
    if (!epost || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(epost) || sedda.has(epost)) continue
    sedda.add(epost)
    ut.push({ id: null, typ: 'epost', namn: saneraEnkelText(post?.namn, 120) || epost, epost })
  }
  return ut
}

function saneraFas(fas) {
  if (!fas || typeof fas !== 'object') return null
  const namn = saneraEnkelText(fas.namn, 120)
  if (!namn) return null
  return {
    id: idEllerNy(fas.id),
    namn,
    farg: saneraFarg(fas.farg, '#1a73e8'),
  }
}

function saneraBeroenden(beroenden, giltigaId) {
  if (!Array.isArray(beroenden)) return []
  const ut = []
  for (const id of beroenden) {
    if (typeof id === 'string' && giltigaId.has(id) && !ut.includes(id)) ut.push(id)
  }
  return ut.slice(0, 20)
}

// Beroenden får inte bilda en cirkel: då finns ingen ordning att räkna en
// kritisk linje i. Uppgifterna gås igenom i tur och ordning och ett beroende
// släpps igenom bara om det inte leder tillbaka till uppgiften själv via de
// beroenden som redan godkänts.
function brytCirklar(uppgifter) {
  const godkända = new Map(uppgifter.map((u) => [u.id, []]))
  function nårTillbaka(från, mål) {
    const kö = [från]
    const sedda = new Set()
    while (kö.length) {
      const id = kö.pop()
      if (id === mål) return true
      if (sedda.has(id)) continue
      sedda.add(id)
      kö.push(...(godkända.get(id) ?? []))
    }
    return false
  }
  for (const u of uppgifter) {
    for (const beroende of u.beroenden) {
      if (godkända.has(beroende) && !nårTillbaka(beroende, u.id)) godkända.get(u.id).push(beroende)
    }
    u.beroenden = godkända.get(u.id)
  }
}

// Dagens datum i serverns lokala tid, samma form som uppgifternas datum.
function idagIso() {
  const nu = new Date()
  const två = (tal) => String(tal).padStart(2, '0')
  return `${nu.getFullYear()}-${två(nu.getMonth() + 1)}-${två(nu.getDate())}`
}

function saneraKlardatum(uppgift, tidigare) {
  if (uppgift?.status !== 'klar') return null
  if (uppgift.klardatum === undefined && tidigare?.status === 'klar') return tidigare.klardatum ?? null
  if (arDatum(uppgift?.klardatum)) return uppgift.klardatum
  return tidigare && tidigare.status === 'klar' ? null : idagIso()
}

async function saneraUppgift(dataDir, uppgift, giltigaId, fasId, tidigare = null) {
  const titel = saneraEnkelText(uppgift?.titel, 200)
  if (!titel) return null
  const uppgiftId = uppgift.uppgiftId === undefined ? tidigare?.uppgiftId : uppgift.uppgiftId
  const status = saneraEnum(uppgift?.status, STATUSAR, uppgift?.framsteg >= 100 ? 'klar' : 'ej-paborjad')
  const typ = saneraEnum(uppgift?.typ, TYPER, 'uppgift')
  const start = arDatum(uppgift?.start) ? uppgift.start : idagIso()
  // En milstolpe har per definition ingen varaktighet — slut låses till
  // start oavsett vad klienten skickar, så den aldrig kan rita en stapel.
  const slut = typ === 'milstolpe'
    ? start
    : arDatum(uppgift?.slut) && uppgift.slut >= start ? uppgift.slut : start
  return {
    id: idEllerNy(uppgift?.id),
    titel,
    typ,
    beskrivning: saneraText(uppgift?.beskrivning, 5000).trim(),
    start,
    slut,
    // Servern stämplar klardatum när en uppgift blir klar, så att
    // jämförelsen mot baslinjen har ett verkligt slutdatum att räkna på.
    // En uppgift som redan var klar utan datum får inget påhittat.
    klardatum: saneraKlardatum({ status, klardatum: uppgift.klardatum }, tidigare),
    framsteg: heltal(uppgift?.framsteg, 0, 100, 0),
    fas: fasId.has(uppgift?.fas) ? uppgift.fas : null,
    tilldelad: await lösTilldelade(dataDir, uppgift?.tilldelad),
    uppgiftId: giltigtId(uppgiftId) ? uppgiftId : null,
    beroenden: saneraBeroenden(uppgift?.beroenden, giltigaId),
    status,
    farg: uppgift?.farg ? saneraFarg(uppgift.farg, null) : null,
  }
}

function saneraBaslinje(plan) {
  if (!arDatum(plan?.datum) || !Array.isArray(plan.rader)) return null
  const rader = []
  const sedda = new Set()
  for (const rad of plan.rader.slice(0, MAX_UPPGIFTER)) {
    if (typeof rad?.id !== 'string' || !UUID.test(rad.id) || sedda.has(rad.id)) continue
    if (!arDatum(rad.start) || !arDatum(rad.slut) || rad.start > rad.slut) continue
    sedda.add(rad.id)
    rader.push({ id: rad.id, titel: saneraEnkelText(rad.titel, 200), start: rad.start, slut: rad.slut })
  }
  return rader.length ? { datum: plan.datum, rader } : null
}

export async function saneraProjekt(dataDir, indata = {}, kommentarAlternativ = {}, tidigareUppgifter = null) {
  const källa = indata && typeof indata === 'object' ? indata : {}
  const faserKälla = Array.isArray(källa.faser) ? källa.faser : []
  if (faserKälla.length > MAX_FASER) throw fel(413, `Projektet har för många faser (högst ${MAX_FASER})`)
  const faser = faserKälla.map(saneraFas).filter(Boolean)
  const fasId = new Set()
  for (const fas of faser) {
    if (fasId.has(fas.id)) fas.id = randomUUID()
    fasId.add(fas.id)
  }

  const uppgifterKälla = Array.isArray(källa.uppgifter) ? källa.uppgifter : []
  if (uppgifterKälla.length > MAX_UPPGIFTER) {
    throw fel(413, `Projektet har för många uppgifter (högst ${MAX_UPPGIFTER})`)
  }
  // Id:n löses en gång här (inte två) så att samma uppgift får samma id i
  // giltigaId-mängden som i den sanerade posten.
  const medId = uppgifterKälla.map((u) => ({ ...u, id: idEllerNy(u?.id) }))
  const giltigaId = new Set()
  for (const u of medId) {
    if (giltigaId.has(u.id)) u.id = randomUUID()
    giltigaId.add(u.id)
  }
  const uppgifter = []
  for (const u of medId) {
    const ren = await saneraUppgift(dataDir, u, giltigaId, fasId, tidigareUppgifter?.get(u.id) ?? null)
    if (ren) uppgifter.push(ren)
  }
  brytCirklar(uppgifter)

  return {
    titel: saneraEnkelText(källa.titel, 300) || 'Namnlöst projekt',
    beskrivning: saneraText(källa.beskrivning, 5000).trim(),
    faser,
    baslinje: saneraBaslinje(källa.baslinje),
    uppgifter,
    kommentarer: saneraKommentarer(källa.kommentarer, kommentarAlternativ),
  }
}

function mapp(dataDir) {
  return join(dataDir, 'projekt')
}

function vag(dataDir, id) {
  return join(mapp(dataDir), `${id}.json`)
}

async function skriv(dataDir, projekt) {
  await mkdir(mapp(dataDir), { recursive: true })
  const fil = vag(dataDir, projekt.id)
  const tmp = `${fil}.${randomUUID()}.tmp`
  await writeFile(tmp, `${JSON.stringify(projekt, null, 2)}\n`, 'utf8')
  await rename(tmp, fil)
  filÄndrad(fil)
}

export async function lasProjekt(dataDir, id) {
  try {
    const data = JSON.parse(await readFile(vag(dataDir, id), 'utf8'))
    return {
      ...data,
      ...(data.historik && { historik: senasteVeckan(data.historik) }),
      typ: 'projekt',
      version: Number.isInteger(data.version) ? data.version : 1,
    }
  } catch (felLäs) {
    if (felLäs.code === 'ENOENT') return null
    throw felLäs
  }
}

export async function listaProjekt(dataDir, { bokningar = false } = {}) {
  let filer = []
  try {
    filer = await readdir(mapp(dataDir))
  } catch (felLäs) {
    if (felLäs.code !== 'ENOENT') throw felLäs
  }

  const ut = []
  for (const fil of filer) {
    if (!fil.endsWith('.json')) continue
    try {
      const projekt = await lasProjekt(dataDir, fil.slice(0, -5))
      if (!projekt) continue
      const läge = projektläge(projekt.uppgifter)
      ut.push({
        id: projekt.id,
        titel: projekt.titel,
        version: projekt.version,
        skapad: projekt.skapad,
        andrad: projekt.andrad,
        antalUppgifter: projekt.uppgifter.length,
        ...(bokningar && {
          bokningar: projekt.uppgifter
            .filter(u => u.status !== 'klar' && u.typ !== 'milstolpe' && u.tilldelad?.length)
            .map(({ titel, start, slut, tilldelad, uppgiftId }) => ({
              titel, start, slut, uppgiftId,
              personer: tilldelad.map(p => p.epost?.toLowerCase() || p.id),
            })),
        }),
        klara: läge.klara,
        framsteg: läge.framsteg,
        forsenade: läge.forsenade,
        slut: läge.slut,
      })
    } catch (fel) {
      // Visa aldrig en ofullständig jämförelse som om alla var lediga.
      if (bokningar) throw fel
      // En trasig fil stoppar inte listan.
    }
  }
  return ut.sort((a, b) => String(b.andrad).localeCompare(String(a.andrad)))
}

export async function skapaProjekt(dataDir, indata = {}, { författare = null } = {}) {
  const nu = nuIso()
  const ren = await saneraProjekt(dataDir, {
    titel: indata.titel,
    beskrivning: indata.beskrivning,
    faser: indata.faser,
    baslinje: indata.baslinje,
    uppgifter: indata.uppgifter,
    kommentarer: indata.kommentarer,
  }, { författare })
  const projekt = {
    id: randomUUID(),
    typ: 'projekt',
    ...ren,
    version: 1,
    skapad: nu,
    andrad: nu,
  }
  await skriv(dataDir, projekt)
  return projekt
}

// Spara bara tid, id och ändringens art. Raderade texter och personuppgifter
// ska inte ligga kvar i historiken. Veckan räknas vid både läsning och skrivning.
function senasteVeckan(poster = []) {
  const gräns = Date.now() - 7 * 86400000
  return poster.filter(post => Date.parse(post.tid) >= gräns)
}

function veckohistorik(före, efter) {
  const poster = []
  const gamla = new Map(före.uppgifter.map(u => [u.id, u]))
  function läggTill(id, text) {
    poster.push({ tid: efter.andrad, id, text })
  }
  for (const u of efter.uppgifter) {
    const från = gamla.get(u.id)
    gamla.delete(u.id)
    if (!från) {
      läggTill(u.id, 'Tillagd')
      continue
    }
    const delar = []
    if (från.status !== u.status) delar.push(u.status === 'klar' ? 'Klar' : från.status === 'klar' ? 'Återöppnad' : 'Ändrat läge')
    if (från.start !== u.start || från.slut !== u.slut) delar.push('Flyttad till ' + u.start + ' – ' + u.slut)
    if (från.framsteg !== u.framsteg) delar.push(u.framsteg + ' %')
    if (från.fas !== u.fas) delar.push('Ändrad fas')
    if (JSON.stringify(från.tilldelad) !== JSON.stringify(u.tilldelad)) delar.push('Ändrad tilldelning')
    if (!delar.length && JSON.stringify(från) !== JSON.stringify(u)) delar.push('Redigerad')
    if (delar.length) läggTill(u.id, delar.join(', '))
  }
  for (const id of gamla.keys()) läggTill(id, 'Borttagen')
  return [...poster, ...(före.historik ?? [])].slice(0, 1000)
}

export function sparaProjekt(dataDir, id, indata = {}, { författare = null } = {}) {
  return serialisera(id, async () => {
    const befintlig = await lasProjekt(dataDir, id)
    if (!befintlig) return { saknas: true }

    if (!Number.isInteger(indata.version)) {
      throw fel(400, 'Fältet version krävs')
    }
    if (indata.version !== befintlig.version) {
      return { konflikt: true, aktuell: befintlig }
    }

    // Ett fält som saknas eller har fel form (t.ex. uppgifter som text) får
    // inte tömma projektet: då gäller det som redan är sparat. En tom lista
    // är däremot ett giltigt sätt att ta bort allt.
    const ändring = { ...indata }
    for (const fält of ['faser', 'uppgifter', 'kommentarer']) {
      if (!Array.isArray(ändring[fält])) delete ändring[fält]
    }
    const ren = await saneraProjekt(
      dataDir,
      { ...befintlig, ...ändring },
      { författare, befintliga: befintlig.kommentarer },
      new Map((befintlig.uppgifter ?? []).map((u) => [u.id, u])),
    )
    const projekt = {
      ...befintlig,
      ...ren,
      version: befintlig.version + 1,
      andrad: nuIso(),
    }
    projekt.historik = veckohistorik(befintlig, projekt)
    await skriv(dataDir, projekt)
    return { projekt }
  })
}

export function taBortProjekt(dataDir, id) {
  return serialisera(id, async () => {
    try {
      await rm(vag(dataDir, id))
      filÄndrad(vag(dataDir, id))
      return true
    } catch (felBort) {
      if (felBort.code === 'ENOENT') return false
      throw felBort
    }
  })
}

// Samma kolumner som CSV, med sorterbara datum och räkningsbara procenttal.
export function projektArbetsbok(projekt) {
  const celler = {}
  projektrader(projekt).forEach((rad, i) => {
    rad.forEach((v, j) => {
      const kolumn = 'ABCDEFGHI'[j]
      const ref = kolumn + (i + 1)
      if (!i) celler[ref] = { v, stil: 'rubrik' }
      else if ((kolumn === 'E' || kolumn === 'F') && v >= '1900-03-01') {
        celler[ref] = { v: Date.parse(v) / 86_400_000 + 25569, stil: 'datum' }
      } else if (kolumn === 'G') {
        celler[ref] = { v: projekt.uppgifter[i - 1].framsteg / 100, stil: 'andel' }
      } else celler[ref] = { v }
    })
  })
  return {
    titel: projekt.titel,
    format: { rubrik: { fet: true }, datum: { nummerformat: 'datum' }, andel: { nummerformat: '0%' } },
    blad: [{
      namn: 'Projekt', celler, fruset: { rader: 1, kolumner: 0 },
      kolumnbredder: { A: 260, B: 110, C: 160, D: 220, E: 120, F: 120, G: 100, H: 130, I: 260 },
    }],
  }
}
