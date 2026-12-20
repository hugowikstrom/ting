// ODF 1.3, del 3. Arbetskopian tar med text och cellvärden.
// Originalpaketet behålls för bilder, typografi, formler och övrigt innehåll.
import { lasZip, ZIP_GRANSER_KONTOR } from './ooxml/zip.mjs'
import { attribut, avkodaXml, barn, forsta, hittaAlla, lokal, tolkaXml } from './ooxml/xml.mjs'
import { nummerTillKolumn } from './xlsx/las.mjs'

function antal(nod, namn, max) {
  const n = Number(attribut(nod, namn) ?? 1)
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error('Ogiltigt antal upprepningar')
  return n
}

function text(nod) {
  switch (lokal(nod.namn)) {
    case 's': return ' '.repeat(antal(nod, 'c', 256))
    case 'tab': return '\t'
    case 'line-break': return '\n'
    default: return nod.text + nod.barn.map(text).join('')
  }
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
      let v = attribut(cell, 'string-value') ?? barn(cell, 'p').map(text).join('\n')
      if (attribut(cell, 'value') !== undefined) v = Number(attribut(cell, 'value'))
      if (attribut(cell, 'boolean-value') !== undefined) v = attribut(cell, 'boolean-value') === 'true'
      if (v !== '') {
        gräns.celler -= höjd * bredd
        gräns.text -= höjd * bredd * String(v).length
        if (gräns.celler < 0 || gräns.text < 0 || k + bredd > 16385 || r + höjd > 1048577) {
          throw new Error('För stort kalkylark')
        }
        for (let x = k; x < k + bredd; x++) {
          const kol = nummerTillKolumn(x)
          for (let y = r; y < r + höjd; y++) celler[kol + y] = { v }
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

export function läsOdf(data, titel) {
  const filer = lasZip(data, { ...ZIP_GRANSER_KONTOR, maxUppackad: 32 * 1024 ** 2 })
  const xml = avkodaXml(filer.get('content.xml'))
  const rot = tolkaXml(xml, { textnoder: true })
  const kropp = forsta(forsta(rot, 'document-content'), 'body')
  if (forsta(kropp, 'text')) {
    const block = Array.from(stycken(kropp), p => ({
      typ: lokal(p.namn) === 'h' ? 'rubrik' : 'stycke', runs: [{ text: text(p) }],
    }))
    return { typ: 'dokument', titel, block }
  }
  if (forsta(kropp, 'spreadsheet')) {
    const gräns = { celler: 200000, text: 8000000 }
    const blad = barn(forsta(kropp, 'spreadsheet'), 'table').map(t => läsBlad(t, gräns))
    return { typ: 'ark', titel, blad, aktivaBlad: blad[0]?.namn }
  }
  if (forsta(kropp, 'presentation')) {
    const slides = barn(forsta(kropp, 'presentation'), 'page').map(sida => ({
      element: [{ typ: 'text', x: 40, y: 30, bredd: 880, hojd: 480,
        runs: [{ text: Array.from(stycken(sida), text).join('\n') }] }],
    }))
    return { typ: 'presentation', titel, slides }
  }
  throw new Error('Okänd OpenDocument-fil')
}
