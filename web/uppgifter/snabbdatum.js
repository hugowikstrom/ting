// Tolkar enkla svenska datum- och tidsfraser i en snabbtillagd uppgift,
// t.ex. "Ring banken i morgon" eller "Möte på fredag kl 14". Ger titeln utan
// fraserna, förfallodatumet (ÅÅÅÅ-MM-DD) och klockslaget (TT:MM), eller null
// för det som inte hittades.

import { idag, läggTillDagar, veckodag } from '../kontor/tid.js'

const VECKODAGAR = {
  måndag: 1, tisdag: 2, onsdag: 3, torsdag: 4, fredag: 5, lördag: 6, söndag: 7,
}
const MÅNADER = {
  januari: 1, jan: 1, februari: 2, feb: 2, mars: 3, mar: 3, april: 4, apr: 4,
  maj: 5, juni: 6, jun: 6, juli: 7, jul: 7, augusti: 8, aug: 8,
  september: 9, sept: 9, sep: 9, oktober: 10, okt: 10, november: 11, nov: 11,
  december: 12, dec: 12,
}

// \b räknar inte å, ä och ö som bokstäver; de här gränserna gör det.
const FÖRE = '(?<![\\p{L}\\p{N}])'
const EFTER = '(?![\\p{L}\\p{N}])'

function mönster(kropp) {
  return new RegExp(`${FÖRE}(?:${kropp})${EFTER}`, 'iu')
}

function två(tal) {
  return String(tal).padStart(2, '0')
}

// Upp till åtta år mellan skottdagar kring t.ex. år 2100.
function nästaDatum(dag, månad, nu, angivetÅr) {
  const start = Number(angivetÅr ?? nu.slice(0, 4))
  const slut = angivetÅr ? start : start + 8
  for (let år = start; år <= slut; år += 1) {
    if (år < 1000 || år > 9999) return null
    const prov = new Date(år, månad - 1, dag)
    if (prov.getMonth() !== månad - 1 || prov.getDate() !== dag) continue
    const text = `${år}-${två(månad)}-${två(dag)}`
    if (angivetÅr || text >= nu) return text
  }
  return null
}

const REGLER = [
  [mönster('i ?dag'), () => 0],
  [mönster('i ?övermorgon'), () => 2],
  [mönster('i ?morgon'), () => 1],
  [mönster('om (\\d{1,3}) dag(?:ar)?'), (träff) => Number(träff[1])],
  [mönster('om en dag'), () => 1],
  [mönster('om (\\d{1,2}) veck(?:a|or)'), (träff) => 7 * Number(träff[1])],
  // "nästa vecka" tolkas inte: "Planera nästa vecka" handlar om veckan, inte om när.
  [mönster('om en vecka'), () => 7],
]

function utan(text, träff) {
  return (text.slice(0, träff.index) + text.slice(träff.index + träff[0].length))
    .replace(/\s+/g, ' ')
    .trim()
}

// "kl 14", "klockan 9.30", "kl. 07:05". Ett ensamt tal utan kl tolkas inte:
// "Köp 14 kuvert" är ingen tid. Tolkas före datumet, så att "24/12" och
// "14:00" inte kan läsas som samma siffror.
const TID = new RegExp(
  `${FÖRE}(?:kl\\.?|klockan)\\s*(\\d{1,2})(?:[.:](\\d{2}))?${EFTER}`,
  'iu',
)

function tolkaTid(text) {
  const träff = text.match(TID)
  if (!träff) return { text, tid: null }
  const timme = Number(träff[1])
  const minut = Number(träff[2] ?? 0)
  if (timme > 23 || minut > 59) return { text, tid: null }
  return { text: utan(text, träff), tid: `${två(timme)}:${två(minut)}` }
}

export function tolkaSnabbdatum(råtext, nu = idag()) {
  const { text, tid } = tolkaTid(råtext)
  const datum = tolkaDatum(text, nu)
  // Ett klockslag utan dag betyder i dag.
  if (tid && !datum.förfaller) return { ...datum, förfaller: nu, tid }
  return { ...datum, tid }
}

function tolkaDatum(text, nu) {
  for (const [uttryck, dagar] of REGLER) {
    const träff = text.match(uttryck)
    if (träff) return { titel: utan(text, träff), förfaller: läggTillDagar(nu, dagar(träff)) }
  }

  const dagTräff = text.match(mönster(`på (${Object.keys(VECKODAGAR).join('|')})`))
  if (dagTräff) {
    const mål = VECKODAGAR[dagTräff[1].toLowerCase()]
    let datum = nu
    for (let steg = 1; steg <= 7; steg += 1) {
      datum = läggTillDagar(nu, steg)
      if (veckodag(datum) === mål) break
    }
    return { titel: utan(text, dagTräff), förfaller: datum }
  }

  const månadTräff = text.match(mönster(`(?:den )?(\\d{1,2}) (${Object.keys(MÅNADER).join('|')})(?: (\\d{4}))?`))
  if (månadTräff) {
    const datum = nästaDatum(Number(månadTräff[1]), MÅNADER[månadTräff[2].toLowerCase()], nu, månadTräff[3])
    if (datum) return { titel: utan(text, månadTräff), förfaller: datum }
  }

  const iso = text.match(mönster('(\\d{4})-(\\d{2})-(\\d{2})'))
  if (iso) {
    const datum = nästaDatum(Number(iso[3]), Number(iso[2]), nu, iso[1])
    if (datum) return { titel: utan(text, iso), förfaller: datum }
  }

  // Dag/månad tolkas bara sist i texten: "Betala 1/2 av hyran" är inget datum.
  const snedTräff = text.match(new RegExp(`${FÖRE}(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}))?\\s*$`, 'u'))
  if (snedTräff) {
    const datum = nästaDatum(Number(snedTräff[1]), Number(snedTräff[2]), nu, snedTräff[3])
    if (datum) return { titel: utan(text, snedTräff), förfaller: datum }
  }

  return { titel: text, förfaller: null }
}
