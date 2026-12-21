// Kantfilter: gör den grova masken från urskiljning.js skarp igen genom att
// låta kamerabilden själv bestämma var kanten går.
//
// Masken räknas fram i 160×90 för att vara billig. Skalas den rakt upp till
// 640×360 blir varje maskpunkt en fyrkant på fyra gånger fyra bildpunkter, och
// kanten runt hår och axlar blir en mjuk trappa som inte följer något i bilden.
//
// Ett *guidat filter* (He, Sun och Tang, 2010) löser det. För varje litet
// fönster i maskupplösningen anpassas masken p till ledningsbilden I som en rak
// linje, q = a·I + b, där
//
//   a = kovarians(I, p) / (varians(I) + eps)
//   b = medel(p) - a · medel(I)
//
// Koefficienterna a och b varierar långsamt - de beskriver *sambandet* mellan
// ljus och mask, inte masken själv - så de går att skala upp utan att något går
// förlorat. Först därefter sätts den fullstora ledningsbilden in. Masken får
// då kamerabildens egna kanter: där ljuset byter i bilden byter masken med.
// Det här är "fast guided filter" ur samma artikels uppföljning, och det är
// samma matematik som joint bilateral upsampling löser med vikter i stället
// för regression. Regressionen är billigare och tål brus bättre.
//
// eps styr hur mycket hänsyn som tas: litet eps följer bilden hårt (bra för
// hårstrån, men brusigt), stort eps närmar sig en vanlig lådsuddning.
//
// Sist jämnas masken över tid. Kanten flimrar annars mellan bildrutor, eftersom
// varje ruta tröskas för sig. Utjämningen får inte ge eftersläp när någon rör
// sig snabbt, så takten höjs där masken ändrar sig mycket: små ändringar
// (flimmer) dämpas, stora ändringar (rörelse) släpps igenom direkt.

// Värdena är framsökta med tests/meet/kantmatning.mjs mot provsekvenserna.
// Större radie och mindre eps ger en skarpare kant men mer flimmer och något
// högre kostnad; de här ligger på knäet av den kurvan.
export const KANTVAL = {
  radie: 3, // fönsterradie i maskupplösning
  eps: 0.002, // hur hårt masken får följa ljuset; i kvadrerad luma 0-1
  brant: 1.6, // hur brant kanten görs till sist, 1 = orörd
  tidsvikt: 0.28, // minsta andel ny ruta i utjämningen
  tidströskel: 0.25, // maskändring som räknas som full rörelse
}

// Luma ur en RGBA-buffert, skalad till 0-1. Samma vikter som urskiljningen
// använder, så att de två ser samma bild.
export function luma(rgba, ut) {
  for (let i = 0, k = 0; i < ut.length; i++, k += 4) {
    ut[i] = (rgba[k] * 0.299 + rgba[k + 1] * 0.587 + rgba[k + 2] * 0.114) / 255
  }
  return ut
}

// Lådsuddning i två svep med kantklämning. Samma form som urskiljningens
// jämna(), men över Float32Array i den här modulens egna storlekar.
function låda(källa, mål, bredd, höjd, radie, tmp) {
  if (radie <= 0) {
    mål.set(källa)
    return mål
  }
  const fönster = radie * 2 + 1
  for (let y = 0; y < höjd; y++) {
    const rad = y * bredd
    let summa = 0
    for (let x = -radie; x <= radie; x++) {
      summa += källa[rad + (x < 0 ? 0 : x > bredd - 1 ? bredd - 1 : x)]
    }
    for (let x = 0; x < bredd; x++) {
      tmp[rad + x] = summa / fönster
      const in_ = x + radie + 1
      const ut_ = x - radie
      summa += källa[rad + (in_ > bredd - 1 ? bredd - 1 : in_)] -
        källa[rad + (ut_ < 0 ? 0 : ut_)]
    }
  }
  for (let x = 0; x < bredd; x++) {
    let summa = 0
    for (let y = -radie; y <= radie; y++) {
      summa += tmp[(y < 0 ? 0 : y > höjd - 1 ? höjd - 1 : y) * bredd + x]
    }
    for (let y = 0; y < höjd; y++) {
      mål[y * bredd + x] = summa / fönster
      const in_ = y + radie + 1
      const ut_ = y - radie
      summa += tmp[(in_ > höjd - 1 ? höjd - 1 : in_) * bredd + x] -
        tmp[(ut_ < 0 ? 0 : ut_) * bredd + x]
    }
  }
  return mål
}

// Tabell för linjär uppskalning: för varje utpunkt, vilken källpunkt den
// ligger mellan och hur långt. Räknas en gång per storlek, inte per bildruta.
function skaltabell(ut, källa) {
  const index = new Int32Array(ut)
  const vikt = new Float32Array(ut)
  const steg = källa / ut
  for (let i = 0; i < ut; i++) {
    let u = (i + 0.5) * steg - 0.5
    if (u < 0) u = 0
    if (u > källa - 1) u = källa - 1
    const i0 = Math.min(källa - 1, u | 0)
    index[i] = i0
    vikt[i] = u - i0
  }
  return { index, vikt }
}

export function skapaKantfilter(val = {}) {
  const p = { ...KANTVAL, ...val }
  let mb = 0
  let mh = 0
  let bredd = 0
  let höjd = 0
  let I = null
  let pp = null
  let medelI = null
  let medelP = null
  let medelII = null
  let medelIP = null
  let a = null
  let b = null
  let tmpM = null
  let hjälp = null
  let ledning = null
  let alfa = null
  let förra = null
  let harFörra = false
  let xTab = null
  let yTab = null

  function sättStorlek(nyMb, nyMh, nyBredd, nyHöjd) {
    const maskBytt = nyMb !== mb || nyMh !== mh
    const utBytt = nyBredd !== bredd || nyHöjd !== höjd
    if (!maskBytt && !utBytt) return
    if (maskBytt) {
      mb = nyMb
      mh = nyMh
      const n = mb * mh
      I = new Float32Array(n)
      pp = new Float32Array(n)
      medelI = new Float32Array(n)
      medelP = new Float32Array(n)
      medelII = new Float32Array(n)
      medelIP = new Float32Array(n)
      a = new Float32Array(n)
      b = new Float32Array(n)
      tmpM = new Float32Array(n)
      hjälp = new Float32Array(n)
    }
    if (utBytt) {
      bredd = nyBredd
      höjd = nyHöjd
      const n = bredd * höjd
      ledning = new Float32Array(n)
      alfa = new Float32Array(n)
      förra = new Float32Array(n)
      harFörra = false
    }
    xTab = skaltabell(bredd, mb)
    yTab = skaltabell(höjd, mh)
  }

  // Räknar fram a och b i maskupplösning. Masken kommer som 0-255.
  function koefficienter(mask) {
    const n = mb * mh
    for (let i = 0; i < n; i++) {
      pp[i] = mask[i] / 255
      hjälp[i] = I[i] * I[i]
    }
    låda(I, medelI, mb, mh, p.radie, tmpM)
    låda(hjälp, medelII, mb, mh, p.radie, tmpM)
    låda(pp, medelP, mb, mh, p.radie, tmpM)
    for (let i = 0; i < n; i++) hjälp[i] = I[i] * pp[i]
    låda(hjälp, medelIP, mb, mh, p.radie, tmpM)
    for (let i = 0; i < n; i++) {
      const varians = medelII[i] - medelI[i] * medelI[i]
      const kovarians = medelIP[i] - medelI[i] * medelP[i]
      const ai = kovarians / (varians + p.eps)
      a[i] = ai
      b[i] = medelP[i] - ai * medelI[i]
    }
    // a och b jämnas över samma fönster. Utan det syns rutmönstret från
    // fönstren i den färdiga masken.
    låda(a, hjälp, mb, mh, p.radie, tmpM)
    a.set(hjälp)
    låda(b, hjälp, mb, mh, p.radie, tmpM)
    b.set(hjälp)
  }

  // Skalar upp a och b och sätter in den fullstora ledningsbilden. Allt i en
  // enda genomgång: två mellanbuffertar i utstorlek skulle kosta mer än
  // räkningen.
  function sättSamman() {
    const xi = xTab.index
    const xv = xTab.vikt
    const yi = yTab.index
    const yv = yTab.vikt
    const brant = p.brant
    for (let y = 0; y < höjd; y++) {
      const y0 = yi[y]
      const y1 = y0 + 1 < mh ? y0 + 1 : y0
      const wy = yv[y]
      const rad0 = y0 * mb
      const rad1 = y1 * mb
      const utRad = y * bredd
      for (let x = 0; x < bredd; x++) {
        const x0 = xi[x]
        const x1 = x0 + 1 < mb ? x0 + 1 : x0
        const wx = xv[x]
        const a00 = a[rad0 + x0]
        const a10 = a[rad0 + x1]
        const a01 = a[rad1 + x0]
        const a11 = a[rad1 + x1]
        const aÖvre = a00 + (a10 - a00) * wx
        const aNedre = a01 + (a11 - a01) * wx
        const b00 = b[rad0 + x0]
        const b10 = b[rad0 + x1]
        const b01 = b[rad1 + x0]
        const b11 = b[rad1 + x1]
        const bÖvre = b00 + (b10 - b00) * wx
        const bNedre = b01 + (b11 - b01) * wx
        const i = utRad + x
        let q = (aÖvre + (aNedre - aÖvre) * wy) * ledning[i] +
          (bÖvre + (bNedre - bÖvre) * wy)
        // Brantheten dras runt mitten, så att halvgenomskinliga ytor inuti
        // personen blir täta utan att kanten flyttar sig.
        if (brant !== 1) q = 0.5 + (q - 0.5) * brant
        alfa[i] = q < 0 ? 0 : q > 1 ? 1 : q
      }
    }
  }

  // Väger in föregående ruta. Takten höjs där masken ändrar sig mycket, så
  // att en snabb rörelse inte släpar efter medan ett stillastående flimmer
  // dämpas.
  function tidsutjämna() {
    if (!harFörra) {
      förra.set(alfa)
      harFörra = true
      return
    }
    const grund = p.tidsvikt
    const kvar = 1 - grund
    const tröskel = p.tidströskel
    for (let i = 0; i < alfa.length; i++) {
      const gammal = förra[i]
      const d = alfa[i] - gammal
      const abs = d < 0 ? -d : d
      // Kvadratisk svarskurva: ett litet flimmer dämpas hårt, en stor
      // ändring släpps nästan rakt igenom. En rak kurva dämpar flimret för
      // lite innan den börjar släpa efter rörelsen.
      const del = abs >= tröskel ? 1 : abs / tröskel
      const takt = grund + kvar * del * del
      const ny = gammal + d * takt
      alfa[i] = ny
      förra[i] = ny
    }
  }

  return {
    sättStorlek,
    get bredd() { return bredd },
    get höjd() { return höjd },
    get alfa() { return alfa },
    // Nollställer tidsminnet. Anropas vid kamerabyte och storleksändring, så
    // att en gammal mask inte blandas in i en ny bild.
    glöm() { harFörra = false },
    // Ledningsbildens luma, att fylla i före varje förfining.
    get ledning() { return ledning },
    läsLedning(rgba) { return luma(rgba, ledning) },
    läsMask(rgba) { return luma(rgba, I) },
    // mask: Uint8/Float i maskupplösning, 0-255. Ledningen ska redan vara läst.
    förfina(mask, { utjämna = true } = {}) {
      koefficienter(mask)
      sättSamman()
      if (utjämna) tidsutjämna()
      else harFörra = false
      return alfa
    },
    // Fyller de tre färgkanalerna med vitt. Behöver bara göras en gång per
    // buffert: masken bor i alfakanalen, och färgen ändrar sig aldrig.
    fyllVitt(ut) {
      for (let k = 0; k < ut.length; k += 4) {
        ut[k] = 255
        ut[k + 1] = 255
        ut[k + 2] = 255
      }
      return ut
    },
    // Skriver masken till alfakanalen, redo för putImageData. Färgkanalerna
    // lämnas orörda - fyllVitt har redan satt dem.
    tillRGBA(ut) {
      for (let i = 0, k = 3; i < alfa.length; i++, k += 4) {
        ut[k] = alfa[i] * 255
      }
      return ut
    },
  }
}
