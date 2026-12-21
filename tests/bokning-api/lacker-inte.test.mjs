import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'
import { nollställTak } from '../../server/bokning.mjs'

// Den publika bokningssidan nås utan inloggning. Den får visa lediga tider
// och ingenting annat: inga mötestitlar, inga deltagare, ingen plats, ingen
// orsak till att en tid är upptagen, och inget som går att slå upp vidare.
// Provet faller om något av det läcker genom någon av de publika rutterna.

const ALLA_DAGAR = Object.fromEntries(
  Array.from({ length: 7 }, (_, i) => [i + 1, [{ fran: '08:00', till: '17:00' }]]),
)

function omDagar(antal) {
  const datum = new Date()
  datum.setDate(datum.getDate() + antal)
  const två = (tal) => String(tal).padStart(2, '0')
  return `${datum.getFullYear()}-${två(datum.getMonth() + 1)}-${två(datum.getDate())}`
}

const HEMLIGA_ORD = [
  'Hemlig läkartid',
  'Onkologen',
  'Test Anna',
  'test-anna@example.org',
  'Känslig anteckning om utredningen',
]

test('den publika bokningssidan läcker ingenting om ägarens kalender', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const inloggad = await s.loggaIn()
    const headers = { 'content-type': 'application/json', cookie: inloggad.cookie }
    const anvandare = await s.json('/api/anvandare', { headers: { cookie: inloggad.cookie } })
    const anna = anvandare.data.anvandare.find((post) => post.epost === 'test-anna@example.org')

    const dag = omDagar(3)
    const hemlig = await s.json('/api/kalender', {
      ...jsonInit({
        titel: 'Hemlig läkartid',
        startDatum: dag,
        startTid: '09:00',
        slutDatum: dag,
        slutTid: '10:00',
        plats: 'Onkologen',
        beskrivning: 'Känslig anteckning om utredningen',
        deltagare: [anna.id],
        skapaMeet: true,
      }, 'POST'),
      headers,
    })
    assert.equal(hemlig.svar.status, 201)
    const händelse = hemlig.data.handelse

    const typ = await s.json('/api/bokning/typer', {
      ...jsonInit({ namn: 'Samtal 30', langd: 30, dagar: ALLA_DAGAR, framforhallningTimmar: 0 }, 'POST'),
      headers,
    })
    const token = typ.data.bokningstyp.token

    // Två bokningar: den enes uppgifter får inte synas för den andre.
    const första = await s.json(`/api/boka/${token}/boka`, jsonInit({
      namn: 'Kim Extern', epost: 'kim@example.net', meddelande: 'Kims egen text', datum: dag, tid: '11:00',
    }, 'POST'))
    assert.equal(första.svar.status, 201)
    const andra = await s.json(`/api/boka/${token}/boka`, jsonInit({
      namn: 'Robin Annan', epost: 'robin@example.net', datum: dag, tid: '13:00',
    }, 'POST'))
    assert.equal(andra.svar.status, 201)

    const publika = [
      await s.json(`/api/boka/${token}`),
      await s.json(`/api/boka/${token}/tider?fran=${dag}&till=${dag}`),
      await s.json(`/api/boka/${token}/tider`),
      await s.json(`/api/boka/bokning/${första.data.bokning.id}/visa`, jsonInit({ nyckel: första.data.nyckel }, 'POST')),
    ]

    for (const svar of publika) {
      const text = JSON.stringify(svar.data)
      for (const ord of HEMLIGA_ORD) {
        assert.ok(!text.includes(ord), `"${ord}" läckte: ${text.slice(0, 400)}`)
      }
      // Inga id:n som går att slå upp vidare, och inget om mötesrum.
      assert.ok(!text.includes(händelse.id), 'händelsens id läckte')
      assert.ok(!text.includes(händelse.moteRum ?? '\u0000'), 'mötesrummets id läckte')
      assert.ok(!text.includes(anna.id), 'deltagarens id läckte')
      assert.ok(!text.includes('upptagen'), 'upptagen-tid läckte')
      assert.ok(!text.includes('nyckelHash'), 'nyckelns hash läckte')
      assert.ok(!text.includes('skapadAv'), 'skapadAv läckte')
    }

    // Den publika beskrivningen av bokningstypen bär inga interna fält.
    const info = (await s.json(`/api/boka/${token}`)).data.bokning
    for (const fält of ['agare', 'kalender', 'resurser', 'id', 'token', 'maxPerDag', 'dagar']) {
      assert.equal(info[fält], undefined, `${fält} ska inte lämna servern`)
    }

    // Tiderna är bara tider: inga upptagna tider, ingen orsak.
    const tider = (await s.json(`/api/boka/${token}/tider?fran=${dag}&till=${dag}`)).data
    assert.deepEqual(Object.keys(tider).sort(), ['dagar', 'langd', 'tidszon'])
    for (const dagpost of tider.dagar) {
      assert.deepEqual(Object.keys(dagpost).sort(), ['datum', 'tider'])
      for (const tid of dagpost.tider) {
        assert.deepEqual(Object.keys(tid).sort(), ['instans', 'tid'])
      }
    }
    const erbjudna = tider.dagar.find((d) => d.datum === dag).tider.map((t) => t.tid)
    assert.ok(!erbjudna.includes('09:00'), 'den hemliga tiden ska inte erbjudas')
    assert.ok(!erbjudna.includes('11:00'), 'den bokade tiden ska inte erbjudas')

    // Den enes nyckel får inte öppna den andres bokning.
    const fel = await s.json(`/api/boka/bokning/${andra.data.bokning.id}/visa`,
      jsonInit({ nyckel: första.data.nyckel }, 'POST'))
    assert.equal(fel.svar.status, 404)

    const egen = (await s.json(`/api/boka/bokning/${första.data.bokning.id}/visa`,
      jsonInit({ nyckel: första.data.nyckel }, 'POST'))).data
    assert.equal(egen.bokning.namn, 'Kim Extern')
    assert.ok(!JSON.stringify(egen).includes('robin@example.net'), 'den andres e-post läckte')
    assert.ok(!JSON.stringify(egen).includes('Robin Annan'), 'den andres namn läckte')
  } finally {
    await s.stäng()
  }
})

test('inget bokningsanrop släpper igenom en oinloggad till ägarens vyer', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const inloggad = await s.loggaIn()
    const headers = { 'content-type': 'application/json', cookie: inloggad.cookie }
    const typ = await s.json('/api/bokning/typer', {
      ...jsonInit({ namn: 'Samtal', langd: 30, dagar: ALLA_DAGAR }, 'POST'),
      headers,
    })
    const id = typ.data.bokningstyp.id

    for (const stig of [
      '/api/bokning/typer',
      `/api/bokning/typer/${id}`,
      `/api/bokning/typer/${id}/bokningar`,
      '/api/bokning/profil',
      '/api/bokning/resurser',
      '/api/arbetsgrupper',
    ]) {
      const svar = await s.json(stig)
      assert.equal(svar.svar.status, 401, `${stig} ska kräva inloggning`)
    }
  } finally {
    await s.stäng()
  }
})

test('en främmande origin kan inte boka', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const inloggad = await s.loggaIn()
    const typ = await s.json('/api/bokning/typer', {
      ...jsonInit({ namn: 'Samtal', langd: 30, dagar: ALLA_DAGAR, framforhallningTimmar: 0 }, 'POST'),
      headers: { 'content-type': 'application/json', cookie: inloggad.cookie },
    })
    const token = typ.data.bokningstyp.token
    // Ursprungsskyddet i server/ting.mjs körs före all routing och gäller
    // även den publika bokningsvägen.
    const svar = await s.json(`/api/boka/${token}/boka`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://angriparen.example' },
      body: JSON.stringify({ namn: 'Kim', epost: 'kim@example.net', datum: omDagar(3), tid: '10:00' }),
    })
    assert.equal(svar.svar.status, 403)
    assert.equal(svar.data.fel, 'Ogiltig origin')
  } finally {
    await s.stäng()
  }
})
