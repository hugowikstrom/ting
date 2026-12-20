import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skapaModell } from '../../web/ark/modell.js'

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
