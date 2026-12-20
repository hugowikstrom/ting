import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startaAuth } from '../auth-api/hjalp.mjs'

test('ogiltigt händelse-id avvisas innan svarskroppen läses', async t => {
  const s = await startaAuth()
  t.after(() => s.stäng())
  const { cookie } = await s.loggaIn()
  const svar = await fetch(s.bas + '/api/kalender/fel.id/svar', {
    headers: { cookie, 'content-type': 'application/json' }, method: 'POST', body: '{',
  })
  assert.equal(svar.status, 404)
})

test('inbjudan och svar mellan två kalendrar, även utan rubrik och tid i svaret', async t => {
  const s = await startaAuth()
  t.after(() => s.stäng())
  const hugo = await s.loggaIn()
  const anna = await s.loggaIn('test-anna@example.org')
  const anrop = (konto, stig, body) => fetch(s.bas + '/api/kalender' + stig, {
    headers: { cookie: konto.cookie, 'content-type': typeof body === 'string' ? 'text/calendar' : 'application/json' },
    method: body ? 'POST' : 'GET', body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  const { handelse } = await (await anrop(hugo, '', {
    titel: 'Möte', startDatum: '2027-01-02', startTid: '12:00', slutDatum: '2027-01-02', slutTid: '13:00',
    deltagare: [anna.data.anvandare.id],
  })).json()
  const stig = '/' + handelse.id
  const fil = await (await anrop(hugo, stig + '/ics?metod=REQUEST')).text()
  assert.match(fil, /METHOD:REQUEST/)
  assert.match(fil, /ATTENDEE;.*RSVP=TRUE:mailto:test-anna@example.org/i)
  assert.equal((await anrop(anna, stig + '/ics?metod=REQUEST')).status, 403)
  const extern = fil.replace(handelse.id + '@ting', 'extern@example.org')
  assert.equal((await (await anrop(anna, '/importera', extern)).json()).skapade, 1)
  const lista = await (await anrop(anna, '')).json()
  const egen = lista.handelser.find(h => h.icsUid === 'extern@example.org')
  assert.equal((await anrop(anna, '/' + egen.id + '/svar', { svar: 'kanske' })).status, 200)
  const svar = await (await anrop(anna, '/' + egen.id + '/ics?metod=REPLY')).text()
  assert.match(svar, /METHOD:REPLY/)
  assert.match(svar, /UID:extern@example.org/)
  assert.match(svar, /ATTENDEE;PARTSTAT=TENTATIVE:mailto:test-anna@example.org/i)
  assert.doesNotMatch(svar, /DESCRIPTION:|LOCATION:|SUMMARY:/)
  const kort = svar.replace('extern@example.org', handelse.id + '@ting').replace(/^(SUMMARY|DTSTART|DTEND).*$/gm, '')
  const importera = async (konto, text) => (await anrop(konto, '/importera?valj=0', text)).json()
  assert.equal((await importera(anna, kort)).skapade, 0)
  assert.equal((await importera(hugo, kort.replace('SEQUENCE:0','SEQUENCE:9'))).skapade, 0)
  assert.equal((await importera(hugo, kort)).skapade, 1)
  const läst = await (await anrop(hugo, stig)).json()
  assert.equal(läst.handelse.svar[anna.data.anvandare.id], 'kanske')
})

test('avbokning även med METHOD efter händelsen skapar inget nytt möte', async t => {
  const s = await startaAuth()
  t.after(() => s.stäng())
  const { importeraICS } = await import('../../server/kalender.mjs')
  const fil = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'SUMMARY:Avbokat',
    'DTSTART:20270102T120000', 'END:VEVENT', 'METHOD:CANCEL', 'END:VCALENDAR']
  assert.equal((await importeraICS(s.dataDir, fil.join('\r\n'))).skapade, 0)
})
