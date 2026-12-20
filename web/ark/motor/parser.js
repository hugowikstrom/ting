import { lex } from './lexer.js'
import {
  tolkaReferens,
  tolkaKolumn,
  referensText,
  talTillKol,
} from './referens.js'
import { kanonisktFunktionsnamn } from './funktioner/index.js'

// Prioritetsordning för utskrift. Högre tal binder hårdare.
const PREC = {
  '=': 1,
  '<>': 1,
  '<': 1,
  '<=': 1,
  '>': 1,
  '>=': 1,
  '&': 2,
  '+': 3,
  '-': 3,
  '*': 4,
  '/': 4,
  '^': 5,
}
const PREC_UNAR = 6
const PREC_PROCENT = 7

export class TolkningsFel extends Error {
  constructor(meddelande, position) {
    super(meddelande)
    this.name = 'TolkningsFel'
    this.position = position
  }
}

function arKolumnNamn(text) {
  return /^\$?[A-Za-z]{1,3}$/.test(text) && tolkaKolumn(text) !== null
}

export function parsa(text, { sprak = 'en' } = {}) {
  const tokens = lex(text, { sprak })
  let pos = 0

  const titta = (steg = 0) => tokens[pos + steg]
  const nasta = () => tokens[pos++]
  const arPunkt = (varde, steg = 0) => {
    const t = titta(steg)
    return t.typ === 'punkt' && t.varde === varde
  }
  const arOp = (varde, steg = 0) => {
    const t = titta(steg)
    return t.typ === 'op' && t.varde === varde
  }
  const kraver = (villkor, meddelande) => {
    if (!villkor) throw new TolkningsFel(meddelande, titta().start)
  }

  function uttryck() {
    return jamforelse()
  }

  function jamforelse() {
    let vanster = sammanfogning()
    while (titta().typ === 'op' && PREC[titta().varde] === 1) {
      const op = nasta().varde
      vanster = { typ: 'op', op, vanster, hoger: sammanfogning() }
    }
    return vanster
  }

  function sammanfogning() {
    let vanster = addition()
    while (arOp('&')) {
      nasta()
      vanster = { typ: 'op', op: '&', vanster, hoger: addition() }
    }
    return vanster
  }

  function addition() {
    let vanster = multiplikation()
    while (arOp('+') || arOp('-')) {
      const op = nasta().varde
      vanster = { typ: 'op', op, vanster, hoger: multiplikation() }
    }
    return vanster
  }

  function multiplikation() {
    let vanster = potens()
    while (arOp('*') || arOp('/')) {
      const op = nasta().varde
      vanster = { typ: 'op', op, vanster, hoger: potens() }
    }
    return vanster
  }

  // Vänsterassociativ som i Excel och LibreOffice: 2^3^2 är (2^3)^2 = 64.
  function potens() {
    let vanster = unar()
    while (arOp('^')) {
      nasta()
      vanster = { typ: 'op', op: '^', vanster, hoger: unar() }
    }
    return vanster
  }

  function unar() {
    if (arOp('-') || arOp('+')) {
      const op = nasta().varde
      const operand = unar()
      return op === '-' ? { typ: 'un', op: '-', operand } : operand
    }
    return procent()
  }

  function procent() {
    let ut = primar()
    while (arPunkt('%')) {
      nasta()
      ut = { typ: 'procent', operand: ut }
    }
    return ut
  }

  // Primär uttrycker en atom och, om ett kolon följer, ett område.
  function primar() {
    return kanskeOmrade(atom())
  }

  function atom() {
    const token = titta()

    if (token.typ === 'tal') {
      nasta()
      return { typ: 'tal', varde: token.varde }
    }

    if (token.typ === 'text') {
      nasta()
      return { typ: 'text', varde: token.varde }
    }

    if (token.typ === 'fel') {
      nasta()
      return { typ: 'fel', varde: token.varde }
    }

    if (arPunkt('(')) {
      nasta()
      const inuti = uttryck()
      kraver(arPunkt(')'), 'Parentesen stängs aldrig')
      nasta()
      return inuti
    }

    if (token.typ === 'bladnamn') {
      nasta()
      kraver(arPunkt('!'), 'Bladnamnet följs inte av !')
      nasta()
      return medBlad(cellAtom(), token.varde)
    }

    if (token.typ === 'namn') {
      const namn = token.varde

      // Blad!A1 — namnet är ett blad, inte en funktion.
      if (arPunkt('!', 1)) {
        nasta()
        nasta()
        return medBlad(cellAtom(), namn)
      }

      const stort = namn.toUpperCase()
      if (stort === 'SANT' || stort === 'TRUE' || stort === 'FALSKT' || stort === 'FALSE') {
        nasta()
        // Excel och LibreOffice skriver ofta TRUE() och FALSE() i filer.
        if (arPunkt('(') && arPunkt(')', 1)) {
          nasta()
          nasta()
        }
        return { typ: 'logisk', varde: stort === 'SANT' || stort === 'TRUE' }
      }

      if (arPunkt('(', 1)) {
        nasta()
        nasta()
        return {
          typ: 'funktion',
          namn: kanonisktFunktionsnamn(stort),
          argument: argument(),
        }
      }

      const ref = tolkaReferens(namn)
      if (ref) {
        nasta()
        return { typ: 'ref', blad: null, ...ref }
      }

      if (arKolumnNamn(namn)) {
        const kol = tolkaKolumn(namn)
        nasta()
        return { typ: 'kolumn', blad: null, kol: kol.kol, abs: kol.abs, namn }
      }

      nasta()
      return { typ: 'namn', namn }
    }

    throw new TolkningsFel('Formeln är ofullständig', token.start)
  }

  // Efter Blad! — bara cell eller kolumn.
  function cellAtom() {
    const token = titta()
    if (token.typ !== 'namn') {
      throw new TolkningsFel('Bladreferensen saknar cell', token.start)
    }
    nasta()
    const ref = tolkaReferens(token.varde)
    if (ref) return { typ: 'ref', blad: null, ...ref }
    const kol = tolkaKolumn(token.varde)
    if (kol) {
      return {
        typ: 'kolumn',
        blad: null,
        kol: kol.kol,
        abs: kol.abs,
        namn: token.varde,
      }
    }
    throw new TolkningsFel(`"${token.varde}" är ingen cellreferens`, token.start)
  }

  function medBlad(atomNod, blad) {
    return { ...atomNod, blad }
  }

  function kanskeOmrade(vanster) {
    if ((vanster.typ !== 'ref' && vanster.typ !== 'kolumn') || !arPunkt(':')) {
      return vanster
    }

    const slutToken = titta(1)
    if (slutToken.typ !== 'namn') return vanster

    if (vanster.typ === 'ref') {
      const slutRef = tolkaReferens(slutToken.varde)
      if (!slutRef) return vanster
      nasta()
      nasta()
      return {
        typ: 'omrade',
        blad: vanster.blad,
        start: vanster,
        slut: { typ: 'ref', blad: vanster.blad, ...slutRef },
      }
    }

    const slutKol = tolkaKolumn(slutToken.varde)
    if (!slutKol) return vanster
    nasta()
    nasta()
    return {
      typ: 'omrade',
      blad: vanster.blad,
      start: vanster,
      slut: {
        typ: 'kolumn',
        blad: vanster.blad,
        kol: slutKol.kol,
        abs: slutKol.abs,
        namn: slutToken.varde,
      },
    }
  }

  function argument() {
    const args = []
    if (arPunkt(')')) {
      nasta()
      return args
    }

    while (true) {
      if (arPunkt(',') || arPunkt(')')) {
        args.push({ typ: 'tom' })
      } else {
        args.push(uttryck())
      }

      if (arPunkt(',')) {
        nasta()
        continue
      }
      kraver(arPunkt(')'), 'Funktionen saknar avslutande parentes')
      nasta()
      break
    }
    return args
  }

  const ut = uttryck()
  kraver(titta().typ === 'slut', 'Formeln har fler tecken än väntat')
  return ut
}

// En kolumntoken kan bära sitt absoluta dollartecken i namn ("$B"). Ta bort
// det innan abs sätts tillbaka, annars blir det "$$B".
function kolumnText(nod) {
  const bokstav = nod.namn
    ? String(nod.namn).replace(/^\$+/, '')
    : talTillKol(nod.kol)
  return `${nod.abs ? '$' : ''}${bokstav}`
}

export function serialisera(nod, foralder = 0) {
  switch (nod.typ) {
    case 'tal': {
      const text = Number.isFinite(nod.varde) ? String(nod.varde) : '0'
      return Number(text) < 0 && foralder >= PREC_UNAR ? `(${text})` : text
    }
    case 'text':
      return `"${nod.varde.replace(/"/g, '""')}"`
    case 'logisk':
      return nod.varde ? 'TRUE' : 'FALSE'
    case 'fel':
      return nod.varde
    case 'tom':
      return ''
    case 'ref':
      return (nod.blad ? `${bladText(nod.blad)}!` : '') + referensText(nod)
    case 'kolumn':
      // Namnet behålls när det finns: "Tal" kan vara ett namngivet område som
      // råkar se ut som en kolumn. Vid flytt nollställs namnet av oversatt.js.
      return (nod.blad ? `${bladText(nod.blad)}!` : '') + kolumnText(nod)
    case 'omrade': {
      const start = nod.start.typ === 'kolumn'
        ? kolumnText(nod.start)
        : referensText(nod.start)
      const slut = nod.slut.typ === 'kolumn'
        ? kolumnText(nod.slut)
        : referensText(nod.slut)
      return (nod.blad ? `${bladText(nod.blad)}!` : '') + `${start}:${slut}`
    }
    case 'namn':
      return nod.namn
    case 'funktion':
      return `${nod.namn}(${nod.argument.map((arg) => serialisera(arg, 0)).join(',')})`
    case 'procent':
      return `${kanskeParentes(nod.operand, PREC_PROCENT, false)}%`
    case 'un': {
      const text = `-${serialisera(nod.operand, PREC_UNAR)}`
      return PREC_UNAR < foralder ? `(${text})` : text
    }
    case 'op': {
      const prec = PREC[nod.op] ?? 1
      const vanster = kanskeParentes(nod.vanster, prec, false)
      const hoger = kanskeParentes(nod.hoger, prec, true)
      const text = `${vanster}${nod.op}${hoger}`
      return prec < foralder ? `(${text})` : text
    }
    default:
      return ''
  }
}

function kanskeParentes(nod, prec, hogerSida) {
  const behov = hogerSida ? prec + 1 : prec
  const text = serialisera(nod, behov)
  return text
}

function bladText(namn) {
  return /^[A-Za-zÅÄÖåäö_][A-Za-zÅÄÖåäö0-9_.]*$/.test(namn) && !tolkaReferens(namn)
    ? namn
    : `'${String(namn).replace(/'/g, "''")}'`
}

// Samlar alla referenser, områden och namn som formeln nämner.
export function samlaReferenser(nod, ut = []) {
  if (!nod || typeof nod !== 'object') return ut
  switch (nod.typ) {
    case 'ref':
    case 'kolumn':
    case 'omrade':
    case 'namn':
      ut.push(nod)
      break
    case 'op':
      samlaReferenser(nod.vanster, ut)
      samlaReferenser(nod.hoger, ut)
      break
    case 'un':
    case 'procent':
      samlaReferenser(nod.operand, ut)
      break
    case 'funktion':
      for (const arg of nod.argument) samlaReferenser(arg, ut)
      break
    default:
      break
  }
  return ut
}
