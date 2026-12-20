// Presentationsläge: samma duk i fullskärm. Piltangenter byter bild,
// Escape avslutar.

import { ritaSlide } from './duk.js'

export function startaVisning({ modell, startIndex = 0, påStäng = () => {} }) {
  const data = modell.data()
  let index = Math.max(0, Math.min(startIndex, data.slides.length - 1))

  const overlay = document.createElement('div')
  overlay.className = 'presentation-visning'
  const ram = document.createElement('div')
  ram.className = 'visning-ram'
  const stage = document.createElement('div')
  ram.append(stage)

  const räknare = document.createElement('div')
  räknare.className = 'visning-raknare'

  const anteckningar = document.createElement('aside')
  anteckningar.className = 'visning-anteckningar'
  anteckningar.hidden = true
  const anteckningsText = document.createElement('div')
  anteckningsText.className = 'visning-anteckningstext'
  anteckningar.append(anteckningsText)

  const oversikt = document.createElement('div')
  oversikt.className = 'visning-oversikt'
  oversikt.hidden = true

  overlay.append(ram, räknare, anteckningar, oversikt)
  document.body.append(overlay)

  function skala() {
    const tillgängligBredd = window.innerWidth - 48
    const tillgängligHojd = window.innerHeight - 48
    return Math.min(
      tillgängligBredd / data.storlek.bredd,
      tillgängligHojd / data.storlek.hojd,
    )
  }

  function rita() {
    const slide = data.slides[index]
    ritaSlide(stage, slide, data.storlek, data.tema)
    ram.classList.remove('visning-toning', 'visning-glid', 'visning-zoom')
    if (slide.övergång && slide.övergång !== 'ingen') {
      void ram.offsetWidth
      ram.classList.add(`visning-${slide.övergång}`)
    }
    const s = skala()
    stage.style.transform = `scale(${s})`
    ram.style.width = `${data.storlek.bredd * s}px`
    ram.style.height = `${data.storlek.hojd * s}px`
    räknare.textContent = `${index + 1} / ${data.slides.length}`
    anteckningsText.textContent = slide.anteckningar?.trim() || 'Inga talaranteckningar.'
    for (const knapp of oversikt.querySelectorAll('.visning-miniatyr')) {
      knapp.classList.toggle('aktiv', Number(knapp.dataset.index) === index)
    }
    document.title = `${data.titel || 'Presentation'} · ${index + 1}`
  }

  function stäng() {
    document.removeEventListener('keydown', påTangent, true)
    window.removeEventListener('resize', rita)
    overlay.remove()
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
    document.title = `${data.titel || 'Namnlös'} · Presentation · ting`
    påStäng()
  }

  function nästa() {
    if (index < data.slides.length - 1) {
      index += 1
      rita()
    }
  }

  function föregående() {
    if (index > 0) {
      index -= 1
      rita()
    }
  }

  function byggOversikt() {
    oversikt.replaceChildren()
    data.slides.forEach((slide, i) => {
      const knapp = document.createElement('button')
      knapp.type = 'button'
      knapp.className = 'visning-miniatyr'
      knapp.dataset.index = String(i)
      const mini = document.createElement('div')
      mini.className = 'visning-mini-duk'
      const inre = document.createElement('div')
      inre.className = 'visning-mini-inre'
      ritaSlide(inre, slide, data.storlek, data.tema, { miniatyr: true })
      mini.append(inre)
      const nummer = document.createElement('span')
      nummer.textContent = String(i + 1)
      knapp.append(mini, nummer)
      knapp.addEventListener('click', () => {
        index = i
        oversikt.hidden = true
        rita()
      })
      oversikt.append(knapp)
    })
    requestAnimationFrame(() => {
      for (const mini of oversikt.querySelectorAll('.visning-mini-duk')) {
        const inre = mini.querySelector('.visning-mini-inre')
        if (!inre) continue
        const skala = mini.clientWidth / Math.max(1, data.storlek.bredd)
        inre.style.transform = `scale(${skala})`
      }
    })
  }

  function växlaOversikt() {
    if (oversikt.hidden) byggOversikt()
    oversikt.hidden = !oversikt.hidden
  }

  function påTangent(händelse) {
    if (händelse.key.toLowerCase() === 'n') {
      händelse.preventDefault()
      anteckningar.hidden = !anteckningar.hidden
      return
    }
    if (händelse.key.toLowerCase() === 'o') {
      händelse.preventDefault()
      växlaOversikt()
      return
    }
    if (händelse.key.toLowerCase() === 'b') {
      händelse.preventDefault()
      overlay.classList.toggle('svart')
      return
    }
    if (händelse.key === 'Escape') {
      händelse.preventDefault()
      if (!oversikt.hidden) {
        oversikt.hidden = true
        return
      }
      stäng()
    } else if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(händelse.key)) {
      händelse.preventDefault()
      nästa()
    } else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(händelse.key)) {
      händelse.preventDefault()
      föregående()
    } else if (händelse.key === 'Home') {
      händelse.preventDefault()
      index = 0
      rita()
    } else if (händelse.key === 'End') {
      händelse.preventDefault()
      index = data.slides.length - 1
      rita()
    }
  }

  document.addEventListener('keydown', påTangent, true)
  window.addEventListener('resize', rita)
  // Klick går framåt, högerklick bakåt. Escape och B finns på tangentbordet.
  overlay.addEventListener('click', (händelse) => {
    if (!oversikt.contains(händelse.target)) nästa()
  })
  overlay.addEventListener('contextmenu', (händelse) => {
    händelse.preventDefault()
    föregående()
  })

  rita()
  overlay.requestFullscreen?.().catch(() => {})

  return { stäng }
}
