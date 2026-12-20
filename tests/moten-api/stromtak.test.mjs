import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as vänta } from 'node:timers/promises'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

test('Meet begränsar samtidiga strömmar per konto över rum och sessioner', async () => {
  const s = await startaAuth()
  try {
    const { cookie } = await s.loggaIn()
    const annanFlik = await s.loggaIn()
    const anna = await s.loggaIn('test-anna@example.org')
    const skapa = () => s.json('/api/moten', {
      ...jsonInit({ namn: 'Möte' }, 'POST'),
      headers: { 'content-type': 'application/json', cookie },
    })
    const a = (await skapa()).data.rum.id
    const b = (await skapa()).data.rum.id
    const öppna = (rum, klient = randomUUID(), session = cookie) =>
      fetch(`${s.bas}/api/moten/${rum}/strom?klient=${klient}`, { headers: { cookie: session } })
    const klient = randomUUID()
    const första = await öppna(a, klient)
    assert.equal(första.status, 200)
    const försök = await Promise.all([öppna(b), öppna(b), öppna(a), öppna(a)])
    assert.deepEqual(försök.map(svar => svar.status).sort(), [200, 200, 200, 429])
    const nekad = await öppna(b, randomUUID(), annanFlik.cookie)
    assert.equal(nekad.status, 429)
    assert.match((await nekad.json()).fel, /Stäng/)
    for (const svar of [await skapa(), await s.json('/api/moten/' + a, { headers: { cookie } })]) {
      assert.equal(svar.svar.status, 429)
      assert.match(svar.data.fel, /Stäng/)
    }
    assert.equal((await öppna(b, randomUUID(), anna.cookie)).status, 200)
    assert.equal((await öppna(a, klient)).status, 429)
    await första.body.cancel()
    let ny
    for (let i = 0; i < 50; i++) {
      ny = await öppna(b)
      if (ny.status !== 429) break
      await vänta(10)
    }
    assert.equal(ny.status, 200)
  } finally {
    await s.stäng()
  }
})
