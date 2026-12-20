import {
  FEL,
  arFel,
  fel,
  platta,
  serietalTillDatum,
  tillTal,
  tillText,
} from '../varde.js'
import { arg } from './hjalp.js'

// Funktioner som saknades när filer från Excel och LibreOffice jämfördes
// med ting: äldre namn som fortfarande skrivs i filer hanteras som alias i
// index.js, resten finns här.

function ettTal(args, i, standard) {
  const varde = arg(args, i)
  if (varde === null || varde === undefined) return standard
  return tillTal(varde)
}

function uppfranNoll(n, steg) {
  return Math.sign(n) * Math.ceil(Math.abs(n) / steg - 1e-12) * steg
}

function dagarIManad(ar, manad) {
  return new Date(Date.UTC(ar, manad + 1, 0)).getUTCDate()
}

// Värden som AVERAGEA, MAXA och MINA räknar med: tal som de är, text som 0
// och logiska värden som 1 och 0. Tomma celler hoppas över.
function aVarden(args) {
  const ut = []
  for (const post of platta(args)) {
    const v = post.varde
    if (arFel(v)) return v
    if (v === null || v === undefined) continue
    if (typeof v === 'number') ut.push(v)
    else if (typeof v === 'boolean') ut.push(v ? 1 : 0)
    else if (typeof v === 'string') {
      if (post.franOmrade) ut.push(0)
      else {
        const t = tillTal(v)
        if (arFel(t)) return t
        ut.push(t)
      }
    }
  }
  return ut
}

export const tillagg = {
  EVEN: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      return arFel(n) ? n : uppfranNoll(n, 2)
    },
  },

  ODD: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      if (arFel(n)) return n
      if (n === 0) return 1
      const hel = Math.sign(n) * Math.ceil(Math.abs(n) - 1e-12)
      return Math.abs(hel) % 2 === 1 ? hel : hel + Math.sign(n)
    },
  },

  // CEILING.MATH(tal; [multipel]; [läge]): avrundar uppåt mot närmaste
  // multipel. Negativa tal går mot noll om läget inte är satt.
  'CEILING.MATH': {
    min: 1,
    max: 3,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      const steg = ettTal(args, 1, 1)
      const lage = ettTal(args, 2, 0)
      for (const v of [n, steg, lage]) if (arFel(v)) return v
      if (steg === 0) return 0
      const s = Math.abs(steg)
      if (n < 0 && lage !== 0) return -Math.ceil(-n / s - 1e-12) * s
      return Math.ceil(n / s - 1e-12) * s
    },
  },

  'FLOOR.MATH': {
    min: 1,
    max: 3,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      const steg = ettTal(args, 1, 1)
      const lage = ettTal(args, 2, 0)
      for (const v of [n, steg, lage]) if (arFel(v)) return v
      if (steg === 0) return 0
      const s = Math.abs(steg)
      if (n < 0 && lage !== 0) return -Math.floor(-n / s + 1e-12) * s
      return Math.floor(n / s + 1e-12) * s
    },
  },

  // DATEDIF(start; slut; enhet) med enheterna Y, M, D, MD, YM och YD.
  DATEDIF: {
    min: 3,
    max: 3,
    fn: (args, ctx) => {
      const a = tillTal(arg(args, 0))
      const b = tillTal(arg(args, 1))
      const enhet = tillText(arg(args, 2))
      for (const v of [a, b, enhet]) if (arFel(v)) return v
      if (Math.floor(a) > Math.floor(b)) return fel(FEL.TAL)
      const start = serietalTillDatum(Math.floor(a), ctx.datum1904)
      const slut = serietalTillDatum(Math.floor(b), ctx.datum1904)
      const ar1 = start.getUTCFullYear()
      const m1 = start.getUTCMonth()
      const d1 = start.getUTCDate()
      const ar2 = slut.getUTCFullYear()
      const m2 = slut.getUTCMonth()
      const d2 = slut.getUTCDate()
      const manader = (ar2 - ar1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0)

      switch (String(enhet).toUpperCase()) {
        case 'Y': return Math.floor(manader / 12)
        case 'M': return manader
        case 'D': return Math.floor(b) - Math.floor(a)
        case 'YM': return manader % 12
        case 'MD': {
          if (d2 >= d1) return d2 - d1
          // Dagarna som återstod av månaden före slutdatumet.
          const foregaende = m2 === 0 ? 11 : m2 - 1
          const foregaendeAr = m2 === 0 ? ar2 - 1 : ar2
          return dagarIManad(foregaendeAr, foregaende) - d1 + d2
        }
        case 'YD': {
          let ar = ar2
          if (m2 < m1 || (m2 === m1 && d2 < d1)) ar -= 1
          const flyttad = Date.UTC(ar, m1, Math.min(d1, dagarIManad(ar, m1)))
          return Math.round((Date.UTC(ar2, m2, d2) - flyttad) / 86_400_000)
        }
        default: return fel(FEL.TAL)
      }
    },
  },

  // Antal olika värden. Text jämförs utan hänsyn till skiftläge, som i
  // övriga jämförelser; tomma celler räknas inte.
  COUNTUNIQUE: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const sedda = new Set()
      for (const post of platta(args)) {
        const v = post.varde
        if (arFel(v)) return v
        if (v === null || v === undefined || v === '') continue
        sedda.add(typeof v === 'string' ? `t:${v.toLocaleLowerCase('sv')}` : `${typeof v}:${v}`)
      }
      return sedda.size
    },
  },

  AVERAGEA: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = aVarden(args)
      if (arFel(varden)) return varden
      if (!varden.length) return fel(FEL.DIV0)
      return varden.reduce((s, v) => s + v, 0) / varden.length
    },
  },

  MAXA: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = aVarden(args)
      if (arFel(varden)) return varden
      return varden.length ? Math.max(...varden) : 0
    },
  },

  MINA: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = aVarden(args)
      if (arFel(varden)) return varden
      return varden.length ? Math.min(...varden) : 0
    },
  },
}
