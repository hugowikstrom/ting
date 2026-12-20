// Omröstningar, talkö och vad rummets vanliga svar får innehålla.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

function läsare(svar) {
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
          else if (rad.startsWith('data: ')) händelse.data = JSON.parse(rad.slice(6))
        }
        if (händelse.event) kö.push(händelse)
      }
    }
    return kö.shift()
  }
  async function väntaPå(event, villkor = () => true) {
    const slut = Date.now() + 3000
    while (Date.now() < slut) {
      const post = await Promise.race([
        nästa(),
        new Promise((_, fel) => setTimeout(() => fel(new Error(`Saknar event ${event}`)), 3000)),
      ])
      if (!post) break
      if (post.event === event && villkor(post.data)) return post.data
    }
    throw new Error(`Saknar event ${event}`)
  }
  return { väntaPå, stäng: () => reader.cancel().catch(() => {}) }
}

async function miljö(t) {
  const s = await startaAuth()
  const strömmar = []
  t.after(async () => {
    for (const ström of strömmar) await ström.stäng()
    await s.stäng()
  })
  const hugo = (await s.loggaIn()).cookie
  const anna = (await s.loggaIn('test-anna@example.org')).cookie
  const post = (stig, kropp, cookie = hugo) => s.json('/api/moten' + stig, {
    ...jsonInit(kropp, 'POST'),
    headers: { 'content-type': 'application/json', cookie },
  })
  const hämta = (stig, cookie = hugo) => s.json('/api/moten' + stig, { headers: cookie ? { cookie } : {} })
  async function ström(rum, cookie, klient = randomUUID()) {
    const svar = await fetch(`${s.bas}/api/moten/${rum}/strom?klient=${klient}`, {
      headers: { cookie, accept: 'text/event-stream' },
    })
    assert.equal(svar.status, 200)
    const l = läsare(svar)
    strömmar.push(l)
    return { ...l, klient }
  }
  return { s, hugo, anna, post, hämta, ström }
}

test('rummets svar och rumslistan lämnar inte ut chatten', async (t) => {
  const { post, hämta, ström, anna, s } = await miljö(t)
  const { data } = await post('', { namn: 'Lönesamtal' })
  const id = data.rum.id
  assert.equal('chatt' in data.rum, false)
  const värd = await ström(id, undefined ?? (await s.loggaIn()).cookie)
  await värd.väntaPå('valkommen')
  assert.equal((await post(`/${id}/chatt`, { fran: värd.klient, text: 'Bara för oss i rummet' })).svar.status, 201)

  // Anna väntar i väntrummet men är inloggad.
  const gäst = await ström(id, anna)
  await gäst.väntaPå('vantar')
  const ett = await hämta(`/${id}`, anna)
  assert.equal(ett.svar.status, 200)
  assert.equal(ett.data.rum.namn, 'Lönesamtal')
  assert.equal(JSON.stringify(ett.data).includes('Bara för oss'), false)
  const lista = await hämta('', anna)
  assert.equal(JSON.stringify(lista.data).includes('Bara för oss'), false)
  assert.equal(lista.data.moten[0].aktiva, 1)
  assert.equal((await post(`/${id}/chatt`, { fran: gäst.klient, text: 'Hej' }, anna)).svar.status, 410)
  assert.equal((await post(`/${id}/slapp-in`, { fran: gäst.klient, till: gäst.klient }, anna)).svar.status, 410)
  assert.equal((await post(`/${id}/slapp-in`, { fran: värd.klient, till: gäst.klient }, anna)).svar.status, 403)
  assert.equal((await post(`/${id}/omrostning`, { fran: gäst.klient, fraga: 'A?', alternativ: ['a', 'b'] }, anna)).svar.status, 410)

  // Utan inloggning kommer man inte åt något.
  assert.equal((await hämta(`/${id}`, '')).svar.status, 401)
  const utan = await fetch(`${s.bas}/api/moten/${id}/strom?klient=${randomUUID()}`)
  assert.equal(utan.status, 401)
  await utan.body?.cancel()
  // Annas ström får inte tas över med värdens klient-id.
  const kapad = await fetch(`${s.bas}/api/moten/${id}/strom?klient=${värd.klient}`, { headers: { cookie: anna } })
  assert.equal(kapad.status, 403)
  await kapad.body?.cancel()
})

test('omröstning: skapa, rösta, ändra röst, avsluta och resultat i chatten', async (t) => {
  const { post, ström, anna, hugo } = await miljö(t)
  const id = (await post('', { namn: 'Val' })).data.rum.id
  const värd = await ström(id, hugo)
  await värd.väntaPå('valkommen')
  const gäst = await ström(id, anna)
  await gäst.väntaPå('vantar')
  await post(`/${id}/slapp-in`, { fran: värd.klient, till: gäst.klient })
  const insläppt = await gäst.väntaPå('insläppt')
  assert.deepEqual(insläppt.omrostningar, [])

  for (const [kropp, status] of [
    [{ fraga: '', alternativ: ['a', 'b'] }, 400],
    [{ fraga: 'En?', alternativ: ['a'] }, 400],
    [{ fraga: 'Lika?', alternativ: ['Ja', 'ja '] }, 400],
    [{ fraga: 'Många?', alternativ: Array.from({ length: 9 }, (_, i) => `v${i}`) }, 400],
  ]) {
    assert.equal((await post(`/${id}/omrostning`, { fran: värd.klient, ...kropp })).svar.status, status)
  }

  const skapad = await post(`/${id}/omrostning`, {
    fran: gäst.klient, fraga: 'När ses vi nästa gång? <b>🌿</b>', alternativ: ['Tisdag', 'Onsdag', ' '],
  }, anna)
  assert.equal(skapad.svar.status, 201)
  const omr = skapad.data.omrostning
  assert.equal(omr.alternativ.length, 2)
  assert.equal(omr.fraga, 'När ses vi nästa gång? <b>🌿</b>')
  const [tisdag, onsdag] = omr.alternativ.map((alt) => alt.id)
  await värd.väntaPå('omrostning', (d) => d.omrostning.id === omr.id)

  // Två val i en omröstning med ett val avvisas, liksom okända alternativ.
  assert.equal((await post(`/${id}/rosta`, { fran: värd.klient, omrostning: omr.id, val: [tisdag, onsdag] })).svar.status, 400)
  assert.equal((await post(`/${id}/rosta`, { fran: värd.klient, omrostning: omr.id, val: ['nej'] })).svar.status, 400)

  assert.equal((await post(`/${id}/rosta`, { fran: värd.klient, omrostning: omr.id, val: [tisdag] })).svar.status, 200)
  // Samma konto i en andra flik ändrar sin röst i stället för att rösta två gånger.
  const flik = await ström(id, hugo)
  const välkomst = await flik.väntaPå('valkommen')
  assert.deepEqual(välkomst.omrostningar[0].minRost, [tisdag])
  await post(`/${id}/rosta`, { fran: flik.klient, omrostning: omr.id, val: [onsdag] })
  const hosGäst = await gäst.väntaPå('omrostning', (d) => d.omrostning.alternativ[1].antal === 1)
  assert.equal(hosGäst.omrostning.rostande, 1)
  assert.equal(hosGäst.omrostning.alternativ[0].antal, 0)
  assert.deepEqual(hosGäst.omrostning.minRost, [], 'andras röster avslöjas inte')
  assert.equal(JSON.stringify(hosGäst).includes('roster'), false)

  await post(`/${id}/rosta`, { fran: gäst.klient, omrostning: omr.id, val: [onsdag] }, anna)

  // Bara den som startade omröstningen eller värden får avsluta.
  const tredje = await post(`/${id}/omrostning`, { fran: värd.klient, fraga: 'Värdens?', alternativ: ['a', 'b'] })
  assert.equal((await post(`/${id}/avsluta-omrostning`, { fran: gäst.klient, omrostning: tredje.data.omrostning.id }, anna)).svar.status, 403)
  const slut = await post(`/${id}/avsluta-omrostning`, { fran: värd.klient, omrostning: omr.id })
  assert.equal(slut.svar.status, 200)
  assert.ok(slut.data.omrostning.avslutad)
  const rad = await gäst.väntaPå('chatt')
  assert.equal(rad.meddelande.text, 'Omröstning: När ses vi nästa gång? <b>🌿</b> — Tisdag: 0, Onsdag: 2 (2 röstande)')
  assert.equal((await post(`/${id}/rosta`, { fran: värd.klient, omrostning: omr.id, val: [tisdag] })).svar.status, 409)
  assert.equal((await post(`/${id}/avsluta-omrostning`, { fran: värd.klient, omrostning: omr.id })).svar.status, 409)
})

test('talkön följer ordningen händerna räcktes upp i', async (t) => {
  const { post, ström, anna, hugo } = await miljö(t)
  const id = (await post('', { namn: 'Kö' })).data.rum.id
  const gäst = await ström(id, anna)
  await gäst.väntaPå('valkommen')
  const värd = await ström(id, hugo)
  await värd.väntaPå('valkommen')
  await post(`/${id}/media`, { fran: värd.klient, handUppe: true })
  await new Promise((klar) => setTimeout(klar, 5))
  const svar = await post(`/${id}/media`, { fran: gäst.klient, handUppe: true }, anna)
  const [a, h] = svar.data.deltagare
  assert.ok(h.handSedan < a.handSedan)
  // En upprepad statusrad flyttar inte fram någon i kön.
  const igen = await post(`/${id}/media`, { fran: värd.klient, handUppe: true, kamera: false })
  assert.equal(igen.data.deltagare[1].handSedan, h.handSedan)
  const ned = await post(`/${id}/media`, { fran: värd.klient, handUppe: false })
  assert.equal(ned.data.deltagare[1].handSedan, null)
})
