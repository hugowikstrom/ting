// Nätets matematik, provad mot handräknade tal.
//
// Vi har ingen modellfil. Det går ändå att veta om matematiken stämmer: varje
// op körs med vikter som är små nog att räkna ut för hand, och svaret jämförs
// med det uträknade. Går de ihop, så står resten och faller bara på vikterna.

import { strict as assert } from 'node:assert'
import test from 'node:test'
import {
  addera, aktivera, djupkonv, konv, konvtranspose, kör, sammaUt, skapaTensor, uppskala,
} from '../../web/meet/natverk-cpu.js'
import { f16TillF32, f32TillF16, läsVikter, skrivVikter } from '../../web/meet/vikter.js'

function tensor(höjd, bredd, kanaler, värden) {
  const t = skapaTensor(höjd, bredd, kanaler)
  t.data.set(värden)
  return t
}

function nära(a, b, tål = 1e-5, vad = '') {
  assert.ok(Math.abs(a - b) <= tål, `${vad} ${a} ≠ ${b}`)
}

function näraLista(a, b, tål = 1e-5) {
  assert.equal(a.length, b.length, 'olika längd')
  for (let i = 0; i < a.length; i++) nära(a[i], b[i], tål, `index ${i}:`)
}

// --- aktiveringar -----------------------------------------------------

test('aktiveringarna räknar som de ska', () => {
  assert.equal(aktivera('relu')(-2), 0)
  assert.equal(aktivera('relu')(2.5), 2.5)
  assert.equal(aktivera('relu6')(9), 6)
  assert.equal(aktivera('relu6')(-9), 0)
  assert.equal(aktivera('relu6')(3.25), 3.25)
  // hardswish(x) = x·relu6(x+3)/6
  // -0 och 0 är samma tal i räkning men inte för assert.equal.
  assert.ok(aktivera('hardswish')(-4) === 0, 'under -3 är den noll')
  assert.equal(aktivera('hardswish')(4), 4, 'över 3 är den x')
  nära(aktivera('hardswish')(0), 0)
  nära(aktivera('hardswish')(1), 1 * 4 / 6)
  nära(aktivera('hardswish')(-1), -1 * 2 / 6)
  nära(aktivera('sigmoid')(0), 0.5)
  nära(aktivera('sigmoid')(2), 0.880797, 1e-5)
  assert.throws(() => aktivera('gurka'), /Okänd aktivering/)
})

// --- faltning ---------------------------------------------------------

test('en faltning med enhetskärna lämnar bilden orörd', () => {
  // 1×1-kärna med vikten 1 och ingen bias: utdata ska bli indata.
  const in_ = tensor(2, 3, 1, [1, 2, 3, 4, 5, 6])
  const ut = konv(in_, { vikt: Float32Array.from([1]), bias: null, kärna: 1, steg: 1, in: 1, ut: 1 })
  assert.deepEqual([...ut.data], [1, 2, 3, 4, 5, 6])
  assert.equal(ut.höjd, 2)
  assert.equal(ut.bredd, 3)
})

test('en 3×3-faltning räknar rätt summa och utfyllnad', () => {
  // Bilden:        Kärnan (allt ettor):
  //   1 2 3          1 1 1
  //   4 5 6          1 1 1
  //   7 8 9          1 1 1
  // Mitten (1,1) ska bli hela summan 45. Hörnet (0,0) ska bli 1+2+4+5 = 12,
  // eftersom utfyllnaden utanför bilden är noll.
  const in_ = tensor(3, 3, 1, [1, 2, 3, 4, 5, 6, 7, 8, 9])
  const vikt = Float32Array.from(new Array(9).fill(1))
  const ut = konv(in_, { vikt, bias: Float32Array.from([0]), kärna: 3, steg: 1, in: 1, ut: 1 })
  assert.equal(ut.data[0], 12, 'övre vänstra hörnet')
  assert.equal(ut.data[4], 45, 'mitten')
  assert.equal(ut.data[8], 28, 'nedre högra hörnet: 5+6+8+9')
  assert.equal(ut.data[1], 21, 'övre mitten: 1+2+3+4+5+6')
})

test('biasen läggs till per utkanal, och aktiveringen efter', () => {
  const in_ = tensor(1, 1, 2, [3, 4])
  // Två utkanaler: den ena summerar, den andra tar skillnaden.
  const vikt = Float32Array.from([1, 1, 1, -1])
  const bias = Float32Array.from([0.5, 10])
  const ut = konv(in_, { vikt, bias, kärna: 1, steg: 1, in: 2, ut: 2, aktivering: 'relu' })
  assert.equal(ut.data[0], 7.5, '3+4+0.5')
  assert.equal(ut.data[1], 9, '3-4+10')
  // Med relu ska ett negativt svar klippas.
  const ut2 = konv(in_, {
    vikt, bias: Float32Array.from([0, -100]), kärna: 1, steg: 1, in: 2, ut: 2, aktivering: 'relu',
  })
  assert.equal(ut2.data[1], 0)
})

test('steg 2 halverar och följer TFLites utfyllnad', () => {
  // 4×4 med steg 2 ger 2×2. Fönstret börjar på -0 för jämn storlek: en 3×3
  // kärna över 4 bildpunkter med steg 2 ger utfyllnad 1 vänster och 1 höger.
  assert.equal(sammaUt(4, 2), 2)
  assert.equal(sammaUt(5, 2), 3)
  assert.equal(sammaUt(144, 2), 72)
  const in_ = tensor(4, 4, 1, [
    1, 0, 0, 0,
    0, 0, 0, 0,
    0, 0, 0, 0,
    0, 0, 0, 0,
  ])
  const vikt = Float32Array.from(new Array(9).fill(1))
  const ut = konv(in_, { vikt, bias: null, kärna: 3, steg: 2, in: 1, ut: 1 })
  assert.equal(ut.höjd, 2)
  assert.equal(ut.bredd, 2)
  // Ettan i hörnet ska nås av första fönstret och bara av det.
  assert.equal(ut.data[0], 1)
  assert.equal(ut.data[1], 0)
  assert.equal(ut.data[2], 0)
  assert.equal(ut.data[3], 0)
})

test('faltningen blandar kanaler men djupkonv gör det inte', () => {
  // Två kanaler, 1×1. Vanlig faltning med vikten [1,1] ska summera dem.
  const in_ = tensor(1, 1, 2, [2, 5])
  const blandad = konv(in_, { vikt: Float32Array.from([1, 1]), bias: null, kärna: 1, steg: 1, in: 2, ut: 1 })
  assert.equal(blandad.data[0], 7)
  // Djupvis faltning med samma vikt ska hålla kanalerna isär.
  const djup = djupkonv(in_, { vikt: Float32Array.from([1, 1]), bias: null, kärna: 1, steg: 1 })
  assert.equal(djup.kanaler, 2)
  assert.deepEqual([...djup.data], [2, 5])
})

test('djupkonv räknar en kärna per kanal', () => {
  // 1×3 med två kanaler och en 3×3-kärna, alltså [3, 3, 2] vikter.
  // Kanal 0 får en etta i mitten (oförändrad), kanal 1 en etta till vänster
  // om mitten (hämtar värdet bredvid).
  const in_ = tensor(1, 3, 2, [10, 1, 20, 2, 30, 3])
  const vikt = new Float32Array(3 * 3 * 2)
  vikt[(1 * 3 + 1) * 2 + 0] = 1
  vikt[(1 * 3 + 0) * 2 + 1] = 1
  const ut = djupkonv(in_, { vikt, bias: null, kärna: 3, steg: 1 })
  assert.equal(ut.data[0], 10, 'kanal 0 vid x=0 oförändrad')
  assert.equal(ut.data[2], 20, 'kanal 0 vid x=1')
  assert.equal(ut.data[1], 0, 'kanal 1 vid x=0 hämtar utanför bilden')
  assert.equal(ut.data[3], 1, 'kanal 1 vid x=1 hämtar värdet till vänster')
  assert.equal(ut.data[5], 2, 'kanal 1 vid x=2')
})

// --- uppskalning ------------------------------------------------------

test('transponerad faltning med 2×2-kärna och steg 2 kopierar ut fyra punkter', () => {
  // Selfie-modellens sista lager har just den formen: 1×2×2×16 med steg 2.
  // Med vikten 1 överallt ska varje inpunkt fylla sin egen 2×2-ruta.
  const in_ = tensor(1, 2, 1, [3, 7])
  const vikt = Float32Array.from([1, 1, 1, 1])
  const ut = konvtranspose(in_, { vikt, bias: null, kärna: 2, steg: 2, in: 1, ut: 1 })
  assert.equal(ut.höjd, 2)
  assert.equal(ut.bredd, 4)
  assert.deepEqual([...ut.data], [3, 3, 7, 7, 3, 3, 7, 7])
})

test('transponerad faltning lägger på bias och aktivering', () => {
  const in_ = tensor(1, 1, 1, [1])
  const ut = konvtranspose(in_, {
    vikt: Float32Array.from([1, 2, 3, 4]), bias: Float32Array.from([0]),
    kärna: 2, steg: 2, in: 1, ut: 1,
  })
  // Kärnan läggs ut över 2×2 i ordningen [ky][kx].
  assert.deepEqual([...ut.data], [1, 2, 3, 4])
  const medSigmoid = konvtranspose(in_, {
    vikt: Float32Array.from([0, 0, 0, 0]), bias: Float32Array.from([0]),
    kärna: 2, steg: 2, in: 1, ut: 1, aktivering: 'sigmoid',
  })
  for (const v of medSigmoid.data) nära(v, 0.5)
})

test('linjär uppskalning dubblar och behåller kanterna', () => {
  const in_ = tensor(1, 2, 1, [0, 10])
  const ut = uppskala(in_, { bredd: 4, höjd: 1 })
  // Halvpunktsvarianten: utpunkternas mitt faller på 0,25 / 0,75 / 1,25 / 1,75
  // i inkoordinater, klämt till [0,1] → 0, 2.5, 7.5, 10.
  näraLista([...ut.data], [0, 2.5, 7.5, 10])
  const hörn = uppskala(in_, { bredd: 3, höjd: 1, hörnJusterad: true })
  näraLista([...hörn.data], [0, 5, 10])
})

test('uppskalningen håller kanalerna isär', () => {
  const in_ = tensor(1, 2, 2, [0, 100, 10, 200])
  const ut = uppskala(in_, { bredd: 4, höjd: 1 })
  näraLista([ut.data[0], ut.data[2], ut.data[4], ut.data[6]], [0, 2.5, 7.5, 10])
  näraLista([ut.data[1], ut.data[3], ut.data[5], ut.data[7]], [100, 125, 175, 200])
})

test('addera lägger ihop två lager', () => {
  const a = tensor(1, 2, 1, [1, -5])
  const b = tensor(1, 2, 1, [2, 1])
  assert.deepEqual([...addera(a, b).data], [3, -4])
  assert.deepEqual([...addera(a, b, { aktivering: 'relu' }).data], [3, 0])
  assert.throws(() => addera(a, tensor(1, 3, 1, [0, 0, 0])), /olika storlek/)
})

// --- viktfilen --------------------------------------------------------

test('halvprecision fram och tillbaka', () => {
  for (const v of [0, 1, -1, 0.5, -0.5, 2, 1024, -1024, 0.0001220703125, 65504, -65504]) {
    nära(f16TillF32(f32TillF16(v)), v, Math.abs(v) * 1e-3 + 1e-7, `${v}:`)
  }
  assert.equal(f16TillF32(f32TillF16(0)), 0)
  assert.equal(f16TillF32(f32TillF16(Infinity)), Infinity)
  assert.ok(Number.isNaN(f16TillF32(f32TillF16(NaN))))
  // Ett tal som inte ryms i f16 blir oändligt, inte tyst fel.
  assert.equal(f16TillF32(f32TillF16(1e6)), Infinity)
})

test('viktfilen skrivs och läses tillbaka oförändrad', () => {
  const vikt = Float32Array.from([0.5, -0.25, 1, 2, -3, 0.125, 0, 7, 1.5])
  const bias = Float32Array.from([0.75])
  const fil = skrivVikter({
    namn: 'prov',
    licens: 'Apache-2.0',
    in: { bredd: 4, höjd: 4, kanaler: 1 },
    ut: { bredd: 4, höjd: 4, kanaler: 1 },
    lager: [{ typ: 'konv', kärna: 3, steg: 1, in: 1, ut: 1, aktivering: 'relu', vikt: 0, bias: 1 }],
    block: [
      { värden: vikt, form: [1, 3, 3, 1] },
      { värden: bias, form: [1] },
    ],
  })
  const läst = läsVikter(fil)
  assert.equal(läst.namn, 'prov')
  assert.equal(läst.licens, 'Apache-2.0')
  assert.equal(läst.lager.length, 1)
  näraLista([...läst.block[0]], [...vikt], 0)
  näraLista([...läst.block[1]], [...bias], 0)
})

test('ett block i halvprecision halverar storleken och läses tillbaka', () => {
  const värden = Float32Array.from([0.5, -0.25, 1, 2])
  const bas = {
    in: { bredd: 1, höjd: 1, kanaler: 4 }, ut: { bredd: 1, höjd: 1, kanaler: 1 },
    lager: [{ typ: 'konv', kärna: 1, steg: 1, in: 4, ut: 1, vikt: 0 }],
  }
  const f32 = skrivVikter({ ...bas, block: [{ värden, form: [1, 1, 1, 4], typ: 'f32' }] })
  const f16 = skrivVikter({ ...bas, block: [{ värden, form: [1, 1, 1, 4], typ: 'f16' }] })
  assert.ok(f16.byteLength < f32.byteLength, 'f16 ska vara mindre')
  // De här värdena är exakta i halvprecision.
  näraLista([...läsVikter(f16).block[0]], [...värden], 0)
})

test('en skadad viktfil vägrar läsas i stället för att tolkas fel', () => {
  const giltig = skrivVikter({
    in: { bredd: 1, höjd: 1, kanaler: 1 }, ut: { bredd: 1, höjd: 1, kanaler: 1 },
    lager: [{ typ: 'konv', kärna: 1, steg: 1, in: 1, ut: 1, vikt: 0 }],
    block: [{ värden: Float32Array.from([1]), form: [1, 1, 1, 1] }],
  })
  assert.throws(() => läsVikter(new Uint8Array(4)), /för kort/)
  const felMagi = giltig.slice()
  felMagi[0] = 88
  assert.throws(() => läsVikter(felMagi), /fel inledning/)
  const kapad = giltig.slice(0, giltig.byteLength - 2)
  assert.throws(() => läsVikter(kapad), /utanför filen/)
  // Ett huvud som ljuger om längden ska inte få läsa förbi filslutet.
  const långtHuvud = giltig.slice()
  new DataView(långtHuvud.buffer).setUint32(8, 10_000, true)
  assert.throws(() => läsVikter(långtHuvud), /utanför filen/)
})

test('ett lager med fel form avvisas', () => {
  const fil = skrivVikter({
    in: { bredd: 2, höjd: 2, kanaler: 1 }, ut: { bredd: 2, höjd: 2, kanaler: 1 },
    // Säger 3×3-kärna men blocket har bara 4 värden.
    lager: [{ typ: 'konv', kärna: 3, steg: 1, in: 1, ut: 1, vikt: 0 }],
    block: [{ värden: Float32Array.from([1, 2, 3, 4]), form: [1, 2, 2, 1] }],
  })
  assert.throws(() => läsVikter(fil), /konv väntade formen/)
})

test('ett lager som pekar på ett block som inte finns avvisas', () => {
  const fil = skrivVikter({
    in: { bredd: 1, höjd: 1, kanaler: 1 }, ut: { bredd: 1, höjd: 1, kanaler: 1 },
    lager: [{ typ: 'konv', kärna: 1, steg: 1, in: 1, ut: 1, vikt: 0, bias: 9 }],
    block: [{ värden: Float32Array.from([1]), form: [1, 1, 1, 1] }],
  })
  assert.throws(() => läsVikter(fil), /pekar utanför/)
})

// --- hela kedjan ------------------------------------------------------

test('ett helt litet nät körs från viktfil till mask', () => {
  // Nätet: 3 kanaler in → 3×3-faltning med steg 2 → 2×2 transponerad
  // faltning med steg 2 → sigmoid. Samma form som selfie-modellens ändar.
  // Vikterna är valda så att svaret går att räkna i huvudet: faltningen
  // plockar ut den gröna kanalen, uppskalningen kopierar ut den, och
  // sigmoiden gör den till en sannolikhet.
  // Med in=4, kärna=3 och steg=2 lägger TFLite all utfyllnad efter bilden
  // (se provet om utfyllnad nedan). Utpunkt (0,0) börjar därför på inpunkt
  // (0,0), och det är kärnans hörn - inte dess mitt - som träffar där.
  const plock = new Float32Array(1 * 3 * 3 * 3)
  plock[(0 * 3 + 0) * 3 + 1] = 1 // kärnans hörn, kanal 1 (grönt)
  const fil = skrivVikter({
    namn: 'prov-nät',
    licens: 'EUPL-1.2',
    in: { bredd: 4, höjd: 4, kanaler: 3 },
    ut: { bredd: 4, höjd: 4, kanaler: 1 },
    lager: [
      { typ: 'konv', kärna: 3, steg: 2, in: 3, ut: 1, vikt: 0 },
      { typ: 'konvtranspose', kärna: 2, steg: 2, in: 1, ut: 1, vikt: 1, aktivering: 'sigmoid' },
    ],
    block: [
      { värden: plock, form: [1, 3, 3, 3] },
      { värden: Float32Array.from([1, 1, 1, 1]), form: [1, 2, 2, 1] },
    ],
  })
  const modell = läsVikter(fil)

  // En bild där det gröna är 0 överallt utom i (0,0) och (2,2).
  const in_ = skapaTensor(4, 4, 3)
  const sättGrön = (y, x, v) => { in_.data[(y * 4 + x) * 3 + 1] = v }
  sättGrön(0, 0, 100)
  sättGrön(2, 2, -100)
  const ut = kör(modell, in_)

  assert.equal(ut.höjd, 4)
  assert.equal(ut.bredd, 4)
  assert.equal(ut.kanaler, 1)
  // Faltningen med steg 2 plockar (0,0) och (2,2) till utpunkt (0,0) och
  // (1,1); uppskalningen kopierar var och en till sin 2×2-ruta.
  nära(ut.data[0 * 4 + 0], 1, 1e-6, 'starkt grönt blir 1:')
  nära(ut.data[1 * 4 + 1], 1, 1e-6)
  nära(ut.data[2 * 4 + 2], 0, 1e-6, 'starkt negativt blir 0:')
  nära(ut.data[3 * 4 + 3], 0, 1e-6)
  nära(ut.data[0 * 4 + 2], 0.5, 1e-6, 'ingenting blir 0,5:')
})

test('utfyllnaden följer TFLites regel, även när den blir ojämn', () => {
  // TFLite räknar: ut = ceil(in/steg), utfyllnad = max((ut-1)·steg + k - in, 0),
  // och lägger hälften före, resten efter - med heltalsdivision, så en udda
  // bildpunkt hamnar *efter*. Det gäller just modellens egna mått:
  // 144 och 256 med kärna 3 och steg 2 får noll utfyllnad före.
  // Ett nät som fyller ut symmetriskt ger en mask som sitter en halv
  // bildpunkt fel i varje lager, och felen staplas.
  const vikt = new Float32Array(9)
  vikt[0] = 1 // bara kärnans hörn

  // in=4, steg=2: utfyllnad 1, allt efter. Utpunkt 0 börjar på inpunkt 0.
  const fyra = tensor(4, 4, 1, [
    1, 0, 0, 0,
    0, 0, 0, 0,
    0, 0, 2, 0,
    0, 0, 0, 0,
  ])
  const a = konv(fyra, { vikt, bias: null, kärna: 3, steg: 2, in: 1, ut: 1 })
  assert.equal(a.data[0], 1, 'utpunkt (0,0) ska se inpunkt (0,0)')
  assert.equal(a.data[3], 2, 'utpunkt (1,1) ska se inpunkt (2,2)')

  // in=5, steg=2: utfyllnad 2, en före och en efter. Nu är det tvärtom.
  const fem = skapaTensor(5, 5, 1)
  fem.data[0] = 1
  const b = konv(fem, { vikt, bias: null, kärna: 3, steg: 2, in: 1, ut: 1 })
  assert.equal(b.bredd, 3)
  assert.equal(b.data[0], 0, 'med utfyllnad före ser utpunkt (0,0) utanför bilden')

  // Och med steg 1 är utfyllnaden symmetrisk.
  assert.equal(sammaUt(5, 1), 5)
})
