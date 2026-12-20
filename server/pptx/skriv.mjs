// PPTX-export. Bygger ett minimalt PowerPoint-paket: master, layout, tema,
// bilder, talaranteckningar och media. Samma zip- och XML-skrivare som DOCX.

import { dold, fästpunkt, lagerordning, lagernamn } from '../../web/rita/lager.js'
import { skrivZip } from '../ooxml/zip-skriv.mjs'
import {
  element,
  sjalvstangande,
  dokument as xmlDokument,
  escapaText,
} from '../ooxml/skriv-xml.mjs'

const NS = {
  p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
}

const REL = {
  office: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument',
  core: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
  master: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster',
  layout: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout',
  theme: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme',
  slide: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide',
  notes: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide',
  image: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
}

const MIME_ÄNDELSE = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
}

function emu(px) {
  return String(Math.round(Number(px) * 9525))
}

function rotVärde(rotation) {
  return String(Math.round(Number(rotation ?? 0) * 60000))
}

function prst(form) {
  if (form === 'rundad-rektangel') return 'roundRect'
  if (form === 'ellips') return 'ellipse'
  if (form === 'linje') return 'line'
  if (form === 'pil') return 'rightArrow'
  if (form === 'triangel') return 'triangle'
  if (form === 'stjärna') return 'star5'
  if (form === 'romb') return 'diamond'
  if (form === 'hexagon') return 'hexagon'
  if (form === 'parallellogram') return 'parallelogram'
  if (form === 'chevron') return 'chevron'
  if (form === 'plus') return 'mathPlus'
  if (form === 'dubbelpil') return 'leftRightArrow'
  return 'rect'
}

function algn(justering) {
  if (justering === 'center') return 'ctr'
  if (justering === 'hoger') return 'r'
  if (justering === 'justera') return 'just'
  return 'l'
}

function anchor(lodratt) {
  if (lodratt === 'mitten') return 'ctr'
  if (lodratt === 'botten') return 'b'
  return 't'
}

// En linje som går från höger till vänster eller nerifrån och upp skrivs i
// OOXML som en vanlig ruta med flipH/flipV.
function vändning(elementData) {
  const fran = elementData?.linje?.fran
  const till = elementData?.linje?.till
  if (!fran || !till) return {}
  return {
    ...(Number(fran.x) > Number(till.x) ? { flipH: '1' } : {}),
    ...(Number(fran.y) > Number(till.y) ? { flipV: '1' } : {}),
  }
}

function xfrmBlock(elementData, { förTavla = false } = {}) {
  const xfrm = element('a:xfrm', { rot: rotVärde(elementData.rotation), ...vändning(elementData) },
    sjalvstangande('a:off', { x: emu(elementData.x), y: emu(elementData.y) }) +
    sjalvstangande('a:ext', {
      cx: emu(elementData.bredd),
      cy: emu(elementData.hojd),
    }),
  )
  return förTavla ? element('p:xfrm', { rot: rotVärde(elementData.rotation) },
    sjalvstangande('a:off', { x: emu(elementData.x), y: emu(elementData.y) }) +
    sjalvstangande('a:ext', {
      cx: emu(elementData.bredd),
      cy: emu(elementData.hojd),
    }),
  ) : xfrm
}

function skrivRPr(run, tema) {
  const attr = { lang: 'sv-SE' }
  if (run.storlek) attr.sz = String(Math.round(Number(run.storlek) * 100))
  if (run.versaler) attr.cap = run.versaler
  if (run.fet) attr.b = '1'
  if (run.kursiv) attr.i = '1'
  if (run.understruken) attr.u = 'sng'
  if (run.genomstruken) attr.strike = 'sngStrike'
  if (run.teckenavstand) attr.spc = String(Math.round(Number(run.teckenavstand) * 100))
  if (run.upphöjd) attr.baseline = '30000'
  else if (run.nedsänkt) attr.baseline = '-25000'

  const barn = []
  const färg = run.farg ?? tema?.farger?.text
  if (färg) {
    barn.push(element('a:solidFill', null, sjalvstangande('a:srgbClr', { val: färg.slice(1) })))
  }
  if (run.teckensnitt) {
    barn.push(sjalvstangande('a:latin', { typeface: run.teckensnitt }))
  }
  return element('a:rPr', attr, barn.join(''))
}

function skrivRuns(runs, tema, justering = 'vanster', styckestilar = null) {
  const stycken = []
  let aktuell = []
  let rad = 0
  let första = 0

  // Varje stycke kan ha egen justering och eget indrag; saknas en egen stil
  // gäller formens justering.
  const pPr = (index) => {
    const stil = styckestilar?.[index] ?? null
    const egen = stil?.justering ?? justering
    // Justeringen skrivs ut för varje stycke, även vänsterställd. Utan den
    // på det första stycket kan en inläsare ta ett senare styckes
    // justering för hela formens.
    const attr = { algn: algn(egen) }
    if (stil?.marL) attr.marL = emu(stil.marL)
    if (stil?.indent) attr.indent = emu(stil.indent)
    if (stil?.niva) attr.lvl = String(stil.niva)
    const avstånd = (namn, mått) => mått ? element(namn, null, mått.pt !== undefined
      ? sjalvstangande('a:spcPts', { val: Math.round(mått.pt * 100) })
      : sjalvstangande('a:spcPct', { val: Math.round(mått.andel * 100000) })) : ''
    let punkt = ''
    if (stil?.punkt === false) punkt = sjalvstangande('a:buNone')
    else if (stil?.punkt) punkt = sjalvstangande('a:buChar', { char: stil.punkt })
    else if (stil?.numrering) punkt = sjalvstangande('a:buAutoNum', {
      type: stil.numrering, ...(stil.start ? { startAt: stil.start } : {}),
    })
    return element('a:pPr', attr, avstånd('a:lnSpc', stil?.radavstand) +
      avstånd('a:spcBef', stil?.fore) + avstånd('a:spcAft', styckestilar?.[rad]?.efter) + punkt)
  }

  const avsluta = () => {
    const innehåll = aktuell.join('')
    stycken.push(element('a:p', null,
      pPr(första) +
      (innehåll || sjalvstangande('a:endParaRPr', { lang: 'sv-SE' })),
    ))
    aktuell = []
  }

  for (const run of runs ?? []) {
    const delar = String(run.text ?? '').split('\n')
    for (const [index, del] of delar.entries()) {
      if (index) {
        if (styckestilar?.[rad + 1]?.fortsättning) aktuell.push(sjalvstangande('a:br'))
        else {
          avsluta()
          första = rad + 1
        }
        rad++
      }
      if (del) {
        aktuell.push(element('a:r', null,
          skrivRPr(run, tema) +
          element('a:t', null, escapaText(del)),
        ))
      }
    }
  }
  avsluta()
  if (!stycken.length) stycken.push(element('a:p'))
  return stycken
}

function skrivTxBody(elementData, tema, { text = false } = {}) {
  const runs = elementData.runs ?? []
  const stycken = skrivRuns(runs, tema, elementData.justering, elementData.stycken)
  const insats = elementData.insats
  const krympning = elementData.krympning
  const body = element('a:bodyPr', {
    wrap: 'square',
    anchor: anchor(elementData.lodratt),
    // En importerad textruta bär med sig sina egna marginaler; en ruta som
    // ritats i ting får tings egna.
    ...(insats
      ? {
        lIns: emu(insats.vanster ?? 0),
        tIns: emu(insats.topp ?? 0),
        rIns: emu(insats.hoger ?? 0),
        bIns: emu(insats.botten ?? 0),
      }
      : text ? { lIns: '45720', tIns: '27432', rIns: '45720', bIns: '27432' } : {}),
  }, krympning ? sjalvstangande('a:normAutofit', {
    fontScale: Math.round(krympning.skala * 100000),
    lnSpcReduction: Math.round(krympning.minskning * 100000),
  }) : '')
  return element('p:txBody', null, body + sjalvstangande('a:lstStyle') + stycken.join(''))
}

// CSS-vinkeln (duk.js: 0deg = uppåt, medurs) och OOXML:s <a:lin ang> (0 = åt
// höger, medurs, i 60000-delar av en grad) räknas från olika nollägen.
function gradientVinkel(vinkel) {
  return Math.round(((Number(vinkel) || 0) - 90 + 360) % 360 * 60000)
}

function skrivFyllning(fyllning) {
  if (fyllning && typeof fyllning === 'object' && fyllning.typ === 'gradient') {
    return element('a:gradFill', { rotWithShape: '1' },
      element('a:gsLst', null,
        element('a:gs', { pos: '0' },
          sjalvstangande('a:srgbClr', { val: (fyllning.from ?? '#ffffff').slice(1) })) +
        element('a:gs', { pos: '100000' },
          sjalvstangande('a:srgbClr', { val: (fyllning.to ?? '#ffffff').slice(1) })),
      ) +
      sjalvstangande('a:lin', { ang: String(gradientVinkel(fyllning.vinkel)), scaled: '1' }),
    )
  }
  if (fyllning === 'transparent') return element('a:noFill', null, '')
  return element('a:solidFill', null,
    sjalvstangande('a:srgbClr', { val: (fyllning ?? '#ffffff').slice(1) }))
}

function skrivSp(elementData, ctx, id) {
  const ärText = elementData.typ === 'text' && !elementData.fyllning
  const prstGeom = element('a:prstGeom', { prst: prst(elementData.form) }, sjalvstangande('a:avLst'))

  const fyllning = ärText
    ? element('a:noFill', null, '')
    : skrivFyllning(elementData.fyllning)
  const ln = element('a:ln', {
    w: String(Math.round((elementData.linje?.bredd ?? 1) * 9525)),
  },
    (elementData.linje?.bredd
      ? element('a:solidFill', null,
        sjalvstangande('a:srgbClr', {
          val: (elementData.linje.farg ?? '#8c8c8c').slice(1),
        }),
      )
      : element('a:noFill', null, '')) +
    // Pilspetsarna skrevs tidigare inte alls; en inläst pil försvann vid
    // nästa export.
    (elementData.linje?.pilStart ? sjalvstangande('a:headEnd', { type: 'triangle' }) : '') +
    (elementData.linje?.pilSlut ? sjalvstangande('a:tailEnd', { type: 'triangle' }) : ''),
  )

  const spPr = element('p:spPr', null, xfrmBlock(elementData) + prstGeom + fyllning + ln)
  const txBody = skrivTxBody(elementData, ctx.tema, { text: ärText })

  return element('p:sp', null,
    element('p:nvSpPr', null,
      sjalvstangande('p:cNvPr', {
        id: String(id),
        name: `${elementData.typ === 'text' ? 'Text' : 'Form'} ${id}`,
      }) +
      (ärText ? sjalvstangande('p:cNvSpPr', { txBox: '1' }) : sjalvstangande('p:cNvSpPr')) +
      sjalvstangande('p:nvPr'),
    ) + spPr + txBody,
  )
}

function skrivBild(elementData, ctx, id, rId) {
  return element('p:pic', null,
    element('p:nvPicPr', null,
      sjalvstangande('p:cNvPr', { id: String(id), name: elementData.text || `Bild ${id}` }) +
      sjalvstangande('p:cNvPicPr') +
      sjalvstangande('p:nvPr'),
    ) +
    element('p:blipFill', null,
      sjalvstangande('a:blip', { 'r:embed': rId }) +
      (elementData.beskarning
        ? sjalvstangande('a:srcRect', {
          l: String(Math.round((elementData.beskarning.vanster ?? 0) * 100000)),
          t: String(Math.round((elementData.beskarning.topp ?? 0) * 100000)),
          r: String(Math.round((elementData.beskarning.hoger ?? 0) * 100000)),
          b: String(Math.round((elementData.beskarning.botten ?? 0) * 100000)),
        })
        : '') +
      element('a:stretch', null, sjalvstangande('a:fillRect')),
    ) +
    element('p:spPr', null,
      xfrmBlock(elementData) +
      element('a:prstGeom', { prst: elementData.bildform ?? 'rect' }, sjalvstangande('a:avLst')),
    ),
  )
}

function skrivTabell(elementData, ctx, id) {
  const rader = elementData.rader ?? []
  const kolumner = Math.max(1, ...rader.map((rad) => rad.length))
  const bredder = Array.isArray(elementData.kolumnbredder) && elementData.kolumnbredder.length
    ? elementData.kolumnbredder
    : Array.from({ length: kolumner }, () => Number(elementData.bredd) / kolumner)
  const radHojd = Math.max(1, Math.round(Number(elementData.hojd) / Math.max(1, rader.length)))

  const grid = element('a:tblGrid', null,
    Array.from({ length: kolumner }, (_, kol) =>
      sjalvstangande('a:gridCol', { w: emu(bredder[kol] ?? bredder[0]) }),
    ).join(''),
  )

  const trar = rader.map((rad) =>
    element('a:tr', { h: emu(radHojd) },
      Array.from({ length: kolumner }, (_, kol) => {
        const text = rad[kol]?.text ?? ''
        return element('a:tc', null,
          element('a:txBody', null,
            sjalvstangande('a:bodyPr') +
            sjalvstangande('a:lstStyle') +
            element('a:p', null,
              text
                ? element('a:r', null,
                  sjalvstangande('a:rPr', { lang: 'sv-SE' }) +
                  element('a:t', null, escapaText(text)),
                )
                : '',
            ),
          ) +
          sjalvstangande('a:tcPr'),
        )
      }).join(''),
    ),
  ).join('')

  return element('p:graphicFrame', null,
    element('p:nvGraphicFramePr', null,
      sjalvstangande('p:cNvPr', { id: String(id), name: `Tabell ${id}` }) +
      sjalvstangande('p:cNvGraphicFramePr') +
      sjalvstangande('p:nvPr'),
    ) +
    xfrmBlock(elementData, { förTavla: true }) +
    element('a:graphic', null,
      element('a:graphicData', {
        uri: 'http://schemas.openxmlformats.org/drawingml/2006/table',
      },
        element('a:tbl', null,
          element('a:tblPr', { firstRow: '1', bandRow: '1' }) + grid + trar,
        ),
      ),
    ),
  )
}

// Grupper får ett eget lokalt koordinatsystem i PPTX. Det gör att även
// roterade grupper i flera nivåer går att bearbeta vidare i Impress.
function spTreeBarn(ctx, slide, slideIndex) {
  let nästaId = 2
  function skrivObjekt(objekt) {
    const id = nästaId++
    if (objekt.typ === 'bild') {
      const rId = ctx.bildRel(slideIndex, objekt.fil)
      return rId ? skrivBild(objekt, ctx, id, rId) : ''
    }
    if (objekt.typ === 'tabell') return skrivTabell(objekt, ctx, id)
    if (objekt.typ !== 'grupp') return skrivSp(objekt, ctx, id)
    const mått = { cx: emu(objekt.bredd), cy: emu(objekt.hojd) }
    const barn = objekt.barn.map(del => skrivObjekt({
      ...del,
      x: del.xPct * objekt.bredd,
      y: del.yPct * objekt.hojd,
      bredd: del.breddPct * objekt.bredd,
      hojd: del.hojdPct * objekt.hojd,
    })).join('')
    return element('p:grpSp', null,
      element('p:nvGrpSpPr', null,
        sjalvstangande('p:cNvPr', { id: String(id), name: `Grupp ${id}` }) +
        sjalvstangande('p:cNvGrpSpPr') + sjalvstangande('p:nvPr')) +
      element('p:grpSpPr', null,
        element('a:xfrm', { rot: rotVärde(objekt.rotation) },
          sjalvstangande('a:off', { x: emu(objekt.x), y: emu(objekt.y) }) +
          sjalvstangande('a:ext', mått) +
          sjalvstangande('a:chOff', { x: '0', y: '0' }) +
          sjalvstangande('a:chExt', mått))) + barn)
  }

  const synliga = (slide.element ?? []).filter(el => !dold(slide, el)).sort(lagerordning)
  const objekt = new Map(synliga.map(el => [el.id, el]))
  const nummer = new Map()
  const egenskaper = []
  const former = synliga.map(el => {
    const id = nästaId
    const xml = skrivObjekt(el)
    if (!xml) return ''
    nummer.set(el.id, id)
    if (el.underlag || el.lager || el.fastpunkt || el.animering) {
      egenskaper.push(sjalvstangande('t:objekt', {
        id, lager: lagernamn(el), fastpunkt: el.fastpunkt, animering: el.animering,
      }))
    }
    return xml
  })
  // Exportera kopplingarnas synliga linjer bakom objekten.
  const linjer = []
  for (const [a, b] of slide.kopplingar ?? []) {
    if (!nummer.has(a) || !nummer.has(b)) continue
    const fran = fästpunkt(objekt.get(a))
    const till = fästpunkt(objekt.get(b))
    egenskaper.push(sjalvstangande('t:koppling', { id: nästaId, a: nummer.get(a), b: nummer.get(b) }))
    linjer.push(skrivObjekt({
      typ: 'form', form: 'linje', fyllning: 'transparent',
      x: Math.min(fran.x, till.x), y: Math.min(fran.y, till.y),
      bredd: Math.abs(fran.x - till.x), hojd: Math.abs(fran.y - till.y),
      linje: { fran, till, bredd: 3, farg: '#576975' },
    }))
  }
  // Vanliga former och linjer är läsbara även utan tings tillägg.
  // Referenserna följer OOXML-id:n, aldrig fil-id:n från Drive.
  const tillägg = egenskaper.length ? element('p:extLst', null,
    element('p:ext', { uri: 'urn:ting:objekt:1' },
      element('t:objektlista', {
        'xmlns:t': 'urn:ting:objekt:1',
        underlag: slide.underlag, mellan1: slide.mellan1, mellan2: slide.mellan2, mellan3: slide.mellan3,
      }, egenskaper))) : ''
  return { xml: linjer.join('') + former.join(''), tillägg, nästaId }
}

function spTreeBoilerplate() {
  return element('p:nvGrpSpPr', null,
    sjalvstangande('p:cNvPr', { id: '1', name: '' }) +
    sjalvstangande('p:cNvGrpSpPr') +
    sjalvstangande('p:nvPr'),
  ) +
  element('p:grpSpPr', null,
    element('a:xfrm', null,
      sjalvstangande('a:off', { x: '0', y: '0' }) +
      sjalvstangande('a:ext', { cx: '0', cy: '0' }) +
      sjalvstangande('a:chOff', { x: '0', y: '0' }) +
      sjalvstangande('a:chExt', { cx: '0', cy: '0' }),
    ),
  )
}

// Bildövergångar. Impress och PowerPoint läser <p:transition> direkt under
// <p:sld>, efter clrMapOvr. tings övergångar motsvarar enkla
// standardeffekterna; "ingen" skriver inget element alls.
const ÖVERGÅNG_XML = {
  svep: () => sjalvstangande('p:wipe', { dir: 'r' }),
  toning: () => sjalvstangande('p:fade'),
  glid: () => sjalvstangande('p:push', { dir: 'l' }),
  zoom: () => sjalvstangande('p:zoom', { dir: 'in' }),
}

function skrivÖvergång(övergång) {
  const inre = ÖVERGÅNG_XML[övergång]
  if (!inre) return ''
  return element('p:transition', { spd: 'med' }, inre())
}

function skrivSlide(slide, slideIndex, storlek, ctx) {
  const barn = spTreeBarn(ctx, slide, slideIndex)
  const bg = element('p:bg', null,
    element('p:bgPr', null,
      element('a:solidFill', null,
        sjalvstangande('a:srgbClr', { val: (slide.bakgrund ?? '#ffffff').slice(1) }),
      ) +
      sjalvstangande('a:effectLst'),
    ),
  )

  const innehåll = element('p:cSld', null,
    bg +
    element('p:spTree', null, spTreeBoilerplate() + barn.xml),
  ) + element('p:clrMapOvr', null, sjalvstangande('a:masterClrMapping')) +
    skrivÖvergång(slide.övergång) + barn.tillägg

  return xmlDokument(element('p:sld', {
    'xmlns:p': NS.p,
    'xmlns:a': NS.a,
    'xmlns:r': NS.r,
  }, innehåll))
}

function skrivNotes(anteckningar) {
  const rader = String(anteckningar ?? '').split('\n').map((rad) =>
    element('a:p', null,
      rad
        ? element('a:r', null,
          sjalvstangande('a:rPr', { lang: 'sv-SE' }) +
          element('a:t', null, escapaText(rad)),
        )
        : sjalvstangande('a:endParaRPr', { lang: 'sv-SE' }),
    ),
  ).join('')

  return xmlDokument(element('p:notes', {
    'xmlns:p': NS.p,
    'xmlns:a': NS.a,
    'xmlns:r': NS.r,
  },
    element('p:cSld', null,
      element('p:spTree', null,
        spTreeBoilerplate() +
        element('p:sp', null,
          element('p:nvSpPr', null,
            sjalvstangande('p:cNvPr', { id: '2', name: 'Anteckningar' }) +
            element('p:cNvSpPr', null, sjalvstangande('a:spLocks', { noGrp: '1' })) +
            element('p:nvPr', null, sjalvstangande('p:ph', { type: 'body', idx: '1' })),
          ) +
          element('p:spPr') +
          element('p:txBody', null,
            sjalvstangande('a:bodyPr') +
            sjalvstangande('a:lstStyle') +
            (rader || element('a:p')),
          ),
        ),
      ),
    ) +
    element('p:clrMapOvr', null, sjalvstangande('a:masterClrMapping')),
  ))
}

function skrivMaster() {
  return xmlDokument(element('p:sldMaster', {
    'xmlns:p': NS.p,
    'xmlns:a': NS.a,
    'xmlns:r': NS.r,
  },
    element('p:cSld', null, element('p:spTree', null, spTreeBoilerplate())) +
    element('p:clrMap', {
      bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2',
      accent1: 'accent1', accent2: 'accent2', accent3: 'accent3',
      accent4: 'accent4', accent5: 'accent5', accent6: 'accent6',
      hlink: 'hlink', folHlink: 'folHlink',
    }) +
    element('p:sldLayoutIdLst', null,
      element('p:sldLayoutId', { id: '2147483649', 'r:id': 'rId1' }, ''),
    ) +
    element('p:txStyles', null,
      element('p:titleStyle', null, element('a:lvl1pPr', { algn: 'l' }, sjalvstangande('a:defRPr', { sz: '4400' }))) +
      element('p:bodyStyle', null, element('a:lvl1pPr', { algn: 'l' }, sjalvstangande('a:defRPr', { sz: '2400' }))) +
      element('p:otherStyle', null, element('a:lvl1pPr', { algn: 'l' }, sjalvstangande('a:defRPr', { sz: '1800' }))),
    ),
  ))
}

function skrivLayout() {
  return xmlDokument(element('p:sldLayout', {
    'xmlns:p': NS.p,
    'xmlns:a': NS.a,
    'xmlns:r': NS.r,
    type: 'blank',
    preserve: '1',
  },
    element('p:cSld', { name: 'Tom' }, element('p:spTree', null, spTreeBoilerplate())) +
    element('p:clrMapOvr', null, sjalvstangande('a:masterClrMapping')),
  ))
}

function skrivTema(tema) {
  const färg = (namn, värde) => element(namn, null,
    sjalvstangande('a:srgbClr', { val: värde.slice(1) }),
  )
  const accent = tema?.farger?.accent ?? '#1a73e8'
  const text = tema?.farger?.text ?? '#202124'
  const bakgrund = tema?.farger?.bakgrund ?? '#ffffff'
  const typsnitt = tema?.typsnitt ?? 'Liberation Sans'

  return xmlDokument(element('a:theme', { 'xmlns:a': NS.a, name: 'ting' },
    element('a:themeElements', null,
      element('a:clrScheme', { name: 'ting' },
        färg('a:dk1', text) +
        färg('a:lt1', bakgrund) +
        färg('a:dk2', text) +
        färg('a:lt2', bakgrund) +
        färg('a:accent1', accent) +
        färg('a:accent2', accent) +
        färg('a:accent3', accent) +
        färg('a:accent4', accent) +
        färg('a:accent5', accent) +
        färg('a:accent6', accent) +
        färg('a:hlink', accent) +
        färg('a:folHlink', accent),
      ) +
      element('a:fontScheme', { name: 'ting' },
        element('a:majorFont', null, sjalvstangande('a:latin', { typeface: typsnitt })) +
        element('a:minorFont', null, sjalvstangande('a:latin', { typeface: typsnitt })),
      ) +
      element('a:fmtScheme', { name: 'ting' },
        element('a:fillStyleLst', null,
          element('a:solidFill', null, sjalvstangande('a:schemeClr', { val: 'phClr' })) +
          element('a:solidFill', null, sjalvstangande('a:schemeClr', { val: 'phClr' })) +
          element('a:solidFill', null, sjalvstangande('a:schemeClr', { val: 'phClr' })),
        ) +
        element('a:lnStyleLst', null,
          ['9525', '25400', '38100'].map((w) =>
            element('a:ln', { w, cap: 'flat', cmpd: 'sng', algn: 'ctr' },
              element('a:solidFill', null, sjalvstangande('a:schemeClr', { val: 'phClr' })) +
              sjalvstangande('a:prstDash', { val: 'solid' }) +
              sjalvstangande('a:miter', { lim: '800000' }),
            ),
          ).join(''),
        ) +
        element('a:effectStyleLst', null,
          ['', '', ''].map(() => element('a:effectStyle', null, sjalvstangande('a:effectLst'))).join(''),
        ) +
        element('a:bgFillStyleLst', null,
          element('a:solidFill', null, sjalvstangande('a:schemeClr', { val: 'phClr' })) +
          element('a:solidFill', null, sjalvstangande('a:schemeClr', { val: 'phClr' })) +
          element('a:solidFill', null, sjalvstangande('a:schemeClr', { val: 'phClr' })),
        ),
      ),
    ) +
    element('a:objectDefaults') +
    element('a:extraClrSchemeLst'),
  ))
}

function skrivContentTypes(ctx) {
  const overrides = [
    ['/ppt/presentation.xml', 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml'],
    ['/ppt/slideMasters/slideMaster1.xml', 'application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml'],
    ['/ppt/slideLayouts/slideLayout1.xml', 'application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml'],
    ['/ppt/theme/theme1.xml', 'application/vnd.openxmlformats-officedocument.theme+xml'],
    ['/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'],
  ]
  for (let i = 0; i < ctx.antalSlides; i += 1) {
    overrides.push([`/ppt/slides/slide${i + 1}.xml`, 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml'])
  }
  for (const i of ctx.notesIndex) {
    overrides.push([`/ppt/notesSlides/notesSlide${i}.xml`, 'application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml'])
  }

  const defaults = [
    ['rels', 'application/vnd.openxmlformats-package.relationships+xml'],
    ['xml', 'application/xml'],
    ['png', 'image/png'],
    ['jpeg', 'image/jpeg'],
    ['bmp', 'image/bmp'],
    ['tiff', 'image/tiff'],
    ['gif', 'image/gif'],
    ['webp', 'image/webp'],
  ]

  return xmlDokument(element('Types', {
    xmlns: 'http://schemas.openxmlformats.org/package/2006/content-types',
  },
    defaults.map(([ext, typ]) => sjalvstangande('Default', { Extension: ext, ContentType: typ })).join('') +
    overrides.map(([del, typ]) => sjalvstangande('Override', { PartName: del, ContentType: typ })).join(''),
  ))
}

function skrivRels(lista) {
  return xmlDokument(element('Relationships', {
    xmlns: 'http://schemas.openxmlformats.org/package/2006/relationships',
  }, lista.map((rel) => sjalvstangande('Relationship', rel)).join('')))
}

export function skrivPptx(presentation, bilder = new Map()) {
  const media = new Map()
  const slideRels = presentation.slides.map(() => [])
  let mediaIndex = 0

  function bildRel(slideIndex, fil) {
    if (!bilder.has(fil)) return null
    let info = media.get(fil)
    if (!info) {
      const källa = bilder.get(fil)
      const ändelse = MIME_ÄNDELSE[källa.mime] ?? 'png'
      info = {
        namn: `image${(mediaIndex += 1)}.${ändelse}`,
        data: källa.data,
      }
      media.set(fil, info)
    }
    const rId = `rIdBild${slideIndex + 1}_${slideRels[slideIndex].filter((r) => r.Id.startsWith('rIdBild')).length + 1}`
    slideRels[slideIndex].push({
      Id: rId,
      Type: REL.image,
      Target: `../media/${info.namn}`,
    })
    return rId
  }

  const notesIndex = []
  const ctx = {
    tema: presentation.tema,
    bildRel,
    media,
    antalSlides: presentation.slides.length,
    notesIndex,
  }

  const poster = new Map()
  const slidesXml = presentation.slides.map((slide, slideIndex) =>
    skrivSlide(slide, slideIndex, presentation.storlek, ctx),
  )

  // Talaranteckningar
  presentation.slides.forEach((slide, slideIndex) => {
    if (!String(slide.anteckningar ?? '').trim()) return
    const nr = slideIndex + 1
    notesIndex.push(nr)
    poster.set(`ppt/notesSlides/notesSlide${nr}.xml`, skrivNotes(slide.anteckningar))
    poster.set(`ppt/notesSlides/_rels/notesSlide${nr}.xml.rels`, skrivRels([{
      Id: 'rId1',
      Type: REL.slide,
      Target: `../slides/slide${nr}.xml`,
    }]))
    slideRels[slideIndex].push({
      Id: 'rIdNotes',
      Type: REL.notes,
      Target: `../notesSlides/notesSlide${nr}.xml`,
    })
  })

  // Presentation
  const sldIds = presentation.slides.map((_, index) =>
    element('p:sldId', { id: String(256 + index), 'r:id': `rId${index + 2}` }, ''),
  ).join('')

  const presentationXml = xmlDokument(element('p:presentation', {
    'xmlns:p': NS.p,
    'xmlns:a': NS.a,
    'xmlns:r': NS.r,
  },
    element('p:sldMasterIdLst', null,
      sjalvstangande('p:sldMasterId', { id: '2147483648', 'r:id': 'rId1' }),
    ) +
    element('p:sldIdLst', null, sldIds) +
    sjalvstangande('p:sldSz', {
      cx: emu(presentation.storlek.bredd),
      cy: emu(presentation.storlek.hojd),
    }) +
    sjalvstangande('p:notesSz', { cx: '6858000', cy: '9144000' }) +
    element('p:defaultTextStyle', null,
      element('a:lvl1pPr', { algn: 'l' }, sjalvstangande('a:defRPr', { sz: '1800' })),
    ),
  ))

  const presentationRels = [
    { Id: 'rId1', Type: REL.master, Target: 'slideMasters/slideMaster1.xml' },
    ...presentation.slides.map((_, index) => ({
      Id: `rId${index + 2}`,
      Type: REL.slide,
      Target: `slides/slide${index + 1}.xml`,
    })),
  ]

  poster.set('[Content_Types].xml', skrivContentTypes(ctx))
  poster.set('_rels/.rels', skrivRels([
    { Id: 'rId1', Type: REL.office, Target: 'ppt/presentation.xml' },
    { Id: 'rId2', Type: REL.core, Target: 'docProps/core.xml' },
  ]))
  poster.set('docProps/core.xml', xmlDokument(element('cp:coreProperties', {
    'xmlns:cp': 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties',
    'xmlns:dc': 'http://purl.org/dc/elements/1.1/',
  }, element('dc:title', null, escapaText(presentation.titel ?? '')))))
  poster.set('ppt/presentation.xml', presentationXml)
  poster.set('ppt/_rels/presentation.xml.rels', skrivRels(presentationRels))
  poster.set('ppt/slideMasters/slideMaster1.xml', skrivMaster())
  poster.set('ppt/slideMasters/_rels/slideMaster1.xml.rels', skrivRels([
    { Id: 'rId1', Type: REL.layout, Target: '../slideLayouts/slideLayout1.xml' },
    { Id: 'rId2', Type: REL.theme, Target: '../theme/theme1.xml' },
  ]))
  poster.set('ppt/slideLayouts/slideLayout1.xml', skrivLayout())
  poster.set('ppt/slideLayouts/_rels/slideLayout1.xml.rels', skrivRels([
    { Id: 'rId1', Type: REL.master, Target: '../slideMasters/slideMaster1.xml' },
  ]))
  poster.set('ppt/theme/theme1.xml', skrivTema(presentation.tema))

  presentation.slides.forEach((_, index) => {
    poster.set(`ppt/slides/slide${index + 1}.xml`, slidesXml[index])
    const rels = [
      { Id: 'rId1', Type: REL.layout, Target: '../slideLayouts/slideLayout1.xml' },
      ...slideRels[index],
    ]
    poster.set(`ppt/slides/_rels/slide${index + 1}.xml.rels`, skrivRels(rels))
  })

  for (const info of media.values()) {
    poster.set(`ppt/media/${info.namn}`, info.data)
  }

  return skrivZip(poster)
}
