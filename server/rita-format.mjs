// Återställ redigeringsdata bara när den synliga filen fortfarande är
// densamma. En extern redigering ska aldrig skrivas över av gamla metadata.
import { createHash } from 'node:crypto'
import { saneraRitning } from './rita.mjs'
import { attribut, avkodaXml, forsta, hittaAlla, lokal, tolkaXml } from './ooxml/xml.mjs'

export function kontrollsumma(...delar) {
  const hash = createHash('sha256')
  for (const del of delar) hash.update(del)
  return hash.digest('hex')
}

export function återställRitning(data, titel, läsBild) {
  const { storlek, sidor } = saneraRitning({ storlek:data.storlek, sidor:data.sidor })
  const bilder = new Map()
  function besök(el) {
    if (el.typ === 'bild' && !bilder.has(el.fil)) {
      if (bilder.size >= 1000) throw new Error('För många bilder')
      const bild = läsBild(el.fil)
      if (!bild?.data?.length) throw new Error('Bild saknas i ritningen')
      bilder.set(el.fil, { ...bild, id:el.fil })
    }
    el.barn?.forEach(besök)
  }
  for (const sida of sidor) sida.element.forEach(besök)
  return { typ:'ritning', titel, storlek, sidor, bilder:[...bilder.values()] }
}

export function läsRitningSvg(bytes, titel) {
  const text = avkodaXml(bytes)
  const svg = forsta(tolkaXml(text), 'svg')
  if (!svg) throw new Error('Filen är ingen SVG')
  const meta = forsta(svg, 'metadata')
  if (attribut(meta, 'id') === 'ting-rita') {
    const original = text.replace(/<metadata id="ting-rita">[^<]*<\/metadata>/, '')
    const data = JSON.parse(meta.text)
    if (kontrollsumma(original) !== data.summa) throw new Error('SVG-filen har ändrats utanför Rita. Välj den ursprungliga exporten.')
    const bilder = new Map(hittaAlla(svg,'image').map(n => [attribut(n,'data-bild'), attribut(n,'href')]))
    return återställRitning(data, titel, id => {
      const m = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/=]+)$/.exec(bilder.get(id))
      if (m) return { namn:'bild.' + m[1], data:Buffer.from(m[2], 'base64') }
    })
  }
  // Läs endast geometri. Kopiera aldrig XML, länkar eller CSS till duken.
  const tal = (nod, namn) => parseFloat(attribut(nod, namn)) || 0
  const vy = attribut(svg,'viewBox')?.trim().split(/[ ,]+/).map(Number)
  const storlek = { bredd:vy?.[2] || tal(svg,'width'), hojd:vy?.[3] || tal(svg,'height') }
  const element = []
  for (const nod of svg.barn) {
    const typ = lokal(nod.namn)
    if (['title','metadata','desc','defs','namedview'].includes(typ)) continue
    if (!['rect','ellipse','circle','line','text'].includes(typ) || attribut(nod,'transform')) {
      throw new Error('SVG stöder här enkla figurer och oförändrad export från Rita.')
    }
    const n = k => tal(nod,k)
    const ellips = typ === 'circle' || typ === 'ellipse'
    const rx = n('rx') || n('r'), ry = n('ry') || n('r')
    const stil = Object.fromEntries((attribut(nod,'style') ?? '').split(';').map(d => d.trim().split(':')))
    const färg = k => stil[k] ?? attribut(nod,k)
    const linje = { farg:färg('stroke'), bredd:!färg('stroke') || färg('stroke') === 'none' ? 0 : parseFloat(färg('stroke-width')) || 1 }
    const el = { typ:'form', form:ellips ? 'ellips' : 'rektangel', linje,
      x:ellips ? n('cx') - rx : n('x'), y:ellips ? n('cy') - ry : n('y'),
      bredd:ellips ? 2*rx : n('width'), hojd:ellips ? 2*ry : n('height'),
      fyllning:färg('fill') === 'none' ? 'transparent' : färg('fill') ?? '#000000' }
    if (typ === 'line') {
      el.form = 'linje'
      for (const [axel, mått] of [['x','bredd'],['y','hojd']]) {
        const a = n(axel+'1'), b = n(axel+'2')
        el[axel] = Math.min(a,b)
        el[mått] = Math.abs(b-a) || 1
        linje.fran ??= {}
        linje.till ??= {}
        linje.fran[axel] = a === b ? 0.5 : +(a>b)
        linje.till[axel] = 1-linje.fran[axel]
      }
    }
    if (typ === 'text') {
      const innehåll = nod.text + hittaAlla(nod,'tspan').map(t => t.text).join('')
      const grad = n('font-size') || 16
      Object.assign(el, { typ:'text', y:el.y-grad, bredd:Math.max(100, grad*innehåll.length), hojd:2*grad,
        runs:[{ text:innehåll, storlek:grad*0.75, farg:el.fyllning }] })
    }
    el.x -= vy?.[0] || 0
    el.y -= vy?.[1] || 0
    element.push(el)
  }
  if (!element.length) throw new Error('Inga figurer hittades')
  return { typ:'ritning', titel, storlek, sidor:[{ element }] }
}
