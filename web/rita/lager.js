// Kopplingarna ligger bakom objekten och följer deras fästpunkter.
// Samma geometri används för miniatyrer, redigering och PNG.
const SVG = 'http://www.w3.org/2000/svg'

export const MELLANLAGER = ['mellan1', 'mellan2', 'mellan3']
export const LAGER = ['underlag', ...MELLANLAGER, 'forgrund']
export const FÄSTPUNKTER = [
  'topp','botten','vanster','hoger',
  'topp-vanster','topp-hoger','botten-vanster','botten-hoger',
]

export function lagernamn(el) {
  return el.underlag ? 'underlag' : el.lager || 'forgrund'
}

export function lagerordning(a, b) {
  return LAGER.indexOf(lagernamn(a)) - LAGER.indexOf(lagernamn(b))
}

export function fästförskjutning(el) {
  const delar = (el.fastpunkt ?? '').split('-')
  const dx = (delar.includes('hoger') ? 1 : delar.includes('vanster') ? -1 : 0) * el.bredd / 2
  const dy = (delar.includes('botten') ? 1 : delar.includes('topp') ? -1 : 0) * el.hojd / 2
  return { dx, dy }
}

export function fästpunkt(el) {
  const { dx, dy } = fästförskjutning(el)
  return roteraPunkt(el, dx, dy)
}

// Avstånd från objektets mitt före rotation.
export function roteraPunkt(el, dx, dy) {
  const v = (el.rotation ?? 0) * Math.PI / 180
  return {
    x: el.x + el.bredd / 2 + dx * Math.cos(v) - dy * Math.sin(v),
    y: el.y + el.hojd / 2 + dx * Math.sin(v) + dy * Math.cos(v),
  }
}

export function redigerbar(sida, el) {
  return !sida[lagernamn(el)]
}

export function dold(sida, el) {
  return sida[lagernamn(el)] === 'dolt'
}

export function ritaLager(yta, sida) {
  const objekt = new Map(sida.element.map(el => [el.id, el]))
  const noder = [...yta.querySelectorAll(':scope > .p-element')]
  const innehåll = nod => objekt.get(nod.dataset.id)
  for (const nod of noder.sort((a,b) => lagerordning(innehåll(a), innehåll(b)))) {
    const el = innehåll(nod)
    nod.inert = !redigerbar(sida, el)
    if (dold(sida, el)) nod.style.display = 'none'
    yta.append(nod)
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
    if (!start || !slut || dold(sida, start) || dold(sida, slut)) continue
    const linje = document.createElementNS(SVG, 'line')
    linje.setAttribute('x1', fästpunkt(start).x)
    linje.setAttribute('y1', fästpunkt(start).y)
    linje.setAttribute('x2', fästpunkt(slut).x)
    linje.setAttribute('y2', fästpunkt(slut).y)
    svg.append(linje)
  }
  yta.prepend(svg)
}
