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

// Långa beroendekedjor (löpande saldon, blad som pekar på blad) får inte
// växa på anropsstacken. Vid gränsen avbryts beräkningen och börjar om från
// den djupa cellen; se beraknaSakert.
const MAX_DJUP = 150

class ForDjupt extends Error {
  constructor(namn, ref) {
    super('Beroendekedjan är för djup för ett enda anrop')
    this.namn = namn
    this.ref = ref
  }
}

function parsaFormelText(text) {
  if (PARSADE.has(text)) return PARSADE.get(text)
  let resultat
  try {
    resultat = parsa(text.replace(/^=/, ''), { sprak: 'en' })
  } catch (felv) {
    // Ett stackfel säger inget om formeln och får inte fastna i cachen.
    if (felv instanceof RangeError) throw felv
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
  const namnregister = new Map(Object.entries(namngivna).map(([namn, text]) => [namn.toUpperCase(), text]))
  function namntext(namn) {
    return Object.hasOwn(namngivna, namn) ? namngivna[namn] : namnregister.get(namn.toUpperCase())
  }

  for (const ettBlad of blad) {
    const celler = Object.create(null)
    // Undvik en tillfällig array med ett par per cell i stora blad.
    const källa = ettBlad.celler ?? {}
    for (const ref of Object.keys(källa)) {
      celler[ref.toUpperCase()] = { ...källa[ref] }
    }
    bladKarta.set(ettBlad.namn, {
      namn: ettBlad.namn,
      celler,
      rader: ettBlad.rader ?? 1000,
      kolumner: ettBlad.kolumner ?? 26,
      doldaRader: new Set(ettBlad.doldaRader ?? []),
      filtreradeRader: new Set(Object.values(ettBlad.autofilter ?? {}).flat()),
    })
  }

  const cache = new Map()
  const iArbete = new Set()
  const stack = []
  const cirklar = new Set()
  const okandaFunktioner = new Map()
  const flyktiga = new Set()
  const beroende = new Map()
  const kallor = new Map()
  const storaOmraden = new Map()
  const vantandeCeller = new Set()
  let alla = true

  // Följ de verkliga läsningarna (även tomma celler, IF, INDIRECT och OFFSET).
  // Omvända länkar ger följdcellerna, framåtlänkar låter oss ta bort gamla
  // beroenden när formeln byts eller nästa körning tar en annan gren.
  function laggTill(karta, nyckel, varde) {
    if (!karta.has(nyckel)) karta.set(nyckel, new Set())
    karta.get(nyckel).add(varde)
  }

  function lasning(namn, ref) {
    const mal = stack.at(-1)
    if (!mal) return
    const kalla = nyckel(namn, ref)
    laggTill(beroende, kalla, mal)
    laggTill(kallor, mal, kalla)
  }

  // Ett helt kolumnområde behöver inte hundratusentals enskilda länkar.
  function stortOmrade(namn, franRad, tillRad, franKol, tillKol) {
    if ((tillRad - franRad + 1) * (tillKol - franKol + 1) <= 256) return false
    const mal = stack.at(-1)
    if (mal) laggTill(storaOmraden, mal, { namn, franRad, tillRad, franKol, tillKol })
    return true
  }

  function ogiltigforklara(start) {
    // Mängden växer medan vi går igenom den, även för mycket långa kedjor.
    const ko = new Set(start)
    for (const id of ko) {
      vantandeCeller.add(id)
      cache.delete(id)
      flyktiga.delete(id)
      okandaFunktioner.delete(id)
      for (const mal of beroende.get(id) ?? []) ko.add(mal)
      for (const kalla of kallor.get(id) ?? []) {
        const lista = beroende.get(kalla)
        lista.delete(id)
        if (!lista.size) beroende.delete(kalla)
      }
      kallor.delete(id)
      storaOmraden.delete(id)
      if (!storaOmraden.size) continue
      const [namn, ref] = id.split('\u0000')
      const p = tolkaReferens(ref)
      if (!p) continue
      for (const [mal, omraden] of storaOmraden) {
        for (const o of omraden) {
          if (o.namn === namn && p.rad >= o.franRad && p.rad <= o.tillRad &&
              p.kol >= o.franKol && p.kol <= o.tillKol) ko.add(mal)
        }
      }
    }
  }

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

    if (stack.length >= MAX_DJUP) throw new ForDjupt(namn, ref)

    iArbete.add(nyckelCell)
    stack.push(nyckelCell)
    let varde
    try {
      varde = utvardera(parsaFormelText(cell.f), namn, ref)
    } finally {
      stack.pop()
      iArbete.delete(nyckelCell)
    }
    // En cell rymmer ett värde. Ett helt område som resultat är ett fel,
    // inte ett objekt som ska sparas och visas.
    varde = enskilt(varde, ref)
    cache.set(nyckelCell, varde)
    return varde
  }

  // Räknar en cell utan att stacken växer med kedjans längd: när gränsen
  // nås räknas den djupa cellen först, från en tom stack, och sedan görs
  // försöket om. Varje omgång lägger minst MAX_DJUP färdiga celler i cachen.
  function beraknaSakert(namn, ref, cell) {
    const vantar = []
    const vantande = new Set()
    for (;;) {
      const mal = vantar.at(-1) ?? { namn, ref, cell }
      try {
        const varde = vardeAvCell(mal.namn, mal.ref, mal.cell)
        if (!vantar.length) return varde
        vantande.delete(nyckel(mal.namn, mal.ref))
        vantar.pop()
      } catch (felv) {
        if (!(felv instanceof ForDjupt)) throw felv
        const djupNyckel = nyckel(felv.namn, felv.ref)
        if (vantande.has(djupNyckel)) {
          // Samma cell väntar redan på sig själv: en cirkel som är längre
          // än stackgränsen.
          for (const post of vantar) cirklar.add(nyckel(post.namn, post.ref))
          cache.set(djupNyckel, fel(FEL.REF))
          continue
        }
        vantande.add(djupNyckel)
        vantar.push({ namn: felv.namn, ref: felv.ref, cell: cellAv(felv.namn, felv.ref) })
      }
    }
  }

  function varde(namn, a1) {
    const ref = String(a1).toUpperCase()
    return beraknaSakert(namn, ref, cellAv(namn, ref))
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

    const stort = stortOmrade(bladNamn, franRad, tillRad, fran, till)
    const varden = []
    for (let rad = franRad; rad <= tillRad; rad += 1) {
      const radVarden = []
      for (let kol = fran; kol <= till; kol += 1) {
        const ref = referensText({ kol, rad, absKol: false, absRad: false })
        if (!stort) lasning(bladNamn, ref)
        radVarden.push(vardeAvCell(bladNamn, ref, ark.celler[ref]))
      }
      varden.push(radVarden)
    }
    const resultat = matris(varden)
    resultat.ursprung = { rad: franRad, kol: fran }
    return resultat
  }

  // Ett område där ett enda värde väntas: en kolumn ger värdet på formelns
  // egen rad och en rad ger värdet i formelns egen kolumn, som i Excel och
  // LibreOffice. Allt annat är ett värdefel.
  function enskilt(varde, cell) {
    if (!varde || !Array.isArray(varde.varden)) return varde
    if (varde.rader === 1 && varde.kolumner === 1) return varde.varden[0][0]
    const egen = varde.ursprung && typeof cell === 'string' ? tolkaReferens(cell) : null
    if (egen) {
      const rad = egen.rad - varde.ursprung.rad
      const kol = egen.kol - varde.ursprung.kol
      if (varde.kolumner === 1 && rad >= 0 && rad < varde.rader) return varde.varden[rad][0]
      if (varde.rader === 1 && kol >= 0 && kol < varde.kolumner) return varde.varden[0][kol]
    }
    return fel(FEL.VARDEFEL)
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
        lasning(bladNamn, ref)
        return vardeAvCell(bladNamn, ref, cellAv(bladNamn, ref))
      }
      case 'kolumn': {
        // Ett namn som råkar se ut som en kolumn (t.ex. "Tal") vinner över
        // kolumntolkningen när det finns i namnregistret.
        if (nod.namn && namntext(nod.namn)) {
          return utvardera(parsaFormelText(namntext(nod.namn)), blad, cell)
        }
        return omradeVarden({ ...nod, start: nod, slut: nod }, blad)
      }
      case 'omrade':
        return omradeVarden(nod, blad)
      case 'namn': {
        const text = namntext(nod.namn)
        if (typeof text !== 'string' || !text) return fel(FEL.NAMN)
        return utvardera(parsaFormelText(text), blad, cell)
      }
      case 'procent': {
        const v = tillTal(enskilt(utvardera(nod.operand, blad, cell), cell))
        return arFel(v) ? v : v / 100
      }
      case 'un': {
        const v = tillTal(enskilt(utvardera(nod.operand, blad, cell), cell))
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
      const a = enskilt(utvardera(nod.vanster, blad, cell), cell)
      const b = enskilt(utvardera(nod.hoger, blad, cell), cell)
      if (arFel(a)) return a
      if (arFel(b)) return b
      return jamforVarden(nod.op, a, b)
    }

    const a = enskilt(utvardera(nod.vanster, blad, cell), cell)
    const b = enskilt(utvardera(nod.hoger, blad, cell), cell)
    if (arFel(a)) return a
    if (arFel(b)) return b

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

    if (['RAND', 'RANDBETWEEN', 'NOW', 'TODAY'].includes(nod.namn)) flyktiga.add(stack.at(-1))
    const post = hamtaFunktion(nod.namn)
    if (!post) {
      laggTill(okandaFunktioner, stack.at(-1), nod.namn)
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

    if (namn === 'SUBTOTAL') return delsumma(nod, blad, cell)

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

  // SUBTOTAL(funktion; område; …). Rader som ett filter döljer räknas aldrig;
  // koderna 101–111 hoppar även över rader som dolts för hand. Andra
  // delsummor i området räknas inte med, så att en totalrad inte dubblas.
  function delsumma(nod, blad, cell) {
    if (nod.argument.length < 2) return fel(FEL.VARDEFEL)
    const kod = tillTal(utvardera(nod.argument[0], blad, cell))
    if (arFel(kod)) return kod
    const utanDolda = kod >= 101 && kod <= 111
    const funktion = DELSUMMOR[utanDolda ? kod - 100 : kod]
    if (!funktion) return fel(FEL.VARDEFEL)

    const varden = []
    for (const argument of nod.argument.slice(1)) {
      const o = omradeAv(argument, blad)
      if (!o) return fel(FEL.VARDEFEL)
      const ark = bladAv(o.blad)
      if (!ark) return fel(FEL.REF)
      const tillRad = Math.min(o.tillRad, ark.rader)
      if ((o.tillKol - o.franKol + 1) * (tillRad - o.franRad + 1) > MAX_OMRADE) return fel(FEL.TAL)
      const stort = stortOmrade(o.blad, o.franRad, tillRad, o.franKol, o.tillKol)
      for (let rad = o.franRad; rad <= tillRad; rad += 1) {
        if (ark.filtreradeRader.has(rad)) continue
        if (utanDolda && ark.doldaRader.has(rad)) continue
        for (let kol = o.franKol; kol <= o.tillKol; kol += 1) {
          const ref = referensText({ kol, rad, absKol: false, absRad: false })
          if (!stort) lasning(o.blad, ref)
          const malCell = ark.celler[ref]
          if (!malCell) continue
          if (typeof malCell.f === 'string' && /^=?\s*SUBTOTAL\s*\(/i.test(malCell.f)) continue
          varden.push(vardeAvCell(o.blad, ref, malCell))
        }
      }
    }
    const post = hamtaFunktion(funktion)
    if (!post) return fel(FEL.NAMN)
    return post.fn([matris([varden])], { ...ctx, bok: api, blad, cell })
  }

  function omradeAv(nod, blad) {
    if (!nod) return null
    if (nod.typ === 'namn' || (nod.typ === 'kolumn' && nod.namn && namntext(nod.namn))) {
      if (!namntext(nod.namn)) return null
      return omradeAv(parsaFormelText(namntext(nod.namn)), blad)
    }
    if (nod.typ === 'ref') {
      return { blad: nod.blad ?? blad, franRad: nod.rad, tillRad: nod.rad, franKol: nod.kol, tillKol: nod.kol }
    }
    if (nod.typ === 'kolumn') {
      return { blad: nod.blad ?? blad, franRad: 1, tillRad: Infinity, franKol: nod.kol, tillKol: nod.kol }
    }
    if (nod.typ === 'omrade') {
      const kolumn = nod.start.typ === 'kolumn'
      return {
        blad: nod.blad ?? blad,
        franRad: kolumn ? 1 : Math.min(nod.start.rad, nod.slut.rad),
        tillRad: kolumn ? Infinity : Math.max(nod.start.rad, nod.slut.rad),
        franKol: Math.min(nod.start.kol, nod.slut.kol),
        tillKol: Math.max(nod.start.kol, nod.slut.kol),
      }
    }
    return null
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
        const text = namntext(nod.namn)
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
    // Cirklar kan vara ordningsberoende (t.ex. IFERROR). Behåll då
    // bladens ursprungliga beräkningsordning.
    const fullstandig = alla || cirklar.size > 0
    if (fullstandig) {
      cache.clear()
      cirklar.clear()
      okandaFunktioner.clear()
      flyktiga.clear()
      beroende.clear()
      kallor.clear()
      storaOmraden.clear()
      vantandeCeller.clear()
      for (const [namn, ark] of bladKarta) {
        for (const ref in ark.celler) {
          if (ark.celler[ref].f) vantandeCeller.add(nyckel(namn, ref))
        }
      }
      alla = false
    } else {
      ogiltigforklara(flyktiga)
    }

    const andrade = []
    for (const id of vantandeCeller) {
      const [namn, ref] = id.split('\u0000')
      const cell = cellAv(namn, ref)
      if (!cell || typeof cell.f !== 'string' || cell.f === '') continue
      const gammalt = cell.v === undefined ? null : cell.v
      const nytt = beraknaSakert(namn, ref, cell)
      // En ny cirkel kan ha slutits från motsatt håll. Börja då om i
      // bladordning innan några av de beräknade värdena har skrivits.
      if (!fullstandig && cirklar.size) return omrakna()
      if (!sammaVarde(gammalt, nytt)) {
        andrade.push({ namn, a1: ref, v: nytt })
      }
    }
    for (const id of vantandeCeller) {
      if (!cache.has(id)) continue
      const [namn, ref] = id.split('\u0000')
      cellAv(namn, ref).v = cache.get(id)
    }
    vantandeCeller.clear()

    const cyklar = [...cirklar].map((nyckelCell) => {
      const [namn, ref] = nyckelCell.split('\u0000')
      return { namn, a1: ref }
    })

    return {
      andrade,
      cirklar: cyklar,
      okandaFunktioner: [...new Set([...okandaFunktioner.values()].flatMap(lista => [...lista]))].sort(),
    }
  }

  const api = {
    provar(formel, namn, ref) {
      try {
        const svar = enskilt(utvardera(parsaFormelText(formel), namn, ref), ref)
        return svar === true || (Number.isFinite(svar) && svar !== 0)
      } catch {
        return false
      }
    },
    satt(namn, a1, cell) {
      const ark = bladAv(namn)
      if (!ark) return
      ark.celler[String(a1).toUpperCase()] = { ...cell }
      ogiltigforklara([nyckel(namn, String(a1).toUpperCase())])
    },
    taBort(namn, a1) {
      const ark = bladAv(namn)
      if (!ark) return
      delete ark.celler[String(a1).toUpperCase()]
      ogiltigforklara([nyckel(namn, String(a1).toUpperCase())])
    },
    varde,
    omrakna,
    precedenter,
    blad: (namn) => bladAv(namn),
    klocka: () => klocka,
    sattKlocka(nu) {
      ctx.nu = nu
      ogiltigforklara(flyktiga)
    },
  }

  return api
}

const DELSUMMOR = {
  1: 'AVERAGE',
  2: 'COUNT',
  3: 'COUNTA',
  4: 'MAX',
  5: 'MIN',
  6: 'PRODUCT',
  7: 'STDEV.S',
  8: 'STDEV.P',
  9: 'SUM',
  10: 'VAR.S',
  11: 'VAR.P',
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
