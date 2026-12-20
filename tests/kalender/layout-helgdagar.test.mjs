import { test } from 'node:test'
import assert from 'node:assert/strict'
import { placeraBlock } from '../../web/kalender/layout.js'
import { helgdag, helgdagarMedNamn } from '../../web/kalender/helgdagar.js'
import { svenskaHelgdagar } from '../../web/kontor/tid.js'

test('krockande händelser får var sin kolumn och fristående hela bredden', () => {
  assert.deepEqual(placeraBlock([
    { start: 780, slut: 900 }, { start: 810, slut: 870 }, { start: 840, slut: 960 }, { start: 720, slut: 725 }, { start: 960, slut: 1020 },
  ]), [
    { kolumn: 0, kolumner: 3 }, { kolumn: 1, kolumner: 3 }, { kolumn: 2, kolumner: 3 },
    { kolumn: 0, kolumner: 1 }, { kolumn: 0, kolumner: 1 },
  ])
  // En kolumn återanvänds när den blivit ledig.
  assert.deepEqual(placeraBlock([{ start: 0, slut: 120 }, { start: 0, slut: 30 }, { start: 30, slut: 60 }]),
    [{ kolumn: 0, kolumner: 2 }, { kolumn: 1, kolumner: 2 }, { kolumn: 1, kolumner: 2 }])
  assert.deepEqual(placeraBlock([]), [])
  const många = placeraBlock(Array.from({ length: 35 }, (_, i) => ({ start: 480 + (i % 10) * 30, slut: 540 + (i % 10) * 30 })))
  assert.ok(Math.max(...många.map((p) => p.kolumner)) <= 8)
})

test('helgdagarnas namn stämmer med de röda dagarna', () => {
  for (const år of [2024, 2025, 2026, 2027, 2038]) {
    const röda = [...helgdagarMedNamn(år)].filter(([, d]) => d.röd).map(([datum]) => datum).sort()
    assert.deepEqual(röda, [...svenskaHelgdagar(år, { aftnar: false })].sort(), String(år))
  }
  assert.deepEqual(helgdag('2026-04-03'), { namn: 'Långfredagen', röd: true })
  assert.deepEqual(helgdag('2026-06-19'), { namn: 'Midsommarafton', röd: false })
  assert.deepEqual(helgdag('2026-05-14'), { namn: 'Kristi himmelsfärdsdag', röd: true })
  // 2008 inföll Kristi himmelsfärdsdag den första maj: dagen är röd och har ett namn.
  assert.equal(helgdag('2008-05-01').röd, true)
  assert.equal(helgdag('2026-04-02'), null)
})
