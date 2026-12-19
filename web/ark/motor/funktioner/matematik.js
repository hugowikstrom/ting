import { FEL, arFel, fel, tillTal } from '../varde.js'
import { arg, avrunda, matrisAv, talLista } from './hjalp.js'

function summering(args) {
  const varden = talLista(args)
  if (arFel(varden)) return varden
  return varden.reduce((summa, varde) => summa + varde, 0)
}

function enkel(talv) {
  return arFel(talv) ? talv : talv
}

export const matematik = {
  SUM: { min: 0, max: Infinity, fn: (args) => summering(args) },

  PRODUCT: {
    min: 0,
    max: Infinity,
    fn: (args) => {
      const varden = talLista(args)
      if (arFel(varden)) return varden
      if (!varden.length) return 0
      return varden.reduce((produkt, varde) => produkt * varde, 1)
    },
  },

  AVERAGE: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = talLista(args)
      if (arFel(varden)) return varden
      if (!varden.length) return fel(FEL.DIV0)
      return varden.reduce((summa, varde) => summa + varde, 0) / varden.length
    },
  },

  MIN: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = talLista(args)
      if (arFel(varden)) return varden
      return varden.length ? Math.min(...varden) : 0
    },
  },

  MAX: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = talLista(args)
      if (arFel(varden)) return varden
      return varden.length ? Math.max(...varden) : 0
    },
  },

  ROUND: {
    min: 1,
    max: 2,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      const d = tillTal(arg(args, 1) ?? 0)
      if (arFel(n)) return n
      if (arFel(d)) return d
      return enkel(avrunda(n, d, 'rund'))
    },
  },

  ROUNDUP: {
    min: 1,
    max: 2,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      const d = tillTal(arg(args, 1) ?? 0)
      if (arFel(n)) return n
      if (arFel(d)) return d
      return enkel(avrunda(n, d, 'upp'))
    },
  },

  ROUNDDOWN: {
    min: 1,
    max: 2,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      const d = tillTal(arg(args, 1) ?? 0)
      if (arFel(n)) return n
      if (arFel(d)) return d
      return enkel(avrunda(n, d, 'ner'))
    },
  },

  INT: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      if (arFel(n)) return n
      return Math.floor(n)
    },
  },

  MOD: {
    min: 2,
    max: 2,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      const d = tillTal(arg(args, 1))
      if (arFel(n)) return n
      if (arFel(d)) return d
      if (d === 0) return fel(FEL.DIV0)
      return n - d * Math.floor(n / d)
    },
  },

  POWER: {
    min: 2,
    max: 2,
    fn: (args) => {
      const bas = tillTal(arg(args, 0))
      const exp = tillTal(arg(args, 1))
      if (arFel(bas)) return bas
      if (arFel(exp)) return exp
      const svar = bas ** exp
      return Number.isFinite(svar) ? svar : fel(FEL.TAL)
    },
  },

  SQRT: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      if (arFel(n)) return n
      return n < 0 ? fel(FEL.TAL) : Math.sqrt(n)
    },
  },

  ABS: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      return arFel(n) ? n : Math.abs(n)
    },
  },

  SIGN: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      return arFel(n) ? n : Math.sign(n)
    },
  },

  EXP: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      return arFel(n) ? n : Math.exp(n)
    },
  },

  LN: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      if (arFel(n)) return n
      return n <= 0 ? fel(FEL.TAL) : Math.log(n)
    },
  },

  LOG10: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      if (arFel(n)) return n
      return n <= 0 ? fel(FEL.TAL) : Math.log10(n)
    },
  },

  LOG: {
    min: 1,
    max: 2,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      const bas = tillTal(arg(args, 1) ?? 10)
      if (arFel(n)) return n
      if (arFel(bas)) return bas
      if (n <= 0 || bas <= 0 || bas === 1) return fel(FEL.TAL)
      return Math.log(n) / Math.log(bas)
    },
  },

  CEILING: {
    min: 1,
    max: 2,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      const steg = tillTal(arg(args, 1) ?? 1)
      if (arFel(n)) return n
      if (arFel(steg)) return steg
      if (steg === 0) return 0
      return Math.ceil(n / steg) * steg
    },
  },

  FLOOR: {
    min: 1,
    max: 2,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      const steg = tillTal(arg(args, 1) ?? 1)
      if (arFel(n)) return n
      if (arFel(steg)) return steg
      if (steg === 0) return fel(FEL.DIV0)
      return Math.floor(n / steg) * steg
    },
  },

  PI: { min: 0, max: 0, fn: () => Math.PI },

  SUMPRODUCT: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const matriser = args.map(matrisAv)
      const första = matriser[0]
      if (matriser.some((m) => m.rader !== första.rader || m.kolumner !== första.kolumner)) {
        return fel(FEL.VARDEFEL)
      }
      const rader = första.rader
      const kolumner = första.kolumner
      let summa = 0
      for (let rad = 0; rad < rader; rad += 1) {
        for (let kol = 0; kol < kolumner; kol += 1) {
          let produkt = 1
          for (const m of matriser) {
            const varde = m.varden[rad]?.[kol] ?? 0
            if (arFel(varde)) return varde
            produkt *= typeof varde === 'number' ? varde : 0
          }
          summa += produkt
        }
      }
      return summa
    },
  },
}
