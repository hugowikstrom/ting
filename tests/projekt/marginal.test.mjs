// Marginal: hur många dagar en uppgift kan dra över innan projektets sista
// dag flyttar sig. Räknas på planens datum, inte på varaktigheter.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { beräknaMarginal } from '../../web/projekt/kritisklinje.js'

const u = (id, start, slut, beroenden = []) => ({ id, titel: id, start, slut, beroenden })

test('en kedja utan glapp har ingen marginal', () => {
  const m = beräknaMarginal([
    u('a', '2026-03-02', '2026-03-06'),
    u('b', '2026-03-07', '2026-03-11', ['a']),
  ])
  assert.equal(m.get('a'), 0)
  assert.equal(m.get('b'), 0)
})

test('ett glapp före efterföljaren blir marginal', () => {
  const m = beräknaMarginal([
    u('a', '2026-03-02', '2026-03-06'),
    u('b', '2026-03-10', '2026-03-14', ['a']),
  ])
  // Tre lediga dagar: 7, 8 och 9 mars.
  assert.equal(m.get('a'), 3)
  assert.equal(m.get('b'), 0)
})

test('marginal ärvs nedåt i kedjan', () => {
  const m = beräknaMarginal([
    u('a', '2026-03-02', '2026-03-03'),
    u('b', '2026-03-04', '2026-03-05', ['a']),
    u('lång', '2026-03-02', '2026-03-20'),
  ])
  // b slutar 5 mars, projektet 20 mars: femton dagars marginal, och a ärver
  // den eftersom glappet fram till b är noll.
  assert.equal(m.get('b'), 15)
  assert.equal(m.get('a'), 15)
  assert.equal(m.get('lång'), 0)
})

test('den minsta vägen avgör när en uppgift har flera efterföljare', () => {
  const m = beräknaMarginal([
    u('a', '2026-03-02', '2026-03-03'),
    u('tight', '2026-03-04', '2026-03-20', ['a']),
    u('loj', '2026-03-10', '2026-03-12', ['a']),
  ])
  assert.equal(m.get('a'), 0)
  assert.equal(m.get('tight'), 0)
  assert.equal(m.get('loj'), 8)
})

test('en cykel ger en tom karta i stället för att hänga sig', () => {
  const m = beräknaMarginal([
    u('a', '2026-03-02', '2026-03-03', ['b']),
    u('b', '2026-03-04', '2026-03-05', ['a']),
  ])
  assert.equal(m.size, 0)
})
