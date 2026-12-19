import { FEL, arFel, fel, lika, tillLogisk } from '../varde.js'
import { arg } from './hjalp.js'

// IFS och SWITCH ligger som vanliga funktioner. Argumenten utvärderas ivrigt,
// precis som motorn gör för alla andra funktioner.

export const logik2 = {
  IFS: {
    min: 2,
    max: Infinity,
    fn: (args) => {
      if (args.length % 2 !== 0) return fel(FEL.VARDEFEL)
      for (let i = 0; i + 1 < args.length; i += 2) {
        const villkor = tillLogisk(args[i])
        if (arFel(villkor)) return villkor
        if (villkor) return args[i + 1]
      }
      return fel(FEL.NA)
    },
  },

  SWITCH: {
    min: 3,
    max: Infinity,
    fn: (args) => {
      const uttryck = arg(args, 0)
      if (arFel(uttryck)) return uttryck

      const rest = args.slice(1)
      const harStandard = rest.length % 2 === 1
      const par = harStandard ? rest.slice(0, -1) : rest

      for (let i = 0; i < par.length; i += 2) {
        if (lika(uttryck, par[i])) return par[i + 1]
      }
      return harStandard ? rest[rest.length - 1] : fel(FEL.NA)
    },
  },
}
