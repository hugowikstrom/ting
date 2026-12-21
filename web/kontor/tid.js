// Datum- och tidsräkning för kalender, uppgifter och mail. Allt är lokal tid
// utan tidszonsbibliotek: datum lagras som YYYY-MM-DD och tider som HH:MM.
// Veckan börjar på måndag.

const DAG_MS = 24 * 60 * 60 * 1000

function två(n) {
  return String(n).padStart(2, '0')
}

export function ärDatum(varde) {
  if (typeof varde !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(varde)) return false
  const [år, månad, dag] = varde.split('-').map(Number)
  const datum = new Date(år, månad - 1, dag, 12)
  return datum.getFullYear() === år &&
    datum.getMonth() === månad - 1 &&
    datum.getDate() === dag
}

export function ärTid(varde) {
  return typeof varde === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(varde)
}

export function tillDatumsträng(datum) {
  if (!(datum instanceof Date) || Number.isNaN(datum.getTime())) return null
  return `${datum.getFullYear()}-${två(datum.getMonth() + 1)}-${två(datum.getDate())}`
}

export function frånDatumsträng(varde) {
  if (!ärDatum(varde)) return null
  const [år, månad, dag] = varde.split('-').map(Number)
  // Lokal middag undviker att en DST-övergång flyttar datumet.
  return new Date(år, månad - 1, dag, 12)
}

export function idag() {
  return tillDatumsträng(new Date())
}

export function läggTillDagar(varde, antal) {
  const datum = frånDatumsträng(varde)
  if (!datum) return null
  datum.setDate(datum.getDate() + Number(antal || 0))
  return tillDatumsträng(datum)
}

export function skillnadDagar(från, till) {
  const a = frånDatumsträng(från)
  const b = frånDatumsträng(till)
  if (!a || !b) return null
  return Math.round((b.getTime() - a.getTime()) / DAG_MS)
}

export function sammaDag(a, b) {
  return Boolean(a) && a === b
}

export function veckodag(varde) {
  const datum = frånDatumsträng(varde)
  if (!datum) return null
  const dag = datum.getDay()
  return dag === 0 ? 7 : dag
}

export function vecka(varde) {
  if (!ärDatum(varde)) return []
  const måndag = läggTillDagar(varde, -(veckodag(varde) - 1))
  return Array.from({ length: 7 }, (_, index) => läggTillDagar(måndag, index))
}

// ISO 8601-veckonummer: veckan med årets första torsdag är vecka 1.
export function veckonummer(varde) {
  if (!ärDatum(varde)) return null
  const torsdag = läggTillDagar(varde, 4 - veckodag(varde))
  const torsdagsÅr = frånDatumsträng(torsdag).getFullYear()
  const dagarSedanÅrsskiftet = skillnadDagar(`${torsdagsÅr}-01-01`, torsdag)
  return Math.floor(dagarSedanÅrsskiftet / 7) + 1
}

// 42 dagar (sex veckor) med måndag först för månadsvyn. Månad är 1–12.
export function månadsrutnät(år, månad) {
  if (!Number.isInteger(år) || !Number.isInteger(månad) || månad < 1 || månad > 12) {
    return []
  }
  const första = `${år}-${två(månad)}-01`
  const start = läggTillDagar(första, -(veckodag(första) - 1))
  return Array.from({ length: 42 }, (_, index) => läggTillDagar(start, index))
}

export function månadsnamn(år, månad) {
  if (!Number.isInteger(år) || !Number.isInteger(månad) || månad < 1 || månad > 12) {
    return ''
  }
  return new Intl.DateTimeFormat('sv-SE', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(år, månad - 1, 1, 12))
}

const VECKODAGAR = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag']
const VECKODAGAR_KORTA = ['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön']

export function veckodagsnamn(varde, { kort = false } = {}) {
  const dag = veckodag(varde)
  if (!dag) return ''
  return (kort ? VECKODAGAR_KORTA : VECKODAGAR)[dag - 1]
}

let kortDatum, långtDatum

export function formateraDatum(varde, { kort = false, veckodag: medVeckodag = false } = {}) {
  const datum = frånDatumsträng(varde)
  if (!datum) return ''
  const format = kort
    ? (kortDatum ??= new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short' }))
    : (långtDatum ??= new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' }))
  const text = format.format(datum)
  return medVeckodag ? `${veckodagsnamn(varde, { kort: true })} ${text}` : text
}

export function formateraTid(varde) {
  return ärTid(varde) ? varde : ''
}

export function minuterFrånMidnatt(varde) {
  if (!ärTid(varde)) return null
  const [timme, minut] = varde.split(':').map(Number)
  return timme * 60 + minut
}

export function tidFrånMinuter(antal) {
  const rundat = Math.round(Number(antal))
  if (!Number.isFinite(rundat)) return '00:00'
  const totalt = ((rundat % (24 * 60)) + 24 * 60) % (24 * 60)
  return `${två(Math.floor(totalt / 60))}:${två(totalt % 60)}`
}

export function läggTillMånader(varde, antal) {
  const datum = frånDatumsträng(varde)
  if (!datum) return null
  const dag = datum.getDate()
  const bas = new Date(datum.getFullYear(), datum.getMonth() + Number(antal || 0), 1, 12)
  const sisteIMånaden = new Date(bas.getFullYear(), bas.getMonth() + 1, 0).getDate()
  bas.setDate(Math.min(dag, sisteIMånaden))
  return tillDatumsträng(bas)
}

const UPPREPNING_DAGAR = { dag: 1, vecka: 7 }

// Nästa förekomst av ett återkommande-mönster ({typ, intervall, ankare}) efter
// `datum`. Månader och år räknas från ankaret, seriens ursprungsdag, när ett
// sådant finns. Annars skulle en kort månad flytta hela serien för gott:
// den 31 januari blir den 28 februari och sedan den 28 varje månad.
export function nastaUpprepning(datum, upprepning) {
  if (!upprepning?.typ || !ärDatum(datum)) return null
  const intervall = Math.max(1, Number(upprepning.intervall) || 1)
  if (upprepning.typ === 'manad' || upprepning.typ === 'ar') {
    const steg = upprepning.typ === 'ar' ? 12 * intervall : intervall
    const ankare = ärDatum(upprepning.ankare) && upprepning.ankare <= datum
      ? upprepning.ankare
      : datum
    let antal = steg
    let nästa = läggTillMånader(ankare, antal)
    // Ett ankare långt bakåt kräver flera steg innan datumet passeras.
    for (let varv = 0; nästa && nästa <= datum && varv < 4000; varv += 1) {
      antal += steg
      nästa = läggTillMånader(ankare, antal)
    }
    return nästa
  }
  const dagar = UPPREPNING_DAGAR[upprepning.typ]
  return dagar ? läggTillDagar(datum, dagar * intervall) : null
}

// Expanderar en serie som startar på `startDatum` till konkreta
// förekomst-datum inom [periodStart, periodSlut] (inkluderande). `max`
// skyddar mot oändliga loopar för serier utan slutdatum.
export function upprepningsinstanser(startDatum, upprepning, periodStart, periodSlut, { max = 2000 } = {}) {
  if (!ärDatum(startDatum) || !ärDatum(periodStart) || !ärDatum(periodSlut)) return []
  if (!upprepning?.typ) {
    return startDatum >= periodStart && startDatum <= periodSlut ? [startDatum] : []
  }
  const effektivSlut = upprepning.slutDatum && upprepning.slutDatum < periodSlut
    ? upprepning.slutDatum
    : periodSlut
  if (effektivSlut < startDatum) return []

  let datum = startDatum
  const dagarPerSteg = UPPREPNING_DAGAR[upprepning.typ]
  const intervall = Math.max(1, Number(upprepning.intervall) || 1)
  if (dagarPerSteg && periodStart > startDatum) {
    const stegDagar = dagarPerSteg * intervall
    const steg = Math.max(0, Math.floor(skillnadDagar(startDatum, periodStart) / stegDagar))
    datum = läggTillDagar(startDatum, steg * stegDagar)
  }

  const ut = []
  let varv = 0
  while (datum && datum <= effektivSlut && varv < max) {
    if (datum >= periodStart) ut.push(datum)
    varv += 1
    // Utgå från seriestarten så att en kort månad bara påverkar sitt eget tillfälle.
    datum = dagarPerSteg
      ? nastaUpprepning(datum, upprepning)
      : nastaUpprepning(startDatum, { typ: upprepning.typ, intervall: varv * intervall })
  }
  return ut
}

export function intervallDatum(start, slut, { max = 366 } = {}) {
  if (!ärDatum(start) || !ärDatum(slut) || start > slut) return []
  const ut = []
  let datum = start
  for (let antal = 0; antal < max && datum <= slut; antal += 1) {
    ut.push(datum)
    datum = läggTillDagar(datum, 1)
  }
  return ut
}

// Inkluderande datumintervall; strängjämförelse räcker för YYYY-MM-DD.
export function överlapparDatum(startA, slutA, startB, slutB) {
  if (!ärDatum(startA) || !ärDatum(slutA) || !ärDatum(startB) || !ärDatum(slutB)) {
    return false
  }
  return startA <= slutB && startB <= slutA
}

function påskdagen(år) {
  // Meeus/Jones/Butcher-algoritmen för västlig påsk.
  const a = år % 19
  const b = Math.floor(år / 100)
  const c = år % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const månad = Math.floor((h + l - 7 * m + 114) / 31)
  const dag = ((h + l - 7 * m + 114) % 31) + 1
  return tillDatumsträng(new Date(år, månad - 1, dag, 12))
}

function förstaVeckodagFrån(startDatum, antalDagar, veckodagMål) {
  for (let index = 0; index < antalDagar; index += 1) {
    const datum = läggTillDagar(startDatum, index)
    if (veckodag(datum) === veckodagMål) return datum
  }
  return null
}

// Lediga dagar i Sverige. Välj bort aftnar för enbart röda helgdagar.
export function svenskaHelgdagar(år, { aftnar = true } = {}) {
  if (!Number.isInteger(år)) return new Set()
  const påsk = påskdagen(år)
  const midsommarafton = förstaVeckodagFrån(`${år}-06-19`, 7, 5)
  const allaHelgonsDag = förstaVeckodagFrån(`${år}-10-31`, 7, 6)
  return new Set([
    `${år}-01-01`,
    `${år}-01-06`,
    läggTillDagar(påsk, -2),
    påsk,
    läggTillDagar(påsk, 1),
    `${år}-05-01`,
    läggTillDagar(påsk, 39),
    läggTillDagar(påsk, 49),
    `${år}-06-06`,
    aftnar && midsommarafton,
    läggTillDagar(midsommarafton, 1),
    allaHelgonsDag,
    aftnar && `${år}-12-24`,
    `${år}-12-25`,
    `${år}-12-26`,
    aftnar && `${år}-12-31`,
  ].filter(Boolean))
}

export { DAG_MS }
