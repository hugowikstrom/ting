import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as vänta } from 'node:timers/promises'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

// Klient-id:t väljer fliken själv, och servern skickar ut det till alla som
// tittar på samma dokument i visare-händelsen. Då får ett id inte kunna tas
// över av en annan användare: det skulle koppla bort den som redan tittar.
function öppna(bas, stig, cookie) {
  const styrning = new AbortController()
  const händelser = []
  let stängd = false
  const klar = (async () => {
    const svar = await fetch(bas + stig, {
      headers: { cookie, accept: 'text/event-stream' },
      signal: styrning.signal,
    })
    assert.equal(svar.status, 200)
    const läsare = svar.body.getReader()
    const avkodare = new TextDecoder()
    try {
      for (;;) {
        const { done, value } = await läsare.read()
        if (done) break
        händelser.push(avkodare.decode(value, { stream: true }))
      }
    } catch {
      // Avbruten av provet självt.
    }
    stängd = true
  })()
  return { händelser, klar, stoppa: () => styrning.abort(), ärStängd: () => stängd }
}

test('en annan användare kan inte ta över ett klient-id och koppla bort strömmen', async (t) => {
  const s = await startaAuth()
  t.after(s.stäng)
  const hugo = await s.loggaIn()
  const anna = await s.loggaIn('test-anna@example.org')

  const skapad = await s.json('/api/dokument', {
    ...jsonInit({ titel: 'Delat' }, 'POST'),
    headers: { 'content-type': 'application/json', cookie: hugo.cookie },
  })
  assert.equal(skapad.svar.status, 201)
  const stig = `/api/dokument/${skapad.data.id}/strom?klient=samma-klient`

  const hugosStröm = öppna(s.bas, stig, hugo.cookie)
  await vänta(150)
  assert.match(hugosStröm.händelser.join(''), /valkommen/)

  // Anna ansluter med exakt samma klient-id.
  const annasStröm = öppna(s.bas, stig, anna.cookie)
  await annasStröm.klar
  assert.match(annasStröm.händelser.join(''), /upptaget/)

  await vänta(150)
  assert.equal(hugosStröm.ärStängd(), false, 'Hugos ström ska fortfarande vara öppen')

  // Hugo syns kvar i visare-listan för en ny anslutning.
  const tredje = öppna(s.bas, `/api/dokument/${skapad.data.id}/strom?klient=tredje`, hugo.cookie)
  await vänta(150)
  const välkomst = JSON.parse(/data: (\{.*\})/.exec(tredje.händelser.join(''))[1])
  assert.deepEqual(välkomst.visare.map((v) => v.klientId).sort(), ['samma-klient', 'tredje'])

  tredje.stoppa()
  hugosStröm.stoppa()
})

// Kalkylark har en egen strömkod med samma klient-id ur deltagarhändelsen.
test('ett upptaget klient-id nekas också i Kalkylark', async (t) => {
  const s = await startaAuth()
  t.after(s.stäng)
  const hugo = await s.loggaIn()
  const anna = await s.loggaIn('test-anna@example.org')

  const skapad = await s.json('/api/ark', {
    ...jsonInit({ titel: 'Delad bok' }, 'POST'),
    headers: { 'content-type': 'application/json', cookie: hugo.cookie },
  })
  assert.equal(skapad.svar.status, 201)
  const stig = `/api/ark/${skapad.data.id}/strom?klient=samma-klient`

  const hugosStröm = öppna(s.bas, stig, hugo.cookie)
  await vänta(150)
  const annasStröm = öppna(s.bas, stig, anna.cookie)
  await annasStröm.klar
  assert.match(annasStröm.händelser.join(''), /upptaget/)
  await vänta(150)
  assert.equal(hugosStröm.ärStängd(), false, 'Hugos ström ska fortfarande vara öppen')
  hugosStröm.stoppa()
})

test('samma användare får återansluta med samma klient-id', async (t) => {
  const s = await startaAuth()
  t.after(s.stäng)
  const hugo = await s.loggaIn()
  const skapad = await s.json('/api/dokument', {
    ...jsonInit({ titel: 'Egen' }, 'POST'),
    headers: { 'content-type': 'application/json', cookie: hugo.cookie },
  })
  const stig = `/api/dokument/${skapad.data.id}/strom?klient=samma-klient`

  const första = öppna(s.bas, stig, hugo.cookie)
  await vänta(150)
  const andra = öppna(s.bas, stig, hugo.cookie)
  await vänta(150)
  assert.match(andra.händelser.join(''), /valkommen/)
  assert.ok(!andra.händelser.join('').includes('upptaget'))
  await första.klar
  assert.equal(första.ärStängd(), true, 'den gamla anslutningen ersätts')
  andra.stoppa()
})
