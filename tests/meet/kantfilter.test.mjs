// Kantfiltret: kontrollerar matematiken i det guidade filtret med handgjorda
// bilder där svaret går att räkna ut för hand.

import { strict as assert } from 'node:assert'
import test from 'node:test'
import { luma, skapaKantfilter } from '../../web/meet/kantfilter.js'

function rgbaFrånLuma(värden) {
  const ut = new Uint8ClampedArray(värden.length * 4)
  for (let i = 0; i < värden.length; i++) {
    const v = Math.round(värden[i] * 255)
    ut[i * 4] = v
    ut[i * 4 + 1] = v
    ut[i * 4 + 2] = v
    ut[i * 4 + 3] = 255
  }
  return ut
}

// Grå bild: R, G och B lika, så att luman blir samma värde.
function grå(bredd, höjd, fyll) {
  const v = new Float32Array(bredd * höjd)
  for (let y = 0; y < höjd; y++) {
    for (let x = 0; x < bredd; x++) v[y * bredd + x] = fyll(x, y)
  }
  return v
}

// Var masken passerar 0,5 längs en vågrät linje. Mellanrumsvärdet räknas fram
// linjärt, så att kanten går att mäta finare än en bildpunkt.
function kantläge(alfa, bredd, y) {
  for (let x = 0; x < bredd - 1; x++) {
    const a = alfa[y * bredd + x]
    const b = alfa[y * bredd + x + 1]
    if ((a - 0.5) * (b - 0.5) <= 0 && a !== b) return x + (0.5 - a) / (b - a)
  }
  return NaN
}

test('luma väger grönt tyngst och skalar till 0-1', () => {
  const ut = new Float32Array(3)
  luma(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]), ut)
  assert.ok(Math.abs(ut[0] - 0.299) < 1e-6)
  assert.ok(Math.abs(ut[1] - 0.587) < 1e-6)
  assert.ok(Math.abs(ut[2] - 0.114) < 1e-6)
})

test('en jämn ledningsbild ger en rent utjämnad mask', () => {
  // Utan kontrast i ledningen är variansen noll: a blir noll och b blir
  // maskens medelvärde. Resultatet ska då vara masken, lådsuddad, och helt
  // oberoende av ledningens nivå.
  const filter = skapaKantfilter({ radie: 2, brant: 1 })
  filter.sättStorlek(16, 16, 16, 16)
  const mask = new Uint8ClampedArray(16 * 16)
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) mask[y * 16 + x] = x < 8 ? 255 : 0
  filter.läsLedning(rgbaFrånLuma(grå(16, 16, () => 0.5)))
  filter.läsMask(rgbaFrånLuma(grå(16, 16, () => 0.5)))
  const alfa = Float32Array.from(filter.förfina(mask, { utjämna: false }))
  // Mitt i vardera halvan ska masken vara kvar helt.
  assert.ok(alfa[8 * 16 + 1] > 0.98, `vänster kant ${alfa[8 * 16 + 1]}`)
  assert.ok(alfa[8 * 16 + 14] < 0.02, `höger kant ${alfa[8 * 16 + 14]}`)
  // Och kanten ska ligga kvar där den låg, mitt mellan 7 och 8.
  const läge = kantläge(alfa, 16, 8)
  assert.ok(Math.abs(läge - 7.5) < 0.6, `kanten hamnade på ${läge}`)
})

test('masken dras mot ledningsbildens kant', () => {
  // Ledningen har en skarp kant vid x = 10, masken påstår x = 8. Det guidade
  // filtret ska dra masken mot bildens kant. Det kan inte flytta en kant
  // längre än fönstret räcker - det är en lokal regression, ingen sökning -
  // men inom fönstret ska den röra sig åt rätt håll och inte åt fel.
  const bredd = 24
  const höjd = 24
  const filter = skapaKantfilter({ radie: 4, eps: 1e-4, brant: 1 })
  filter.sättStorlek(bredd, höjd, bredd, höjd)
  const bild = rgbaFrånLuma(grå(bredd, höjd, (x) => (x < 10 ? 0.85 : 0.15)))
  filter.läsLedning(bild)
  filter.läsMask(bild)
  const mask = new Uint8ClampedArray(bredd * höjd)
  for (let y = 0; y < höjd; y++) for (let x = 0; x < bredd; x++) mask[y * bredd + x] = x < 8 ? 255 : 0
  const alfa = filter.förfina(mask, { utjämna: false })
  const läge = kantläge(alfa, bredd, 12)
  assert.ok(läge > 7.5, `kanten gick åt fel håll, till ${läge}`)
  assert.ok(läge <= 10, `kanten sköt över bildens kant, till ${läge}`)
  // Masken ska inte heller krypa in över den mörka sidan.
  assert.ok(alfa[12 * bredd + 13] < 0.05, `läckte in i bakgrunden: ${alfa[12 * bredd + 13]}`)
})

test('en grov mask blir skarpare än en rak uppskalning', () => {
  // Masken räknas i 12×12, ledningen och svaret i 48×48. Den raka
  // uppskalningen ger en kant som är fyra bildpunkter bred; det guidade
  // filtret ska ge en betydligt smalare.
  const mb = 12
  const ub = 48
  const skala = ub / mb
  const kant = 28 // i utupplösning
  const filter = skapaKantfilter({ radie: 3, eps: 2e-4, brant: 1 })
  filter.sättStorlek(mb, mb, ub, ub)
  filter.läsLedning(rgbaFrånLuma(grå(ub, ub, (x) => (x < kant ? 0.8 : 0.2))))
  filter.läsMask(rgbaFrånLuma(grå(mb, mb, (x) => ((x + 0.5) * skala < kant ? 0.8 : 0.2))))
  const mask = new Uint8ClampedArray(mb * mb)
  for (let y = 0; y < mb; y++) {
    for (let x = 0; x < mb; x++) mask[y * mb + x] = (x + 0.5) * skala < kant ? 255 : 0
  }
  const alfa = filter.förfina(mask, { utjämna: false })
  // Bredden på övergången: antal bildpunkter mellan 0,1 och 0,9 på rad 24.
  let bredFilter = 0
  for (let x = 0; x < ub; x++) {
    const v = alfa[24 * ub + x]
    if (v > 0.1 && v < 0.9) bredFilter++
  }
  assert.ok(bredFilter <= 3, `kanten är ${bredFilter} bildpunkter bred`)
  // Kanten ska dessutom ligga rätt, inte bara vara smal.
  const läge = kantläge(alfa, ub, 24)
  assert.ok(Math.abs(läge - (kant - 0.5)) < 2, `kanten hamnade på ${läge}, väntade nära ${kant - 0.5}`)
})

test('tidsutjämningen dämpar flimmer men inte rörelse', () => {
  const n = 8
  const filter = skapaKantfilter({ radie: 1, brant: 1, tidsvikt: 0.4, tidströskel: 0.3 })
  filter.sättStorlek(n, n, n, n)
  const jämn = rgbaFrånLuma(grå(n, n, () => 0.5))
  filter.läsLedning(jämn)
  filter.läsMask(jämn)
  const full = new Uint8ClampedArray(n * n).fill(255)
  const tom = new Uint8ClampedArray(n * n).fill(0)

  // Första rutan sätter minnet.
  filter.förfina(full)
  const mitt = 4 * n + 4
  // Ett litet hopp nedåt ska bara följas delvis: det är flimmer. Jämför med
  // det hopp som begärdes, inte med ett påhittat tal.
  const begärt = (255 - 25) / 255
  const litet = new Uint8ClampedArray(n * n).fill(255 - 25)
  const efterLitet = filter.förfina(litet)[mitt]
  const taget = (1 - efterLitet) / (1 - begärt)
  assert.ok(taget < 0.55, `litet hopp följdes till ${(taget * 100).toFixed(0)} %`)
  assert.ok(taget > 0.2, `litet hopp dämpades så hårt att masken fastnar: ${taget}`)

  // Ett stort hopp ska följas nästan helt: det är rörelse.
  filter.glöm()
  filter.förfina(full)
  const efterStort = filter.förfina(tom)[mitt]
  assert.ok(efterStort < 0.05, `stort hopp släpade efter: ${efterStort}`)
})

test('tidsutjämningen konvergerar mot ett stilla värde', () => {
  const n = 8
  const filter = skapaKantfilter({ radie: 1, brant: 1 })
  filter.sättStorlek(n, n, n, n)
  const jämn = rgbaFrånLuma(grå(n, n, () => 0.4))
  filter.läsLedning(jämn)
  filter.läsMask(jämn)
  const halv = new Uint8ClampedArray(n * n).fill(128)
  let sista = 0
  for (let i = 0; i < 30; i++) sista = filter.förfina(halv)[4 * n + 4]
  assert.ok(Math.abs(sista - 128 / 255) < 0.01, `stannade på ${sista}`)
})

test('glöm nollställer minnet så att en ny kamera inte blandas in', () => {
  const n = 8
  const filter = skapaKantfilter({ radie: 1, brant: 1, tidsvikt: 0.3 })
  filter.sättStorlek(n, n, n, n)
  const jämn = rgbaFrånLuma(grå(n, n, () => 0.5))
  filter.läsLedning(jämn)
  filter.läsMask(jämn)
  filter.förfina(new Uint8ClampedArray(n * n).fill(255))
  filter.glöm()
  const efter = filter.förfina(new Uint8ClampedArray(n * n).fill(255 - 20))[4 * n + 4]
  assert.ok(Math.abs(efter - (255 - 20) / 255) < 0.02, `minnet levde kvar: ${efter}`)
})

test('storleksbytet behåller inte gamla buffertar', () => {
  const filter = skapaKantfilter()
  filter.sättStorlek(10, 10, 20, 20)
  assert.equal(filter.alfa.length, 400)
  filter.sättStorlek(10, 10, 40, 30)
  assert.equal(filter.alfa.length, 1200)
  assert.equal(filter.bredd, 40)
  assert.equal(filter.höjd, 30)
  assert.equal(filter.ledning.length, 1200)
})

test('tillRGBA ger vit bild med masken som alfa', () => {
  const filter = skapaKantfilter({ radie: 1, brant: 1 })
  filter.sättStorlek(4, 4, 4, 4)
  filter.läsLedning(rgbaFrånLuma(grå(4, 4, () => 0.5)))
  filter.läsMask(rgbaFrånLuma(grå(4, 4, () => 0.5)))
  filter.förfina(new Uint8ClampedArray(16).fill(255), { utjämna: false })
  const ut = new Uint8ClampedArray(64)
  filter.fyllVitt(ut)
  filter.tillRGBA(ut)
  assert.equal(ut[0], 255)
  assert.equal(ut[1], 255)
  assert.equal(ut[2], 255)
  assert.ok(ut[3] > 250)
})
