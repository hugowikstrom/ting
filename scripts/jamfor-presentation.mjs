// Jämför ting-presentationernas PPTX-import mot python-pptx.
//
//   npm run jamfor:presentation
//   node scripts/jamfor-presentation.mjs --antal=10
//
// Enskilda avvikelser rapporteras per fil och bild. --krav gör målnivåerna
// till en grind.

import { readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { basename, join } from 'node:path'
import { createHash } from 'node:crypto'
import { lasPptx } from '../server/pptx/las.mjs'
import {
  ROT,
  argument,
  ärSatt,
  samlaFiler,
  normaliseraText,
  textLikhet,
  skrivRapport,
} from './jamfor-gemensam.mjs'

const katalog = argument('katalog', '/home/hugo/pecka-drive')
const antal = Number(argument('antal', '60'))
const maxByte = Number(argument('max-byte', String(4 * 1024 * 1024)))
const baraFil = argument('fil', '')
const python = process.env.PYTHON ?? '/home/hugo/aiserver/.venv/bin/python'
const krävKorpus = ärSatt('krav-korpus')
const kräv = ärSatt('krav')

const MÅL = {
  textMedian: 0.98,
  textP10: 0.90,
  shapeRatio: 0.99,
  zOrdning: 0.95,
  geometriP95: 0.02,
  anteckningar: 0.98,
}

function hash(data) {
  return createHash('sha256').update(data).digest('hex')
}

function signatur(element) {
  if (element.typ === 'bild') return 'P'
  if (element.typ === 'tabell') return 'B'
  if ((element.runs ?? []).length) return 'T'
  return 'F'
}

function textAvElement(element) {
  if (element.typ === 'text' || element.typ === 'form') {
    return (element.runs ?? []).map((run) => run.text).join('')
  }
  if (element.typ === 'tabell') {
    return (element.rader ?? []).flatMap((rad) => rad.map((cell) => cell.text)).join('\t')
  }
  return ''
}

function textAvSlide(slide) {
  return (slide.element ?? []).map(textAvElement).join('\n')
}

function f1Multiset(a, b) {
  if (a.length === 0 && b.length === 0) return 1
  const räkning = new Map()
  for (const värde of a) räkning.set(värde, (räkning.get(värde) ?? 0) + 1)
  let träffar = 0
  for (const värde of b) {
    const kvar = räkning.get(värde) ?? 0
    if (kvar > 0) {
      träffar += 1
      räkning.set(värde, kvar - 1)
    }
  }
  if (a.length === 0 || b.length === 0) return 0
  const precision = träffar / a.length
  const recall = träffar / b.length
  return precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall)
}

function percentil(värden, p) {
  if (!värden.length) return 0
  const sorterade = [...värden].sort((a, b) => a - b)
  const position = (sorterade.length - 1) * p
  const lägre = Math.floor(position)
  const högre = Math.ceil(position)
  if (lägre === högre) return sorterade[lägre]
  return sorterade[lägre] + (sorterade[högre] - sorterade[lägre]) * (position - lägre)
}

function medel(värden) {
  return värden.length ? värden.reduce((summa, värde) => summa + värde, 0) / värden.length : 0
}

async function main() {
  const { funna, valda, överhoppade } = await samlaFiler({
    katalog,
    ändelser: ['.pptx'],
    antal,
    baraFil,
    maxByte,
  })

  if (funna === 0) {
    const meddelande = `Ingen PPTX-korpus i ${katalog}`
    if (krävKorpus) {
      console.error(meddelande)
      process.exitCode = 1
      return
    }
    console.log(`${meddelande} — hoppar över.`)
    return
  }

  console.log(`Katalog: ${katalog}`)
  console.log(`PPTX-filer: ${funna}, valda: ${valda.length}, överhoppade: ${överhoppade.length}\n`)

  const orakel = spawnSync(
    python,
    [join(ROT, 'scripts/orakel/orakel_pptx.py'), '--stdin'],
    {
      input: valda.map((post) => post.fil).join('\n'),
      encoding: 'utf8',
      maxBuffer: 512 * 1024 * 1024,
      timeout: 600_000,
    },
  )
  if (orakel.status !== 0) {
    console.error('Orakelet misslyckades:', orakel.stderr || orakel.error)
    process.exitCode = 1
    return
  }

  const orakelKarta = new Map()
  for (const rad of orakel.stdout.split('\n')) {
    if (!rad.trim()) continue
    try {
      const post = JSON.parse(rad)
      orakelKarta.set(post.fil, post)
    } catch {
      // Trasig rad räknas som misslyckad fil.
    }
  }

  const perFil = []
  const avvikelser = []
  const textVärden = []
  const shapeVärden = []
  const zVärden = []
  const anteckningsVärden = []
  const tabellVärden = []
  const bildVärden = []
  const geometriVärden = []
  let parsade = 0
  let misslyckade = 0

  for (const post of valda) {
    const namn = basename(post.fil)
    const orakelPost = orakelKarta.get(post.fil)
    let dok
    try {
      if (!orakelPost) throw new Error('orakelet saknar filen')
      if (orakelPost.fel) throw new Error(`orakelet: ${orakelPost.fel}`)
      dok = lasPptx(await readFile(post.fil), { titel: namn })
    } catch (undantag) {
      misslyckade += 1
      perFil.push({ fil: namn, storlek: post.storlek, fel: undantag.message })
      avvikelser.push({ klass: 'parsning', fil: namn, beskrivning: undantag.message })
      continue
    }

    parsade += 1
    const bildKarta = new Map((dok.bilder ?? []).map((bild) => [bild.id, hash(bild.data)]))
    const orakelSlides = orakelPost.slides ?? []
    const textPerSlide = []
    const anteckningPerSlide = []
    let shapeTräffar = 0
    let shapeTotalt = 0
    let zTräffar = 0
    let zTotalt = 0
    const tabellF1 = []
    const bildF1 = []

    const antalSlides = Math.min((dok.slides ?? []).length, orakelSlides.length)
    if ((dok.slides ?? []).length !== orakelSlides.length) {
      avvikelser.push({
        klass: 'bilder',
        fil: namn,
        beskrivning: `${(dok.slides ?? []).length} mot ${orakelSlides.length} bilder`,
      })
    }

    for (let i = 0; i < antalSlides; i += 1) {
      const vår = dok.slides[i]
      const orakelSlide = orakelSlides[i]
      const våraElement = vår.element ?? []
      const orakelShapes = orakelSlide.shapes ?? []

      const vårText = textAvSlide(vår)
      const orakelText = orakelShapes.map((shape) => shape.text ?? '').join('\n')
      textPerSlide.push(
        !normaliseraText(vårText) && !normaliseraText(orakelText)
          ? 1
          : textLikhet(vårText, orakelText),
      )
      const vårAnteckning = vår.anteckningar ?? ''
      const orakelAnteckning = orakelSlide.anteckningar ?? ''
      anteckningPerSlide.push(
        !normaliseraText(vårAnteckning) && !normaliseraText(orakelAnteckning)
          ? 1
          : textLikhet(vårAnteckning, orakelAnteckning),
      )

      shapeTräffar += Math.min(våraElement.length, orakelShapes.length)
      shapeTotalt += Math.max(våraElement.length, orakelShapes.length)

      const våraSignaturer = våraElement.map(signatur)
      const orakelSignaturer = orakelShapes.map((shape) => {
        if (shape.typ === 'bild') return 'P'
        if (shape.typ === 'tabell') return 'B'
        if (shape.typ === 'text') return 'T'
        return 'F'
      })
      const zAntal = Math.max(våraSignaturer.length, orakelSignaturer.length)
      zTotalt += zAntal
      for (let j = 0; j < Math.min(våraSignaturer.length, orakelSignaturer.length); j += 1) {
        if (våraSignaturer[j] === orakelSignaturer[j]) zTräffar += 1
      }

      const vårBredd = dok.storlek.bredd || 1
      for (let j = 0; j < Math.min(våraElement.length, orakelShapes.length); j += 1) {
        const a = våraElement[j]
        const b = orakelShapes[j]
        const differens = Math.max(
          Math.abs((a.x ?? 0) - (b.x ?? 0)),
          Math.abs((a.y ?? 0) - (b.y ?? 0)),
          Math.abs((a.bredd ?? 0) - (b.bredd ?? 0)),
          Math.abs((a.hojd ?? 0) - (b.hojd ?? 0)),
        ) / vårBredd
        geometriVärden.push(differens)
      }

      const våraTabeller = våraElement
        .filter((element) => element.typ === 'tabell')
        .flatMap((element) => (element.rader ?? []).flat().map((cell) => normaliseraText(cell.text)))
      const orakelTabeller = orakelShapes
        .filter((shape) => shape.typ === 'tabell')
        .flatMap((shape) => (shape.tabell ?? []).flat().map((cell) => normaliseraText(cell)))
      tabellF1.push(f1Multiset(våraTabeller, orakelTabeller))

      const våraBilder = våraElement
        .filter((element) => element.typ === 'bild')
        .map((element) => bildKarta.get(element.fil))
        .filter(Boolean)
      const orakelBilder = orakelShapes
        .filter((shape) => shape.typ === 'bild')
        .map((shape) => shape.sha256)
        .filter(Boolean)
      bildF1.push(f1Multiset(våraBilder, orakelBilder))
    }

    const text = medel(textPerSlide)
    const anteckningar = medel(anteckningPerSlide)
    const shapeRatio = shapeTotalt ? shapeTräffar / shapeTotalt : 1
    const zOrdning = zTotalt ? zTräffar / zTotalt : 1
    const tabeller = medel(tabellF1)
    const bilder = medel(bildF1)

    textVärden.push(text)
    shapeVärden.push(shapeRatio)
    zVärden.push(zOrdning)
    anteckningsVärden.push(anteckningar)
    tabellVärden.push(tabeller)
    bildVärden.push(bilder)

    perFil.push({
      fil: namn,
      storlek: post.storlek,
      text: Number(text.toFixed(4)),
      shapeRatio: Number(shapeRatio.toFixed(4)),
      zOrdning: Number(zOrdning.toFixed(4)),
      anteckningar: Number(anteckningar.toFixed(4)),
      tabellF1: Number(tabeller.toFixed(4)),
      bildF1: Number(bilder.toFixed(4)),
    })

    if (text < MÅL.textMedian) {
      avvikelser.push({ klass: 'text', fil: namn, beskrivning: `text ${text.toFixed(3)}` })
    }
    if (shapeRatio < MÅL.shapeRatio) {
      avvikelser.push({ klass: 'former', fil: namn, beskrivning: `shape-ratio ${shapeRatio.toFixed(3)}` })
    }
    if (zOrdning < MÅL.zOrdning) {
      avvikelser.push({ klass: 'z-ordning', fil: namn, beskrivning: `z ${zOrdning.toFixed(3)}` })
    }
    if (anteckningar < MÅL.anteckningar) {
      avvikelser.push({ klass: 'anteckningar', fil: namn, beskrivning: `anteckningar ${anteckningar.toFixed(3)}` })
    }
  }

  const geometriP95 = percentil(geometriVärden, 0.95)
  const sammanfattning = {
    katalog,
    inställningar: { antal, maxByte },
    funna,
    valda: valda.length,
    överhoppade: överhoppade.length,
    parsade,
    misslyckade,
    textMedian: Number(percentil(textVärden, 0.5).toFixed(4)),
    textP10: Number(percentil(textVärden, 0.1).toFixed(4)),
    shapeRatio: Number(medel(shapeVärden).toFixed(4)),
    zOrdning: Number(medel(zVärden).toFixed(4)),
    geometriP95: Number(geometriP95.toFixed(4)),
    anteckningar: Number(medel(anteckningsVärden).toFixed(4)),
    tabellF1: Number(medel(tabellVärden).toFixed(4)),
    bildF1: Number(medel(bildVärden).toFixed(4)),
    mål: MÅL,
    kändaBegränsningar: [
      'Grupper, diagram, SmartArt och animationer ignoreras.',
      'Platshållare utan egen geometri kan hamna på fel position.',
      'Text i former jämförs som text; formtypen mäts bara i z-ordningen.',
      'Geometri jämförs per shape-index; en omkastad z-ordning ger också geometriavvikelser.',
    ],
  }

  const rapport = await skrivRapport({
    app: 'presentation',
    perFil,
    sammanfattning,
    avvikelser,
  })

  console.log(`Parsade: ${parsade}/${valda.length}`)
  console.log(`Text median/p10: ${sammanfattning.textMedian} / ${sammanfattning.textP10}`)
  console.log(`Shape-ratio: ${sammanfattning.shapeRatio}`)
  console.log(`Z-ordning: ${sammanfattning.zOrdning}`)
  console.log(`Geometri p95: ${sammanfattning.geometriP95}`)
  console.log(`Anteckningar: ${sammanfattning.anteckningar}`)
  console.log(`Tabell-F1: ${sammanfattning.tabellF1}`)
  console.log(`Bild-F1: ${sammanfattning.bildF1}`)
  console.log(`Rapport: ${rapport}`)

  const underMål = []
  if (valda.length === 0 || parsade / valda.length < 1) underMål.push('parsning')
  if (sammanfattning.textMedian < MÅL.textMedian) underMål.push('textMedian')
  if (sammanfattning.textP10 < MÅL.textP10) underMål.push('textP10')
  if (sammanfattning.shapeRatio < MÅL.shapeRatio) underMål.push('shapeRatio')
  if (sammanfattning.zOrdning < MÅL.zOrdning) underMål.push('zOrdning')
  if (sammanfattning.geometriP95 > MÅL.geometriP95) underMål.push('geometriP95')
  if (sammanfattning.anteckningar < MÅL.anteckningar) underMål.push('anteckningar')

  if (underMål.length) {
    console.log(`\nUnder målet: ${underMål.join(', ')} (${avvikelser.length} avvikelser)`)
    if (kräv) process.exitCode = 1
  } else {
    console.log('\nAlla målnivåer nådda.')
  }

  if (parsade === 0) process.exitCode = 1
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
