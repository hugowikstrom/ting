// Oberoende facit: LibreOffice Impress läser både originalet och vår export,
// och texterna jämförs via PDF.
//
//   npm run jamfor:pptx-libreoffice
//   node scripts/jamfor-pptx-libreoffice.mjs --antal=10

import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { basename, join } from 'node:path'
import { tmpdir } from 'node:os'
import { lasPptx } from '../server/pptx/las.mjs'
import { skrivPptx } from '../server/pptx/skriv.mjs'
import {
  argument,
  ärSatt,
  samlaFiler,
  normaliseraText,
  textLikhet,
  skrivRapport,
} from './jamfor-gemensam.mjs'

const katalog = argument('katalog', '/home/hugo/pecka-drive')
const antal = Number(argument('antal', '10'))
const maxByte = Number(argument('max-byte', String(4 * 1024 * 1024)))
const kräv = ärSatt('krav')
const krävLibreOffice = ärSatt('krav-libreoffice')

function textAv(element) {
  if (element.typ === 'text' || element.typ === 'form') {
    return (element.runs ?? []).map((run) => run.text).join('')
  }
  if (element.typ === 'tabell') {
    return (element.rader ?? []).flatMap((rad) => rad.map((cell) => cell.text)).join('\t')
  }
  return ''
}

function ordF1(a, b) {
  // PDF-textextraktion kan göra versaler och sätta punkttecken framför ord
  // ("•Framtagning"). Jämför därför gemener och ord utan skiljetecken.
  const orden = (text) => normaliseraText(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const x = orden(a)
  const y = orden(b)
  if (!x.length && !y.length) return 1
  const räkning = new Map()
  for (const ord of x) räkning.set(ord, (räkning.get(ord) ?? 0) + 1)
  let träffar = 0
  for (const ord of y) {
    const kvar = räkning.get(ord) ?? 0
    if (kvar) {
      träffar += 1
      räkning.set(ord, kvar - 1)
    }
  }
  if (!x.length || !y.length) return 0
  const precision = träffar / x.length
  const recall = träffar / y.length
  return precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall)
}

function harVerktyg() {
  const soffice = spawnSync('soffice', ['--version'], { encoding: 'utf8' })
  const pdftotext = spawnSync('pdftotext', ['-v'], { encoding: 'utf8' })
  return soffice.status === 0 && pdftotext.status === 0
}

function konverteraTillPdf(fil, mapp, profil) {
  const svar = spawnSync(
    'soffice',
    [
      '--headless',
      `-env:UserInstallation=file://${profil}`,
      '--convert-to',
      'pdf',
      '--outdir',
      mapp,
      fil,
    ],
    { encoding: 'utf8', timeout: 120_000 },
  )
  if (svar.status !== 0) throw new Error(svar.stderr || svar.stdout || 'soffice misslyckades')
  const pdf = fil.replace(/\.[^.]+$/, '.pdf')
  const text = spawnSync('pdftotext', ['-layout', pdf, '-'], {
    encoding: 'utf8',
    timeout: 60_000,
  })
  if (text.status !== 0) throw new Error(text.stderr || 'pdftotext misslyckades')
  return text.stdout
}

async function main() {
  if (!harVerktyg()) {
    const meddelande = 'LibreOffice eller pdftotext saknas'
    if (krävLibreOffice) {
      console.error(meddelande)
      process.exitCode = 1
      return
    }
    console.log(`${meddelande} — hoppar över.`)
    return
  }

  const { funna, valda } = await samlaFiler({
    katalog,
    ändelser: ['.pptx'],
    antal,
    maxByte,
  })
  if (!funna) {
    const meddelande = `Ingen PPTX-korpus i ${katalog}`
    if (krävLibreOffice) {
      console.error(meddelande)
      process.exitCode = 1
      return
    }
    console.log(`${meddelande} — hoppar över.`)
    return
  }

  const arbete = await mkdtemp(join(tmpdir(), 'ting-pptx-lo-'))
  const profil = join(arbete, 'profil')
  const perFil = []
  const avvikelser = []
  const importVärden = []
  const exportVärden = []
  let fel = 0

  try {
    for (const [index, post] of valda.entries()) {
      const namn = basename(post.fil)
      const original = join(arbete, `original-${index}.pptx`)
      const exporterad = join(arbete, `export-${index}.pptx`)
      try {
        await copyFile(post.fil, original)
        const loOriginal = normaliseraText(await konverteraTillPdf(original, arbete, profil))

        const dok = lasPptx(await readFile(post.fil), { titel: namn })
        const vårText = normaliseraText(
          dok.slides.map((slide) => slide.element.map(textAv).join('\n')).join('\n'),
        )
        const importLikhet = ordF1(vårText, loOriginal)

        const bilder = new Map(
          dok.bilder.map((bild) => [bild.id, { data: bild.data, mime: bild.mime, namn: bild.namn }]),
        )
        await writeFile(exporterad, skrivPptx(dok, bilder))
        const loExport = normaliseraText(await konverteraTillPdf(exporterad, arbete, profil))
        const exportLikhet = ordF1(loExport, loOriginal)

        importVärden.push(importLikhet)
        exportVärden.push(exportLikhet)
        perFil.push({
          fil: namn,
          importLikhet: Number(importLikhet.toFixed(4)),
          exportLikhet: Number(exportLikhet.toFixed(4)),
        })
        if (importLikhet < 0.90) {
          avvikelser.push({ klass: 'import', fil: namn, beskrivning: `import-text ${importLikhet.toFixed(3)}` })
        }
        if (exportLikhet < 0.90) {
          avvikelser.push({ klass: 'export', fil: namn, beskrivning: `export-text ${exportLikhet.toFixed(3)}` })
        }
        console.log(`✔ ${namn}: import ${importLikhet.toFixed(3)}, export ${exportLikhet.toFixed(3)}`)
      } catch (undantag) {
        fel += 1
        perFil.push({ fil: namn, fel: undantag.message })
        avvikelser.push({ klass: 'fel', fil: namn, beskrivning: undantag.message })
        console.log(`✖ ${namn}: ${undantag.message}`)
      }
    }
  } finally {
    await rm(arbete, { recursive: true, force: true })
  }

  const medel = (värden) =>
    värden.length ? värden.reduce((summa, värde) => summa + värde, 0) / värden.length : 0

  const sammanfattning = {
    katalog,
    valda: valda.length,
    fel,
    importMedel: Number(medel(importVärden).toFixed(4)),
    exportMedel: Number(medel(exportVärden).toFixed(4)),
    kändaBegränsningar: [
      'PDF-textextraktion kan lägga till radbrytningar och sidnummer.',
      'Diagram, SmartArt och animationer saknas i både import och export.',
      'Textordningen i PDF följer layouten, därför jämförs ordmultimängder.',
      'Målet är 0,90 eftersom korpusen innehåller diagram och SmartArt som inte importeras.',
    ],
  }

  const rapport = await skrivRapport({
    app: 'pptx-libreoffice',
    perFil,
    sammanfattning,
    avvikelser,
  })

  console.log(`\nImport mot Impress: ${sammanfattning.importMedel}`)
  console.log(`Export mot Impress: ${sammanfattning.exportMedel}`)
  console.log(`Rapport: ${rapport}`)

  if ((sammanfattning.importMedel < 0.90 || sammanfattning.exportMedel < 0.90) && kräv) {
    process.exitCode = 1
  }
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
