import test from 'node:test'
import assert from 'node:assert/strict'
import { tomArbetsbok } from '../../server/ark.mjs'
import { sammanfogaCeller } from '../../web/ark/sammanfoga.js'

test('borttagning och nytt värde kombineras utan att ändra förlagorna', () => {
  const bas = tomArbetsbok()
  bas.blad[0].celler.A1 = { v: 1 }
  const lokal = structuredClone(bas)
  lokal.blad[0].celler.B1 = { v: 2 }
  const annan = structuredClone(bas)
  delete annan.blad[0].celler.A1
  assert.deepEqual(sammanfogaCeller(bas, lokal, annan)[0].celler, { B1: { v: 2 } })
  assert.equal(lokal.blad[0].celler.A1.v, 1)
  lokal.blad[0].celler.A1.v = 5
  assert.equal(sammanfogaCeller(bas, lokal, annan), null)
})

test('ändrad struktur eller kommentar ger ingen automatisk sammanslagning', () => {
  const bas = tomArbetsbok()
  const lokal = structuredClone(bas)
  lokal.blad[0].rader++
  assert.equal(sammanfogaCeller(bas, lokal, bas), null)
  assert.equal(sammanfogaCeller(bas, bas, { ...bas, kommentarer: [{ text: 'Hej' }] }), null)
})
