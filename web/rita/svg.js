// SVG-export för Rita. Till skillnad från PNG-exporten, som ritar om
// sidans HTML i ett <foreignObject> och rastrerar den, skrivs här riktiga
// SVG-figurer: rektanglar, ellipser, polygoner, linjer, pennstreck och
// text. Filen går därför att öppna och redigera i andra ritprogram.
//
// Radbrytningen mäts i webbläsaren på en kopia av sidan, så texten bryts
// exakt där den bryts på duken. Teckensnittet skrivs som namn; öppnas
// filen på en maskin utan samma typsnitt kan raderna därför bli olika
// långa, men brytpunkterna ligger kvar.

import { ritaSlide } from '../presentation/duk.js'

function fly(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function tal(värde) {
  return Math.round((Number(värde) || 0) * 100) / 100
}

// Polygonformerna är samma hörn som clip-path i presentation.css, i
// procent av objektets ruta.
const POLYGONER = {
  triangel: [[50, 0], [100, 100], [0, 100]],
  stjärna: [[50, 0], [61, 35], [98, 35], [68, 57], [79, 91], [50, 70], [21, 91], [32, 57], [2, 35], [39, 35]],
  pil: [[0, 30], [60, 30], [60, 0], [100, 50], [60, 100], [60, 70], [0, 70]],
  romb: [[50, 0], [100, 50], [50, 100], [0, 50]],
  hexagon: [[25, 0], [75, 0], [100, 50], [75, 100], [25, 100], [0, 50]],
  parallellogram: [[22, 0], [100, 0], [78, 100], [0, 100]],
  chevron: [[0, 0], [78, 0], [100, 50], [78, 100], [0, 100], [22, 50]],
  plus: [[35, 0], [65, 0], [65, 35], [100, 35], [100, 65], [65, 65], [65, 100], [35, 100], [35, 65], [0, 65], [0, 35], [35, 35]],
  dubbelpil: [[0, 50], [22, 0], [22, 30], [78, 30], [78, 0], [100, 50], [78, 100], [78, 70], [22, 70], [22, 100]],
}

function streck(stil, bredd) {
  if (stil === 'streckad') return ` stroke-dasharray="${tal(bredd * 4)} ${tal(bredd * 3)}"`
  if (stil === 'punktad') return ` stroke-dasharray="${tal(bredd)} ${tal(bredd * 2.5)}"`
  return ''
}

function fyllningAv(element, gradienter) {
  const fyllning = element.fyllning
  if (fyllning === 'transparent' || fyllning == null) return 'none'
  if (typeof fyllning === 'object' && fyllning.typ === 'gradient') {
    const id = `grad${gradienter.length + 1}`
    gradienter.push({ id, ...fyllning })
    return `url(#${id})`
  }
  return fyllning
}

function rotation(element, x, y, bredd, hojd) {
  const vinkel = Number(element.rotation) || 0
  if (!vinkel) return ''
  return ` transform="rotate(${tal(vinkel)} ${tal(x + bredd / 2)} ${tal(y + hojd / 2)})"`
}

// Delar upp en textnod i rader så som webbläsaren faktiskt bröt den:
// orden läggs till ett i taget och en ny rad börjar när radens översta
// kant flyttar sig.
function raderIElement(nod, scenRuta) {
  const rader = []
  const gång = document.createTreeWalker(nod, NodeFilter.SHOW_TEXT)
  let textnod = gång.nextNode()
  while (textnod) {
    const text = textnod.data
    const intervall = document.createRange()
    let start = 0
    let i = 0
    let förraTopp = null
    while (i <= text.length) {
      const slut = i === text.length ? text.length : text.indexOf(' ', i) + 1 || text.length
      intervall.setStart(textnod, start)
      intervall.setEnd(textnod, slut)
      const rutor = [...intervall.getClientRects()].filter((r) => r.width || r.height)
      const sista = rutor.at(-1)
      if (sista && förraTopp !== null && Math.abs(sista.top - förraTopp) > 1) {
        // Ordet hamnade på en ny rad: avsluta den förra vid förra ordet.
        intervall.setStart(textnod, start)
        intervall.setEnd(textnod, i)
        const radruta = [...intervall.getClientRects()][0]
        if (radruta) {
          rader.push({
            text: text.slice(start, i),
            x: radruta.left - scenRuta.left,
            y: radruta.top - scenRuta.top,
            hojd: radruta.height,
            bredd: radruta.width,
          })
        }
        start = i
      }
      if (sista) förraTopp = rutor[0]?.top ?? sista.top
      if (slut === i) break
      i = slut
      if (i >= text.length) {
        intervall.setStart(textnod, start)
        intervall.setEnd(textnod, text.length)
        const radruta = [...intervall.getClientRects()].at(0)
        if (radruta) {
          rader.push({
            text: text.slice(start),
            x: radruta.left - scenRuta.left,
            y: radruta.top - scenRuta.top,
            hojd: radruta.height,
            bredd: radruta.width,
          })
        }
        break
      }
    }
    textnod = gång.nextNode()
  }
  return rader
}

function stilAv(nod) {
  const stil = getComputedStyle(nod)
  return {
    färg: stil.color,
    storlek: parseFloat(stil.fontSize) || 16,
    typsnitt: stil.fontFamily,
    vikt: stil.fontWeight,
    kursiv: stil.fontStyle === 'italic' ? ' font-style="italic"' : '',
    stryk: stil.textDecorationLine && stil.textDecorationLine !== 'none'
      ? ` text-decoration="${stil.textDecorationLine}"`
      : '',
  }
}

function textFrånDom(elementNod, scenRuta) {
  const delar = []
  for (const span of elementNod.querySelectorAll('span, td')) {
    if (span.querySelector('span')) continue
    const stil = stilAv(span)
    for (const rad of raderIElement(span, scenRuta)) {
      if (!rad.text.trim()) continue
      delar.push(
        `<text x="${tal(rad.x)}" y="${tal(rad.y + rad.hojd * 0.78)}"` +
        ` fill="${fly(stil.färg)}" font-size="${tal(stil.storlek)}"` +
        ` font-family="${fly(stil.typsnitt)}" font-weight="${fly(stil.vikt)}"` +
        `${stil.kursiv}${stil.stryk}>${fly(rad.text)}</text>`,
      )
    }
  }
  return delar.join('')
}

function formSvg(element, gradienter) {
  const { x, y, bredd, hojd } = element
  const linje = element.linje ?? {}
  const linjebredd = Number(linje.bredd ?? 2)
  const drag = linjebredd > 0
    ? ` stroke="${fly(linje.farg ?? '#1a73e8')}" stroke-width="${tal(linjebredd)}"${streck(linje.stil, linjebredd)}`
    : ''
  const fyll = ` fill="${fly(fyllningAv(element, gradienter))}"`
  const vrid = rotation(element, x, y, bredd, hojd)

  if (element.form === 'linje') {
    const fran = linje.fran ?? { x: 0, y: 0.5 }
    const till = linje.till ?? { x: 1, y: 0.5 }
    return `<line x1="${tal(x + fran.x * bredd)}" y1="${tal(y + fran.y * hojd)}"` +
      ` x2="${tal(x + till.x * bredd)}" y2="${tal(y + till.y * hojd)}"` +
      ` stroke="${fly(linje.farg ?? '#1a73e8')}" stroke-width="${tal(Math.max(1, linjebredd))}"` +
      `${streck(linje.stil, Math.max(1, linjebredd))}${vrid}/>`
  }
  if (element.form === 'ellips') {
    return `<ellipse cx="${tal(x + bredd / 2)}" cy="${tal(y + hojd / 2)}"` +
      ` rx="${tal(bredd / 2)}" ry="${tal(hojd / 2)}"${fyll}${drag}${vrid}/>`
  }
  const hörn = POLYGONER[element.form]
  if (hörn) {
    const punkter = hörn
      .map(([px, py]) => `${tal(x + (px / 100) * bredd)},${tal(y + (py / 100) * hojd)}`)
      .join(' ')
    return `<polygon points="${punkter}"${fyll}${drag}${vrid}/>`
  }
  const radie = element.form === 'rundad-rektangel' ? ' rx="18" ry="18"' : ''
  return `<rect x="${tal(x)}" y="${tal(y)}" width="${tal(bredd)}" height="${tal(hojd)}"` +
    `${radie}${fyll}${drag}${vrid}/>`
}

function frihandSvg(element) {
  const punkter = element.punkter ?? []
  if (punkter.length < 2) return ''
  const d = punkter
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${tal(element.x + p.x * element.bredd)},${tal(element.y + p.y * element.hojd)}`)
    .join(' ')
  const linje = element.linje ?? {}
  const bredd = Number(linje.bredd ?? 3)
  return `<path d="${d}" fill="none" stroke="${fly(linje.farg ?? '#202124')}"` +
    ` stroke-width="${tal(bredd)}" stroke-linecap="round" stroke-linejoin="round"${streck(linje.stil, bredd)}/>`
}

function elementSvg(element, gradienter, bilder, elementNod, scenRuta) {
  if (element.typ === 'grupp') {
    const delar = []
    for (const [i, barn] of (element.barn ?? []).entries()) {
      const absolut = {
        ...barn,
        x: element.x + (barn.xPct ?? 0) * element.bredd,
        y: element.y + (barn.yPct ?? 0) * element.hojd,
        bredd: Math.max(1, (barn.breddPct ?? 1) * element.bredd),
        hojd: Math.max(1, (barn.hojdPct ?? 1) * element.hojd),
      }
      const barnNod = elementNod?.querySelectorAll('.p-grupp-barn')[i] ?? null
      delar.push(elementSvg(absolut, gradienter, bilder, barnNod, scenRuta))
    }
    const vrid = rotation(element, element.x, element.y, element.bredd, element.hojd)
    return `<g${vrid}>${delar.join('')}</g>`
  }
  if (element.typ === 'frihand') return frihandSvg(element)
  if (element.typ === 'bild') {
    const data = bilder.get(element.fil)
    if (!data) return ''
    return `<image href="${fly(data)}" x="${tal(element.x)}" y="${tal(element.y)}"` +
      ` width="${tal(element.bredd)}" height="${tal(element.hojd)}"` +
      ` preserveAspectRatio="none"${rotation(element, element.x, element.y, element.bredd, element.hojd)}/>`
  }
  const text = elementNod ? textFrånDom(elementNod, scenRuta) : ''
  if (element.typ === 'text') return text
  return formSvg(element, gradienter) + text
}

function gradientDefs(gradienter) {
  if (!gradienter.length) return ''
  const inre = gradienter.map((g) => {
    const vinkel = ((Number(g.vinkel ?? 90) - 90) * Math.PI) / 180
    const dx = Math.cos(vinkel) / 2
    const dy = Math.sin(vinkel) / 2
    return `<linearGradient id="${g.id}" x1="${tal(0.5 - dx)}" y1="${tal(0.5 - dy)}"` +
      ` x2="${tal(0.5 + dx)}" y2="${tal(0.5 + dy)}">` +
      `<stop offset="0" stop-color="${fly(g.from)}"/>` +
      `<stop offset="1" stop-color="${fly(g.to)}"/></linearGradient>`
  }).join('')
  return `<defs>${inre}</defs>`
}

// Bilder bäddas in som data-URL:er så att filen står för sig själv.
async function läsBilder(sida) {
  const bilder = new Map()
  for (const element of sida.element ?? []) {
    const alla = element.typ === 'grupp' ? element.barn ?? [] : [element]
    for (const del of alla) {
      if (del.typ !== 'bild' || !del.fil || bilder.has(del.fil)) continue
      try {
        const svar = await fetch(`/api/drive/objekt/${encodeURIComponent(del.fil)}/innehall`)
        if (!svar.ok) continue
        const blob = await svar.blob()
        bilder.set(del.fil, await new Promise((klar, fel) => {
          const läsare = new FileReader()
          läsare.onload = () => klar(läsare.result)
          läsare.onerror = fel
          läsare.readAsDataURL(blob)
        }))
      } catch {
        // Hoppa över bilden; resten av ritningen exporteras ändå.
      }
    }
  }
  return bilder
}

export async function ritningTillSvg(sida, storlek, tema = null) {
  // Rita en kopia utanför synfältet för att mäta radbrytningen. Den måste
  // ligga i dokumentet och ha layout; display:none duger inte.
  const kopia = document.createElement('div')
  kopia.style.cssText =
    'position:fixed;left:-20000px;top:0;pointer-events:none;opacity:0;z-index:-1'
  const scen = document.createElement('div')
  kopia.append(scen)
  document.body.append(kopia)
  let svg = ''
  try {
    ritaSlide(scen, sida, storlek, tema)
    const scenRuta = scen.getBoundingClientRect()
    const noder = [...scen.children].filter((nod) => nod.classList.contains('p-element'))
    const gradienter = []
    const bilder = await läsBilder(sida)
    const dolda = sida.underlag === 'dolt'
    const kroppar = []
    for (const [i, element] of (sida.element ?? []).entries()) {
      if (dolda && element.underlag) continue
      kroppar.push(elementSvg(element, gradienter, bilder, noder[i] ?? null, scenRuta))
    }
    const objekt = new Map((sida.element ?? []).map((el) => [el.id, el]))
    const kopplingar = (sida.kopplingar ?? []).map(([a, b]) => {
      const start = objekt.get(a)
      const slut = objekt.get(b)
      if (!start || !slut || (dolda && (start.underlag || slut.underlag))) return ''
      return `<line x1="${tal(start.x + start.bredd / 2)}" y1="${tal(start.y + start.hojd / 2)}"` +
        ` x2="${tal(slut.x + slut.bredd / 2)}" y2="${tal(slut.y + slut.hojd / 2)}"` +
        ' stroke="#576975" stroke-width="3"/>'
    }).join('')

    svg = `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"` +
      ` width="${tal(storlek.bredd)}" height="${tal(storlek.hojd)}"` +
      ` viewBox="0 0 ${tal(storlek.bredd)} ${tal(storlek.hojd)}">` +
      gradientDefs(gradienter) +
      `<rect width="100%" height="100%" fill="${fly(sida.bakgrund ?? '#ffffff')}"/>` +
      kopplingar +
      kroppar.join('') +
      '</svg>\n'
  } finally {
    kopia.remove()
  }
  return svg
}
