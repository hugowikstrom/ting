// DOCX-export. Bygger ett minimalt men giltigt Word-paket av dokumentmodellen
// med samma zip- och XML-skrivare som kalkylarket. Ingen tredjepart.

import { skrivZip } from '../ooxml/zip-skriv.mjs'
import {
  element,
  sjalvstangande,
  dokument as xmlDokument,
  escapaText,
} from '../ooxml/skriv-xml.mjs'

const NS = {
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  wps: 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape',
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
}

const REL_TYPER = {
  dokument: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument',
  core: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
  stilar: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles',
  numrering: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering',
  sidhuvud: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/header',
  sidfot: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer',
  bild: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
  lank: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink',
}

const MIME_ÄNDELSE = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/gif': 'gif',
  'image/webp': 'webp',
}

const RUBRIKER = [
  { niva: 1, storlek: 40 },
  { niva: 2, storlek: 36 },
  { niva: 3, storlek: 32 },
  { niva: 4, storlek: 28 },
  { niva: 5, storlek: 26 },
  { niva: 6, storlek: 24 },
]

function twips(pt) {
  return String(Math.round(Number(pt) * 20))
}

function jcVärde(justering) {
  if (justering === 'center') return 'center'
  if (justering === 'hoger') return 'right'
  if (justering === 'justera') return 'both'
  return 'left'
}

function rPr(run, { länk = false } = {}) {
  const delar = []
  // rStyle ska stå först i rPr. Utan den ser länken ut som vanlig text i
  // Word och LibreOffice.
  if (länk) delar.push(element('w:rStyle', { 'w:val': 'Hyperlink' }))
  if (run.fet) delar.push(sjalvstangande('w:b'))
  if (run.kursiv) delar.push(sjalvstangande('w:i'))
  if (run.understruken) delar.push(element('w:u', { 'w:val': 'single' }))
  if (run.genomstruken) delar.push(sjalvstangande('w:strike'))
  if (run.upphöjd) delar.push(element('w:vertAlign', { 'w:val': 'superscript' }))
  else if (run.nedsänkt) delar.push(element('w:vertAlign', { 'w:val': 'subscript' }))
  if (run.farg) delar.push(element('w:color', { 'w:val': run.farg.slice(1) }))
  if (run.markering) {
    delar.push(element('w:shd', {
      'w:val': 'clear',
      'w:color': 'auto',
      'w:fill': run.markering.slice(1),
    }))
  }
  if (run.storlek) {
    delar.push(element('w:sz', { 'w:val': String(Math.round(Number(run.storlek) * 2)) }))
    delar.push(element('w:szCs', { 'w:val': String(Math.round(Number(run.storlek) * 2)) }))
  }
  if (run.teckensnitt) {
    delar.push(element('w:rFonts', {
      'w:ascii': run.teckensnitt,
      'w:hAnsi': run.teckensnitt,
    }))
  }
  return delar.length ? element('w:rPr', null, delar.join('')) : ''
}

function skrivRun(run, ctx, { länkar = true } = {}) {
  const innehåll = []
  if (run.sidnummer === 'sida' || run.sidnummer === 'antal') {
    // Ett riktigt fält, inte en fryst siffra: Word och LibreOffice räknar om
    // det per sida.
    const instruktion = run.sidnummer === 'antal' ? 'NUMPAGES' : 'PAGE'
    const märkt = element('w:r', null, rPr(run) +
      element('w:t', { 'xml:space': 'preserve' }, '1'))
    return element('w:r', null, rPr(run) + sjalvstangande('w:fldChar', { 'w:fldCharType': 'begin' })) +
      element('w:r', null, rPr(run) + element('w:instrText', { 'xml:space': 'preserve' }, ` ${instruktion} `)) +
      element('w:r', null, rPr(run) + sjalvstangande('w:fldChar', { 'w:fldCharType': 'separate' })) +
      märkt +
      element('w:r', null, rPr(run) + sjalvstangande('w:fldChar', { 'w:fldCharType': 'end' }))
  }
  if (run.fotnot) {
    const typ = run.slutnot ? 'endnote' : 'footnote'
    const id = ctx.noter[typ].push(run.fotnot)
    return element('w:r', null, rPr({ upphöjd: true }) +
      sjalvstangande('w:' + typ + 'Reference', { 'w:id': id }))
  }
  const rader = String(run.text ?? '').replace(/\r/g, '').split('\n')

  for (const [radIndex, rad] of rader.entries()) {
    if (radIndex) innehåll.push(sjalvstangande('w:br'))
    const delar = rad.split('\t')
    for (const [delIndex, del] of delar.entries()) {
      if (delIndex) innehåll.push(sjalvstangande('w:tab'))
      if (del) innehåll.push(element('w:t', { 'xml:space': 'preserve' }, escapaText(del)))
    }
  }

  const ärLänk = Boolean(länkar && run.lank?.href)
  const runXml = element('w:r', null, rPr(run, { länk: ärLänk }) + innehåll.join(''))
  if (ärLänk) {
    const rId = ctx.länkId(run.lank.href)
    return element('w:hyperlink', { 'r:id': rId, 'w:history': '1' }, runXml)
  }
  return runXml
}

function skrivParagraph(block, ctx, { numId = null, ilvl = 0, länkar = true, former = '' } = {}) {
  const pPr = []
  if (block.typ === 'rubrik') {
    pPr.push(element('w:pStyle', { 'w:val': `Rubrik${block.niva}` }))
  } else if (block.pStil) {
    pPr.push(element('w:pStyle', { 'w:val': block.pStil }))
  } else if (block.typ === 'stycke' && block.stil && block.stil !== 'Normal') {
    const stilId = ctx.stilId?.(block.stil)
    if (stilId) pPr.push(element('w:pStyle', { 'w:val': stilId }))
  }
  for (const [tagg, namn] of [['keepNext', 'hallIhopMedNasta'], ['widowControl', 'skyddaEnstakaRader']]) {
    if (typeof block[namn] === 'boolean') pPr.push(sjalvstangande('w:' + tagg, { 'w:val': block[namn] ? '1' : '0' }))
  }
  if (block.justering && block.justering !== 'vanster') {
    pPr.push(element('w:jc', { 'w:val': jcVärde(block.justering) }))
  }
  if (numId) {
    pPr.push(element('w:numPr', null,
      element('w:ilvl', { 'w:val': String(ilvl) }) +
      element('w:numId', { 'w:val': String(numId) }),
    ))
  }
  if (Number(block.indrag) > 0) {
    pPr.push(sjalvstangande('w:ind', {
      'w:left': String(Math.round(Number(block.indrag) * 15)),
    }))
  }
  // Radavstånd och styckeluft i ett och samma w:spacing: Word tar bara ett
  // per stycke, så luften försvann när radavståndet skrevs för sig.
  const spacing = {}
  if (Number(block.radavstand) >= 1 && Number(block.radavstand) <= 3) {
    spacing['w:line'] = String(Math.round(Number(block.radavstand) * 240))
    spacing['w:lineRule'] = 'auto'
  }
  if (Number(block.luftFore) > 0) spacing['w:before'] = twips(block.luftFore)
  if (Number(block.luftEfter) > 0) spacing['w:after'] = twips(block.luftEfter)
  if (Object.keys(spacing).length) pPr.push(sjalvstangande('w:spacing', spacing))
  if (/^#[0-9a-f]{6}$/i.test(block.bakgrund ?? '')) {
    pPr.push(sjalvstangande('w:shd', {
      'w:val': 'clear',
      'w:color': 'auto',
      'w:fill': block.bakgrund.slice(1).toUpperCase(),
    }))
  }

  if (block.stycketeckenGrad) pPr.push(rPr({ storlek: block.stycketeckenGrad }))
  const pPrXml = pPr.length ? element('w:pPr', null, pPr.join('')) : ''
  const runs = (block.runs ?? []).map((run) => skrivRun(run, ctx, { länkar })).join('')
  return element('w:p', null, pPrXml + former + runs)
}

// En textruta är ett ritobjekt i det efterföljande ankarstycket. Samla
// dess redigerbara stycken utan att lägga till ett tomt stycke per ruta.
function skrivRuta(stycken, ctx, id) {
  const ruta = stycken[0].ankare
  const mått = { cx: ruta.bredd * 9525, cy: Math.max(1, ruta.hojd) * 9525 }
  const form = element('wps:wsp', null,
    sjalvstangande('wps:cNvSpPr', { txBox: '1' }) +
    element('wps:spPr', null,
      element('a:xfrm', null, sjalvstangande('a:off', { x: 0, y: 0 }) + sjalvstangande('a:ext', mått)) +
      element('a:prstGeom', { prst: 'rect' }, sjalvstangande('a:avLst')) +
      sjalvstangande('a:noFill')) +
    element('wps:txbx', null, element('w:txbxContent', null,
      stycken.map(stycke => skrivParagraph(stycke, ctx)).join(''))) +
    element('wps:bodyPr', null, sjalvstangande('a:spAutoFit')))
  const ankare = element('wp:anchor', {
    distT: 0, distB: 0, distL: ruta.avstand * 9525, distR: ruta.avstand * 9525,
    simplePos: 0, relativeHeight: id, behindDoc: 0, locked: 0, layoutInCell: 1, allowOverlap: 1,
  }, sjalvstangande('wp:simplePos', { x: 0, y: 0 }) +
    element('wp:positionH', { relativeFrom: 'column' },
      element('wp:align', null, ruta.sida === 'hoger' ? 'right' : 'left')) +
    element('wp:positionV', { relativeFrom: 'paragraph' }, element('wp:posOffset', null, '0')) +
    sjalvstangande('wp:extent', mått) +
    sjalvstangande('wp:wrapSquare', { wrapText: 'bothSides' }) +
    sjalvstangande('wp:docPr', { id, name: 'Textruta ' + id }) +
    element('a:graphic', null, element('a:graphicData', { uri: NS.wps }, form)))
  return element('w:r', null, element('w:drawing', null, ankare))
}

function skrivBrödtext(block, ctx) {
  let former = ''
  let resultat = ''
  for (let i = 0; i < block.length; i++) {
    const del = block[i]
    if (del.ankare?.id) {
      const start = i
      while (block[i + 1]?.ankare?.id === del.ankare.id) i++
      former += skrivRuta(block.slice(start, i + 1), ctx, block.length + start + 1)
      continue
    }
    if (former && !['stycke', 'rubrik'].includes(del.typ)) {
      resultat += element('w:p', null, former)
      former = ''
    }
    resultat += skrivBlock(del, ctx, { former })
    former = ''
  }
  return resultat + (former ? element('w:p', null, former) : '')
}

function skrivBild(block, ctx) {
  const info = ctx.bildInfo(block)
  if (!info) return ''
  const cx = Math.round(Number(block.bredd) * 9525)
  const cy = Math.round(Number(block.hojd) * 9525)

  // En flytande bild skrivs som ett ankrat objekt med textomflöde, så att
  // Word och LibreOffice låter texten löpa bredvid den igen.
  const flytande = block.flyt === 'vanster' || block.flyt === 'hoger'
  const placering = flytande
    ? element('wp:simplePos', { x: '0', y: '0' }) +
      element('wp:positionH', { relativeFrom: 'column' },
        element('wp:align', null, block.flyt === 'hoger' ? 'right' : 'left')) +
      element('wp:positionV', { relativeFrom: 'paragraph' },
        element('wp:posOffset', null, '0'))
    : ''
  const omflöde = flytande
    ? sjalvstangande('wp:wrapSquare', { wrapText: 'bothSides' })
    : ''

  const inline = element(flytande ? 'wp:anchor' : 'wp:inline', flytande
    ? {
      distT: '0', distB: '0', distL: '114300', distR: '114300',
      simplePos: '0', relativeHeight: '0', behindDoc: '0',
      locked: '0', layoutInCell: '1', allowOverlap: '1',
    }
    : {
      distT: '0',
      distB: '0',
      distL: '0',
      distR: '0',
    },
    placering +
    sjalvstangande('wp:extent', { cx: String(cx), cy: String(cy) }) +
    omflöde +
    sjalvstangande('wp:docPr', {
      id: String(info.index + 1),
      name: `Bild ${info.index + 1}`,
      descr: block.alt || block.text || '',
    }) +
    element('a:graphic', null,
      element('a:graphicData', {
        uri: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
      },
        element('pic:pic', null,
          element('pic:nvPicPr', null,
            sjalvstangande('pic:cNvPr', {
              id: String(info.index + 1),
              name: info.namn,
            }) +
            sjalvstangande('pic:cNvPicPr'),
          ) +
          element('pic:blipFill', null,
            sjalvstangande('a:blip', { 'r:embed': info.rId }) +
            element('a:stretch', null, sjalvstangande('a:fillRect')),
          ) +
          element('pic:spPr', null,
            element('a:xfrm', null,
              sjalvstangande('a:off', { x: '0', y: '0' }) +
              sjalvstangande('a:ext', { cx: String(cx), cy: String(cy) }),
            ) +
            element('a:prstGeom', { prst: 'rect' }, sjalvstangande('a:avLst')),
          ),
        ),
      ),
    ),
  )

  const pPr = []
  if (block.justering && block.justering !== 'vanster') {
    pPr.push(element('w:jc', { 'w:val': jcVärde(block.justering) }))
  }
  const spacing = {}
  if (Number(block.luftFore) > 0) spacing['w:before'] = twips(block.luftFore)
  if (Number(block.luftEfter) > 0) spacing['w:after'] = twips(block.luftEfter)
  if (Object.keys(spacing).length) pPr.push(sjalvstangande('w:spacing', spacing))
  const pPrXml = pPr.length ? element('w:pPr', null, pPr.join('')) : ''
  return element('w:p', null,
    pPrXml + element('w:r', null, element('w:drawing', null, inline)))
}

function skrivTabell(block, ctx) {
  const kant = (namn) => sjalvstangande(`w:${namn}`, {
    'w:val': 'single',
    'w:sz': '4',
    'w:space': '0',
    'w:color': 'auto',
  })
  const kanter = element('w:tblBorders', null,
    ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(kant).join(''),
  )
  const tblPr = element('w:tblPr', null,
    element('w:tblW', { 'w:w': '0', 'w:type': 'auto' }) + kanter,
  )

  const antalKol = Math.max(0, ...(block.rader ?? []).map((rad) => rad.length))
  const bredder = Array.from({ length: antalKol }, (_, index) =>
    Math.max(20, Number(block.kolumnbredder?.[index]) || 120))
  const grid = element('w:tblGrid', null,
    bredder.map((bredd) =>
      sjalvstangande('w:gridCol', { 'w:w': String(Math.round(bredd * 15)) }),
    ).join(''),
  )

  const rader = (block.rader ?? []).map((rad) =>
    element('w:tr', null,
      rad.map((cell, kolIndex) => {
        const kantNamn = { topp: 'top', hoger: 'right', botten: 'bottom', vanster: 'left' }
        const cellKanter = cell.ram
          ? element('w:tcBorders', null,
            Object.entries(kantNamn)
              .filter(([svensk]) => cell.ram[svensk])
              .map(([, engelsk]) =>
                sjalvstangande(`w:${engelsk}`, {
                  'w:val': 'single',
                  'w:sz': '4',
                  'w:space': '0',
                  'w:color': String(cell.ramfarg ?? '#5f6368').replace('#', '').toUpperCase(),
                }),
              ).join(''),
          )
          : ''
        const cellEgenskaper =
          cellKanter +
          (cell.bakgrund
            ? sjalvstangande('w:shd', { 'w:fill': String(cell.bakgrund).replace('#', '').toUpperCase() })
            : '') +
          (bredder[kolIndex]
            ? sjalvstangande('w:tcW', {
              'w:w': String(Math.round(bredder[kolIndex] * 15)),
              'w:type': 'dxa',
            })
            : '') +
          (Number(cell.spridning) > 1
            ? element('w:gridSpan', { 'w:val': String(Math.round(cell.spridning)) })
            : '') +
          (cell.lodratt === 'mitt' || cell.lodratt === 'botten'
            ? element('w:vAlign', { 'w:val': cell.lodratt === 'mitt' ? 'center' : 'bottom' })
            : '') +
          (cell.vmerge === 'restart'
            ? element('w:vMerge', { 'w:val': 'restart' })
            : cell.vmerge === 'continue'
              ? sjalvstangande('w:vMerge')
              : '')
        const tcPr = cellEgenskaper ? element('w:tcPr', null, cellEgenskaper) : ''
        return element('w:tc', null,
          tcPr + (cell.block ?? []).map((del) => skrivBlock(del, ctx)).join(''),
        )
      }).join(''),
    ),
  ).join('')

  return element('w:tbl', null, tblPr + grid + rader)
}

function fältRuns(instruktion, resultat) {
  const tecken = (typ) => element('w:r', null, sjalvstangande('w:fldChar', { 'w:fldCharType': typ }))
  return tecken('begin') +
    element('w:r', null, element('w:instrText', { 'xml:space': 'preserve' }, escapaText(` ${instruktion} `))) +
    tecken('separate') +
    resultat +
    tecken('end')
}

// Innehållsförteckningen skrivs som ett riktigt TOC-fält med rubrikerna som
// förifyllt resultat. Word och LibreOffice kan uppdatera fältet och fylla i
// sidnummer; en läsare utan fältstöd ser ändå rubrikerna.
function skrivInnehållsförteckning(ctx, block) {
  const rader = ctx.rubriker.length
    ? ctx.rubriker
    : [{ niva: 1, text: 'Inga rubriker än.' }]
  const stycken = rader.map((rad, index) => {
    const tabb = block.tabbar?.[rad.niva]
    const pPr = element('w:pPr', null,
      element('w:pStyle', { 'w:val': `TOC${rad.niva}` }) +
      (tabb ? element('w:tabs', null, sjalvstangande('w:tab', {
        'w:val': 'right', 'w:pos': twips(tabb.position), 'w:leader': tabb.ledare,
      })) : '') +
      (rad.niva > 1 ? sjalvstangande('w:ind', { 'w:left': String((rad.niva - 1) * 240) }) : ''))
    const text = element('w:r', null, element('w:t', { 'xml:space': 'preserve' }, escapaText(rad.text)))
    const start = index === 0
      ? element('w:r', null, sjalvstangande('w:fldChar', { 'w:fldCharType': 'begin' })) +
        element('w:r', null, element('w:instrText', { 'xml:space': 'preserve' }, ' TOC \\o "1-6" \\h \\z \\u ')) +
        element('w:r', null, sjalvstangande('w:fldChar', { 'w:fldCharType': 'separate' }))
      : ''
    return element('w:p', null, pPr + start + text)
  })
  const slut = element('w:p', null,
    element('w:r', null, sjalvstangande('w:fldChar', { 'w:fldCharType': 'end' })))
  return element('w:sdt', null,
    element('w:sdtPr', null,
      element('w:docPartObj', null,
        element('w:docPartGallery', { 'w:val': 'Table of Contents' }) +
        sjalvstangande('w:docPartUnique'))) +
    element('w:sdtContent', null,
      element('w:p', null,
        element('w:pPr', null, element('w:pStyle', { 'w:val': 'TOCHeading' })) +
        element('w:r', null, element('w:t', null, 'Innehållsförteckning'))) +
      stycken.join('') + slut))
}

function skrivBlock(block, ctx, options = {}) {
  if (!block) return ''
  if (block.typ === 'stycke' || block.typ === 'rubrik') {
    return skrivParagraph(block, ctx, options)
  }
  if (block.typ === 'lista') {
    // Varje numrerad lista får en egen num-instans så att nästa lista
    // börjar på 1 i stället för att fortsätta den föregående.
    let numId = block.checklista ? null : 1
    if (block.ordnad) {
      ctx.numRäknare = (ctx.numRäknare ?? 2) + 1
      numId = ctx.numRäknare
      ctx.extraNums.push(numId)
    }
    return (block.punkter ?? [])
      .map((punkt) => {
        const runs = block.checklista
          ? [{ text: punkt.bockad ? '☑ ' : '☐ ' }, ...(punkt.runs ?? [])]
          : (punkt.runs ?? [])
        return skrivParagraph(
          {
            typ: 'stycke',
            runs,
            justering: 'vanster',
            ...(block.radavstand ? { radavstand: block.radavstand } : {}),
            ...(block.luftFore ? { luftFore: block.luftFore } : {}),
            ...(block.luftEfter ? { luftEfter: block.luftEfter } : {}),
          },
          ctx,
          { ...options, numId, ilvl: punkt.niva ?? 0 },
        )
      })
      .join('')
  }
  if (block.typ === 'tabell') return skrivTabell(block, ctx)
  if (block.typ === 'bild') return skrivBild(block, ctx)
  if (block.typ === 'sidbrytning') {
    return element('w:p', null, element('w:r', null, sjalvstangande('w:br', { 'w:type': 'page' })))
  }
  if (block.typ === 'innehallsforteckning') return skrivInnehållsförteckning(ctx, block)
  return ''
}

function skrivSida(sida, ctx) {
  const refs = []
  if (ctx.harSidhuvud) {
    refs.push(sjalvstangande('w:headerReference', {
      'w:type': 'default',
      'r:id': 'rIdHeader',
    }))
  }
  if (ctx.harSidfot) {
    refs.push(sjalvstangande('w:footerReference', {
      'w:type': 'default',
      'r:id': 'rIdFooter',
    }))
  }

  const pgSz = sjalvstangande('w:pgSz', {
    'w:w': twips(sida.bredd),
    'w:h': twips(sida.hojd),
  })
  const pgMar = sjalvstangande('w:pgMar', {
    'w:top': twips(sida.marginal.topp),
    'w:right': twips(sida.marginal.hoger),
    'w:bottom': twips(sida.marginal.botten),
    'w:left': twips(sida.marginal.vanster),
    'w:header': '720',
    'w:footer': '720',
    'w:gutter': '0',
  })

  return element('w:sectPr', null, refs.join('') + pgSz + pgMar)
}

function stilRPr(stil = {}, { standard = {} } = {}) {
  const delar = []
  const teckensnitt = stil.teckensnitt ?? standard.teckensnitt
  if (teckensnitt) {
    delar.push(element('w:rFonts', { 'w:ascii': teckensnitt, 'w:hAnsi': teckensnitt }))
  }
  if (stil.fet ?? standard.fet) delar.push(sjalvstangande('w:b'))
  if (stil.kursiv) delar.push(sjalvstangande('w:i'))
  if (stil.understruken) delar.push(element('w:u', { 'w:val': 'single' }))
  if (/^#[0-9a-f]{6}$/i.test(stil.farg ?? '')) delar.push(element('w:color', { 'w:val': stil.farg.slice(1) }))
  const storlek = Number(stil.storlek ?? standard.storlek)
  if (Number.isFinite(storlek) && storlek > 0) {
    delar.push(element('w:sz', { 'w:val': String(Math.round(storlek * 2)) }))
  }
  return delar.join('')
}

// Dokumentets egna stilar (typsnitt och storlek för brödtext och rubriker)
// följer med i exporten. Annars blir ett dokument i Calibri 11 till
// Liberation Serif 12 så fort det laddas ner.
function skrivStilar(dokStilar = {}, egnaStilar = new Map()) {
  const stilar = []
  const normal = dokStilar?.Normal ?? {}
  stilar.push(element('w:docDefaults', null,
    element('w:rPrDefault', null,
      element('w:rPr', null,
        stilRPr(normal, { standard: { teckensnitt: 'Liberation Serif', storlek: 12 } })),
    ),
  ))

  stilar.push(element('w:style', {
    'w:type': 'paragraph',
    'w:default': '1',
    'w:styleId': 'Normal',
  }, element('w:name', { 'w:val': 'Normal' })))

  for (const rubrik of RUBRIKER) {
    const egen = dokStilar?.[`Rubrik${rubrik.niva}`] ?? {}
    stilar.push(element('w:style', {
      'w:type': 'paragraph',
      'w:styleId': `Rubrik${rubrik.niva}`,
    },
      element('w:name', { 'w:val': `heading ${rubrik.niva}` }) +
      element('w:basedOn', { 'w:val': 'Normal' }) +
      element('w:next', { 'w:val': 'Normal' }) +
      element('w:pPr', null, element('w:outlineLvl', { 'w:val': String(rubrik.niva - 1) })) +
      element('w:rPr', null,
        stilRPr(egen, { standard: { fet: true, storlek: rubrik.storlek / 2 } })),
    ))
  }

  for (const [namn, stilId] of egnaStilar) {
    stilar.push(element('w:style', { 'w:type': 'paragraph', 'w:styleId': stilId },
      element('w:name', { 'w:val': namn }) +
      element('w:basedOn', { 'w:val': 'Normal' }) +
      element('w:rPr', null, stilRPr(dokStilar?.[namn] ?? {})),
    ))
  }

  stilar.push(element('w:style', { 'w:type': 'paragraph', 'w:styleId': 'TOCHeading' },
    element('w:name', { 'w:val': 'TOC Heading' }) +
    element('w:basedOn', { 'w:val': 'Normal' }) +
    element('w:rPr', null, sjalvstangande('w:b') + element('w:sz', { 'w:val': '28' })),
  ))
  for (let niva = 1; niva <= 6; niva += 1) {
    stilar.push(element('w:style', { 'w:type': 'paragraph', 'w:styleId': `TOC${niva}` },
      element('w:name', { 'w:val': `toc ${niva}` }) +
      element('w:basedOn', { 'w:val': 'Normal' }),
    ))
  }

  stilar.push(element('w:style', {
    'w:type': 'character',
    'w:styleId': 'Hyperlink',
  },
    element('w:name', { 'w:val': 'Hyperlink' }) +
    element('w:rPr', null,
      element('w:color', { 'w:val': '0563C1' }) +
      element('w:u', { 'w:val': 'single' }),
    ),
  ))

  return xmlDokument(element('w:styles', { 'xmlns:w': NS.w }, stilar.join('')))
}

function skrivNumrering(extraNum = []) {
  function nivåer(format, symbol) {
    const ut = []
    for (let i = 0; i < 9; i += 1) {
      ut.push(element('w:lvl', { 'w:ilvl': String(i) },
        element('w:start', { 'w:val': '1' }) +
        element('w:numFmt', { 'w:val': format }) +
        element('w:lvlText', { 'w:val': format === 'bullet' ? symbol : `%${i + 1}.` }) +
        element('w:lvlJc', { 'w:val': 'left' }) +
        element('w:pPr', null,
          sjalvstangande('w:ind', { 'w:left': String(720 * (i + 1)), 'w:hanging': '360' }),
        ) +
        (format === 'bullet'
          ? element('w:rPr', null,
            element('w:rFonts', { 'w:ascii': 'Liberation Sans', 'w:hAnsi': 'Liberation Sans' }),
          )
          : ''),
      ))
    }
    return ut.join('')
  }

  return xmlDokument(element('w:numbering', { 'xmlns:w': NS.w },
    element('w:abstractNum', { 'w:abstractNumId': '1' },
      element('w:multiLevelType', { 'w:val': 'hybridMultilevel' }) + nivåer('bullet', '•'),
    ) +
    element('w:abstractNum', { 'w:abstractNumId': '2' },
      element('w:multiLevelType', { 'w:val': 'hybridMultilevel' }) + nivåer('decimal', '%1.'),
    ) +
    element('w:num', { 'w:numId': '1' }, element('w:abstractNumId', { 'w:val': '1' })) +
    element('w:num', { 'w:numId': '2' }, element('w:abstractNumId', { 'w:val': '2' })) +
    // Num-instanser som delar abstractNum fortsätter räkningen i Word och
    // LibreOffice om de inte uttryckligen börjar om.
    extraNum.map((id) =>
      element('w:num', { 'w:numId': String(id) },
        element('w:abstractNumId', { 'w:val': '2' }) +
        Array.from({ length: 9 }, (_, ilvl) =>
          element('w:lvlOverride', { 'w:ilvl': String(ilvl) },
            sjalvstangande('w:startOverride', { 'w:val': '1' }))).join('')),
    ).join(''),
  ))
}

function skrivHuvud(tag, blocks, ctx, { sidnummer = false } = {}) {
  const rot = tag === 'hdr' ? 'w:hdr' : 'w:ftr'
  const text = (värde) => element('w:r', null, element('w:t', { 'xml:space': 'preserve' }, värde))
  const egetFält = (blocks ?? []).some((block) =>
    (block?.runs ?? []).some((run) => run?.sidnummer))
  const innehåll = (blocks ?? [])
    .map((block) => skrivBlock(block, ctx, { länkar: false }))
    .join('') +
    (sidnummer && !egetFält
      ? element('w:p', null,
        element('w:pPr', null, element('w:jc', { 'w:val': 'center' })) +
        text('Sida ') + fältRuns('PAGE', text('1')) + text(' av ') + fältRuns('NUMPAGES', text('1')))
      : '')
  return xmlDokument(element(rot, { 'xmlns:w': NS.w, 'xmlns:r': NS.r }, innehåll))
}

function skrivContentTypes(ctx) {
  const defaults = [
    ['rels', 'application/vnd.openxmlformats-package.relationships+xml'],
    ['xml', 'application/xml'],
    ['png', 'image/png'],
    ['jpeg', 'image/jpeg'],
    ['gif', 'image/gif'],
    ['webp', 'image/webp'],
  ]
  const overrides = [
    ['/word/document.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'],
    ['/word/styles.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml'],
    ['/word/numbering.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml'],
    ['/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'],
  ]
  for (const typ of ctx.notdelar) {
    overrides.push([`/word/${typ}s.xml`, `application/vnd.openxmlformats-officedocument.wordprocessingml.${typ}s+xml`])
  }
  if (ctx.harSidhuvud) overrides.push(['/word/header1.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml'])
  if (ctx.harSidfot) overrides.push(['/word/footer1.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml'])

  return xmlDokument(element('Types', {
    xmlns: 'http://schemas.openxmlformats.org/package/2006/content-types',
  },
    defaults.map(([ext, typ]) => sjalvstangande('Default', { Extension: ext, ContentType: typ })).join('') +
    overrides.map(([del, typ]) => sjalvstangande('Override', { PartName: del, ContentType: typ })).join(''),
  ))
}

function skrivPaketRels() {
  return xmlDokument(element('Relationships', {
    xmlns: 'http://schemas.openxmlformats.org/package/2006/relationships',
  },
    sjalvstangande('Relationship', {
      Id: 'rId1',
      Type: REL_TYPER.dokument,
      Target: 'word/document.xml',
    }) +
    sjalvstangande('Relationship', {
      Id: 'rId2',
      Type: REL_TYPER.core,
      Target: 'docProps/core.xml',
    }),
  ))
}

function skrivCore(dok) {
  return xmlDokument(element('cp:coreProperties', {
    'xmlns:cp': 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties',
    'xmlns:dc': 'http://purl.org/dc/elements/1.1/',
    'xmlns:dcterms': 'http://purl.org/dc/terms/',
    'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
  }, element('dc:title', null, escapaText(dok.titel ?? ''))))
}

function skrivDokumentRels(ctx) {
  const rels = [
    sjalvstangande('Relationship', {
      Id: 'rIdStyles',
      Type: REL_TYPER.stilar,
      Target: 'styles.xml',
    }),
    sjalvstangande('Relationship', {
      Id: 'rIdNumbering',
      Type: REL_TYPER.numrering,
      Target: 'numbering.xml',
    }),
  ]

  for (const typ of ctx.notdelar) {
    rels.push(sjalvstangande('Relationship', {
      Id: 'rId' + typ, Type: `${NS.r}/${typ}s`, Target: `${typ}s.xml`,
    }))
  }
  if (ctx.harSidhuvud) {
    rels.push(sjalvstangande('Relationship', {
      Id: 'rIdHeader',
      Type: REL_TYPER.sidhuvud,
      Target: 'header1.xml',
    }))
  }
  if (ctx.harSidfot) {
    rels.push(sjalvstangande('Relationship', {
      Id: 'rIdFooter',
      Type: REL_TYPER.sidfot,
      Target: 'footer1.xml',
    }))
  }

  for (const bild of ctx.media.values()) {
    rels.push(sjalvstangande('Relationship', {
      Id: bild.rId,
      Type: REL_TYPER.bild,
      Target: `media/${bild.namn}`,
    }))
  }
  for (const [href, rId] of ctx.länkar) {
    rels.push(sjalvstangande('Relationship', {
      Id: rId,
      Type: REL_TYPER.lank,
      Target: href,
      TargetMode: 'External',
    }))
  }

  return xmlDokument(element('Relationships', {
    xmlns: 'http://schemas.openxmlformats.org/package/2006/relationships',
  }, rels.join('')))
}

export function skrivDocx(dok, bilder = new Map()) {
  const relRäknare = { värde: 10 }
  const media = new Map()
  let bildIndex = 0
  const länkKarta = new Map()
  let länkRäknare = 0

  const ctx = {
    noter: { footnote: [], endnote: [] },
    harSidhuvud: Array.isArray(dok.sidhuvud) && dok.sidhuvud.length > 0,
    harSidfot: (Array.isArray(dok.sidfot) && dok.sidfot.length > 0) || Boolean(dok.sida?.visaSidnummer),
    rubriker: (dok.block ?? [])
      .filter((block) => block?.typ === 'rubrik')
      .map((block) => ({
        niva: Math.min(6, Math.max(1, Math.round(Number(block.niva)) || 1)),
        text: (block.runs ?? []).map((run) => run.text).join('') || '(tom rubrik)',
      })),
    egnaStilar: new Map(),
    stilId(namn) {
      if (!dok.stilar || !Object.hasOwn(dok.stilar, namn) || /^Rubrik[1-6]$/.test(namn)) return null
      if (!this.egnaStilar.has(namn)) this.egnaStilar.set(namn, `Stil${this.egnaStilar.size + 1}`)
      return this.egnaStilar.get(namn)
    },
    extraNums: [],
    numRäknare: 2,
    media,
    länkar: länkKarta,
    länkId(href) {
      if (länkKarta.has(href)) return länkKarta.get(href)
      const rId = `rIdLink${(länkRäknare += 1)}`
      länkKarta.set(href, rId)
      return rId
    },
    bildInfo(block) {
      if (!bilder.has(block.fil)) return null
      if (media.has(block.fil)) return media.get(block.fil)
      const bild = bilder.get(block.fil)
      const ändelse = MIME_ÄNDELSE[bild.mime] ?? 'png'
      const namn = `image${(bildIndex += 1)}.${ändelse}`
      const rId = `rIdBild${bildIndex}`
      const info = { rId, namn, index: bildIndex - 1, data: bild.data }
      media.set(block.fil, info)
      relRäknare.värde += 1
      return info
    },
  }

  const kropp = skrivBrödtext(dok.block ?? [], ctx) + skrivSida(dok.sida, ctx)

  const documentXml = xmlDokument(element('w:document', {
    'xmlns:w': NS.w,
    'xmlns:r': NS.r,
    'xmlns:wp': NS.wp,
    'xmlns:wps': NS.wps,
    'xmlns:a': NS.a,
    'xmlns:pic': NS.pic,
  }, element('w:body', null, kropp)))

  const poster = new Map()
  ctx.notdelar = Object.keys(ctx.noter).filter((typ) => ctx.noter[typ].length)
  for (const typ of ctx.notdelar) {
    const noter = ctx.noter[typ].map((text, i) => {
      const nummer = element('w:r', null, rPr({ upphöjd: true }) + sjalvstangande('w:' + typ + 'Ref'))
      const innehåll = text.split('\n').map((rad, j) =>
        element('w:p', null, (j ? '' : nummer) + skrivRun({ text: j ? rad : ' ' + rad }, ctx)),
      ).join('')
      return element('w:' + typ, { 'w:id': i + 1 }, innehåll)
    })
    poster.set(`word/${typ}s.xml`, xmlDokument(element('w:' + typ + 's', { 'xmlns:w': NS.w }, noter.join(''))))
  }
  poster.set('[Content_Types].xml', skrivContentTypes(ctx))
  poster.set('_rels/.rels', skrivPaketRels())
  poster.set('docProps/core.xml', skrivCore(dok))
  poster.set('word/document.xml', documentXml)
  poster.set('word/_rels/document.xml.rels', skrivDokumentRels(ctx))

  if (ctx.harSidhuvud) poster.set('word/header1.xml', skrivHuvud('hdr', dok.sidhuvud, ctx))
  if (ctx.harSidfot) {
    poster.set('word/footer1.xml', skrivHuvud('ftr', dok.sidfot, ctx, {
      sidnummer: Boolean(dok.sida?.visaSidnummer),
    }))
  }
  // Stilarna skrivs sist: först då är det känt vilka egna styckestilar som används.
  poster.set('word/styles.xml', skrivStilar(dok.stilar, ctx.egnaStilar))
  // Numreringen skrivs efter sidhuvud/sidfot så att deras listor också får
  // egna num-instanser.
  poster.set('word/numbering.xml', skrivNumrering(ctx.extraNums))

  for (const bild of media.values()) {
    poster.set(`word/media/${bild.namn}`, bild.data)
  }

  return skrivZip(poster)
}
