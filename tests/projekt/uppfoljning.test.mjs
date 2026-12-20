import { test } from 'node:test'
import assert from 'node:assert/strict'
import { beläggning } from '../../web/projekt/uppfoljning.js'

test('beläggningen räknar överlapp vid gemensam slut- och startdag utan att dubbelräkna', () => {
  const person = { namn: 'Åsa', epost: 'asa@example.org' }
  const första = { start: '2026-04-01', slut: '2026-04-02', tilldelad: [person, person] }
  const andra = { ...första, start: första.slut }
  const arbeten = [andra, första, { ...andra, status: 'klar' }, { ...andra, typ: 'milstolpe' }]
  assert.deepEqual(beläggning(arbeten), [{ person, dag: första.slut, topp: 2, arbeten: [första, andra] }])
})
