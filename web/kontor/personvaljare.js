// Återanvändbar personväljare för mottagare, deltagare och ansvariga.
// Söker i den gemensamma katalogen och visar valda personer som chips.

import { api } from './api.js'

function el(tagg, klass = '', text = '') {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text) nod.textContent = text
  return nod
}

function epostSerUtSomAdress(text) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)
}

export function skapaPersonvaljare({
  element,
  flera = true,
  tillåtEpost = false,
  platshållare = 'Lägg till person',
  påÄndring = null,
} = {}) {
  if (!element) throw new Error('Personväljaren kräver ett element')

  element.classList.add('personvaljare')
  element.replaceChildren()
  const chips = el('div', 'personvaljare-chips')
  const falt = el('input', 'personvaljare-falt')
  falt.type = 'text'
  falt.placeholder = platshållare
  falt.autocomplete = 'off'
  falt.setAttribute('role', 'combobox')
  falt.setAttribute('aria-expanded', 'false')
  falt.setAttribute('aria-autocomplete', 'list')
  const lista = el('div', 'personvaljare-lista')
  lista.hidden = true
  lista.setAttribute('role', 'listbox')
  element.append(chips, falt, lista)

  let valda = []
  let träffar = []
  let aktiv = -1
  let timer = null
  let serie = 0

  function meddela() {
    if (typeof påÄndring === 'function') påÄndring(värdet())
  }

  function värdet() {
    return valda.map((post) => ({
      id: post.id ?? null,
      typ: post.typ,
      namn: post.namn,
      epost: post.epost,
    }))
  }

  function ritaChips() {
    chips.replaceChildren()
    for (const [index, person] of valda.entries()) {
      const chip = el('span', 'personchip')
      chip.append(el('span', 'personchip-namn', person.namn))
      const bort = el('button', 'personchip-bort', '×')
      bort.type = 'button'
      bort.setAttribute('aria-label', `Ta bort ${person.namn}`)
      bort.addEventListener('click', (händelse) => {
        händelse.stopPropagation()
        valda.splice(index, 1)
        ritaChips()
        meddela()
        falt.focus()
      })
      chip.append(bort)
      chips.append(chip)
    }
    falt.hidden = !flera && valda.length > 0
  }

  function stäng() {
    lista.hidden = true
    lista.replaceChildren()
    falt.setAttribute('aria-expanded', 'false')
    aktiv = -1
  }

  function ritaTräffar() {
    lista.replaceChildren()
    if (!träffar.length) {
      stäng()
      return
    }
    for (const [index, person] of träffar.entries()) {
      const rad = el('button', 'personvaljare-rad')
      rad.type = 'button'
      rad.setAttribute('role', 'option')
      rad.setAttribute('aria-selected', index === aktiv ? 'true' : 'false')
      if (index === aktiv) rad.classList.add('aktiv')
      const avatar = el('span', 'personvaljare-avatar', person.initialer ?? '?')
      avatar.style.setProperty('--avatar-farg', person.farg ?? '#1a73e8')
      const text = el('span', 'personvaljare-text')
      text.append(
        el('span', 'personvaljare-namn', person.namn),
        el('span', 'personvaljare-epost', person.epost),
      )
      rad.append(avatar, text)
      rad.addEventListener('mousedown', (händelse) => händelse.preventDefault())
      rad.addEventListener('click', () => välj(person))
      lista.append(rad)
    }
    lista.hidden = false
    falt.setAttribute('aria-expanded', 'true')
  }

  function välj(person) {
    if (!person) return
    const redan = valda.some((post) =>
      (person.id && post.id === person.id) ||
      (!person.id && post.epost && post.epost === person.epost && !post.id))
    if (!redan) {
      if (!flera) valda = []
      valda.push(person)
      meddela()
    }
    falt.value = ''
    träffar = []
    stäng()
    ritaChips()
    falt.focus()
  }

  async function sök() {
    const text = falt.value.trim()
    if (!text) {
      träffar = []
      stäng()
      return
    }
    const minSerie = ++serie
    try {
      const { svar, data } = await api(`/api/personer?q=${encodeURIComponent(text)}`)
      if (minSerie !== serie) return
      träffar = svar.ok ? (data.personer ?? []).slice(0, 8) : []
      if (tillåtEpost && epostSerUtSomAdress(text) &&
          !träffar.some((person) => person.epost === text.toLowerCase())) {
        träffar = [{ id: null, typ: 'epost', namn: text, epost: text.toLowerCase() }, ...träffar]
      }
      aktiv = träffar.length ? 0 : -1
      ritaTräffar()
    } catch {
      if (minSerie === serie) stäng()
    }
  }

  falt.addEventListener('input', () => {
    clearTimeout(timer)
    timer = setTimeout(sök, 160)
  })

  falt.addEventListener('keydown', (händelse) => {
    if (händelse.key === 'ArrowDown' && träffar.length) {
      händelse.preventDefault()
      aktiv = Math.min(träffar.length - 1, aktiv + 1)
      ritaTräffar()
      return
    }
    if (händelse.key === 'ArrowUp' && träffar.length) {
      händelse.preventDefault()
      aktiv = Math.max(0, aktiv - 1)
      ritaTräffar()
      return
    }
    if (händelse.key === 'Enter') {
      if (träffar.length && aktiv >= 0) {
        händelse.preventDefault()
        välj(träffar[aktiv])
      } else if (tillåtEpost && epostSerUtSomAdress(falt.value.trim())) {
        händelse.preventDefault()
        välj({
          id: null,
          typ: 'epost',
          namn: falt.value.trim(),
          epost: falt.value.trim().toLowerCase(),
        })
      }
      return
    }
    if (händelse.key === 'Escape') {
      stäng()
      return
    }
    if (händelse.key === 'Backspace' && !falt.value && valda.length) {
      valda.pop()
      ritaChips()
      meddela()
    }
  })

  document.addEventListener('click', (händelse) => {
    if (!element.contains(händelse.target)) stäng()
  })

  ritaChips()

  return {
    värdet,
    sätt(personer = []) {
      valda = [...personer]
      ritaChips()
      meddela()
    },
    töm() {
      valda = []
      ritaChips()
      meddela()
    },
    fokus() {
      falt.focus()
    },
  }
}
