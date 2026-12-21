import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  formateraDatum,
  intervallDatum,
  minuterFrånMidnatt,
  månadsnamn,
  månadsrutnät,
  skillnadDagar,
  tidFrånMinuter,
  tillDatumsträng,
  vecka,
  veckodag,
  veckodagsnamn,
  ärDatum,
  ärTid,
  överlapparDatum,
  frånDatumsträng,
  läggTillDagar,
} from '../../web/kontor/tid.js'

test('datumsträngar och validering', () => {
  assert.equal(ärDatum('2026-11-05'), true)
  assert.equal(ärDatum('2026-02-30'), false)
  assert.equal(ärTid('09:05'), true)
  assert.equal(ärTid('9:05'), false)
  assert.equal(tillDatumsträng(frånDatumsträng('2026-11-05')), '2026-11-05')
})

test('läggTillDagar klarar månads- och DST-gränser', () => {
  assert.equal(läggTillDagar('2026-11-30', 1), '2026-12-01')
  assert.equal(läggTillDagar('2026-01-01', -1), '2025-12-31')
  assert.equal(läggTillDagar('2026-10-24', 2), '2026-10-26')
  assert.equal(skillnadDagar('2026-10-24', '2026-10-26'), 2)
})

test('veckan börjar på måndag', () => {
  assert.equal(veckodag('2026-11-01'), 7)
  assert.equal(veckodag('2026-11-02'), 1)
  assert.deepEqual(vecka('2026-11-05'), [
    '2026-11-02',
    '2026-11-03',
    '2026-11-04',
    '2026-11-05',
    '2026-11-06',
    '2026-11-07',
    '2026-11-08',
  ])
  assert.equal(veckodagsnamn('2026-11-05'), 'torsdag')
  assert.equal(veckodagsnamn('2026-11-05', { kort: true }), 'tor')
})

test('månadsrutnätet har sex veckor och börjar på måndag', () => {
  const rutor = månadsrutnät(2026, 11)
  assert.equal(rutor.length, 42)
  assert.equal(rutor[0], '2026-10-26')
  assert.equal(rutor[41], '2026-12-06')
  assert.equal(veckodag(rutor[0]), 1)
  assert.ok(rutor.includes('2026-11-05'))
  assert.match(månadsnamn(2026, 11), /november/)
})

test('minuter och tider', () => {
  assert.equal(minuterFrånMidnatt('00:00'), 0)
  assert.equal(minuterFrånMidnatt('10:30'), 630)
  assert.equal(tidFrånMinuter(630), '10:30')
  assert.equal(tidFrånMinuter(1440 + 15), '00:15')
  assert.equal(tidFrånMinuter(-30), '23:30')
})

test('intervall är inkluderande och överlappar korrekt', () => {
  assert.deepEqual(intervallDatum('2026-11-01', '2026-11-03'), [
    '2026-11-01',
    '2026-11-02',
    '2026-11-03',
  ])
  assert.deepEqual(intervallDatum('2026-11-03', '2026-11-01'), [])
  assert.equal(överlapparDatum('2026-11-01', '2026-11-05', '2026-11-05', '2026-11-09'), true)
  assert.equal(överlapparDatum('2026-11-01', '2026-11-03', '2026-11-04', '2026-11-09'), false)
})

test('formatering ger läsbar svensk text', () => {
  assert.match(formateraDatum('2026-11-05'), /5/)
  assert.match(formateraDatum('2026-11-05', { veckodag: true }), /tor/)
  assert.equal(formateraDatum('inte-ett-datum'), '')
})

test('en lång lista återanvänder datumformaten för kort och långt datum', t => {
  const format = Intl.DateTimeFormat
  let antal = 0
  t.mock.method(Intl, 'DateTimeFormat', function (...argument) {
    antal++
    return new format(...argument)
  })
  for (let i = 0; i < 100; i++) {
    assert.match(formateraDatum('2026-03-20', { kort: true }), /^20 mar/)
    assert.equal(formateraDatum('2026-03-20'), '20 mars 2026')
  }
  assert.ok(antal <= 2, `${antal} format skapades`)
})
