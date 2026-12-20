// ODP och ODG delar sid-, figur- och textmodellen i OpenDocument.
// Mått i filen är fysiska. Rita och Presentationer använder CSS-pixlar.
import { randomUUID } from 'node:crypto'
import { kontrollsumma, återställRitning } from './rita-format.mjs'
import { attribut as a, avkodaXml, barn, forsta, lokal, tolkaXml } from './ooxml/xml.mjs'

const enheter = new Map([['cm',96/2.54], ['mm',96/25.4], ['in',96], ['pt',96/72], ['pc',16], ['px',1]])
function px(v, standard = 0) {
  const m = /^([-+]?\d*\.?\d+)([a-z]+)$/.exec(v)
  const n = m && Number(m[1]) * enheter.get(m[2])
  return Number.isFinite(n) ? n : standard
}

function gradientvinkel(värde = '0') {
  const grader = värde.endsWith('deg') ? parseFloat(värde) : Number(värde)/10
  return (540 - grader % 360) % 360
}

function avstånd(v) {
  if (!v) return
  return v.endsWith('%') ? { andel: parseFloat(v)/100 } : { pt: px(v)*0.75 }
}

function register(rötter) {
  const noder = new Map()
  const färdiga = new Map()
  for (const rot of rötter) {
    for (const del of rot.barn) {
      if (!['styles','automatic-styles','master-styles','font-face-decls'].includes(lokal(del.namn))) continue
      for (const nod of del.barn) {
        const typ = lokal(nod.namn)
        const familj = ['style','default-style'].includes(typ) ? a(nod,'family') : typ
        noder.set(familj + ':' + (a(nod,'name') ?? ''), nod)
      }
    }
  }
  function stil(familj, namn, djup = 0) {
    const id = familj + ':' + (namn ?? '')
    if (färdiga.has(id)) return färdiga.get(id)
    const nod = noder.get(id)
    if (!nod) return {}
    if (djup > 32) throw new Error('Ogiltigt stilarv')
    const förälder = a(nod,'parent-style-name')
    const ut = förälder ? { ...stil(familj, förälder, djup+1) } : {}
    for (const del of nod.barn) {
      if (!del.namn.endsWith('-properties')) continue
      for (const [k,v] of Object.entries(del.attribut)) ut[lokal(k)] = v
    }
    färdiga.set(id, ut)
    return ut
  }
  return { stil, noder }
}

function run(text, s, noder) {
  const namn = s['font-name']
  const typsnitt = a(noder.get('font-face:'+namn),'font-family') ?? s['font-family'] ?? namn
  const position = s['text-position'] ?? ''
  return {
    text, fet: s['font-weight'] === 'bold' || Number(s['font-weight']) >= 600,
    kursiv: s['font-style'] === 'italic',
    understruken: !!s['text-underline-style'] && s['text-underline-style'] !== 'none',
    genomstruken: !!s['text-line-through-style'] && s['text-line-through-style'] !== 'none',
    upphöjd: position.startsWith('super') || parseFloat(position) > 0,
    nedsänkt: position.startsWith('sub') || parseFloat(position) < 0,
    versaler: s['font-variant'] === 'small-caps' ? 'small' : s['text-transform'] === 'uppercase' ? 'all' : undefined,
    farg: s.color, markering: s['background-color'],
    storlek: px(s['font-size'])*0.75 || undefined,
    teckenavstand: px(s['letter-spacing'])*0.75,
    teckensnitt: typsnitt?.replace(/^['"]|['"]$/g,''),
  }
}

function textfält(nod, grund, { stil, noder, budget }) {
  const runs = [], stycken = []
  function lägg(text, s) {
    budget.tecken -= text.length
    if (budget.tecken < 0 || --budget.delar < 0) throw new Error('För mycket text i filen')
    if (text) runs.push(run(text, s, noder))
  }
  function läs(del, s, lista = null, nivå = 0, djup = 0) {
    if (djup > 64) throw new Error('För djupt nästlad text')
    const typ = lokal(del.namn)
    const namn = a(del,'style-name')
    if (typ === '#text') return lägg(del.text, s)
    if (typ === 's') {
      const antal = Number(a(del,'c') ?? 1)
      if (!Number.isInteger(antal) || antal < 1 || antal > 32767) throw new Error('Ogiltigt antal blanksteg')
      return lägg(' '.repeat(antal),s)
    }
    if (typ === 'tab') return lägg('\t',s)
    if (typ === 'line-break') {
      stycken.push({ ...stycken.at(-1), punkt:false, numrering:undefined })
      return lägg('\n',s)
    }
    if (typ === 'list') {
      lista = noder.get('list-style:' + namn) ?? lista
      nivå++
    }
    if (typ === 'p' || typ === 'h') {
      s = { ...s, ...stil('paragraph',namn) }
      if (stycken.length) lägg('\n',{})
      const p = {
        justering: new Map([['center','center'],['right','hoger'],['end','hoger'],['justify','justera']]).get(s['text-align']) ?? 'vanster',
        marL:px(s['margin-left']), indent:px(s['text-indent']),
        fore:avstånd(s['margin-top']), efter:avstånd(s['margin-bottom']), radavstand:avstånd(s['line-height']),
      }
      if (nivå) {
        const nivåstil = lista?.barn.find(b => Number(a(b,'level')) === nivå)
        const format = a(nivåstil,'num-format')
        p.niva = nivå-1
        if (format) {
          p.numrering = new Map([['a','alphaLcPeriod'],['A','alphaUcPeriod'],['i','romanLcPeriod'],['I','romanUcPeriod']]).get(format) ?? 'arabicPeriod'
        } else p.punkt = a(nivåstil,'bullet-char') ?? '•'
        const indrag = forsta(nivåstil,'list-level-properties')
        p.indent = -px(a(indrag,'min-label-width'),20)
        p.marL = px(a(indrag,'space-before'),20*p.niva) - p.indent
      }
      stycken.push(p)
    } else if (typ === 'span' || typ === 'a') s = { ...s, ...stil('text',namn) }
    else if (!['list','list-item','list-header'].includes(typ)) return
    for (const barn of del.barn) läs(barn,s,lista,nivå,djup+1)
  }
  for (const del of nod.barn) if (['p','h','list'].includes(lokal(del.namn))) läs(del,grund)
  return {
    runs, stycken, justering:stycken[0]?.justering,
    lodratt:grund['textarea-vertical-align'] === 'middle' ? 'mitten' : grund['textarea-vertical-align'] === 'bottom' ? 'botten' : 'topp',
    insats: {
      vanster:px(grund['padding-left']), hoger:px(grund['padding-right']),
      topp:px(grund['padding-top']), botten:px(grund['padding-bottom']),
    },
  }
}

function mått(nod) {
  const bredd = px(a(nod,'width')), hojd = px(a(nod,'height'))
  let x = px(a(nod,'x')), y = px(a(nod,'y'))
  const transform = a(nod,'transform') ?? ''
  const flytt = /translate\s*\(\s*([^,\s)]+)[,\s]+([^\s)]+)/.exec(transform)
  if (flytt) {
    x += px(flytt[1])
    y += px(flytt[2])
  }
  // Draw roterar runt origo och flyttar därefter övre vänstra hörnet.
  // Ting roterar i stället runt objektets mitt.
  const v = -Number(/rotate\s*\(\s*([-+.\deE]+)/.exec(transform)?.[1] ?? 0)
  return {
    x:x + ((Math.cos(v)-1)*bredd - Math.sin(v)*hojd)/2,
    y:y + (Math.sin(v)*bredd + (Math.cos(v)-1)*hojd)/2,
    bredd, hojd, rotation:v*180/Math.PI,
  }
}

function gruppera(delar) {
  const x = Math.min(...delar.map(d => d.x))
  const y = Math.min(...delar.map(d => d.y))
  const bredd = Math.max(1,...delar.map(d => d.x+d.bredd-x))
  const hojd = Math.max(1,...delar.map(d => d.y+d.hojd-y))
  return { typ:'grupp', x, y, bredd, hojd, barn:delar.map(d => ({
    ...d, xPct:(d.x-x)/bredd, yPct:(d.y-y)/hojd, breddPct:d.bredd/bredd, hojdPct:d.hojd/hojd,
  })) }
}

const former = new Map([
  ['ellipse','ellips'],['circle','ellips'],['round-rectangle','rundad-rektangel'],
  ['diamond','romb'],['isosceles-triangle','triangel'],['triangle','triangel'],
  ['star5','stjärna'],['hexagon','hexagon'],['parallelogram','parallellogram'],
  ['chevron','chevron'],['cross','plus'],['right-arrow','pil'],['left-right-arrow','dubbelpil'],
])

// Draw skriver pennstreck som SVG-kommandon. Rita lagrar punkter,
// så jämna ut kubiska kurvor i tolv steg innan de görs relativa.
function läsKurva(d) {
  if (!d || d.length > 200000) return []
  const delar = d.match(/[a-z]|[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/gi) ?? []
  const ut = []
  let i = 0, x = 0, y = 0, kommando
  while (i < delar.length) {
    if (/[a-z]/i.test(delar[i][0])) kommando = delar[i++]
    if (!kommando || ut.length > 20000) return []
    const typ = kommando.toUpperCase()
    const relativ = typ !== kommando
    const nästaX = () => Number(delar[i++]) + (relativ ? x : 0)
    const nästaY = () => Number(delar[i++]) + (relativ ? y : 0)
    if (typ === 'C') {
      const ax = nästaX(), ay = nästaY()
      const bx = nästaX(), by = nästaY()
      const cx = nästaX(), cy = nästaY()
      for (let steg = 1; steg < 12; steg++) {
        const t = steg / 12, u = 1 - t
        const punkt = (start, a, b, slut) => u**3*start + 3*u*u*t*a + 3*u*t*t*b + t**3*slut
        ut.push([punkt(x, ax, bx, cx), punkt(y, ay, by, cy)])
      }
      x = cx
      y = cy
    } else if (typ === 'M' || typ === 'L') {
      if (typ === 'M' && ut.length) return []
      x = nästaX()
      y = nästaY()
      kommando = relativ ? 'l' : 'L'
    } else if (typ === 'H') x = nästaX()
    else if (typ === 'V') y = nästaY()
    else if (typ === 'Z' && ut.length) {
      ut.push(ut[0])
      break
    } else return []
    if (!Number.isFinite(x) || !Number.isFinite(y)) return []
    ut.push([x, y])
  }
  return ut
}

function figur(nod, ctx, djup = 0) {
  const slag = lokal(nod.namn)
  if (slag === '#text' || a(nod,'placeholder') === 'true') return
  if (--ctx.budget.objekt < 0 || djup > 16) throw new Error('För många objekt eller grupper i filen')
  if (slag === 'g') {
    const delar = nod.barn.map(b => figur(b,ctx,djup+1)).filter(Boolean)
    if (delar.length) return gruppera(delar)
    return
  }
  const ruta = mått(nod)
  const fästen = barn(nod,'glue-point')
  if (ctx.ritning && fästen.length === 1 && a(fästen[0],'align') === 'center') {
    // Matcha Ritas hörn och kantmittpunkter. Draw avrundar till 0,01 mm.
    const x = px(a(fästen[0],'x')), y = px(a(fästen[0],'y'))
    const nära = (d, mått) => d === 0 || Math.abs(Math.abs(d) - mått/2) < 0.05
    if ((x || y) && nära(x, ruta.bredd) && nära(y, ruta.hojd)) {
      ruta.fastpunkt = [y && (y < 0 ? 'topp' : 'botten'), x && (x < 0 ? 'vanster' : 'hoger')].filter(Boolean).join('-')
    }
  }
  const bild = forsta(nod,'image')
  if (bild) {
    const namn = a(bild,'href')?.replace(/^\.\//,'')
    const data = ctx.filer.get(namn)
    if (!data || !/^[^:]+\.(?:png|jpe?g|gif|webp)$/i.test(namn)) return
    if (!ctx.bilder.has(namn)) ctx.bilder.set(namn, { id:'odf-bild-'+ctx.bilder.size, namn:namn.split('/').at(-1), data })
    return { ...ruta, typ:'bild', fil:ctx.bilder.get(namn).id, text:a(nod,'name') }
  }
  const tabell = forsta(nod,'table')
  if (tabell) {
    const rader = barn(tabell,'table-row').map(rad => barn(rad,'table-cell').map(cell => ({
      text:textfält(cell,{},ctx).runs.map(r=>r.text).join(''),
    })))
    if (ctx.ritning) return { ...ruta, typ:'text', runs:[{ text:rader.map(rad=>rad.map(c=>c.text).join('\t')).join('\n') }] }
    return { ...ruta, typ:'tabell', rader }
  }
  if (!['rect','ellipse','circle','line','connector','frame','custom-shape','caption','polygon','polyline','path'].includes(slag)) return
  const { stil } = ctx
  const s = {
    ...stil('graphic'), ...stil('graphic',a(nod,'style-name')),
    ...stil('presentation',a(nod,'style-name')), ...stil('paragraph',a(nod,'text-style-name')),
  }
  const linje = {
    farg:s['stroke-color'] ?? '#000000',
    bredd:s.stroke === 'none' ? 0 : px(s['stroke-width']) || (s.stroke ? 1 : 0),
    stil:s.stroke === 'dash' ? (s['stroke-dash'] === 'punktad' ? 'punktad' : 'streckad') : 'heldragen',
    pilStart:!!s['marker-start'], pilSlut:!!s['marker-end'],
  }
  if (slag === 'line' || slag === 'connector') {
    const x1 = px(a(nod,'x1')), x2 = px(a(nod,'x2')), y1 = px(a(nod,'y1')), y2 = px(a(nod,'y2'))
    linje.fran = { x:x1===x2 ? 0.5 : +(x1>x2), y:y1===y2 ? 0.5 : +(y1>y2) }
    linje.till = { x:1-linje.fran.x, y:1-linje.fran.y }
    return { typ:'form', form:'linje', linje, x:Math.min(x1,x2), y:Math.min(y1,y2), bredd:Math.abs(x1-x2)||1, hojd:Math.abs(y1-y2)||1 }
  }
  if (ctx.ritning && ['polygon','polyline','path'].includes(slag)) {
    const [x,y,b,h] = (a(nod,'viewBox') ?? '').trim().split(/[ ,]+/).map(Number)
    const par = slag === 'path' ? läsKurva(a(nod,'d')) :
      (a(nod,'points') ?? '').trim().split(/\s+/,2000).map(p => p.split(',').map(Number))
    const punkter = par.map(([px,py]) => ({ x:(px-x)/b, y:(py-y)/h }))
    if (slag === 'polygon') punkter.push(punkter[0])
    ctx.budget.punkter -= punkter.length
    if (ctx.budget.punkter < 0) throw new Error('För många punkter i ritningen')
    if (b && h && punkter.length > 1) return { ...ruta, typ:'frihand', punkter, linje }
    return
  }
  if (slag === 'path') return
  const rutaText = forsta(nod,'text-box')
  if (slag === 'frame' && !rutaText) return
  const text = textfält(rutaText ?? nod,s,ctx)
  let fyllning = s.fill === 'none' ? 'transparent' : s['fill-color'] ?? 'transparent'
  const gradient = ctx.noder.get('gradient:'+s['fill-gradient-name'])
  if (s.fill === 'gradient' && gradient) fyllning = {
    typ:'gradient', from:a(gradient,'start-color'), to:a(gradient,'end-color'), vinkel:gradientvinkel(a(gradient,'angle')),
  }
  if (rutaText && fyllning === 'transparent' && !linje.bredd) return { ...ruta, typ:'text', ...text }
  const typ = a(forsta(nod,'enhanced-geometry'),'type') ?? slag
  const form = px(a(nod,'corner-radius')) ? 'rundad-rektangel' : former.get(typ) ?? 'rektangel'
  return { ...ruta, typ:'form', form, linje, fyllning, skugga:s.shadow === 'visible', ...text }
}

export function läsGrafik(filer, rot, grafik, titel) {
  const ritning = lokal(grafik.namn) === 'drawing'
  if (ritning && filer.has('Rita.json') && filer.has('styles.xml')) {
    const data = JSON.parse(filer.get('Rita.json'))
    if (data.summa === kontrollsumma(filer.get('content.xml'), filer.get('styles.xml'))) {
      return återställRitning(data, titel, id => {
        const namn = data.bilder[id]
        if (namn?.startsWith('Pictures/'+id+'.') && /^Pictures\/[a-f0-9-]+\.(png|jpeg|webp|gif)$/i.test(namn)) return { namn:namn.slice(9), data:filer.get(namn) }
      })
    }
  }
  const rötter = [forsta(rot,'document-content')]
  if (filer.has('styles.xml')) {
    const stilar = forsta(tolkaXml(avkodaXml(filer.get('styles.xml')), { textnoder:true }), 'document-styles')
    if (stilar) rötter.unshift(stilar)
  }
  const ctx = {
    ...register(rötter), filer, ritning, bilder:new Map(),
    budget:{ tecken:8000000, delar:200000, objekt:50000, punkter:500000 },
  }
  const lagerstilar = new Map(barn(ctx.noder.get('layer-set:'),'layer').map(nod => [a(nod,'name'),nod]))
  const blad = barn(grafik,'page')
  if (!blad.length || blad.length > 200) throw new Error('Filen ska ha 1–200 sidor')
  let storlek
  const sidor = blad.map(sida => {
    const mall = ctx.noder.get('master-page:'+a(sida,'master-page-name'))
    const layout = ctx.stil('page-layout',a(mall,'page-layout-name'))
    storlek ??= { bredd:px(layout['page-width'],960), hojd:px(layout['page-height'],540) }
    const s = { ...ctx.stil('drawing-page',a(mall,'style-name')), ...ctx.stil('drawing-page',a(sida,'style-name')) }
    const bakgrund = s.fill === 'none' || s['background-visible'] === 'false' ? undefined : s['fill-color']
    const element = []
    if (mall && s['background-objects-visible'] !== 'false') {
      for (const del of mall.barn) {
        if (a(del,'class')) continue
        const objekt = figur(del,ctx)
        if (objekt) element.push({ ...objekt, underlag:true })
      }
    }
    // Draw kan skriva kopplingen före båda formerna. Lös id:n sist.
    const lagerlägen = {}
    const former = new Map()
    const linjer = []
    const kopplingar = []
    for (const del of sida.barn) {
      const objekt = figur(del,ctx)
      if (!objekt) continue
      if (ritning) {
        const id = a(del,'id')
        if (id) former.set(id, objekt.id = randomUUID())
        const lager = /^(Underlag|Lager ([123]))(?: \((låst|dolt)\))?$/.exec(a(del,'layer'))
        if (lager) {
          const namn = lager[2] ? 'mellan'+lager[2] : 'underlag'
          if (lager[2]) objekt.lager = namn
          else objekt.underlag = true
          const stil = lagerstilar.get(a(del,'layer'))
          if (a(stil,'display') === 'none') lagerlägen[namn] = 'dolt'
          else if (a(stil,'protected') === 'true') lagerlägen[namn] = 'last'
        }
        if (lokal(del.namn) === 'connector' && a(del,'type') === 'line') {
          linjer.push({ del, objekt })
          continue
        }
      }
      element.push(objekt)
    }
    for (const { del, objekt } of linjer) {
      const start = former.get(a(del,'start-shape'))
      const slut = former.get(a(del,'end-shape'))
      if (start && slut && start !== slut) kopplingar.push([start,slut])
      else element.push(objekt)
    }
    const anteckningar = barn(forsta(sida,'notes'),'frame').filter(f => a(f,'class') === 'notes')
      .map(f => textfält(forsta(f,'text-box') ?? f,{},ctx).runs.map(r=>r.text).join('')).join('\n')
    return { element, ...lagerlägen, ...(kopplingar.length ? { kopplingar } : {}), bakgrund, bakgrundAnpassad:!!bakgrund, anteckningar }
  })
  const grund = { titel, storlek, bilder:[...ctx.bilder.values()] }
  return ritning ? { ...grund, typ:'ritning', sidor } : { ...grund, typ:'presentation', slides:sidor }
}
