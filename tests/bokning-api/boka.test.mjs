import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'
import { nollställTak } from '../../server/bokning.mjs'

// Alla dagar öppna 08:00–17:00 gör proven oberoende av vilken veckodag de
// körs. Framförhållningen sätts till noll så att dagen efter i dag duger.
const ALLA_DAGAR = Object.fromEntries(
  Array.from({ length: 7 }, (_, i) => [i + 1, [{ fran: '08:00', till: '17:00' }]]),
)

function omDagar(antal) {
  const datum = new Date()
  datum.setDate(datum.getDate() + antal)
  const två = (tal) => String(tal).padStart(2, '0')
  return `${datum.getFullYear()}-${två(datum.getMonth() + 1)}-${två(datum.getDate())}`
}

async function medKonto(s, epost = 'test-hugo@example.org') {
  const inloggad = await s.loggaIn(epost)
  return { ...inloggad, headers: { cookie: inloggad.cookie } }
}

async function skapaTyp(s, headers, extra = {}) {
  const svar = await s.json('/api/bokning/typer', {
    ...jsonInit({
      namn: 'Samtal 30',
      beskrivning: 'Ett kort samtal.',
      langd: 30,
      dagar: ALLA_DAGAR,
      framforhallningTimmar: 0,
      horisontDagar: 30,
      ...extra,
    }, 'POST'),
    headers: { 'content-type': 'application/json', ...headers },
  })
  assert.equal(svar.svar.status, 201, JSON.stringify(svar.data))
  return svar.data.bokningstyp
}

test('en bokningstyp kan skapas, delas och bokas utan inloggning', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const typ = await skapaTyp(s, hugo.headers)
    assert.match(typ.token, /^[0-9a-f-]{36}$/)
    assert.equal(typ.resurser.length, 1)
    assert.equal(typ.resurser[0].id, hugo.data.anvandare.id)

    // Den publika sidan: ingen kaka, ingen session.
    const publik = await s.json(`/api/boka/${typ.token}`)
    assert.equal(publik.svar.status, 200)
    assert.equal(publik.data.bokning.namn, 'Samtal 30')
    assert.equal(publik.data.bokning.langd, 30)
    assert.deepEqual(publik.data.bokning.vardar, [{ namn: 'Test Hugo' }])
    assert.equal(publik.data.bokning.flera, false)

    const dag = omDagar(3)
    const tider = await s.json(`/api/boka/${typ.token}/tider?fran=${dag}&till=${dag}`)
    assert.equal(tider.svar.status, 200)
    const dagen = tider.data.dagar.find((d) => d.datum === dag)
    assert.ok(dagen, 'dagen ska erbjudas')
    assert.equal(dagen.tider[0].tid, '08:00')
    assert.equal(dagen.tider.at(-1).tid, '16:30')
    assert.match(dagen.tider[0].instans, /^\d{4}-\d{2}-\d{2}T08:00:00[+-]\d{2}:\d{2}$|Z$/)

    const bokad = await s.json(`/api/boka/${typ.token}/boka`, jsonInit({
      namn: 'Kim Extern',
      epost: 'kim@example.net',
      meddelande: 'Ses då.',
      datum: dag,
      tid: '10:00',
      tidszon: 'Europe/Lisbon',
    }, 'POST'))
    assert.equal(bokad.svar.status, 201, JSON.stringify(bokad.data))
    assert.ok(bokad.data.nyckel && bokad.data.nyckel.length >= 40)
    assert.equal(bokad.data.bokning.tid, '10:00')
    assert.equal(bokad.data.bokning.status, 'bokad')
    assert.match(bokad.data.ics, /BEGIN:VCALENDAR/)
    assert.match(bokad.data.ics, /ATTENDEE;RSVP=FALSE:mailto:kim@example.net/)
    assert.match(bokad.data.ics, /ORGANIZER:mailto:test-hugo@example.org/)

    // Mötet ska ligga i ägarens kalender.
    const kalender = await s.json(`/api/kalender?fran=${dag}&till=${dag}`, { headers: hugo.headers })
    const händelse = kalender.data.handelser.find((h) => h.startTid === '10:00')
    assert.ok(händelse, 'bokningen ska ligga i kalendern')
    assert.equal(händelse.titel, 'Samtal 30 — Kim Extern')
    assert.equal(händelse.slutTid, '10:30')
    assert.equal(händelse.skapadAv, hugo.data.anvandare.id)
    assert.match(händelse.beskrivning, /kim@example\.net/)

    // Och tiden ska inte längre erbjudas.
    const efter = await s.json(`/api/boka/${typ.token}/tider?fran=${dag}&till=${dag}`)
    const kvar = efter.data.dagar.find((d) => d.datum === dag).tider.map((t) => t.tid)
    assert.ok(!kvar.includes('10:00'), 'den bokade tiden ska vara borta')

    // Samma tid igen ska nekas.
    const igen = await s.json(`/api/boka/${typ.token}/boka`, jsonInit({
      namn: 'Annan', epost: 'annan@example.net', datum: dag, tid: '10:00',
    }, 'POST'))
    assert.equal(igen.svar.status, 409)
  } finally {
    await s.stäng()
  }
})

test('en upptagen tid i kalendern erbjuds inte', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const dag = omDagar(4)
    await s.json('/api/kalender', {
      ...jsonInit({
        titel: 'Internt möte',
        startDatum: dag,
        startTid: '09:00',
        slutDatum: dag,
        slutTid: '10:00',
      }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    const typ = await skapaTyp(s, hugo.headers)
    const tider = await s.json(`/api/boka/${typ.token}/tider?fran=${dag}&till=${dag}`)
    const kvar = tider.data.dagar.find((d) => d.datum === dag).tider.map((t) => t.tid)
    assert.ok(!kvar.includes('09:00'), '09:00 krockar')
    assert.ok(!kvar.includes('09:30'), '09:30 krockar')
    assert.ok(kvar.includes('08:00'))
    assert.ok(kvar.includes('10:00'))
  } finally {
    await s.stäng()
  }
})

test('en heldagshändelse stänger hela dagen', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const dag = omDagar(5)
    await s.json('/api/kalender', {
      ...jsonInit({ titel: 'Semester', helaDagen: true, startDatum: dag, slutDatum: dag }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    const typ = await skapaTyp(s, hugo.headers)
    const tider = await s.json(`/api/boka/${typ.token}/tider?fran=${dag}&till=${dag}`)
    assert.equal(tider.data.dagar.find((d) => d.datum === dag), undefined)
  } finally {
    await s.stäng()
  }
})

test('paus mellan möten håller tiden runt en bokning fri', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const typ = await skapaTyp(s, hugo.headers, { pausMinuter: 30 })
    const dag = omDagar(6)
    const bokad = await s.json(`/api/boka/${typ.token}/boka`, jsonInit({
      namn: 'Kim', epost: 'kim@example.net', datum: dag, tid: '12:00',
    }, 'POST'))
    assert.equal(bokad.svar.status, 201)
    const tider = await s.json(`/api/boka/${typ.token}/tider?fran=${dag}&till=${dag}`)
    const kvar = tider.data.dagar.find((d) => d.datum === dag).tider.map((t) => t.tid)
    assert.ok(!kvar.includes('11:30'), 'pausen före ska vara spärrad')
    assert.ok(!kvar.includes('12:30'), 'pausen efter ska vara spärrad')
    assert.ok(kvar.includes('11:00'))
    assert.ok(kvar.includes('13:00'))
  } finally {
    await s.stäng()
  }
})

test('framförhållning och horisont begränsar vad som erbjuds', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const typ = await skapaTyp(s, hugo.headers, { framforhallningTimmar: 48, horisontDagar: 5 })
    const tider = await s.json(`/api/boka/${typ.token}/tider`)
    const datum = tider.data.dagar.map((d) => d.datum)
    assert.ok(!datum.includes(omDagar(0)), 'i dag ligger inom framförhållningen')
    assert.ok(!datum.includes(omDagar(1)), 'i morgon ligger inom framförhållningen')
    assert.ok(!datum.includes(omDagar(6)), 'bortom horisonten')
    assert.ok(datum.includes(omDagar(3)))

    // En tid inom framförhållningen ska nekas även om den skickas direkt.
    const nekad = await s.json(`/api/boka/${typ.token}/boka`, jsonInit({
      namn: 'Kim', epost: 'kim@example.net', datum: omDagar(1), tid: '10:00',
    }, 'POST'))
    assert.equal(nekad.svar.status, 409)
  } finally {
    await s.stäng()
  }
})

test('en avstängd bokningstyp går inte att boka', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const typ = await skapaTyp(s, hugo.headers)
    await s.json(`/api/bokning/typer/${typ.id}`, {
      ...jsonInit({ ...typ, aktiv: false }, 'PUT'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    const publik = await s.json(`/api/boka/${typ.token}`)
    assert.equal(publik.svar.status, 410)
    const nekad = await s.json(`/api/boka/${typ.token}/boka`, jsonInit({
      namn: 'Kim', epost: 'kim@example.net', datum: omDagar(3), tid: '10:00',
    }, 'POST'))
    assert.equal(nekad.svar.status, 410)
    // Men den finns kvar hos ägaren.
    const mina = await s.json('/api/bokning/typer', { headers: hugo.headers })
    assert.equal(mina.data.typer.length, 1)
    assert.equal(mina.data.typer[0].aktiv, false)
  } finally {
    await s.stäng()
  }
})

test('avboka och boka om med bokningsnyckeln', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const typ = await skapaTyp(s, hugo.headers)
    const dag = omDagar(7)
    const bokad = await s.json(`/api/boka/${typ.token}/boka`, jsonInit({
      namn: 'Kim', epost: 'kim@example.net', datum: dag, tid: '09:00',
    }, 'POST'))
    const id = bokad.data.bokning.id
    const nyckel = bokad.data.nyckel

    // Fel nyckel ska inte avslöja att bokningen finns.
    const fel = await s.json(`/api/boka/bokning/${id}/visa`, jsonInit({ nyckel: 'x'.repeat(43) }, 'POST'))
    assert.equal(fel.svar.status, 404)
    const utan = await s.json(`/api/boka/bokning/${id}/visa`, jsonInit({}, 'POST'))
    assert.equal(utan.svar.status, 404)

    const visa = await s.json(`/api/boka/bokning/${id}/visa`, jsonInit({ nyckel }, 'POST'))
    assert.equal(visa.svar.status, 200)
    assert.equal(visa.data.bokning.epost, 'kim@example.net')
    assert.equal(visa.data.bokning.bokningstyp.namn, 'Samtal 30')
    assert.equal(visa.data.bokning.nyckel, undefined)
    assert.equal(visa.data.bokning.nyckelHash, undefined)

    const ombokad = await s.json(`/api/boka/bokning/${id}/boka-om`, jsonInit({
      nyckel, datum: dag, tid: '14:00',
    }, 'POST'))
    assert.equal(ombokad.svar.status, 200, JSON.stringify(ombokad.data))
    assert.equal(ombokad.data.bokning.tid, '14:00')

    const kalender = await s.json(`/api/kalender?fran=${dag}&till=${dag}`, { headers: hugo.headers })
    assert.equal(kalender.data.handelser.length, 1)
    assert.equal(kalender.data.handelser[0].startTid, '14:00')

    // Den gamla tiden ska vara ledig igen.
    const tider = await s.json(`/api/boka/${typ.token}/tider?fran=${dag}&till=${dag}`)
    const kvar = tider.data.dagar.find((d) => d.datum === dag).tider.map((t) => t.tid)
    assert.ok(kvar.includes('09:00'))
    assert.ok(!kvar.includes('14:00'))

    const avbokad = await s.json(`/api/boka/bokning/${id}/avboka`, jsonInit({ nyckel, orsak: 'Blev sjuk' }, 'POST'))
    assert.equal(avbokad.svar.status, 200)
    assert.equal(avbokad.data.bokning.status, 'avbokad')
    assert.match(avbokad.data.ics, /METHOD:CANCEL/)
    assert.match(avbokad.data.ics, /STATUS:CANCELLED/)
    assert.match(avbokad.data.ics, /SEQUENCE:2/)

    const tom = await s.json(`/api/kalender?fran=${dag}&till=${dag}`, { headers: hugo.headers })
    assert.equal(tom.data.handelser.length, 0, 'händelsen ska vara borta ur kalendern')

    // Ombokning efter avbokning går inte.
    const sent = await s.json(`/api/boka/bokning/${id}/boka-om`, jsonInit({ nyckel, datum: dag, tid: '15:00' }, 'POST'))
    assert.equal(sent.svar.status, 410)
  } finally {
    await s.stäng()
  }
})

test('två som bokar samma tid samtidigt: bara en lyckas', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const typ = await skapaTyp(s, hugo.headers)
    const dag = omDagar(8)
    const svar = await Promise.all([1, 2].map((n) =>
      s.json(`/api/boka/${typ.token}/boka`, jsonInit({
        namn: `Kim ${n}`, epost: `kim${n}@example.net`, datum: dag, tid: '11:00',
      }, 'POST'))))
    const koder = svar.map((post) => post.svar.status).sort()
    assert.deepEqual(koder, [201, 409], JSON.stringify(svar.map((p) => p.data)))

    const kalender = await s.json(`/api/kalender?fran=${dag}&till=${dag}`, { headers: hugo.headers })
    assert.equal(kalender.data.handelser.length, 1, 'bara ett möte ska ha skapats')
    const bokningar = await s.json(`/api/bokning/typer/${typ.id}/bokningar`, { headers: hugo.headers })
    assert.equal(bokningar.data.bokningar.filter((b) => b.status === 'bokad').length, 1)
  } finally {
    await s.stäng()
  }
})

test('taket per IP stoppar en skur av bokningsförsök', async () => {
  nollställTak()
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const typ = await skapaTyp(s, hugo.headers)
    const koder = []
    for (let n = 0; n < 15; n += 1) {
      const svar = await s.json(`/api/boka/${typ.token}/boka`, jsonInit({
        namn: 'Kim', epost: 'kim@example.net', datum: omDagar(9), tid: '00:15',
      }, 'POST'))
      koder.push(svar.svar.status)
    }
    assert.ok(koder.includes(429), `förväntade 429 bland ${koder.join(',')}`)
  } finally {
    nollställTak()
    await s.stäng()
  }
})
