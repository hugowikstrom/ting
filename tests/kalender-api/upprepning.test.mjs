import { test } from 'node:test'
import assert from 'node:assert/strict'
import { upprepningsinstanser } from '../../web/kontor/tid.js'

test('kort februari flyttar inte kommande månads- och årsmöten', () => {
  assert.deepEqual(upprepningsinstanser('2026-01-31', { typ: 'manad' }, '2026-02-01', '2026-04-30'),
    ['2026-02-28', '2026-03-31', '2026-04-30'])
  assert.deepEqual(upprepningsinstanser('2024-02-29', { typ: 'ar', intervall: 2 }, '2026-01-01', '2028-03-01'),
    ['2026-02-28', '2028-02-29'])
})
