import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

async function medKonto(s) {
  const inloggad = await s.loggaIn()
  return { ...inloggad, headers: { cookie: inloggad.cookie } }
}

test('kalenderhändelser kan skapas, listas och ändras', async () => {
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const anvandare = await s.json('/api/anvandare', { headers: hugo.headers })
    const anna = anvandare.data.anvandare.find((post) => post.epost === 'test-anna@example.org')

    const skapad = await s.json('/api/kalender', {
      ...jsonInit({
        titel: 'Projektmöte',
        startDatum: '2026-11-05',
        startTid: '10:00',
        slutDatum: '2026-11-05',
        slutTid: '11:00',
        plats: 'Rum 2',
        beskrivning: 'Status och nästa steg.',
        deltagare: [anna.id],
      }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(skapad.svar.status, 201)
    assert.equal(skapad.data.handelse.deltagare.length, 1)
    assert.equal(skapad.data.handelse.deltagare[0].epost, 'test-anna@example.org')
    assert.equal(skapad.data.handelse.moteLank, null)
    assert.equal(skapad.data.handelse.skapadAv, hugo.data.anvandare.id)

    const heldag = await s.json('/api/kalender', {
      ...jsonInit({
        titel: 'Semester',
        helaDagen: true,
        startDatum: '2026-11-06',
        slutDatum: '2026-11-08',
      }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(heldag.svar.status, 201)
    assert.equal(heldag.data.handelse.startTid, null)
    assert.equal(heldag.data.handelse.slutTid, null)
    assert.equal(heldag.data.handelse.slutDatum, '2026-11-08')

    const lista = await s.json('/api/kalender?fran=2026-11-07&till=2026-11-07', {
      headers: hugo.headers,
    })
    assert.equal(lista.data.handelser.length, 1)
    assert.equal(lista.data.handelser[0].titel, 'Semester')

    const ändrad = await s.json(`/api/kalender/${skapad.data.handelse.id}`, {
      ...jsonInit({
        version: 1,
        titel: 'Projektmöte 2',
        startDatum: '2026-11-05',
        startTid: '10:00',
        slutDatum: '2026-11-05',
        slutTid: '11:30',
      }),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(ändrad.svar.status, 200)
    assert.equal(ändrad.data.handelse.titel, 'Projektmöte 2')
    assert.equal(ändrad.data.handelse.version, 2)
    assert.equal(ändrad.data.handelse.deltagare.length, 1)

    const gammal = await s.json(`/api/kalender/${skapad.data.handelse.id}`, {
      ...jsonInit({
        version: 1,
        titel: 'Gammal',
        startDatum: '2026-11-05',
        startTid: '10:00',
        slutDatum: '2026-11-05',
        slutTid: '11:00',
      }),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(gammal.svar.status, 409)
    assert.equal(gammal.data.aktuell.version, 2)

    const bort = await s.json(`/api/kalender/${skapad.data.handelse.id}`, {
      method: 'DELETE',
      headers: hugo.headers,
    })
    assert.equal(bort.svar.status, 204)
  } finally {
    await s.stäng()
  }
})

test('ogiltiga tider avvisas och Meet-rum skapas på begäran', async () => {
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)

    const felTid = await s.json('/api/kalender', {
      ...jsonInit({
        titel: 'Fel',
        startDatum: '2026-11-05',
        startTid: '11:00',
        slutDatum: '2026-11-05',
        slutTid: '10:00',
      }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(felTid.svar.status, 400)

    const felDatum = await s.json('/api/kalender', {
      ...jsonInit({
        titel: 'Fel',
        startDatum: '2026-02-30',
      }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(felDatum.svar.status, 400)

    const medMöte = await s.json('/api/kalender', {
      ...jsonInit({
        titel: 'Distansmöte',
        startDatum: '2026-11-05',
        startTid: '13:00',
        slutDatum: '2026-11-05',
        slutTid: '14:00',
        skapaMeet: true,
      }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(medMöte.svar.status, 201)
    assert.match(medMöte.data.handelse.moteLank, /^\/meet\?rum=/)
    const rumId = medMöte.data.handelse.moteRum

    const rum = await s.json(`/api/moten/${rumId}`, { headers: hugo.headers })
    assert.equal(rum.svar.status, 200)
    assert.equal(rum.data.rum.namn, 'Distansmöte')

    const utanMöte = await s.json(`/api/kalender/${medMöte.data.handelse.id}`, {
      ...jsonInit({
        version: 1,
        titel: 'Distansmöte',
        startDatum: '2026-11-05',
        startTid: '13:00',
        slutDatum: '2026-11-05',
        slutTid: '14:00',
        skapaMeet: false,
      }),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(utanMöte.svar.status, 200)
    assert.equal(utanMöte.data.handelse.moteRum, null)
    assert.equal(utanMöte.data.handelse.moteLank, null)

    const rumKvar = await s.json(`/api/moten/${rumId}`, { headers: hugo.headers })
    assert.equal(rumKvar.svar.status, 200)
  } finally {
    await s.stäng()
  }
})
