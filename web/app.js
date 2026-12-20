// Skrivbordet är en startplats, inte en egen editor: dokument, kalkylark och
// presentationer öppnas i respektive app. Det gör att blockmodellen alltid
// ägs av appen som kan den, och att snabbeditorn inte kan tappa formatering.

import { initieraAI } from './kontor/ai.js'
import './film.js'
import { filväg, läsVal, sparaVal } from './kontor/filval.js'

if (window.lokalBas) document.querySelector('.sidopanel h2').textContent = 'Lokala filer'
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
      const länk = document.createElement('a')
      länk.href = väg
      länk.textContent = fil.namn
      länk.title = fil.namn
      lista.append(länk)
    }
    lista.hidden = lista.childElementCount === 1
  }
  if (fokusLista) {
    const ny = [...fokusLista.querySelectorAll('a')].find(länk => länk.href === aktiv.href)
    if (ny) ny.focus({ preventScroll: true })
    else sök.focus()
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

förbered('nytt', 'lista', 'dokument', 'Inga dokument än.', '/dokument')
förbered('nytt-ark', 'ark-lista', 'ark', 'Inga kalkylark än.', '/ark')
förbered('ny-presentation', 'presentationslista', 'presentationer', 'Inga presentationer än.', '/presentation')

förbered('ny-ritning', 'ritlista', 'ritningar', 'Inga ritningar än.', '/rita')
förbered('nytt-projekt', 'projektlista', 'projekt', 'Inga projekt än.', '/projekt')

window.addEventListener('pageshow', event => {
  if (event.persisted) window.location.reload()
})

initieraAI({ app: 'drive' })
