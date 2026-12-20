// Namn på svenska helgdagar och aftnar. Vilka dagar som är röda avgörs av
// svenskaHelgdagar() i kontor/tid.js; här finns bara namnen till kalendern.

import { läggTillDagar, tillDatumsträng, veckodag } from '../kontor/tid.js'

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

function förstaVeckodag(start, mål) {
  for (let i = 0; i < 7; i += 1) {
    const datum = läggTillDagar(start, i)
    if (veckodag(datum) === mål) return datum
  }
  return null
}

const cache = new Map()

// Karta från datum till { namn, röd }. Aftnar är inte röda dagar.
export function helgdagarMedNamn(år) {
  if (cache.has(år)) return cache.get(år)
  const påsk = påskdagen(år)
  const midsommarafton = förstaVeckodag(`${år}-06-19`, 5)
  const dagar = new Map([
    [`${år}-01-01`, ['Nyårsdagen', true]],
    [`${år}-01-06`, ['Trettondedag jul', true]],
    [läggTillDagar(påsk, -2), ['Långfredagen', true]],
    [läggTillDagar(påsk, -1), ['Påskafton', false]],
    [påsk, ['Påskdagen', true]],
    [läggTillDagar(påsk, 1), ['Annandag påsk', true]],
    [`${år}-04-30`, ['Valborgsmässoafton', false]],
    [`${år}-05-01`, ['Första maj', true]],
    [läggTillDagar(påsk, 39), ['Kristi himmelsfärdsdag', true]],
    [läggTillDagar(påsk, 49), ['Pingstdagen', true]],
    [`${år}-06-06`, ['Nationaldagen', true]],
    [midsommarafton, ['Midsommarafton', false]],
    [läggTillDagar(midsommarafton, 1), ['Midsommardagen', true]],
    [förstaVeckodag(`${år}-10-31`, 6), ['Alla helgons dag', true]],
    [`${år}-12-24`, ['Julafton', false]],
    [`${år}-12-25`, ['Juldagen', true]],
    [`${år}-12-26`, ['Annandag jul', true]],
    [`${år}-12-31`, ['Nyårsafton', false]],
  ])
  const ut = new Map()
  // En röd dag går före en afton samma datum (Kristi himmelsfärdsdag kan
  // sammanfalla med Valborgsmässoafton eller första maj).
  for (const [datum, [namn, röd]] of dagar) {
    const tidigare = ut.get(datum)
    if (!tidigare || (röd && !tidigare.röd)) ut.set(datum, { namn, röd })
  }
  cache.set(år, ut)
  return ut
}

export function helgdag(datum) {
  const år = Number(String(datum).slice(0, 4))
  return Number.isInteger(år) ? helgdagarMedNamn(år).get(datum) ?? null : null
}
