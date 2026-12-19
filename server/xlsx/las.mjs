// Läser en .xlsx-fil (Office Open XML) ur en Buffer och bygger den interna
// arbetsboksmodellen. Allt är ren Node: zip och XML kommer från grannfilerna.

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

function nummerformatFor(id, egna) {
  if (egna.has(id)) {
    const kod = egna.get(id)
    if (!kod || kod.trim().toLowerCase() === 'general') return undefined
    return kod
  }
  return BYGGDA_NUMMERFORMAT.get(id)
}

function lasFormat(poster, del) {
  const format = {}
  const tomt = { format, stilFor: () => undefined }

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

  return {
    format,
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

function lasBlad(data, delade, format) {
  const rot = tolkaXml(avkodaXml(data))
  const ark = forsta(rot, 'worksheet') ?? hitta(rot, 'worksheet') ?? rot
  const sheetData = forsta(ark, 'sheetData') ?? ark

  const celler = {}
  const radhojder = {}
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
  const cols = forsta(ark, 'cols')
  if (cols) {
    for (const nod of barn(cols, 'col')) {
      const min = Number(attribut(nod, 'min'))
      const max = Number(attribut(nod, 'max'))
      if (!Number.isInteger(min) || min < 1) continue
      const slut = Math.min(Number.isInteger(max) && max >= min ? max : min, kolumner)
      const dold = sant(attribut(nod, 'hidden'))
      const bredd = Number(attribut(nod, 'width'))
      let pixlar
      if (dold) pixlar = 0
      else if (Number.isFinite(bredd) && bredd > 0) pixlar = Math.round(bredd * 7 + 5)
      else continue

      for (let k = min; k <= slut; k++) {
        kolumnbredder[nummerTillKolumn(k)] = pixlar
      }
    }
  }

  return {
    celler,
    rader,
    kolumner,
    kolumnbredder,
    radhojder,
    fruset,
    sammanfogade,
  }
}

export function lasXlsx(buffer) {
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

    const laset = lasBlad(data, delade, format)
    blad.push({ namn, ...laset })
  }

  const namngivna = {}
  const definedNames = hitta(wbRot, 'definedNames')
  if (definedNames) {
    for (const nod of barn(definedNames, 'definedName')) {
      const namn = attribut(nod, 'name')
      if (!namn) continue
      namngivna[namn] = nod.text.trim()
    }
  }

  return {
    titel: lasTitel(poster),
    datum1904,
    blad,
    format: format.format,
    namngivna,
  }
}
