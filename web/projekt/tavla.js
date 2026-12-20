// Tavla: projektets uppgifter i tre kolumner efter läge. Samma data som
// listan och schemat, men ordnad efter vad som är gjort i stället för efter
// tid. Den fungerar på telefon, där gnattschemat är trångt.
//
// Kort flyttas på två sätt: genom att dra på en mus, och genom en meny på
// varje kort. Menyn är inte en nödlösning utan det som gör tavlan användbar
// på pekskärm och med tangentbord — webbläsarnas dra-och-släpp finns inte
// på touch.

import { uppgiftsadress } from './koppling.js'

const KOLUMNER = [
  ['ej-paborjad', 'Ej påbörjad'],
  ['pagar', 'Pågår'],
  ['klar', 'Klar'],
]

function el(tagg, klass, text) {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text !== undefined) nod.textContent = text
  return nod
}

export function skapaTavla({ element, påFlytta, påÖppna, initialer, avatarfärg }) {
  let dragetId = null

  function kort(uppgift, fasnamn, färg, marginal, försenad, index) {
    const nod = el('article', `tavlakort${försenad ? ' forsenad' : ''}`)
    nod.draggable = true
    nod.dataset.id = uppgift.id
    nod.style.setProperty('--fas', färg)

    const titel = el('button', 'tavlakort-titel', uppgift.titel)
    titel.type = 'button'
    titel.addEventListener('click', () => påÖppna(uppgift.id))
    nod.append(titel)

    const meta = el('div', 'tavlakort-meta')
    if (uppgift.typ === 'milstolpe') meta.append(el('span', null, 'Milstolpe'))
    const väntar = uppgift.beroenden?.map(id => index.get(id)).filter(u => u && u.status !== 'klar')
    if (väntar?.length) meta.append(el('span', null, 'Väntar på ' + väntar.map(u => u.titel).join(', ')))
    if (uppgift.uppgiftId) {
      const länk = el('a', 'tavlakort-lank', 'Öppna i Uppgifter')
      länk.href = uppgiftsadress(uppgift.uppgiftId)
      länk.target = '_blank'
      länk.rel = 'noopener'
      meta.append(länk)
    }
    if (fasnamn) meta.append(el('span', 'tavlakort-fas', fasnamn))
    meta.append(el('span', 'tavlakort-datum',
      uppgift.typ === 'milstolpe' ? uppgift.start : `${uppgift.start} – ${uppgift.slut}`))
    if (försenad) {
      const märke = el('span', 'tavlakort-forsenad', 'Försenad')
      märke.title = 'Slutdatumet har passerat'
      meta.append(märke)
    }
    if (marginal === 0) meta.append(el('span', 'tavlakort-kritisk', 'Ingen marginal'))
    nod.append(meta)

    const fot = el('div', 'tavlakort-fot')
    const personer = el('div', 'tavlakort-personer')
    for (const p of (uppgift.tilldelad ?? []).slice(0, 4)) {
      const avatar = el('span', 'tavlakort-avatar', initialer(p.namn))
      avatar.style.setProperty('--avatar-farg', avatarfärg(p.epost || p.id || p.namn))
      avatar.title = p.namn
      personer.append(avatar)
    }
    fot.append(personer)

    const flytta = document.createElement('select')
    flytta.className = 'tavlakort-flytta'
    flytta.setAttribute('aria-label', `Flytta ${uppgift.titel}`)
    for (const [värde, namn] of KOLUMNER) {
      const val = document.createElement('option')
      val.value = värde
      val.textContent = namn
      flytta.append(val)
    }
    flytta.value = uppgift.status
    flytta.addEventListener('change', () => påFlytta(uppgift.id, flytta.value))
    fot.append(flytta)
    nod.append(fot)

    nod.addEventListener('dragstart', (h) => {
      dragetId = uppgift.id
      nod.classList.add('dras')
      h.dataTransfer.effectAllowed = 'move'
      // Chrome kräver något i dataTransfer för att dragningen ska starta.
      h.dataTransfer.setData('text/plain', uppgift.id)
    })
    nod.addEventListener('dragend', () => {
      dragetId = null
      nod.classList.remove('dras')
    })
    return nod
  }

  function rita({ uppgifter, alla, faser, marginaler, försenade, färger }) {
    const index = new Map(alla.map(u => [u.id, u]))
    element.replaceChildren()
    const fasnamn = new Map(faser.map((fas) => [fas.id, fas.namn]))
    for (const [status, namn] of KOLUMNER) {
      const kolumn = el('section', 'tavlakolumn')
      kolumn.dataset.status = status
      const egna = uppgifter.filter((u) => (u.status ?? 'ej-paborjad') === status)
      const rubrik = el('h3', 'tavlakolumn-rubrik')
      rubrik.append(el('span', null, namn), el('span', 'tavlakolumn-antal', String(egna.length)))
      kolumn.append(rubrik)

      const yta = el('div', 'tavlakolumn-yta')
      yta.addEventListener('dragover', (h) => {
        if (!dragetId) return
        h.preventDefault()
        h.dataTransfer.dropEffect = 'move'
        kolumn.classList.add('over')
      })
      yta.addEventListener('dragleave', () => kolumn.classList.remove('over'))
      yta.addEventListener('drop', (h) => {
        h.preventDefault()
        kolumn.classList.remove('over')
        if (dragetId) påFlytta(dragetId, status)
      })
      for (const u of egna) {
        yta.append(kort(u, fasnamn.get(u.fas) ?? '', färger.get(u.id) ?? 'var(--damp)',
          marginaler.get(u.id), försenade.has(u.id), index))
      }
      if (egna.length === 0) yta.append(el('p', 'tavlakolumn-tom', 'Inget här'))
      kolumn.append(yta)
      element.append(kolumn)
    }
  }

  return { rita }
}
