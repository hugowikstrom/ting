// Prestandamätning för presentationer: 100 bilder och 2 000 element.
//
//   npm run prestanda:presentation

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { skapaPrestanda } from './prestanda/hjalp.mjs'
import { ROT } from './jamfor-gemensam.mjs'
import { saneraPresentation } from '../server/presentation.mjs'
import { lasPptx } from '../server/pptx/las.mjs'
import { skrivPptx } from '../server/pptx/skriv.mjs'

const prestanda = skapaPrestanda('presentation')
const bild = await readFile(join(ROT, 'tests/fixtures/bild.png'))
const bilder = new Map()

const slides = []
for (let i = 0; i < 100; i += 1) {
  const element = []
  for (let j = 0; j < 20; j += 1) {
    if (j % 3 === 0) {
      element.push({
        typ: 'text',
        x: 40 + (j % 6) * 140,
        y: 60 + Math.floor(j / 6) * 120,
        bredd: 260,
        hojd: 100,
        justering: 'vanster',
        lodratt: 'topp',
        runs: [{ text: `Bild ${i + 1} rad ${j}`, storlek: 24, fet: j % 2 === 0 }],
      })
    } else {
      element.push({
        typ: 'form',
        form: j % 2 ? 'rundad-rektangel' : 'rektangel',
        x: 40 + (j % 6) * 140,
        y: 60 + Math.floor(j / 6) * 120,
        bredd: 120,
        hojd: 90,
        fyllning: '#e8f0fe',
        linje: { farg: '#1a73e8', bredd: 2 },
        runs: [],
      })
    }
  }
  if (i % 2 === 0) {
    const id = randomUUID()
    bilder.set(id, { data: bild, mime: 'image/png', namn: `bild-${i}.png` })
    element.push({ typ: 'bild', fil: id, x: 700, y: 320, bredd: 160, hojd: 160, text: '' })
  }
  slides.push({ bakgrund: '#ffffff', anteckningar: `Anteckning ${i + 1}`, element })
}

const modell = {
  titel: 'Prestandapresentation',
  storlek: { bredd: 1280, hojd: 720 },
  tema: { typsnitt: 'Liberation Sans', farger: { bakgrund: '#ffffff', text: '#202124', accent: '#1a73e8' } },
  slides,
}

console.log(`Bilder: ${slides.length}, element: ${slides.reduce((n, s) => n + s.element.length, 0)}, bildfiler: ${bilder.size}\n`)

const sanerad = await prestanda.mät('sanera_ms', () => saneraPresentation(modell))
const exporterad = await prestanda.mät('export_ms', () => skrivPptx(sanerad.resultat, bilder))
await prestanda.mät('import_ms', () => lasPptx(exporterad.resultat, { titel: 'Prestandapresentation' }))

await prestanda.utvärdera({
  tak: {
    sanera_ms: 3000,
    export_ms: 10_000,
    import_ms: 10_000,
  },
})
