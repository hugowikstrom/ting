import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  beskrivSerie,
  flyttaUndantag,
  förskjutSerie,
  månadsreglerFör,
  saneraSerie,
  serieSlut,
  serieTillfällen,
  veckodagIMånad,
} from '../../web/kalender/serie.js'
import { upprepningsinstanser } from '../../web/kontor/tid.js'

test('en serie utan nya fält ger samma dagar som den gamla uträkningen', () => {
  const fall = [
    ['2026-01-31', { typ: 'manad', intervall: 1, slutDatum: null }],
    ['2024-02-29', { typ: 'ar', intervall: 1, slutDatum: null }],
    ['2026-03-15', { typ: 'vecka', intervall: 2, slutDatum: '2026-09-01' }],
    ['2025-11-03', { typ: 'dag', intervall: 3, slutDatum: null }],
    ['2019-05-31', { typ: 'manad', intervall: 5, slutDatum: null }],
  ]
  for (const [start, serie] of fall) {
    for (const [från, till] of [['2026-01-01', '2026-12-31'], ['2026-03-23', '2026-05-03'], ['2028-02-01', '2028-03-31']]) {
      assert.deepEqual(serieTillfällen(start, serie, från, till), upprepningsinstanser(start, serie, från, till), `${start} ${serie.typ}`)
    }
  }
})

test('valda veckodagar, varannan vecka och antal', () => {
  const serie = saneraSerie({ typ: 'vecka', intervall: 2, veckodagar: [5, 1, 3, 9, 'x'], antal: 7 }, '2026-03-04')
  assert.deepEqual(serie, { typ: 'vecka', intervall: 2, slutDatum: null, antal: 7, veckodagar: [1, 3, 5] })
  // Startar en onsdag: måndagen samma vecka ligger före starten och räknas inte.
  assert.deepEqual(serieTillfällen('2026-03-04', serie, '2026-01-01', '2026-12-31'), [
    '2026-03-04', '2026-03-06', '2026-03-16', '2026-03-18', '2026-03-20', '2026-03-30', '2026-04-01',
  ])
  // Antalet räknas från seriens början även när perioden börjar senare.
  assert.deepEqual(serieTillfällen('2026-03-04', serie, '2026-03-25', '2026-12-31'), ['2026-03-30', '2026-04-01'])
  assert.equal(serieSlut('2026-03-04', serie), '2026-04-01')
})

test('veckodagar över sommartidsbytet och långt efter starten', () => {
  const serie = { typ: 'vecka', intervall: 1, slutDatum: null, veckodagar: [6, 7] }
  assert.deepEqual(serieTillfällen('2020-01-04', serie, '2026-03-23', '2026-04-05'),
    ['2026-03-28', '2026-03-29', '2026-04-04', '2026-04-05'])
  assert.deepEqual(serieTillfällen('2020-01-04', serie, '2026-10-19', '2026-10-26'), ['2026-10-24', '2026-10-25'])
})

test('n:te och sista veckodagen i månaden', () => {
  assert.equal(veckodagIMånad(2026, 1, 3, 4), '2026-01-15')
  assert.equal(veckodagIMånad(2026, 1, -1, 5), '2026-01-30')
  assert.equal(veckodagIMånad(2026, 2, -1, 6), '2026-02-28')
  assert.equal(veckodagIMånad(2026, 13, 1, 1), '2027-01-04')
  assert.deepEqual(månadsreglerFör('2026-01-30'), [{ ordning: -1, veckodag: 5 }])
  assert.deepEqual(månadsreglerFör('2026-01-27'), [{ ordning: 4, veckodag: 2 }, { ordning: -1, veckodag: 2 }])
  const tredje = saneraSerie({ typ: 'manad', manadsregel: { ordning: 3, veckodag: 4 }, slutDatum: '2026-06-15' }, '2026-01-15')
  assert.deepEqual(serieTillfällen('2026-01-15', tredje, '2026-01-01', '2026-12-31'),
    ['2026-01-15', '2026-02-19', '2026-03-19', '2026-04-16', '2026-05-21'])
  const sista = { typ: 'manad', intervall: 1, slutDatum: null, manadsregel: { ordning: -1, veckodag: 5 } }
  assert.deepEqual(serieTillfällen('2026-01-30', sista, '2026-02-01', '2026-05-31'),
    ['2026-02-27', '2026-03-27', '2026-04-24', '2026-05-29'])
  assert.deepEqual(serieTillfällen('2001-01-26', sista, '2026-02-01', '2026-03-31'), ['2026-02-27', '2026-03-27'])
})

test('ogiltiga värden ger en vanlig serie eller ingen alls', () => {
  assert.equal(saneraSerie({ typ: 'timme' }, '2026-01-01'), null)
  assert.deepEqual(saneraSerie({ typ: 'dag', antal: 999999999, veckodagar: [1, 2], manadsregel: { ordning: 1, veckodag: 1 } }, '2026-01-01'),
    { typ: 'dag', intervall: 1, slutDatum: null })
  assert.deepEqual(saneraSerie({ typ: 'vecka', veckodagar: [4] }, '2026-01-01'), { typ: 'vecka', intervall: 1, slutDatum: null })
  assert.deepEqual(saneraSerie({ typ: 'manad', manadsregel: { ordning: 5, veckodag: 1 } }, '2026-01-01'), { typ: 'manad', intervall: 1, slutDatum: null })
})

test('ett avbokat tillfälle följer med när serien flyttas', () => {
  const serie = { typ: 'vecka', intervall: 1, slutDatum: null }
  assert.deepEqual(flyttaUndantag('2026-06-01', serie, '2026-06-02', serie, ['2026-06-15']), ['2026-06-16'])
  const mof = { typ: 'vecka', intervall: 1, slutDatum: null, veckodagar: [1, 3, 5] }
  const flyttad = förskjutSerie(mof, '2026-06-01', '2026-06-02')
  assert.deepEqual(flyttad.veckodagar, [2, 4, 6])
  assert.deepEqual(flyttaUndantag('2026-06-01', mof, '2026-06-02', flyttad, ['2026-06-05', '2026-06-08']), ['2026-06-06', '2026-06-09'])
  assert.deepEqual(förskjutSerie({ typ: 'manad', intervall: 1, slutDatum: null, manadsregel: { ordning: 3, veckodag: 4 } }, '2026-01-15', '2026-01-16').manadsregel,
    { ordning: 3, veckodag: 5 })
})

test('serien beskrivs på svenska', () => {
  assert.equal(beskrivSerie({ typ: 'vecka', intervall: 2, veckodagar: [1, 3], antal: 10 }), 'Varannan vecka på måndagar och onsdagar, 10 gånger')
  assert.equal(beskrivSerie({ typ: 'manad', intervall: 1, manadsregel: { ordning: -1, veckodag: 5 } }), 'Varje månad, den sista fredagen i månaden')
  assert.equal(beskrivSerie({ typ: 'ar', intervall: 3, slutDatum: '2030-01-01' }), 'Vart 3:e år, till och med 2030-01-01')
})
