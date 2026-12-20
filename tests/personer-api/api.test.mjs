import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

test('katalogen listar användare utan lösenordshash och söker', async () => {
  const s = await startaAuth()
  try {
    const inloggad = await s.loggaIn()
    const headers = { cookie: inloggad.cookie }

    const personer = await s.json('/api/personer', { headers })
    assert.equal(personer.svar.status, 200)
    assert.equal(personer.data.personer.length, 2)
    assert.ok(personer.data.personer.every((post) => post.losenordHash === undefined))
    assert.ok(personer.data.personer.every((post) => post.initialer))

    const träff = await s.json('/api/personer?q=anna', { headers })
    assert.equal(träff.data.personer.length, 1)
    assert.equal(träff.data.personer[0].epost, 'test-anna@example.org')

    const anvandare = await s.json('/api/anvandare', { headers })
    assert.equal(anvandare.svar.status, 200)
    assert.equal(anvandare.data.anvandare.length, 2)
    assert.ok(anvandare.data.anvandare.every((post) => post.losenordHash === undefined))
  } finally {
    await s.stäng()
  }
})

test('kontakter kan skapas, ändras, sökas och tas bort med version', async () => {
  const s = await startaAuth()
  try {
    const inloggad = await s.loggaIn()
    const headers = { cookie: inloggad.cookie }

    const skapad = await s.json('/api/kontakter', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({
        namn: 'Lars Holm',
        epost: 'lars@example.com',
        foretag: 'Exempel AB',
        titel: 'Inköpschef',
      }),
    })
    assert.equal(skapad.svar.status, 201)
    assert.equal(skapad.data.kontakt.initialer, 'LH')
    const id = skapad.data.kontakt.id

    const dubblett = await s.json('/api/kontakter', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ namn: 'Annan Lars', epost: 'LARS@example.com' }),
    })
    assert.equal(dubblett.svar.status, 409)

    const sök = await s.json('/api/personer?q=exempel', { headers })
    assert.equal(sök.data.personer.length, 1)
    assert.equal(sök.data.personer[0].id, id)

    const ändrad = await s.json(`/api/kontakter/${id}`, {
      ...jsonInit({ version: 1, namn: 'Lars Holm', epost: 'lars@example.com', titel: 'VD' }),
      headers: { 'content-type': 'application/json', ...headers },
    })
    assert.equal(ändrad.svar.status, 200)
    assert.equal(ändrad.data.kontakt.titel, 'VD')
    assert.equal(ändrad.data.kontakt.version, 2)

    const gammal = await s.json(`/api/kontakter/${id}`, {
      ...jsonInit({ version: 1, namn: 'Lars Holm', epost: 'lars@example.com' }),
      headers: { 'content-type': 'application/json', ...headers },
    })
    assert.equal(gammal.svar.status, 409)
    assert.equal(gammal.data.aktuell.version, 2)

    const bort = await s.json(`/api/kontakter/${id}`, {
      method: 'DELETE',
      headers,
    })
    assert.equal(bort.svar.status, 204)

    const saknas = await s.json(`/api/kontakter/${id}`, { headers })
    assert.equal(saknas.svar.status, 404)
  } finally {
    await s.stäng()
  }
})

test('medlem får bara ändra sig själv och admin får ändra alla', async () => {
  const s = await startaAuth()
  try {
    const hugo = await s.loggaIn('test-hugo@example.org')
    const anna = await s.loggaIn('test-anna@example.org')
    const alla = await s.json('/api/anvandare', { headers: { cookie: hugo.cookie } })
    const hugoId = alla.data.anvandare.find((post) => post.epost === 'test-hugo@example.org').id
    const annaId = alla.data.anvandare.find((post) => post.epost === 'test-anna@example.org').id

    const nekad = await s.json(`/api/anvandare/${hugoId}`, {
      ...jsonInit({ version: 1, namn: 'Kapat', epost: 'test-hugo@example.org' }),
      headers: { 'content-type': 'application/json', cookie: anna.cookie },
    })
    assert.equal(nekad.svar.status, 403)

    // Som medlem får Anna ändra sin profil men inte befordra sig själv.
    const egen = await s.json(`/api/anvandare/${annaId}`, {
      ...jsonInit({
        version: 1,
        namn: 'Anna Berg',
        epost: 'test-anna@example.org',
        titel: 'Projektledare',
        roll: 'admin',
      }),
      headers: { 'content-type': 'application/json', cookie: anna.cookie },
    })
    assert.equal(egen.svar.status, 200)
    assert.equal(egen.data.anvandare.titel, 'Projektledare')
    assert.equal(egen.data.anvandare.roll, 'medlem')

    const admin = await s.json(`/api/anvandare/${annaId}`, {
      ...jsonInit({
        version: 2,
        namn: 'Anna Berg',
        epost: 'test-anna@example.org',
        roll: 'admin',
      }),
      headers: { 'content-type': 'application/json', cookie: hugo.cookie },
    })
    assert.equal(admin.svar.status, 200)
    assert.equal(admin.data.anvandare.roll, 'admin')

    const demote = await s.json(`/api/anvandare/${annaId}`, {
      ...jsonInit({
        version: 3,
        namn: 'Anna Berg',
        epost: 'test-anna@example.org',
        roll: 'medlem',
      }),
      headers: { 'content-type': 'application/json', cookie: hugo.cookie },
    })
    assert.equal(demote.svar.status, 200)
    assert.equal(demote.data.anvandare.roll, 'medlem')
  } finally {
    await s.stäng()
  }
})
