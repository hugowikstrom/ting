// Kalenderfiler som de ser ut när de kommer från andra program. Filerna i
// tests/fixtures/kalender/ är skrivna för hand efter hur Outlook, Google
// Kalender, Apple Kalender och Thunderbird brukar skriva sina exporter.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { genereraICSKatalog, granskaICS, tolkaICS } from '../../server/kalender.mjs'
import { serieTillfällen } from '../../web/kalender/serie.js'
import { startaAuth } from '../auth-api/hjalp.mjs'

async function fil(namn) {
  return readFile(new URL(`../fixtures/kalender/${namn}.ics`, import.meta.url), 'utf8')
}

function hitta(poster, titel) {
  const post = poster.find((p) => p.titel === titel)
  assert.ok(post, `saknar ${titel}`)
  return post
}

test('Outlook: Windows-namn på tidszoner ger rätt svensk tid i stället för att hoppas över', async () => {
  const poster = granskaICS(await fil('outlook'))
  const serie = hitta(poster, 'Avstämning ekonomi')
  assert.equal(serie.felTid, false)
  assert.deepEqual([serie.startDatum, serie.startTid, serie.slutTid], ['2026-03-10', '09:00', '10:00'])
  assert.deepEqual(serie.upprepning, { typ: 'vecka', intervall: 1, slutDatum: '2026-04-28', veckodagar: [2, 4] })
  // Ett tillfälle var avbokat (EXDATE) och ett flyttat (RECURRENCE-ID).
  assert.deepEqual(serie.undantag, ['2026-03-26', '2026-04-07'])
  const flyttad = hitta(poster, 'Avstämning ekonomi (flyttad)')
  assert.deepEqual([flyttad.startDatum, flyttad.startTid, flyttad.upprepning ?? null], ['2026-04-07', '13:00', null])
  assert.equal(serie.beskrivning, 'Dagordning:\n1. Budget, läget\n2. Övrigt; frågor')
  const ny = hitta(poster, 'Samtal med New York')
  assert.deepEqual([ny.startDatum, ny.startTid, ny.slutTid], ['2026-03-23', '14:00', '14:30'])
  const ledning = hitta(poster, 'Ledningsgrupp')
  assert.deepEqual(ledning.upprepning, { typ: 'manad', intervall: 1, slutDatum: null, antal: 6, manadsregel: { ordning: 1, veckodag: 1 } })
  assert.deepEqual(serieTillfällen(ledning.startDatum, ledning.upprepning, '2026-01-01', '2026-12-31'),
    ['2026-01-05', '2026-02-02', '2026-03-02', '2026-04-06', '2026-05-04', '2026-06-01'])
  const semester = hitta(poster, 'Semester')
  assert.deepEqual([semester.helaDagen, semester.startDatum, semester.slutDatum], [true, '2026-07-13', '2026-07-31'])
})

test('Google: veckoserie med BYDAY förblir en serie, ändrat tillfälle dubbleras inte och inställt hoppas över', async () => {
  const poster = granskaICS(await fil('google'))
  const morgon = hitta(poster, 'Morgonmöte')
  assert.deepEqual(morgon.upprepning, { typ: 'vecka', intervall: 1, slutDatum: null, veckodagar: [1, 3, 5] })
  assert.deepEqual(morgon.undantag, ['2026-03-06', '2026-03-18', '2026-04-01'])
  assert.equal(morgon.förenklad, false)
  assert.equal(morgon.beskrivning, 'Kort avstämning. Fet text och en länk: tavlan (https://example.org/tavla)')
  assert.equal(hitta(poster, 'Morgonmöte (senare i dag)').startTid, '10:00')
  const natt = hitta(poster, 'Driftsättning över sommartidsbytet')
  assert.deepEqual([natt.startDatum, natt.startTid, natt.slutDatum, natt.slutTid], ['2026-03-29', '00:00', '2026-03-29', '04:00'])
  assert.equal(natt.plats, 'Serverhallen, plan 2')
  assert.equal(hitta(poster, 'Inställd lunch').hoppaÖver, 'Inställd')
  const styrelse = hitta(poster, 'Styrelsemöte')
  assert.deepEqual(styrelse.upprepning, { typ: 'manad', intervall: 1, slutDatum: '2026-06-15', manadsregel: { ordning: 3, veckodag: 4 } })
  // Sista dagen i månaden från den 31:a: tings månadsserie väljer redan sista dagen i korta månader.
  const bokslut = hitta(poster, 'Månadsbokslut')
  assert.deepEqual(serieTillfällen(bokslut.startDatum, bokslut.upprepning, '2026-01-01', '2026-12-31'),
    ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'])
})

test('Apple: LF-radslut, vikt rad, DURATION och hösttimmen', async () => {
  const poster = granskaICS(await fil('apple'))
  const natt = hitta(poster, 'Nattpass när klockan ställs om 🕑')
  assert.deepEqual([natt.startDatum, natt.startTid, natt.slutDatum, natt.slutTid], ['2026-10-24', '22:00', '2026-10-25', '03:30'])
  const träning = hitta(poster, 'Träning')
  assert.deepEqual([träning.slutDatum, träning.slutTid], ['2026-06-15', '19:30'])
  assert.deepEqual(träning.upprepning, { typ: 'vecka', intervall: 2, slutDatum: null, antal: 10 })
  const midsommar = hitta(poster, 'Midsommar')
  assert.deepEqual([midsommar.helaDagen, midsommar.startDatum, midsommar.slutDatum], [true, '2026-06-19', '2026-06-20'])
  assert.equal(hitta(poster, 'Lunch (flytande tid)').startTid, '12:00')
})

test('Thunderbird: vardagar, UNTIL i UTC, flera EXDATE på en rad och sista fredagen', async () => {
  const poster = granskaICS(await fil('thunderbird'))
  const fika = hitta(poster, 'Fika med gruppen')
  assert.deepEqual(fika.upprepning, { typ: 'vecka', intervall: 1, slutDatum: '2026-03-20', veckodagar: [1, 2, 3, 4, 5] })
  assert.deepEqual(fika.undantag, ['2026-03-11', '2026-03-12'])
  assert.deepEqual(hitta(poster, 'Kvartalsrapport').upprepning, { typ: 'manad', intervall: 3, slutDatum: null, antal: 4 })
  assert.deepEqual(hitta(poster, 'Sista fredagen').upprepning,
    { typ: 'manad', intervall: 1, slutDatum: '2026-06-26', manadsregel: { ordning: -1, veckodag: 5 } })
  const konferens = hitta(poster, 'Konferens i Göteborg')
  assert.deepEqual([konferens.startDatum, konferens.slutDatum], ['2026-09-28', '2026-10-02'])
  assert.equal(poster.some((p) => p.titel.includes('uppgift')), false)
})

test('serier med veckodagar, antal och månadsregel överlever export och ny import', () => {
  const serier = [
    { typ: 'vecka', intervall: 2, slutDatum: null, antal: 12, veckodagar: [1, 3, 5] },
    { typ: 'manad', intervall: 1, slutDatum: '2027-01-01', manadsregel: { ordning: -1, veckodag: 5 } },
    { typ: 'manad', intervall: 2, slutDatum: null, manadsregel: { ordning: 2, veckodag: 2 } },
  ]
  for (const [i, upprepning] of serier.entries()) {
    const start = ['2026-03-02', '2026-01-30', '2026-01-13'][i]
    const fil = genereraICSKatalog([{ id: 'x' + i, titel: 'Serie', helaDagen: false, startDatum: start, slutDatum: start, startTid: '09:00', slutTid: '10:00', upprepning, undantag: [] }])
    assert.deepEqual(tolkaICS(fil)[0].upprepning, upprepning, fil)
  }
})

test('fientliga och trasiga filer hänger inte servern och skapar inga ändlösa serier', async () => {
  const text = await fil('skadlig')
  const före = Date.now()
  const poster = granskaICS(text)
  assert.ok(Date.now() - före < 500)
  assert.deepEqual(hitta(poster, 'Enorm räknare').upprepning, { typ: 'dag', intervall: 1, slutDatum: null })
  assert.equal(hitta(poster, 'Varje sekund').upprepning ?? null, null)
  assert.equal(hitta(poster, 'Varje sekund').förenklad, true)
  assert.equal(hitta(poster, 'Omöjligt datum').hoppaÖver, 'Tiden gick inte att tolka')
  assert.equal(hitta(poster, 'Slut före start').hoppaÖver, 'Slutet ligger före starten')
  assert.ok(hitta(poster, 'Tusen undantag').undantag.length <= 365)

  const s = await startaAuth()
  try {
    const { cookie } = await s.loggaIn()
    const svar = await s.json('/api/kalender/importera', { method: 'POST', headers: { cookie, 'content-type': 'text/calendar' }, body: text })
    assert.equal(svar.svar.status, 200)
    assert.equal(svar.data.skapade, 5)
    const t0 = Date.now()
    const lista = await s.json('/api/kalender?fran=2026-03-01&till=2026-04-12', { headers: { cookie } })
    assert.ok(Date.now() - t0 < 1000)
    const skript = lista.data.handelser.find((h) => h.titel.includes('Skript'))
    // Texten sparas som text; gränssnittet skriver den aldrig som HTML.
    assert.equal(skript.titel, '<img src=x onerror=alert(1)>Skript')
    assert.equal(lista.data.handelser.filter((h) => h.titel === 'Tusen undantag').length > 0, true)
  } finally {
    await s.stäng()
  }
})

test('en fil med tiotusentals undantag, zoner eller händelser tolkas snabbt och begränsat', () => {
  const händelse = (extra) => `BEGIN:VEVENT\nUID:a\nSUMMARY:x\nDTSTART;TZID=Europe/Stockholm:20260101T090000\n${extra}\nEND:VEVENT\n`
  const fall = {
    undantag: händelse('RRULE:FREQ=DAILY\nEXDATE;TZID=America/New_York:' + Array.from({ length: 120000 }, () => '20260105T090000').join(',')),
    händelser: händelse('').repeat(40000),
    länkar: händelse('DESCRIPTION:' + '<a href=http://x.y>'.repeat(1100)).repeat(100),
  }
  for (const [namn, text] of Object.entries(fall)) {
    const före = Date.now()
    const poster = granskaICS(text)
    assert.ok(Date.now() - före < 2500, `${namn} tog ${Date.now() - före} ms`)
    assert.ok(poster.length <= 5000, namn)
  }
})
