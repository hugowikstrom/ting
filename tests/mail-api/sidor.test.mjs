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

test('sidmarkör överlever borttagning och nytt brev, endast nästa sida läses från disk', async t => {
  const { skapaMeddelande, taBortMeddelande } = await import('../../server/mail.mjs')
  const { default: fs } = await import('node:fs/promises')
  const { syncBuiltinESMExports } = await import('node:module')
  const s = await startaAuth()
  t.after(s.stäng)
  const { cookie } = await s.loggaIn()
  const skapa = amne => skapaMeddelande(s.dataDir, { mapp: 'inkorg', datum: '2026-01-02', amne, text: 'Åäö' })
  for (let i = 0; i < 12; i++) await skapa('Samma datum ' + i)
  const sida = async val => (await s.json('/api/mail/tradar?limit=3' + val, { headers: { cookie } })).data
  const första = await sida('')
  assert.ok(första.efter)
  const andra = await sida('&offset=3')
  await taBortMeddelande(s.dataDir, första.tradar.at(-1).senasteId, 1)
  await skapaMeddelande(s.dataDir, { mapp: 'inkorg', datum: '2026-02-02', amne: 'Nytt' })
  await taBortMeddelande(s.dataDir, första.tradar[0].senasteId, 1)
  const läs = fs.readFile
  let antal = 0
  fs.readFile = (fil, ...val) => {
    if (fil.includes('/mail/')) antal++
    return läs(fil, ...val)
  }
  syncBuiltinESMExports()
  try {
    assert.deepEqual((await sida('&efter=' + encodeURIComponent(första.efter))).tradar, andra.tradar)
    await s.json('/api/mail/oversikt', { headers: { cookie } })
    assert.ok(antal <= 4, antal + ' lästa brev')
  } finally {
    fs.readFile = läs
    syncBuiltinESMExports()
  }
})
