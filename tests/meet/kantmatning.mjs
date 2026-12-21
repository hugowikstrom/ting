// Mäter vad kantfiltret gör med masken, före och efter.
// Körs för hand:  node tests/meet/kantmatning.mjs [--ut 480] [--rutor 48] [--bilder]
//
// Samma provsekvenser som tests/meet/matning.mjs, men scenen byggs i två
// upplösningar: 160×90 som urskiljningen räknar i, och en större som masken
// ska ritas ut i. Sanningen hämtas i den större upplösningen. Då går det att
// jämföra två sätt att komma dit:
//
//   rak      - masken skalas upp linjärt, som drawImage gjorde förut
//   filter   - masken förfinas med det guidade filtret mot kamerabilden
//
// Måtten som betyder något är de i kantbandet: en bildpunkt långt inne i
// personen blir rätt med båda metoderna, så hela rutans IoU döljer det som
// skiljer. Kantbandet räknar bara de bildpunkter som ligger nära den sanna
// gränsen, och det är där håret och axlarna sitter.

import { skapaKantfilter } from '../../web/meet/kantfilter.js'
import { skapaUrskiljning } from '../../web/meet/urskiljning.js'
import { SCENER, skapaScen } from './urskiljning-prov.mjs'

function flagga(namn, standard) {
  const i = process.argv.indexOf('--' + namn)
  return i === -1 ? standard : Number(process.argv[i + 1])
}

const UT_BREDD = flagga('ut', 480)
const RUTOR = flagga('rutor', 48)
const UPPVÄRMNING = 24
const MASK_BREDD = 160
const MASK_HÖJD = 90
const UT_HÖJD = Math.round(UT_BREDD * MASK_HÖJD / MASK_BREDD)

// Inställningar går att skruva på från kommandoraden, så att en avvägning
// mellan skärpa och flimmer går att mäta i stället för att gissas.
const INSTÄLLNING = {}
for (const nyckel of ['radie', 'eps', 'brant', 'tidsvikt', 'tidströskel']) {
  const i = process.argv.indexOf('--' + nyckel)
  if (i !== -1) INSTÄLLNING[nyckel] = Number(process.argv[i + 1])
}

// Rak linjär uppskalning - samma matematik som canvas gör med
// imageSmoothingEnabled, så att jämförelsen blir rättvis.
function skalaRakt(mask, mb, mh, ut, ub, uh) {
  const stegX = mb / ub
  const stegY = mh / uh
  for (let y = 0; y < uh; y++) {
    let v = (y + 0.5) * stegY - 0.5
    if (v < 0) v = 0
    if (v > mh - 1) v = mh - 1
    const y0 = Math.min(mh - 1, v | 0)
    const y1 = Math.min(mh - 1, y0 + 1)
    const wy = v - y0
    for (let x = 0; x < ub; x++) {
      let u = (x + 0.5) * stegX - 0.5
      if (u < 0) u = 0
      if (u > mb - 1) u = mb - 1
      const x0 = Math.min(mb - 1, u | 0)
      const x1 = Math.min(mb - 1, x0 + 1)
      const wx = u - x0
      const a = mask[y0 * mb + x0]
      const b = mask[y0 * mb + x1]
      const c = mask[y1 * mb + x0]
      const d = mask[y1 * mb + x1]
      const övre = a + (b - a) * wx
      const nedre = c + (d - c) * wx
      ut[y * ub + x] = (övre + (nedre - övre) * wy) / 255
    }
  }
  return ut
}

// Bildpunkter inom `vidd` steg från den sanna gränsen. Räknas en gång per
// scen och ruta, inte per metod.
function kantband(sanning, bredd, höjd, vidd = 3) {
  const band = new Uint8Array(bredd * höjd)
  for (let y = 0; y < höjd; y++) {
    for (let x = 0; x < bredd; x++) {
      const i = y * bredd + x
      const v = sanning[i]
      let gräns = false
      for (let dy = -1; dy <= 1 && !gräns; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ny = y + dy
          const nx = x + dx
          if (ny < 0 || nx < 0 || ny >= höjd || nx >= bredd) continue
          if (sanning[ny * bredd + nx] !== v) { gräns = true; break }
        }
      }
      if (gräns) band[i] = 1
    }
  }
  // Vidga bandet till angiven vidd.
  for (let steg = 1; steg < vidd; steg++) {
    const kopia = Uint8Array.from(band)
    for (let y = 0; y < höjd; y++) {
      for (let x = 0; x < bredd; x++) {
        if (kopia[y * bredd + x]) continue
        if ((x > 0 && kopia[y * bredd + x - 1]) || (x < bredd - 1 && kopia[y * bredd + x + 1]) ||
          (y > 0 && kopia[(y - 1) * bredd + x]) || (y < höjd - 1 && kopia[(y + 1) * bredd + x])) {
          band[y * bredd + x] = 1
        }
      }
    }
  }
  return band
}

function mät(alfa, sanning, band) {
  let snitt = 0
  let union = 0
  let bandRätt = 0
  let bandAntal = 0
  let absfel = 0
  for (let i = 0; i < sanning.length; i++) {
    const gissning = alfa[i] >= 0.5 ? 1 : 0
    const sant = sanning[i]
    if (gissning && sant) snitt++
    if (gissning || sant) union++
    absfel += Math.abs(alfa[i] - sant)
    if (band[i]) {
      bandAntal++
      if (gissning === sant) bandRätt++
    }
  }
  return {
    iou: union ? snitt / union : 1,
    bandRätt: bandAntal ? bandRätt / bandAntal : 1,
    absfel: absfel / sanning.length,
  }
}

function tomtResultat() {
  return { iou: 0, bandRätt: 0, absfel: 0, flimmer: 0, rutor: 0, ms: 0 }
}

function lägg(summa, m) {
  summa.iou += m.iou
  summa.bandRätt += m.bandRätt
  summa.absfel += m.absfel
  summa.rutor++
}

function snitta(s) {
  const n = Math.max(1, s.rutor)
  return {
    iou: s.iou / n,
    bandRätt: s.bandRätt / n,
    absfel: s.absfel / n,
    flimmer: s.flimmer / Math.max(1, n - 1),
    ms: s.ms / n,
  }
}

function rad(namn, r) {
  return [
    namn.padEnd(16),
    (r.iou * 100).toFixed(1).padStart(6),
    (r.bandRätt * 100).toFixed(1).padStart(8),
    (r.absfel * 100).toFixed(2).padStart(8),
    (r.flimmer * 100).toFixed(3).padStart(9),
    r.ms.toFixed(2).padStart(8),
  ].join(' ')
}

const namn = Object.keys(SCENER)
console.log(`mask ${MASK_BREDD}×${MASK_HÖJD}  →  ut ${UT_BREDD}×${UT_HÖJD}, ` +
  `${RUTOR} mätta rutor per scen\n`)
console.log('scen / metod        IoU%  kantband%   absfel%  flimmer%    ms/ruta')

// Tre metoder, så att kantfiltret och tidsutjämningen går att se var för sig.
// "bara filter" är samma förfining utan minne av föregående ruta: skillnaden
// mellan den och "filter + tid" är precis vad tidsutjämningen gör.
const METODER = ['rak', 'bara filter', 'filter + tid']
const totalt = Object.fromEntries(METODER.map((m) => [m, tomtResultat()]))

for (const scennamn of namn) {
  const liten = skapaScen(scennamn, { bredd: MASK_BREDD, höjd: MASK_HÖJD })
  const stor = skapaScen(scennamn, { bredd: UT_BREDD, höjd: UT_HÖJD })
  const urskiljning = skapaUrskiljning({ bredd: MASK_BREDD, höjd: MASK_HÖJD })
  // Två filter med samma inställningar: det ena utan tidsminne. De räknar
  // samma koefficienter, så kostnaden mäts bara på det ena.
  const utanTid = skapaKantfilter(INSTÄLLNING)
  const medTid = skapaKantfilter(INSTÄLLNING)
  for (const f of [utanTid, medTid]) f.sättStorlek(MASK_BREDD, MASK_HÖJD, UT_BREDD, UT_HÖJD)

  const rakAlfa = new Float32Array(UT_BREDD * UT_HÖJD)
  const summa = Object.fromEntries(METODER.map((m) => [m, tomtResultat()]))
  const förra = Object.fromEntries(METODER.map((m) => [m, null]))

  for (let t = 0; t < UPPVÄRMNING + RUTOR; t++) {
    const { rgba } = liten.ruta(t)
    const mask = urskiljning.mata(rgba)
    const stort = stor.ruta(t)

    skalaRakt(mask, MASK_BREDD, MASK_HÖJD, rakAlfa, UT_BREDD, UT_HÖJD)

    // Ledningen i utupplösning, maskens egen bild i maskupplösning.
    utanTid.läsLedning(stort.rgba)
    utanTid.läsMask(rgba)
    const utan = Float32Array.from(utanTid.förfina(mask, { utjämna: false }))

    medTid.läsLedning(stort.rgba)
    medTid.läsMask(rgba)
    const t0 = performance.now()
    const med = medTid.förfina(mask)
    const ms = performance.now() - t0

    if (t < UPPVÄRMNING) continue
    const band = kantband(stort.sanning, UT_BREDD, UT_HÖJD)
    const alfa = { rak: rakAlfa, 'bara filter': utan, 'filter + tid': med }
    for (const metod of METODER) {
      lägg(summa[metod], mät(alfa[metod], stort.sanning, band))
      if (förra[metod]) {
        let d = 0
        const a = alfa[metod]
        const f = förra[metod]
        for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - f[i])
        summa[metod].flimmer += d / a.length
      }
      förra[metod] = Float32Array.from(alfa[metod])
    }
    summa['filter + tid'].ms += ms
  }

  console.log(rad(scennamn, snitta(summa.rak)))
  for (const metod of ['bara filter', 'filter + tid']) {
    console.log(rad('  ' + metod, snitta(summa[metod])))
    for (const nyckel of ['iou', 'bandRätt', 'absfel', 'flimmer', 'rutor', 'ms']) {
      totalt[metod][nyckel] += summa[metod][nyckel]
    }
  }
  for (const nyckel of ['iou', 'bandRätt', 'absfel', 'flimmer', 'rutor', 'ms']) {
    totalt.rak[nyckel] += summa.rak[nyckel]
  }
}

const rakt = snitta(totalt.rak)
const utanTid = snitta(totalt['bara filter'])
const filtrerat = snitta(totalt['filter + tid'])
console.log('—')
console.log(rad('alla, rak', rakt))
console.log(rad('alla, bara filter', utanTid))
console.log(rad('alla, filter + tid', filtrerat))
console.log('—')
console.log(`kantbandet: ${(rakt.bandRätt * 100).toFixed(1)} % → ` +
  `${(filtrerat.bandRätt * 100).toFixed(1)} % rätt ` +
  `(${((filtrerat.bandRätt - rakt.bandRätt) * 100).toFixed(1)} enheter)`)
console.log(`absfel: ${(rakt.absfel * 100).toFixed(2)} % → ` +
  `${(filtrerat.absfel * 100).toFixed(2)} % per bildpunkt`)
console.log(`flimmer: rak ${(rakt.flimmer * 100).toFixed(3)} %, ` +
  `bara filter ${(utanTid.flimmer * 100).toFixed(3)} %, ` +
  `med tidsutjämning ${(filtrerat.flimmer * 100).toFixed(3)} % ` +
  'per bildpunkt och ruta')
console.log(`kostnad: ${filtrerat.ms.toFixed(2)} ms per ruta i ${UT_BREDD}×${UT_HÖJD}`)
