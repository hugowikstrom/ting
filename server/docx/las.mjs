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
  if (!data) return { karta, ut }

  const rot = tolkaXml(avkodaXml(data))

  // Normalstilen ärvs från docDefaults. Utan den tappar vi Word-dokumentets
  // brödtexttypsnitt (ofta Calibri) och jämförelsen blir missvisande.
  const docDefaults = hitta(rot, 'docDefaults')
  const rPrDefault = forsta(docDefaults, 'rPrDefault')
  const standardRPr = läsRPr(forsta(rPrDefault, 'rPr'), tema)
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
      justering: direktJc ? läsJustering(stilPPr) : null,
      numId: stilNumId && stilNumId !== '0' ? stilNumId : null,
      // Numreringens nivå (0-baserad) är inte rubrikens nivå (1–6). Håll isär
      // dem: annars blir en numrerad Rubrik 2 en Rubrik 1.
      numNiva: stilNumId && stilNumId !== '0'
        ? Math.round(tal(attribut(forsta(stilNumPr, 'ilvl'), 'val'), 0))
        : null,
    })
  }

  function lös(styleId, besökta = new Set()) {
    if (karta.has(styleId)) return karta.get(styleId)
    const post = rå.get(styleId)
    const info = { namn: 'Normal', rubrik: false, niva: 0, rPr: {}, justering: 'vanster' }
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
    if (Object.keys(stilvärde).length) {
      // En egen Normal-stil ärver docDefaults; den ska komplettera, inte
      // ersätta, brödtextens typsnitt och storlek.
      ut[info.namn] = info.namn === 'Normal' && ut.Normal
        ? { ...ut.Normal, ...stilvärde }
        : stilvärde
    }
  }
  return { karta, ut }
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

// Fot-/slutnoter (word/footnotes.xml, word/endnotes.xml). id -1 och 0 är
// Words egna avskiljare mellan brödtext och notapparat, inte riktigt
// innehåll. Each note kan ha flera stycken; de slås ihop till enkla
// run-listor separerade med radbrytning — notens egen cNvPr-text för
// "footnoteRef"-platshållaren hoppas över, siffran skrivs ut separat av
// anroparen.
function läsFotnoter(zip, sökväg, tema) {
  const data = zip.get(sökväg)
  const ut = new Map()
  if (!data) return ut
  const rot = tolkaXml(avkodaXml(data))
  const tagg = sökväg.includes('endnotes') ? 'endnote' : 'footnote'
  for (const not of hittaAlla(rot, tagg)) {
    const id = attribut(not, 'id')
    if (id === '-1' || id === '0') continue
    const runs = []
    for (const p of hittaAlla(not, 'p')) {
      for (const r of barn(p, 'r')) {
        if (hitta(r, 'footnoteRef') || hitta(r, 'endnoteRef')) continue
        const format = läsRPr(forsta(r, 'rPr'), tema)
        for (const barnNod of r.barn) {
          const barnNamn = lokal(barnNod.namn)
          if (barnNamn === 't' && barnNod.text) runs.push({ ...format, text: barnNod.text })
          else if (barnNamn === 'tab') runs.push({ ...format, text: '\t' })
        }
      }
      runs.push({ text: ' ' })
    }
    if (runs.length) ut.set(id, runs)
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

  return {
    typ: 'bild',
    fil: id,
    bredd: bredd > 0 ? bredd : 320,
    hojd: hojd > 0 ? hojd : 180,
    text: String(text).slice(0, 500),
  }
}

function läsRuns(nod, ctx, rels = ctx.rels, ärvdLänk = null) {
  const runs = []
  const bilder = []
  let sidbrytning = false
  let sidnummerfält = false

  function lägg(run, länk) {
    if (!run || !run.text) return
    runs.push(länk ? { ...run, lank: länk } : run)
  }

  // Fält (w:fldChar begin/separate/end) kan spänna över flera stycken, så
  // stacken bor i ctx. Resultatet av PAGE och NUMPAGES är en fryst siffra
  // ("1" på varje sida): den hoppas över och sidnumreringen slås på i stället.
  const fält = (ctx.fält ??= [])
  const iSidnummerfält = () => fält.some((post) => post.resultat && post.sidnummer)

  function gå(elementNod, länk) {
    for (const del of elementNod.barn) {
      const namn = lokal(del.namn)

      if (namn === 'fldSimple') {
        if (/^\s*(PAGE|NUMPAGES)\b/i.test(attribut(del, 'instr') ?? '')) {
          ctx.sidnummerfält = true
          sidnummerfält = true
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
            if (post.sidnummer) {
              ctx.sidnummerfält = true
              sidnummerfält = true
            }
          } else if (typ === 'end') fält.pop()
        } else if (barnNamn === 'instrText') {
          if (fält.length) fält[fält.length - 1].instr += barnNod.text ?? ''
        } else if (iSidnummerfält()) {
          // Den frysta siffran.
        } else if (barnNamn === 't') {
          const text = barnNod.text ?? ''
          if (text) lägg({ ...format, text }, länk)
        } else if (barnNamn === 'tab') {
          lägg({ ...format, text: '\t' }, länk)
        } else if (barnNamn === 'br' || barnNamn === 'cr') {
          if (attribut(barnNod, 'type') === 'page') sidbrytning = true
          else lägg({ ...format, text: '\n' }, länk)
        } else if (barnNamn === 'noBreakHyphen') {
          lägg({ ...format, text: '-' }, länk)
        } else if (barnNamn === 'footnoteReference' || barnNamn === 'endnoteReference') {
          const id = attribut(barnNod, 'id')
          const källa = barnNamn === 'footnoteReference' ? ctx.fotnoter : ctx.slutnoter
          if (id && källa.has(id)) {
            const nyckel = `${barnNamn === 'footnoteReference' ? 'f' : 'e'}${id}`
            if (!ctx.fotnotOrdning.includes(nyckel)) ctx.fotnotOrdning.push(nyckel)
            const nummer = ctx.fotnotOrdning.indexOf(nyckel) + 1
            lägg({ ...format, text: String(nummer), upphöjd: true }, länk)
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
  return { runs, bilder, sidbrytning, sidnummerfält }
}

function läsParagraph(p, ctx) {
  const pPr = forsta(p, 'pPr')
  const stilId = attribut(forsta(pPr, 'pStyle'), 'val')
  const stilInfo = stilId ? ctx.stilar.karta.get(stilId) : null
  const numPr = forsta(pPr, 'numPr')
  let numId = attribut(forsta(numPr, 'numId'), 'val')
  let niva = Math.round(tal(attribut(forsta(numPr, 'ilvl'), 'val'), 0))
  if (!numId && stilInfo?.numId) {
    numId = stilInfo.numId
    niva = stilInfo.numNiva ?? 0
  }

  const { runs, bilder, sidbrytning, sidnummerfält } = läsRuns(p, ctx)
  const direktJustering = attribut(forsta(pPr, 'jc'), 'val')
  const justering = direktJustering ? läsJustering(pPr) : (stilInfo?.justering ?? 'vanster')

  const block = stilInfo?.rubrik
    ? { typ: 'rubrik', niva: stilInfo.niva, justering, runs }
    : { typ: 'stycke', stil: stilInfo?.namn ?? 'Normal', justering, runs }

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
    return { block, runs, bilder, sidbrytning, sidnummerfält, numInfo: null }
  }

  const indrag = Number(attribut(forsta(pPr, 'ind'), 'left'))
  if (Number.isFinite(indrag) && indrag > 0) {
    block.indrag = Math.min(500, Math.round(indrag / 15))
  }

  const mellanrum = Number(attribut(forsta(pPr, 'spacing'), 'line'))
  if (Number.isFinite(mellanrum) && mellanrum > 0) {
    const faktor = Math.round((mellanrum / 240) * 100) / 100
    if (faktor >= 1 && faktor <= 3) block.radavstand = faktor
  }

  const numInfo = numId && numId !== '0'
    ? {
      numId,
      niva,
      ordnad: ctx.numrering.get(numId)?.get(niva) !== 'bullet',
    }
    : null

  return { block, runs, bilder, sidbrytning, sidnummerfält, numInfo }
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
      if (ärFörteckningskontroll(nod)) yield { förteckning: true }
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

function läsHuvud(sect, tagg, ctx) {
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
  for (const p of hittaAlla(rot, 'p')) {
    const info = läsParagraph(p, ctx)
    // Ett stycke som bara bar sidnumret ("Sida 1 av 3") ersätts av tings
    // egen sidnumrering och ska inte bli kvar som en ensam etikett.
    if (info.sidnummerfält &&
      /^\s*(sida|sid\.?|s\.|page|p\.)?\s*(av|of|\/|\(|\)|-|–)?\s*$/i.test(info.runs.map((run) => run.text).join(''))) {
      continue
    }
    if (info.runs.length) blocks.push(info.block)
  }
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

export function lasDocx(buffer, { titel = '' } = {}) {
  const zip = lasZip(buffer, ZIP_GRANSER_KONTOR)
  const dokumentData = zip.get('word/document.xml')
  if (!dokumentData) throw new Error('Filen saknar word/document.xml')

  const rels = läsRels(zip, 'word/_rels/document.xml.rels')
  const tema = läsTema(zip)
  const { karta, ut: stilar } = läsStilar(zip, tema)
  const numrering = läsNumrering(zip)
  const fotnoter = läsFotnoter(zip, 'word/footnotes.xml', tema)
  const slutnoter = läsFotnoter(zip, 'word/endnotes.xml', tema)
  const ctx = {
    zip,
    rels,
    tema,
    stilar: { karta, ut: stilar },
    numrering,
    bilder: [],
    bildCache: new Map(),
    rubriknummer: new Map(),
    fotnoter,
    slutnoter,
    fotnotOrdning: [],
  }

  const rot = tolkaXml(avkodaXml(dokumentData))
  const body = hitta(rot, 'body') ?? rot
  const blocks = []
  let lista = null

  // Ett TOC-fält spänner över ett stycke per rad i förteckningen. Raderna är
  // en fryst kopia av rubrikerna; i ting blir de ett förteckningsblock som
  // följer rubrikerna.
  let förteckningsdjup = 0
  for (const nod of blocknoder(body)) {
    if (nod.förteckning) {
      lista = stängLista(blocks, lista)
      blocks.push({ typ: 'innehallsforteckning' })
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
            blocks.push({ typ: 'innehallsforteckning' })
          }
        }
        förteckningsdjup = djup
        continue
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
            punkter: [],
          }
        }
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
      if (info.runs.length || info.bilder.length === 0) blocks.push(info.block)
      blocks.push(...info.bilder)
      if (info.sidbrytning) blocks.push({ typ: 'sidbrytning' })
    } else if (namn === 'tbl') {
      lista = stängLista(blocks, lista)
      const tabell = läsTabell(nod, ctx)
      if (tabell) blocks.push(tabell)
    }
  }
  stängLista(blocks, lista)

  // Fot-/slutnoter skrivs ut i sin egen sektion i slutet av dokumentet,
  // i den ordning de först refererades — istället för att bara tappa
  // innehållet (siffran i brödtexten syftar annars på ingenting).
  if (ctx.fotnotOrdning.length) {
    blocks.push({ typ: 'rubrik', niva: Math.min(6, 2), justering: 'vanster', runs: [{ text: 'Fotnoter' }] })
    for (const nyckel of ctx.fotnotOrdning) {
      const nummer = ctx.fotnotOrdning.indexOf(nyckel) + 1
      const [typ, id] = [nyckel[0], nyckel.slice(1)]
      const innehåll = (typ === 'f' ? ctx.fotnoter : ctx.slutnoter).get(id) ?? []
      blocks.push({
        typ: 'stycke',
        stil: 'Normal',
        justering: 'vanster',
        runs: [{ text: `${nummer}. `, upphöjd: true }, ...innehåll],
      })
    }
  }

  samlaChecklistor(blocks)

  const allaSect = hittaAlla(body, 'sectPr')
  const sect = allaSect.length ? allaSect[allaSect.length - 1] : null
  const sida = läsSida(sect)
  ctx.sidnummerfält = false
  const sidhuvud = läsHuvud(sect, 'headerReference', ctx)
  const sidfot = läsHuvud(sect, 'footerReference', ctx)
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
