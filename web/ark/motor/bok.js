import {
  FEL,
  arFel,
  fel,
  matris,
  platta,
  tillLogisk,
  tillTal,
  tillText,
} from './varde.js'
import { parsa, serialisera, samlaReferenser } from './parser.js'
import { hamtaFunktion } from './funktioner/index.js'
import { normaliseraOmrade, referensText, tolkaReferens } from './referens.js'

const MAX_OMRADE = 200_000
const PARSADE = new Map()
const PARSADE_MAX = 20_000

function parsaFormelText(text) {
  if (PARSADE.has(text)) return PARSADE.get(text)
  let resultat
  try {
    resultat = parsa(text.replace(/^=/, ''), { sprak: 'en' })
  } catch (felv) {
    resultat = { typ: 'fel', varde: FEL.NAMN, fel: felv.message }
  }
  if (PARSADE.size >= PARSADE_MAX) PARSADE.clear()
  PARSADE.set(text, resultat)
  return resultat
}

function nyckel(namn, ref) {
  return `${namn}\u0000${ref}`
}

// Cellnyckeln är alltid utan dollar: $H$34 och H34 pekar på samma ruta.
function cellReferens(nod) {
  return `${referensKolumn(nod.kol)}${nod.rad}`
}

function referensKolumn(kol) {
  let text = ''
  let kvar = kol
  while (kvar > 0) {
    const rest = (kvar - 1) % 26
    text = String.fromCharCode(65 + rest) + text
    kvar = Math.floor((kvar - 1) / 26)
  }
  return text
}

// Skapar en beräkningsbar bok. Motorn vet inget om DOM eller HTTP; den får
// bladens celler och lämnar tillbaka beräknade värden.
export function skapaBok(blad, { datum1904 = false, klocka = new Date(), namngivna = {} } = {}) {
  const bladKarta = new Map()

  for (const ettBlad of blad) {
    const celler = Object.create(null)
    for (const [ref, cell] of Object.entries(ettBlad.celler ?? {})) {
      celler[ref.toUpperCase()] = { ...cell }
    }
    bladKarta.set(ettBlad.namn, {
      namn: ettBlad.namn,
      celler,
      rader: ettBlad.rader ?? 1000,
      kolumner: ettBlad.kolumner ?? 26,
    })
  }

  const cache = new Map()
  const iArbete = new Set()
  const stack = []
  const cirklar = new Set()
  const okandaFunktioner = new Set()
  const ctx = { datum1904, nu: klocka }

  function bladAv(namn) {
    return bladKarta.get(namn) ?? null
  }

  function cellAv(namn, ref) {
    const ark = bladAv(namn)
    return ark ? ark.celler[ref.toUpperCase()] ?? null : null
  }

  function vardeAvCell(namn, ref, cell) {
    if (!cell) return null
    if (typeof cell.f !== 'string' || cell.f === '') {
      return cell.v === undefined ? null : cell.v
    }

    const nyckelCell = nyckel(namn, ref)
    if (cache.has(nyckelCell)) return cache.get(nyckelCell)

    if (iArbete.has(nyckelCell)) {
      const start = stack.indexOf(nyckelCell)
      for (let i = Math.max(0, start); i < stack.length; i += 1) {
        cirklar.add(stack[i])
      }
      cirklar.add(nyckelCell)
      return fel(FEL.REF)
    }

    iArbete.add(nyckelCell)
    stack.push(nyckelCell)
    let varde
    try {
      varde = utvardera(parsaFormelText(cell.f), namn, ref)
    } finally {
      stack.pop()
      iArbete.delete(nyckelCell)
    }
    cache.set(nyckelCell, varde)
    return varde
  }

  function varde(namn, a1) {
    const ref = String(a1).toUpperCase()
    return vardeAvCell(namn, ref, cellAv(namn, ref))
  }

  function omradeVarden(nod, blad) {
    const bladNamn = nod.blad ?? blad
    const ark = bladAv(bladNamn)
    if (!ark) return fel(FEL.REF)

    const startKolumn = nod.start.typ === 'kolumn' ? nod.start.kol : nod.start.kol
    const slutKolumn = nod.slut.typ === 'kolumn' ? nod.slut.kol : nod.slut.kol
    const startRad = nod.start.typ === 'kolumn' ? 1 : nod.start.rad
    const slutRad = nod.slut.typ === 'kolumn' ? ark.rader : nod.slut.rad

    const fran = Math.min(startKolumn, slutKolumn)
    const till = Math.max(startKolumn, slutKolumn)
    const franRad = Math.min(startRad, slutRad)
    const tillRad = Math.max(startRad, slutRad)

    const antal = (till - fran + 1) * (tillRad - franRad + 1)
    if (antal > MAX_OMRADE) return fel(FEL.TAL)

    const varden = []
    for (let rad = franRad; rad <= tillRad; rad += 1) {
      const radVarden = []
      for (let kol = fran; kol <= till; kol += 1) {
        const ref = referensText({ kol, rad, absKol: false, absRad: false })
        radVarden.push(vardeAvCell(bladNamn, ref, ark.celler[ref]))
      }
      varden.push(radVarden)
    }
    return matris(varden)
  }

  function utvardera(nod, blad, cell = null) {
    switch (nod.typ) {
      case 'tal':
      case 'text':
      case 'logisk':
        return nod.varde
      case 'fel':
        return fel(nod.varde)
      case 'tom':
        return null
      case 'ref': {
        const bladNamn = nod.blad ?? blad
        if (!bladAv(bladNamn)) return fel(FEL.REF)
        const ref = cellReferens(nod)
        return vardeAvCell(bladNamn, ref, cellAv(bladNamn, ref))
      }
      case 'kolumn': {
        // Ett namn som råkar se ut som en kolumn (t.ex. "Tal") vinner över
        // kolumntolkningen när det finns i namnregistret.
        if (nod.namn && Object.hasOwn(namngivna, nod.namn)) {
          return utvardera(parsaFormelText(namngivna[nod.namn]), blad, cell)
        }
        return omradeVarden({ ...nod, start: nod, slut: nod }, blad)
      }
      case 'omrade':
        return omradeVarden(nod, blad)
      case 'namn': {
        const text = namngivna[nod.namn]
        if (!text) return fel(FEL.NAMN)
        return utvardera(parsaFormelText(text), blad, cell)
      }
      case 'procent': {
        const v = tillTal(utvardera(nod.operand, blad, cell))
        return arFel(v) ? v : v / 100
      }
      case 'un': {
        const v = tillTal(utvardera(nod.operand, blad, cell))
        return arFel(v) ? v : -v
      }
      case 'op':
        return utvarderaOperator(nod, blad, cell)
      case 'funktion':
        return utvarderaFunktion(nod, blad, cell)
      default:
        return fel(FEL.VARDEFEL)
    }
  }

  function utvarderaOperator(nod, blad, cell) {
    if (nod.op === '=' || nod.op === '<>' || nod.op === '<' || nod.op === '<=' ||
        nod.op === '>' || nod.op === '>=') {
      const a = utvardera(nod.vanster, blad, cell)
      const b = utvardera(nod.hoger, blad, cell)
      if (arFel(a)) return a
      if (arFel(b)) return b
      if (Array.isArray(a?.varden) || Array.isArray(b?.varden)) return fel(FEL.VARDEFEL)
      return jamforVarden(nod.op, a, b)
    }

    const a = utvardera(nod.vanster, blad, cell)
    const b = utvardera(nod.hoger, blad, cell)
    if (arFel(a)) return a
    if (arFel(b)) return b
    if (Array.isArray(a?.varden) || Array.isArray(b?.varden)) return fel(FEL.VARDEFEL)

    if (nod.op === '&') {
      const ta = tillText(a)
      const tb = tillText(b)
      if (arFel(ta)) return ta
      if (arFel(tb)) return tb
      return ta + tb
    }

    const ta = tillTal(a)
    const tb = tillTal(b)
    if (arFel(ta)) return ta
    if (arFel(tb)) return tb
    switch (nod.op) {
      case '+': return ta + tb
      case '-': return ta - tb
      case '*': return ta * tb
      case '/': return tb === 0 ? fel(FEL.DIV0) : ta / tb
      case '^': {
        const svar = ta ** tb
        return Number.isFinite(svar) ? svar : fel(FEL.TAL)
      }
      default: return fel(FEL.VARDEFEL)
    }
  }

  function utvarderaFunktion(nod, blad, cell) {
    if (nod.namn === 'IF') {
      if (nod.argument.length < 2) return fel(FEL.VARDEFEL)
      const villkor = tillLogisk(utvardera(nod.argument[0], blad, cell))
      if (arFel(villkor)) return villkor
      const vald = villkor ? nod.argument[1] : nod.argument[2]
      return vald === undefined ? (villkor ? true : false) : utvardera(vald, blad, cell)
    }

    if (nod.namn === 'IFERROR' || nod.namn === 'IFNA') {
      if (nod.argument.length < 2) return fel(FEL.VARDEFEL)
      const varde = utvardera(nod.argument[0], blad, cell)
      const skaFanga = arFel(varde) && (nod.namn === 'IFERROR' || varde.e === FEL.NA)
      if (!skaFanga) return varde
      return nod.argument[1] === undefined ? null : utvardera(nod.argument[1], blad, cell)
    }

    const special = utvarderaReferensfunktion(nod, blad, cell)
    if (special !== undefined) return special

    const post = hamtaFunktion(nod.namn)
    if (!post) {
      okandaFunktioner.add(nod.namn)
      return fel(FEL.NAMN)
    }
    if (nod.argument.length < post.min || nod.argument.length > post.max) {
      return fel(FEL.VARDEFEL)
    }

    const varden = nod.argument.map((arg) => utvardera(arg, blad, cell))
    return post.fn(varden, { ...ctx, bok: api, blad, cell })
  }

  // Funktioner som behöver referensen, inte bara värdet. De kan därför inte
  // leva i det vanliga funktionsregistret.
  function utvarderaReferensfunktion(nod, blad, cell) {
    const namn = nod.namn

    if (namn === 'ROW' || namn === 'COLUMN') {
      const start = startReferens(nod.argument[0])
      if (!start) {
        if (nod.argument.length) return fel(FEL.VARDEFEL)
        if (!cell) return fel(FEL.VARDEFEL)
        const egen = tolkaReferens(cell)
        return egen ? (namn === 'ROW' ? egen.rad : egen.kol) : fel(FEL.REF)
      }
      return namn === 'ROW' ? start.rad : start.kol
    }

    if (namn === 'ROWS' || namn === 'COLUMNS') {
      const omrade = nod.argument[0]
      if (!omrade) return fel(FEL.VARDEFEL)
      if (omrade.typ === 'omrade') {
        const start = omrade.start
        const slut = omrade.slut
        if (start.typ === 'kolumn' && slut.typ === 'kolumn') {
          const kolumner = Math.abs(slut.kol - start.kol) + 1
          return namn === 'ROWS' ? 1_048_576 : kolumner
        }
        const rader = Math.abs(slut.rad - start.rad) + 1
        const kolumner = Math.abs(slut.kol - start.kol) + 1
        return namn === 'ROWS' ? rader : kolumner
      }
      if (omrade.typ === 'kolumn') return namn === 'ROWS' ? 1_048_576 : 1
      if (omrade.typ === 'ref') return 1
      return fel(FEL.VARDEFEL)
    }

    if (namn === 'INDIRECT') {
      const text = tillText(utvardera(nod.argument[0], blad, cell))
      if (arFel(text)) return text
      let ast
      try {
        ast = parsaFormelText(text)
      } catch {
        return fel(FEL.REF)
      }
      if (!['ref', 'omrade', 'kolumn', 'namn'].includes(ast.typ)) return fel(FEL.REF)
      return utvardera(ast, blad, cell)
    }

    if (namn === 'OFFSET') {
      const bas = startReferens(nod.argument[0])
      if (!bas) return fel(FEL.VARDEFEL)
      const dRad = tillTal(utvardera(nod.argument[1] ?? { typ: 'tal', varde: 0 }, blad, cell))
      const dKol = tillTal(utvardera(nod.argument[2] ?? { typ: 'tal', varde: 0 }, blad, cell))
      if (arFel(dRad)) return dRad
      if (arFel(dKol)) return dKol

      const basOmrade = nod.argument[0].typ === 'omrade' ? nod.argument[0] : null
      const höjd = nod.argument[3]
        ? tillTal(utvardera(nod.argument[3], blad, cell))
        : basOmrade
          ? Math.abs(basOmrade.slut.rad - basOmrade.start.rad) + 1
          : 1
      const bredd = nod.argument[4]
        ? tillTal(utvardera(nod.argument[4], blad, cell))
        : basOmrade
          ? Math.abs(basOmrade.slut.kol - basOmrade.start.kol) + 1
          : 1
      if (arFel(höjd)) return höjd
      if (arFel(bredd)) return bredd
      if (höjd < 1 || bredd < 1) return fel(FEL.REF)

      const startRad = bas.rad + Math.trunc(dRad)
      const startKol = bas.kol + Math.trunc(dKol)
      const slutRad = startRad + Math.trunc(höjd) - 1
      const slutKol = startKol + Math.trunc(bredd) - 1
      if (startRad < 1 || startKol < 1 || slutRad < 1 || slutKol < 1) return fel(FEL.REF)

      const omradeAst = {
        typ: 'omrade',
        blad: bas.blad ?? blad,
        start: { typ: 'ref', blad: bas.blad ?? blad, rad: startRad, kol: startKol, absKol: false, absRad: false },
        slut: { typ: 'ref', blad: bas.blad ?? blad, rad: slutRad, kol: slutKol, absKol: false, absRad: false },
      }
      const resultat = utvardera(omradeAst, blad, cell)
      if (resultat && Array.isArray(resultat.varden) && resultat.rader === 1 && resultat.kolumner === 1) {
        return resultat.varden[0][0]
      }
      return resultat
    }

    return undefined
  }

  function startReferens(nod) {
    if (!nod) return null
    if (nod.typ === 'ref') return nod
    if (nod.typ === 'omrade' && nod.start.typ === 'ref') return nod.start
    return null
  }

  function precedenter(namn, a1) {
    const ark = bladAv(namn)
    const cell = ark?.celler[String(a1).toUpperCase()]
    if (!cell || typeof cell.f !== 'string') return []

    const ast = parsaFormelText(cell.f)
    const traffar = samlaReferenser(ast)
    const ut = []
    const sedd = new Set()

    const laggTill = (namnRef, ref) => {
      if (!bladAv(namnRef)) return
      const nyckelRef = `${namnRef}!${ref}`
      if (sedd.has(nyckelRef)) return
      sedd.add(nyckelRef)
      ut.push({ namn: namnRef, a1: ref })
    }

    for (const nod of traffar) {
      if (nod.typ === 'ref') {
        laggTill(nod.blad ?? namn, cellReferens(nod))
      } else if (nod.typ === 'omrade') {
        const bladNamn = nod.blad ?? namn
        const målArk = bladAv(bladNamn)
        if (!målArk) continue

        const franRad = nod.start.typ === 'kolumn' ? 1 : nod.start.rad
        const tillRad = nod.slut.typ === 'kolumn' ? målArk.rader : nod.slut.rad
        const franKol = Math.min(nod.start.kol, nod.slut.kol)
        const tillKol = Math.max(nod.start.kol, nod.slut.kol)

        let antal = 0
        for (const [ref, malCell] of Object.entries(målArk.celler)) {
          if (typeof malCell.f !== 'string') continue
          const mal = /^([A-Z]{1,3})([0-9]+)$/.exec(ref)
          if (!mal) continue
          const kol = kolTal(mal[1])
          const rad = Number(mal[2])
          if (rad < Math.min(franRad, tillRad) || rad > Math.max(franRad, tillRad)) continue
          if (kol < franKol || kol > tillKol) continue
          antal += 1
          if (antal > MAX_OMRADE) break
          laggTill(bladNamn, ref)
        }
      } else if (nod.typ === 'namn') {
        const text = namngivna[nod.namn]
        if (text) {
          for (const nästa of samlaReferenser(parsaFormelText(text))) {
            if (nästa.typ === 'ref') laggTill(nästa.blad ?? namn, cellReferens(nästa))
          }
        }
      }
    }
    return ut
  }

  function omrakna() {
    cache.clear()
    cirklar.clear()
    okandaFunktioner.clear()

    const andrade = []
    for (const [namn, ark] of bladKarta) {
      for (const [ref, cell] of Object.entries(ark.celler)) {
        if (typeof cell.f !== 'string' || cell.f === '') continue
        const gammalt = cell.v === undefined ? null : cell.v
        const nytt = vardeAvCell(namn, ref, cell)
        cell.v = nytt
        if (!sammaVarde(gammalt, nytt)) {
          andrade.push({ namn, a1: ref, v: nytt })
        }
      }
    }

    const cyklar = [...cirklar].map((nyckelCell) => {
      const [namn, ref] = nyckelCell.split('\u0000')
      return { namn, a1: ref }
    })

    return {
      andrade,
      cirklar: cyklar,
      okandaFunktioner: [...okandaFunktioner].sort(),
    }
  }

  const api = {
    satt(namn, a1, cell) {
      const ark = bladAv(namn)
      if (!ark) return
      ark.celler[String(a1).toUpperCase()] = { ...cell }
      cache.clear()
    },
    taBort(namn, a1) {
      const ark = bladAv(namn)
      if (!ark) return
      delete ark.celler[String(a1).toUpperCase()]
      cache.clear()
    },
    varde,
    omrakna,
    precedenter,
    blad: (namn) => bladAv(namn),
    klocka: () => klocka,
    sattKlocka(nu) {
      ctx.nu = nu
      cache.clear()
    },
  }

  return api
}

function jamforVarden(op, a, b) {
  const ordning = jamforVärde(a, b)
  if (arFel(ordning)) return ordning
  switch (op) {
    case '=': return ordning === 0
    case '<>': return ordning !== 0
    case '<': return ordning < 0
    case '<=': return ordning <= 0
    case '>': return ordning > 0
    default: return ordning >= 0
  }
}

// Liten lokal jämförelse för att undvika cirkelimport med varde.js.
function jamforVärde(a, b) {
  if (arFel(a)) return a
  if (arFel(b)) return b
  const tomt = (v) => v === null || v === undefined || v === ''
  if (tomt(a) && typeof b === 'number') a = 0
  if (tomt(b) && typeof a === 'number') b = 0
  if (tomt(a) && typeof b === 'string') a = ''
  if (tomt(b) && typeof a === 'string') b = ''
  const rang = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2)
  if (rang(a) !== rang(b)) return rang(a) < rang(b) ? -1 : 1
  if (typeof a === 'string' && typeof b === 'string') {
    return a.localeCompare(b, 'sv', { sensitivity: 'base' })
  }
  if (a === b) return 0
  return a < b ? -1 : 1
}

function sammaVarde(a, b) {
  if (arFel(a) || arFel(b)) {
    return arFel(a) && arFel(b) && a.e === b.e
  }
  return a === b
}

function kolTal(kol) {
  let tal = 0
  for (const tecken of kol) tal = tal * 26 + (tecken.charCodeAt(0) - 64)
  return tal
}

// Används av omräkningen för att platta ett värde på samma sätt som
// funktionerna gör. Exporteras för testbarhet.
export function plattaVarde(varde) {
  return platta([varde])
}
