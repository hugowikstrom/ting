import { test } from 'node:test'
import assert from 'node:assert/strict'
import { beräknaKritiskLinje } from '../../web/projekt/kritisklinje.js'

function u(id, start, slut, beroenden = []) {
  return { id, start, slut, beroenden }
}

test('en enkel kedja är helt kritisk', () => {
  const uppgifter = [
    u('a', '2026-01-01', '2026-01-05'),
    u('b', '2026-01-06', '2026-01-10', ['a']),
    u('c', '2026-01-11', '2026-01-15', ['b']),
  ]
  assert.deepEqual([...beräknaKritiskLinje(uppgifter)].sort(), ['a', 'b', 'c'])
})

test('den längre av två parallella grenar blir kritisk, inte den kortare', () => {
  const uppgifter = [
    u('start', '2026-01-01', '2026-01-02'),
    u('kort', '2026-01-03', '2026-01-04', ['start']), // 2 dagar
    u('lang', '2026-01-03', '2026-01-10', ['start']), // 8 dagar — längre
    u('slut', '2026-01-11', '2026-01-12', ['kort', 'lang']),
  ]
  const kritiska = beräknaKritiskLinje(uppgifter)
  assert.ok(kritiska.has('lang'))
  assert.ok(!kritiska.has('kort'))
  assert.ok(kritiska.has('start'))
  assert.ok(kritiska.has('slut'))
})

test('en ensam uppgift utan beroenden är sin egen kritiska linje', () => {
  const uppgifter = [u('ensam', '2026-01-01', '2026-01-03')]
  assert.deepEqual([...beräknaKritiskLinje(uppgifter)], ['ensam'])
})

test('en cykel ger tyst en tom mängd i stället för att hänga sig', () => {
  const uppgifter = [
    u('a', '2026-01-01', '2026-01-02', ['b']),
    u('b', '2026-01-01', '2026-01-02', ['a']),
  ]
  assert.deepEqual(beräknaKritiskLinje(uppgifter), new Set())
})

test('tom lista ger tom mängd', () => {
  assert.deepEqual(beräknaKritiskLinje([]), new Set())
})

test('ett beroende som pekar på ett id utanför listan ignoreras', () => {
  const uppgifter = [u('a', '2026-01-01', '2026-01-05', ['saknas'])]
  assert.deepEqual([...beräknaKritiskLinje(uppgifter)], ['a'])
})

test('en milstolpe tillför ingen arbetsdag och alla lika långa grenar är kritiska', () => {
  const plan = [
    u('a', '2026-01-01', '2026-01-02'),
    u('b', '2026-01-01', '2026-01-02'),
    u('c', '2026-01-01', '2026-01-01'),
    { ...u('mål', '2026-01-02', '2026-01-02', ['c']), typ: 'milstolpe' },
  ]
  assert.deepEqual(beräknaKritiskLinje(plan), new Set(['a', 'b']))
  plan[3].beroenden = ['a', 'b']
  assert.deepEqual(beräknaKritiskLinje(plan), new Set(['a', 'b', 'mål']))
})
