import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  saneraPresentation,
  skapaPresentation,
  lasPresentation,
  sparaPresentation,
  STANDARD_STORLEK,
} from '../../server/presentation.mjs'

const UUID = '68053c5d-109d-4737-865c-73ffe9b2c39b'

test('nya presentationer får en tom bild i 16:9', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-pres-'))
  try {
    const p = await skapaPresentation(dataDir, { titel: '  Lägesbild  ' })
    assert.equal(p.titel, 'Lägesbild')
    assert.equal(p.version, 1)
    assert.deepEqual(p.storlek, STANDARD_STORLEK)
    assert.equal(p.slides.length, 1)
    assert.equal(p.slides[0].element.length, 0)
    assert.equal(p.slides[0].bakgrund, '#ffffff')
    assert.equal(p.tema.typsnitt, 'Liberation Sans')
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('element saneras och okända typer faller bort', () => {
  const ren = saneraPresentation({
    titel: 'Test',
    slides: [{
      bakgrund: '#ABCDEF',
      anteckningar: 'Anteckning',
      element: [
        { typ: 'text', x: 10, y: 20, bredd: 300, hojd: 100, justering: 'center', lodratt: 'mitten', runs: [{ text: 'Hej', fet: true, lank: { href: 'javascript:alert(1)' } }] },
        { typ: 'form', form: 'ellips', x: 10, y: 20, bredd: 100, hojd: 100, fyllning: 'red', linje: { farg: '#123456', bredd: 99 }, runs: [{ text: 'Form' }] },
        { typ: 'bild', fil: 'inte-uuid', bredd: 100, hojd: 100 },
        { typ: 'skript', x: 0, y: 0 },
      ],
    }],
  })

  assert.equal(ren.slides.length, 1)
  assert.equal(ren.slides[0].bakgrund, '#abcdef')
  assert.equal(ren.slides[0].element.length, 2)
  assert.equal(ren.slides[0].element[0].runs[0].lank, undefined)
  assert.equal(ren.slides[0].element[1].form, 'ellips')
  assert.equal(ren.slides[0].element[1].fyllning, '#e8f0fe')
  assert.equal(ren.slides[0].element[1].linje.bredd, 40)
  assert.equal(ren.slides[0].element[1].linje.farg, '#123456')
})

test('bilder kräver en Drive-referens', () => {
  const ren = saneraPresentation({
    slides: [{ element: [
      { typ: 'bild', fil: UUID, x: 0, y: 0, bredd: 200, hojd: 100 },
      { typ: 'bild', fil: '../etc/passwd', x: 0, y: 0, bredd: 200, hojd: 100 },
    ] }],
  })
  assert.equal(ren.slides[0].element.length, 1)
  assert.equal(ren.slides[0].element[0].fil, UUID)
})

test('tak för antal bilder och element', () => {
  assert.throws(
    () => saneraPresentation({ slides: Array.from({ length: 201 }, () => ({})) }),
    /för många bilder/i,
  )
  assert.throws(
    () => saneraPresentation({ slides: [{ element: Array.from({ length: 1001 }, () => ({ typ: 'text' })) }] }),
    /för många element/i,
  )
})

test('version krävs, konflikt upptäcks och sparningen räknar upp', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-pres-version-'))
  try {
    const p = await skapaPresentation(dataDir, { titel: 'V' })
    await assert.rejects(
      () => sparaPresentation(dataDir, p.id, { titel: 'Utan version' }),
      /version krävs/,
    )

    const första = await sparaPresentation(dataDir, p.id, {
      version: 1,
      titel: 'Första',
      slides: [{ element: [{ typ: 'text', x: 0, y: 0, bredd: 200, hojd: 100, runs: [{ text: 'Hej' }] }] }],
    })
    assert.equal(första.presentation.version, 2)
    assert.equal(första.presentation.slides[0].element.length, 1)

    const gammal = await sparaPresentation(dataDir, p.id, { version: 1, titel: 'Gammal' })
    assert.equal(gammal.konflikt, true)
    assert.equal(gammal.aktuell.version, 2)

    const läst = await lasPresentation(dataDir, p.id)
    assert.equal(läst.titel, 'Första')
    assert.equal(läst.slides[0].element[0].typ, 'text')
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('grupper behåller små mått, rotation, media och undergrupper efter sparning', () => {
  const rad = { typ: 'form', xPct: 0.1234, breddPct: 0.005, rotation: 30 }
  const inre = { typ: 'grupp', barn: [rad, { typ: 'media', media: 'ljud', fil: UUID }] }
  const grupp = { typ: 'grupp', barn: [inre, ...Array(50).fill(rad)] }
  const ren = saneraPresentation({ slides: [{ element: [grupp] }] })
  const barn = ren.slides[0].element[0].barn
  assert.equal(barn.length, 51)
  assert.equal(barn[0].barn[1].fil, UUID)
  assert.equal(barn[0].barn[0].breddPct, 0.005)
  assert.equal(barn[1].xPct, 0.1234)
  assert.equal(barn[1].rotation, 30)
  assert.deepEqual(saneraPresentation(ren).slides, ren.slides)
})

test('avgruppering bevarar objektens rotation och roterar deras mittpunkter', async () => {
  const { skapaModell } = await import('../../web/presentation/modell.js')
  const barn = { typ: 'form', rotation: 30, xPct: 0, yPct: 0, breddPct: 0.5, hojdPct: 1 }
  const grupp = { typ: 'grupp', id: UUID, x: 0, y: 0, bredd: 100, hojd: 100, rotation: 90, barn: [barn] }
  const modell = skapaModell({ slides: [{ element: [grupp] }] })
  modell.avgrupperaElement(0, UUID)
  const [form] = modell.slide(0).element
  assert.equal(form.rotation, 120)
  assert.equal(form.x, 25)
  assert.equal(form.y, -25)
})

test('bildbeskärning behåller andelar under en tiondel', () => {
  const bild = {
    typ: 'bild',
    fil: UUID,
    x: 0,
    y: 0,
    bredd: 1280,
    hojd: 720,
    beskarning: { vanster: 0, topp: 0.01614, hoger: 0.42317, botten: 0 },
  }
  const ren = saneraPresentation({ slides: [{ element: [bild] }] })
  assert.deepEqual(ren.slides[0].element[0].beskarning, {
    vanster: 0,
    topp: 0.01614,
    hoger: 0.42317,
    botten: 0,
  })
  // Sanering ska vara idempotent: en sparad presentation får inte krympa
  // beskärningen ytterligare varje gång den läses om.
  assert.deepEqual(saneraPresentation(ren).slides, ren.slides)
})

test('lager och giltiga kopplingar bevaras, även med omvänd dubblett', () => {
  const b = crypto.randomUUID()
  const bild = saneraPresentation({ slides: [{
    element: [{ typ: 'form', id: UUID, underlag: true }, { typ: 'form', id: b }],
    underlag: 'last',
    kopplingar: [[UUID, b], [UUID, UUID], [b, UUID], [b, 'saknas'], null],
  }] }).slides[0]
  assert.deepEqual(bild.kopplingar, [[UUID, b]])
  assert.equal(bild.underlag, 'last')
  assert.equal(bild.element[0].underlag, true)
})
