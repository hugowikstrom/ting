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
    ...jsonInit({ version: uppgift.version, listaId: uppgift.listaId, titel: uppgift.titel, ...data }), headers,
  })
  const alla = async () => (await s.json('/api/uppgifter', { headers })).data.uppgifter
  return { s, headers, lista, skapa, spara, alla }
}

test('en återkommande uppgift som bockas av två gånger ger bara en ny förekomst', async () => {
  const m = await miljö()
  try {
    const skapad = await m.skapa({
      titel: 'Veckorapport', forfaller: '2026-11-02', upprepning: { typ: 'vecka' },
    })
    const klar = await m.spara(skapad.data.uppgift, { klar: true })
    assert.equal(klar.svar.status, 200)
    assert.equal((await m.alla()).length, 2)

    // Felklick: öppna igen och bocka av en gång till.
    const öppen = await m.spara(klar.data.uppgift, { klar: false })
    const igen = await m.spara(öppen.data.uppgift, { klar: true })
    assert.equal(igen.svar.status, 200)
    const efter = await m.alla()
    assert.equal(efter.length, 2, 'ingen dubblett av nästa förekomst')
    assert.deepEqual(efter.map((u) => u.forfaller).sort(), ['2026-11-02', '2026-11-09'])
  } finally {
    await m.s.stäng()
  }
})

test('nästa förekomst skapas på nytt om den tidigare har tagits bort', async () => {
  const m = await miljö()
  try {
    const skapad = await m.skapa({
      titel: 'Vattna', forfaller: '2026-11-02', upprepning: { typ: 'dag' },
    })
    const klar = await m.spara(skapad.data.uppgift, { klar: true })
    const nästa = (await m.alla()).find((u) => u.id !== skapad.data.uppgift.id)
    await m.s.json(`/api/uppgifter/uppgifter/${nästa.id}`, { method: 'DELETE', headers: m.headers })
    const öppen = await m.spara(klar.data.uppgift, { klar: false })
    await m.spara(öppen.data.uppgift, { klar: true })
    assert.equal((await m.alla()).length, 2)
  } finally {
    await m.s.stäng()
  }
})

test('nästa förekomst behåller delmomenten, obockade', async () => {
  const m = await miljö()
  try {
    const skapad = await m.skapa({
      titel: 'Veckostädning',
      forfaller: '2026-11-02',
      upprepning: { typ: 'vecka', intervall: 2 },
      delmoment: [{ text: 'Dammsug', klar: true }, { text: 'Töm sopor', klar: false }],
    })
    await m.spara(skapad.data.uppgift, { klar: true })
    const nästa = (await m.alla()).find((u) => u.id !== skapad.data.uppgift.id)
    assert.equal(nästa.forfaller, '2026-11-16')
    assert.deepEqual(
      nästa.delmoment.map((d) => [d.text, d.klar]),
      [['Dammsug', false], ['Töm sopor', false]],
    )
    const gamlaId = new Set(skapad.data.uppgift.delmoment.map((d) => d.id))
    assert.ok(nästa.delmoment.every((d) => !gamlaId.has(d.id)), 'delmomenten får egna id:n')
  } finally {
    await m.s.stäng()
  }
})

test('nastaId kan inte sättas utifrån', async () => {
  const m = await miljö()
  try {
    const skapad = await m.skapa({ titel: 'Vanlig', nastaId: 'abc' })
    assert.equal(skapad.data.uppgift.nastaId ?? null, null)
    const sparad = await m.spara(skapad.data.uppgift, { nastaId: skapad.data.uppgift.id })
    assert.equal(sparad.data.uppgift.nastaId ?? null, null)
  } finally {
    await m.s.stäng()
  }
})

test('två samtidiga borttagningar får inte radera sista listan', async () => {
  const { s, headers, lista } = await miljö()
  try {
    const stig = '/api/uppgifter/listor'
    const ny = await s.json(stig, { ...jsonInit({ namn: 'Extra' }, 'POST'), headers })
    const svar = await Promise.all([lista, ny.data.lista].map(({ id }) =>
      s.json(`${stig}/${id}`, { method: 'DELETE', headers })))
    assert.deepEqual(svar.map((r) => r.svar.status).sort(), [204, 409])
  } finally {
    await s.stäng()
  }
})
