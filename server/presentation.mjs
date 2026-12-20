import { filÄndrad } from './soksignal.mjs'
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

const FORMER = new Set([
  'rektangel', 'rundad-rektangel', 'ellips', 'linje', 'pil', 'triangel', 'stjärna',
  // Formbiblioteket: flödesschemats vanligaste figurer.
  'romb', 'hexagon', 'parallellogram', 'chevron', 'plus', 'dubbelpil',
])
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

// Linjens ändpunkter som andel av formens ruta (0–1). En importerad
// kopplingslinje går mellan två hörn; en linje som ritats i ting saknar
// punkterna och ritas vågrätt som förr.
function saneraPunkt(punkt) {
  if (!punkt || typeof punkt !== 'object') return null
  return { x: tal(punkt.x, 0, 1, 0, 1e6), y: tal(punkt.y, 0, 1, 0, 1e6) }
}

export function saneraLinje(linje) {
  const fran = saneraPunkt(linje?.fran)
  const till = saneraPunkt(linje?.till)
  return {
    farg: saneraFärg(linje?.farg) ?? '#1a73e8',
    bredd: tal(linje?.bredd, 0, 40, 2),
    stil: LINJESTILAR.has(linje?.stil) ? linje.stil : 'heldragen',
    ...(linje?.pilStart ? { pilStart: true } : {}),
    ...(linje?.pilSlut ? { pilSlut: true } : {}),
    ...(fran && till ? { fran, till } : {}),
  }
}

// Textrutans inre marginal (PPTX <a:bodyPr lIns/tIns/rIns/bIns>) i bildpunkter.
export function saneraInsats(insats) {
  if (!insats || typeof insats !== 'object') return null
  const ut = {
    vanster: tal(insats.vanster, 0, 400, 0, 100),
    topp: tal(insats.topp, 0, 400, 0, 100),
    hoger: tal(insats.hoger, 0, 400, 0, 100),
    botten: tal(insats.botten, 0, 400, 0, 100),
  }
  // Noll är också en explicit marginal, annars används standardvärdet igen.
  return ut
}

const MAX_STYCKEN = 400

// Stil per stycke: egen justering och indrag (PPTX <a:pPr algn/marL/indent>).
// Ett negativt indent är ett hängande indrag — numret står kvar i
// vänsterkolumnen medan resten av raderna löper i linje med texten.
export function saneraStycken(stycken) {
  if (!Array.isArray(stycken)) return null
  const ut = stycken.slice(0, MAX_STYCKEN).map((stil) => {
    const ren = {
      marL: tal(stil?.marL, 0, 4000, 0, 100),
      indent: tal(stil?.indent, -4000, 4000, 0, 100),
    }
    if (['vanster', 'center', 'hoger', 'justera'].includes(stil?.justering)) {
      ren.justering = stil.justering
    }
    if (stil?.niva) ren.niva = tal(stil.niva, 0, 8, 0, 1)
    if (stil?.fortsättning) ren.fortsättning = true
    if (typeof stil?.numrering === 'string' && /^[a-zA-Z0-9]{1,40}$/.test(stil.numrering)) {
      ren.numrering = stil.numrering
      if (stil.start) ren.start = tal(stil.start, 1, 32767, 1, 1)
    } else if (stil?.punkt === false) ren.punkt = false
    else if (typeof stil?.punkt === 'string') ren.punkt = saneraText(stil.punkt, 12)
    for (const fält of ['radavstand', 'fore', 'efter']) {
      const mått = stil?.[fält]
      if (Number.isFinite(mått?.andel)) ren[fält] = { andel: tal(mått.andel, 0, 100, 1, 1e5) }
      if (Number.isFinite(mått?.pt)) ren[fält] = { pt: tal(mått.pt, 0, 4000, 0, 100) }
    }
    return ren
  })
  return ut.some((stil) => Object.keys(stil).length > 2 || stil.marL || stil.indent) ? ut : null
}

// Den delade dokumentsaneraren slår ihop likadana textdelar. Låt
// den arbeta på en versalstil åt gången så att gränserna bevaras.
export function saneraPresentationsRuns(runs) {
  if (!Array.isArray(runs) || runs.length > 10000) return saneraRuns(runs)
  const ut = []
  const stil = run => ['all', 'small'].includes(run?.versaler) ? run.versaler : null
  for (let i = 0; i < runs.length;) {
    const versaler = stil(runs[i])
    let slut = i + 1
    while (slut < runs.length && stil(runs[slut]) === versaler) slut++
    for (const ren of saneraRuns(runs.slice(i, slut))) {
      if (versaler) ren.versaler = versaler
      ut.push(ren)
    }
    i = slut
  }
  return ut
}

function saneraElement(element, budget, djup = 0) {
  if (!element || typeof element !== 'object') return null
  if (!['text', 'form', 'bild', 'tabell', 'grupp', 'media'].includes(element.typ)) return null

  if (djup > 16 || --budget.kvar < 0) throw fel(413, 'För många objekt eller gruppnivåer på bilden')

  const grund = {
    id: idEllerNy(element.id),
    typ: element.typ,
    ...(element.underlag === true ? { underlag: true }
      : ['mellan1', 'mellan2', 'mellan3'].includes(element.lager) ? { lager: element.lager } : {}),
    ...(['topp', 'botten', 'vanster', 'hoger', 'topp-vanster', 'topp-hoger', 'botten-vanster', 'botten-hoger']
      .includes(element.fastpunkt) ? { fastpunkt: element.fastpunkt } : {}),
    ...(['toning', 'glid', 'zoom'].includes(element.animering) ? { animering: element.animering } : {}),
    x: tal(element.x, -10000, 10000, 0),
    y: tal(element.y, -10000, 10000, 0),
    bredd: tal(element.bredd, 1, 20000, 320),
    hojd: tal(element.hojd, 1, 20000, 180),
    rotation: tal(element.rotation, -360, 360, 0),
  }

  const insats = saneraInsats(element.insats)
  const stycken = saneraStycken(element.stycken)
  const textStil = {
    ...(element.krympning ? { krympning: {
      skala: tal(element.krympning.skala, 0.01, 1, 1, 1e5),
      minskning: tal(element.krympning.minskning, 0, 1, 0, 1e5),
    } } : {}),
    ...(insats ? { insats } : {}),
    ...(stycken ? { stycken } : {}),
  }

  if (element.typ === 'text') {
    return {
      ...grund,
      justering: saneraJustering(element.justering),
      lodratt: saneraLodratt(element.lodratt),
      runs: saneraPresentationsRuns(element.runs),
      ...textStil,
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
      ...textStil,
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
    const barn = []
    for (const del of Array.isArray(element.barn) ? element.barn : []) {
      const ren = saneraElement(del, budget, djup + 1)
      if (!ren) continue
      // Relativa mått måste behålla mer precision än pixelkoordinater.
      barn.push({
        ...ren,
        xPct: tal(del.xPct, -5, 5, 0, 1e6),
        yPct: tal(del.yPct, -5, 5, 0, 1e6),
        breddPct: tal(del.breddPct, 0.000001, 5, 1, 1e6),
        hojdPct: tal(del.hojdPct, 0.000001, 5, 1, 1e6),
      })
    }
    if (!barn.length) return null
    return { ...grund, barn }
  }

  if (element.typ === 'media') {
    if (!MEDIATYPER.has(element.media)) return null
    if (typeof element.fil !== 'string' || !UUID.test(element.fil)) return null
    return { ...grund, media: element.media, fil: element.fil }
  }

  if (typeof element.fil !== 'string' || !UUID.test(element.fil)) return null
  const b = element.beskarning
  // Beskärningen är en andel av bilden (0–0,99), inte en pixel. Med
  // grundprecisionen (en decimal) avrundades varje beskärning till närmaste
  // tiondel: 1,6 % blev 0 och 42,3 % blev 40 %. PPTX anger srcRect i
  // hundratusendelar, så andelarna behöver samma upplösning som grupp-
  // barnens xPct/yPct.
  const beskarning = b && typeof b === 'object'
    ? {
      vanster: tal(b.vanster, 0, 0.99, 0, 1e6),
      topp: tal(b.topp, 0, 0.99, 0, 1e6),
      hoger: tal(b.hoger, 0, 0.99, 0, 1e6),
      botten: tal(b.botten, 0, 0.99, 0, 1e6),
    }
    : null
  return {
    ...grund,
    fil: element.fil,
    ...(typeof element.bildform === 'string' && /^[a-zA-Z0-9]{1,48}$/.test(element.bildform)
      ? { bildform: element.bildform } : {}),
    text: saneraText(element.text, 500),
    ...(beskarning && Object.values(beskarning).some((varde) => varde > 0)
      ? { beskarning }
      : {}),
  }
}

export function saneraSlide(slide) {
  // Tidigare kunde varje toppobjekt även innehålla 50 barn.
  const budget = { kvar: MAX_ELEMENT * 51 }
  const källa = slide && typeof slide === 'object' ? slide : {}
  const element = Array.isArray(källa.element) ? källa.element : []
  if (element.length > MAX_ELEMENT) {
    throw fel(413, `Bilden har för många element (högst ${MAX_ELEMENT})`)
  }
  const rena = element.map(el => saneraElement(el, budget)).filter(Boolean)
  const idn = new Set(rena.map(el => el.id))
  const kopplingar = []
  const sedda = new Set()
  if (Array.isArray(källa.kopplingar)) {
    if (källa.kopplingar.length > MAX_ELEMENT) throw fel(413, 'Högst 1000 kopplingar per bild')
    for (const par of källa.kopplingar) {
      if (!Array.isArray(par) || par.length !== 2) continue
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
    bakgrundAnpassad: Boolean(källa.bakgrundAnpassad),
    övergång: ['toning', 'glid', 'zoom', 'svep'].includes(källa.övergång) ? källa.övergång : 'ingen',
    ...(LAYOUTER.has(källa.layout) ? { layout: källa.layout } : {}),
    anteckningar: saneraText(källa.anteckningar, 20_000),
    element: rena,
    ...(kopplingar.length ? { kopplingar } : {}),
    ...Object.fromEntries(['underlag', 'mellan1', 'mellan2', 'mellan3']
      .filter(namn => ['last', 'dolt'].includes(källa[namn])).map(namn => [namn, källa[namn]])),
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
  filÄndrad(fil)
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
      filÄndrad(vag(dataDir, id))
      return true
    } catch (felBort) {
      if (felBort.code === 'ENOENT') return false
      throw felBort
    }
  })
}
