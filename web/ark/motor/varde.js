// Värdetyp i kalkylarket: number | string | boolean | null | { e: '#FEL' }.
// null betyder "ingen cell"; '' är en verklig tom sträng. Fel är alltid
// objekt, aldrig strängar, så de inte kan förväxlas med användarens text.

export const FEL = {
  DIV0: '#DIV/0!',
  VARDEFEL: '#VALUE!',
  REF: '#REF!',
  NAMN: '#NAME?',
  NA: '#N/A',
  TAL: '#NUM!',
  TOM: '#NULL!',
  CIRKEL: '#REF!',
}

const FELKODER = new Set(Object.values(FEL))

export function arFel(varde) {
  return Boolean(varde && typeof varde === 'object' && typeof varde.e === 'string')
}

export function fel(kod) {
  return { e: FELKODER.has(kod) ? kod : FEL.VARDEFEL }
}

export function arTal(varde) {
  return typeof varde === 'number' && Number.isFinite(varde)
}

export function arTom(varde) {
  return varde === null || varde === undefined || varde === ''
}

export function tillTal(varde) {
  if (arFel(varde)) return varde
  if (varde === null || varde === undefined) return 0
  if (typeof varde === 'boolean') return varde ? 1 : 0
  if (typeof varde === 'number') return varde
  if (typeof varde === 'string') {
    const text = varde.trim()
    if (text === '') return 0
    const tal = Number(text.replace(',', '.'))
    return Number.isFinite(tal) ? tal : fel(FEL.VARDEFEL)
  }
  return fel(FEL.VARDEFEL)
}

export function tillText(varde) {
  if (arFel(varde)) return varde
  if (varde === null || varde === undefined) return ''
  if (typeof varde === 'string') return varde
  if (typeof varde === 'boolean') return varde ? 'SANT' : 'FALSKT'
  if (typeof varde === 'number') return String(varde)
  return fel(FEL.VARDEFEL)
}

export function tillLogisk(varde) {
  if (arFel(varde)) return varde
  if (varde === null || varde === undefined) return false
  if (typeof varde === 'boolean') return varde
  if (typeof varde === 'number') return varde !== 0
  if (typeof varde === 'string') {
    const text = varde.trim().toUpperCase()
    if (text === 'SANT' || text === 'TRUE') return true
    if (text === 'FALSKT' || text === 'FALSE') return false
    if (text === '') return false
  }
  return fel(FEL.VARDEFEL)
}

// Excel-lik jämförelse: tal < text < logiska värden. Tomma celler jämförs
// som 0 mot tal och '' mot text.
export function jamfor(a, b) {
  const va = arFel(a) ? a : a
  const vb = arFel(b) ? b : b
  if (arFel(va)) return va
  if (arFel(vb)) return vb

  const rang = (varde) => {
    if (typeof varde === 'number') return 0
    if (typeof varde === 'string') return 1
    if (typeof varde === 'boolean') return 2
    return 0
  }

  let x = va
  let y = vb
  if (arTom(x) && typeof y === 'number') x = 0
  if (arTom(y) && typeof x === 'number') y = 0
  if (arTom(x) && typeof y === 'string') x = ''
  if (arTom(y) && typeof x === 'string') y = ''

  const rx = rang(x)
  const ry = rang(y)
  if (rx !== ry) return rx < ry ? -1 : 1

  if (typeof x === 'string' && typeof y === 'string') {
    return x.localeCompare(y, 'sv', { sensitivity: 'base' })
  }
  if (x === y) return 0
  return x < y ? -1 : 1
}

export function lika(a, b) {
  return jamfor(a, b) === 0
}

export function arMatris(varde) {
  return Boolean(varde && typeof varde === 'object' && Array.isArray(varde.varden))
}

export function matris(varden) {
  return {
    varden,
    rader: varden.length,
    kolumner: varden[0]?.length ?? 0,
  }
}

// Plattar ut argument till en lista. Matriser bidrar med alla sina värden;
// skalan är ett objekt med `varde` så anroparen kan skilja direkt text från
// text inuti ett område (SUM ignorerar den senare).
export function platta(args) {
  const ut = []
  for (const arg of args) {
    if (arMatris(arg)) {
      for (const rad of arg.varden) {
        for (const varde of rad) ut.push({ varde, franOmrade: true })
      }
    } else {
      ut.push({ varde: arg, franOmrade: false })
    }
  }
  return ut
}

export function forstaFel(post) {
  const traff = post.find((p) => arFel(p.varde))
  return traff ? traff.varde : null
}

export function antalRader(varde) {
  return arMatris(varde) ? varde.rader : 1
}

export function antalKolumner(varde) {
  return arMatris(varde) ? varde.kolumner : 1
}

const DATUM_EPOK_1900 = Date.UTC(1899, 11, 30)
const DATUM_EPOK_1904 = Date.UTC(1904, 0, 1)
const DAG = 86_400_000

// Serietal → UTC-datum. Excel har en falsk skottdag 1900-02-29: serier före
// den räknas från 1899-12-31, serier från och med 61 från 1899-12-30.
const SKOTTDAG_1900 = Date.UTC(1900, 2, 1)
const EPOK_FORE_SKOTTDAG = Date.UTC(1899, 11, 31)

export function serietalTillDatum(serie, datum1904 = false) {
  if (datum1904) return new Date(DATUM_EPOK_1904 + Math.floor(serie) * DAG)
  const heltal = Math.floor(serie)
  const epok = heltal < 60 ? EPOK_FORE_SKOTTDAG : DATUM_EPOK_1900
  return new Date(epok + heltal * DAG)
}

export function datumTillSerietal(datum, datum1904 = false) {
  const utc = Date.UTC(datum.getUTCFullYear(), datum.getUTCMonth(), datum.getUTCDate())
  if (datum1904) return (utc - DATUM_EPOK_1904) / DAG
  const epok = utc < SKOTTDAG_1900 ? EPOK_FORE_SKOTTDAG : DATUM_EPOK_1900
  return (utc - epok) / DAG
}

export function arDatumSerie(serie, datum1904 = false) {
  return arTal(serie) && serie >= 0 && serie < 2_958_466
}

// ISO-datum (2026-11-04) → serietal, oberoende av tidszon.
export function isoTillSerietal(text, datum1904 = false) {
  const traff = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text).trim())
  if (!traff) return null
  const datum = new Date(
    Date.UTC(Number(traff[1]), Number(traff[2]) - 1, Number(traff[3])),
  )
  return datumTillSerietal(datum, datum1904)
}

export function serieTillIso(serie, datum1904 = false) {
  const datum = serietalTillDatum(serie, datum1904)
  const ar = datum.getUTCFullYear()
  const manad = String(datum.getUTCMonth() + 1).padStart(2, '0')
  const dag = String(datum.getUTCDate()).padStart(2, '0')
  return `${ar}-${manad}-${dag}`
}
