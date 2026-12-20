// Kalenderns serier: vilka dagar en återkommande händelse infaller. Rena
// funktioner utan DOM, delade av webbläsaren och servern (också i den lokala
// varianten). Grundformen { typ, intervall, slutDatum } är densamma som i
// Uppgifter; kalendern lägger till tre valfria fält:
//
//   antal        serien slutar efter så många tillfällen (1–1000)
//   veckodagar   för typ "vecka": [1..7], måndag = 1
//   manadsregel  för typ "manad": { ordning: 1..4 | -1, veckodag: 1..7 },
//                t.ex. den tredje torsdagen eller den sista fredagen
//
// En serie utan de fälten beter sig exakt som förut.

import {
  frånDatumsträng,
  läggTillDagar,
  läggTillMånader,
  skillnadDagar,
  tillDatumsträng,
  veckodag,
  ärDatum,
} from '../kontor/tid.js'

export const MAX_ANTAL = 1000
const TYPER = ['dag', 'vecka', 'manad', 'ar']
const ORDNINGAR = [1, 2, 3, 4, -1]
const DAGNAMN = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag']
const DAGNAMN_PLURAL = ['måndagar', 'tisdagar', 'onsdagar', 'torsdagar', 'fredagar', 'lördagar', 'söndagar']
const ORDNINGSNAMN = { 1: 'första', 2: 'andra', 3: 'tredje', 4: 'fjärde', '-1': 'sista' }

function heltal(värde, min, max) {
  const tal = Number(värde)
  return Number.isInteger(tal) && tal >= min && tal <= max ? tal : null
}

// Den n:te (eller sista) veckodagen i en månad. Månad är 1–12 och får ligga
// utanför intervallet; då räknas året om.
export function veckodagIMånad(år, månad, ordning, dag) {
  const första = new Date(år, månad - 1, 1, 12)
  if (ordning === -1) {
    const sista = new Date(första.getFullYear(), första.getMonth() + 1, 0, 12)
    const sistaDag = sista.getDay() === 0 ? 7 : sista.getDay()
    sista.setDate(sista.getDate() - ((sistaDag - dag + 7) % 7))
    return tillDatumsträng(sista)
  }
  const förstaDag = första.getDay() === 0 ? 7 : första.getDay()
  första.setDate(1 + ((dag - förstaDag + 7) % 7) + (ordning - 1) * 7)
  return tillDatumsträng(första)
}

// Vilken regel ett datum motsvarar: { ordning, veckodag } för "den tredje
// torsdagen", och om dagen dessutom är månadens sista av sin veckodag.
export function månadsreglerFör(datum) {
  const d = frånDatumsträng(datum)
  if (!d) return []
  const dag = veckodag(datum)
  const ordning = Math.ceil(d.getDate() / 7)
  const ut = []
  if (ordning <= 4) ut.push({ ordning, veckodag: dag })
  if (veckodagIMånad(d.getFullYear(), d.getMonth() + 1, -1, dag) === datum) ut.push({ ordning: -1, veckodag: dag })
  return ut
}

// Tar emot fritt formad indata och ger en ren serie eller null. Seriens
// startdag hör alltid till de valda veckodagarna.
export function saneraSerie(indata, startDatum) {
  if (!TYPER.includes(indata?.typ)) return null
  const intervall = Number.isFinite(Number(indata.intervall)) && Number(indata.intervall) > 0
    ? Math.min(365, Math.floor(Number(indata.intervall)))
    : 1
  const serie = {
    typ: indata.typ,
    intervall,
    slutDatum: ärDatum(indata.slutDatum) ? indata.slutDatum : null,
  }
  const antal = heltal(indata.antal, 1, MAX_ANTAL)
  if (antal) serie.antal = antal
  if (serie.typ === 'vecka' && Array.isArray(indata.veckodagar)) {
    const dagar = new Set(indata.veckodagar.map((d) => heltal(d, 1, 7)).filter(Boolean))
    const startdag = veckodag(startDatum)
    if (startdag) dagar.add(startdag)
    if (dagar.size > 1) serie.veckodagar = [...dagar].sort((a, b) => a - b)
  }
  if (serie.typ === 'manad' && indata.manadsregel && typeof indata.manadsregel === 'object') {
    const ordning = ORDNINGAR.find((o) => o === Number(indata.manadsregel.ordning))
    const dag = heltal(indata.manadsregel.veckodag, 1, 7)
    if (ordning && dag) serie.manadsregel = { ordning, veckodag: dag }
  }
  return serie
}

function månaderMellan(a, b) {
  const da = frånDatumsträng(a)
  const db = frånDatumsträng(b)
  return (db.getFullYear() - da.getFullYear()) * 12 + db.getMonth() - da.getMonth()
}

// Seriens tillfällen i ordning, från och med steg `förstaSteg`. Ett steg är
// en dag, en vecka (med alla valda veckodagar), en månad eller ett år gånger
// intervallet.
function* kandidater(startDatum, serie, förstaSteg = 0) {
  const intervall = Math.max(1, Number(serie.intervall) || 1)
  if (serie.typ === 'vecka' && serie.veckodagar?.length) {
    const måndag = läggTillDagar(startDatum, -(veckodag(startDatum) - 1))
    for (let steg = förstaSteg; ; steg += 1) {
      for (const dag of serie.veckodagar) {
        const datum = läggTillDagar(måndag, steg * intervall * 7 + dag - 1)
        if (!datum) return
        if (datum >= startDatum) yield datum
      }
    }
  }
  if (serie.typ === 'manad' && serie.manadsregel) {
    const start = frånDatumsträng(startDatum)
    for (let steg = förstaSteg; ; steg += 1) {
      const datum = veckodagIMånad(
        start.getFullYear(), start.getMonth() + 1 + steg * intervall,
        serie.manadsregel.ordning, serie.manadsregel.veckodag,
      )
      if (!ärDatum(datum)) return
      if (datum >= startDatum) yield datum
    }
  }
  for (let steg = förstaSteg; ; steg += 1) {
    let datum
    if (serie.typ === 'dag') datum = läggTillDagar(startDatum, steg * intervall)
    else if (serie.typ === 'vecka') datum = läggTillDagar(startDatum, steg * intervall * 7)
    // Utgå från seriestarten så att en kort månad bara påverkar sitt eget tillfälle.
    else if (serie.typ === 'manad') datum = läggTillMånader(startDatum, steg * intervall)
    else if (serie.typ === 'ar') datum = läggTillMånader(startDatum, steg * intervall * 12)
    if (!ärDatum(datum)) return
    yield datum
  }
}

// Hoppa över steg som säkert ligger före perioden. Bara utan `antal`, för
// annars måste tillfällena räknas från början.
function förstaSteg(startDatum, serie, periodStart) {
  if (serie.antal || periodStart <= startDatum) return 0
  const intervall = Math.max(1, Number(serie.intervall) || 1)
  if (serie.typ === 'dag') return Math.max(0, Math.floor(skillnadDagar(startDatum, periodStart) / intervall))
  if (serie.typ === 'vecka') return Math.max(0, Math.floor(skillnadDagar(startDatum, periodStart) / (7 * intervall)) - 1)
  const månader = månaderMellan(startDatum, periodStart)
  const perSteg = serie.typ === 'ar' ? 12 * intervall : intervall
  return Math.max(0, Math.floor(månader / perSteg) - 1)
}

// Konkreta datum inom [periodStart, periodSlut]. Undantag räknas inte bort
// här: ett avbokat tillfälle är fortfarande ett av seriens `antal`.
export function serieTillfällen(startDatum, serie, periodStart, periodSlut, { max = 2000 } = {}) {
  if (!ärDatum(startDatum) || !ärDatum(periodStart) || !ärDatum(periodSlut)) return []
  if (!serie?.typ) {
    return startDatum >= periodStart && startDatum <= periodSlut ? [startDatum] : []
  }
  const sista = serie.slutDatum && serie.slutDatum < periodSlut ? serie.slutDatum : periodSlut
  if (sista < startDatum) return []
  const ut = []
  let nummer = 0
  for (const datum of kandidater(startDatum, serie, förstaSteg(startDatum, serie, periodStart))) {
    nummer += 1
    if (datum > sista || nummer > max) break
    if (serie.antal && nummer > serie.antal) break
    if (datum >= periodStart) ut.push(datum)
  }
  return ut
}

// Seriens sista dag om den har en, annars null. Används för att avgöra om en
// serie över huvud taget kan synas i en period.
export function serieSlut(startDatum, serie) {
  if (!serie?.typ) return startDatum
  if (!serie.antal) return serie.slutDatum ?? null
  let nummer = 0
  let sista = startDatum
  for (const datum of kandidater(startDatum, serie)) {
    nummer += 1
    if (nummer > serie.antal || (serie.slutDatum && datum > serie.slutDatum)) break
    sista = datum
  }
  return sista
}

// Vilket tillfälle i ordningen (0 = det första) ett datum är, eller -1.
export function tillfälleNummer(startDatum, serie, datum, { max = 20000 } = {}) {
  if (!serie?.typ || !ärDatum(datum) || datum < startDatum) return -1
  let nummer = 0
  for (const kandidat of kandidater(startDatum, serie)) {
    if (kandidat === datum) return nummer
    if (kandidat > datum || nummer >= max) return -1
    nummer += 1
  }
  return -1
}

export function tillfälleMedNummer(startDatum, serie, nummer) {
  if (!serie?.typ || nummer < 0) return null
  let i = 0
  for (const kandidat of kandidater(startDatum, serie)) {
    if (i === nummer) return kandidat
    i += 1
  }
  return null
}

// När en serie flyttas eller får en ny regel ska ett avbokat tillfälle
// fortfarande vara samma tillfälle i ordningen: det tredje mötet är inställt,
// oavsett vilken dag det hamnar på.
export function flyttaUndantag(gammalStart, gammalSerie, nyStart, nySerie, undantag = []) {
  if (!gammalSerie?.typ || !nySerie?.typ) return []
  const ut = new Set()
  for (const datum of undantag) {
    const nummer = tillfälleNummer(gammalStart, gammalSerie, datum)
    const nytt = nummer < 0 ? null : tillfälleMedNummer(nyStart, nySerie, nummer)
    ut.add(nytt ?? datum)
  }
  return [...ut].sort()
}

// Förskjuter veckodagarna när hela serien dras till en annan dag, och räknar
// om månadsregeln efter den nya startdagen.
export function förskjutSerie(serie, gammalStart, nyStart) {
  if (!serie?.typ || gammalStart === nyStart) return serie
  const ny = { ...serie }
  if (serie.veckodagar?.length) {
    const delta = ((skillnadDagar(gammalStart, nyStart) % 7) + 7) % 7
    ny.veckodagar = serie.veckodagar.map((d) => ((d - 1 + delta) % 7) + 1).sort((a, b) => a - b)
  }
  if (serie.manadsregel) {
    const regler = månadsreglerFör(nyStart)
    const samma = regler.find((r) => r.ordning === serie.manadsregel.ordning) ?? regler[0]
    if (samma) ny.manadsregel = samma
    else delete ny.manadsregel
  }
  return ny
}

export function beskrivMånadsregel(regel) {
  return `den ${ORDNINGSNAMN[regel.ordning]} ${DAGNAMN[regel.veckodag - 1]}en i månaden`
}

// Kort svensk beskrivning, t.ex. "Varannan vecka på måndagar och onsdagar,
// 10 gånger".
export function beskrivSerie(serie) {
  if (!serie?.typ) return ''
  const n = Math.max(1, Number(serie.intervall) || 1)
  const enhet = {
    dag: ['Varje dag', 'Varannan dag', `Var ${n}:e dag`],
    vecka: ['Varje vecka', 'Varannan vecka', `Var ${n}:e vecka`],
    manad: ['Varje månad', 'Varannan månad', `Var ${n}:e månad`],
    ar: ['Varje år', 'Vartannat år', `Vart ${n}:e år`],
  }[serie.typ]
  let text = n === 1 ? enhet[0] : n === 2 ? enhet[1] : enhet[2]
  if (serie.veckodagar?.length) {
    const namn = serie.veckodagar.map((d) => DAGNAMN_PLURAL[d - 1])
    text += ' på ' + (namn.length > 1 ? `${namn.slice(0, -1).join(', ')} och ${namn.at(-1)}` : namn[0])
  }
  if (serie.manadsregel) text += ', ' + beskrivMånadsregel(serie.manadsregel)
  if (serie.antal) text += `, ${serie.antal} gånger`
  if (serie.slutDatum) text += `, till och med ${serie.slutDatum}`
  return text
}
