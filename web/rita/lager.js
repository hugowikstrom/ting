// Kopplingarna ligger bakom objekten och följer deras mittpunkter.
// Samma geometri används för miniatyrer, redigering och PNG.
const SVG = 'http://www.w3.org/2000/svg'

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
    linje.setAttribute('x1', start.x + start.bredd / 2)
    linje.setAttribute('y1', start.y + start.hojd / 2)
    linje.setAttribute('x2', slut.x + slut.bredd / 2)
    linje.setAttribute('y2', slut.y + slut.hojd / 2)
    svg.append(linje)
  }
  yta.prepend(svg)
}
