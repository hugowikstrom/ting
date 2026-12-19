import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { skrivXlsx } from '../../server/xlsx/skriv.mjs'
import { lasXlsx } from '../../server/xlsx/las.mjs'
import { lasZip } from '../../server/xlsx/zip.mjs'

// Samma form som tings arbetsboksmodell. Byggs på nytt för varje test så att
// inget test råkar mutera indata för nästa.
function exempelarbetsbok() {
  return {
    titel: 'Försäljning & ränta <2026>',
    datum1904: true,
    blad: [
      {
        namn: 'Försäljning & ränta',
        celler: {
          A1: { v: 'Produkt', stil: 's1' },
          B1: { v: 'Antal', stil: 's1' },
          C1: { v: 'Pris', stil: 's1' },
          A2: { v: 'Åäö & "citat" <x>' },
          B2: { v: 42 },
          C2: { v: 12.5, stil: 's2' },
          D2: { v: true },
          E2: { v: false },
          F2: { v: { e: '#REF!' } },
          G2: { f: '=B2*C2', v: 525, stil: 's2' },
          H2: { f: '=B2&" st"', v: '42 st' },
          I2: { f: '=1/0', v: { e: '#DIV/0!' } },
          J2: { f: '=B2>1', v: true },
          K2: { v: 'Delad', stil: 's3' },
          L2: { v: 'Delad', stil: 's3' },
          A4: { v: 43831, stil: 's4' },
          B4: { v: 0.25, stil: 's5' },
          C4: { v: 1234.5, stil: 's6' },
          D4: { v: 0.5, stil: 's7' },
          E4: { v: 42, stil: 's8' },
          F4: { v: 3.14159, stil: 's9' },
          G4: { stil: 's1' },
        },
        rader: 1000,
        kolumner: 26,
        kolumnbredder: { A: 145, B: 93, C: 68, D: 0 },
        radhojder: { 1: 30, 4: 24, 9: 40 },
        fruset: { rader: 1, kolumner: 1 },
        sammanfogade: [{ fran: 'A6', till: 'B7' }],
      },
      {
        namn: 'Data & <siffror>',
        celler: {
          A1: { v: 'å ä ö' },
          A2: { v: 7, stil: 's2' },
        },
        rader: 1000,
        kolumner: 26,
        kolumnbredder: {},
        radhojder: {},
        fruset: { rader: 0, kolumner: 0 },
        sammanfogade: [],
      },
      {
        namn: 'Ett mycket långt bladnamn som överstiger trettioen tecken',
        celler: { A1: { v: 'Tredje' } },
        rader: 1000,
        kolumner: 26,
        kolumnbredder: {},
        radhojder: {},
        fruset: { rader: 0, kolumner: 0 },
        sammanfogade: [],
      },
    ],
    format: {
      s1: { fet: true },
      s2: { nummerformat: '0.00' },
      s3: { kursiv: true, understruken: true },
      s4: { nummerformat: 'datum', justering: 'center' },
      s5: { nummerformat: '0.00%' },
      s6: { nummerformat: '#,##0.00' },
      s7: { nummerformat: '0%', justering: 'hoger' },
      s8: { nummerformat: '#,##0', justering: 'vanster' },
      s9: { nummerformat: '0.000', kursiv: true },
    },
    namngivna: {
      Omrade: "'Försäljning & ränta'!$A$1:$B$2",
    },
  }
}

function stilFor(modell, bladIndex, ref) {
  const cell = modell.blad[bladIndex].celler[ref]
  assert.ok(cell?.stil, `cellen ${ref} saknar stil efter inläsning`)
  const stil = modell.format[cell.stil]
  assert.ok(stil, `stilnyckeln ${cell.stil} saknas i formatregistret`)
  return stil
}

const harSoffice =
  spawnSync('sh', ['-c', 'command -v soffice'], { encoding: 'utf8' }).status === 0

test('skriver en läsbar arbetsbok med värden, formler och typer', () => {
  const buffer = skrivXlsx(exempelarbetsbok())
  assert.ok(Buffer.isBuffer(buffer))
  assert.ok(buffer.length > 0)

  const modell = lasXlsx(buffer)
  assert.equal(modell.titel, 'Försäljning & ränta <2026>')
  assert.equal(modell.datum1904, true)

  // Svenska tecken, XML-tecken och ett för långt namn som kapas till 31 tecken.
  assert.equal(modell.blad[0].namn, 'Försäljning & ränta')
  assert.equal(modell.blad[1].namn, 'Data & <siffror>')
  assert.equal(modell.blad[2].namn.length, 31)
  assert.ok(modell.blad[2].namn.startsWith('Ett mycket långt bladnamn'))

  assert.deepEqual(modell.namngivna, {
    Omrade: "'Försäljning & ränta'!$A$1:$B$2",
  })

  const c = modell.blad[0].celler
  assert.equal(c.A1.v, 'Produkt')
  assert.equal(c.A2.v, 'Åäö & "citat" <x>')
  assert.equal(c.B2.v, 42)
  assert.equal(c.C2.v, 12.5)
  assert.equal(c.D2.v, true)
  assert.equal(c.E2.v, false)
  assert.deepEqual(c.F2.v, { e: '#REF!' })

  // Formler läses tillbaka utan ledande '=' och med cachade värden.
  assert.equal(c.G2.f, 'B2*C2')
  assert.equal(c.G2.v, 525)
  assert.equal(c.H2.f, 'B2&" st"')
  assert.equal(c.H2.v, '42 st')
  assert.equal(c.I2.f, '1/0')
  assert.deepEqual(c.I2.v, { e: '#DIV/0!' })
  assert.equal(c.J2.f, 'B2>1')
  assert.equal(c.J2.v, true)

  // Delade strängar ger tillbaka samma text i båda cellerna.
  assert.equal(c.K2.v, 'Delad')
  assert.equal(c.L2.v, 'Delad')

  // En cell med bara stil har inget värde men behåller stilen.
  assert.equal('v' in c.G4, false)
  assert.equal('f' in c.G4, false)
  assert.deepEqual(stilFor(modell, 0, 'G4'), { fet: true })

  for (const cell of Object.values(c)) {
    if (cell.f) assert.ok(!cell.f.startsWith('='), `formeln "${cell.f}" har kvar '='`)
  }

  const andra = modell.blad[1].celler
  assert.equal(andra.A1.v, 'å ä ö')
  assert.equal(andra.A2.v, 7)
  assert.deepEqual(stilFor(modell, 1, 'A2'), { nummerformat: '0.00' })
  assert.equal(modell.blad[2].celler.A1.v, 'Tredje')
})

test('stilar, bredder, radhöjder, frysning och sammanfogning bevaras', () => {
  const modell = lasXlsx(skrivXlsx(exempelarbetsbok()))
  const blad = modell.blad[0]

  assert.deepEqual(stilFor(modell, 0, 'A1'), { fet: true })
  assert.deepEqual(stilFor(modell, 0, 'C2'), { nummerformat: '0.00' })
  assert.deepEqual(stilFor(modell, 0, 'K2'), { kursiv: true, understruken: true })
  assert.deepEqual(stilFor(modell, 0, 'A4'), {
    justering: 'center',
    nummerformat: 'datum',
  })
  assert.deepEqual(stilFor(modell, 0, 'B4'), { nummerformat: '0.00%' })
  assert.deepEqual(stilFor(modell, 0, 'C4'), { nummerformat: '#,##0.00' })
  assert.deepEqual(stilFor(modell, 0, 'E4'), {
    justering: 'vanster',
    nummerformat: '#,##0',
  })
  assert.deepEqual(stilFor(modell, 0, 'F4'), {
    kursiv: true,
    nummerformat: '0.000',
  })

  // Läsaren mappar det inbyggda id 9 till '0%', men justeringen ska med.
  // Att själva numFmtId 9 skrivs kontrolleras separat nedan.
  assert.deepEqual(stilFor(modell, 0, 'D4'), {
    justering: 'hoger',
    nummerformat: '0%',
  })

  // Pixlar till tecken och tillbaka, inklusive en dold kolumn (0 pixlar).
  assert.deepEqual(blad.kolumnbredder, { A: 145, B: 93, C: 68, D: 0 })

  // Radhöjd lagras i pixlar, skrivs i punkter (px * 0.75) och räknas
  // tillbaka vid import, så en export/import-runda bevarar höjden.
  assert.deepEqual(blad.radhojder, { 1: 30, 4: 24, 9: 40 })

  assert.deepEqual(blad.fruset, { rader: 1, kolumner: 1 })
  assert.deepEqual(blad.sammanfogade, [{ fran: 'A6', till: 'B7' }])
})

test('filens XML-delar följer OOXML-kraven', () => {
  const poster = lasZip(skrivXlsx(exempelarbetsbok()))

  for (const del of [
    '[Content_Types].xml',
    '_rels/.rels',
    'docProps/core.xml',
    'docProps/app.xml',
    'xl/workbook.xml',
    'xl/_rels/workbook.xml.rels',
    'xl/styles.xml',
    'xl/sharedStrings.xml',
    'xl/worksheets/sheet1.xml',
    'xl/worksheets/sheet2.xml',
    'xl/worksheets/sheet3.xml',
  ]) {
    assert.ok(poster.has(del), `zip-posten ${del} saknas`)
  }

  const workbook = poster.get('xl/workbook.xml').toString('utf8')
  assert.match(workbook, /<workbookPr date1904="1"\/>/)
  assert.match(workbook, /<sheet name="Försäljning &amp; ränta" sheetId="1" r:id="rId1"\/>/)
  assert.match(workbook, /<definedName name="Omrade">/)

  const blad1 = poster.get('xl/worksheets/sheet1.xml').toString('utf8')
  assert.doesNotMatch(blad1, /<f>=/)
  assert.match(blad1, /<f>B2\*C2<\/f>/)
  assert.match(blad1, /<v>525<\/v>/)
  assert.match(blad1, /<pane xSplit="1" ySplit="1" topLeftCell="B2"/)
  assert.match(blad1, /<mergeCells count="1"><mergeCell ref="A6:B7"\/><\/mergeCells>/)
  assert.match(blad1, /<col min="4" max="4" width="0" hidden="1" customWidth="1"\/>/)

  // Inbyggda nummerformat: 0.00% = 10 och 0% = 9; egna koder får id >= 164.
  const stilar = poster.get('xl/styles.xml').toString('utf8')
  assert.match(stilar, /numFmtId="10"/)
  assert.match(stilar, /numFmtId="9"/)
  assert.match(stilar, /numFmt numFmtId="164" formatCode="0\.000"/)
  assert.match(stilar, /<cellXfs count="10">/)

  // Delade strängar: åtta strängceller, varav "Delad" förekommer två gånger.
  const delade = poster.get('xl/sharedStrings.xml').toString('utf8')
  assert.match(delade, /count="8" uniqueCount="7"/)
  assert.match(delade, /Åäö &amp; &quot;citat&quot; &lt;x&gt;/)
})

test('avvisar ogiltiga arbetsböcker med svenska fel', () => {
  assert.throws(() => skrivXlsx(null), /arbetsboksobjekt/)
  assert.throws(() => skrivXlsx('inte en bok'), /arbetsboksobjekt/)
  assert.throws(() => skrivXlsx({ blad: [] }), /saknar blad/)
  assert.throws(
    () =>
      skrivXlsx({ blad: [{ namn: 'A', celler: { '1A': { v: 1 } } }] }),
    /Ogiltig cellreferens "1A"/,
  )
  assert.throws(
    () =>
      skrivXlsx({ blad: [{ namn: 'A', celler: { A1: { v: Number.POSITIVE_INFINITY } } }] }),
    /ogiltigt tal/,
  )
  assert.throws(
    () =>
      skrivXlsx({ blad: [{ namn: 'A', celler: { A1: { v: { e: 'INTE_ETT_FEL' } } } }] }),
    /giltigt Excel-fel/,
  )
  assert.throws(
    () =>
      skrivXlsx({
        blad: [{ namn: 'A', celler: { A1: { v: 1 } }, sammanfogade: [{ fran: 'A1', till: '1B' }] }],
      }),
    /Ogiltigt sammanfogningsområde/,
  )
  assert.throws(
    () => skrivXlsx({ blad: Array.from({ length: 501 }, (_, i) => ({ namn: `B${i}` })) }),
    /För många blad/,
  )
})

test('taket på 200 000 celler hålls', () => {
  const celler = Object.create(null)
  for (let rad = 1; rad <= 200_001; rad++) celler[`A${rad}`] = { v: rad }

  assert.throws(
    () => skrivXlsx({ blad: [{ namn: 'Stort', celler }] }),
    /för många celler/,
  )
})

test(
  'LibreOffice kan konvertera filen till CSV',
  { skip: harSoffice ? false : 'soffice saknas' },
  async () => {
    const katalog = await mkdtemp(join(tmpdir(), 'ting-skriv-'))
    const profil = join(katalog, 'lo-profil')
    const ut = join(katalog, 'ut')
    const fil = join(katalog, 'skrivtest.xlsx')

    try {
      await writeFile(fil, skrivXlsx(exempelarbetsbok()))
      await mkdir(ut, { recursive: true })

      const resultat = spawnSync(
        'soffice',
        [
          '--headless',
          `-env:UserInstallation=${pathToFileURL(profil).href}`,
          '--convert-to',
          'csv',
          '--outdir',
          ut,
          fil,
        ],
        { encoding: 'utf8', timeout: 120_000 },
      )

      assert.equal(
        resultat.status,
        0,
        `soffice misslyckades: ${resultat.stderr || resultat.stdout || 'okänt fel'}`,
      )

      const csv = await readFile(join(ut, 'skrivtest.csv'), 'utf8')
      assert.match(csv, /Produkt/)
      assert.match(csv, /Åäö/)
      assert.match(csv, /42 st/)
      // Formeln B2*C2 ska ge 525 (cachat värde eller omräknat av Calc).
      assert.match(csv, /525/)
    } finally {
      await rm(katalog, { recursive: true, force: true })
    }
  },
)

test('teckenfärg, storlek, fyllning, ram och radbrytning överlever', () => {
  const stil = {
    fet: true,
    genomstruken: true,
    storlek: 14,
    teckensnitt: 'Arial',
    farg: '#ff0000',
    bakgrund: '#fff2cc',
    ram: { topp: true, vanster: true },
    ramfarg: '#5f6368',
    radbrytning: true,
    justering: 'center',
  }
  const bok = {
    titel: 'Stilar',
    datum1904: false,
    blad: [{
      namn: 'Blad1',
      celler: { A1: { v: 'text', stil: 's1' } },
      rader: 10,
      kolumner: 5,
      kolumnbredder: {},
      radhojder: {},
      fruset: { rader: 0, kolumner: 0 },
      sammanfogade: [],
    }],
    format: { s1: stil },
    namngivna: {},
  }
  const igen = lasXlsx(skrivXlsx(bok))
  assert.deepEqual(igen.format[igen.blad[0].celler.A1.stil], stil)
})

test('radhöjd och procentformat överlever export och import', () => {
  const bok = {
    titel: 'Höjd',
    datum1904: false,
    blad: [{
      namn: 'Blad1',
      celler: { A1: { v: 0.25, stil: 's1' } },
      rader: 10,
      kolumner: 5,
      kolumnbredder: {},
      radhojder: { 1: 24 },
      fruset: { rader: 0, kolumner: 0 },
      sammanfogade: [],
    }],
    format: { s1: { nummerformat: '0%' } },
    namngivna: {},
  }
  const igen = lasXlsx(skrivXlsx(bok))
  assert.equal(igen.blad[0].radhojder['1'], 24)
  assert.equal(igen.format[igen.blad[0].celler.A1.stil].nummerformat, '0%')
})
