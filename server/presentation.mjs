// Presentationer: bilder med absolut positionerade textelement, former och
// bilder. Samma enkla lagring som skrivaren: en JSON-fil per presentation,
// versionerade sparningar och en server som äger saneringen.

import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  normaliseraTitel,
  saneraFärg,
  saneraJustering,
  saneraKommentarer,
  saneraRuns,
  saneraTeckensnitt,
  saneraText,
  anslutDokumentStrom,
  kopplaBortDokumentStrom,
  aviseraDokumentSparat,
  skrivDokumentHeartbeat,
} from './dokument.mjs'

// Strömfunktionerna i dokument.mjs är generiska (nyckel = valfritt id) och
// delas rakt av med presentationerna, se kommentaren vid deras export där.
export const anslutPresentationStrom = anslutDokumentStrom
export const kopplaBortPresentationStrom = kopplaBortDokumentStrom
export const aviseraPresentationSparat = aviseraDokumentSparat
export const skrivPresentationHeartbeat = skrivDokumentHeartbeat

const MAX_SLIDES = 200
const MAX_ELEMENT = 1000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const STANDARD_STORLEK = Object.freeze({ bredd: 960, hojd: 540 })
export const STANDARD_TEMA = Object.freeze({
  typsnitt: 'Liberation Sans',
  farger: { bakgrund: '#ffffff', text: '#202124', accent: '#1a73e8' },
})

const FORMER = new Set(['rektangel', 'rundad-rektangel', 'ellips', 'linje', 'pil', 'triangel', 'stjärna'])
const LAYOUTER = new Set(['tom', 'titel', 'titel-innehall', 'enbart-titel', 'tva-innehall', 'rubrik-bild'])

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

function tal(varde, min, max, standard) {
  const n = Number(varde)
  if (!Number.isFinite(n)) return standard
  return Math.round(Math.min(max, Math.max(min, n)) * 10) / 10
}

function idEllerNy(varde) {
  return typeof varde === 'string' && UUID.test(varde) ? varde : randomUUID()
}

function saneraLodratt(varde) {
  return ['topp', 'mitten', 'botten'].includes(varde) ? varde : 'topp'
}

const LINJESTILAR = new Set(['streckad', 'punktad'])
const MEDIATYPER = new Set(['video', 'ljud'])

// Fyllning är antingen en vanlig hexfärg/"transparent", eller en enkel
// tvåfärgs-gradient (byggdes för gradientfyllning i formverktyget).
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

function saneraLinje(linje) {
  return {
    farg: saneraFärg(linje?.farg) ?? '#1a73e8',
    bredd: tal(linje?.bredd, 0, 40, 2),
    stil: LINJESTILAR.has(linje?.stil) ? linje.stil : 'heldragen',
    ...(linje?.pilStart ? { pilStart: true } : {}),
    ...(linje?.pilSlut ? { pilSlut: true } : {}),
  }
}

// Gruppens barn är samma elementtyper som på bilden i övrigt, men med
// procentuella koordinater relativt gruppens egen ram istället för
// absoluta — så att gruppen kan ändra storlek som en enda enhet utan att
// varje barn behöver räknas om i klienten.
function saneraGruppBarn(barn) {
  if (!barn || typeof barn !== 'object') return null
  if (!['text', 'form', 'bild', 'tabell'].includes(barn.typ)) return null
  const bas = {
    id: idEllerNy(barn.id),
    typ: barn.typ,
    xPct: tal(barn.xPct, -5, 5, 0),
    yPct: tal(barn.yPct, -5, 5, 0),
    breddPct: tal(barn.breddPct, 0.001, 5, 1),
    hojdPct: tal(barn.hojdPct, 0.001, 5, 1),
  }
  if (barn.typ === 'text') {
    return {
      ...bas,
      justering: saneraJustering(barn.justering),
      lodratt: saneraLodratt(barn.lodratt),
      runs: saneraRuns(barn.runs),
    }
  }
  if (barn.typ === 'form') {
    return {
      ...bas,
      form: FORMER.has(barn.form) ? barn.form : 'rektangel',
      fyllning: saneraFyllning(barn.fyllning),
      linje: saneraLinje(barn.linje),
      skugga: Boolean(barn.skugga),
      runs: saneraRuns(barn.runs),
    }
  }
  if (barn.typ === 'tabell') {
    const rader = Array.isArray(barn.rader) ? barn.rader.slice(0, 60) : []
    return {
      ...bas,
      rader: rader.map((rad) =>
        (Array.isArray(rad) ? rad.slice(0, 20) : []).map((cell) => ({
          text: saneraText(cell?.text ?? '', 500),
        })),
      ),
    }
  }
  if (typeof barn.fil !== 'string' || !UUID.test(barn.fil)) return null
  return { ...bas, fil: barn.fil, text: saneraText(barn.text, 500) }
}

function saneraElement(element) {
  if (!element || typeof element !== 'object') return null
  if (!['text', 'form', 'bild', 'tabell', 'grupp', 'media'].includes(element.typ)) return null

  const grund = {
    id: idEllerNy(element.id),
    typ: element.typ,
    x: tal(element.x, -10000, 10000, 0),
    y: tal(element.y, -10000, 10000, 0),
    bredd: tal(element.bredd, 1, 20000, 320),
    hojd: tal(element.hojd, 1, 20000, 180),
    rotation: tal(element.rotation, -360, 360, 0),
  }

  if (element.typ === 'text') {
    return {
      ...grund,
      justering: saneraJustering(element.justering),
      lodratt: saneraLodratt(element.lodratt),
      runs: saneraRuns(element.runs),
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
      runs: saneraRuns(element.runs),
    }
  }

  if (element.typ === 'tabell') {
    const rader = Array.isArray(element.rader) ? element.rader.slice(0, 60) : []
    const kolumnbredder = Array.isArray(element.kolumnbredder)
      ? element.kolumnbredder.slice(0, 20).map((bredd) => tal(bredd, 1, 20000, 100))
      : null
    return {
      ...grund,
      rader: rader.map((rad) =>
        (Array.isArray(rad) ? rad.slice(0, 20) : []).map((cell) => ({
          text: saneraText(cell?.text ?? '', 500),
        })),
      ),
      ...(kolumnbredder?.length ? { kolumnbredder } : {}),
    }
  }

  if (element.typ === 'grupp') {
    const barn = Array.isArray(element.barn)
      ? element.barn.slice(0, 50).map(saneraGruppBarn).filter(Boolean)
      : []
    if (barn.length < 2) return null
    return { ...grund, barn }
  }

  if (element.typ === 'media') {
    if (!MEDIATYPER.has(element.media)) return null
    if (typeof element.fil !== 'string' || !UUID.test(element.fil)) return null
    return { ...grund, media: element.media, fil: element.fil }
  }

  if (typeof element.fil !== 'string' || !UUID.test(element.fil)) return null
  const b = element.beskarning
  const beskarning = b && typeof b === 'object'
    ? {
      vanster: tal(b.vanster, 0, 0.99, 0),
      topp: tal(b.topp, 0, 0.99, 0),
      hoger: tal(b.hoger, 0, 0.99, 0),
      botten: tal(b.botten, 0, 0.99, 0),
    }
    : null
  return {
    ...grund,
    fil: element.fil,
    text: saneraText(element.text, 500),
    ...(beskarning && Object.values(beskarning).some((varde) => varde > 0)
      ? { beskarning }
      : {}),
  }
}

export function saneraSlide(slide) {
  const källa = slide && typeof slide === 'object' ? slide : {}
  const element = Array.isArray(källa.element) ? källa.element : []
  if (element.length > MAX_ELEMENT) {
    throw fel(413, `Bilden har för många element (högst ${MAX_ELEMENT})`)
  }
  return {
    id: idEllerNy(källa.id),
    bakgrund: saneraFärg(källa.bakgrund) ?? '#ffffff',
    bakgrundAnpassad: Boolean(källa.bakgrundAnpassad),
    övergång: ['toning', 'glid', 'zoom'].includes(källa.övergång) ? källa.övergång : 'ingen',
    ...(LAYOUTER.has(källa.layout) ? { layout: källa.layout } : {}),
    anteckningar: saneraText(källa.anteckningar, 20_000),
    element: element.map(saneraElement).filter(Boolean),
  }
}

export function saneraPresentation(indata = {}, kommentarAlternativ = {}) {
  const källa = indata && typeof indata === 'object' ? indata : {}
  const storlek = källa.storlek && typeof källa.storlek === 'object' ? källa.storlek : {}
  const tema = källa.tema && typeof källa.tema === 'object' ? källa.tema : {}
  const farger = tema.farger && typeof tema.farger === 'object' ? tema.farger : {}
  const slides = Array.isArray(källa.slides) ? källa.slides : []

  if (slides.length > MAX_SLIDES) {
    throw fel(413, `Presentationen har för många bilder (högst ${MAX_SLIDES})`)
  }

  const renaSlides = slides.map(saneraSlide)
  if (!renaSlides.length) renaSlides.push(saneraSlide({}))

  return {
    titel: normaliseraTitel(källa.titel),
    storlek: {
      bredd: tal(storlek.bredd, 100, 5000, STANDARD_STORLEK.bredd),
      hojd: tal(storlek.hojd, 100, 5000, STANDARD_STORLEK.hojd),
    },
    tema: {
      typsnitt: saneraTeckensnitt(tema.typsnitt) ?? STANDARD_TEMA.typsnitt,
      farger: {
        bakgrund: saneraFärg(farger.bakgrund) ?? STANDARD_TEMA.farger.bakgrund,
        text: saneraFärg(farger.text) ?? STANDARD_TEMA.farger.text,
        accent: saneraFärg(farger.accent) ?? STANDARD_TEMA.farger.accent,
      },
    },
    slides: renaSlides,
    kommentarer: saneraKommentarer(källa.kommentarer, kommentarAlternativ),
  }
}

function mapp(dataDir) {
  return join(dataDir, 'presentationer')
}

function vag(dataDir, id) {
  return join(mapp(dataDir), `${id}.json`)
}

async function skriv(dataDir, presentation) {
  await mkdir(mapp(dataDir), { recursive: true })
  const fil = vag(dataDir, presentation.id)
  const tmp = `${fil}.${randomUUID()}.tmp`
  await writeFile(tmp, `${JSON.stringify(presentation, null, 2)}\n`, 'utf8')
  await rename(tmp, fil)
}

export async function lasPresentation(dataDir, id) {
  try {
    const data = JSON.parse(await readFile(vag(dataDir, id), 'utf8'))
    const ren = saneraPresentation(data)
    return {
      ...data,
      ...ren,
      typ: 'presentation',
      version: Number.isInteger(data.version) ? data.version : 1,
    }
  } catch (felLäs) {
    if (felLäs.code === 'ENOENT') return null
    throw felLäs
  }
}

export async function listaPresentationer(dataDir) {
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
      const presentation = await lasPresentation(dataDir, fil.slice(0, -5))
      if (!presentation) continue
      ut.push({
        id: presentation.id,
        titel: presentation.titel,
        version: presentation.version,
        skapad: presentation.skapad,
        andrad: presentation.andrad,
        antalSlides: presentation.slides.length,
      })
    } catch {
      // En trasig fil stoppar inte listan.
    }
  }
  return ut.sort((a, b) => String(b.andrad).localeCompare(String(a.andrad)))
}

export async function skapaPresentation(dataDir, indata = {}, { författare = null } = {}) {
  const nu = new Date().toISOString()
  const ren = saneraPresentation({
    titel: indata.titel,
    storlek: indata.storlek,
    tema: indata.tema,
    slides: indata.slides,
    kommentarer: indata.kommentarer,
  }, { författare })
  const presentation = {
    id: randomUUID(),
    typ: 'presentation',
    ...ren,
    version: 1,
    skapad: nu,
    andrad: nu,
  }
  await skriv(dataDir, presentation)
  return presentation
}

export function sparaPresentation(dataDir, id, indata = {}, { författare = null } = {}) {
  return serialisera(id, async () => {
    const befintlig = await lasPresentation(dataDir, id)
    if (!befintlig) return { saknas: true }

    if (!Number.isInteger(indata.version)) {
      throw fel(400, 'Fältet version krävs')
    }
    if (indata.version !== befintlig.version) {
      return { konflikt: true, aktuell: befintlig }
    }

    const ren = saneraPresentation(
      { ...befintlig, ...indata },
      { författare, befintliga: befintlig.kommentarer },
    )
    const presentation = {
      ...befintlig,
      ...ren,
      version: befintlig.version + 1,
      andrad: new Date().toISOString(),
    }
    await skriv(dataDir, presentation)
    return { presentation }
  })
}

export function taBortPresentation(dataDir, id) {
  return serialisera(id, async () => {
    try {
      await rm(vag(dataDir, id))
      return true
    } catch (felBort) {
      if (felBort.code === 'ENOENT') return false
      throw felBort
    }
  })
}
