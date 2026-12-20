// Kolumnserier på det egna bladet. Relationerna ligger i två led:
// blad → DrawingML-ritning → ett diagram per ram.
import { attribut, avkodaXml, hitta, hittaAlla, tolkaXml } from '../ooxml/xml.mjs'

const typer = new Map([
  ['stapel', 'barChart'], ['linje', 'lineChart'], ['cirkel', 'pieChart'],
  ['yta', 'areaChart'], ['ring', 'doughnutChart'],
])

export function lasDiagram(data, namn, omradeAvSqref) {
  const rot = tolkaXml(avkodaXml(data))
  const typ = [...typer].find(([, tagg]) => hitta(rot, tagg))?.[0]
  if (!typ) return null
  const titel = hittaAlla(hitta(rot, 'title'), 't').map(t => t.text).join('')
  function omrade(nod) {
    const text = hitta(nod, 'f')?.text ?? ''
    const utrop = text.lastIndexOf('!')
    const blad = text.slice(0, utrop).replace(/^'|'$/g, '').replace(/''/g, "'")
    return blad === namn ? omradeAvSqref(text.slice(utrop + 1)) : null
  }
  const serier = []
  let start, slut
  for (const serie of hittaAlla(rot, 'ser')) {
    const v = omrade(hitta(serie, 'val'))
    if (!v || v.start.kol !== v.slut.kol) return null
    const etiketter = omrade(hitta(serie, 'cat'))
    const text = hitta(serie, 'tx')
    const rubrik = omrade(text)
    start ??= { ...(etiketter?.start ?? v.start) }
    if (rubrik?.start.rad === v.start.rad - 1) start.rad = rubrik.start.rad
    slut = { rad: v.slut.rad, kol: Math.max(slut?.kol ?? 0, v.slut.kol) }
    serier.push({ kol: v.start.kol, namn: rubrik ? '' : hitta(text, 'v')?.text ?? '' })
  }
  // Ett eget serienamn ersätter cellreferensen i tx. Behåll då informationen
  // om att första raden ingår i urvalet i ett separat OOXML-tillägg.
  if (start?.rad > 1 && attribut(hitta(rot, 'tingRubrikrad'), 'val') === '1') start.rad--
  return serier.length ? { typ, titel, serier, omrade: { start, slut } } : null
}

const bas = 'http://schemas.openxmlformats.org'
const rit = bas + '/drawingml/2006'
const rel = bas + '/officeDocument/2006/relationships'
const relationer = text => `<Relationships xmlns="${bas}/package/2006/relationships">${text}</Relationships>`
const lank = (id, typ, mal) => `<Relationship Id="rId${id}" Type="${rel}/${typ}" Target="${mal}"/>`

function diagramXml(d, celler, blad, kol, esc) {
  const tagg = typer.get(d.typ)
  const { start, slut } = d.omrade
  const valda = d.serier ?? [{ kol: Math.min(start.kol + 1, slut.kol) }]
  const rubrik = slut.rad > start.rad && valda.every(s => typeof celler[kol(s.kol) + start.rad]?.v !== 'number')
  const fran = start.rad + Number(rubrik)
  const ref = (k, rad = fran, till = slut.rad) =>
    esc(`${blad}!$${kol(k)}$${rad}` + (rad === till ? '' : `:$${kol(k)}$${till}`))
  const serier = valda.map((s, i) => {
    const text = s.namn ? `<c:v>${esc(s.namn)}</c:v>` : rubrik
      ? `<c:strRef><c:f>${ref(s.kol, start.rad, start.rad)}</c:f></c:strRef>` : ''
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>` +
      (text ? `<c:tx>${text}</c:tx>` : '') +
      `<c:cat><c:strRef><c:f>${ref(start.kol)}</c:f></c:strRef></c:cat>` +
      `<c:val><c:numRef><c:f>${ref(s.kol)}</c:f></c:numRef></c:val></c:ser>`
  }).join('')
  const axlar = !['cirkel', 'ring'].includes(d.typ)
  const axel = (typ, id, pos, kors) => `<c:${typ}><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling>` +
    `<c:axPos val="${pos}"/><c:crossAx val="${kors}"/></c:${typ}>`
  return `<c:chartSpace xmlns:c="${rit}/chart" xmlns:a="${rit}/main"><c:chart>` +
    (d.titel ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${esc(d.titel)}</a:t></a:r></a:p></c:rich></c:tx></c:title>` : '') +
    `<c:plotArea><c:layout/><c:${tagg}>` +
    (d.typ === 'stapel' ? '<c:barDir val="col"/><c:grouping val="clustered"/>' : axlar ? '<c:grouping val="standard"/>' : '') +
    serier + (axlar ? '<c:axId val="1"/><c:axId val="2"/>' : '') + `</c:${tagg}>` +
    (axlar ? axel('catAx', 1, 'b', 2) + axel('valAx', 2, 'l', 1) : '') +
    '</c:plotArea><c:legend><c:legendPos val="b"/></c:legend></c:chart>' +
    (rubrik && valda.every(s => s.namn)
      ? '<c:extLst><c:ext uri="urn:ting:rubrikrad"><tingRubrikrad xmlns="urn:ting:diagram" val="1"/></c:ext></c:extLst>' : '') +
    '</c:chartSpace>'
}

export function skrivDiagram(blad, nr, bladnamn, kol, esc, poster, innehall) {
  const diagram = blad.diagram?.filter(d => typer.has(d.typ)) ?? []
  if (!diagram.length) return ''
  function laggTill(namn, data, typ) {
    poster.push({ namn: 'xl/' + namn, data })
    if (typ) innehall.push(`<Override PartName="/xl/${namn}" ContentType="application/vnd.openxmlformats-officedocument.${typ}+xml"/>`)
  }
  let ramar = ''
  let lankar = ''
  for (const [i, d] of diagram.entries()) {
    const id = i + 1
    const fil = `chart${nr}_${id}.xml`
    laggTill('charts/' + fil, diagramXml(d, blad.celler, bladnamn, kol, esc), 'drawingml.chart')
    lankar += lank(id, 'chart', '../charts/' + fil)
    ramar += `<xdr:oneCellAnchor><xdr:from><xdr:col>5</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${i * 17}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
      <xdr:ext cx="4400000" cy="2700000"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr>
      <xdr:cNvPr id="${id}" name="Diagram ${id}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
      <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
      <a:graphic><a:graphicData uri="${rit}/chart"><c:chart xmlns:c="${rit}/chart" xmlns:r="${rel}" r:id="rId${id}"/>
      </a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`
  }
  const fil = `drawing${nr}.xml`
  laggTill('drawings/' + fil, `<xdr:wsDr xmlns:xdr="${rit}/spreadsheetDrawing" xmlns:a="${rit}/main">${ramar}</xdr:wsDr>`, 'drawing')
  laggTill('drawings/_rels/' + fil + '.rels', relationer(lankar))
  laggTill(`worksheets/_rels/sheet${nr}.xml.rels`, relationer(lank(1, 'drawing', '../drawings/' + fil)))
  return `<drawing xmlns:r="${rel}" r:id="rId1"/>`
}
