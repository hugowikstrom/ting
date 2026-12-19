import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { lasDocx } from '../../server/docx/las.mjs'
import { skrivDocx } from '../../server/docx/skriv.mjs'
import { lasZip } from '../../server/ooxml/zip.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))
const FIXTURES = join(ROT, 'tests/fixtures/docx')

function textAv(block) {
  if (!block) return ''
  if (block.typ === 'stycke' || block.typ === 'rubrik') {
    return (block.runs ?? []).map((run) => run.text).join('')
  }
  if (block.typ === 'lista') {
    return block.punkter.map((punkt) => (punkt.runs ?? []).map((r) => r.text).join('')).join('\n')
  }
  if (block.typ === 'tabell') {
    return block.rader
      .map((rad) => rad.map((cell) => cell.block.map(textAv).join('\n')).join('\t'))
      .join('\n')
  }
  return ''
}

async function läs(namn) {
  return lasDocx(await readFile(join(FIXTURES, namn)), { titel: namn })
}

test('enkel.docx ger stycken och sidhuvud/sidfot', async () => {
  const dok = await läs('enkel.docx')
  assert.equal(dok.block.filter((block) => block.typ === 'stycke').length, 3)
  assert.ok(dok.sida.bredd > 0 && dok.sida.hojd > 0)
  assert.ok(dok.sidhuvud.length >= 1)
  assert.ok(dok.sidfot.length >= 1)
})

test('formatering.docx bevarar fet, kursiv, understrykning, färg och rubrik', async () => {
  const dok = await läs('formatering.docx')
  const stycke = dok.block[0]
  assert.equal(stycke.justering, 'center')
  assert.equal(stycke.runs[0].fet, true)
  assert.equal(stycke.runs[0].storlek, 14)
  assert.equal(stycke.runs[1].kursiv, true)
  assert.equal(stycke.runs[2].understruken, true)
  assert.equal(stycke.runs[3].farg, '#c0392b')
  const rubrik = dok.block.find((block) => block.typ === 'rubrik')
  assert.equal(rubrik.niva, 1)
})

test('listor, tabell och bild läses', async () => {
  const dok = await läs('lista_tabell_bild.docx')
  const listor = dok.block.filter((block) => block.typ === 'lista')
  assert.equal(listor.length, 2)
  assert.equal(listor[0].ordnad, false)
  assert.equal(listor[0].punkter.length, 3)
  assert.equal(listor[1].ordnad, true)
  assert.equal(listor[1].punkter.length, 2)

  const tabell = dok.block.find((block) => block.typ === 'tabell')
  assert.equal(tabell.rader.length, 3)
  assert.equal(textAv(tabell.rader[1][0].block[0]), 'Pärm')

  assert.equal(dok.bilder.length, 1)
  assert.equal(dok.bilder[0].mime, 'image/png')
  assert.ok(dok.bilder[0].data.length > 0)
  const bild = dok.block.find((block) => block.typ === 'bild')
  assert.equal(bild.fil, dok.bilder[0].id)
})

test('sidbrytning och liggande avsnitt bevaras', async () => {
  const dok = await läs('sidbrytning.docx')
  assert.ok(dok.block.some((block) => block.typ === 'sidbrytning'))
  assert.ok(dok.sida.bredd > dok.sida.hojd)
})

test('export och återimport bevarar text, formatering och bild', async () => {
  const dok = await läs('lista_tabell_bild.docx')
  const bilder = new Map(dok.bilder.map((bild) => [bild.id, {
    data: bild.data,
    mime: bild.mime,
    namn: bild.namn,
  }]))

  const buffer = skrivDocx(dok, bilder)
  const poster = lasZip(buffer)
  for (const del of [
    '[Content_Types].xml',
    '_rels/.rels',
    'word/document.xml',
    'word/styles.xml',
    'word/numbering.xml',
    'word/_rels/document.xml.rels',
    'word/media/image1.png',
  ]) {
    assert.ok(poster.has(del), del)
  }

  const igen = lasDocx(buffer, { titel: 'igen' })
  assert.equal(igen.block.map((block) => block.typ).join(','), dok.block.map((block) => block.typ).join(','))
  assert.equal(igen.bilder.length, 1)

  const listaFöre = dok.block.find((block) => block.typ === 'lista')
  const listaEfter = igen.block.find((block) => block.typ === 'lista')
  assert.equal(listaEfter.ordnad, listaFöre.ordnad)
  assert.equal(textAv(listaEfter), textAv(listaFöre))

  const tabellFöre = dok.block.find((block) => block.typ === 'tabell')
  const tabellEfter = igen.block.find((block) => block.typ === 'tabell')
  assert.equal(textAv(tabellEfter), textAv(tabellFöre))
})

test('exporten kan öppnas av LibreOffice', { skip: !harSoffice() }, async () => {
  const dok = await läs('formatering.docx')
  const buffer = skrivDocx(dok, new Map())
  const katalog = await mkdtemp(join(tmpdir(), 'ting-docx-lo-'))
  try {
    const fil = join(katalog, 'test.docx')
    await writeFile(fil, buffer)
    const profil = `file://${join(katalog, 'profil')}`
    const resultat = spawnSync(
      'soffice',
      ['--headless', `-env:UserInstallation=${profil}`, '--convert-to', 'pdf', '--outdir', katalog, fil],
      { encoding: 'utf8', timeout: 120_000 },
    )
    assert.equal(resultat.status, 0, resultat.stderr)
    const pdf = await readFile(join(katalog, 'test.pdf'))
    assert.ok(pdf.subarray(0, 5).toString() === '%PDF-')
  } finally {
    await rm(katalog, { recursive: true, force: true })
  }
})

test('sammanslagna tabellceller bevaras genom export och import', async () => {
  const dok = await läs('tabell_sammanslagen.docx')
  const tabell = dok.block.find((block) => block.typ === 'tabell')
  assert.equal(tabell.rader[0][0].spridning, 2)
  assert.equal(tabell.rader[1][2].vmerge, 'restart')
  assert.equal(tabell.rader[2][2].vmerge, 'continue')

  const igen = lasDocx(skrivDocx(dok, new Map()))
  const tabell2 = igen.block.find((block) => block.typ === 'tabell')
  assert.equal(tabell2.rader[0][0].spridning, 2)
  assert.equal(tabell2.rader[1][2].vmerge, 'restart')
  assert.equal(tabell2.rader[2][2].vmerge, 'continue')
  assert.equal(textAv(tabell2.rader[0][0].block[0]), 'Horisontellt sammanslagen')
})

test('tabellbredder och cellfärg bevaras genom export och import', () => {
  const cell = (text) => ({ block: [{ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [{ text }] }] })
  const dok = {
    titel: 'Tabell',
    version: 1,
    sida: { bredd: 595, hojd: 842, marginal: { topp: 96, botten: 96, vanster: 96, hoger: 96 } },
    stilar: {},
    block: [{
      typ: 'tabell',
      kolumnbredder: [140, 220],
      rader: [
        [{ ...cell('A'), bakgrund: '#fff2cc', ram: { topp: true, vanster: true }, ramfarg: '#5f6368' }, cell('B')],
        [cell('C'), cell('D')],
      ],
    }],
    sidhuvud: [],
    sidfot: [],
  }
  const igen = lasDocx(skrivDocx(dok, new Map()))
  const tabell = igen.block.find((block) => block.typ === 'tabell')
  assert.deepEqual(tabell.kolumnbredder, [140, 220])
  assert.equal(tabell.rader[0][0].bakgrund, '#fff2cc')
  assert.deepEqual(tabell.rader[0][0].ram, { topp: true, vanster: true })
  assert.equal(tabell.rader[0][0].ramfarg, '#5f6368')
})

test('separata numrerade listor får egna num-instanser', () => {
  const lista = (texter) => ({
    typ: 'lista',
    ordnad: true,
    punkter: texter.map((text) => ({ niva: 0, runs: [{ text }] })),
  })
  const dok = {
    titel: 'Nummer',
    version: 1,
    sida: { bredd: 595, hojd: 842, marginal: { topp: 96, botten: 96, vanster: 96, hoger: 96 } },
    stilar: {},
    block: [
      lista(['Ett', 'Två']),
      { typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [{ text: 'Mellan' }] },
      lista(['Tre', 'Fyra']),
    ],
    sidhuvud: [],
    sidfot: [],
  }
  const zip = lasZip(skrivDocx(dok, new Map()))
  const xml = zip.get('word/document.xml').toString('utf8')
  const numrering = zip.get('word/numbering.xml').toString('utf8')

  const idn = [...xml.matchAll(/<w:numId w:val="(\d+)"/g)].map((traff) => traff[1])
  assert.equal(new Set(idn).size, 2)
  assert.ok(idn.every((id) => id !== '2'))
  for (const id of new Set(idn)) {
    assert.match(numrering, new RegExp(`<w:num w:numId="${id}"`))
  }
})

function harSoffice() {
  try {
    return spawnSync('soffice', ['--version'], { encoding: 'utf8' }).status === 0
  } catch {
    return false
  }
}
