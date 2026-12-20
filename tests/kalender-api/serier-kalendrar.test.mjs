// Serier med veckodagar och antal, ändring av ett tillfälle eller alla
// följande, flera kalendrar och förhandsgranskning av import.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startaAuth, jsonInit } from '../auth-api/hjalp.mjs'

async function miljö() {
  const s = await startaAuth()
  const { cookie } = await s.loggaIn()
  const headers = { cookie, 'content-type': 'application/json' }
  const skicka = (stig, kropp, metod = 'POST') => s.json(stig, { ...jsonInit(kropp, metod), headers })
  const dagar = async (från, till, titel) => (await s.json(`/api/kalender?fran=${från}&till=${till}`, { headers })).data.handelser
    .filter((h) => h.titel === titel).map((h) => h.startDatum)
  return { s, headers, skicka, dagar }
}

test('ett avbokat tillfälle förblir avbokat när serien dras till en annan dag', async () => {
  const { s, skicka, dagar } = await miljö()
  try {
    const { data } = await skicka('/api/kalender', {
      titel: 'Serie', startDatum: '2026-06-01', upprepning: { typ: 'vecka' }, undantag: ['2026-06-15'],
    })
    const flytt = await skicka('/api/kalender/' + data.handelse.id, { version: 1, startDatum: '2026-06-02', slutDatum: '2026-06-02' }, 'PUT')
    assert.deepEqual(flytt.data.handelse.undantag, ['2026-06-16'])
    assert.deepEqual(await dagar('2026-06-01', '2026-06-30', 'Serie'), ['2026-06-02', '2026-06-09', '2026-06-23', '2026-06-30'])
  } finally {
    await s.stäng()
  }
})

test('veckodagar och antal sparas, listas och flyttas tillsammans', async () => {
  const { s, skicka, dagar } = await miljö()
  try {
    const { svar, data } = await skicka('/api/kalender', {
      titel: 'MOF', startDatum: '2026-03-02', upprepning: { typ: 'vecka', veckodagar: [1, 3, 5], antal: 5 },
    })
    assert.equal(svar.status, 201)
    assert.deepEqual(data.handelse.upprepning, { typ: 'vecka', intervall: 1, slutDatum: null, antal: 5, veckodagar: [1, 3, 5] })
    assert.deepEqual(await dagar('2026-03-01', '2026-03-31', 'MOF'),
      ['2026-03-02', '2026-03-04', '2026-03-06', '2026-03-09', '2026-03-11'])
    // Dras måndagen till tisdagen följer de andra dagarna med.
    const flytt = await skicka('/api/kalender/' + data.handelse.id, { version: 1, startDatum: '2026-03-03', slutDatum: '2026-03-03' }, 'PUT')
    assert.deepEqual(flytt.data.handelse.upprepning.veckodagar, [2, 4, 6])
    // En ändring som inte rör serien behåller den.
    const namn = await skicka('/api/kalender/' + data.handelse.id, { version: 2, titel: 'MOF 2' }, 'PUT')
    assert.deepEqual(namn.data.handelse.upprepning, flytt.data.handelse.upprepning)
    const ics = await (await fetch(s.bas + `/api/kalender/${data.handelse.id}/ics`, { headers: { cookie: (await s.loggaIn()).cookie } })).text()
    assert.match(ics, /RRULE:FREQ=WEEKLY;COUNT=5;BYDAY=TU,TH,SA/)
  } finally {
    await s.stäng()
  }
})

test('ändra bara ett tillfälle: serien får ett undantag och tillfället blir en egen händelse', async () => {
  const { s, skicka, dagar } = await miljö()
  try {
    const { data } = await skicka('/api/kalender', {
      titel: 'Veckomöte', startDatum: '2026-05-04', startTid: '09:00', slutTid: '10:00', plats: 'Rum 1', upprepning: { typ: 'vecka' },
    })
    const id = data.handelse.id
    const fel = await skicka('/api/kalender/' + id, { version: 1, omfattning: 'tillfalle', tillfalle: '2026-05-12', titel: 'x' }, 'PUT')
    assert.equal(fel.svar.status, 400)
    const ändring = await skicka('/api/kalender/' + id, {
      version: 1, omfattning: 'tillfalle', tillfalle: '2026-05-11',
      titel: 'Veckomöte (flyttat)', startDatum: '2026-05-12', slutDatum: '2026-05-12', startTid: '13:00', slutTid: '14:00',
      upprepning: { typ: 'vecka' },
    }, 'PUT')
    assert.equal(ändring.svar.status, 200)
    assert.equal(ändring.data.handelse.upprepning, null)
    assert.equal(ändring.data.handelse.plats, 'Rum 1')
    assert.notEqual(ändring.data.handelse.id, id)
    assert.deepEqual(ändring.data.serie.undantag, ['2026-05-11'])
    assert.equal(ändring.data.serie.version, 2)
    assert.deepEqual(await dagar('2026-05-01', '2026-05-31', 'Veckomöte'), ['2026-05-04', '2026-05-18', '2026-05-25'])
    assert.deepEqual(await dagar('2026-05-01', '2026-05-31', 'Veckomöte (flyttat)'), ['2026-05-12'])
    // En gammal version får inte dela serien en gång till.
    const gammal = await skicka('/api/kalender/' + id, { version: 1, omfattning: 'tillfalle', tillfalle: '2026-05-18', titel: 'y' }, 'PUT')
    assert.equal(gammal.svar.status, 409)
  } finally {
    await s.stäng()
  }
})

test('ändra det här och följande: serien delas, antal och senare undantag följer med', async () => {
  const { s, skicka, dagar } = await miljö()
  try {
    const { data } = await skicka('/api/kalender', {
      titel: 'Kurs', startDatum: '2026-09-01', startTid: '18:00', slutTid: '19:00',
      upprepning: { typ: 'vecka', antal: 8 }, undantag: ['2026-09-08', '2026-10-06'],
    })
    const id = data.handelse.id
    const första = await skicka('/api/kalender/' + id, { version: 1, omfattning: 'foljande', tillfalle: '2026-09-01', titel: 'z' }, 'PUT')
    assert.equal(första.svar.status, 400)
    const delning = await skicka('/api/kalender/' + id, {
      version: 1, omfattning: 'foljande', tillfalle: '2026-09-22',
      titel: 'Kurs, ny lokal', plats: 'Sal B', startDatum: '2026-09-23', slutDatum: '2026-09-23', startTid: '18:30', slutTid: '19:30',
    }, 'PUT')
    assert.equal(delning.svar.status, 200)
    assert.deepEqual(delning.data.serie.upprepning, { typ: 'vecka', intervall: 1, slutDatum: '2026-09-21', antal: 3 })
    assert.deepEqual(delning.data.serie.undantag, ['2026-09-08'])
    assert.deepEqual(delning.data.handelse.upprepning, { typ: 'vecka', intervall: 1, slutDatum: null, antal: 5 })
    assert.deepEqual(delning.data.handelse.undantag, ['2026-10-07'])
    assert.deepEqual(await dagar('2026-09-01', '2026-12-31', 'Kurs'), ['2026-09-01', '2026-09-15'])
    assert.deepEqual(await dagar('2026-09-01', '2026-12-31', 'Kurs, ny lokal'),
      ['2026-09-23', '2026-09-30', '2026-10-14', '2026-10-21'])
  } finally {
    await s.stäng()
  }
})

test('kalendrar kan skapas, byta namn och tas bort; händelserna faller tillbaka på Arbetsytan', async () => {
  const { s, headers, skicka } = await miljö()
  try {
    const start = await s.json('/api/kalender/kalendrar', { headers })
    assert.deepEqual(start.data.kalendrar.map((k) => [k.id, k.namn]), [['arbetsytan', 'Arbetsytan']])
    const ny = await skicka('/api/kalender/kalendrar', { namn: '  Semester och ledighet ', farg: '#188038' })
    assert.equal(ny.svar.status, 201)
    assert.equal(ny.data.kalender.namn, 'Semester och ledighet')
    assert.notEqual(ny.data.kalender.monster, start.data.kalendrar[0].monster)
    assert.equal((await skicka('/api/kalender/kalendrar', { namn: 'semester och ledighet' })).svar.status, 409)
    assert.equal((await skicka('/api/kalender/kalendrar', { namn: ' ' })).svar.status, 400)
    const kid = ny.data.kalender.id

    const h = await skicka('/api/kalender', { titel: 'Ledig', startDatum: '2026-07-01', helaDagen: true, kalender: kid })
    assert.equal(h.data.handelse.kalender, kid)
    const okänd = await skicka('/api/kalender', { titel: 'Okänd', startDatum: '2026-07-01', kalender: 'finns-inte' })
    assert.equal(okänd.data.handelse.kalender, undefined)
    // En ändring som inte nämner kalendern behåller den.
    const ändrad = await skicka('/api/kalender/' + h.data.handelse.id, { version: 1, titel: 'Ledig dag' }, 'PUT')
    assert.equal(ändrad.data.handelse.kalender, kid)

    const bytt = await skicka('/api/kalender/kalendrar/' + kid, { namn: 'Ledigt' }, 'PUT')
    assert.equal(bytt.data.kalender.namn, 'Ledigt')
    assert.equal((await skicka('/api/kalender/kalendrar/arbetsytan', {}, 'DELETE')).svar.status, 400)
    let lista = (await s.json('/api/kalender?fran=2026-07-01&till=2026-07-01', { headers })).data.handelser
    assert.deepEqual(lista.map((p) => p.kalender).sort(), ['arbetsytan', kid].sort())
    assert.equal((await skicka('/api/kalender/kalendrar/' + kid, {}, 'DELETE')).svar.status, 200)
    lista = (await s.json('/api/kalender?fran=2026-07-01&till=2026-07-01', { headers })).data.handelser
    assert.deepEqual(lista.map((p) => p.kalender), ['arbetsytan', 'arbetsytan'])
    // Kalenderlistan får aldrig synas eller gå att nå som en händelse.
    assert.equal((await s.json('/api/kalender/_kalendrar', { headers })).svar.status, 404)
    assert.equal((await s.json('/api/kalender', { headers })).data.handelser.every((p) => p.typ === 'handelse'), true)
    assert.equal((await s.json('/api/kalender/kalendrar')).svar.status, 401)
  } finally {
    await s.stäng()
  }
})

test('förhandsgranskningen sparar inget, pekar ut dubbletter och importerar bara de valda', async () => {
  const { s, headers, skicka, dagar } = await miljö()
  try {
    const text = await readFile(new URL('../fixtures/kalender/google.ics', import.meta.url), 'utf8')
    const ics = { method: 'POST', headers: { ...headers, 'content-type': 'text/calendar' }, body: text }
    const granskning = await s.json('/api/kalender/importera?granska=1', ics)
    assert.equal(granskning.svar.status, 200)
    assert.equal(granskning.data.totalt, 7)
    assert.equal(granskning.data.poster.some((p) => p.dubblett), false)
    assert.equal(granskning.data.poster.find((p) => p.titel === 'Inställd lunch').hoppaÖver, 'Inställd')
    assert.equal((await s.json('/api/kalender', { headers })).data.handelser.some((h) => h.titel === 'Morgonmöte'), false)

    const kal = await skicka('/api/kalender/kalendrar', { namn: 'Från Google' })
    const morgon = granskning.data.poster.filter((p) => p.titel.startsWith('Morgonmöte')).map((p) => p.index)
    const första = await s.json(`/api/kalender/importera?valj=${morgon.join(',')}&kalender=${kal.data.kalender.id}`, ics)
    assert.deepEqual([första.data.skapade, första.data.totalt], [2, 2])
    assert.deepEqual(await dagar('2026-03-16', '2026-03-22', 'Morgonmöte'), ['2026-03-16', '2026-03-20'])
    assert.deepEqual(await dagar('2026-03-16', '2026-03-22', 'Morgonmöte (senare i dag)'), ['2026-03-18'])
    const sparade = (await s.json('/api/kalender?fran=2026-03-16&till=2026-03-22', { headers })).data.handelser
    assert.equal(sparade.every((h) => h.kalender === kal.data.kalender.id), true)

    const igen = await s.json('/api/kalender/importera?granska=1', ics)
    assert.deepEqual(igen.data.poster.filter((p) => p.dubblett).map((p) => p.titel), ['Morgonmöte', 'Morgonmöte (senare i dag)'])

    // tings egen export känns igen när den läses in igen.
    const export_ = await (await fetch(s.bas + '/api/kalender/ics', { headers })).text()
    const egen = await s.json('/api/kalender/importera?granska=1', { ...ics, body: export_ })
    assert.equal(egen.data.poster.length, 2)
    assert.equal(egen.data.poster.every((p) => p.dubblett), true)
  } finally {
    await s.stäng()
  }
})
