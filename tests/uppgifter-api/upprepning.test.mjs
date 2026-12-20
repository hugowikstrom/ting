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

test('en månadsuppgift den 31:a hamnar på den 31:a igen efter en kort månad', async () => {
  const m = await miljö()
  try {
    let uppgift = (await m.skapa({
      titel: 'Månadsrapport', forfaller: '2026-01-31', upprepning: { typ: 'manad' },
    })).data.uppgift
    const datum = [uppgift.forfaller]
    for (let varv = 0; varv < 4; varv += 1) {
      const sparad = await m.spara(uppgift, { klar: true })
      const nästaId = sparad.data.uppgift.nastaId
      assert.ok(nästaId, 'nästa förekomst skapas')
      uppgift = (await m.alla()).find((u) => u.id === nästaId)
      datum.push(uppgift.forfaller)
    }
    assert.deepEqual(datum, [
      '2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31',
    ])
  } finally {
    await m.s.stäng()
  }
})

test('en årsuppgift den 29 februari återvänder till den 29:e nästa skottår', async () => {
  const m = await miljö()
  try {
    let uppgift = (await m.skapa({
      titel: 'Skottdagsfest', forfaller: '2028-02-29', upprepning: { typ: 'ar' },
    })).data.uppgift
    const datum = [uppgift.forfaller]
    for (let varv = 0; varv < 4; varv += 1) {
      const sparad = await m.spara(uppgift, { klar: true })
      uppgift = (await m.alla()).find((u) => u.id === sparad.data.uppgift.nastaId)
      datum.push(uppgift.forfaller)
    }
    assert.deepEqual(datum, [
      '2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29',
    ])
  } finally {
    await m.s.stäng()
  }
})

test('ett nytt förfallodatum flyttar hela serien dit', async () => {
  const m = await miljö()
  try {
    const skapad = (await m.skapa({
      titel: 'Hyran', forfaller: '2026-01-31', upprepning: { typ: 'manad' },
    })).data.uppgift
    const flyttad = (await m.spara(skapad, { forfaller: '2026-02-10' })).data.uppgift
    const klar = await m.spara(flyttad, { klar: true })
    const nästa = (await m.alla()).find((u) => u.id === klar.data.uppgift.nastaId)
    assert.equal(nästa.forfaller, '2026-03-10')
  } finally {
    await m.s.stäng()
  }
})

test('underuppgifter skyddar trädet och återkommer med rätt föräldrar', async () => {
  const m = await miljö()
  try {
    const delmoment = [
      { id: 'a', text: 'Planera' },
      { id: 'b', text: 'Boka', foralderId: 'a' },
      { id: 'c', text: 'Tåg', foralderId: 'b' },
      { id: 'd', text: 'Båt', foralderId: 'b', klar: true },
    ]
    const { data: { uppgift } } = await m.skapa({
      titel: 'Resa', delmoment, forfaller: '2026-11-02', upprepning: { typ: 'vecka' },
    })
    for (const foralderId of ['a', 'c', 'saknas']) {
      const fel = await m.spara(uppgift, { delmoment: [{ ...delmoment[0], foralderId }, ...delmoment.slice(1)] })
      assert.equal(fel.svar.status, 400)
    }
    const dubbel = await m.spara(uppgift, { delmoment: [...delmoment, delmoment[0]] })
    assert.equal(dubbel.svar.status, 400)
    assert.equal(uppgift.klar, false)
    delmoment[2].klar = true
    const klar = (await m.spara(uppgift, { delmoment })).data.uppgift
    assert.ok(klar.klar && klar.klarDatum && klar.delmoment.every(d => d.klar))
    const nästa = (await m.alla()).find(u => u.id === klar.nastaId).delmoment
    assert.ok(nästa.every(d => !d.klar))
    assert.equal(nästa[1].foralderId, nästa[0].id)
    assert.equal(nästa[2].foralderId, nästa[1].id)
    delmoment[3].klar = false
    const öppnad = (await m.spara(klar, { delmoment })).data.uppgift
    assert.equal(öppnad.klar, false)
    assert.equal(öppnad.delmoment[0].klar, false)
  } finally {
    await m.s.stäng()
  }
})
