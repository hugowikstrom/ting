// Nytt i ting: läser /nytt/nytt.json och visar posterna dag för dag med
// filter på typ och app samt fritextsökning. Formatet beskrivs i
// docs/utveckling/nytt.md. All text sätts med textContent.

import { visaFel, visaLaddning, visaTomt } from '/kontor/tillstand.js'
import { sparaBesök } from '/nytt/marke.js'

export const TYPER = {
  funktion: 'Ny funktion',
  rattning: 'Rättning',
  iakttagelse: 'Iakttagelse',
  jamforelse: 'Jämförelse',
}

export const APPAR = {
  ting: 'Hela ting',
  drive: 'Drive',
  dokument: 'Skrivaren',
  ark: 'Kalkylark',
  presentation: 'Presentationer',
  rita: 'Rita',
  mail: 'Mail',
  meet: 'Meet',
  kalender: 'Kalender',
  uppgifter: 'Uppgifter',
  projekt: 'Projekt',
  kontakter: 'Kontakter',
}

const DATUM = /^(\d{4})-(\d{2})-(\d{2})$/

const sok = document.querySelector('#sok')
const snabbsök = document.querySelector('#snabbsok')
try {
  snabbsök.checked = localStorage.getItem('ting-nytt-snabbsok') !== 'av'
} catch { /* Valet gäller tills sidan stängs när lagring är spärrad. */ }
snabbsök.addEventListener('change', () => {
  try {
    localStorage.setItem('ting-nytt-snabbsok', snabbsök.checked ? 'på' : 'av')
  } catch { /* Valet gäller på den öppna sidan. */ }
})

const typFilter = document.querySelector('#typ-filter')
const appFilter = document.querySelector('#app-filter')
const antal = document.querySelector('#nytt-antal')
const lista = document.querySelector('#nytt-lista')

let poster = null
const val = { typ: 'alla', app: 'alla', q: '' }

function el(tagg, klass = '', text = '') {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text) nod.textContent = text
  return nod
}

function gemener(text) {
  return String(text ?? '').toLocaleLowerCase('sv')
}

// En post som saknar något visas hellre ofullständig än inte alls, men
// utan giltigt datum går den inte att placera.
function städa(rå) {
  if (!Array.isArray(rå)) throw new Error('Nyhetslistan har fel format.')
  return rå
    .filter((post) => post && DATUM.test(post.datum ?? '') && (post.rubrik || post.text))
    .map((post, ordning) => ({
      datum: post.datum,
      rubrik: String(post.rubrik ?? ''),
      text: String(post.text ?? ''),
      typ: Object.hasOwn(TYPER, post.typ) ? post.typ : 'iakttagelse',
      app: gemener(post.app) || 'ting',
      ordning,
    }))
    // Senaste dagen först; inom en dag gäller filens ordning.
    .sort((a, b) => b.datum.localeCompare(a.datum) || a.ordning - b.ordning)
}

function appNamn(app) {
  return APPAR[app] ?? app
}

function dagRubrik(datum) {
  const [, år, månad, dag] = DATUM.exec(datum)
  const d = new Date(Number(år), Number(månad) - 1, Number(dag))
  const text = new Intl.DateTimeFormat('sv-SE', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(d)
  const idag = new Date()
  idag.setHours(0, 0, 0, 0)
  const dygn = Math.round((idag - d) / 86_400_000)
  const nära = dygn === 0 ? 'I dag' : dygn === 1 ? 'I går' : ''
  return nära ? `${nära} · ${text}` : text.charAt(0).toLocaleUpperCase('sv') + text.slice(1)
}

function träffar(post, sökord) {
  if (val.typ !== 'alla' && post.typ !== val.typ) return false
  if (val.app !== 'alla' && post.app !== val.app) return false
  return sökord.every(ord => post.söktext.includes(ord))
}

function harFilter() {
  return val.typ !== 'alla' || val.app !== 'alla' || val.q !== ''
}

function skrivAdress() {
  const fråga = new URLSearchParams()
  if (val.typ !== 'alla') fråga.set('typ', val.typ)
  if (val.app !== 'alla') fråga.set('app', val.app)
  if (val.q) fråga.set('q', val.q)
  const text = fråga.toString()
  history.replaceState(null, '', text ? `?${text}` : location.pathname)
}

function läsAdress() {
  const fråga = new URLSearchParams(location.search)
  const typ = fråga.get('typ')
  const app = fråga.get('app')
  val.typ = Object.hasOwn(TYPER, typ) ? typ : 'alla'
  val.app = poster.some((post) => post.app === app) ? app : 'alla'
  val.q = (fråga.get('q') ?? '').trim()
}

function visaKontroller() {
  for (const knapp of typFilter.querySelectorAll('[data-typ]')) {
    knapp.setAttribute('aria-pressed', String(knapp.dataset.typ === val.typ))
  }
  appFilter.value = val.app
  if (sok.value.trim() !== val.q) sok.value = val.q
}

function rensaFilter() {
  val.typ = 'alla'
  val.app = 'alla'
  val.q = ''
  visaKontroller()
  skrivAdress()
  rita()
  sok.focus()
}

function postNod(post) {
  const nod = el('li', `nytt-post nytt-${post.typ}`)
  nod.dataset.typ = post.typ
  nod.dataset.app = post.app
  const märken = el('p', 'nytt-marken')
  märken.append(
    el('span', `nytt-typ nytt-typ-${post.typ}`, TYPER[post.typ]),
    el('span', 'nytt-appnamn', appNamn(post.app)),
  )
  nod.append(märken)
  if (post.rubrik) nod.append(el('h3', 'nytt-rubrik', post.rubrik))
  if (post.text) nod.append(el('p', 'nytt-text', post.text))
  return nod
}

function rita() {
  // Ett filterbyte får inte ta bort laddningsstatus eller knappen Försök igen.
  if (!poster) return
  const sökord = gemener(val.q).split(/\s+/).filter(Boolean)
  const synliga = poster.filter(post => träffar(post, sökord))
  if (!poster.length) {
    antal.textContent = ''
    visaTomt(lista, 'Inget att visa än', 'Här hamnar nya funktioner och rättningar så snart de finns.')
    return
  }
  if (!synliga.length) {
    antal.textContent = 'Inga poster matchar.'
    visaTomt(lista, 'Inga träffar', 'Prova ett annat sökord eller visa allt igen.', {
      text: 'Rensa filter',
      fn: rensaFilter,
    })
    return
  }

  const dagar = new Map()
  for (const post of synliga) {
    if (!dagar.has(post.datum)) dagar.set(post.datum, [])
    dagar.get(post.datum).push(post)
  }
  const delar = []
  for (const [datum, dagens] of dagar) {
    const dag = el('section', 'nytt-dag')
    dag.dataset.datum = datum
    const rubrik = el('h2', 'nytt-dagrubrik')
    const tid = el('time', '', dagRubrik(datum))
    tid.dateTime = datum
    rubrik.append(tid, el('span', 'nytt-dagantal', String(dagens.length)))
    const ul = el('ul', 'nytt-poster')
    ul.append(...dagens.map(postNod))
    dag.append(rubrik, ul)
    delar.push(dag)
  }
  lista.replaceChildren(...delar)

  const poststräng = synliga.length === 1 ? '1 post' : `${synliga.length} poster`
  const dagsträng = dagar.size === 1 ? '1 dag' : `${dagar.size} dagar`
  antal.textContent = harFilter()
    ? `${poststräng} av ${poster.length} · ${dagsträng}`
    : `${poststräng} · ${dagsträng}`
}

function fyllAppar() {
  const finns = new Set(poster.map((post) => post.app))
  const ordnade = [
    ...Object.keys(APPAR).filter((app) => finns.has(app)),
    ...[...finns].filter((app) => !Object.hasOwn(APPAR, app)).sort(),
  ]
  appFilter.replaceChildren(new Option('Alla appar', 'alla'), ...ordnade.map((app) => new Option(appNamn(app), app)))
}

async function ladda() {
  if (lista.contains(document.activeElement)) sok.focus()
  visaLaddning(lista, 'Läser nyheterna…')
  antal.textContent = ''
  try {
    const svar = await fetch('/nytt/nytt.json', { headers: { accept: 'application/json' } })
    if (svar.status === 401) return // Skalet skickar vidare till inloggningen.
    if (!svar.ok) throw new Error(`Det gick inte att läsa nyheterna (fel ${svar.status}).`)
    poster = städa(await svar.json())
  } catch (fel) {
    poster = null
    const text = fel instanceof SyntaxError ? 'Nyhetslistan gick inte att tolka.' : fel.message
    visaFel(lista, text || 'Det gick inte att läsa nyheterna.', { försök: ladda })
    return
  }
  for (const post of poster) {
    post.söktext = gemener(`${post.rubrik} ${post.text} ${appNamn(post.app)} ${TYPER[post.typ]} ${post.datum}`)
  }
  fyllAppar()
  läsAdress()
  visaKontroller()
  rita()
  // Besöket nollställer nyhetsmärket i skalet och på skrivbordet.
  sparaBesök(poster)
  document.dispatchEvent(new Event('nytt-besokt'))
}

typFilter.addEventListener('click', (händelse) => {
  const knapp = händelse.target.closest('[data-typ]')
  if (!knapp) return
  val.typ = knapp.dataset.typ
  visaKontroller()
  skrivAdress()
  rita()
})

appFilter.addEventListener('change', () => {
  val.app = appFilter.value
  skrivAdress()
  rita()
})

sok.addEventListener('input', () => {
  val.q = sok.value.trim()
  skrivAdress()
  rita()
})

document.addEventListener('keydown', (händelse) => {
  const iFält = händelse.target.closest?.('input, select, textarea, [contenteditable]')
  if (snabbsök.checked && händelse.key === '/' && !iFält && !händelse.ctrlKey && !händelse.metaKey && !händelse.altKey) {
    händelse.preventDefault()
    sok.focus()
    sok.select()
  } else if (händelse.key === 'Escape' && händelse.target === sok && sok.value) {
    sok.value = ''
    val.q = ''
    skrivAdress()
    rita()
  }
})

ladda()
