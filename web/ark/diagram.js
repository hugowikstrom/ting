// Enkla diagram utan beroenden. Ritaren får färdiga etiketter och värden och
// bygger SVG med DOM-metoder, aldrig med HTML-strängar (CSP).

const FARGER = [
  '#1a73e8', '#188038', '#e37400', '#d93025', '#9334e6', '#00838f',
  '#f9ab00', '#5f6368',
]

const NS = 'http://www.w3.org/2000/svg'

function svgElement(namn, attribut = {}) {
  const element = document.createElementNS(NS, namn)
  for (const [nyckel, varde] of Object.entries(attribut)) {
    element.setAttribute(nyckel, String(varde))
  }
  return element
}

function kortEtikett(text, max = 12) {
  const ren = String(text ?? '')
  return ren.length > max ? `${ren.slice(0, max - 1)}…` : ren
}

export function ritaDiagram(element, spec, data, { paTaBort, paRedigera, skyddat } = {}) {
  element.replaceChildren()

  const ram = document.createElement('div')
  ram.className = 'diagram-ram'

  const huvud = document.createElement('div')
  huvud.className = 'diagram-huvud'
  const titel = document.createElement('span')
  titel.className = 'diagram-titel'
  titel.textContent = spec.titel || 'Diagram'
  const stang = document.createElement('button')
  stang.type = 'button'
  stang.className = 'diagram-stang'
  stang.title = 'Ta bort diagrammet'
  stang.textContent = '×'
  stang.addEventListener('click', (handelse) => {
    handelse.stopPropagation()
    paTaBort?.(spec.id)
  })
  const redigera = document.createElement('button')
  redigera.type = 'button'
  redigera.className = 'diagram-redigera'
  redigera.textContent = 'Redigera'
  redigera.addEventListener('click', paRedigera)
  huvud.append(titel)
  if (!skyddat) huvud.append(redigera, stang)

  const bredd = 420
  const höjd = 240
  const svg = svgElement('svg', {
    viewBox: `0 0 ${bredd} ${höjd}`,
    width: '100%',
    height: '100%',
    role: 'img',
    'aria-label': spec.titel || 'Diagram',
  })

  const rund = spec.typ === 'cirkel' || spec.typ === 'ring'
  if (data.fel || (rund
    ? !data.serier[0].varden.some(v => v > 0)
    : !data.serier.some(serie => serie.varden.some(Number.isFinite)))) {
    const text = svgElement('text', {
      x: bredd / 2,
      y: höjd / 2,
      'text-anchor': 'middle',
      class: 'diagram-tom',
    })
    text.textContent = data.fel || (rund ? 'Inga positiva tal i serien' : 'Inga tal i området')
    svg.append(text)
  } else if (rund) {
    ritaCirkel(svg, data.etiketter, data.serier[0].varden, bredd, höjd, spec.typ === 'ring')
  } else {
    ritaSerier(svg, spec.typ, data, bredd, höjd)
  }

  ram.append(huvud, svg)
  element.append(ram)
  element.hidden = false
}

function axeltext(svg, x, y, innehall, ankare = 'middle') {
  const etikett = svgElement('text', { x, y, 'text-anchor': ankare, class: 'diagram-axel' })
  etikett.textContent = innehall
  svg.append(etikett)
}

// Gemensam skala även när serierna skiljer sig mycket i storlek.
function ritaSerier(svg, typ, { etiketter, serier }, bredd, höjd) {
  const vänster = 48
  const topp = 14
  const botten = höjd - 26 - Math.ceil(serier.length / 4) * 17
  const steg = (bredd - vänster - 16) / etiketter.length
  const tal = serier.flatMap(s => s.varden).filter(Number.isFinite)
  const max = Math.max(...tal, 0)
  const min = Math.min(...tal, 0)
  const y = v => topp + (max - v) / (max - min || 1) * (botten - topp)
  const x = i => vänster + (i + 0.5) * steg
  svg.append(svgElement('line', {
    x1: vänster, y1: y(0), x2: bredd - 16, y2: y(0), stroke: '#9aa0a6',
  }))
  axeltext(svg, vänster - 6, topp + 4, avrundaTal(max), 'end')
  axeltext(svg, vänster - 6, botten, avrundaTal(min), 'end')
  etiketter.forEach((text, i) => {
    if (i % Math.ceil(etiketter.length / 8) === 0) {
      axeltext(svg, x(i), botten + 14, kortEtikett(text, 7))
    }
  })

  serier.forEach(({ varden, namn }, nr) => {
    const farg = FARGER[nr]
    const vx = 6 + nr % 4 * 103
    const vy = botten + 34 + Math.floor(nr / 4) * 17
    svg.append(svgElement('rect', { x: vx, y: vy - 8, width: 9, height: 9, fill: farg }))
    axeltext(svg, vx + 13, vy, kortEtikett(namn, 13), 'start')

    const breddB = Math.min(46, steg * 0.8 / serier.length)
    let punkter = []
    function avslutaLinje() {
      if (!punkter.length) return
      const yta = typ === 'yta'
      if (yta) {
        punkter.unshift([punkter[0][0], y(0)])
        punkter.push([punkter.at(-1)[0], y(0)])
      }
      svg.append(svgElement(yta ? 'polygon' : 'polyline', {
        points: punkter.map(p => p.join(',')).join(' '),
        fill: yta ? farg : 'none', 'fill-opacity': 0.3,
        stroke: farg, 'stroke-width': 2, 'pointer-events': 'none',
      }))
      punkter = []
    }

    varden.forEach((v, i) => {
      if (v === null) {
        avslutaLinje()
        return
      }
      let marke
      if (typ === 'stapel') {
        marke = svgElement('rect', {
          x: x(i) + (nr - serier.length / 2) * breddB, y: Math.min(y(v), y(0)),
          width: breddB, height: Math.abs(y(v) - y(0)), fill: farg,
        })
      } else {
        punkter.push([x(i), y(v)])
        marke = svgElement('circle', { cx: x(i), cy: y(v), r: 2.5, fill: farg })
      }
      const tips = svgElement('title')
      tips.textContent = `${namn} · ${etiketter[i]}: ${avrundaTal(v)}`
      marke.append(tips)
      svg.append(marke)
    })
    avslutaLinje()
  })
}

function ritaCirkel(svg, etiketter, varden, bredd, höjd, ring) {
  const positiva = varden.map((v) => (typeof v === 'number' && v > 0 ? v : 0))
  const summa = positiva.reduce((a, b) => a + b, 0)
  const cx = bredd * 0.34
  const cy = höjd / 2
  const radie = Math.min(bredd * 0.28, höjd * 0.4)

  if (summa <= 0) return

  let vinkel = -Math.PI / 2
  positiva.forEach((varde, index) => {
    if (varde <= 0) return
    const del = (varde / summa) * Math.PI * 2
    // En hel cirkel måste ha skilda start- och slutpunkter i en SVG-båge.
    const slut = vinkel + Math.min(del, Math.PI * 2 - 0.000001)
    const x1 = cx + radie * Math.cos(vinkel)
    const y1 = cy + radie * Math.sin(vinkel)
    const x2 = cx + radie * Math.cos(slut)
    const y2 = cy + radie * Math.sin(slut)
    const storBage = del > Math.PI ? 1 : 0
    const väg = svgElement('path', {
      d: `M ${cx} ${cy} L ${x1} ${y1} A ${radie} ${radie} 0 ${storBage} 1 ${x2} ${y2} Z`,
      fill: FARGER[index % FARGER.length],
      stroke: '#fff',
      'stroke-width': 1,
    })
    const tips = svgElement('title')
    tips.textContent = `${etiketter[index] ?? ''}: ${avrundaTal(varde)}`
    väg.append(tips)
    svg.append(väg)
    vinkel = slut
  })

  if (ring) {
    svg.append(svgElement('circle', { cx, cy, r: radie * 0.57, fill: 'var(--bakgrund)' }))
    axeltext(svg, cx, cy + 4, avrundaTal(summa))
  }

  let y = 24
  positiva.forEach((varde, index) => {
    if (varde <= 0 || y > höjd - 12) return
    svg.append(svgElement('rect', {
      x: bredd * 0.68, y: y - 8, width: 10, height: 10,
      fill: FARGER[index % FARGER.length], rx: 1,
    }))
    const text = svgElement('text', {
      x: bredd * 0.68 + 15, y: y, class: 'diagram-axel',
    })
    text.textContent = `${kortEtikett(etiketter[index] ?? index + 1, 14)} (${avrundaTal(varde)})`
    svg.append(text)
    y += 17
  })
}

const talformat = new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 2 })

function avrundaTal(varde) {
  if (!Number.isFinite(varde)) return '0'
  return talformat.format(varde)
}
