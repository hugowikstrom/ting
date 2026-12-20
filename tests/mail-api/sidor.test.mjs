import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startaAuth } from '../auth-api/hjalp.mjs'
import { taEmotMeddelande } from '../../server/mail.mjs'

test('sidvis hämtning av trådar bevarar sökordning och oläststatus', async t => {
  const s = await startaAuth()
  t.after(s.stäng)
  const { cookie } = await s.loggaIn()
  for (const amne of ['Åtgärd ett', 'Annat', 'Åtgärd två', 'Åtgärd tre']) {
    await taEmotMeddelande(s.dataDir, { amne, text: 'Hej', fran: { namn: 'Östen' } })
  }
  const hämta = async val => (await s.json('/api/mail/tradar?q=Åtgärd' + val, { headers: { cookie } })).data
  const alla = await hämta('')
  const första = await hämta('&limit=2')
  const sista = await hämta('&limit=2&offset=2')
  assert.equal(alla.tradar.length, 3)
  assert.equal(första.tradar.length, 2)
  assert.equal(första.totalt, 3)
  assert.equal(första.harFler, true)
  assert.equal(sista.harFler, false)
  assert.deepEqual([...första.tradar, ...sista.tradar], alla.tradar)
  assert.ok(alla.tradar.every(t => t.oläst === 1))
})
