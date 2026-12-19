import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  saneraDokument,
  skapaDokument,
  lasDokument,
  sparaDokument,
  STANDARD_SIDA,
} from '../../server/dokument.mjs'

test('nya dokument får A4, standardstilar och ett tomt stycke', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-dok-'))
  try {
    const dok = await skapaDokument(dataDir, { titel: '  Möte  ' })
    assert.equal(dok.titel, 'Möte')
    assert.equal(dok.version, 1)
    assert.deepEqual(dok.sida, STANDARD_SIDA)
    assert.equal(dok.block.length, 1)
    assert.equal(dok.block[0].typ, 'stycke')
    assert.equal(dok.stilar.Normal.storlek, 12)
    assert.ok(dok.stilar.Rubrik1.fet)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('saneringen vitlistar block, runs, färger och länkar', () => {
  const ren = saneraDokument({
    titel: '  Test  ',
    block: [
      { typ: 'stycke', justering: 'fel', runs: [
        { text: 'fet', fet: true },
        { text: 'fet igen', fet: true },
        { text: '' },
        { text: ' röd', farg: '#C0392B' },
        { text: ' ful färg', farg: 'red' },
        { text: 'stor', storlek: 999 },
        { text: 'länk', lank: { href: 'https://example.com' } },
        { text: 'ond', lank: { href: 'javascript:alert(1)' } },
      ] },
      { typ: 'rubrik', niva: 99, runs: [{ text: 'Rubrik' }] },
      { typ: 'lista', ordnad: true, punkter: [
        { niva: 99, runs: [{ text: 'Punkt' }] },
      ] },
      { typ: 'okänd', runs: [{ text: 'bort' }] },
      { typ: 'bild', fil: 'inte-ett-uuid' },
      { typ: 'sidbrytning' },
    ],
  })

  assert.equal(ren.titel, 'Test')
  assert.equal(ren.block.length, 4)
  assert.equal(ren.block[0].justering, 'vanster')
  assert.equal(ren.block[0].runs[0].text, 'fetfet igen')
  assert.equal(ren.block[0].runs[1].farg, '#c0392b')
  assert.equal(ren.block[0].runs[2].farg, undefined)
  assert.equal(ren.block[0].runs[3].storlek, 200)
  assert.equal(ren.block[0].runs[4].lank.href, 'https://example.com')
  assert.equal(ren.block[0].runs[5].lank, undefined)
  assert.equal(ren.block[1].niva, 6)
  assert.equal(ren.block[2].punkter[0].niva, 8)
  assert.equal(ren.block[3].typ, 'sidbrytning')
})

test('bilder kräver en UUID-referens', () => {
  const id = '68053c5d-109d-4737-865c-73ffe9b2c39b'
  const ren = saneraDokument({
    block: [{ typ: 'bild', fil: id, bredd: 99999, hojd: 0, text: 'Bildtext' }],
  })
  assert.equal(ren.block[0].fil, id)
  assert.equal(ren.block[0].bredd, 2000)
  assert.equal(ren.block[0].hojd, 1)
})

test('sidhuvud och sidfot behåller bara stycken och rubriker', () => {
  const ren = saneraDokument({
    sidhuvud: [{ typ: 'stycke', runs: [{ text: 'Huvud' }] }, { typ: 'sidbrytning' }],
    sidfot: [{ typ: 'rubrik', niva: 2, runs: [{ text: 'Fot' }] }],
  })
  assert.equal(ren.sidhuvud.length, 1)
  assert.equal(ren.sidhuvud[0].runs[0].text, 'Huvud')
  assert.equal(ren.sidfot[0].niva, 2)
})

test('för många runs i ett block avvisas', () => {
  const runs = Array.from({ length: 10_001 }, (_, i) => ({ text: String(i) }))
  assert.throws(
    () => saneraDokument({ block: [{ typ: 'stycke', runs }] }),
    /för många textstycken/i,
  )
})

test('legacy-dokument migreras i minnet och sparas i nya formen', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-dok-legacy-'))
  const id = '68053c5d-109d-4737-865c-73ffe9b2c39b'
  try {
    await mkdir(join(dataDir, 'dokument'), { recursive: true })
    await writeFile(join(dataDir, 'dokument', `${id}.json`), JSON.stringify({
      id,
      titel: 'Gammalt',
      text: 'Första raden\nAndra raden',
      skapad: '2026-01-01T00:00:00.000Z',
      andrad: '2026-01-01T00:00:00.000Z',
    }))

    const läst = await lasDokument(dataDir, id)
    assert.equal(läst.version, 1)
    assert.equal(läst.text, undefined)
    assert.equal(läst.block.length, 2)
    assert.equal(läst.block[0].runs[0].text, 'Första raden')
    assert.equal(läst.block[1].runs[0].text, 'Andra raden')

    const sparat = await sparaDokument(dataDir, id, {
      version: 1,
      titel: 'Gammalt',
      block: läst.block,
    })
    assert.ok(sparat.dokument)
    assert.equal(sparat.dokument.version, 2)

    const påDisk = JSON.parse(await readFile(join(dataDir, 'dokument', `${id}.json`), 'utf8'))
    assert.equal(påDisk.text, undefined)
    assert.equal(påDisk.block.length, 2)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('version krävs och en gammal version ger konflikt', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-dok-version-'))
  try {
    const dok = await skapaDokument(dataDir, { titel: 'V' })
    await assert.rejects(
      () => sparaDokument(dataDir, dok.id, { titel: 'Utan version' }),
      /version krävs/,
    )

    const första = await sparaDokument(dataDir, dok.id, {
      version: 1,
      titel: 'Första',
      block: [{ typ: 'stycke', runs: [{ text: 'a' }] }],
    })
    assert.equal(första.dokument.version, 2)

    const gammal = await sparaDokument(dataDir, dok.id, {
      version: 1,
      titel: 'Gammal',
    })
    assert.equal(gammal.konflikt, true)
    assert.equal(gammal.aktuell.version, 2)
    assert.equal(gammal.aktuell.titel, 'Första')

    const saknas = await sparaDokument(dataDir, '00000000-0000-4000-8000-000000000000', {
      version: 1,
    })
    assert.equal(saknas.saknas, true)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})
