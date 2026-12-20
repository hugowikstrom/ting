// Kopplingarna ligger bakom objekten och följer deras fästpunkter.
// Samma geometri används för miniatyrer, redigering och PNG.
const SVG = 'http://www.w3.org/2000/svg'

export function fästpunkt(el) {
  const dx = (el.fastpunkt === 'hoger' ? 1 : el.fastpunkt === 'vanster' ? -1 : 0) * el.bredd / 2
  const dy = (el.fastpunkt === 'botten' ? 1 : el.fastpunkt === 'topp' ? -1 : 0) * el.hojd / 2
  const v = (el.rotation ?? 0) * Math.PI / 180
  return {
    x: el.x + el.bredd / 2 + dx * Math.cos(v) - dy * Math.sin(v),
    y: el.y + el.hojd / 2 + dx * Math.sin(v) + dy * Math.cos(v),
  }
}

export function redigerbar(sida, el) {
  return !el.underlag || !sida.underlag
}

export function ritaLager(yta, sida) {
  const underlag = new Set(sida.element.filter(el => el.underlag).map(el => el.id))
  for (const nod of yta.querySelectorAll(':scope > .p-element')) {
    if (!underlag.has(nod.dataset.id)) continue
    nod.inert = Boolean(sida.underlag)
    if (sida.underlag === 'dolt') nod.style.display = 'none'
  }
  // Flytta förgrunden sist utan att ändra ordningen inom respektive lager.
  if (underlag.size) {
    for (const nod of yta.querySelectorAll(':scope > .p-element')) {
      if (!underlag.has(nod.dataset.id)) yta.append(nod)
    }
  }
  ritaKopplingar(yta, sida)
}

export function ritaKopplingar(yta, sida) {
  yta.querySelector('.rita-kopplingar')?.remove()
  if (!sida.kopplingar?.length) return
  const objekt = new Map(sida.element.map(el => [el.id, el]))
  const svg = document.createElementNS(SVG, 'svg')
  svg.classList.add('rita-kopplingar')
  svg.style.position = 'absolute'
  svg.style.inset = '0'
  svg.style.pointerEvents = 'none'
  svg.setAttribute('width', '100%')
  svg.setAttribute('height', '100%')
  svg.setAttribute('stroke', '#576975')
  svg.setAttribute('stroke-width', '3')
  for (const [a, b] of sida.kopplingar) {
    const start = objekt.get(a)
    const slut = objekt.get(b)
    if (!start || !slut || (sida.underlag === 'dolt' && (start.underlag || slut.underlag))) continue
    const linje = document.createElementNS(SVG, 'line')
    linje.setAttribute('x1', fästpunkt(start).x)
    linje.setAttribute('y1', fästpunkt(start).y)
    linje.setAttribute('x2', fästpunkt(slut).x)
    linje.setAttribute('y2', fästpunkt(slut).y)
    svg.append(linje)
  }
  yta.prepend(svg)
}
