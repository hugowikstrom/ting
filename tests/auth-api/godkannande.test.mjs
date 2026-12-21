// Frågan till telefonen: "Logga in på X nu?" Provet reser en egen
// pushmottagare på maskinen, tar emot det riktiga krypterade meddelandet och
// låser upp det med sin egen nyckel — ingenting går ut på nätet.

import { strict as assert } from 'node:assert'
import { after, before, describe, test } from 'node:test'
import { createServer } from 'node:http'
import {
  createDecipheriv,
  createECDH,
  hkdfSync,
  randomBytes,
} from 'node:crypto'
import { startaAuth } from './hjalp.mjs'

// En webbläsares prenumeration, med riktiga nycklar.
function skapaMottagare() {
  const ecdh = createECDH('prime256v1')
  const publik = ecdh.generateKeys()
  const auth = randomBytes(16)
  return {
    p256dh: publik.toString('base64url'),
    auth: auth.toString('base64url'),
    // Oberoende avkodning enligt RFC 8291 — samma steg, skrivna åt andra hållet.
    lasUpp(kropp) {
      const salt = kropp.subarray(0, 16)
      const idlen = kropp.readUInt8(20)
      const avsändare = kropp.subarray(21, 21 + idlen)
      const kryptotext = kropp.subarray(21 + idlen)
      const delad = ecdh.computeSecret(avsändare)
      const info = Buffer.concat([
        Buffer.from('WebPush: info\0', 'utf8'),
        publik,
        avsändare,
      ])
      const ikm = Buffer.from(hkdfSync('sha256', delad, auth, info, 32))
      const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16))
      const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12))
      const dechiffer = createDecipheriv('aes-128-gcm', cek, nonce)
      dechiffer.setAuthTag(kryptotext.subarray(kryptotext.length - 16))
      const klartext = Buffer.concat([
        dechiffer.update(kryptotext.subarray(0, kryptotext.length - 16)),
        dechiffer.final(),
      ])
      // Sista byten är avgränsaren 0x02.
      return JSON.parse(klartext.subarray(0, klartext.length - 1).toString('utf8'))
    },
  }
}

describe('frågan till telefonen', () => {
  let miljö
  let bas
  let origin
  let pushServer
  let pushBas
  const mottagna = []

  before(async () => {
    pushServer = createServer((req, res) => {
      const bitar = []
      req.on('data', (bit) => bitar.push(bit))
      req.on('end', () => {
        mottagna.push({
          stig: req.url,
          huvuden: { ...req.headers },
          kropp: Buffer.concat(bitar),
        })
        res.writeHead(201).end()
      })
    })
    await new Promise((klar) => pushServer.listen(0, '127.0.0.1', klar))
    pushBas = `http://127.0.0.1:${pushServer.address().port}`

    miljö = await startaAuth()
    bas = miljö.bas
    origin = bas
  })

  after(async () => {
    await miljö.stäng()
    await new Promise((klar) => pushServer.close(klar))
  })

  async function anrop(stig, { metod = 'POST', kropp, cookie } = {}) {
    const svar = await fetch(`${bas}${stig}`, {
      method: metod,
      headers: {
        ...(kropp ? { 'content-type': 'application/json' } : {}),
        ...(metod === 'POST' ? { origin } : {}),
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

  async function registreraEnhet(cookie, namn = 'Telefonen') {
    const mottagare = skapaMottagare()
    const svar = await anrop('/api/autentisering/push/registrera', {
      cookie,
      kropp: {
        endpoint: `${pushBas}/push/${randomBytes(8).toString('hex')}`,
        p256dh: mottagare.p256dh,
        auth: mottagare.auth,
        namn,
      },
    })
    return { svar, mottagare }
  }

  test('vägen erbjuds inte utan registrerad enhet', async () => {
    const status = await anrop('/api/autentisering/status', { metod: 'GET' })
    assert.equal(status.data.vagar.godkannande, false)
    const begär = await anrop('/api/autentisering/godkannande/begar', {
      kropp: { epost: 'test-hugo@example.org' },
    })
    assert.equal(begär.svar.status, 200)
    assert.equal(begär.data.finns, false)
    assert.equal(begär.data.id, undefined)
  })

  test('nyckeln och enhetsregistreringen kräver inloggning', async () => {
    const nyckel = await anrop('/api/autentisering/push/nyckel', { metod: 'GET' })
    assert.equal(nyckel.svar.status, 401)
    const enhet = await registreraEnhet(undefined)
    assert.equal(enhet.svar.svar.status, 401)
  })

  test('hela flödet: fråga, krypterad push, godkännande och session', async () => {
    const { cookie } = await miljö.loggaIn()
    const nyckel = await anrop('/api/autentisering/push/nyckel', { metod: 'GET', cookie })
    assert.equal(nyckel.svar.status, 200)
    assert.equal(Buffer.from(nyckel.data.nyckel, 'base64url').length, 65)

    const { svar: skapad, mottagare } = await registreraEnhet(cookie)
    assert.equal(skapad.svar.status, 201)
    assert.equal(skapad.data.enhet.namn, 'Telefonen')

    const status = await anrop('/api/autentisering/status', { metod: 'GET' })
    assert.equal(status.data.vagar.godkannande, true)

    mottagna.length = 0
    const begär = await anrop('/api/autentisering/godkannande/begar', {
      kropp: { epost: 'test-hugo@example.org' },
    })
    assert.equal(begär.data.finns, true)
    assert.match(begär.data.kontrollkod, /^\d{4}$/)
    assert.equal(begär.data.enheter, 1)

    assert.equal(mottagna.length, 1, 'push skickades')
    const push = mottagna[0]
    assert.equal(push.huvuden['content-encoding'], 'aes128gcm')
    assert.match(push.huvuden.authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/)
    const jwt = JSON.parse(Buffer.from(push.huvuden.authorization.split('t=')[1].split('.')[1], 'base64url'))
    assert.equal(jwt.aud, pushBas)
    assert.ok(jwt.exp > Math.floor(Date.now() / 1000))

    const nyttolast = mottagare.lasUpp(push.kropp)
    assert.equal(nyttolast.typ, 'godkannande')
    assert.equal(nyttolast.kontrollkod, begär.data.kontrollkod)
    assert.equal(nyttolast.plats, 'den här datorn')
    assert.ok(nyttolast.webblasare)
    // Hemligheten som löser ut sessionen får aldrig gå via pushtjänsten.
    assert.notEqual(nyttolast.fraga, begär.data.id)
    assert.ok(!push.kropp.toString('latin1').includes(begär.data.id))

    // Telefonen ser frågan och känner igen sig.
    const frågan = await anrop(`/api/autentisering/godkannande/fraga?fraga=${nyttolast.fraga}`, {
      metod: 'GET',
      cookie,
    })
    assert.equal(frågan.svar.status, 200)
    assert.equal(frågan.data.fraga.kontrollkod, begär.data.kontrollkod)
    assert.equal(frågan.data.fraga.status, 'vantar')
    assert.ok(frågan.data.fraga.ip)

    const öppna = await anrop('/api/autentisering/godkannande/oppna', { metod: 'GET', cookie })
    assert.equal(öppna.data.fragor.length, 1)

    // Innan svaret: webbläsaren väntar.
    const väntar = await anrop(`/api/autentisering/godkannande/status?id=${encodeURIComponent(begär.data.id)}`, { metod: 'GET' })
    assert.equal(väntar.data.status, 'vantar')

    const godkänd = await anrop('/api/autentisering/godkannande/svara', {
      cookie,
      kropp: { fraga: nyttolast.fraga, svar: 'godkann' },
    })
    assert.equal(godkänd.data.fraga.status, 'godkand')

    const klar = await anrop(`/api/autentisering/godkannande/status?id=${encodeURIComponent(begär.data.id)}`, { metod: 'GET' })
    assert.equal(klar.data.status, 'godkand')
    assert.equal(klar.data.anvandare.epost, 'test-hugo@example.org')
    const kakor = klar.svar.headers.getSetCookie()
    assert.ok(kakor.some((k) => k.startsWith('ting_session=')))
    assert.ok(kakor.some((k) => k.startsWith('ting_enhet=')))

    // Hemligheten är förbrukad.
    const igen = await anrop(`/api/autentisering/godkannande/status?id=${encodeURIComponent(begär.data.id)}`, { metod: 'GET' })
    assert.equal(igen.data.status, 'okand')
  })

  test('ett nekande spärrar just det försöket', async () => {
    const { cookie } = await miljö.loggaIn()
    mottagna.length = 0
    const begär = await anrop('/api/autentisering/godkannande/begar', {
      kropp: { epost: 'test-hugo@example.org' },
    })
    assert.equal(begär.data.finns, true)
    const enhet = mottagna.at(-1)
    assert.ok(enhet)
    const öppna = await anrop('/api/autentisering/godkannande/oppna', { metod: 'GET', cookie })
    const fraga = öppna.data.fragor[0].fraga

    const nekad = await anrop('/api/autentisering/godkannande/svara', {
      cookie,
      kropp: { fraga, svar: 'neka' },
    })
    assert.equal(nekad.data.fraga.status, 'nekad')

    const status = await anrop(`/api/autentisering/godkannande/status?id=${encodeURIComponent(begär.data.id)}`, { metod: 'GET' })
    assert.equal(status.data.status, 'nekad')
    assert.equal(status.svar.headers.get('set-cookie'), null)

    // Ett senare godkännande av samma fråga ändrar ingenting.
    const ångrat = await anrop('/api/autentisering/godkannande/svara', {
      cookie,
      kropp: { fraga, svar: 'godkann' },
    })
    assert.equal(ångrat.data.fraga.status, 'nekad')
    const efter = await anrop(`/api/autentisering/godkannande/status?id=${encodeURIComponent(begär.data.id)}`, { metod: 'GET' })
    assert.equal(efter.data.status, 'nekad')
  })

  test('ingen annan kan läsa eller svara på frågan', async () => {
    mottagna.length = 0
    await anrop('/api/autentisering/godkannande/begar', { kropp: { epost: 'test-hugo@example.org' } })
    const egen = await miljö.loggaIn()
    const öppna = await anrop('/api/autentisering/godkannande/oppna', { metod: 'GET', cookie: egen.cookie })
    const fraga = öppna.data.fragor[0].fraga

    const annan = await miljö.loggaIn('test-anna@example.org')
    const läst = await anrop(`/api/autentisering/godkannande/fraga?fraga=${fraga}`, {
      metod: 'GET',
      cookie: annan.cookie,
    })
    assert.equal(läst.svar.status, 404)
    const svarat = await anrop('/api/autentisering/godkannande/svara', {
      cookie: annan.cookie,
      kropp: { fraga, svar: 'godkann' },
    })
    assert.equal(svarat.svar.status, 404)
    const utan = await anrop('/api/autentisering/godkannande/svara', { kropp: { fraga, svar: 'godkann' } })
    assert.equal(utan.svar.status, 401)
  })

  test('en okänd hemlighet ger okand, aldrig en session', async () => {
    const svar = await anrop('/api/autentisering/godkannande/status?id=hittepa', { metod: 'GET' })
    assert.equal(svar.data.status, 'okand')
    assert.equal(svar.svar.headers.get('set-cookie'), null)
  })

  test('en enhet går att ta bort, och bara av sin ägare', async () => {
    const egen = await miljö.loggaIn()
    const { svar: skapad } = await registreraEnhet(egen.cookie, 'Plattan')
    const id = skapad.data.enhet.id
    const annan = await miljö.loggaIn('test-anna@example.org')
    const stulen = await anrop('/api/autentisering/push/ta-bort', {
      cookie: annan.cookie,
      kropp: { id },
    })
    assert.equal(stulen.svar.status, 404)
    const borta = await anrop('/api/autentisering/push/ta-bort', {
      cookie: egen.cookie,
      kropp: { id },
    })
    assert.equal(borta.svar.status, 204)
  })
})
