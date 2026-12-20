// Skrivbordet är en startplats, inte en egen editor: dokument, kalkylark och
// presentationer öppnas i respektive app. Det gör att blockmodellen alltid
// ägs av appen som kan den, och att snabbeditorn inte kan tappa formatering.

import { initieraAI } from './kontor/ai.js'
import './film.js'
import { filväg, läsVal, sparaVal } from './kontor/filval.js'

if (window.lokalBas) document.querySelector('.sidopanel h2').textContent = 'Lokala filer'
if (!window.lokalBas) document.querySelector('#flytta').hidden = false
const genvägar = document.querySelector('#genvagar')
const filer = new Map()
const besked = document.querySelector('#filbesked')
let val

function visaGenvägar() {
  const aktiv = document.activeElement
  const fokusLista = aktiv.closest('#genvagar nav')
  for (const [id, rubrik, vägar] of [
    ['fasta', 'Fästa filer', val.fästa],
    ['senaste', 'Senast öppnade', val.senaste],
  ]) {
    const lista = document.getElementById(id)
    lista.replaceChildren()
    const titel = document.createElement('h3')
    titel.textContent = rubrik
    lista.append(titel)
    for (const väg of vägar) {
      const fil = filer.get(väg)
      if (!fil) continue
      const rad = document.createElement('div')
      rad.className = 'genvagsrad'
      const länk = document.createElement('a')
      länk.href = väg
      länk.textContent = fil.namn
      länk.title = fil.namn
      rad.append(länk)
      // Varje genväg går att plocka bort för sig: en fil man öppnade en
      // gång ska inte behöva ligga kvar i listan för alltid.
      const bort = document.createElement('button')
      bort.type = 'button'
      bort.className = 'genvag-bort'
      bort.textContent = '×'
      bort.title = `Ta bort ${fil.namn} ur listan`
      bort.setAttribute('aria-label', bort.title)
      bort.addEventListener('click', () => glöm(väg, id === 'fasta'))
      rad.append(bort)
      lista.append(rad)
    }
    lista.hidden = lista.childElementCount === 1
  }
  glömAllaKnapp.hidden = !val.senaste.length
  if (fokusLista) {
    // Ett filval i en annan flik kan uppdatera listan mitt i tabbordningen.
    const bort = aktiv.matches('.genvag-bort')
    const adress = bort ? aktiv.previousElementSibling.href : aktiv.href
    const ny = [...fokusLista.querySelectorAll('a')].find(länk => länk.href === adress)
    if (!ny) sök.focus()
    else (bort ? ny.nextElementSibling : ny).focus({ preventScroll: true })
  }
  for (const [väg, fil] of filer) {
    fil.knapp.hidden = false
    fil.knapp.setAttribute('aria-pressed', val.fästa.includes(väg))
  }
}

document.addEventListener('filval', () => {
  val = läsVal()
  genvägar.hidden = false
  visaGenvägar()
})

const glömAllaKnapp = document.querySelector('#glom-senaste')

// Tar bort en enda genväg. En fäst fil lossas och faller tillbaka till
// senast öppnade; en senast öppnad glöms helt.
function glöm(väg, fäst_) {
  val = läsVal()
  if (fäst_) val.fästa = val.fästa.filter((fil) => fil !== väg)
  else val.senaste = val.senaste.filter((fil) => fil !== väg)
  besked.textContent = sparaVal(val)
    ? (fäst_ ? 'Filen lossades.' : 'Filen togs bort ur listan.')
    : 'Valet gäller bara på den öppna sidan.'
  visaGenvägar()
}

glömAllaKnapp.addEventListener('click', () => {
  val = läsVal()
  val.senaste = []
  besked.textContent = sparaVal(val)
    ? 'Senast öppnade rensades.'
    : 'Valet gäller bara på den öppna sidan.'
  visaGenvägar()
})

function fäst(väg) {
  val = läsVal()
  const lossa = val.fästa.includes(väg)
  val.fästa = lossa ? val.fästa.filter(fil => fil !== väg) : [väg, ...val.fästa]
  besked.textContent = sparaVal(val) ? (lossa ? 'Filen lossades.' : 'Filen fästes.') : 'Valet gäller bara på den öppna sidan.'
  visaGenvägar()
}

const sök = document.querySelector('#filsok')
const träffar = document.querySelector('#traffar')
const skapafel = document.querySelector('#skapafel')

async function api(stig, valjanden = {}) {
  const svar = await fetch(stig, valjanden)
  if (svar.status === 204) return null

  let data = {}
  try {
    data = await svar.json()
  } catch {
    // Tomt eller icke-JSON-svar duger som feltext nedan.
  }
  if (!svar.ok) throw new Error(data.fel ?? `Fel ${svar.status}`)
  return data
}

const klocka = new Intl.DateTimeFormat('sv-SE', { hour: '2-digit', minute: '2-digit' })
const datum = new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short' })

function nar(iso) {
  const d = new Date(iso)
  const sammaDag = d.toDateString() === new Date().toDateString()
  return (sammaDag ? klocka : datum).format(d)
}

function visaLista(element, poster, tomText, vag) {
  element.replaceChildren()
  if (!poster.length) {
    const tom = document.createElement('p')
    tom.className = 'tom-lista'
    tom.textContent = tomText
    element.append(tom)
    return
  }

  for (const post of poster) {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.className = 'dokument'

    const namn = document.createElement('span')
    namn.className = 'dokument-namn'
    namn.textContent = post.titel || 'Namnlös'

    const tid = document.createElement('span')
    tid.className = 'dokument-tid'
    tid.textContent = nar(post.andrad)

    knapp.title = namn.textContent
    knapp.append(namn, tid)
    const väg = filväg(vag, post.id)
    knapp.addEventListener('click', () => { window.location.href = väg })
    const rad = document.createElement('div')
    rad.className = 'filrad'
    const nål = document.createElement('button')
    nål.type = 'button'
    nål.className = 'fast-fil'
    nål.hidden = true
    nål.title = 'Fäst ' + namn.textContent
    nål.setAttribute('aria-label', nål.title)
    filer.set(väg, { namn: element.getAttribute('aria-label') + ' · ' + namn.textContent, knapp: nål })
    nål.addEventListener('click', () => fäst(väg))
    rad.append(knapp, nål)
    element.append(rad)
  }
  if (val) visaGenvägar()
}

function filtrera() {
  const fråga = sök.value.trim().normalize().toLowerCase()
  let antal = 0
  for (const knapp of document.querySelectorAll('.sidopanel .dokument')) {
    knapp.parentElement.hidden = !knapp.title.normalize().toLowerCase().includes(fråga)
    if (!knapp.parentElement.hidden) antal++
  }
  träffar.hidden = !fråga
  träffar.textContent = antal ? `Antal träffar ${antal}` : 'Inga träffar i listorna.'
}

sök.addEventListener('input', filtrera)

async function förbered(knappId, listaId, typ, tomText, väg) {
  const knapp = document.getElementById(knappId)
  const lista = document.getElementById(listaId)
  const resurs = `/api/${typ}`
  knapp.addEventListener('click', async () => {
    knapp.disabled = true
    skapafel.hidden = true
    try {
      const post = await api(resurs, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ titel: '' }),
      })
      window.location.href = `${väg}?id=${encodeURIComponent(post.id)}`
    } catch (fel) {
      knapp.disabled = false
      skapafel.textContent = `Kunde inte skapa filen. ${fel.message}`
      skapafel.hidden = false
      skapafel.scrollIntoView({ block: 'nearest' })
    }
  })

  try {
    const data = await api(resurs)
    visaLista(lista, data[typ], tomText, väg)
    filtrera()
  } catch (fel) {
    lista.setAttribute('role', 'alert')
    lista.textContent = `Kunde inte läsa listan. ${fel.message}`
  }
}

Promise.all([
  förbered('nytt', 'lista', 'dokument', 'Inga dokument än.', '/dokument'),
  förbered('nytt-ark', 'ark-lista', 'ark', 'Inga kalkylark än.', '/ark'),
  förbered('ny-presentation', 'presentationslista', 'presentationer', 'Inga presentationer än.', '/presentation'),
  förbered('ny-ritning', 'ritlista', 'ritningar', 'Inga ritningar än.', '/rita'),
  förbered('nytt-projekt', 'projektlista', 'projekt', 'Inga projekt än.', '/projekt'),
]).then(() => { document.querySelector('#filladdning').hidden = true })

// --- Veckoöversikt ------------------------------------------------------
// Vad som väntar de närmaste sju dagarna, hämtat från kalendern, uppgifterna
// och katalogen. Varje post är en länk in i rätt app. Varje källa läses för
// sig: faller en av dem bort visas resten ändå.

const VECKA_DAGAR = 7
const veckaEl = document.querySelector('#vecka')
const veckaLista = document.querySelector('#vecka-lista')
const veckaSammanfattning = document.querySelector('#vecka-sammanfattning')
const VECKODAG = new Intl.DateTimeFormat('sv-SE', { weekday: 'long', day: 'numeric', month: 'short' })

function isoDag(förskjutning = 0) {
  const d = new Date()
  d.setDate(d.getDate() + förskjutning)
  const två = (tal) => String(tal).padStart(2, '0')
  return `${d.getFullYear()}-${två(d.getMonth() + 1)}-${två(d.getDate())}`
}

async function tystFetch(stig) {
  try {
    const svar = await fetch(stig, { headers: { accept: 'application/json' } })
    if (!svar.ok) return null
    return await svar.json()
  } catch {
    return null
  }
}

function veckaRad({ dag, slag, titel, tid, väg }) {
  const rad = document.createElement('li')
  rad.className = `vecka-post vecka-${slag}`
  rad.dataset.dag = dag
  const märke = document.createElement('span')
  märke.className = 'vecka-slag'
  märke.textContent = { mote: 'Möte', uppgift: 'Uppgift', fodelsedag: 'Födelsedag' }[slag]
  const länk = document.createElement('a')
  länk.className = 'vecka-titel'
  länk.href = väg
  länk.textContent = titel
  länk.title = titel
  const när = document.createElement('span')
  när.className = 'vecka-tid'
  när.textContent = tid
  rad.append(märke, länk, när)
  return rad
}

async function visaVeckan() {
  const från = isoDag(0)
  const till = isoDag(VECKA_DAGAR - 1)
  const [kalender, uppgifter, födelsedagar] = await Promise.all([
    tystFetch(`/api/kalender?fran=${från}&till=${till}`),
    tystFetch(`/api/uppgifter?status=oppna&fran=${från}&till=${till}`),
    tystFetch(`/api/personer/fodelsedagar?idag=${från}&dagar=${VECKA_DAGAR - 1}`),
  ])
  const saknas = []
  if (!kalender) saknas.push('möten')
  if (!uppgifter) saknas.push('uppgifter')
  if (!födelsedagar) saknas.push('födelsedagar')
  if (saknas.length) {
    const fel = document.querySelector('#vecka-fel')
    fel.textContent = 'Kunde inte läsa ' + saknas.join(', ') + '.'
    fel.hidden = veckaEl.hidden = false
  }

  const poster = []
  for (const h of kalender?.handelser ?? []) {
    poster.push({
      dag: h.startDatum,
      slag: 'mote',
      titel: h.titel || 'Möte utan titel',
      tid: h.helaDagen ? 'Hela dagen' : (h.startTid ?? ''),
      väg: `/kalender?vy=dag&datum=${encodeURIComponent(h.startDatum)}`,
      sortering: h.helaDagen ? '' : (h.startTid ?? ''),
    })
  }
  for (const u of uppgifter?.uppgifter ?? []) {
    if (!u.forfaller) continue
    poster.push({
      dag: u.forfaller,
      slag: 'uppgift',
      titel: u.titel,
      tid: u.forfallerTid ?? 'Förfaller',
      väg: '/uppgifter?vy=kommande',
      sortering: u.forfallerTid ?? 'zz',
    })
  }
  for (const f of födelsedagar?.fodelsedagar ?? []) {
    poster.push({
      dag: f.datum,
      slag: 'fodelsedag',
      titel: f.fyller > 0 ? `${f.person.namn} fyller ${f.fyller}` : f.person.namn,
      tid: 'Hela dagen',
      väg: `/kontakter?person=${encodeURIComponent(f.person.id)}`,
      sortering: '',
    })
  }
  if (!poster.length) return

  poster.sort((a, b) => a.dag.localeCompare(b.dag) || a.sortering.localeCompare(b.sortering) ||
    a.titel.localeCompare(b.titel, 'sv'))

  const gräns = 30
  const mer = document.querySelector('#vecka-mer')
  function visaPoster(alla) {
    veckaLista.replaceChildren()
    let senasteDag = ''
    for (const post of alla ? poster : poster.slice(0, gräns)) {
      if (post.dag !== senasteDag) {
        senasteDag = post.dag
        const rubrik = document.createElement('li')
        rubrik.className = 'vecka-dag'
        const text = post.dag === från
          ? 'I dag'
          : post.dag === isoDag(1) ? 'I morgon' : VECKODAG.format(new Date(`${post.dag}T00:00:00`))
        rubrik.textContent = text
        veckaLista.append(rubrik)
      }
      veckaLista.append(veckaRad(post))
    }
    mer.hidden = poster.length <= gräns
    mer.textContent = alla ? 'Visa färre' : `Visa alla ${poster.length}`
    mer.setAttribute('aria-expanded', alla)
  }
  visaPoster(false)
  mer.addEventListener('click', () => {
    const öppna = mer.getAttribute('aria-expanded') === 'false'
    visaPoster(öppna)
    if (öppna) veckaLista.querySelectorAll('a')[gräns].focus()
    else mer.focus()
  })
  const antal = (slag) => poster.filter((post) => post.slag === slag).length
  const delar = []
  if (antal('mote')) delar.push(`${antal('mote')} ${antal('mote') === 1 ? 'möte' : 'möten'}`)
  if (antal('uppgift')) delar.push(`${antal('uppgift')} ${antal('uppgift') === 1 ? 'uppgift' : 'uppgifter'}`)
  if (antal('fodelsedag')) delar.push(`${antal('fodelsedag')} ${antal('fodelsedag') === 1 ? 'födelsedag' : 'födelsedagar'}`)
  veckaSammanfattning.textContent = `${delar.join(' · ')} de närmaste sju dagarna`
  veckaEl.hidden = false
}

visaVeckan()

window.addEventListener('pageshow', event => {
  if (event.persisted) window.location.reload()
})

initieraAI({ app: 'drive' })
