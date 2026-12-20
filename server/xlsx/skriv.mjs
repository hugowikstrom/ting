import { skrivDiagram } from './diagram.mjs'
// Skriver en .xlsx-fil (Office Open XML) från tings arbetsboksmodell.
// Allt är ren Node: XML byggs för hand och zip-arkivet skrivs av grannfilen.
// Modellen är densamma som lasXlsx returnerar:
//
//   { titel, datum1904,
//     blad: [{ namn, celler, rader, kolumner, kolumnbredder, radhojder,
//              fruset: { rader, kolumner }, sammanfogade: [{ fran, till }] }],
//     format: { s1: { fet, kursiv, understruken, justering, nummerformat } },
//     namngivna: { Namn: 'Blad1!$A$1:$B$2' } }
//
// Cellerna är { v?, f?, stil? } där f är kanonisk formel med ledande '='.
// Värdetypen är number | string | boolean | null | { e: '#REF!' }.

import { skrivZip } from '../ooxml/zip-skriv.mjs'
import { tolkaReferens, nummerTillKolumn, kolumnTillNummer } from './las.mjs'

const MAX_BLAD = 500
const MAX_CELLER = 200_000
const MAX_FORMEL = 8192
const MAX_STRANG = 32767
const MAX_RAD = 1_048_576
const MAX_KOLUMN = 16_384

const FELVARDEN = new Set([
  '#NULL!',
  '#DIV/0!',
  '#VALUE!',
  '#REF!',
  '#NAME?',
  '#NUM!',
  '#N/A',
  '#GETTING_DATA',
  '#SPILL!',
  '#CALC!',
  '#FIELD!',
  '#BLOCKED!',
  '#CONNECT!',
  '#UNKNOWN!',
  '#BUSY!',
  '#PYTHON!',
])

const FARLIGA_NYCKLAR = new Set(['__proto__', 'constructor', 'prototype'])

const BYGGDA_NUMMERFORMAT = new Map([
  ['General', 0],
  ['0.00', 2],
  ['#,##0', 3],
  ['#,##0.00', 4],
  ['0%', 9],
  ['0.00%', 10],
  // ting använder "datum" som portabel beteckning för inbyggt datumformat.
  ['datum', 14],
])

const HORISONTAL = {
  vanster: 'left',
  center: 'center',
  hoger: 'right',
}

const OGILTIGA_XML_TECKEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g
const ENSAMMA_SURROGAT = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g
const OGILTIGA_BLADTECKEN = /[\[\]:*?/\\]/g

const XMLDEKL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'

function renText(varde) {
  return String(varde).replace(ENSAMMA_SURROGAT, '�').replace(OGILTIGA_XML_TECKEN, '')
}

function esc(varde) {
  return renText(varde)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function arObjekt(varde) {
  return varde !== null && typeof varde === 'object' && !Array.isArray(varde)
}

// Bladnamn får vara högst 31 tecken och får inte innehålla []:*?/\
function normaliseraBladnamn(namn, index) {
  let text = typeof namn === 'string' ? namn : ''
  text = renText(text).replace(OGILTIGA_BLADTECKEN, '_').trim()
  if (!text) text = `Blad${index + 1}`

  const tecken = Array.from(text)
  if (tecken.length > 31) text = tecken.slice(0, 31).join('')
  return text
}

function unikaBladnamn(blad) {
  const anvanda = new Set()
  return blad.map((ettBlad, index) => {
    const bas = normaliseraBladnamn(ettBlad?.namn, index)
    let namn = bas
    let nummer = 1
    while (anvanda.has(namn.toLowerCase())) {
      nummer++
      const tillagg = ` (${nummer})`
      const tecken = Array.from(bas)
      namn = `${tecken.slice(0, Math.max(0, 31 - tillagg.length)).join('')}${tillagg}`
    }
    anvanda.add(namn.toLowerCase())
    return namn
  })
}

// Formatregistret blir en cellXfs-lista. Index 0 är standardstilen.
function byggStilar(format) {
  const kalla = arObjekt(format) ? format : {}
  const fonter = []
  const fontNycklar = new Map()
  const numFmtNoder = []
  const egnaNumFmt = new Map()
  const xfNoder = []
  const indexFor = new Map()

  const fyllningar = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>']
  const fillNycklar = new Map()
  const kanter = ['<border><left/><right/><top/><bottom/><diagonal/></border>']
  const borderNycklar = new Map()

  function fontIndex(stil) {
    const nyckel = JSON.stringify([
      stil.fet ? 1 : 0,
      stil.kursiv ? 1 : 0,
      stil.understruken ? 1 : 0,
      stil.genomstruken ? 1 : 0,
      stil.storlek ?? 11,
      stil.farg ?? '',
      stil.teckensnitt ?? 'Calibri',
    ])
    if (fontNycklar.has(nyckel)) return fontNycklar.get(nyckel)
    const index = fonter.length
    fonter.push(stil)
    fontNycklar.set(nyckel, index)
    return index
  }

  function fillIndex(farg) {
    if (!farg || !/^#[0-9a-f]{6}$/i.test(farg)) return 0
    if (fillNycklar.has(farg)) return fillNycklar.get(farg)
    const index = fyllningar.length
    fyllningar.push(
      `<fill><patternFill patternType="solid"><fgColor rgb="FF${farg.slice(1).toUpperCase()}"/><bgColor indexed="64"/></patternFill></fill>`,
    )
    fillNycklar.set(farg, index)
    return index
  }

  function borderIndex(ram, farg = '#000000') {
    if (!ram || !Object.keys(ram).length) return 0
    const nyckel = `${JSON.stringify(ram)}|${farg}`
    if (borderNycklar.has(nyckel)) return borderNycklar.get(nyckel)
    const sidor = { vanster: 'left', hoger: 'right', topp: 'top', botten: 'bottom' }
    const delar = []
    for (const [svensk, engelsk] of Object.entries(sidor)) {
      if (!ram[svensk]) {
        delar.push(`<${engelsk}/>`)
      } else {
        delar.push(`<${engelsk} style="thin"><color rgb="FF${String(farg).replace('#', '').toUpperCase()}"/></${engelsk}>`)
      }
    }
    const index = kanter.length
    kanter.push(`<border>${delar.join('')}<diagonal/></border>`)
    borderNycklar.set(nyckel, index)
    return index
  }

  // ting lagrar "#,##0.00 kr"; i filen måste enheten stå inom citattecken,
  // annars är koden ogiltig och andra program släpper hela formatet.
  function filkod(kod) {
    if (/["\\\[]/.test(kod)) return kod
    const enhet = /^([#0?,.]*[#0?])(\s*[^\d#0?,.;%@*_\s][^;]*)$/.exec(kod)
    return enhet ? `${enhet[1]}"${enhet[2]}"` : kod
  }

  function numFmtIndex(ursprunglig) {
    const kod = filkod(ursprunglig)
    if (BYGGDA_NUMMERFORMAT.has(kod)) return BYGGDA_NUMMERFORMAT.get(kod)
    if (egnaNumFmt.has(kod)) return egnaNumFmt.get(kod)
    const id = 164 + egnaNumFmt.size
    egnaNumFmt.set(kod, id)
    numFmtNoder.push({ id, kod })
    return id
  }

  fontIndex({ fet: false, kursiv: false, understruken: false })
  xfNoder.push({ fontId: 0, numFmtId: 0, justering: null, fillId: 0, borderId: 0, radbrytning: false })

  for (const [nyckel, stil] of Object.entries(kalla)) {
    if (FARLIGA_NYCKLAR.has(nyckel) || !arObjekt(stil)) continue

    const fet = stil.fet === true
    const kursiv = stil.kursiv === true
    const understruken = stil.understruken === true
    const genomstruken = stil.genomstruken === true
    const storlek = Number(stil.storlek)
    const teckensnitt = typeof stil.teckensnitt === 'string' && stil.teckensnitt.trim()
      ? stil.teckensnitt.trim()
      : ''
    const farg = typeof stil.farg === 'string' && /^#[0-9a-f]{6}$/i.test(stil.farg) ? stil.farg : ''
    const justering = HORISONTAL[stil.justering] ? stil.justering : null
    const radbrytning = stil.radbrytning === true
    const nummerformat =
      typeof stil.nummerformat === 'string' && stil.nummerformat.trim()
        ? stil.nummerformat.trim()
        : ''
    const fillId = fillIndex(typeof stil.bakgrund === 'string' ? stil.bakgrund : '')
    const borderId = borderIndex(stil.ram, stil.ramfarg ?? '#000000')

    if (!fet && !kursiv && !understruken && !genomstruken && !storlek && !teckensnitt &&
        !farg && !justering && !radbrytning && !nummerformat && !fillId && !borderId) {
      indexFor.set(nyckel, 0)
      continue
    }

    const fontId = fontIndex({
      fet,
      kursiv,
      understruken,
      genomstruken,
      storlek: Number.isFinite(storlek) && storlek > 0 ? storlek : 11,
      farg,
      teckensnitt: teckensnitt || 'Calibri',
    })
    const numFmtId = nummerformat ? numFmtIndex(nummerformat) : 0
    const index = xfNoder.length
    xfNoder.push({ fontId, numFmtId, justering, fillId, borderId, radbrytning })
    indexFor.set(nyckel, index)
  }

  const numFmts = numFmtNoder.length
    ? `<numFmts count="${numFmtNoder.length}">${numFmtNoder
        .map((post) => `<numFmt numFmtId="${post.id}" formatCode="${esc(post.kod)}"/>`)
        .join('')}</numFmts>`
    : ''

  const fontXml = fonter
    .map((font) => {
      const delar = []
      if (font.fet) delar.push('<b/>')
      if (font.kursiv) delar.push('<i/>')
      if (font.understruken) delar.push('<u/>')
      if (font.genomstruken) delar.push('<strike/>')
      delar.push(`<sz val="${Number(font.storlek) || 11}"/>`)
      if (font.farg) delar.push(`<color rgb="FF${font.farg.slice(1).toUpperCase()}"/>`)
      delar.push(`<name val="${esc(font.teckensnitt || 'Calibri')}"/>`)
      return `<font>${delar.join('')}</font>`
    })
    .join('')

  const xfXml = xfNoder
    .map((xf) => {
      let attribut = `numFmtId="${xf.numFmtId}" fontId="${xf.fontId}" fillId="${xf.fillId}" borderId="${xf.borderId}" xfId="0"`
      if (xf.numFmtId !== 0) attribut += ' applyNumberFormat="1"'
      if (xf.fontId !== 0) attribut += ' applyFont="1"'
      if (xf.fillId !== 0) attribut += ' applyFill="1"'
      if (xf.borderId !== 0) attribut += ' applyBorder="1"'
      if (xf.justering || xf.radbrytning) {
        attribut += ' applyAlignment="1"'
        const al = []
        if (xf.justering) al.push(`horizontal="${HORISONTAL[xf.justering]}"`)
        if (xf.radbrytning) al.push('wrapText="1"')
        return `<xf ${attribut}><alignment ${al.join(' ')}/></xf>`
      }
      return `<xf ${attribut}/>`
    })
    .join('')

  const xml =
    `${XMLDEKL}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    numFmts +
    `<fonts count="${fonter.length}">${fontXml}</fonts>` +
    `<fills count="${fyllningar.length}">${fyllningar.join('')}</fills>` +
    `<borders count="${kanter.length}">${kanter.join('')}</borders>` +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${xfNoder.length}">${xfXml}</cellXfs>` +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '<dxfs count="0"/>' +
    '<tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>' +
    '</styleSheet>'

  return {
    xml,
    indexFor(nyckel) {
      if (typeof nyckel !== 'string') return 0
      return indexFor.get(nyckel) ?? 0
    },
  }
}

function nyDelaStrangar() {
  const index = new Map()
  let antal = 0

  return {
    lagg(text) {
      antal++
      if (index.has(text)) return index.get(text)
      const i = index.size
      index.set(text, i)
      return i
    },
    get antal() {
      return antal
    },
    get unika() {
      return index.size
    },
    xml() {
      const noder = []
      for (const text of index.keys()) {
        noder.push(`<si><t xml:space="preserve">${esc(text)}</t></si>`)
      }
      return (
        `${XMLDEKL}<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"` +
        ` count="${antal}" uniqueCount="${index.size}">${noder.join('')}</sst>`
      )
    },
  }
}

function byggCell(ref, cell, stilIndex, delade, bladNamn) {
  if (!arObjekt(cell)) return null

  let formel = ''
  if (typeof cell.f === 'string' && cell.f.trim()) {
    const text = cell.f.trim()
    formel = text.startsWith('=') ? text.slice(1) : text
    if (formel.length > MAX_FORMEL) {
      throw new Error(
        `Formeln i cell ${ref} på bladet "${bladNamn}" är för lång (högst ${MAX_FORMEL} tecken)`,
      )
    }
  }

  const harVarde = cell.v !== null && cell.v !== undefined
  let typ = ''
  let varde = ''

  if (harVarde) {
    const v = cell.v

    if (typeof v === 'number') {
      if (!Number.isFinite(v)) {
        throw new Error(`Cell ${ref} på bladet "${bladNamn}" har ett ogiltigt tal`)
      }
      varde = String(v)
    } else if (typeof v === 'string') {
      if (v.length > MAX_STRANG) {
        throw new Error(
          `Texten i cell ${ref} på bladet "${bladNamn}" är för lång (högst ${MAX_STRANG} tecken)`,
        )
      }
      if (formel) {
        // Formelns cachade textvärde skrivs som t="str", inte sharedStrings.
        typ = 'str'
        varde = esc(v)
      } else {
        typ = 's'
        varde = String(delade.lagg(v))
      }
    } else if (typeof v === 'boolean') {
      typ = 'b'
      varde = v ? '1' : '0'
    } else if (arObjekt(v) && typeof v.e === 'string') {
      const fel = v.e.trim()
      if (!fel) {
        throw new Error(`Cell ${ref} på bladet "${bladNamn}" har ett tomt felvärde`)
      }
      if (!FELVARDEN.has(fel)) {
        throw new Error(
          `Cell ${ref} på bladet "${bladNamn}" har felvärdet "${fel}", som inte är ett giltigt Excel-fel`,
        )
      }
      typ = 'e'
      varde = esc(fel)
    } else {
      throw new Error(`Cell ${ref} på bladet "${bladNamn}" har en värdetyp som inte stöds`)
    }
  }

  const stil = stilIndex(cell.stil)
  if (!formel && !harVarde && stil === 0) return null

  let attribut = ` r="${ref}"`
  if (stil > 0) attribut += ` s="${stil}"`
  if (typ) attribut += ` t="${typ}"`

  let innehall = ''
  if (formel) innehall += `<f>${esc(formel)}</f>`
  if (harVarde) innehall += `<v>${varde}</v>`

  return `<c${attribut}>${innehall}</c>`
}

function byggKolumner(kolumnbredder, doldaKolumner) {
  const poster = new Map()
  if (arObjekt(kolumnbredder)) {
    for (const [nyckel, varde] of Object.entries(kolumnbredder)) {
      const kol = kolumnTillNummer(String(nyckel).trim().toUpperCase())
      const px = Number(varde)
      if (!kol || !Number.isFinite(px) || poster.has(kol)) continue
      poster.set(kol, { kol, px, dold: false })
    }
  }
  if (Array.isArray(doldaKolumner)) {
    for (const kol of doldaKolumner) {
      if (!Number.isInteger(kol) || kol < 1 || kol > MAX_KOLUMN) continue
      const post = poster.get(kol) ?? { kol, px: null, dold: false }
      post.dold = true
      poster.set(kol, post)
    }
  }
  if (!poster.size) return ''

  const sorterade = [...poster.values()].sort((a, b) => a.kol - b.kol)

  // Slå ihop intilliggande kolumner med samma bredd och synlighet.
  const grupper = []
  for (const post of sorterade) {
    const forra = grupper[grupper.length - 1]
    if (forra && post.kol === forra.max + 1 && post.px === forra.px && post.dold === forra.dold) {
      forra.max = post.kol
    } else {
      grupper.push({ min: post.kol, max: post.kol, px: post.px, dold: post.dold })
    }
  }

  const xml = grupper
    .map((grupp) => {
      const dold = grupp.dold ? ' hidden="1"' : ''
      if (grupp.px === null) {
        return `<col min="${grupp.min}" max="${grupp.max}" width="9.14"${dold}/>`
      }
      if (grupp.px <= 0) {
        return `<col min="${grupp.min}" max="${grupp.max}" width="0" hidden="1" customWidth="1"/>`
      }
      // OOXML-räknar kolumnbredd i tecken; ting lagrar pixlar.
      const bredd = (grupp.px - 5) / 7
      return `<col min="${grupp.min}" max="${grupp.max}" width="${bredd}"${dold} customWidth="1"/>`
    })
    .join('')

  return `<cols>${xml}</cols>`
}

function byggFruset(fruset) {
  const kalla = arObjekt(fruset) ? fruset : {}
  const rader = Number.isInteger(kalla.rader) && kalla.rader > 0 ? Math.min(kalla.rader, MAX_RAD) : 0
  const kolumner =
    Number.isInteger(kalla.kolumner) && kalla.kolumner > 0 ? Math.min(kalla.kolumner, MAX_KOLUMN) : 0

  if (!rader && !kolumner) {
    return '<sheetViews><sheetView workbookViewId="0"/></sheetViews>'
  }

  if (rader && kolumner) {
    const cell = `${nummerTillKolumn(kolumner + 1)}${rader + 1}`
    return (
      '<sheetViews><sheetView workbookViewId="0">' +
      `<pane xSplit="${kolumner}" ySplit="${rader}" topLeftCell="${cell}"` +
      ' activePane="bottomRight" state="frozen"/>' +
      '</sheetView></sheetViews>'
    )
  }

  if (rader) {
    return (
      '<sheetViews><sheetView workbookViewId="0">' +
      `<pane ySplit="${rader}" topLeftCell="A${rader + 1}" activePane="bottomLeft" state="frozen"/>` +
      '</sheetView></sheetViews>'
    )
  }

  return (
    '<sheetViews><sheetView workbookViewId="0">' +
    `<pane xSplit="${kolumner}" topLeftCell="${nummerTillKolumn(kolumner + 1)}1"` +
    ' activePane="topRight" state="frozen"/>' +
    '</sheetView></sheetViews>'
  )
}

function byggSammanfogningar(sammanfogade, bladNamn) {
  const lista = Array.isArray(sammanfogade) ? sammanfogade : []
  const refs = []

  for (const omrade of lista) {
    if (!arObjekt(omrade)) continue
    const franText = typeof omrade.fran === 'string' ? omrade.fran : ''
    const tillText = typeof omrade.till === 'string' ? omrade.till : ''
    const fran = tolkaReferens(franText)
    const till = tolkaReferens(tillText)

    if (!fran || !till) {
      throw new Error(
        `Ogiltigt sammanfogningsområde "${franText}:${tillText}" på bladet "${bladNamn}"`,
      )
    }

    // Skriv alltid området från övre vänstra till nedre högra hörnet.
    let a = fran
    let b = till
    if (b.rad < a.rad || (b.rad === a.rad && b.kol < a.kol)) [a, b] = [b, a]

    refs.push(`${nummerTillKolumn(a.kol)}${a.rad}:${nummerTillKolumn(b.kol)}${b.rad}`)
  }

  if (!refs.length) return ''
  return `<mergeCells count="${refs.length}">${refs
    .map((ref) => `<mergeCell ref="${ref}"/>`)
    .join('')}</mergeCells>`
}

function argb(hex) {
  return typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex) ? `FF${hex.slice(1).toUpperCase()}` : null
}

function omradeAvText(text) {
  const delar = String(text ?? '').toUpperCase().split(':')
  const fran = tolkaReferens(delar[0] ?? '')
  const till = tolkaReferens(delar[1] ?? delar[0] ?? '')
  if (!fran || !till) return null
  const start = { rad: Math.min(fran.rad, till.rad), kol: Math.min(fran.kol, till.kol) }
  const slut = { rad: Math.max(fran.rad, till.rad), kol: Math.max(fran.kol, till.kol) }
  return {
    start,
    slut,
    ref: `${nummerTillKolumn(start.kol)}${start.rad}:${nummerTillKolumn(slut.kol)}${slut.rad}`,
    forsta: `${nummerTillKolumn(start.kol)}${start.rad}`,
  }
}

function villkorsformel(varde) {
  if (typeof varde === 'number' && Number.isFinite(varde)) return String(varde)
  if (typeof varde === 'string' && varde.trim() !== '' && Number.isFinite(Number(varde))) {
    return String(Number(varde))
  }
  return `"${String(varde ?? '').replace(/"/g, '""')}"`
}

const CELLIS = {
  storre: 'greaterThan',
  mindre: 'lessThan',
  lika: 'equal',
  mellan: 'between',
  storreLika: 'greaterThanOrEqual',
  mindreLika: 'lessThanOrEqual',
  inteLika: 'notEqual',
}

// Villkorsstyrd formatering. Färgerna hamnar som differentialformat (dxf) i
// stilmallen; dxfer är den gemensamma listan för hela arbetsboken.
function byggVillkor(villkor, dxfer) {
  if (!Array.isArray(villkor)) return ''
  let xml = ''
  let prioritet = 0
  for (const regel of villkor) {
    if (!arObjekt(regel)) continue
    const omrade = omradeAvText(regel.omrade)
    if (!omrade) continue
    prioritet += 1

    if (regel.typ === 'fargskala') {
      xml +=
        `<conditionalFormatting sqref="${omrade.ref}"><cfRule type="colorScale" priority="${prioritet}">` +
        '<colorScale><cfvo type="min"/><cfvo type="max"/>' +
        `<color rgb="${argb(regel.fargMin) ?? 'FFF8696B'}"/><color rgb="${argb(regel.fargMax) ?? 'FF63BE7B'}"/>` +
        '</colorScale></cfRule></conditionalFormatting>'
      continue
    }

    const bakgrund = argb(regel.bakgrund)
    const farg = argb(regel.farg)
    const dxf =
      '<dxf>' +
      (farg ? `<font><color rgb="${farg}"/></font>` : '') +
      (bakgrund ? `<fill><patternFill><bgColor rgb="${bakgrund}"/></patternFill></fill>` : '') +
      '</dxf>'
    let dxfId = dxfer.indexOf(dxf)
    if (dxfId === -1) dxfId = dxfer.push(dxf) - 1

    let regelXml = ''
    if (regel.typ === 'formel') {
      regelXml = `<cfRule type="expression" dxfId="${dxfId}" priority="${prioritet}"><formula>${esc(regel.varde)}</formula></cfRule>`
    } else if (CELLIS[regel.typ]) {
      regelXml =
        `<cfRule type="cellIs" dxfId="${dxfId}" priority="${prioritet}" operator="${CELLIS[regel.typ]}">` +
        `<formula>${esc(villkorsformel(regel.varde))}</formula>` +
        (regel.typ === 'mellan' ? `<formula>${esc(villkorsformel(regel.varde2))}</formula>` : '') +
        '</cfRule>'
    } else if (regel.typ === 'textInnehaller') {
      const text = String(regel.varde ?? '')
      if (!text) continue
      regelXml =
        `<cfRule type="containsText" dxfId="${dxfId}" priority="${prioritet}" operator="containsText" text="${esc(text)}">` +
        `<formula>${esc(`NOT(ISERROR(SEARCH("${text.replace(/"/g, '""')}",${omrade.forsta})))`)}</formula></cfRule>`
    } else if (regel.typ === 'tom') {
      regelXml =
        `<cfRule type="containsBlanks" dxfId="${dxfId}" priority="${prioritet}">` +
        `<formula>LEN(TRIM(${omrade.forsta}))=0</formula></cfRule>`
    } else if (regel.typ === 'inteTom') {
      regelXml =
        `<cfRule type="notContainsBlanks" dxfId="${dxfId}" priority="${prioritet}">` +
        `<formula>LEN(TRIM(${omrade.forsta}))&gt;0</formula></cfRule>`
    } else {
      continue
    }
    xml += `<conditionalFormatting sqref="${omrade.ref}">${regelXml}</conditionalFormatting>`
  }
  return xml
}

// Datavalidering (lista). Celler med samma lista slås ihop till områden per
// kolumn. Excel rymmer högst 255 tecken i en lista som står i filen, och
// värden med kommatecken går inte att skriva så; sådana listor utelämnas.
function byggValideringar(celler) {
  let xml = ''
  let antal = 0
  const perLista = new Map()
  for (const [nyckel, cell] of Object.entries(celler)) {
    const regel = cell?.validering
    if ((regel?.typ === 'intervall' || regel?.typ === 'formel') && tolkaReferens(nyckel)) {
      const egen = regel.typ === 'formel'
      xml += `<dataValidation type="${egen ? 'custom' : 'decimal'}" allowBlank="1" showErrorMessage="1" sqref="${esc(nyckel)}">` +
        `<formula1>${esc(egen ? regel.formel : regel.min)}</formula1>` +
        (egen ? '' : `<formula2>${esc(regel.max)}</formula2>`) + '</dataValidation>'
      antal++
      continue
    }
    const varden = cell?.validering?.typ === 'lista' ? cell.validering.varden : null
    if (!Array.isArray(varden) || !varden.length) continue
    const position = tolkaReferens(nyckel)
    if (!position) continue
    const rena = varden.map((v) => renText(v).trim()).filter(Boolean)
    if (!rena.length || rena.some((v) => v.includes(','))) continue
    const formel = `"${rena.join(',').replace(/"/g, '""')}"`
    if (formel.length > 257) continue
    if (!perLista.has(formel)) perLista.set(formel, [])
    perLista.get(formel).push(position)
  }
  if (!perLista.size && !antal) return ''
  for (const [formel, positioner] of perLista) {
    positioner.sort((a, b) => (a.kol - b.kol) || (a.rad - b.rad))
    const omraden = []
    let start = null
    let forra = null
    for (const p of positioner) {
      if (forra && p.kol === forra.kol && p.rad === forra.rad + 1) {
        forra = p
        continue
      }
      if (start) omraden.push([start, forra])
      start = p
      forra = p
    }
    if (start) omraden.push([start, forra])
    const sqref = omraden
      .map(([a, b]) => {
        const fran = `${nummerTillKolumn(a.kol)}${a.rad}`
        const till = `${nummerTillKolumn(b.kol)}${b.rad}`
        return fran === till ? fran : `${fran}:${till}`
      })
      .join(' ')
    xml +=
      `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="${sqref}">` +
      `<formula1>${esc(formel)}</formula1></dataValidation>`
    antal += 1
  }
  return `<dataValidations count="${antal}">${xml}</dataValidations>`
}

function byggBlad(blad, bladNamn, stilIndex, delade, dxfer = []) {
  const celler = arObjekt(blad?.celler) ? blad.celler : {}
  const rader = new Map()
  const anvandaRefs = new Set()
  let antalCeller = 0
  let storstaRad = 0
  let storstaKolumn = 0

  for (const [nyckel, cell] of Object.entries(celler)) {
    if (FARLIGA_NYCKLAR.has(nyckel)) continue

    const position = tolkaReferens(nyckel)
    if (!position) {
      throw new Error(`Ogiltig cellreferens "${nyckel}" på bladet "${bladNamn}"`)
    }

    const ref = `${nummerTillKolumn(position.kol)}${position.rad}`
    if (anvandaRefs.has(ref)) {
      throw new Error(`Cellreferensen ${ref} finns två gånger på bladet "${bladNamn}"`)
    }
    anvandaRefs.add(ref)

    const xml = byggCell(ref, cell, stilIndex, delade, bladNamn)
    if (!xml) continue

    if (!rader.has(position.rad)) rader.set(position.rad, { hojd: null, celler: [] })
    rader.get(position.rad).celler.push({ kol: position.kol, xml })
    antalCeller++

    if (position.rad > storstaRad) storstaRad = position.rad
    if (position.kol > storstaKolumn) storstaKolumn = position.kol
  }

  // Radhöjder anges i punkter i filen men lagras i pixlar i ting.
  if (arObjekt(blad?.radhojder)) {
    for (const [nyckel, varde] of Object.entries(blad.radhojder)) {
      const rad = Number(nyckel)
      const px = Number(varde)
      if (!Number.isInteger(rad) || rad < 1 || rad > MAX_RAD || !Number.isFinite(px) || px <= 0) {
        continue
      }
      if (!rader.has(rad)) rader.set(rad, { hojd: null, celler: [] })
      rader.get(rad).hojd = px * 0.75
    }
  }

  if (Array.isArray(blad?.doldaRader)) {
    for (const rad of blad.doldaRader) {
      if (!Number.isInteger(rad) || rad < 1 || rad > MAX_RAD) continue
      if (!rader.has(rad)) rader.set(rad, { hojd: null, celler: [] })
      rader.get(rad).dold = true
    }
  }

  const sammanfogningar = byggSammanfogningar(blad?.sammanfogade, bladNamn)
  if (Array.isArray(blad?.sammanfogade)) {
    for (const omrade of blad.sammanfogade) {
      if (!arObjekt(omrade)) continue
      for (const del of [omrade.fran, omrade.till]) {
        const position = tolkaReferens(del)
        if (!position) continue
        if (position.rad > storstaRad) storstaRad = position.rad
        if (position.kol > storstaKolumn) storstaKolumn = position.kol
      }
    }
  }

  const dimension =
    storstaRad > 0 && storstaKolumn > 0
      ? `A1:${nummerTillKolumn(storstaKolumn)}${storstaRad}`
      : 'A1'

  const radNoder = [...rader.keys()].sort((a, b) => a - b)
  let sheetData = ''
  for (const radNr of radNoder) {
    const post = rader.get(radNr)
    let attribut = `r="${radNr}"`
    if (post.hojd !== null) attribut += ` ht="${post.hojd}" customHeight="1"`
    if (post.dold) attribut += ' hidden="1"'

    if (!post.celler.length) {
      sheetData += `<row ${attribut}/>`
      continue
    }

    post.celler.sort((a, b) => a.kol - b.kol)
    sheetData += `<row ${attribut}>${post.celler.map((c) => c.xml).join('')}</row>`
  }

  const xml =
    `${XMLDEKL}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<dimension ref="${dimension}"/>` +
    byggFruset(blad?.fruset) +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    byggKolumner(blad?.kolumnbredder, blad?.doldaKolumner) +
    `<sheetData>${sheetData}</sheetData>` +
    // Ordningen är fast i filformatet: skydd, sammanfogningar, villkor, validering.
    (blad?.skyddat === true ? '<sheetProtection sheet="1" objects="1" scenarios="1"/>' : '') +
    sammanfogningar +
    byggVillkor(blad?.villkor, dxfer) +
    byggValideringar(celler) +
    '</worksheet>'

  return { xml, antalCeller }
}

function bladreferens(namn) {
  return /^[A-Za-z_][A-Za-z0-9_.]*$/.test(namn) && !tolkaReferens(namn)
    ? namn
    : `'${namn.replace(/'/g, "''")}'`
}

function byggWorkbook(namn, datum1904, namngivna, blad = []) {
  const sheetNoder = namn
    .map(
      (ettNamn, index) =>
        `<sheet name="${esc(ettNamn)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
    )
    .join('')

  const kalla = arObjekt(namngivna) ? namngivna : {}
  const definitioner = []
  for (const [nyckel, varde] of Object.entries(kalla)) {
    if (FARLIGA_NYCKLAR.has(nyckel) || !nyckel.trim()) continue
    if (typeof varde !== 'string' || !varde.trim()) continue
    definitioner.push(
      `<definedName name="${esc(nyckel.trim())}">${esc(varde.trim())}</definedName>`,
    )
  }

  blad.forEach((ettBlad, index) => {
    const o = ettBlad?.utskriftsomrade
    const giltig = [o?.start?.rad, o?.start?.kol, o?.slut?.rad, o?.slut?.kol].every(
      (v) => Number.isInteger(v) && v >= 1,
    )
    if (!giltig || o.slut.rad > MAX_RAD || o.slut.kol > MAX_KOLUMN) return
    const omrade =
      `$${nummerTillKolumn(o.start.kol)}$${o.start.rad}:$${nummerTillKolumn(o.slut.kol)}$${o.slut.rad}`
    definitioner.push(
      `<definedName name="_xlnm.Print_Area" localSheetId="${index}">` +
      `${esc(`${bladreferens(namn[index])}!${omrade}`)}</definedName>`,
    )
  })

  const definedNames = definitioner.length
    ? `<definedNames>${definitioner.join('')}</definedNames>`
    : ''

  return (
    `${XMLDEKL}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"` +
    ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    (datum1904 ? '<workbookPr date1904="1"/>' : '') +
    '<bookViews><workbookView activeTab="0"/></bookViews>' +
    `<sheets>${sheetNoder}</sheets>` +
    definedNames +
    '<calcPr calcId="0" fullCalcOnLoad="1"/>' +
    '</workbook>'
  )
}

function byggWorkbookRels(antalBlad) {
  const relationer = []
  for (let i = 0; i < antalBlad; i++) {
    relationer.push(
      `<Relationship Id="rId${i + 1}"` +
        ' Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet"' +
        ` Target="worksheets/sheet${i + 1}.xml"/>`,
    )
  }
  relationer.push(
    `<Relationship Id="rId${antalBlad + 1}"` +
      ' Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles"' +
      ' Target="styles.xml"/>',
  )
  relationer.push(
    `<Relationship Id="rId${antalBlad + 2}"` +
      ' Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings"' +
      ' Target="sharedStrings.xml"/>',
  )

  return (
    `${XMLDEKL}<Relationships` +
    ' xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    `${relationer.join('')}</Relationships>`
  )
}

function byggRotsRels() {
  return (
    `${XMLDEKL}<Relationships` +
    ' xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1"' +
    ' Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument"' +
    ' Target="xl/workbook.xml"/>' +
    '<Relationship Id="rId2"' +
    ' Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties"' +
    ' Target="docProps/core.xml"/>' +
    '<Relationship Id="rId3"' +
    ' Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties"' +
    ' Target="docProps/app.xml"/>' +
    '</Relationships>'
  )
}

function byggInnehallstyper(antalBlad, bladtyper) {
  for (let i = 0; i < antalBlad; i++) {
    bladtyper.push(
      `<Override PartName="/xl/worksheets/sheet${i + 1}.xml"` +
        ' ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
    )
  }

  return (
    `${XMLDEKL}<Types` +
    ' xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml"' +
    ' ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml"' +
    ' ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/xl/sharedStrings.xml"' +
    ' ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
    bladtyper.join('') +
    '<Override PartName="/docProps/core.xml"' +
    ' ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    '<Override PartName="/docProps/app.xml"' +
    ' ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
    '</Types>'
  )
}

function byggCore(titel) {
  const nu = new Date().toISOString()
  return (
    `${XMLDEKL}<cp:coreProperties` +
    ' xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"' +
    ' xmlns:dc="http://purl.org/dc/elements/1.1/"' +
    ' xmlns:dcterms="http://purl.org/dc/terms/"' +
    ' xmlns:dcmitype="http://purl.org/dc/dcmitype/"' +
    ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${esc(titel)}</dc:title>` +
    '<dc:creator>ting</dc:creator>' +
    '<cp:lastModifiedBy>ting</cp:lastModifiedBy>' +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${nu}</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${nu}</dcterms:modified>` +
    '</cp:coreProperties>'
  )
}

function byggApp() {
  return (
    `${XMLDEKL}<Properties` +
    ' xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"' +
    ' xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
    '<Application>ting</Application>' +
    '<DocSecurity>0</DocSecurity>' +
    '<ScaleCrop>false</ScaleCrop>' +
    '</Properties>'
  )
}

export function skrivXlsx(arbetsbok) {
  if (!arObjekt(arbetsbok)) {
    throw new TypeError('skrivXlsx väntar sig ett arbetsboksobjekt')
  }

  const blad = Array.isArray(arbetsbok.blad) ? arbetsbok.blad : []
  if (!blad.length) {
    throw new Error('Arbetsboken saknar blad')
  }
  if (blad.length > MAX_BLAD) {
    throw new Error(`För många blad (${blad.length}, högst ${MAX_BLAD} tillåtna)`)
  }

  const namn = unikaBladnamn(blad)
  const stilar = byggStilar(arbetsbok.format)
  const delade = nyDelaStrangar()
  const dxfer = []

  const bladXml = []
  const delar = []
  const typer = []
  let antalCeller = 0
  for (let i = 0; i < blad.length; i++) {
    const resultat = byggBlad(blad[i], namn[i], stilar.indexFor, delade, dxfer)
    antalCeller += resultat.antalCeller
    if (antalCeller > MAX_CELLER) {
      throw new Error(`Arbetsboken har för många celler (högst ${MAX_CELLER} tillåtna)`)
    }
    const ritning = skrivDiagram(blad[i], i + 1, bladreferens(namn[i]), nummerTillKolumn, esc, delar, typer)
    bladXml.push(resultat.xml.replace('</worksheet>', ritning + '</worksheet>'))
  }

  const titel = typeof arbetsbok.titel === 'string' ? arbetsbok.titel : ''
  const poster = [
    { namn: '[Content_Types].xml', data: byggInnehallstyper(blad.length, typer) },
    ...delar,
    { namn: '_rels/.rels', data: byggRotsRels() },
    { namn: 'docProps/core.xml', data: byggCore(titel) },
    { namn: 'docProps/app.xml', data: byggApp() },
    {
      namn: 'xl/workbook.xml',
      data: byggWorkbook(namn, arbetsbok.datum1904 === true, arbetsbok.namngivna, blad),
    },
    { namn: 'xl/_rels/workbook.xml.rels', data: byggWorkbookRels(blad.length) },
    {
      namn: 'xl/styles.xml',
      data: stilar.xml.replace(
        '<dxfs count="0"/>',
        dxfer.length ? `<dxfs count="${dxfer.length}">${dxfer.join('')}</dxfs>` : '<dxfs count="0"/>',
      ),
    },
    { namn: 'xl/sharedStrings.xml', data: delade.xml() },
  ]

  for (let i = 0; i < bladXml.length; i++) {
    poster.push({ namn: `xl/worksheets/sheet${i + 1}.xml`, data: bladXml[i] })
  }

  return skrivZip(poster)
}
