// Företag i katalogen: sammanställning, filtrering och urvalsexport.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

async function miljö() {
  const s = await startaAuth()
  const inloggad = await s.loggaIn()
  const headers = { 'content-type': 'application/json', cookie: inloggad.cookie }
  const skapa = async (data) => (await s.json('/api/kontakter', {
    ...jsonInit(data, 'POST'), headers,
  })).data.kontakt
  // vCard är text, inte JSON: hjälpmodulens json() duger inte här.
  const text = async (stig) => (await fetch(s.bas + stig, { headers })).text()
  return { s, headers, skapa, text }
}

test('företagen sammanställs med antal, och stavningen som används av flest vinner', async () => {
  const m = await miljö()
  try {
    await m.skapa({ namn: 'Alfa Ett', epost: 'a1@example.org', foretag: 'Nattviken AB' })
    await m.skapa({ namn: 'Alfa Två', epost: 'a2@example.org', foretag: 'Nattviken AB' })
    await m.skapa({ namn: 'Alfa Tre', epost: 'a3@example.org', foretag: 'nattviken ab' })
    await m.skapa({ namn: 'Beta Ett', epost: 'b1@example.org', foretag: 'Öhmans' })
    await m.skapa({ namn: 'Utan', epost: 'u@example.org' })

    const svar = await m.s.json('/api/personer/foretag', { headers: m.headers })
    assert.equal(svar.svar.status, 200)
    assert.deepEqual(svar.data.foretag, [
      { namn: 'Nattviken AB', antal: 3 },
      { namn: 'Öhmans', antal: 1 },
    ])
  } finally {
    await m.s.stäng()
  }
})

test('ett företag kan filtreras fram, oavsett versaler', async () => {
  const m = await miljö()
  try {
    await m.skapa({ namn: 'Alfa Ett', epost: 'a1@example.org', foretag: 'Nattviken AB' })
    await m.skapa({ namn: 'Alfa Tre', epost: 'a3@example.org', foretag: 'nattviken ab' })
    await m.skapa({ namn: 'Beta Ett', epost: 'b1@example.org', foretag: 'Öhmans' })

    const träff = await m.s.json('/api/personer?foretag=NATTVIKEN%20AB', { headers: m.headers })
    assert.equal(träff.data.totalt, 2)
    assert.deepEqual(träff.data.personer.map((p) => p.namn), ['Alfa Ett', 'Alfa Tre'])

    // Ett företag som inte finns ger inga träffar, inte hela katalogen.
    const tomt = await m.s.json('/api/personer?foretag=Saknas', { headers: m.headers })
    assert.equal(tomt.data.totalt, 0)
  } finally {
    await m.s.stäng()
  }
})

test('vCard-exporten kan begränsas till ett urval', async () => {
  const m = await miljö()
  try {
    const ett = await m.skapa({ namn: 'Alfa Ett', epost: 'a1@example.org' })
    await m.skapa({ namn: 'Beta Ett', epost: 'b1@example.org' })

    const alla = await m.text('/api/personer/vcard', { headers: m.headers })
    assert.ok(alla.includes('Alfa Ett') && alla.includes('Beta Ett'))

    const urval = await m.text(`/api/personer/vcard?id=${ett.id}`, { headers: m.headers })
    assert.ok(urval.includes('Alfa Ett'))
    assert.ok(!urval.includes('Beta Ett'))

    // Ett ogiltigt id tolkas inte som "alla": urvalet står kvar.
    const skräp = await m.text(`/api/personer/vcard?id=${ett.id}&id=../hemligt`, { headers: m.headers })
    assert.ok(skräp.includes('Alfa Ett') && !skräp.includes('Beta Ett'))
  } finally {
    await m.s.stäng()
  }
})
