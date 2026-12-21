// Passkeys mot API:et. Webbläsarprovet ligger i scripts/e2e-auth.mjs och
// kör samma flöde i Chrome med en virtuell autentiserare.

import { strict as assert } from 'node:assert'
import { after, before, describe, test } from 'node:test'
import { startaAuth } from './hjalp.mjs'
import { skapaAutentiserare } from './autentiserare.mjs'

describe('passkeys', () => {
  let miljö
  let bas
  let origin

  before(async () => {
    miljö = await startaAuth()
    const port = new URL(miljö.bas).port
    // Webbläsare tillåter bara passkeys på https eller localhost, så proven
    // går mot localhost i stället för mot IP-adressen.
    bas = `http://localhost:${port}`
    origin = bas
  })

  after(async () => {
    await miljö.stäng()
  })

  async function anrop(stig, { metod = 'POST', kropp, cookie, egetOrigin } = {}) {
    const svar = await fetch(`${bas}${stig}`, {
      method: metod,
      headers: {
        ...(kropp ? { 'content-type': 'application/json' } : {}),
        ...(metod === 'POST' ? { origin: egetOrigin ?? origin } : {}),
        ...(cookie ? { cookie } : {}),
      },
      ...(kropp ? { body: JSON.stringify(kropp) } : {}),
    })
    let data = null
    try {
      data = svar.status === 204 ? null : await svar.json()
    } catch {
      data = null
    }
    return { svar, data }
  }

  async function loggaIn() {
    const svar = await fetch(`${bas}/api/autentisering/logga-in`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ epost: 'test-hugo@example.org', losenord: 'test1234' }),
    })
    const data = await svar.json()
    return { cookie: svar.headers.get('set-cookie').split(';')[0], anvandare: data.anvandare }
  }

  async function registrera(cookie, enhet, namn = 'Telefonen') {
    const start = await anrop('/api/autentisering/passkey/registrera/start', { cookie })
    assert.equal(start.svar.status, 200)
    const svar = enhet.registrera(start.data.challenge)
    return anrop('/api/autentisering/passkey/registrera', {
      cookie,
      kropp: { ...svar, namn },
    })
  }

  test('registrering kräver inloggning', async () => {
    const utan = await anrop('/api/autentisering/passkey/registrera/start')
    assert.equal(utan.svar.status, 401)
    const lista = await anrop('/api/autentisering/passkey', { metod: 'GET' })
    assert.equal(lista.svar.status, 401)
  })

  test('en passkey registreras, listas och loggar in', async () => {
    const { cookie, anvandare } = await loggaIn()
    const enhet = skapaAutentiserare({ rpId: 'localhost', origin })

    const skapad = await registrera(cookie, enhet)
    assert.equal(skapad.svar.status, 201)
    assert.equal(skapad.data.passkey.namn, 'Telefonen')
    assert.equal(skapad.data.passkey.id, enhet.id)
    assert.ok(skapad.data.passkey.skapad > 0)
    assert.equal(skapad.data.passkey.senast, null)

    const lista = await anrop('/api/autentisering/passkey', { metod: 'GET', cookie })
    assert.equal(lista.data.passkeys.length, 1)

    // Inloggning utan session alls.
    const start = await anrop('/api/autentisering/passkey/start')
    assert.equal(start.svar.status, 200)
    assert.equal(start.data.rpId, 'localhost')
    const inne = await anrop('/api/autentisering/passkey/logga-in', {
      kropp: enhet.loggaIn(start.data.challenge, { anvandareId: anvandare.id }),
    })
    assert.equal(inne.svar.status, 200)
    assert.equal(inne.data.anvandare.epost, 'test-hugo@example.org')
    const kakor = inne.svar.headers.getSetCookie()
    assert.ok(kakor.some((k) => k.startsWith('ting_session=')))
    assert.ok(kakor.some((k) => k.startsWith('ting_enhet=')), 'enheten blir ihågkommen')

    // Senast använd fylls i.
    const efter = await anrop('/api/autentisering/passkey', { metod: 'GET', cookie })
    assert.ok(efter.data.passkeys[0].senast > 0)
  })

  // Chromes virtuella autentiserare gör bara ES256, så RS256 — äldre
  // TPM-baserade Windows Hello — provas här mot API:et i stället.
  test('en RS256-nyckel registreras och loggar in', async () => {
    const { cookie, anvandare } = await loggaIn()
    const enhet = skapaAutentiserare({ rpId: 'localhost', origin, alg: 'RS256' })
    const skapad = await registrera(cookie, enhet, 'Windows Hello')
    assert.equal(skapad.svar.status, 201, JSON.stringify(skapad.data))

    const start = await anrop('/api/autentisering/passkey/start')
    const inne = await anrop('/api/autentisering/passkey/logga-in', {
      kropp: enhet.loggaIn(start.data.challenge, { anvandareId: anvandare.id }),
    })
    assert.equal(inne.svar.status, 200, JSON.stringify(inne.data))
    assert.equal(inne.data.anvandare.epost, 'test-hugo@example.org')

    // Och en förfalskad signatur avvisas även med RSA.
    const annan = skapaAutentiserare({ rpId: 'localhost', origin, alg: 'RS256' })
    const nästa = await anrop('/api/autentisering/passkey/start')
    const äkta = enhet.loggaIn(nästa.data.challenge)
    const falsk = annan.loggaIn(nästa.data.challenge)
    const blandad = await anrop('/api/autentisering/passkey/logga-in', {
      kropp: { id: äkta.id, svar: { ...äkta.svar, signature: falsk.svar.signature } },
    })
    assert.equal(blandad.svar.status, 400)
    assert.match(blandad.data.fel, /Signaturen stämmer inte/)

    await anrop('/api/autentisering/passkey/ta-bort', { cookie, kropp: { id: enhet.id } })
  })

  test('challenge går bara att använda en gång', async () => {
    const { cookie } = await loggaIn()
    const enhet = skapaAutentiserare({ rpId: 'localhost', origin })
    await registrera(cookie, enhet, 'Nyckeln')
    const start = await anrop('/api/autentisering/passkey/start')
    const svar = enhet.loggaIn(start.data.challenge)
    const första = await anrop('/api/autentisering/passkey/logga-in', { kropp: svar })
    assert.equal(första.svar.status, 200)
    const andra = await anrop('/api/autentisering/passkey/logga-in', { kropp: svar })
    assert.equal(andra.svar.status, 400)
    assert.match(andra.data.fel, /tog för lång tid/)
  })

  test('fel origin, fel rpId och förfalskad signatur avvisas', async () => {
    const { cookie } = await loggaIn()
    const enhet = skapaAutentiserare({ rpId: 'localhost', origin })
    await registrera(cookie, enhet, 'Provnyckel')

    const fel = []
    for (const [namn, extra] of [
      ['fel origin i klientdatan', { egetOrigin: 'https://angripare.example' }],
      ['fel rpId', { egetRpId: 'angripare.example' }],
      ['ingen användarnärvaro', { flaggor: 0x00 }],
    ]) {
      const start = await anrop('/api/autentisering/passkey/start')
      const svar = await anrop('/api/autentisering/passkey/logga-in', {
        kropp: enhet.loggaIn(start.data.challenge, extra),
      })
      fel.push([namn, svar.svar.status])
    }
    assert.deepEqual(fel.map(([, status]) => status), [400, 400, 400], JSON.stringify(fel))

    // Signaturen bytt mot en annan nyckels.
    const annan = skapaAutentiserare({ rpId: 'localhost', origin })
    const start = await anrop('/api/autentisering/passkey/start')
    const äkta = enhet.loggaIn(start.data.challenge)
    const falsk = annan.loggaIn(start.data.challenge)
    const blandad = await anrop('/api/autentisering/passkey/logga-in', {
      kropp: { id: äkta.id, svar: { ...äkta.svar, signature: falsk.svar.signature } },
    })
    assert.equal(blandad.svar.status, 400)
    assert.match(blandad.data.fel, /Signaturen stämmer inte/)
  })

  test('en räknare som inte går framåt avvisas', async () => {
    const { cookie } = await loggaIn()
    const enhet = skapaAutentiserare({ rpId: 'localhost', origin })
    await registrera(cookie, enhet, 'Räknarnyckel')
    const första = await anrop('/api/autentisering/passkey/start')
    const ok = await anrop('/api/autentisering/passkey/logga-in', {
      kropp: enhet.loggaIn(första.data.challenge),
    })
    assert.equal(ok.svar.status, 200)
    // Samma räknare igen: en kopierad enhet skulle se ut så här.
    const andra = await anrop('/api/autentisering/passkey/start')
    const bakåt = await anrop('/api/autentisering/passkey/logga-in', {
      kropp: enhet.loggaIn(andra.data.challenge, { höjRäknare: false }),
    })
    assert.equal(bakåt.svar.status, 400)
    assert.match(bakåt.data.fel, /räknare/)
  })

  test('userHandle för ett annat konto avvisas', async () => {
    const { cookie } = await loggaIn()
    const enhet = skapaAutentiserare({ rpId: 'localhost', origin })
    await registrera(cookie, enhet, 'Handtagsnyckel')
    const start = await anrop('/api/autentisering/passkey/start')
    const svar = await anrop('/api/autentisering/passkey/logga-in', {
      kropp: enhet.loggaIn(start.data.challenge, { anvandareId: 'nagon-annan' }),
    })
    assert.equal(svar.svar.status, 401)
  })

  test('bara ägaren byter namn på eller tar bort sin passkey', async () => {
    const egen = await loggaIn()
    const enhet = skapaAutentiserare({ rpId: 'localhost', origin })
    const skapad = await registrera(egen.cookie, enhet, 'Min nyckel')
    const id = skapad.data.passkey.id

    const annan = await fetch(`${bas}/api/autentisering/logga-in`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ epost: 'test-anna@example.org', losenord: 'test1234' }),
    })
    const annanCookie = annan.headers.get('set-cookie').split(';')[0]

    const stulen = await anrop('/api/autentisering/passkey/ta-bort', {
      cookie: annanCookie,
      kropp: { id },
    })
    assert.equal(stulen.svar.status, 404)
    const döpt = await anrop('/api/autentisering/passkey/byt-namn', {
      cookie: annanCookie,
      kropp: { id, namn: 'Kapad' },
    })
    assert.equal(döpt.svar.status, 404)

    const eget = await anrop('/api/autentisering/passkey/byt-namn', {
      cookie: egen.cookie,
      kropp: { id, namn: 'Min telefon' },
    })
    assert.equal(eget.data.passkey.namn, 'Min telefon')
    const borta = await anrop('/api/autentisering/passkey/ta-bort', {
      cookie: egen.cookie,
      kropp: { id },
    })
    assert.equal(borta.svar.status, 204)
    const igen = await anrop('/api/autentisering/passkey/ta-bort', {
      cookie: egen.cookie,
      kropp: { id },
    })
    assert.equal(igen.svar.status, 404)
  })

  test('på en ren IP-adress erbjuds passkeys inte', async () => {
    // Webbläsare vägrar WebAuthn på en IP-adress, eftersom rpId måste vara
    // ett domännamn. Servern ska säga det i stället för att svara med en
    // challenge som ändå inte går att använda.
    const status = await fetch(`${miljö.bas}/api/autentisering/status`)
    assert.equal((await status.json()).vagar.passkey, false)
    const svar = await fetch(`${miljö.bas}/api/autentisering/passkey/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: miljö.bas },
      body: '{}',
    })
    assert.equal(svar.status, 400)
    assert.match((await svar.json()).fel, /https/)
  })

  test('säkerhetssidan ligger bakom inloggningen', async () => {
    // Både den rena adressen och filen bakom den ska vara låsta: filen går att
    // be om direkt, och då hjälper det inte att aliaset är skyddat.
    for (const väg of ['/sakerhet', '/sakerhet.html']) {
      const svar = await fetch(bas + väg, { redirect: 'manual' })
      assert.equal(svar.status, 302, väg)
      assert.equal(svar.headers.get('location'),
        '/inloggning?nasta=' + encodeURIComponent(väg), väg)
    }
    const api = await fetch(`${bas}/api/autentisering/sakerhet`)
    assert.equal(api.status, 401)
  })

  test('främmande Origin avvisas på de nya rutterna', async () => {
    const svar = await anrop('/api/autentisering/passkey/start', {
      egetOrigin: 'https://angripare.example',
    })
    assert.equal(svar.svar.status, 403)
  })

  test('ingenting hemligt sparas om en passkey', async () => {
    const { cookie } = await loggaIn()
    const enhet = skapaAutentiserare({ rpId: 'localhost', origin })
    await registrera(cookie, enhet, 'Granskad')
    const { readFile } = await import('node:fs/promises')
    const { join } = await import('node:path')
    const rå = await readFile(join(miljö.dataDir, 'passkeys.json'), 'utf8')
    const sparat = JSON.parse(rå)
    for (const post of Object.values(sparat)) {
      assert.deepEqual(
        Object.keys(post).sort(),
        ['alg', 'anvandareId', 'jwk', 'namn', 'raknare', 'sakerhetskopierad', 'senast', 'skapad', 'transporter'],
      )
      // En publik EC-nyckel har x och y men aldrig d.
      assert.equal(post.jwk.d, undefined)
      assert.equal(post.jwk.kty, 'EC')
    }
    assert.ok(!rå.includes('PRIVATE'))
  })
})
