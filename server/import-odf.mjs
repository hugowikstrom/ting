// ODF 1.3, del 3. Drive behåller originalpaketet och gör en arbetskopia
// med text och cellvärden. Direktimport i Kalkylark läser även enkla formler.
import { lasZip, ZIP_GRANSER_KONTOR } from './ooxml/zip.mjs'
import { attribut, avkodaXml, barn, forsta, hittaAlla, lokal, tolkaXml } from './ooxml/xml.mjs'
import { läsGrafik } from './odf-grafik.mjs'
import { nummerTillKolumn } from './xlsx/las.mjs'

function antal(nod, namn, max) {
  const n = Number(attribut(nod, namn) ?? 1)
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error('Ogiltigt antal upprepningar')
  return n
}

// Samma budgetmönster som celltext längre ner: taket per nod räcker inte,
// för många korta text:s-noder bygger tillsammans en godtyckligt lång text
// ur en liten fil. Budgeten delas av hela dokumentet.
function text(nod, budget = { kvar: Infinity }) {
  const dra = (antalTecken) => {
    budget.kvar -= antalTecken
    if (budget.kvar < 0) throw new Error('Dokumentets text är för lång')
  }
  switch (lokal(nod.namn)) {
    case 's': {
      const blanksteg = antal(nod, 'c', 256)
      dra(blanksteg)
      return ' '.repeat(blanksteg)
    }
    case 'tab': return '\t'
    case 'line-break': return '\n'
    default:
      dra(nod.text.length)
      return nod.text + nod.barn.map((del) => text(del, budget)).join('')
  }
}

// Översätt lokala A1-adresser. För andra blad, externa källor och
// funktioner vi inte känner igen används filens sparade resultat.
function lokalFormel(formel) {
  if (formel.length > 8195 || !formel.startsWith('of:=')) return
  const uttryck = formel.slice(3).replace(
    /\[\.(\$?[A-Z]{1,3}\$?\d+)(?::\.(\$?[A-Z]{1,3}\$?\d+))?\]/gi,
    (_, från, till) => till ? från + ':' + till : från,
  )
  if (!/^=[A-Z0-9$+*/().:; -]+$/i.test(uttryck)) return
  // Namngivna områden följer inte med. Gör inte om dem till okända namn.
  const rest = uttryck
    .replace(/\b(SUM|MIN|MAX|COUNT|AVERAGE|ABS|ROUND)(?=\s*\()/gi, '')
    .replace(/\b[A-Z]{1,3}\$?\d+\b/gi, '')
  if (/[A-Z]/i.test(rest)) return
  return uttryck
}

// Begränsa redan under expansionen. Många korta XML-noder med
// text:c får tillsammans aldrig skapa en obegränsat lång cell.
function celltext(cell) {
  let kvar = 32767
  function del(nod) {
    const typ = lokal(nod.namn)
    const antalBlanksteg = typ === 's' ? antal(nod, 'c', 32767) : 0
    const egen = typ === 'tab' ? '\t' : typ === 'line-break' ? '\n' : nod.text
    kvar -= antalBlanksteg || egen.length
    if (kvar < 0) throw new Error('En cell får innehålla högst 32 767 tecken')
    return antalBlanksteg ? ' '.repeat(antalBlanksteg) : egen + nod.barn.map(del).join('')
  }
  return barn(cell, 'p').map(del).join('\n')
}

function läsBlad(tabell, gräns) {
  const celler = {}
  let r = 1
  let kolumner = 26
  for (const rad of hittaAlla(tabell, 'table-row')) {
    const höjd = antal(rad, 'number-rows-repeated', 1048576)
    let k = 1
    for (const cell of rad.barn) {
      if (!['table-cell', 'covered-table-cell'].includes(lokal(cell.namn))) continue
      const bredd = antal(cell, 'number-columns-repeated', 16384)
      let v = attribut(cell, 'string-value') ?? celltext(cell)
      if (attribut(cell, 'value') !== undefined) v = Number(attribut(cell, 'value'))
      if (attribut(cell, 'boolean-value') !== undefined) v = attribut(cell, 'boolean-value') === 'true'
      if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('Ogiltigt tal i kalkylarket')
      if (v === '') v = attribut(cell, 'date-value') ?? attribut(cell, 'time-value') ?? ''
      if (typeof v === 'string' && v.length > 32767) throw new Error('En cell får innehålla högst 32 767 tecken')
      const formel = gräns.formler && attribut(cell, 'formula')
      const f = formel ? lokalFormel(formel) : undefined
      if (formel && !f && v === '') throw new Error('En okänd formel saknar sparat resultat')
      if (v !== '' || f) {
        gräns.celler -= höjd * bredd
        gräns.text -= höjd * bredd * (String(v).length + (f?.length ?? 0))
        if (gräns.celler < 0 || gräns.text < 0 || k + bredd > 16385 || r + höjd > 1048577) {
          throw new Error('För stort kalkylark')
        }
        const innehåll = v === '' ? {} : { v }
        if (f) innehåll.f = f
        for (let x = k; x < k + bredd; x++) {
          const kol = nummerTillKolumn(x)
          for (let y = r; y < r + höjd; y++) celler[kol + y] = { ...innehåll }
        }
        kolumner = Math.max(kolumner, k + bredd - 1)
      }
      k += bredd
    }
    r += höjd
  }
  return { namn: attribut(tabell, 'name'), celler, rader: Math.max(1000, r - 1), kolumner }
}

function* stycken(nod) {
  for (const del of nod.barn) {
    if (['p', 'h'].includes(lokal(del.namn))) yield del
    else yield* stycken(del)
  }
}

export function läsOdf(data, titel, { kalkylark = false, maxCeller = 200000 } = {}) {
  const filer = lasZip(data, { ...ZIP_GRANSER_KONTOR, maxUppackad: 32 * 1024 ** 2 })
  const xml = avkodaXml(filer.get('content.xml'))
  const rot = tolkaXml(xml, { textnoder: true })
  const kropp = forsta(forsta(rot, 'document-content'), 'body')
  if (kalkylark && !forsta(kropp, 'spreadsheet')) throw new Error('Filen är inget kalkylark')
  if (!kalkylark && forsta(kropp, 'text')) {
    // Samma tak som Skrivaren själv har (MAX_BLOCK och MAX_TEXT i
    // dokument.mjs). De prövas annars först när allt redan är byggt.
    const budget = { kvar: 10_000_000 }
    const block = []
    for (const p of stycken(kropp)) {
      if (block.length >= 100_000) throw new Error('Dokumentet har för många stycken')
      block.push({ typ: lokal(p.namn) === 'h' ? 'rubrik' : 'stycke', runs: [{ text: text(p, budget) }] })
    }
    return { typ: 'dokument', titel, block }
  }
  if (forsta(kropp, 'spreadsheet')) {
    const gräns = { celler: maxCeller, text: 8000000, formler: kalkylark }
    const blad = barn(forsta(kropp, 'spreadsheet'), 'table').map(t => läsBlad(t, gräns))
    return { typ: 'ark', titel, blad, aktivaBlad: blad[0]?.namn }
  }
  const grafik = forsta(kropp, 'presentation') ?? forsta(kropp, 'drawing')
  if (grafik) return läsGrafik(filer, rot, grafik, titel)
  throw new Error('Okänd OpenDocument-fil')
}
