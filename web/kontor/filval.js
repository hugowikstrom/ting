// Endast interna sökvägar sparas. Filnamnen läses alltid från dagens listor.
export const filappar = [
  ['dokument', '/dokument', 'Skrivaren'],
  ['ark', '/ark', 'Kalkylark'],
  ['presentationer', '/presentation', 'Presentationer'],
  ['ritningar', '/rita', 'Rita'],
  ['projekt', '/projekt', 'Projekt'],
]

export function filväg(väg, id) {
  return väg + '?id=' + encodeURIComponent(id)
}

let nyckel
let tillfälligt
export function läsVal() {
  let val
  try { val = JSON.parse(localStorage.getItem(nyckel)) } catch {}
  val = tillfälligt ?? val
  return {
    fästa: Array.isArray(val?.fästa) ? val.fästa : [],
    senaste: Array.isArray(val?.senaste) ? val.senaste : [],
  }
}

export function sparaVal(val) {
  try {
    localStorage.setItem(nyckel, JSON.stringify(val))
    tillfälligt = null
    return true
  } catch {
    tillfälligt = val
    return false
  }
}

export function startaFilval(konto) {
  if (!konto) return
  nyckel = 'ting-filval:' + (window.lokalBas ?? 'webb') + ':' + konto
  const id = new URLSearchParams(location.search).get('id')
  if (id && /^[\w-]{1,100}$/.test(id) && filappar.some(([, väg]) => väg === location.pathname)) {
    const aktuell = filväg(location.pathname, id)
    const val = läsVal()
    val.senaste = [aktuell, ...val.senaste.filter(väg => väg !== aktuell)].slice(0, 12)
    sparaVal(val)
  }
  if (document.body.classList.contains('start')) {
    document.dispatchEvent(new Event('filval'))
    window.addEventListener('storage', event => {
      if (!event.key || event.key === nyckel) document.dispatchEvent(new Event('filval'))
    })
  }
}
