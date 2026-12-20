import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skapaBok } from '../../web/ark/motor/bok.js'
import { skapaModell } from '../../web/ark/modell.js'

test('omräkning besöker enbart berörda formler och följer nya läsningar', () => {
  const b = skapaBok([{ namn: 'Ark', celler: {
    A1: { v: 'B1' }, B1: { v: 5 }, C1: { v: 7 },
    D1: { f: '=INDIRECT(A1)' }, E1: { f: '=D1+1' },
  } }])
  b.omrakna()
  assert.equal(b.varde('Ark', 'E1'), 6)
  b.satt('Ark', 'a1', { v: 'C1' })
  assert.equal(b.varde('Ark', 'E1'), 8)
  b.omrakna()
  const cell = b.blad('Ark').celler.D1
  let lasningar = 0
  Object.defineProperty(cell, 'f', { get() { lasningar++; return '=INDIRECT(A1)' } })
  b.satt('Ark', 'B1', { v: 11 })
  b.omrakna()
  assert.equal(lasningar, 0)
  b.taBort('Ark', 'C1')
  b.omrakna()
  assert.equal(b.varde('Ark', 'E1'), 1)
  assert.ok(lasningar > 0)
})

test('tomma celler, delsumma, namngivet område och hel kolumn mellan blad', () => {
  const b = skapaBok([
    { namn: 'Kalla', rader: 500, celler: {} },
    { namn: 'Summa', celler: {
      A1: { f: '=SUM(Kalla!A:A)' }, B1: { f: '=SUBTOTAL(9,Kalla!A1:A5)' },
      C1: { f: '=SUM(Intakter)' }, D1: { f: '=A1+B1+C1' },
    } },
  ], { namngivna: { Intakter: 'Kalla!A1:A500' } })
  b.omrakna()
  b.satt('Kalla', 'A3', { v: 7 })
  b.satt('Kalla', 'A500', { v: 8 })
  b.omrakna()
  assert.equal(b.varde('Summa', 'D1'), 37)
  b.taBort('Kalla', 'A500')
  b.omrakna()
  assert.equal(b.varde('Summa', 'D1'), 21)
})

test('okända funktioner, cykler och klocka uppdateras efter ändringar', () => {
  const b = skapaBok([{ namn: 'Ark', celler: {
    A1: { f: '=MISSING()' }, B1: { f: '=MISSING()' },
    C1: { f: '=TODAY()' }, D1: { f: '=C1+1' },
  } }], { klocka: new Date(2026, 11, 20) })
  b.omrakna()
  const dag = b.varde('Ark', 'D1')
  b.satt('Ark', 'A1', { f: '=B1+1' })
  assert.deepEqual(b.omrakna().okandaFunktioner, ['MISSING'])
  b.satt('Ark', 'B1', { f: '=A1+1' })
  const cykel = b.omrakna()
  assert.equal(cykel.cirklar.length, 2)
  assert.deepEqual(cykel.okandaFunktioner, [])
  b.satt('Ark', 'B1', { v: 2 })
  assert.deepEqual(b.omrakna().cirklar, [])
  assert.equal(b.varde('Ark', 'A1'), 3)
  b.sattKlocka(new Date(2026, 11, 21))
  b.omrakna()
  assert.equal(b.varde('Ark', 'D1'), dag + 1)
})

test('enstaka cellsteg och hela transaktioner kan ångras och göras om ihop', () => {
  const m = skapaModell({ aktivaBlad: 'Ark', format: {}, namngivna: {},
    blad: [{ namn: 'Ark', celler: { B1: { f: '=A1*2' } } }] })
  m.skriv('A1', '12')
  m.transaktion(() => {
    m.skriv('A1', '20')
    m.skriv('B1', '=A1*3')
  })
  m.taBort('A1')
  for (const v of [60, 24, 0]) {
    m.angra()
    assert.equal(m.hamtaCell('B1').v, v)
  }
  for (const v of [24, 60, 0]) {
    m.gorOm()
    assert.equal(m.hamtaCell('B1').v, v)
  }
})

test('ny cirkel med IFERROR ger samma värden som en hel omräkning', () => {
  const celler = { A1: { f: '=IFERROR(B1,1)' }, B1: { v: 4 } }
  const b = skapaBok([{ namn: 'Ark', celler }])
  b.omrakna()
  celler.B1 = { f: '=IFERROR(A1,2)' }
  b.satt('Ark', 'B1', celler.B1)
  b.omrakna()
  const ny = skapaBok([{ namn: 'Ark', celler }])
  ny.omrakna()
  assert.equal(b.varde('Ark', 'A1'), ny.varde('Ark', 'A1'))
})
