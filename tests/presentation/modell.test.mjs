// Presentationsmodellen i webbläsarkoden körs rakt av i Node: den använder
// bara crypto.randomUUID och structuredClone.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skapaModell, tomtElement } from '../../web/presentation/modell.js'

function grund() {
  return {
    titel: 'Prov',
    storlek: { bredd: 960, hojd: 540 },
    tema: { typsnitt: 'Liberation Sans', farger: { bakgrund: '#ffffff', text: '#202124', accent: '#1a73e8' } },
    slides: [{ id: crypto.randomUUID(), bakgrund: '#ffffff', anteckningar: '', element: [] }],
    kommentarer: [],
  }
}

test('en kommentar lägger inte till ett tomt ångra-steg', () => {
  const modell = skapaModell(grund())
  modell.läggTillElement(0, tomtElement('form'))
  assert.equal(modell.kanÅngra(), true)

  modell.läggTillKommentar('En kommentar')
  assert.equal(modell.data().kommentarer.length, 1)

  // Ett ångra ska ta bort formen, inte förbrukas på kommentaren.
  assert.equal(modell.ångra(), true)
  assert.equal(modell.data().slides[0].element.length, 0)
  assert.equal(modell.kanGörOm(), true)
})

test('lösta och borttagna kommentarer förbrukar inte heller ångra-steg', () => {
  const modell = skapaModell(grund())
  modell.läggTillElement(0, tomtElement('text'))
  const id = modell.läggTillKommentar('Fundering')
  modell.sättKommentarLöst(id, true)
  modell.taBortKommentar(id)
  assert.equal(modell.data().kommentarer.length, 0)
  assert.equal(modell.ångra(), true)
  assert.equal(modell.data().slides[0].element.length, 0)
  assert.equal(modell.ångra(), false)
})

test('ett gör om efter en kommentar finns kvar', () => {
  const modell = skapaModell(grund())
  modell.läggTillElement(0, tomtElement('form'))
  modell.ångra()
  assert.equal(modell.kanGörOm(), true)
  modell.läggTillKommentar('Kommentar efter ångra')
  assert.equal(modell.kanGörOm(), true, 'kommentaren får inte tömma gör om-kön')
  assert.equal(modell.görOm(), true)
  assert.equal(modell.data().slides[0].element.length, 1)
  assert.equal(modell.data().kommentarer.length, 1)
})

test('en kopierad bild tar inte med kopplingar till objekt som saknas', () => {
  const data = grund()
  const a = { ...tomtElement('form'), id: crypto.randomUUID() }
  const b = { ...tomtElement('form'), id: crypto.randomUUID() }
  data.slides[0].element = [a, b]
  data.slides[0].kopplingar = [[a.id, b.id], [a.id, crypto.randomUUID()]]
  const modell = skapaModell(data)
  modell.dupliceraSlide(0)
  const kopia = modell.data().slides[1]
  const idn = new Set(kopia.element.map((el) => el.id))
  assert.equal(kopia.kopplingar.length, 1)
  assert.ok(kopia.kopplingar[0].every((id) => idn.has(id)))
})

test('hjälplinjen visar kanten som fäste, inte objektets mitt', async () => {
  const { fästAxel } = await import('../../web/presentation/interaktion.js')
  assert.deepEqual(fästAxel(99, 60, [[100, 200]]), { läge: 100, guide: 100 })
  assert.deepEqual(fästAxel(241, 60, [[100, 200]]), { läge: 240, guide: 300 })
  assert.deepEqual(fästAxel(171, 60, [[100, 200]]), { läge: 170, guide: 200 })
  assert.deepEqual(fästAxel(128, 60, [[100, 200]]), { läge: 128, guide: null })
})

test('borttaget objekt lämnar inte kvar kopplingar i bilden', () => {
  const data = grund()
  const a = tomtElement('form')
  const b = tomtElement('form')
  Object.assign(data.slides[0], { element: [a, b], kopplingar: [[a.id, b.id]] })
  const modell = skapaModell(data)
  modell.taBortElement(0, b.id)
  assert.deepEqual(modell.slide(0).kopplingar, [])
  modell.ångra()
  assert.deepEqual(modell.slide(0).kopplingar, [[a.id, b.id]])
})
