import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from './hjalp.mjs'

test('anonyma sidor omdirigeras och API ger 401', async () => {
  const s = await startaAuth({ demo: true })
  try {
    const sida = await fetch(`${s.bas}/`, { redirect: 'manual' })
    assert.equal(sida.status, 302)
    assert.equal(sida.headers.get('location'), '/inloggning?nasta=%2F')

    const djup = await fetch(`${s.bas}/drive?x=1`, { redirect: 'manual' })
    assert.equal(djup.status, 302)
    assert.match(djup.headers.get('location'), /^\/inloggning\?nasta=%2Fdrive%3Fx%3D1$/)

    const api = await s.json('/api/dokument')
    assert.equal(api.svar.status, 401)
    assert.equal(api.data.fel, 'Inte inloggad')

    const tillgång = await fetch(`${s.bas}/drive/app.js`)
    assert.equal(tillgång.status, 404)

    const inloggning = await fetch(`${s.bas}/inloggning`)
    assert.equal(inloggning.status, 200)
    assert.match(await inloggning.text(), /Logga in/)

    const loginJs = await fetch(`${s.bas}/inloggning/app.js`)
    assert.equal(loginJs.status, 200)

    const status = await s.json('/api/autentisering/status')
    assert.equal(status.svar.status, 200)
    assert.equal(status.data.inloggad, false)
    assert.equal(status.data.demo, true)
  } finally {
    await s.stäng()
  }
})

test('fel lösenord ger 401 och rätt lösenord en HttpOnly-cookie', async () => {
  const s = await startaAuth()
  try {
    const fel = await s.loggaIn('test-hugo@example.org', 'fel-lösenord')
    assert.equal(fel.svar.status, 401)
    assert.equal(fel.data.fel, 'Fel e-post eller lösenord')
    assert.equal(fel.svar.headers.get('set-cookie'), null)

    const ok = await s.loggaIn()
    assert.equal(ok.svar.status, 200)
    assert.equal(ok.data.anvandare.epost, 'test-hugo@example.org')
    assert.equal(ok.data.anvandare.losenordHash, undefined)
    const cookie = ok.svar.headers.get('set-cookie')
    assert.match(cookie, /HttpOnly/)
    assert.match(cookie, /SameSite=Lax/)
    assert.match(cookie, /Path=\//)
    assert.doesNotMatch(cookie, /Secure/)

    const jag = await s.json('/api/autentisering/jag', {
      headers: { cookie: ok.cookie },
    })
    assert.equal(jag.svar.status, 200)
    assert.equal(jag.data.anvandare.namn, 'Test Hugo')

    const ut = await fetch(`${s.bas}/api/autentisering/logga-ut`, {
      method: 'POST',
      headers: { cookie: ok.cookie },
    })
    assert.equal(ut.status, 204)
    assert.match(ut.headers.get('set-cookie'), /Max-Age=0/)

    const efter = await s.json('/api/autentisering/jag', {
      headers: { cookie: ok.cookie },
    })
    assert.equal(efter.svar.status, 401)
  } finally {
    await s.stäng()
  }
})

test('för många inloggningsförsök ger 429', async () => {
  const s = await startaAuth()
  try {
    let sista = null
    for (let försök = 0; försök < 9; försök += 1) {
      sista = await s.loggaIn('okand@example.org', 'fel')
    }
    assert.equal(sista.svar.status, 429)
    assert.ok(Number(sista.svar.headers.get('retry-after')) > 0)
  } finally {
    await s.stäng()
  }
})

test('origin-kontroll stoppar främmande POST', async () => {
  const s = await startaAuth()
  try {
    const svar = await fetch(`${s.bas}/api/autentisering/logga-in`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://frammande.example',
      },
      body: JSON.stringify({
        epost: 'test-hugo@example.org',
        losenord: 'test1234',
      }),
    })
    assert.equal(svar.status, 403)

    const ok = await fetch(`${s.bas}/api/autentisering/logga-in`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: s.bas,
      },
      body: JSON.stringify({
        epost: 'test-hugo@example.org',
        losenord: 'test1234',
      }),
    })
    assert.equal(ok.status, 200)
  } finally {
    await s.stäng()
  }
})

test('nya kommentarer stämplas med sessionens användare och gamla bevaras', async () => {
  const s = await startaAuth()
  try {
    const hugo = await s.loggaIn('test-hugo@example.org')
    const anna = await s.loggaIn('test-anna@example.org')

    const skapat = await s.json('/api/dokument', {
      ...jsonInit({ titel: 'Kommentarer' }, 'POST'),
      headers: {
        'content-type': 'application/json',
        cookie: hugo.cookie,
      },
    })
    assert.equal(skapat.svar.status, 201)

    const första = await s.json(`/api/dokument/${skapat.data.id}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie: hugo.cookie,
      },
      body: JSON.stringify({
        version: 1,
        titel: 'Kommentarer',
        kommentarer: [{ text: 'Granska' }],
      }),
    })
    assert.equal(första.svar.status, 200)
    const kommentar = första.data.kommentarer[0]
    assert.equal(kommentar.forfattare, 'Test Hugo')

    const andra = await s.json(`/api/dokument/${skapat.data.id}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie: anna.cookie,
      },
      body: JSON.stringify({
        version: första.data.version,
        titel: 'Kommentarer',
        kommentarer: [
          { id: kommentar.id, text: 'Granska igen', forfattare: 'Test Anna' },
        ],
      }),
    })
    assert.equal(andra.svar.status, 200)
    assert.equal(andra.data.kommentarer[0].forfattare, 'Test Hugo')
  } finally {
    await s.stäng()
  }
})
