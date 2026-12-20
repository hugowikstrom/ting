import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as vänta } from 'node:timers/promises'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

// Deltagarlistan hör till mötet, som chatten och väntlistan: namn, konto-id
// och kamera-/mikrofonläge ska inte gå att hämta av den som står utanför.
test('bara den som är insläppt ser mötets deltagarlista', async (t) => {
  const s = await startaAuth()
  t.after(s.stäng)
  const hugo = await s.loggaIn()
  const anna = await s.loggaIn('test-anna@example.org')

  const skapad = await s.json('/api/moten', {
    ...jsonInit({ namn: 'Hemligt lönesamtal' }, 'POST'),
    headers: { 'content-type': 'application/json', cookie: hugo.cookie },
  })
  assert.equal(skapad.svar.status, 201)
  const id = skapad.data.rum.id

  const ström = await fetch(`${s.bas}/api/moten/${id}/strom?klient=hugo-klient`, {
    headers: { cookie: hugo.cookie, accept: 'text/event-stream' },
  })
  assert.equal(ström.status, 200)
  await vänta(200)

  const värden = await s.json(`/api/moten/${id}`, { headers: { cookie: hugo.cookie } })
  assert.equal(värden.data.rum.deltagare.length, 1)
  assert.equal(värden.data.rum.deltagare[0].namn, 'Test Hugo')

  const utanför = await s.json(`/api/moten/${id}`, { headers: { cookie: anna.cookie } })
  assert.equal(utanför.svar.status, 200)
  assert.equal(utanför.data.rum.deltagare, undefined, 'listan får inte lämna servern')
  assert.equal(utanför.data.rum.aktiva, 1, 'antalet är däremot ingen hemlighet')
  assert.equal(utanför.data.rum.namn, 'Hemligt lönesamtal')

  await ström.body.cancel()
})
