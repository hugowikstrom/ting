import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  giltigTidszon,
  instansFrånVäggtid,
  isoMedOffset,
  saneraTidszon,
  väggtidIZon,
  zonOffsetMinuter,
} from '../../web/kalender/tidszon.js'

test('väggtid räknas om till rätt absolut tidpunkt över sommartidsskiftet', () => {
  // Sommartid i Sverige: UTC+2.
  assert.equal(instansFrånVäggtid('Europe/Stockholm', '2026-07-01', '12:00').toISOString(),
    '2026-07-01T10:00:00.000Z')
  // Vintertid: UTC+1.
  assert.equal(instansFrånVäggtid('Europe/Stockholm', '2026-01-15', '12:00').toISOString(),
    '2026-01-15T11:00:00.000Z')
  // Dagen efter skiftet till sommartid 2026 (29 mars).
  assert.equal(instansFrånVäggtid('Europe/Stockholm', '2026-03-30', '09:00').toISOString(),
    '2026-03-30T07:00:00.000Z')
  // Dagen före skiftet.
  assert.equal(instansFrånVäggtid('Europe/Stockholm', '2026-03-28', '09:00').toISOString(),
    '2026-03-28T08:00:00.000Z')
})

test('samma väggtid i olika zoner blir olika tidpunkter', () => {
  const sthlm = instansFrånVäggtid('Europe/Stockholm', '2026-07-01', '12:00')
  const lissabon = instansFrånVäggtid('Europe/Lisbon', '2026-07-01', '12:00')
  assert.equal(lissabon.getTime() - sthlm.getTime(), 60 * 60 * 1000)
  // Och den svenska väggtiden 12:00 är 11:00 i Lissabon.
  assert.deepEqual(väggtidIZon('Europe/Lisbon', sthlm), { datum: '2026-07-01', tid: '11:00' })
})

test('offseten följer zonen', () => {
  assert.equal(zonOffsetMinuter('Europe/Stockholm', new Date('2026-07-01T10:00:00Z')), 120)
  assert.equal(zonOffsetMinuter('Europe/Stockholm', new Date('2026-01-15T11:00:00Z')), 60)
  assert.equal(zonOffsetMinuter('UTC', new Date('2026-07-01T10:00:00Z')), 0)
  assert.equal(zonOffsetMinuter('America/New_York', new Date('2026-07-01T16:00:00Z')), -240)
})

test('iso-strängen bär zonens egen offset', () => {
  assert.equal(isoMedOffset('Europe/Stockholm', new Date('2026-07-01T10:00:00Z')), '2026-07-01T12:00:00+02:00')
  assert.equal(isoMedOffset('Europe/Stockholm', new Date('2026-01-15T11:00:00Z')), '2026-01-15T12:00:00+01:00')
  assert.equal(isoMedOffset('UTC', new Date('2026-07-01T10:00:00Z')), '2026-07-01T10:00:00Z')
  assert.equal(isoMedOffset('America/New_York', new Date('2026-07-01T16:00:00Z')), '2026-07-01T12:00:00-04:00')
})

test('en väggtid går att läsa tillbaka ur sin tidpunkt', () => {
  for (const datum of ['2026-01-15', '2026-03-30', '2026-07-01', '2026-10-26', '2026-12-24']) {
    const tidpunkt = instansFrånVäggtid('Europe/Stockholm', datum, '14:30')
    assert.deepEqual(väggtidIZon('Europe/Stockholm', tidpunkt), { datum, tid: '14:30' })
  }
})

test('en okänd tidszon avvisas', () => {
  assert.equal(giltigTidszon('Europe/Stockholm'), true)
  assert.equal(giltigTidszon('UTC'), true)
  assert.equal(giltigTidszon('Ingenstans/Alls'), false)
  assert.equal(giltigTidszon('../../etc/passwd'), false)
  assert.equal(giltigTidszon(''), false)
  assert.equal(giltigTidszon(null), false)
  assert.equal(saneraTidszon('Ingenstans/Alls'), 'Europe/Stockholm')
  assert.equal(saneraTidszon('America/New_York'), 'America/New_York')
})
