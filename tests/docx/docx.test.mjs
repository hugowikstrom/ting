import { saneraDokument } from '../../server/dokument.mjs'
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
import { skrivZip as skrivZipFörTest } from '../../server/ooxml/zip-skriv.mjs'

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

const SIDA = { bredd: 595, hojd: 842, marginal: { topp: 72, botten: 72, vanster: 72, hoger: 72 } }
const stycke = (text, extra = {}) => ({ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: text ? [{ text }] : [], ...extra })
const rubrik = (niva, text) => ({ typ: 'rubrik', niva, justering: 'vanster', runs: [{ text }] })
function grund(block, extra = {}) {
  return { titel: 'Prov', version: 1, sida: SIDA, stilar: {}, block, sidhuvud: [], sidfot: [], ...extra }
}

test('en ny numrerad lista börjar om på 1 även i Word och LibreOffice', () => {
  const lista = (texter) => ({ typ: 'lista', ordnad: true, punkter: texter.map((text) => ({ niva: 0, runs: [{ text }] })) })
  const zip = lasZip(skrivDocx(grund([lista(['Ett', 'Två']), stycke('Mellan'), lista(['Tre'])]), new Map()))
  const numrering = zip.get('word/numbering.xml').toString('utf8')
  // Två num-instanser som delar abstractNum fortsätter annars räkningen.
  const egna = [...numrering.matchAll(/<w:num w:numId="(\d+)">(.*?)<\/w:num>/g)].filter((traff) => Number(traff[1]) > 2)
  assert.equal(egna.length, 2)
  for (const traff of egna) assert.match(traff[2], /<w:startOverride w:val="1"\/>/)
})

test('innehållsförteckningen följer med i exporten och blir en förteckning igen vid import', () => {
  const dok = grund([
    rubrik(1, 'Inledning'),
    { typ: 'innehallsforteckning' },
    stycke('Brödtext'),
    rubrik(2, 'Bakgrund & <syfte>'),
  ])
  const buffer = skrivDocx(dok, new Map())
  const xml = lasZip(buffer).get('word/document.xml').toString('utf8')
  assert.match(xml, /<w:instrText[^>]*>\s*TOC /)
  assert.match(xml, /Bakgrund &amp; &lt;syfte&gt;/)

  const igen = lasDocx(buffer, { titel: 'igen' })
  assert.deepEqual(
    igen.block.map((block) => block.typ),
    ['rubrik', 'innehallsforteckning', 'stycke', 'rubrik'],
  )
})

test('sidnummer i sidfoten exporteras som fält och slås på igen vid import', () => {
  const dok = grund([stycke('Text')], {
    sida: { ...SIDA, visaSidnummer: true },
    sidfot: [stycke('Fotens egen text')],
  })
  const buffer = skrivDocx(dok, new Map())
  const fot = lasZip(buffer).get('word/footer1.xml').toString('utf8')
  assert.match(fot, /<w:instrText[^>]*>\s*PAGE\s*</)
  assert.match(fot, /<w:instrText[^>]*>\s*NUMPAGES\s*</)

  const igen = lasDocx(buffer, { titel: 'igen' })
  assert.equal(igen.sida.visaSidnummer, true)
  assert.deepEqual(igen.sidfot.map(textAv), ['Fotens egen text'])

  // Utan egen fottext behövs ändå en sidfot för numret.
  const utan = skrivDocx(grund([stycke('Text')], { sida: { ...SIDA, visaSidnummer: true } }), new Map())
  assert.ok(lasZip(utan).has('word/footer1.xml'))
  const utanIgen = lasDocx(utan, { titel: 'igen' })
  assert.equal(utanIgen.sida.visaSidnummer, true)
  assert.deepEqual(utanIgen.sidfot, [])
})

test('en fil utan sidnummerfält får inte sidnummer påslaget', async () => {
  const dok = await läs('enkel.docx')
  assert.notEqual(dok.sida.visaSidnummer, true)
})

test('checklistor överlever export och import', () => {
  const dok = grund([
    { typ: 'lista', ordnad: false, checklista: true, punkter: [
      { niva: 0, bockad: true, runs: [{ text: 'Klar' }] },
      { niva: 0, runs: [{ text: 'Inte klar', fet: true }] },
    ] },
    stycke('Efter'),
  ])
  const igen = lasDocx(skrivDocx(dok, new Map()), { titel: 'igen' })
  assert.equal(igen.block[0].typ, 'lista')
  assert.equal(igen.block[0].checklista, true)
  assert.deepEqual(
    igen.block[0].punkter.map((punkt) => [punkt.bockad === true, textAv({ typ: 'stycke', runs: punkt.runs })]),
    [[true, 'Klar'], [false, 'Inte klar']],
  )
  assert.equal(igen.block[0].punkter[1].runs[0].fet, true)
  assert.equal(textAv(igen.block[1]), 'Efter')
})

test('dokumentets egna stilar skrivs i exporten', () => {
  const dok = grund([rubrik(1, 'Rubrik'), stycke('Text')], {
    stilar: {
      Normal: { teckensnitt: 'Liberation Sans', storlek: 11 },
      Rubrik1: { teckensnitt: 'Liberation Sans', storlek: 28, fet: true, farg: '#1f4e79' },
    },
  })
  const igen = lasDocx(skrivDocx(dok, new Map()), { titel: 'igen' })
  assert.equal(igen.stilar.Normal.teckensnitt, 'Liberation Sans')
  assert.equal(igen.stilar.Normal.storlek, 11)
  assert.equal(igen.stilar.Rubrik1.storlek, 28)
  assert.equal(igen.stilar.Rubrik1.farg, '#1f4e79')
})

test('länkar får länkstilen i exporten', () => {
  const dok = grund([stycke('', { runs: [{ text: 'länk', lank: { href: 'https://example.org/?a=1&b=2' } }] })])
  const xml = lasZip(skrivDocx(dok, new Map())).get('word/document.xml').toString('utf8')
  assert.match(xml, /<w:hyperlink [^>]*><w:r><w:rPr><w:rStyle w:val="Hyperlink"(\/>|><\/w:rStyle>)/)
})

// Innehållskontroller på blocknivå (w:sdt) omsluter bland annat Words egna
// innehållsförteckningar, försättsblad och många mallars brödtext.
test('stycken och tabeller inuti en innehållskontroll på blocknivå importeras', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
  const p = (text) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`
  const kropp = p('Före') +
    `<w:sdt><w:sdtPr><w:alias w:val="Mall"/></w:sdtPr><w:sdtContent>${p('Inuti kontrollen')}` +
    `<w:tbl><w:tr><w:tc><w:sdt><w:sdtContent>${p('Cell i kontroll')}</w:sdtContent></w:sdt></w:tc></w:tr></w:tbl>` +
    `<w:sdt><w:sdtContent>${p('Nästlad')}</w:sdtContent></w:sdt></w:sdtContent></w:sdt>` + p('Efter')
  const buffer = skrivZipFörTest(new Map([
    ['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'],
    ['word/document.xml', `<?xml version="1.0"?><w:document ${W}><w:body>${kropp}</w:body></w:document>`],
  ]))
  const dok = lasDocx(buffer, { titel: 'sdt' })
  assert.deepEqual(dok.block.map(textAv), ['Före', 'Inuti kontrollen', 'Cell i kontroll', 'Nästlad', 'Efter'])
})

test('Words innehållsförteckning blir ett förteckningsblock utan dubblerade rader', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
  const fält = (typ) => `<w:r><w:fldChar w:fldCharType="${typ}"/></w:r>`
  const rad = (text, sida) => `<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr><w:hyperlink w:anchor="_Toc1"><w:r><w:t>${text}</w:t></w:r><w:r><w:tab/></w:r>` +
    `${fält('begin')}<w:r><w:instrText> PAGEREF _Toc1 \\h </w:instrText></w:r>${fält('separate')}<w:r><w:t>${sida}</w:t></w:r>${fält('end')}</w:hyperlink></w:p>`
  const kropp =
    `<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/></w:docPartObj></w:sdtPr><w:sdtContent>` +
    `<w:p><w:r><w:t>Innehåll</w:t></w:r></w:p>` +
    `<w:p>${fält('begin')}<w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r>${fält('separate')}</w:p>` +
    rad('Inledning', 1) + rad('Bakgrund', 2) +
    `<w:p>${fält('end')}</w:p></w:sdtContent></w:sdt>` +
    `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Inledning</w:t></w:r></w:p><w:p><w:r><w:t>Text</w:t></w:r></w:p>`
  const buffer = skrivZipFörTest(new Map([
    ['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'],
    ['word/document.xml', `<?xml version="1.0"?><w:document ${W}><w:body>${kropp}</w:body></w:document>`],
    ['word/styles.xml', `<?xml version="1.0"?><w:styles ${W}><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>`],
  ]))
  const dok = lasDocx(buffer, { titel: 'toc' })
  assert.deepEqual(dok.block.map((block) => block.typ), ['innehallsforteckning', 'rubrik', 'stycke'])
  assert.equal(textAv(dok.block[2]), 'Text')
})

// LibreOffice skriver en omstartad lista så: första punkten får en egen
// num-instans med startOverride, resten använder grundinstansen.
test('en omstartad lista från LibreOffice hålls ihop som en lista', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
  const p = (text, numId) => `<w:p><w:pPr>${numId ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr>` : ''}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`
  const buffer = skrivZipFörTest(new Map([
    ['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'],
    ['word/document.xml', `<?xml version="1.0"?><w:document ${W}><w:body>${p('Första', 5)}${p('Andra', 2)}${p('Mellan')}${p('Ny etta', 6)}${p('Ny tvåa', 2)}${p('Tredje listan', 5)}</w:body></w:document>`],
    ['word/numbering.xml', `<?xml version="1.0"?><w:numbering ${W}><w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>` +
      `<w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num>` +
      `<w:num w:numId="5"><w:abstractNumId w:val="2"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>` +
      `<w:num w:numId="6"><w:abstractNumId w:val="2"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num></w:numbering>`],
  ]))
  const dok = lasDocx(buffer, { titel: 'listor' })
  assert.deepEqual(
    dok.block.map((block) => block.typ === 'lista' ? block.punkter.map((punkt) => punkt.runs[0].text) : textAv(block)),
    [['Första', 'Andra'], 'Mellan', ['Ny etta', 'Ny tvåa'], ['Tredje listan']],
  )
})

test('LibreOffice visar förteckning, sidnummer och omstartad numrering ur exporten', { skip: !harSoffice() }, async () => {
  const lista = (texter) => ({ typ: 'lista', ordnad: true, punkter: texter.map((text) => ({ niva: 0, runs: [{ text }] })) })
  const dok = grund([
    rubrik(1, 'Kapitel ett'),
    { typ: 'innehallsforteckning' },
    lista(['Alfa', 'Beta']),
    stycke('Mellan'),
    lista(['Gamma']),
    rubrik(2, 'Avsnitt två'),
  ], { sida: { ...SIDA, visaSidnummer: true } })
  const katalog = await mkdtemp(join(tmpdir(), 'ting-docx-lo-'))
  try {
    const fil = join(katalog, 'prov.docx')
    await writeFile(fil, skrivDocx(dok, new Map()))
    const resultat = spawnSync(
      'soffice',
      ['--headless', `-env:UserInstallation=file://${join(katalog, 'profil')}`, '--convert-to', 'txt:Text', '--outdir', katalog, fil],
      { encoding: 'utf8', timeout: 120_000 },
    )
    assert.equal(resultat.status, 0, resultat.stderr)
    const text = await readFile(join(katalog, 'prov.txt'), 'utf8')
    assert.match(text, /1\. Alfa\s+2\. Beta/)
    assert.match(text, /1\. Gamma/)
    // Förteckningen ger rubrikerna en gång till, före själva rubrikerna.
    assert.equal(text.split('Avsnitt två').length - 1, 2, text)
  } finally {
    await rm(katalog, { recursive: true, force: true })
  }
})

function harSoffice() {
  try {
    return spawnSync('soffice', ['--version'], { encoding: 'utf8' }).status === 0
  } catch {
    return false
  }
}

// libreoffice.docx är skriven av LibreOffice Writer. Writer kopplar alltid
// rubrikstilarna till en dispositionsnumrering utan synliga nummer.
test('en fil från LibreOffice behåller rubriknivåer och får inga påhittade rubriknummer', async () => {
  const dok = await läs('libreoffice.docx')
  const rubriker = dok.block.filter((block) => block.typ === 'rubrik')
  assert.deepEqual(
    rubriker.slice(0, 3).map((rubrik) => [textAv(rubrik), rubrik.niva, rubrik.nummer ?? null]),
    [['Rapport från Writer', 1, null], ['Listor', 2, null], ['Tabell', 2, null]],
  )
})

test('en fil från LibreOffice behåller länk, sammanfogade celler, bild, sidhuvud och sidfot', async () => {
  const dok = await läs('libreoffice.docx')
  const länk = dok.block[1].runs.find((run) => run.lank)
  assert.equal(länk.lank.href, 'https://example.org/sida?a=1&b=2')
  assert.match(textAv(dok.block[1]), /<&> "citat" 🎉/)
  const tabell = dok.block.find((block) => block.typ === 'tabell')
  assert.equal(tabell.rader[0][0].spridning, 2)
  assert.equal(tabell.rader[0][1].vmerge, 'restart')
  assert.equal(tabell.rader[1][2].vmerge, 'continue')
  assert.equal(dok.bilder.length, 1)
  assert.equal(textAv(dok.sidhuvud[0]), 'Sidhuvud från LibreOffice')
  assert.match(textAv(dok.sidfot[0]), /^Sidfot sida/)
})

test('fotnot och slutnot bevaras som Word-noter vid import och export', () => {
  const block = [{ typ: 'stycke', runs: [
    { text: 'Måne' }, { text: '*', fotnot: 'Källa Å 🌙' },
    { text: 'Sol' }, { text: '*', fotnot: 'Källa Ö', slutnot: true },
  ] }]
  const fil = skrivDocx(saneraDokument({ block }))
  const delar = lasZip(fil)
  for (const typ of ['footnote', 'endnote']) {
    assert.ok(delar.has('word/' + typ + 's.xml'))
    assert.match(delar.get('word/document.xml').toString(), new RegExp(typ + 'Reference'))
  }
  const dok = lasDocx(fil)
  assert.equal(dok.block.length, 1)
  assert.equal(dok.block[0].runs[1].fotnot, 'Källa Å 🌙')
  assert.equal(dok.block[0].runs[3].fotnot, 'Källa Ö')
  assert.equal(dok.block[0].runs[3].slutnot, true)
})
