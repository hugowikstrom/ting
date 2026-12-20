// 60 000 celler, 40 000 formler. Tid för modell, exklusive DOM och nät.
import assert from 'node:assert/strict'
import { skapaModell } from '../web/ark/modell.js'

const celler = {}
for (let rad = 1; rad <= 20_000; rad++) {
  celler['A' + rad] = { v: rad }
  celler['B' + rad] = { f: '=A' + rad + '*2' }
  celler['C' + rad] = { f: '=SUM(A' + rad + ':B' + rad + ')' }
}
const modell = skapaModell({
  blad: [{ namn: 'Ark', celler, rader: 20_000, kolumner: 3 }],
  aktivaBlad: 'Ark', namngivna: {}, format: {},
})

function mata(namn, fn) {
  const tider = []
  for (let i = 1; i <= 5; i++) {
    const start = performance.now()
    fn(i)
    tider.push(performance.now() - start)
  }
  const median = tider.sort((a, b) => a - b)[2]
  console.log(namn, median.toFixed(2), 'ms (median av fem)')
  return median
}

const tid = mata('Inmatning med två följdceller', i => {
  modell.skriv('A1', String(100 + i))
  assert.equal(modell.hamtaCell('C1').v, 3 * (100 + i))
})
mata('Ångra', () => modell.angra())
assert.equal(modell.hamtaCell('C1').v, 3)
assert.ok(tid < 100, 'En inmatning i 60 000 celler ska ta under 100 ms')
