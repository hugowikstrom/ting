import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skapaModell, tolkaTsv, tolkaVisatTal } from '../../web/ark/modell.js'

function tomBok() {
  return {
    id: 'test',
    typ: 'ark',
    titel: 'Test',
    version: 1,
    skapad: '2026-11-04T00:00:00.000Z',
    andrad: '2026-11-04T00:00:00.000Z',
    aktivaBlad: 'Blad1',
    datum1904: false,
    blad: [
      {
        namn: 'Blad1',
        celler: {},
        rader: 100,
        kolumner: 10,
        kolumnbredder: {},
        radhojder: {},
        fruset: { rader: 0, kolumner: 0 },
        sammanfogade: [],
      },
    ],
    format: {},
    namngivna: {},
  }
}

test('skriver tal, text och formler och räknar om', () => {
  const m = skapaModell(tomBok())
  m.skriv('A1', '10')
  m.skriv('A2', '2,5')
  m.skriv('A3', '=SUM(A1:A2)')
  assert.equal(m.hamtaCell('A1').v, 10)
  assert.equal(m.hamtaCell('A2').v, 2.5)
  assert.equal(m.hamtaCell('A3').f, '=SUM(A1:A2)')
  assert.equal(m.hamtaCell('A3').v, 12.5)

  m.skriv('A1', 'Hej')
  assert.equal(m.hamtaCell('A1').v, 'Hej')
  // SUM ignorerar text i ett område, precis som Excel.
  assert.equal(m.hamtaCell('A3').v, 2.5)
})

test('svenska formelalias och decimalkomma i svenskt läge', () => {
  const m = skapaModell(tomBok())
  m.skriv('A1', '5')
  m.skriv('A2', '10')
  m.sattSprak('sv')
  m.skriv('A3', '=SUMMA(A1;A2)*1,5')
  assert.equal(m.hamtaCell('A3').f, '=SUM(A1,A2)*1.5')
  assert.equal(m.hamtaCell('A3').v, 22.5)
})

test('urval, utvidgning och aktiv cell', () => {
  const m = skapaModell(tomBok())
  m.angeUrval('B2')
  m.utvidga(1, 1)
  const u = m.urval()
  assert.equal(u.enskild, false)
  assert.deepEqual(
    { rad: u.omrade.start.rad, kol: u.omrade.start.kol },
    { rad: 2, kol: 2 },
  )
  assert.deepEqual(
    { rad: u.omrade.slut.rad, kol: u.omrade.slut.kol },
    { rad: 3, kol: 3 },
  )
  assert.deepEqual({ rad: u.aktiv.rad, kol: u.aktiv.kol }, { rad: 2, kol: 2 })
})

test('ångra och gör om', () => {
  const m = skapaModell(tomBok())
  m.skriv('A1', '1')
  m.skriv('A2', '2')
  assert.equal(m.hamtaCell('A2').v, 2)

  assert.equal(m.angra(), true)
  assert.equal(m.hamtaCell('A2'), null)
  assert.equal(m.hamtaCell('A1').v, 1)

  assert.equal(m.gorOm(), true)
  assert.equal(m.hamtaCell('A2').v, 2)
})

test('klistrar in TSV och fyller med referensflytt', () => {
  const m = skapaModell(tomBok())
  m.klistraIn('A1', '1\t2\n3\t4')
  assert.equal(m.hamtaCell('B2').v, 4)

  m.angeUrval('A1')
  m.klistraIn('D1', '10')
  m.angeUrval('D1')
  m.fyll('D1', 'D3')
  assert.equal(m.hamtaCell('D2').v, 10)
  assert.equal(m.hamtaCell('D3').v, 10)

  m.skriv('E1', '=A1*2')
  m.angeUrval('E1')
  m.fyll('E1', 'E3')
  assert.equal(m.hamtaCell('E2').f, '=A2*2')
  assert.equal(m.hamtaCell('E2').v, 6)
  assert.equal(m.hamtaCell('E3').f, '=A3*2')
  assert.equal(m.hamtaCell('E3').v, 0)
})

test('stilregister slår samman egenskaper', () => {
  const m = skapaModell(tomBok())
  m.skriv('A1', 'x')
  m.angeUrval('A1')
  m.sattStil('A1', { fet: true }, { omrade: true })
  m.sattStil('A1', { kursiv: true }, { omrade: true })
  const cell = m.hamtaCell('A1')
  assert.ok(cell.stil)
  assert.deepEqual(m.data.format[cell.stil], { fet: true, kursiv: true })

  m.sattStil('A1', { fet: null }, { omrade: true })
  const efter = m.hamtaCell('A1')
  assert.deepEqual(m.data.format[efter.stil], { kursiv: true })
})

test('kolumnbredd lagras på kolumnbokstaven', () => {
  const m = skapaModell(tomBok())
  m.sattKolumBredd(2, 150)
  assert.equal(m.aktuelltBlad().kolumnbredder.B, 150)
  assert.equal(m.aktuelltBlad().kolumnbredder[2], undefined)
})

test('sortering flyttar värden och flyttar formlernas referenser', () => {
  const m = skapaModell(tomBok())
  m.skriv('A1', '3')
  m.skriv('A2', '1')
  m.skriv('A3', '2')
  m.skriv('B1', '=A1*10')
  m.skriv('B2', '=A2*10')
  m.skriv('B3', '=A3*10')
  m.angeUrval('A1', 'B3')
  m.sortera({ stigande: true, kol: 2 })
  assert.deepEqual(['A1', 'A2', 'A3'].map((r) => m.hamtaCell(r).v), [1, 2, 3])
  assert.equal(m.hamtaCell('B1').v, 10)
  assert.equal(m.hamtaCell('B3').f, '=A3*10')
})

test('infoga rader flyttar celler och justerar formler', () => {
  const m = skapaModell(tomBok())
  m.skriv('A1', 'ett')
  m.skriv('A2', 'två')
  m.skriv('C1', '=SUM(A1:A2)')
  m.infogaRader(2, 1)
  assert.equal(m.hamtaCell('A1').v, 'ett')
  assert.equal(m.hamtaCell('A2'), null)
  assert.equal(m.hamtaCell('A3').v, 'två')
  assert.equal(m.hamtaCell('C1').f, '=SUM(A1:A3)')
})

test('borttagna rader ger #REF! i berörda formler', () => {
  const m = skapaModell(tomBok())
  m.skriv('A1', '1')
  m.skriv('A2', '2')
  m.skriv('B1', '=A2')
  m.skriv('C1', '=SUM(A1:A2)')
  m.taBortRader(2, 1)
  assert.equal(m.hamtaCell('B1').v.e, '#REF!')
  assert.equal(m.hamtaCell('C1').f, '=SUM(A1:A1)')
  assert.equal(m.hamtaCell('C1').v, 1)
})

test('sammanfogning, frysning och ramar', () => {
  const m = skapaModell(tomBok())
  m.skriv('A1', 'rubrik')
  m.skriv('B1', 'bort')
  assert.equal(m.sammanfoga('A1', 'B1'), true)
  assert.equal(m.aktuelltBlad().sammanfogade.length, 1)
  assert.equal(m.hamtaCell('B1'), null)

  assert.equal(m.delaUpp('A1'), true)
  assert.equal(m.aktuelltBlad().sammanfogade.length, 0)

  m.sattFrys(1, 2)
  assert.deepEqual(m.aktuelltBlad().fruset, { rader: 1, kolumner: 2 })

  m.angeUrval('A1', 'B2')
  m.sattRam('A1', 'B2', 'yttre')
  const stil = m.data.format[m.hamtaCell('A1').stil]
  assert.deepEqual(stil.ram, { topp: true, vanster: true })
  assert.equal(stil.ramfarg, '#5f6368')
})

test('namngivna områden, villkor och diagram sparas', () => {
  const m = skapaModell(tomBok())
  m.skriv('A1', '10')
  m.skriv('A2', '20')
  assert.equal(m.namnge('Tal', 'A1', 'A2'), true)
  m.skriv('B1', '=SUM(Tal)')
  assert.equal(m.hamtaCell('B1').v, 30)
  assert.equal(m.data.namngivna.Tal, 'Blad1!$A$1:$A$2')

  m.angeUrval('A1', 'A2')
  m.sattVillkor({ typ: 'storre', varde: 15, bakgrund: '#fce8e6' })
  assert.equal(m.aktuelltBlad().villkor.length, 1)

  m.laggTillDiagram({ typ: 'stapel', titel: 'Tal' })
  assert.equal(m.aktuelltBlad().diagram.length, 1)
  const id = m.aktuelltBlad().diagram[0].id
  assert.equal(m.taBortDiagram(id), true)
  assert.equal(m.aktuelltBlad().diagram.length, 0)
})

test('inmatning tolkar procent, datum och vetenskaplig notation', () => {
  const m = skapaModell(tomBok())

  m.skriv('A1', '50%')
  assert.equal(m.hamtaCell('A1').v, 0.5)
  assert.equal(m.data.format[m.hamtaCell('A1').stil].nummerformat, '0%')

  m.skriv('A2', '2026-11-04')
  assert.equal(typeof m.hamtaCell('A2').v, 'number')
  assert.equal(m.data.format[m.hamtaCell('A2').stil].nummerformat, 'datum')

  m.skriv('A3', '1e3')
  assert.equal(m.hamtaCell('A3').v, 1000)
  assert.equal(m.hamtaCell('A3').stil, undefined)
})

test('sortering flyttar bara referenser inom det sorterade området', () => {
  const m = skapaModell(tomBok())
  m.skriv('A1', '2')
  m.skriv('B1', '=A1+D1')
  m.skriv('A2', '1')
  m.skriv('B2', '=A2+D1')
  m.skriv('D1', '10')
  m.angeUrval('A1', 'B2')
  assert.equal(m.sortera({ stigande: true, kol: 1 }), true)
  assert.equal(m.hamtaCell('B1').f, '=A1+D1')
  assert.equal(m.hamtaCell('B2').f, '=A2+D1')
  assert.equal(m.hamtaCell('B1').v, 11)
  assert.equal(m.hamtaCell('B2').v, 12)
})

test('bladbyte skriver om formler och namngivna områden', () => {
  const m = skapaModell(tomBok())
  m.nyttBlad('Data')
  m.bytBlad('Data')
  m.namnge('Omrade', 'A1', 'A1')
  m.bytBlad('Blad1')
  m.skriv('A1', '=Data!A1+1')
  assert.equal(m.dopOmBlad('Data', 'Nytt blad'), true)
  m.bytBlad('Blad1')
  assert.equal(m.hamtaCell('A1').f, "='Nytt blad'!A1+1")
  assert.equal(m.data.namngivna.Omrade, "'Nytt blad'!$A$1:$A$1")
})

test('autofyll extrapolerar en numerisk serie', () => {
  const m = skapaModell(tomBok())
  m.skriv('A1', '1')
  m.skriv('A2', '3')
  m.angeUrval('A1', 'A2')
  m.fyll({ blad: 'Blad1', rad: 1, kol: 1 }, { blad: 'Blad1', rad: 5, kol: 1 })
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((rad) => m.hamtaCell({ blad: 'Blad1', rad, kol: 1 })?.v),
    [1, 3, 5, 7, 9],
  )
})

test('blad kan skapas, bytas, döpas om och tas bort', () => {
  const m = skapaModell(tomBok())
  m.skriv('A1', 'ett')
  const namn = m.nyttBlad('Blad')
  assert.equal(namn, 'Blad')
  m.skriv('A1', 'två')
  m.bytBlad('Blad1')
  assert.equal(m.hamtaCell('A1').v, 'ett')
  assert.equal(m.dopOmBlad('Blad', 'Data'), true)
  assert.ok(m.blad('Data'))
  assert.equal(m.taBortBlad('Data'), true)
  assert.equal(m.blad('Data'), null)
})

test('samlad ersättning meddelar vyn en gång med färdigräknade värden', () => {
  const modell = skapaModell(tomBok())
  modell.skriv('C1', '=A1+B1')
  const resultat = []
  modell.paAndring(() => resultat.push(modell.hamtaCell('C1').v))
  modell.transaktion(() => {
    modell.skriv('A1', '3')
    modell.skriv('B1', '4')
  })
  assert.deepEqual(resultat, [7])
})

// --- Varv claude-2 ---------------------------------------------------

test('ett fel mitt i en transaktion lämnar varken halv ändring eller ångringssteg', () => {
  const modell = skapaModell(tomBok())
  modell.skriv('A1', '1')
  const steg = modell.antalAngringssteg()
  let meddelanden = 0
  modell.paAndring((handelse) => { if (handelse === 'andring') meddelanden += 1 })
  assert.throws(() => modell.transaktion(() => {
    modell.skriv('A2', '2')
    throw new Error('pang')
  }), /pang/)
  assert.equal(modell.hamtaCell('A2'), null)
  assert.equal(modell.antalAngringssteg(), steg)
  modell.skriv('A3', '3')
  assert.equal(modell.hamtaCell('A3').v, 3)
  assert.ok(meddelanden >= 2, 'modellen fortsätter att meddela ändringar')
  assert.equal(modell.angra(), true)
  assert.equal(modell.hamtaCell('A3'), null)
  assert.equal(modell.hamtaCell('A1').v, 1)
})

test('ångringshistoriken krymper för stora kalkylark', () => {
  const bok = tomBok()
  for (let rad = 1; rad <= 100; rad += 1) bok.blad[0].celler[`A${rad}`] = { v: rad }
  // Taket gäller antalet celler som historiken får hålla kopior av: här
  // 2 000 celler för ett ark med 101, alltså 19 steg i stället för 100.
  const modell = skapaModell(bok, { historikCelltak: 2_000 })
  for (let i = 0; i < 60; i += 1) modell.sattVarde('C1', i)
  assert.equal(modell.antalAngringssteg(), 19)
  assert.equal(modell.angra(), true)
  assert.equal(modell.hamtaCell('C1').v, 58)

  const stor = skapaModell(bok, { historikCelltak: 150 })
  for (let i = 0; i < 20; i += 1) stor.sattVarde('C1', i)
  assert.equal(stor.antalAngringssteg(), 5, 'aldrig färre än fem steg')

  const liten = skapaModell(tomBok())
  for (let i = 0; i < 120; i += 1) liten.sattVarde('A1', i)
  assert.equal(liten.antalAngringssteg(), 100)
})

test('inklistring utanför bladets rader gör bladet större', () => {
  const modell = skapaModell(tomBok())
  assert.equal(modell.aktuelltBlad().rader, 100)
  const matt = modell.klistraIn('A99', 'a\tb\tc\td\te\tf\tg\th\ti\tj\tk\nb\nc\nd')
  assert.deepEqual(matt, { rader: 4, kolumner: 11 })
  assert.equal(modell.aktuelltBlad().rader, 102)
  assert.equal(modell.aktuelltBlad().kolumner, 11)
  assert.equal(modell.hamtaCell('A102').v, 'd')
  assert.equal(modell.hamtaCell('K99').v, 'k')
})

test('inklistring förstår citerade celler med radbrytning, tabb och citattecken', () => {
  const modell = skapaModell(tomBok())
  modell.klistraIn('A1', '"rad1\nrad2"\tx\r\n"säger ""hej"""\t"a\tb"\r\n3" rör\tsist\r\n')
  assert.equal(modell.hamtaCell('A1').v, 'rad1\nrad2')
  assert.equal(modell.hamtaCell('B1').v, 'x')
  assert.equal(modell.hamtaCell('A2').v, 'säger "hej"')
  assert.equal(modell.hamtaCell('B2').v, 'a\tb')
  assert.equal(modell.hamtaCell('A3').v, '3" rör')
  assert.equal(modell.hamtaCell('B3').v, 'sist')
  assert.equal(modell.hamtaCell('A4'), null, 'avslutande radbrytning ger ingen extra rad')
  assert.deepEqual(tolkaTsv('a\tb\n\nc'), [['a', 'b'], [''], ['c']])
})

test('tal med tusentalsavgränsare, valuta och klockslag blir tal vid inmatning och inklistring', () => {
  const modell = skapaModell(tomBok())
  modell.klistraIn('A1', '1\u00a0234,50\n1 234 567\n1\u00a0234,50 kr\n12,5 %\n13:30\n−5\n1 2 3\n2026-12-20\n12 äpplen')
  assert.equal(modell.hamtaCell('A1').v, 1234.5)
  assert.equal(modell.hamtaCell('A2').v, 1234567)
  assert.equal(modell.hamtaCell('A3').v, 1234.5)
  assert.equal(modell.data.format[modell.hamtaCell('A3').stil].nummerformat, '#,##0.00 kr')
  assert.equal(modell.hamtaCell('A4').v, 0.125)
  assert.equal(modell.hamtaCell('A5').v, 13.5 / 24)
  assert.equal(modell.data.format[modell.hamtaCell('A5').stil].nummerformat, 'hh:mm')
  assert.equal(modell.hamtaCell('A6').v, '−5', 'ett ensamt typografiskt minus förblir text')
  assert.equal(modell.hamtaCell('A7').v, '1 2 3')
  assert.equal(typeof modell.hamtaCell('A8').v, 'number')
  assert.equal(modell.hamtaCell('A9').v, '12 äpplen')
  modell.skriv('B1', '=SUM(A1:A3)')
  assert.equal(modell.hamtaCell('B1').v, 1234.5 + 1234567 + 1234.5)

  assert.deepEqual(tolkaVisatTal('−1\u00a0234,5'), { tal: -1234.5, procent: false, valuta: null, grupperat: true })
  assert.equal(tolkaVisatTal('13 %').tal, 0.13)
  assert.equal(tolkaVisatTal('12 34'), null)
  assert.equal(tolkaVisatTal('abc'), null)
})

test('en cell med eget valutaformat behåller det när ett nytt belopp skrivs', () => {
  const modell = skapaModell(tomBok())
  modell.skriv('A1', '10')
  modell.sattStil('A1', { nummerformat: '#,##0 kr' })
  modell.skriv('A1', '1 250 kr')
  assert.equal(modell.hamtaCell('A1').v, 1250)
  assert.equal(modell.data.format[modell.hamtaCell('A1').stil].nummerformat, '#,##0 kr')
})

test('ett skyddat blad ändras inte av sortering, klistra special, validering, kommentar eller villkor', () => {
  const modell = skapaModell(tomBok())
  modell.skriv('A1', '3')
  modell.skriv('A2', '1')
  modell.sattSkydd(true)
  const fore = JSON.stringify(modell.aktuelltBlad().celler)
  modell.angeUrval('A1', 'A2')
  assert.throws(() => modell.sortera({ stigande: true }), /skyddat/)
  assert.equal(modell.klistraOmradeData('A1', { rader: [[{ v: 99 }]] }, 'varden'), false)
  assert.equal(modell.sattValidering(['a']), false)
  assert.equal(modell.sattCellkommentar('hej'), false)
  assert.equal(modell.sattVillkor({ typ: 'tom', bakgrund: '#ff0000' }), false)
  assert.equal(modell.sattVarde('A1', 5), false)
  assert.equal(modell.klistraIn('A1', 'x'), null)
  assert.equal(JSON.stringify(modell.aktuelltBlad().celler), fore)
  assert.deepEqual(modell.aktuelltBlad().villkor, [])
})

test('borttagen validering lämnar inga tomma celler efter sig', () => {
  const modell = skapaModell(tomBok())
  modell.angeUrval('A1', 'A3')
  modell.sattValidering(['ja', 'nej'])
  assert.deepEqual(modell.hamtaCell('A2').validering.varden, ['ja', 'nej'])
  modell.sattValidering([])
  assert.deepEqual(Object.keys(modell.aktuelltBlad().celler), [])
})

test('ett formaterat tal som skrivs tillbaka som det visas förblir samma tal med samma format', async () => {
  // Sök och ersätt arbetar på den visade texten. Utan detta blev
  // "1 234 567,89" text så fort något ersattes i cellen.
  const { formateraVarde } = await import('../../web/ark/motor/formatering.js')
  const fall = [
    [1234567.89, '#,##0.00'], [1234.5, '#,##0.00 kr'], [0.13, '0%'], [0.125, '0.0%'],
    [46376, 'datum'], [-1234.5, '#,##0.00'], [1234.5, undefined], [0.5, 'hh:mm'],
    [1234, '#,##0'], [-0.5, '0%'], [12.5, '0.00'],
  ]
  const modell = skapaModell(tomBok())
  fall.forEach(([varde, format], index) => {
    const ref = `A${index + 1}`
    modell.sattVarde(ref, varde)
    if (format) modell.sattStil(ref, { nummerformat: format })
    const visat = formateraVarde(varde, format, {})
    modell.skriv(ref, visat, { typ: 'auto' })
    assert.equal(modell.hamtaCell(ref).v, varde, `${visat} (${format})`)
    assert.equal(modell.data.format[modell.hamtaCell(ref).stil]?.nummerformat, format, visat)
  })
  modell.skriv('A1', '1\u00a0234\u00a0000,89', { typ: 'auto' })
  assert.equal(modell.hamtaCell('A1').v, 1234000.89)
})

test('namn följer infogning och borttagning och skiljer inte på versaler', () => {
  const m = skapaModell(tomBok())
  m.skriv('A1', '10')
  m.skriv('A2', '20')
  assert.equal(m.namnge('Årets_pris', 'A1', 'A2'), true)
  m.skriv('B1', '=SUM(ÅRETS_PRIS)')
  assert.equal(m.hamtaCell('B1').v, 30)
  m.infogaRader(2)
  m.skriv('A2', '5')
  assert.equal(m.hamtaCell('B1').v, 35)
  m.taBortRader(1, 1)
  m.skriv('B1', '=SUM(årets_pris)')
  assert.equal(m.hamtaCell('B1').v, 25)
  m.infogaKolumner(1)
  assert.equal(m.hamtaCell('C1').v, 25)
})

test('namndialogens ogiltiga adresser, dubbletter och reserverade ord avvisas', () => {
  const m = skapaModell(tomBok())
  assert.equal(m.namnge('Tal', 'A1', 'nej'), false)
  assert.equal(m.namnge('Tal', 'A1', 'A2'), true)
  for (const namn of ['Tal', 'TAL', 'Sant', 'TRUE', 'A1', '__proto__', 'x'.repeat(256)]) {
    assert.equal(m.namnge(namn, 'A1', 'A1'), false)
  }
  m.skriv('A1', '5')
  m.skriv('B1', '=SUM(tal)')
  m.infogaKolumner(1)
  assert.equal(m.hamtaCell('C1').v, 5)
})

test('pivottabell har två axlar och viktade totaler, kan uppdateras och ångras', () => {
  const m = skapaModell(tomBok())
  for (const [i, rad] of [['Ort','År','Pris'],['Åmål',2025,2],['Åmål',2025,4],['Öre',2026,6]].entries()) {
    rad.forEach((v, j) => m.skriv('ABC'[j] + (i + 1), String(v)))
  }
  m.angeUrval('A1','C4')
  m.pivot({ gruppKol: 1, axelKol: 2, vardeKol: 3, funktion: 'medel' })
  assert.equal(m.hamtaCell('B2').v, 3)
  assert.equal(m.hamtaCell('D4').v, 4)
  assert.equal(m.hamtaCell('C3').v, 6)
  m.bytBlad('Blad1')
  m.skriv('C4', '12')
  m.bytBlad('Pivottabell')
  m.pivot(m.aktuelltBlad().pivot)
  assert.equal(m.hamtaCell('D4').v, 6)
  m.angra()
  assert.equal(m.hamtaCell('D4').v, 4)
})

test('listan överlever inmatning, radering och avvisar andra värden', () => {
  const m = skapaModell(tomBok())
  m.sattValidering(['Åsa', 'Örjan'])
  m.skriv('A1', 'Åsa')
  assert.throws(() => m.skriv('A1', 'Anna'), /Åsa/)
  m.taBort('A1')
  assert.throws(() => m.klistraIn('A1', 'Anna'), /Åsa/)
  assert.throws(() => m.klistraUrklipp('A1', { rader: [[{ v: 'Anna' }]] }), /Åsa/)
  assert.throws(() => m.klistraOmradeData('A1', { rader: [[{ v: 'Anna' }]] }, 'varden'), /Åsa/)
  assert.equal(m.hamtaCell('A1').v, undefined)
})

test('intervall, egen regel och målsökning med ett enda ångrasteg', () => {
  const m = skapaModell(tomBok())
  m.sattValidering({ typ: 'intervall', min: 1, max: 10 })
  assert.throws(() => m.skriv('A1', '11'), /10/)
  m.skriv('A1', '2')
  m.skriv('B1', '=A1*5')
  m.sattValidering({ typ: 'formel', formel: 'A1<7' })
  assert.throws(() => m.skriv('A1', '7'), /A1<7/)
  assert.equal(m.malsok('B1', 30, 'A1'), 6)
  assert.equal(m.hamtaCell('B1').v, 30)
  m.angra()
  assert.equal(m.hamtaCell('A1').v, 2)
  assert.throws(() => m.malsok('B1', 50, 'A1'), /A1<7/)
})
