import { FEL, arFel, fel, platta, tillLogisk } from '../varde.js'
import { arg } from './hjalp.js'

function logiskaVarden(args) {
  const ut = []
  for (const post of platta(args)) {
    if (arFel(post.varde)) return post.varde
    if (post.varde === null || post.varde === '') continue
    if (typeof post.varde === 'boolean') {
      ut.push(post.varde)
    } else if (typeof post.varde === 'number') {
      ut.push(post.varde !== 0)
    } else if (typeof post.varde === 'string' && !post.franOmrade) {
      const logisk = tillLogisk(post.varde)
      if (arFel(logisk)) return logisk
      ut.push(logisk)
    }
  }
  return ut
}

export const logik = {
  // IF, IFERROR och IFNA hanteras lat i utvärderaren, men finns här så att
  // namnuppslagningen känner igen dem.
  IF: { min: 2, max: 3, fn: () => fel(FEL.VARDEFEL) },
  IFERROR: { min: 2, max: 2, fn: () => fel(FEL.VARDEFEL) },
  IFNA: { min: 2, max: 2, fn: () => fel(FEL.VARDEFEL) },

  AND: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = logiskaVarden(args)
      if (arFel(varden)) return varden
      return varden.every(Boolean)
    },
  },

  OR: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = logiskaVarden(args)
      if (arFel(varden)) return varden
      return varden.some(Boolean)
    },
  },

  XOR: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = logiskaVarden(args)
      if (arFel(varden)) return varden
      return varden.filter(Boolean).length % 2 === 1
    },
  },

  NOT: {
    min: 1,
    max: 1,
    fn: (args) => {
      const logisk = tillLogisk(arg(args, 0))
      return arFel(logisk) ? logisk : !logisk
    },
  },

  TRUE: { min: 0, max: 0, fn: () => true },
  FALSE: { min: 0, max: 0, fn: () => false },
}
