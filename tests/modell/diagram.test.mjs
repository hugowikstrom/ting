import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skapaModell } from '../../web/ark/modell.js'
import { tomArbetsbok, saneraArbetsbok } from '../../server/ark.mjs'

test('diagramserier följer kolumner, går att redigera och överlever sparning', () => {
  const m = skapaModell(tomArbetsbok())
  m.angeUrval('A1', 'C4')
  const serier = [{ kol: 2, namn: 'Äpplen' }, { kol: 3, namn: 'Päron' }]
  const id = m.laggTillDiagram({ typ: 'yta', serier })
  const diagram = () => saneraArbetsbok(m.data, {}).blad[0].diagram[0]
  assert.deepEqual(diagram().serier, serier)
  m.infogaKolumner(2, 1)
  assert.deepEqual(diagram().serier.map(s => s.kol), [3, 4])
  m.taBortKolumner(3, 1)
  assert.deepEqual(diagram().serier, [{ kol: 3, namn: 'Päron' }])
  m.andraDiagram(id, { typ: 'ring', titel: 'Frukt', serier: [{ kol: 3, namn: 'År' }] })
  assert.equal(diagram().typ, 'ring')
  assert.equal(diagram().serier[0].namn, 'År')
  m.angra()
  assert.equal(diagram().typ, 'yta')
})

test('diagram kan inte läsa serier utanför området eller dubblera en kolumn', () => {
  const bok = tomArbetsbok()
  bok.blad[0].diagram = [{
    typ: 'linje', omrade: { start: { kol: 1, rad: 1 }, slut: { kol: 2, rad: 2 } },
    serier: [null, { kol: 3 }, { kol: 2, namn: 'Test' }, { kol: 2 }],
  }]
  assert.deepEqual(saneraArbetsbok(bok, {}).blad[0].diagram[0].serier, [{ kol: 2, namn: 'Test' }])
})

test('bladskydd stoppar även ändringar av diagram', () => {
  const m = skapaModell(tomArbetsbok())
  m.angeUrval('A1', 'B4')
  const id = m.laggTillDiagram()
  m.sattSkydd(true)
  assert.equal(m.laggTillDiagram(), null)
  assert.equal(m.andraDiagram(id, { typ: 'ring' }), false)
  assert.equal(m.taBortDiagram(id), false)
  assert.equal(m.aktuelltBlad().diagram[0].typ, 'stapel')
})

test('nekad plats för diagram 51 visas direkt före sparning', () => {
  const bok = tomArbetsbok()
  bok.blad[0].diagram = Array.from({ length: 50 }, (_, i) => ({
    id: 'd' + i, typ: 'linje', omrade: { start: { kol: 1, rad: 1 }, slut: { kol: 2, rad: 2 } },
  }))
  const m = skapaModell(bok)
  assert.equal(m.laggTillDiagram(), null)
})
