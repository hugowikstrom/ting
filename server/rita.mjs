import { MELLANLAGER, FÄSTPUNKTER } from '../web/rita/lager.js'
import { saneraInsats, saneraLinje, saneraPresentationsRuns, saneraStycken } from './presentation.mjs'
import { filÄndrad } from './soksignal.mjs'
// Ritningar: en vektorbaserad ritapp (som LibreOffice Draw) med flera sidor,
// former, frihandspenna, text och bilder. Samma lagrings- och
// sanering/versionsmönster som presentationerna — se presentation.mjs,
// som den här filen är en direkt systerfil till.

import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  normaliseraTitel,
  saneraFärg,
  saneraJustering,
  saneraKommentarer,
  saneraTeckensnitt,
  saneraText,
  anslutDokumentStrom,
  kopplaBortDokumentStrom,
  aviseraDokumentSparat,
  skrivDokumentHeartbeat,
} from './dokument.mjs'

// Strömfunktionerna är generiska (nyckel = valfritt id) — se kommentaren i
// presentation.mjs där samma återanvändning görs.
export const anslutRitningStrom = anslutDokumentStrom
export const kopplaBortRitningStrom = kopplaBortDokumentStrom
export const aviseraRitningSparat = aviseraDokumentSparat
export const skrivRitningHeartbeat = skrivDokumentHeartbeat

const MAX_SIDOR = 200
const MAX_ELEMENT = 1000
const MAX_PUNKTER = 2000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const STANDARD_STORLEK = Object.freeze({ bredd: 960, hojd: 540 })

const FORMER = new Set([
  'rektangel', 'rundad-rektangel', 'ellips', 'linje', 'pil', 'triangel', 'stjärna',
  // Formbiblioteket: flödesschemats vanligaste figurer.
  'romb', 'hexagon', 'parallellogram', 'chevron', 'plus', 'dubbelpil',
])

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

function tal(varde, min, max, standard, precision = 10) {
  const n = Number(varde)
  if (!Number.isFinite(n)) return standard
  return Math.round(Math.min(max, Math.max(min, n)) * precision) / precision
}

function idEllerNy(varde) {
  return typeof varde === 'string' && UUID.test(varde) ? varde : randomUUID()
}

function saneraLodratt(varde) {
  return ['topp', 'mitten', 'botten'].includes(varde) ? varde : 'topp'
}

function saneraFyllning(varde) {
  if (varde === 'transparent') return 'transparent'
  if (varde && typeof varde === 'object' && varde.typ === 'gradient') {
    return {
      typ: 'gradient',
      from: saneraFärg(varde.from) ?? '#e8f0fe',
      to: saneraFärg(varde.to) ?? '#1a73e8',
      vinkel: tal(varde.vinkel, 0, 360, 90),
    }
  }
  return saneraFärg(varde) ?? '#e8f0fe'
}

function saneraPunkter(punkter) {
  if (!Array.isArray(punkter)) return []
  // Fördela provpunkterna över hela linjen så att slutet inte klipps av.
  const antal = Math.min(MAX_PUNKTER, punkter.length)
  return Array.from({ length: antal }, (_, i) => {
    const p = punkter[antal === punkter.length ? i : Math.round(i * (punkter.length - 1) / (antal - 1))]
    return {
      x: tal(p?.x, -0.5, 1.5, 0, 1e6),
      y: tal(p?.y, -0.5, 1.5, 0, 1e6),
    }
  })
}

function saneraElement(element, räknare, djup = 0) {
  if (!element || typeof element !== 'object') return null
  if (!['text', 'form', 'bild', 'frihand', 'grupp'].includes(element.typ)) return null
  if (djup > 16) throw fel(413, 'För många nivåer av grupper i ritningen')
  if (element.typ === 'grupp') räknare.grupper++
  else räknare.objekt++
  if (räknare.objekt > MAX_ELEMENT || räknare.grupper > MAX_ELEMENT) {
    throw fel(413, `Sidan har för många element (högst ${MAX_ELEMENT})`)
  }

  const grund = {
    id: idEllerNy(element.id),
    typ: element.typ,
    ...(FÄSTPUNKTER.includes(element.fastpunkt) ? { fastpunkt:element.fastpunkt } : {}),
    ...(element.underlag !== true && MELLANLAGER.includes(element.lager) ? { lager:element.lager } : {}),
    ...(element.underlag === true ? { underlag: true } : {}),
    x: tal(element.x, -10000, 10000, 0),
    y: tal(element.y, -10000, 10000, 0),
    bredd: tal(element.bredd, 1, 20000, 320),
    hojd: tal(element.hojd, 1, 20000, 180),
    rotation: tal(element.rotation, -360, 360, 0),
  }

  if (element.typ === 'grupp') {
    const barn = []
    for (const del of Array.isArray(element.barn) ? element.barn : []) {
      const ren = saneraElement(del, räknare, djup + 1)
      if (!ren) continue
      barn.push({
        ...ren,
        xPct: tal(del.xPct, 0, 1, 0, 1e6),
        yPct: tal(del.yPct, 0, 1, 0, 1e6),
        breddPct: tal(del.breddPct, 0.000001, 1, 1, 1e6),
        hojdPct: tal(del.hojdPct, 0.000001, 1, 1, 1e6),
      })
    }
    return barn.length ? { ...grund, barn } : null
  }

  if (element.typ === 'text' || element.typ === 'form') {
    const insats = saneraInsats(element.insats)
    const stycken = saneraStycken(element.stycken)
    if (insats) grund.insats = insats
    if (stycken) grund.stycken = stycken
  }

  if (element.typ === 'text') {
    return {
      ...grund,
      justering: saneraJustering(element.justering),
      lodratt: saneraLodratt(element.lodratt),
      runs: saneraPresentationsRuns(element.runs),
    }
  }

  if (element.typ === 'form') {
    return {
      ...grund,
      form: FORMER.has(element.form) ? element.form : 'rektangel',
      fyllning: saneraFyllning(element.fyllning),
      linje: saneraLinje(element.linje),
      skugga: Boolean(element.skugga),
      justering: saneraJustering(element.justering),
      lodratt: saneraLodratt(element.lodratt),
      runs: saneraPresentationsRuns(element.runs),
    }
  }

  if (element.typ === 'frihand') {
    return {
      ...grund,
      linje: saneraLinje(element.linje),
      punkter: saneraPunkter(element.punkter),
    }
  }

  if (typeof element.fil !== 'string' || !UUID.test(element.fil)) return null
  return { ...grund, fil: element.fil, text: saneraText(element.text, 500) }
}

export function saneraSida(sida) {
  const källa = sida && typeof sida === 'object' ? sida : {}
  const räknare = { grupper: 0, objekt: 0 }
  const element = Array.isArray(källa.element) ? källa.element : []
  if (element.length > MAX_ELEMENT) {
    throw fel(413, `Sidan har för många element (högst ${MAX_ELEMENT})`)
  }
  const rena = element.map((el) => saneraElement(el, räknare)).filter(Boolean)
  const idn = new Set(rena.map(el => el.id))
  const kopplingar = []
  const sedda = new Set()
  if (Array.isArray(källa.kopplingar)) {
    if (källa.kopplingar.length > MAX_ELEMENT) throw fel(413, 'Högst 1000 kopplingar per sida')
    for (const par of källa.kopplingar) {
      if (!Array.isArray(par)) continue
      const [a, b] = par
      if (!idn.has(a) || !idn.has(b) || a === b) continue
      const nyckel = a < b ? a + b : b + a
      if (sedda.has(nyckel)) continue
      sedda.add(nyckel)
      kopplingar.push([a, b])
    }
  }
  return {
    id: idEllerNy(källa.id),
    bakgrund: saneraFärg(källa.bakgrund) ?? '#ffffff',
    element: rena,
    ...(kopplingar.length ? { kopplingar } : {}),
    ...Object.fromEntries(['underlag', ...MELLANLAGER].filter(id => ['last','dolt'].includes(källa[id])).map(id => [id, källa[id]])),
  }
}

export function saneraRitning(indata = {}, kommentarAlternativ = {}) {
  const källa = indata && typeof indata === 'object' ? indata : {}
  const storlek = källa.storlek && typeof källa.storlek === 'object' ? källa.storlek : {}
  const sidor = Array.isArray(källa.sidor) ? källa.sidor : []

  if (sidor.length > MAX_SIDOR) {
    throw fel(413, `Ritningen har för många sidor (högst ${MAX_SIDOR})`)
  }

  const renaSidor = sidor.map(saneraSida)
  if (!renaSidor.length) renaSidor.push(saneraSida({}))

  return {
    titel: normaliseraTitel(källa.titel),
    storlek: {
      bredd: tal(storlek.bredd, 100, 5000, STANDARD_STORLEK.bredd),
      hojd: tal(storlek.hojd, 100, 5000, STANDARD_STORLEK.hojd),
    },
    sidor: renaSidor,
    kommentarer: saneraKommentarer(källa.kommentarer, kommentarAlternativ),
  }
}

function mapp(dataDir) {
  return join(dataDir, 'ritningar')
}

function vag(dataDir, id) {
  return join(mapp(dataDir), `${id}.json`)
}

async function skriv(dataDir, ritning) {
  await mkdir(mapp(dataDir), { recursive: true })
  const fil = vag(dataDir, ritning.id)
  const tmp = `${fil}.${randomUUID()}.tmp`
  await writeFile(tmp, `${JSON.stringify(ritning, null, 2)}\n`, 'utf8')
  await rename(tmp, fil)
  filÄndrad(fil)
}

export async function lasRitning(dataDir, id) {
  try {
    const data = JSON.parse(await readFile(vag(dataDir, id), 'utf8'))
    const ren = saneraRitning(data)
    return {
      ...data,
      ...ren,
      typ: 'ritning',
      version: Number.isInteger(data.version) ? data.version : 1,
    }
  } catch (felLäs) {
    if (felLäs.code === 'ENOENT') return null
    throw felLäs
  }
}

export async function listaRitningar(dataDir) {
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
      const ritning = await lasRitning(dataDir, fil.slice(0, -5))
      if (!ritning) continue
      ut.push({
        id: ritning.id,
        titel: ritning.titel,
        version: ritning.version,
        skapad: ritning.skapad,
        andrad: ritning.andrad,
        antalSidor: ritning.sidor.length,
      })
    } catch {
      // En trasig fil stoppar inte listan.
    }
  }
  return ut.sort((a, b) => String(b.andrad).localeCompare(String(a.andrad)))
}

export async function skapaRitning(dataDir, indata = {}, { författare = null } = {}) {
  const nu = new Date().toISOString()
  const ren = saneraRitning({
    titel: indata.titel,
    storlek: indata.storlek,
    sidor: indata.sidor,
    kommentarer: indata.kommentarer,
  }, { författare })
  const ritning = {
    id: randomUUID(),
    typ: 'ritning',
    ...ren,
    version: 1,
    skapad: nu,
    andrad: nu,
  }
  await skriv(dataDir, ritning)
  return ritning
}

export function sparaRitning(dataDir, id, indata = {}, { författare = null } = {}) {
  return serialisera(id, async () => {
    const befintlig = await lasRitning(dataDir, id)
    if (!befintlig) return { saknas: true }

    if (!Number.isInteger(indata.version)) {
      throw fel(400, 'Fältet version krävs')
    }
    if (indata.version !== befintlig.version) {
      return { konflikt: true, aktuell: befintlig }
    }

    const ren = saneraRitning(
      { ...befintlig, ...indata },
      { författare, befintliga: befintlig.kommentarer },
    )
    const ritning = {
      ...befintlig,
      ...ren,
      version: befintlig.version + 1,
      andrad: new Date().toISOString(),
    }
    await skriv(dataDir, ritning)
    return { ritning }
  })
}

export function taBortRitning(dataDir, id) {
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
