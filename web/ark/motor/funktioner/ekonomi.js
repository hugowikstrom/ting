import { FEL, arFel, fel, platta, tillTal } from '../varde.js'
import { arg, heltal, talLista } from './hjalp.js'

// Ekonomiska funktioner med Excels teckenkonvention: utbetalningar blir
// negativa, inbetalningar positiva. Typ 0 betyder betalning i slutet av
// perioden, typ 1 i början.

function sakert(varde) {
  return Number.isFinite(varde) ? varde : fel(FEL.TAL)
}

function typAv(varde) {
  const typ = heltal(varde, 0)
  if (arFel(typ)) return typ
  return typ === 0 ? 0 : 1
}

function fvFormel(rate, nper, pmt, pv, typ) {
  if (rate === 0) return -(pv + pmt * nper)
  const faktor = (1 + rate) ** nper
  return -(pv * faktor + pmt * (1 + rate * typ) * (faktor - 1) / rate)
}

function pvFormel(rate, nper, pmt, fv, typ) {
  if (rate === 0) return -(fv + pmt * nper)
  const faktor = (1 + rate) ** nper
  if (faktor === 0) return fel(FEL.DIV0)
  return -(fv + pmt * (1 + rate * typ) * (faktor - 1) / rate) / faktor
}

function pmtFormel(rate, nper, pv, fv, typ) {
  if (nper === 0) return fel(FEL.DIV0)
  if (rate === 0) return -(pv + fv) / nper
  const faktor = (1 + rate) ** nper
  const namnare = (1 + rate * typ) * (faktor - 1)
  if (namnare === 0) return fel(FEL.DIV0)
  return (-(pv * faktor + fv) * rate) / namnare
}

function ipmtFormel(rate, per, nper, pv, fv, typ) {
  if (per < 1 || per > nper) return fel(FEL.TAL)
  const betalning = pmtFormel(rate, nper, pv, fv, typ)
  if (arFel(betalning)) return betalning
  if (rate === 0) return 0

  let saldo = pv
  let ranta = 0
  for (let period = 1; period <= per; period += 1) {
    if (typ === 1 && period === 1) {
      // Första betalningen sker direkt; ingen ränta har hunnit löpa.
      saldo += betalning
      ranta = 0
    } else {
      ranta = saldo * rate
      saldo += ranta + betalning
    }
  }
  return -ranta
}

// Rotjakt i ränteplanet. Vi transformerar r = e^t - 1 så att hela det
// giltiga området (-1, oändligheten) genomsöks innan bisektion.
function hittaRanta(funktion) {
  const nedre = -20
  const ovre = Math.log(1e7)
  const steg = 4000
  let foregaendeVarde = funktion(Math.exp(nedre) - 1)
  let foregaendeR = Math.exp(nedre) - 1

  for (let i = 1; i <= steg; i += 1) {
    const t = nedre + ((ovre - nedre) * i) / steg
    const r = Math.exp(t) - 1
    const varde = funktion(r)
    if (Number.isFinite(varde) && varde === 0) return r
    if (Number.isFinite(foregaendeVarde) && Number.isFinite(varde)
      && Math.sign(foregaendeVarde) !== Math.sign(varde)) {
      let lo = foregaendeR
      let hi = r
      let flo = foregaendeVarde
      for (let varv = 0; varv < 200; varv += 1) {
        const mid = (lo + hi) / 2
        const fmid = funktion(mid)
        if (!Number.isFinite(fmid)) return null
        if (fmid === 0) return mid
        if (Math.sign(fmid) === Math.sign(flo)) {
          lo = mid
          flo = fmid
        } else {
          hi = mid
        }
      }
      return (lo + hi) / 2
    }
    foregaendeVarde = varde
    foregaendeR = r
  }
  return null
}

export const ekonomi = {
  FV: {
    min: 3,
    max: 5,
    fn: (args) => {
      const rate = tillTal(arg(args, 0))
      const nper = tillTal(arg(args, 1))
      const pmt = tillTal(arg(args, 2))
      const pv = tillTal(arg(args, 3) ?? 0)
      const typ = typAv(arg(args, 4))
      for (const varde of [rate, nper, pmt, pv, typ]) {
        if (arFel(varde)) return varde
      }
      return sakert(fvFormel(rate, nper, pmt, pv, typ))
    },
  },

  PV: {
    min: 3,
    max: 5,
    fn: (args) => {
      const rate = tillTal(arg(args, 0))
      const nper = tillTal(arg(args, 1))
      const pmt = tillTal(arg(args, 2))
      const fv = tillTal(arg(args, 3) ?? 0)
      const typ = typAv(arg(args, 4))
      for (const varde of [rate, nper, pmt, fv, typ]) {
        if (arFel(varde)) return varde
      }
      return sakert(pvFormel(rate, nper, pmt, fv, typ))
    },
  },

  PMT: {
    min: 3,
    max: 5,
    fn: (args) => {
      const rate = tillTal(arg(args, 0))
      const nper = tillTal(arg(args, 1))
      const pv = tillTal(arg(args, 2))
      const fv = tillTal(arg(args, 3) ?? 0)
      const typ = typAv(arg(args, 4))
      for (const varde of [rate, nper, pv, fv, typ]) {
        if (arFel(varde)) return varde
      }
      return sakert(pmtFormel(rate, nper, pv, fv, typ))
    },
  },

  IPMT: {
    min: 4,
    max: 6,
    fn: (args) => {
      const rate = tillTal(arg(args, 0))
      const per = tillTal(arg(args, 1))
      const nper = tillTal(arg(args, 2))
      const pv = tillTal(arg(args, 3))
      const fv = tillTal(arg(args, 4) ?? 0)
      const typ = typAv(arg(args, 5))
      for (const varde of [rate, per, nper, pv, fv, typ]) {
        if (arFel(varde)) return varde
      }
      return sakert(ipmtFormel(rate, per, nper, pv, fv, typ))
    },
  },

  PPMT: {
    min: 4,
    max: 6,
    fn: (args) => {
      const rate = tillTal(arg(args, 0))
      const per = tillTal(arg(args, 1))
      const nper = tillTal(arg(args, 2))
      const pv = tillTal(arg(args, 3))
      const fv = tillTal(arg(args, 4) ?? 0)
      const typ = typAv(arg(args, 5))
      for (const varde of [rate, per, nper, pv, fv, typ]) {
        if (arFel(varde)) return varde
      }
      const ranta = ipmtFormel(rate, per, nper, pv, fv, typ)
      if (arFel(ranta)) return ranta
      const betalning = pmtFormel(rate, nper, pv, fv, typ)
      if (arFel(betalning)) return betalning
      return sakert(betalning - ranta)
    },
  },

  NPER: {
    min: 3,
    max: 5,
    fn: (args) => {
      const rate = tillTal(arg(args, 0))
      const pmt = tillTal(arg(args, 1))
      const pv = tillTal(arg(args, 2))
      const fv = tillTal(arg(args, 3) ?? 0)
      const typ = typAv(arg(args, 4))
      for (const varde of [rate, pmt, pv, fv, typ]) {
        if (arFel(varde)) return varde
      }
      if (rate === 0) {
        if (pmt === 0) return fel(FEL.DIV0)
        return sakert(-(pv + fv) / pmt)
      }
      if (rate <= -1) return fel(FEL.TAL)
      const a = pmt * (1 + rate * typ) - fv * rate
      const b = pv * rate + pmt * (1 + rate * typ)
      if (b === 0) return fel(FEL.DIV0)
      const kvot = a / b
      if (kvot <= 0) return fel(FEL.TAL)
      return sakert(Math.log(kvot) / Math.log(1 + rate))
    },
  },

  RATE: {
    min: 3,
    max: 6,
    fn: (args) => {
      const nper = tillTal(arg(args, 0))
      const pmt = tillTal(arg(args, 1))
      const pv = tillTal(arg(args, 2))
      const fv = tillTal(arg(args, 3) ?? 0)
      const typ = typAv(arg(args, 4))
      const gissning = tillTal(arg(args, 5) ?? 0.1)
      for (const varde of [nper, pmt, pv, fv, typ, gissning]) {
        if (arFel(varde)) return varde
      }
      if (nper <= 0) return fel(FEL.TAL)

      const funktion = (rate) => {
        const faktor = (1 + rate) ** nper
        if (rate === 0) return fv + pv + pmt * nper
        return fv + pv * faktor + pmt * (1 + rate * typ) * (faktor - 1) / rate
      }

      // Newton från gissningen ger ofta snabb konvergens; bisektionen är
      // skyddsnätet när derivatan är dålig.
      let rate = gissning
      for (let varv = 0; varv < 100; varv += 1) {
        if (rate <= -1) break
        const f = funktion(rate)
        if (!Number.isFinite(f)) break
        if (Math.abs(f) < 1e-10) return rate
        const h = 1e-6
        const derivata = (funktion(rate + h) - funktion(rate - h)) / (2 * h)
        if (!Number.isFinite(derivata) || derivata === 0) break
        const nasta = rate - f / derivata
        if (!Number.isFinite(nasta) || nasta <= -1) break
        if (Math.abs(nasta - rate) < 1e-12) return nasta
        rate = nasta
      }

      const rot = hittaRanta(funktion)
      return rot === null ? fel(FEL.TAL) : rot
    },
  },

  NPV: {
    min: 2,
    max: Infinity,
    fn: (args) => {
      const rate = tillTal(arg(args, 0))
      if (arFel(rate)) return rate
      if (rate === -1) return fel(FEL.DIV0)
      const varden = talLista(args.slice(1))
      if (arFel(varden)) return varden
      let summa = 0
      for (let i = 0; i < varden.length; i += 1) {
        summa += varden[i] / (1 + rate) ** (i + 1)
      }
      return sakert(summa)
    },
  },

  IRR: {
    min: 1,
    max: 2,
    fn: (args) => {
      const varden = []
      for (const post of platta([arg(args, 0)])) {
        if (arFel(post.varde)) return post.varde
        if (typeof post.varde === 'number') varden.push(post.varde)
      }
      const gissning = tillTal(arg(args, 1) ?? 0.1)
      if (arFel(gissning)) return gissning
      if (varden.length < 2) return fel(FEL.TAL)
      if (!varden.some((v) => v > 0) || !varden.some((v) => v < 0)) {
        return fel(FEL.TAL)
      }

      const funktion = (rate) => {
        let summa = 0
        for (let i = 0; i < varden.length; i += 1) {
          summa += varden[i] / (1 + rate) ** i
        }
        return summa
      }

      const rot = hittaRanta(funktion)
      return rot === null ? fel(FEL.TAL) : rot
    },
  },

  SLN: {
    min: 3,
    max: 3,
    fn: (args) => {
      const kostnad = tillTal(arg(args, 0))
      const restvarde = tillTal(arg(args, 1))
      const livslangd = tillTal(arg(args, 2))
      for (const varde of [kostnad, restvarde, livslangd]) {
        if (arFel(varde)) return varde
      }
      if (livslangd === 0) return fel(FEL.DIV0)
      return sakert((kostnad - restvarde) / livslangd)
    },
  },

  SYD: {
    min: 4,
    max: 4,
    fn: (args) => {
      const kostnad = tillTal(arg(args, 0))
      const restvarde = tillTal(arg(args, 1))
      const livslangd = tillTal(arg(args, 2))
      const period = tillTal(arg(args, 3))
      for (const varde of [kostnad, restvarde, livslangd, period]) {
        if (arFel(varde)) return varde
      }
      if (livslangd <= 0 || period < 1 || period > livslangd) return fel(FEL.TAL)
      return sakert(
        ((kostnad - restvarde) * (livslangd - period + 1) * 2)
          / (livslangd * (livslangd + 1)),
      )
    },
  },

  DDB: {
    min: 4,
    max: 5,
    fn: (args) => {
      const kostnad = tillTal(arg(args, 0))
      const restvarde = tillTal(arg(args, 1))
      const livslangd = tillTal(arg(args, 2))
      const period = heltal(arg(args, 3), 0)
      const faktor = tillTal(arg(args, 4) ?? 2)
      for (const varde of [kostnad, restvarde, livslangd, period, faktor]) {
        if (arFel(varde)) return varde
      }
      if (kostnad < 0 || restvarde < 0 || livslangd <= 0 || period < 1 || faktor <= 0) {
        return fel(FEL.TAL)
      }

      let ackumulerat = 0
      let avskrivning = 0
      for (let varv = 1; varv <= period; varv += 1) {
        avskrivning = Math.min(
          (kostnad - ackumulerat) * faktor / livslangd,
          kostnad - restvarde - ackumulerat,
        )
        if (avskrivning < 0) avskrivning = 0
        if (varv === period) return sakert(avskrivning)
        ackumulerat += avskrivning
      }
      return 0
    },
  },
}
