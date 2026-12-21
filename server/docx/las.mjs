// DOCX-import. Läser Word Open XML med samma zip- och XML-moduler som
// kalkylarket, men bygger ting-dokumentets blockmodell. Bilder lämnas som
// byte med tillfälliga id:n; rutten laddar upp dem till Drive och byter ut
// referenserna innan dokumentet sparas.

import { randomUUID } from 'node:crypto'
import { lasZip, ZIP_GRANSER_KONTOR } from '../ooxml/zip.mjs'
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

const TWIPS_PER_PT = 20
const EMU_PER_PX = 9525

const HIGHLIGHT = {
  yellow: '#ffff00',
  green: '#00ff00',
  cyan: '#00ffff',
  magenta: '#ff00ff',
  blue: '#0000ff',
  red: '#ff0000',
  darkBlue: '#000080',
  darkCyan: '#008080',
  darkGreen: '#008000',
  darkMagenta: '#800080',
  darkRed: '#800000',
  darkYellow: '#808000',
  darkGray: '#808080',
  lightGray: '#c0c0c0',
  black: '#000000',
  white: '#ffffff',
}

const MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
}

function tal(varde, standard = 0) {
  const n = Number(varde)
  return Number.isFinite(n) ? n : standard
}

// OOXML tillåter numreringsnivå 0–8. Nivån styr loopar i
// beräknaRubriknummer, så ett påhittat w:ilvl="1e15" skulle låsa servern.
function läsNivå(varde) {
  return Math.min(8, Math.max(0, Math.round(tal(varde, 0))))
}

function normaliseraMål(bas, target) {
  if (/^[a-z]+:/i.test(target)) return target
  const delar = `${bas}/${target}`.split('/')
  const ut = []
  for (const del of delar) {
    if (!del || del === '.') continue
    if (del === '..') ut.pop()
    else ut.push(del)
  }
  return ut.join('/')
}

function läsRels(zip, stig) {
  const data = zip.get(stig)
  const ut = new Map()
  if (!data) return ut
  const rot = tolkaXml(avkodaXml(data))
  for (const rel of hittaAlla(rot, 'Relationship')) {
    ut.set(attribut(rel, 'Id'), {
      target: attribut(rel, 'Target') ?? '',
      typ: attribut(rel, 'Type') ?? '',
      extern: attribut(rel, 'TargetMode') === 'External',
    })
  }
  return ut
}

function mimeFrånNamn(namn) {
  const ändelse = String(namn).split('.').pop().toLowerCase()
  return MIME[ändelse] ?? 'application/octet-stream'
}

function läsRPr(rPr, tema = {}) {
  const ut = {}
  if (!rPr) return ut

  const b = forsta(rPr, 'b')
  if (b && attribut(b, 'val') !== '0' && attribut(b, 'val') !== 'false') ut.fet = true
  const i = forsta(rPr, 'i')
  if (i && attribut(i, 'val') !== '0' && attribut(i, 'val') !== 'false') ut.kursiv = true
  const u = forsta(rPr, 'u')
  if (u && attribut(u, 'val') !== 'none') ut.understruken = true
  const strike = forsta(rPr, 'strike')
  if (strike && attribut(strike, 'val') !== '0' && attribut(strike, 'val') !== 'false') {
    ut.genomstruken = true
  }
  const dstrike = forsta(rPr, 'dstrike')
  if (dstrike && attribut(dstrike, 'val') !== '0' && attribut(dstrike, 'val') !== 'false') {
    ut.genomstruken = true
  }

  const vertAlign = attribut(forsta(rPr, 'vertAlign'), 'val')
  if (vertAlign === 'superscript') ut.upphöjd = true
  else if (vertAlign === 'subscript') ut.nedsänkt = true

  const sz = attribut(forsta(rPr, 'sz'), 'val')
  if (sz && Number(sz) > 0) ut.storlek = Number(sz) / 2

  const color = attribut(forsta(rPr, 'color'), 'val')
  if (color && /^[0-9A-F]{6}$/i.test(color)) ut.farg = `#${color.toLowerCase()}`

  const highlight = attribut(forsta(rPr, 'highlight'), 'val')
  if (highlight && HIGHLIGHT[highlight]) ut.markering = HIGHLIGHT[highlight]

  const shd = forsta(rPr, 'shd')
  const fyllning = shd ? attribut(shd, 'fill') : null
  if (fyllning && /^[0-9A-F]{6}$/i.test(fyllning) && fyllning.toLowerCase() !== 'auto') {
    ut.markering = `#${fyllning.toLowerCase()}`
  }

  const fonts = forsta(rPr, 'rFonts')
  let teckensnitt = fonts ? attribut(fonts, 'ascii') : null
  if (!teckensnitt && fonts) {
    const temaNamn = attribut(fonts, 'asciiTheme') || attribut(fonts, 'hAnsiTheme')
    if (temaNamn === 'minorHAnsi' || temaNamn === 'minorAscii') teckensnitt = tema.minor
    else if (temaNamn === 'majorHAnsi' || temaNamn === 'majorAscii') teckensnitt = tema.major
  }
  if (teckensnitt) ut.teckensnitt = teckensnitt

  return ut
}

function läsJustering(pPr) {
  const jc = attribut(forsta(pPr, 'jc'), 'val')
  if (jc === 'center') return 'center'
  if (jc === 'right' || jc === 'end') return 'hoger'
  if (jc === 'both' || jc === 'distribute') return 'justera'
  return 'vanster'
}

// Styckeluft och radavstånd ur w:spacing. Word anger luften i twips och
// radavståndet antingen som en faktor (lineRule="auto", 240 = enkelt) eller
// som ett fast mått. Ett fast mått räknas om till en faktor mot styckets
// teckenstorlek först när storleken är känd, så det lämnas som punkter här.
// Utan den här avläsningen får ett importerat Word-dokument ingen luft alls
// mellan styckena och blir flera sidor kortare än originalet.
function läsStyckemått(pPr) {
  const spacing = forsta(pPr, 'spacing')
  const ut = {}
  for (const [tagg, namn] of [['keepNext', 'hallIhopMedNasta'], ['widowControl', 'skyddaEnstakaRader']]) {
    const nod = forsta(pPr, tagg)
    if (nod) ut[namn] = !/^(0|off|false)$/i.test(attribut(nod, 'val'))
  }
  for (const tab of barn(forsta(pPr, 'tabs'), 'tab')) {
    if (attribut(tab, 'val') !== 'right') continue
    const position = Number(attribut(tab, 'pos')) / TWIPS_PER_PT
    if (position > (ut.tabb?.position ?? 0) && position <= 3000) {
      ut.tabb = { position, ledare: attribut(tab, 'leader') ?? 'none' }
    }
  }
  if (!spacing) return ut
  const efter = Number(attribut(spacing, 'after'))
  if (Number.isFinite(efter) && efter >= 0) ut.luftEfter = Math.round(efter / TWIPS_PER_PT * 10) / 10
  const fore = Number(attribut(spacing, 'before'))
  if (Number.isFinite(fore) && fore >= 0) ut.luftFore = Math.round(fore / TWIPS_PER_PT * 10) / 10
  const line = Number(attribut(spacing, 'line'))
  const regel = attribut(spacing, 'lineRule') ?? 'auto'
  if (Number.isFinite(line) && line > 0 && regel === 'auto') {
    const faktor = Math.round((line / 240) * 100) / 100
    if (faktor >= 1 && faktor <= 3) ut.radavstand = faktor
  }
  return ut
}

// Styckeskuggning: w:shd på pPr, eller en fylld form (wps:wsp) som bär
// stycket. Sidhuvudets band i många mallar är en sådan form.
function läsStyckeskuggning(pPr) {
  const shd = forsta(pPr, 'shd')
  const fyllning = shd ? attribut(shd, 'fill') : null
  if (fyllning && /^[0-9A-F]{6}$/i.test(fyllning) && fyllning.toLowerCase() !== 'auto') {
    return `#${fyllning.toLowerCase()}`
  }
  return null
}

function stängLista(blocks, lista) {
  if (lista && lista.punkter.length) blocks.push(lista)
  return null
}

function romerskt(n) {
  const värden = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ]
  let rest = n
  let ut = ''
  for (const [v, s] of värden) {
    while (rest >= v) { ut += s; rest -= v }
  }
  return ut
}

// a, b, …, z, aa, ab, … — Words bokstavsräkning, inte alfabetets 26 tecken
// buntade om till bas-26 på vanligt vis.
function bokstav(n) {
  let rest = n
  let ut = ''
  while (rest > 0) {
    rest -= 1
    ut = String.fromCharCode(97 + (rest % 26)) + ut
    rest = Math.floor(rest / 26)
  }
  return ut
}

function formateraNivå(n, numFmt) {
  if (numFmt === 'lowerRoman') return romerskt(n).toLowerCase()
  if (numFmt === 'upperRoman') return romerskt(n)
  if (numFmt === 'lowerLetter') return bokstav(n)
  if (numFmt === 'upperLetter') return bokstav(n).toUpperCase()
  if (numFmt === 'decimalZero') return String(n).padStart(2, '0')
  return String(n)
}

// Flernivånummer för numrerade rubriker ("1.2.3.") — en pragmatisk
// approximation av Words outline-numrering: en räknare per nivå och
// numId, nollställd på djupare nivåer när en grundare nivå ökar. Täcker
// inte Words fulla lvlText-mönster (t.ex. att bara visa sista siffran),
// men matchar den vanligaste konventionen i verkliga dokument.
function beräknaRubriknummer(ctx, numId, niva) {
  let räknare = ctx.rubriknummer.get(numId)
  if (!räknare) {
    räknare = []
    ctx.rubriknummer.set(numId, räknare)
  }
  räknare[niva] = (räknare[niva] ?? 0) + 1
  for (let i = niva + 1; i < räknare.length; i += 1) räknare[i] = 0

  const numFmt = ctx.numrering.get(numId)?.get(niva) ?? 'decimal'
  const delar = []
  for (let i = 0; i <= niva; i += 1) {
    if (räknare[i]) delar.push(formateraNivå(räknare[i], numFmt))
  }
  return `${delar.join('.')}.`
}

function läsTema(zip) {
  const data = zip.get('word/theme/theme1.xml')
  if (!data) return { minor: null, major: null }
  const rot = tolkaXml(avkodaXml(data))
  const minor = hitta(rot, 'minorFont')
  const major = hitta(rot, 'majorFont')
  return {
    minor: attribut(forsta(minor, 'latin'), 'typeface') || null,
    major: attribut(forsta(major, 'latin'), 'typeface') || null,
  }
}

function läsStilar(zip, tema = {}) {
  const data = zip.get('word/styles.xml')
  const karta = new Map()
  const ut = {}
  const standard = { rPr: {}, stycke: {} }
  if (!data) return { karta, ut, standard }

  const rot = tolkaXml(avkodaXml(data))

  // Normalstilen ärvs från docDefaults. Utan den tappar vi Word-dokumentets
  // brödtexttypsnitt (ofta Calibri) och jämförelsen blir missvisande.
  const docDefaults = hitta(rot, 'docDefaults')
  const rPrDefault = forsta(docDefaults, 'rPrDefault')
  const standardRPr = läsRPr(forsta(rPrDefault, 'rPr'), tema)
  standard.rPr = standardRPr
  // pPrDefault bär dokumentets grundläggande radavstånd och styckeluft.
  standard.stycke = läsStyckemått(forsta(forsta(docDefaults, 'pPrDefault'), 'pPr'))
  const standardStil = {}
  if (standardRPr.teckensnitt) standardStil.teckensnitt = standardRPr.teckensnitt
  if (standardRPr.storlek) standardStil.storlek = standardRPr.storlek
  if (standardRPr.fet) standardStil.fet = true
  if (standardRPr.kursiv) standardStil.kursiv = true
  if (standardRPr.understruken) standardStil.understruken = true
  if (standardRPr.farg) standardStil.farg = standardRPr.farg
  if (Object.keys(standardStil).length) ut.Normal = standardStil

  // Två steg: läs alla stilar rått (utan att följa w:basedOn) först, lös
  // sedan arvskedjan. En stil som "Rubrik 1 numrerad" har ofta varken ett
  // namn som matchar "heading N" eller en egen outlineLvl — den ärver
  // rubrik-status och nivå från sin basstil (w:basedOn="Rubrik1") precis
  // som Word/LibreOffice själva läser det. Utan det här blir en vanlig
  // anpassad rubrikvariant osynlig som rubrik: ingen fetstil/storlek,
  // ingen plats i Navigator-panelen, ingen numrering.
  const rå = new Map()
  for (const stil of hittaAlla(rot, 'style')) {
    const styleId = attribut(stil, 'styleId')
    if (!styleId) continue
    const namn = attribut(forsta(stil, 'name'), 'val') ?? styleId
    const text = String(namn).trim()
    const rubrikMatch = /^(?:heading|rubrik)\s*([1-6])\b/i.exec(text) ||
      /^(?:Heading|Rubrik)([1-6])/i.exec(styleId)

    const stilPPr = forsta(stil, 'pPr')
    const stilNumPr = forsta(stilPPr, 'numPr')
    const stilNumId = attribut(forsta(stilNumPr, 'numId'), 'val')
    const direktJc = forsta(stilPPr, 'jc')

    rå.set(styleId, {
      basedOn: attribut(forsta(stil, 'basedOn'), 'val') ?? null,
      namn: text,
      rubrikMatch,
      rPr: läsRPr(forsta(stil, 'rPr'), tema),
      stycke: läsStyckemått(stilPPr),
      justering: direktJc ? läsJustering(stilPPr) : null,
      numId: stilNumId && stilNumId !== '0' ? stilNumId : null,
      // Numreringens nivå (0-baserad) är inte rubrikens nivå (1–6). Håll isär
      // dem: annars blir en numrerad Rubrik 2 en Rubrik 1.
      numNiva: stilNumId && stilNumId !== '0'
        ? läsNivå(attribut(forsta(stilNumPr, 'ilvl'), 'val'))
        : null,
    })
  }

  function lös(styleId, besökta = new Set()) {
    if (karta.has(styleId)) return karta.get(styleId)
    const post = rå.get(styleId)
    // Varje stil ärver docDefaults. Utan det får en rubrikstil utan egen
    // rFonts inget typsnitt alls och ritas i ramens grundsnitt i stället för
    // dokumentets.
    const info = {
      namn: 'Normal',
      rubrik: false,
      niva: 0,
      rPr: { ...standard.rPr },
      stycke: { ...standard.stycke },
      justering: 'vanster',
    }
    if (!post || besökta.has(styleId)) {
      karta.set(styleId, info)
      return info
    }
    besökta.add(styleId)
    const bas = post.basedOn ? lös(post.basedOn, besökta) : null
    if (bas) {
      info.rubrik = bas.rubrik
      info.niva = bas.niva
      info.namn = bas.namn
      info.rPr = { ...bas.rPr }
      info.stycke = { ...bas.stycke }
      info.justering = bas.justering
      if (bas.numId) { info.numId = bas.numId; info.numNiva = bas.numNiva }
    }

    if (post.rubrikMatch) {
      info.rubrik = true
      info.niva = Number(post.rubrikMatch[1])
      info.namn = `Rubrik${info.niva}`
    } else if (/^[A-Za-zÅÄÖåäö0-9 _-]{1,40}$/.test(post.namn) && post.namn !== 'Normal') {
      // Oavsett om stilen har en basedOn-kedja ska den behålla sin EGEN
      // identitet (t.ex. "caption", som är basedOn="Normal" men har egen
      // fetstil/färg/storlek). Annars ärvs bara bas-stilens namn ("Normal")
      // nedan, och den egna rPr:n (raden under) smälter tyst ihop med HELA
      // dokumentets brödtextstil istället för att bli sin egen post i ut.
      info.namn = post.namn
    }

    info.rPr = { ...info.rPr, ...post.rPr }
    info.stycke = { ...info.stycke, ...post.stycke }
    if (post.justering) info.justering = post.justering
    if (post.numId) { info.numId = post.numId; info.numNiva = post.numNiva }

    karta.set(styleId, info)
    return info
  }

  for (const styleId of rå.keys()) {
    const info = lös(styleId)

    const stilvärde = {}
    if (info.rPr.teckensnitt) stilvärde.teckensnitt = info.rPr.teckensnitt
    if (info.rPr.storlek) stilvärde.storlek = info.rPr.storlek
    if (info.rPr.fet) stilvärde.fet = true
    if (info.rPr.kursiv) stilvärde.kursiv = true
    if (info.rPr.understruken) stilvärde.understruken = true
    if (info.rPr.farg) stilvärde.farg = info.rPr.farg
    // Varje stil ärver numera docDefaults, så nästan alla har ett värde.
    // Bara de som verkligen skiljer sig från brödtexten tas med: annars
    // fylls listan av mallrester och tränger undan de stilar som används.
    const bas = ut.Normal ?? {}
    const skiljerSig = Object.entries(stilvärde)
      .some(([nyckel, värde]) => bas[nyckel] !== värde)
    if (Object.keys(stilvärde).length && (info.namn === 'Normal' || skiljerSig)) {
      // En egen Normal-stil ärver docDefaults; den ska komplettera, inte
      // ersätta, brödtextens typsnitt och storlek.
      ut[info.namn] = info.namn === 'Normal' && ut.Normal
        ? { ...ut.Normal, ...stilvärde }
        : stilvärde
    }
  }
  return { karta, ut, standard }
}

function läsNumrering(zip) {
  const data = zip.get('word/numbering.xml')
  const ut = new Map()
  ut.instanser = new Map()
  if (!data) return ut

  const rot = tolkaXml(avkodaXml(data))
  const abstrakta = new Map()
  for (const abstract of hittaAlla(rot, 'abstractNum')) {
    const nivåer = new Map()
    for (const lvl of barn(abstract, 'lvl')) {
      const ilvl = tal(attribut(lvl, 'ilvl'), 0)
      const format = attribut(forsta(lvl, 'numFmt'), 'val') ?? 'decimal'
      nivåer.set(ilvl, format)
    }
    abstrakta.set(attribut(abstract, 'abstractNumId'), nivåer)
  }

  for (const num of hittaAlla(rot, 'num')) {
    const numId = attribut(num, 'numId')
    const abstractId = attribut(forsta(num, 'abstractNumId'), 'val')
    ut.set(numId, abstrakta.get(abstractId) ?? new Map())
    ut.instanser.set(numId, {
      abstrakt: abstractId,
      omstart: Boolean(hitta(num, 'startOverride')),
    })
  }
  return ut
}

// En not är knuten till sitt referenstecken, även i listor och tabeller.
// Skiljetecken identifieras efter typ. Writer kan ge en riktig not id 0.
function läsFotnoter(zip, sökväg) {
  const data = zip.get(sökväg)
  const ut = new Map()
  if (!data) return ut
  const rot = tolkaXml(avkodaXml(data))
  const tagg = sökväg.includes('endnotes') ? 'endnote' : 'footnote'
  for (const not of hittaAlla(rot, tagg)) {
    const typ = attribut(not, 'type')
    if (typ && typ !== 'normal') continue
    const text = hittaAlla(not, 'p').map((p) =>
      hittaAlla(p, 't').map((t) => t.text).join(''),
    ).join('\n').trim()
    if (text) ut.set(attribut(not, 'id'), text)
  }
  return ut
}

function läsBild(nod, ctx, rels) {
  const blip = hitta(nod, 'blip') ?? hitta(nod, 'imagedata')
  if (!blip) return null
  const embed = attribut(blip, 'embed') ?? attribut(blip, 'id')
  if (!embed) return null
  const rel = rels.get(embed)
  if (!rel || rel.extern) return null

  const mål = normaliseraMål('word', rel.target)
  const data = ctx.zip.get(mål)
  if (!data) return null

  const namn = mål.split('/').pop() || 'bild'
  const nyckel = `${rels === ctx.rels ? 'doc' : 'hdr'}:${embed}`
  let bild = ctx.bildCache.get(nyckel)
  if (!bild) {
    bild = { id: randomUUID(), data, mime: mimeFrånNamn(namn), namn }
    ctx.bildCache.set(nyckel, bild)
    ctx.bilder.push(bild)
  }
  const id = bild.id

  const extent = hitta(nod, 'extent')
  const bredd = extent ? Math.round(tal(attribut(extent, 'cx'), 0) / EMU_PER_PX) : 320
  const hojd = extent ? Math.round(tal(attribut(extent, 'cy'), 0) / EMU_PER_PX) : 180
  const docPr = hitta(nod, 'docPr')
  const text = attribut(docPr, 'descr') ?? attribut(docPr, 'title') ?? ''

  // Ett ankrat objekt med textomflöde (wrapSquare, wrapTight, wrapThrough)
  // flyter vid sidan av texten. Sidan avgörs av wp:align eller av hur långt
  // till höger objektet står i spalten.
  const ankare = forsta(nod, 'anchor')
  let flyt = null
  // Avståndet ut till spaltens kant och in till texten. Word förankrar
  // objektet på en bestämd plats i spalten (wp:posOffset) och håller
  // distL/distR fritt mot texten; utan båda flyter bilden ut mot
  // marginalen och texten löper ända fram till den.
  let kant = null
  let lucka = null
  if (ankare) {
    const omflöde = ['wrapSquare', 'wrapTight', 'wrapThrough']
      .some((namn) => forsta(ankare, namn))
    if (omflöde) {
      const positionH = forsta(ankare, 'positionH')
      const align = forsta(positionH, 'align')?.text?.trim()
      const offset = tal(forsta(positionH, 'posOffset')?.text, 0) / EMU_PER_PX
      const spalt = (ctx.textbredd || 480) / 0.75
      if (align === 'right' || align === 'left') flyt = align === 'right' ? 'hoger' : 'vanster'
      else {
        flyt = offset * 0.75 > (ctx.textbredd || 480) / 2 ? 'hoger' : 'vanster'
        const ut = flyt === 'hoger' ? spalt - offset - bredd : offset
        if (Number.isFinite(ut) && ut > 0) kant = Math.round(Math.min(spalt, ut))
      }
      const in_ = tal(attribut(ankare, flyt === 'hoger' ? 'distL' : 'distR'), 114300) / EMU_PER_PX
      if (Number.isFinite(in_) && in_ > 0) lucka = Math.round(Math.min(200, in_))
    }
  }

  // Words beskrivning är alternativtext för skärmläsare, inte en bildtext.
  // Ritas den under bilden får varje bild en grå rad som inte finns i
  // originalet ("A room with green trays … automatically generated").
  return {
    typ: 'bild',
    fil: id,
    bredd: bredd > 0 ? bredd : 320,
    hojd: hojd > 0 ? hojd : 180,
    alt: String(text).slice(0, 500),
    ...(flyt ? { flyt } : {}),
    ...(kant ? { kant } : {}),
    ...(lucka ? { lucka } : {}),
  }
}

function läsRuns(nod, ctx, rels = ctx.rels, ärvdLänk = null) {
  const runs = []
  const bilder = []
  let sidbrytning = false
  // En sidbrytning före all text i stycket hör hemma före stycket: annars
  // hamnar en rubrik ensam kvar på föregående sida.
  let sidbrytningFöre = false
  let sidnummerfält = false

  function lägg(run, länk) {
    if (!run || !run.text) return
    runs.push(länk ? { ...run, lank: länk } : run)
  }

  // Fält (w:fldChar begin/separate/end) kan spänna över flera stycken, så
  // stacken bor i ctx. Resultatet av PAGE och NUMPAGES är en fryst siffra
  // ("1" på varje sida): den hoppas över och ersätts av en platshållarrun
  // som utskriften fyller i med sidans eget nummer.
  const fält = (ctx.fält ??= [])
  const iSidnummerfält = () => fält.find((post) => post.resultat && post.sidnummer)

  function sidnummerRun(sort, format, länk) {
    runs.push({ ...format, text: sort === 'antal' ? '1' : '1', sidnummer: sort, ...(länk ? { lank: länk } : {}) })
  }

  function gå(elementNod, länk) {
    for (const del of elementNod.barn) {
      const namn = lokal(del.namn)

      if (namn === 'fldSimple') {
        const instr = attribut(del, 'instr') ?? ''
        if (/^\s*(PAGE|NUMPAGES)\b/i.test(instr)) {
          ctx.sidnummerfält = true
          sidnummerfält = true
          sidnummerRun(/^\s*NUMPAGES/i.test(instr) ? 'antal' : 'sida', {}, länk)
        } else {
          // Enkla fält (datum, författare, korsreferenser) bär sin text i vanliga runs.
          gå(del, länk)
        }
        continue
      }

      if (namn === 'hyperlink') {
        const rel = rels.get(attribut(del, 'id'))
        const mål = rel && rel.extern && /^(https?:|mailto:)/i.test(rel.target)
          ? { href: rel.target }
          : länk
        gå(del, mål)
        continue
      }

      if (namn === 'ins' || namn === 'smartTag' || namn === 'sdt' || namn === 'sdtContent') {
        gå(del, länk)
        continue
      }

      if (namn === 'del') continue
      if (namn !== 'r') continue

      const format = läsRPr(forsta(del, 'rPr'), ctx.tema)

      for (const barnNod of del.barn) {
        const barnNamn = lokal(barnNod.namn)
        if (barnNamn === 'fldChar') {
          const typ = attribut(barnNod, 'fldCharType')
          if (typ === 'begin') fält.push({ instr: '', resultat: false, sidnummer: false })
          else if (typ === 'separate' && fält.length) {
            const post = fält[fält.length - 1]
            post.resultat = true
            post.sidnummer = /^\s*(PAGE|NUMPAGES)\b/i.test(post.instr)
              ? (/^\s*NUMPAGES/i.test(post.instr) ? 'antal' : 'sida')
              : false
            if (post.sidnummer) {
              ctx.sidnummerfält = true
              sidnummerfält = true
              sidnummerRun(post.sidnummer, format, länk)
            }
          } else if (typ === 'end') fält.pop()
        } else if (barnNamn === 'instrText') {
          if (fält.length) fält[fält.length - 1].instr += barnNod.text ?? ''
        } else if (iSidnummerfält()) {
          // Den frysta siffran: platshållaren är redan lagd.
        } else if (barnNamn === 't') {
          const text = barnNod.text ?? ''
          if (text) lägg({ ...format, text }, länk)
        } else if (barnNamn === 'tab') {
          lägg({ ...format, text: '\t' }, länk)
        } else if (barnNamn === 'br' || barnNamn === 'cr') {
          if (attribut(barnNod, 'type') === 'page') {
            if (!sidbrytning && !runs.length && !bilder.length) sidbrytningFöre = true
            sidbrytning = true
          } else if (runs.length || bilder.length) {
            lägg({ ...format, text: '\n' }, länk)
          }
        } else if (barnNamn === 'noBreakHyphen') {
          lägg({ ...format, text: '-' }, länk)
        } else if (barnNamn === 'footnoteReference' || barnNamn === 'endnoteReference') {
          const id = attribut(barnNod, 'id')
          const källa = barnNamn === 'footnoteReference' ? ctx.fotnoter : ctx.slutnoter
          if (id && källa.has(id)) {
            const not = { text: '*', fotnot: källa.get(id) }
            if (barnNamn === 'endnoteReference') not.slutnot = true
            lägg(not)
          }
        } else if (barnNamn === 'drawing' || barnNamn === 'pict') {
          const bild = läsBild(barnNod, ctx, rels)
          if (bild) bilder.push(bild)
        } else if (barnNamn === 'AlternateContent') {
          // Grupper och textrutor ligger ofta i mc:Choice med en fallback.
          const vald = forsta(barnNod, 'Choice') ?? forsta(barnNod, 'Fallback')
          const drawing = vald ? hitta(vald, 'drawing') : null
          if (drawing) {
            const bild = läsBild(drawing, ctx, rels)
            if (bild) bilder.push(bild)
          }
        }
      }
    }
  }

  gå(nod, ärvdLänk)
  return { runs, bilder, sidbrytning, sidbrytningFöre, sidnummerfält }
}

function läsParagraph(p, ctx) {
  const pPr = forsta(p, 'pPr')
  const stilId = attribut(forsta(pPr, 'pStyle'), 'val')
  const stilInfo = stilId ? ctx.stilar.karta.get(stilId) : null
  const numPr = forsta(pPr, 'numPr')
  let numId = attribut(forsta(numPr, 'numId'), 'val')
  let niva = läsNivå(attribut(forsta(numPr, 'ilvl'), 'val'))
  if (!numId && stilInfo?.numId) {
    numId = stilInfo.numId
    niva = stilInfo.numNiva ?? 0
  }

  const { runs, bilder, sidbrytning, sidbrytningFöre, sidnummerfält } = läsRuns(p, ctx)
  const direktJustering = attribut(forsta(pPr, 'jc'), 'val')
  const justering = direktJustering ? läsJustering(pPr) : (stilInfo?.justering ?? 'vanster')

  const block = stilInfo?.rubrik
    ? { typ: 'rubrik', niva: stilInfo.niva, justering, runs }
    : { typ: 'stycke', stil: stilInfo?.namn ?? 'Normal', justering, runs }

  // På en tom rad bestämmer stycketecknet graden, även när stilen
  // anger en annan storlek. Det är inte ett format för texten i stycket.
  const grad = läsRPr(forsta(pPr, 'rPr')).storlek
  if (grad) block.stycketeckenGrad = grad

  // Styckeluft: dokumentets grundvärde, stilens och styckets egna i tur och
  // ordning. Word lägger ihop arvet så; tas bara det sista med försvinner
  // luften i de flesta dokument.
  const mellanrum = {
    ...(ctx.stilar.standard?.stycke ?? {}),
    ...(stilInfo?.stycke ?? {}),
    ...läsStyckemått(pPr),
  }
  if (Number.isFinite(mellanrum.luftFore) && mellanrum.luftFore > 0) {
    block.luftFore = Math.min(200, mellanrum.luftFore)
  }
  if (Number.isFinite(mellanrum.luftEfter) && mellanrum.luftEfter > 0) {
    block.luftEfter = Math.min(200, mellanrum.luftEfter)
  }
  for (const namn of ['hallIhopMedNasta', 'skyddaEnstakaRader']) {
    if (typeof mellanrum[namn] === 'boolean') block[namn] = mellanrum[namn]
  }
  if (mellanrum.radavstand) block.radavstand = mellanrum.radavstand
  const skuggning = läsStyckeskuggning(pPr)
  if (skuggning) block.bakgrund = skuggning

  // Bilder ärver styckets justering: en centrerad bild i Word ska stå
  // centrerad här också.
  for (const bild of bilder) bild.justering = justering

  const indrag = Number(attribut(forsta(pPr, 'ind'), 'left'))
  if (Number.isFinite(indrag) && indrag > 0) {
    block.indrag = Math.min(500, Math.round(indrag / 15))
  }

  // En rubrik med numrering (t.ex. en anpassad "Rubrik 1 numrerad"-stil)
  // ska ALDRIG svepas in i den vanliga list-grupperingen nedan — det skulle
  // göra om rubriken till en punkt i en punktlista och förstöra
  // dokumentstrukturen (Navigator-panelen, TOC). Beräkna istället ett
  // enkelt flernivånummer ("1.2.") som ett textprefix på rubriken.
  if (stilInfo?.rubrik && numId && numId !== '0') {
    // LibreOffice kopplar alla rubriker till en dispositionsnumrering med
    // formatet "none". Den syns inte i dokumentet och får inget nummer här.
    if (ctx.numrering.get(numId)?.get(niva) !== 'none') {
      block.nummer = beräknaRubriknummer(ctx, numId, niva)
    }
    return { block, runs, bilder, sidbrytning, sidbrytningFöre, sidnummerfält, numInfo: null }
  }

  const numInfo = numId && numId !== '0'
    ? {
      numId,
      niva,
      ordnad: ctx.numrering.get(numId)?.get(niva) !== 'bullet',
    }
    : null

  return { block, runs, bilder, sidbrytning, sidbrytningFöre, sidnummerfält, numInfo }
}

const OMSLAG = new Set(['sdtContent', 'customXml', 'smartTag', 'ins', 'moveTo'])

function ärFörteckningskontroll(sdt) {
  const galleri = hitta(forsta(sdt, 'sdtPr'), 'docPartGallery')
  return /table of contents/i.test(attribut(galleri, 'val') ?? '')
}

// Stycken och tabeller kan ligga inuti innehållskontroller (w:sdt) och andra
// omslag på blocknivå. Words egna innehållsförteckningar, försättsblad och
// många mallar gör så; utan uppackningen försvinner deras text vid import.
function* blocknoder(förälder, djup = 0) {
  for (const nod of förälder?.barn ?? []) {
    const namn = lokal(nod.namn)
    if (namn === 'p' || namn === 'tbl') {
      yield nod
    } else if (namn === 'sdt' && djup < 50) {
      if (ärFörteckningskontroll(nod)) yield { förteckning: nod }
      else yield* blocknoder(forsta(nod, 'sdtContent'), djup + 1)
    } else if (OMSLAG.has(namn) && djup < 50) {
      yield* blocknoder(nod, djup + 1)
    }
  }
}

// Fälttecken och instruktioner i dokumentordning, för att hitta var ett
// TOC-fält börjar och slutar utan att läsa dess rader som brödtext.
function fälthändelser(nod, ut = [], djup = 0) {
  if (djup > 200) return ut
  for (const del of nod.barn ?? []) {
    const namn = lokal(del.namn)
    if (namn === 'fldChar') ut.push({ typ: attribut(del, 'fldCharType') })
    else if (namn === 'instrText') ut.push({ instr: del.text ?? '' })
    else if (del.barn?.length) fälthändelser(del, ut, djup + 1)
  }
  return ut
}

function läsTabell(tbl, ctx, djup = 0) {
  const rader = []
  const gridNod = forsta(tbl, 'tblGrid')
  const kolumnbredder = barn(gridNod, 'gridCol')
    .map((kol) => Math.round(tal(attribut(kol, 'w')) / 15))
    .filter((bredd) => Number.isFinite(bredd) && bredd > 0)
  for (const tr of barn(tbl, 'tr')) {
    const rad = []
    for (const tc of barn(tr, 'tc')) {
      const cell = []
      for (const del of blocknoder(tc)) {
        if (del.förteckning) continue
        const namn = lokal(del.namn)
        if (namn === 'p') {
          const info = läsParagraph(del, ctx)
          if (info.runs.length || !info.bilder.length) cell.push(info.block)
          // Ett rent bildstycke saknar separat textblock som kan bära
          // styckets avstånd. Räkna det bara en gång även vid flera bilder.
          if (!info.runs.length && info.bilder.length) {
            if (info.block.luftFore) info.bilder[0].luftFore = info.block.luftFore
            if (info.block.luftEfter) info.bilder.at(-1).luftEfter = info.block.luftEfter
          }
          cell.push(...info.bilder)
        } else if (namn === 'tbl' && djup < 1) {
          const under = läsTabell(del, ctx, djup + 1)
          if (under) cell.push(under)
        }
      }
      const rensad = {
        block: cell.length
          ? cell
          : [{ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [] }],
      }
      const tcPr = forsta(tc, 'tcPr')
      const spridning = Number(attribut(forsta(tcPr, 'gridSpan'), 'val'))
      if (Number.isInteger(spridning) && spridning > 1) rensad.spridning = spridning
      const vmerge = forsta(tcPr, 'vMerge')
      if (vmerge) {
        rensad.vmerge = attribut(vmerge, 'val') === 'restart' ? 'restart' : 'continue'
      }
      const tcBorders = forsta(tcPr, 'tcBorders')
      if (tcBorders) {
        const kantNamn = { top: 'topp', right: 'hoger', bottom: 'botten', left: 'vanster' }
        const ram = {}
        let ramfarg = null
        for (const [engelsk, svensk] of Object.entries(kantNamn)) {
          const sida = forsta(tcBorders, engelsk)
          const stil = attribut(sida, 'val')
          if (stil && stil !== 'none') {
            ram[svensk] = true
            const färg = attribut(sida, 'color')
            if (!ramfarg && färg && /^[0-9A-F]{6}$/i.test(färg)) ramfarg = `#${färg.toLowerCase()}`
          }
        }
        if (Object.keys(ram).length) {
          rensad.ram = ram
          if (ramfarg) rensad.ramfarg = ramfarg
        }
      }
      const vAlign = attribut(forsta(tcPr, 'vAlign'), 'val')
      if (vAlign === 'center') rensad.lodratt = 'mitt'
      else if (vAlign === 'bottom') rensad.lodratt = 'botten'
      const shading = forsta(tcPr, 'shd')
      const fyllning = shading ? attribut(shading, 'fill') : null
      if (fyllning && /^[0-9A-F]{6}$/i.test(fyllning) && fyllning.toLowerCase() !== 'auto') {
        rensad.bakgrund = `#${fyllning.toLowerCase()}`
      }
      rad.push(rensad)
    }
    if (rad.length) rader.push(rad)
  }
  if (!rader.length) return null
  return kolumnbredder.length
    ? { typ: 'tabell', rader, kolumnbredder }
    : { typ: 'tabell', rader }
}

function läsSida(sect) {
  if (!sect) {
    return { bredd: 595, hojd: 842, marginal: { topp: 72, botten: 72, vanster: 72, hoger: 72 } }
  }
  const storlek = forsta(sect, 'pgSz')
  const marginal = forsta(sect, 'pgMar')
  return {
    bredd: Math.round(tal(attribut(storlek, 'w'), 11906) / TWIPS_PER_PT * 10) / 10,
    hojd: Math.round(tal(attribut(storlek, 'h'), 16838) / TWIPS_PER_PT * 10) / 10,
    marginal: {
      topp: Math.round(tal(attribut(marginal, 'top'), 1440) / TWIPS_PER_PT * 10) / 10,
      botten: Math.round(tal(attribut(marginal, 'bottom'), 1440) / TWIPS_PER_PT * 10) / 10,
      vanster: Math.round(tal(attribut(marginal, 'left'), 1440) / TWIPS_PER_PT * 10) / 10,
      hoger: Math.round(tal(attribut(marginal, 'right'), 1440) / TWIPS_PER_PT * 10) / 10,
    },
  }
}

// Fyllda former (wps:wsp) med en textruta. Sidhuvudets färgade band i många
// mallar är en sådan form: en rektangel med solidFill och ett stycke inuti.
// Formen ligger i mc:Choice med en bild som mc:Fallback — tas bilden i
// stället blir bandet ett platt foto som varken går att redigera eller
// skala om, så formen går först.
function läsFormer(nod, ctx, sidbredd, iText = false) {
  const ut = []
  const former = []
  // wp:extent ligger på ritobjektet, utanför själva formen: den följer med
  // nedåt så att formens bredd går att jämföra med sidans textyta.
  function leta(del, extent, ankare) {
    if (!del.barn) return
    const egen = forsta(del, 'extent') ?? extent
    if (lokal(del.namn) === 'anchor') ankare = del
    for (const under of del.barn) {
      const namn = lokal(under.namn)
      if (namn === 'Fallback') continue
      if (namn === 'wsp') { former.push({ form: under, extent: egen, ankare }); continue }
      leta(under, egen, ankare)
    }
  }
  leta(nod, null)

  for (const { form, extent: yttre, ankare } of former) {
    const txbx = hitta(form, 'txbxContent')
    if (!txbx) continue
    const fyllning = attribut(hitta(forsta(form, 'spPr'), 'srgbClr'), 'val')
    const extent = hitta(form, 'ext') ?? yttre
    const bredd = extent
      ? tal(attribut(extent, 'cx'), 0) / EMU_PER_PX * 0.75
      : 0
    let ruta = null
    if (iText && bredd > 0 && bredd < sidbredd &&
        ['wrapSquare', 'wrapTight', 'wrapThrough', 'wrapNone']
          .some(namn => forsta(ankare, namn))) {
      const placering = forsta(ankare, 'positionH')
      const justering = forsta(placering, 'align')?.text?.trim()
      const x = tal(forsta(placering, 'posOffset')?.text, 0) / EMU_PER_PX
      const höger = justering === 'right' || (!justering && x * 0.75 + bredd / 2 > sidbredd / 2)
      ruta = {
        id: randomUUID(), sida: höger ? 'hoger' : 'vanster',
        bredd: Math.round(bredd / 0.75),
        hojd: Math.round(tal(attribut(extent, 'cy'), 0) / EMU_PER_PX),
        avstand: Math.round(tal(attribut(ankare, höger ? 'distL' : 'distR'), 114300) / EMU_PER_PX),
      }
      // En form med wrapNone ligger bakom eller framför texten och tar
      // ingen höjd i Words flöde. Räknas dess stycken som vanliga block blir
      // sidan för full och innehållet knuffas till nästa sida.
      if (forsta(ankare, 'wrapNone')) ruta.utanSvep = true
    }
    for (const p of barn(txbx, 'p')) {
      const info = läsParagraph(p, ctx)
      if (info.runs.length) {
        const block = info.block
        if (ruta) block.ankare = ruta
        if (fyllning && /^[0-9A-F]{6}$/i.test(fyllning)) block.bakgrund = `#${fyllning.toLowerCase()}`
        // Ett band bredare än sidans textyta går ut till papperskanten.
        if (sidbredd && bredd > sidbredd) block.helbredd = true
        ut.push(block)
      }
      ut.push(...info.bilder)
    }
  }
  return ut
}

function läsHuvud(sect, tagg, ctx, sidbredd = 0) {
  if (!sect) return []
  const referenser = barn(sect, tagg)
  const vald = referenser.find((ref) => attribut(ref, 'type') === 'default') ?? referenser[0]
  if (!vald) return []

  const rel = ctx.rels.get(attribut(vald, 'id'))
  if (!rel || rel.extern) return []
  const data = ctx.zip.get(normaliseraMål('word', rel.target))
  if (!data) return []

  const rot = tolkaXml(avkodaXml(data))
  const blocks = []
  ctx.fält = []
  // Formernas egna stycken läses av läsFormer; mc:Fallback är samma innehåll
  // en gång till som bild och ska inte dubbleras.
  function gå(nod, djup = 0) {
    if (djup > 30) return
    for (const del of nod.barn ?? []) {
      const namn = lokal(del.namn)
      if (namn === 'Fallback' || namn === 'txbxContent') continue
      if (namn === 'p') {
        blocks.push(...läsFormer(del, ctx, sidbredd))
        const info = läsParagraph(del, ctx)
        if (info.runs.length) blocks.push(info.block)
      } else {
        gå(del, djup + 1)
      }
    }
  }
  gå(rot)
  ctx.fält = []
  return blocks.slice(0, 20)
}

// ting exporterar en checklista som stycken som börjar med ☑ eller ☐. Vid
// import blir en följd av sådana stycken en checklista igen.
function samlaChecklistor(blocks) {
  const ruta = (block) => block?.typ === 'stycke' ? /^([☑☒☐])\s/.exec(block.runs?.[0]?.text ?? '') : null
  for (let i = 0; i < blocks.length; i += 1) {
    if (!ruta(blocks[i])) continue
    let slut = i
    while (ruta(blocks[slut + 1])) slut += 1
    const punkter = blocks.slice(i, slut + 1).map((block) => {
      const tecken = ruta(block)[1]
      const runs = block.runs.map((run) => ({ ...run }))
      runs[0].text = runs[0].text.slice(2)
      return {
        niva: 0,
        ...(tecken === '☐' ? {} : { bockad: true }),
        runs: runs.filter((run) => run.text),
      }
    })
    blocks.splice(i, slut - i + 1, { typ: 'lista', ordnad: false, checklista: true, punkter })
  }
}

// Förteckningens rader är ofta direktformaterade: Word skriver varken
// pStyle eller stilnamn i fältet. Då syns nivån bara på indraget, 220 twips
// per nivå. Raderna bär också sin egen luft och sitt radavstånd — luften
// efter en rad skiljer mellan nivåerna och avgör hur många rader som ryms
// på sidan.
function läsFörteckningsrad(nod, toc, ctx) {
  if (toc?.typ !== 'innehallsforteckning') return
  const pPr = forsta(nod, 'pPr')
  const id = attribut(forsta(pPr, 'pStyle'), 'val')
  const stil = ctx.stilar.karta.get(id)
  // Fältet avslutas med ett stycke utan egna mått. Det hör inte till någon
  // nivå och får inte skriva över den första nivåns luft.
  if (!id && !forsta(pPr, 'spacing') && !forsta(pPr, 'ind')) return
  const mått = läsStyckemått(pPr)
  const indrag = Number(attribut(forsta(pPr, 'ind'), 'left'))
  const nivå = /([1-6])$/.exec(id ?? '')?.[1]
    ?? /([1-6])$/.exec(stil?.namn ?? '')?.[1]
    ?? (Number.isFinite(indrag) ? String(Math.min(6, Math.round(indrag / 220) + 1)) : '1')
  const tabb = mått.tabb ?? stil?.stycke?.tabb
  if (tabb) {
    toc.tabbar ??= {}
    toc.tabbar[nivå] = tabb
  }
  const luftEfter = mått.luftEfter ?? stil?.stycke?.luftEfter
  const radavstand = mått.radavstand ?? stil?.stycke?.radavstand
    ?? ctx.stilar.standard?.stycke?.radavstand
  const rad = {}
  if (Number.isFinite(luftEfter)) rad.luftEfter = luftEfter
  if (Number.isFinite(radavstand)) rad.radavstand = radavstand
  if (Object.keys(rad).length) {
    toc.nivaer ??= {}
    toc.nivaer[nivå] = rad
  }
}

export function lasDocx(buffer, { titel = '' } = {}) {
  const zip = lasZip(buffer, ZIP_GRANSER_KONTOR)
  const dokumentData = zip.get('word/document.xml')
  if (!dokumentData) throw new Error('Filen saknar word/document.xml')

  const rels = läsRels(zip, 'word/_rels/document.xml.rels')
  const tema = läsTema(zip)
  const { karta, ut: stilar, standard } = läsStilar(zip, tema)
  const numrering = läsNumrering(zip)
  const fotnoter = läsFotnoter(zip, 'word/footnotes.xml')
  const slutnoter = läsFotnoter(zip, 'word/endnotes.xml')
  const ctx = {
    zip,
    rels,
    tema,
    stilar: { karta, ut: stilar, standard },
    numrering,
    bilder: [],
    bildCache: new Map(),
    rubriknummer: new Map(),
    fotnoter,
    slutnoter,
  }

  const rot = tolkaXml(avkodaXml(dokumentData))
  const body = hitta(rot, 'body') ?? rot
  const blocks = []
  let lista = null

  // Sidmåtten läses först: textytans bredd avgör om en form är ett band
  // tvärs över papperet eller en vanlig ruta i spalten.
  const allaSect = hittaAlla(body, 'sectPr')
  const sect = allaSect.length ? allaSect[allaSect.length - 1] : null
  const sida = { ...läsSida(sect), docxLayout: true }
  const textbredd = sida.bredd - sida.marginal.vanster - sida.marginal.hoger
  ctx.textbredd = textbredd

  // Ett TOC-fält spänner över ett stycke per rad i förteckningen. Raderna är
  // en fryst kopia av rubrikerna; i ting blir de ett förteckningsblock som
  // följer rubrikerna.
  let förteckningsdjup = 0
  for (const nod of blocknoder(body)) {
    if (nod.förteckning) {
      lista = stängLista(blocks, lista)
      const toc = { typ: 'innehallsforteckning', utanRubrik: true }
      for (const p of hittaAlla(nod.förteckning, 'p')) läsFörteckningsrad(p, toc, ctx)
      blocks.push(toc)
      continue
    }
    const namn = lokal(nod.namn)

    if (namn === 'p') {
      const händelser = fälthändelser(nod)
      if (förteckningsdjup > 0 || händelser.some((post) => /^\s*TOC\b/i.test(post.instr ?? ''))) {
        let djup = förteckningsdjup
        let iFörteckning = förteckningsdjup > 0
        for (const post of händelser) {
          if (post.typ === 'begin') djup += 1
          else if (post.typ === 'end') djup = Math.max(0, djup - 1)
          else if (!iFörteckning && /^\s*TOC\b/i.test(post.instr ?? '')) {
            iFörteckning = true
            // Räkna bara förteckningens eget fält och det som ligger i det.
            djup = 1
            lista = stängLista(blocks, lista)
            blocks.push({ typ: 'innehallsforteckning', utanRubrik: true })
          }
        }
        läsFörteckningsrad(nod, blocks.at(-1), ctx)
        förteckningsdjup = djup
        continue
      }
      // Flytande textrutor och former i brödtexten. Försättsbladets titel
      // och adressuppgifter ligger ofta där; utan den här avläsningen blir
      // hela försättsbladet tomt.
      const former = läsFormer(nod, ctx, textbredd, true)
      if (former.length) {
        lista = stängLista(blocks, lista)
        blocks.push(...former)
      }

      const info = läsParagraph(nod, ctx)

      if (info.numInfo) {
        // Samma lista fortsätter också när punkten delar listdefinition med
        // den öppna listan och inte börjar om räkningen (se LibreOffice).
        const instans = ctx.numrering.instanser?.get(info.numInfo.numId)
        const fortsätter = lista && lista.ordnad === info.numInfo.ordnad && (
          lista.numId === info.numInfo.numId ||
          (instans && instans.abstrakt === lista.abstrakt && !instans.omstart))
        if (!fortsätter) {
          lista = stängLista(blocks, lista)
          lista = {
            typ: 'lista',
            ordnad: info.numInfo.ordnad,
            numId: info.numInfo.numId,
            abstrakt: instans?.abstrakt ?? null,
            ...(info.block.indrag ? { indrag: info.block.indrag } : {}),
            ...(info.block.radavstand ? { radavstand: info.block.radavstand } : {}),
            ...(info.block.luftFore ? { luftFore: info.block.luftFore } : {}),
            punkter: [],
          }
        }
        if (info.block.luftEfter) lista.luftEfter = info.block.luftEfter
        lista.punkter.push({ niva: info.numInfo.niva, runs: info.runs })
        if (info.bilder.length) {
          lista = stängLista(blocks, lista)
          blocks.push(...info.bilder)
        }
        continue
      }

      lista = stängLista(blocks, lista)
      if (info.sidbrytning && info.runs.length === 0 && info.bilder.length === 0) {
        blocks.push({ typ: 'sidbrytning' })
        continue
      }
      // Ligger brytningen före styckets text hör den före stycket, annars
      // efter — som i Word.
      if (info.sidbrytningFöre) blocks.push({ typ: 'sidbrytning' })
      if (info.runs.length || info.bilder.length === 0) blocks.push(info.block)
      // Ett rent bildstycke saknar textblock som kan bära styckets avstånd,
      // så bilden bär det i stället. Räkna det en gång även vid flera bilder.
      if (!info.runs.length && info.bilder.length) {
        if (info.block.luftFore) info.bilder[0].luftFore = info.block.luftFore
        if (info.block.luftEfter) info.bilder.at(-1).luftEfter = info.block.luftEfter
      }
      blocks.push(...info.bilder)
      if (info.sidbrytning && !info.sidbrytningFöre) blocks.push({ typ: 'sidbrytning' })
    } else if (namn === 'tbl') {
      lista = stängLista(blocks, lista)
      const tabell = läsTabell(nod, ctx)
      if (tabell) blocks.push(tabell)
    }
  }
  stängLista(blocks, lista)

  samlaChecklistor(blocks)

  ctx.sidnummerfält = false
  const sidhuvud = läsHuvud(sect, 'headerReference', ctx, textbredd)
  const sidfot = läsHuvud(sect, 'footerReference', ctx, textbredd)
  if (ctx.sidnummerfält) sida.visaSidnummer = true

  let dokumentTitel = titel
  if (!dokumentTitel) {
    const core = zip.get('docProps/core.xml')
    if (core) {
      const coreRot = tolkaXml(avkodaXml(core))
      dokumentTitel = hitta(coreRot, 'title')?.text?.trim() ?? ''
    }
  }

  return {
    titel: dokumentTitel,
    sida,
    stilar,
    block: blocks,
    sidhuvud,
    sidfot,
    bilder: ctx.bilder,
  }
}
