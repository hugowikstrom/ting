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

export function ritaDiagram(element, spec, data, { paTaBort } = {}) {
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
  huvud.append(titel, stang)

  const bredd = 420
  const höjd = 240
  const svg = svgElement('svg', {
    viewBox: `0 0 ${bredd} ${höjd}`,
    width: '100%',
    height: '100%',
    role: 'img',
    'aria-label': spec.titel || 'Diagram',
  })

  const etiketter = data.etiketter
  const varden = data.varden
  const alla = varden.filter((v) => typeof v === 'number' && Number.isFinite(v))

  if (spec.typ === 'cirkel') {
    ritaCirkel(svg, etiketter, varden, bredd, höjd)
  } else if (spec.typ === 'linje') {
    ritaLinje(svg, etiketter, varden, bredd, höjd)
  } else {
    ritaStapel(svg, etiketter, varden, bredd, höjd)
  }

  if (!alla.length) {
    const text = svgElement('text', {
      x: bredd / 2,
      y: höjd / 2,
      'text-anchor': 'middle',
      class: 'diagram-tom',
    })
    text.textContent = 'Inga tal i området'
    svg.append(text)
  }

  ram.append(huvud, svg)
  element.append(ram)
  element.hidden = false
}

function ritaStapel(svg, etiketter, varden, bredd, höjd) {
  const vänster = 42
  const höger = 14
  const topp = 14
  const botten = 42
  const inBredd = bredd - vänster - höger
  const inHöjd = höjd - topp - botten
  const tal = varden.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0))
  const max = Math.max(...tal, 0)
  const min = Math.min(...tal, 0)
  const spann = max - min || 1
  const nollY = topp + (max / spann) * inHöjd

  svg.append(svgElement('line', {
    x1: vänster, y1: nollY, x2: bredd - höger, y2: nollY,
    stroke: '#9aa0a6', 'stroke-width': 1,
  }))

  const n = Math.max(1, tal.length)
  const steg = inBredd / n
  const barBredd = Math.max(2, Math.min(46, steg * 0.62))

  const maxText = svgElement('text', {
    x: vänster - 6, y: topp + 4, 'text-anchor': 'end', class: 'diagram-axel',
  })
  maxText.textContent = String(avrundaTal(max))
  const minText = svgElement('text', {
    x: vänster - 6, y: topp + inHöjd, 'text-anchor': 'end', class: 'diagram-axel',
  })
  minText.textContent = String(avrundaTal(min))
  svg.append(maxText, minText)

  tal.forEach((varde, index) => {
    const x = vänster + index * steg + (steg - barBredd) / 2
    const höjdB = (Math.abs(varde) / spann) * inHöjd
    const y = varde >= 0 ? nollY - höjdB : nollY
    const stapel = svgElement('rect', {
      x, y, width: barBredd, height: Math.max(0, höjdB),
      fill: FARGER[index % FARGER.length],
      rx: 1,
    })
    const tips = svgElement('title')
    tips.textContent = `${etiketter[index] ?? ''}: ${avrundaTal(varde)}`
    stapel.append(tips)
    svg.append(stapel)

    if (n <= 14) {
      const etikett = svgElement('text', {
        x: x + barBredd / 2,
        y: höjd - botten + 14,
        'text-anchor': 'end',
        transform: `rotate(-35 ${x + barBredd / 2} ${höjd - botten + 14})`,
        class: 'diagram-axel',
      })
      etikett.textContent = kortEtikett(etiketter[index] ?? index + 1, 10)
      svg.append(etikett)
    }
  })
}

function ritaLinje(svg, etiketter, varden, bredd, höjd) {
  const vänster = 42
  const höger = 14
  const topp = 14
  const botten = 34
  const inBredd = bredd - vänster - höger
  const inHöjd = höjd - topp - botten
  const tal = varden.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0))
  const max = Math.max(...tal, 0)
  const min = Math.min(...tal, 0)
  const spann = max - min || 1
  const n = Math.max(1, tal.length)

  const punkter = tal.map((varde, index) => {
    const x = vänster + (n === 1 ? inBredd / 2 : (index / (n - 1)) * inBredd)
    const y = topp + ((max - varde) / spann) * inHöjd
    return [x, y]
  })

  svg.append(svgElement('polyline', {
    points: punkter.map(([x, y]) => `${x},${y}`).join(' '),
    fill: 'none',
    stroke: FARGER[0],
    'stroke-width': 2,
    'stroke-linejoin': 'round',
  }))

  for (const [x, y] of punkter) {
    svg.append(svgElement('circle', { cx: x, cy: y, r: 2.5, fill: FARGER[0] }))
  }

  const steg = inBredd / Math.max(1, n - 1)
  if (n <= 14) {
    punkter.forEach(([x], index) => {
      const etikett = svgElement('text', {
        x, y: höjd - 12, 'text-anchor': 'middle', class: 'diagram-axel',
      })
      etikett.textContent = kortEtikett(etiketter[index] ?? index + 1, 10)
      svg.append(etikett)
    })
  }
  void steg
}

function ritaCirkel(svg, etiketter, varden, bredd, höjd) {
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
    const slut = vinkel + del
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

  let y = 24
  positiva.forEach((varde, index) => {
    if (varde <= 0) return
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
    if (y > höjd - 12) y = 24
  })
}

function avrundaTal(varde) {
  if (!Number.isFinite(varde)) return '0'
  const avrundat = Math.round(varde * 100) / 100
  return new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 2 }).format(avrundat)
}
