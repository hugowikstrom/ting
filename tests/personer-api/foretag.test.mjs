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

test('avdelningsförslag avgränsas per företag och omfattar hela avdelningen oavsett sidstorlek', async () => {
  const m = await miljö()
  try {
    const chef = await m.skapa({ namn: 'Åsa', foretag: 'A', avdelning: 'Sälj' })
    const kollega = await m.skapa({ namn: 'Örjan', foretag: 'a', avdelning: 'sälj', chefId: chef.id })
    await m.skapa({ namn: 'Ali', foretag: 'B', avdelning: 'Sälj' })
    const { data } = await m.s.json('/api/personer?q=s%C3%A4lj&avdelningar=1&limit=1', { headers: m.headers })
    assert.equal(data.personer.length, 1)
    assert.deepEqual(data.avdelningar.find(a => a.foretag.toLowerCase() === 'a').medlemmar.map(p => p.id), [chef.id, kollega.id])
    assert.equal(kollega.chefId, chef.id)
    assert.match(await m.text('/api/personer/vcard'), /ORG:A;Sälj/)
  } finally { await m.s.stäng() }
})

test('chef måste finnas och chefskedjan får inte bli cirkulär', async () => {
  const m = await miljö()
  try {
    const a = await m.skapa({ namn: 'A', foretag: 'AB' })
    const b = await m.skapa({ namn: 'B', foretag: 'AB', chefId: a.id })
    for (const chefId of [a.id, b.id, 'saknas', '../']) {
      const { svar } = await m.s.json('/api/kontakter/' + a.id, {
        ...jsonInit({ version: 1, chefId }, 'PUT'), headers: m.headers,
      })
      assert.equal(svar.status, 400)
    }
  } finally { await m.s.stäng() }
})

test('en borttagen chef hindrar inte gruppbyte på ett befintligt kort', async () => {
  const m = await miljö()
  try {
    const chef = await m.skapa({ namn: 'Chef', foretag: 'AB' })
    const post = await m.skapa({ namn: 'Kim', foretag: 'AB', chefId: chef.id })
    const bort = await m.s.json('/api/kontakter/' + chef.id + '?version=1', { method: 'DELETE', headers: m.headers })
    assert.ok(bort.svar.ok)
    const { svar, data } = await m.s.json('/api/kontakter/' + post.id, {
      ...jsonInit({ version: 1, grupp: 'Kund' }, 'PUT'), headers: m.headers,
    })
    assert.equal(svar.status, 200)
    assert.equal(data.kontakt.chefId, chef.id)
    assert.equal(data.kontakt.grupp, 'Kund')
  } finally { await m.s.stäng() }
})
