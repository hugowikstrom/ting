import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  GRUNDVAL, maskTillRGBA, maskstorlek, skapaUrskiljning,
} from '../../web/meet/urskiljning.js'
import { jämför, kör, skapaScen } from './urskiljning-prov.mjs'

function tomRuta(bredd, höjd, färg = [180, 175, 168]) {
  const rgba = new Uint8ClampedArray(bredd * höjd * 4)
  for (let i = 0; i < bredd * höjd; i++) {
    rgba[i * 4] = färg[0]
    rgba[i * 4 + 1] = färg[1]
    rgba[i * 4 + 2] = färg[2]
    rgba[i * 4 + 3] = 255
  }
  return rgba
}

test('masken har rutans storlek och ligger mellan 0 och 255', () => {
  const u = skapaUrskiljning({ bredd: 32, höjd: 18 })
  const mask = u.mata(tomRuta(32, 18))
  assert.equal(mask.length, 32 * 18)
  assert.ok([...mask].every((v) => v >= 0 && v <= 255))
})

test('fel rutstorlek ger ett tydligt fel i stället för skräp', () => {
  const u = skapaUrskiljning({ bredd: 32, höjd: 18 })
  assert.throws(() => u.mata(new Uint8ClampedArray(10)), /fel storlek/)
})

test('ett tomt rum ger en tom mask och tillståndet osäker', () => {
  const u = skapaUrskiljning({ bredd: 64, höjd: 36 })
  for (let i = 0; i < 40; i++) u.mata(tomRuta(64, 36))
  assert.equal(u.andel, 0)
  assert.equal(u.tillstånd, 'osäker')
})

test('en person som aldrig rör sig erkänns som osäker i stället för gissad', () => {
  const scen = skapaScen('frusen')
  const u = skapaUrskiljning({ bredd: scen.bredd, höjd: scen.höjd })
  for (let t = 0; t < 60; t++) u.mata(scen.ruta(t).rgba)
  assert.equal(u.tillstånd, 'osäker')
  assert.ok(u.andel < GRUNDVAL.minstaAndel, `andel ${u.andel}`)
})

test('ett inläst rum ger en mask som följer personen', () => {
  for (const namn of ['stilla', 'frusen', 'armar', 'lutar', 'tva']) {
    const scen = skapaScen(namn)
    const r = kör(skapaUrskiljning, scen, { läsRum: true })
    assert.ok(r.iou > 0.85, `${namn}: snitt-IoU ${(r.iou * 100).toFixed(1)} %`)
    assert.ok(r.läcktBakgrund < 0.08, `${namn}: läckt bakgrund ${(r.läcktBakgrund * 100).toFixed(1)} %`)
    assert.equal(r.tillstånd, 'igång')
  }
})

test('ett inläst rum klarar att ljuset skiftar', () => {
  const r = kör(skapaUrskiljning, skapaScen('ljus'), { läsRum: true })
  assert.ok(r.iou > 0.85, `snitt-IoU ${(r.iou * 100).toFixed(1)} %`)
})

test('utan inläst rum hittas personen ändå när hon rör sig', () => {
  for (const [namn, lägst] of [['stilla', 0.85], ['armar', 0.70], ['tva', 0.78], ['ljus', 0.75]]) {
    const r = kör(skapaUrskiljning, skapaScen(namn))
    assert.ok(r.iou > lägst, `${namn}: snitt-IoU ${(r.iou * 100).toFixed(1)} %, krävde ${lägst * 100} %`)
  }
})

test('urskiljningen slår den fasta ellipsen den ersätter', () => {
  const scen = skapaScen('lutar')
  const ny = kör(skapaUrskiljning, scen)
  assert.ok(ny.iou > 0.55, `IoU ${(ny.iou * 100).toFixed(1)} %`)
  // Den gamla lösningen missade en stor del av personen när hon lutade sig.
  assert.ok(ny.missadPerson < 0.05, `missad person ${(ny.missadPerson * 100).toFixed(1)} %`)
})

test('kanten är mjuk, inte hackig', () => {
  const scen = skapaScen('stilla')
  const u = skapaUrskiljning({ bredd: scen.bredd, höjd: scen.höjd })
  for (let i = 0; i < 3; i++) u.lärRum(scen.tomRuta().rgba)
  let mask = null
  for (let t = 0; t < 60; t++) mask = u.mata(scen.ruta(t).rgba)
  // Kanten mäts mot sin egen längd: en hackig mask har bara en bildpunkt
  // mellanläge per konturpunkt, en mjuk har flera.
  let kontur = 0
  for (let y = 0; y < scen.höjd; y++) {
    for (let x = 0; x < scen.bredd; x++) {
      const i = y * scen.bredd + x
      if (mask[i] < 128) continue
      const grannar = [
        x > 0 ? mask[i - 1] : 0,
        x < scen.bredd - 1 ? mask[i + 1] : 0,
        y > 0 ? mask[i - scen.bredd] : 0,
        y < scen.höjd - 1 ? mask[i + scen.bredd] : 0,
      ]
      if (grannar.some((v) => v < 128)) kontur++
    }
  }
  const mellanlägen = [...mask].filter((v) => v > 20 && v < 235).length
  assert.ok(kontur > 50, `konturen är bara ${kontur} bildpunkter`)
  assert.ok(mellanlägen > kontur * 1.5,
    `bara ${mellanlägen} mjuka bildpunkter på en kontur av ${kontur}`)
})

test('masken flimrar inte mellan bildrutor', () => {
  const r = kör(skapaUrskiljning, skapaScen('stilla'), { läsRum: true })
  assert.ok(r.flimmer < 0.02, `flimmer ${(r.flimmer * 100).toFixed(2)} % per bildruta`)
})

test('två personer ger en mask som täcker båda', () => {
  const scen = skapaScen('tva')
  const u = skapaUrskiljning({ bredd: scen.bredd, höjd: scen.höjd })
  for (let i = 0; i < 3; i++) u.lärRum(scen.tomRuta().rgba)
  let mask = null
  let sanning = null
  for (let t = 0; t < 80; t++) {
    const ruta = scen.ruta(t)
    mask = u.mata(ruta.rgba)
    sanning = ruta.sanning
  }
  // Dela rutan i två halvor och kontrollera att båda personerna har hittats.
  for (const [från, till] of [[0, scen.bredd >> 1], [scen.bredd >> 1, scen.bredd]]) {
    let träffar = 0
    let sanna = 0
    for (let y = 0; y < scen.höjd; y++) {
      for (let x = från; x < till; x++) {
        const i = y * scen.bredd + x
        if (sanning[i]) { sanna++; if (mask[i] >= 128) träffar++ }
      }
    }
    assert.ok(sanna > 0 && träffar / sanna > 0.85, `halva fick bara ${träffar}/${sanna}`)
  }
})

test('nollställ börjar om från ingenting', () => {
  const scen = skapaScen('stilla')
  const u = skapaUrskiljning({ bredd: scen.bredd, höjd: scen.höjd })
  for (let i = 0; i < 3; i++) u.lärRum(scen.tomRuta().rgba)
  for (let t = 0; t < 40; t++) u.mata(scen.ruta(t).rgba)
  assert.ok(u.andel > 0.1)
  assert.ok(u.rumLäst)
  u.glömRum()
  assert.equal(u.bildruta, 0)
  assert.equal(u.andel, 0)
  assert.equal(u.rumLäst, false)
  assert.ok([...u.mask].every((v) => v === 0))
})

test('en människa som går ur bild lämnar inget spår kvar', () => {
  const scen = skapaScen('stilla')
  const u = skapaUrskiljning({ bredd: scen.bredd, höjd: scen.höjd })
  for (let i = 0; i < 3; i++) u.lärRum(scen.tomRuta().rgba)
  for (let t = 0; t < 60; t++) u.mata(scen.ruta(t).rgba)
  // Rummet blir tomt. Efter några sekunder ska masken vara borta.
  const tom = scen.tomRuta()
  for (let t = 0; t < 90; t++) u.mata(tom.rgba)
  assert.ok(u.andel < GRUNDVAL.minstaAndel, `andel kvar: ${u.andel}`)
})

test('maskstorlek behåller bildförhållandet', () => {
  assert.deepEqual(maskstorlek(1280, 720, 160), { bredd: 160, höjd: 90 })
  assert.deepEqual(maskstorlek(640, 480, 160), { bredd: 160, höjd: 120 })
  // Aldrig större än källan och aldrig orimligt liten.
  assert.deepEqual(maskstorlek(120, 90, 160), { bredd: 120, höjd: 90 })
  assert.ok(maskstorlek(1280, 720, 10).bredd >= 48)
})

test('maskTillRGBA ger vit bild med masken som alfa', () => {
  const mask = new Uint8ClampedArray([0, 128, 255])
  const ut = maskTillRGBA(mask, new Uint8ClampedArray(12))
  assert.deepEqual([...ut], [255, 255, 255, 0, 255, 255, 255, 128, 255, 255, 255, 255])
})

test('jämför räknar rätt på en känd mask', () => {
  const mask = new Uint8ClampedArray([255, 255, 0, 0])
  const sanning = new Uint8Array([1, 0, 0, 0])
  const r = jämför(mask, sanning)
  assert.equal(r.iou, 0.5)
  assert.equal(r.rätt, 0.75)
  assert.equal(r.missadPerson, 0)
  assert.equal(r.läcktBakgrund, 1 / 3)
})

test('masken har en ändlig höjd även för smala kameror och saknad bredd', () => {
  for (const bredd of [0, 2]) {
    const mask = maskstorlek(bredd, 720)
    assert.ok(mask.höjd >= 27 && mask.höjd <= 320)
  }
})
