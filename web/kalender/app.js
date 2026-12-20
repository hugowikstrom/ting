import { api, jsonKropp, felmeddelande } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { skapaBesked } from '../kontor/besked.js'
import { visaLaddning, visaTomt, visaFel } from '../kontor/tillstand.js'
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
  svenskaHelgdagar,
  ärDatum,
} from '../kontor/tid.js'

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

function växlaUpprepningFält() {
  const har = Boolean(fält.upprepning.value)
  upprepningSlutRad.hidden = !har
  upprepningInfo.hidden = !har
  intervall.disabled = !har
  intervall.parentElement.hidden = !har
  const enhet = { dag: 'dagar', vecka: 'veckor', manad: 'månader', ar: 'år' }
  if (har) intervall.labels[0].textContent = `Intervall i ${enhet[fält.upprepning.value]}`
}

fält.upprepning?.addEventListener('change', växlaUpprepningFält)
const besked = skapaBesked(document.querySelector('#besked'))

// Standardaccent för händelser utan egen färg; uppgifter har sin egen varma ton.
const HÄNDELSEFÄRG = '#1a73e8'
const FÄRGVAL = ['', '#d93025', '#188038', '#f9ab00', '#9334e6', '#007b83', '#616161']
const TIMMAR = 48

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

const helgdagsCache = new Map()
function helgdagsnamn(datum) {
  if (!ärDatum(datum)) return null
  const år = frånDatumsträng(datum).getFullYear()
  if (!helgdagsCache.has(år)) helgdagsCache.set(år, svenskaHelgdagar(år, { aftnar: false }))
  return helgdagsCache.get(år).has(datum) ? 'Helgdag' : null
}

function färgFör(post) {
  return post?.farg || HÄNDELSEFÄRG
}

function byggFärgsvatcher() {
  fargLista.replaceChildren()
  for (const färg of FÄRGVAL) {
    const knapp = el('button', 'handelse-farg')
    knapp.type = 'button'
    knapp.dataset.farg = färg
    knapp.style.background = färg || HÄNDELSEFÄRG
    knapp.setAttribute('aria-label', färg ? `Färg ${färg}` : 'Standardfärg')
    knapp.setAttribute('aria-pressed', 'false')
    knapp.addEventListener('click', () => väljFärg(färg))
    fargLista.append(knapp)
  }
}

function väljFärg(värde) {
  fält.farg.value = värde || ''
  for (const barn of fargLista.children) {
    barn.setAttribute('aria-pressed', String(barn.dataset.farg === (värde || '')))
  }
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
  } else {
    period.textContent = månadsnamn(datum.getFullYear(), datum.getMonth() + 1)
  }
}

function matcharSök(post) {
  if (!sökTerm) return true
  return (post.titel ?? '').toLowerCase().includes(sökTerm) ||
    (post.beskrivning ?? '').toLowerCase().includes(sökTerm) ||
    (post.plats ?? '').toLowerCase().includes(sökTerm)
}

function händelserFörDag(datum) {
  return handelser
    .filter((post) => post.startDatum <= datum && post.slutDatum >= datum &&
      (post.helaDagen || post.slutDatum !== datum || post.slutTid !== '00:00') && matcharSök(post))
    .sort((a, b) => {
      if (a.helaDagen !== b.helaDagen) return a.helaDagen ? -1 : 1
      return String(a.startTid ?? '').localeCompare(String(b.startTid ?? ''))
    })
}

function uppgifterFörDag(datum) {
  return uppgifter
    .filter((post) => !post.klar && post.forfaller === datum && matcharSök(post))
    .sort((a, b) => (a.prioritet === 'hog' ? 1 : 0) - (b.prioritet === 'hog' ? 1 : 0))
}

function chip(post) {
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
  knapp.style.setProperty('--chip-farg', färgFör(post))
  knapp.title = post.titel
  const tid = post.helaDagen ? '' : formateraTid(post.startTid)
  if (tid) knapp.append(el('span', 'chip-tid', tid))
  knapp.append(el('span', 'chip-text', post.titel))
  knapp.addEventListener('click', (händelse) => {
    händelse.stopPropagation()
    öppnaBefintlig(post)
  })
  return knapp
}

let aktivDagpopover = null

function stängDagpopover() {
  aktivDagpopover?.remove()
  aktivDagpopover = null
  document.removeEventListener('click', stängDagpopoverVidUtanförklick)
}

function stängDagpopoverVidUtanförklick(händelse) {
  if (aktivDagpopover && !aktivDagpopover.contains(händelse.target)) stängDagpopover()
}

function öppnaDagpopover(ankarEl, dag, alla) {
  stängDagpopover()
  const popover = el('div', 'dag-popover')
  popover.setAttribute('role', 'dialog')
  popover.setAttribute('aria-label', formateraDatum(dag, { veckodag: true }))
  popover.append(el('div', 'dag-popover-rubrik', formateraDatum(dag, { veckodag: true })))
  const lista = el('div', 'dag-popover-lista')
  for (const post of alla) lista.append(chip(post))
  popover.append(lista)
  document.body.append(popover)
  const rect = ankarEl.getBoundingClientRect()
  popover.style.left = `${Math.max(4, Math.min(rect.left, window.innerWidth - 280))}px`
  popover.style.top = `${Math.min(rect.bottom + 4, window.innerHeight - 100)}px`
  aktivDagpopover = popover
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
    if (helgdagsnamn(dag)) {
      cell.classList.add('helgdag')
      cell.title = 'Helgdag'
    }
    const nummer = el('span', 'dag-nummer', String(frånDatumsträng(dag).getDate()))
    cell.append(nummer)
    if (veckodag(dag) === 1) {
      const vecka = el('span', 'veckonummer', 'v' + veckonummer(dag))
      cell.append(vecka)
    }

    const innehåll = el('div', 'dag-innehall')
    const alla = [...händelserFörDag(dag), ...uppgifterFörDag(dag)]
    const visade = alla.slice(0, 3)
    for (const post of visade) innehåll.append(chip(post))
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
        await ladda()
      },
    })
    await ladda()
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
  const dagar = vecka(ankare)
  const ram = el('div', 'vecka')

  const rubrikrad = el('div', 'vecka-rubriker')
  rubrikrad.append(el('div', 'vecka-horn'))
  for (const dag of dagar) {
    const knapp = el('button', 'vecka-dagrubrik')
    knapp.type = 'button'
    if (helgdagsnamn(dag)) {
      knapp.classList.add('helgdag')
      knapp.title = 'Helgdag'
    }
    knapp.append(
      el('span', 'vecka-dagnamn', veckodagsnamn(dag, { kort: true })),
      el('span', `vecka-dagnummer ${dag === idag() ? 'idag' : ''}`.trim(),
        String(frånDatumsträng(dag).getDate())),
    )
    knapp.addEventListener('click', () => {
      ankare = dag
      ladda()
    })
    rubrikrad.append(knapp)
  }
  ram.append(rubrikrad)

  const heldagsrad = el('div', 'vecka-heldag')
  heldagsrad.append(el('div', 'vecka-horn'))
  for (const dag of dagar) {
    const cell = el('div', 'vecka-heldagscell')
    for (const post of händelserFörDag(dag).filter((post) => post.helaDagen)) {
      cell.append(chip(post))
    }
    for (const post of uppgifterFörDag(dag)) cell.append(chip(post))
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
    for (const post of händelserFörDag(dag).filter((post) => !post.helaDagen)) {
      const block = el('button', 'vecka-handelse')
      block.type = 'button'
      block.style.setProperty('--chip-farg', färgFör(post))
      const start = post.startDatum === dag ? minuterFrånMidnatt(post.startTid) ?? 0 : 0
      const längd = varaktighetMinuter(post, dag)
      block.style.top = `${(start / 60) * TIMMAR}px`
      block.style.height = `${Math.max(22, (längd / 60) * TIMMAR)}px`
      block.append(
        el('span', 'vecka-handelse-tid', post.startTid ?? ''),
        el('span', 'vecka-handelse-titel', post.titel),
      )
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
      const rad = el('button', 'agenda-rad')
      rad.type = 'button'
      rad.style.setProperty('--chip-farg', färgFör(post))
      rad.append(
        el('span', 'agenda-tid', post.helaDagen ? 'Heldag' : `${post.startTid}–${post.slutTid}`),
        el('span', 'agenda-titel', post.titel),
        el('span', 'agenda-meta', [
          post.plats,
          post.deltagare?.length ? `${post.deltagare.length} deltagare` : '',
        ].filter(Boolean).join(' · ')),
      )
      rad.addEventListener('click', () => öppnaBefintlig(post))
      grupp.append(rad)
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
  if (vy === 'vecka') ritaVecka()
  else if (vy === 'agenda') ritaAgenda()
  else ritaMånad()
}

function periodIntervall() {
  const datum = ankareDatum()
  if (vy === 'vecka') {
    const dagar = vecka(ankare)
    return { fran: dagar[0], till: dagar[6] }
  }
  const dagar = månadsrutnät(datum.getFullYear(), datum.getMonth() + 1)
  return { fran: dagar[0], till: dagar[41] }
}

async function ladda() {
  const minSerie = ++laddSerie
  visaLaddning(yta, 'Läser kalendern…')
  try {
    const { fran, till } = periodIntervall()
    const [kalender, uppgiftsSvar] = await Promise.all([
      api(`/api/kalender?fran=${fran}&till=${till}`),
      api(`/api/uppgifter?status=oppna&fran=${fran}&till=${till}`),
    ])
    if (minSerie !== laddSerie) return
    if (!kalender.svar.ok) {
      visaFel(yta, felmeddelande(kalender.svar, kalender.data), { försök: ladda })
      return
    }
    handelser = kalender.data.handelser ?? []
    uppgifter = uppgiftsSvar.svar.ok ? uppgiftsSvar.data.uppgifter ?? [] : []
    rita()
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

function rensaTider() {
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
    const upptaget = data.handelser.filter(h => h.id !== fält.id.value || h.virtuellInstans).map(h => [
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
    if (!tider.childElementCount) tider.textContent = 'Inga lediga tider inom intervallet.'
  } catch {
    if (nummer === sökning) tider.textContent = 'Kunde inte kontrollera kalendern. Försök igen.'
  }
})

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
  icsLänk.hidden = true
  fält.fel.hidden = true
  rubrik.textContent = 'Ny händelse'
  väljFärg('')
  fält.upprepning.value = ''
  fält.upprepningSlut.value = ''
  växlaUpprepningFält()
  fält.paminnelse.value = ''
  svarRad.hidden = true
  fyllDeltagare([])
  växlaTider()
  dialogSerie += 1
  visaDialog()
}

function uppdateraSvarKnappar(post) {
  const minSvar = post.svar?.[jag?.id] ?? null
  const ärDeltagare = (post.deltagare ?? []).some((d) => d.id === jag?.id)
  svarRad.hidden = !ärDeltagare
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
  växlaUpprepningFält()
  for (const del of [fält.taBort, kopiera, icsLänk, fält.meetlank, svarRad, fält.fel]) del.hidden = true
  rubrik.textContent = 'Kopia av händelse'
  fält.titel.select()
  dialog.scrollTop = 0
})

fält.heldag.addEventListener('change', växlaTider)

form.addEventListener('submit', async (händelse) => {
  händelse.preventDefault()
  fält.fel.hidden = true
  const titel = fält.titel.value.trim()
  if (!titel) {
    fält.fel.textContent = 'Titeln saknas.'
    fält.fel.hidden = false
    return
  }
  if (!fält.startdatum.value) {
    fält.fel.textContent = 'Startdatum saknas.'
    fält.fel.hidden = false
    return
  }
  const slutdatum = fält.slutdatum.value || fält.startdatum.value
  if (slutdatum < fält.startdatum.value) {
    fält.fel.textContent = 'Slutdatum ligger före startdatum.'
    fält.fel.hidden = false
    return
  }
  if (!fält.heldag.checked && slutdatum === fält.startdatum.value &&
      fält.sluttid.value && fält.starttid.value &&
      fält.sluttid.value <= fält.starttid.value) {
    fält.fel.textContent = 'Sluttiden måste ligga efter starttiden.'
    fält.fel.hidden = false
    return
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
    upprepning: fält.upprepning.value
      ? { typ: fält.upprepning.value, intervall: Number(intervall.value), slutDatum: fält.upprepningSlut.value || null }
      : null,
    paminnelseMinuter: fält.paminnelse.value ? Number(fält.paminnelse.value) : null,
  }
  if (id) payload.version = Number(fält.version.value)

  const aktuellDialog = dialogSerie
  spärrad(true)
  try {
    const { svar, data } = await api(
      id ? `/api/kalender/${id}` : '/api/kalender',
      jsonKropp(payload, id ? 'PUT' : 'POST'),
    )
    if (aktuellDialog !== dialogSerie) {
      if (svar.ok) await ladda()
      else besked.visa(felmeddelande(svar, data))
      return
    }
    if (!svar.ok) {
      fält.fel.textContent = felmeddelande(svar, data)
      fält.fel.hidden = false
      return
    }
    stängDialog()
    besked.visa(id ? 'Händelsen sparades' : 'Händelsen skapades')
    await ladda()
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
          await ladda()
        },
      })
    } else besked.visa('Händelsen togs bort')
    await ladda()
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
vyval.addEventListener('change', () => {
  vy = vyval.value
  ladda()
})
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
  m: () => {
    vy = 'manad'
    vyval.value = 'manad'
    ladda()
  },
  w: () => {
    vy = 'vecka'
    vyval.value = 'vecka'
    ladda()
  },
  a: () => {
    vy = 'agenda'
    vyval.value = 'agenda'
    ladda()
  },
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
})

byggFärgsvatcher()

importeraKnapp?.addEventListener('click', () => importeraFält.click())
importeraFält?.addEventListener('change', async () => {
  const fil = importeraFält.files?.[0]
  importeraFält.value = ''
  if (!fil || importeraKnapp.disabled) return
  if (fil.size > 2 * 1024 * 1024) return besked.visa('Kalenderfilen får vara högst 2 MiB.')
  importeraKnapp.disabled = true
  try {
    const text = await fil.text()
    const { svar, data } = await api('/api/kalender/importera', {
      method: 'POST',
      headers: { 'content-type': 'text/calendar' },
      body: text,
    })
    if (!svar.ok) {
      besked.visa(data?.fel ?? felmeddelande(svar, data))
      return
    }
    const delar = [`${data.skapade} av ${data.totalt} händelser importerade.`]
    if (data.totalt > 200) delar.push('Bara de första 200 händelserna behandlades.')
    if (data.förenklade) delar.push(`${data.förenklade} återkommande händelse(r) importerades som engångstillfällen.`)
    besked.visa(delar.join(' '))
    await ladda()
  } catch {
    besked.visa('Importen kunde inte bekräftas. Kontrollera kalendern innan du försöker igen.')
  } finally {
    importeraKnapp.disabled = false
  }
})

// --- Påminnelser -------------------------------------------------------
// Ingen riktig systemnotis (ting har inget push-API) — en in-app-banner
// medan kalendersidan är öppen, en gång per händelse.

const paminntFör = new Set()

function kontrolleraPåminnelser() {
  const nu = new Date()
  for (const post of handelser) {
    if (!post.paminnelseMinuter || post.helaDagen || !post.startTid) continue
    if (post.svar?.[jag?.id] === 'nej') continue
    const nyckel = `${post.id}:${post.startDatum}:${post.startTid}`
    if (paminntFör.has(nyckel)) continue
    const start = new Date(`${post.startDatum}T${post.startTid}:00`)
    const minuterKvar = (start.getTime() - nu.getTime()) / 60000
    if (minuterKvar <= post.paminnelseMinuter && minuterKvar >= -1) {
      paminntFör.add(nyckel)
      besked.visa(`Påminnelse: "${post.titel}" börjar ${minuterKvar <= 0 ? 'nu' : `om ${Math.ceil(minuterKvar)} min`}.`)
    }
  }
}

setInterval(kontrolleraPåminnelser, 30_000)

sökFält?.addEventListener('input', () => {
  sökTerm = sökFält.value.trim().toLowerCase()
  rita()
})

// Ett utkast får aldrig i sig skapa en händelse eller bjuda in deltagare.
// Behåll den ursprungliga versionen så att en annan fliks ändring ger konflikt.
const utkastfält = { ...fält, intervall }
function läsUtkast() {
  const värden = {}
  for (const [namn, nod] of Object.entries(utkastfält)) {
    if (nod.matches('input, select, textarea')) värden[namn] = nod.type === 'checkbox' ? nod.checked : nod.value
  }
  return JSON.stringify({ värden, deltagare: personVäljare.värdet(), förekomst })
}

let ursprung
function visaDialog() {
  spärrad(false)
  hittaTid.open = false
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
    const { värden, deltagare, förekomst: post } = JSON.parse(sparat)
    if (post) öppnaBefintlig(post)
    else öppnaNy(värden.startdatum)
    for (const [namn, nod] of Object.entries(utkastfält)) {
      if (!Object.hasOwn(värden, namn)) continue
      if (nod.type === 'checkbox') nod.checked = värden[namn]
      else nod.value = värden[namn]
    }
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
  const params = new URLSearchParams(window.location.search)
  const datum = params.get('datum')
  if (ärDatum(datum)) ankare = datum
  const valdVy = params.get('vy')
  if (['manad', 'vecka', 'agenda'].includes(valdVy)) {
    vy = valdVy
    vyval.value = valdVy
  }
  await ladda()
  återställUtkast()
}

start()
initieraAI({ app: 'kalender' })
