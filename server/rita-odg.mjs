import { lagernamn, lagerordning, fästpunkt, fästförskjutning, dold, roteraPunkt, LAGER } from '../web/rita/lager.js'
import { POLYGONER } from '../web/rita/polygoner.js'
import { skrivZip } from './ooxml/zip-skriv.mjs'
import { kontrollsumma } from './rita-format.mjs'

export const ODG_MIME = 'application/vnd.oasis.opendocument.graphics'
const ns = ['office','style','drawing','svg-compatible','text','xsl-fo-compatible'].map(n =>
  `xmlns:${({ drawing:'draw', 'svg-compatible':'svg', 'xsl-fo-compatible':'fo' })[n] ?? n}="urn:oasis:names:tc:opendocument:xmlns:${n}:1.0"`).join(' ') +
  ' xmlns:xlink="http://www.w3.org/1999/xlink" office:version="1.3"'
const cm = px => (px*2.54/96).toFixed(5)+'cm'
const xml = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')

export async function skrivOdg({ storlek, sidor }, läsBild) {
  const filer = new Map([['mimetype',ODG_MIME]])
  const typer = new Map([['/',ODG_MIME], ['content.xml','text/xml'], ['styles.xml','text/xml'], ['Rita.json','application/json']])
  const bilder = new Map()
  const stilar = []
  const gradienter = []
  const lagernamnOdg = { underlag:'Underlag', mellan1:'Lager 1', mellan2:'Lager 2', mellan3:'Lager 3', forgrund:'Förgrund' }
  const lagerstilar = new Map()
  // I Draw är lagrens läge gemensamt för alla sidor. Skilj på låst och
  // öppet även om två sidor använder samma lagernummer.
  function lagerstil(sida, id) {
    const läge = sida[id]
    const namn = lagernamnOdg[id] + (läge === 'dolt' ? ' (dolt)' : läge === 'last' ? ' (låst)' : '')
    const attribut = läge === 'dolt' ? ' draw:display="none"' : läge === 'last' ? ' draw:protected="true"' : ''
    lagerstilar.set(namn, `<draw:layer draw:name="${namn}"${attribut}/>`)
    return namn
  }
  for (const id of LAGER) for (const sida of sidor) lagerstil(sida, id)
  let storlekBilder = 0

  function stil(familj, attribut) {
    const namn = 'S'+stilar.length
    stilar.push(`<style:style style:name="${namn}" style:family="${familj}"><style:${familj}-properties ${attribut}/></style:style>`)
    return namn
  }

  async function figur(el, lager) {
    const { x, y, bredd:b, hojd:h, rotation, linje, fyllning } = el
    const id = `draw:id="r${el.id}" draw:layer="${lager}"`
    if (el.typ === 'grupp') {
      let barn = ''
      // Draw använder sidkoordinater även inuti nästlade grupper.
      const v = rotation*Math.PI/180
      for (const del of el.barn) {
        const bredd = b*del.breddPct, hojd = h*del.hojdPct
        const dx = b*(del.xPct-0.5)+bredd/2, dy = h*(del.yPct-0.5)+hojd/2
        barn += await figur({ ...del, bredd, hojd, rotation:rotation+del.rotation,
          x:x+(b-bredd)/2+dx*Math.cos(v)-dy*Math.sin(v),
          y:y+(h-hojd)/2+dx*Math.sin(v)+dy*Math.cos(v) }, lager)
      }
      return `<draw:g ${id}>${barn}</draw:g>`
    }
    const linjetyp = linje?.stil === 'heldragen' ? 'solid' : 'dash'
    let streck = linje?.bredd ? `draw:stroke="${linjetyp}" svg:stroke-color="${linje.farg}" svg:stroke-width="${cm(linje.bredd)}"` : 'draw:stroke="none"'
    if (linje?.bredd && linjetyp === 'dash') streck += ` draw:stroke-dash="${linje.stil}"`
    if (linje?.pilStart) streck += ' draw:marker-start="Pil" draw:marker-start-width="0.35cm"'
    if (linje?.pilSlut) streck += ' draw:marker-end="Pil" draw:marker-end-width="0.35cm"'
    let fyll = 'draw:fill="none"'
    if (fyllning?.typ === 'gradient') {
      const namn = 'G' + gradienter.length
      const vinkel = Math.round(((540 - fyllning.vinkel) % 360)*10)
      gradienter.push(`<draw:gradient draw:name="${namn}" draw:style="linear" draw:angle="${vinkel/10}deg" draw:start-color="${fyllning.from}" draw:end-color="${fyllning.to}"/>`)
      fyll = `draw:fill="gradient" draw:fill-gradient-name="${namn}"`
    } else if (fyllning && fyllning !== 'transparent') fyll = `draw:fill="solid" draw:fill-color="${fyllning}"`
    if (el.skugga) fyll += ' draw:shadow="visible" draw:shadow-offset-x="0.08cm" draw:shadow-offset-y="0.08cm"'
    if (el.lodratt) fyll += ` draw:textarea-vertical-align="${{ mitten:'middle', botten:'bottom' }[el.lodratt] ?? 'top'}"`
    const grund = `${id} draw:style-name="${stil('graphic', streck+' '+fyll)}"`
    const v = rotation*Math.PI/180
    const vänster = x+((1-Math.cos(v))*b+Math.sin(v)*h)/2
    const topp = y+((1-Math.cos(v))*h-Math.sin(v)*b)/2
    const plats = rotation ? `draw:transform="rotate (${-v}) translate (${cm(vänster)} ${cm(topp)})"` : `svg:x="${cm(x)}" svg:y="${cm(y)}"`
    const ruta = `${grund} ${plats} svg:width="${cm(b)}" svg:height="${cm(h)}"`
    if (el.typ === 'bild') {
      if (!bilder.has(el.fil)) {
        const { post, data } = await läsBild(el.fil)
        const ändelse = /^image\/(png|jpeg|gif|webp)$/.exec(post.mime)?.[1]
        storlekBilder += data.length
        if (!ändelse || storlekBilder > 30 * 1024 ** 2) throw new Error('Bilderna kan inte exporteras')
        const namn = 'Pictures/'+el.fil+'.'+ändelse
        filer.set(namn, data)
        typer.set(namn, post.mime)
        bilder.set(el.fil, namn)
      }
      return `<draw:frame ${ruta}><draw:image xlink:href="${bilder.get(el.fil)}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`
    }
    if (el.typ === 'frihand') {
      const punkter = el.punkter.map(p => Math.round(p.x*10000)+','+Math.round(p.y*10000)).join(' ')
      return `<draw:polyline ${ruta} svg:viewBox="0 0 10000 10000" draw:points="${punkter}"/>`
    }
    if (el.form === 'linje') {
      const a = linje?.fran ?? { x:0, y:0.5 }, z = linje?.till ?? { x:1, y:0.5 }
      const punkt = p => roteraPunkt(el, (p.x-0.5)*b, (p.y-0.5)*h)
      const start = punkt(a), slut = punkt(z)
      return `<draw:line ${grund} svg:x1="${cm(start.x)}" svg:y1="${cm(start.y)}" svg:x2="${cm(slut.x)}" svg:y2="${cm(slut.y)}"/>`
    }
    const text = el.runs.map(r => {
      const egenskaper = [
        `fo:font-size="${r.storlek ?? 16}pt"`, `fo:color="${r.farg ?? '#202124'}"`,
        r.fet && 'fo:font-weight="bold"', r.kursiv && 'fo:font-style="italic"',
        r.understruken && 'style:text-underline-style="solid"',
        r.genomstruken && 'style:text-line-through-style="solid"',
        r.teckensnitt && `fo:font-family="${xml(r.teckensnitt)}"`,
        r.markering && `fo:background-color="${r.markering}"`,
        r.teckenavstand && `fo:letter-spacing="${r.teckenavstand}pt"`,
        r.upphöjd && 'style:text-position="super 58%"', r.nedsänkt && !r.upphöjd && 'style:text-position="sub 58%"',
      ]
      const namn = stil('text', egenskaper.filter(Boolean).join(' '))
      const innehåll = xml(r.text).replaceAll('\n','<text:line-break/>').replaceAll('\t','<text:tab/>')
        .replace(/ {2,32767}/g, s => `<text:s text:c="${s.length}"/>`)
      return `<text:span text:style-name="${namn}">${innehåll}</text:span>`
    }).join('')
    const justering = { center:'center', hoger:'right', justera:'justify' }[el.justering] ?? 'left'
    const { dx, dy } = fästförskjutning(el)
    const fäste = `<draw:glue-point draw:id="4" draw:align="center" svg:x="${cm(dx)}" svg:y="${cm(dy)}"/>`
    const stycke = text ? `<text:p text:style-name="${stil('paragraph', 'fo:text-align="'+justering+'"')}">${text}</text:p>` : ''
    if (el.typ === 'text') return `<draw:frame ${ruta}><draw:text-box>${stycke}</draw:text-box>${fäste}</draw:frame>`
    if (POLYGONER[el.form]) {
      const typ = { romb:'diamond', triangel:'isosceles-triangle', stjärna:'star5', pil:'right-arrow',
        dubbelpil:'left-right-arrow', plus:'cross', hexagon:'hexagon', parallellogram:'parallelogram', chevron:'chevron' }[el.form]
      const bana = POLYGONER[el.form].map(([x,y],i) => (i ? 'L' : 'M') + x+' '+y).join(' ')
      return `<draw:custom-shape ${ruta}>${fäste}${stycke}<draw:enhanced-geometry svg:viewBox="0 0 100 100" draw:type="${typ}" draw:enhanced-path="${bana} Z N"/></draw:custom-shape>`
    }
    const typ = el.form === 'ellips' ? 'ellipse' : 'rect'
    const radie = el.form === 'rundad-rektangel' ? ' draw:corner-radius="0.4cm"' : ''
    return `<draw:${typ} ${ruta}${radie}>${fäste}${stycke}</draw:${typ}>`
  }

  let blad = ''
  for (const [i,sida] of sidor.entries()) {
    const bakgrund = stil('drawing-page', `draw:fill="solid" draw:fill-color="${sida.bakgrund}"`)
    blad += `<draw:page draw:name="Sida ${i+1}" draw:master-page-name="M" draw:style-name="${bakgrund}">`
    const objekt = new Map(sida.element.map(el => [el.id, el]))
    for (const [a,b] of sida.kopplingar ?? []) {
      const koordinat = (el,i) => {
        const { x, y } = fästpunkt(el)
        return `svg:x${i}="${cm(x)}" svg:y${i}="${cm(y)}"`
      }
      // Draw har egna fördefinierade punkter på specialformer.
      const fäste = (el, ände) => (el.typ === 'text' || el.typ === 'form' && el.form !== 'linje' && !POLYGONER[el.form])
        ? ` draw:${ände}-glue-point="4"` : ''
      const gömd = [objekt.get(a), objekt.get(b)].find(el => dold(sida, el))
      const lager = gömd ? lagerstil(sida, lagernamn(gömd)) : 'Förgrund'
      blad += `<draw:connector draw:layer="${lager}" draw:type="line" draw:start-shape="r${a}" draw:end-shape="r${b}"${fäste(objekt.get(a),'start')}${fäste(objekt.get(b),'end')} ${koordinat(objekt.get(a),1)} ${koordinat(objekt.get(b),2)}/>`
    }
    for (const el of sida.element.toSorted(lagerordning)) blad += await figur(el, lagerstil(sida, lagernamn(el)))
    blad += '</draw:page>'
  }
  const innehåll = `<office:document-content ${ns}><office:automatic-styles>${stilar.join('')}</office:automatic-styles><office:body><office:drawing>${blad}</office:drawing></office:body></office:document-content>`
  const mall = `<office:document-styles ${ns}>
  <office:styles>
    <draw:marker draw:name="Pil" svg:viewBox="0 0 20 30" svg:d="M0 30L10 0 20 30Z"/>
    <draw:stroke-dash draw:name="streckad" draw:style="rect" draw:dots1="1" draw:dots1-length="300%" draw:distance="150%"/>
    <draw:stroke-dash draw:name="punktad" draw:style="round" draw:dots1="1" draw:distance="150%"/>
    ${gradienter.join('')}
  </office:styles>
  <office:automatic-styles><style:page-layout style:name="S"><style:page-layout-properties fo:page-width="${cm(storlek.bredd)}" fo:page-height="${cm(storlek.hojd)}" style:print-orientation="${storlek.bredd > storlek.hojd ? 'landscape' : 'portrait'}"/></style:page-layout></office:automatic-styles>
  <office:master-styles><draw:layer-set>${[...lagerstilar.values()].join('')}</draw:layer-set><style:master-page style:name="M" style:page-layout-name="S"/></office:master-styles></office:document-styles>`
  filer.set('content.xml', innehåll)
  filer.set('styles.xml', mall)
  filer.set('Rita.json', JSON.stringify({ storlek, sidor, bilder:Object.fromEntries(bilder), summa:kontrollsumma(innehåll,mall) }))
  filer.set('META-INF/manifest.xml', `<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">${[...typer].map(([namn,typ]) => `<manifest:file-entry manifest:full-path="${namn}" manifest:media-type="${typ}"/>`).join('')}</manifest:manifest>`)
  return skrivZip(filer, { odf:true })
}
