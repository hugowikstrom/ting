import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projektläge, ärFörsenad, lägestext } from '../../web/projekt/lage.js'

const IDAG = '2026-12-20'

test('ett tomt projekt har inget läge att visa', () => {
  const läge = projektläge([], IDAG)
  assert.equal(läge.antal, 0)
  assert.equal(läge.framsteg, 0)
  assert.equal(läge.slut, null)
  assert.equal(lägestext(läge), '')
})

test('framsteget vägs efter uppgifternas längd', () => {
  const läge = projektläge([
    { titel: 'Kort', start: '2026-12-01', slut: '2026-12-01', framsteg: 100, status: 'klar' },
    { titel: 'Lång', start: '2026-12-02', slut: '2026-12-10', framsteg: 0, status: 'ej-paborjad' },
  ], '2026-12-05')
  assert.equal(läge.antal, 2)
  assert.equal(läge.klara, 1)
  assert.equal(läge.framsteg, 10)
  assert.equal(läge.start, '2026-12-01')
  assert.equal(läge.slut, '2026-12-10')
})

test('en uppgift är försenad när slutdatumet passerat och den inte är klar', () => {
  assert.equal(ärFörsenad({ slut: '2026-12-19', status: 'pagar' }, IDAG), true)
  assert.equal(ärFörsenad({ slut: '2026-12-20', status: 'pagar' }, IDAG), false)
  assert.equal(ärFörsenad({ slut: '2026-12-01', status: 'klar' }, IDAG), false)
  assert.equal(ärFörsenad({ slut: 'skräp', status: 'pagar' }, IDAG), false)
})

test('en klar milstolpe räknas som klar även utan framsteg', () => {
  const läge = projektläge([
    { typ: 'milstolpe', start: '2026-12-01', slut: '2026-12-01', framsteg: 0, status: 'klar' },
  ], IDAG)
  assert.equal(läge.klara, 1)
  assert.equal(läge.framsteg, 100)
})

test('lägestexten nämner klara, andel, försenade och slutdatum', () => {
  const text = lägestext(projektläge([
    { start: '2026-12-01', slut: '2026-12-05', framsteg: 100, status: 'klar' },
    { start: '2026-12-01', slut: '2026-12-05', framsteg: 0, status: 'pagar' },
    { start: '2026-12-21', slut: '2027-01-12', framsteg: 0, status: 'ej-paborjad' },
  ], IDAG))
  assert.match(text, /1 av 3 klara/)
  assert.match(text, /1 försenad/)
  assert.match(text, /12 jan\.? 2027/)
})

test('trasiga uppgifter välter inte sammanställningen', () => {
  const läge = projektläge([null, { titel: 'utan datum' }, { start: '2026-12-01', slut: '2026-12-02', framsteg: 'x' }], IDAG)
  assert.equal(läge.antal, 3)
  assert.equal(Number.isFinite(läge.framsteg), true)
})
