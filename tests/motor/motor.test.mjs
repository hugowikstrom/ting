import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  justeraVidBorttagning,
  justeraVidInfogning,
  kanonisera,
  flyttaFormel,
  translatera,
} from '../../web/ark/motor/oversatt.js'
import { datumTillSerietal, serieTillIso } from '../../web/ark/motor/varde.js'
import { formateraVarde } from '../../web/ark/motor/formatering.js'
import { skapaBok } from '../../web/ark/motor/bok.js'
import { referensText, tolkaReferens } from '../../web/ark/motor/referens.js'

function bok(celler, extra = {}) {
  return skapaBok(
    [{ namn: 'Blad1', celler, rader: 100, kolumner: 10 }],
    extra,
  )
}

function varde(celler, ref, extra) {
  return bok(celler, extra).varde('Blad1', ref)
}

test('referenser översätts fram och tillbaka', () => {
  assert.deepEqual(tolkaReferens('$B$12'), {
    kol: 2,
    rad: 12,
    absKol: true,
    absRad: true,
  })
  assert.equal(referensText({ kol: 27, rad: 3, absKol: false, absRad: false }), 'AA3')
  assert.equal(tolkaReferens('A0'), null)
  assert.equal(tolkaReferens('XFE1'), null)
})

test('kanoniska formler: engelska namn, komma och punkt', () => {
  assert.equal(kanonisera('=sum(1,2)'), 'SUM(1,2)')
  assert.equal(kanonisera('=SUMMA(1;2)', { sprak: 'sv' }), 'SUM(1,2)')
  assert.equal(kanonisera('=1,5+2', { sprak: 'sv' }), '1.5+2')
  assert.equal(kanonisera('=(1+2)*3'), '(1+2)*3')
  assert.equal(kanonisera('=1+2*3'), '1+2*3')
  assert.equal(kanonisera('=SUM(A1:B2)'), 'SUM(A1:B2)')
  assert.equal(kanonisera("='Blad namn'!A1"), "'Blad namn'!A1")
  assert.equal(kanonisera('=A:A'), 'A:A')
  assert.equal(kanonisera('=SUM($A$1:$B2)'), 'SUM($A$1:$B2)')
  assert.equal(kanonisera('=SUM($B:$C)'), 'SUM($B:$C)')
})

test('referensflytt respekterar absoluta referenser', () => {
  assert.equal(flyttaFormel('=A1+$B$2', 1, 0), 'A2+$B$2')
  assert.equal(flyttaFormel('=SUM(A1:B2)', 1, 1), 'SUM(B2:C3)')
  assert.equal(
    translatera(
      '=A1+Blad2!B2',
      { blad: 'Blad1', rad: 1, kol: 1 },
      { blad: 'Blad1', rad: 2, kol: 1 },
    ),
    'A2+Blad2!B2',
  )
  assert.equal(
    translatera(
      '=Blad1!A1',
      { blad: 'Blad1', rad: 1, kol: 1 },
      { blad: 'Blad1', rad: 2, kol: 1 },
    ),
    'Blad1!A2',
  )
})

test('aritmetik, operatorprioritet och felvärden', () => {
  assert.equal(varde({ A1: { f: '=1+2*3' } }, 'A1'), 7)
  assert.equal(varde({ A1: { f: '=(1+2)*3' } }, 'A1'), 9)
  // Excel och LibreOffice räknar potenser från vänster: (2^3)^2. LibreOffice
  // gav 64 för samma cell i jämförelsen i varv claude-2.
  assert.equal(varde({ A1: { f: '=2^3^2' } }, 'A1'), 64)
  assert.equal(varde({ A1: { f: '=2^(3^2)' } }, 'A1'), 512)
  assert.equal(kanonisera('=2^3^2'), '2^3^2')
  assert.equal(kanonisera('=2^(3^2)'), '2^(3^2)')
  assert.equal(varde({ A1: { f: '=-2^2' } }, 'A1'), 4)
  assert.equal(varde({ A1: { f: '=1/0' } }, 'A1').e, '#DIV/0!')
  assert.equal(varde({ A1: { f: '="a"&"b"' } }, 'A1'), 'ab')
  assert.equal(varde({ A1: { f: '=2>1' } }, 'A1'), true)
  assert.equal(varde({ A1: { f: '=10%' } }, 'A1'), 0.1)
})

test('absoluta referenser slås upp som vanliga celler', () => {
  const b = bok({
    A1: { v: 10 },
    B1: { v: 2 },
    C1: { f: '=A1/$B$1' },
    C2: { f: '=SUM($A$1:A1)' },
  })
  assert.equal(b.varde('Blad1', 'C1'), 5)
  assert.equal(b.varde('Blad1', 'C2'), 10)
})

test('SUM, medel och statistik över områden', () => {
  const celler = {
    A1: { v: 1 },
    A2: { v: 2 },
    A3: { v: 'text' },
    A4: { v: true },
    A5: { f: '=SUM(A1:A4)' },
    A6: { f: '=AVERAGE(A1:A2)' },
    A7: { f: '=COUNT(A1:A4)' },
    A8: { f: '=COUNTA(A1:A4)' },
    A9: { f: '=MIN(A1:A2)' },
    A10: { f: '=MAX(A1:A2)' },
  }
  const b = bok(celler)
  assert.equal(b.varde('Blad1', 'A5'), 3)
  assert.equal(b.varde('Blad1', 'A6'), 1.5)
  assert.equal(b.varde('Blad1', 'A7'), 2)
  assert.equal(b.varde('Blad1', 'A8'), 4)
  assert.equal(b.varde('Blad1', 'A9'), 1)
  assert.equal(b.varde('Blad1', 'A10'), 2)
})

test('ROUNDUP och ROUNDDOWN går bort från noll', () => {
  const celler = {
    A1: { f: '=ROUNDUP(-2.1,0)' },
    A2: { f: '=ROUNDDOWN(-2.9,0)' },
    A3: { f: '=ROUNDUP(2.1,0)' },
    A4: { f: '=ROUNDDOWN(2.9,0)' },
  }
  const b = bok(celler)
  assert.equal(b.varde('Blad1', 'A1'), -3)
  assert.equal(b.varde('Blad1', 'A2'), -2)
  assert.equal(b.varde('Blad1', 'A3'), 3)
  assert.equal(b.varde('Blad1', 'A4'), 2)
})

test('COUNTIF med tom cellreferens jämför mot noll', () => {
  const b = bok({
    A1: { v: 0 },
    A2: { v: '' },
    A3: { v: 'x' },
    B1: { f: '=COUNTIF(A1:A3,C1)' },
    B2: { f: '=COUNTIF(A1:A3,"")' },
  })
  // Som Excel: kriteriet 0 räknar både nollan och den tomma cellen,
  // medan "" bara räknar den tomma strängen.
  assert.equal(b.varde('Blad1', 'B1'), 2)
  assert.equal(b.varde('Blad1', 'B2'), 1)
})

test('IF och IFERROR är lata', () => {
  const celler = {
    A1: { f: '=IF(B1>0,"ja","nej")' },
    B1: { v: 1 },
    A2: { f: '=IF(FALSKT,1/0,"ok")' },
    A3: { f: '=IFERROR(1/0,"räddad")' },
    A4: { f: '=IFERROR(5,"räddad")' },
  }
  const b = bok(celler)
  assert.equal(b.varde('Blad1', 'A1'), 'ja')
  assert.equal(b.varde('Blad1', 'A2'), 'ok')
  assert.equal(b.varde('Blad1', 'A3'), 'räddad')
  assert.equal(b.varde('Blad1', 'A4'), 5)
})

test('textfunktionerna från korpusen', () => {
  const celler = {
    A1: { v: 'Hemsö Gård' },
    B1: { f: '=LEN(A1)' },
    B2: { f: '=MID(A1,1,5)' },
    B3: { f: '=SEARCH("gård",A1)' },
    B4: { f: '=LEFT(A1,3)' },
    B5: { f: '=RIGHT(A1,4)' },
    B6: { f: '=UPPER(A1)' },
    B7: { f: '=HYPERLINK("https://example.org","öppna")' },
    B8: { f: '=CONCAT("a",1,TRUE)' },
    B9: { f: '=TRIM("  a   b  ")' },
  }
  const b = bok(celler)
  assert.equal(b.varde('Blad1', 'B1'), 10)
  assert.equal(b.varde('Blad1', 'B2'), 'Hemsö')
  assert.equal(b.varde('Blad1', 'B3'), 7)
  assert.equal(b.varde('Blad1', 'B4'), 'Hem')
  assert.equal(b.varde('Blad1', 'B5'), 'Gård')
  assert.equal(b.varde('Blad1', 'B6'), 'HEMSÖ GÅRD')
  assert.equal(b.varde('Blad1', 'B7'), 'öppna')
  assert.equal(b.varde('Blad1', 'B8'), 'a1SANT')
  assert.equal(b.varde('Blad1', 'B9'), 'a b')
})

test('datum och klocka', () => {
  const klocka = new Date(Date.UTC(2026, 10, 4, 12, 0, 0))
  const celler = {
    A1: { f: '=TODAY()-DATE(2026,11,4)' },
    A2: { f: '=YEAR(DATE(2026,11,4))' },
    A3: { f: '=MONTH(DATE(2026,11,4))' },
    A4: { f: '=DAY(DATE(2026,11,4))' },
    A5: { f: '=NOW()>TODAY()' },
  }
  const b = bok(celler, { klocka })
  assert.equal(b.varde('Blad1', 'A1'), 0)
  assert.equal(b.varde('Blad1', 'A2'), 2026)
  assert.equal(b.varde('Blad1', 'A3'), 11)
  assert.equal(b.varde('Blad1', 'A4'), 4)
  assert.equal(b.varde('Blad1', 'A5'), true)
})

test('referenser mellan blad och hela kolumner', () => {
  const b = skapaBok(
    [
      { namn: 'Blad1', celler: { A1: { v: 2 }, A2: { v: 3 }, B1: { f: '=SUM(A:A)' } }, rader: 100, kolumner: 5 },
      { namn: 'Blad2', celler: { A1: { v: 10 }, B1: { f: '=Blad1!A1*2' } }, rader: 100, kolumner: 5 },
    ],
  )
  assert.equal(b.varde('Blad1', 'B1'), 5)
  assert.equal(b.varde('Blad2', 'B1'), 4)
})

test('hela kolumnreferenser flyttas vid infogning och borttagning', () => {
  const justera = (formel, fn) => fn(formel, {
    axel: 'kol',
    vid: 2,
    fran: 2,
    antal: 1,
    malBlad: 'Blad1',
    egetBlad: 'Blad1',
  })
  assert.equal(
    justera('=SUM($B:$C)', justeraVidInfogning),
    '=SUM($C:$D)',
  )
  assert.equal(
    justera('=SUM(B:C)', justeraVidInfogning),
    '=SUM(C:D)',
  )
  assert.equal(
    justera('=SUM(A:C)', justeraVidBorttagning),
    '=SUM(A:B)',
  )
})

test('INDEX och CHOOSE ger felvärden i stället för att krascha', () => {
  assert.equal(varde({ A1: { f: '=INDEX(A1:B2,MATCH("z",C1:C2,0),2)' } }, 'A1').e, '#N/A')
  assert.equal(varde({ A1: { f: '=CHOOSE("x",1,2)' } }, 'A1').e, '#VALUE!')
  assert.equal(varde({ A1: { f: '=CHOOSE(0,1,2)' } }, 'A1').e, '#VALUE!')
})

test('ROWS och COLUMNS för hela kolumner', () => {
  assert.equal(varde({ A1: { f: '=ROWS(A:A)' } }, 'A1'), 1_048_576)
  assert.equal(varde({ A1: { f: '=COLUMNS(A:A)' } }, 'A1'), 1)
  assert.equal(varde({ A1: { f: '=COLUMNS(A:C)' } }, 'A1'), 3)
})

test('SUMPRODUCT kräver lika stora intervall', () => {
  const b = bok({
    A1: { v: 1 }, A2: { v: 2 },
    B1: { v: 3 }, B2: { v: 4 }, B3: { v: 5 },
    C1: { f: '=SUMPRODUCT(A1:A2,B1:B2)' },
    C2: { f: '=SUMPRODUCT(A1:A2,B1:B3)' },
  })
  assert.equal(b.varde('Blad1', 'C1'), 11)
  assert.equal(b.varde('Blad1', 'C2').e, '#VALUE!')
})

test('datumserier kring Excels falska skottdag', () => {
  assert.equal(serieTillIso(1), '1900-01-01')
  assert.equal(serieTillIso(59), '1900-02-28')
  assert.equal(serieTillIso(61), '1900-03-01')
  assert.equal(datumTillSerietal(new Date(Date.UTC(1900, 0, 1))), 1)
  assert.equal(datumTillSerietal(new Date(Date.UTC(1900, 2, 1))), 61)
})

test('varaktigheter och datumformat med literaler', () => {
  assert.match(formateraVarde(1.5, '[h]:mm'), /^36:00$/)
  assert.match(formateraVarde(0.5, '[m]'), /^720$/)
  assert.equal(formateraVarde(5, '0 "dagar"').replace(/\u00a0/g, ' '), '5 dagar')
  const serie = datumTillSerietal(new Date(Date.UTC(2026, 10, 4)))
  assert.equal(formateraVarde(serie, '[$-sv-SE]yyyy-mm-dd'), '2026-11-04')
  assert.equal(formateraVarde(serie, 'dd/mm/yyyy'), '04/11/2026')
})

test('procentformat visar 0,5 som 50 %', () => {
  assert.match(formateraVarde(0.5, '0%'), /^50\s%$/)
  assert.match(formateraVarde(0.125, '0.0%'), /^12,5\s%$/)
})

test('TODAY och NOW följer lokal tid', () => {
  const klocka = new Date(2026, 10, 4, 23, 30, 0)
  const dag = datumTillSerietal(new Date(Date.UTC(2026, 10, 4)), false)
  const b = skapaBok(
    [{ namn: 'Blad1', celler: { A1: { f: '=TODAY()' }, A2: { f: '=NOW()' } } }],
    { klocka },
  )
  assert.equal(b.varde('Blad1', 'A1'), dag)
  assert.ok(Math.abs(b.varde('Blad1', 'A2') - (dag + (23 * 3600 + 30 * 60) / 86_400)) < 1e-9)
})

test('DATEVALUE respekterar 1904-datumsystemet', () => {
  const dag = datumTillSerietal(new Date(Date.UTC(2026, 10, 4)), true)
  const b = skapaBok(
    [{ namn: 'Blad1', celler: { A1: { f: '=DATEVALUE("2026-11-04")' } } }],
    { datum1904: true },
  )
  assert.equal(b.varde('Blad1', 'A1'), dag)
})

test('cirkulära referenser ger fel och rapporteras', () => {
  const b = bok({
    A1: { f: '=B1+1' },
    B1: { f: '=A1+1' },
    C1: { f: '=A1+5' },
  })
  const resultat = b.omrakna()
  assert.equal(b.varde('Blad1', 'A1').e, '#REF!')
  assert.equal(resultat.cirklar.length, 2)
  assert.equal(resultat.andrade.find((c) => c.a1 === 'C1').v.e, '#REF!')
})

test('okänd funktion ger #NAME? och rapporteras', () => {
  const b = bok({ A1: { f: '=PÅHITTAD(1)' } })
  const resultat = b.omrakna()
  assert.equal(b.varde('Blad1', 'A1').e, '#NAME?')
  assert.deepEqual(resultat.okandaFunktioner, ['PÅHITTAD'])
})

test('precedenter expanderar områden till formelceller', () => {
  const b = bok({
    A1: { f: '=1' },
    A2: { f: '=2' },
    A3: { v: 3 },
    B1: { f: '=SUM(A1:A3)' },
    B2: { f: '=SUM(A1:A3)+B1' },
  })
  const p = b.precedenter('Blad1', 'B2')
  const nycklar = p.map((c) => c.a1).sort()
  assert.deepEqual(nycklar, ['A1', 'A2', 'B1'])
})

test('ROW, COLUMN, ROWS, COLUMNS, INDIRECT och OFFSET', () => {
  const b = bok({
    A1: { v: 10 },
    A2: { v: 20 },
    A3: { v: 30 },
    B1: { f: '=ROW()' },
    B2: { f: '=COLUMN()' },
    B3: { f: '=ROWS(A1:A3)' },
    B4: { f: '=COLUMNS(A1:C2)' },
    B5: { f: '=INDIRECT("A2")' },
    B6: { f: '=OFFSET(A1,1,0)' },
    B7: { f: '=SUM(OFFSET(A1,0,0,3,1))' },
    B8: { f: '=ROW(A9)' },
  })
  assert.equal(b.varde('Blad1', 'B1'), 1)
  assert.equal(b.varde('Blad1', 'B2'), 2)
  assert.equal(b.varde('Blad1', 'B3'), 3)
  assert.equal(b.varde('Blad1', 'B4'), 3)
  assert.equal(b.varde('Blad1', 'B5'), 20)
  assert.equal(b.varde('Blad1', 'B6'), 20)
  assert.equal(b.varde('Blad1', 'B7'), 60)
  assert.equal(b.varde('Blad1', 'B8'), 9)
})

test('omrakning rapporterar ändrade celler', () => {
  const b = bok({
    A1: { v: 2 },
    B1: { f: '=A1*10' },
  })
  let resultat = b.omrakna()
  assert.equal(resultat.andrade.find((c) => c.a1 === 'B1').v, 20)

  b.satt('Blad1', 'A1', { v: 3 })
  resultat = b.omrakna()
  assert.equal(resultat.andrade.find((c) => c.a1 === 'B1').v, 30)
})

test('TRUE() och FALSE() med parenteser tolkas som logiska värden', () => {
  assert.equal(varde({ A1: { f: '=AND(1=1,OR(FALSE(),TRUE()))' } }, 'A1'), true)
  assert.equal(varde({ A1: { f: '=IF(FALSE(),1,2)' } }, 'A1'), 2)
  assert.equal(kanonisera('=SANT()', { sprak: 'sv' }), 'TRUE')
})

test('en lång beroendekedja räknas utan att stacken tar slut', () => {
  // Varje cell beror på raden under: första cellen når botten först efter
  // 20 000 steg. Tidigare gav 3 000 steg #NAME? och 50 000 ett kast.
  const celler = {}
  const n = 20_000
  for (let i = 1; i < n; i += 1) celler[`A${i}`] = { f: `=A${i + 1}+1` }
  celler[`A${n}`] = { v: 1 }
  const b = skapaBok([{ namn: 'Blad1', celler, rader: n, kolumner: 3 }])
  const resultat = b.omrakna()
  assert.equal(b.varde('Blad1', 'A1'), n)
  assert.equal(resultat.cirklar.length, 0)
  assert.deepEqual(resultat.okandaFunktioner, [])
})

test('en kedja över två blad räknas även när sammanfattningen står först', () => {
  const data = {}
  const n = 5_000
  data.B1 = { v: 1 }
  for (let i = 2; i <= n; i += 1) data[`B${i}`] = { f: `=B${i - 1}+1` }
  // Sorterad baklänges: omräkningen börjar längst ned i kedjan.
  const baklanges = Object.fromEntries(Object.entries(data).reverse())
  const b = skapaBok([
    { namn: 'Summa', celler: { A1: { f: `=Data!B${n}` } }, rader: 10, kolumner: 3 },
    { namn: 'Data', celler: baklanges, rader: n, kolumner: 3 },
  ])
  b.omrakna()
  assert.equal(b.varde('Summa', 'A1'), n)
})

test('en cirkel som är längre än stackgränsen ger felvärde i stället för oändlig slinga', () => {
  const celler = {}
  const n = 2_000
  for (let i = 1; i < n; i += 1) celler[`A${i}`] = { f: `=A${i + 1}+1` }
  celler[`A${n}`] = { f: '=A1+1' }
  const b = skapaBok([{ namn: 'Blad1', celler, rader: n, kolumner: 3 }])
  const resultat = b.omrakna()
  assert.equal(b.varde('Blad1', 'A1').e, '#REF!')
  assert.ok(resultat.cirklar.length > 0)
})

test('ett område som resultat blir ett felvärde, inte ett objekt i cellen', () => {
  const celler = { A1: { v: 1 }, A2: { v: 2 }, B5: { f: '=A1:A2' }, B2: { f: '=A1:A1' }, C2: { f: '=A1:B2' } }
  assert.equal(varde(celler, 'B5').e, '#VALUE!')
  assert.equal(varde(celler, 'C2').e, '#VALUE!')
  assert.equal(varde(celler, 'B2'), 1)
  assert.equal(varde({ ...celler, C1: { f: '=SUM(A1:A2)' } }, 'C1'), 3)
})

test('ett område där ett värde väntas ger värdet på formelns rad eller i dess kolumn', () => {
  const bok = skapaBok([{
      namn: 'B',
      celler: {
        A1: { v: 10 }, A2: { v: 20 }, A3: { v: 30 },
        B2: { f: '=A1:A3*2' }, C3: { f: '=Kolumn+1' }, D2: { f: '=A1:A3' }, D3: { f: '=-A1:A3' },
        E9: { f: '=A1:A3*2' }, F2: { f: '=A1:B3' }, G2: { f: '=IF(A1:A3>15,"stor","liten")' },
        A5: { v: 1 }, B5: { v: 2 }, C5: { v: 3 }, B6: { f: '=A5:C5&"x"' }, H6: { f: '=A5:C5+1' },
        B7: { f: '=SUM(A1:A3)' },
      },
      rader: 20,
      kolumner: 10,
    }], { namngivna: { Kolumn: 'B!$A$1:$A$3' } })
  const v = (ref) => bok.varde('B', ref)
  assert.equal(v('B2'), 40)
  assert.equal(v('C3'), 31)
  assert.equal(v('D2'), 20)
  assert.equal(v('D3'), -30)
  assert.equal(v('G2'), 'stor')
  assert.equal(v('B6'), '2x')
  assert.equal(v('B7'), 60, 'funktioner får fortfarande hela området')
  assert.deepEqual(v('E9'), { e: '#VALUE!' }, 'utanför områdets rader finns inget att välja')
  assert.deepEqual(v('F2'), { e: '#VALUE!' }, 'ett område med flera rader och kolumner har inget enskilt värde')
  assert.deepEqual(v('H6'), { e: '#VALUE!' })
})
