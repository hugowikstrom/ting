import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skapaAutosparning } from '../../web/kontor/autosparning.js'

function vanta(ms) {
  return new Promise((klar) => setTimeout(klar, ms))
}

function ok(data = {}) {
  return { svar: { ok: true, status: 200 }, data }
}

test('flera ändringar slås ihop till en sparning', async () => {
  const anrop = []
  let n = 0
  const autosparning = skapaAutosparning({
    data: () => ({ n: (n += 1) }),
    spara: async (data) => {
      anrop.push(data)
      return ok({ version: 1 })
    },
    fördröjning: 15,
  })

  autosparning.schemalägg()
  autosparning.schemalägg()
  autosparning.schemalägg()
  await vanta(60)

  assert.equal(anrop.length, 1)
  assert.deepEqual(anrop[0], { n: 1 })
})

test('sparningar körs en i taget', async () => {
  let aktiva = 0
  let maxAktiva = 0
  const autosparning = skapaAutosparning({
    data: () => ({}),
    spara: async () => {
      aktiva += 1
      maxAktiva = Math.max(maxAktiva, aktiva)
      await vanta(25)
      aktiva -= 1
      return ok()
    },
    fördröjning: 5,
  })

  autosparning.schemalägg()
  await vanta(10)
  autosparning.schemalägg()
  await vanta(10)
  await vanta(80)

  assert.equal(maxAktiva, 1)
})

test('409 låser sparningen och rapporteras som konflikt', async () => {
  const statusar = []
  let konflikter = 0
  let anrop = 0
  const autosparning = skapaAutosparning({
    data: () => ({}),
    spara: async () => {
      anrop += 1
      return { svar: { ok: false, status: 409 }, data: { fel: 'Ändrad i annan flik' } }
    },
    påStatus: (status) => statusar.push(status.typ),
    påKonflikt: () => {
      konflikter += 1
    },
    fördröjning: 1,
  })

  autosparning.schemalägg()
  await autosparning.vänta()
  assert.equal(autosparning.ärKonflikt(), true)
  assert.equal(konflikter, 1)
  assert.ok(statusar.includes('konflikt'))

  autosparning.schemalägg()
  await vanta(20)
  assert.equal(anrop, 1)
})

test('ett fel rapporteras och nästa ändring försöker igen', async () => {
  const statusar = []
  let anrop = 0
  const autosparning = skapaAutosparning({
    data: () => ({}),
    spara: async () => {
      anrop += 1
      if (anrop === 1) {
        return { svar: { ok: false, status: 500 }, data: { fel: 'Servern svarade inte' } }
      }
      return ok({ version: 2 })
    },
    påStatus: (status) => statusar.push(status),
    fördröjning: 1,
  })

  autosparning.schemalägg()
  await autosparning.vänta()
  assert.equal(statusar.at(-1).typ, 'fel')
  assert.match(statusar.at(-1).fel.message, /Servern svarade inte/)

  autosparning.schemalägg()
  await autosparning.vänta()
  assert.equal(statusar.at(-1).typ, 'sparat')
  assert.equal(anrop, 2)
})

test('vänta sparar en väntande ändring direkt', async () => {
  let anrop = 0
  const autosparning = skapaAutosparning({
    data: () => ({ väntar: true }),
    spara: async () => {
      anrop += 1
      return ok()
    },
    fördröjning: 60_000,
  })

  autosparning.schemalägg()
  assert.equal(anrop, 0)
  await autosparning.vänta()
  assert.equal(anrop, 1)
  assert.equal(autosparning.harVäntande(), false)
})

test('pagehide sparar en väntande ändring', async () => {
  const lyssnare = {}
  globalThis.window = { addEventListener: (namn, fn) => { lyssnare[namn] = fn } }
  globalThis.document = {
    addEventListener: (namn, fn) => { lyssnare[namn] = fn },
    visibilityState: 'hidden',
  }
  try {
    let anrop = 0
    const autosparning = skapaAutosparning({
      data: () => ({}),
      spara: async () => {
        anrop += 1
        return ok()
      },
      fördröjning: 60_000,
    })
    autosparning.schemalägg()
    lyssnare.pagehide()
    await autosparning.vänta()
    assert.equal(anrop, 1)
  } finally {
    delete globalThis.window
    delete globalThis.document
  }
})

test('ett nätverksfel behålls och försöks igen när sidan är online', async () => {
  const lyssnare = {}
  globalThis.window = { addEventListener: (namn, fn) => { lyssnare[namn] = fn } }
  globalThis.document = {
    addEventListener: (namn, fn) => { lyssnare[namn] = fn },
    visibilityState: 'visible',
  }
  try {
    let anrop = 0
    const autosparning = skapaAutosparning({
      data: () => ({}),
      spara: async () => {
        anrop += 1
        if (anrop === 1) throw new Error('Nätverket är nere')
        return ok({ version: 2 })
      },
      fördröjning: 1,
    })
    autosparning.schemalägg()
    await autosparning.vänta()
    assert.equal(anrop, 1)
    assert.equal(autosparning.harVäntande(), true)

    lyssnare.online()
    await autosparning.vänta()
    assert.equal(anrop, 2)
    assert.equal(autosparning.harVäntande(), false)
  } finally {
    delete globalThis.window
    delete globalThis.document
  }
})

test('data som kastar rapporteras utan att krascha', async () => {
  const statusar = []
  let anrop = 0
  const autosparning = skapaAutosparning({
    data: () => {
      throw new Error('Modellen är inte redo')
    },
    spara: async () => {
      anrop += 1
      return ok()
    },
    påStatus: (status) => statusar.push(status.typ),
    fördröjning: 1,
  })

  autosparning.schemalägg()
  await vanta(20)
  assert.equal(anrop, 0)
  assert.equal(statusar.at(-1), 'fel')
  assert.equal(autosparning.harVäntande(), true)
})

test('stäng tar bort sidans lyssnare', () => {
  globalThis.window = new EventTarget()
  globalThis.document = new EventTarget()
  try {
    let läsningar = 0
    const spar = skapaAutosparning({ data: () => ++läsningar, spara: async () => ok() })
    spar.schemalägg()
    spar.stäng()
    window.dispatchEvent(new Event('pagehide'))
    assert.equal(läsningar, 0)
  } finally {
    delete globalThis.window
    delete globalThis.document
  }
})

test('en nyare lyckad sparning ersätter även ett misslyckat försök i kön', async () => {
  let antal = 0
  const spar = skapaAutosparning({
    data: () => ({}),
    spara: async () => {
      if (++antal === 1) throw new Error('Tillfälligt avbrott')
      return ok()
    },
  })
  spar.schemalägg()
  spar.sparaNu()
  spar.schemalägg()
  await spar.sparaNu()
  assert.equal(spar.harVäntande(), false)
})
