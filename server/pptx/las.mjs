// PPTX-import. Läser PowerPoint Open XML till presentationsmodellen.
// Redigerbar import bevarar grupper och tings kopplingar. För visuell
// jämförelse går det också att läsa ut varje enskild form i bildkoordinater.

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

const EMU_PER_PX = 9525
const EMU_PER_PT = 12700

const MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
}

function tal(varde, standard = 0) {
  const n = Number(varde)
  return Number.isFinite(n) ? n : standard
}

function px(emu) {
  return Math.round(tal(emu) / EMU_PER_PX)
}

const IDENTITET = Object.freeze({ sx: 1, sy: 1, dx: 0, dy: 0, cx: 0, cy: 0 })

function transformera(element, t = IDENTITET) {
  return {
    ...element,
    x: Math.round(t.dx + (element.x - t.cx) * t.sx),
    y: Math.round(t.dy + (element.y - t.cy) * t.sy),
    bredd: Math.max(1, Math.round(element.bredd * t.sx)),
    hojd: Math.max(1, Math.round(element.hojd * t.sy)),
  }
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

// <a:alpha val="N"/> (N i tusendels procent, 0–100000) kan sitta direkt
// under en färgnod och göra den hel- eller delvis genomskinlig — vanligt
// för osynliga ramar (t.ex. en "ram" som bara finns för att ge en text-
// ruta tomt utrymme, eller en tunn linje som bara ska synas via sin
// fyllning). Utan det här tappas genomskinligheten och en osynlig ram
// målas upp som en solid, ofta påfallande tjock, kant.
function alphaFrånNod(färgNod) {
  const alpha = forsta(färgNod, 'alpha')
  if (!alpha) return 1
  const val = Number(attribut(alpha, 'val'))
  return Number.isFinite(val) ? Math.max(0, Math.min(1, val / 100000)) : 1
}

function medAlpha(hex, alpha) {
  if (alpha >= 1) return hex
  const r = Number.parseInt(hex.slice(1, 3), 16)
  const g = Number.parseInt(hex.slice(3, 5), 16)
  const b = Number.parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${Math.round(alpha * 1000) / 1000})`
}

function färgFrånNod(nod, tema = null) {
  if (!nod) return null
  const srgb = hitta(nod, 'srgbClr')
  if (srgb) {
    const val = attribut(srgb, 'val')
    if (val && /^[0-9A-F]{6}$/i.test(val)) return medAlpha(`#${val.toLowerCase()}`, alphaFrånNod(srgb))
  }
  const sys = hitta(nod, 'sysClr')
  if (sys) {
    const val = attribut(sys, 'lastClr')
    if (val && /^[0-9A-F]{6}$/i.test(val)) return medAlpha(`#${val.toLowerCase()}`, alphaFrånNod(sys))
  }
  const scheme = hitta(nod, 'schemeClr')
  if (scheme) {
    const val = attribut(scheme, 'val')
    // tx1/bg1/tx2/bg2 är rollnamn som pekar på temaets dk1/lt1/dk2/lt2.
    const alias = { tx1: 'dk1', tx2: 'dk2', bg1: 'lt1', bg2: 'lt2' }
    const färg = tema?.farger?.[alias[val] ?? val]
    if (färg) return medAlpha(färg, alphaFrånNod(scheme))
  }
  return null
}

// Omvänd av skriv.mjs:s gradientVinkel: OOXML:s <a:lin ang> (0 = åt höger,
// medurs) tillbaka till duk.js:s CSS-vinkel (0 = uppåt, medurs).
function gradientVinkelTillbaka(ang) {
  return Math.round(((tal(ang) / 60000) + 90) % 360)
}

function gradientFrånNod(spPr, tema) {
  const gradFill = forsta(spPr, 'gradFill')
  if (!gradFill) return null
  const stopp = barn(forsta(gradFill, 'gsLst'), 'gs')
    .map((gs) => ({ pos: tal(attribut(gs, 'pos')), farg: färgFrånNod(gs, tema) }))
    .filter((s) => s.farg)
    .sort((a, b) => a.pos - b.pos)
  if (!stopp.length) return null
  const lin = forsta(gradFill, 'lin')
  return {
    typ: 'gradient',
    from: stopp[0].farg,
    to: stopp[stopp.length - 1].farg,
    vinkel: lin ? gradientVinkelTillbaka(attribut(lin, 'ang')) : 0,
  }
}

function läsRPr(rPr, tema) {
  const ut = {}
  if (!rPr) return ut
  if (attribut(rPr, 'b') === '1' || attribut(rPr, 'b') === 'true') ut.fet = true
  if (attribut(rPr, 'i') === '1' || attribut(rPr, 'i') === 'true') ut.kursiv = true
  const u = attribut(rPr, 'u')
  if (u && u !== 'none') ut.understruken = true
  const strike = attribut(rPr, 'strike')
  if (strike && strike !== 'noStrike') ut.genomstruken = true
  const cap = attribut(rPr, 'cap')
  if (cap === 'all' || cap === 'small') ut.versaler = cap
  const sz = attribut(rPr, 'sz')
  if (sz) ut.storlek = Math.round(tal(sz) / 100 * 10) / 10
  // spc är utökat (eller minskat) teckenavstånd i hundradels punkter. Det är
  // det som ger de små versala etiketterna i en pitch deras breda spärrning.
  const spc = attribut(rPr, 'spc')
  if (spc !== undefined) {
    const avstånd = Math.round(tal(spc) / 100 * 100) / 100
    if (avstånd) ut.teckenavstand = avstånd
  }
  // baseline flyttar texten upp eller ner; negativa värden är nedsänkt
  // (CO₂), positiva upphöjt (m²).
  const baseline = attribut(rPr, 'baseline')
  if (baseline !== undefined) {
    const värde = tal(baseline)
    if (värde > 0) ut.upphöjd = true
    else if (värde < 0) ut.nedsänkt = true
  }
  const färg = färgFrånNod(forsta(rPr, 'solidFill'), tema)
  if (färg) ut.farg = färg
  const latin = forsta(rPr, 'latin')
  const teckensnitt = attribut(latin, 'typeface')
  if (teckensnitt === '+mj-lt') ut.teckensnitt = tema.rubriksnitt ?? tema.typsnitt
  else if (teckensnitt && teckensnitt !== '+mn-lt') ut.teckensnitt = teckensnitt
  else if (tema?.typsnitt) ut.teckensnitt = tema.typsnitt
  return ut
}

// OOXML:s standardmarginaler i en textruta när <a:bodyPr> saknar attributet:
// 0,1 tum i sidled och 0,05 tum upptill och nedtill.
const INSATS_STANDARD = Object.freeze({ l: 91440, t: 45720, r: 91440, b: 45720 })

function pxExakt(emu) {
  return Math.round((tal(emu) / EMU_PER_PX) * 100) / 100
}

function justeringAv(algn) {
  if (algn === 'ctr') return 'center'
  if (algn === 'r') return 'hoger'
  if (algn === 'just') return 'justera'
  if (algn === 'l') return 'vanster'
  return null
}

// Sätt ihop XML-egenskaper innan de tolkas. Då kan även ett uttryckligt
// b="0", cap="none" eller buNone upphäva ett ärvt värde.
function ärv(noder) {
  const attribut = Object.create(null)
  const barn = new Map()
  for (const nod of noder) {
    if (!nod) continue
    Object.assign(attribut, nod.attribut)
    for (const del of nod.barn) {
      let namn = lokal(del.namn)
      if (['buChar', 'buAutoNum', 'buNone'].includes(namn)) namn = 'punkt'
      if (['normAutofit', 'noAutofit', 'spAutoFit'].includes(namn)) namn = 'passning'
      barn.set(namn, del)
    }
  }
  return { attribut, barn: [...barn.values()] }
}

function andel(värde, standard = 0) {
  return värde?.endsWith('%')
    ? tal(värde.slice(0, -1), standard * 100) / 100
    : tal(värde, standard * 100000) / 100000
}

function styckeformat(nod, nivå) {
  const stil = {}
  if (nivå) stil.niva = nivå
  const nummer = forsta(nod, 'buAutoNum')
  if (nummer) {
    stil.numrering = attribut(nummer, 'type') || 'arabicPeriod'
    if (attribut(nummer, 'startAt')) stil.start = tal(attribut(nummer, 'startAt'))
  } else if (forsta(nod, 'buNone')) stil.punkt = false
  else if (forsta(nod, 'buChar')) stil.punkt = attribut(forsta(nod, 'buChar'), 'char')
  for (const [namn, fält] of [['lnSpc', 'radavstand'], ['spcBef', 'fore'], ['spcAft', 'efter']]) {
    const avstånd = forsta(nod, namn)
    const pt = forsta(avstånd, 'spcPts')
    const pct = forsta(avstånd, 'spcPct')
    if (pt) stil[fält] = { pt: tal(attribut(pt, 'val')) / 100 }
    if (pct) stil[fält] = { andel: andel(attribut(pct, 'val')) }
  }
  return stil
}

function läsaTextBody(txBody, tema, arv = {}) {
  const runs = []
  const styckestilar = []
  let justering = 'vanster'
  let justeringSatt = false
  let lodratt = 'topp'

  const kroppar = [...(arv.kroppar ?? []), txBody]
  const bodyPr = ärv(kroppar.map(k => forsta(k, 'bodyPr')))
  const listor = [arv.standard, arv.bakgrund, ...kroppar.map(k => forsta(k, 'lstStyle'))]
  const passning = forsta(bodyPr, 'normAutofit')
  const krympning = passning && {
    skala: andel(attribut(passning, 'fontScale'), 1),
    minskning: andel(attribut(passning, 'lnSpcReduction')),
  }
  const anchor = attribut(bodyPr, 'anchor')
  if (anchor === 'ctr') lodratt = 'mitten'
  else if (anchor === 'b') lodratt = 'botten'

  const insats = {
    vanster: pxExakt(attribut(bodyPr, 'lIns') ?? INSATS_STANDARD.l),
    topp: pxExakt(attribut(bodyPr, 'tIns') ?? INSATS_STANDARD.t),
    hoger: pxExakt(attribut(bodyPr, 'rIns') ?? INSATS_STANDARD.r),
    botten: pxExakt(attribut(bodyPr, 'bIns') ?? INSATS_STANDARD.b),
  }

  // Modellen har en justering per form. Den första styckenivåns algn vinner,
  // i stället för att det sista stycket tyst skriver över de andra. Varje
  // stycke får dessutom sin egen stil i styckestilar, med ett värde per rad
  // (ett <a:br> ärver sitt styckes stil) så att index följer runs-listans
  // radbrytningar.
  const stycken = barn(txBody, 'p')
  for (const [index, p] of stycken.entries()) {
    if (index) runs.push({ text: '\n' })
    const eget = forsta(p, 'pPr')
    const nivå = Math.max(0, Math.min(8, Math.round(tal(attribut(eget, 'lvl')))))
    const lager = [...listor.flatMap(l => [forsta(l, 'defPPr'), forsta(l, `lvl${nivå + 1}pPr`)]), eget]
    const pPr = ärv(lager)
    const standard = ärv(lager.map(l => forsta(l, 'defRPr')))
    const algn = justeringAv(attribut(pPr, 'algn'))
    if (!justeringSatt && algn) {
      justering = algn
      justeringSatt = true
    }
    const stil = {
      ...styckeformat(pPr, nivå),
      ...(algn ? { justering: algn } : {}),
      // Varje nivå utan eget marL dras in en halv tum, som i PowerPoint.
      marL: pPr && attribut(pPr, 'marL') !== undefined
        ? pxExakt(attribut(pPr, 'marL'))
        : Math.round(nivå * 48 * 100) / 100,
      indent: pxExakt(attribut(pPr, 'indent') ?? 0),
    }
    styckestilar.push(stil)

    // Läs barnen i dokumentordning så att a:br och a:fld hamnar på rätt
    // plats i texten. Tidigare lades fält efter alla runs.
    for (const del of p.barn) {
      const namn = lokal(del.namn)
      if (namn === 'br') {
        runs.push({ text: '\n' })
        // Raden efter en mjuk radbrytning hör till samma stycke och ska
        // ritas med samma indrag.
        const föregående = styckestilar.at(-1)
        styckestilar.push({ ...stil, indent: 0, fortsättning: true })
        delete föregående.efter
        delete styckestilar.at(-1).fore
        continue
      }
      if (namn === 'r' || namn === 'fld') {
        const ut = läsRPr(ärv([standard, forsta(del, 'rPr')]), tema)
        const text = barn(del, 't').map((t) => t.text ?? '').join('')
        if (text) runs.push({ ...ut, text })
      }
    }
  }

  // En justering som är densamma som formens säger inget extra; bara
  // stycken som avviker behöver en egen stil.
  for (const stil of styckestilar) {
    if (stil.justering === justering) delete stil.justering
  }
  const harStyckestil = styckestilar.some((stil) =>
    Object.keys(stil).length > 2 || stil.marL || stil.indent)

  return {
    runs,
    justering,
    lodratt,
    insats,
    ...(krympning ? { krympning } : {}),
    ...(harStyckestil ? { stycken: styckestilar } : {}),
  }
}

function läsTema(zip) {
  const data = zip.get('ppt/theme/theme1.xml')
  const standard = {
    typsnitt: 'Liberation Sans',
    farger: { bakgrund: '#ffffff', text: '#202124', accent: '#1a73e8' },
  }
  if (!data) return standard
  const rot = tolkaXml(avkodaXml(data))
  const clr = hitta(rot, 'clrScheme')
  const läsa = (namn) => färgFrånNod(forsta(clr, namn))
  const namn = [
    'dk1', 'lt1', 'dk2', 'lt2',
    'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6',
    'hlink', 'folHlink',
  ]
  const farger = { ...standard.farger }
  for (const nyckel of namn) {
    const färg = läsa(nyckel)
    if (färg) farger[nyckel] = färg
  }
  farger.bakgrund = farger.lt1 ?? standard.farger.bakgrund
  farger.text = farger.dk1 ?? standard.farger.text
  farger.accent = farger.accent1 ?? standard.farger.accent
  // Elementet heter <a:minorFont>, inte <a:minor>; med det gamla namnet
  // hittades brödtextens typsnitt aldrig och varje presentation fick tings
  // standardsnitt i stället för filens eget.
  const font = hitta(rot, 'minorFont') ?? hitta(rot, 'majorFont')
  return {
    rubriksnitt: attribut(forsta(hitta(rot, 'majorFont'), 'latin'), 'typeface'),
    typsnitt: attribut(forsta(font, 'latin'), 'typeface') || standard.typsnitt,
    farger,
  }
}

function läsBild(pic, ctx, rels, transform = IDENTITET) {
  const blip = hitta(pic, 'blip')
  if (!blip) return null
  const embed = attribut(blip, 'embed')
  if (!embed) return null
  const rel = rels.get(embed)
  if (!rel || rel.extern) return null
  const mål = rel.target
  const data = ctx.zip.get(mål)
  if (!data) return null

  let bild = ctx.bildCache.get(embed)
  if (!bild) {
    const namn = mål.split('/').pop() || 'bild'
    bild = {
      id: randomUUID(),
      data,
      mime: MIME[namn.split('.').pop().toLowerCase()] ?? 'application/octet-stream',
      namn,
    }
    ctx.bildCache.set(embed, bild)
    ctx.bilder.push(bild)
  }

  const xfrm = hitta(pic, 'xfrm')
  const off = forsta(xfrm, 'off')
  const ext = forsta(xfrm, 'ext')
  const cNvPr = hitta(pic, 'cNvPr')
  const srcRect = hitta(pic, 'srcRect')
  const del = (namn) => Math.max(0, Math.min(0.99, tal(attribut(srcRect, namn)) / 100000))
  const beskarning = srcRect
    ? { vanster: del('l'), topp: del('t'), hoger: del('r'), botten: del('b') }
    : null
  return transformera({
    typ: 'bild',
    fil: bild.id,
    bildform: attribut(hitta(pic, 'prstGeom'), 'prst') ?? 'rect',
    x: px(attribut(off, 'x')),
    y: px(attribut(off, 'y')),
    bredd: Math.max(1, px(attribut(ext, 'cx'))),
    hojd: Math.max(1, px(attribut(ext, 'cy'))),
    rotation: Math.round(tal(attribut(xfrm, 'rot')) / 60000),
    text: attribut(cNvPr, 'descr') ?? attribut(cNvPr, 'name') ?? '',
    ...(beskarning && Object.values(beskarning).some((v) => v > 0)
      ? { beskarning }
      : {}),
  }, transform)
}

function läsTabell(frame, tema, transform = IDENTITET) {
  const tbl = hitta(frame, 'tbl')
  if (!tbl) return null
  const rader = []
  for (const tr of barn(tbl, 'tr')) {
    const rad = []
    for (const tc of barn(tr, 'tc')) {
      const txBody = forsta(tc, 'txBody')
      const text = txBody
        ? läsaTextBody(txBody, tema).runs.map((run) => run.text).join('')
        : ''
      rad.push({ text })
    }
    if (rad.length) rader.push(rad)
  }
  if (!rader.length) return null

  const xfrm = hitta(frame, 'xfrm')
  const off = forsta(xfrm, 'off')
  const ext = forsta(xfrm, 'ext')
  const kolumnbredder = barn(forsta(tbl, 'tblGrid'), 'gridCol')
    .map((kol) => Math.max(1, px(attribut(kol, 'w'))))
  return transformera({
    typ: 'tabell',
    x: px(attribut(off, 'x')),
    y: px(attribut(off, 'y')),
    bredd: Math.max(1, px(attribut(ext, 'cx')) || 400),
    hojd: Math.max(1, px(attribut(ext, 'cy')) || 200),
    rotation: Math.round(tal(attribut(xfrm, 'rot')) / 60000),
    rader,
    ...(kolumnbredder.length ? { kolumnbredder } : {}),
  }, transform)
}

function läsShape(sp, ctx, rels, tema, transform = IDENTITET, platshållare = null) {
  const spPr = forsta(sp, 'spPr')
  const xfrm = forsta(spPr, 'xfrm')
  const off = forsta(xfrm, 'off')
  const ext = forsta(xfrm, 'ext')
  const ph = hitta(sp, 'ph')
  const arv = textarv(ph, platshållare)
  const layoutGeo = arv.geometri
  const x = off ? px(attribut(off, 'x')) : layoutGeo?.x ?? 0
  const y = off ? px(attribut(off, 'y')) : layoutGeo?.y ?? 0
  const bredd = ext
    ? Math.max(1, px(attribut(ext, 'cx')) || 240)
    : layoutGeo?.bredd ?? 240
  const hojd = ext
    ? Math.max(1, px(attribut(ext, 'cy')) || 100)
    : layoutGeo?.hojd ?? 100
  const rotation = Math.round(tal(attribut(xfrm, 'rot')) / 60000)

  const geom = attribut(forsta(spPr, 'prstGeom'), 'prst') ?? 'rect'
  const fyllning = färgFrånNod(forsta(spPr, 'solidFill'), tema) ?? gradientFrånNod(spPr, tema)
  const ingenFyllning = Boolean(forsta(spPr, 'noFill'))
  const ln = forsta(spPr, 'ln')
  const linjeFarg = färgFrånNod(forsta(ln, 'solidFill'), tema)
  const linjeBredd = ln ? Math.max(0, Math.round(tal(attribut(ln, 'w')) / EMU_PER_PX)) : 0
  // Pilspetsar (headEnd/tailEnd) på raka kopplingslinjer (<p:cxnSp>,
  // prst="straightConnector1" m.fl.) — alla ickeomfångsstilar ("triangle",
  // "arrow"/"stealth", "oval", "diamond") visas som en enkel triangel; bara
  // "none"/saknad betyder ingen pil.
  const harPil = (nod) => {
    const typ = attribut(nod, 'type')
    return Boolean(typ) && typ !== 'none'
  }
  const pilStart = harPil(forsta(ln, 'headEnd'))
  const pilSlut = harPil(forsta(ln, 'tailEnd'))

  const txBody = forsta(sp, 'txBody')
  const { runs, justering, lodratt, ...format } = läsaTextBody(txBody, tema, arv)
  const harText = runs.length > 0
  const textStil = harText ? format : {}

  let form = 'rektangel'
  if (geom === 'roundRect') form = 'rundad-rektangel'
  else if (geom === 'ellipse') form = 'ellips'
  // Alla kopplingsformer (straightConnector1, bentConnector2–5,
  // curvedConnector2–5) ritas som en rak linje mellan ändpunkterna. Tidigare
  // föll allt utom straightConnector1 ner på "rektangel" och ritades som en
  // ruta med kant tvärs över bilden.
  else if (geom === 'line' || /Connector\d*$/.test(geom)) form = 'linje'
  else if (geom === 'rightArrow' || geom === 'leftArrow') form = 'pil'
  else if (geom === 'triangle') form = 'triangel'
  else if (geom === 'star5' || geom === 'star4' || geom === 'star6') form = 'stjärna'
  else if (geom === 'diamond' || geom === 'flowChartDecision') form = 'romb'
  else if (geom === 'hexagon' || geom === 'flowChartPreparation') form = 'hexagon'
  else if (geom === 'parallelogram' || geom === 'flowChartInputOutput') form = 'parallellogram'
  else if (geom === 'chevron' || geom === 'homePlate') form = 'chevron'
  else if (geom === 'mathPlus' || geom === 'plus') form = 'plus'
  else if (geom === 'leftRightArrow') form = 'dubbelpil'

  const ärLinje = form === 'linje'
  // En linje i OOXML går mellan två hörn i sin ruta; flipH/flipV säger
  // vilka. Utan dem ritades varje linje vågrätt mitt i rutan, så en pil som
  // pekar snett ner mot en annan form hamnade helt fel.
  const vändH = ['1', 'true'].includes(attribut(xfrm, 'flipH'))
  const vändV = ['1', 'true'].includes(attribut(xfrm, 'flipV'))
  const ändpunkter = ärLinje
    ? {
      fran: { x: vändH ? 1 : 0, y: vändV ? 1 : 0 },
      till: { x: vändH ? 0 : 1, y: vändV ? 0 : 1 },
    }
    : null
  const harForm = Boolean(fyllning) || (linjeFarg && linjeBredd > 0) || ärLinje || geom !== 'rect'

  if (harForm || !harText) {
    return transformera({
      typ: 'form',
      form,
      x,
      y,
      bredd,
      hojd,
      rotation,
      fyllning: ingenFyllning ? 'transparent' : fyllning ?? '#ffffff',
      linje: {
        farg: linjeFarg ?? (ärLinje ? tema?.farger?.text ?? '#202124' : '#8c8c8c'),
        bredd: Math.max(ärLinje ? 2 : 0, linjeBredd || 0),
        ...(ärLinje && pilStart ? { pilStart: true } : {}),
        ...(ärLinje && pilSlut ? { pilSlut: true } : {}),
        ...(ändpunkter ?? {}),
      },
      justering,
      lodratt,
      runs,
      ...textStil,
    }, transform)
  }

  return transformera({
    typ: 'text',
    x,
    y,
    bredd,
    hojd,
    rotation,
    justering,
    lodratt,
    runs,
    ...textStil,
  }, transform)
}

function läsGrupp(grp, ctx, rels, parent, platshållare) {
  const grpPr = forsta(grp, 'grpSpPr')
  const xfrm = forsta(grpPr, 'xfrm')
  const off = forsta(xfrm, 'off')
  const ext = forsta(xfrm, 'ext')
  const chOff = forsta(xfrm, 'chOff')
  const chExt = forsta(xfrm, 'chExt')

  const gx = px(attribut(off, 'x'))
  const gy = px(attribut(off, 'y'))
  const gw = px(attribut(ext, 'cx'))
  const gh = px(attribut(ext, 'cy'))
  const cx = px(attribut(chOff, 'x'))
  const cy = px(attribut(chOff, 'y'))
  const cw = px(attribut(chExt, 'cx'))
  const ch = px(attribut(chExt, 'cy'))
  const sx = cw ? gw / cw : 1
  const sy = ch ? gh / ch : 1

  const transform = {
    sx: sx * parent.sx,
    sy: sy * parent.sy,
    dx: parent.dx + (gx - parent.cx) * parent.sx - cx * sx * parent.sx,
    dy: parent.dy + (gy - parent.cy) * parent.sy - cy * sy * parent.sy,
    cx: 0,
    cy: 0,
  }

  const ut = []
  for (const nod of grp.barn) {
    const namn = lokal(nod.namn)
    if (namn === 'sp' || namn === 'cxnSp') {
      ut.push(läsShape(nod, ctx, rels, ctx.tema, transform, platshållare))
    } else if (namn === 'pic') {
      const bild = läsBild(nod, ctx, rels, transform)
      if (bild) ut.push(bild)
    } else if (namn === 'graphicFrame') {
      const tabell = läsTabell(nod, ctx.tema, transform)
      if (tabell) ut.push(tabell)
    } else if (namn === 'grpSp') {
      ut.push(...läsGrupp(nod, ctx, rels, transform, platshållare))
    }
  }

  const gruppRotation = Math.round(tal(attribut(xfrm, 'rot')) / 60000)
  if (ctx.redigerbar && gw > 0 && gh > 0 && ut.length) {
    // Barnens koordinater har transformerats till bildens system, ännu
    // utan gruppens rotation. Behåll rotationen på gruppen.
    const x = parent.dx + (gx - parent.cx) * parent.sx
    const y = parent.dy + (gy - parent.cy) * parent.sy
    const bredd = gw * parent.sx
    const hojd = gh * parent.sy
    return [{
      typ: 'grupp', x, y, bredd, hojd, rotation: gruppRotation,
      barn: ut.map(el => ({
        ...el, xPct: (el.x - x) / bredd, yPct: (el.y - y) / hojd,
        breddPct: el.bredd / bredd, hojdPct: el.hojd / hojd,
      })),
    }]
  }
  if (gruppRotation && ut.length) {
    const giltiga = ut.filter((el) => Number.isFinite(el.x) && Number.isFinite(el.y))
    if (giltiga.length) {
      const minX = Math.min(...giltiga.map((el) => el.x))
      const maxX = Math.max(...giltiga.map((el) => el.x + (el.bredd ?? 0)))
      const minY = Math.min(...giltiga.map((el) => el.y))
      const maxY = Math.max(...giltiga.map((el) => el.y + (el.hojd ?? 0)))
      const cx = (minX + maxX) / 2
      const cy = (minY + maxY) / 2
      const rad = gruppRotation * Math.PI / 180
      for (const el of giltiga) {
        const ex = el.x + (el.bredd ?? 0) / 2
        const ey = el.y + (el.hojd ?? 0) / 2
        const nx = cx + (ex - cx) * Math.cos(rad) - (ey - cy) * Math.sin(rad)
        const ny = cy + (ex - cx) * Math.sin(rad) + (ey - cy) * Math.cos(rad)
        el.x = Math.round(nx - (el.bredd ?? 0) / 2)
        el.y = Math.round(ny - (el.hojd ?? 0) / 2)
        el.rotation = Math.round((el.rotation ?? 0) + gruppRotation)
      }
    }
  }
  return ut
}

function läsMall(zip, rels, typ) {
  const rel = [...rels.values()].find(r => !r.extern && r.typ.endsWith('/' + typ))
  const data = rel && zip.get(rel.target)
  if (!data) return null
  const rot = tolkaXml(avkodaXml(data))
  const delar = rel.target.split('/')
  const fil = delar.pop()
  const bas = delar.join('/')
  const länkar = läsRels(zip, `${bas}/_rels/${fil}.rels`)
  for (const r of länkar.values()) r.target = normaliseraMål(bas, r.target)
  const efterIdx = new Map()
  const efterTyp = new Map()
  for (const sp of hittaAlla(rot, 'sp')) {
    const ph = hitta(sp, 'ph')
    if (!ph) continue
    const plats = { typ: attribut(ph, 'type'), kropp: forsta(sp, 'txBody') }
    const xfrm = hitta(sp, 'xfrm')
    const off = forsta(xfrm, 'off')
    const ext = forsta(xfrm, 'ext')
    if (off && ext) plats.geometri = {
      x: px(attribut(off, 'x')), y: px(attribut(off, 'y')),
      bredd: px(attribut(ext, 'cx')) || 240, hojd: px(attribut(ext, 'cy')) || 100,
    }
    efterIdx.set(attribut(ph, 'idx') ?? '0', plats)
    efterTyp.set(plats.typ, plats)
  }
  return { efterIdx, efterTyp, länkar, stilar: hitta(rot, 'txStyles') }
}

// Bild → layout matchas på index, layout → bakgrund på platshållarens roll.
function textarv(ph, mallar) {
  if (!mallar) return {}
  const { layout, master, standard } = mallar
  const idx = attribut(ph, 'idx') ?? '0'
  const plats = ph && (layout?.efterIdx.get(idx) ?? layout?.efterTyp.get(attribut(ph, 'type')))
  const typ = attribut(ph, 'type') ?? plats?.typ ?? 'obj'
  const roll = ['ctrTitle', 'title'].includes(typ) ? 'title'
    : ['body', 'obj', 'subTitle'].includes(typ) ? 'body' : typ
  const grund = ph && (master?.efterTyp.get(typ) ?? master?.efterTyp.get(roll) ?? master?.efterIdx.get(idx))
  const stil = ph && ['title', 'body'].includes(roll) ? roll : 'other'
  return {
    standard,
    geometri: plats?.geometri ?? grund?.geometri,
    bakgrund: forsta(master?.stilar, stil + 'Style'),
    kroppar: [grund?.kropp, plats?.kropp],
  }
}

function läsSlide(zip, stig, ctx) {
  const data = zip.get(stig)
  if (!data) return null
  const rot = tolkaXml(avkodaXml(data))
  const delar = stig.split('/')
  const fil = delar.pop()
  const bas = delar.join('/')
  const relsStig = `${bas}/_rels/${fil}.rels`
  const rels = new Map(
    [...läsRels(zip, relsStig)].map(([id, rel]) => [
      id,
      { ...rel, target: normaliseraMål(bas, rel.target) },
    ]),
  )
  ctx.bildCache = new Map()
  const cSld = hitta(rot, 'cSld')
  const bg = hitta(cSld, 'bg')
  const bgFärg = färgFrånNod(hitta(bg, 'solidFill'), ctx.tema)
  const spTree = forsta(cSld, 'spTree')
  const element = []
  const layout = läsMall(zip, rels, 'slideLayout')
  const master = layout && läsMall(zip, layout.länkar, 'slideMaster')
  const platshållare = { layout, master, standard: ctx.standard }

  const objekt = new Map()
  for (const nod of spTree?.barn ?? []) {
    const före = element.length
    const namn = lokal(nod.namn)
    if (namn === 'sp' || namn === 'cxnSp') {
      const shape = läsShape(nod, ctx, rels, ctx.tema, IDENTITET, platshållare)
      if (shape) element.push(shape)
    } else if (namn === 'pic') {
      const bild = läsBild(nod, ctx, rels, IDENTITET)
      if (bild) element.push(bild)
    } else if (namn === 'graphicFrame') {
      const tabell = läsTabell(nod, ctx.tema, IDENTITET)
      if (tabell) element.push(tabell)
    } else if (namn === 'grpSp') {
      element.push(...läsGrupp(nod, ctx, rels, IDENTITET, platshållare))
    }
    if (ctx.redigerbar && element.length === före + 1) {
      const id = attribut(hitta(nod, 'cNvPr'), 'id')
      if (id) {
        const el = element[före]
        el.id = randomUUID()
        objekt.set(id, el)
      }
    }
  }

  const tillägg = ctx.redigerbar ? läsObjektlista(rot, objekt) : null
  let anteckningar = ''
  for (const rel of rels.values()) {
    if (!rel.typ.endsWith('/notesSlide')) continue
    const notesData = zip.get(rel.target)
    if (!notesData) continue
    const notesRot = tolkaXml(avkodaXml(notesData))
    const kropp = []
    const övriga = []
    for (const sp of hittaAlla(notesRot, 'sp')) {
      const ph = hitta(sp, 'ph')
      const typ = attribut(ph, 'type')
      if (['sldNum', 'sldImg', 'hdr', 'ftr', 'dt'].includes(typ)) continue
      const texter = hittaAlla(sp, 't').map((t) => t.text ?? '').filter(Boolean)
      if (!texter.length) continue
      if (typ === 'body') kropp.push(...texter)
      else övriga.push(...texter)
    }
    const valda = kropp.length ? kropp : övriga
    anteckningar = valda
      .filter((text) => !/^[‹<].*[›>]$/.test(text.trim()))
      .join('\n')
      .trim()
    break
  }

  return {
    id: randomUUID(),
    bakgrund: bgFärg ?? ctx.tema.farger.bakgrund,
    bakgrundAnpassad: bgFärg != null,
    övergång: läsÖvergång(rot),
    anteckningar,
    element: tillägg ? element.filter(el => !tillägg.linjer.has(el)) : element,
    ...tillägg?.lager,
    ...(tillägg?.kopplingar.length ? { kopplingar: tillägg.kopplingar } : {}),
  }
}

function läsObjektlista(rot, objekt) {
  const lista = hitta(rot, 'objektlista')
  if (attribut(lista, 'xmlns:t') !== 'urn:ting:objekt:1') return null
  const lager = {}
  for (const namn of ['underlag', 'mellan1', 'mellan2', 'mellan3']) {
    if (attribut(lista, namn) === 'last') lager[namn] = 'last'
  }
  for (const nod of barn(lista, 'objekt')) {
    const el = objekt.get(attribut(nod, 'id'))
    if (!el) continue
    const namn = attribut(nod, 'lager')
    if (namn === 'underlag') el.underlag = true
    if (['mellan1', 'mellan2', 'mellan3'].includes(namn)) el.lager = namn
    el.fastpunkt = attribut(nod, 'fastpunkt')
    el.animering = attribut(nod, 'animering')
  }
  const kopplingar = []
  const linjer = new Set()
  for (const nod of barn(lista, 'koppling')) {
    const a = objekt.get(attribut(nod, 'a'))
    const b = objekt.get(attribut(nod, 'b'))
    const linje = objekt.get(attribut(nod, 'id'))
    if (!a || !b || a === b || linje?.form !== 'linje') continue
    kopplingar.push([a.id, b.id])
    linjer.add(linje)
  }
  return { lager, kopplingar, linjer }
}

// <p:transition> har ett barn per effekt. ting har fyra övergångar, så
// besläktade effekter samlas till närmaste motsvarighet i stället för att
// tappas: allt som skjuter in bilden blir glid, allt som skalar blir zoom.
const ÖVERGÅNG_FRÅN_OOXML = new Map([
  ['fade', 'toning'], ['dissolve', 'toning'], ['fadeThroughBlack', 'toning'],
  ['push', 'glid'], ['pull', 'glid'], ['cover', 'glid'], ['wipe', 'svep'],
  ['strips', 'glid'], ['comb', 'glid'],
  ['zoom', 'zoom'], ['newsflash', 'zoom'], ['warp', 'zoom'],
])

function läsÖvergång(rot) {
  const transition = hitta(rot, 'transition')
  for (const nod of transition?.barn ?? []) {
    const träff = ÖVERGÅNG_FRÅN_OOXML.get(lokal(nod.namn))
    if (träff) return träff
  }
  return 'ingen'
}

export function lasPptx(buffer, { titel = '', redigerbar = false } = {}) {
  const zip = lasZip(buffer, ZIP_GRANSER_KONTOR)
  const presentationData = zip.get('ppt/presentation.xml')
  if (!presentationData) throw new Error('Filen saknar ppt/presentation.xml')

  const rels = läsRels(zip, 'ppt/_rels/presentation.xml.rels')
  const tema = läsTema(zip)
  const ctx = { zip, tema, redigerbar, bilder: [], bildCache: new Map() }
  const rot = tolkaXml(avkodaXml(presentationData))
  ctx.standard = hitta(rot, 'defaultTextStyle')
  const sldSz = hitta(rot, 'sldSz')
  const storlek = {
    bredd: px(attribut(sldSz, 'cx')) || 960,
    hojd: px(attribut(sldSz, 'cy')) || 540,
  }

  const slides = []
  // läsSlide tolkar om bildens XML plus layout och mall varje gång den
  // anropas. Utan tak och utan att hoppa över dubbletter kan en liten
  // presentation.xml peka tusentals sldId på samma stora bilddel och låta
  // servern tolka den om och om igen. En giltig fil har en del per bild.
  const lästa = new Set()
  for (const sldId of hittaAlla(rot, 'sldId')) {
    if (slides.length >= 500) break
    const rel = rels.get(attribut(sldId, 'r:id') ?? attribut(sldId, 'id'))
    if (!rel || rel.extern) continue
    const mål = normaliseraMål('ppt', rel.target)
    if (lästa.has(mål)) continue
    lästa.add(mål)
    const slide = läsSlide(zip, mål, ctx)
    if (slide) slides.push(slide)
  }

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
    storlek,
    tema,
    slides,
    bilder: ctx.bilder,
  }
}
