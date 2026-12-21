import { api, kanKöaSparning, jsonKropp, felmeddelande } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { skapaBesked } from '../kontor/besked.js'
import { visaLaddning, visaTomt, visaFel } from '../kontor/tillstand.js'
import { skapaPersonvaljare } from '../kontor/personvaljare.js'
import { kopplaSnabbkommandon } from '../kontor/snabbkommandon.js'
import { fråga } from '../kontor/bekraftelse.js'
import { saneraHtml, renderaSaneratHtml } from '../kontor/html-sanitering.js'
import { byggSnabbsvar, kanalChip, kanalNamn, kopplaInkorgDialog } from './inkorg.js'

const MAPPAR = [
  { id: 'inkorg', namn: 'Inkorg', antal: 'inkorg' },
  { id: 'stjarna', namn: 'Stjärnmärkta', antal: 'stjarna' },
  { id: 'arkiv', namn: 'Arkiv' },
  { id: 'skickat', namn: 'Skickat', antal: 'skickat' },
  { id: 'utkast', namn: 'Utkast', antal: 'utkast' },
  // Visas bara när något väntar på att skickas.
  { id: 'planerat', namn: 'Schemalagt', antal: 'planerat', baraMedAntal: true },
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
const sidstorlek = 50
let nästaSida = null
let hämtarFler = false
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
säkerställMinEpost().then(kopplaSparadeFilter)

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
    : {
      day: 'numeric',
      month: 'short',
      // Utan årtal går fjolårets brev inte att skilja från årets.
      ...(datum.getFullYear() !== nu.getFullYear() ? { year: 'numeric' } : {}),
    }).format(datum)
}

// Datum och klockslag i läsarens egen tidszon, till exempel "tis 22 dec. 08:00".
function tidpunkt(iso, { veckodag = false } = {}) {
  const datum = new Date(iso)
  if (!Number.isFinite(datum.getTime())) return ''
  return new Intl.DateTimeFormat('sv-SE', {
    ...(veckodag ? { weekday: 'short' } : {}),
    day: 'numeric',
    month: 'short',
    ...(datum.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
    hour: '2-digit',
    minute: '2-digit',
  }).format(datum)
}

function schemaText(iso) {
  return `Skickas ${tidpunkt(iso, { veckodag: true })}`
}

// Brevets text så som den läses: utan taggar. Används för hopfällda brev och
// för att peka ut vilket brev i tråden som gav sökträffen.
function renText(html) {
  const div = document.createElement('div')
  renderaSaneratHtml(div, html ?? '')
  for (const nod of div.querySelectorAll('br, p, li')) nod.insertAdjacentText('afterend', ' ')
  return (div.textContent ?? '').replace(/\s+/g, ' ').trim()
}

// Fritextorden i sökfältet, utan operatorer som från: och är:.
function sökord() {
  return sok.toLowerCase().split(/\s+/).filter((ord) => ord && !/^[a-zåäö]+:.+$/.test(ord))
}

function ärSökträff(post, ord) {
  if (!ord.length) return false
  const underlag = [
    post.amne,
    renText(post.text),
    post.fran?.namn,
    post.fran?.epost,
    ...(post.till ?? []).flatMap((person) => [person.namn, person.epost]),
    ...(post.kopia ?? []).flatMap((person) => [person.namn, person.epost]),
  ].join(' ').toLowerCase()
  return ord.every((del) => underlag.includes(del))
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
    if (post.baraMedAntal && mapp !== post.id && !Number(översikt?.antal?.[post.antal] ?? 0)) continue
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
  if (mapp === 'skickat' || mapp === 'utkast' || mapp === 'planerat') {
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
  if (mapp === 'skickat' || mapp === 'utkast' || mapp === 'planerat') {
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
  bulkArkiveraKnapp.textContent = mapp === 'arkiv' ? 'Ta ur arkivet' : 'Arkivera'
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
  ritaRader(0)
}

function ritaRader(start) {
  for (let index = start; index < trådar.length; index++) {
    const tråd = trådar[index]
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
    stjärna.setAttribute('aria-pressed', String(Boolean(tråd.stjarna)))
    stjärna.addEventListener('click', (händelse) => {
      händelse.stopPropagation()
      växlaStjärna(tråd.trad, !tråd.stjarna)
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
    if (tråd.skickas) {
      const schema = el('span', 'mail-schema', schemaText(tråd.skickas))
      schema.dataset.kontrast = '1'
      text.append(schema)
    }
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
  if (nästaSida) {
    const fler = el('button', 'knapp-liten mail-fler', 'Visa fler (' + trådar.length + ' av ' + nästaSida.totalt + ')')
    fler.type = 'button'
    fler.addEventListener('click', () => visaFler(false))
    listaRaderEl.append(fler)
  }
}

let aiTråd = null

function ritaLäsareTom() {
  aiTråd = null
  läsareEl.classList.remove('öppen')
  läsareEl.replaceChildren()
  const tom = el('div', 'tillstand tillstand-tomt')
  tom.append(
    el('p', 'tillstand-rubrik', 'Välj ett mail'),
    el('p', 'tillstand-text', 'Öppna en tråd för att läsa och svara.'),
  )
  läsareEl.append(tom)
}

function ritaLäsare(meddelanden, { nya = 0 } = {}) {
  läsareEl.replaceChildren()
  if (!meddelanden?.length) {
    ritaLäsareTom()
    return
  }
  const senaste = meddelanden[meddelanden.length - 1]
  // Svar och vidarebefordran utgår från det senaste riktiga brevet, inte
  // från ett utkast som råkar ligga sist i tråden.
  const besvaras = [...meddelanden].reverse().find((post) => post.mapp !== 'utkast') ?? senaste
  aiTråd = () => ({
    id: besvaras.trad,
    text: meddelanden.filter(post => post.mapp !== 'utkast')
      .map(post => `${post.fran?.namn ?? ''} · ${post.amne}\n${renText(post.text)}`).join('\n\n'),
    svara(text) {
      if (skriv || valdTråd !== besvaras.trad || besvaras.mapp === 'utkast') return false
      öppnaSkriv({ typ: 'svar', parent: besvaras })
      const inledning = document.createElement('div')
      inledning.innerText = text
      skrivText.prepend(inledning)
      schemaläggUtkast()
      return true
    },
  })
  const topp = el('div', 'lasare-topp')
  const rubrik = el('h1', 'lasare-amne', besvaras.amne)
  const åtgärder = el('div', 'lasare-atgarder')

  const stjärna = el('button', 'knapp-liten')
  stjärna.id = 'mail-stjarna-knapp'
  stjärna.type = 'button'
  ritaStjärnknapp(stjärna, meddelanden.some((post) => post.stjarna))
  stjärna.addEventListener('click', () =>
    växlaStjärna(senaste.trad, stjärna.getAttribute('aria-pressed') !== 'true'))
  const svara = el('button', 'knapp-liten', 'Svara')
  svara.id = 'mail-svara-knapp'
  svara.type = 'button'
  svara.addEventListener('click', async () => {
    await säkerställMinEpost()
    öppnaSkriv({ typ: 'svar', parent: besvaras })
  })
  const svaraAlla = el('button', 'knapp-liten', 'Svara alla')
  svaraAlla.type = 'button'
  svaraAlla.addEventListener('click', async () => {
    await säkerställMinEpost()
    öppnaSkriv({ typ: 'svar', parent: besvaras, allaMottagare: true })
  })
  const vidare = el('button', 'knapp-liten', 'Vidarebefordra')
  vidare.type = 'button'
  vidare.addEventListener('click', () => öppnaSkriv({ typ: 'vidarebefordran', parent: besvaras }))
  const skrivUt = el('button', 'knapp-liten', 'Skriv ut')
  skrivUt.id = 'mail-skriv-ut'
  skrivUt.type = 'button'
  skrivUt.dataset.kontrast = '1'
  skrivUt.addEventListener('click', () => {
    // Hela tråden ska med på papperet, även brev som är hopfällda på skärmen.
    for (const kort of läsareEl.querySelectorAll('.meddelande.hopfalld')) fällUt(kort)
    läsareEl.querySelector('.lasare-visa-alla')?.remove()
    window.print()
  })
  const olästKnapp = el('button', 'knapp-liten', 'Markera som oläst')
  olästKnapp.type = 'button'
  olästKnapp.addEventListener('click', () => markeraOläst(senaste.trad))
  const skräp = el('button', 'knapp-liten', ['skrap', 'skam'].includes(mapp) ? 'Återställ' : 'Ta bort')
  skräp.type = 'button'
  skräp.addEventListener('click', () => ['skrap', 'skam'].includes(mapp)
    ? återställTråd(meddelanden[0].trad)
    : flyttaTillSkräp(meddelanden[0].trad))
  const ai = el('button', 'knapp-liten', 'Lokal AI')
  ai.type = 'button'
  ai.addEventListener('click', öppnaAI)
  åtgärder.append(stjärna, svara, svaraAlla, ai, vidare, olästKnapp, skrivUt)
  if (!['skrap', 'skam'].includes(mapp)) {
    const arkiv = el('button', 'knapp-liten', senaste.arkiverad ? 'Ta ur arkivet' : 'Arkivera')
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
  if (senaste.mapp === 'utkast' && !senaste.skickas) {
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

  // Ett schemalagt brev: säg när det går i väg och låt användaren ändra sig.
  let schemarad = null
  if (senaste.mapp === 'utkast' && senaste.skickas) {
    schemarad = el('div', 'lasare-schema')
    const text = el('span', 'lasare-schema-text', schemaText(senaste.skickas))
    text.dataset.kontrast = '1'
    const avbryt = el('button', 'knapp-liten', 'Avbryt sändning')
    avbryt.id = 'schema-avbryt'
    avbryt.type = 'button'
    avbryt.dataset.kontrast = '1'
    avbryt.addEventListener('click', () => avbrytSchema(senaste))
    const nu = el('button', 'knapp-liten', 'Skicka nu')
    nu.id = 'schema-nu'
    nu.type = 'button'
    nu.dataset.kontrast = '1'
    nu.addEventListener('click', () => skickaSchemalagtNu(senaste))
    schemarad.append(text, avbryt, nu)
  }

  // Långa trådar: lästa brev fälls ihop till en rad. Det första brevet, det
  // senaste, de nya och sökträffarna står öppna.
  // En träff i ämnet gäller alla brev i tråden och pekar inte ut något.
  const träffar = new Set(meddelanden.filter((post) => ärSökträff(post, sökord())).map((post) => post.id))
  if (träffar.size === meddelanden.length) träffar.clear()
  const brev = new URLSearchParams(location.search).get('brev')
  if (!sökord().length && meddelanden.some(post => post.id === brev)) träffar.add(brev)
  const sista = meddelanden.length - 1
  const förstaNya = nya > 0 ? Math.max(0, meddelanden.length - nya) : -1
  let målkort = null
  const lista = el('div', 'meddelanden')
  for (const [index, post] of meddelanden.entries()) {
    const kort = el('article', 'meddelande')
    const träff = träffar.has(post.id)
    const ny = förstaNya >= 0 && index >= förstaNya
    if (träff) kort.classList.add('traff')
    if (meddelanden.length > 3 && index !== 0 && index !== sista && !ny && !träff) kort.classList.add('hopfalld')
    if (!målkort && (träff || (!träffar.size && index === förstaNya))) målkort = kort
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
    const datum = el('time', 'meddelande-tid', tidpunkt(post.datum))
    datum.dateTime = post.datum
    datum.dataset.dynamisk = '1'
    if (träff) {
      const märke = el('span', 'traff-marke', 'Sökträff')
      märke.dataset.kontrast = '1'
      meta.append(märke)
    }
    if (post.kanal && post.kanal !== 'epost') meta.append(kanalChip(post.kanal))
    if (post.autosvar) meta.append(el('span', 'kanal-chip kanal-autosvar', 'Autosvar'))
    if (post.leverans === 'misslyckad') meta.append(el('span', 'kanal-chip kanal-fel', 'Ej levererat'))
    meta.append(datum)
    huvud.append(av, meta)
    const kropp = el('div', 'meddelande-text')
    renderaSaneratHtml(kropp, post.text)
    const utdrag = el('p', 'meddelande-utdrag', renText(post.text).slice(0, 140))
    kort.append(huvud, utdrag, kropp)
    if (kort.classList.contains('hopfalld')) {
      huvud.setAttribute('role', 'button')
      huvud.tabIndex = 0
      huvud.setAttribute('aria-expanded', 'false')
      huvud.setAttribute('aria-label', `Visa brevet från ${post.fran?.namn ?? 'okänd avsändare'}, ${tidpunkt(post.datum)}`)
      kort.addEventListener('click', () => fällUt(kort))
      huvud.addEventListener('keydown', (händelse) => {
        if (händelse.key !== 'Enter' && händelse.key !== ' ') return
        händelse.preventDefault()
        händelse.stopPropagation()
        fällUt(kort)
      })
    }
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
    const hämta = el('a', 'mail-utbyte', 'Hämta brev som EML')
    hämta.href = '/api/export?app=mail&brev=' + encodeURIComponent(post.id)
    hämta.download = 'brev.eml'
    kort.append(hämta)
    lista.append(kort)
  }
  const hopfällda = lista.querySelectorAll('.meddelande.hopfalld').length
  if (hopfällda) {
    const allaKnapp = el('button', 'knapp-liten lasare-visa-alla', `Visa alla ${meddelanden.length} brev`)
    allaKnapp.type = 'button'
    allaKnapp.addEventListener('click', () => {
      for (const kort of lista.querySelectorAll('.meddelande.hopfalld')) fällUt(kort)
      allaKnapp.remove()
    })
    topp.append(allaKnapp)
  }
  läsareEl.append(topp, ...(schemarad ? [schemarad] : []), lista)

  // Snabbsvar med AI-förslag när tråden väntar på oss.
  if (besvaras?.mapp === 'inkorg') {
    läsareEl.append(byggSnabbsvar({
      trad: besvaras.trad,
      senaste: besvaras,
      besked,
      efterSkickat: () => öppnaTråd(besvaras.trad),
    }))
  }

  // Börja vid sökträffen eller det första nya brevet; annars vid det senaste
  // när tråden är lång. Rullningen görs i läsaren, inte i hela sidan.
  målkort ??= meddelanden.length > 3 ? lista.lastElementChild : null
  if (målkort) {
    const rullare = getComputedStyle(läsareEl).overflowY === 'visible' ? document.scrollingElement : läsareEl
    rullare.scrollTop += målkort.getBoundingClientRect().top - Math.max(0, läsareEl.getBoundingClientRect().top) - 8
  } else {
    läsareEl.scrollTop = 0
  }
}

function ritaStjärnknapp(knapp, märkt) {
  knapp.textContent = märkt ? '★' : '☆'
  knapp.title = märkt ? 'Ta bort stjärna' : 'Stjärnmärk'
  knapp.setAttribute('aria-label', knapp.title)
  knapp.setAttribute('aria-pressed', String(märkt))
}

// Också när utskriften startas från webbläsarens meny ska hela tråden med.
window.addEventListener('beforeprint', () => {
  for (const kort of läsareEl.querySelectorAll('.meddelande.hopfalld')) fällUt(kort)
})

function fällUt(kort) {
  kort.classList.remove('hopfalld')
  const huvud = kort.querySelector('.meddelande-huvud')
  huvud.removeAttribute('role')
  huvud.removeAttribute('tabindex')
  huvud.removeAttribute('aria-expanded')
  huvud.removeAttribute('aria-label')
}

function läggTillFilOchDatum(fråga) {
  const fil = filFilter.value.trim()
  const från = frånFilter.value
  const till = tillFilter.value
  filterRubrik.textContent = fil || från || till ? 'Filnamn, datum och sparade sökningar · aktivt' : 'Filnamn, datum och sparade sökningar'
  if (fil) fråga.set('fil', fil)
  if (från) fråga.set('start', new Date(från + 'T00:00').toISOString())
  if (till) {
    // Nästa lokala midnatt även när klockan ställs om.
    const slut = new Date(till + 'T00:00')
    slut.setDate(slut.getDate() + 1)
    fråga.set('slut', slut.toISOString())
  }
}

async function visaFler(medTangent) {
  if (!nästaSida || hämtarFler) return
  const serie = laddSerie
  const start = trådar.length
  const knapp = listaRaderEl.querySelector('.mail-fler')
  hämtarFler = true
  knapp.disabled = true
  try {
    const { svar, data } = await api('/api/mail/tradar?' + nästaSida.fråga)
    if (serie !== laddSerie) return
    if (!svar.ok) return besked.visa(felmeddelande(svar, data))
    // Nya brev kan ha kommit in mellan anropen.
    const redanVisade = new Set(trådar.map(t => t.trad))
    trådar.push(...data.tradar.filter(t => !redanVisade.has(t.trad)))
    nästaSida = fortsättning(nästaSida.fråga, data)
    knapp.remove()
    ritaRader(start)
    if (medTangent && fokusIndex === start - 1) flyttaFokus(1)
    if (!medTangent) listaEl.querySelectorAll('.mail-rad-knapp')[start]?.focus({ preventScroll: true })
  } catch {
    if (serie === laddSerie) besked.visa('Kunde inte läsa fler brev. Försök igen.')
  } finally {
    if (serie === laddSerie) hämtarFler = false
    knapp.disabled = false
  }
}

function fortsättning(fråga, data) {
  if (!data.harFler) return null
  fråga.set('offset', Number(fråga.get('offset')) + data.tradar.length)
  if (data.efter) fråga.set('efter', data.efter)
  fråga.set('limit', sidstorlek)
  return { fråga, totalt: data.totalt }
}

// Läs om listan tyst utan att tömma den, så att den står kvar där man var.
async function ladda({ tyst = false } = {}) {
  const minSerie = ++laddSerie
  tyst &&= Boolean(listaRaderEl.querySelector('.mail-rad'))
  hämtarFler = true
  if (!tyst) {
    nästaSida = null
    trådar = []
    fokusIndex = -1
    visaLaddning(listaRaderEl, 'Läser mail…')
  }
  try {
    const fråga = new URLSearchParams()
    läggTillFilOchDatum(fråga)
    if (mapp) fråga.set('mapp', mapp)
    const sökning = [olästa.checked && 'är:oläst', medBilaga.checked && 'har:bilaga', sok].filter(Boolean).join(' ')
    if (sökning) fråga.set('q', sökning)
    if (etikett) fråga.set('etikett', etikett)
    if (kanal && mapp === 'inkorg') fråga.set('kanal', kanal)
    // Efter en läsmarkering eller stjärna, uppdatera bara den öppnade delen.
    const antal = tyst ? Math.max(sidstorlek, trådar.length) : sidstorlek
    fråga.set('limit', Math.min(200, antal))
    const [lista, översiktsSvar] = await Promise.all([
      api(`/api/mail/tradar?${fråga}`),
      api('/api/mail/oversikt'),
    ])
    if (minSerie !== laddSerie) return
    if (!lista.svar.ok) {
      if (!tyst) visaFel(listaRaderEl, felmeddelande(lista.svar, lista.data), { försök: ladda })
      return
    }
    const nya = lista.data.tradar
    let nästa = fortsättning(fråga, lista.data)
    while (nästa && nya.length < antal) {
      fråga.set('limit', Math.min(200, antal - nya.length))
      const { svar, data } = await api('/api/mail/tradar?' + fråga)
      if (minSerie !== laddSerie || !svar.ok) return
      nya.push(...data.tradar)
      nästa = fortsättning(fråga, data)
    }
    nästaSida = nästa
    const fokus = trådar[fokusIndex]?.trad
    // Om inkorgen växer mellan två sidfrågor kan en tråd återkomma.
    trådar = [...new Map(nya.map(t => [t.trad, t])).values()]
    const nyttIndex = trådar.findIndex(t => t.trad === fokus)
    if (nyttIndex >= 0) fokusIndex = nyttIndex
    if (fokusIndex >= trådar.length) fokusIndex = trådar.length - 1
    if (översiktsSvar.svar.ok) {
      översikt = översiktsSvar.data.oversikt
      etiketter = översikt.etiketter ?? []
      etikettFärger = översikt.etikettFarger ?? {}
    }
    ritaNav()
    const rullning = listaEl.scrollTop
    ritaLista()
    if (tyst) listaEl.scrollTop = rullning
  } catch {
    if (minSerie !== laddSerie) return
    // Ett misslyckat tyst försök lämnar den lista som redan visas.
    if (tyst) return
    visaFel(listaRaderEl, 'Kunde inte läsa mailen.', { försök: ladda })
  } finally {
    if (minSerie === laddSerie) {
      hämtarFler = false
      const knapp = listaRaderEl.querySelector('.mail-fler')
      if (knapp) knapp.disabled = false
    }
  }
}

async function öppnaTråd(trad, markeraLäst = true) {
  valdTråd = trad
  for (const rad of listaEl.querySelectorAll('.mail-rad')) {
    rad.classList.toggle('vald', rad.dataset.trad === trad)
  }
  // Antalet olästa före läsmarkeringen avgör vilka brev som är nya.
  const nya = markeraLäst ? (trådar.find((tråd) => tråd.trad === trad)?.oläst ?? 0) : 0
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
    ritaLäsare(data.meddelanden, { nya })
    if (markeraLäst) await ladda({ tyst: true })
  } catch {
    if (valdTråd !== trad) return
    visaFel(läsareEl, 'Kunde inte läsa tråden.', { försök: () => öppnaTråd(trad) })
  }
}

// Stjärnan gäller tråden: av tar bort den från alla brev i tråden.
async function växlaStjärna(trad, på) {
  if (!trad) return
  const { svar, data } = await api(`/api/mail/tradar/${trad}/stjarna`, jsonKropp({ stjarna: på }, 'POST'))
  if (!svar.ok) {
    besked.visa(felmeddelande(svar, data))
    return
  }
  // Bara knappen ändras, så att läsaren står kvar där man var i tråden.
  const knapp = valdTråd === trad ? document.querySelector('#mail-stjarna-knapp') : null
  if (knapp) ritaStjärnknapp(knapp, data.meddelanden.some((post) => post.stjarna))
  await ladda({ tyst: true })
}

async function avbrytSchema(post) {
  const { svar, data } = await api(`/api/mail/meddelanden/${post.id}/angra`, jsonKropp({ version: post.version }, 'POST'))
  if (!svar.ok) {
    besked.visa(felmeddelande(svar, data))
    if (svar.status === 409 && valdTråd) öppnaTråd(valdTråd, false)
    return
  }
  valdTråd = null
  ritaLäsareTom()
  besked.visa('Sändningen avbröts. Brevet ligger bland utkasten.')
  await ladda()
}

async function skickaSchemalagtNu(post) {
  const { svar, data } = await api(`/api/mail/meddelanden/${post.id}/skicka`, jsonKropp({ version: post.version }, 'POST'))
  if (!svar.ok) {
    besked.visa(felmeddelande(svar, data))
    if (svar.status === 409 && valdTråd) öppnaTråd(valdTråd, false)
    return
  }
  valdTråd = null
  ritaLäsareTom()
  visaSkickat(data)
  await ladda()
}

// Beskedet efter en sändning. Den som skickade kan ta tillbaka brevet en
// kort stund; servern avgör hur länge.
function visaSkickat(data) {
  const brev = data.meddelande
  besked.visa('Mailet skickades i den lokala postlådan', {
    text: 'Ångra',
    kör: async () => {
      const { svar, data: ångrat } = await api(`/api/mail/meddelanden/${brev.id}/angra`, jsonKropp({ version: brev.version }, 'POST'))
      if (!svar.ok) {
        besked.visa(felmeddelande(svar, ångrat))
        return
      }
      if (valdTråd === brev.trad) {
        valdTråd = null
        ritaLäsareTom()
      }
      if (skriv) besked.visa('Sändningen ångrades. Brevet ligger bland utkasten.')
      else {
        öppnaSkriv({ utkast: ångrat.meddelande })
        besked.visa('Sändningen ångrades')
      }
      await ladda({ tyst: true })
    },
  })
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
  await ladda({ tyst: true })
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
  await ladda({ tyst: true })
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
  await ladda({ tyst: true })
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
  besked.visa(data.meddelanden.at(-1).arkiverad ? 'Tråden arkiverades' : 'Tråden togs ur arkivet')
  await ladda({ tyst: true })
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
  await ladda({ tyst: true })
}

function skrivStatusText(text) {
  skrivStatus.textContent = text ?? ''
}

function visSkrivFel(text, mottagareSaknas = false) {
  const till = document.querySelector('#skriv-till input')
  if (mottagareSaknas) {
    till.setAttribute('aria-invalid', 'true')
    till.setAttribute('aria-errormessage', skrivFel.id)
    till.focus()
  } else {
    till.removeAttribute('aria-invalid')
    till.removeAttribute('aria-errormessage')
  }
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
    visSkrivFel('Kunde inte spara. Texten är kvar här. Försök igen med Spara utkast.')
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

let bilagSerie = 0
async function fyllBilagor(text = '') {
  const serie = ++bilagSerie
  bilagalistaEl.replaceChildren(el('p', 'tom-lista', 'Läser filer…'))
  const resultat = await api(text ? '/api/drive/sok?q=' + encodeURIComponent(text) : '/api/drive')
    .catch(() => null)
  if (serie !== bilagSerie || !bilagadialog.open) return
  const { svar, data } = resultat ?? {}
  if (!svar?.ok || !data) {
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
bilagadialog.addEventListener('close', () => {
  clearTimeout(bilagasokTimer)
  bilagSerie++
})
bilagasokFält.addEventListener('input', () => {
  bilagSerie++
  bilagalistaEl.replaceChildren(el('p', 'tom-lista', 'Läser filer…'))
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
        `--- ${tidpunkt(parent.datum)} skrev ${parent.fran?.namn ?? ''}:\n${citatRaden(parent.text)}`,
      ]
      : (signatur ? [signatur] : [])
    skrivText.innerHTML = delar.length ? radTillHtml(`\n\n${delar.join('\n\n')}`) : ''
    skrivEtiketter.value = ''
    if (typ === 'svar' && allaMottagare && parent) {
      const { till, kopia } = allaMottagareFör(parent)
      tillVäljare.sätt(till)
      kopiaVäljare.sätt(kopia)
    } else {
      // Ett svar på mitt eget brev går till dem jag skrev till, inte till mig.
      const eget = Boolean(minEpost) && parent?.fran?.epost === minEpost
      tillVäljare.sätt(typ !== 'svar' ? [] : eget ? (parent.till ?? []) : parent?.fran ? [parent.fran] : [])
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
// En signatur har oftast flera rader (namn, titel, telefon), så den skrivs
// i en textruta och inte i ett enradigt fält.
const signaturdialog = document.querySelector('#signaturdialog')
const signaturText = document.querySelector('#signatur-text')
skrivSignatur.addEventListener('click', () => {
  signaturText.value = hämtaSignatur()
  if (!signaturdialog.open) {
    signaturdialog.returnValue = ''
    signaturdialog.showModal()
  }
  signaturText.focus()
})
document.querySelector('#signatur-spara').addEventListener('click', () => {
  const ny = signaturText.value.replace(/\s+$/, '')
  try {
    if (ny) localStorage.setItem(SIGNATUR_NYCKEL, ny)
    else localStorage.removeItem(SIGNATUR_NYCKEL)
  } catch {
    signaturdialog.close()
    besked.visa('Signaturen kunde inte sparas i den här webbläsaren.')
    return
  }
  signaturdialog.close()
  besked.visa(ny ? 'Signaturen sparades. Den läggs i nästa brev.' : 'Signaturen togs bort')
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

async function avslutaSkriv(åtgärd, { skickas = null } = {}) {
  if (!skriv || skrivPanel.inert) return false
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
      if (!id) return false
      const { svar, data } = await api(`/api/mail/meddelanden/${id}/skicka`, jsonKropp({
        version: skriv.version,
        ...(skickas ? { skickas } : {}),
      }, 'POST'))
      if (!svar.ok) {
        visSkrivFel(felmeddelande(svar, data))
        return false
      }
      // Stanna i mappen man var i; brevet finns i Skickat eller Schemalagt.
      if (skickas) besked.visa(`${schemaText(data.meddelande.skickas)}. Brevet väntar i Schemalagt.`)
      else visaSkickat(data)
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
    return true
  } catch {
    visSkrivFel('Kunde inte slutföra åtgärden. Försök igen.')
    return false
  } finally {
    skrivPanel.inert = false
  }
}

// --- Skicka senare -------------------------------------------------------

const senaredialog = document.querySelector('#senaredialog')
const senareFörslag = document.querySelector('#senare-forslag')
const senareTid = document.querySelector('#senare-tid')
const senareFel = document.querySelector('#senare-fel')

function lokalTidsträng(datum) {
  const två = (tal) => String(tal).padStart(2, '0')
  return `${datum.getFullYear()}-${två(datum.getMonth() + 1)}-${två(datum.getDate())}T${två(datum.getHours())}:${två(datum.getMinutes())}`
}

// Färdiga tider räknade i läsarens lokala tid: om en timme, nästa morgon
// och nästa måndag morgon (eller måndagen därpå om det är i morgon).
function schemaförslag(nu = new Date()) {
  const omEnTimme = new Date(nu.getTime() + 60 * 60 * 1000)
  omEnTimme.setSeconds(0, 0)
  const imorgon = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() + 1, 8, 0)
  const tillMåndag = ((8 - nu.getDay()) % 7) || 7
  const måndag = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() + (tillMåndag === 1 ? 8 : tillMåndag), 8, 0)
  return [
    { namn: 'Om en timme', tid: omEnTimme },
    { namn: 'I morgon bitti', tid: imorgon },
    { namn: tillMåndag === 1 ? 'Måndag om en vecka' : 'På måndag', tid: måndag },
  ]
}

function visaSenareFel(text) {
  senareFel.textContent = text
  senareFel.hidden = !text
}

async function schemalägg(tid) {
  if (!(tid instanceof Date) || Number.isNaN(tid.getTime())) return visaSenareFel('Välj datum och klockslag.')
  if (tid.getTime() <= Date.now()) return visaSenareFel('Välj en tid som ligger framåt.')
  visaSenareFel('')
  senaredialog.close()
  await avslutaSkriv('skicka', { skickas: tid.toISOString() })
}

document.querySelector('#skriv-senare').addEventListener('click', () => {
  if (!skriv) return
  if (!tillVäljare.värdet().length && !kopiaVäljare.värdet().length) {
    visSkrivFel('Lägg till minst en mottagare.', true)
    return
  }
  visSkrivFel('')
  visaSenareFel('')
  senareFörslag.replaceChildren()
  for (const förslag of schemaförslag()) {
    const knapp = el('button', 'senare-val')
    knapp.type = 'button'
    const namn = el('strong', '', förslag.namn)
    const tid = el('span', '', tidpunkt(förslag.tid.toISOString(), { veckodag: true }))
    namn.dataset.kontrast = tid.dataset.kontrast = '1'
    knapp.append(namn, tid)
    knapp.addEventListener('click', () => schemalägg(förslag.tid))
    senareFörslag.append(knapp)
  }
  const standard = new Date()
  standard.setDate(standard.getDate() + 1)
  standard.setHours(8, 0, 0, 0)
  senareTid.min = lokalTidsträng(new Date())
  senareTid.value = lokalTidsträng(standard)
  if (!senaredialog.open) {
    senaredialog.returnValue = ''
    senaredialog.showModal()
  }
})
document.querySelector('#senare-ok').addEventListener('click', () => {
  schemalägg(senareTid.value ? new Date(senareTid.value) : null)
})

// --- Mallar --------------------------------------------------------------

const malldialog = document.querySelector('#malldialog')
const mallLista = document.querySelector('#mall-lista')
const mallNamn = document.querySelector('#mall-namn')
const mallFel = document.querySelector('#mall-fel')

function visaMallFel(text) {
  mallFel.textContent = text
  mallFel.hidden = !text
}

function kodaHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function användMall(mall) {
  if (!skriv) return
  const mottagare = tillVäljare.värdet()[0]
  // En ren adress har inget förnamn; då står platshållaren kvar att fylla i.
  const förnamn = mottagare && mottagare.namn && !mottagare.namn.includes('@')
    ? mottagare.namn.trim().split(/\s+/)[0]
    : ''
  let text = saneraHtml(mall.text)
  if (förnamn) text = text.replace(/\{förnamn\}/gi, kodaHtml(förnamn))
  // Mallen läggs först, före signatur och citat.
  const befintlig = skrivTextTom() ? '' : skrivText.innerHTML
  renderaSaneratHtml(skrivText, befintlig ? `${text}<br>${befintlig}` : text)
  if (mall.amne && skriv.typ === 'ny' && !skrivAmne.value.trim()) skrivAmne.value = mall.amne
  malldialog.close()
  schemaläggUtkast()
  skrivText.focus()
}

function ritaMallar(mallar) {
  mallLista.replaceChildren()
  if (!mallar.length) {
    const tom = el('li', 'filterregel-tom', 'Inga mallar än. Skriv ett brev och spara det som mall här nedanför.')
    tom.dataset.kontrast = '1'
    mallLista.append(tom)
    return
  }
  for (const mall of mallar) {
    const rad = el('li', 'mall-rad')
    const text = el('div', 'mall-text')
    const namn = el('strong', 'mall-namn', mall.namn)
    const utdrag = el('span', 'mall-utdrag', [mall.amne, renText(mall.text)].filter(Boolean).join(' · ').slice(0, 120))
    namn.dataset.kontrast = utdrag.dataset.kontrast = '1'
    text.append(namn, utdrag)
    const använd = el('button', 'knapp-liten mall-anvand', 'Använd')
    använd.type = 'button'
    använd.setAttribute('aria-label', `Använd mallen ${mall.namn}`)
    använd.addEventListener('click', () => användMall(mall))
    const taBort = el('button', 'knapp-liten knapp-fara mall-ta-bort', 'Ta bort')
    taBort.type = 'button'
    taBort.setAttribute('aria-label', `Ta bort mallen ${mall.namn}`)
    taBort.addEventListener('click', async () => {
      const { svar, data } = await api(`/api/mail/mallar/${encodeURIComponent(mall.id)}`, { method: 'DELETE' })
      if (!svar.ok) return visaMallFel(felmeddelande(svar, data))
      visaMallFel('')
      ritaMallar(data.mallar ?? [])
    })
    rad.append(text, använd, taBort)
    mallLista.append(rad)
  }
}

document.querySelector('#skriv-mallar').addEventListener('click', async () => {
  if (!skriv) return
  visaMallFel('')
  mallNamn.value = ''
  mallLista.replaceChildren(el('li', 'filterregel-tom', 'Läser mallar…'))
  if (!malldialog.open) {
    malldialog.returnValue = ''
    malldialog.showModal()
  }
  try {
    const { svar, data } = await api('/api/mail/mallar')
    if (!svar.ok) throw new Error(felmeddelande(svar, data))
    ritaMallar(data.mallar ?? [])
  } catch {
    mallLista.replaceChildren(el('li', 'filterregel-tom', 'Kunde inte läsa mallarna.'))
  }
})

async function sparaSomMall() {
  if (!skriv) return
  const namn = mallNamn.value.trim()
  if (!namn) return visaMallFel('Ge mallen ett namn.')
  if (skrivTextTom()) return visaMallFel('Skriv en text i brevet först.')
  const upptaget = [...mallLista.querySelectorAll('.mall-namn')]
    .some((nod) => nod.textContent.toLowerCase() === namn.toLowerCase())
  if (upptaget) return visaMallFel('Det finns redan en mall med det namnet.')
  try {
    const { svar, data } = await api('/api/mail/mallar', jsonKropp({
      namn,
      amne: skriv.typ === 'ny' ? skrivAmne.value.trim() : '',
      text: saneraHtml(skrivText.innerHTML),
    }, 'POST'))
    if (!svar.ok) return visaMallFel(felmeddelande(svar, data))
    visaMallFel('')
    mallNamn.value = ''
    ritaMallar(data.mallar ?? [])
    besked.visa('Mallen sparades')
  } catch {
    visaMallFel('Kunde inte spara mallen.')
  }
}
document.querySelector('#mall-spara').addEventListener('click', sparaSomMall)
mallNamn.addEventListener('keydown', (händelse) => {
  if (händelse.key !== 'Enter') return
  händelse.preventDefault()
  sparaSomMall()
})

skrivStang.addEventListener('click', () => avslutaSkriv('stäng'))
skrivUtkast.addEventListener('click', () => sparaUtkast())
skrivSkicka.addEventListener('click', async () => {
  if (!tillVäljare.värdet().length && !kopiaVäljare.värdet().length) {
    visSkrivFel('Lägg till minst en mottagare.', true)
    return
  }
  await avslutaSkriv('skicka')
})
skrivSläng.addEventListener('click', () => avslutaSkriv('släng'))

for (const fält of [skrivAmne, skrivText, skrivEtiketter]) {
  fält.addEventListener('input', schemaläggUtkast)
}

// Sökningen gäller den öppna mappen. Spara inga brev eller resultat.
// Utan känd identitet håller vi filtren enbart i sidans minne.
function kopplaSparadeFilter() {
  const nyckel = minEpost && 'ting-mail-filter:' + minEpost
  const val = document.querySelector('#mail-filterval')
  const taBort = document.querySelector('#mail-ta-bort-filter')
  const spara = document.querySelector('#mail-spara-filter')
  let lokala = []
  function läs() {
    try {
      if (!nyckel) return lokala
      const lista = JSON.parse(localStorage.getItem(nyckel) || '[]')
      return Array.isArray(lista) ? lista.filter(v => typeof v?.namn === 'string') : []
    } catch { return [] }
  }
  function visa(lista, valt = '') {
    val.replaceChildren(new Option('Välj sparad sökning', ''))
    for (const filter of lista) val.add(new Option(filter.namn, filter.namn))
    val.value = valt
    taBort.disabled = !val.value
  }
  function skriv(lista, valt) {
    try {
      if (nyckel) localStorage.setItem(nyckel, JSON.stringify(lista))
      else lokala = lista
      visa(lista, valt)
    } catch { besked.visa('Kunde inte spara sökningarna i webbläsaren.') }
  }
  spara.addEventListener('click', () => {
    const filter = { sök: sok, fil: filFilter.value.trim(), från: frånFilter.value, till: tillFilter.value,
      olästa: olästa.checked, bilaga: medBilaga.checked }
    const namn = [filter.sök, filter.fil && 'Fil ' + filter.fil, filter.från && 'Från ' + filter.från,
      filter.till && 'Till ' + filter.till, filter.olästa && 'Olästa', filter.bilaga && 'Med bilaga'].filter(Boolean).join(' · ')
    if (!namn) return besked.visa('Ange ett sökord eller välj ett filter först.')
    skriv([{ ...filter, namn }, ...läs().filter(v => v.namn !== namn)], namn)
  })
  taBort.addEventListener('click', () => skriv(läs().filter(v => v.namn !== val.value)))
  val.addEventListener('change', () => {
    const filter = läs().find(v => v.namn === val.value)
    taBort.disabled = !filter
    if (!filter) return
    clearTimeout(sokTimer)
    sokFält.value = filter.sök
    sok = sokFält.value.trim()
    filFilter.value = filter.fil
    frånFilter.value = filter.från
    tillFilter.value = filter.till
    olästa.checked = filter.olästa
    medBilaga.checked = filter.bilaga
    ladda()
  })
  function avmarkera() { val.value = ''; taBort.disabled = true }
  for (const fält of [sokFält, filFilter, frånFilter, tillFilter, olästa, medBilaga]) fält.addEventListener('input', avmarkera)
  document.querySelector('#mail-rensa').addEventListener('click', avmarkera)
  window.addEventListener('storage', e => { if (e.key === nyckel) visa(läs()) })
  if (!nyckel) spara.textContent = 'Spara på sidan'
  visa(läs())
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
    await ladda({ tyst: true })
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
    mapp === 'arkiv' ? 'Trådarna togs ur arkivet' : 'Trådarna arkiverades')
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
  if (delta > 0 && fokusIndex === trådar.length - 1 && nästaSida) return visaFler(true)
  fokusIndex = Math.min(trådar.length - 1, Math.max(0, fokusIndex + delta))
  // Flytta bara markeringen; att rita om hundratals rader per tangenttryck
  // gör listan seg.
  listaEl.querySelector('.mail-rad.fokus')?.classList.remove('fokus')
  const rad = listaEl.querySelectorAll('.mail-rad')[fokusIndex]
  rad?.classList.add('fokus')
  rad?.scrollIntoView({ block: 'nearest' })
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

function ändraMottagare() {
  if (document.querySelector('#skriv-till input[aria-invalid]')) visSkrivFel('')
  schemaläggUtkast()
}

tillVäljare = skapaPersonvaljare({
  element: document.querySelector('#skriv-till'),
  flera: true,
  tillåtEpost: true,
  krävEpost: true,
  platshållare: 'Till',
  påÄndring: ändraMottagare,
})
kopiaVäljare = skapaPersonvaljare({
  element: document.querySelector('#skriv-kopia'),
  flera: true,
  tillåtEpost: true,
  krävEpost: true,
  platshållare: 'Kopia',
  påÄndring: ändraMottagare,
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
} else if (new URLSearchParams(location.search).has('rapport')) {
  const rapport = sessionStorage.getItem('ting-rapport')
  sessionStorage.removeItem('ting-rapport')
  history.replaceState(null, '', '/mail')
  if (rapport) {
    öppnaSkriv()
    skrivAmne.value = rapport.split('\n', 1)[0].slice(0, 300)
    skrivText.innerText = rapport
    schemaläggUtkast()
  }
} else if (new URLSearchParams(location.search).has('grupputskick')) {
  const till = JSON.parse(sessionStorage.getItem('ting-grupputskick') || '[]')
  sessionStorage.removeItem('ting-grupputskick')
  history.replaceState(null, '', '/mail')
  if (till.length) {
    öppnaSkriv()
    tillVäljare.sätt(till)
  }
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

const filterregelÄmne = document.querySelector('#filterregel-amne')
const filterregelStjärna = document.querySelector('#filterregel-stjarna')
const regelfel = document.querySelector('#filterregel-fel')

async function hämtaRegler(stig = '', val) {
  regelfel.hidden = true
  const lista = filterreglerDialog.querySelectorAll('button[type="button"]')
  for (const knapp of lista) knapp.disabled = true
  try {
    const { svar, data } = await api('/api/mail/filterregler' + stig, val)
    if (!svar.ok || !Array.isArray(data?.regler)) throw new Error(felmeddelande(svar, data))
    ritaFilterregler(data.regler)
    return true
  } catch (fel) {
    regelfel.textContent = fel instanceof TypeError ? 'Kunde inte nå servern. Försök igen.' : fel.message
    regelfel.hidden = false
    return false
  } finally {
    for (const knapp of lista) knapp.disabled = false
  }
}

function ritaFilterregler(regler) {
  filterregelLista.replaceChildren()
  for (const regel of regler) {
    const rad = document.createElement('li')
    const text = document.createElement('span')
    const villkor = [
      regel.avsändareInnehåller && `avsändare innehåller ”${regel.avsändareInnehåller}”`,
      regel.ämneInnehåller && `ämne innehåller ”${regel.ämneInnehåller}”`,
    ].filter(Boolean)
    const åtgärder = [regel.etikett && `etikett ”${regel.etikett}”`, regel.stjarna && 'stjärna']
    text.textContent = villkor.join(' och ') + ' → ' + åtgärder.filter(Boolean).join(' och ')
    const taBort = document.createElement('button')
    taBort.type = 'button'
    taBort.className = 'filterregel-ta-bort'
    taBort.textContent = 'Ta bort'
    taBort.addEventListener('click', () => hämtaRegler('/' + encodeURIComponent(regel.id), { method: 'DELETE' }))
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

document.querySelector('#filterregler-knapp').addEventListener('click', () => {
  filterreglerDialog.showModal()
  hämtaRegler()
})

document.querySelector('#filterregel-lagg-till').addEventListener('click', async () => {
  const regel = {
    avsändareInnehåller: filterregelVillkor.value.trim(),
    ämneInnehåller: filterregelÄmne.value.trim(),
    etikett: filterregelEtikett.value.trim(),
    stjarna: filterregelStjärna.checked,
  }
  if (!await hämtaRegler('', jsonKropp(regel, 'POST'))) return
  filterregelVillkor.value = ''
  filterregelÄmne.value = ''
  filterregelEtikett.value = ''
  filterregelStjärna.checked = false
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

const öppnaAI = initieraAI({ app: 'mail', hämtaTråd: () => aiTråd?.() })
