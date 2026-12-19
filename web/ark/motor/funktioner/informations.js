import { FEL, arFel, arMatris, fel, tillText } from '../varde.js'
import { arg, text } from './hjalp.js'

function enVarde(varde) {
  if (arMatris(varde)) return varde.varden[0]?.[0] ?? null
  return varde
}

export const information = {
  ISBLANK: {
    min: 1,
    max: 1,
    fn: (args) => {
      const v = enVarde(arg(args, 0))
      return v === null || v === undefined
    },
  },

  ISNUMBER: {
    min: 1,
    max: 1,
    fn: (args) => typeof enVarde(arg(args, 0)) === 'number',
  },

  ISTEXT: {
    min: 1,
    max: 1,
    fn: (args) => typeof enVarde(arg(args, 0)) === 'string',
  },

  ISLOGICAL: {
    min: 1,
    max: 1,
    fn: (args) => typeof enVarde(arg(args, 0)) === 'boolean',
  },

  ISERROR: {
    min: 1,
    max: 1,
    fn: (args) => arFel(enVarde(arg(args, 0))),
  },

  ISERR: {
    min: 1,
    max: 1,
    fn: (args) => {
      const v = enVarde(arg(args, 0))
      return arFel(v) && v.e !== FEL.NA
    },
  },

  ISNA: {
    min: 1,
    max: 1,
    fn: (args) => {
      const v = enVarde(arg(args, 0))
      return arFel(v) && v.e === FEL.NA
    },
  },

  NA: { min: 0, max: 0, fn: () => fel(FEL.NA) },

  N: {
    min: 1,
    max: 1,
    fn: (args) => {
      const v = arg(args, 0)
      if (arFel(v)) return v
      if (typeof v === 'number') return v
      if (typeof v === 'boolean') return v ? 1 : 0
      return 0
    },
  },

  HYPERLINK: {
    min: 1,
    max: 2,
    fn: (args) => {
      const lank = text(args, 0, '')
      if (lank && typeof lank === 'object') return lank
      if (args[1] !== undefined && args[1] !== null) return tillText(args[1])
      return lank
    },
  },

  T: {
    min: 1,
    max: 1,
    fn: (args) => {
      const v = arg(args, 0)
      if (arFel(v)) return v
      return typeof v === 'string' ? v : ''
    },
  },
}
