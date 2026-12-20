// Urskiljning: skiljer person från bakgrund i en videoruta utan modellfil,
// utan beroenden och utan DOM. Modulen matas med små RGBA-rutor (160×90 eller
// liknande) och svarar med en mjuk alfamask i samma storlek, där 255 är person
// och 0 är bakgrund.
//
// Tre ledtrådar vägs samman per bildpunkt:
//   1. en löpande bakgrundsmodell (medelvärde och varians i Y, Cb och Cr),
//   2. två färghistogram - ett för bakgrunden, ett för personen,
//   3. rörelseenergi som minns ett par tiondelar bakåt.
//
// Resultatet jämnas i rummet, tröskas med hysteres, städas med morfologi,
// fylls invändigt, filtreras på komponentstorlek, jämnas över tid och mjukas i
// kanten. Ingenting antar var i rutan personen sitter eller vilken form hen
// har.
//
// Starten är medvetet försiktig: första bildrutan förklaras helt och hållet
// bakgrund. Ingen kan avgöra på en enda stillbild vad som är ett fönster och
// vad som är en människa, så modulen svarar hellre "vet inte" (tillstånd
// 'osäker') och låter renderaren visa kamerabilden orörd, tills personen har
// rört sig så pass att hen går att hitta. Efter det håller färgmodellen kvar
// personen även när hen sitter stilla.

export const TILLSTÅND = ['startar', 'osäker', 'igång']

export const GRUNDVAL = {
  bredd: 160,
  höjd: 90,
  // Bakgrundsmodellen
  takt: 0.06, // inlärningstakt där masken säger bakgrund
  stillTröskel: 0.05, // under detta räknas ett område som stillastående
  brusgolv: 6, // minsta standardavvikelse i luma
  kromagolv: 9, // minsta kromaavstånd som räknas som skillnad
  mognad: 25, // bildrutor innan bakgrundsmodellen vägs fullt
  rörelsegolv: 3, // luma-skillnad som ryms inom kameraruset
  rörelseskala: 12, // luma-skillnad som räknas som full rörelse
  // Kandidatmodellen: en bildpunkt som masken kallar person, men som legat
  // stilla med samma färg en stund och dessutom ser ut som bakgrund, flyttas
  // över till bakgrundsmodellen. Det tar bort spåret en person lämnar efter
  // sig när hen flyttar sig.
  kandidatRutor: 24,
  kandidatRutorStilla: 150,
  kandidatTolerans: 10,
  // Hur ledtrådarna vägs. Summan får gärna överstiga 1: bevisen staplas.
  viktModell: 0.90,
  palettandel: 0.06, // andel av den vanligaste personfärgen som räknas med
  tröskelPalett: 0.45, // hur väl färgen måste passa för att masken ska växa dit
  palettRäckvidd: 0.09, // hur långt enbart färglikhet får bära, i andel av bredden
  // Rörelsehöljet och den gissade bakgrundsplåten
  höljetröskel: 0.10,
  höljevidd: 2,
  höljetak: 0.70,
  döljvidd: 2, // hur långt utanför masken rummet räknas som dolt
  sundarutor: 12, // bildrutor med rimlig mask innan masken anses hittad
  gissningsvarv: 8,
  gissningstak: 0.75,
  gissningsbrus: 12, // gissad bakgrund räknas som mycket ojämnare än sedd
  plåtintervall: 24,
  ljussteg: 7, // var sjunde bildpunkt räcker för att skatta ljuset
  viktRörelse: 0.30,
  viktMinne: 0.35, // rörelse som har hänt de senaste sekunderna
  spärr: 0.95, // hur hårt en igenkänd bakgrund tystar de andra ledtrådarna
  // Tröskling med hysteres
  tröskelHög: 0.60,
  tröskelLåg: 0.32,
  jämning: 1, // radie för rumslig utjämning av poängen
  // Städning
  erodera: 1,
  vidga: 3,
  minstaDel: 0.010, // andel av rutan som en komponent minst måste täcka
  // Utjämning över tid och i kanten
  stigning: 0.50,
  fallning: 0.28,
  kantmjukhet: 2,
  kantkrymp: 0.30, // hur långt in kanten dras när masken ritas ut
  // Hälsokontroll: utanför det här spannet är masken inte att lita på
  minstaAndel: 0.012,
  störstaAndel: 0.94,
  taktFärg: 0.05, // histogrammens inlärningstakt
}

// Y i 8 steg, Cb och Cr i 16 vardera. Färgen väger tyngre än ljusstyrkan,
// eftersom en lampa som tänds flyttar Y men knappt kromat.
const Y_STEG = 8
const C_STEG = 16
const FACK = Y_STEG * C_STEG * C_STEG

function fackFör(y, cb, cr) {
  const yi = Math.min(Y_STEG - 1, y * Y_STEG / 256) | 0
  const bi = Math.min(C_STEG - 1, cb * C_STEG / 256) | 0
  const ri = Math.min(C_STEG - 1, cr * C_STEG / 256) | 0
  return (yi * C_STEG + bi) * C_STEG + ri
}

// Lådsuddning med kantklämning, separerad i två svep.
function jämna(källa, mål, bredd, höjd, radie, tmp) {
  if (radie <= 0) {
    mål.set(källa)
    return mål
  }
  const fönster = radie * 2 + 1
  for (let y = 0; y < höjd; y++) {
    const rad = y * bredd
    let summa = 0
    for (let x = -radie; x <= radie; x++) {
      summa += källa[rad + Math.min(bredd - 1, Math.max(0, x))]
    }
    for (let x = 0; x < bredd; x++) {
      tmp[rad + x] = summa / fönster
      summa += källa[rad + Math.min(bredd - 1, x + radie + 1)] -
        källa[rad + Math.max(0, x - radie)]
    }
  }
  for (let x = 0; x < bredd; x++) {
    let summa = 0
    for (let y = -radie; y <= radie; y++) {
      summa += tmp[Math.min(höjd - 1, Math.max(0, y)) * bredd + x]
    }
    for (let y = 0; y < höjd; y++) {
      mål[y * bredd + x] = summa / fönster
      summa += tmp[Math.min(höjd - 1, y + radie + 1) * bredd + x] -
        tmp[Math.max(0, y - radie) * bredd + x]
    }
  }
  return mål
}

// Morfologi på en binär mask, separerad i två svep. Masken är noll eller ett,
// så svepet kan sluta så fort svaret är givet: vid en etta för utvidgning, vid
// en nolla för krympning. Det gör de här svepen - de mest körda i hela
// modulen - billiga.
function ytterlighet(källa, mål, bredd, höjd, radie, störst, tmp) {
  if (radie <= 0) {
    mål.set(källa)
    return mål
  }
  const sökt = störst ? 1 : 0
  const annat = störst ? 0 : 1
  for (let y = 0; y < höjd; y++) {
    const rad = y * bredd
    for (let x = 0; x < bredd; x++) {
      const från = x - radie < 0 ? 0 : x - radie
      const till = x + radie >= bredd ? bredd - 1 : x + radie
      let v = annat
      for (let k = från; k <= till; k++) {
        if (källa[rad + k] === sökt) { v = sökt; break }
      }
      tmp[rad + x] = v
    }
  }
  for (let x = 0; x < bredd; x++) {
    for (let y = 0; y < höjd; y++) {
      const från = y - radie < 0 ? 0 : y - radie
      const till = y + radie >= höjd ? höjd - 1 : y + radie
      let v = annat
      for (let k = från; k <= till; k++) {
        if (tmp[k * bredd + x] === sökt) { v = sökt; break }
      }
      mål[y * bredd + x] = v
    }
  }
  return mål
}

export function skapaUrskiljning(val = {}) {
  const p = { ...GRUNDVAL, ...val }
  const bredd = p.bredd | 0
  const höjd = p.höjd | 0
  const N = bredd * höjd

  const Y = new Float32Array(N)
  const Cb = new Float32Array(N)
  const Cr = new Float32Array(N)
  const Yförra = new Float32Array(N)
  const bgY = new Float32Array(N)
  const bgCb = new Float32Array(N)
  const bgCr = new Float32Array(N)
  const bgVar = new Float32Array(N)
  const bgSäker = new Uint16Array(N)
  const rörelse = new Float32Array(N)
  const rörelseLång = new Float32Array(N)
  const stillDel = new Uint8Array(N)
  const kandY = new Float32Array(N)
  const kandCb = new Float32Array(N)
  const kandCr = new Float32Array(N)
  const kandRäknare = new Uint16Array(N)
  const poäng = new Float32Array(N)
  const poängJämn = new Float32Array(N)
  const palett = new Float32Array(N)
  const palettJämn = new Float32Array(N)
  const frö = new Uint8Array(N)
  const frökärna = new Uint8Array(N)
  const mjuk = new Float32Array(N)
  const mjukRå = new Float32Array(N)
  const binär = new Uint8Array(N)
  const binärB = new Uint8Array(N)
  const nådd = new Uint8Array(N)
  const etikett = new Int32Array(N)
  const stack = new Int32Array(N)
  const kö = new Int32Array(N)
  const delar = new Int32Array(N)
  const djup = new Uint16Array(N)
  const tmpF = new Float32Array(N)
  const tmpU = new Uint8Array(N)
  const histFör = new Float32Array(FACK)
  const fack = new Int32Array(N)
  const mask = new Uint8ClampedArray(N)
  const urval = new Float64Array(Math.ceil(N / 2) + 1)
  const settSomRum = new Uint8Array(N)
  const envelopp = new Uint8Array(N)
  const dold = new Uint8Array(N)
  const okändPlåt = new Uint8Array(N)
  const förraOkänd = new Uint8Array(N)
  const gissaA = new Float32Array(N * 3)
  const gissaB = new Float32Array(N * 3)
  // Bildpyramid för att fylla i den dolda bakgrunden.
  const pyramid = []
  for (let b = bredd, h = höjd; ; b = Math.max(1, b >> 1), h = Math.max(1, h >> 1)) {
    pyramid.push({
      bredd: b, höjd: h,
      vikt: new Float32Array(b * h),
      y: new Float32Array(b * h),
      cb: new Float32Array(b * h),
      cr: new Float32Array(b * h),
    })
    if (b === 1 && h === 1) break
  }

  let bildruta = 0
  let summaFör = 0
  let andel = 0
  let frön = 0
  let rumLäst = false
  let funnen = false
  let sunda = 0
  let tillstånd = 'startar'
  let förstärkning = 1
  let skiftCb = 0
  let skiftCr = 0

  function läsRuta(rgba) {
    for (let i = 0, k = 0; i < N; i++, k += 4) {
      const r = rgba[k]
      const g = rgba[k + 1]
      const b = rgba[k + 2]
      const y = 0.299 * r + 0.587 * g + 0.114 * b
      Y[i] = y
      Cb[i] = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
      Cr[i] = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
      fack[i] = fackFör(y, Cb[i], Cr[i])
    }
  }

  function nollställ() {
    bildruta = 0
    summaFör = 0
    andel = 0
    frön = 0
    tillstånd = 'startar'
    förstärkning = 1
    skiftCb = 0
    skiftCr = 0
    histFör.fill(0)
    palett.fill(0)
    bgSäker.fill(0)
    bgVar.fill(0)
    rörelse.fill(0)
    rörelseLång.fill(0)
    stillDel.fill(0)
    kandRäknare.fill(0)
    settSomRum.fill(0)
    envelopp.fill(0)
    dold.fill(0)
    okändPlåt.fill(0)
    förraOkänd.fill(0)
    mjuk.fill(0)
    binär.fill(0)
    mask.fill(0)
  }

  // Första bildrutan tas som rummet sådant det är. Allt räknas som bakgrund
  // och modellen får full tilltro direkt; personen hittas först när hen rör
  // sig. Färghistogrammen startar på samma sätt - hela rutan är bakgrund - och
  // ersätts inom någon sekund av det masken själv ser.
  function seeda() {
    bgY.set(Y)
    bgCb.set(Cb)
    bgCr.set(Cr)
    bgVar.fill(p.brusgolv * p.brusgolv)
    bgSäker.fill(p.mognad)
    kandY.set(Y)
    kandCb.set(Cb)
    kandCr.set(Cr)
    Yförra.set(Y)
    histFör.fill(0)
    summaFör = 1e-4
  }

  // Läs in rummet från en ruta utan människor i. Då blir urskiljningen ren
  // subtraktion mot en känd bakgrund, vilket är betydligt säkrare än att gissa
  // sig fram. Flera rutor får gärna matas in efter varandra; de vägs ihop.
  function lärRum(rgba) {
    if (rgba.length < N * 4) {
      throw new Error(`Rutan har fel storlek: ${rgba.length} byte, väntade ${N * 4}`)
    }
    läsRuta(rgba)
    if (!rumLäst) {
      bgY.set(Y)
      bgCb.set(Cb)
      bgCr.set(Cr)
      bgVar.fill(p.brusgolv * p.brusgolv)
    } else {
      for (let i = 0; i < N; i++) {
        const dY = Y[i] - bgY[i]
        bgY[i] += 0.3 * dY
        bgCb[i] += 0.3 * (Cb[i] - bgCb[i])
        bgCr[i] += 0.3 * (Cr[i] - bgCr[i])
        bgVar[i] = Math.max(p.brusgolv * p.brusgolv, bgVar[i] + 0.3 * (dY * dY - bgVar[i]))
      }
    }
    bgSäker.fill(p.mognad)
    kandY.set(Y)
    kandCb.set(Cb)
    kandCr.set(Cr)
    kandRäknare.fill(0)
    Yförra.set(Y)
    rumLäst = true
    if (bildruta === 0) bildruta = 1
  }

  function glömRum() {
    rumLäst = false
    nollställ()
  }

  // Rörelsehöljet: allt som har rört sig de senaste sekunderna, vidgat och
  // ifyllt inåt. Det är en grov men pålitlig markering av var i rutan en
  // människa har befunnit sig - inte var hennes kant går.
  function byggHölje() {
    for (let i = 0; i < N; i++) tmpU[i] = rörelseLång[i] >= p.höljetröskel ? 1 : 0
    ytterlighet(tmpU, envelopp, bredd, höjd, p.höljevidd, true, binärB)
    fyllInåt(envelopp)
    // Täcker höljet nästan hela rutan har något hänt med hela bilden, inte med
    // en människa. Då duger det inte som markering.
    let yta = 0
    for (let i = 0; i < N; i++) yta += envelopp[i]
    if (yta > N * p.höljetak) envelopp.fill(0)
    // Så fort det visar sig att en människa har varit här är det gamla
    // intrycket av rummet inte längre giltigt. Det återtas så snart platsen
    // syns tom igen.
    // Så länge urskiljningen letar efter personen är hela rörelsehöljet dolt.
    // När masken väl sitter räcker den: då är det bara personen själv som
    // döljer rummet, och spåret hon lämnat efter sig får vara observerat.
    if (funnen) {
      ytterlighet(binär, dold, bredd, höjd, p.döljvidd, true, binärB)
    } else {
      dold.set(envelopp)
    }
    for (let i = 0; i < N; i++) if (dold[i]) settSomRum[i] = 0
  }

  // Gissa bakgrunden bakom personen. Bildpunkter innanför rörelsehöljet som
  // aldrig har synts som rum får sitt värde utjämnat inifrån de omgivande,
  // kända bildpunkterna. Väggen bakom en människa är nästan alltid jämn, så
  // gissningen blir god - och vad som döljs permanent spelar ingen roll, för
  // det syns ändå aldrig.
  function gissaPlåt() {
    let okända = 0
    for (let i = 0; i < N; i++) {
      okändPlåt[i] = dold[i] && !settSomRum[i] ? 1 : 0
      if (okändPlåt[i]) okända++
    }
    if (okända === 0 || okända > N * p.gissningstak) return false
    let ändrat = false
    for (let i = 0; i < N; i++) {
      if (okändPlåt[i] !== förraOkänd[i]) { ändrat = true; break }
    }
    if (!ändrat && bildruta % p.plåtintervall !== 0) return false
    förraOkänd.set(okändPlåt)

    // Fyllningen görs i en bildpyramid: de kända värdena vägs samman uppåt,
    // och de okända hämtar sedan sitt värde från den grövre nivån. Det sprider
    // väggens ton över hela den dolda ytan på ett svep, vilket en utjämning
    // bildpunkt för bildpunkt aldrig hinner med.
    const bas = pyramid[0]
    for (let i = 0; i < N; i++) {
      const v = okändPlåt[i] ? 0 : 1
      bas.vikt[i] = v
      bas.y[i] = bgY[i] * v
      bas.cb[i] = bgCb[i] * v
      bas.cr[i] = bgCr[i] * v
    }
    for (let n = 1; n < pyramid.length; n++) {
      const grov = pyramid[n]
      const fin = pyramid[n - 1]
      grov.vikt.fill(0)
      grov.y.fill(0)
      grov.cb.fill(0)
      grov.cr.fill(0)
      for (let y = 0; y < fin.höjd; y++) {
        const gy = Math.min(grov.höjd - 1, y >> 1)
        for (let x = 0; x < fin.bredd; x++) {
          const i = y * fin.bredd + x
          if (!fin.vikt[i]) continue
          const j = gy * grov.bredd + Math.min(grov.bredd - 1, x >> 1)
          grov.vikt[j] += fin.vikt[i]
          grov.y[j] += fin.y[i]
          grov.cb[j] += fin.cb[i]
          grov.cr[j] += fin.cr[i]
        }
      }
    }
    for (let n = pyramid.length - 1; n > 0; n--) {
      const grov = pyramid[n]
      const fin = pyramid[n - 1]
      for (let y = 0; y < fin.höjd; y++) {
        const gy = Math.min(grov.höjd - 1, y >> 1)
        for (let x = 0; x < fin.bredd; x++) {
          const i = y * fin.bredd + x
          if (fin.vikt[i]) continue
          const j = gy * grov.bredd + Math.min(grov.bredd - 1, x >> 1)
          if (!grov.vikt[j]) continue
          fin.vikt[i] = 1
          fin.y[i] = grov.y[j] / grov.vikt[j]
          fin.cb[i] = grov.cb[j] / grov.vikt[j]
          fin.cr[i] = grov.cr[j] / grov.vikt[j]
        }
      }
    }
    for (let i = 0; i < N; i++) {
      gissaA[i * 3] = bas.vikt[i] ? bas.y[i] / (okändPlåt[i] ? 1 : bas.vikt[i]) : bgY[i]
      gissaA[i * 3 + 1] = bas.vikt[i] ? bas.cb[i] / (okändPlåt[i] ? 1 : bas.vikt[i]) : bgCb[i]
      gissaA[i * 3 + 2] = bas.vikt[i] ? bas.cr[i] / (okändPlåt[i] ? 1 : bas.vikt[i]) : bgCr[i]
    }
    // Några utjämningsvarv tar bort pyramidens trappsteg.
    let från = gissaA
    let till = gissaB
    for (let varv = 0; varv < p.gissningsvarv; varv++) {
      till.set(från)
      for (let y = 0; y < höjd; y++) {
        for (let x = 0; x < bredd; x++) {
          const i = y * bredd + x
          if (!okändPlåt[i]) continue
          const v = i * 3
          const vä = x > 0 ? (i - 1) * 3 : v
          const hö = x < bredd - 1 ? (i + 1) * 3 : v
          const up = y > 0 ? (i - bredd) * 3 : v
          const ne = y < höjd - 1 ? (i + bredd) * 3 : v
          till[v] = (från[vä] + från[hö] + från[up] + från[ne]) * 0.25
          till[v + 1] = (från[vä + 1] + från[hö + 1] + från[up + 1] + från[ne + 1]) * 0.25
          till[v + 2] = (från[vä + 2] + från[hö + 2] + från[up + 2] + från[ne + 2]) * 0.25
        }
      }
      const byt = från
      från = till
      till = byt
    }
    for (let i = 0; i < N; i++) {
      if (!okändPlåt[i]) continue
      bgY[i] = från[i * 3]
      bgCb[i] = från[i * 3 + 1]
      bgCr[i] = från[i * 3 + 2]
      bgVar[i] = p.brusgolv * p.brusgolv * p.gissningsbrus
      bgSäker[i] = p.mognad
      kandRäknare[i] = 0
    }
    return true
  }

  // Medianen tas över ett glest urval av hela rutan. Den är okänslig för att
  // en del av bilden är en människa, och därför också för att masken just då
  // råkar vara fel - vilket den är i samma stund som en lampa tänds.
  function mitten(antal) {
    if (antal < 16) return null
    const del = urval.subarray(0, antal)
    del.sort()
    return del[antal >> 1]
  }

  // Hur mycket rutans ljus har flyttat sig sedan föregående ruta.
  function skattaRamp() {
    let antal = 0
    for (let i = 0; i < N; i += p.ljussteg) {
      if (Yförra[i] > 8) urval[antal++] = Y[i] / Yförra[i]
    }
    const v = mitten(antal)
    return v === null ? 1 : Math.min(1.5, Math.max(0.67, v))
  }

  function skattaLjus() {
    let antal = 0
    for (let i = 0; i < N; i += p.ljussteg) {
      if (bgY[i] > 8) urval[antal++] = Y[i] / bgY[i]
    }
    const kvot = mitten(antal)
    antal = 0
    for (let i = 0; i < N; i += p.ljussteg) urval[antal++] = Cb[i] - bgCb[i]
    const cb = mitten(antal)
    antal = 0
    for (let i = 0; i < N; i += p.ljussteg) urval[antal++] = Cr[i] - bgCr[i]
    const cr = mitten(antal)
    förstärkning = kvot === null ? 1 : Math.min(1.6, Math.max(0.6, kvot))
    skiftCb = cb === null ? 0 : Math.max(-24, Math.min(24, cb))
    skiftCr = cr === null ? 0 : Math.max(-24, Math.min(24, cr))
  }

  function poängsätt() {
    const mognad = Math.max(1, p.mognad)
    const golvKvadrat = p.brusgolv * p.brusgolv
    const kromaKvadrat = p.kromagolv * p.kromagolv
    for (let i = 0; i < N; i++) {
      const dY = Y[i] - bgY[i] * förstärkning
      const dCb = Cb[i] - bgCb[i] - skiftCb
      const dCr = Cr[i] - bgCr[i] - skiftCr
      const kromaKv = dCb * dCb + dCr * dCr
      const sigmaKv = bgVar[i] > golvKvadrat ? bgVar[i] : golvKvadrat
      let normYKv = dY * dY / (sigmaKv * 9)
      // En skugga sänker ljusstyrkan men lämnar färgen i fred. Då ska den inte
      // räknas som person.
      if (dY < 0 && kromaKv < kromaKvadrat) normYKv *= 0.1225
      const u = (normYKv + kromaKv / kromaKvadrat) * 0.5
      const sModell = 1 - 1 / (1 + u + u * u * 0.5)
      const tilltro = Math.min(1, bgSäker[i] / mognad)

      const sRörelse = Math.min(1, rörelse[i])
      const sMinne = Math.min(1, rörelseLång[i])

      // Spärr: en bildpunkt som en mogen bakgrundsmodell känner igen oförändrad
      // är rummet, inte en människa. Utan den pekas ett fönster eller en
      // bokhylla ut som person.
      const känd = 1 - sModell
      const grind = 1 - tilltro * känd * känd * p.spärr

      poäng[i] = Math.min(1, grind * (
        p.viktModell * tilltro * sModell +
        p.viktRörelse * sRörelse +
        p.viktMinne * sMinne))
    }
  }

  // Palettpoäng: hur väl bildpunktens färg stämmer med de färger som redan har
  // setts röra sig. Det är den enda ledtråden som kan nå in i en orörlig
  // överkropp, och den används bara för att växa ut ett område som rörelsen
  // redan har hittat - aldrig för att starta ett nytt.
  function palettsätt() {
    let störst = 0
    for (let i = 0; i < FACK; i++) if (histFör[i] > störst) störst = histFör[i]
    const nivå = störst * p.palettandel
    if (nivå <= 0) {
      palett.fill(0)
      return
    }
    for (let i = 0; i < N; i++) {
      palett[i] = Math.min(1, histFör[fack[i]] / nivå)
    }
  }

  // Hysteres med två sätt att växa. Fröna är de bildpunkter som rörelsen och
  // bakgrundsmodellen är säkra på. Därifrån sprider sig masken dels genom
  // svagare temporala tecken, dels genom färger som hör till personens palett.
  // Ett fönster som aldrig har rört sig får därför aldrig något frö, hur väl
  // dess färg än passar.
  function tröskla() {
    binär.fill(0)
    frö.fill(0)
    let topp = 0
    for (let i = 0; i < N; i++) {
      if (poängJämn[i] >= p.tröskelHög) {
        binär[i] = 1
        frö[i] = 1
        stack[topp++] = i
      }
    }
    frön = topp
    // Krymp fröna ett steg innan paletten lär av dem, så att kantens
    // blandfärger mellan person och rum inte smiter in i paletten.
    ytterlighet(frö, frökärna, bredd, höjd, 1, false, tmpU)
    // Utväxten sker i våglängder. Temporala tecken får sprida sig fritt;
    // enbart färglikhet får bara bära masken ett bestämt antal bildpunkter
    // bort från närmaste frö, annars rinner en tröja ut i en likadan vägg.
    const räckvidd = Math.max(2, Math.round(bredd * p.palettRäckvidd))
    djup.fill(0)
    let läst = 0
    let skrivet = topp
    for (let i = 0; i < topp; i++) kö[i] = stack[i]
    while (läst < skrivet) {
      const i = kö[läst++]
      const d = djup[i]
      const x = i % bredd
      const y = (i / bredd) | 0
      for (let k = 0; k < 4; k++) {
        const nx = x + (k === 0 ? -1 : k === 1 ? 1 : 0)
        const ny = y + (k === 2 ? -1 : k === 3 ? 1 : 0)
        if (nx < 0 || ny < 0 || nx >= bredd || ny >= höjd) continue
        const j = ny * bredd + nx
        if (binär[j]) continue
        const temporalt = poängJämn[j] >= p.tröskelLåg
        if (!temporalt && (palettJämn[j] < p.tröskelPalett || d >= räckvidd)) continue
        binär[j] = 1
        djup[j] = temporalt ? 0 : d + 1
        kö[skrivet++] = j
      }
    }
  }

  // Fyll igen det som är omslutet av masken. Rummet söks från rutans övre kant
  // och sidor men inte från underkanten: en människa framför en kamera går
  // nästan alltid ända ned i bild, och den smala remsan under henne hör till
  // henne. Syns golvet under henne når sökningen ändå dit runt sidorna.
  function fyllInåt(karta) {
    nådd.fill(0)
    let topp = 0
    const lägg = (i) => {
      if (karta[i] || nådd[i]) return
      nådd[i] = 1
      stack[topp++] = i
    }
    for (let x = 0; x < bredd; x++) lägg(x)
    for (let y = 0; y < höjd; y++) {
      lägg(y * bredd)
      lägg(y * bredd + bredd - 1)
    }
    while (topp > 0) {
      const i = stack[--topp]
      const x = i % bredd
      const y = (i / bredd) | 0
      if (x > 0) lägg(i - 1)
      if (x < bredd - 1) lägg(i + 1)
      if (y > 0) lägg(i - bredd)
      if (y < höjd - 1) lägg(i + bredd)
    }
    for (let i = 0; i < N; i++) if (!karta[i] && !nådd[i]) karta[i] = 1
  }

  // Behåll varje sammanhängande område som är stort nog. Flera personer i bild
  // ger flera områden och alla får vara kvar; enstaka prickar faller bort.
  function rensaDelar() {
    etikett.fill(-1)
    stillDel.fill(0)
    const minsta = Math.max(4, Math.round(N * p.minstaDel))
    let kvar = 0
    for (let start = 0; start < N; start++) {
      if (!binär[start] || etikett[start] >= 0) continue
      let topp = 0
      let antal = 0
      let mestRörelse = 0
      etikett[start] = start
      stack[topp++] = start
      let medlemmar = 0
      while (topp > 0) {
        const i = stack[--topp]
        delar[medlemmar++] = i
        antal++
        if (rörelseLång[i] > mestRörelse) mestRörelse = rörelseLång[i]
        const x = i % bredd
        const y = (i / bredd) | 0
        for (let k = 0; k < 4; k++) {
          const nx = x + (k === 0 ? -1 : k === 1 ? 1 : 0)
          const ny = y + (k === 2 ? -1 : k === 3 ? 1 : 0)
          if (nx < 0 || ny < 0 || nx >= bredd || ny >= höjd) continue
          const j = ny * bredd + nx
          if (!binär[j] || etikett[j] >= 0) continue
          etikett[j] = start
          stack[topp++] = j
        }
      }
      if (antal < minsta) {
        for (let k = 0; k < medlemmar; k++) binär[delar[k]] = 0
      } else {
        kvar += antal
        // Ett område där ingenting har rört sig på länge är troligen en
        // kvarglömd mask, inte en människa. En sittande person rör alltid
        // något - huvudet, axlarna - någonstans i sin egen kontur.
        if (mestRörelse < p.stillTröskel) {
          for (let k = 0; k < medlemmar; k++) stillDel[delar[k]] = 1
        }
      }
    }
    return kvar
  }

  function uppdateraModell() {
    const takt = p.takt
    for (let i = 0; i < N; i++) {
      if (mjuk[i] < 0.30) {
        const dY = Y[i] - bgY[i]
        bgY[i] += takt * dY
        bgCb[i] += takt * (Cb[i] - bgCb[i])
        bgCr[i] += takt * (Cr[i] - bgCr[i])
        bgVar[i] += takt * (dY * dY - bgVar[i])
        if (bgSäker[i] < 65535) bgSäker[i]++
        kandRäknare[i] = 0
        settSomRum[i] = 1
        continue
      }
      // Masken säger person. Håll en kandidat på vad bakgrunden kan vara här,
      // och byt in den när den har legat still länge nog.
      const nära = Math.abs(Y[i] - kandY[i]) < p.kandidatTolerans &&
        Math.abs(Cb[i] - kandCb[i]) < p.kandidatTolerans &&
        Math.abs(Cr[i] - kandCr[i]) < p.kandidatTolerans
      if (!nära) {
        kandY[i] = Y[i]
        kandCb[i] = Cb[i]
        kandCr[i] = Cr[i]
        kandRäknare[i] = 1
        continue
      }
      kandY[i] += 0.2 * (Y[i] - kandY[i])
      kandCb[i] += 0.2 * (Cb[i] - kandCb[i])
      kandCr[i] += 0.2 * (Cr[i] - kandCr[i])
      if (kandRäknare[i] < 65535) kandRäknare[i]++
      // Paletten får avgöra hur snabbt bytet sker: hör färgen inte till
      // personen byts bildpunkten efter ett par sekunder, annars först när
      // hela området har stått stilla mycket länge.
      // Är rummet inläst litar vi på plattan: då byts en bildpunkt in först
      // när hela området har stått stilla mycket länge, till exempel för att
      // en stol har flyttats.
      const gräns = rumLäst
        ? (stillDel[i] ? p.kandidatRutorStilla : 65535)
        : palett[i] < p.tröskelPalett ? p.kandidatRutor
          : stillDel[i] ? p.kandidatRutorStilla : 65535
      if (kandRäknare[i] >= gräns) {
        bgY[i] = kandY[i]
        bgCb[i] = kandCb[i]
        bgCr[i] = kandCr[i]
        bgVar[i] = p.brusgolv * p.brusgolv
        bgSäker[i] = p.mognad
        kandRäknare[i] = 0
      }
    }
  }

  // Paletten lär sig bara av det som rörelsen och bakgrundsmodellen var säkra
  // på, krympt ett steg så att kantens blandfärger inte kommer med. Därför
  // innehåller den personens tröja, hud och hår - och ingenting från rummet.
  function uppdateraPalett() {
    const r = p.taktFärg
    for (let i = 0; i < FACK; i++) histFör[i] *= 1 - r
    summaFör *= 1 - r
    let nytt = 0
    for (let i = 0; i < N; i++) {
      if (!frökärna[i]) continue
      histFör[fack[i]] += r
      nytt += r
    }
    summaFör = Math.max(1e-4, summaFör + nytt)
  }

  function mata(rgba) {
    if (rgba.length < N * 4) {
      throw new Error(`Rutan har fel storlek: ${rgba.length} byte, väntade ${N * 4}`)
    }
    läsRuta(rgba)
    if (bildruta === 0) seeda()

    // Rörelse räknas mot föregående ruta, men först efter att hela rutans
    // ljusändring har räknats bort. Annars ser en lampa som tänds ut som att
    // allt i rummet rör sig samtidigt.
    const jämnRamp = skattaRamp()
    for (let i = 0; i < N; i++) {
      const skillnad = Math.max(0, Math.abs(Y[i] - Yförra[i] * jämnRamp) - p.rörelsegolv) / p.rörelseskala
      const avklingad = rörelse[i] * 0.88
      rörelse[i] = skillnad > avklingad ? Math.min(1, skillnad) : avklingad
      const långt = rörelseLång[i] * 0.995
      rörelseLång[i] = rörelse[i] > långt ? rörelse[i] : långt
    }

    if (!rumLäst) {
      byggHölje()
      gissaPlåt()
    }
    skattaLjus()
    poängsätt()
    palettsätt()
    jämna(poäng, poängJämn, bredd, höjd, p.jämning, tmpF)
    jämna(palett, palettJämn, bredd, höjd, p.jämning, tmpF)
    tröskla()
    ytterlighet(binär, binärB, bredd, höjd, p.erodera, false, tmpU)
    ytterlighet(binärB, binär, bredd, höjd, p.erodera + p.vidga, true, tmpU)
    ytterlighet(binär, binärB, bredd, höjd, p.vidga, false, tmpU)
    binär.set(binärB)
    fyllInåt(binär)
    const kvar = rensaDelar()
    andel = kvar / N

    const stig = p.stigning
    const fall = p.fallning
    for (let i = 0; i < N; i++) {
      const mål = binär[i] ? 1 : 0
      const takt = mål > mjuk[i] ? stig : fall
      mjukRå[i] = mjuk[i] + (mål - mjuk[i]) * takt
    }
    mjuk.set(mjukRå)
    jämna(mjuk, tmpF, bredd, höjd, p.kantmjukhet, poäng)
    // Masken hålls medvetet lite rundlig inuti, för att den ska sitta still.
    // Vid utritningen dras kanten in igen, annars syns en rand av det gamla
    // rummet runt personen.
    const krymp = p.kantkrymp
    const skala = 255 / Math.max(0.05, 1 - krymp)
    for (let i = 0; i < N; i++) {
      const v = tmpF[i] - krymp
      mask[i] = v > 0 ? v * skala : 0
    }

    uppdateraModell()
    uppdateraPalett()
    Yförra.set(Y)
    bildruta++

    const sund = andel >= p.minstaAndel && andel <= p.störstaAndel
    sunda = sund ? sunda + 1 : 0
    if (sunda >= p.sundarutor) funnen = true
    else if (!sund) funnen = false
    if (bildruta < 6) tillstånd = 'startar'
    else if (!sund) tillstånd = 'osäker'
    else tillstånd = 'igång'

    return mask
  }

  return {
    bredd,
    höjd,
    mask,
    mata,
    nollställ,
    lärRum,
    glömRum,
    get rumLäst() { return rumLäst },
    get bildruta() { return bildruta },
    get andel() { return andel },
    get tillstånd() { return tillstånd },
    get förstärkning() { return förstärkning },
    // Bara för kontroller och felsökning.
    insyn: { Y, bgY, bgSäker, envelopp, okändPlåt, settSomRum, rörelse, rörelseLång, poäng: poängJämn, palett: palettJämn, frö, binär, mjuk, histFör },
  }
}

// Mask i maskupplösning uppräknad till en RGBA-buffert: vit med masken som
// alfa. Används av renderaren för att klippa ut personen på duken.
export function maskTillRGBA(mask, ut) {
  for (let i = 0, k = 0; i < mask.length; i++, k += 4) {
    ut[k] = 255
    ut[k + 1] = 255
    ut[k + 2] = 255
    ut[k + 3] = mask[i]
  }
  return ut
}

// Maskens storlek för en given utmatning: samma bildförhållande, ungefär
// målbredden, och aldrig mindre än 48 bildpunkter på bredden.
export function maskstorlek(bredd, höjd, målbredd = 160) {
  const b = Math.max(48, Math.min(bredd, Math.round(målbredd)))
  const h = Math.max(27, Math.min(320, Math.round(b * höjd / Math.max(1, bredd))))
  return { bredd: b, höjd: h }
}
