import { api, jsonKropp, felmeddelande } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { skapaBesked } from '../kontor/besked.js'
import { visaLaddning, visaTomt, visaFel } from '../kontor/tillstand.js'
import { skapaPersonvaljare } from '../kontor/personvaljare.js'
import { kopplaSnabbkommandon } from '../kontor/snabbkommandon.js'
import { idag, läggTillDagar, veckodag, formateraDatum } from '../kontor/tid.js'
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
const listaFält = document.querySelector('#uppgift-lista')
const metaFält = document.querySelector('#uppgift-meta')
const taBortKnapp = document.querySelector('#uppgift-ta-bort')
const detalj = document.querySelector('#detalj')
const detaljStäng = document.querySelector('#detalj-stang')
const besked = skapaBesked(document.querySelector('#besked'))
const delmomentLista = document.querySelector('#delmoment-lista')
const delmomentForm = document.querySelector('#delmoment-form')
const delmomentNytt = document.querySelector('#delmoment-nytt')
const visaArkiveradeKnapp = document.querySelector('#visa-arkiverade')
const valjFleraKnapp = document.querySelector('#valjflera-knapp')
const bulkRad = document.querySelector('#bulk')
const bulkAntal = document.querySelector('#bulk-antal')
const bulkKlara = document.querySelector('#bulk-klara')
const bulkRensa = document.querySelector('#bulk-rensa')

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
const valda = new Set()

function el(tagg, klass = '', text = '') {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text) nod.textContent = text
  return nod
}

function aktivListaId() {
  if (vy.startsWith('lista:')) return vy.slice('lista:'.length)
  return listor[0]?.id ?? null
}

function vyNamn() {
  if (vy === 'idag') return 'I dag'
  if (vy === 'kommande') return 'Kommande'
  if (vy === 'alla') return 'Alla'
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
    knapp.addEventListener('click', () => {
      vy = `lista:${lista.id}`
      for (const annan of document.querySelectorAll('.uppgifter-nav .nav-val')) {
        annan.classList.toggle('aktiv', annan === knapp)
      }
      uppdateraVy()
      laddaUppgifter()
    })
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
    arkivKnapp.addEventListener('click', (händelse) => {
      händelse.stopPropagation()
      arkiveraLista(lista, !lista.arkiverad)
    })
    knapp.append(arkivKnapp)

    listorEl.append(knapp)
  }
  for (const knapp of document.querySelectorAll('.uppgifter-nav [data-vy]')) {
    knapp.classList.toggle('aktiv', knapp.dataset.vy === vy)
  }

  listaFält.replaceChildren()
  for (const lista of listor.filter((lista) => !lista.arkiverad)) {
    const option = el('option', '', lista.namn)
    option.value = lista.id
    listaFält.append(option)
  }
}

async function arkiveraLista(lista, arkiverad) {
  if (arkiverad && listor.filter((l) => !l.arkiverad).length <= 1) {
    besked.visa('Du kan inte arkivera den sista listan.')
    return
  }
  const { svar, data } = await api(`/api/uppgifter/listor/${lista.id}`, jsonKropp({
    version: lista.version,
    namn: lista.namn,
    farg: lista.farg,
    ordning: lista.ordning,
    arkiverad,
  }))
  if (!svar.ok) {
    besked.visa(felmeddelande(svar, data))
    return
  }
  if (arkiverad && vy === `lista:${lista.id}`) vy = 'idag'
  await laddaListor()
  uppdateraVy()
  await laddaUppgifter()
}

async function flyttaTillLista(taskId, listaId) {
  const task = hittaTask(taskId)
  if (!task || task.listaId === listaId) return
  try {
    const { svar, data } = await api(`/api/uppgifter/uppgifter/${task.id}`, jsonKropp({
      version: task.version,
      listaId,
      titel: task.titel,
    }))
    if (svar.status === 409) {
      besked.visa('Uppgiften har ändrats i en annan flik.')
      await laddaUppgifter()
      return
    }
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    ersättTask(data.uppgift)
    await laddaUppgifter()
    besked.visa('Uppgiften flyttad till en annan lista.')
  } catch {
    besked.visa('Kunde inte flytta uppgiften.')
  }
}

function uppdateraVy() {
  vyTitel.textContent = vyNamn()
}

function ritaTomt(text = 'Skriv en uppgift i fältet ovan och välj Lägg till.') {
  visaTomt(listaEl, 'Inga uppgifter', text)
  antalEl.textContent = ''
}

function kanDras() {
  return sortering === 'manuell' && !sökText && !valLäge
}

async function omorndaUppgifter(dragId, släppId) {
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
    try {
      const { svar, data } = await api(`/api/uppgifter/uppgifter/${task.id}`, jsonKropp({
        version: task.version,
        listaId: task.listaId,
        titel: task.titel,
        ordning: task.ordning,
      }))
      if (svar.ok) ersättTask(data.uppgift)
    } catch {
      // Lämnas som den visuella ordningen tills nästa omladdning.
    }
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
      if (dragId) omorndaUppgifter(dragId, task.id)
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
  kryss.addEventListener('change', () => växlaKlar(task))

  const kropp = el('button', 'uppgift-kropp')
  kropp.type = 'button'
  const titel = el('span', 'uppgift-titel', task.titel)
  kropp.append(titel)
  const meta = el('span', 'uppgift-radmeta')
  if (task.forfaller) {
    const datum = el('span', `uppgift-datum ${datumFärg(task)}`.trim(),
      formateraDatum(task.forfaller, { kort: true }))
    meta.append(datum)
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
  if (task.prioritet === 'hog') meta.append(el('span', 'uppgift-prioritet', 'Hög'))
  kropp.append(meta)
  kropp.addEventListener('click', () => välj(task.id))

  rad.append(kryss, kropp)
  return rad
}

function sökTräff(task) {
  if (!sökText) return true
  const text = `${task.titel} ${task.anteckning ?? ''}`.toLowerCase()
  return text.includes(sökText)
}

function sorteraÖppna(poster) {
  if (sortering === 'datum') {
    return [...poster].sort((a, b) => {
      if (a.forfaller === b.forfaller) return 0
      if (!a.forfaller) return 1
      if (!b.forfaller) return -1
      return a.forfaller.localeCompare(b.forfaller)
    })
  }
  if (sortering === 'prioritet') {
    const prio = { hog: 0, normal: 1, lag: 2 }
    return [...poster].sort((a, b) => (prio[a.prioritet] ?? 1) - (prio[b.prioritet] ?? 1))
  }
  return [...poster].sort((a, b) => Number(a.ordning) - Number(b.ordning))
}

function ritaUppgifter() {
  listaEl.replaceChildren()
  const träffar = uppgifter.filter(sökTräff)
  öppnaVisade = sorteraÖppna(träffar.filter((task) => !task.klar))
  const klara = träffar.filter((task) => task.klar)
  antalEl.textContent =
    `${öppnaVisade.length} ${öppnaVisade.length === 1 ? 'öppen' : 'öppna'}`

  if (!träffar.length) {
    ritaTomt(sökText ? 'Inga uppgifter matchar sökningen.' : undefined)
    return
  }

  for (const task of öppnaVisade) listaEl.append(skapaRad(task))

  if (klara.length) {
    const detaljer = el('details', 'slutforda')
    detaljer.open = false
    detaljer.append(el('summary', '', `Slutförda (${klara.length})`))
    for (const task of klara) detaljer.append(skapaRad(task))
    listaEl.append(detaljer)
  }

  if (!öppnaVisade.length && vy !== 'alla' && !vy.startsWith('lista:')) {
    listaEl.prepend(el('p', 'uppgift-klart', 'Allt är klart för den här vyn.'))
  }
}

function uppdateraBulkrad() {
  bulkRad.hidden = !valLäge || valda.size === 0
  bulkAntal.textContent = `${valda.size} ${valda.size === 1 ? 'vald' : 'valda'}`
}

function hittaTask(id) {
  return uppgifter.find((task) => task.id === id) ?? null
}

function fyllDetalj(task) {
  ritar = true
  detaljTom.hidden = true
  detaljInnehåll.hidden = false
  titelFält.value = task.titel
  anteckningFält.value = task.anteckning ?? ''
  forfallerFält.value = task.forfaller ?? ''
  paminnelseFält.value = task.paminnelse ? String(task.paminnelse.dagarInnan) : ''
  prioritetFält.value = task.prioritet ?? 'normal'
  upprepningFält.value = task.upprepning?.typ ?? ''
  upprepningInfo.hidden = !task.upprepning
  listaFält.value = task.listaId
  metaFält.textContent = task.klar
    ? `Klar${task.klarDatum ? ` ${formateraDatum(task.klarDatum)}` : ''}`
    : 'Öppen'
  ansvarigVäljare?.sätt(task.ansvarig
    ? [{
      id: task.ansvarig.id,
      typ: 'anvandare',
      namn: task.ansvarig.namn,
      epost: task.ansvarig.epost,
    }]
    : [])
  renderDelmoment(task)
  ritar = false
}

function renderDelmoment(task) {
  delmomentLista.replaceChildren()
  const delmoment = task.delmoment ?? []
  for (const del of delmoment) {
    const rad = el('div', 'delmoment-rad')
    const kryss = document.createElement('input')
    kryss.type = 'checkbox'
    kryss.checked = del.klar === true
    kryss.setAttribute('aria-label', del.text)
    kryss.addEventListener('change', () => {
      sparaDelmoment(delmoment.map((d) => d.id === del.id ? { ...d, klar: kryss.checked } : d))
    })
    const text = el('span', del.klar ? 'delmoment-text klar' : 'delmoment-text', del.text)
    const taBort = el('button', 'delmoment-ta-bort', '×')
    taBort.type = 'button'
    taBort.setAttribute('aria-label', `Ta bort delmomentet ${del.text}`)
    taBort.addEventListener('click', () => {
      sparaDelmoment(delmoment.filter((d) => d.id !== del.id))
    })
    rad.append(kryss, text, taBort)
    delmomentLista.append(rad)
  }
}

async function sparaDelmoment(nyttDelmoment) {
  const task = hittaTask(valdId)
  if (!task) return
  try {
    const { svar, data } = await api(`/api/uppgifter/uppgifter/${task.id}`, jsonKropp({
      version: task.version,
      listaId: task.listaId,
      titel: task.titel,
      delmoment: nyttDelmoment,
    }))
    if (svar.status === 409) {
      besked.visa('Uppgiften har ändrats i en annan flik.')
      await laddaUppgifter()
      return
    }
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    ersättTask(data.uppgift)
    renderDelmoment(data.uppgift)
    ritaUppgifter()
  } catch {
    besked.visa('Kunde inte spara delmomentet.')
  }
}

delmomentForm.addEventListener('submit', (händelse) => {
  händelse.preventDefault()
  const text = delmomentNytt.value.trim()
  const task = hittaTask(valdId)
  if (!text || !task) return
  delmomentNytt.value = ''
  sparaDelmoment([...(task.delmoment ?? []), { text, klar: false }])
})

function välj(id) {
  valdId = id
  const task = hittaTask(id)
  for (const rad of listaEl.querySelectorAll('.uppgift-rad')) {
    rad.classList.toggle('vald', rad.dataset.id === id)
  }
  if (!task) {
    detaljTom.hidden = false
    detaljInnehåll.hidden = true
    detalj.classList.remove('öppen')
    return
  }
  fyllDetalj(task)
  detalj.classList.add('öppen')
}

function ersättTask(ny) {
  const index = uppgifter.findIndex((task) => task.id === ny.id)
  if (index >= 0) uppgifter[index] = ny
  else uppgifter.push(ny)
}

async function växlaKlar(task) {
  try {
    const { svar, data } = await api(`/api/uppgifter/uppgifter/${task.id}`, jsonKropp({
      version: task.version,
      listaId: task.listaId,
      titel: task.titel,
      klar: !task.klar,
    }))
    if (svar.status === 409) {
      besked.visa('Uppgiften har ändrats i en annan flik.')
      await laddaUppgifter()
      return
    }
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    ersättTask(data.uppgift)
    // En återkommande uppgift kan ha fått en ny systerinstans på servern -
    // ladda om listan istället för att bara patcha den enskilda uppgiften.
    if (vy === 'idag' || vy === 'kommande' || task.upprepning) {
      await laddaUppgifter()
    } else {
      ritaUppgifter()
      if (valdId === task.id) fyllDetalj(data.uppgift)
    }
  } catch {
    besked.visa('Kunde inte spara uppgiften.')
  }
}

async function sparaDetalj() {
  if (ritar || !valdId) return
  const task = hittaTask(valdId)
  if (!task) return
  const titel = titelFält.value.trim()
  if (!titel) return
  const ansvarig = ansvarigVäljare?.värdet()?.[0] ?? null
  try {
    const { svar, data } = await api(`/api/uppgifter/uppgifter/${task.id}`, jsonKropp({
      version: task.version,
      listaId: listaFält.value || task.listaId,
      titel,
      anteckning: anteckningFält.value,
      forfaller: forfallerFält.value || null,
      prioritet: prioritetFält.value,
      upprepning: upprepningFält.value ? { typ: upprepningFält.value } : null,
      paminnelse: paminnelseFält.value ? { dagarInnan: Number(paminnelseFält.value) } : null,
      ansvarigId: ansvarig?.id ?? null,
    }))
    if (svar.status === 409) {
      besked.visa('Uppgiften har ändrats i en annan flik.')
      await laddaUppgifter()
      return
    }
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    ersättTask(data.uppgift)
    ritaUppgifter()
    fyllDetalj(data.uppgift)
  } catch {
    besked.visa('Kunde inte spara uppgiften.')
  }
}

function schemaläggSparning() {
  if (ritar) return
  clearTimeout(sparaTimer)
  sparaTimer = setTimeout(sparaDetalj, 500)
}

function filtreraFörVy(poster = uppgifter) {
  if (vy === 'idag') {
    return poster.filter((task) =>
      !task.klar && task.forfaller && task.forfaller <= idag())
  }
  if (vy === 'kommande') {
    return poster.filter((task) =>
      !task.klar && task.forfaller && task.forfaller > idag())
  }
  return poster
}

async function laddaUppgifter() {
  const minSerie = ++laddSerie
  visaLaddning(listaEl, 'Läser uppgifter…')
  try {
    const fråga = new URLSearchParams()
    if (vy.startsWith('lista:')) fråga.set('lista', aktivListaId())
    fråga.set('status', vy === 'alla' || vy.startsWith('lista:') ? 'alla' : 'oppna')
    const { svar, data } = await api(`/api/uppgifter?${fråga}`)
    if (minSerie !== laddSerie) return
    if (!svar.ok) {
      visaFel(listaEl, felmeddelande(svar, data), { försök: laddaUppgifter })
      return
    }
    uppgifter = filtreraFörVy(data.uppgifter ?? [])
    if (valdId && !hittaTask(valdId)) valdId = null
    ritaUppgifter()
    if (valdId) välj(valdId)
    else {
      detaljTom.hidden = false
      detaljInnehåll.hidden = true
    }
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

async function ladda() {
  try {
    await laddaListor()
    uppdateraVy()
    await laddaUppgifter()
  } catch {
    visaFel(listaEl, 'Kunde inte läsa uppgifterna.', { försök: ladda })
  }
}

const VECKODAGSNAMN_TILL_NUMMER = {
  måndag: 1, tisdag: 2, onsdag: 3, torsdag: 4, fredag: 5, lördag: 6, söndag: 7,
}

// Tolkar enkla svenska datumfraser i en snabbtillagd uppgiftstitel och
// returnerar titeln utan frasen plus det tolkade förfallodatumet (eller null).
function tolkaSnabbdatum(text) {
  const idagMatch = text.match(/\bidag\b/i)
  if (idagMatch) {
    return { titel: städaBortFras(text, idagMatch), förfaller: idag() }
  }
  const imorgonMatch = text.match(/\bimorgon\b/i)
  if (imorgonMatch) {
    return { titel: städaBortFras(text, imorgonMatch), förfaller: läggTillDagar(idag(), 1) }
  }
  const omDagarMatch = text.match(/\bom (\d+) dagar?\b/i)
  if (omDagarMatch) {
    return {
      titel: städaBortFras(text, omDagarMatch),
      förfaller: läggTillDagar(idag(), Number(omDagarMatch[1])),
    }
  }
  const omVeckaMatch = text.match(/\bom en vecka\b/i)
  if (omVeckaMatch) {
    return { titel: städaBortFras(text, omVeckaMatch), förfaller: läggTillDagar(idag(), 7) }
  }
  const veckodagMatch = text.match(/\bpå (måndag|tisdag|onsdag|torsdag|fredag|lördag|söndag)\b/i)
  if (veckodagMatch) {
    const mål = VECKODAGSNAMN_TILL_NUMMER[veckodagMatch[1].toLowerCase()]
    let datum = idag()
    for (let steg = 1; steg <= 7; steg += 1) {
      datum = läggTillDagar(idag(), steg)
      if (veckodag(datum) === mål) break
    }
    return { titel: städaBortFras(text, veckodagMatch), förfaller: datum }
  }
  return { titel: text, förfaller: null }
}

function städaBortFras(text, match) {
  return (text.slice(0, match.index) + text.slice(match.index + match[0].length))
    .replace(/\s+/g, ' ')
    .trim()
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
  try {
    const { svar, data } = await api('/api/uppgifter/uppgifter', jsonKropp({
      listaId,
      titel,
      forfaller: förfaller,
    }, 'POST'))
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    nyUppgift.value = ''
    ersättTask(data.uppgift)
    if (vy === 'idag' && data.uppgift.forfaller !== idag()) {
      besked.visa('Uppgiften sparades men ligger utanför I dag.')
    }
    await laddaUppgifter()
    välj(data.uppgift.id)
  } catch (fel) {
    console.error('uppgifter:', fel)
    besked.visa('Kunde inte skapa uppgiften.')
  }
})

nyLista.addEventListener('click', async () => {
  const namn = await fråga({ titel: 'Ny lista', etikett: 'Namn på listan', bekräftaText: 'Skapa' })
  if (!namn || !namn.trim()) return
  const { svar, data } = await api('/api/uppgifter/listor', jsonKropp({
    namn: namn.trim(),
  }, 'POST'))
  if (!svar.ok) {
    besked.visa(felmeddelande(svar, data))
    return
  }
  await laddaListor()
  vy = `lista:${data.lista.id}`
  ritaListor()
  uppdateraVy()
  await laddaUppgifter()
})

visaArkiveradeKnapp.addEventListener('click', () => {
  visaArkiverade = !visaArkiverade
  ritaListor()
})

sokFält.addEventListener('input', () => {
  sökText = sokFält.value.trim().toLowerCase()
  ritaUppgifter()
})

sorteringFält.addEventListener('change', () => {
  sortering = sorteringFält.value
  ritaUppgifter()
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
  for (const id of uppgiftsIder) {
    const task = hittaTask(id)
    if (task && !task.klar) await växlaKlar(task)
  }
  valda.clear()
  valLäge = false
  valjFleraKnapp.setAttribute('aria-pressed', 'false')
  uppdateraBulkrad()
  ritaUppgifter()
  besked.visa(`${uppgiftsIder.length} ${uppgiftsIder.length === 1 ? 'uppgift' : 'uppgifter'} markerade som klara`)
})

for (const knapp of document.querySelectorAll('.uppgifter-nav [data-vy]')) {
  knapp.addEventListener('click', () => {
    vy = knapp.dataset.vy
    ritaListor()
    uppdateraVy()
    laddaUppgifter()
  })
}

detaljStäng.addEventListener('click', () => detalj.classList.remove('öppen'))

titelFält.addEventListener('input', schemaläggSparning)
anteckningFält.addEventListener('input', schemaläggSparning)
forfallerFält.addEventListener('change', sparaDetalj)
paminnelseFält.addEventListener('change', sparaDetalj)
prioritetFält.addEventListener('change', sparaDetalj)
upprepningFält.addEventListener('change', () => {
  upprepningInfo.hidden = !upprepningFält.value
  sparaDetalj()
})
listaFält.addEventListener('change', sparaDetalj)

taBortKnapp.addEventListener('click', async () => {
  if (!valdId) return
  const ok = await bekräfta({ titel: 'Ta bort uppgift', text: 'Ta bort uppgiften?' })
  if (!ok) return
  const { svar, data } = await api(`/api/uppgifter/uppgifter/${valdId}`, {
    method: 'DELETE',
  })
  if (!svar.ok && svar.status !== 204) {
    besked.visa(felmeddelande(svar, data))
    return
  }
  valdId = null
  detaljTom.hidden = false
  detaljInnehåll.hidden = true
  besked.visa('Uppgiften togs bort')
  await laddaUppgifter()
})

kopplaSnabbkommandon({
  n: () => nyUppgift.focus(),
  '/': () => nyUppgift.focus(),
})

ansvarigVäljare = skapaPersonvaljare({
  element: document.querySelector('#uppgift-ansvarig'),
  flera: false,
  platshållare: 'Sök ansvarig',
  påÄndring: () => {
    if (!ritar) sparaDetalj()
  },
})

async function start() {
  try {
    const { svar, data } = await api('/api/autentisering/jag')
    if (svar.ok) jag = data.anvandare
  } catch {
    jag = null
  }
  const uppgift = new URLSearchParams(window.location.search).get('uppgift')
  if (uppgift) {
    vy = 'alla'
    try {
      await laddaListor()
    } catch {
      // Uppgiften kan fortfarande öppnas i Alla.
    }
    ritaListor()
    uppdateraVy()
    await laddaUppgifter()
    if (hittaTask(uppgift)) välj(uppgift)
  } else {
    await ladda()
  }
}

// --- Påminnelser -------------------------------------------------------
// Ren klientsidig, in-app-notis (ingen server-push/riktig notifikation):
// scannar öppna uppgifter med påminnelse var 30:e sekund och visar ett
// besked första gången var och en kommer in i sitt påminnelsefönster.

const visadePåminnelser = new Set()

function kontrolleraPåminnelser() {
  if (!uppgifter.length) return
  const idagDatum = idag()
  for (const task of uppgifter) {
    if (task.klar || !task.forfaller || !task.paminnelse) continue
    if (visadePåminnelser.has(task.id)) continue
    const tröskel = läggTillDagar(task.forfaller, -task.paminnelse.dagarInnan)
    if (idagDatum >= tröskel && idagDatum <= task.forfaller) {
      visadePåminnelser.add(task.id)
      besked.visa(`Påminnelse: "${task.titel}" förfaller ${formateraDatum(task.forfaller)}.`)
    }
  }
}

setInterval(kontrolleraPåminnelser, 30_000)

start().then(kontrolleraPåminnelser)
initieraAI({ app: 'uppgifter' })
