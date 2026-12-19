import { FEL, arFel, datumTillSerietal, fel, serietalTillDatum, tillTal } from '../varde.js'
import { arg, heltal } from './hjalp.js'

function serietal(varde) {
  const tal = tillTal(varde)
  return arFel(tal) ? tal : Math.floor(tal)
}

function datumAv(serie, datum1904) {
  return serietalTillDatum(serie, datum1904)
}

// TODAY/NOW ska följa användarens lokala tid, inte UTC. Datumet byggs som
// midnatt UTC av de lokala delarna så att serietalet blir tidszonsoberoende.
function lokaltDatum(nu) {
  return new Date(Date.UTC(nu.getFullYear(), nu.getMonth(), nu.getDate()))
}

export const datum = {
  TODAY: {
    min: 0,
    max: 0,
    lat: 'klocka',
    fn: (_args, ctx) => datumTillSerietal(lokaltDatum(ctx.nu), ctx.datum1904),
  },

  NOW: {
    min: 0,
    max: 0,
    lat: 'klocka',
    fn: (_args, ctx) => {
      const dag = datumTillSerietal(lokaltDatum(ctx.nu), ctx.datum1904)
      const sekunder =
        ctx.nu.getHours() * 3600 + ctx.nu.getMinutes() * 60 + ctx.nu.getSeconds()
      return dag + sekunder / 86_400
    },
  },

  DATE: {
    min: 3,
    max: 3,
    fn: (args, ctx) => {
      let ar = heltal(arg(args, 0), 1900)
      const manad = heltal(arg(args, 1), 1)
      const dag = heltal(arg(args, 2), 1)
      if (arFel(ar)) return ar
      if (arFel(manad)) return manad
      if (arFel(dag)) return dag
      if (ar >= 0 && ar < 1900) ar += 1900
      const d = new Date(Date.UTC(ar, manad - 1, dag))
      return datumTillSerietal(d, ctx.datum1904)
    },
  },

  YEAR: {
    min: 1,
    max: 1,
    fn: (args, ctx) => {
      const serie = serietal(arg(args, 0))
      return arFel(serie) ? serie : datumAv(serie, ctx.datum1904).getUTCFullYear()
    },
  },

  MONTH: {
    min: 1,
    max: 1,
    fn: (args, ctx) => {
      const serie = serietal(arg(args, 0))
      return arFel(serie) ? serie : datumAv(serie, ctx.datum1904).getUTCMonth() + 1
    },
  },

  DAY: {
    min: 1,
    max: 1,
    fn: (args, ctx) => {
      const serie = serietal(arg(args, 0))
      return arFel(serie) ? serie : datumAv(serie, ctx.datum1904).getUTCDate()
    },
  },

  WEEKDAY: {
    min: 1,
    max: 2,
    fn: (args, ctx) => {
      const serie = serietal(arg(args, 0))
      const typ = heltal(arg(args, 1), 1)
      if (arFel(serie)) return serie
      if (arFel(typ)) return typ
      const dag = datumAv(serie, ctx.datum1904).getUTCDay()
      if (typ === 2) return ((dag + 6) % 7) + 1
      if (typ === 3) return (dag + 6) % 7
      return dag + 1
    },
  },

  EDATE: {
    min: 2,
    max: 2,
    fn: (args, ctx) => {
      const serie = serietal(arg(args, 0))
      const manader = heltal(arg(args, 1), 0)
      if (arFel(serie)) return serie
      if (arFel(manader)) return manader
      const d = datumAv(serie, ctx.datum1904)
      const ar = d.getUTCFullYear()
      const manad = d.getUTCMonth() + manader
      const dag = d.getUTCDate()
      const slut = new Date(Date.UTC(ar, manad, dag))
      if (slut.getUTCDate() !== dag) slut.setUTCDate(0)
      return datumTillSerietal(slut, ctx.datum1904)
    },
  },

  EOMONTH: {
    min: 2,
    max: 2,
    fn: (args, ctx) => {
      const serie = serietal(arg(args, 0))
      const manader = heltal(arg(args, 1), 0)
      if (arFel(serie)) return serie
      if (arFel(manader)) return manader
      const d = datumAv(serie, ctx.datum1904)
      const slut = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + manader + 1, 0))
      return datumTillSerietal(slut, ctx.datum1904)
    },
  },

  TIME: {
    min: 3,
    max: 3,
    fn: (args) => {
      const timmar = heltal(arg(args, 0), 0)
      const minuter = heltal(arg(args, 1), 0)
      const sekunder = heltal(arg(args, 2), 0)
      for (const tal of [timmar, minuter, sekunder]) {
        if (arFel(tal)) return tal
      }
      const del = (timmar * 3600 + minuter * 60 + sekunder) / 86_400
      return ((del % 1) + 1) % 1
    },
  },

  HOUR: {
    min: 1,
    max: 1,
    fn: (args) => {
      const serie = tillTal(arg(args, 0))
      if (arFel(serie)) return serie
      return Math.floor((((serie % 1) + 1) % 1) * 24)
    },
  },

  MINUTE: {
    min: 1,
    max: 1,
    fn: (args) => {
      const serie = tillTal(arg(args, 0))
      if (arFel(serie)) return serie
      return Math.floor(((((serie % 1) + 1) % 1) * 24 % 1) * 60)
    },
  },

  SECOND: {
    min: 1,
    max: 1,
    fn: (args) => {
      const serie = tillTal(arg(args, 0))
      if (arFel(serie)) return serie
      const minuter = (((serie % 1) + 1) % 1) * 24 * 60
      return Math.round((minuter % 1) * 60)
    },
  },

  DATEVALUE: {
    min: 1,
    max: 1,
    fn: (args, ctx) => {
      const text = String(arg(args, 0) ?? '')
      const traff = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
      if (!traff) return fel(FEL.VARDEFEL)
      const d = new Date(Date.UTC(Number(traff[1]), Number(traff[2]) - 1, Number(traff[3])))
      return datumTillSerietal(d, ctx.datum1904)
    },
  },
}
