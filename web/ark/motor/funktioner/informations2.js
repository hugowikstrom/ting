import { FEL, arFel, fel, tillTal } from '../varde.js'
import { arg } from './hjalp.js'

const FELKOD = {
  [FEL.TOM]: 1,
  [FEL.DIV0]: 2,
  [FEL.VARDEFEL]: 3,
  [FEL.REF]: 4,
  [FEL.NAMN]: 5,
  [FEL.TAL]: 6,
  [FEL.NA]: 7,
}

function talAv(varde) {
  const tal = tillTal(varde)
  return arFel(tal) ? tal : Math.trunc(tal)
}

export const information2 = {
  ISEVEN: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      return arFel(n) ? n : n % 2 === 0
    },
  },

  ISODD: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      return arFel(n) ? n : Math.abs(n % 2) === 1
    },
  },

  ISFORMULA: {
    min: 1,
    max: 1,
    // Motorn skickar redan utvärderade värden, så vi kan inte se om cellen
    // innehöll en formel. Excel självt ger #N/A när uppgiften saknas.
    fn: () => fel(FEL.NA),
  },

  'ERROR.TYPE': {
    min: 1,
    max: 1,
    fn: (args) => {
      const varde = arg(args, 0)
      if (!arFel(varde)) return fel(FEL.NA)
      return FELKOD[varde.e] ?? fel(FEL.NA)
    },
  },
}
