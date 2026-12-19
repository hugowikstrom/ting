// Små tangentbordsgenvägar för list- och panelvyer. Genvägarna hoppar över
// inmatningsfält och contenteditable, så att de inte kapar vanlig skrivning.

const FALT = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

function iFalt(mål) {
  return Boolean(mål && (FALT.has(mål.tagName) || mål.isContentEditable))
}

export function kopplaSnabbkommandon(karta, {
  rot = document,
  ignoreraFält = true,
} = {}) {
  function påTangent(händelse) {
    if (händelse.defaultPrevented) return
    if (händelse.ctrlKey || händelse.metaKey || händelse.altKey) return
    if (ignoreraFält && iFalt(händelse.target) && händelse.key !== 'Escape') return

    const fn = karta[händelse.key] ?? karta[String(händelse.key).toLowerCase()]
    if (typeof fn !== 'function') return
    händelse.preventDefault()
    fn(händelse)
  }

  rot.addEventListener('keydown', påTangent)
  return () => rot.removeEventListener('keydown', påTangent)
}
