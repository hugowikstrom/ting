// Prestandamätning för skrivaren: 1000 stycken, 5 tabeller, 50 bilder och
// 50 sidbrytningar. Mäter sanering, export och import.
//
//   npm run prestanda:dokument

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { skapaPrestanda } from './prestanda/hjalp.mjs'
import { ROT } from './jamfor-gemensam.mjs'
import { saneraDokument } from '../server/dokument.mjs'
import { lasDocx } from '../server/docx/las.mjs'
import { skrivDocx } from '../server/docx/skriv.mjs'

const prestanda = skapaPrestanda('dokument')
const bild = await readFile(join(ROT, 'tests/fixtures/bild.png'))

const bilder = new Map()
const block = []
let textNr = 0

for (let i = 0; i < 1000; i += 1) {
  if (i > 0 && i % 20 === 0) {
    const id = randomUUID()
    bilder.set(id, { data: bild, mime: 'image/png', namn: `bild-${i}.png` })
    block.push({ typ: 'bild', fil: id, bredd: 64, hojd: 64, text: '' })
  }
  if (i > 0 && i % 40 === 0) block.push({ typ: 'sidbrytning' })

  if (i % 100 === 0) {
    block.push({
      typ: 'rubrik',
      niva: (i / 100) % 3 + 1,
      justering: 'vanster',
      runs: [{ text: `Avsnitt ${i / 100 + 1}`, fet: true }],
    })
  } else {
    textNr += 1
    block.push({
      typ: 'stycke',
      stil: 'Normal',
      justering: 'vanster',
      runs: [
        { text: `Stycke ${textNr} med tillräckligt mycket text för att likna en riktig sida. ` },
        { text: 'Fet del', fet: true },
        { text: ' och vanlig del.' },
      ],
    })
  }
}

for (let i = 0; i < 5; i += 1) {
  block.push({
    typ: 'tabell',
    rader: Array.from({ length: 10 }, (_, rad) =>
      Array.from({ length: 5 }, (_, kol) => ({
        block: [{ typ: 'stycke', runs: [{ text: `R${rad}K${kol}` }] }],
      })),
    ),
  })
}

const modell = {
  titel: 'Prestandadokument',
  sida: { bredd: 595, hojd: 842, marginal: { topp: 72, botten: 72, vanster: 72, hoger: 72 } },
  stilar: {},
  block,
  sidhuvud: [{ typ: 'stycke', runs: [{ text: 'Sidhuvud' }] }],
  sidfot: [{ typ: 'stycke', runs: [{ text: 'Sidfot' }] }],
}

console.log(`Block: ${block.length}, bilder: ${bilder.size}\n`)

const sanerad = await prestanda.mät('sanera_ms', () => saneraDokument(modell))
const exporterad = await prestanda.mät('export_ms', () => skrivDocx(sanerad.resultat, bilder))
await prestanda.mät('import_ms', () => lasDocx(exporterad.resultat, { titel: 'Prestandadokument' }))

await prestanda.utvärdera({
  tak: {
    sanera_ms: 3000,
    export_ms: 10_000,
    import_ms: 10_000,
  },
})
