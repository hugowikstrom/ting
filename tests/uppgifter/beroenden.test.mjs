import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

async function start(t) {
  const s = await startaAuth()
  t.after(() => s.stäng())
  const { cookie } = await s.loggaIn('test-hugo@example.org')
  const anrop = (stig, val = {}) => s.json('/api/uppgifter' + stig, { ...val, headers: { cookie, ...val.headers } })
  const lista = (await anrop('/listor')).data.listor[0]
  return { anrop, lista }
}

test('sökning via API hittar underuppgifter med olika Unicode-form', async t => {
  const { anrop, lista } = await start(t)
  await anrop('/uppgifter', jsonInit({ listaId: lista.id, titel: 'Resa', delmoment: [{ text: 'Tåg 🚄' }] }, 'POST'))
  const svar = await anrop('?q=' + encodeURIComponent('TÅG'.normalize('NFD')))
  assert.deepEqual(svar.data.uppgifter.map(u => u.titel), ['Resa'])
})

test('beroenden skyddas vid samtidiga ändringar, avbockning och borttagning', async t => {
  const { anrop, lista } = await start(t)
  const skapa = async titel => (await anrop('/uppgifter', jsonInit({ titel, listaId: lista.id }, 'POST'))).data.uppgift
  const spara = (u, ändring) => anrop('/uppgifter/' + u.id, jsonInit({ version: u.version, ...ändring }))
  const a = await skapa('A')
  const b = await skapa('B')
  const resultat = await Promise.all([spara(a, { beroenden: [b.id] }), spara(b, { beroenden: [a.id] })])
  assert.deepEqual(resultat.map(r => r.svar.status).sort(), [200, 400])
  const efter = resultat.find(r => r.svar.ok).data.uppgift
  const före = efter.id === a.id ? b : a
  assert.equal((await spara(efter, { klar: true })).svar.status, 400)
  assert.equal((await spara(efter, { delmoment: [{ text: 'Steg', klar: true }] })).svar.status, 400)
  assert.equal((await anrop('/uppgifter/' + före.id, { method: 'DELETE' })).svar.status, 409)
  assert.equal((await spara(före, { klar: true })).svar.status, 200)
  assert.equal((await spara(efter, { klar: true })).svar.status, 200)
})
