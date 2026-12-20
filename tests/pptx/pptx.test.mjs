import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { lasPptx } from '../../server/pptx/las.mjs'
import { skrivPptx } from '../../server/pptx/skriv.mjs'
import { lasZip } from '../../server/ooxml/zip.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))
const FIXTURES = join(ROT, 'tests/fixtures/pptx')
const PYTHON = process.env.PYTHON ?? '/home/hugo/aiserver/.venv/bin/python'

async function läs(namn) {
  return lasPptx(await readFile(join(FIXTURES, namn)), { titel: namn })
}

function textAv(element) {
  return (element.runs ?? []).map((run) => run.text).join('')
}

test('text.pptx ger två bilder med text', async () => {
  const p = await läs('text.pptx')
  assert.equal(p.slides.length, 2)
  assert.equal(p.storlek.bredd, 1280)
  assert.equal(p.storlek.hojd, 720)
  assert.equal(textAv(p.slides[0].element[0]), 'Lägesbild Q4')
  assert.ok(textAv(p.slides[1].element[1]).includes('Första punkten'))
})

test('grupprotation och bildbeskärning bevaras', async () => {
  const p = await läs('grupp_beskarning.pptx')
  const former = p.slides[0].element.filter((element) => element.typ === 'form')
  const bild = p.slides[0].element.find((element) => element.typ === 'bild')
  assert.equal(former.length, 2)
  assert.ok(former.every((element) => element.rotation === 30))
  assert.deepEqual(bild.beskarning, {
    vanster: 0.2,
    topp: 0.1,
    hoger: 0.1,
    botten: 0.1,
  })

  const bilder = new Map(p.bilder.map((post) => [post.id, post]))
  const igen = lasPptx(skrivPptx(p, bilder), { titel: 'igen' })
  const bild2 = igen.slides[0].element.find((element) => element.typ === 'bild')
  assert.deepEqual(bild2.beskarning, bild.beskarning)
})

test('tema.pptx behåller temafärg, noFill, radbrytning och första justering', async () => {
  const p = await läs('tema.pptx')
  const former = p.slides[0].element.filter((element) => element.typ === 'form')
  const text = p.slides[0].element.find((element) => element.typ === 'text')

  assert.equal(former[0].fyllning, '#4f81bd')
  assert.equal(former[1].fyllning, 'transparent')
  assert.equal(text.justering, 'center')
  assert.equal(textAv(text), 'Centrerad\nefter radbrytning\nVänster')
})

test('former.pptx ger rektangel, rundad rektangel och ellips', async () => {
  const p = await läs('former.pptx')
  const former = p.slides[0].element.filter((element) => element.typ === 'form')
  assert.equal(former.length, 4)
  assert.deepEqual(
    former.slice(0, 3).map((element) => element.form),
    ['rektangel', 'rundad-rektangel', 'ellips'],
  )
  assert.ok(former.every((element) => element.bredd > 0 && element.hojd > 0))
})

test('tabell.pptx ger en tabell med celltext', async () => {
  const p = await läs('tabell.pptx')
  const tabell = p.slides[0].element.find((element) => element.typ === 'tabell')
  assert.ok(tabell)
  assert.equal(tabell.rader.length, 3)
  assert.equal(tabell.rader[0][0].text, 'Namn')
  assert.equal(tabell.rader[2][1].text, '5')
})

test('bild.pptx ger en bild med byte', async () => {
  const p = await läs('bild.pptx')
  assert.equal(p.bilder.length, 1)
  assert.equal(p.bilder[0].mime, 'image/png')
  assert.ok(p.bilder[0].data.length > 0)
  const bild = p.slides[0].element.find((element) => element.typ === 'bild')
  assert.equal(bild.fil, p.bilder[0].id)
})

test('anteckningar.pptx ger talaranteckningar', async () => {
  const p = await läs('anteckningar.pptx')
  assert.match(p.slides[0].anteckningar, /Impress/)
})

test('export och återimport bevarar bilder, former, tabell och anteckningar', async () => {
  for (const namn of ['text.pptx', 'former.pptx', 'tabell.pptx', 'bild.pptx', 'anteckningar.pptx']) {
    const p = await läs(namn)
    const bilder = new Map(p.bilder.map((bild) => [bild.id, {
      data: bild.data,
      mime: bild.mime,
      namn: bild.namn,
    }]))
    const buffer = skrivPptx(p, bilder)
    const poster = lasZip(buffer)
    for (const del of [
      '[Content_Types].xml',
      '_rels/.rels',
      'ppt/presentation.xml',
      'ppt/slideMasters/slideMaster1.xml',
      'ppt/slideLayouts/slideLayout1.xml',
      'ppt/theme/theme1.xml',
      'ppt/slides/slide1.xml',
      'ppt/slides/_rels/slide1.xml.rels',
    ]) {
      assert.ok(poster.has(del), `${namn}: ${del}`)
    }

    const igen = lasPptx(buffer, { titel: namn })
    assert.equal(igen.slides.length, p.slides.length, namn)
    assert.equal(
      igen.slides[0].element.map((element) => element.typ).join(','),
      p.slides[0].element.map((element) => element.typ).join(','),
      namn,
    )
    assert.equal(igen.bilder.length, p.bilder.length, `${namn}: bilder`)
    if (namn === 'anteckningar.pptx') {
      assert.match(igen.slides[0].anteckningar, /Impress/)
    }
    if (namn === 'tabell.pptx') {
      const tabell = igen.slides[0].element.find((element) => element.typ === 'tabell')
      assert.equal(tabell.rader[1][0].text, 'Pärm')
    }
  }
})

test('exporten kan öppnas av python-pptx och LibreOffice', { skip: !harVerktyg() }, async () => {
  const p = await läs('former.pptx')
  const buffer = skrivPptx(p, new Map())
  const katalog = await mkdtemp(join(tmpdir(), 'ting-pptx-verktyg-'))
  try {
    const fil = join(katalog, 'test.pptx')
    await writeFile(fil, buffer)

    const python = spawnSync(PYTHON, ['-c', `from pptx import Presentation; p=Presentation(${JSON.stringify(fil)}); print(len(p.slides))`], {
      encoding: 'utf8',
      timeout: 60_000,
    })
    assert.equal(python.status, 0, python.stderr)
    assert.equal(python.stdout.trim(), '1')

    const soffice = spawnSync(
      'soffice',
      ['--headless', `-env:UserInstallation=file://${join(katalog, 'profil')}`, '--convert-to', 'pdf', '--outdir', katalog, fil],
      { encoding: 'utf8', timeout: 120_000 },
    )
    assert.equal(soffice.status, 0, soffice.stderr)
    const pdf = await readFile(join(katalog, 'test.pdf'))
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
  } finally {
    await rm(katalog, { recursive: true, force: true })
  }
})

test('runformatering bevaras genom export och import', async () => {
  const presentation = {
    titel: 'Formatering',
    storlek: { bredd: 960, hojd: 540 },
    tema: {
      typsnitt: 'Liberation Sans',
      farger: { bakgrund: '#ffffff', text: '#202124', accent: '#1a73e8' },
    },
    slides: [{
      bakgrund: '#ffffff',
      anteckningar: '',
      element: [{
        typ: 'text',
        x: 10,
        y: 10,
        bredd: 400,
        hojd: 100,
        rotation: 0,
        justering: 'vanster',
        lodratt: 'topp',
        runs: [
          { text: 'Röd', storlek: 24, fet: true, farg: '#ff0000' },
          { text: ' normal', storlek: 12, kursiv: true },
        ],
      }],
    }],
    bilder: [],
  }

  const igen = lasPptx(skrivPptx(presentation, new Map()), { titel: 'igen' })
  const runs = igen.slides[0].element.find((element) => element.typ === 'text').runs
  assert.deepEqual(
    runs.map((run) => ({
      text: run.text,
      storlek: run.storlek,
      fet: run.fet ?? false,
      kursiv: run.kursiv ?? false,
      farg: run.farg ?? null,
    })),
    [
      { text: 'Röd', storlek: 24, fet: true, kursiv: false, farg: '#ff0000' },
      { text: ' normal', storlek: 12, fet: false, kursiv: true, farg: '#202124' },
    ],
  )
})

function harVerktyg() {
  const soffice = spawnSync('soffice', ['--version'], { encoding: 'utf8' })
  const python = spawnSync(PYTHON, ['-c', 'import pptx'], { encoding: 'utf8' })
  return soffice.status === 0 && python.status === 0
}

test('bildövergångar följer med ut och in i pptx', async () => {
  const källa = await läs('text.pptx')
  källa.slides[0].övergång = 'toning'
  källa.slides[1].övergång = 'glid'
  const buffer = skrivPptx(källa, new Map())
  const poster = lasZip(buffer)
  const slide1 = new TextDecoder().decode(poster.get('ppt/slides/slide1.xml'))
  assert.match(slide1, /<p:transition[^>]*>\s*<p:fade\s*\/>\s*<\/p:transition>/)

  const igen = lasPptx(buffer, { titel: 'text.pptx' })
  assert.equal(igen.slides[0].övergång, 'toning')
  assert.equal(igen.slides[1].övergång, 'glid')
})

test('en bild utan övergång får ingen transition i filen', async () => {
  const källa = await läs('text.pptx')
  const poster = lasZip(skrivPptx(källa, new Map()))
  const slide1 = new TextDecoder().decode(poster.get('ppt/slides/slide1.xml'))
  assert.doesNotMatch(slide1, /p:transition/)
  assert.equal(lasPptx(skrivPptx(källa, new Map())).slides[0].övergång, 'ingen')
})

test('formbibliotekets former skrivs som riktiga pptx-former och läses tillbaka', async () => {
  const källa = await läs('former.pptx')
  const nya = ['romb', 'hexagon', 'parallellogram', 'chevron', 'plus', 'dubbelpil']
  källa.slides[0].element = nya.map((form, i) => ({
    typ: 'form', form, x: 20 + i * 40, y: 20, bredd: 30, hojd: 30,
    fyllning: '#e8f0fe', linje: { farg: '#1a73e8', bredd: 2, stil: 'heldragen' }, runs: [],
  }))
  const buffer = skrivPptx(källa, new Map())
  const slide1 = new TextDecoder().decode(lasZip(buffer).get('ppt/slides/slide1.xml'))
  assert.doesNotMatch(slide1, /prst="rect"/, 'ingen form faller tillbaka på rektangel')
  const igen = lasPptx(buffer, { titel: 'former.pptx' })
  assert.deepEqual(igen.slides[0].element.map((el) => el.form), nya)
})
