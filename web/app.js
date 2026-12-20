// Skrivbordet är en startplats, inte en egen editor: dokument, kalkylark och
// presentationer öppnas i respektive app. Det gör att blockmodellen alltid
// ägs av appen som kan den, och att snabbeditorn inte kan tappa formatering.

import { initieraAI } from './kontor/ai.js'
import './film.js'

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

function nar(iso) {
  const d = new Date(iso)
  const sammaDag = d.toDateString() === new Date().toDateString()
  return new Intl.DateTimeFormat('sv-SE', sammaDag
    ? { hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short' }).format(d)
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
    knapp.addEventListener('click', () => {
      window.location.href = `${vag}?id=${encodeURIComponent(post.id)}`
    })
    element.append(knapp)
  }
}

function filtrera() {
  const fråga = sök.value.trim().toLowerCase()
  let antal = 0
  for (const knapp of document.querySelectorAll('.sidopanel .dokument')) {
    knapp.hidden = !knapp.title.toLowerCase().includes(fråga)
    if (!knapp.hidden) antal++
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

window.addEventListener('pageshow', event => {
  if (event.persisted) window.location.reload()
})

initieraAI({ app: 'drive' })
