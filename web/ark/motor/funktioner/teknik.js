import { FEL, arFel, fel, tillTal, tillText } from '../varde.js'
import { arg } from './hjalp.js'

// Teknik- och matematikfunktioner som kompletterar matematik.js. Samma lugna
// felmodell: tal där tal väntas, #NUM! när ett värde ligger utanför domänen.

function talAv(varde) {
  return tillTal(varde)
}

function heltalAv(varde) {
  const tal = tillTal(varde)
  return arFel(tal) ? tal : Math.trunc(tal)
}

function andas(varden, max) {
  for (const varde of varden) {
    if (arFel(varde)) return varde
    if (varde < 0) return fel(FEL.TAL)
    if (varde > max) return fel(FEL.TAL)
  }
  return null
}

// Gemensam omvandling för DEC2BIN/DEC2HEX/DEC2OCT. Negativa tal skrivs som
// tvåkomplement i hela ordbredden, precis som Excel.
function decTillBas(args, { bitar, max, bas, tecken }) {
  const n = heltalAv(arg(args, 0))
  if (arFel(n)) return n
  if (n < -max - 1 || n > max) return fel(FEL.TAL)

  let text
  if (n < 0) {
    const osignerat = 2 ** bitar + n
    text = osignerat.toString(bas).toUpperCase()
  } else {
    text = n.toString(bas).toUpperCase()
  }

  const platser = args[1] === undefined || args[1] === null
    ? null
    : heltalAv(args[1])
  if (platser !== null && arFel(platser)) return platser
  // För negativa tal ignorerar Excel platser och använder hela ordbredden.
  if (n >= 0 && platser !== null) {
    if (platser < 1 || platser > tecken) return fel(FEL.TAL)
    if (platser < text.length) return fel(FEL.TAL)
    text = text.padStart(platser, '0')
  }
  return text
}

// Läser ett tal i given bas och tolkar den högsta biten som teckenbit när
// strängen har hela ordbredden.
function basTillDec(varde, { bas, bitar, tecken, max }) {
  const text = tillText(varde)
  if (arFel(text)) return text
  const rensad = String(text).trim().toUpperCase()
  if (rensad === '' || rensad.length > tecken) return fel(FEL.TAL)
  for (const tecken_ of rensad) {
    const siffra = parseInt(tecken_, 36)
    if (!Number.isFinite(siffra) || siffra >= bas) return fel(FEL.TAL)
  }
  const osignerat = parseInt(rensad, bas)
  if (!Number.isFinite(osignerat)) return fel(FEL.TAL)
  const teckenbit = rensad.length === tecken && osignerat >= 2 ** (bitar - 1)
  const vardeTal = teckenbit ? osignerat - 2 ** bitar : osignerat
  if (vardeTal < -max - 1 || vardeTal > max) return fel(FEL.TAL)
  return vardeTal
}

function bitVarde(varde) {
  const tal = heltalAv(varde)
  if (arFel(tal)) return tal
  if (tal < 0 || tal > 2 ** 48 - 1) return fel(FEL.TAL)
  return tal
}

function bitOperation(args, operation) {
  const a = bitVarde(arg(args, 0))
  const b = bitVarde(arg(args, 1))
  if (arFel(a)) return a
  if (arFel(b)) return b
  return Number(operation(BigInt(a), BigInt(b)))
}

function gcdTva(a, b) {
  let x = Math.abs(a)
  let y = Math.abs(b)
  while (y) {
    const rest = x % y
    x = y
    y = rest
  }
  return x
}

export const teknik = {
  TRUNC: {
    min: 1,
    max: 2,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      const d = args[1] === undefined || args[1] === null ? 0 : heltalAv(arg(args, 1))
      if (arFel(n)) return n
      if (arFel(d)) return d
      const faktor = 10 ** d
      const svar = Math.trunc(n * faktor) / faktor
      return Number.isFinite(svar) ? svar : fel(FEL.TAL)
    },
  },

  MROUND: {
    min: 2,
    max: 2,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      const steg = talAv(arg(args, 1))
      if (arFel(n)) return n
      if (arFel(steg)) return steg
      if (steg === 0) return 0
      if (n === 0) return 0
      if (n * steg < 0) return fel(FEL.TAL)
      const kvot = n / steg
      const avrundad = Math.sign(kvot) * Math.round(Math.abs(kvot) + 1e-12)
      const svar = avrundad * steg
      return Number.isFinite(svar) ? svar : fel(FEL.TAL)
    },
  },

  QUOTIENT: {
    min: 2,
    max: 2,
    fn: (args) => {
      const a = talAv(arg(args, 0))
      const b = talAv(arg(args, 1))
      if (arFel(a)) return a
      if (arFel(b)) return b
      if (b === 0) return fel(FEL.DIV0)
      return Math.trunc(a / b)
    },
  },

  GCD: {
    min: 1,
    max: 255,
    fn: (args) => {
      const varden = args.map(heltalAv)
      const felVarde = andas(varden, Number.MAX_SAFE_INTEGER)
      if (felVarde) return felVarde
      return varden.reduce((acc, varde) => gcdTva(acc, varde), 0)
    },
  },

  LCM: {
    min: 1,
    max: 255,
    fn: (args) => {
      const varden = args.map(heltalAv)
      const felVarde = andas(varden, Number.MAX_SAFE_INTEGER)
      if (felVarde) return felVarde
      if (varden.some((varde) => varde === 0)) return 0
      let svar = 1
      for (const varde of varden) {
        svar = Math.abs(svar * varde) / gcdTva(svar, varde)
        if (!Number.isFinite(svar)) return fel(FEL.TAL)
      }
      return svar
    },
  },

  RADIANS: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      return arFel(n) ? n : (n * Math.PI) / 180
    },
  },

  DEGREES: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      return arFel(n) ? n : (n * 180) / Math.PI
    },
  },

  SIN: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      return arFel(n) ? n : Math.sin(n)
    },
  },

  COS: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      return arFel(n) ? n : Math.cos(n)
    },
  },

  TAN: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      return arFel(n) ? n : Math.tan(n)
    },
  },

  ASIN: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      if (arFel(n)) return n
      return n < -1 || n > 1 ? fel(FEL.TAL) : Math.asin(n)
    },
  },

  ACOS: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      if (arFel(n)) return n
      return n < -1 || n > 1 ? fel(FEL.TAL) : Math.acos(n)
    },
  },

  ATAN: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      return arFel(n) ? n : Math.atan(n)
    },
  },

  ATAN2: {
    min: 2,
    max: 2,
    fn: (args) => {
      const x = talAv(arg(args, 0))
      const y = talAv(arg(args, 1))
      if (arFel(x)) return x
      if (arFel(y)) return y
      if (x === 0 && y === 0) return fel(FEL.DIV0)
      return Math.atan2(y, x)
    },
  },

  SINH: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      return arFel(n) ? n : Math.sinh(n)
    },
  },

  COSH: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      return arFel(n) ? n : Math.cosh(n)
    },
  },

  TANH: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = talAv(arg(args, 0))
      return arFel(n) ? n : Math.tanh(n)
    },
  },

  FACT: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = heltalAv(arg(args, 0))
      if (arFel(n)) return n
      if (n < 0 || n > 170) return fel(FEL.TAL)
      let svar = 1
      for (let i = 2; i <= n; i += 1) svar *= i
      return svar
    },
  },

  COMBIN: {
    min: 2,
    max: 2,
    fn: (args) => {
      const n = heltalAv(arg(args, 0))
      const k = heltalAv(arg(args, 1))
      if (arFel(n)) return n
      if (arFel(k)) return k
      if (n < 0 || k < 0 || k > n) return fel(FEL.TAL)
      const m = Math.min(k, n - k)
      let svar = 1
      for (let i = 1; i <= m; i += 1) {
        svar = (svar * (n - m + i)) / i
        if (!Number.isFinite(svar)) return fel(FEL.TAL)
      }
      return Math.round(svar)
    },
  },

  PERMUT: {
    min: 2,
    max: 2,
    fn: (args) => {
      const n = heltalAv(arg(args, 0))
      const k = heltalAv(arg(args, 1))
      if (arFel(n)) return n
      if (arFel(k)) return k
      if (n < 0 || k < 0 || k > n) return fel(FEL.TAL)
      let svar = 1
      for (let i = 0; i < k; i += 1) {
        svar *= n - i
        if (!Number.isFinite(svar)) return fel(FEL.TAL)
      }
      return svar
    },
  },

  RAND: { min: 0, max: 0, fn: () => Math.random() },

  RANDBETWEEN: {
    min: 2,
    max: 2,
    fn: (args) => {
      const nedre = heltalAv(arg(args, 0))
      const ovre = heltalAv(arg(args, 1))
      if (arFel(nedre)) return nedre
      if (arFel(ovre)) return ovre
      if (nedre > ovre) return fel(FEL.TAL)
      return nedre + Math.floor(Math.random() * (ovre - nedre + 1))
    },
  },

  DEC2BIN: {
    min: 1,
    max: 2,
    fn: (args) => decTillBas(args, { bitar: 10, max: 511, bas: 2, tecken: 10 }),
  },

  DEC2HEX: {
    min: 1,
    max: 2,
    fn: (args) => decTillBas(args, {
      bitar: 40,
      max: 2 ** 39 - 1,
      bas: 16,
      tecken: 10,
    }),
  },

  DEC2OCT: {
    min: 1,
    max: 2,
    fn: (args) => decTillBas(args, { bitar: 30, max: 2 ** 29 - 1, bas: 8, tecken: 10 }),
  },

  BIN2DEC: {
    min: 1,
    max: 1,
    fn: (args) => basTillDec(arg(args, 0), { bas: 2, bitar: 10, tecken: 10, max: 511 }),
  },

  HEX2DEC: {
    min: 1,
    max: 1,
    fn: (args) => basTillDec(arg(args, 0), {
      bas: 16,
      bitar: 40,
      tecken: 10,
      max: 2 ** 39 - 1,
    }),
  },

  OCT2DEC: {
    min: 1,
    max: 1,
    fn: (args) => basTillDec(arg(args, 0), { bas: 8, bitar: 30, tecken: 10, max: 2 ** 29 - 1 }),
  },

  BITAND: {
    min: 2,
    max: 2,
    fn: (args) => bitOperation(args, (a, b) => a & b),
  },

  BITOR: {
    min: 2,
    max: 2,
    fn: (args) => bitOperation(args, (a, b) => a | b),
  },

  BITXOR: {
    min: 2,
    max: 2,
    fn: (args) => bitOperation(args, (a, b) => a ^ b),
  },

  BASE: {
    min: 2,
    max: 3,
    fn: (args) => {
      const n = heltalAv(arg(args, 0))
      const radix = heltalAv(arg(args, 1))
      if (arFel(n)) return n
      if (arFel(radix)) return radix
      if (n < 0 || n >= 2 ** 53) return fel(FEL.TAL)
      if (radix < 2 || radix > 36) return fel(FEL.TAL)

      let text = n.toString(radix).toUpperCase()
      if (args[2] !== undefined && args[2] !== null) {
        const minLangd = heltalAv(args[2])
        if (arFel(minLangd)) return minLangd
        if (minLangd < 0 || minLangd > 255) return fel(FEL.TAL)
        if (text.length < minLangd) text = text.padStart(minLangd, '0')
      }
      return text
    },
  },

  DECIMAL: {
    min: 2,
    max: 2,
    fn: (args) => {
      const text = tillText(arg(args, 0))
      const radix = heltalAv(arg(args, 1))
      if (arFel(text)) return text
      if (arFel(radix)) return radix
      if (radix < 2 || radix > 36) return fel(FEL.TAL)
      const rensad = String(text).trim().toUpperCase()
      if (rensad === '') return fel(FEL.TAL)

      let svar = 0n
      const bas = BigInt(radix)
      for (const tecken of rensad) {
        const siffra = parseInt(tecken, 36)
        if (!Number.isFinite(siffra) || siffra >= radix) return fel(FEL.TAL)
        svar = svar * bas + BigInt(siffra)
      }
      if (svar > BigInt(Number.MAX_SAFE_INTEGER)) return fel(FEL.TAL)
      return Number(svar)
    },
  },
}
