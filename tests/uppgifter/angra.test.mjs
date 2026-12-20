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

test('samtidig arkivering lämnar alltid en aktiv lista', async (t) => {
  const { anrop, lista } = await start(t)
  const extra = (await anrop('/listor', jsonInit({ namn: 'Extra' }, 'POST'))).data.lista
  const resultat = await Promise.all([lista, extra].map(({ id, version }) =>
    anrop('/listor/' + id, jsonInit({ version, arkiverad: true }))))
  assert.deepEqual(resultat.map(r => r.svar.status).sort(), [200, 409])
  const aktiv = (await anrop('/listor')).data.listor.find(post => !post.arkiverad)
  assert.equal((await anrop('/listor/' + aktiv.id, { method: 'DELETE' })).svar.status, 409)
})

test('inaktuell flik kan inte ta bort en ändrad uppgift', async (t) => {
  const { anrop, lista } = await start(t)
  const post = (await anrop('/uppgifter', jsonInit({ titel: 'Test', listaId: lista.id }, 'POST'))).data.uppgift
  const stig = '/uppgifter/' + post.id
  await anrop(stig, jsonInit({ version: post.version, titel: 'Ändrad' }))
  const bort = await anrop(stig, { method: 'DELETE', headers: { 'if-match': '"1"' } })
  assert.equal(bort.svar.status, 409)
  assert.equal((await anrop(stig)).data.uppgift.titel, 'Ändrad')
})

test('en ersatt förekomst kan inte återställas och bilda en andra serie', async (t) => {
  const { anrop, lista } = await start(t)
  const skapa = async data => anrop('/uppgifter', jsonInit(data, 'POST'))
  const första = (await skapa({ titel: 'Möte', listaId: lista.id, upprepning: { typ: 'dag' } })).data.uppgift
  const ändra = async (version, klar) => (await anrop('/uppgifter/' + första.id, jsonInit({ version, klar }))).data.uppgift
  const andra = (await ändra(1, true)).nastaId
  await anrop('/uppgifter/' + andra, { method: 'DELETE', headers: { 'if-match': '"1"' } })
  await ändra(2, false)
  const ny = await ändra(3, true)
  assert.notEqual(ny.nastaId, andra)
  assert.equal((await skapa({ aterstallId: andra, version: 1 })).svar.status, 409)
})
