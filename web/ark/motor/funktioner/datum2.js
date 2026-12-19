import {
  FEL,
  arFel,
  datumTillSerietal,
  fel,
  platta,
  serietalTillDatum,
  tillTal,
  tillText,
} from '../varde.js'
import { arg, heltal } from './hjalp.js'

const DAG = 86_400_000

function serietal(varde) {
  const tal = tillTal(varde)
  return arFel(tal) ? tal : Math.floor(tal)
}

function datumAv(serie, ctx) {
  return serietalTillDatum(serie, ctx.datum1904)
}

function arHelg(datum) {
  const dag = datum.getUTCDay()
  return dag === 0 || dag === 6
}

function dagarIManad(ar, manad) {
  return new Date(Date.UTC(ar, manad, 0)).getUTCDate()
}

function dagarIAr(ar) {
  return (Date.UTC(ar + 1, 0, 1) - Date.UTC(ar, 0, 1)) / DAG
}

function dagensNummer(datum) {
  return (Date.UTC(datum.getUTCFullYear(), datum.getUTCMonth(), datum.getUTCDate())
    - Date.UTC(datum.getUTCFullYear(), 0, 1)) / DAG + 1
}

function helgdagarAv(varde) {
  if (varde === undefined || varde === null) return new Set()
  const ut = new Set()
  for (const post of platta([varde])) {
    if (arFel(post.varde)) return post.varde
    if (typeof post.varde === 'number') ut.add(Math.floor(post.varde))
  }
  return ut
}

function arbetsdag(datum, helgdagar) {
  if (arHelg(datum)) return false
  const serie = datumTillSerietal(datum)
  return !helgdagar.has(serie)
}

function days360(startSerie, slutSerie, europeisk, ctx) {
  let d1 = datumAv(startSerie, ctx)
  let d2 = datumAv(slutSerie, ctx)
  let dag1 = d1.getUTCDate()
  let dag2 = d2.getUTCDate()

  if (europeisk) {
    if (dag1 === 31) dag1 = 30
    if (dag2 === 31) dag2 = 30
  } else {
    const startSistaFebruari = d1.getUTCMonth() === 1
      && d1.getUTCDate() === dagarIManad(d1.getUTCFullYear(), 2)
    const slutSistaFebruari = d2.getUTCMonth() === 1
      && d2.getUTCDate() === dagarIManad(d2.getUTCFullYear(), 2)

    // Amerikansk metod: den 31:a och sista februari blir den 30:e.
    if (dag1 === 31 || startSistaFebruari) dag1 = 30
    if (dag2 === 31) {
      if (dag1 >= 30) dag2 = 30
      else {
        // Sista dagen i månaden blir första dagen i nästa månad.
        d2 = new Date(Date.UTC(d2.getUTCFullYear(), d2.getUTCMonth() + 1, 1))
        dag2 = 1
      }
    }
    if (startSistaFebruari && slutSistaFebruari) dag2 = 30
  }

  return (d2.getUTCFullYear() - d1.getUTCFullYear()) * 360
    + (d2.getUTCMonth() - d1.getUTCMonth()) * 30
    + (dag2 - dag1)
}

// ISO-vecka med måndag som veckostart och vecka 1 som veckan med årets
// första torsdag.
function isoVecka(datum) {
  const d = new Date(Date.UTC(datum.getUTCFullYear(), datum.getUTCMonth(), datum.getUTCDate()))
  const veckodag = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - veckodag + 3)
  const isoAr = d.getUTCFullYear()
  const forstaTorsdag = new Date(Date.UTC(isoAr, 0, 4))
  const torsdagsDag = (forstaTorsdag.getUTCDay() + 6) % 7
  forstaTorsdag.setUTCDate(forstaTorsdag.getUTCDate() - torsdagsDag + 3)
  return 1 + Math.round((d - forstaTorsdag) / (7 * DAG))
}

function arsdelFaktisk(startSerie, slutSerie, ctx) {
  const d1 = datumAv(startSerie, ctx)
  const d2 = datumAv(slutSerie, ctx)
  if (startSerie === slutSerie) return 0

  if (startSerie > slutSerie) return -arsdelFaktisk(slutSerie, startSerie, ctx)

  const ar1 = d1.getUTCFullYear()
  const ar2 = d2.getUTCFullYear()
  if (ar1 === ar2) {
    return (slutSerie - startSerie) / dagarIAr(ar1)
  }

  let svar = (dagarIAr(ar1) - dagensNummer(d1) + 1) / dagarIAr(ar1)
  for (let ar = ar1 + 1; ar < ar2; ar += 1) svar += 1
  svar += (dagensNummer(d2) - 1) / dagarIAr(ar2)
  return svar
}

export const datum2 = {
  NETWORKDAYS: {
    min: 2,
    max: 3,
    fn: (args, ctx) => {
      const start = serietal(arg(args, 0))
      const slut = serietal(arg(args, 1))
      const helgdagar = helgdagarAv(arg(args, 2))
      if (arFel(start)) return start
      if (arFel(slut)) return slut
      if (arFel(helgdagar)) return helgdagar

      const riktning = slut >= start ? 1 : -1
      const fran = Math.min(start, slut)
      const till = Math.max(start, slut)
      let antal = 0
      for (let serie = fran; serie <= till; serie += 1) {
        if (!arbetsdag(datumAv(serie, ctx), helgdagar)) continue
        antal += 1
      }
      return riktning * antal
    },
  },

  WORKDAY: {
    min: 2,
    max: 3,
    fn: (args, ctx) => {
      const start = serietal(arg(args, 0))
      const dagar = heltal(arg(args, 1), 0)
      const helgdagar = helgdagarAv(arg(args, 2))
      if (arFel(start)) return start
      if (arFel(dagar)) return dagar
      if (arFel(helgdagar)) return helgdagar
      if (dagar === 0) return start

      const steg = dagar > 0 ? 1 : -1
      let kvar = Math.abs(dagar)
      let serie = start
      // Ett skyddsräcke så en orimlig indata inte låser motorn.
      let varv = 0
      while (kvar > 0 && varv < 1_000_000) {
        serie += steg
        varv += 1
        if (arbetsdag(datumAv(serie, ctx), helgdagar)) kvar -= 1
      }
      return serie
    },
  },

  WEEKNUM: {
    min: 1,
    max: 2,
    fn: (args, ctx) => {
      const serie = serietal(arg(args, 0))
      const typ = heltal(arg(args, 1), 1)
      if (arFel(serie)) return serie
      if (arFel(typ)) return typ

      const datum = datumAv(serie, ctx)
      if (typ === 21) return isoVecka(datum)

      const veckoStart = {
        1: 0, 2: 1, 11: 1, 12: 2, 13: 3, 14: 4, 15: 5, 16: 6, 17: 0,
      }[typ]
      if (veckoStart === undefined) return fel(FEL.TAL)

      const forstaJanuari = new Date(Date.UTC(datum.getUTCFullYear(), 0, 1))
      const forskjutning = (forstaJanuari.getUTCDay() - veckoStart + 7) % 7
      return Math.floor((dagensNummer(datum) - 1 + forskjutning) / 7) + 1
    },
  },

  ISOWEEKNUM: {
    min: 1,
    max: 1,
    fn: (args, ctx) => {
      const serie = serietal(arg(args, 0))
      if (arFel(serie)) return serie
      return isoVecka(datumAv(serie, ctx))
    },
  },

  DAYS: {
    min: 2,
    max: 2,
    fn: (args) => {
      const slut = serietal(arg(args, 0))
      const start = serietal(arg(args, 1))
      if (arFel(slut)) return slut
      if (arFel(start)) return start
      return slut - start
    },
  },

  DAYS360: {
    min: 2,
    max: 3,
    fn: (args, ctx) => {
      const start = serietal(arg(args, 0))
      const slut = serietal(arg(args, 1))
      if (arFel(start)) return start
      if (arFel(slut)) return slut

      let europeisk = false
      if (args[2] !== undefined && args[2] !== null) {
        const metod = tillTal(args[2])
        if (arFel(metod)) return metod
        europeisk = metod !== 0
      }
      return days360(start, slut, europeisk, ctx)
    },
  },

  YEARFRAC: {
    min: 2,
    max: 3,
    fn: (args, ctx) => {
      const start = serietal(arg(args, 0))
      const slut = serietal(arg(args, 1))
      const bas = heltal(arg(args, 2), 0)
      if (arFel(start)) return start
      if (arFel(slut)) return slut
      if (arFel(bas)) return bas
      if (bas < 0 || bas > 4) return fel(FEL.TAL)

      if (bas === 0) return days360(start, slut, false, ctx) / 360
      if (bas === 4) return days360(start, slut, true, ctx) / 360
      if (bas === 2) return (slut - start) / 360
      if (bas === 3) return (slut - start) / 365
      return arsdelFaktisk(start, slut, ctx)
    },
  },

  TIMEVALUE: {
    min: 1,
    max: 1,
    fn: (args) => {
      const varde = arg(args, 0)
      if (typeof varde === 'number') return ((varde % 1) + 1) % 1
      const text = tillText(varde)
      if (arFel(text)) return text

      const traff = /^.*?(\d{1,2}):(\d{2})(?::(\d{2}(?:[.,]\d+)?))?$/.exec(text.trim())
      if (!traff) return fel(FEL.VARDEFEL)
      const timmar = Number(traff[1])
      const minuter = Number(traff[2])
      const sekunder = traff[3] === undefined ? 0 : Number(traff[3].replace(',', '.'))
      if (timmar > 23 || minuter > 59 || sekunder >= 60) return fel(FEL.VARDEFEL)
      return (timmar * 3600 + minuter * 60 + sekunder) / 86_400
    },
  },
}
