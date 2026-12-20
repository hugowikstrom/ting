import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

function medTimeout(löfte, ms = 3000) {
  return Promise.race([
    löfte,
    new Promise((_, fel) => setTimeout(() => fel(new Error('Tidsgräns')), ms)),
  ])
}

function skapaStrömläsare(svar) {
  const reader = svar.body.getReader()
  const dekoder = new TextDecoder()
  let buffer = ''
  const kö = []

  async function nästa() {
    while (!kö.length) {
      const { value, done } = await reader.read()
      if (done) return null
      buffer += dekoder.decode(value, { stream: true })
      let index
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, index)
        buffer = buffer.slice(index + 2)
        const händelse = {}
        for (const rad of block.split('\n')) {
          if (rad.startsWith('event: ')) händelse.event = rad.slice(7)
          else if (rad.startsWith('data: ')) {
            try {
              händelse.data = JSON.parse(rad.slice(6))
            } catch {
              händelse.data = null
            }
          }
        }
        if (händelse.event) kö.push(händelse)
      }
    }
    return kö.shift()
  }

  return {
    nästa: () => medTimeout(nästa()),
    stäng: () => reader.cancel().catch(() => {}),
  }
}

async function öppnaStröm(bas, cookie, rum, klient) {
  const svar = await fetch(`${bas}/api/moten/${rum}/strom?klient=${klient}`, {
    headers: { cookie, accept: 'text/event-stream' },
  })
  assert.equal(svar.status, 200)
  assert.match(svar.headers.get('content-type'), /text\/event-stream/)
  return skapaStrömläsare(svar)
}

async function väntaPå(läsare, event, { till = 3000 } = {}) {
  const slut = Date.now() + till
  while (Date.now() < slut) {
    const post = await läsare.nästa()
    if (!post) break
    if (post.event === event) return post
  }
  throw new Error(`Saknar event ${event}`)
}

test('två deltagare får välkomst, närvaro, signal och chatt', async () => {
  const s = await startaAuth()
  const strömmar = []
  try {
    const inloggad = await s.loggaIn()
    const cookie = inloggad.cookie
    const rum = await s.json('/api/moten', {
      ...jsonInit({ namn: 'Projektmöte' }, 'POST'),
      headers: { 'content-type': 'application/json', cookie },
    })
    assert.equal(rum.svar.status, 201)
    const rumId = rum.data.rum.id

    const klient1 = randomUUID()
    const klient2 = randomUUID()
    const ett = await öppnaStröm(s.bas, cookie, rumId, klient1)
    strömmar.push(ett)
    const välkomst1 = await väntaPå(ett, 'valkommen')
    assert.equal(välkomst1.data.klientId, klient1)
    assert.equal(välkomst1.data.rum.id, rumId)

    const två = await öppnaStröm(s.bas, cookie, rumId, klient2)
    strömmar.push(två)
    const välkomst2 = await väntaPå(två, 'valkommen')
    assert.equal(välkomst2.data.deltagare.length, 2)
    await väntaPå(ett, 'deltagare')

    const signal = await s.json(`/api/moten/${rumId}/signal`, {
      ...jsonInit({
        fran: klient1,
        till: klient2,
        typ: 'erbjudande',
        data: { sdp: 'test' },
      }, 'POST'),
      headers: { 'content-type': 'application/json', cookie },
    })
    assert.equal(signal.svar.status, 202)
    const mottagen = await väntaPå(två, 'signal')
    assert.equal(mottagen.data.fran, klient1)
    assert.equal(mottagen.data.data.sdp, 'test')

    const chatt = await s.json(`/api/moten/${rumId}/chatt`, {
      ...jsonInit({ fran: klient1, text: 'Hej alla' }, 'POST'),
      headers: { 'content-type': 'application/json', cookie },
    })
    assert.equal(chatt.svar.status, 201)
    const chattEvent = await väntaPå(två, 'chatt')
    assert.equal(chattEvent.data.meddelande.text, 'Hej alla')

    const medie = await s.json(`/api/moten/${rumId}/media`, {
      ...jsonInit({ fran: klient1, kamera: false, mikrofon: false }, 'POST'),
      headers: { 'content-type': 'application/json', cookie },
    })
    assert.equal(medie.svar.status, 200)

    const lämna = await s.json(`/api/moten/${rumId}/lamna`, {
      ...jsonInit({ fran: klient2 }, 'POST'),
      headers: { 'content-type': 'application/json', cookie },
    })
    assert.equal(lämna.svar.status, 204)
    // Föregående medieuppdatering kan ha lämnat en deltagarlista i kön.
    let kvar = await väntaPå(ett, 'deltagare')
    while (kvar.data.deltagare.length !== 1) {
      kvar = await väntaPå(ett, 'deltagare')
    }
    assert.equal(kvar.data.deltagare.length, 1)
  } finally {
    for (const ström of strömmar) await ström.stäng()
    await s.stäng()
  }
})

test('ogiltiga signaler och okända rum avvisas', async () => {
  const s = await startaAuth()
  try {
    const inloggad = await s.loggaIn()
    const cookie = inloggad.cookie
    const rum = await s.json('/api/moten', {
      ...jsonInit({ namn: 'Rum' }, 'POST'),
      headers: { 'content-type': 'application/json', cookie },
    })
    const rumId = rum.data.rum.id
    const okänd = randomUUID()

    const utanDeltagare = await s.json(`/api/moten/${rumId}/signal`, {
      ...jsonInit({
        fran: okänd,
        till: okänd,
        typ: 'erbjudande',
        data: {},
      }, 'POST'),
      headers: { 'content-type': 'application/json', cookie },
    })
    assert.equal(utanDeltagare.svar.status, 410)

    const felTyp = await s.json(`/api/moten/${rumId}/chatt`, {
      ...jsonInit({ fran: okänd, text: 'Hej' }, 'POST'),
      headers: { 'content-type': 'application/json', cookie },
    })
    assert.equal(felTyp.svar.status, 410)

    const okäntRum = await fetch(`${s.bas}/api/moten/${randomUUID()}/strom?klient=${okänd}`, {
      headers: { cookie },
    })
    assert.equal(okäntRum.status, 404)
  } finally {
    await s.stäng()
  }
})

test('mötesåtgärder följer kontot och återanslutningen överlever att den gamla strömmen stängs', async () => {
  const s = await startaAuth()
  const strömmar = []
  try {
    const { cookie } = await s.loggaIn()
    const annan = await s.loggaIn('test-anna@example.org')
    assert.ok(annan.cookie)
    const post = (stig, kropp, session = cookie) => s.json('/api/moten' + stig, {
      ...jsonInit(kropp, 'POST'),
      headers: { 'content-type': 'application/json', cookie: session },
    })
    const { data } = await post('', { namn: 'Två flikar' })
    const id = data.rum.id
    const fran = randomUUID()
    for (let i = 0; i < 2; i++) {
      const ström = await öppnaStröm(s.bas, cookie, id, fran)
      strömmar.push(ström)
      await väntaPå(ström, 'valkommen')
      assert.equal((await post('/' + id + '/media', { fran, kamera: true })).svar.status, 200)
      assert.equal((await post('/' + id + '/media', { fran, kamera: false }, annan.cookie)).svar.status, 403)
    }
  } finally {
    for (const ström of strömmar) await ström.stäng()
    await s.stäng()
  }
})
