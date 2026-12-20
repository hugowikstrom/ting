import { parsa, serialisera } from './parser.js'
import { flyttaReferens } from './referens.js'

// Kanoniskt läge: engelska funktionsnamn, ',' mellan argument och '.' som
// decimal. Svensk inmatning (SUMMA, ';' och decimalkomma) kräver att
// anroparen uttryckligen väljer sprak: 'sv' — aldrig gissning.
export function kanonisera(text, { sprak = 'en' } = {}) {
  return serialisera(parsa(text.replace(/^=/, ''), { sprak }))
}

export function visa(formel, { sprak = 'en' } = {}) {
  const kanonisk = kanonisera(formel, { sprak: 'en' })
  if (sprak !== 'sv') return kanonisk
  return franKanoniskTillSvensk(kanonisk)
}

// Vi visar alltid den kanoniska formen i formelfältet. Funktionen finns för
// framtida svensk visning och håller då bara namnen, inte syntaxen.
function franKanoniskTillSvensk(text) {
  return text
}

// Flyttar formeln från en cell till en annan. `fran` och `till` är
// { blad, rad, kol }. Referenser till andra blad rörs inte; referenser utan
// blad och referenser till samma blad följer med.
export function translatera(formel, fran, till) {
  const dRad = till.rad - fran.rad
  const dKol = till.kol - fran.kol
  return flyttaFormel(formel, dRad, dKol, {
    franBlad: fran.blad,
    tillBlad: till.blad,
  })
}

// Justerar referenser när rader eller kolumner infogas/ tas bort.
// `malBlad` är bladet som ändras; `egetBlad` är bladet formeln står på.
// Referenser utan bladnamn hör till egetBlad.
export function justeraVidInfogning(formel, { axel, vid, antal, malBlad, egetBlad, namngivna }) {
  return justeraFormel(formel, (nod) => {
    if (nod.typ === 'kolumn' && nod.namn && namngivna &&
        Object.keys(namngivna).some((n) => n.toUpperCase() === nod.namn.toUpperCase())) return nod
    if (!skaJusteras(nod, malBlad, egetBlad)) return nod
    return justeraKoordinat(nod, axel, (varde) => (varde >= vid ? varde + antal : varde))
  })
}

export function justeraVidBorttagning(formel, { axel, fran, antal, malBlad, egetBlad }) {
  const till = fran + antal - 1
  return justeraFormel(formel, (nod) => {
    if (!skaJusteras(nod, malBlad, egetBlad)) return nod

    if (nod.typ === 'ref') {
      const varde = nod[axel]
      if (varde >= fran && varde <= till) return { typ: 'fel', varde: '#REF!' }
      return justeraKoordinat(nod, axel, (v) => (v > till ? v - antal : v))
    }

    if (nod.typ === 'omrade') {
      const start = nod.start[axel]
      const slut = nod.slut[axel]
      if (start === undefined || slut === undefined) return nod
      if (start >= fran && slut <= till) return { typ: 'fel', varde: '#REF!' }
      const nyStart = start > till ? start - antal : start >= fran ? fran : start
      const nySlut = slut > till ? slut - antal : slut >= fran ? fran - 1 : slut
      if (nySlut < nyStart) return { typ: 'fel', varde: '#REF!' }
      const nyStartNod = { ...nod.start, [axel]: nyStart }
      const nySlutNod = { ...nod.slut, [axel]: nySlut }
      if (axel === 'kol') {
        if (nyStartNod.typ === 'kolumn') nyStartNod.namn = undefined
        if (nySlutNod.typ === 'kolumn') nySlutNod.namn = undefined
      }
      return { ...nod, start: nyStartNod, slut: nySlutNod }
    }

    return nod
  })
}

function skaJusteras(nod, malBlad, egetBlad) {
  if (!nod || !nod.typ) return false
  if (nod.blad) return nod.blad === malBlad
  return egetBlad === malBlad
}

function justeraKoordinat(nod, axel, fn) {
  if (nod.typ === 'ref') {
    return { ...nod, [axel]: fn(nod[axel]) }
  }
  if (nod.typ === 'kolumn') {
    // Den ursprungliga token ("Tal") får inte hänga kvar när kolumnen
    // flyttas; då skulle serialiseringen behålla den gamla bokstaven.
    return axel === 'kol' ? { ...nod, kol: fn(nod.kol), namn: undefined } : nod
  }
  if (nod.typ === 'omrade') {
    if (nod.start.typ === 'kolumn' && axel === 'rad') return nod
    const start = { ...nod.start, [axel]: fn(nod.start[axel]) }
    const slut = { ...nod.slut, [axel]: fn(nod.slut[axel]) }
    if (axel === 'kol') {
      if (start.typ === 'kolumn') start.namn = undefined
      if (slut.typ === 'kolumn') slut.namn = undefined
    }
    return { ...nod, start, slut }
  }
  return nod
}

function justeraFormel(formel, transformera) {
  let ast
  try {
    ast = parsa(formel.replace(/^=/, ''), { sprak: 'en' })
  } catch {
    return formel
  }
  return `=${serialisera(vandra(ast, transformera))}`
}

function vandra(nod, transformera) {
  if (!nod || typeof nod !== 'object') return nod
  const ny = transformera(nod)
  if (ny !== nod) return ny
  switch (nod.typ) {
    case 'op':
      return {
        ...nod,
        vanster: vandra(nod.vanster, transformera),
        hoger: vandra(nod.hoger, transformera),
      }
    case 'un':
    case 'procent':
      return { ...nod, operand: vandra(nod.operand, transformera) }
    case 'funktion':
      return { ...nod, argument: nod.argument.map((arg) => vandra(arg, transformera)) }
    default:
      return nod
  }
}

export function flyttaFormel(formel, dRad, dKol, { franBlad = null } = {}) {
  if (dRad === 0 && dKol === 0) return kanonisera(formel)
  const ast = parsa(formel.replace(/^=/, ''), { sprak: 'en' })
  return serialisera(flyttaNod(ast, dRad, dKol, franBlad))
}

function skaFlyttas(nod, franBlad) {
  if (!nod.blad) return true
  return franBlad !== null && nod.blad === franBlad
}

function flyttaNod(nod, dRad, dKol, franBlad) {
  if (!nod || typeof nod !== 'object') return nod
  switch (nod.typ) {
    case 'ref': {
      if (!skaFlyttas(nod, franBlad)) return nod
      const flyttad = flyttaReferens(nod, dRad, dKol)
      return flyttad ? { ...nod, ...flyttad } : { typ: 'fel', varde: '#REF!' }
    }
    case 'omrade': {
      if (!skaFlyttas(nod, franBlad)) return nod
      const start = nod.start.typ === 'kolumn'
        ? { ...nod.start, kol: nod.start.abs ? nod.start.kol : nod.start.kol + dKol }
        : { ...nod.start, ...flyttaReferens(nod.start, dRad, dKol) }
      const slut = nod.slut.typ === 'kolumn'
        ? { ...nod.slut, kol: nod.slut.abs ? nod.slut.kol : nod.slut.kol + dKol }
        : { ...nod.slut, ...flyttaReferens(nod.slut, dRad, dKol) }
      if (start.kol < 1 || slut.kol < 1 || start.rad < 1 || slut.rad < 1) {
        return { typ: 'fel', varde: '#REF!' }
      }
      return { ...nod, start, slut }
    }
    case 'op':
      return {
        ...nod,
        vanster: flyttaNod(nod.vanster, dRad, dKol, franBlad),
        hoger: flyttaNod(nod.hoger, dRad, dKol, franBlad),
      }
    case 'un':
      return { ...nod, operand: flyttaNod(nod.operand, dRad, dKol, franBlad) }
    case 'procent':
      return { ...nod, operand: flyttaNod(nod.operand, dRad, dKol, franBlad) }
    case 'funktion':
      return {
        ...nod,
        argument: nod.argument.map((arg) => flyttaNod(arg, dRad, dKol, franBlad)),
      }
    case 'namn': {
      // Namngivna områden flyttas inte; de är absoluta adresser.
      void franBlad
      return nod
    }
    default:
      return nod
  }
}

// Flyttar bara referenser som pekar in i ett område (t.ex. de rader som
// sorteras). Referenser utanför området lämnas orörda, som i Excel.
export function flyttaFormelInom(formel, dRad, dKol, { start, slut, blad = null }) {
  if (dRad === 0 && dKol === 0) return kanonisera(formel)
  const ast = parsa(formel.replace(/^=/, ''), { sprak: 'en' })
  const inom = (punkt) =>
    punkt.rad >= start.rad && punkt.rad <= slut.rad &&
    punkt.kol >= start.kol && punkt.kol <= slut.kol

  return serialisera(vandra(ast, (nod) => {
    if (nod.typ === 'ref') {
      if (nod.blad && blad && nod.blad !== blad) return nod
      if (!inom(nod)) return nod
      const flyttad = flyttaReferens(nod, dRad, dKol)
      return flyttad ? { ...nod, ...flyttad } : { typ: 'fel', varde: '#REF!' }
    }
    if (nod.typ === 'omrade') {
      if (nod.blad && blad && nod.blad !== blad) return nod
      const startNod = nod.start.typ === 'ref' && inom(nod.start)
        ? { ...nod.start, ...flyttaReferens(nod.start, dRad, dKol) }
        : nod.start
      const slutNod = nod.slut.typ === 'ref' && inom(nod.slut)
        ? { ...nod.slut, ...flyttaReferens(nod.slut, dRad, dKol) }
        : nod.slut
      return { ...nod, start: startNod, slut: slutNod }
    }
    return nod
  }))
}
