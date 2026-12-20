// Etiketter och klockslag på en uppgift: sanering, sökning och sortering.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

async function miljö() {
  const s = await startaAuth()
  const inloggad = await s.loggaIn('test-hugo@example.org')
  const headers = { 'content-type': 'application/json', cookie: inloggad.cookie }
  const listor = await s.json('/api/uppgifter/listor', { headers })
  const lista = listor.data.listor[0]
  const skapa = (data) => s.json('/api/uppgifter/uppgifter', {
    ...jsonInit({ listaId: lista.id, ...data }, 'POST'), headers,
  })
  const spara = (uppgift, data) => s.json(`/api/uppgifter/uppgifter/${uppgift.id}`, {
    ...jsonInit({
      version: uppgift.version, listaId: uppgift.listaId, titel: uppgift.titel, ...data,
    }), headers,
  })
  const lista_ = async (fråga = '') => (await s.json(`/api/uppgifter${fråga}`, { headers })).data.uppgifter
  return { s, headers, lista, skapa, spara, lista: lista, hämta: lista_ }
}

test('etiketter saneras: fyrkant bort, dubbletter bort, högst tio', async () => {
  const m = await miljö()
  try {
    const skapad = await m.skapa({
      titel: 'Städa',
      etiketter: ['#hemma', 'Hemma', '  väntar på svar  ', '', ...Array.from({ length: 12 }, (_, n) => `e${n}`)],
    })
    assert.equal(skapad.svar.status, 201)
    const etiketter = skapad.data.uppgift.etiketter
    assert.deepEqual(etiketter.slice(0, 2), ['hemma', 'väntar på svar'])
    assert.equal(etiketter.length, 10)
  } finally {
    await m.s.stäng()
  }
})

test('ett klockslag kräver ett förfallodatum och måste vara en riktig tid', async () => {
  const m = await miljö()
  try {
    const med = await m.skapa({ titel: 'Möte', forfaller: '2026-05-04', forfallerTid: '14:30' })
    assert.equal(med.data.uppgift.forfallerTid, '14:30')

    const utanDatum = await m.skapa({ titel: 'Lös', forfallerTid: '14:30' })
    assert.equal(utanDatum.data.uppgift.forfallerTid, null)

    const orimlig = await m.skapa({ titel: 'Fel', forfaller: '2026-05-04', forfallerTid: '24:00' })
    assert.equal(orimlig.data.uppgift.forfallerTid, null)

    // Tas datumet bort följer klockslaget med.
    const utan = await m.spara(med.data.uppgift, { forfaller: null, forfallerTid: '14:30' })
    assert.equal(utan.data.uppgift.forfallerTid, null)
  } finally {
    await m.s.stäng()
  }
})

test('samma dag sorteras tidigare klockslag först och uppgifter utan tid sist', async () => {
  const m = await miljö()
  try {
    await m.skapa({ titel: 'Utan tid', forfaller: '2026-05-04' })
    await m.skapa({ titel: 'Eftermiddag', forfaller: '2026-05-04', forfallerTid: '15:00' })
    await m.skapa({ titel: 'Morgon', forfaller: '2026-05-04', forfallerTid: '08:15' })
    const titlar = (await m.hämta()).map((u) => u.titel)
    assert.deepEqual(titlar, ['Morgon', 'Eftermiddag', 'Utan tid'])
  } finally {
    await m.s.stäng()
  }
})

test('sökningen hittar etiketter, och etikettlistan utelämnar klara uppgifter', async () => {
  const m = await miljö()
  try {
    const skapad = await m.skapa({ titel: 'Ring leverantören', etiketter: ['inköp'] })
    await m.skapa({ titel: 'Skriv anbud', etiketter: ['sälj'] })

    assert.deepEqual((await m.hämta('?q=inköp')).map((u) => u.titel), ['Ring leverantören'])
    assert.deepEqual((await m.hämta('?etikett=sälj')).map((u) => u.titel), ['Skriv anbud'])
    assert.deepEqual((await m.hämta('?etikett=saknas')).length, 0)

    const alla = await m.s.json('/api/uppgifter/etiketter', { headers: m.headers })
    assert.deepEqual(alla.data.etiketter, ['inköp', 'sälj'])

    await m.spara(skapad.data.uppgift, { klar: true, etiketter: ['inköp'] })
    const kvar = await m.s.json('/api/uppgifter/etiketter', { headers: m.headers })
    assert.deepEqual(kvar.data.etiketter, ['sälj'])
  } finally {
    await m.s.stäng()
  }
})
