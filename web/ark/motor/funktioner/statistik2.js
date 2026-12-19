import {
  FEL,
  arFel,
  fel,
  lika,
  platta,
  tillLogisk,
  tillTal,
} from '../varde.js'
import { arg, heltal, matrisAv } from './hjalp.js'
import { tolkaKriterium } from './statistik.js'

// Fördelnings- och regressionsfunktioner samt de villkorade *IFS-funktionerna.

function talListaAv(args) {
  const ut = []
  for (const post of platta(args)) {
    if (arFel(post.varde)) return post.varde
    if (typeof post.varde === 'number') ut.push(post.varde)
  }
  return ut
}

function vektor(varde) {
  const m = matrisAv(varde)
  const ut = []
  for (const rad of m.varden) {
    for (const varde_ of rad) ut.push(varde_)
  }
  return ut
}

function numeriskVektor(varde) {
  return vektor(varde).filter((v) => typeof v === 'number')
}

function parAv(ysVarde, xsVarde) {
  const ys = vektor(ysVarde)
  const xs = vektor(xsVarde)
  if (ys.length !== xs.length) return fel(FEL.NA)
  if (!ys.length) return fel(FEL.DIV0)

  const par = []
  for (let i = 0; i < ys.length; i += 1) {
    if (arFel(ys[i])) return ys[i]
    if (arFel(xs[i])) return xs[i]
    if (typeof ys[i] === 'number' && typeof xs[i] === 'number') {
      par.push([ys[i], xs[i]])
    }
  }
  return par
}

function medel(varden) {
  return varden.reduce((summa, varde) => summa + varde, 0) / varden.length
}

function varians(varden, stickprov) {
  const m = medel(varden)
  const summa = varden.reduce((acc, varde) => acc + (varde - m) ** 2, 0)
  return summa / (varden.length - (stickprov ? 1 : 0))
}

function kovarians(par, stickprov) {
  const xs = par.map((p) => p[0])
  const ys = par.map((p) => p[1])
  const mx = medel(xs)
  const my = medel(ys)
  const summa = par.reduce((acc, p) => acc + (p[0] - mx) * (p[1] - my), 0)
  return summa / (par.length - (stickprov ? 1 : 0))
}

// Linjär regression på redan parade tal. Returnerar lutning och skärning.
function regressionslinje(par) {
  const xs = par.map((p) => p[1])
  const ys = par.map((p) => p[0])
  const mx = medel(xs)
  const my = medel(ys)
  let taljare = 0
  let namnare = 0
  for (let i = 0; i < par.length; i += 1) {
    taljare += (xs[i] - mx) * (ys[i] - my)
    namnare += (xs[i] - mx) ** 2
  }
  if (namnare === 0) return fel(FEL.DIV0)
  const lutning = taljare / namnare
  return { lutning, skarning: my - lutning * mx }
}

function sorterade(varde) {
  const varden = numeriskVektor(varde)
  return varden.sort((a, b) => a - b)
}

function percentilInkl(varden, k) {
  const n = varden.length
  if (!n || k < 0 || k > 1) return fel(FEL.TAL)
  if (n === 1) return varden[0]
  const position = (n - 1) * k
  const nedre = Math.floor(position)
  const ovre = Math.ceil(position)
  const del = position - nedre
  return varden[nedre] + (varden[ovre] - varden[nedre]) * del
}

function percentilExkl(varden, k) {
  const n = varden.length
  if (!n || k <= 0 || k >= 1) return fel(FEL.TAL)
  const rank = (n + 1) * k
  if (rank < 1 || rank > n) return fel(FEL.TAL)
  const nedre = Math.floor(rank)
  const ovre = Math.ceil(rank)
  const del = rank - nedre
  return varden[nedre - 1] + (varden[ovre - 1] - varden[nedre - 1]) * del
}

// Abramowitz–Stegels approximation; noggrannhet väl under vad kalkylbladet
// visar i normala celler.
function erf(x) {
  const tecken = x < 0 ? -1 : 1
  const a = Math.abs(x)
  const t = 1 / (1 + 0.3275911 * a)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t
    - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a))
  return tecken * y
}

function normFordelning(x, my, sigma, kumulativ) {
  if (sigma <= 0) return fel(FEL.TAL)
  const z = (x - my) / sigma
  if (!kumulativ) {
    return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI))
  }
  return 0.5 * (1 + erf(z / Math.SQRT2))
}

// Invers standardnormalfördelning (Acklams rationella approximation).
function normInv(p) {
  if (p <= 0 || p >= 1) return fel(FEL.TAL)
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.383577518672690e2, -3.066479806614716e1, 2.506628277459239]
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1]
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783]
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996,
    3.754408661907416]
  const lag = 0.02425
  const hog = 1 - lag

  let x
  if (p < lag) {
    const q = Math.sqrt(-2 * Math.log(p))
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  } else if (p <= hog) {
    const q = p - 0.5
    const r = q * q
    x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
      / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p))
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  }
  return x
}

// Villkorade funktioner: alla områden måste ha samma form, annars #VALUE!.
function likaForm(omraden) {
  const forsta = omraden[0]
  return omraden.every((m) => m.rader === forsta.rader && m.kolumner === forsta.kolumner)
}

function villkor(args, start) {
  if ((args.length - start) % 2 !== 0) return fel(FEL.VARDEFEL)
  const omraden = []
  for (let i = start; i + 1 < args.length; i += 2) {
    omraden.push({
      matris: matrisAv(args[i]),
      matchar: tolkaKriterium(args[i + 1]),
    })
  }
  if (!omraden.length) return fel(FEL.VARDEFEL)
  return omraden
}

function summaVillkor(args) {
  const summaOmrade = matrisAv(arg(args, 0))
  const omraden = villkor(args, 1)
  if (arFel(omraden)) return omraden
  if (!likaForm([summaOmrade, ...omraden.map((o) => o.matris)])) {
    return fel(FEL.VARDEFEL)
  }

  let summa = 0
  for (let rad = 0; rad < summaOmrade.rader; rad += 1) {
    for (let kol = 0; kol < summaOmrade.kolumner; kol += 1) {
      if (!omraden.every((o) => o.matchar(o.matris.varden[rad][kol]))) continue
      const varde = summaOmrade.varden[rad][kol]
      if (arFel(varde)) return varde
      if (typeof varde === 'number') summa += varde
    }
  }
  return summa
}

export const statistik2 = {
  'STDEV.S': {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = talListaAv(args)
      if (arFel(varden)) return varden
      if (varden.length < 2) return fel(FEL.DIV0)
      return Math.sqrt(varians(varden, true))
    },
  },

  'STDEV.P': {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = talListaAv(args)
      if (arFel(varden)) return varden
      if (!varden.length) return fel(FEL.DIV0)
      return Math.sqrt(varians(varden, false))
    },
  },

  'VAR.S': {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = talListaAv(args)
      if (arFel(varden)) return varden
      if (varden.length < 2) return fel(FEL.DIV0)
      return varians(varden, true)
    },
  },

  'VAR.P': {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = talListaAv(args)
      if (arFel(varden)) return varden
      if (!varden.length) return fel(FEL.DIV0)
      return varians(varden, false)
    },
  },

  LARGE: {
    min: 2,
    max: 2,
    fn: (args) => {
      const varden = sorterade(arg(args, 0))
      const k = heltal(arg(args, 1), 0)
      if (arFel(k)) return k
      if (k < 1 || k > varden.length) return fel(FEL.TAL)
      return varden[varden.length - k]
    },
  },

  SMALL: {
    min: 2,
    max: 2,
    fn: (args) => {
      const varden = sorterade(arg(args, 0))
      const k = heltal(arg(args, 1), 0)
      if (arFel(k)) return k
      if (k < 1 || k > varden.length) return fel(FEL.TAL)
      return varden[k - 1]
    },
  },

  'RANK.EQ': {
    min: 2,
    max: 3,
    fn: (args) => {
      const sokt = tillTal(arg(args, 0))
      if (arFel(sokt)) return sokt
      const varden = numeriskVektor(arg(args, 1))
      const stigande = arg(args, 2) !== undefined && tillLogisk(arg(args, 2)) === true
      if (!varden.some((v) => lika(v, sokt))) return fel(FEL.NA)
      const antal = stigande
        ? varden.filter((v) => v < sokt).length
        : varden.filter((v) => v > sokt).length
      return antal + 1
    },
  },

  'RANK.AVG': {
    min: 2,
    max: 3,
    fn: (args) => {
      const sokt = tillTal(arg(args, 0))
      if (arFel(sokt)) return sokt
      const varden = numeriskVektor(arg(args, 1))
      const stigande = arg(args, 2) !== undefined && tillLogisk(arg(args, 2)) === true
      const likaVarden = varden.filter((v) => lika(v, sokt))
      if (!likaVarden.length) return fel(FEL.NA)
      const fore = stigande
        ? varden.filter((v) => v < sokt).length
        : varden.filter((v) => v > sokt).length
      return fore + (likaVarden.length + 1) / 2
    },
  },

  'PERCENTILE.INC': {
    min: 2,
    max: 2,
    fn: (args) => {
      const varden = sorterade(arg(args, 0))
      const k = tillTal(arg(args, 1))
      if (arFel(k)) return k
      return percentilInkl(varden, k)
    },
  },

  'PERCENTILE.EXC': {
    min: 2,
    max: 2,
    fn: (args) => {
      const varden = sorterade(arg(args, 0))
      const k = tillTal(arg(args, 1))
      if (arFel(k)) return k
      return percentilExkl(varden, k)
    },
  },

  'QUARTILE.INC': {
    min: 2,
    max: 2,
    fn: (args) => {
      const varden = sorterade(arg(args, 0))
      const kvartil = heltal(arg(args, 1), 0)
      if (arFel(kvartil)) return kvartil
      if (kvartil < 0 || kvartil > 4) return fel(FEL.TAL)
      return percentilInkl(varden, kvartil / 4)
    },
  },

  'QUARTILE.EXC': {
    min: 2,
    max: 2,
    fn: (args) => {
      const varden = sorterade(arg(args, 0))
      const kvartil = heltal(arg(args, 1), 0)
      if (arFel(kvartil)) return kvartil
      if (kvartil < 1 || kvartil > 3) return fel(FEL.TAL)
      return percentilExkl(varden, kvartil / 4)
    },
  },

  'MODE.SNGL': {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = talListaAv(args)
      if (arFel(varden)) return varden
      const antal = new Map()
      let basta = 0
      for (const varde of varden) {
        const n = (antal.get(varde) ?? 0) + 1
        antal.set(varde, n)
        if (n > basta) basta = n
      }
      if (basta < 2) return fel(FEL.NA)
      for (const varde of varden) {
        if (antal.get(varde) === basta) return varde
      }
      return fel(FEL.NA)
    },
  },

  GEOMEAN: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = talListaAv(args)
      if (arFel(varden)) return varden
      if (!varden.length || varden.some((v) => v <= 0)) return fel(FEL.TAL)
      const summa = varden.reduce((acc, v) => acc + Math.log(v), 0)
      return Math.exp(summa / varden.length)
    },
  },

  HARMEAN: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      const varden = talListaAv(args)
      if (arFel(varden)) return varden
      if (!varden.length || varden.some((v) => v <= 0)) return fel(FEL.TAL)
      return varden.length / varden.reduce((acc, v) => acc + 1 / v, 0)
    },
  },

  CORREL: {
    min: 2,
    max: 2,
    fn: (args) => {
      const par = parAv(arg(args, 0), arg(args, 1))
      if (arFel(par)) return par
      if (par.length < 2) return fel(FEL.DIV0)
      const xs = par.map((p) => p[1])
      const ys = par.map((p) => p[0])
      const vx = varians(xs, true)
      const vy = varians(ys, true)
      if (vx === 0 || vy === 0) return fel(FEL.DIV0)
      return kovarians(par, true) / Math.sqrt(vx * vy)
    },
  },

  'COVARIANCE.P': {
    min: 2,
    max: 2,
    fn: (args) => {
      const par = parAv(arg(args, 0), arg(args, 1))
      if (arFel(par)) return par
      if (par.length < 1) return fel(FEL.DIV0)
      return kovarians(par, false)
    },
  },

  'COVARIANCE.S': {
    min: 2,
    max: 2,
    fn: (args) => {
      const par = parAv(arg(args, 0), arg(args, 1))
      if (arFel(par)) return par
      if (par.length < 2) return fel(FEL.DIV0)
      return kovarians(par, true)
    },
  },

  SLOPE: {
    min: 2,
    max: 2,
    fn: (args) => {
      const par = parAv(arg(args, 0), arg(args, 1))
      if (arFel(par)) return par
      const linje = regressionslinje(par)
      return arFel(linje) ? linje : linje.lutning
    },
  },

  INTERCEPT: {
    min: 2,
    max: 2,
    fn: (args) => {
      const par = parAv(arg(args, 0), arg(args, 1))
      if (arFel(par)) return par
      const linje = regressionslinje(par)
      return arFel(linje) ? linje : linje.skarning
    },
  },

  'FORECAST.LINEAR': {
    min: 3,
    max: 3,
    fn: (args) => {
      const x = tillTal(arg(args, 0))
      if (arFel(x)) return x
      const par = parAv(arg(args, 1), arg(args, 2))
      if (arFel(par)) return par
      const linje = regressionslinje(par)
      if (arFel(linje)) return linje
      return linje.skarning + linje.lutning * x
    },
  },

  'NORM.DIST': {
    min: 4,
    max: 4,
    fn: (args) => {
      const x = tillTal(arg(args, 0))
      const my = tillTal(arg(args, 1))
      const sigma = tillTal(arg(args, 2))
      const kumulativ = tillLogisk(arg(args, 3))
      if (arFel(x)) return x
      if (arFel(my)) return my
      if (arFel(sigma)) return sigma
      if (arFel(kumulativ)) return kumulativ
      return normFordelning(x, my, sigma, kumulativ)
    },
  },

  'NORM.INV': {
    min: 3,
    max: 3,
    fn: (args) => {
      const p = tillTal(arg(args, 0))
      const my = tillTal(arg(args, 1))
      const sigma = tillTal(arg(args, 2))
      if (arFel(p)) return p
      if (arFel(my)) return my
      if (arFel(sigma)) return sigma
      if (sigma <= 0) return fel(FEL.TAL)
      const z = normInv(p)
      return arFel(z) ? z : my + sigma * z
    },
  },

  'NORM.S.DIST': {
    min: 2,
    max: 2,
    fn: (args) => {
      const z = tillTal(arg(args, 0))
      const kumulativ = tillLogisk(arg(args, 1))
      if (arFel(z)) return z
      if (arFel(kumulativ)) return kumulativ
      return normFordelning(z, 0, 1, kumulativ)
    },
  },

  'NORM.S.INV': {
    min: 1,
    max: 1,
    fn: (args) => {
      const p = tillTal(arg(args, 0))
      if (arFel(p)) return p
      return normInv(p)
    },
  },

  SUMIFS: {
    min: 3,
    max: Infinity,
    fn: (args) => summaVillkor(args),
  },

  COUNTIFS: {
    min: 2,
    max: Infinity,
    fn: (args) => {
      const omraden = villkor(args, 0)
      if (arFel(omraden)) return omraden
      if (!likaForm(omraden.map((o) => o.matris))) return fel(FEL.VARDEFEL)
      let antal = 0
      const forsta = omraden[0].matris
      for (let rad = 0; rad < forsta.rader; rad += 1) {
        for (let kol = 0; kol < forsta.kolumner; kol += 1) {
          if (omraden.every((o) => o.matchar(o.matris.varden[rad][kol]))) antal += 1
        }
      }
      return antal
    },
  },

  AVERAGEIFS: {
    min: 3,
    max: Infinity,
    fn: (args) => {
      const medelOmrade = matrisAv(arg(args, 0))
      const omraden = villkor(args, 1)
      if (arFel(omraden)) return omraden
      if (!likaForm([medelOmrade, ...omraden.map((o) => o.matris)])) {
        return fel(FEL.VARDEFEL)
      }
      let summa = 0
      let antal = 0
      for (let rad = 0; rad < medelOmrade.rader; rad += 1) {
        for (let kol = 0; kol < medelOmrade.kolumner; kol += 1) {
          if (!omraden.every((o) => o.matchar(o.matris.varden[rad][kol]))) continue
          const varde = medelOmrade.varden[rad][kol]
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

  MINIFS: {
    min: 3,
    max: Infinity,
    fn: (args) => minMaxVillkor(args, 'min'),
  },

  MAXIFS: {
    min: 3,
    max: Infinity,
    fn: (args) => minMaxVillkor(args, 'max'),
  },
}

function minMaxVillkor(args, riktning) {
  const vardeOmrade = matrisAv(arg(args, 0))
  const omraden = villkor(args, 1)
  if (arFel(omraden)) return omraden
  if (!likaForm([vardeOmrade, ...omraden.map((o) => o.matris)])) {
    return fel(FEL.VARDEFEL)
  }
  let svar = null
  for (let rad = 0; rad < vardeOmrade.rader; rad += 1) {
    for (let kol = 0; kol < vardeOmrade.kolumner; kol += 1) {
      if (!omraden.every((o) => o.matchar(o.matris.varden[rad][kol]))) continue
      const varde = vardeOmrade.varden[rad][kol]
      if (arFel(varde)) return varde
      if (typeof varde !== 'number') continue
      if (svar === null) svar = varde
      else if (riktning === 'min') svar = Math.min(svar, varde)
      else svar = Math.max(svar, varde)
    }
  }
  return svar === null ? 0 : svar
}
