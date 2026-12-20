import { test } from 'node:test'
import assert from 'node:assert/strict'
import { genereraICSKatalog, tolkaICS } from '../../server/kalender.mjs'
import { startaAuth, jsonInit } from '../auth-api/hjalp.mjs'

function läs(rader) {
  return tolkaICS('BEGIN:VEVENT\nSUMMARY:Åmål\n' + rader + '\nEND:VEVENT')[0]
}

test('UTC och namngiven tidszon blir svensk tid även över sommartidsbyte', () => {
  const vår = läs('DTSTART:20260329T003000Z\nDTEND:20260329T013000Z')
  assert.deepEqual([vår.startTid, vår.slutTid], ['01:30', '03:30'])
  assert.equal(läs('DTSTART;TZID=America/New_York:20260323T090000').startTid, '14:00')
  assert.equal(läs('DTSTART:20261025T023000Z').startTid, '03:30')
  assert.equal(läs('DTSTART:20260601T223000Z').startDatum, '2026-06-02')
  assert.equal(läs('DTSTART:20260601T223000').startTid, '22:30')
})

test('ICS bevarar intervall, undantag, heldag och text, även med långa rader', () => {
  for (const helaDagen of [true, false]) {
    const post = {
      id: 'ett', titel: 'Ååäö🎈'.repeat(30), helaDagen, startDatum: '2026-03-22',
      slutDatum: '2026-03-23', startTid: '09:00', slutTid: '10:00',
      upprepning: { typ: 'vecka', intervall: 2, slutDatum: '2026-06-21' },
      undantag: ['2026-04-05'], beskrivning: 'Hej,\nÅsa; \\n',
    }
    const fil = genereraICSKatalog([post])
    const [ut] = tolkaICS(fil)
    for (const nyckel of ['upprepning', 'undantag', 'helaDagen', 'slutDatum', 'titel', 'beskrivning']) {
      assert.deepEqual(ut[nyckel], post[nyckel])
    }
    assert.ok(fil.split('\r\n').every(rad => Buffer.byteLength(rad) <= 75))
  }
  // Varv claude-3: ett antal tillfällen (COUNT) bevaras nu i stället för att
  // serien görs om till ett enda tillfälle. Regler utan motsvarighet förenklas.
  const räknad = läs('DTSTART:20260329\nRRULE:FREQ=DAILY;COUNT=4')
  assert.deepEqual([räknad.förenklad, räknad.upprepning.antal], [false, 4])
  assert.equal(läs('DTSTART:20260329T100000\nRRULE:FREQ=HOURLY;COUNT=4').förenklad, true)
  assert.equal(läs('DTSTART:20260329\nRRULE:FREQ=MONTHLY;BYDAY=MO,TU;BYSETPOS=-1').förenklad, true)
})

test('en äldre flik får inte radera en ändrad händelse', async () => {
  const s = await startaAuth()
  try {
    const { cookie } = await s.loggaIn()
    const headers = { cookie, 'content-type': 'application/json' }
    const { data } = await s.json('/api/kalender', {
      ...jsonInit({ titel: 'Åmål', startDatum: '2026-04-01' }, 'POST'), headers,
    })
    const stig = '/api/kalender/' + data.handelse.id
    await s.json(stig, { ...jsonInit({ version: 1, titel: 'Ny' }, 'PUT'), headers })
    const bort = await fetch(s.bas + stig + '?version=1', { method: 'DELETE', headers })
    assert.equal(bort.status, 409)
  } finally {
    await s.stäng()
  }
})

test('ICS utan sluttid ryms även sent på dagen och larm ersätter inte beskrivningen', () => {
  const post = läs('DTSTART:20260605T233000\nDESCRIPTION:Plan\nBEGIN:VALARM\nDESCRIPTION:Larm\nEND:VALARM')
  assert.equal(post.beskrivning, 'Plan')
  assert.deepEqual([post.slutDatum, post.slutTid], ['2026-06-06', '00:30'])
})

test('okända tidszoner och ogiltiga tider får inte tyst bli andra tider', () => {
  for (const rad of ['DTSTART;TZID=Okänd:20260505T090000', 'DTSTART:20260230T080000Z',
    'DTSTART:20260505T257000', 'DTSTART;TZID=Europe/Stockholm:20260329T023000']) {
    assert.equal(läs(rad).felTid, true)
  }
})
