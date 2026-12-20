import { lasDiagram } from './diagram.mjs'
// Läser en .xlsx-fil (Office Open XML) ur en Buffer och bygger den interna
// arbetsboksmodellen. Allt är ren Node: zip och XML kommer från grannfilerna.

import { flyttaFormel } from '../../web/ark/motor/oversatt.js'
import { lasZip } from '../ooxml/zip.mjs'
import {
  avkodaXml,
  tolkaXml,
  barn,
  forsta,
  hitta,
  hittaAlla,
  attribut,
  lokal,
} from '../ooxml/xml.mjs'

const BYGGDA_NUMMERFORMAT = new Map([
  [2, '0.00'],
  [3, '#,##0'],
  [4, '#,##0.00'],
  [9, '0%'],
  [10, '0.00%'],
])

// 14–22 och 45–47 är inbyggda datum- och tidsformat.
for (const id of [14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]) {
  BYGGDA_NUMMERFORMAT.set(id, 'datum')
}

const JUSTERINGAR = {
  left: 'vanster',
  center: 'center',
  right: 'hoger',
}

const MAX_RAD = 1048576
const MAX_KOLUMN = 16384

function sant(varde, standard = false) {
  if (varde === undefined || varde === null) return standard
  const text = String(varde).trim().toLowerCase()
  if (text === '1' || text === 'true' || text === 'on') return true
  if (text === '0' || text === 'false' || text === 'off') return false
  return standard
}

function normaliseraDel(namn) {
  const delar = String(namn).replace(/\\/g, '/').split('/')
  const ut = []
  for (const del of delar) {
    if (!del || del === '.') continue
    if (del === '..') {
      ut.pop()
      continue
    }
    ut.push(del)
  }
  return ut.join('/')
}

function katalog(del) {
  const slut = String(del).lastIndexOf('/')
  return slut < 0 ? '' : String(del).slice(0, slut)
}

function relsSokvag(del) {
  const bas = String(del).slice(String(del).lastIndexOf('/') + 1)
  const mapp = katalog(del)
  return `${mapp ? `${mapp}/` : ''}_rels/${bas}.rels`
}

function malTillDel(mal, bas) {
  if (!mal) return null
  const ren = String(mal).replace(/\\/g, '/')
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(ren)) return null
  if (ren.startsWith('/')) return normaliseraDel(ren)
  return normaliseraDel(`${bas ? `${bas}/` : ''}${ren}`)
}

function lasPost(poster, del) {
  if (!del) return null
  const ren = normaliseraDel(del)
  return poster.get(ren) ?? poster.get(del) ?? null
}

function lasRelationer(poster, del) {
  const data = lasPost(poster, del)
  if (!data) return []
  const rot = tolkaXml(avkodaXml(data))
  return hittaAlla(rot, 'Relationship').map((nod) => ({
    id: attribut(nod, 'Id') ?? '',
    typ: attribut(nod, 'Type') ?? '',
    mal: attribut(nod, 'Target') ?? '',
    extern: String(attribut(nod, 'TargetMode') ?? '').toLowerCase() === 'external',
  }))
}

function lasInnehallstyper(poster) {
  const data = lasPost(poster, '[Content_Types].xml')
  const over = new Map()
  const standard = new Map()
  if (!data) return { over, standard }

  const rot = tolkaXml(avkodaXml(data))
  for (const nod of hittaAlla(rot, 'Override')) {
    const del = normaliseraDel(attribut(nod, 'PartName') ?? '')
    if (del) over.set(del, attribut(nod, 'ContentType') ?? '')
  }
  for (const nod of hittaAlla(rot, 'Default')) {
    const andelse = String(attribut(nod, 'Extension') ?? '').toLowerCase()
    if (andelse) standard.set(andelse, attribut(nod, 'ContentType') ?? '')
  }
  return { over, standard }
}

function hittaArbetsbok(poster, innehall) {
  const rotRels = lasRelationer(poster, '_rels/.rels')
  const rel = rotRels.find((r) => !r.extern && r.typ.endsWith('/officeDocument'))
  if (rel?.mal) return normaliseraDel(rel.mal)

  // Faller tillbaka på innehållstyperna om _rels/.rels saknas.
  for (const [del, typ] of innehall.over) {
    if (
      typ.endsWith('spreadsheetml.sheet.main+xml') ||
      typ.endsWith('spreadsheetml.sheet.macroEnabled.main+xml') ||
      typ.endsWith('spreadsheetml.template.main+xml')
    ) {
      return del
    }
  }
  return 'xl/workbook.xml'
}

function delViaRelation(relationer, arbetsbok, andelse, standard) {
  const rel = relationer.find((r) => !r.extern && r.typ.endsWith(andelse))
  if (rel?.mal) return malTillDel(rel.mal, katalog(arbetsbok))
  return standard
}

function lasTitel(poster) {
  const rotRels = lasRelationer(poster, '_rels/.rels')
  const rel = rotRels.find(
    (r) =>
      !r.extern &&
      (r.typ.endsWith('/core-properties') || r.typ.endsWith('/metadata/core-properties')),
  )
  const del = rel?.mal ? malTillDel(rel.mal, '') : 'docProps/core.xml'
  const data = lasPost(poster, del)
  if (!data) return ''

  const rot = tolkaXml(avkodaXml(data))
  // Titel ligger i dc:title; hitta avslutar med första title oavsett prefix.
  const nod = hitta(rot, 'title')
  return nod ? nod.text.trim() : ''
}

function textAvRika(nod) {
  if (!nod) return ''
  let ut = ''
  for (const del of nod.barn) {
    const namn = lokal(del.namn)
    if (namn === 't') {
      ut += del.text
    } else if (namn === 'r') {
      for (const inne of del.barn) {
        if (lokal(inne.namn) === 't') ut += inne.text
      }
    }
  }
  return ut
}

function lasDeladeStrangar(poster, del) {
  const data = lasPost(poster, del)
  if (!data) return []

  const rot = tolkaXml(avkodaXml(data))
  const sst = hitta(rot, 'sst') ?? rot
  const ut = []
  for (const si of barn(sst, 'si')) ut.push(textAvRika(si))
  return ut
}

function satHar(nod, namn) {
  const el = forsta(nod, namn)
  if (!el) return false
  const varde = attribut(el, 'val')
  if (varde === undefined) return true
  const text = String(varde).trim().toLowerCase()
  return text !== '0' && text !== 'false' && text !== 'off' && text !== 'none'
}

// Gör om formatkoder så som Excel och LibreOffice skriver dem till de
// koder ting själv använder: språkklamrar bort, valutasymbolen som text,
// skyddade mellanrum som vanliga, och ISO-datum som "datum".
export function normaliseraFormatkod(kod) {
  let ut = String(kod)
    .replace(/\[\$([^\]-]*)(?:-[0-9A-Fa-f]+)?\]/g, (_, symbol) => (symbol ? `"${symbol}"` : ''))
    .replace(/\\ /g, ' ')
  if (/^yyyy(?:-|\/|\\-)mm(?:-|\/|\\-)dd$/i.test(ut)) return 'datum'
  // Ett ensamt tal följt av en enhet: samma form som tings egna format.
  const enhet = /^([#0?,.]*[#0?])( ?)"( ?)([^"\\;]+)"$/.exec(ut)
  if (enhet && /^[^\d#0?,.%@*_\[\]]+$/.test(enhet[4]) && !/[ymdhs]/i.test(enhet[4].replace(/kr|st|sek/gi, ''))) {
    ut = `${enhet[1]}${enhet[2] || enhet[3]}${enhet[4]}`
  }
  return ut
}

function nummerformatFor(id, egna) {
  if (egna.has(id)) {
    const kod = egna.get(id)
    if (!kod || kod.trim().toLowerCase() === 'general') return undefined
    return normaliseraFormatkod(kod)
  }
  return BYGGDA_NUMMERFORMAT.get(id)
}

function lasFormat(poster, del) {
  const format = {}
  const tomt = { format, stilFor: () => undefined, dxfer: [] }

  const data = lasPost(poster, del)
  if (!data) return tomt

  const rot = tolkaXml(avkodaXml(data))

  const egna = new Map()
  const numFmts = hitta(rot, 'numFmts')
  if (numFmts) {
    for (const nod of barn(numFmts, 'numFmt')) {
      const id = Number(attribut(nod, 'numFmtId'))
      if (Number.isInteger(id)) egna.set(id, attribut(nod, 'formatCode') ?? '')
    }
  }

  const fonter = []
  const fontNoder = hitta(rot, 'fonts')
  const argbTillHex = (varde) => {
    const text = String(varde ?? '').trim()
    if (!/^[0-9A-F]{6}([0-9A-F]{2})?$/i.test(text)) return null
    const rgb = text.length === 8 ? text.slice(2) : text
    return `#${rgb.toLowerCase()}`
  }
  const fargAv = (nod) => argbTillHex(attribut(forsta(nod, 'color'), 'rgb'))

  if (fontNoder) {
    for (const nod of barn(fontNoder, 'font')) {
      const sz = Number(attribut(forsta(nod, 'sz'), 'val'))
      const namn = attribut(forsta(nod, 'name'), 'val')
      fonter.push({
        fet: satHar(nod, 'b'),
        kursiv: satHar(nod, 'i'),
        understruken: satHar(nod, 'u'),
        genomstruken: satHar(nod, 'strike'),
        storlek: Number.isFinite(sz) && sz > 0 ? Math.round(sz * 10) / 10 : null,
        farg: fargAv(nod),
        teckensnitt: typeof namn === 'string' && namn.trim() ? namn.trim() : null,
      })
    }
  }

  const fyllningar = []
  const fillNoder = hitta(rot, 'fills')
  if (fillNoder) {
    for (const nod of barn(fillNoder, 'fill')) {
      const pf = forsta(nod, 'patternFill')
      fyllningar.push(pf && attribut(pf, 'patternType') !== 'none'
        ? argbTillHex(attribut(forsta(pf, 'fgColor'), 'rgb'))
        : null)
    }
  }

  const kanter = []
  const borderNoder = hitta(rot, 'borders')
  if (borderNoder) {
    const sidor = { left: 'vanster', right: 'hoger', top: 'topp', bottom: 'botten' }
    for (const nod of barn(borderNoder, 'border')) {
      const ram = {}
      let farg = null
      for (const [engelska, svenska] of Object.entries(sidor)) {
        const sida = forsta(nod, engelska)
        const stil = attribut(sida, 'style')
        if (stil && stil !== 'none') {
          ram[svenska] = true
          farg = farg || argbTillHex(attribut(forsta(sida, 'color'), 'rgb'))
        }
      }
      kanter.push({ ram, farg })
    }
  }

  const xfNoder = []
  const cellXfs = hitta(rot, 'cellXfs')
  if (cellXfs) {
    for (const nod of barn(cellXfs, 'xf')) xfNoder.push(nod)
  }

  const nycklar = []
  const kanda = new Map()
  let antal = 0

  for (const xf of xfNoder) {
    const stil = {}
    const fontId = Number(attribut(xf, 'fontId') ?? 0)
    const font = fonter[fontId]
    if (font?.fet) stil.fet = true
    if (font?.kursiv) stil.kursiv = true
    if (font?.understruken) stil.understruken = true
    if (font?.genomstruken) stil.genomstruken = true
    // Calibri 11 är Excels standard och ska inte bli en egen stil för varje
    // cell; bara avvikande teckensnitt och storlekar sparas.
    if (font?.storlek && font.storlek !== 11) stil.storlek = font.storlek
    if (font?.farg) stil.farg = font.farg
    if (font?.teckensnitt && font.teckensnitt !== 'Calibri') {
      stil.teckensnitt = font.teckensnitt
    }

    const fillId = Number(attribut(xf, 'fillId') ?? 0)
    if (fyllningar[fillId]) stil.bakgrund = fyllningar[fillId]

    const borderId = Number(attribut(xf, 'borderId') ?? 0)
    const kant = kanter[borderId]
    if (kant && Object.keys(kant.ram).length) {
      stil.ram = kant.ram
      if (kant.farg) stil.ramfarg = kant.farg
    }

    const al = forsta(xf, 'alignment')
    const horisontell = String(attribut(al, 'horizontal') ?? '').toLowerCase()
    const justering = JUSTERINGAR[horisontell]
    if (justering) stil.justering = justering
    if (String(attribut(al, 'wrapText') ?? '') === '1') stil.radbrytning = true

    const numFmtId = Number(attribut(xf, 'numFmtId') ?? 0)
    const nummerformat = nummerformatFor(numFmtId, egna)
    if (nummerformat) stil.nummerformat = nummerformat

    if (Object.keys(stil).length === 0) {
      nycklar.push(undefined)
      continue
    }

    const json = JSON.stringify(stil)
    let nyckel = kanda.get(json)
    if (!nyckel) {
      nyckel = `s${++antal}`
      kanda.set(json, nyckel)
      format[nyckel] = stil
    }
    nycklar.push(nyckel)
  }

  // Differentialformat: det villkorsstyrd formatering pekar på med dxfId.
  const dxfer = []
  const dxfNoder = hitta(rot, 'dxfs')
  if (dxfNoder) {
    for (const nod of barn(dxfNoder, 'dxf')) {
      const pf = forsta(forsta(nod, 'fill'), 'patternFill')
      const bakgrund = pf
        ? argbTillHex(attribut(forsta(pf, 'bgColor'), 'rgb')) ??
          argbTillHex(attribut(forsta(pf, 'fgColor'), 'rgb'))
        : null
      const font = forsta(nod, 'font')
      dxfer.push({ bakgrund, farg: font ? fargAv(font) : null })
    }
  }

  return {
    format,
    dxfer,
    argbTillHex,
    stilFor(index) {
      if (!Number.isInteger(index) || index < 0 || index >= nycklar.length) return undefined
      return nycklar[index]
    },
  }
}

export function kolumnTillNummer(kolumn) {
  const text = String(kolumn).toUpperCase()
  if (!/^[A-Z]{1,3}$/.test(text)) return 0
  let tal = 0
  for (const tecken of text) tal = tal * 26 + (tecken.charCodeAt(0) - 64)
  return tal >= 1 && tal <= MAX_KOLUMN ? tal : 0
}

export function nummerTillKolumn(nummer) {
  let n = Number(nummer)
  if (!Number.isInteger(n) || n < 1 || n > MAX_KOLUMN) return ''
  let ut = ''
  while (n > 0) {
    const rest = (n - 1) % 26
    ut = String.fromCharCode(65 + rest) + ut
    n = Math.floor((n - 1) / 26)
  }
  return ut
}

export function tolkaReferens(referens) {
  if (typeof referens !== 'string') return null
  const traff = referens.trim().match(/^\$?([A-Za-z]{1,3})\$?(\d+)$/)
  if (!traff) return null
  const kol = kolumnTillNummer(traff[1])
  const rad = Number(traff[2])
  if (!kol || !Number.isInteger(rad) || rad < 1 || rad > MAX_RAD) return null
  return { kol, rad }
}

function normaliseraReferens(referens) {
  const p = tolkaReferens(referens)
  if (!p) return String(referens).trim().toUpperCase()
  return `${nummerTillKolumn(p.kol)}${p.rad}`
}

// Gör en formel kanonisk: engelska funktionsnamn, kommatecken som
// argumentavgränsare och inget inledande likhetstecken. Semikolon inuti
// matriskonstanter {1,2;3,4} lämnas som radavgränsare.
export function kanoniskFormel(formel) {
  if (typeof formel !== 'string') return ''
  let text = formel.trim()
  if (text.startsWith('=')) text = text.slice(1)

  let ut = ''
  let i = 0
  let klammer = 0
  while (i < text.length) {
    const tecken = text[i]

    if (tecken === '"') {
      ut += tecken
      i++
      while (i < text.length) {
        ut += text[i]
        if (text[i] === '"') {
          if (text[i + 1] === '"') {
            ut += text[i + 1]
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      continue
    }

    // Citatteckenade bladnamn är inte uttryck; lämna dem orörda.
    if (tecken === "'") {
      ut += tecken
      i++
      while (i < text.length) {
        ut += text[i]
        if (text[i] === "'") {
          if (text[i + 1] === "'") {
            ut += text[i + 1]
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      continue
    }

    // Tilläggsprefix som _xlfn. och _xlws. hör inte till det kanoniska namnet.
    if (tecken === '_') {
      const traff = text.slice(i).match(/^_xlfn\._xlws\.|^_xlfn\.|^_xlws\./i)
      if (traff) {
        i += traff[0].length
        continue
      }
    }

    if (tecken === '{') klammer++
    else if (tecken === '}') klammer = Math.max(0, klammer - 1)

    if (tecken === ';' && klammer === 0) ut += ','
    else ut += tecken
    i++
  }
  return ut
}

// Justerar relativa A1-referenser i en delad formel. Absoluta delar ($)
// lämnas orörda. Strängar och citatteckenade bladnamn hoppas över.
export function justeraFormel(formel, deltaRad, deltaKol) {
  if (!formel || (deltaRad === 0 && deltaKol === 0)) return formel

  let ut = ''
  let i = 0
  let hakparentes = 0
  while (i < formel.length) {
    const tecken = formel[i]

    if (tecken === '"') {
      ut += tecken
      i++
      while (i < formel.length) {
        ut += formel[i]
        if (formel[i] === '"') {
          if (formel[i + 1] === '"') {
            ut += formel[i + 1]
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      continue
    }

    if (tecken === "'") {
      ut += tecken
      i++
      while (i < formel.length) {
        ut += formel[i]
        if (formel[i] === "'") {
          if (formel[i + 1] === "'") {
            ut += formel[i + 1]
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      continue
    }

    if (tecken === '[') hakparentes++
    else if (tecken === ']') hakparentes = Math.max(0, hakparentes - 1)

    const forra = i > 0 ? formel[i - 1] : ''
    if (hakparentes === 0 && !/[A-Za-z0-9_.\]]/.test(forra)) {
      const traff = formel.slice(i).match(/^(\$?)([A-Za-z]{1,3})(\$?)(\d+)/)
      if (traff) {
        const slut = i + traff[0].length
        const nasta = slut < formel.length ? formel[slut] : ''
        const kol = kolumnTillNummer(traff[2])
        const rad = Number(traff[4])

        // Funktionsnamn som LOG10( ska inte tolkas som en referens.
        if (
          kol &&
          rad >= 1 &&
          rad <= MAX_RAD &&
          nasta !== '(' &&
          !/[A-Za-z0-9_.]/.test(nasta)
        ) {
          let radUt = rad
          let kolUt = kol
          if (!traff[3]) radUt = rad + deltaRad
          if (!traff[1]) kolUt = kol + deltaKol

          if (radUt >= 1 && radUt <= MAX_RAD && kolUt >= 1 && kolUt <= MAX_KOLUMN) {
            ut += `${traff[1]}${nummerTillKolumn(kolUt)}${traff[3]}${radUt}`
            i = slut
            continue
          }
        }
      }
    }

    ut += tecken
    i++
  }

  return ut
}

function lasBlad(data, delade, format, raknare = { antal: 0, tak: Infinity }) {
  const rot = tolkaXml(avkodaXml(data))
  const ark = forsta(rot, 'worksheet') ?? hitta(rot, 'worksheet') ?? rot
  const sheetData = forsta(ark, 'sheetData') ?? ark

  const celler = {}
  const radhojder = {}
  const doldaRader = []
  let storstaRad = 0
  let storstaKolumn = 0

  const uppdatera = (referens) => {
    const p = tolkaReferens(referens)
    if (!p) return
    if (p.rad > storstaRad) storstaRad = p.rad
    if (p.kol > storstaKolumn) storstaKolumn = p.kol
  }

  const dimension = forsta(ark, 'dimension')
  const dimensionRef = attribut(dimension, 'ref')
  if (dimensionRef) {
    for (const del of String(dimensionRef).split(':')) uppdatera(del)
  }

  // Delade formler: ledaren sparas med sin formel, följarna får justerade
  // kopior när hela bladet är läst (de kan i teorin komma före ledaren).
  const deladeLedare = new Map()
  const vantande = []

  let forraRad = 0
  for (const radNod of barn(sheetData, 'row')) {
    const rAttribut = Number(attribut(radNod, 'r'))
    const radNr =
      Number.isInteger(rAttribut) && rAttribut >= 1 && rAttribut <= MAX_RAD
        ? rAttribut
        : forraRad + 1
    forraRad = radNr
    if (radNr > storstaRad) storstaRad = radNr

    // ht anges i punkter; ting lagrar radhöjder i pixlar (96 dpi).
    const hojd = Number(attribut(radNod, 'ht'))
    if (Number.isFinite(hojd) && hojd > 0) {
      radhojder[String(radNr)] = Math.round(hojd / 0.75)
    }
    if (sant(attribut(radNod, 'hidden')) && doldaRader.length < 100_000) doldaRader.push(radNr)

    let forraKolumn = 0
    for (const c of barn(radNod, 'c')) {
      const ref = attribut(c, 'r')
      let position = ref ? tolkaReferens(ref) : null
      if (!position) {
        position = { kol: forraKolumn + 1, rad: radNr }
        if (position.kol > MAX_KOLUMN) continue
      }
      forraKolumn = position.kol
      if (position.rad > storstaRad) storstaRad = position.rad
      if (position.kol > storstaKolumn) storstaKolumn = position.kol

      const a1 = `${nummerTillKolumn(position.kol)}${position.rad}`

      let formel
      let vantandePost = null
      const fNod = forsta(c, 'f')
      if (fNod) {
        const text = kanoniskFormel(fNod.text)
        const typ = attribut(fNod, 't')
        const si = attribut(fNod, 'si')

        if (typ === 'shared' && si !== undefined) {
          const nyckel = String(si)
          if (text !== '') {
            deladeLedare.set(nyckel, {
              formel: text,
              kol: position.kol,
              rad: position.rad,
            })
            formel = text
          } else {
            vantandePost = { cell: null, nyckel, kol: position.kol, rad: position.rad }
            vantande.push(vantandePost)
          }
        } else {
          formel = text
        }
      }

      const typ = attribut(c, 't') ?? 'n'
      const vNod = forsta(c, 'v')
      const vText = vNod ? vNod.text : undefined
      let varde
      let harVarde = false

      if (typ === 's') {
        if (vText !== undefined) {
          const index = Number.parseInt(vText.trim(), 10)
          varde = Number.isInteger(index) ? (delade[index] ?? '') : ''
          harVarde = true
        }
      } else if (typ === 'str') {
        if (vText !== undefined) {
          varde = vText
          harVarde = true
        }
      } else if (typ === 'inlineStr') {
        const is = forsta(c, 'is')
        if (is) {
          varde = textAvRika(is)
          harVarde = true
        } else if (vText !== undefined) {
          varde = vText
          harVarde = true
        }
      } else if (typ === 'b') {
        if (vText !== undefined) {
          const text = vText.trim().toLowerCase()
          varde = text === '1' || text === 'true'
          harVarde = true
        }
      } else if (typ === 'e') {
        if (vText !== undefined) {
          varde = { e: vText.trim() }
          harVarde = true
        }
      } else if (typ === 'd') {
        if (vText !== undefined) {
          varde = vText.trim()
          harVarde = true
        }
      } else {
        if (vText !== undefined && vText.trim() !== '') {
          const tal = Number(vText.trim())
          varde = Number.isFinite(tal) ? tal : vText
          harVarde = true
        }
      }

      const stilIndex = attribut(c, 's')
      const stil =
        stilIndex === undefined ? undefined : format.stilFor(Number.parseInt(stilIndex, 10))

      if (harVarde || formel !== undefined || stil !== undefined || vantandePost) {
        raknare.antal += 1
        if (raknare.antal > raknare.tak) {
          throw Object.assign(
            new Error(`Filen har fler än ${raknare.tak} celler, vilket är mer än ting klarar`),
            { status: 413 },
          )
        }
        const cell = {}
        if (harVarde) cell.v = varde
        if (formel !== undefined) cell.f = formel
        if (stil !== undefined) cell.stil = stil
        celler[a1] = cell
        if (vantandePost) vantandePost.cell = cell
      }
    }
  }

  for (const vante of vantande) {
    const ledare = deladeLedare.get(vante.nyckel)
    if (!ledare || !vante.cell) continue
    vante.cell.f = justeraFormel(
      ledare.formel,
      vante.rad - ledare.rad,
      vante.kol - ledare.kol,
    )
  }

  // Sammanfogningar påverkar använd områdesstorlek.
  const sammanfogade = []
  const mergeCells = forsta(ark, 'mergeCells')
  if (mergeCells) {
    for (const nod of barn(mergeCells, 'mergeCell')) {
      const ref = attribut(nod, 'ref')
      if (!ref) continue
      const delar = String(ref).split(':')
      const fran = normaliseraReferens(delar[0])
      const till = delar[1] ? normaliseraReferens(delar[1]) : fran
      for (const del of delar) uppdatera(del)
      sammanfogade.push({ fran, till })
    }
  }

  const fruset = { rader: 0, kolumner: 0 }
  const pane = hitta(ark, 'pane')
  if (pane) {
    const tillstand = String(attribut(pane, 'state') ?? '').toLowerCase()
    if (tillstand === 'frozen' || tillstand === 'frozensplit') {
      const ySplit = Number(attribut(pane, 'ySplit') ?? 0)
      const xSplit = Number(attribut(pane, 'xSplit') ?? 0)
      fruset.rader = Number.isFinite(ySplit) ? Math.max(0, Math.trunc(ySplit)) : 0
      fruset.kolumner = Number.isFinite(xSplit) ? Math.max(0, Math.trunc(xSplit)) : 0
    }
  }

  const rader = Math.max(1000, storstaRad)
  const kolumner = Math.max(26, storstaKolumn)

  const kolumnbredder = {}
  const doldaKolumner = []
  const doldaBredder = {}
  const cols = forsta(ark, 'cols')
  // Varje <col> täcker ett intervall, och intervallen får överlappa. Utan
  // tak blir arbetet antal noder × 16 384 kolumner, och doldaKolumner växer
  // obegränsat (jämför radernas tak på 100 000 längre upp). Taket ligger
  // långt över vad verkliga filer behöver: 16 384 kolumner är ett helt ark.
  const MAX_KOLUMNVARV = 1_000_000
  let kolumnvarv = 0
  if (cols) {
    for (const nod of barn(cols, 'col')) {
      if (kolumnvarv >= MAX_KOLUMNVARV) break
      const min = Number(attribut(nod, 'min'))
      const max = Number(attribut(nod, 'max'))
      if (!Number.isInteger(min) || min < 1) continue
      const slut = Math.min(Number.isInteger(max) && max >= min ? max : min, kolumner)
      const dold = sant(attribut(nod, 'hidden'))
      const bredd = Number(attribut(nod, 'width'))
      const verklig = Number.isFinite(bredd) && bredd > 0 ? Math.round(bredd * 7 + 5) : null
      let pixlar
      if (dold) pixlar = 0
      else if (verklig !== null) pixlar = verklig
      else continue

      for (let k = min; k <= slut && kolumnvarv < MAX_KOLUMNVARV; k++) {
        kolumnvarv += 1
        kolumnbredder[nummerTillKolumn(k)] = pixlar
        // En dold kolumn är dold, inte smal: den verkliga bredden följer
        // med vid sidan om, så att kolumnen får den tillbaka när den visas.
        if (dold) {
          if (doldaKolumner.length < 16_384) doldaKolumner.push(k)
          if (verklig !== null && sant(attribut(nod, 'customWidth'))) {
            doldaBredder[nummerTillKolumn(k)] = verklig
          }
        }
      }
    }
  }

  const skydd = forsta(ark, 'sheetProtection')
  const skyddat = Boolean(skydd) && sant(attribut(skydd, 'sheet'))

  return {
    celler,
    rader,
    kolumner,
    kolumnbredder,
    radhojder,
    fruset,
    sammanfogade,
    doldaRader,
    doldaKolumner,
    doldaBredder,
    skyddat,
    villkor: lasVillkor(ark, format),
    valideringar: lasValideringar(ark),
  }
}

function omradeAvSqref(text) {
  const delar = String(text ?? '').trim().replace(/\$/g, '').toUpperCase().split(':')
  const fran = tolkaReferens(delar[0] ?? '')
  const till = tolkaReferens(delar[1] ?? delar[0] ?? '')
  if (!fran || !till) return null
  return {
    start: { rad: Math.min(fran.rad, till.rad), kol: Math.min(fran.kol, till.kol) },
    slut: { rad: Math.max(fran.rad, till.rad), kol: Math.max(fran.kol, till.kol) },
  }
}

function omradeText(o) {
  return `${nummerTillKolumn(o.start.kol)}${o.start.rad}:${nummerTillKolumn(o.slut.kol)}${o.slut.rad}`
}

// Ett villkorsvärde i filen är en formel: ett tal, en citerad text eller
// något mer avancerat. ting förstår de två första.
function villkorsvarde(text) {
  const rent = String(text ?? '').trim()
  if (rent === '') return undefined
  const citerad = /^"((?:[^"]|"")*)"$/.exec(rent)
  if (citerad) return citerad[1].replace(/""/g, '"')
  const tal = Number(rent)
  return Number.isFinite(tal) ? tal : undefined
}

const CELLIS = {
  greaterThan: 'storre',
  lessThan: 'mindre',
  equal: 'lika',
  between: 'mellan',
  greaterThanOrEqual: 'storreLika',
  lessThanOrEqual: 'mindreLika',
  notEqual: 'inteLika',
}

// Villkorsstyrd formatering: de regeltyper ting kan visa läses in, övriga
// (ikoner, datastaplar) hoppas över.
function lasVillkor(ark, format) {
  const ut = []
  for (const grupp of barn(ark, 'conditionalFormatting')) {
    const omraden = String(attribut(grupp, 'sqref') ?? '')
      .split(/\s+/)
      .map(omradeAvSqref)
      .filter(Boolean)
    if (!omraden.length) continue

    for (const regelNod of barn(grupp, 'cfRule')) {
      const typ = attribut(regelNod, 'type')
      const dxf = format.dxfer?.[Number(attribut(regelNod, 'dxfId'))] ?? {}
      const formler = barn(regelNod, 'formula').map((nod) => nod.text)
      let regel = null

      if (typ === 'expression' && formler[0]) {
        regel = { typ: 'formel', varde: formler[0] }
      } else if (typ === 'cellIs') {
        const egen = CELLIS[attribut(regelNod, 'operator')]
        const varde = villkorsvarde(formler[0])
        if (egen && varde !== undefined) {
          regel = { typ: egen, varde }
          if (egen === 'mellan') {
            const varde2 = villkorsvarde(formler[1])
            if (varde2 === undefined) regel = null
            else regel.varde2 = varde2
          }
        }
      } else if (typ === 'containsText') {
        const text = attribut(regelNod, 'text')
        if (text) regel = { typ: 'textInnehaller', varde: text }
      } else if (typ === 'containsBlanks') {
        regel = { typ: 'tom' }
      } else if (typ === 'notContainsBlanks') {
        regel = { typ: 'inteTom' }
      } else if (typ === 'colorScale') {
        const farger = barn(forsta(regelNod, 'colorScale'), 'color')
          .map((nod) => format.argbTillHex?.(attribut(nod, 'rgb')) ?? null)
        regel = { typ: 'fargskala' }
        if (farger[0]) regel.fargMin = farger[0]
        if (farger.at(-1) && farger.length > 1) regel.fargMax = farger.at(-1)
      }
      if (!regel) continue
      if (regel.typ !== 'fargskala') {
        if (dxf.bakgrund) regel.bakgrund = dxf.bakgrund
        if (dxf.farg) regel.farg = dxf.farg
        // En regel utan synlig effekt i ting vore bara förvirrande.
        if (!regel.bakgrund && !regel.farg) continue
      }
      for (const omrade of omraden) {
        if (ut.length >= 500) return ut
        ut.push({ id: `v${ut.length + 1}`, omrade: omradeText(omrade), ...regel })
      }
    }
  }
  return ut
}

// Datavalidering av typen lista. Värdena står antingen i filen ("a,b,c")
// eller i ett cellområde som slås upp när alla blad är lästa.
function lasValideringar(ark) {
  const ut = []
  const behallare = forsta(ark, 'dataValidations')
  if (!behallare) return ut
  for (const nod of barn(behallare, 'dataValidation')) {
    const typ = attribut(nod, 'type')
    const formel = String(forsta(nod, 'formula1')?.text ?? '').trim()
    const omraden = String(attribut(nod, 'sqref') ?? '')
      .split(/\s+/)
      .map(omradeAvSqref)
      .filter(Boolean)
    if (!formel || !omraden.length) continue
    if (typ === 'custom') {
      ut.push({ omraden, formel })
      continue
    }
    if (typ === 'decimal' && (attribut(nod, 'operator') ?? 'between') === 'between') {
      const min = Number(formel)
      const max = Number(forsta(nod, 'formula2')?.text)
      if (Number.isFinite(min) && Number.isFinite(max)) ut.push({ omraden, min, max })
      continue
    }
    if (typ !== 'list') continue
    const citerad = /^"((?:[^"]|"")*)"$/.exec(formel)
    if (citerad) {
      const varden = citerad[1].replace(/""/g, '"').split(',').map((v) => v.trim()).filter(Boolean)
      if (varden.length) ut.push({ omraden, varden })
    } else {
      ut.push({ omraden, kalla: formel.replace(/^=/, '') })
    }
  }
  return ut
}

const MAX_VALIDERADE_CELLER = 50_000

function anvandValideringar(blad, namngivna) {
  const bladAv = (namn) => blad.find((b) => b.namn === namn) ?? null

  const vardenFran = (kalla, egetBlad) => {
    let text = Object.hasOwn(namngivna, kalla) ? namngivna[kalla] : kalla
    let malBlad = egetBlad
    const medBlad = /^(?:'((?:[^']|'')+)'|([^'!]+))!(.+)$/.exec(text)
    if (medBlad) {
      malBlad = bladAv((medBlad[1] ?? medBlad[2]).replace(/''/g, "'"))
      text = medBlad[3]
    }
    const omrade = omradeAvSqref(text)
    if (!malBlad || !omrade) return []
    const varden = []
    for (let rad = omrade.start.rad; rad <= omrade.slut.rad && varden.length < 200; rad += 1) {
      for (let kol = omrade.start.kol; kol <= omrade.slut.kol && varden.length < 200; kol += 1) {
        const v = malBlad.celler[`${nummerTillKolumn(kol)}${rad}`]?.v
        if (v === null || v === undefined || v === '' || typeof v === 'object') continue
        varden.push(String(v))
      }
    }
    return varden
  }

  let antal = 0
  for (const ettBlad of blad) {
    const valideringar = ettBlad.valideringar ?? []
    delete ettBlad.valideringar
    for (const regel of valideringar) {
      const varden = regel.formel || regel.min !== undefined ? null : (regel.varden ?? vardenFran(regel.kalla, ettBlad))
        .map((v) => v.slice(0, 200))
        .slice(0, 200)
      if (varden?.length === 0) continue
      for (const omrade of regel.omraden) {
        // Hela kolumner förekommer; stanna vid bladets använda rader.
        const sistaRad = Math.min(omrade.slut.rad, ettBlad.rader)
        const sistaKol = Math.min(omrade.slut.kol, ettBlad.kolumner)
        for (let rad = omrade.start.rad; rad <= sistaRad; rad += 1) {
          for (let kol = omrade.start.kol; kol <= sistaKol; kol += 1) {
            if (antal >= MAX_VALIDERADE_CELLER) return
            const ref = `${nummerTillKolumn(kol)}${rad}`
            ettBlad.celler[ref] ??= {}
            let kontroll
            if (regel.formel) {
              const start = regel.omraden[0].start
              try {
                kontroll = { typ: 'formel', formel: flyttaFormel(regel.formel, rad - start.rad, kol - start.kol) }
              } catch { continue }
            } else if (varden) kontroll = { typ: 'lista', varden }
            else kontroll = { typ: 'intervall', min: regel.min, max: regel.max }
            ettBlad.celler[ref].validering = kontroll
            antal += 1
          }
        }
      }
    }
  }
}

export function lasXlsx(buffer, { maxCeller = Infinity } = {}) {
  const raknare = { antal: 0, tak: maxCeller }
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError('lasXlsx väntar sig en Buffer')
  }

  const poster = lasZip(buffer)
  const innehall = lasInnehallstyper(poster)
  const arbetsbok = hittaArbetsbok(poster, innehall)
  const arbetsbokData = lasPost(poster, arbetsbok)
  if (!arbetsbokData) {
    throw new Error('Hittar ingen arbetsbok i xlsx-filen')
  }

  const wbRot = tolkaXml(avkodaXml(arbetsbokData))
  const wbPr = hitta(wbRot, 'workbookPr')
  const datum1904 = sant(attribut(wbPr, 'date1904'))

  const relationer = lasRelationer(poster, relsSokvag(arbetsbok))
  const arbetskatalog = katalog(arbetsbok)
  const standardDel = (namn) => (arbetskatalog ? `${arbetskatalog}/${namn}` : namn)
  const deladeDel = delViaRelation(
    relationer,
    arbetsbok,
    '/sharedStrings',
    standardDel('sharedStrings.xml'),
  )
  const stilDel = delViaRelation(relationer, arbetsbok, '/styles', standardDel('styles.xml'))

  const delade = lasDeladeStrangar(poster, deladeDel)
  const format = lasFormat(poster, stilDel)

  const kalkylbladsDelar = []
  for (const [del, typ] of innehall.over) {
    if (typ.endsWith('spreadsheetml.worksheet+xml')) kalkylbladsDelar.push(del)
  }

  const blad = []
  const bladNoder = []
  const sheets = hitta(wbRot, 'sheets')
  if (sheets) {
    for (const nod of barn(sheets, 'sheet')) bladNoder.push(nod)
  }

  for (let index = 0; index < bladNoder.length; index++) {
    const nod = bladNoder[index]
    const namn = attribut(nod, 'name') ?? ''
    const sheetId = attribut(nod, 'sheetId') ?? ''
    const rid = attribut(nod, 'id')

    let del = null
    if (rid !== undefined) {
      const rel = relationer.find((r) => r.id === rid && !r.extern)
      if (rel?.mal) del = malTillDel(rel.mal, katalog(arbetsbok))
    }
    if (!del || !lasPost(poster, del)) {
      // Reservvägar om relationen är trasig: innehållstyper eller sheetN.xml.
      if (kalkylbladsDelar[index] && lasPost(poster, kalkylbladsDelar[index])) {
        del = kalkylbladsDelar[index]
      } else {
        const kandidat = normaliseraDel(
          `${katalog(arbetsbok)}/worksheets/sheet${sheetId || index + 1}.xml`,
        )
        del = lasPost(poster, kandidat) ? kandidat : null
      }
    }

    if (!del) {
      throw new Error(`Hittar inte kalkylbladet "${namn || sheetId || index + 1}" i xlsx-filen`)
    }

    const data = lasPost(poster, del)
    if (!data) {
      throw new Error(`Kalkylbladet "${namn}" är tomt eller saknas`)
    }

    const laset = lasBlad(data, delade, format, raknare)
    const ritning = delViaRelation(lasRelationer(poster, relsSokvag(del)), del, '/drawing', null)
    if (ritning) {
      const relationer = lasRelationer(poster, relsSokvag(ritning))
      for (const rel of relationer.filter(r => !r.extern && r.typ.endsWith('/chart')).slice(0, 50)) {
        const data = lasPost(poster, malTillDel(rel.mal, katalog(ritning)))
        if (!data) continue
        const diagram = lasDiagram(data, namn, omradeAvSqref)
        if (!diagram) continue
        laset.diagram ??= []
        laset.diagram.push({ id: 'd' + (laset.diagram.length + 1), ...diagram })
      }
    }
    blad.push({ namn, ...laset })
  }

  const namngivna = {}
  const definedNames = hitta(wbRot, 'definedNames')
  if (definedNames) {
    for (const nod of barn(definedNames, 'definedName')) {
      const namn = attribut(nod, 'name')
      if (!namn) continue
      // Inbyggda namn (_xlnm.Print_Area, _xlnm._FilterDatabase …) är inte
      // användarens namngivna områden. Utskriftsområdet tas om hand för sig.
      if (namn.startsWith('_xlnm.')) {
        const index = Number(attribut(nod, 'localSheetId'))
        if (namn === '_xlnm.Print_Area' && Number.isInteger(index) && blad[index]) {
          const omrade = omradeAvSqref(nod.text.trim().split(',')[0].replace(/^.*!/, ''))
          if (omrade) blad[index].utskriftsomrade = omrade
        }
        continue
      }
      if (sant(attribut(nod, 'hidden'))) continue
      namngivna[namn] = nod.text.trim()
    }
  }

  anvandValideringar(blad, namngivna)

  return {
    titel: lasTitel(poster),
    datum1904,
    blad,
    format: format.format,
    namngivna,
  }
}
