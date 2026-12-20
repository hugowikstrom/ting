import { api, kanKöaSparning, jsonKropp, felmeddelande } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { skapaBesked } from '../kontor/besked.js'
import { visaLaddning, visaTomt, visaFel } from '../kontor/tillstand.js'
import { skapaPersonvaljare } from '../kontor/personvaljare.js'
import { kopplaSnabbkommandon } from '../kontor/snabbkommandon.js'
import { fråga } from '../kontor/bekraftelse.js'
import { formateraDatum } from '../kontor/tid.js'
import { saneraHtml, renderaSaneratHtml } from '../kontor/html-sanitering.js'
import { byggSnabbsvar, kanalChip, kanalNamn, kopplaInkorgDialog } from './inkorg.js'

const MAPPAR = [
  { id: 'inkorg', namn: 'Inkorg', antal: 'inkorg' },
  { id: 'stjarna', namn: 'Stjärnmärkta', antal: 'stjarna' },
  { id: 'skickat', namn: 'Skickat', antal: 'skickat' },
  { id: 'utkast', namn: 'Utkast', antal: 'utkast' },
  { id: 'skam', namn: 'Skräppost', antal: 'skam' },
  { id: 'skrap', namn: 'Papperskorg', antal: 'skrap' },
]

const mapparEl = document.querySelector('#mappar')
const etiketterEl = document.querySelector('#etiketter')
const kanalerEl = document.querySelector('#kanaler')
const listaEl = document.querySelector('#mail-lista')
const listaRaderEl = document.querySelector('#mail-lista-rader')
const bulkEl = document.querySelector('#mail-bulk')
const bulkAntalEl = document.querySelector('#mail-bulk-antal')
const bulkLäsKnapp = document.querySelector('#mail-bulk-las')
const bulkOläsKnapp = document.querySelector('#mail-bulk-olast')
const bulkArkiveraKnapp = document.querySelector('#mail-bulk-arkivera')
const bulkTaBortKnapp = document.querySelector('#mail-bulk-ta-bort')
const bulkRensaKnapp = document.querySelector('#mail-bulk-rensa')
const läsareEl = document.querySelector('#mail-lasare')
const sokFält = document.querySelector('#mail-sok')
const olästa = document.querySelector('#mail-olasta')
const medBilaga = document.querySelector('#mail-bilaga')
const filFilter = document.querySelector('#mail-fil')
const frånFilter = document.querySelector('#mail-fran')
const tillFilter = document.querySelector('#mail-till')
const filterRubrik = document.querySelector('.mail-detaljer summary')
const nyttUtkast = document.querySelector('#skriv-nytt-utkast')
const skrivKnapp = document.querySelector('#skriv-knapp')
const skrivPanel = document.querySelector('#skriv-panel')
const skrivRubrik = document.querySelector('#skriv-rubrik')
const skrivAmne = document.querySelector('#skriv-amne')
const skrivText = document.querySelector('#skriv-text')
const skrivEtiketter = document.querySelector('#skriv-etiketter')
const skrivStatus = document.querySelector('#skriv-status')
const skrivFel = document.querySelector('#skriv-fel')
const skrivSignatur = document.querySelector('#skriv-signatur')
const skrivStang = document.querySelector('#skriv-stang')
const skrivSkicka = document.querySelector('#skriv-skicka')
const skrivUtkast = document.querySelector('#skriv-utkast')
const skrivSläng = document.querySelector('#skriv-släng')
const besked = skapaBesked(document.querySelector('#besked'))
const bilagadialog = document.querySelector('#bilagadialog')
const bilagasokFält = document.querySelector('#bilagasok')
const bilagalistaEl = document.querySelector('#bilagalista')
const skrivBilagorEl = document.querySelector('#skriv-bilagor')
const skrivBifogaKnapp = document.querySelector('#skriv-bifoga')
const etikettfargdialog = document.querySelector('#etikettfargdialog')
const etikettfargRubrik = document.querySelector('#etikettfarg-rubrik')
const etikettfargVal = document.querySelector('#etikettfarg-val')
const ETIKETT_FÄRGVAL = ['#d93025', '#188038', '#f9ab00', '#1a73e8', '#9334e6', '#007b83', '#616161']

let mapp = 'inkorg'
let etikett = ''
let kanal = ''
let sok = ''
let trådar = []
let valdTråd = null
let översikt = null
let etiketter = []
let laddSerie = 0
let sokTimer = null
let tillVäljare = null
let kopiaVäljare = null
let skriv = null
let minEpost = null
let minEpostHämtad = false
let fokusIndex = -1
let etikettFärger = {}
const valda = new Set()

async function säkerställMinEpost() {
  if (minEpostHämtad) return
  minEpostHämtad = true
  try {
    const svar = await fetch('/api/autentisering/jag', { headers: { accept: 'application/json' } })
    if (svar.ok) minEpost = (await svar.json()).anvandare?.epost ?? null
  } catch {
    // Ingen inloggad användare hittad — Svara alla faller tillbaka till alla deltagare.
  }
}
säkerställMinEpost()

const AVATAR_FÄRGER = ['#1a73e8', '#188038', '#d93025', '#f29900', '#9334e6', '#007b83', '#e8710a', '#5f6368']

const SIGNATUR_NYCKEL = 'ting-mail-signatur'

function hämtaSignatur() {
  return localStorage.getItem(SIGNATUR_NYCKEL) ?? ''
}

function personFärg(person) {
  if (person?.farg) return person.farg
  const text = String(person?.epost ?? person?.namn ?? '')
  let summa = 0
  for (const tecken of text) summa = (summa * 31 + tecken.codePointAt(0)) >>> 0
  return AVATAR_FÄRGER[summa % AVATAR_FÄRGER.length]
}

function personInitialer(person) {
  if (person?.initialer) return person.initialer
  const delar = String(person?.namn ?? '').trim().split(/\s+/).filter(Boolean)
  if (!delar.length) return '?'
  if (delar.length === 1) return [...delar[0]].slice(0, 2).join('').toUpperCase()
  return `${[...delar[0]][0] ?? ''}${[...delar[delar.length - 1]][0] ?? ''}`.toUpperCase()
}

function avatar(person, storlek = '') {
  const nod = el('span', `mail-avatar ${storlek}`.trim(), personInitialer(person))
  nod.style.setProperty('--avatar-farg', personFärg(person))
  return nod
}

function allaMottagareFör(post) {
  const sedda = new Set()
  const till = []
  for (const person of [post.fran, ...(post.till ?? [])]) {
    if (!person?.epost || person.epost === minEpost || sedda.has(person.epost)) continue
    sedda.add(person.epost)
    till.push(person)
  }
  const kopia = []
  for (const person of post.kopia ?? []) {
    if (!person?.epost || person.epost === minEpost || sedda.has(person.epost)) continue
    sedda.add(person.epost)
    kopia.push(person)
  }
  return { till, kopia }
}

function el(tagg, klass = '', text = '') {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text) nod.textContent = text
  return nod
}

function mappNamn() {
  if (etikett) return `Etikett: ${etikett}`
  if (kanal && mapp === 'inkorg') return `Inkorg · ${kanalNamn(kanal)}`
  if (mapp === 'alla') return 'Alla mail'
  return MAPPAR.find((post) => post.id === mapp)?.namn ?? 'Mail'
}

function klocka(iso) {
  if (!iso) return ''
  const datum = new Date(iso)
  if (!Number.isFinite(datum.getTime())) return ''
  const nu = new Date()
  const sammaDag = datum.toDateString() === nu.toDateString()
  return new Intl.DateTimeFormat('sv-SE', sammaDag
    ? { hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short' }).format(datum)
}

function etikettLista() {
  return skrivEtiketter.value
    .split(',')
    .map((text) => text.trim())
    .filter(Boolean)
    .slice(0, 20)
}

function ritaNav() {
  mapparEl.replaceChildren()
  for (const post of MAPPAR) {
    const knapp = el('button', 'mapp-rad')
    knapp.type = 'button'
    knapp.dataset.mapp = post.id
    if (!etikett && mapp === post.id) knapp.classList.add('aktiv')
    knapp.append(el('span', 'mapp-namn', post.namn))
    const antal = Number(översikt?.antal?.[post.antal] ?? 0)
    if (antal > 0 && post.id !== 'stjarna') {
      knapp.append(el('span', 'mapp-antal', String(antal)))
    } else if (post.id === 'stjarna' && antal) {
      knapp.append(el('span', 'mapp-antal', String(antal)))
    }
    knapp.addEventListener('click', () => {
      mapp = post.id
      kanal = ''
      etikett = ''
      valdTråd = null
      ritaLäsareTom()
      ladda()
    })
    mapparEl.append(knapp)
  }

  // Kanalerna visas först när något faktiskt kommit in från annat än e-post.
  kanalerEl.replaceChildren()
  const kanalAntal = översikt?.kanaler ?? {}
  const kanalIdn = Object.keys(kanalAntal)
  if (kanal || kanalIdn.some((id) => id !== 'epost')) {
    kanalerEl.append(el('p', 'etikett-rubrik', 'Kanaler'))
    for (const id of ['', ...new Set([...kanalIdn, ...(kanal ? [kanal] : [])])]) {
      const knapp = el('button', 'etikett-rad kanal-rad')
      knapp.type = 'button'
      knapp.dataset.kanal = id
      if (kanal === id) knapp.classList.add('aktiv')
      knapp.append(el('span', 'mapp-namn', id ? kanalNamn(id) : 'Alla kanaler'))
      const olästa = id
        ? kanalAntal[id]?.olast ?? 0
        : kanalIdn.reduce((summa, namn) => summa + kanalAntal[namn].olast, 0)
      if (olästa) knapp.append(el('span', 'mapp-antal', String(olästa)))
      knapp.addEventListener('click', () => {
        kanal = id
        mapp = 'inkorg'
        etikett = ''
        valdTråd = null
        ritaLäsareTom()
        ladda()
      })
      kanalerEl.append(knapp)
    }
  }

  etiketterEl.replaceChildren()
  if (!etiketter.length) return
  etiketterEl.append(el('p', 'etikett-rubrik', 'Etiketter'))
  for (const namn of etiketter) {
    const knapp = el('button', 'etikett-rad')
    knapp.type = 'button'
    if (etikett === namn) knapp.classList.add('aktiv')
    const prick = el('span', 'etikett-prick')
    if (etikettFärger[namn]) prick.style.setProperty('--etikett-farg', etikettFärger[namn])
    prick.title = 'Byt färg'
    prick.setAttribute('role', 'button')
    prick.setAttribute('tabindex', '0')
    prick.setAttribute('aria-label', `Byt färg för etiketten ${namn}`)
    prick.addEventListener('click', (händelse) => {
      händelse.stopPropagation()
      öppnaEtikettFärg(namn)
    })
    prick.addEventListener('keydown', (händelse) => {
      if (händelse.key !== 'Enter' && händelse.key !== ' ') return
      händelse.preventDefault()
      händelse.stopPropagation()
      öppnaEtikettFärg(namn)
    })
    knapp.append(prick, el('span', '', namn))
    knapp.addEventListener('click', () => {
      mapp = 'alla'
      etikett = namn
      valdTråd = null
      ritaLäsareTom()
      ladda()
    })
    etiketterEl.append(knapp)
  }
}

// I Skickat och Utkast är "fran" alltid den inloggade användaren själv, så
// listan ska visa mottagarna istället - annars står t.ex. "Hugo" på alla rader.
function radAvsändare(tråd) {
  if (mapp === 'skickat' || mapp === 'utkast') {
    const mottagare = (tråd.deltagare ?? []).filter((person) => person.epost !== tråd.fran?.epost)
    if (!mottagare.length) return '(inga mottagare)'
    if (mottagare.length === 1) return mottagare[0].namn
    return `${mottagare[0].namn} + ${mottagare.length - 1} till`
  }
  return tråd.fran?.namn ?? tråd.deltagare?.[0]?.namn ?? '—'
}

// Samma "vem räknas som motparten"-logik som radAvsändare(), fast som
// personobjekt istället för text - används för avatarens initial/färg.
function radAvsändarPerson(tråd) {
  if (mapp === 'skickat' || mapp === 'utkast') {
    const mottagare = (tråd.deltagare ?? []).filter((person) => person.epost !== tråd.fran?.epost)
    return mottagare[0] ?? tråd.fran ?? null
  }
  return tråd.fran ?? tråd.deltagare?.[0] ?? null
}

function uppdateraBulk() {
  const trådIdn = new Set(trådar.map((tråd) => tråd.trad))
  for (const id of [...valda]) if (!trådIdn.has(id)) valda.delete(id)
  bulkEl.hidden = valda.size === 0
  bulkAntalEl.textContent = `${valda.size} markerade`
  bulkTaBortKnapp.textContent = ['skrap', 'skam'].includes(mapp) ? 'Återställ' : 'Ta bort'
  bulkArkiveraKnapp.hidden = ['skrap', 'skam'].includes(mapp)
}

function ritaLista() {
  listaRaderEl.replaceChildren()
  listaRaderEl.append(el('div', 'mail-listhuvud', mappNamn()))
  uppdateraBulk()
  if (!trådar.length) {
    visaTomt(listaRaderEl, 'Inga mail', etikett || sok || olästa.checked || medBilaga.checked || filFilter.value || frånFilter.value || tillFilter.value ? 'Inget matchar filtret.' : 'Välj Skriv för att skicka ett nytt mail.')
    return
  }
  for (const [index, tråd] of trådar.entries()) {
    const rad = el('div', 'mail-rad')
    rad.dataset.trad = tråd.trad
    if (tråd.trad === valdTråd) rad.classList.add('vald')
    if (tråd.oläst > 0) rad.classList.add('olast')
    if (index === fokusIndex) rad.classList.add('fokus')

    const kryss = document.createElement('input')
    kryss.type = 'checkbox'
    kryss.className = 'mail-kryss'
    kryss.setAttribute('aria-label', `Markera tråden: ${tråd.amne}`)
    kryss.checked = valda.has(tråd.trad)
    kryss.addEventListener('click', (händelse) => {
      händelse.stopPropagation()
      if (kryss.checked) valda.add(tråd.trad)
      else valda.delete(tråd.trad)
      uppdateraBulk()
    })

    const stjärna = el('button', `mail-stjarna ${tråd.stjarna ? 'aktiv' : ''}`.trim(), tråd.stjarna ? '★' : '☆')
    stjärna.type = 'button'
    stjärna.setAttribute('aria-label', tråd.stjarna ? 'Ta bort stjärna' : 'Stjärnmärk')
    stjärna.addEventListener('click', (händelse) => {
      händelse.stopPropagation()
      växlaStjärna(tråd.senasteId)
    })

    const text = el('span', 'mail-rad-text')
    const överst = el('span', 'mail-rad-överst')
    const tid = el('span', 'mail-tid', klocka(tråd.senaste))
    tid.dataset.dynamisk = '1'
    överst.append(el('span', 'mail-avsandare', radAvsändare(tråd)))
    if (tråd.kanal && tråd.kanal !== 'epost') överst.append(kanalChip(tråd.kanal))
    if (tråd.autosvar) överst.append(el('span', 'kanal-chip kanal-autosvar', 'Autosvar'))
    överst.append(tid)
    const näst = el('span', 'mail-rad-näst')
    näst.append(
      el('span', 'mail-amne', tråd.amne),
      tråd.antal > 1 ? el('span', 'mail-antal', String(tråd.antal)) : el('span'),
    )
    const snutt = el('span', 'mail-snutt', tråd.snippet)
    text.append(överst, näst, snutt)
    if (tråd.etiketter?.length) {
      const chips = el('span', 'mail-etiketter')
      for (const namn of tråd.etiketter.slice(0, 3)) {
        const chip = el('span', 'mail-etikett', namn)
        if (etikettFärger[namn]) chip.style.setProperty('--etikett-farg', etikettFärger[namn])
        chips.append(chip)
      }
      text.append(chips)
    }
    const knapp = el('button', 'mail-rad-knapp')
    knapp.type = 'button'
    knapp.setAttribute('aria-label', `Öppna: ${tråd.amne}`)
    knapp.addEventListener('click', () => öppnaTråd(tråd.trad))
    knapp.append(avatar(radAvsändarPerson(tråd)), text)
    rad.append(kryss, stjärna, knapp)
    listaRaderEl.append(rad)
  }
}

function ritaLäsareTom() {
  läsareEl.classList.remove('öppen')
  läsareEl.replaceChildren()
  const tom = el('div', 'tillstand tillstand-tomt')
  tom.append(
    el('p', 'tillstand-rubrik', 'Välj ett mail'),
    el('p', 'tillstand-text', 'Öppna en tråd för att läsa och svara.'),
  )
  läsareEl.append(tom)
}

function ritaLäsare(meddelanden) {
  läsareEl.replaceChildren()
  if (!meddelanden?.length) {
    ritaLäsareTom()
    return
  }
  const senaste = meddelanden[meddelanden.length - 1]
  const topp = el('div', 'lasare-topp')
  const rubrik = el('h1', 'lasare-amne', senaste.amne)
  const åtgärder = el('div', 'lasare-atgarder')

  const stjärna = el('button', 'knapp-liten', senaste.stjarna ? '★' : '☆')
  stjärna.type = 'button'
  stjärna.title = 'Stjärnmärk'
  stjärna.addEventListener('click', () => växlaStjärna(senaste.id))
  const svara = el('button', 'knapp-liten', 'Svara')
  svara.id = 'mail-svara-knapp'
  svara.type = 'button'
  svara.addEventListener('click', () => öppnaSkriv({ typ: 'svar', parent: senaste }))
  const svaraAlla = el('button', 'knapp-liten', 'Svara alla')
  svaraAlla.type = 'button'
  svaraAlla.addEventListener('click', async () => {
    await säkerställMinEpost()
    öppnaSkriv({ typ: 'svar', parent: senaste, allaMottagare: true })
  })
  const vidare = el('button', 'knapp-liten', 'Vidarebefordra')
  vidare.type = 'button'
  vidare.addEventListener('click', () => öppnaSkriv({ typ: 'vidarebefordran', parent: senaste }))
  const olästKnapp = el('button', 'knapp-liten', 'Markera som oläst')
  olästKnapp.type = 'button'
  olästKnapp.addEventListener('click', () => markeraOläst(senaste.trad))
  const skräp = el('button', 'knapp-liten', ['skrap', 'skam'].includes(mapp) ? 'Återställ' : 'Ta bort')
  skräp.type = 'button'
  skräp.addEventListener('click', () => ['skrap', 'skam'].includes(mapp)
    ? återställTråd(meddelanden[0].trad)
    : flyttaTillSkräp(meddelanden[0].trad))
  åtgärder.append(stjärna, svara, svaraAlla, vidare, olästKnapp)
  if (!['skrap', 'skam'].includes(mapp)) {
    const arkiv = el('button', 'knapp-liten', 'Arkivera')
    arkiv.type = 'button'
    arkiv.addEventListener('click', () => arkiveraTråd(meddelanden[0].trad))
    åtgärder.append(arkiv)
    if (mapp !== 'utkast') {
      const skräppost = el('button', 'knapp-liten', 'Markera som skräppost')
      skräppost.type = 'button'
      skräppost.addEventListener('click', () => markeraSomSkräppost(meddelanden[0].trad))
      åtgärder.append(skräppost)
    }
  }
  åtgärder.append(skräp)
  if (senaste.mapp === 'utkast') {
    const fortsätt = el('button', 'knapp-liten', 'Fortsätt utkast')
    fortsätt.type = 'button'
    fortsätt.addEventListener('click', () => öppnaSkriv({ utkast: senaste }))
    åtgärder.append(fortsätt)
  }
  const stäng = el('button', 'knapp-liten lasare-stang', 'Stäng')
  stäng.type = 'button'
  stäng.addEventListener('click', ritaLäsareTom)
  åtgärder.append(stäng)
  topp.append(rubrik, åtgärder)
  läsareEl.classList.add('öppen')

  const lista = el('div', 'meddelanden')
  for (const post of meddelanden) {
    const kort = el('article', 'meddelande')
    const huvud = el('header', 'meddelande-huvud')
    const av = el('div', 'meddelande-av')
    const avText = el('div', 'meddelande-av-text')
    avText.append(
      el('strong', '', post.fran?.namn ?? 'Okänd avsändare'),
      el('span', 'meddelande-epost', post.fran?.epost ?? ''),
    )
    av.append(avatar(post.fran), avText)
    const meta = el('div', 'meddelande-meta')
    meta.append(el('span', '', post.till?.map((person) => person.namn || person.epost).join(', ')))
    if (post.kopia?.length) {
      meta.append(el('span', 'meddelande-kopia', `Kopia: ${post.kopia.map((person) => person.namn || person.epost).join(', ')}`))
    }
    const datum = el('span', '', formateraDatum(post.datum.slice(0, 10), { kort: true }))
    datum.dataset.dynamisk = '1'
    if (post.kanal && post.kanal !== 'epost') meta.append(kanalChip(post.kanal))
    if (post.autosvar) meta.append(el('span', 'kanal-chip kanal-autosvar', 'Autosvar'))
    if (post.leverans === 'misslyckad') meta.append(el('span', 'kanal-chip kanal-fel', 'Ej levererat'))
    meta.append(datum)
    huvud.append(av, meta)
    const kropp = el('div', 'meddelande-text')
    renderaSaneratHtml(kropp, post.text)
    kort.append(huvud, kropp)
    if (post.bilagor?.length) {
      const bilagor = el('div', 'meddelande-bilagor')
      for (const bilaga of post.bilagor) {
        const länk = document.createElement('a')
        länk.className = 'bilaga-chip bilaga-lank'
        länk.href = `/api/drive/objekt/${bilaga.id}/innehall`
        länk.target = '_blank'
        länk.rel = 'noopener'
        länk.append(el('span', 'bilaga-namn', bilaga.namn))
        const storlek = formateraStorlek(bilaga.storlek)
        if (storlek) länk.append(el('span', 'bilaga-storlek', storlek))
        bilagor.append(länk)
      }
      kort.append(bilagor)
    }
    lista.append(kort)
  }
  läsareEl.append(topp, lista)

  // Snabbsvar med AI-förslag när tråden väntar på oss.
  const aktiva = meddelanden.filter((post) => post.mapp !== 'utkast')
  const sista = aktiva[aktiva.length - 1]
  if (sista?.mapp === 'inkorg') {
    läsareEl.append(byggSnabbsvar({
      trad: sista.trad,
      senaste: sista,
      besked,
      efterSkickat: () => öppnaTråd(sista.trad),
    }))
  }
}

function läggTillFilOchDatum(fråga) {
  const fil = filFilter.value.trim()
  const från = frånFilter.value
  const till = tillFilter.value
  filterRubrik.textContent = fil || från || till ? 'Filnamn och datum · aktivt' : 'Filnamn och datum'
  if (fil) fråga.set('fil', fil)
  if (från) fråga.set('start', new Date(från + 'T00:00').toISOString())
  if (till) {
    // Nästa lokala midnatt även när klockan ställs om.
    const slut = new Date(till + 'T00:00')
    slut.setDate(slut.getDate() + 1)
    fråga.set('slut', slut.toISOString())
  }
}

async function ladda() {
  const minSerie = ++laddSerie
  visaLaddning(listaRaderEl, 'Läser mail…')
  try {
    const fråga = new URLSearchParams()
    läggTillFilOchDatum(fråga)
    if (mapp) fråga.set('mapp', mapp)
    const sökning = [olästa.checked && 'är:oläst', medBilaga.checked && 'har:bilaga', sok].filter(Boolean).join(' ')
    if (sökning) fråga.set('q', sökning)
    if (etikett) fråga.set('etikett', etikett)
    if (kanal && mapp === 'inkorg') fråga.set('kanal', kanal)
    const [lista, översiktsSvar] = await Promise.all([
      api(`/api/mail/tradar?${fråga}`),
      api('/api/mail/oversikt'),
    ])
    if (minSerie !== laddSerie) return
    if (!lista.svar.ok) {
      visaFel(listaRaderEl, felmeddelande(lista.svar, lista.data), { försök: ladda })
      return
    }
    trådar = lista.data.tradar ?? []
    if (fokusIndex >= trådar.length) fokusIndex = trådar.length - 1
    if (översiktsSvar.svar.ok) {
      översikt = översiktsSvar.data.oversikt
      etiketter = översikt.etiketter ?? []
      etikettFärger = översikt.etikettFarger ?? {}
    }
    ritaNav()
    ritaLista()
  } catch {
    if (minSerie !== laddSerie) return
    visaFel(listaRaderEl, 'Kunde inte läsa mailen.', { försök: ladda })
  }
}

async function öppnaTråd(trad, markeraLäst = true) {
  valdTråd = trad
  for (const rad of listaEl.querySelectorAll('.mail-rad')) {
    rad.classList.toggle('vald', rad.dataset.trad === trad)
  }
  visaLaddning(läsareEl, 'Läser tråden…')
  try {
    // Läsmarkeringen returnerar tråden med uppdaterade utkastversioner.
    const { svar, data } = markeraLäst
      ? await api(`/api/mail/tradar/${trad}/las`, jsonKropp({}, 'POST'))
      : await api(`/api/mail/tradar/${trad}`)
    if (valdTråd !== trad) return
    if (!svar.ok) {
      visaFel(läsareEl, felmeddelande(svar, data), { försök: () => öppnaTråd(trad) })
      return
    }
    ritaLäsare(data.meddelanden)
    if (markeraLäst) await ladda()
  } catch {
    if (valdTråd !== trad) return
    visaFel(läsareEl, 'Kunde inte läsa tråden.', { försök: () => öppnaTråd(trad) })
  }
}

async function växlaStjärna(id) {
  if (!id) return
  const { svar, data } = await api(`/api/mail/meddelanden/${id}/stjarna`, jsonKropp({}, 'POST'))
  if (!svar.ok) {
    besked.visa(felmeddelande(svar, data))
    return
  }
  if (valdTråd) await öppnaTråd(valdTråd)
  else await ladda()
}

async function flyttaTillSkräp(trad) {
  const { svar, data } = await api(`/api/mail/tradar/${trad}/flytta`, jsonKropp({ mapp: 'skrap' }, 'POST'))
  if (!svar.ok) {
    besked.visa(felmeddelande(svar, data))
    return
  }
  valdTråd = null
  ritaLäsareTom()
  besked.visa('Tråden flyttades till papperskorgen')
  await ladda()
}

async function markeraSomSkräppost(trad) {
  const { svar, data } = await api(`/api/mail/tradar/${trad}/flytta`, jsonKropp({ mapp: 'skam' }, 'POST'))
  if (!svar.ok) {
    besked.visa(felmeddelande(svar, data))
    return
  }
  valdTråd = null
  ritaLäsareTom()
  besked.visa('Tråden markerades som skräppost')
  await ladda()
}

async function återställTråd(trad) {
  const { svar, data } = await api(`/api/mail/tradar/${trad}/aterstall`, jsonKropp({}, 'POST'))
  if (!svar.ok) {
    besked.visa(felmeddelande(svar, data))
    return
  }
  if (valdTråd === trad) {
    valdTråd = null
    ritaLäsareTom()
  }
  besked.visa('Tråden återställdes')
  await ladda()
}

async function arkiveraTråd(trad) {
  const { svar, data } = await api(`/api/mail/tradar/${trad}/arkivera`, jsonKropp({}, 'POST'))
  if (!svar.ok) {
    besked.visa(felmeddelande(svar, data))
    return
  }
  if (trad === valdTråd) {
    valdTråd = null
    ritaLäsareTom()
  }
  besked.visa('Tråden arkiverades')
  await ladda()
}

async function markeraOläst(trad) {
  const { svar, data } = await api(`/api/mail/tradar/${trad}/olast`, jsonKropp({}, 'POST'))
  if (!svar.ok) {
    besked.visa(felmeddelande(svar, data))
    return
  }
  valdTråd = null
  ritaLäsareTom()
  besked.visa('Markerad som oläst')
  await ladda()
}

function skrivStatusText(text) {
  skrivStatus.textContent = text ?? ''
}

function visSkrivFel(text) {
  skrivFel.textContent = text
  skrivFel.hidden = !text
}

function schemaläggUtkast() {
  if (!skriv || skriv.tyst) return
  skriv.ändrad = true
  skrivStatusText('Osparat')
  clearTimeout(skriv.timer)
  skriv.timer = setTimeout(() => sparaUtkast(), 700)
}

function skrivTextTom() {
  return !skrivText.textContent.trim() && !skrivText.querySelector('br, ul, li')
}

function skrivPayload() {
  return {
    amne: skrivAmne.value.trim(),
    text: saneraHtml(skrivText.innerHTML),
    till: tillVäljare.värdet(),
    kopia: kopiaVäljare.värdet(),
    etiketter: etikettLista(),
    bilagor: skriv.bilagor ?? [],
    ...(!skriv.id
      ? {
        typ: skriv.typ,
        ...(skriv.parentId ? { svarTill: skriv.parentId } : {}),
      }
      : {}),
  }
}

window.addEventListener('pagehide', () => {
  if (!skriv?.ändrad || (!skriv.sparar && tomtUtkast())) return
  clearTimeout(skriv.timer)
  if (skriv.sparar) {
    if (kanKöaSparning()) {
      skriv.ändrad = false
      skriv.överlämnat = sparaVersion(true)
    }
    return
  }
  sparaUtkast({ tyst: true, slutspara: true })
})

window.addEventListener('beforeunload', händelse => {
  if (!skriv?.ändrad && !skriv?.sparar) return
  händelse.preventDefault()
  händelse.returnValue = true
})

function tomtUtkast() {
  return !skriv.id && !skriv.bilagor.length && !skrivEtiketter.value.trim() &&
      !skrivAmne.value.trim() &&
      skrivTextTom() &&
      !tillVäljare.värdet().length &&
      !kopiaVäljare.värdet().length
}

async function sparaUtkast({ tyst = false, slutspara = false } = {}) {
  if (!skriv) return null
  clearTimeout(skriv.timer)
  if (skriv.sparar) return skriv.sparar
  if (tomtUtkast()) {
    skriv.ändrad = false
    skrivStatusText('')
    return null
  }
  async function tömKö() {
    do {
      skriv.ändrad = false
      skrivStatusText('Sparar…')
      const svar = skriv.överlämnat ?? sparaVersion(slutspara)
      skriv.överlämnat = null
      if (!await svar) {
        skriv.överlämnat = null
        skriv.ändrad = true
        return null
      }
      clearTimeout(skriv.timer)
    } while (skriv.ändrad || skriv.överlämnat)
    skrivStatusText('Utkast sparat')
    if (!tyst) besked.visa('Utkastet sparades')
    return skriv.id
  }
  skriv.sparar = tömKö().finally(() => { skriv.sparar = null })
  return skriv.sparar
}

function visaKonflikt() {
  visSkrivFel('Utkastet har ändrats eller tagits bort. Din text finns kvar här.')
  skrivStatusText('Konflikt')
  nyttUtkast.hidden = false
}

nyttUtkast.addEventListener('click', async () => {
  if (!skriv || skriv.sparar) return
  // Skapa en fristående kopia även om den ursprungliga tråden är borttagen.
  nyttUtkast.hidden = true
  skriv.id = skriv.version = skriv.parentId = null
  skriv.typ = 'ny'
  skriv.ändrad = true
  visSkrivFel('')
  await sparaUtkast()
})

async function sparaVersion(slutspara) {
  try {
    const payload = skrivPayload()
    const { svar, data } = await api(
      skriv.id ? `/api/mail/meddelanden/${skriv.id}` : '/api/mail/meddelanden',
      { slutspara, ...jsonKropp(skriv.id ? { ...payload, version: skriv.version } : payload, skriv.id ? 'PUT' : 'POST') },
    )
    if (skriv.id && [404, 409].includes(svar.status)) {
      visaKonflikt()
      return null
    }
    if (!svar.ok) {
      visSkrivFel(felmeddelande(svar, data))
      skrivStatusText('')
      return null
    }
    const meddelande = data.meddelande
    skriv.id = meddelande.id
    skriv.version = meddelande.version
    visSkrivFel('')
    return skriv.id
  } catch {
    visSkrivFel('Kunde inte spara utkastet.')
    skrivStatusText('')
    return null
  }
}

function formateraStorlek(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function ritaBilagor() {
  skrivBilagorEl.replaceChildren()
  for (const bilaga of skriv?.bilagor ?? []) {
    const chip = el('span', 'bilaga-chip')
    chip.append(el('span', 'bilaga-namn', bilaga.namn))
    const storlek = formateraStorlek(bilaga.storlek)
    if (storlek) chip.append(el('span', 'bilaga-storlek', storlek))
    const taBort = el('button', 'bilaga-ta-bort', '×')
    taBort.type = 'button'
    taBort.setAttribute('aria-label', `Ta bort bilagan ${bilaga.namn}`)
    taBort.addEventListener('click', () => {
      skriv.bilagor = (skriv.bilagor ?? []).filter((post) => post.id !== bilaga.id)
      ritaBilagor()
      schemaläggUtkast()
    })
    chip.append(taBort)
    skrivBilagorEl.append(chip)
  }
}

async function fyllBilagor(text = '') {
  bilagalistaEl.replaceChildren(el('p', 'tom-lista', 'Läser filer…'))
  const { svar, data } = await api(
    text ? `/api/drive/sok?q=${encodeURIComponent(text)}` : '/api/drive',
  )
  if (!svar.ok) {
    bilagalistaEl.replaceChildren(el('p', 'tom-lista', 'Kunde inte läsa Drive.'))
    return
  }
  const poster = (data.objekt ?? []).filter((post) => post.slag === 'binar')
  bilagalistaEl.replaceChildren()
  if (!poster.length) {
    bilagalistaEl.append(el('p', 'tom-lista', 'Inga filer i Drive.'))
    return
  }
  for (const post of poster) {
    const knapp = el('button', 'bilaga-val')
    knapp.type = 'button'
    knapp.append(el('span', 'bilaga-val-namn', post.namn), el('span', 'bilaga-val-storlek', formateraStorlek(post.storlek)))
    knapp.addEventListener('click', () => {
      bilagadialog.close()
      if (!skriv) return
      skriv.bilagor ??= []
      if (!skriv.bilagor.some((bilaga) => bilaga.id === post.id)) {
        skriv.bilagor.push({ id: post.id, namn: post.namn, mime: post.mime ?? '', storlek: post.storlek ?? 0 })
      }
      ritaBilagor()
      schemaläggUtkast()
    })
    bilagalistaEl.append(knapp)
  }
}

let bilagasokTimer = null
skrivBifogaKnapp.addEventListener('click', () => {
  if (!skriv) return
  bilagasokFält.value = ''
  if (!bilagadialog.open) {
    bilagadialog.returnValue = ''
    bilagadialog.showModal()
  }
  fyllBilagor()
})
bilagasokFält.addEventListener('input', () => {
  clearTimeout(bilagasokTimer)
  bilagasokTimer = setTimeout(() => fyllBilagor(bilagasokFält.value.trim()), 250)
})

function öppnaEtikettFärg(namn) {
  etikettfargRubrik.textContent = `Färg: ${namn}`
  etikettfargVal.replaceChildren()
  for (const färg of ETIKETT_FÄRGVAL) {
    const knapp = el('button', 'handelse-farg')
    knapp.type = 'button'
    knapp.style.background = färg
    knapp.setAttribute('aria-label', `Färg ${färg}`)
    knapp.setAttribute('aria-pressed', String(etikettFärger[namn] === färg))
    knapp.addEventListener('click', async () => {
      const { svar, data } = await api(
        `/api/mail/etiketter/${encodeURIComponent(namn)}/farg`,
        jsonKropp({ farg: färg }, 'PUT'),
      )
      if (!svar.ok) {
        besked.visa(felmeddelande(svar, data))
        return
      }
      etikettFärger = data.etikettFarger ?? etikettFärger
      etikettfargdialog.close()
      ritaNav()
      ritaLista()
    })
    etikettfargVal.append(knapp)
  }
  if (!etikettfargdialog.open) {
    etikettfargdialog.returnValue = ''
    etikettfargdialog.showModal()
  }
}

function öppnaSkriv({ typ = 'ny', parent = null, utkast = null, allaMottagare = false } = {}) {
  if (skriv) {
    skrivText.focus()
    return
  }
  skriv = {
    id: utkast?.id ?? null,
    version: utkast?.version ?? null,
    typ,
    parentId: utkast?.svarTill ?? parent?.id ?? null,
    timer: null,
    sparar: null,
    ändrad: false,
    tyst: true,
    bilagor: utkast?.bilagor
      ? [...utkast.bilagor]
      : (typ === 'vidarebefordran' && parent?.bilagor) ? [...parent.bilagor] : [],
  }
  ritaBilagor()
  skrivRubrik.textContent = utkast
    ? 'Utkast'
    : typ === 'svar' ? (allaMottagare ? 'Svara alla' : 'Svara') : typ === 'vidarebefordran' ? 'Vidarebefordra' : 'Nytt mail'
  if (utkast) {
    skrivAmne.value = utkast.amne ?? ''
    renderaSaneratHtml(skrivText, utkast.text ?? '')
    skrivEtiketter.value = (utkast.etiketter ?? []).join(', ')
    tillVäljare.sätt(utkast.till ?? [])
    kopiaVäljare.sätt(utkast.kopia ?? [])
    skrivStatusText('Utkast')
  } else {
    skrivAmne.value = typ === 'svar'
      ? (parent?.amne?.match(/^re:/i) ? parent.amne : `Re: ${parent?.amne ?? ''}`)
      : typ === 'vidarebefordran'
        ? (parent?.amne?.match(/^fwd:/i) ? parent.amne : `Fwd: ${parent?.amne ?? ''}`)
        : ''
    const signatur = hämtaSignatur()
    const citatRaden = (html) => {
      const div = document.createElement('div')
      renderaSaneratHtml(div, html ?? '')
      for (const block of div.querySelectorAll('p, li, br')) {
        block.insertAdjacentText(block.tagName === 'BR' ? 'afterend' : 'beforeend', '\n')
      }
      return (div.textContent ?? '').replace(/\n+$/, '').split('\n').map((rad) => `> ${rad}`).join('\n')
    }
    const radTillHtml = (text) => text
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .split('\n').join('<br>')
    const delar = parent
      ? [
        ...(signatur ? [signatur] : []),
        `--- ${formateraDatum(String(parent.datum).slice(0, 10), { kort: true })} skrev ${parent.fran?.namn ?? ''}:\n${citatRaden(parent.text)}`,
      ]
      : (signatur ? [signatur] : [])
    skrivText.innerHTML = delar.length ? radTillHtml(`\n\n${delar.join('\n\n')}`) : ''
    skrivEtiketter.value = ''
    if (typ === 'svar' && allaMottagare && parent) {
      const { till, kopia } = allaMottagareFör(parent)
      tillVäljare.sätt(till)
      kopiaVäljare.sätt(kopia)
    } else {
      tillVäljare.sätt(typ === 'svar' && parent?.fran ? [parent.fran] : [])
      kopiaVäljare.töm()
    }
    skrivStatusText(typ === 'ny' ? '' : 'Utkast')
  }
  skriv.tyst = false
  visSkrivFel('')
  skrivPanel.hidden = false
  if (utkast || typ !== 'ny') skrivText.focus()
  else tillVäljare.fokus()
}

function stängSkriv() {
  if (skriv) clearTimeout(skriv.timer)
  nyttUtkast.hidden = true
  skrivPanel.hidden = true
  skriv = null
  skrivStatusText('')
  visSkrivFel('')
}

skrivKnapp.addEventListener('click', () => öppnaSkriv())
skrivSignatur.addEventListener('click', async () => {
  const ny = await fråga({
    titel: 'Signatur',
    etikett: 'Läggs till i botten av nya mail',
    standardvärde: hämtaSignatur(),
    bekräftaText: 'Spara',
  })
  if (ny === null) return
  if (ny) localStorage.setItem(SIGNATUR_NYCKEL, ny)
  else localStorage.removeItem(SIGNATUR_NYCKEL)
  besked.visa('Signaturen sparades')
})
for (const knapp of document.querySelectorAll('.skriv-formatrad [data-format]')) {
  knapp.addEventListener('click', () => {
    skrivText.focus()
    document.execCommand(knapp.dataset.format)
    schemaläggUtkast()
  })
}
document.querySelector('#skriv-lank')?.addEventListener('click', async () => {
  const url = await fråga({ titel: 'Infoga länk', etikett: 'Webbadress', bekräftaText: 'Infoga' })
  if (!url) return
  skrivText.focus()
  document.execCommand('createLink', false, url)
  schemaläggUtkast()
})

async function avslutaSkriv(åtgärd) {
  if (!skriv || skrivPanel.inert) return
  skrivPanel.inert = true
  clearTimeout(skriv.timer)
  try {
    if (åtgärd === 'släng') {
      await skriv.sparar
      if (skriv.id) {
        const { svar, data } = await api(`/api/mail/meddelanden/${skriv.id}`, jsonKropp({ version: skriv.version }, 'DELETE'))
        if ([404, 409].includes(svar.status)) return visaKonflikt()
        if (!svar.ok) return visSkrivFel(felmeddelande(svar, data))
      }
      besked.visa('Utkastet togs bort')
    } else if (åtgärd === 'skicka') {
      const id = await sparaUtkast({ tyst: true })
      if (!id) return
      const { svar, data } = await api(`/api/mail/meddelanden/${id}/skicka`, jsonKropp({
        version: skriv.version,
      }, 'POST'))
      if (!svar.ok) return visSkrivFel(felmeddelande(svar, data))
      mapp = 'skickat'
      etikett = ''
      besked.visa('Mailet skickades i den lokala postlådan')
    } else if (skriv.sparar || skriv.ändrad) {
      await sparaUtkast({ tyst: true })
      if (skriv.ändrad) return
    }
    if (åtgärd === 'skicka' || skriv.id) {
      valdTråd = null
      ritaLäsareTom()
    }
    stängSkriv()
    ladda()
  } catch {
    visSkrivFel('Kunde inte slutföra åtgärden. Försök igen.')
  } finally {
    skrivPanel.inert = false
  }
}

skrivStang.addEventListener('click', () => avslutaSkriv('stäng'))
skrivUtkast.addEventListener('click', () => sparaUtkast())
skrivSkicka.addEventListener('click', async () => {
  if (!tillVäljare.värdet().length && !kopiaVäljare.värdet().length) {
    visSkrivFel('Lägg till minst en mottagare.')
    return
  }
  await avslutaSkriv('skicka')
})
skrivSläng.addEventListener('click', () => avslutaSkriv('släng'))

for (const fält of [skrivAmne, skrivText, skrivEtiketter]) {
  fält.addEventListener('input', schemaläggUtkast)
}

document.querySelector('#mail-rensa').addEventListener('click', () => {
  filFilter.value = frånFilter.value = tillFilter.value = ''
  ladda()
})
filFilter.addEventListener('input', () => {
  clearTimeout(sokTimer)
  sokTimer = setTimeout(ladda, 200)
})
for (const filter of [olästa, medBilaga, frånFilter, tillFilter]) filter.addEventListener('change', ladda)
sokFält.addEventListener('input', () => {
  sok = sokFält.value.trim()
  clearTimeout(sokTimer)
  sokTimer = setTimeout(ladda, 200)
})

async function bulkKör(fn, bekräftelse) {
  const trådIdn = [...valda]
  if (!trådIdn.length || bulkEl.inert) return
  bulkEl.inert = true
  try {
    const resultat = await Promise.all(trådIdn.map(async trad => {
      try {
        const { svar } = await fn(trad)
        return svar.ok
      } catch {
        return false
      }
    }))
    for (const [index, trad] of trådIdn.entries()) {
      if (!resultat[index]) continue
      valda.delete(trad)
      if (trad === valdTråd) {
        valdTråd = null
        ritaLäsareTom()
      }
    }
    await ladda()
    const missade = resultat.filter(ok => !ok).length
    if (missade) besked.visa(`Åtgärden misslyckades för ${missade} av ${trådIdn.length} trådar.`)
    else if (bekräftelse) besked.visa(bekräftelse)
  } finally {
    bulkEl.inert = false
  }
}

bulkLäsKnapp.addEventListener('click', () => bulkKör(
  (trad) => api(`/api/mail/tradar/${trad}/las`, jsonKropp({}, 'POST')),
))
bulkOläsKnapp.addEventListener('click', () => bulkKör(
  (trad) => api(`/api/mail/tradar/${trad}/olast`, jsonKropp({}, 'POST')),
))
bulkArkiveraKnapp.addEventListener('click', async () => {
  await bulkKör((trad) => api(`/api/mail/tradar/${trad}/arkivera`, jsonKropp({}, 'POST')),
    'Trådarna arkiverades')
})
bulkTaBortKnapp.addEventListener('click', async () => {
  const målMapp = ['skrap', 'skam'].includes(mapp) ? null : 'skrap'
  await bulkKör((trad) => målMapp
    ? api(`/api/mail/tradar/${trad}/flytta`, jsonKropp({ mapp: målMapp }, 'POST'))
    : api(`/api/mail/tradar/${trad}/aterstall`, jsonKropp({}, 'POST')),
  målMapp ? 'Trådarna flyttades till papperskorgen' : 'Trådarna återställdes')
})
bulkRensaKnapp.addEventListener('click', () => {
  valda.clear()
  for (const kryss of listaRaderEl.querySelectorAll('.mail-kryss')) kryss.checked = false
  uppdateraBulk()
})

function flyttaFokus(delta) {
  if (!trådar.length) return
  fokusIndex = Math.min(trådar.length - 1, Math.max(0, fokusIndex + delta))
  ritaLista()
  listaEl.querySelector('.mail-rad.fokus')?.scrollIntoView({ block: 'nearest' })
}

kopplaSnabbkommandon({
  c: () => öppnaSkriv(),
  '/': () => sokFält.focus(),
  j: () => flyttaFokus(1),
  k: () => flyttaFokus(-1),
  e: () => {
    const trad = trådar[fokusIndex]?.trad ?? valdTråd
    if (trad) arkiveraTråd(trad)
  },
  r: () => {
    document.querySelector('#mail-svara-knapp')?.click()
  },
})

// Låt knappar, fält och dialoger behålla sitt vanliga Enter och Escape.
document.addEventListener('keydown', händelse => {
  if (händelse.defaultPrevented || händelse.ctrlKey || händelse.metaKey ||
      händelse.altKey || document.querySelector('dialog[open]')) return
  if (händelse.key === 'Escape' && !skrivPanel.hidden) {
    händelse.preventDefault()
    avslutaSkriv('stäng')
  }
  if (händelse.key === 'Enter' && händelse.target === document.body && skrivPanel.hidden) {
    const trad = trådar[fokusIndex]?.trad
    if (trad) öppnaTråd(trad)
  }
})

tillVäljare = skapaPersonvaljare({
  element: document.querySelector('#skriv-till'),
  flera: true,
  tillåtEpost: true,
  platshållare: 'Till',
  påÄndring: schemaläggUtkast,
})
kopiaVäljare = skapaPersonvaljare({
  element: document.querySelector('#skriv-kopia'),
  flera: true,
  tillåtEpost: true,
  platshållare: 'Kopia',
  påÄndring: schemaläggUtkast,
})

const paramTill = new URLSearchParams(window.location.search).get('till')
if (paramTill) {
  öppnaSkriv()
  tillVäljare.sätt([{
    id: null,
    typ: 'epost',
    namn: new URLSearchParams(window.location.search).get('tillNamn') || paramTill,
    epost: paramTill.toLowerCase(),
  }])
}

ladda()
// En djuplänk ska kunna visas utan att en sidladdning ändrar lässtatus.
const länkadTråd = new URLSearchParams(location.search).get('trad')
if (!paramTill && länkadTråd && /^[a-z0-9-]{1,64}$/.test(länkadTråd)) öppnaTråd(länkadTråd, false)

// --- Filterregler ------------------------------------------------------

const filterreglerDialog = document.querySelector('#filterreglerdialog')
const filterregelLista = document.querySelector('#filterregel-lista')
const filterregelVillkor = document.querySelector('#filterregel-villkor')
const filterregelEtikett = document.querySelector('#filterregel-etikett')

function ritaFilterregler(regler) {
  filterregelLista.replaceChildren()
  for (const regel of regler) {
    const rad = document.createElement('li')
    const text = document.createElement('span')
    text.textContent = `Avsändare innehåller "${regel.avsändareInnehåller}" → etikett "${regel.etikett}"`
    const taBort = document.createElement('button')
    taBort.type = 'button'
    taBort.className = 'filterregel-ta-bort'
    taBort.textContent = 'Ta bort'
    taBort.addEventListener('click', async () => {
      const { data } = await api(`/api/mail/filterregler/${encodeURIComponent(regel.id)}`, { method: 'DELETE' })
      ritaFilterregler(data?.regler ?? [])
    })
    rad.append(text, taBort)
    filterregelLista.append(rad)
  }
  if (!regler.length) {
    const tom = document.createElement('li')
    tom.className = 'filterregel-tom'
    tom.textContent = 'Inga regler än.'
    filterregelLista.append(tom)
  }
}

document.querySelector('#filterregler-knapp')?.addEventListener('click', async () => {
  const { data } = await api('/api/mail/filterregler')
  ritaFilterregler(data?.regler ?? [])
  filterreglerDialog.showModal()
})

document.querySelector('#filterregel-lagg-till')?.addEventListener('click', async () => {
  const avsändareInnehåller = filterregelVillkor.value.trim()
  const etikett = filterregelEtikett.value.trim()
  if (!avsändareInnehåller || !etikett) return
  const { svar, data } = await api('/api/mail/filterregler', jsonKropp({ avsändareInnehåller, etikett }, 'POST'))
  if (!svar.ok) {
    besked.visa(felmeddelande(svar, data))
    return
  }
  filterregelVillkor.value = ''
  filterregelEtikett.value = ''
  ritaFilterregler(data?.regler ?? [])
})

const inkorgDialog = kopplaInkorgDialog({
  dialog: document.querySelector('#inkorgdialog'),
  besked,
  efterÄndring: async (meddelande) => {
    mapp = 'inkorg'
    kanal = ''
    etikett = ''
    await ladda()
    öppnaTråd(meddelande.trad)
  },
})
document.querySelector('#inkorg-knapp')?.addEventListener('click', () => inkorgDialog.öppna())

initieraAI({ app: 'mail' })
