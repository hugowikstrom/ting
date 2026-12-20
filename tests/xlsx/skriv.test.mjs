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

// --- Varv claude-2 ---------------------------------------------------

function bokMedRegler() {
  return {
    titel: 'Regler',
    blad: [
      {
        namn: 'Data & mer',
        celler: {
          A1: { v: 'Status', validering: { typ: 'lista', varden: ['Ja', 'Nej', 'Kanske "sen"'] } },
          A2: { v: 'Ja', validering: { typ: 'lista', varden: ['Ja', 'Nej', 'Kanske "sen"'] } },
          A3: { validering: { typ: 'lista', varden: ['Ja', 'Nej', 'Kanske "sen"'] } },
          C5: { validering: { typ: 'lista', varden: ['Röd', 'Grön'] } },
          D1: { validering: { typ: 'lista', varden: ['a,b', 'c'] } },
          B1: { v: 5 },
          B2: { v: 50 },
          B3: { v: 500 },
        },
        rader: 50,
        kolumner: 10,
        kolumnbredder: { B: 140 },
        radhojder: {},
        fruset: { rader: 1, kolumner: 0 },
        sammanfogade: [],
        doldaRader: [3, 7],
        doldaKolumner: [2, 5],
        skyddat: true,
        utskriftsomrade: { start: { rad: 1, kol: 1 }, slut: { rad: 20, kol: 4 } },
        villkor: [
          { id: 'a', omrade: 'B1:B3', typ: 'storre', varde: 100, bakgrund: '#ffcccc', farg: '#990000' },
          { id: 'b', omrade: 'B1:B3', typ: 'mellan', varde: 1, varde2: 10, bakgrund: '#ccffcc' },
          { id: 'c', omrade: 'A1:A3', typ: 'lika', varde: 'Ja', farg: '#006600' },
          { id: 'd', omrade: 'A1:A3', typ: 'textInnehaller', varde: 'Ne"j', bakgrund: '#eeeeee' },
          { id: 'e', omrade: 'C1:C9', typ: 'tom', bakgrund: '#ffffcc' },
          { id: 'f', omrade: 'C1:C9', typ: 'inteTom', bakgrund: '#ccccff' },
          { id: 'g', omrade: 'B1:B3', typ: 'fargskala', fargMin: '#ff0000', fargMax: '#00a933' },
          { id: 'h', omrade: 'B1:B3', typ: 'storreLika', varde: 5, bakgrund: '#ffcccc', farg: '#990000' },
          { id: 'i', omrade: 'B1:B3', typ: 'mindreLika', varde: 5.5, bakgrund: '#010203' },
          { id: 'j', omrade: 'B1:B3', typ: 'inteLika', varde: 50, farg: '#040506' },
        ],
      },
      { namn: 'Tomt', celler: {}, rader: 10, kolumner: 5, kolumnbredder: {}, radhojder: {}, fruset: { rader: 0, kolumner: 0 }, sammanfogade: [] },
    ],
    format: {},
    namngivna: { Tal: "'Data & mer'!$B$1:$B$3" },
  }
}

test('villkor, datavalidering, dolda rader och kolumner, skydd och utskriftsområde överlever export och import', () => {
  const fore = bokMedRegler()
  const efter = lasXlsx(skrivXlsx(fore))
  const blad = efter.blad[0]

  assert.deepEqual(
    blad.villkor.map(({ id, ...regel }) => regel),
    fore.blad[0].villkor.map(({ id, ...regel }) => regel),
  )
  assert.deepEqual(blad.doldaRader, [3, 7])
  assert.deepEqual(blad.doldaKolumner, [2, 5])
  assert.equal(blad.doldaBredder.B, 140, 'en dold kolumn behåller sin bredd')
  assert.equal(blad.skyddat, true)
  assert.equal(efter.blad[1].skyddat, false)
  assert.deepEqual(blad.utskriftsomrade, { start: { rad: 1, kol: 1 }, slut: { rad: 20, kol: 4 } })
  assert.deepEqual(efter.namngivna, { Tal: "'Data & mer'!$B$1:$B$3" }, 'inbyggda namn blir inte namngivna områden')

  const lista = { typ: 'lista', varden: ['Ja', 'Nej', 'Kanske "sen"'] }
  assert.deepEqual(blad.celler.A1.validering, lista)
  assert.deepEqual(blad.celler.A2.validering, lista)
  assert.deepEqual(blad.celler.A3.validering, lista, 'en tom cell behåller sin lista')
  assert.deepEqual(blad.celler.C5.validering, { typ: 'lista', varden: ['Röd', 'Grön'] })
  assert.equal(blad.celler.D1, undefined, 'en lista med kommatecken går inte att skriva i filen')
  assert.equal(blad.valideringar, undefined)
})

test('exporten slår ihop celler med samma lista och följer filformatets ordning', () => {
  const poster = lasZip(skrivXlsx(bokMedRegler()))
  const blad = poster.get('xl/worksheets/sheet1.xml').toString('utf8')
  assert.match(blad, /<dataValidation type="list"[^>]* sqref="A1:A3">/)
  assert.match(blad, /<row r="3" hidden="1">/)
  assert.match(blad, /<row r="7" hidden="1"\/>/)
  assert.match(blad, /<col min="2" max="2" width="[0-9.]+" hidden="1" customWidth="1"\/>/)
  assert.match(blad, /<col min="5" max="5" width="9.14" hidden="1"\/>/)
  const ordning = ['<sheetData>', '<sheetProtection', '<conditionalFormatting', '<dataValidations', '</worksheet>']
    .map((del) => blad.indexOf(del))
  assert.deepEqual([...ordning].sort((a, b) => a - b), ordning)
  assert.ok(ordning.every((i) => i >= 0))
  const stilar = poster.get('xl/styles.xml').toString('utf8')
  assert.match(stilar, /<dxfs count="8">/, 'lika format delas mellan regler')
  const bok = poster.get('xl/workbook.xml').toString('utf8')
  assert.match(bok, /<definedName name="_xlnm.Print_Area" localSheetId="0">&apos;Data &amp; mer&apos;!\$A\$1:\$D\$20<\/definedName>/)
})

test('en bok utan regler ger samma fil som förut: inga tomma element', () => {
  const blad = lasZip(skrivXlsx(exempelarbetsbok())).get('xl/worksheets/sheet1.xml').toString('utf8')
  assert.doesNotMatch(blad, /conditionalFormatting|dataValidations|sheetProtection/)
  assert.match(lasZip(skrivXlsx(exempelarbetsbok())).get('xl/styles.xml').toString('utf8'), /<dxfs count="0"\/>/)
})

test('talformat med enhet skrivs så att andra kalkylprogram förstår dem och läses tillbaka lika', () => {
  const bok = {
    titel: 'Format',
    blad: [{
      namn: 'B',
      celler: {
        A1: { v: 1234.5, stil: 'kr' }, A2: { v: 12, stil: 'st' }, A3: { v: 0.25, stil: 'pr' },
        A4: { v: 46376, stil: 'da' }, A5: { v: 5, stil: 'citerad' }, A6: { v: 7, stil: 'euro' },
      },
      rader: 10, kolumner: 3, kolumnbredder: {}, radhojder: {}, fruset: { rader: 0, kolumner: 0 }, sammanfogade: [],
    }],
    format: {
      kr: { nummerformat: '#,##0.00 kr' }, st: { nummerformat: '0 st' }, pr: { nummerformat: '0.0%' },
      da: { nummerformat: 'yyyy-mm-dd' }, citerad: { nummerformat: '0.0" m/s"' }, euro: { nummerformat: '#,##0 €' },
    },
    namngivna: {},
  }
  const fil = skrivXlsx(bok)
  const stilar = lasZip(fil).get('xl/styles.xml').toString('utf8')
  // Bokstäver utan citattecken är ogiltiga i en formatkod; LibreOffice
  // släpper då hela formatet och Excel vill reparera filen.
  assert.match(stilar, /formatCode="#,##0.00&quot; kr&quot;"/)
  assert.match(stilar, /formatCode="0&quot; st&quot;"/)
  assert.match(stilar, /formatCode="#,##0&quot; €&quot;"/)
  assert.match(stilar, /formatCode="0.0&quot; m\/s&quot;"/)
  assert.match(stilar, /formatCode="yyyy-mm-dd"/)

  const tillbaka = lasXlsx(fil)
  const format = (ref) => tillbaka.format[tillbaka.blad[0].celler[ref].stil].nummerformat
  assert.equal(format('A1'), '#,##0.00 kr')
  assert.equal(format('A2'), '0 st')
  assert.equal(format('A3'), '0.0%')
  assert.equal(format('A4'), 'datum')
  assert.equal(format('A5'), '0.0" m/s"')
  assert.equal(format('A6'), '#,##0 €')
})

test('egna regler, verifiering och diagram över två blad överlever xlsx', () => {
  const bok = exempelarbetsbok()
  const b = bok.blad[0]
  b.villkor = [{ typ: 'formel', varde: 'B2>3', omrade: 'B2:B5', bakgrund: '#abcdef' }]
  b.celler.A2.validering = { typ: 'formel', formel: 'B2>1' }
  b.celler.B2.validering = { typ: 'intervall', min: -2, max: 40 }
  b.diagram = [{ typ: 'linje', titel: 'Å & ä', omrade: { start: { rad: 1, kol: 1 }, slut: { rad: 5, kol: 2 } }, serier: [{ kol: 2, namn: 'Pris' }] }]
  const ny = lasXlsx(skrivXlsx(bok))
  assert.equal(ny.blad.length, bok.blad.length)
  const blad = ny.blad[0]
  assert.deepEqual(blad.diagram?.[0], { id: 'd1', ...b.diagram[0] })
  assert.deepEqual(blad.villkor[0], { id: 'v1', ...b.villkor[0] })
  for (const ref of ['A2','B2']) assert.deepEqual(blad.celler[ref].validering, b.celler[ref].validering)
})
