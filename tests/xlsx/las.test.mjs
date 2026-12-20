import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  lasXlsx,
  kanoniskFormel,
  justeraFormel,
  tolkaReferens,
  kolumnTillNummer,
  nummerTillKolumn,
} from '../../server/xlsx/las.mjs'

const fixture = (namn) =>
  fileURLToPath(new URL(`../fixtures/xlsx/${namn}`, import.meta.url))

function las(namn) {
  return lasXlsx(readFileSync(fixture(namn)))
}

test('grundfil: titel, blad, värden, stilar och layout', () => {
  const modell = las('grund.xlsx')
  assert.equal(modell.titel, 'Grundläggande test')
  assert.equal(modell.datum1904, false)
  assert.deepEqual(
    modell.blad.map((blad) => blad.namn),
    ['Blad1', 'Svenska blad', 'Data & siffror'],
  )
  assert.deepEqual(modell.namngivna, { MittOmrade: 'Blad1!$A$1:$B$4' })

  const blad = modell.blad[0]
  assert.equal(blad.celler.A1.v, 'Hej')
  assert.equal(blad.celler.A2.v, 42)
  assert.equal(blad.celler.A3.v, 3.14)
  assert.equal(blad.celler.A4.v, true)
  assert.equal(blad.celler.A5.v, false)
  assert.equal(blad.celler.B1.f, 'A2+1')
  assert.equal(blad.celler.B2.f, 'SUM(A2:A3)')
  assert.equal('v' in blad.celler.B1, false)

  // Stilar: fet, procent, två decimaler och högerjustering.
  assert.deepEqual(modell.format[blad.celler.C1.stil], { fet: true })
  assert.deepEqual(modell.format[blad.celler.C2.stil], { nummerformat: '0.00%' })
  assert.deepEqual(modell.format[blad.celler.C3.stil], { nummerformat: '#,##0.00' })
  assert.deepEqual(modell.format[blad.celler.C4.stil], { justering: 'hoger' })

  assert.deepEqual(blad.kolumnbredder, { A: 145, B: 93, C: 68 })
  assert.deepEqual(blad.radhojder, { 1: 40 })
  assert.deepEqual(blad.fruset, { rader: 1, kolumner: 1 })
  assert.deepEqual(blad.sammanfogade, [{ fran: 'D1', till: 'E2' }])

  // Golv för tomma ark.
  assert.equal(blad.rader, 1000)
  assert.equal(blad.kolumner, 26)

  const svenska = modell.blad[1]
  assert.equal(svenska.celler.A1.v, 'å ä ö')
  assert.equal(svenska.celler.A2.v, 7)

  assert.equal(modell.blad[2].celler.B2.v, 99)
})

test('cachade formelvärden, typer och kanoniska formler', () => {
  const modell = las('formel_cache.xlsx')
  assert.equal(modell.titel, 'Cache & formler')
  const c = modell.blad[0].celler

  assert.deepEqual(c.B1, { v: 9, f: 'SUM(A1:A3)' })
  assert.deepEqual(c.C1, { v: 'Hej 2', f: '"Hej "&A1' })
  assert.deepEqual(c.F1, { f: 'A1*A1' })

  // Fel, booleaner och strängar.
  assert.deepEqual(c.B2, { v: { e: '#DIV/0!' }, f: '1/0' })
  assert.deepEqual(c.C2, { v: true, f: 'A1>1' })
  assert.deepEqual(c.B3, { v: false, f: 'A1<1' })
  assert.deepEqual(c.C3, { v: { e: '#N/A' }, f: 'NA()' })

  // Semikolon blir kommatecken utanför matriser, _xlfn. tas bort.
  assert.equal(c.F2.f, 'SUM(A1:A2,A1)')
  assert.equal(c.F3.f, 'CONCAT("a","b")')

  // Delade formler expanderas till varje cell.
  assert.equal(c.D1.f, 'A1+1')
  assert.equal(c.D2.f, 'A2+1')
  assert.equal(c.D3.f, 'A3+1')
  assert.equal(c.D2.v, 4)
})

test('inlineStr och stilar med sammansatta och återanvända objekt', () => {
  const modell = las('formel_cache.xlsx')
  const c = modell.blad[0].celler

  assert.equal(c.E1.v, 'Inne')
  assert.equal(c.E2.v, 'Rik inline')

  // Tre unika stilar: fet + tal, höger, kursiv + understruken + eget format.
  assert.deepEqual(Object.keys(modell.format).sort(), ['s1', 's2', 's3'])
  assert.deepEqual(modell.format[c.A4.stil], {
    fet: true,
    nummerformat: '#,##0.00',
  })
  // A5 har samma xf som A4 och ska återanvända samma stilnyckel.
  assert.equal(c.A5.stil, c.A4.stil)
  assert.deepEqual(modell.format[c.A6.stil], { justering: 'hoger' })
  assert.deepEqual(modell.format[c.A7.stil], {
    kursiv: true,
    understruken: true,
    nummerformat: '0.000',
  })
})

test('rik text i sharedStrings sammanfogas och fonetisk text ignoreras', () => {
  const modell = las('rik_text.xlsx')
  const c = modell.blad[0].celler
  assert.equal(c.A1.v, 'Vanlig')
  assert.equal(c.A2.v, 'Fet text')
  assert.equal(c.A3.v, '  mellanrum  ')
  assert.equal(c.A4.v, 'Kanji')
  assert.equal(c.B1.v, 'Inline rik')
})

test('delade formler justerar relativa referenser men inte absoluta', () => {
  const modell = las('delad_formel.xlsx')
  const c = modell.blad[0].celler

  assert.equal(c.B2.f, 'A2*2+$A$1')
  assert.equal(c.B3.f, 'A3*2+$A$1')
  assert.equal(c.B4.f, 'A4*2+$A$1')

  // Funktionsnamnet LOG10 ska inte tolkas som en cellreferens.
  assert.equal(c.C2.f, 'SUM(A2:A4)+LOG10(A2)')
  assert.equal(c.C3.f, 'SUM(A3:A5)+LOG10(A3)')

  // Citatteckenade bladnamn lämnas orörda, referensen efter ! justeras.
  assert.equal(c.D2.f, "'Blad 1'!A2+$B$1")
  assert.equal(c.D3.f, "'Blad 1'!A3+$B$1")
  assert.equal(c.D4.f, "'Blad 1'!A4+$B$1")

  // Den gemensamma formeln är redan kanonisk.
  assert.equal(c.E2.f, 'SUM(A2:A3,A1)')
  assert.equal(c.E3.f, 'SUM(A3:A4,A2)')
})

test('1904-datum lämnas som serietal', () => {
  const modell = las('1904.xlsx')
  assert.equal(modell.datum1904, true)
  assert.equal(typeof modell.blad[0].celler.A1.v, 'number')
  assert.equal(modell.blad[0].celler.A1.v, 43830)
  assert.equal(modell.blad[0].celler.B1.v, 45000)
  assert.deepEqual(modell.format[modell.blad[0].celler.A1.stil], {
    nummerformat: 'datum',
  })
})

test('flera blad, frysta rutor, bredder och sammanfogningar', () => {
  const modell = las('två_blad.xlsx')
  assert.deepEqual(
    modell.blad.map((blad) => blad.namn),
    ['Första bladet', 'Andra bladet'],
  )
  assert.deepEqual(modell.namngivna, {
    Omrade: 'Första bladet!$A$1:$B$2',
  })

  const forsta = modell.blad[0]
  assert.deepEqual(forsta.fruset, { rader: 2, kolumner: 1 })
  assert.deepEqual(forsta.kolumnbredder, { A: 145, B: 75, C: 75, D: 0 })
  assert.deepEqual(forsta.radhojder, { 1: 32 })
  assert.deepEqual(forsta.sammanfogade, [
    { fran: 'A5', till: 'B6' },
    { fran: 'C1', till: 'C1' },
  ])
  assert.equal(forsta.celler.A1.v, 1)
  assert.equal(modell.blad[1].celler.A1.v, 'Andra bladet')
})

test('referenshjälpare och formelkanonisering', () => {
  assert.deepEqual(tolkaReferens('$B$12'), { kol: 2, rad: 12 })
  assert.equal(tolkaReferens('12B'), null)
  assert.equal(kolumnTillNummer('AA'), 27)
  assert.equal(nummerTillKolumn(27), 'AA')
  assert.equal(nummerTillKolumn(16384), 'XFD')

  assert.equal(kanoniskFormel('=SUM(A1;A2)'), 'SUM(A1,A2)')
  assert.equal(kanoniskFormel('{1,2;3,4}'), '{1,2;3,4}')
  assert.equal(kanoniskFormel('_xlfn._xlws.FILTER(A1:A2;A1>0)'), 'FILTER(A1:A2,A1>0)')
  assert.equal(
    kanoniskFormel('"a_xlfn.b"+_xlfn.CONCAT("x";"y")'),
    '"a_xlfn.b"+CONCAT("x","y")',
  )

  assert.equal(
    justeraFormel('A1+$A$1+"A1"+LOG10(A1)', 1, 1),
    'B2+$A$1+"A1"+LOG10(B2)',
  )
  assert.equal(justeraFormel('A1:B2', 1, 0), 'A2:B3')
  assert.equal(justeraFormel('Table1[A1]+A1', 1, 0), 'Table1[A1]+A2')
})

test('avvisar indata som inte är en Buffer eller ett zip-arkiv', () => {
  assert.throws(() => lasXlsx('inte en buffer'), TypeError)
  assert.throws(() => lasXlsx(Buffer.from('inte en zip-fil alls')), /zip/i)
})

// --- Varv claude-2 ---------------------------------------------------

test('importen stannar vid celltaket i stället för att bygga en jättelik arbetsbok', async () => {
  const { skrivXlsx } = await import('../../server/xlsx/skriv.mjs')
  const celler = {}
  for (let rad = 1; rad <= 300; rad += 1) celler[`A${rad}`] = { v: rad }
  const fil = skrivXlsx({
    titel: 'Tak',
    blad: [{ namn: 'B', celler, rader: 300, kolumner: 2, kolumnbredder: {}, radhojder: {}, fruset: { rader: 0, kolumner: 0 }, sammanfogade: [] }],
    format: {},
    namngivna: {},
  })
  assert.equal(Object.keys(lasXlsx(fil, { maxCeller: 300 }).blad[0].celler).length, 300)
  assert.throws(() => lasXlsx(fil, { maxCeller: 299 }), (fel) => fel.status === 413 && /fler än 299 celler/.test(fel.message))
})

test('datavalidering som pekar på ett område hämtar värdena därifrån och stannar vid använda rader', async () => {
  const { skrivXlsx } = await import('../../server/xlsx/skriv.mjs')
  const { lasZip } = await import('../../server/xlsx/zip.mjs')
  const { skrivZip } = await import('../../server/ooxml/zip-skriv.mjs')
  const fil = skrivXlsx({
    titel: 'Lista',
    blad: [
      { namn: 'Data', celler: { A1: { v: 'x' }, A40: { v: 'sist' } }, rader: 40, kolumner: 3, kolumnbredder: {}, radhojder: {}, fruset: { rader: 0, kolumner: 0 }, sammanfogade: [] },
      { namn: 'Listor', celler: { A1: { v: 'Röd' }, A2: { v: 'Grön' }, A3: { v: 3 } }, rader: 5, kolumner: 2, kolumnbredder: {}, radhojder: {}, fruset: { rader: 0, kolumner: 0 }, sammanfogade: [] },
    ],
    format: {},
    namngivna: {},
  })
  const poster = lasZip(fil)
  const blad = poster.get('xl/worksheets/sheet1.xml').toString('utf8').replace(
    '</worksheet>',
    '<dataValidations count="1"><dataValidation type="list" sqref="B1:B1048576"><formula1>Listor!$A$1:$A$3</formula1></dataValidation></dataValidations></worksheet>',
  )
  poster.set('xl/worksheets/sheet1.xml', Buffer.from(blad))
  const bok = lasXlsx(skrivZip(poster))
  const celler = bok.blad[0].celler
  assert.deepEqual(celler.B1.validering, { typ: 'lista', varden: ['Röd', 'Grön', '3'] })
  assert.deepEqual(celler.B1000.validering.varden, ['Röd', 'Grön', '3'])
  assert.equal(celler.B1001, undefined, 'hela kolumnen i filen blir inte en miljon celler')
  assert.equal(Object.keys(celler).length, 1002)
})

test('formatkoder från Excel och LibreOffice görs om till dem ting visar rätt', async () => {
  const { normaliseraFormatkod } = await import('../../server/xlsx/las.mjs')
  const fall = {
    '#,##0.00\\ [$kr-41D]': '#,##0.00 kr',
    '#,##0.00 [$kr-41D]': '#,##0.00 kr',
    '#,##0.00\\ "kr"': '#,##0.00 kr',
    '#,##0\\ "kr";[Red]\\-#,##0\\ "kr"': '#,##0 "kr";[Red]\\-#,##0 "kr"',
    '[$-41D]yyyy\\-mm\\-dd': 'datum',
    'yyyy/mm/dd': 'datum',
    'yyyy-mm-dd': 'datum',
    '0.00\\ %': '0.00 %',
    '[$€-2] #,##0.00': '"€" #,##0.00',
    '0.00': '0.00',
    'General': 'General',
    'yyyy-mm-dd hh:mm': 'yyyy-mm-dd hh:mm',
    '[h]:mm:ss': '[h]:mm:ss',
    '[Red]0.00': '[Red]0.00',
  }
  for (const [kod, vantat] of Object.entries(fall)) assert.equal(normaliseraFormatkod(kod), vantat, kod)
})
