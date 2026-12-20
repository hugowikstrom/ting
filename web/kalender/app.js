import { api, jsonKropp, felmeddelande } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { skapaBesked } from '../kontor/besked.js'
import { fältfel, visaLaddning, visaTomt, visaFel } from '../kontor/tillstand.js'
import { skapaPersonvaljare } from '../kontor/personvaljare.js'
import { kopplaSnabbkommandon } from '../kontor/snabbkommandon.js'
import { bekräfta } from '../kontor/bekraftelse.js'
import {
  formateraDatum,
  formateraTid,
  frånDatumsträng,
  idag,
  läggTillDagar,
  minuterFrånMidnatt,
  skillnadDagar,
  månadsnamn,
  månadsrutnät,
  tidFrånMinuter,
  tillDatumsträng,
  vecka,
  veckodag,
  veckodagsnamn,
  veckonummer,
  ärDatum,
} from '../kontor/tid.js'
import { beskrivMånadsregel, beskrivSerie, månadsreglerFör, saneraSerie, tillfälleNummer } from './serie.js'
import { helgdag } from './helgdagar.js'
import { placeraBlock } from './layout.js'

const yta = document.querySelector('#kalender-yta')
const period = document.querySelector('#period')
const minikalender = document.querySelector('#minikalender')
const vyval = document.querySelector('#vyval')
const idagKnapp = document.querySelector('#idag-knapp')
const foregaende = document.querySelector('#foregaende')
const nasta = document.querySelector('#nasta')
const nyHandelse = document.querySelector('#ny-handelse')
const hoppaDatum = document.querySelector('#hoppa-datum')
const sökFält = document.querySelector('#sok')
const dialog = document.querySelector('#handelse-dialog')
const form = document.querySelector('#handelse-form')
const rubrik = document.querySelector('#handelse-rubrik')
const fält = {
  id: document.querySelector('#handelse-id'),
  version: document.querySelector('#handelse-version'),
  titel: document.querySelector('#handelse-titel'),
  heldag: document.querySelector('#handelse-heldag'),
  startdatum: document.querySelector('#handelse-startdatum'),
  starttid: document.querySelector('#handelse-starttid'),
  slutdatum: document.querySelector('#handelse-slutdatum'),
  sluttid: document.querySelector('#handelse-sluttid'),
  plats: document.querySelector('#handelse-plats'),
  beskrivning: document.querySelector('#handelse-beskrivning'),
  meet: document.querySelector('#handelse-meet'),
  meetlank: document.querySelector('#handelse-meetlank'),
  farg: document.querySelector('#handelse-farg'),
  upprepning: document.querySelector('#handelse-upprepning'),
  upprepningSlut: document.querySelector('#handelse-upprepning-slut'),
  paminnelse: document.querySelector('#handelse-paminnelse'),
  fel: document.querySelector('#handelse-fel'),
  taBort: document.querySelector('#handelse-ta-bort'),
  spara: document.querySelector('#handelse-spara'),
}
const fargLista = document.querySelector('#handelse-farger')
const upprepningSlutRad = document.querySelector('#handelse-upprepning-slut-rad')
const upprepningInfo = document.querySelector('#handelse-upprepning-info')
const intervall = document.querySelector('#handelse-intervall')
const kopiera = document.querySelector('#handelse-kopiera')
const icsLänk = document.querySelector('#handelse-ics')
const svarRad = document.querySelector('#handelse-svar-rad')
const svarGrupp = document.querySelector('#handelse-svar')
const importeraKnapp = document.querySelector('#importera-ics-knapp')
const importeraFält = document.querySelector('#importera-ics-falt')

const veckodagarRad = document.querySelector('#veckodagar-rad')
const veckodagarGrupp = document.querySelector('#handelse-veckodagar')
const månadsregelRad = document.querySelector('#manadsregel-rad')
const månadsregel = document.querySelector('#handelse-manadsregel')
const antalRad = document.querySelector('#antal-rad')
const antal = document.querySelector('#handelse-antal')
const serieText = document.querySelector('#serie-text')
const omfattningRad = document.querySelector('#handelse-omfattning-rad')
const omfattning = document.querySelector('#handelse-omfattning')
const kalenderVal = document.querySelector('#handelse-kalender')
const kalenderValRad = document.querySelector('#handelse-kalender-rad')

const DAGAR_KORTA = ['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön']
const DAGAR_LÅNGA = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag']

for (const [index, namn] of DAGAR_KORTA.entries()) {
  const knapp = document.createElement('button')
  knapp.type = 'button'
  knapp.className = 'veckodag-val'
  knapp.dataset.dag = String(index + 1)
  knapp.textContent = namn
  knapp.setAttribute('aria-label', DAGAR_LÅNGA[index])
  knapp.setAttribute('aria-pressed', 'false')
  knapp.addEventListener('click', () => {
    // Startdagen hör alltid till serien och kan inte väljas bort.
    if (knapp.dataset.dag === String(veckodag(fält.startdatum.value))) return
    knapp.setAttribute('aria-pressed', String(knapp.getAttribute('aria-pressed') !== 'true'))
    visaSerietext()
  })
  veckodagarGrupp.append(knapp)
}

function valdaVeckodagar() {
  return [...veckodagarGrupp.querySelectorAll('[aria-pressed="true"]')].map((k) => Number(k.dataset.dag))
}

function sättVeckodagar(dagar = []) {
  const startdag = veckodag(fält.startdatum.value)
  for (const knapp of veckodagarGrupp.children) {
    const dag = Number(knapp.dataset.dag)
    knapp.setAttribute('aria-pressed', String(dag === startdag || dagar.includes(dag)))
    knapp.title = dag === startdag ? 'Seriens första dag' : ''
  }
}

// Månadsvalen beror på startdagen: "den 15:e", "den tredje torsdagen" och,
// när det stämmer, "den sista torsdagen".
function fyllMånadsregel(vald = null) {
  const start = fält.startdatum.value
  månadsregel.replaceChildren()
  if (!ärDatum(start)) return
  const samma = new Option(`Samma datum (den ${Number(start.slice(8))}:e)`, '')
  månadsregel.append(samma)
  for (const regel of månadsreglerFör(start)) {
    const text = beskrivMånadsregel(regel)
    månadsregel.append(new Option(text[0].toUpperCase() + text.slice(1), `${regel.ordning}:${regel.veckodag}`))
  }
  const sökt = vald ? `${vald.ordning}:${vald.veckodag}` : ''
  månadsregel.value = [...månadsregel.options].some((o) => o.value === sökt) ? sökt
    // Samma veckodag men en ny ordning: behåll typen av regel när startdagen flyttas.
    : vald ? månadsregel.options[1]?.value ?? '' : ''
}

function serieFrånFält() {
  if (!fält.upprepning.value) return null
  const serie = {
    typ: fält.upprepning.value,
    intervall: Number(intervall.value),
    slutDatum: fält.upprepningSlut.value || null,
  }
  if (antal.value) serie.antal = Number(antal.value)
  if (serie.typ === 'vecka') serie.veckodagar = valdaVeckodagar()
  if (serie.typ === 'manad' && månadsregel.value) {
    const [ordning, dag] = månadsregel.value.split(':').map(Number)
    serie.manadsregel = { ordning, veckodag: dag }
  }
  return serie
}

function visaSerietext() {
  const serie = saneraSerie(serieFrånFält(), fält.startdatum.value)
  serieText.hidden = !serie || omfattning.value === 'tillfalle'
  serieText.textContent = serie ? beskrivSerie(serie) + '.' : ''
}

function växlaUpprepningFält() {
  const har = Boolean(fält.upprepning.value)
  upprepningSlutRad.hidden = !har
  upprepningInfo.hidden = !har
  intervall.disabled = !har
  intervall.parentElement.hidden = !har
  veckodagarRad.hidden = fält.upprepning.value !== 'vecka'
  månadsregelRad.hidden = fält.upprepning.value !== 'manad'
  antalRad.hidden = !har
  const enhet = { dag: 'dagar', vecka: 'veckor', manad: 'månader', ar: 'år' }
  if (har) intervall.labels[0].textContent = `Intervall i ${enhet[fält.upprepning.value]}`
  visaSerietext()
}

fält.upprepning?.addEventListener('change', växlaUpprepningFält)
for (const nod of [intervall, antal, månadsregel, fält.upprepningSlut]) nod.addEventListener('input', visaSerietext)
const besked = skapaBesked(document.querySelector('#besked'))

// Standardaccent för händelser utan egen färg; uppgifter har sin egen varma ton.
const HÄNDELSEFÄRG = '#1a73e8'
const FÄRGNAMN = {
  '': 'Kalenderns färg',
  '#1a73e8': 'Blå',
  '#d93025': 'Röd',
  '#188038': 'Grön',
  '#f9ab00': 'Gul',
  '#9334e6': 'Lila',
  '#007b83': 'Turkos',
  '#b06000': 'Brun',
  '#616161': 'Grå',
}
const FÄRGVAL = ['', '#d93025', '#188038', '#f9ab00', '#9334e6', '#007b83', '#616161']
const KALENDERFÄRGER = ['#1a73e8', '#188038', '#d93025', '#9334e6', '#007b83', '#b06000', '#616161']
const MÖNSTERNAMN = { hel: 'hel kant', streckad: 'streckad kant', prickad: 'prickad kant', dubbel: 'dubbel kant' }
const STANDARDKALENDER = 'arbetsytan'
const TIMMAR = 48

let kalendrar = [{ id: STANDARDKALENDER, namn: 'Arbetsytan', farg: HÄNDELSEFÄRG, monster: 'hel' }]
// Vilka kalendrar som visas är ett personligt val och sparas i webbläsaren.
let dolda = new Set()
let visaUppgifter = true

let vy = matchMedia('(max-width: 640px)').matches ? 'agenda' : 'manad'
vyval.value = vy
let ankare = idag()
let handelser = []
let uppgifter = []
let jag = null
let personVäljare = null
let laddSerie = 0
let förekomst = null
let dialogSerie = 0
let sökTerm = ''

function el(tagg, klass = '', text = '') {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text) nod.textContent = text
  return nod
}

// Namnet på en röd dag, eller null. Aftnar har namn men är inte röda.
function helgdagsnamn(datum) {
  const dag = ärDatum(datum) ? helgdag(datum) : null
  return dag?.röd ? dag.namn : null
}

function kalenderFör(post) {
  return kalendrar.find((k) => k.id === post?.kalender) ?? kalendrar[0]
}

function färgFör(post) {
  return post?.farg || kalenderFör(post)?.farg || HÄNDELSEFÄRG
}

// Färgen räcker inte för att skilja kalendrar åt (gråskala, färgblindhet):
// varje kalender har också ett kantmönster, och namnet står i hjälptexten.
function märkKalender(nod, post) {
  const kalender = kalenderFör(post)
  nod.style.setProperty('--chip-farg', färgFör(post))
  nod.dataset.monster = kalender?.monster ?? 'hel'
  if (kalendrar.length > 1) nod.title = `${post.titel} · ${kalender.namn}`
}

function dolnyckel() {
  return `ting-kalender-dolda-${jag?.id ?? 'alla'}`
}

function läsDolda() {
  try {
    const sparat = JSON.parse(localStorage.getItem(dolnyckel()) ?? '{}')
    dolda = new Set(Array.isArray(sparat.kalendrar) ? sparat.kalendrar : [])
    visaUppgifter = sparat.uppgifter !== false
  } catch {
    dolda = new Set()
  }
}

function sparaDolda() {
  try {
    localStorage.setItem(dolnyckel(), JSON.stringify({ kalendrar: [...dolda], uppgifter: visaUppgifter }))
  } catch {
    // Spärrad lagring: valet gäller då bara den öppna sidan.
  }
}

function synlig(post) {
  return !dolda.has(kalenderFör(post).id)
}

// Färgknapparna har namn, och den valda har en bock: valet ska gå att se
// och höra även när färgerna inte går att skilja åt.
function byggFärgval(lista, färger, välj) {
  lista.replaceChildren()
  for (const färg of färger) {
    const knapp = el('button', 'handelse-farg')
    knapp.type = 'button'
    knapp.dataset.farg = färg
    knapp.style.setProperty('--prov', färg || 'transparent')
    knapp.setAttribute('aria-label', FÄRGNAMN[färg] ?? färg)
    knapp.title = FÄRGNAMN[färg] ?? färg
    knapp.setAttribute('aria-pressed', 'false')
    knapp.addEventListener('click', () => välj(färg))
    lista.append(knapp)
  }
}

function markeraFärg(lista, värde) {
  for (const barn of lista.children) {
    barn.setAttribute('aria-pressed', String(barn.dataset.farg === (värde || '')))
  }
}

function byggFärgsvatcher() {
  byggFärgval(fargLista, FÄRGVAL, väljFärg)
}

function väljFärg(värde) {
  fält.farg.value = värde || ''
  markeraFärg(fargLista, värde)
}

function ankareDatum() {
  return frånDatumsträng(ankare) ?? frånDatumsträng(idag())
}

function sammaMånad(datum) {
  const d = frånDatumsträng(datum)
  const a = ankareDatum()
  return Boolean(d && a && d.getFullYear() === a.getFullYear() && d.getMonth() === a.getMonth())
}

function visaPeriod() {
  const datum = ankareDatum()
  if (vy === 'vecka') {
    const dagar = vecka(ankare)
    period.textContent = `${formateraDatum(dagar[0], { kort: true })} – ${formateraDatum(dagar[6], { kort: true })} · v. ${veckonummer(ankare)}`
  } else if (vy === 'dag') {
    period.textContent = `${formateraDatum(ankare, { veckodag: true })} · v. ${veckonummer(ankare)}`
  } else {
    period.textContent = månadsnamn(datum.getFullYear(), datum.getMonth() + 1)
  }
}

function matcharSök(post) {
  if (!sökTerm) return true
  const träff = text => text?.normalize().toLowerCase().includes(sökTerm)
  return träff(post.titel) || träff(post.beskrivning) || träff(post.plats) ||
    post.deltagare?.some(person => träff(person.namn) || träff(person.epost))
}

// Händelser som fortsätter från en tidigare dag börjar i praktiken vid
// midnatt och står därför före dagens egna tider.
function startDenDagen(post, datum) {
  return post.startDatum < datum ? '00:00' : String(post.startTid ?? '')
}

function händelserFörDag(datum) {
  return handelser
    .filter((post) => post.startDatum <= datum && post.slutDatum >= datum &&
      (post.helaDagen || post.slutDatum !== datum || post.slutTid !== '00:00' || post.startDatum === datum) &&
      synlig(post))
    .sort((a, b) => {
      if (a.helaDagen !== b.helaDagen) return a.helaDagen ? -1 : 1
      return startDenDagen(a, datum).localeCompare(startDenDagen(b, datum)) || a.titel.localeCompare(b.titel, 'sv')
    })
}

function uppgifterFörDag(datum) {
  if (!visaUppgifter) return []
  return uppgifter
    .filter((post) => !post.klar && post.forfaller === datum)
    .sort((a, b) => (a.prioritet === 'hog' ? 1 : 0) - (b.prioritet === 'hog' ? 1 : 0))
}

function chip(post, dag = null) {
  if (post.typ === 'uppgift') {
    const länk = el('a', 'kalender-chip uppgift-chip')
    länk.href = `/uppgifter?uppgift=${encodeURIComponent(post.id)}`
    länk.title = post.titel
    länk.append(el('span', 'chip-kryss', '☐'), el('span', 'chip-text', post.titel))
    länk.addEventListener('click', (händelse) => händelse.stopPropagation())
    return länk
  }
  const knapp = el('button', 'kalender-chip')
  knapp.type = 'button'
  knapp.title = post.titel
  märkKalender(knapp, post)
  // Dagen efter starten visas ingen starttid: mötet pågår redan.
  const fortsätter = Boolean(dag && post.startDatum < dag)
  const tid = post.helaDagen || fortsätter ? '' : formateraTid(post.startTid)
  if (tid) knapp.append(el('span', 'chip-tid', tid))
  if (fortsätter && !post.helaDagen) {
    knapp.classList.add('fortsatter')
    knapp.setAttribute('aria-label', `${post.titel}, fortsätter från ${formateraDatum(post.startDatum, { kort: true })}`)
  }
  knapp.append(el('span', 'chip-text', post.titel))
  knapp.addEventListener('click', (händelse) => {
    händelse.stopPropagation()
    öppnaBefintlig(post)
  })
  return knapp
}

let aktivDagpopover = null
let popoverKnapp = null

function stängDagpopover({ återförFokus = false } = {}) {
  if (!aktivDagpopover) return
  aktivDagpopover.remove()
  aktivDagpopover = null
  document.removeEventListener('click', stängDagpopoverVidUtanförklick)
  if (återförFokus && popoverKnapp?.isConnected) popoverKnapp.focus()
  popoverKnapp = null
}

function stängDagpopoverVidUtanförklick(händelse) {
  if (aktivDagpopover && !aktivDagpopover.contains(händelse.target)) stängDagpopover()
}

function öppnaDagpopover(ankarEl, dag, alla) {
  stängDagpopover()
  const popover = el('div', 'dag-popover')
  popover.setAttribute('role', 'dialog')
  popover.setAttribute('aria-label', formateraDatum(dag, { veckodag: true }))
  const topp = el('div', 'dag-popover-rubrik', formateraDatum(dag, { veckodag: true }))
  const stäng = el('button', 'dag-popover-stang', '×')
  stäng.type = 'button'
  stäng.setAttribute('aria-label', 'Stäng listan')
  stäng.addEventListener('click', () => stängDagpopover({ återförFokus: true }))
  topp.append(stäng)
  popover.append(topp)
  const lista = el('div', 'dag-popover-lista')
  for (const post of alla) lista.append(chip(post, dag))
  popover.append(lista)
  popover.addEventListener('keydown', (händelse) => {
    if (händelse.key !== 'Escape') return
    händelse.preventDefault()
    händelse.stopPropagation()
    stängDagpopover({ återförFokus: true })
  })
  document.body.append(popover)
  const rect = ankarEl.getBoundingClientRect()
  const bredd = popover.offsetWidth
  const höjd = popover.offsetHeight
  popover.style.left = `${Math.max(4, Math.min(rect.left, window.innerWidth - bredd - 4))}px`
  popover.style.top = `${Math.max(4, Math.min(rect.bottom + 4, window.innerHeight - höjd - 4))}px`
  aktivDagpopover = popover
  popoverKnapp = ankarEl
  lista.querySelector('button, a')?.focus()
  requestAnimationFrame(() => document.addEventListener('click', stängDagpopoverVidUtanförklick))
}

function ritaMånad() {
  stängDagpopover()
  const datum = ankareDatum()
  const år = datum.getFullYear()
  const månad = datum.getMonth() + 1
  const dagar = månadsrutnät(år, månad)
  const ram = el('div', 'manad')

  const rubriker = el('div', 'manad-rubriker')
  for (const namn of ['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön']) {
    rubriker.append(el('div', 'manad-rubrik', namn))
  }
  ram.append(rubriker)

  const rutnät = el('div', 'manad-rutnat')
  for (const dag of dagar) {
    const cell = el('div', 'dag-cell')
    cell.dataset.datum = dag
    cell.tabIndex = 0
    cell.setAttribute('role', 'button')
    cell.setAttribute('aria-label', formateraDatum(dag, { veckodag: true }))
    if (!sammaMånad(dag)) cell.classList.add('annan-manad')
    if (dag === idag()) cell.classList.add('idag')
    const högtid = helgdag(dag)
    if (högtid?.röd) cell.classList.add('helgdag')
    if (högtid) {
      cell.title = högtid.namn
      cell.setAttribute('aria-label', `${formateraDatum(dag, { veckodag: true })}, ${högtid.namn}`)
    }
    const nummer = el('span', 'dag-nummer', String(frånDatumsträng(dag).getDate()))
    cell.append(nummer)
    if (veckodag(dag) === 1) {
      const vecka = el('span', 'veckonummer', 'v' + veckonummer(dag))
      cell.append(vecka)
    }
    if (högtid) cell.append(el('span', `helgdagsnamn${högtid.röd ? '' : ' afton'}`, högtid.namn))

    const innehåll = el('div', 'dag-innehall')
    const alla = [...händelserFörDag(dag), ...uppgifterFörDag(dag)]
    const visade = alla.slice(0, 3)
    for (const post of visade) innehåll.append(chip(post, dag))
    if (alla.length > 3) {
      const fler = el('button', 'dag-fler', `+${alla.length - 3} fler`)
      fler.type = 'button'
      fler.addEventListener('click', (händelse) => {
        händelse.stopPropagation()
        öppnaDagpopover(fler, dag, alla)
      })
      innehåll.append(fler)
    }
    cell.append(innehåll)
    cell.addEventListener('click', () => öppnaNy(dag))
    cell.addEventListener('keydown', (händelse) => {
      if (händelse.target !== cell) return
      if (händelse.key === 'Enter' || händelse.key === ' ') {
        händelse.preventDefault()
        öppnaNy(dag)
        return
      }
      const steg = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[händelse.key]
      if (steg === undefined) return
      händelse.preventDefault()
      const måldatum = läggTillDagar(dag, steg)
      const målcell = rutnät.querySelector(`[data-datum="${måldatum}"]`)
      if (målcell) {
        målcell.focus()
      } else {
        ankare = måldatum
        ladda()
      }
    })
    rutnät.append(cell)
  }
  ram.append(rutnät)
  yta.replaceChildren(ram)
}

function varaktighetMinuter(post, dag) {
  const start = post.startDatum === dag && post.startTid
    ? minuterFrånMidnatt(post.startTid)
    : 0
  const slut = post.slutDatum === dag && post.slutTid
    ? minuterFrånMidnatt(post.slutTid)
    : 24 * 60
  return Math.max(15, (slut ?? 24 * 60) - (start ?? 0))
}

async function ändraTid(post, ändring, meddelande) {
  const stig = `/api/kalender/${post.id}`
  const ursprung = {
    startDatum: post.serieStart ?? post.startDatum,
    slutDatum: post.serieSlut ?? post.slutDatum,
    startTid: post.startTid,
    slutTid: post.slutTid,
  }
  try {
    const { svar, data } = await api(stig, jsonKropp({ ...ändring, version: post.version }))
    if (!svar.ok) return besked.visa(felmeddelande(svar, data))
    besked.visa(meddelande, {
      text: 'Ångra',
      kör: async () => {
        const resultat = await api(stig, jsonKropp({ ...ursprung, version: data.handelse.version }))
        besked.visa(resultat.svar.ok ? 'Tiden återställd' : felmeddelande(resultat.svar, resultat.data))
        await laddaEfterÄndring()
      },
    })
    await laddaEfterÄndring()
  } catch {
    besked.visa('Kunde inte ändra tiden. Kontrollera anslutningen.')
  }
}

function flyttaHändelse(post, nyttDatum, nyStartMin) {
  const startMin = minuterFrånMidnatt(post.startTid)
  const slutMin = minuterFrånMidnatt(post.slutTid)
  const varaktighet = skillnadDagar(post.startDatum, post.slutDatum) * 1440 + slutMin - startMin
  const slut = nyStartMin + varaktighet
  const startDatum = läggTillDagar(post.serieStart ?? post.startDatum, skillnadDagar(post.startDatum, nyttDatum))
  ändraTid(post, {
    startDatum,
    startTid: tidFrånMinuter(nyStartMin),
    slutDatum: läggTillDagar(startDatum, Math.floor(slut / 1440)),
    slutTid: tidFrånMinuter(slut),
  }, post.upprepning ? 'Serien flyttad' : 'Händelsen flyttad')
}

// Pekarfångst håller dragningen på blocket även när musen eller fingret
// lämnar det. Gester som börjar i tomma ytor rullar fortfarande vyn.
function kopplaDrag(block, post, kolumn) {
  const handtag = el('span', 'vecka-handelse-resize')
  handtag.setAttribute('aria-hidden', 'true')
  if (post.startDatum === post.slutDatum) block.append(handtag)
  const höjd = block.style.height
  const start = minuterFrånMidnatt(post.startTid)
  let grepp = null
  let dragen = false

  block.addEventListener('click', ev => {
    ev.stopPropagation()
    if (!dragen || !ev.detail) öppnaBefintlig(post)
  })
  block.addEventListener('pointerdown', ev => {
    if (!ev.isPrimary || ev.button !== 0) return
    dragen = false
    grepp = { x: ev.clientX, y: ev.clientY, ändraLängd: ev.target === handtag }
    block.setPointerCapture(ev.pointerId)
  })
  function slutminut(ev) {
    const minut = (ev.clientY - kolumn.getBoundingClientRect().top) * 60 / TIMMAR
    return Math.min(1440, Math.max(start + 15, Math.round(minut / 15) * 15))
  }
  block.addEventListener('pointermove', ev => {
    if (!grepp || !ev.isPrimary) return
    const x = ev.clientX - grepp.x
    const y = ev.clientY - grepp.y
    if (!dragen && Math.hypot(x, y) < 6) return
    dragen = true
    if (grepp.ändraLängd) block.style.height = `${(slutminut(ev) - start) * TIMMAR / 60}px`
    else block.style.transform = `translate(${x}px, ${y}px)`
  })
  block.addEventListener('lostpointercapture', ev => {
    if (!ev.isPrimary) return
    grepp = null
    block.style.transform = ''
    block.style.height = höjd
  })
  block.addEventListener('pointerup', ev => {
    if (!grepp || !dragen || !ev.isPrimary) return
    if (grepp.ändraLängd) {
      const slut = slutminut(ev)
      ändraTid(post, {
        slutDatum: läggTillDagar(post.serieSlut ?? post.slutDatum, slut === 1440 ? 1 : 0),
        slutTid: tidFrånMinuter(slut),
      }, 'Varaktigheten ändrad')
      return
    }
    block.style.transform = ''
    const mål = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.vecka-kolumn')
    if (!mål) return
    const delta = Math.round((ev.clientY - grepp.y) * 60 / TIMMAR / 15) * 15
    const dygn = skillnadDagar(kolumn.dataset.datum, mål.dataset.datum)
    flyttaHändelse(post, läggTillDagar(post.startDatum, dygn), Math.max(0, Math.min(1425, start + delta)))
  })
}

function ritaVecka() {
  const dagar = vy === 'dag' ? [ankare] : vecka(ankare)
  const ram = el('div', vy === 'dag' ? 'vecka endag' : 'vecka')
  ram.style.setProperty('--dagar', String(dagar.length))

  const rubrikrad = el('div', 'vecka-rubriker')
  rubrikrad.append(el('div', 'vecka-horn'))
  for (const dag of dagar) {
    const knapp = el('button', 'vecka-dagrubrik')
    knapp.type = 'button'
    const högtid = helgdag(dag)
    if (högtid?.röd) knapp.classList.add('helgdag')
    if (högtid) knapp.title = högtid.namn
    knapp.append(
      el('span', 'vecka-dagnamn', veckodagsnamn(dag, { kort: true })),
      el('span', `vecka-dagnummer ${dag === idag() ? 'idag' : ''}`.trim(),
        String(frånDatumsträng(dag).getDate())),
    )
    if (högtid) knapp.append(el('span', `helgdagsnamn${högtid.röd ? '' : ' afton'}`, högtid.namn))
    knapp.setAttribute('aria-label', `Visa ${formateraDatum(dag, { veckodag: true })}${högtid ? `, ${högtid.namn}` : ''}`)
    // Dagens rubrik öppnar dagen för sig; i dagvyn leder den tillbaka till veckan.
    knapp.addEventListener('click', () => {
      ankare = dag
      bytVy(vy === 'dag' ? 'vecka' : 'dag')
    })
    rubrikrad.append(knapp)
  }
  ram.append(rubrikrad)

  const heldagsrad = el('div', 'vecka-heldag')
  heldagsrad.append(el('div', 'vecka-horn'))
  for (const dag of dagar) {
    const cell = el('div', 'vecka-heldagscell')
    for (const post of händelserFörDag(dag).filter((post) => post.helaDagen)) {
      cell.append(chip(post, dag))
    }
    for (const post of uppgifterFörDag(dag)) cell.append(chip(post, dag))
    heldagsrad.append(cell)
  }
  ram.append(heldagsrad)

  const skroll = el('div', 'vecka-skroll')
  const rutnät = el('div', 'vecka-rutnat')
  const tider = el('div', 'vecka-tider')
  for (let timme = 0; timme < 24; timme += 1) {
    tider.append(el('div', 'vecka-tid', `${String(timme).padStart(2, '0')}:00`))
  }
  rutnät.append(tider)

  for (const dag of dagar) {
    const kolumn = el('div', 'vecka-kolumn')
    kolumn.dataset.datum = dag
    kolumn.addEventListener('click', (händelse) => {
      const rect = kolumn.getBoundingClientRect()
      const minuter = Math.max(0, Math.min(23 * 60 + 30,
        Math.round(((händelse.clientY - rect.top) / TIMMAR) * 2) * 30))
      öppnaNy(dag, tidFrånMinuter(minuter))
    })
    const tidsatta = händelserFörDag(dag).filter((post) => !post.helaDagen)
    const mått = tidsatta.map((post) => {
      const start = post.startDatum === dag ? minuterFrånMidnatt(post.startTid) ?? 0 : 0
      // Ett kort möte ritas minst 22 px högt; räkna krockar efter det som syns.
      return { start, slut: start + Math.max(varaktighetMinuter(post, dag), 22 * 60 / TIMMAR) }
    })
    const platser = placeraBlock(mått)
    for (const [index, post] of tidsatta.entries()) {
      const block = el('button', 'vecka-handelse')
      block.type = 'button'
      märkKalender(block, post)
      const { start } = mått[index]
      const längd = varaktighetMinuter(post, dag)
      const { kolumn: plats, kolumner } = platser[index]
      block.style.top = `${(start / 60) * TIMMAR}px`
      block.style.height = `${Math.max(22, (längd / 60) * TIMMAR)}px`
      if (kolumner > 1) {
        block.style.left = `calc(2px + (100% - 6px) * ${plats} / ${kolumner})`
        block.style.width = `calc((100% - 6px) / ${kolumner} - 1px)`
        block.style.right = 'auto'
        block.classList.add('delad')
      }
      if (längd < 45) block.classList.add('kort')
      block.append(
        el('span', 'vecka-handelse-tid', post.startDatum < dag ? '' : post.startTid ?? ''),
        el('span', 'vecka-handelse-titel', post.titel),
      )
      block.setAttribute('aria-label', `${post.titel}, ${post.startTid}–${post.slutTid}`)
      kopplaDrag(block, post, kolumn)
      kolumn.append(block)
    }
    rutnät.append(kolumn)
  }
  skroll.append(rutnät)
  ram.append(skroll)
  yta.replaceChildren(ram)
  requestAnimationFrame(() => {
    skroll.scrollTop = 8 * TIMMAR
  })
}

function tidstext(post, dag) {
  if (post.helaDagen) return 'Heldag'
  if (post.startDatum === post.slutDatum) return `${post.startTid}–${post.slutTid}`
  if (dag === post.startDatum) return `${post.startTid}–`
  if (dag === post.slutDatum) return `–${post.slutTid}`
  return 'Hela dagen'
}

function agendarad(post, dag) {
  const rad = el('button', 'agenda-rad')
  rad.type = 'button'
  märkKalender(rad, post)
  rad.removeAttribute('title')
  rad.append(
    el('span', 'agenda-tid', tidstext(post, dag)),
    el('span', 'agenda-titel', post.titel),
    el('span', 'agenda-meta', [
      post.plats,
      post.deltagare?.length ? `${post.deltagare.length} deltagare` : '',
      post.upprepning ? 'Återkommer' : '',
      kalendrar.length > 1 ? kalenderFör(post).namn : '',
    ].filter(Boolean).join(' · ')),
  )
  rad.addEventListener('click', () => öppnaBefintlig(post))
  return rad
}

function ritaAgenda() {
  const datum = ankareDatum()
  const år = datum.getFullYear()
  const månad = datum.getMonth() + 1
  const dagar = månadsrutnät(år, månad).filter(sammaMånad)
  const ram = el('div', 'agenda')
  let antal = 0

  for (const dag of dagar) {
    const poster = [...händelserFörDag(dag), ...uppgifterFörDag(dag)]
    if (!poster.length) continue
    antal += poster.length
    const grupp = el('section', 'agenda-dag')
    grupp.append(el('h2', 'agenda-datum', formateraDatum(dag, { veckodag: true })))
    for (const post of poster) {
      if (post.typ === 'uppgift') {
        const rad = el('a', 'agenda-rad agenda-uppgift')
        rad.href = `/uppgifter?uppgift=${encodeURIComponent(post.id)}`
        rad.append(
          el('span', 'agenda-tid', 'Uppgift'),
          el('span', 'agenda-titel', `☐ ${post.titel}`),
          el('span', 'agenda-meta', post.ansvarig?.namn ?? ''),
        )
        grupp.append(rad)
        continue
      }
      grupp.append(agendarad(post, dag))
    }
    ram.append(grupp)
  }

  if (!antal) {
    visaTomt(ram, 'Ingen agenda', 'Välj Skapa för att lägga in en händelse den här månaden.')
  }
  yta.replaceChildren(ram)
}

function ritaMånadsval() {
  const datum = ankareDatum()
  const år = datum.getFullYear()
  const månad = datum.getMonth() + 1
  const ram = el('div', 'minikalender-inre')
  const topp = el('div', 'minikalender-topp')
  const rubrikText = el('span', 'minikalender-rubrik', månadsnamn(år, månad))
  const vänster = el('button', 'minikalender-pil', '‹')
  vänster.type = 'button'
  vänster.setAttribute('aria-label', 'Föregående månad i minikalendern')
  vänster.addEventListener('click', () => {
    ankare = läggTillDagar(`${år}-${String(månad).padStart(2, '0')}-01`, -1)
    ladda()
  })
  const höger = el('button', 'minikalender-pil', '›')
  höger.type = 'button'
  höger.setAttribute('aria-label', 'Nästa månad i minikalendern')
  höger.addEventListener('click', () => {
    ankare = läggTillDagar(`${år}-${String(månad).padStart(2, '0')}-28`, 7)
    ladda()
  })
  topp.append(rubrikText, vänster, höger)
  ram.append(topp)

  const veckorubriker = el('div', 'minikalender-rubriker')
  for (const namn of ['M', 'T', 'O', 'T', 'F', 'L', 'S']) {
    veckorubriker.append(el('span', '', namn))
  }
  ram.append(veckorubriker)

  const rutnät = el('div', 'minikalender-rutnat')
  for (const dag of månadsrutnät(år, månad)) {
    const knapp = el('button', 'minikalender-dag', String(frånDatumsträng(dag).getDate()))
    knapp.type = 'button'
    if (!sammaMånad(dag)) knapp.classList.add('annan-manad')
    if (dag === idag()) knapp.classList.add('idag')
    if (dag === ankare) knapp.classList.add('vald')
    if (händelserFörDag(dag).length) knapp.classList.add('har-handelse')
    knapp.addEventListener('click', () => {
      ankare = dag
      ladda()
    })
    rutnät.append(knapp)
  }
  ram.append(rutnät)
  minikalender.replaceChildren(ram)
}

function rita() {
  stängDagpopover()
  visaPeriod()
  ritaMånadsval()
  ritaKalenderlistor()
  if (sökTerm) ritaSökresultat()
  else if (vy === 'vecka' || vy === 'dag') ritaVecka()
  else if (vy === 'agenda') ritaAgenda()
  else ritaMånad()
}

function bytVy(ny) {
  vy = ny
  vyval.value = ny
  ladda()
}

function periodIntervall() {
  const datum = ankareDatum()
  const dagar = månadsrutnät(datum.getFullYear(), datum.getMonth() + 1)
  // Minikalendern visar alltid hela månaden, så den läses in även i
  // vecko- och dagvyn (som kan sticka ut en vecka åt något håll).
  if (vy === 'vecka' || vy === 'dag') {
    const veckan = vecka(ankare)
    return { fran: veckan[0] < dagar[0] ? veckan[0] : dagar[0], till: veckan[6] > dagar[41] ? veckan[6] : dagar[41] }
  }
  return { fran: dagar[0], till: dagar[41] }
}

// --- Sökning -----------------------------------------------------------
// Sökningen gäller hela kalendern, ett år bakåt och två år framåt, inte
// bara den period som råkar vara framme.

let sökposter = null
let sökSerie = 0

async function sök() {
  const minSerie = ++sökSerie
  if (!sökTerm) {
    sökposter = null
    rita()
    return
  }
  if (!sökposter) {
    visaLaddning(yta, 'Söker i kalendern…')
    try {
      const { svar, data } = await api(`/api/kalender?fran=${läggTillDagar(idag(), -365)}&till=${läggTillDagar(idag(), 730)}`)
      if (minSerie !== sökSerie) return
      if (!svar.ok) throw new Error()
      sökposter = data.handelser ?? []
    } catch {
      if (minSerie === sökSerie) visaFel(yta, 'Kunde inte söka i kalendern.', { försök: sök })
      return
    }
  }
  rita()
}

function ritaSökresultat() {
  const ram = el('div', 'agenda sokresultat')
  const träffar = (sökposter ?? []).filter((post) => matcharSök(post) && synlig(post))
  // En serie visas en gång, med sitt närmast kommande tillfälle.
  const perSerie = new Map()
  for (const post of träffar) {
    const tidigare = perSerie.get(post.id)
    if (!tidigare) perSerie.set(post.id, { post, antal: 1 })
    else {
      tidigare.antal += 1
      if (tidigare.post.startDatum < idag() && post.startDatum >= tidigare.post.startDatum) tidigare.post = post
    }
  }
  const rader = [...perSerie.values()].sort((a, b) => a.post.startDatum.localeCompare(b.post.startDatum))
  const rubrik = el('h2', 'agenda-datum', rader.length
    ? `${rader.length} ${rader.length === 1 ? 'träff' : 'träffar'} på ”${sökFält.value.trim()}”`
    : '')
  rubrik.id = 'sok-rubrik'
  if (rader.length) ram.append(rubrik)
  for (const { post, antal: tillfällen } of rader.slice(0, 200)) {
    const rad = agendarad(post, post.startDatum)
    rad.querySelector('.agenda-tid').textContent =
      `${formateraDatum(post.startDatum, { kort: true })} ${frånDatumsträng(post.startDatum).getFullYear()}` +
      (post.helaDagen ? '' : ` ${post.startTid}`)
    if (tillfällen > 1) rad.querySelector('.agenda-meta').textContent += ` · ${tillfällen} tillfällen`
    ram.append(rad)
  }
  if (!rader.length) {
    visaTomt(ram, 'Inga träffar', 'Sökningen gäller titel, plats, beskrivning och deltagare ett år bakåt och två år framåt.')
  }
  yta.replaceChildren(ram)
}

// En lokal ändring kan både skapa och avboka ett möte inom nästa minut.
function laddaEfterÄndring() {
  påminnelserLästa = 0
  return ladda()
}

async function ladda() {
  const minSerie = ++laddSerie
  visaLaddning(yta, 'Läser kalendern…')
  try {
    const { fran, till } = periodIntervall()
    const [kalender, uppgiftsSvar, listor] = await Promise.all([
      api(`/api/kalender?fran=${fran}&till=${till}`),
      api(`/api/uppgifter?status=oppna&fran=${fran}&till=${till}`),
      api('/api/kalender/kalendrar'),
    ])
    if (minSerie !== laddSerie) return
    if (!kalender.svar.ok) {
      visaFel(yta, felmeddelande(kalender.svar, kalender.data), { försök: ladda })
      return
    }
    handelser = kalender.data.handelser ?? []
    uppgifter = uppgiftsSvar.svar.ok ? uppgiftsSvar.data.uppgifter ?? [] : []
    if (listor.svar.ok && listor.data.kalendrar?.length) kalendrar = listor.data.kalendrar
    sökposter = null
    if (sökTerm) await sök()
    else rita()
    läsPåminnelser()
  } catch {
    visaFel(yta, 'Kunde inte läsa kalendern.', { försök: ladda })
  }
}

function stängDialog() {
  if (dialog.open) dialog.close()
}

const hittaTid = document.querySelector('#hitta-tid')
const arbetsstart = document.querySelector('#arbetsstart')
const arbetsslut = document.querySelector('#arbetsslut')
const tider = document.querySelector('#lediga-tider')
let sökning = 0

const upptagnaTider = document.querySelector('#upptagna-tider')

function visaBokningar(bokningar, personer) {
  upptagnaTider.replaceChildren()
  if (!personer.length) return
  upptagnaTider.append(el('strong', '', 'Fri/upptagen i ting'))
  for (const person of personer) {
    const tider = bokningar.filter(h => berör(h, person)).map(h =>
      h.helaDagen ? 'Hela dagen' : tidstext(h, fält.startdatum.value))
    upptagnaTider.append(el('div', '', (person.namn || person.epost) + ' · ' +
      (tider.length ? 'Upptagen ' + tider.join(', ') : 'Inga kända bokningar')))
  }
  upptagnaTider.append(el('small', '', 'Förslagen tar hänsyn till synliga kalendrar och deltagarnas bokningar i ting. Externa kalendrar saknas.'))
}

function berör(h, person) {
  return person.id && h.svar?.[person.id] !== 'nej' &&
    (h.skapadAv === person.id || h.deltagare?.some(d => d.id === person.id))
}

function rensaTider() {
  upptagnaTider.replaceChildren()
  sökning++
  tider.replaceChildren()
}

for (const nod of [fält.startdatum, fält.slutdatum, fält.starttid, fält.sluttid, arbetsstart, arbetsslut]) {
  nod.addEventListener('input', rensaTider)
}

document.querySelector('#sok-tid').addEventListener('click', async () => {
  rensaTider()
  const nummer = sökning
  const dag = fält.startdatum.value
  const från = minuterFrånMidnatt(arbetsstart.value)
  const till = minuterFrånMidnatt(arbetsslut.value)
  const start = minuterFrånMidnatt(fält.starttid.value)
  const slut = minuterFrånMidnatt(fält.sluttid.value)
  if (!ärDatum(dag) || dag !== fält.slutdatum.value || start === null || slut === null || slut <= start) {
    tider.textContent = 'Ange start och slut samma dag med sluttiden efter starttiden.'
    return
  }
  if (från === null || till === null || till <= från) {
    tider.textContent = 'Kontrollera arbetstiderna.'
    return
  }
  tider.textContent = 'Söker lediga tider…'
  try {
    const { svar, data } = await api(`/api/kalender?fran=${dag}&till=${dag}`)
    if (nummer !== sökning) return
    if (!svar.ok) throw new Error()
    // Formuläret redigerar seriens första händelse. Senare tillfällen
    // är egna bokningar, även när de har samma id.
    const personer = personVäljare.värdet()
    const bokningar = data.handelser.filter(h => h.id !== fält.id.value || h.virtuellInstans)
    visaBokningar(bokningar, personer)
    const upptaget = bokningar.filter(h => synlig(h) || personer.some(p => berör(h, p))).map(h => [
      h.helaDagen || h.startDatum < dag ? 0 : minuterFrånMidnatt(h.startTid),
      h.helaDagen || h.slutDatum > dag ? 1440 : minuterFrånMidnatt(h.slutTid),
    ])
    const längd = slut - start
    tider.replaceChildren()
    for (let tid = från; tid + längd <= till; tid += 30) {
      if (upptaget.some(([a, b]) => tid < b && tid + längd > a)) continue
      const knapp = el('button', 'knapp-liten', tidFrånMinuter(tid))
      knapp.type = 'button'
      knapp.addEventListener('click', () => {
        fält.starttid.value = tidFrånMinuter(tid)
        fält.sluttid.value = tidFrånMinuter(tid + längd)
        hittaTid.open = false
        fält.starttid.focus()
        rensaTider()
      })
      tider.append(knapp)
    }
    if (!tider.childElementCount) {
      // Säg varför när en heldagshändelse eller flerdagarshändelse tar hela dagen.
      const helDag = data.handelser.find(h => (h.id !== fält.id.value || h.virtuellInstans) && synlig(h) &&
        (h.helaDagen || (h.startDatum < dag && h.slutDatum > dag)))
      tider.textContent = helDag
        ? `Inga lediga tider: ”${helDag.titel}” upptar hela dagen i kalendern ${kalenderFör(helDag).namn}.`
        : 'Inga lediga tider inom intervallet.'
    }
  } catch {
    if (nummer === sökning) tider.textContent = 'Kunde inte kontrollera kalendern. Försök igen.'
  }
})

// Slutet följer med när starten ändras, så att längden behålls. Utan det
// blir en händelse som flyttas bakåt i tiden flera dagar lång av misstag.
let förraStart = null

function minnsStart() {
  förraStart = { datum: fält.startdatum.value, tid: fält.starttid.value }
}

function följStart() {
  const före = förraStart
  minnsStart()
  if (!före || !ärDatum(före.datum) || !ärDatum(fält.startdatum.value) || !ärDatum(fält.slutdatum.value)) return
  let dagar = skillnadDagar(före.datum, fält.startdatum.value)
  const gammalTid = minuterFrånMidnatt(före.tid)
  const nyTid = minuterFrånMidnatt(fält.starttid.value)
  const slutTid = minuterFrånMidnatt(fält.sluttid.value)
  if (!fält.heldag.checked && gammalTid !== null && nyTid !== null && slutTid !== null && nyTid !== gammalTid) {
    const slut = slutTid + nyTid - gammalTid
    dagar += Math.floor(slut / 1440)
    fält.sluttid.value = tidFrånMinuter(slut)
  }
  if (dagar) fält.slutdatum.value = läggTillDagar(fält.slutdatum.value, dagar)
}

for (const nod of [fält.startdatum, fält.starttid]) nod.addEventListener('change', följStart)
fält.startdatum.addEventListener('change', () => {
  if (!ärDatum(fält.startdatum.value)) return
  sättVeckodagar(valdaVeckodagar().filter((dag) => dag !== veckodag(förraStartdag)))
  förraStartdag = fält.startdatum.value
  const vald = månadsregel.value ? månadsregel.value.split(':').map(Number) : null
  fyllMånadsregel(vald ? { ordning: vald[0], veckodag: vald[1] } : null)
  visaSerietext()
})
let förraStartdag = null

function fyllKalenderval(vald = STANDARDKALENDER) {
  for (const lista of [kalenderVal, document.querySelector('#import-kalender')]) {
    const tidigare = lista === kalenderVal ? vald : lista.value || STANDARDKALENDER
    lista.replaceChildren(...kalendrar.map((k) => new Option(k.namn, k.id)))
    lista.value = kalendrar.some((k) => k.id === tidigare) ? tidigare : STANDARDKALENDER
  }
  kalenderValRad.hidden = kalendrar.length < 2
}

function växlaTider() {
  const heldag = fält.heldag.checked
  hittaTid.hidden = heldag
  rensaTider()
  for (const del of dialog.querySelectorAll('.tidfalt')) del.hidden = heldag
}

function fyllDeltagare(personer = []) {
  personVäljare.sätt(personer.map((person) => ({
    id: person.id,
    typ: person.typ,
    namn: person.namn,
    epost: person.epost,
  })))
}

function öppnaNy(datum, tid = '09:00') {
  förekomst = null
  kopiera.hidden = true
  intervall.value = 1
  fält.id.value = ''
  fält.version.value = ''
  fält.titel.value = ''
  fält.heldag.checked = false
  fält.startdatum.value = datum
  fält.starttid.value = tid
  const slut = (minuterFrånMidnatt(tid) ?? 540) + 60
  fält.slutdatum.value = slut >= 1440 ? läggTillDagar(datum, 1) : datum
  fält.sluttid.value = tidFrånMinuter(slut)
  fält.plats.value = ''
  fält.beskrivning.value = ''
  fält.meet.checked = false
  fält.meetlank.hidden = true
  fält.taBort.hidden = true
  document.querySelector('#motesfiler').hidden = true
  icsLänk.hidden = true
  fält.fel.hidden = true
  rubrik.textContent = 'Ny händelse'
  väljFärg('')
  fält.upprepning.value = ''
  fält.upprepningSlut.value = ''
  antal.value = ''
  förraStartdag = datum
  sättVeckodagar([])
  fyllMånadsregel(null)
  // En ny händelse hamnar i den första kalender som visas.
  fyllKalenderval(kalendrar.find((k) => !dolda.has(k.id))?.id ?? STANDARDKALENDER)
  växlaUpprepningFält()
  fält.paminnelse.value = ''
  svarRad.hidden = true
  fyllDeltagare([])
  växlaTider()
  dialogSerie += 1
  visaDialog()
}

const mötesfiler = document.querySelector('#motesfiler')

function uppdateraSvarKnappar(post) {
  const minSvar = post.svar?.[jag?.id] ?? null
  const ärDeltagare = (post.deltagare ?? []).some((d) => d.id === jag?.id)
  svarRad.hidden = !ärDeltagare
  const länk = document.querySelector('#motesfil')
  const svar = post.deltagare?.map(d => (d.namn || d.epost) + ' · ' + (post.svar?.[d.id] ?? 'Ej svarat')) ?? []
  const inbjudan = post.inbjudan
  const status = document.querySelector('#motesstatus')
  status.replaceChildren(...svar.map(text => el('div', '', text)))
  if (inbjudan) status.prepend(el('div', '', (inbjudan.vidarebefordrad ? 'Möjligen vidarebefordrad från ' : 'Inbjudan från ') + inbjudan.arrangör))
  mötesfiler.hidden = !inbjudan && !svar.length
  länk.hidden = !jag?.epost || post.skapadAv !== jag.id ||
    (inbjudan ? !ärDeltagare || !minSvar : !post.deltagare?.some(d => d.epost))
  länk.href = '/api/kalender/' + post.id + '/ics?metod=' + (inbjudan ? 'REPLY' : 'REQUEST')
  länk.textContent = inbjudan ? 'Hämta svar (.ics)' : 'Hämta sparad inbjudan (.ics)'
  for (const knapp of svarGrupp.querySelectorAll('[data-svar]')) {
    knapp.setAttribute('aria-pressed', String(knapp.dataset.svar === minSvar))
  }
}

svarGrupp?.addEventListener('click', async (händelse) => {
  const knapp = händelse.target.closest('[data-svar]')
  if (!knapp) return
  const id = fält.id.value
  if (!id) return
  const nuvarande = knapp.getAttribute('aria-pressed') === 'true'
  const ursprung = förekomst
  try {
    const { svar, data } = await api(`/api/kalender/${id}/svar`, jsonKropp({
      svar: nuvarande ? null : knapp.dataset.svar,
    }, 'POST'))
    if (!svar.ok) throw new Error(felmeddelande(svar, data))
    const post = data.handelse
    // Behåll de beräknade datumen för varje tillfälle och skydda mot
    // att en annan flik har hunnit ändra mer än bara svaret.
    if (förekomst === ursprung) {
      läsPåminnelser({ tvinga: true })
      uppdateraSvarKnappar(post)
      if (post.version === Number(fält.version.value) + 1) fält.version.value = post.version
    }
    for (const h of handelser) {
      if (h.id === id && h.version + 1 === post.version) {
        h.svar = post.svar
        h.version = post.version
      }
    }
  } catch {
    if (förekomst !== ursprung) return
    fält.fel.textContent = 'Kunde inte spara svaret.'
    fält.fel.hidden = false
  }
})

function öppnaBefintlig(post) {
  förekomst = post
  kopiera.hidden = false
  kopiera.textContent = post.upprepning ? 'Duplicera tillfället' : 'Duplicera'
  intervall.value = post.upprepning?.intervall ?? 1
  fält.id.value = post.id
  fält.version.value = post.version
  fält.titel.value = post.titel
  fält.heldag.checked = post.helaDagen === true
  fält.startdatum.value = post.serieStart ?? post.startDatum
  fält.starttid.value = post.startTid ?? '09:00'
  fält.slutdatum.value = post.serieSlut ?? post.slutDatum
  fält.sluttid.value = post.slutTid ?? '10:00'
  fält.plats.value = post.plats ?? ''
  fält.beskrivning.value = post.beskrivning ?? ''
  fält.meet.checked = Boolean(post.moteRum)
  if (post.moteLank) {
    fält.meetlank.hidden = false
    fält.meetlank.replaceChildren()
    const länk = el('a', '', 'Öppna mötesrummet')
    länk.href = post.moteLank
    fält.meetlank.append(länk)
  } else {
    fält.meetlank.hidden = true
  }
  fält.taBort.hidden = false
  icsLänk.hidden = false
  icsLänk.href = `/api/kalender/${post.id}/ics`
  fält.fel.hidden = true
  rubrik.textContent = 'Redigera händelse'
  väljFärg(post.farg ?? '')
  fält.upprepning.value = post.upprepning?.typ ?? ''
  fält.upprepningSlut.value = post.upprepning?.slutDatum ?? ''
  antal.value = post.upprepning?.antal ?? ''
  förraStartdag = fält.startdatum.value
  sättVeckodagar(post.upprepning?.veckodagar ?? [])
  fyllMånadsregel(post.upprepning?.manadsregel ?? null)
  fyllKalenderval(kalenderFör(post).id)
  växlaUpprepningFält()
  fält.paminnelse.value = post.paminnelseMinuter ? String(post.paminnelseMinuter) : ''
  fyllDeltagare(post.deltagare ?? [])
  uppdateraSvarKnappar(post)
  växlaTider()
  dialogSerie += 1
  visaDialog()
}

kopiera.addEventListener('click', () => {
  if (!förekomst) return
  if (förekomst.virtuellInstans) {
    fält.startdatum.value = förekomst.startDatum
    fält.slutdatum.value = förekomst.slutDatum
  }
  förekomst = null
  hoppaÖver.hidden = undantagInfo.hidden = true
  rensaTider()
  fält.id.value = ''
  fält.version.value = ''
  fält.upprepning.value = ''
  fält.upprepningSlut.value = ''
  intervall.value = 1
  antal.value = ''
  omfattning.value = 'hela'
  omfattningRad.hidden = true
  förraStartdag = fält.startdatum.value
  sättVeckodagar([])
  fyllMånadsregel(null)
  växlaUpprepningFält()
  minnsStart()
  for (const del of [fält.taBort, kopiera, icsLänk, mötesfiler, fält.meetlank, svarRad, fält.fel]) del.hidden = true
  rubrik.textContent = 'Kopia av händelse'
  fält.titel.select()
  dialog.scrollTop = 0
})

fält.heldag.addEventListener('change', växlaTider)

const visaFältfel = fältfel(form, fält.fel)

form.addEventListener('submit', async (händelse) => {
  händelse.preventDefault()
  fält.fel.hidden = true
  const titel = fält.titel.value.trim()
  if (!titel) {
    return visaFältfel(fält.titel, 'Titeln saknas.')
  }
  if (!fält.startdatum.value) {
    return visaFältfel(fält.startdatum, 'Startdatum saknas.')
  }
  const slutdatum = fält.slutdatum.value || fält.startdatum.value
  if (slutdatum < fält.startdatum.value) {
    return visaFältfel(fält.slutdatum, 'Slutdatum ligger före startdatum.')
  }
  if (!fält.heldag.checked && slutdatum === fält.startdatum.value &&
      fält.sluttid.value && fält.starttid.value &&
      fält.sluttid.value <= fält.starttid.value) {
    return visaFältfel(fält.sluttid, 'Sluttiden måste ligga efter starttiden.')
  }

  const id = fält.id.value
  const payload = {
    titel,
    helaDagen: fält.heldag.checked,
    startDatum: fält.startdatum.value,
    startTid: fält.heldag.checked ? null : fält.starttid.value,
    slutDatum: slutdatum,
    slutTid: fält.heldag.checked ? null : fält.sluttid.value,
    plats: fält.plats.value.trim(),
    beskrivning: fält.beskrivning.value.trim(),
    deltagare: personVäljare.värdet().map((person) => person.id).filter(Boolean),
    skapaMeet: fält.meet.checked,
    farg: fält.farg.value || null,
    upprepning: serieFrånFält(),
    paminnelseMinuter: fält.paminnelse.value ? Number(fält.paminnelse.value) : null,
    kalender: kalenderVal.value || STANDARDKALENDER,
  }
  if (id) payload.version = Number(fält.version.value)
  const del = id && förekomst?.upprepning && omfattning.value !== 'hela' ? omfattning.value : null
  if (del) {
    payload.omfattning = del
    payload.tillfalle = förekomst.startDatum
    if (del === 'tillfalle') payload.upprepning = null
  }

  const aktuellDialog = dialogSerie
  spärrad(true)
  try {
    const { svar, data } = await api(
      id ? `/api/kalender/${id}` : '/api/kalender',
      jsonKropp(payload, id ? 'PUT' : 'POST'),
    )
    if (aktuellDialog !== dialogSerie) {
      if (svar.ok) await laddaEfterÄndring()
      else besked.visa(felmeddelande(svar, data))
      return
    }
    if (!svar.ok) {
      fält.fel.textContent = felmeddelande(svar, data)
      fält.fel.hidden = false
      return
    }
    stängDialog()
    besked.visa(del === 'tillfalle' ? 'Tillfället ändrades. Resten av serien är orörd.'
      : del === 'foljande' ? 'Det här och följande tillfällen ändrades'
        : id ? 'Händelsen sparades' : 'Händelsen skapades')
    await laddaEfterÄndring()
  } catch {
    if (aktuellDialog !== dialogSerie) return besked.visa('Kunde inte spara händelsen.')
    fält.fel.textContent = 'Kunde inte spara händelsen.'
    fält.fel.hidden = false
  } finally {
    if (aktuellDialog === dialogSerie) spärrad(false)
  }
})

const hoppaÖver = document.querySelector('#hoppa-over')
const undantagInfo = document.querySelector('#undantag')

function spärrad(värde) {
  for (const knapp of [fält.taBort, fält.spara, kopiera, hoppaÖver]) knapp.disabled = värde
}

async function taBort(ettTillfälle) {
  const post = förekomst
  if (!post || fält.taBort.disabled) return
  const aktuellDialog = dialogSerie
  const version = Number(fält.version.value)
  const undantag = post.undantag ?? []
  const fråga = ettTillfälle
    ? `Avboka bara ${formateraDatum(post.startDatum)}? Osparade ändringar försvinner.`
    : post.upprepning ? 'Ta bort hela serien?' : 'Ta bort händelsen?'
  if (!await bekräfta({ titel: 'Ta bort händelse', text: fråga })) return
  if (aktuellDialog !== dialogSerie) return
  spärrad(true)
  try {
    const { svar, data } = ettTillfälle
      ? await api(`/api/kalender/${post.id}`, jsonKropp({ version, undantag: [...undantag, post.startDatum] }))
      : await api(`/api/kalender/${post.id}?version=${version}`, { method: 'DELETE' })
    if (!svar.ok) throw new Error(felmeddelande(svar, data))
    if (aktuellDialog === dialogSerie) stängDialog()
    if (ettTillfälle) {
      besked.visa('Tillfället avbokat', {
        text: 'Ångra',
        kör: async () => {
          const resultat = await api(`/api/kalender/${post.id}`, jsonKropp({ version: data.handelse.version, undantag }))
          besked.visa(resultat.svar.ok ? 'Tillfället återställt' : felmeddelande(resultat.svar, resultat.data))
          await laddaEfterÄndring()
        },
      })
    } else besked.visa('Händelsen togs bort')
    await laddaEfterÄndring()
  } catch (fel) {
    const text = fel instanceof TypeError ? 'Kunde inte ta bort händelsen. Kontrollera anslutningen.' : fel.message
    if (aktuellDialog !== dialogSerie || !dialog.open) return besked.visa(text)
    fält.fel.textContent = text
    fält.fel.hidden = false
  } finally {
    if (aktuellDialog === dialogSerie) spärrad(false)
  }
}

fält.taBort.addEventListener('click', () => taBort(false))
hoppaÖver.addEventListener('click', () => taBort(true))

for (const knapp of document.querySelectorAll('[data-dialog-stang]')) {
  knapp.addEventListener('click', stängDialog)
}
dialog.addEventListener('click', (händelse) => {
  if (händelse.target === dialog) stängDialog()
})

function förskjut(riktning) {
  const datum = ankareDatum()
  if (vy === 'vecka') {
    ankare = läggTillDagar(ankare, 7 * riktning)
  } else if (vy === 'dag') {
    ankare = läggTillDagar(ankare, riktning)
  } else {
    const ny = new Date(datum.getFullYear(), datum.getMonth() + riktning, 1, 12)
    ankare = tillDatumsträng(ny)
  }
  ladda()
}

idagKnapp.addEventListener('click', () => {
  ankare = idag()
  ladda()
})
foregaende.addEventListener('click', () => förskjut(-1))
nasta.addEventListener('click', () => förskjut(1))
nyHandelse.addEventListener('click', () => öppnaNy(ankare))
vyval.addEventListener('change', () => bytVy(vyval.value))
hoppaDatum?.addEventListener('change', () => {
  if (!ärDatum(hoppaDatum.value)) return
  ankare = hoppaDatum.value
  ladda()
  hoppaDatum.value = ''
})

const genvägar = {
  t: () => {
    ankare = idag()
    ladda()
  },
  m: () => bytVy('manad'),
  w: () => bytVy('vecka'),
  d: () => bytVy('dag'),
  a: () => bytVy('agenda'),
  ArrowLeft: () => förskjut(-1),
  ArrowRight: () => förskjut(1),
  c: () => öppnaNy(ankare),
}
for (const [tangent, kör] of Object.entries(genvägar)) {
  genvägar[tangent] = () => {
    if (!document.querySelector('dialog[open]')) kör()
  }
}
kopplaSnabbkommandon(genvägar)

personVäljare = skapaPersonvaljare({
  element: document.querySelector('#handelse-deltagare'),
  flera: true,
  platshållare: 'Lägg till deltagare',
  påÄndring: rensaTider,
})

byggFärgsvatcher()

// --- Import med förhandsgranskning -------------------------------------
// Filen läses först utan att något sparas. Dialogen visar vad som skulle
// hända med varje händelse; bara de förkryssade importeras.

const importDialog = document.querySelector('#import-dialog')
const importLista = document.querySelector('#import-lista')
const importSammanfattning = document.querySelector('#import-sammanfattning')
const importFel = document.querySelector('#import-fel')
const importBekräfta = document.querySelector('#import-bekrafta')
const importKalender = document.querySelector('#import-kalender')
let importtext = ''

function importtid(post) {
  if (!post.startDatum) return ''
  const start = `${formateraDatum(post.startDatum, { kort: true })} ${post.startDatum.slice(0, 4)}`
  if (post.helaDagen) {
    return post.slutDatum && post.slutDatum !== post.startDatum
      ? `${start} – ${formateraDatum(post.slutDatum, { kort: true })}, heldag`
      : `${start}, heldag`
  }
  return `${start} ${post.startTid}–${post.slutTid ?? ''}`
}

function räknaImportval() {
  const valda = importLista.querySelectorAll('input:checked').length
  importBekräfta.disabled = valda === 0
  importBekräfta.textContent = valda ? `Importera ${valda}` : 'Importera'
}

function visaImport(poster, totalt) {
  importLista.replaceChildren()
  const antalDubbletter = poster.filter((p) => p.dubblett).length
  const hoppade = poster.filter((p) => p.hoppaÖver).length
  const förenklade = poster.filter((p) => p.förenklad && !p.hoppaÖver).length
  const delar = [`Filen innehåller ${totalt} ${totalt === 1 ? 'händelse' : 'händelser'}.`]
  if (antalDubbletter) delar.push(`${antalDubbletter} finns redan i kalendern och är inte förkryssade.`)
  if (förenklade) delar.push(`${förenklade} återkommande har en regel som ting inte kan återge och blir enstaka tillfällen.`)
  if (hoppade) delar.push(`${hoppade} kan inte importeras.`)
  if (totalt > poster.length) delar.push(`Bara de första ${poster.length} visas.`)
  importSammanfattning.textContent = delar.join(' ')
  for (const post of poster) {
    const rad = el('li', 'import-rad')
    const etikett = el('label')
    const kryss = el('input')
    kryss.type = 'checkbox'
    kryss.value = String(post.index)
    kryss.disabled = Boolean(post.hoppaÖver)
    kryss.checked = !post.hoppaÖver && !post.dubblett && post.metod !== 'REPLY'
    kryss.dataset.ny = String(kryss.checked)
    const text = el('span', 'import-text')
    text.append(el('span', 'import-titel', post.titel))
    const serie = post.upprepning ? beskrivSerie(post.upprepning) : ''
    const avbokade = post.undantag?.length ? `${post.undantag.length} avbokade` : ''
    text.append(el('span', 'import-nar', [importtid(post), serie, avbokade, post.plats].filter(Boolean).join(' · ')))
    etikett.append(kryss, text)
    rad.append(etikett)
    const läge = post.hoppaÖver ? ['hoppas', `Hoppas över: ${post.hoppaÖver.toLowerCase()}`]
      : post.metod === 'REPLY' ? ['svar', 'Mötessvar']
      : post.dubblett ? ['dubblett', 'Finns redan']
        : post.metod === 'REQUEST' ? ['ny', 'Inbjudan']
        : post.förenklad ? ['forenklad', 'Blir ett enda tillfälle']
          : ['ny', 'Ny']
    rad.dataset.lage = läge[0]
    rad.append(el('span', 'import-lage', läge[1]))
    importLista.append(rad)
  }
  räknaImportval()
}

importLista.addEventListener('change', räknaImportval)
document.querySelector('#import-alla').addEventListener('click', () => {
  for (const kryss of importLista.querySelectorAll('input')) kryss.checked = kryss.dataset.ny === 'true'
  räknaImportval()
})
document.querySelector('#import-inga').addEventListener('click', () => {
  for (const kryss of importLista.querySelectorAll('input')) kryss.checked = false
  räknaImportval()
})

function skickaKalenderfil(fråga) {
  return api(`/api/kalender/importera?${fråga}`, {
    method: 'POST',
    headers: { 'content-type': 'text/calendar' },
    body: importtext,
  })
}

importeraKnapp?.addEventListener('click', () => importeraFält.click())
importeraFält?.addEventListener('change', async () => {
  const fil = importeraFält.files?.[0]
  importeraFält.value = ''
  if (!fil || importeraKnapp.disabled) return
  if (fil.size > 2 * 1024 * 1024) return besked.visa('Kalenderfilen får vara högst 2 MiB.')
  importeraKnapp.disabled = true
  try {
    importtext = await fil.text()
    const { svar, data } = await skickaKalenderfil('granska=1')
    if (!svar.ok) {
      besked.visa(data?.fel ?? felmeddelande(svar, data))
      return
    }
    if (!data.totalt) {
      besked.visa('Filen innehåller inga händelser som går att läsa.')
      return
    }
    fyllKalenderval(kalenderVal.value || STANDARDKALENDER)
    importFel.hidden = true
    visaImport(data.poster, data.totalt)
    importDialog.showModal()
    importBekräfta.focus()
  } catch {
    besked.visa('Importen kunde inte bekräftas. Kontrollera kalendern innan du försöker igen.')
  } finally {
    importeraKnapp.disabled = false
  }
})

document.querySelector('#import-form').addEventListener('submit', async (händelse) => {
  händelse.preventDefault()
  if (importBekräfta.disabled) return
  const valda = [...importLista.querySelectorAll('input:checked')].map((kryss) => kryss.value)
  importBekräfta.disabled = true
  importFel.hidden = true
  try {
    const { svar, data } = await skickaKalenderfil(
      `valj=${valda.join(',')}&kalender=${encodeURIComponent(importKalender.value)}`)
    if (!svar.ok) throw new Error(data?.fel ?? felmeddelande(svar, data))
    importDialog.close()
    const delar = [`${data.skapade} av ${data.totalt} händelser importerade.`]
    if (valda.length > 200) delar.push('Bara de första 200 händelserna behandlades.')
    if (data.förenklade) delar.push(`${data.förenklade} återkommande händelse(r) importerades som engångstillfällen.`)
    besked.visa(delar.join(' '))
    await laddaEfterÄndring()
  } catch (fel) {
    importFel.textContent = fel instanceof TypeError
      ? 'Importen kunde inte bekräftas. Kontrollera kalendern innan du försöker igen.'
      : fel.message
    importFel.hidden = false
    räknaImportval()
  }
})

// --- Kalendrar ---------------------------------------------------------

const kalendrarDialog = document.querySelector('#kalendrar-dialog')
const kalenderDialog = document.querySelector('#kalender-dialog')
const kalenderNamn = document.querySelector('#kalender-namn')
const kalenderFärger = document.querySelector('#kalender-farger')
const kalenderFel = document.querySelector('#kalender-fel')
const kalenderTaBort = document.querySelector('#kalender-ta-bort')
let redigeradKalender = null
let valdKalenderfärg = KALENDERFÄRGER[0]

function väljKalenderfärg(färg) {
  valdKalenderfärg = färg
  markeraFärg(kalenderFärger, färg)
}
byggFärgval(kalenderFärger, KALENDERFÄRGER, väljKalenderfärg)

function kalenderrad(kalender) {
  const rad = el('div', 'kalenderval')
  const etikett = el('label')
  const kryss = el('input')
  kryss.type = 'checkbox'
  kryss.checked = !dolda.has(kalender.id)
  kryss.dataset.kalender = kalender.id
  kryss.addEventListener('change', () => {
    if (kryss.checked) dolda.delete(kalender.id)
    else dolda.add(kalender.id)
    sparaDolda()
    rita()
  })
  const märke = el('span', 'kalendermarke')
  märke.dataset.monster = kalender.monster ?? 'hel'
  märke.style.setProperty('--chip-farg', kalender.farg ?? HÄNDELSEFÄRG)
  märke.title = `${FÄRGNAMN[kalender.farg] ?? 'Färg'}, ${MÖNSTERNAMN[kalender.monster] ?? 'hel kant'}`
  etikett.append(kryss, märke, el('span', 'kalendernamn', kalender.namn))
  const ändra = el('button', 'kalender-andra', 'Ändra')
  ändra.type = 'button'
  ändra.setAttribute('aria-label', `Ändra kalendern ${kalender.namn}`)
  ändra.addEventListener('click', () => öppnaKalender(kalender))
  rad.append(etikett, ändra)
  return rad
}

function ritaKalenderlistor() {
  for (const lista of document.querySelectorAll('#kalenderlista, #kalenderlista-dialog')) {
    const fokus = lista.contains(document.activeElement) ? document.activeElement.dataset.kalender : null
    lista.replaceChildren(...kalendrar.map(kalenderrad))
    const rad = el('div', 'kalenderval')
    const etikett = el('label')
    const kryss = el('input')
    kryss.type = 'checkbox'
    kryss.checked = visaUppgifter
    kryss.dataset.kalender = 'uppgifter'
    kryss.addEventListener('change', () => {
      visaUppgifter = kryss.checked
      sparaDolda()
      rita()
    })
    etikett.append(kryss, el('span', 'uppgift-prick'), el('span', 'kalendernamn', 'Uppgifter med förfallodatum'))
    rad.append(etikett)
    lista.append(rad)
    if (fokus) lista.querySelector(`[data-kalender="${fokus}"]`)?.focus()
  }
}

function öppnaKalender(kalender = null) {
  redigeradKalender = kalender
  document.querySelector('#kalender-rubrik').textContent = kalender ? 'Ändra kalender' : 'Ny kalender'
  kalenderNamn.value = kalender?.namn ?? ''
  väljKalenderfärg(kalender?.farg ?? KALENDERFÄRGER.find((f) => !kalendrar.some((k) => k.farg === f)) ?? KALENDERFÄRGER[0])
  kalenderTaBort.hidden = !kalender || kalender.id === STANDARDKALENDER
  kalenderFel.hidden = true
  kalenderDialog.showModal()
  kalenderNamn.focus()
}

document.querySelector('#kalender-form').addEventListener('submit', async (händelse) => {
  händelse.preventDefault()
  const spara = document.querySelector('#kalender-spara')
  if (spara.disabled) return
  const namn = kalenderNamn.value.trim()
  if (kalendrar.some((k) => k.id !== redigeradKalender?.id && k.namn.toLowerCase() === namn.toLowerCase())) {
    kalenderFel.textContent = 'Det finns redan en kalender med det namnet'
    kalenderFel.hidden = false
    return
  }
  spara.disabled = true
  kalenderFel.hidden = true
  try {
    const kropp = { namn, farg: valdKalenderfärg }
    const { svar, data } = redigeradKalender
      ? await api(`/api/kalender/kalendrar/${redigeradKalender.id}`, jsonKropp(kropp))
      : await api('/api/kalender/kalendrar', jsonKropp(kropp, 'POST'))
    if (!svar.ok) throw new Error(data?.fel ?? felmeddelande(svar, data))
    kalendrar = data.kalendrar
    kalenderDialog.close()
    besked.visa(redigeradKalender ? 'Kalendern sparades' : `Kalendern ${data.kalender.namn} skapades`)
    rita()
  } catch (fel) {
    kalenderFel.textContent = fel instanceof TypeError ? 'Kunde inte spara kalendern. Kontrollera anslutningen.' : fel.message
    kalenderFel.hidden = false
  } finally {
    spara.disabled = false
  }
})

kalenderTaBort.addEventListener('click', async () => {
  const kalender = redigeradKalender
  if (!kalender) return
  if (!await bekräfta({
    titel: 'Ta bort kalender',
    text: `Ta bort ${kalender.namn}? Händelserna finns kvar och flyttas till ${kalendrar[0].namn}.`,
  })) return
  try {
    const { svar, data } = await api(`/api/kalender/kalendrar/${kalender.id}`, { method: 'DELETE' })
    if (!svar.ok) throw new Error(data?.fel ?? felmeddelande(svar, data))
    dolda.delete(kalender.id)
    sparaDolda()
    kalenderDialog.close()
    besked.visa('Kalendern togs bort')
    await laddaEfterÄndring()
  } catch (fel) {
    kalenderFel.textContent = fel instanceof TypeError ? 'Kunde inte ta bort kalendern. Kontrollera anslutningen.' : fel.message
    kalenderFel.hidden = false
  }
})

document.querySelector('#kalendrar-knapp').addEventListener('click', () => {
  ritaKalenderlistor()
  kalendrarDialog.showModal()
})
for (const knapp of document.querySelectorAll('#ny-kalender, #ny-kalender-dialog')) {
  knapp.addEventListener('click', () => öppnaKalender())
}
for (const knapp of document.querySelectorAll('[data-stang-dialog]')) {
  knapp.addEventListener('click', () => knapp.closest('dialog').close())
}
for (const ruta of [kalendrarDialog, kalenderDialog, importDialog]) {
  ruta.addEventListener('click', (händelse) => {
    if (händelse.target === ruta) ruta.close()
  })
}

// --- Utskrift ----------------------------------------------------------
// Utskriften visar den period som är framme. Veckans rullande yta fälls ut
// till arbetsdagens timmar så att inget hamnar utanför papperet.

document.querySelector('#skriv-ut').addEventListener('click', () => window.print())

// På breda skärmar finns sidopanelen: där ryms Exportera, Importera och
// Skriv ut, så att verktygsraden får plats med sökfältet. På smala skärmar
// är panelen dold och knapparna står kvar i verktygsraden.
const bredSkärm = matchMedia('(min-width: 1081px)')
function placeraFilverktyg() {
  const mål = bredSkärm.matches ? document.querySelector('#kalender-filverktyg') : document.querySelector('.kalender-verktyg')
  for (const nod of document.querySelectorAll('#exportera-ics, #importera-ics-knapp, #skriv-ut')) {
    if (nod.parentElement !== mål) mål.append(nod)
  }
}
bredSkärm.addEventListener('change', placeraFilverktyg)
placeraFilverktyg()
window.addEventListener('beforeprint', () => {
  document.body.dataset.utskrift = `${period.textContent} · utskriven ${formateraDatum(idag())}`
})

// --- Påminnelser -------------------------------------------------------
// Ett besked i appen medan kalendersidan är öppen, en gång per tillfälle,
// och en systemnotis om webbläsaren redan har fått lov att visa sådana.
// Påminnelserna läses för i dag och i morgon oavsett vilken period som är
// framme: ett möte om tio minuter ska märkas även när man bläddrar i juni.

const systemnotis = document.querySelector('#systemnotis')
systemnotis.hidden = !globalThis.Notification || Notification.permission !== 'default'
systemnotis.addEventListener('click', async () => {
  try {
    const tillstånd = await Notification.requestPermission()
    systemnotis.hidden = tillstånd !== 'default'
    besked.visa(tillstånd === 'granted' ? 'Systemnotiser aktiverade medan Kalender är öppen.' : 'Systemnotiser är avstängda.')
  } catch {
    besked.visa('Kunde inte aktivera systemnotiser.')
  }
})

const paminntFör = new Set()
let påminnelseposter = []
let påminnelserLästa = 0
let påminnelseLäsning = 0

async function läsPåminnelser({ tvinga = false } = {}) {
  if (!tvinga && Date.now() - påminnelserLästa < 60_000) return kontrolleraPåminnelser()
  const nummer = ++påminnelseLäsning
  påminnelserLästa = Date.now()
  try {
    const { svar, data } = await api(`/api/kalender?fran=${idag()}&till=${läggTillDagar(idag(), 2)}`)
    if (nummer !== påminnelseLäsning) return
    if (svar.ok) påminnelseposter = data.handelser ?? []
  } catch {
    // Nätet kan vara nere; behåll det som redan är läst.
  }
  kontrolleraPåminnelser()
}

function kontrolleraPåminnelser() {
  const nu = new Date()
  for (const post of påminnelseposter) {
    if (!post.paminnelseMinuter || post.helaDagen || !post.startTid) continue
    if (post.svar?.[jag?.id] === 'nej') continue
    const nyckel = `${post.id}:${post.startDatum}:${post.startTid}`
    if (paminntFör.has(nyckel)) continue
    const start = new Date(`${post.startDatum}T${post.startTid}:00`)
    const minuterKvar = (start.getTime() - nu.getTime()) / 60000
    if (minuterKvar <= post.paminnelseMinuter && minuterKvar >= -1) {
      paminntFör.add(nyckel)
      const när = minuterKvar <= 0 ? 'nu'
        : minuterKvar >= 90 ? `${formateraDatum(post.startDatum, { kort: true })} ${post.startTid}`
          : `om ${Math.ceil(minuterKvar)} min`
      const text = `Påminnelse: "${post.titel}" börjar ${när}.`
      besked.visa(text)
      try {
        if (globalThis.Notification?.permission === 'granted' && document.hidden) {
          const val = { body: text, tag: nyckel }
          if (navigator.serviceWorker?.controller) {
            navigator.serviceWorker.ready.then(reg => reg.showNotification('Kalender', val)).catch(() => {})
          } else new Notification('Kalender', val)
        }
      } catch {
        // Systemnotiser är ett tillägg; beskedet i appen räcker.
      }
    }
  }
}

setInterval(() => läsPåminnelser({ tvinga: Date.now() - påminnelserLästa > 5 * 60_000 }), 30_000)

let sökTimer = null
sökFält?.addEventListener('input', () => {
  sökTerm = sökFält.value.trim().normalize().toLowerCase()
  clearTimeout(sökTimer)
  sökTimer = setTimeout(sök, sökTerm ? 150 : 0)
})
sökFält?.addEventListener('keydown', (händelse) => {
  if (händelse.key !== 'Escape' || !sökFält.value) return
  händelse.preventDefault()
  sökFält.value = ''
  sökTerm = ''
  sök()
})

// Ett utkast får aldrig i sig skapa en händelse eller bjuda in deltagare.
// Behåll den ursprungliga versionen så att en annan fliks ändring ger konflikt.
const utkastfält = { ...fält, intervall, antal, månadsregel, kalender: kalenderVal, omfattning }
function läsUtkast() {
  const värden = {}
  for (const [namn, nod] of Object.entries(utkastfält)) {
    if (nod.matches('input, select, textarea')) värden[namn] = nod.type === 'checkbox' ? nod.checked : nod.value
  }
  return JSON.stringify({ värden, deltagare: personVäljare.värdet(), förekomst, veckodagar: valdaVeckodagar() })
}

// Vid ett tillfälle i en serie väljer man vad ändringen gäller. Formuläret
// visar seriens första dag för "hela serien" och annars tillfällets dag.
function växlaOmfattning() {
  const post = förekomst
  if (!post?.upprepning) return
  const hela = omfattning.value === 'hela'
  const längd = skillnadDagar(post.startDatum, post.slutDatum)
  fält.startdatum.value = hela ? post.serieStart ?? post.startDatum : post.startDatum
  fält.slutdatum.value = hela ? post.serieSlut ?? post.slutDatum : läggTillDagar(post.startDatum, längd)
  fält.starttid.value = post.startTid ?? '09:00'
  fält.sluttid.value = post.slutTid ?? '10:00'
  tillämpaOmfattning()
  förraStartdag = fält.startdatum.value
  sättVeckodagar(post.upprepning.veckodagar ?? [])
  fyllMånadsregel(post.upprepning.manadsregel ?? null)
  // Den nya serien får de tillfällen som återstår av den gamla.
  const redanHållna = omfattning.value === 'foljande' && post.upprepning.antal
    ? Math.max(0, tillfälleNummer(post.serieStart ?? post.startDatum, post.upprepning, post.startDatum))
    : 0
  antal.value = post.upprepning.antal ? post.upprepning.antal - redanHållna : ''
  visaSerietext()
  minnsStart()
  rensaTider()
}

function tillämpaOmfattning() {
  const ettTillfälle = omfattning.value === 'tillfalle'
  for (const nod of [document.querySelector('#upprepning-falt'), intervall.parentElement, veckodagarRad, månadsregelRad, antalRad, upprepningInfo]) {
    nod.classList.toggle('dold-for-tillfalle', ettTillfälle)
  }
  fält.spara.textContent = omfattning.value === 'hela' ? 'Spara' : ettTillfälle ? 'Spara tillfället' : 'Spara följande'
  upprepningInfo.textContent = omfattning.value === 'foljande'
    ? 'Tidigare tillfällen ligger kvar som de är. Ändringen gäller från det här tillfället och framåt.'
    : 'Ändringar och ditt svar gäller hela serien. Avbokade tillfällen följer med om serien flyttas.'
  visaSerietext()
}

omfattning.addEventListener('change', växlaOmfattning)

let ursprung
function visaDialog() {
  stängDagpopover()
  spärrad(false)
  hittaTid.open = false
  omfattning.value = 'hela'
  omfattningRad.hidden = !förekomst?.upprepning
  if (förekomst?.upprepning) {
    const första = !förekomst.virtuellInstans
    omfattning.options[1].textContent = `Bara ${formateraDatum(förekomst.startDatum)}`
    omfattning.options[2].textContent = `${formateraDatum(förekomst.startDatum)} och alla följande`
    // Det första tillfället och alla följande är hela serien.
    omfattning.options[2].disabled = första
  }
  for (const nod of dialog.querySelectorAll('.dold-for-tillfalle')) nod.classList.remove('dold-for-tillfalle')
  fält.spara.textContent = 'Spara'
  minnsStart()
  fält.taBort.textContent = förekomst?.upprepning ? 'Ta bort serien' : 'Ta bort'
  hoppaÖver.hidden = !förekomst?.upprepning
  if (förekomst?.upprepning) hoppaÖver.textContent = `Avboka bara ${formateraDatum(förekomst.startDatum)}`
  undantagInfo.hidden = !förekomst?.undantag?.length
  if (!undantagInfo.hidden) undantagInfo.textContent = 'Avbokade datum: ' + förekomst.undantag.join(', ')
  dialog.showModal()
  ursprung = läsUtkast()
  fält.titel.focus()
}

let lämnadNyckel
window.addEventListener('pageshow', event => {
  if (!event.persisted || !lämnadNyckel) return
  try {
    localStorage.removeItem(lämnadNyckel)
  } catch {
    // Webbläsaren kan ha spärrat lagring sedan sidan lämnades.
  }
})

window.addEventListener('pagehide', () => {
  if (!jag?.id || !dialog.open || fält.spara.disabled) return
  const utkast = läsUtkast()
  if (utkast === ursprung) return
  try {
    lämnadNyckel = 'ting-kalender-utkast-' + jag.id + ':' + crypto.randomUUID()
    localStorage.setItem(lämnadNyckel, utkast)
    sessionStorage.setItem('ting-senaste-utkast', lämnadNyckel)
  } catch {
    // Lagring kan vara spärrad.
  }
})

function återställUtkast() {
  if (!jag?.id || dialog.open) return
  const prefix = 'ting-kalender-utkast-' + jag.id + ':'
  try {
    const senaste = sessionStorage.getItem('ting-senaste-utkast')
    const nyckel = senaste?.startsWith(prefix) && localStorage.getItem(senaste)
      ? senaste : Object.keys(localStorage).find(namn => namn.startsWith(prefix))
    if (!nyckel) return
    const sparat = localStorage.getItem(nyckel)
    if (!sparat) return
    const { värden, deltagare, förekomst: post, veckodagar = [] } = JSON.parse(sparat)
    if (post) öppnaBefintlig(post)
    else öppnaNy(värden.startdatum)
    for (const [namn, nod] of Object.entries(utkastfält)) {
      if (!Object.hasOwn(värden, namn)) continue
      if (nod.type === 'checkbox') nod.checked = värden[namn]
      else nod.value = värden[namn]
    }
    // Månadsvalen byggs efter startdagen och måste finnas innan värdet sätts.
    förraStartdag = fält.startdatum.value
    fyllMånadsregel(null)
    if (värden.månadsregel) månadsregel.value = värden.månadsregel
    sättVeckodagar(veckodagar)
    if (post?.upprepning) tillämpaOmfattning()
    minnsStart()
    väljFärg(värden.farg)
    fyllDeltagare(deltagare)
    växlaTider()
    växlaUpprepningFält()
    ursprung = null
    rubrik.textContent = 'Återställt utkast'
    localStorage.removeItem(nyckel)
  } catch {
    besked.visa('Kunde inte läsa kalenderutkastet.')
  }
}

async function start() {
  try {
    const { svar, data } = await api('/api/autentisering/jag')
    if (svar.ok) jag = data.anvandare
  } catch {
    jag = null
  }
  läsDolda()
  const params = new URLSearchParams(window.location.search)
  const datum = params.get('datum')
  if (ärDatum(datum)) ankare = datum
  const valdVy = params.get('vy')
  if (['manad', 'vecka', 'dag', 'agenda'].includes(valdVy)) {
    vy = valdVy
    vyval.value = valdVy
  }
  await ladda()
  återställUtkast()
  const valtId = params.get('handelse')
  if (valtId && !dialog.open) {
    const vald = handelser.find(post => post.id === valtId)
    if (vald) öppnaBefintlig(vald)
  }
}

start()
initieraAI({ app: 'kalender' })

document.addEventListener('lokalt-sparad', ({ detail }) => {
  if (!detail.stig.startsWith('/api/kalender/')) return
  if (fält.id.value === detail.lokaltId && Number(fält.version.value) === detail.lokalVersion) {
    fält.id.value = detail.serverId
    fält.version.value = detail.version
  }
  ladda()
})
