import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

async function medKonto(s, epost = 'test-hugo@example.org') {
  const inloggad = await s.loggaIn(epost)
  return { 'content-type': 'application/json', cookie: inloggad.cookie }
}

test('projekt kräver inloggning', async () => {
  const s = await startaAuth()
  try {
    assert.equal((await s.json('/api/projekt')).svar.status, 401)
    const skapa = await s.json('/api/projekt', jsonInit({ titel: 'Objuden' }, 'POST'))
    assert.equal(skapa.svar.status, 401)
  } finally {
    await s.stäng()
  }
})

test('ett projekt kan sparas med POST, som webbläsaren använder när sidan lämnas', async () => {
  const s = await startaAuth()
  try {
    const headers = await medKonto(s)
    const skapat = await s.json('/api/projekt', { ...jsonInit({ titel: 'Beacon' }, 'POST'), headers })
    assert.equal(skapat.svar.status, 201)
    const id = skapat.data.id

    const ändring = jsonInit({ version: 1, titel: 'Ej tillåtet' }, 'POST')
    assert.equal((await s.json(`/api/projekt/${id}`, ändring)).svar.status, 401)
    assert.equal((await s.json(`/api/projekt/${id}/xlsx`)).svar.status, 401)
    assert.equal((await s.json(`/api/projekt/${id}`, {
      ...ändring, headers: { ...headers, origin: 'https://annan.example.org' },
    })).svar.status, 403)

    const sparat = await s.json(`/api/projekt/${id}`, {
      ...jsonInit({ version: 1, titel: 'Sparat på väg ut' }, 'POST'),
      headers,
    })
    assert.equal(sparat.svar.status, 200)
    assert.equal(sparat.data.titel, 'Sparat på väg ut')
    assert.equal(sparat.data.version, 2)
    assert.equal((await s.json(`/api/projekt/${id}/xlsx?version=1`, { headers })).svar.status, 409)

    // Samma versionskontroll som för PUT: en gammal version skriver inte över.
    const gammal = await s.json(`/api/projekt/${id}`, {
      ...jsonInit({ version: 1, titel: 'För sent' }, 'POST'),
      headers,
    })
    assert.equal(gammal.svar.status, 409)
    assert.equal((await s.json(`/api/projekt/${id}`, { headers })).data.titel, 'Sparat på väg ut')

    const utanVersion = await s.json(`/api/projekt/${id}`, { ...jsonInit({ titel: 'Ingen version' }, 'POST'), headers })
    assert.equal(utanVersion.svar.status, 400)
  } finally {
    await s.stäng()
  }
})

test('projektlistan bär läget och en sparning kan inte tömma projektet av misstag', async () => {
  const s = await startaAuth()
  try {
    const headers = await medKonto(s)
    const skapat = await s.json('/api/projekt', {
      ...jsonInit({
        titel: 'Läge',
        uppgifter: [
          { titel: 'A', start: '2020-01-01', slut: '2020-01-02', status: 'klar', framsteg: 100 },
          { titel: 'B', start: '2020-01-03', slut: '2020-01-04' },
        ],
      }, 'POST'),
      headers,
    })
    const trasig = await s.json(`/api/projekt/${skapat.data.id}`, {
      ...jsonInit({ version: 1, uppgifter: 'inte en lista' }),
      headers,
    })
    assert.equal(trasig.svar.status, 200)
    assert.equal(trasig.data.uppgifter.length, 2)

    const lista = await s.json('/api/projekt', { headers })
    const post = lista.data.projekt.find((p) => p.id === skapat.data.id)
    assert.equal(post.klara, 1)
    assert.equal(post.forsenade, 1)
    assert.equal(post.framsteg, 50)
  } finally {
    await s.stäng()
  }
})
