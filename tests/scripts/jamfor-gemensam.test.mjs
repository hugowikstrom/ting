import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  väljSlumpat,
  normaliseraText,
  sekvensLikhet,
  textLikhet,
  medTidsgräns,
  samlaFiler,
  skrivRapport,
} from '../../scripts/jamfor-gemensam.mjs'

test('slumpurvalet är deterministiskt och oberoende av indataordningen', () => {
  const filer = Array.from({ length: 40 }, (_, i) => `/x/${i}.docx`)
  const a = väljSlumpat(filer, 10)
  const b = väljSlumpat([...filer].reverse(), 10)
  assert.deepEqual(a, b)
  assert.equal(a.length, 10)
  assert.equal(new Set(a).size, 10)
})

test('normalisering rätar ut blanksteg och radbrytningar', () => {
  assert.equal(normaliseraText('  Hej  värld \r\n  igen  '), 'Hej värld\nigen')
})

test('sekvenslikhet är 1 för identisk och 0 för helt olik text', () => {
  assert.equal(sekvensLikhet([...'abcd'], [...'abcd']), 1)
  assert.equal(sekvensLikhet([...'abcd'], [...'wxyz']), 0)
  const likhet = sekvensLikhet([...'abcdef'], [...'abcxef'])
  assert.ok(likhet > 0.8 && likhet < 1, String(likhet))
  assert.equal(textLikhet('Hej på dig', 'Hej på dig'), 1)
})

test('medTidsgräns kastar ett tydligt timeout-fel', async () => {
  const fel = await medTidsgräns(new Promise(() => {}), 10, 'testfilen').catch((e) => e)
  assert.equal(fel.kod, 'TIMEOUT')
  assert.match(fel.message, /testfilen/)
  assert.equal(await medTidsgräns(Promise.resolve(7), 1000), 7)
})

test('samlaFiler filtrerar på ändelse och storlek', async () => {
  const katalog = await mkdtemp(join(tmpdir(), 'ting-jamfor-'))
  try {
    await mkdir(join(katalog, 'undermapp'))
    await writeFile(join(katalog, 'a.docx'), 'a')
    await writeFile(join(katalog, 'undermapp', 'b.docx'), 'b')
    await writeFile(join(katalog, 'c.xlsx'), 'c')
    await writeFile(join(katalog, 'stor.docx'), Buffer.alloc(50))

    const resultat = await samlaFiler({
      katalog,
      ändelser: ['.docx'],
      antal: 10,
      maxByte: 20,
    })

    assert.equal(resultat.funna, 3)
    assert.equal(resultat.valda.length, 2)
    assert.equal(resultat.överhoppade.length, 1)
    assert.match(resultat.överhoppade[0].fil, /stor\.docx/)
  } finally {
    await rm(katalog, { recursive: true, force: true })
  }
})

test('rapporten skriver fyra delar och grupperar avvikelser', async () => {
  const rot = await mkdtemp(join(tmpdir(), 'ting-rapport-'))
  try {
    const katalog = await skrivRapport({
      rot,
      app: 'dokument',
      datum: '2026-11-04',
      perFil: [{ fil: 'a.docx', text: 0.99 }],
      sammanfattning: { filer: 1, textMedian: 0.99 },
      avvikelser: [
        { klass: 'tabell', fil: 'a.docx', plats: 'rad 2', förväntat: 'A', fick: 'B' },
        { klass: 'tabell', fil: 'b.docx', plats: 'rad 3', förväntat: 1, fick: 2 },
        { klass: 'bild', fil: 'a.docx', beskrivning: 'saknad bild' },
      ],
      exempel: [{ namn: 'a.docx', data: { text: 0.99 } }],
    })

    assert.equal(katalog, join(rot, 'var', 'jamfor', 'dokument', '2026-11-04'))

    const perFil = await readFile(join(katalog, 'per-fil.jsonl'), 'utf8')
    assert.equal(perFil.trim().split('\n').length, 1)
    assert.equal(JSON.parse(perFil.trim()).fil, 'a.docx')

    const sammanfattning = JSON.parse(await readFile(join(katalog, 'sammanfattning.json'), 'utf8'))
    assert.equal(sammanfattning.app, 'dokument')
    assert.equal(sammanfattning.filer, 1)

    const avvikelser = await readFile(join(katalog, 'avvikelser.md'), 'utf8')
    assert.match(avvikelser, /## tabell \(2\)/)
    assert.match(avvikelser, /## bild \(1\)/)

    const exempel = JSON.parse(await readFile(join(katalog, 'exempel', 'a.docx.json'), 'utf8'))
    assert.equal(exempel.data.text, 0.99)
  } finally {
    await rm(rot, { recursive: true, force: true })
  }
})
