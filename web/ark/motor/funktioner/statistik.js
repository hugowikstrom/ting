import {
  FEL,
  arFel,
  arMatris,
  fel,
  jamfor,
  lika,
  platta,
  tillTal,
} from '../varde.js'
import {
  arg,
  jokerteckenTillRegExp,
  matrisAv,
} from './hjalp.js'

export function tolkaKriterium(kriterium) {
  let text = ''
  let op = '='

  if (typeof kriterium === 'number') {
    return (varde) => !arFel(varde) && lika(varde, kriterium)
  }
  if (typeof kriterium === 'boolean') {
    return (varde) => !arFel(varde) && lika(varde, kriterium)
  }

  // En referens till en tom cell jämförs som 0, inte som tom text.
  if (kriterium === null || kriterium === undefined) {
    return (varde) => !arFel(varde) && lika(varde, 0)
  }

  text = String(kriterium)
  const traff = /^(>=|<=|<>|>|<|=)(.*)$/.exec(text)
  if (traff) {
    op = traff[1]
    text = traff[2]
  }

  const somTal = text.trim() === '' ? null : tillTal(text)
  const numeriskt = somTal !== null && !arFel(somTal)

  return (varde) => {
    if (arFel(varde)) return false

    if (op === '=') {
      if (text === '') return varde === null || varde === ''
      if ((text.includes('*') || text.includes('?')) && typeof varde === 'string') {
        return jokerteckenTillRegExp(text).test(varde)
      }
      return lika(varde, numeriskt ? somTal : text)
    }
    if (op === '<>') {
      if (text === '') return !(varde === null || varde === '')
      return !lika(varde, numeriskt ? somTal : text)
    }

    const ordning = jamfor(varde, numeriskt ? somTal : text)
    if (arFel(ordning)) return false
    if (op === '>') return ordning > 0
    if (op === '>=') return ordning >= 0
    if (op === '<') return ordning < 0
    return ordning <= 0
  }
}

function summaAv(varden) {
  let summa = 0
  for (const post of platta(varden)) {
    if (arFel(post.varde)) return post.varde
    if (typeof post.varde === 'number') summa += post.varde
  }
  return summa
}

export const statistik = {
  COUNT: {
    min: 0,
    max: Infinity,
    fn: (args) => {
      let antal = 0
      for (const post of platta(args)) {
        if (arFel(post.varde)) continue
        if (typeof post.varde === 'number') antal += 1
        else if (typeof post.varde === 'string' && !post.franOmrade && !arFel(tillTal(post.varde))) {
          antal += 1
        }
      }
      return antal
    },
  },

  COUNTA: {
    min: 0,
    max: Infinity,
    fn: (args) => platta(args).filter((post) => !arFel(post.varde) && post.varde !== null).length,
  },

  COUNTBLANK: {
    min: 0,
    max: Infinity,
    fn: (args) => platta(args).filter((post) => post.varde === null || post.varde === '').length,
  },

  COUNTIF: {
    min: 2,
    max: 2,
    fn: (args) => {
      const omrade = matrisAv(arg(args, 0))
      const matchar = tolkaKriterium(arg(args, 1))
      let antal = 0
      for (const rad of omrade.varden) {
        for (const varde of rad) {
          if (matchar(varde)) antal += 1
        }
      }
      return antal
    },
  },

  SUMIF: {
    min: 2,
    max: 3,
    fn: (args) => {
      const omrade = matrisAv(arg(args, 0))
      const matchar = tolkaKriterium(arg(args, 1))
      const summaOmrade = args[2] !== undefined && args[2] !== null
        ? matrisAv(args[2])
        : omrade
      let summa = 0
      for (let rad = 0; rad < omrade.rader; rad += 1) {
        for (let kol = 0; kol < omrade.kolumner; kol += 1) {
          if (!matchar(omrade.varden[rad][kol])) continue
          const varde = summaOmrade.varden[rad]?.[kol] ?? null
          if (arFel(varde)) return varde
          if (typeof varde === 'number') summa += varde
        }
      }
      return summa
    },
  },

  AVERAGEIF: {
    min: 2,
    max: 3,
    fn: (args) => {
      const omrade = matrisAv(arg(args, 0))
      const matchar = tolkaKriterium(arg(args, 1))
      const medelOmrade = args[2] !== undefined && args[2] !== null
        ? matrisAv(args[2])
        : omrade
      let summa = 0
      let antal = 0
      for (let rad = 0; rad < omrade.rader; rad += 1) {
        for (let kol = 0; kol < omrade.kolumner; kol += 1) {
          if (!matchar(omrade.varden[rad][kol])) continue
          const varde = medelOmrade.varden[rad]?.[kol] ?? null
          if (arFel(varde)) return varde
          if (typeof varde === 'number') {
            summa += varde
            antal += 1
          }
        }
      }
      return antal ? summa / antal : fel(FEL.DIV0)
    },
  },

  SUMSQ: {
    min: 0,
    max: Infinity,
    fn: (args) => {
      let summa = 0
      for (const post of platta(args)) {
        if (arFel(post.varde)) return post.varde
        if (typeof post.varde === 'number') summa += post.varde ** 2
      }
      return summa
    },
  },

  MEDIAN: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = []
      for (const post of platta(args)) {
        if (arFel(post.varde)) return post.varde
        if (typeof post.varde === 'number') varden.push(post.varde)
      }
      if (!varden.length) return fel(FEL.TAL)
      varden.sort((a, b) => a - b)
      const mitten = Math.floor(varden.length / 2)
      return varden.length % 2
        ? varden[mitten]
        : (varden[mitten - 1] + varden[mitten]) / 2
    },
  },
}

export { summaAv }
