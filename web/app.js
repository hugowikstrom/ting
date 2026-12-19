// Skrivbordet är en startplats, inte en egen editor: dokument, kalkylark och
// presentationer öppnas i respektive app. Det gör att blockmodellen alltid
// ägs av appen som kan den, och att snabbeditorn inte kan tappa formatering.

import { initieraAI } from './kontor/ai.js'
import './film.js'

const lista = document.querySelector('#lista')
const arkLista = document.querySelector('#ark-lista')
const presentationslista = document.querySelector('#presentationslista')
const tomt = document.querySelector('#tomt')

const nyttKnapp = document.querySelector('#nytt')
const nyttArkKnapp = document.querySelector('#nytt-ark')
const nyPresentationKnapp = document.querySelector('#ny-presentation')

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

    knapp.append(namn, tid)
    knapp.addEventListener('click', () => {
      window.location.href = `${vag}?id=${encodeURIComponent(post.id)}`
    })
    element.append(knapp)
  }
}

async function skapa(vag, resurs) {
  const post = await api(resurs, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ titel: '' }),
  })
  window.location.href = `${vag}?id=${encodeURIComponent(post.id)}`
}

async function laddaAlla() {
  const [dokument, ark, presentationer] = await Promise.all([
    api('/api/dokument'),
    api('/api/ark'),
    api('/api/presentationer'),
  ])
  visaLista(lista, dokument.dokument, 'Inga dokument än.', '/dokument')
  visaLista(arkLista, ark.ark, 'Inga kalkylark än.', '/ark')
  visaLista(
    presentationslista,
    presentationer.presentationer,
    'Inga presentationer än.',
    '/presentation',
  )
}

nyttKnapp.addEventListener('click', () => skapa('/dokument', '/api/dokument'))
nyttArkKnapp.addEventListener('click', () => skapa('/ark', '/api/ark'))
nyPresentationKnapp.addEventListener('click', () => skapa('/presentation', '/api/presentationer'))

laddaAlla().catch((fel) => {
  tomt.replaceChildren()
  const p = document.createElement('p')
  p.textContent = `Kunde inte nå ting: ${fel.message}`
  tomt.append(p)
})

initieraAI({ app: 'drive' })
