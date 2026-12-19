// Oberoende facit: LibreOffice Writer läser både originalfilen och vår export.
// Jämförelsen fångar fel som två DOCX-läsare kan råka dela.
//
//   npm run jamfor:docx-libreoffice
//   node scripts/jamfor-docx-libreoffice.mjs --antal=10

import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { basename, join } from 'node:path'
import { tmpdir } from 'node:os'
import { lasDocx } from '../server/docx/las.mjs'
import { skrivDocx } from '../server/docx/skriv.mjs'
import {
  argument,
  ärSatt,
  dagensDatum,
  samlaFiler,
  normaliseraText,
  textLikhet,
  skrivRapport,
} from './jamfor-gemensam.mjs'

const katalog = argument('katalog', '/home/hugo/pecka-drive')
const antal = Number(argument('antal', '20'))
const maxByte = Number(argument('max-byte', String(4 * 1024 * 1024)))
const kräv = ärSatt('krav')
const krävLibreOffice = ärSatt('krav-libreoffice')

function textAv(block) {
  if (!block) return ''
  if (block.typ === 'stycke' || block.typ === 'rubrik') {
    return (block.runs ?? []).map((run) => run.text).join('')
  }
  if (block.typ === 'lista') {
    return block.punkter.map((punkt) => (punkt.runs ?? []).map((run) => run.text).join('')).join('\n')
  }
  if (block.typ === 'tabell') {
    return block.rader
      .map((rad) => rad.map((cell) => cell.block.map(textAv).join('\n')).join('\t'))
      .join('\n')
  }
  return block.text ?? ''
}

function harSoffice() {
  const svar = spawnSync('soffice', ['--version'], { encoding: 'utf8' })
  return svar.status === 0
}

function konverteraTillText(fil, mapp, profil) {
  const svar = spawnSync(
    'soffice',
    [
      '--headless',
      `-env:UserInstallation=file://${profil}`,
      '--convert-to',
      'txt:Text',
      '--outdir',
      mapp,
      fil,
    ],
    { encoding: 'utf8', timeout: 120_000 },
  )
  if (svar.status !== 0) throw new Error(svar.stderr || svar.stdout || 'soffice misslyckades')
  const ut = fil.replace(/\.[^.]+$/, '.txt')
  return readFile(ut, 'utf8')
}

async function main() {
  if (!harSoffice()) {
    const meddelande = 'LibreOffice saknas'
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
    ändelser: ['.docx'],
    antal,
    maxByte,
  })
  if (!funna) {
    const meddelande = `Ingen DOCX-korpus i ${katalog}`
    if (krävLibreOffice) {
      console.error(meddelande)
      process.exitCode = 1
      return
    }
    console.log(`${meddelande} — hoppar över.`)
    return
  }

  const arbete = await mkdtemp(join(tmpdir(), 'ting-docx-lo-'))
  const profil = join(arbete, 'profil')
  const perFil = []
  const avvikelser = []
  const importVärden = []
  const exportVärden = []
  let fel = 0

  try {
    for (const [index, post] of valda.entries()) {
      const namn = basename(post.fil)
      const original = join(arbete, `original-${index}.docx`)
      const exporterad = join(arbete, `export-${index}.docx`)
      try {
        await copyFile(post.fil, original)
        const loOriginal = normaliseraText(await konverteraTillText(original, arbete, profil))

        const buffer = await readFile(post.fil)
        const dok = lasDocx(buffer, { titel: namn })
        const vårText = normaliseraText(dok.block.map(textAv).join('\n'))
        const importLikhet = textLikhet(vårText, loOriginal)

        const bilder = new Map(
          dok.bilder.map((bild) => [bild.id, { data: bild.data, mime: bild.mime, namn: bild.namn }]),
        )
        await writeFile(exporterad, skrivDocx(dok, bilder))
        const loExport = normaliseraText(await konverteraTillText(exporterad, arbete, profil))
        const exportLikhet = textLikhet(loExport, loOriginal)

        importVärden.push(importLikhet)
        exportVärden.push(exportLikhet)
        perFil.push({
          fil: namn,
          importLikhet: Number(importLikhet.toFixed(4)),
          exportLikhet: Number(exportLikhet.toFixed(4)),
        })

        if (importLikhet < 0.99) {
          avvikelser.push({
            klass: 'import',
            fil: namn,
            beskrivning: `import-text ${importLikhet.toFixed(3)} mot Writer`,
          })
        }
        if (exportLikhet < 0.98) {
          avvikelser.push({
            klass: 'export',
            fil: namn,
            beskrivning: `export-text ${exportLikhet.toFixed(3)} mot Writer`,
          })
        }
        console.log(
          `✔ ${namn}: import ${importLikhet.toFixed(3)}, export ${exportLikhet.toFixed(3)}`,
        )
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
      'Writer normaliserar blanksteg, sidhuvuden och fält annorlunda än ting.',
      'Textrutor, grupper och SmartArt kan saknas i importen och därmed i exporten.',
      'Jämförelsen mäter text, inte pixel eller formatering.',
    ],
  }

  const rapport = await skrivRapport({
    app: 'docx-libreoffice',
    datum: dagensDatum(),
    perFil,
    sammanfattning,
    avvikelser,
  })

  console.log(`\nImport mot Writer: ${sammanfattning.importMedel}`)
  console.log(`Export mot Writer: ${sammanfattning.exportMedel}`)
  console.log(`Rapport: ${rapport}`)

  const underMål = sammanfattning.importMedel < 0.99 || sammanfattning.exportMedel < 0.98
  if (underMål && kräv) process.exitCode = 1
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
