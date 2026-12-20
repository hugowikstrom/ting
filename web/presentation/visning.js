// Presentationsläge: samma duk i fullskärm. Piltangenter byter bild,
// Escape avslutar.

import { dold, ritaKopplingar } from '../rita/lager.js'
import { ritaSlide } from './duk.js'

export function startaVisning({ modell, urval, startIndex = 0, påStäng = () => {} }) {
  const data = { ...modell.data() }
  if (urval) data.slides = data.slides.filter((_, i) => urval.has(i))
  if (!data.slides.length) return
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

  const avsluta = document.createElement('button')
  avsluta.type = 'button'
  avsluta.className = 'visning-avsluta'
  avsluta.textContent = 'Avsluta'
  avsluta.onclick = händelse => {
    händelse.stopPropagation()
    stäng()
  }
  overlay.append(ram, räknare, anteckningar, oversikt, avsluta)
  document.body.append(overlay)

  function skala() {
    const tillgängligBredd = window.innerWidth - 48
    const tillgängligHojd = window.innerHeight - 48
    return Math.min(
      tillgängligBredd / data.storlek.bredd,
      tillgängligHojd / data.storlek.hojd,
    )
  }

  let steg = 0
  let effekter = []

  function visaSteg(animera = false) {
    const bild = data.slides[index]
    const gömda = new Set()
    for (const [i, { objekt, nod }] of effekter.entries()) {
      if (i >= steg) gömda.add(objekt.id)
      nod.style.visibility = i < steg ? '' : 'hidden'
      if (animera && i === steg - 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const från = { opacity: 0 }
        if (objekt.animering === 'glid') från.translate = '-40px 0'
        if (objekt.animering === 'zoom') från.scale = '0.6'
        nod.animate([från, { opacity: 1, translate: '0px 0', scale: '1' }], { duration: 300, easing: 'ease-out' })
      }
    }
    if (bild.kopplingar?.length) {
      ritaKopplingar(stage, { ...bild, element: bild.element.filter(el => !gömda.has(el.id)) })
    }
  }

  function rita(frånSlutet = false) {
    const slide = data.slides[index]
    ritaSlide(stage, slide, data.storlek, data.tema)
    const noder = new Map([...stage.querySelectorAll(':scope > .p-element')].map(n => [n.dataset.id, n]))
    effekter = slide.element.filter(el => el.animering && !dold(slide, el))
      .map(objekt => ({ objekt, nod: noder.get(objekt.id) }))
    steg = frånSlutet ? effekter.length : 0
    visaSteg()
    ram.classList.remove('visning-toning', 'visning-glid', 'visning-zoom', 'visning-svep')
    if (slide.övergång && slide.övergång !== 'ingen') {
      void ram.offsetWidth
      ram.classList.add(`visning-${slide.övergång}`)
    }
    anpassa()
    räknare.textContent = `${index + 1} / ${data.slides.length}`
    anteckningsText.textContent = slide.anteckningar?.trim() || 'Inga talaranteckningar.'
    document.title = `${data.titel || 'Presentation'} · ${index + 1}`
  }

  function anpassa() {
    const s = skala()
    stage.style.transform = `scale(${s})`
    ram.style.width = `${data.storlek.bredd * s}px`
    ram.style.height = `${data.storlek.hojd * s}px`
  }

  function stäng() {
    document.removeEventListener('keydown', påTangent, true)
    window.removeEventListener('resize', anpassa)
    overlay.remove()
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
    document.title = `${data.titel || 'Namnlös'} · Presentation · ting`
    påStäng()
  }

  function nästa() {
    if (steg < effekter.length) {
      steg++
      visaSteg(true)
    } else if (index < data.slides.length - 1) {
      index += 1
      rita()
    }
  }

  function föregående() {
    if (steg) {
      steg--
      visaSteg()
    } else if (index > 0) {
      index -= 1
      rita(true)
    }
  }

  function byggOversikt() {
    oversikt.replaceChildren()
    data.slides.forEach((slide, i) => {
      const knapp = document.createElement('button')
      knapp.type = 'button'
      knapp.className = 'visning-miniatyr'
      knapp.classList.toggle('aktiv', i === index)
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
  window.addEventListener('resize', anpassa)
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
