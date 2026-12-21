import test from 'node:test'
import assert from 'node:assert/strict'
import { formateraVarde } from '../../web/ark/motor/formatering.js'

test('sökning kan visa många tal utan en ny formaterare per cell', t => {
  const format = Intl.NumberFormat
  let antal = 0
  t.mock.method(Intl, 'NumberFormat', function (...argument) {
    antal++
    return new format(...argument)
  })
  for (let i = 0; i < 100; i++) {
    assert.equal(formateraVarde(i + 0.5), i + ',5')
    assert.equal(formateraVarde(i + 0.5, '0.00'), i + ',50')
  }
  assert.equal(antal, 2)
})
