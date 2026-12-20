import { api, kanKöaSparning, jsonKropp, felmeddelande } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { skapaBesked } from '../kontor/besked.js'
import { visaLaddning, visaTomt, visaFel } from '../kontor/tillstand.js'
import { skapaPersonvaljare } from '../kontor/personvaljare.js'
import { kopplaSnabbkommandon } from '../kontor/snabbkommandon.js'
import { idag, läggTillDagar, formateraDatum } from '../kontor/tid.js'
import { tolkaSnabbdatum } from './snabbdatum.js'
import { bekräfta, fråga } from '../kontor/bekraftelse.js'

const listaEl = document.querySelector('#uppgiftslista')
const listorEl = document.querySelector('#listor')
const vyTitel = document.querySelector('#vy-titel')
const antalEl = document.querySelector('#uppgift-antal')
const sokFält = document.querySelector('#uppgift-sok')
const sorteringFält = document.querySelector('#uppgift-sortering')
const snabbtillagg = document.querySelector('#snabbtillagg')
const nyUppgift = document.querySelector('#ny-uppgift')
const nyLista = document.querySelector('#ny-lista')
const detaljTom = document.querySelector('#detalj-tom')
const detaljInnehåll = document.querySelector('#detalj-innehall')
const titelFält = document.querySelector('#uppgift-titel')
const anteckningFält = document.querySelector('#uppgift-anteckning')
const forfallerFält = document.querySelector('#uppgift-forfaller')
const paminnelseFält = document.querySelector('#uppgift-paminnelse')
const prioritetFält = document.querySelector('#uppgift-prioritet')
const upprepningFält = document.querySelector('#uppgift-upprepning')
const upprepningInfo = document.querySelector('#uppgift-upprepning-info')
const intervallFält = document.querySelector('#uppgift-intervall')
const slutFält = document.querySelector('#uppgift-slut')
const serieFält = document.querySelector('#uppgift-serie')
const notisval = document.querySelector('#notisval')
const listaFält = document.querySelector('#uppgift-lista')
const metaFält = document.querySelector('#uppgift-meta')
const taBortKnapp = document.querySelector('#uppgift-ta-bort')
const detalj = document.querySelector('#detalj')
const detaljStäng = document.querySelector('#detalj-stang')
const besked = skapaBesked(document.querySelector('#besked'))
const ansvarigRot = document.querySelector('#uppgift-ansvarig')
const delmomentLista = document.querySelector('#delmoment-lista')
const delmomentForm = document.querySelector('#delmoment-form')
const delmomentNytt = document.querySelector('#delmoment-nytt')
const visaArkiveradeKnapp = document.querySelector('#visa-arkiverade')
const valjFleraKnapp = document.querySelector('#valjflera-knapp')
const bulkRad = document.querySelector('#bulk')
const bulkAntal = document.querySelector('#bulk-antal')
const bulkKlara = document.querySelector('#bulk-klara')
const bulkRensa = document.querySelector('#bulk-rensa')
const listaÅtgärder = document.querySelector('#lista-atgarder')
const listaBytNamn = document.querySelector('#lista-byt-namn')
const listaTaBort = document.querySelector('#lista-ta-bort')
const listaArkivera = document.querySelector('#lista-arkivera')
const etiketterFält = document.querySelector('#uppgift-etiketter')
const etikettFörslag = document.querySelector('#etikettförslag')
const etikettFilter = document.querySelector('#etikettfilter')
const beroendefilter = document.querySelector('#uppgift-beroendefilter')
const prioritetsfilter = document.querySelector('#uppgift-prioritetsfilter')
const tidFält = document.querySelector('#uppgift-forfaller-tid')
const egnaVyerEl = document.querySelector('#egna-vyer')
const egnaVyerTom = document.querySelector('#egna-vyer-tom')
const sparaVyKnapp = document.querySelector('#spara-vy')

let listor = []
let uppgifter = []
let vy = 'idag'
let valdId = null
let jag = null
let ritar = false
let sparaTimer = null
let laddSerie = 0
let ansvarigVäljare = null
let sökText = ''
let sortering = 'manuell'
let öppnaVisade = []
let dragId = null
let valLäge = false
let visaArkiverade = false
let slutfördaÖppen = false
let senastLaddad = 0
let skrivKö = Promise.resolve()
let skrivfel = 0

const FASTA_VYER = ['idag', 'kommande', 'mina', 'paminnelser', 'alla']
const valda = new Set()
// Etiketter och prioritet filtrerar den lästa vyn. Urvalet kan sparas som en
// egen vy i webbläsaren, per konto, på samma sätt som genvägarna på startsidan.
let valdaEtiketter = new Set()
let prioritetsval = ''
let alltEtiketter = []
let egnaVyer = []

function el(tagg, klass = '', text = '') {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text) nod.textContent = text
  return nod
}

// --- Etiketter ----------------------------------------------------------

function etiketterAv(task) {
  return Array.isArray(task?.etiketter) ? task.etiketter : []
}

function läsEtikettfält() {
  return [...new Set(etiketterFält.value.split(',')
    .map((namn) => namn.replace(/^#+/, '').trim())
    .filter(Boolean))].slice(0, 10)
}

async function hämtaEtiketter() {
  try {
    const { svar, data } = await api('/api/uppgifter/etiketter')
    if (!svar.ok) return
    alltEtiketter = data.etiketter ?? []
  } catch {
    // Behåll de etiketter som redan är kända.
  }
  for (const namn of [...valdaEtiketter]) {
    if (!alltEtiketter.some((annan) => annan.toLowerCase() === namn.toLowerCase())) {
      valdaEtiketter.delete(namn)
    }
  }
  etikettFörslag.replaceChildren(...alltEtiketter.map((namn) => {
    const val = document.createElement('option')
    val.value = namn
    return val
  }))
  ritaEtikettfilter()
}

function ritaEtikettfilter() {
  etikettFilter.replaceChildren()
  etikettFilter.hidden = alltEtiketter.length === 0
  for (const namn of alltEtiketter) {
    const vald = valdaEtiketter.has(namn)
    const knapp = el('button', `etikettval${vald ? ' aktiv' : ''}`, namn)
    knapp.type = 'button'
    knapp.setAttribute('aria-pressed', String(vald))
    knapp.addEventListener('click', () => {
      if (vald) valdaEtiketter.delete(namn)
      else valdaEtiketter.add(namn)
      ritaEtikettfilter()
      ritaUppgifter()
      ritaEgnaVyer()
    })
    etikettFilter.append(knapp)
  }
}

function aktivListaId() {
  if (vy.startsWith('lista:')) return vy.slice('lista:'.length)
  // Snabbtillägget i I dag, Kommande och Alla ska inte lägga uppgiften i en
  // arkiverad lista: där syns den inte i någon av de vyerna.
  return (listor.find((lista) => !lista.arkiverad) ?? listor[0])?.id ?? null
}

function vyNamn() {
  if (vy === 'idag') return 'I dag'
  if (vy === 'kommande') return 'Kommande'
  if (vy === 'paminnelser') return 'Påminnelser'
  if (vy === 'alla') return 'Alla'
  if (vy === 'mina') return 'Tilldelade mig'
  return listor.find((lista) => lista.id === aktivListaId())?.namn ?? 'Lista'
}

function datumFärg(task) {
  if (!task.forfaller) return ''
  if (task.klar) return ''
  if (task.forfaller < idag()) return 'forfaller-sen'
  if (task.forfaller === idag()) return 'forfaller-idag'
  return ''
}

function ritaListor() {
  listorEl.replaceChildren()
  const arkiverade = listor.filter((lista) => lista.arkiverad)
  const synliga = visaArkiverade ? listor : listor.filter((lista) => !lista.arkiverad)
  visaArkiveradeKnapp.hidden = arkiverade.length === 0
  visaArkiveradeKnapp.textContent = visaArkiverade
    ? 'Dölj arkiverade listor'
    : `Visa arkiverade listor (${arkiverade.length})`

  for (const lista of synliga) {
    const knapp = el('button', 'nav-val')
    knapp.type = 'button'
    knapp.dataset.lista = lista.id
    if (lista.arkiverad) knapp.classList.add('arkiverad')
    if (vy === `lista:${lista.id}`) knapp.classList.add('aktiv')
    const prick = el('span', 'listprick')
    prick.style.background = lista.farg ?? '#1a73e8'
    knapp.append(prick, el('span', 'listnamn', lista.namn))
    knapp.addEventListener('click', () => bytVy(`lista:${lista.id}`))
    knapp.addEventListener('dragover', (händelse) => {
      if (!dragId || lista.arkiverad) return
      händelse.preventDefault()
      knapp.classList.add('drop-malt')
    })
    knapp.addEventListener('dragleave', () => knapp.classList.remove('drop-malt'))
    knapp.addEventListener('drop', (händelse) => {
      händelse.preventDefault()
      knapp.classList.remove('drop-malt')
      if (dragId) flyttaTillLista(dragId, lista.id)
    })

    const arkivKnapp = el('button', 'lista-arkiv', lista.arkiverad ? '↩' : '⤓')
    arkivKnapp.type = 'button'
    arkivKnapp.title = lista.arkiverad ? 'Återställ listan' : 'Arkivera listan'
    arkivKnapp.setAttribute('aria-label', arkivKnapp.title)
    arkivKnapp.addEventListener('click', () => arkiveraLista(lista, !lista.arkiverad))
    const rad = el('div', 'listrad')
    rad.append(knapp, arkivKnapp)
    listorEl.append(rad)
  }
  for (const knapp of document.querySelectorAll('.uppgifter-nav [data-vy]')) {
    knapp.classList.toggle('aktiv', knapp.dataset.vy === vy)
  }

  const valdLista = listaFält.value
  listaFält.replaceChildren()
  for (const lista of listor.filter((lista) => !lista.arkiverad)) {
    const option = el('option', '', lista.namn)
    option.value = lista.id
    option.selected = lista.id === valdLista
    listaFält.append(option)
  }
}

async function arkiveraLista(lista, arkiverad) {
  if (arkiverad && listor.filter((l) => !l.arkiverad).length <= 1) {
    besked.visa('Du kan inte arkivera den sista listan.')
    return
  }
  if (!(await sparaLista(lista, { arkiverad }))) return
  if (arkiverad && vy === `lista:${lista.id}`) vy = 'idag'
  await laddaOmAllt()
}

// Sparar en ändring av en lista. Ger false, med ett besked, om det inte gick.
async function sparaLista(lista, ändring) {
  try {
    const { svar, data } = await api(`/api/uppgifter/listor/${lista.id}`, jsonKropp({
      version: lista.version,
      namn: lista.namn,
      farg: lista.farg,
      ordning: lista.ordning,
      arkiverad: lista.arkiverad === true,
      ...ändring,
    }))
    if (svar.status === 409 && data?.aktuell) {
      besked.visa('Listan har ändrats i en annan flik.')
      await laddaOmAllt()
      return false
    }
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return false
    }
    return true
  } catch {
    besked.visa('Kunde inte spara listan.')
    return false
  }
}

async function laddaOmAllt() {
  try {
    await laddaListor()
  } catch {
    besked.visa('Kunde inte läsa listorna.')
  }
  if (vy.startsWith('lista:') && !listor.some((lista) => lista.id === aktivListaId())) vy = 'idag'
  ritaListor()
  uppdateraVy()
  await laddaUppgifter()
  await hämtaEtiketter()
  synkaAdress()
}

// Alla ändringar av uppgifter går i tur och ordning. Varje skrivning läser
// versionen först när den står på tur, så att två snabba ändringar i samma
// flik (ett dubbelklick, eller titel och datum tätt efter varandra) inte
// krockar med varandra och ser ut som en ändring i en annan flik.
function skrivUppgift(id, ändring, { felText = 'Kunde inte spara uppgiften.', slutspara = false } = {}) {
  const start = slutspara && kanKöaSparning() ? Promise.resolve() : skrivKö
  const körning = start.then(async () => {
    const task = hittaTask(id)
    if (!task) return null
    const fält = typeof ändring === 'function' ? ändring(task) : ändring
    if (!fält) return null
    try {
      const { svar, data } = await api(`/api/uppgifter/uppgifter/${id}`, {
        ...jsonKropp({
          version: task.version,
          listaId: task.listaId,
          titel: task.titel,
          ...fält,
        }),
        slutspara,
      })
      if (svar.status === 409 || svar.status === 404) {
        besked.visa(svar.status === 409
          ? 'Uppgiften har ändrats i en annan flik.'
          : 'Uppgiften finns inte längre.')
        await laddaUppgifter({ tyst: true })
        return null
      }
      if (!svar.ok) {
        besked.visa(felmeddelande(svar, data))
        return null
      }
      ersättTask(data.uppgift)
      uppdateraPåminnelse(data.uppgift)
      return data.uppgift
    } catch {
      besked.visa(felText)
      return null
    }
  })
  skrivKö = körning.then((sparad) => {
    if (!sparad) skrivfel++
    return sparad
  })
  return körning
}

async function flyttaTillLista(taskId, listaId) {
  const sparad = await skrivUppgift(
    taskId,
    (task) => task.listaId === listaId ? null : { listaId },
    { felText: 'Kunde inte flytta uppgiften.' },
  )
  if (!sparad) return
  await laddaUppgifter({ tyst: true })
  besked.visa('Uppgiften flyttad till en annan lista.')
}

function uppdateraVy() {
  ritaEgnaVyer()
  vyTitel.textContent = vyNamn()
  notisval.hidden = vy !== 'paminnelser'
  const lista = vy.startsWith('lista:') ? listor.find((post) => post.id === aktivListaId()) : null
  listaÅtgärder.hidden = !lista
  if (lista) listaArkivera.textContent = lista.arkiverad ? 'Återställ' : 'Arkivera'
}

// --- Adress och historik ------------------------------------------------
// Vyn och den valda uppgiften står i adressen, så att omladdning hamnar där
// man var och bakåtknappen stänger detaljpanelen i stället för att lämna
// Uppgifter.

function adress() {
  const fråga = new URLSearchParams()
  if (vy !== 'idag') fråga.set('vy', vy)
  if (valdId) fråga.set('uppgift', valdId)
  const text = fråga.toString()
  return text ? `${window.location.pathname}?${text}` : window.location.pathname
}

function läsAdress() {
  const fråga = new URLSearchParams(window.location.search)
  const uppgift = fråga.get('uppgift')
  const sökt = fråga.get('vy') ?? ''
  const giltig = FASTA_VYER.includes(sökt) || /^lista:[\w-]{1,80}$/.test(sökt)
  return {
    // En länk med bara ?uppgift= öppnar uppgiften i Alla.
    vy: giltig ? sökt : uppgift ? 'alla' : 'idag',
    uppgift: uppgift && /^[\w-]{1,80}$/.test(uppgift) ? uppgift : null,
  }
}

function synkaAdress() {
  history.replaceState(valdId ? { uppgift: valdId } : null, '', adress())
}

function bytVy(nyVy) {
  spolaSparning()
  vy = nyVy
  ritaListor()
  uppdateraVy()
  synkaAdress()
  return laddaUppgifter().then(synkaAdress)
}

const TOMMA_VYER = {
  paminnelser: 'Inga aktuella påminnelser. Välj ett datum och Påminn mig på en uppgift.',
  idag: 'Inget förfaller i dag. Skriv en uppgift i fältet ovan för att lägga till en.',
  kommande: 'Inget inplanerat framåt. Skriv t.ex. ”Ring banken på fredag” i fältet ovan.',
  mina: 'Ingen öppen uppgift är tilldelad dig. Det du lägger till här får dig som ansvarig.',
}

function ritaTomt(text = TOMMA_VYER[vy] ?? 'Skriv en uppgift i fältet ovan och välj Lägg till.') {
  visaTomt(listaEl, 'Inga uppgifter', text)
  antalEl.textContent = ''
}


function kanDras() {
  return sortering === 'manuell' && !sökText && !valLäge &&
    !prioritetsval && !valdaEtiketter.size && !beroendefilter.value
}

function ordnaOmUppgifter(dragId, släppId) {
  const från = öppnaVisade.findIndex((task) => task.id === dragId)
  const till = öppnaVisade.findIndex((task) => task.id === släppId)
  if (från === -1 || till === -1 || från === till) return
  const ordnad = [...öppnaVisade]
  const [flyttad] = ordnad.splice(från, 1)
  ordnad.splice(till, 0, flyttad)

  const ändrade = []
  ordnad.forEach((task, index) => {
    if (task.ordning !== index) {
      task.ordning = index
      ändrade.push(task)
    }
  })
  öppnaVisade = ordnad
  ritaUppgifter()

  for (const task of ändrade) {
    const ordning = task.ordning
    skrivUppgift(task.id, { ordning }, { felText: 'Kunde inte spara ordningen.' })
  }
}

function skapaRad(task) {
  const rad = el('div', 'uppgift-rad')
  rad.dataset.id = task.id
  if (task.id === valdId) rad.classList.add('vald')
  if (task.klar) rad.classList.add('klar')

  if (kanDras() && !task.klar) {
    rad.draggable = true
    rad.addEventListener('dragstart', () => {
      dragId = task.id
      rad.classList.add('dragging')
    })
    rad.addEventListener('dragend', () => {
      dragId = null
      rad.classList.remove('dragging')
      rad.classList.remove('drag-over')
    })
    rad.addEventListener('dragover', (händelse) => {
      händelse.preventDefault()
      if (dragId && dragId !== task.id) rad.classList.add('drag-over')
    })
    rad.addEventListener('dragleave', () => rad.classList.remove('drag-over'))
    rad.addEventListener('drop', (händelse) => {
      händelse.preventDefault()
      rad.classList.remove('drag-over')
      if (dragId) ordnaOmUppgifter(dragId, task.id)
    })
  }

  if (valLäge && !task.klar) {
    const val = document.createElement('input')
    val.type = 'checkbox'
    val.className = 'uppgift-val'
    val.checked = valda.has(task.id)
    val.setAttribute('aria-label', 'Välj uppgift')
    val.addEventListener('click', (händelse) => händelse.stopPropagation())
    val.addEventListener('change', () => {
      if (val.checked) valda.add(task.id)
      else valda.delete(task.id)
      uppdateraBulkrad()
    })
    rad.append(val)
  }

  const kryss = document.createElement('input')
  kryss.type = 'checkbox'
  kryss.className = 'uppgift-kryss'
  kryss.checked = task.klar === true
  kryss.setAttribute('aria-label', task.klar ? 'Markera som öppen' : 'Markera som klar')
  kryss.addEventListener('click', (händelse) => händelse.stopPropagation())
  kryss.addEventListener('change', () => växlaKlar(task.id))

  const kropp = el('button', 'uppgift-kropp')
  kropp.type = 'button'
  if (rad.draggable) {
    kropp.title = 'Flytta med Alt + pil upp eller ned'
    kropp.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown')
    kropp.addEventListener('keydown', e => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
      e.preventDefault()
      const index = öppnaVisade.findIndex(u => u.id === task.id)
      const mål = index + (e.key === 'ArrowUp' ? -1 : 1)
      if (!öppnaVisade[mål]) return
      ordnaOmUppgifter(task.id, öppnaVisade[mål].id)
      besked.visa(`Plats ${mål + 1} av ${öppnaVisade.length}`)
    })
  }
  const titel = el('span', 'uppgift-titel', task.titel)
  kropp.append(titel)
  const meta = el('span', 'uppgift-radmeta')
  for (const namn of etiketterAv(task).slice(0, 3)) {
    meta.append(el('span', 'uppgift-etikett', namn))
  }
  if (task.forfaller) {
    const text = formateraDatum(task.forfaller, { kort: true }) +
      (task.forfallerTid ? ` ${task.forfallerTid}` : '')
    meta.append(el('span', `uppgift-datum ${datumFärg(task)}`.trim(), text))
  }
  if (task.ansvarig) {
    const avatar = el('span', 'uppgift-avatar', task.ansvarig.initialer ?? '?')
    avatar.style.setProperty('--avatar-farg', task.ansvarig.farg ?? '#1a73e8')
    avatar.title = task.ansvarig.namn
    meta.append(avatar)
  }
  if (task.delmoment?.length) {
    const klara = task.delmoment.filter((d) => d.klar).length
    const allaKlara = klara === task.delmoment.length
    const badgeKlass = allaKlara ? 'uppgift-delmoment-badge uppgift-delmoment-badge-klar' : 'uppgift-delmoment-badge'
    meta.append(el('span', badgeKlass, `${klara}/${task.delmoment.length}`))
  }
  if (!task.klar && väntar(task)) {
    meta.append(el('span', 'uppgift-etikett', 'Väntar'))
  }
  if (task.prioritet === 'hog') meta.append(el('span', 'uppgift-prioritet', 'Hög'))
  kropp.append(meta)
  kropp.addEventListener('click', () => välj(task.id))

  rad.append(kryss, kropp)
  return rad
}

function väntar(task) {
  return task.foregangare?.some(u => !u.klar) ?? false
}

function sökTräff(task) {
  const beroende = beroendefilter.value
  if (beroende && (task.klar || väntar(task) !== (beroende === 'vantar'))) return false
  if (prioritetsval && task.prioritet !== prioritetsval) return false
  if (valdaEtiketter.size) {
    const egna = etiketterAv(task).map((namn) => namn.toLowerCase())
    // Flera valda etiketter smalnar av: uppgiften måste bära dem alla.
    for (const namn of valdaEtiketter) {
      if (!egna.includes(namn.toLowerCase())) return false
    }
  }
  if (!sökText) return true
  const text = `${task.titel} ${task.anteckning ?? ''} ${etiketterAv(task).join(' ')} ${(task.delmoment ?? []).map(d => d.text).join(' ')}`.normalize().toLowerCase()
  return text.includes(sökText)
}

function sorteraÖppna(poster) {
  if (sortering === 'datum') {
    return [...poster].sort((a, b) => {
      if (a.forfaller !== b.forfaller) {
        if (!a.forfaller) return 1
        if (!b.forfaller) return -1
        return a.forfaller.localeCompare(b.forfaller)
      }
      // Samma dag: tidigare klockslag först, uppgifter utan tid sist.
      if ((a.forfallerTid ?? '') === (b.forfallerTid ?? '')) return 0
      if (!a.forfallerTid) return 1
      if (!b.forfallerTid) return -1
      return a.forfallerTid.localeCompare(b.forfallerTid)
    })
  }
  if (sortering === 'prioritet') {
    const prio = { hog: 0, normal: 1, lag: 2 }
    return [...poster].sort((a, b) => (prio[a.prioritet] ?? 1) - (prio[b.prioritet] ?? 1))
  }
  return [...poster].sort((a, b) => Number(a.ordning) - Number(b.ordning))
}

// Raderna byggs om vid varje ändring. Kom ihåg vilken kontroll som hade
// fokus, så att den som arbetar med tangentbordet inte kastas ut ur listan.
function fokusILista() {
  const aktiv = document.activeElement
  const rad = aktiv?.closest?.('.uppgift-rad')
  if (!rad || !listaEl.contains(rad)) return null
  const rader = [...listaEl.querySelectorAll('.uppgift-rad')]
  return {
    id: rad.dataset.id,
    index: rader.indexOf(rad),
    kontroll: ['uppgift-kryss', 'uppgift-val', 'uppgift-kropp'].find((klass) => aktiv.classList.contains(klass)),
  }
}

function återställFokus(fokus) {
  if (!fokus?.kontroll) return
  const synliga = [...listaEl.querySelectorAll('.uppgift-rad')].filter((rad) => rad.checkVisibility())
  if (!synliga.length) {
    nyUppgift.focus()
    return
  }
  const rad = synliga.find((post) => post.dataset.id === fokus.id) ??
    synliga[Math.min(fokus.index, synliga.length - 1)]
  ;(rad.querySelector(`.${fokus.kontroll}`) ?? rad.querySelector('.uppgift-kryss')).focus()
}

function ritaUppgifter() {
  const fokus = fokusILista()
  listaEl.replaceChildren()
  const träffar = uppgifter.filter(sökTräff)
  öppnaVisade = sorteraÖppna(träffar.filter((task) => !task.klar))
  if (valda.size) {
    const synliga = new Set(öppnaVisade.map(task => task.id))
    for (const id of valda) if (!synliga.has(id)) valda.delete(id)
    uppdateraBulkrad()
  }
  const klara = träffar.filter((task) => task.klar)
  antalEl.textContent =
    `${öppnaVisade.length} ${öppnaVisade.length === 1 ? 'öppen' : 'öppna'}`

  if (!träffar.length) {
    ritaTomt(sökText || beroendefilter.value || prioritetsval || valdaEtiketter.size ? 'Inga uppgifter matchar sökningen.' : undefined)
    return
  }

  for (const task of öppnaVisade) listaEl.append(skapaRad(task))

  if (klara.length) {
    const detaljer = el('details', 'slutforda')
    detaljer.open = slutfördaÖppen
    detaljer.addEventListener('toggle', () => {
      slutfördaÖppen = detaljer.open
    })
    detaljer.append(el('summary', '', `Slutförda (${klara.length})`))
    for (const task of klara) detaljer.append(skapaRad(task))
    listaEl.append(detaljer)
  }

  if (!öppnaVisade.length && vy !== 'alla' && !vy.startsWith('lista:')) {
    listaEl.prepend(el('p', 'uppgift-klart', 'Allt är klart för den här vyn.'))
  }
  återställFokus(fokus)
}

function uppdateraBulkrad() {
  bulkRad.hidden = !valLäge || valda.size === 0
  bulkAntal.textContent = `${valda.size} ${valda.size === 1 ? 'vald' : 'valda'}`
}

function hittaTask(id) {
  return uppgifter.find((task) => task.id === id) ?? null
}

// Med behållFokus lämnas det fält användaren står i orört: ett svar från
// servern får inte skriva över det som hunnit skrivas under tiden.
function fyllDetalj(task, { behållFokus = false } = {}) {
  ritar = true
  const aktiv = behållFokus ? document.activeElement : null
  const sätt = (fält, värde) => {
    if (fält !== aktiv) fält.value = värde
  }
  detaljTom.hidden = true
  detaljInnehåll.hidden = false
  sätt(titelFält, task.titel)
  sätt(anteckningFält, task.anteckning ?? '')
  sätt(forfallerFält, task.forfaller ?? '')
  sätt(tidFält, task.forfallerTid ?? '')
  sätt(etiketterFält, etiketterAv(task).join(', '))
  sätt(paminnelseFält, task.paminnelse ? String(task.paminnelse.dagarInnan) : '')
  sätt(prioritetFält, task.prioritet ?? 'normal')
  sätt(upprepningFält, task.upprepning?.typ ?? '')
  sätt(intervallFält, task.upprepning?.intervall ?? 1)
  sätt(slutFält, task.upprepning?.slutDatum ?? '')
  visaSerie()
  sätt(listaFält, task.listaId)
  visaStatus(task)
  if (!aktiv || !ansvarigRot.contains(aktiv)) {
    ansvarigVäljare?.sätt(task.ansvarig
      ? [{
        id: task.ansvarig.id,
        typ: 'anvandare',
        namn: task.ansvarig.namn,
        epost: task.ansvarig.epost,
      }]
      : [])
  }
  renderDelmoment(task)
  visaBeroenden(task)
  ritar = false
}

const beroenden = document.querySelector('#beroenden')
const nyttBeroende = document.querySelector('#beroende-nytt')
const beroendeVal = document.querySelector('#beroende-val')
let valSerie = 0

const visaEfter = document.querySelector('#visa-efter')
const efterföljare = document.querySelector('#efterfoljare')
let följdSerie = 0

visaEfter.addEventListener('click', async () => {
  const id = valdId
  const serie = ++följdSerie
  efterföljare.textContent = 'Hämtar…'
  try {
    const { svar, data } = await api('/api/uppgifter?status=oppna')
    if (serie !== följdSerie || valdId !== id) return
    if (!svar.ok) return efterföljare.textContent = felmeddelande(svar, data)
    efterföljare.replaceChildren()
    for (const u of data.uppgifter) {
      if (!u.beroenden?.includes(id)) continue
      const andra = u.foregangare.filter(f => !f.klar && f.id !== id)
      const länk = el('a', '', u.titel)
      länk.href = '/uppgifter?uppgift=' + encodeURIComponent(u.id)
      const rad = el('p', '')
      rad.append(länk, andra.length ? ' · Väntar även på ' + andra.map(f => f.titel).join(', ') : ' · Kan börja')
      efterföljare.append(rad)
    }
    if (!efterföljare.childElementCount) efterföljare.textContent = 'Inga öppna uppgifter väntar på denna.'
  } catch {
    if (serie === följdSerie) efterföljare.textContent = 'Kunde inte läsa uppgifterna.'
  }
})

function visaBeroenden(task) {
  följdSerie++
  efterföljare.replaceChildren()
  visaEfter.hidden = task.klar
  valSerie++
  nyttBeroende.hidden = task.klar
  beroendeVal.hidden = true
  beroenden.replaceChildren()
  for (const före of task.foregangare ?? []) {
    const rad = el('div', 'beroende-rad')
    const text = el('span', 'delmoment-text', (före.klar ? 'Klar' : 'Öppen') + ' · ' + före.titel)
    const bort = el('button', 'beroende-ta-bort', '×')
    bort.type = 'button'
    bort.setAttribute('aria-label', 'Ta bort beroendet till ' + före.titel)
    bort.addEventListener('click', () => ändraBeroende(task.id, ids => ids.filter(id => id !== före.id)))
    rad.append(text, bort)
    beroenden.append(rad)
  }
}

nyttBeroende.addEventListener('click', async () => {
  const serie = ++valSerie
  try {
    const { svar, data } = await api('/api/uppgifter?status=oppna')
    const task = hittaTask(valdId)
    if (!task || serie !== valSerie) return
    if (!svar.ok) return besked.visa(felmeddelande(svar, data))
    const val = data.uppgifter.filter(u => u.id !== task.id && !task.beroenden?.includes(u.id))
    if (!val.length) return besked.visa('Det finns inga fler öppna uppgifter.')
    const namn = new Map(listor.map(l => [l.id, l.namn]))
    beroendeVal.replaceChildren(new Option('Välj uppgift…', ''))
    for (const u of val) beroendeVal.add(new Option(u.titel + ' · ' + namn.get(u.listaId), u.id))
    nyttBeroende.hidden = true
    beroendeVal.hidden = false
    beroendeVal.focus()
  } catch {
    besked.visa('Kunde inte läsa uppgifterna.')
  }
})

beroendeVal.addEventListener('change', () => {
  const före = beroendeVal.value
  if (före) ändraBeroende(valdId, ids => [...new Set([...ids, före])])
})

async function ändraBeroende(id, ändra) {
  spolaSparning()
  await skrivUppgift(id, task => ({ beroenden: ändra(task.beroenden ?? []) }))
  ritaUppgifter()
  if (valdId === id && hittaTask(id)) {
    visaBeroenden(hittaTask(id))
    if (!nyttBeroende.hidden) nyttBeroende.focus()
  }
}

function visaStatus(task) {
  metaFält.textContent = task.klar
    ? `Klar${task.klarDatum ? ` ${formateraDatum(task.klarDatum)}` : ''}`
    : 'Öppen'
}

const under = document.querySelector('#delmoment-under')
const vikta = new Set()

function markeraGren(lista, id, klar) {
  const gren = new Set([id])
  function följ(förälder) {
    for (const del of lista) {
      if (del.foralderId !== förälder || gren.has(del.id)) continue
      gren.add(del.id)
      följ(del.id)
    }
  }
  följ(id)
  return lista.map(d => gren.has(d.id) ? { ...d, klar } : d)
}

function renderDelmoment(task) {
  const aktiv = document.activeElement
  const fokusId = delmomentLista.contains(aktiv) ? aktiv.closest('.delmoment-rad')?.dataset.id : null
  const samma = under.dataset.uppgift === task.id
  const vald = samma ? under.value : ''
  if (!samma) {
    delmomentNytt.value = ''
    vikta.clear()
    under.dataset.uppgift = task.id
  }
  under.replaceChildren(new Option('Direkt under uppgiften', ''))
  delmomentLista.replaceChildren()
  const barn = new Map()
  for (const del of task.delmoment ?? []) {
    const id = del.foralderId ?? null
    if (!barn.has(id)) barn.set(id, [])
    barn.get(id).push(del)
  }
  function visa(del, nivå, dold) {
    under.add(new Option('· '.repeat(nivå) + del.text, del.id, false, vald === del.id))
    const egna = barn.get(del.id)
    if (!dold) {
      const rad = el('div', 'delmoment-rad')
      rad.dataset.id = del.id
      rad.style.paddingInlineStart = Math.min(nivå, 5) * 10 + 'px'
      const vik = el('button', 'delmoment-vik', vikta.has(del.id) ? '▸' : '▾')
      vik.hidden = !egna
      vik.type = 'button'
      vik.setAttribute('aria-expanded', String(!vikta.has(del.id)))
      vik.setAttribute('aria-label', 'Underuppgifter till ' + del.text)
      vik.addEventListener('click', () => {
        if (vikta.has(del.id)) vikta.delete(del.id)
        else vikta.add(del.id)
        renderDelmoment(hittaTask(task.id))
      })
      const kryss = document.createElement('input')
      kryss.type = 'checkbox'
      kryss.checked = del.klar
      kryss.setAttribute('aria-label', del.text + ', nivå ' + (nivå + 1))
      kryss.addEventListener('change', () => {
        const klar = kryss.checked
        sparaDelmoment(lista => markeraGren(lista, del.id, klar))
      })
      const text = el('span', del.klar ? 'delmoment-text klar' : 'delmoment-text', del.text)
      const taBort = el('button', 'delmoment-ta-bort', '×')
      taBort.type = 'button'
      taBort.setAttribute('aria-label', 'Ta bort ' + del.text + (egna ? ' och flytta upp barnen' : ''))
      taBort.addEventListener('click', () => {
        sparaDelmoment(lista => lista.filter(d => d.id !== del.id)
          .map(d => d.foralderId === del.id ? { ...d, foralderId: del.foralderId } : d))
      })
      rad.append(vik, kryss, text, taBort)
      delmomentLista.append(rad)
      if (del.id === fokusId) (aktiv.matches('.delmoment-vik') ? vik : kryss).focus()
    }
    egna?.forEach(b => visa(b, nivå + 1, dold || vikta.has(del.id)))
  }
  barn.get(null)?.forEach(del => visa(del, 0, false))
  under.hidden = !task.delmoment?.length
  if (fokusId && !delmomentLista.contains(document.activeElement)) delmomentNytt.focus()
}

// `ändra` får den senast sparade listan med delmoment och ger den nya. Då
// går inget förlorat om två ändringar görs tätt efter varandra.
async function sparaDelmoment(ändra) {
  const id = valdId
  if (!id) return
  const sparad = await skrivUppgift(
    id,
    (task) => ({ delmoment: ändra(task.delmoment ?? []) }),
    { felText: 'Kunde inte spara delmomentet.' },
  )
  if (!sparad) {
    if (valdId === id && hittaTask(id)) renderDelmoment(hittaTask(id))
    return false
  }
  ritaUppgifter()
  if (valdId === id) {
    visaStatus(sparad)
    visaBeroenden(sparad)
    renderDelmoment(sparad)
  }
  if (sparad.klar && (sparad.upprepning || (vy !== 'alla' && !vy.startsWith('lista:')))) {
    await laddaUppgifter({ tyst: true })
  }
  return true
}

delmomentForm.addEventListener('submit', async (händelse) => {
  händelse.preventDefault()
  const text = delmomentNytt.value.trim()
  if (!text || !hittaTask(valdId)) return
  const id = valdId
  const foralderId = under.value || null
  vikta.clear()
  delmomentNytt.value = ''
  const ok = await sparaDelmoment(lista => [...lista, { text, foralderId, klar: false }])
  if (!ok && id === valdId && !delmomentNytt.value) delmomentNytt.value = text
})

// Visar den valda uppgiften i listan och detaljpanelen, utan att röra historiken.
function visaVald() {
  const task = hittaTask(valdId)
  for (const rad of listaEl.querySelectorAll('.uppgift-rad')) {
    rad.classList.toggle('vald', rad.dataset.id === valdId)
  }
  if (!task) {
    valdId = null
    detaljTom.hidden = false
    detaljInnehåll.hidden = true
    detalj.classList.remove('öppen')
    return
  }
  fyllDetalj(task)
  detalj.classList.add('öppen')
}

// Användaren väljer en uppgift (eller ingen, med null).
function välj(id) {
  spolaSparning()
  valdId = hittaTask(id) ? id : null
  // Den första uppgiften som öppnas får ett eget steg i historiken, så att
  // bakåtknappen stänger panelen. Byten mellan uppgifter ersätter steget.
  if (valdId && !history.state?.uppgift) history.pushState({ uppgift: valdId }, '', adress())
  else synkaAdress()
  visaVald()
}

function stängDetalj() {
  spolaSparning()
  if (history.state?.uppgift && history.length > 1) {
    history.back()
    return
  }
  välj(null)
}

window.addEventListener('popstate', () => {
  spolaSparning()
  const mål = läsAdress()
  const nyVy = mål.vy !== vy
  vy = mål.vy
  valdId = mål.uppgift
  ritaListor()
  uppdateraVy()
  if (nyVy) laddaUppgifter()
  else visaVald()
})

function ersättTask(ny) {
  for (const u of uppgifter) {
    const före = u.foregangare?.find(f => f.id === ny.id)
    if (före) {
      före.klar = ny.klar
      före.titel = ny.titel
      if (u.id === valdId) visaBeroenden(u)
    }
  }
  const index = uppgifter.findIndex((task) => task.id === ny.id)
  if (index >= 0) uppgifter[index] = ny
  else uppgifter.push(ny)
}

function erbjudÅngra(text, post, ändring) {
  besked.visa(text, { text: 'Ångra', kör: async () => {
    try {
      const { svar, data } = ändring
        ? await api(`/api/uppgifter/uppgifter/${post.id}`, jsonKropp({ version: post.version, ...ändring }))
        : await api('/api/uppgifter/uppgifter', jsonKropp({ aterstallId: post.id, version: post.version }, 'POST'))
      if (!svar.ok) besked.visa(felmeddelande(svar, data))
      await laddaUppgifter({ tyst: true })
    } catch {
      besked.visa('Kunde inte ångra.')
    }
  } })
}

async function växlaKlar(id) {
  spolaSparning()
  const före = hittaTask(id)
  const sparad = await skrivUppgift(id, (task) => ({ klar: !task.klar }))
  if (!sparad) {
    // Kryssrutan ska visa det som faktiskt är sparat.
    ritaUppgifter()
    return
  }
  if (sparad.klar) erbjudÅngra('Uppgiften är klar', sparad, {
    klar: false,
    delmoment: före?.delmoment,
    angraNastaId: sparad.nastaId !== före?.nastaId ? sparad.nastaId : undefined,
  })
  else besked.dölj()
  // En återkommande uppgift kan ha fått en ny förekomst på servern, och i
  // de datumstyrda vyerna lämnar en avbockad uppgift listan.
  if (vy === 'idag' || vy === 'kommande' || vy === 'mina' || vy === 'paminnelser' || sparad.upprepning) {
    await laddaUppgifter({ tyst: true })
  } else {
    ritaUppgifter()
    if (valdId === id) fyllDetalj(sparad, { behållFokus: true })
  }
}

function läsFält() {
  return {
    titel: titelFält.value.trim(),
    anteckning: anteckningFält.value,
    forfaller: forfallerFält.value || null,
    forfallerTid: tidFält.value || null,
    etiketter: läsEtikettfält(),
    prioritet: prioritetFält.value,
    upprepning: upprepningFält.value,
    intervall: intervallFält.validity.valid ? intervallFält.valueAsNumber : null,
    slutDatum: slutFält.value || null,
    paminnelse: paminnelseFält.value ? { dagarInnan: Number(paminnelseFält.value) } : null,
    ansvarigId: ansvarigVäljare?.värdet()?.[0]?.id ?? null,
    listaId: listaFält.value,
  }
}

function ändringFrån(fält) {
  const { upprepning, intervall, slutDatum, ...övriga } = fält
  return (task) => ({
    ...övriga,
    titel: fält.titel || task.titel,
    listaId: fält.listaId || task.listaId,
    upprepning: upprepning ? {
      typ: upprepning,
      intervall: intervall ?? task.upprepning?.intervall ?? 1,
      slutDatum: slutDatum === undefined ? task.upprepning?.slutDatum : slutDatum,
    } : null,
  })
}

// Läser av fälten direkt och sparar dem för den uppgift som är vald just
// nu. Själva skrivningen kan ske senare (kön), även efter att en annan
// uppgift har valts.
function sparaDetalj({ slutspara = false } = {}) {
  clearTimeout(sparaTimer)
  sparaTimer = null
  if (ritar || !valdId) return Promise.resolve()
  const id = valdId
  const fält = läsFält()
  // Ett tomt titelfält mitt i en omskrivning sparas inte; övriga fält
  // sparas med den titel uppgiften redan har.
  if (!fält.titel && document.activeElement === titelFält) return Promise.resolve()
  return skrivUppgift(id, ändringFrån(fält), { slutspara }).then(async (sparad) => {
    if (!sparad) return
    if (vy.startsWith('lista:') && sparad.listaId !== aktivListaId()) {
      await laddaUppgifter({ tyst: true })
      besked.visa('Uppgiften flyttad till en annan lista.')
      return
    }
    ritaUppgifter()
    if (valdId === id) fyllDetalj(sparad, { behållFokus: true })
  })
}

function schemaläggSparning() {
  if (ritar) return
  clearTimeout(sparaTimer)
  sparaTimer = setTimeout(sparaDetalj, 500)
}

// Sparar genast det som väntar på fördröjningen, t.ex. innan en annan
// uppgift väljs eller sidan lämnas.
function spolaSparning(val = {}) {
  if (sparaTimer) sparaDetalj(val)
}

function filtreraFörVy(poster = uppgifter) {
  if (vy === 'paminnelser') return poster.filter(aktuellPåminnelse)
  if (vy === 'idag') {
    return poster.filter((task) =>
      !task.klar && task.forfaller && task.forfaller <= idag())
  }
  if (vy === 'kommande') {
    return poster.filter((task) =>
      !task.klar && task.forfaller && task.forfaller > idag())
  }
  if (vy === 'mina') {
    return poster.filter((task) => !task.klar && jag?.id && task.ansvarigId === jag.id)
  }
  return poster
}

// Med tyst behålls listan på skärmen medan den läses om, så att rullning
// och fokus inte går förlorade efter en egen ändring.
async function laddaUppgifter({ tyst = false } = {}) {
  const minSerie = ++laddSerie
  if (!tyst || !listaEl.querySelector('.uppgift-rad')) visaLaddning(listaEl, 'Läser uppgifter…')
  try {
    if (vy === 'mina') await jagKlar
    const fråga = new URLSearchParams()
    if (vy.startsWith('lista:')) fråga.set('lista', aktivListaId())
    fråga.set('status', vy === 'alla' || vy.startsWith('lista:') ? 'alla' : 'oppna')
    const { svar, data } = await api(`/api/uppgifter?${fråga}`)
    if (minSerie !== laddSerie) return
    if (!svar.ok) {
      visaFel(listaEl, felmeddelande(svar, data), { försök: laddaUppgifter })
      return
    }
    senastLaddad = Date.now()
    uppgifter = filtreraFörVy(data.uppgifter ?? [])
    if (!vy.startsWith('lista:')) visaPåminnelser(data.uppgifter ?? [])
    else hämtaPåminnelser()
    const hadeVald = Boolean(valdId)
    ritaUppgifter()
    // Mitt i en redigering får fälten stå kvar; annars fylls panelen om.
    if (tyst && valdId && hittaTask(valdId) && detalj.contains(document.activeElement)) {
      fyllDetalj(hittaTask(valdId), { behållFokus: true })
    } else {
      visaVald()
    }
    if (hadeVald && !valdId) synkaAdress()
  } catch {
    visaFel(listaEl, 'Kunde inte läsa uppgifterna.', { försök: laddaUppgifter })
  }
}

async function laddaListor() {
  const { svar, data } = await api('/api/uppgifter/listor')
  if (!svar.ok) throw new Error(felmeddelande(svar, data))
  listor = data.listor ?? []
  ritaListor()
}

snabbtillagg.addEventListener('submit', async (händelse) => {
  händelse.preventDefault()
  const rådata = nyUppgift.value.trim()
  if (!rådata) return
  const listaId = aktivListaId()
  if (!listaId) {
    besked.visa('Skapa en lista först.')
    return
  }
  const tolkat = tolkaSnabbdatum(rådata)
  const titel = tolkat.titel || rådata
  const förfaller = tolkat.förfaller ?? (vy === 'idag'
    ? idag()
    : vy === 'kommande'
      ? läggTillDagar(idag(), 1)
      : null)
  // Ett dubbelt Enter ska inte ge två likadana uppgifter.
  if (snabbtillagg.dataset.sparar) return
  snabbtillagg.dataset.sparar = '1'
  try {
    const { svar, data } = await api('/api/uppgifter/uppgifter', jsonKropp({
      listaId,
      titel,
      forfaller: förfaller ?? (vy === 'paminnelser' ? idag() : null),
      forfallerTid: tolkat.tid ?? null,
      // Etikettfiltret är ett urval: en ny uppgift får de valda etiketterna
      // så att den syns i samma vy som den skrevs i.
      etiketter: [...valdaEtiketter],
      prioritet: prioritetsval || 'normal',
      paminnelse: vy === 'paminnelser' ? { dagarInnan: 0 } : null,
      // I Tilldelade mig blir den som skriver ansvarig.
      ansvarigId: vy === 'mina' ? jag?.id ?? null : null,
    }, 'POST'))
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    nyUppgift.value = ''
    ersättTask(data.uppgift)
    const ny = data.uppgift
    if (vy === 'paminnelser' && ny.forfaller > idag()) {
      besked.visa('Påminnelsen visas på förfallodagen.')
    } else if (vy === 'idag' && ny.forfaller !== idag()) {
      besked.visa('Uppgiften sparades men ligger utanför I dag.')
    } else if (vy === 'kommande' && ny.forfaller <= idag()) {
      besked.visa('Uppgiften sparades men ligger i I dag.')
    }
    await laddaUppgifter({ tyst: true })
    välj(ny.id)
  } catch (fel) {
    console.error('uppgifter:', fel)
    besked.visa('Kunde inte skapa uppgiften.')
  } finally {
    delete snabbtillagg.dataset.sparar
  }
})

nyLista.addEventListener('click', async () => {
  const namn = await fråga({ titel: 'Ny lista', etikett: 'Namn på listan', bekräftaText: 'Skapa' })
  if (!namn || !namn.trim()) return
  try {
    const { svar, data } = await api('/api/uppgifter/listor', jsonKropp({
      namn: namn.trim(),
    }, 'POST'))
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    vy = `lista:${data.lista.id}`
    await laddaOmAllt()
  } catch {
    besked.visa('Kunde inte skapa listan.')
  }
})

listaBytNamn.addEventListener('click', async () => {
  const lista = listor.find((post) => post.id === aktivListaId())
  if (!lista || !vy.startsWith('lista:')) return
  const namn = await fråga({
    titel: 'Byt namn på listan',
    etikett: 'Namn på listan',
    standardvärde: lista.namn,
    bekräftaText: 'Spara',
  })
  if (!namn || namn === lista.namn) return
  if (await sparaLista(lista, { namn })) await laddaOmAllt()
})

listaArkivera.addEventListener('click', () => {
  const lista = listor.find((post) => post.id === aktivListaId())
  if (lista && vy.startsWith('lista:')) arkiveraLista(lista, !lista.arkiverad)
})

listaTaBort.addEventListener('click', async () => {
  const lista = listor.find((post) => post.id === aktivListaId())
  if (!lista || !vy.startsWith('lista:')) return
  const ok = await bekräfta({
    titel: 'Ta bort listan',
    text: `Ta bort listan ”${lista.namn}”? Det går inte att ångra.`,
  })
  if (!ok) return
  try {
    const { svar, data } = await api(`/api/uppgifter/listor/${lista.id}`, { method: 'DELETE' })
    if (svar.status === 409) {
      // Servern tar aldrig bort uppgifter i tysthet tillsammans med listan.
      besked.visa(/innehåller uppgifter/.test(data?.fel ?? '')
        ? 'Listan innehåller uppgifter. Flytta eller ta bort dem först, eller arkivera listan.'
        : felmeddelande(svar, data))
      return
    }
    if (!svar.ok && svar.status !== 404) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    vy = 'idag'
    await laddaOmAllt()
    besked.visa('Listan togs bort')
  } catch {
    besked.visa('Kunde inte ta bort listan.')
  }
})

visaArkiveradeKnapp.addEventListener('click', () => {
  visaArkiverade = !visaArkiverade
  ritaListor()
})

sokFält.addEventListener('input', () => {
  sökText = sokFält.value.trim().normalize().toLowerCase()
  ritaUppgifter()
  ritaEgnaVyer()
})

sorteringFält.addEventListener('change', () => {
  sortering = sorteringFält.value
  ritaUppgifter()
  ritaEgnaVyer()
})

valjFleraKnapp.addEventListener('click', () => {
  valLäge = !valLäge
  valjFleraKnapp.setAttribute('aria-pressed', String(valLäge))
  if (!valLäge) valda.clear()
  uppdateraBulkrad()
  ritaUppgifter()
})

bulkRensa.addEventListener('click', () => {
  valda.clear()
  uppdateraBulkrad()
  ritaUppgifter()
})

bulkKlara.addEventListener('click', async () => {
  const uppgiftsIder = [...valda]
  bulkKlara.disabled = true
  let antal = 0
  for (const id of uppgiftsIder) {
    if (await skrivUppgift(id, (task) => task.klar ? null : { klar: true })) antal += 1
  }
  bulkKlara.disabled = false
  valda.clear()
  valLäge = false
  valjFleraKnapp.setAttribute('aria-pressed', 'false')
  uppdateraBulkrad()
  // En omläsning i stället för en per uppgift.
  await laddaUppgifter({ tyst: true })
  if (antal) besked.visa(`${antal} ${antal === 1 ? 'uppgift markerad som klar' : 'uppgifter markerade som klara'}`)
})

for (const knapp of document.querySelectorAll('.uppgifter-nav [data-vy]')) {
  knapp.addEventListener('click', () => bytVy(knapp.dataset.vy))
}

detaljStäng.addEventListener('click', stängDetalj)

titelFält.addEventListener('input', schemaläggSparning)
titelFält.addEventListener('change', () => {
  const task = hittaTask(valdId)
  if (titelFält.value.trim() || !task) return
  titelFält.value = task.titel
  besked.visa('Uppgiften behöver en titel.')
})
anteckningFält.addEventListener('input', schemaläggSparning)
etiketterFält.addEventListener('input', schemaläggSparning)
etiketterFält.addEventListener('change', () => {
  // En ny etikett ska kunna väljas i filterraden utan omladdning.
  sparaDetalj()?.then(hämtaEtiketter)
})
forfallerFält.addEventListener('change', sparaDetalj)
tidFält.addEventListener('change', sparaDetalj)
paminnelseFält.addEventListener('change', sparaDetalj)
prioritetFält.addEventListener('change', sparaDetalj)
function visaSerie() {
  const typ = upprepningFält.value
  upprepningInfo.hidden = serieFält.hidden = !typ
  const enhet = { dag: 'dagar', vecka: 'veckor', manad: 'månader', ar: 'år' }
  document.querySelector('#intervall-enhet').textContent = typ ? `Intervall (${enhet[typ]})` : ''
}

slutFält.addEventListener('change', sparaDetalj)
intervallFält.addEventListener('change', () => {
  if (!intervallFält.reportValidity()) {
    intervallFält.value = hittaTask(valdId)?.upprepning?.intervall ?? 1
    return
  }
  sparaDetalj()
})
upprepningFält.addEventListener('change', () => {
  visaSerie()
  sparaDetalj()
})
listaFält.addEventListener('change', sparaDetalj)

taBortKnapp.addEventListener('click', async () => {
  const id = valdId
  if (!id) return
  const felFöre = skrivfel
  const ok = await bekräfta({ titel: 'Ta bort uppgift', text: 'Ta bort uppgiften?' })
  if (!ok) return
  spolaSparning()
  try {
    // Vänta in pågående sparningar så att de inte träffar en borttagen uppgift.
    await skrivKö
    // En konflikt har redan hämtat den andra flikens version. Den får
    // inte användas som om användaren godkänt att ta bort också den.
    if (skrivfel !== felFöre) return
    const post = hittaTask(id)
    if (!post) return
    const { svar, data } = await api(`/api/uppgifter/uppgifter/${id}`, {
      method: 'DELETE',
      headers: { 'if-match': `"${post.version}"` },
    })
    // 404: redan borttagen i en annan flik. Resultatet är detsamma.
    if (!svar.ok && svar.status !== 404) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    uppgifter = uppgifter.filter((task) => task.id !== id)
    if (valdId === id) välj(null)
    if (svar.ok) erbjudÅngra('Uppgiften togs bort', post)
    else besked.visa('Uppgiften var redan borttagen.')
    await laddaUppgifter({ tyst: true })
  } catch {
    besked.visa('Kunde inte ta bort uppgiften.')
  }
})

kopplaSnabbkommandon({
  n: () => nyUppgift.focus(),
  '/': () => nyUppgift.focus(),
  Escape: () => {
    if (valdId && !document.querySelector('dialog[open]')) stängDetalj()
  },
})

ansvarigVäljare = skapaPersonvaljare({
  element: document.querySelector('#uppgift-ansvarig'),
  flera: false,
  platshållare: 'Sök ansvarig',
  påÄndring: () => {
    if (!ritar) sparaDetalj()
  },
})

// Vem "jag" är behövs för Tilldelade mig. Vyn väntar in svaret om någon
// hinner välja den innan det har kommit.
const jagKlar = api('/api/autentisering/jag')
  .then(({ svar, data }) => {
    if (svar.ok) jag = data.anvandare
  })
  .catch(() => {})

async function start() {
  const mål = läsAdress()
  vy = mål.vy
  try {
    await laddaListor()
  } catch {
    visaFel(listaEl, 'Kunde inte läsa uppgifterna.', { försök: start })
    return
  }
  if (vy.startsWith('lista:') && !listor.some((lista) => lista.id === aktivListaId())) vy = 'idag'
  valdId = mål.uppgift
  ritaListor()
  uppdateraVy()
  await laddaUppgifter()
  if (mål.uppgift && !valdId && vy !== 'alla') {
    // Uppgiften hör inte hemma i vyn längre (t.ex. nytt datum): visa den i Alla.
    vy = 'alla'
    valdId = mål.uppgift
    ritaListor()
    uppdateraVy()
    await laddaUppgifter()
  }
  synkaAdress()
  await jagKlar
  läsEgnaVyer()
  ritaEgnaVyer()
  await hämtaEtiketter()
  återställUtkast()
}

// --- Utkast vid omladdning ------------------------------------------------
// En ändring som ännu väntar på att sparas när sidan lämnas skickas direkt,
// men webbläsaren får avbryta den sändningen. Därför läggs den också undan i
// fliken och sparas när sidan öppnas igen, om uppgiften inte har ändrats.

const UTKAST = 'ting-uppgift-utkast'

function sparaUtkast() {
  const task = hittaTask(valdId)
  if (!sparaTimer || !task || ritar) return
  try {
    sessionStorage.setItem(UTKAST, JSON.stringify({
      id: task.id,
      version: task.version,
      fält: läsFält(),
    }))
  } catch {
    // Utan lagring återstår den direkta sändningen.
  }
  spolaSparning({ slutspara: true })
}

async function återställUtkast() {
  let utkast = null
  try {
    utkast = JSON.parse(sessionStorage.getItem(UTKAST))
    sessionStorage.removeItem(UTKAST)
  } catch {
    return
  }
  const task = hittaTask(utkast?.id)
  if (!task || task.version !== utkast.version || typeof utkast.fält !== 'object' || !utkast.fält) return
  const sparad = await skrivUppgift(task.id, ändringFrån(utkast.fält))
  if (!sparad) return
  ritaUppgifter()
  if (valdId === sparad.id) fyllDetalj(sparad, { behållFokus: true })
}

// --- Färsk lista och sparning när sidan lämnas ---------------------------

// När fönstret får fokus igen läses listan om, så att ändringar från andra
// flikar och personer syns utan omladdning. Inte mitt i en redigering.
function läsOmVidFokus() {
  if (document.visibilityState !== 'visible') return
  if (sparaTimer || document.querySelector('dialog[open]')) return
  if (detalj.contains(document.activeElement) || Date.now() - senastLaddad < 1000) return
  senastLaddad = Date.now()
  laddaListor()
    .then(() => {
      if (vy.startsWith('lista:') && !listor.some((lista) => lista.id === aktivListaId())) {
        vy = 'idag'
        ritaListor()
      }
      uppdateraVy()
      return laddaUppgifter({ tyst: true })
    })
    .catch(() => {})
}

window.addEventListener('focus', läsOmVidFokus)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') spolaSparning({ slutspara: true })
  else läsOmVidFokus()
})
// Omladdning eller stängd flik mitt i en redigering.
window.addEventListener('pagehide', sparaUtkast)

// --- Egna vyer ----------------------------------------------------------
// Ett sparat urval: grundvy, etiketter, prioritet, fritext och sortering.
// Vyerna ligger i webbläsaren per konto, som genvägarna på startsidan, och
// kräver därför inget beslut om vad som ska delas i arbetsytan.

function vynyckel() {
  return `ting-uppgiftsvyer:${jag?.id ?? 'okand'}`
}

function läsEgnaVyer() {
  try {
    const sparat = JSON.parse(localStorage.getItem(vynyckel()))
    egnaVyer = Array.isArray(sparat)
      ? sparat.filter((post) => post && typeof post.namn === 'string').slice(0, 20)
      : []
  } catch {
    egnaVyer = []
  }
}

function sparaEgnaVyer() {
  try {
    localStorage.setItem(vynyckel(), JSON.stringify(egnaVyer))
    return true
  } catch {
    return false
  }
}

function aktuelltUrval() {
  return {
    vy: FASTA_VYER.includes(vy) ? vy : 'alla',
    etiketter: [...valdaEtiketter],
    prioritet: prioritetsval,
    beroende: beroendefilter.value,
    sok: sökText,
    sortering,
  }
}

function sammaUrval(a, b) {
  return a.sortering === (b.sortering ?? 'manuell') && a.beroende === (b.beroende ?? '') &&
    a.vy === b.vy && a.prioritet === (b.prioritet ?? '') && a.sok === (b.sok ?? '') &&
    [...a.etiketter].sort().join('\u0000') === [...(b.etiketter ?? [])].sort().join('\u0000')
}

function urvalstext(urval) {
  const delar = [vyEtikett(urval.vy)]
  if (urval.etiketter?.length) delar.push(urval.etiketter.join(', '))
  if (urval.prioritet) delar.push({ hog: 'hög', normal: 'normal', lag: 'låg' }[urval.prioritet] + ' prioritet')
  if (urval.beroende) delar.push(urval.beroende === 'vantar' ? 'väntar på andra' : 'kan påbörjas')
  if (urval.sok) delar.push(`”${urval.sok}”`)
  return delar.join(' · ')
}

function vyEtikett(namn) {
  return {
    idag: 'I dag', kommande: 'Kommande', mina: 'Tilldelade mig',
    paminnelser: 'Påminnelser', alla: 'Alla',
  }[namn] ?? 'Alla'
}

function ritaEgnaVyer() {
  egnaVyerEl.replaceChildren()
  egnaVyerTom.hidden = egnaVyer.length > 0
  const nu = aktuelltUrval()
  for (const egen of egnaVyer) {
    const aktiv = sammaUrval(nu, egen)
    const knapp = el('button', `nav-val${aktiv ? ' aktiv' : ''}`)
    knapp.type = 'button'
    knapp.append(el('span', 'listnamn', egen.namn))
    knapp.title = urvalstext(egen)
    knapp.setAttribute('aria-pressed', String(aktiv))
    knapp.addEventListener('click', () => användEgenVy(egen))
    const bort = el('button', 'lista-arkiv', '×')
    bort.type = 'button'
    bort.title = `Ta bort vyn ${egen.namn}`
    bort.setAttribute('aria-label', bort.title)
    bort.addEventListener('click', () => {
      egnaVyer = egnaVyer.filter((post) => post !== egen)
      if (!sparaEgnaVyer()) besked.visa('Vyn togs bort bara på den här sidan.')
      ritaEgnaVyer()
    })
    const rad = el('div', 'listrad')
    rad.append(knapp, bort)
    egnaVyerEl.append(rad)
  }
}

async function användEgenVy(egen) {
  valdaEtiketter = new Set(egen.etiketter ?? [])
  prioritetsval = egen.prioritet ?? ''
  prioritetsfilter.value = prioritetsval
  beroendefilter.value = egen.beroende ?? ''
  sökText = egen.sok ?? ''
  sokFält.value = sökText
  sortering = egen.sortering ?? 'manuell'
  sorteringFält.value = sortering
  ritaEtikettfilter()
  await bytVy(egen.vy ?? 'alla')
  ritaEgnaVyer()
}

sparaVyKnapp.addEventListener('click', async () => {
  const urval = aktuelltUrval()
  if (egnaVyer.length >= 20) {
    besked.visa('Du kan spara högst tjugo egna vyer. Ta bort en först.')
    return
  }
  const namn = await fråga({
    titel: 'Spara vyn',
    etikett: `Namn på vyn (${urvalstext(urval)})`,
    bekräftaText: 'Spara',
  })
  if (!namn || !namn.trim()) return
  egnaVyer = [...egnaVyer.filter((post) => post.namn !== namn.trim()), { namn: namn.trim(), ...urval }]
  besked.visa(sparaEgnaVyer() ? 'Vyn sparades' : 'Vyn gäller bara på den här sidan.')
  ritaEgnaVyer()
})

beroendefilter.addEventListener('change', () => {
  ritaUppgifter()
  ritaEgnaVyer()
})

prioritetsfilter.addEventListener('change', () => {
  prioritetsval = prioritetsfilter.value
  ritaUppgifter()
  ritaEgnaVyer()
})

// --- Påminnelser -------------------------------------------------------
// Samla alla påminnelser, även missade och sådana som ligger utanför aktuell vy.
// Notiser är ett frivilligt komplement medan sidan körs.
const notiser = document.querySelector('#notiser')
const påminnelseKnapp = document.querySelector('[data-vy="paminnelser"]')
const nyckel = 'ting-uppgifter-notiser'
let påminnelser = new Map()
let notiserPå = false
let senasteKontroll = 0

function klockan() {
  const nu = new Date()
  return `${String(nu.getHours()).padStart(2, '0')}:${String(nu.getMinutes()).padStart(2, '0')}`
}

function aktuellPåminnelse(task) {
  if (task.klar || !task.forfaller || !task.paminnelse) return false
  const dag = läggTillDagar(task.forfaller, -task.paminnelse.dagarInnan)
  if (idag() < dag) return false
  // En påminnelse samma dag som ett klockslag väntar till klockslaget.
  if (task.paminnelse.dagarInnan === 0 && task.forfallerTid && task.forfaller === idag()) {
    return klockan() >= task.forfallerTid
  }
  return true
}

function uppdateraPåminnelse(task) {
  senasteKontroll++
  if (aktuellPåminnelse(task) && !listor.find(l => l.id === task.listaId)?.arkiverad) påminnelser.set(task.id, task)
  else påminnelser.delete(task.id)
  visaAntal()
}

function visaPåminnelser(poster) {
  senasteKontroll++
  påminnelser = new Map(poster.filter(aktuellPåminnelse).map(task => [task.id, task]))
  visaAntal()
}

function visaAntal() {
  const antal = påminnelser.size
  påminnelseKnapp.textContent = antal ? `Påminnelser (${antal})` : 'Påminnelser'
  if (antal && notiserPå) skickaNotis()
}

async function hämtaPåminnelser() {
  const serie = ++senasteKontroll
  try {
    const { svar, data } = await api('/api/uppgifter?status=oppna')
    if (svar.ok && serie === senasteKontroll) visaPåminnelser(data.uppgifter)
  } catch {
    // Behåll senaste antalet tills kontakten återkommer.
  }
}

async function skickaNotis() {
  const ids = [...påminnelser.values()].map(task => task.id + task.forfaller).sort()
  const värde = [idag(), ...ids].join(',')
  try {
    if (localStorage.getItem(nyckel + '-visat') === värde) return
    const text = ids.length === 1 ? 'En aktuell påminnelse' : `${ids.length} aktuella påminnelser`
    const val = { body: text, tag: nyckel }
    const registrering = await navigator.serviceWorker?.getRegistration()
    if (registrering?.active) await registrering.showNotification('ting · Uppgifter', val)
    else new Notification('ting · Uppgifter', val)
    localStorage.setItem(nyckel + '-visat', värde)
  } catch {
    notiserPå = false
    visaNotisval()
    besked.visa('Kunde inte visa notiser. Se Påminnelser i Uppgifter.')
  }
}

function visaNotisval() {
  notiser.hidden = !window.Notification
  notiser.textContent = notiserPå ? 'Stäng av notiser' : 'Slå på notiser'
}

notiser.addEventListener('click', async () => {
  try {
    if (!notiserPå && await Notification.requestPermission() !== 'granted') {
      besked.visa('Notiser tillåts inte i webbläsaren.')
      return
    }
    localStorage.setItem(nyckel, notiserPå ? 'av' : 'på')
    notiserPå = !notiserPå
    visaNotisval()
    visaAntal()
  } catch {
    besked.visa('Kunde inte ändra inställningen för notiser.')
  }
})

try {
  notiserPå = window.Notification?.permission === 'granted' && localStorage.getItem(nyckel) === 'på'
} catch {
  // Notiser förblir avstängda utan lagring.
}
visaNotisval()
setInterval(hämtaPåminnelser, 60_000)
start()
initieraAI({ app: 'uppgifter' })

// Behåll markör och osparade fält när den lokala posten får ett server-id.
document.addEventListener('lokalt-sparad', ({ detail }) => {
  const post = hittaTask(detail.lokaltId)
  if (!post || post.version !== detail.lokalVersion) return
  post.id = detail.serverId
  post.version = detail.version
  if (valdId === detail.lokaltId) {
    valdId = post.id
    synkaAdress()
  }
  ritaUppgifter()
})
