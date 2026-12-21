// Urskiljningsnätet räknat på processorn.
//
// Två skäl att ha den här vid sidan av WebGL-versionen:
//
//   1. Den är facit. Shaders går inte att stega igenom, och ett fel i en
//      shader ser ut som ett fel i vikterna. Varje op finns här i en form som
//      går att läsa rad för rad och prova mot handräknade tal.
//   2. Den är reserven. En webbläsare utan WebGL2, eller en som tappar
//      kontexten, ska få en mask ändå - långsammare, i mindre upplösning.
//
// Tensorer ligger som NHWC: rad för rad, och inom en rad kanal för kanal.
// Samma ordning som TFLite använder, så att vikter inte behöver flyttas om.

const AKTIVERING = {
  'linjär': (v) => v,
  relu: (v) => (v > 0 ? v : 0),
  relu6: (v) => (v < 0 ? 0 : v > 6 ? 6 : v),
  // hardswish: x · relu6(x + 3) / 6. MobileNetV3 använder den i stället för
  // swish, eftersom den är billig och tillräckligt lik.
  hardswish: (v) => {
    const h = v + 3
    return v * (h < 0 ? 0 : h > 6 ? 6 : h) / 6
  },
  sigmoid: (v) => 1 / (1 + Math.exp(-v)),
}

export function aktivera(namn = 'linjär') {
  const fn = AKTIVERING[namn]
  if (!fn) throw new Error(`Okänd aktivering: ${namn}`)
  return fn
}

export function skapaTensor(höjd, bredd, kanaler) {
  return { höjd, bredd, kanaler, data: new Float32Array(höjd * bredd * kanaler) }
}

// Utstorlek för ett steg med "same"-utfyllnad, som TFLite räknar den.
export function sammaUt(in_, steg) {
  return Math.ceil(in_ / steg)
}

function sammaStart(in_, ut, kärna, steg) {
  // Hur långt utanför bilden fönstret börjar. TFLite lägger den udda
  // bildpunkten till höger och nedåt, därför golv och inte tak.
  return Math.floor(Math.max(0, (ut - 1) * steg + kärna - in_) / 2)
}

// Vanlig faltning. Vikten ligger som [ut, kärna, kärna, in], som i TFLite.
export function konv(indata, { vikt, bias, kärna, steg = 1, in: kIn, ut: kUt, aktivering }) {
  const utH = sammaUt(indata.höjd, steg)
  const utB = sammaUt(indata.bredd, steg)
  const svar = skapaTensor(utH, utB, kUt)
  const startY = sammaStart(indata.höjd, utH, kärna, steg)
  const startX = sammaStart(indata.bredd, utB, kärna, steg)
  const fn = aktivera(aktivering)
  for (let y = 0; y < utH; y++) {
    for (let x = 0; x < utB; x++) {
      for (let k = 0; k < kUt; k++) {
        let summa = bias ? bias[k] : 0
        for (let ky = 0; ky < kärna; ky++) {
          const iy = y * steg + ky - startY
          if (iy < 0 || iy >= indata.höjd) continue
          for (let kx = 0; kx < kärna; kx++) {
            const ix = x * steg + kx - startX
            if (ix < 0 || ix >= indata.bredd) continue
            const inBas = (iy * indata.bredd + ix) * kIn
            const vBas = ((k * kärna + ky) * kärna + kx) * kIn
            for (let c = 0; c < kIn; c++) summa += indata.data[inBas + c] * vikt[vBas + c]
          }
        }
        svar.data[(y * utB + x) * kUt + k] = fn(summa)
      }
    }
  }
  return svar
}

// Djupvis faltning: en kärna per kanal, ingen blandning mellan kanaler.
// Vikten ligger som [kärna, kärna, kanaler].
export function djupkonv(indata, { vikt, bias, kärna, steg = 1, aktivering }) {
  const kanaler = indata.kanaler
  const utH = sammaUt(indata.höjd, steg)
  const utB = sammaUt(indata.bredd, steg)
  const svar = skapaTensor(utH, utB, kanaler)
  const startY = sammaStart(indata.höjd, utH, kärna, steg)
  const startX = sammaStart(indata.bredd, utB, kärna, steg)
  const fn = aktivera(aktivering)
  for (let y = 0; y < utH; y++) {
    for (let x = 0; x < utB; x++) {
      for (let c = 0; c < kanaler; c++) {
        let summa = bias ? bias[c] : 0
        for (let ky = 0; ky < kärna; ky++) {
          const iy = y * steg + ky - startY
          if (iy < 0 || iy >= indata.höjd) continue
          for (let kx = 0; kx < kärna; kx++) {
            const ix = x * steg + kx - startX
            if (ix < 0 || ix >= indata.bredd) continue
            summa += indata.data[(iy * indata.bredd + ix) * kanaler + c] *
              vikt[(ky * kärna + kx) * kanaler + c]
          }
        }
        svar.data[(y * utB + x) * kanaler + c] = fn(summa)
      }
    }
  }
  return svar
}

// Transponerad faltning med steg: den uppskalning selfie-modellen slutar med.
// Vikten ligger som [ut, kärna, kärna, in], samma ordning som konv.
export function konvtranspose(indata, { vikt, bias, kärna, steg = 2, in: kIn, ut: kUt, aktivering }) {
  const utH = indata.höjd * steg
  const utB = indata.bredd * steg
  const svar = skapaTensor(utH, utB, kUt)
  const fn = aktivera(aktivering)
  // Räkna utifrån utpunkten, inte inpunkten: då skrivs varje utvärde en gång
  // och behöver inte summeras i efterhand.
  const startY = Math.floor(Math.max(0, kärna - steg) / 2)
  const startX = startY
  for (let y = 0; y < utH; y++) {
    for (let x = 0; x < utB; x++) {
      for (let k = 0; k < kUt; k++) {
        let summa = bias ? bias[k] : 0
        for (let ky = 0; ky < kärna; ky++) {
          const tälj = y + startY - ky
          if (tälj % steg !== 0) continue
          const iy = tälj / steg
          if (iy < 0 || iy >= indata.höjd) continue
          for (let kx = 0; kx < kärna; kx++) {
            const täljX = x + startX - kx
            if (täljX % steg !== 0) continue
            const ix = täljX / steg
            if (ix < 0 || ix >= indata.bredd) continue
            const inBas = (iy * indata.bredd + ix) * kIn
            const vBas = ((k * kärna + ky) * kärna + kx) * kIn
            for (let c = 0; c < kIn; c++) summa += indata.data[inBas + c] * vikt[vBas + c]
          }
        }
        svar.data[(y * utB + x) * kUt + k] = fn(summa)
      }
    }
  }
  return svar
}

// Linjär uppskalning. `hörnJusterad` väljer mellan de två tolkningar som
// finns i omlopp: TFLites align_corners och den vanliga halvpunktsvarianten.
export function uppskala(indata, { bredd, höjd, hörnJusterad = false }) {
  const svar = skapaTensor(höjd, bredd, indata.kanaler)
  const skalaY = hörnJusterad && höjd > 1
    ? (indata.höjd - 1) / (höjd - 1)
    : indata.höjd / höjd
  const skalaX = hörnJusterad && bredd > 1
    ? (indata.bredd - 1) / (bredd - 1)
    : indata.bredd / bredd
  for (let y = 0; y < höjd; y++) {
    let v = hörnJusterad ? y * skalaY : (y + 0.5) * skalaY - 0.5
    if (v < 0) v = 0
    if (v > indata.höjd - 1) v = indata.höjd - 1
    const y0 = Math.min(indata.höjd - 1, Math.floor(v))
    const y1 = Math.min(indata.höjd - 1, y0 + 1)
    const wy = v - y0
    for (let x = 0; x < bredd; x++) {
      let u = hörnJusterad ? x * skalaX : (x + 0.5) * skalaX - 0.5
      if (u < 0) u = 0
      if (u > indata.bredd - 1) u = indata.bredd - 1
      const x0 = Math.min(indata.bredd - 1, Math.floor(u))
      const x1 = Math.min(indata.bredd - 1, x0 + 1)
      const wx = u - x0
      for (let c = 0; c < indata.kanaler; c++) {
        const a = indata.data[(y0 * indata.bredd + x0) * indata.kanaler + c]
        const b = indata.data[(y0 * indata.bredd + x1) * indata.kanaler + c]
        const d = indata.data[(y1 * indata.bredd + x0) * indata.kanaler + c]
        const e = indata.data[(y1 * indata.bredd + x1) * indata.kanaler + c]
        const övre = a + (b - a) * wx
        const nedre = d + (e - d) * wx
        svar.data[(y * bredd + x) * indata.kanaler + c] = övre + (nedre - övre) * wy
      }
    }
  }
  return svar
}

export function addera(a, b, { aktivering } = {}) {
  if (a.data.length !== b.data.length) throw new Error('Tensorerna har olika storlek')
  const fn = aktivera(aktivering)
  const svar = skapaTensor(a.höjd, a.bredd, a.kanaler)
  for (let i = 0; i < a.data.length; i++) svar.data[i] = fn(a.data[i] + b.data[i])
  return svar
}

export function tillämpa(indata, { aktivering }) {
  const fn = aktivera(aktivering)
  const svar = skapaTensor(indata.höjd, indata.bredd, indata.kanaler)
  for (let i = 0; i < indata.data.length; i++) svar.data[i] = fn(indata.data[i])
  return svar
}

// Kör ett helt nät ur en läst viktfil. Varje lager får sin indata från det
// föregående, utom `addera` som också läser ett tidigare lager ur `från`.
export function kör(modell, indata) {
  const mellanlager = []
  let aktuell = indata
  for (const lager of modell.lager) {
    const vikt = lager.vikt === undefined ? null : modell.block[lager.vikt]
    const bias = lager.bias === undefined || lager.bias === null ? null : modell.block[lager.bias]
    const val = { ...lager, vikt, bias }
    switch (lager.typ) {
      case 'konv': aktuell = konv(aktuell, val); break
      case 'djupkonv': aktuell = djupkonv(aktuell, val); break
      case 'konvtranspose': aktuell = konvtranspose(aktuell, val); break
      case 'uppskala': aktuell = uppskala(aktuell, val); break
      case 'aktivering': aktuell = tillämpa(aktuell, val); break
      case 'addera': aktuell = addera(aktuell, mellanlager[lager.från], val); break
      default: throw new Error(`Okänt lager: ${lager.typ}`)
    }
    mellanlager.push(aktuell)
  }
  return aktuell
}
