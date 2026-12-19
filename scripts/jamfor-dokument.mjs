// Jämför ting-skrivarens DOCX-import mot python-docx (strukturoraklet).
//
//   npm run jamfor:dokument
//   node scripts/jamfor-dokument.mjs --antal=20
//   node scripts/jamfor-dokument.mjs --bara-fil=Agenda
//   node scripts/jamfor-dokument.mjs --krav-korpus --krav
//
// Avvikelser rapporteras per dokument och klass. En enskild avvikelse fäller
// aldrig körningen; --krav gör målnivåerna till en grind.

import { readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { basename, join } from 'node:path'
import { createHash } from 'node:crypto'
import { lasDocx } from '../server/docx/las.mjs'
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
const antal = Number(argument('antal', '100'))
const maxByte = Number(argument('max-byte', String(4 * 1024 * 1024)))
const baraFil = argument('fil', '')
const python = process.env.PYTHON ?? '/home/hugo/aiserver/.venv/bin/python'
const krävKorpus = ärSatt('krav-korpus')
const kräv = ärSatt('krav')

const MÅL = {
  textMedian: 0.98,
  textP10: 0.90,
  rubrikF1: 0.97,
  tabellF1: 0.97,
  bildF1: 0.99,
  formatF1: 0.95,
}

function hash(data) {
  return createHash('sha256').update(data).digest('hex')
}

function blockText(block) {
  if (!block) return ''
  if (block.typ === 'stycke' || block.typ === 'rubrik') {
    return (block.runs ?? []).map((run) => run.text).join('')
  }
  if (block.typ === 'lista') {
    return block.punkter.map((punkt) => (punkt.runs ?? []).map((run) => run.text).join('')).join('\n')
  }
  if (block.typ === 'tabell') {
    return block.rader
      .map((rad) => rad.map((cell) => cell.block.map(blockText).join('\n')).join('\t'))
      .join('\n')
  }
  if (block.typ === 'bild') return block.text ?? ''
  return ''
}

function allaBlock(block) {
  if (!block) return []
  if (block.typ === 'tabell') {
    return [block, ...block.rader.flatMap((rad) => rad.flatMap((cell) => cell.block.flatMap(allaBlock)))]
  }
  return [block]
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

function formatNyckel(run) {
  return JSON.stringify([
    run.fet === true,
    run.kursiv === true,
    run.understruken === true,
    run.genomstruken === true,
    run.storlek,
    run.farg,
    run.teckensnitt,
  ])
}

function slåIHopFormatRuns(runs) {
  const ut = []
  for (const run of runs ?? []) {
    const text = normaliseraText(run.text).replace(/\s+/g, '')
    if (!text) continue
    const ren = { ...run, text }
    const förra = ut[ut.length - 1]
    if (förra && formatNyckel(förra) === formatNyckel(ren)) förra.text += ren.text
    else ut.push(ren)
  }
  return ut
}

function formatFunktioner(runs) {
  const ut = []
  for (const run of slåIHopFormatRuns(runs)) {
    for (const egenskap of [
      'fet', 'kursiv', 'understruken', 'genomstruken', 'storlek', 'farg', 'teckensnitt',
    ]) {
      const värde = run[egenskap]
      if (värde === undefined || värde === null || värde === false || värde === '') continue
      ut.push(`${egenskap}=${värde === true ? '1' : värde}|${run.text}`)
    }
  }
  return ut
}

function läsvårt(dok, fil, storlek) {
  const toppar = dok.block ?? []
  const alla = toppar.flatMap(allaBlock)
  const text = toppar.map(blockText).join('\n')
  const rubriker = toppar
    .filter((block) => block.typ === 'rubrik')
    .map((block) => `h${block.niva}`)
  const tabeller = toppar
    .filter((block) => block.typ === 'tabell')
    .map((block) => block.rader.map((rad) => rad.map((cell) => normaliseraText(cell.block.map(blockText).join(' ')))))
  const bildIdn = alla.filter((block) => block.typ === 'bild').map((block) => block.fil)
  const bildKarta = new Map(
    (dok.bilder ?? [])
      .filter((bild) => bild.data.length >= 200)
      .map((bild) => [bild.id, hash(bild.data)]),
  )
  const bilder = [...new Set(bildIdn.map((id) => bildKarta.get(id)).filter(Boolean))]
  const formatRunsPerBlock = toppar.map((block) => {
    if (block.typ === 'stycke' || block.typ === 'rubrik') return block.runs ?? []
    if (block.typ === 'lista') return block.punkter.flatMap((punkt) => punkt.runs ?? [])
    return []
  })
  return {
    fil,
    storlek,
    text,
    rubriker,
    tabeller,
    bilder,
    formatFunktioner: formatRunsPerBlock.flatMap((runs) => formatFunktioner(runs)),
    sida: dok.sida,
  }
}

async function main() {
  const { funna, valda, överhoppade } = await samlaFiler({
    katalog,
    ändelser: ['.docx'],
    antal,
    baraFil,
    maxByte,
  })

  if (funna === 0) {
    const meddelande = `Ingen DOCX-korpus i ${katalog}`
    if (krävKorpus) {
      console.error(meddelande)
      process.exitCode = 1
      return
    }
    console.log(`${meddelande} — hoppar över.`)
    return
  }

  console.log(`Katalog: ${katalog}`)
  console.log(`DOCX-filer: ${funna}, valda: ${valda.length}, överhoppade: ${överhoppade.length}\n`)

  const orakel = spawnSync(
    python,
    [join(ROT, 'scripts/orakel/orakel.py'), '--stdin'],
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
      // En trasig rad hoppas över; filen räknas som misslyckad.
    }
  }

  const perFil = []
  const avvikelser = []
  const exempel = []
  const textVärden = []
  const rubrikVärden = []
  const tabellVärden = []
  const bildVärden = []
  const formatVärden = []
  let parsade = 0
  let misslyckade = 0

  for (const post of valda) {
    const fil = post.fil
    const namn = basename(fil)
    const orakelPost = orakelKarta.get(fil)
    let vår
    let fel = null

    try {
      if (!orakelPost) throw new Error('orakelet saknar filen')
      if (orakelPost.fel) throw new Error(`orakelet: ${orakelPost.fel}`)
      const dok = lasDocx(await readFile(fil), { titel: namn })
      vår = läsvårt(dok, fil, post.storlek)
    } catch (undantag) {
      fel = undantag.message
      misslyckade += 1
      perFil.push({ fil: namn, storlek: post.storlek, fel })
      avvikelser.push({ klass: 'parsning', fil: namn, beskrivning: fel })
      continue
    }

    parsade += 1

    const orakelText = [
      ...(orakelPost.stycken ?? []).map((stycke) => stycke.text),
      ...(orakelPost.tabeller ?? []).flatMap((tabell) => tabell.rader.flat()),
    ].join('\n')

    const text = !vår.text.trim() && !orakelText.trim()
      ? 1
      : textLikhet(vår.text, orakelText)
    const rubriker = f1Multiset(
      vår.rubriker,
      (orakelPost.stycken ?? []).filter((stycke) => stycke.rubrik).map((stycke) => `h${stycke.rubrik}`),
    )
    const våraCeller = vår.tabeller.flat(2)
    const orakelCeller = (orakelPost.tabeller ?? []).flatMap((tabell) =>
      tabell.rader.flat().map((cell) => normaliseraText(cell)),
    )
    const tabeller = f1Multiset(våraCeller, orakelCeller)
    const bilder = f1Multiset(vår.bilder, (orakelPost.bilder ?? []).map((bild) => bild.sha256))
    const orakelFormat = (orakelPost.stycken ?? []).flatMap((stycke) => formatFunktioner(stycke.runs ?? []))
    const formatering = f1Multiset(vår.formatFunktioner, orakelFormat)

    const sida = orakelPost.sidor ?? {}
    const marginal = sida.marginal_pt ?? {}
    const sektion =
      Math.abs((vår.sida?.bredd ?? 0) - (sida.bredd_pt ?? 0)) <= 1 &&
      Math.abs((vår.sida?.hojd ?? 0) - (sida.hojd_pt ?? 0)) <= 1 &&
      Math.abs((vår.sida?.marginal?.topp ?? 0) - (marginal.topp ?? 0)) <= 1 &&
      Math.abs((vår.sida?.marginal?.botten ?? 0) - (marginal.botten ?? 0)) <= 1 &&
      Math.abs((vår.sida?.marginal?.vanster ?? 0) - (marginal.vanster ?? 0)) <= 1 &&
      Math.abs((vår.sida?.marginal?.hoger ?? 0) - (marginal.hoger ?? 0)) <= 1

    textVärden.push(text)
    rubrikVärden.push(rubriker)
    tabellVärden.push(tabeller)
    bildVärden.push(bilder)
    formatVärden.push(formatering)

    perFil.push({
      fil: namn,
      storlek: post.storlek,
      text: Number(text.toFixed(4)),
      rubrikF1: Number(rubriker.toFixed(4)),
      tabellF1: Number(tabeller.toFixed(4)),
      bildF1: Number(bilder.toFixed(4)),
      formatF1: Number(formatering.toFixed(4)),
      sektion,
    })

    if (text < MÅL.textMedian) {
      avvikelser.push({ klass: 'text', fil: namn, beskrivning: `texttäckning ${text.toFixed(3)}` })
      if (exempel.length < 12) {
        exempel.push({
          namn: `text-${namn}`,
          data: {
            fil: namn,
            text: Number(text.toFixed(3)),
            vår: normaliseraText(vår.text).slice(0, 2000),
            orakel: normaliseraText(orakelText).slice(0, 2000),
          },
        })
      }
    }
    if (rubriker < MÅL.rubrikF1) {
      avvikelser.push({ klass: 'rubriker', fil: namn, beskrivning: `rubrik-F1 ${rubriker.toFixed(3)}` })
    }
    if (tabeller < MÅL.tabellF1) {
      avvikelser.push({ klass: 'tabeller', fil: namn, beskrivning: `tabell-F1 ${tabeller.toFixed(3)}` })
    }
    if (bilder < MÅL.bildF1) {
      avvikelser.push({ klass: 'bilder', fil: namn, beskrivning: `bild-F1 ${bilder.toFixed(3)}` })
    }
    if (formatering < MÅL.formatF1) {
      avvikelser.push({ klass: 'formatering', fil: namn, beskrivning: `format-F1 ${formatering.toFixed(3)}` })
    }
    if (!sektion) {
      avvikelser.push({ klass: 'sektion', fil: namn, beskrivning: 'sidmått eller marginaler skiljer' })
    }
  }

  const sammanfattning = {
    katalog,
    inställningar: { antal, maxByte, baraFil },
    funna,
    valda: valda.length,
    överhoppade: överhoppade.length,
    parsade,
    misslyckade,
    textMedian: Number(percentil(textVärden, 0.5).toFixed(4)),
    textP10: Number(percentil(textVärden, 0.1).toFixed(4)),
    rubrikF1: Number(medel(rubrikVärden).toFixed(4)),
    tabellF1: Number(medel(tabellVärden).toFixed(4)),
    bildF1: Number(medel(bildVärden).toFixed(4)),
    formatF1: Number(medel(formatVärden).toFixed(4)),
    sektionAndel: Number(
      (perFil.filter((post) => post.sektion).length / Math.max(1, parsade)).toFixed(4),
    ),
    mål: MÅL,
    kändaBegränsningar: [
      'Spårade ändringar, kommentarer och fält ignoreras.',
      'Flytande bilder, SmartArt, diagram och ekvationer importeras inte.',
      'Teckensnitt mäts som direkt formatering; ärvda stilar jämförs bara via styckenivå.',
      'Sidbrytning mäts per block, inte som exakt radbrytning.',
    ],
  }

  const rapport = await skrivRapport({
    app: 'dokument',
    perFil,
    sammanfattning,
    avvikelser,
    exempel,
  })

  console.log(`Parsade: ${parsade}/${valda.length}`)
  console.log(`Text median/p10: ${sammanfattning.textMedian} / ${sammanfattning.textP10}`)
  console.log(`Rubrik-F1: ${sammanfattning.rubrikF1}`)
  console.log(`Tabell-F1: ${sammanfattning.tabellF1}`)
  console.log(`Bild-F1: ${sammanfattning.bildF1}`)
  console.log(`Format-F1: ${sammanfattning.formatF1}`)
  console.log(`Sektion: ${sammanfattning.sektionAndel}`)
  console.log(`Rapport: ${rapport}`)

  const underMål = []
  if (valda.length === 0 || parsade / valda.length < 1) underMål.push('parsning')
  if (sammanfattning.textMedian < MÅL.textMedian) underMål.push('textMedian')
  if (sammanfattning.textP10 < MÅL.textP10) underMål.push('textP10')
  if (sammanfattning.rubrikF1 < MÅL.rubrikF1) underMål.push('rubrikF1')
  if (sammanfattning.tabellF1 < MÅL.tabellF1) underMål.push('tabellF1')
  if (sammanfattning.bildF1 < MÅL.bildF1) underMål.push('bildF1')
  if (sammanfattning.formatF1 < MÅL.formatF1) underMål.push('formatF1')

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
