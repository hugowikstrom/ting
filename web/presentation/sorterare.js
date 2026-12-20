// Bildsorteraren: ett rutnät över alla bilder i presentationen, med
// drag-och-släpp-omordning. Ren vy — modellen ändras bara via callbacks
// (likt duk.js), aldrig direkt härifrån. Återanvänder samma ritaSlide-
// miniatyrmönster som slidpanelen.

import { ritaSlide } from './duk.js'
import { MAX_BILDER } from './modell.js'

export function skapaSorterare({ rot, påVäljBild, påFlytta, påPlacera, påÖvergång, påVisa, efterRitning }) {
  const lista = rot.querySelector('.sorterare-lista') ?? rot
  const alla = rot.querySelector('#sortera-alla')
  const antal = rot.querySelector('#sortera-antal')
  const mål = rot.querySelector('#sortera-mal')
  const flytta = rot.querySelector('#sortera-flytta')
  const kopiera = rot.querySelector('#sortera-kopiera')
  const övergång = rot.querySelector('#sortera-overgang')
  const visa = rot.querySelector('#sortera-visa')
  const val = new Set()
  let dragIndex = null
  let längd = 0

  function visaVal() {
    alla.checked = val.size === längd
    alla.indeterminate = val.size > 0 && !alla.checked
    const fullt = längd + val.size > MAX_BILDER
    antal.textContent = fullt ? `${val.size} valda · högst ${MAX_BILDER} bilder` : `${val.size} valda`
    flytta.disabled = !val.size || alla.checked
    kopiera.disabled = !val.size || fullt
    visa.disabled = övergång.disabled = !val.size
  }

  // Rita delar korten och dragfunktionen men saknar raden för flerval.
  if (alla) {
    for (const alternativ of document.querySelectorAll('#overgang option')) {
      övergång.append(alternativ.cloneNode(true))
    }

    alla.onchange = () => {
      val.clear()
      lista.querySelectorAll('input').forEach((ruta, i) => {
        ruta.checked = alla.checked
        if (ruta.checked) val.add(i)
      })
      visaVal()
    }
    visa.onclick = () => påVisa(val)
    flytta.onclick = () => påPlacera(val, Number(mål.value), false)
    kopiera.onclick = () => påPlacera(val, Number(mål.value), true)
    övergång.onchange = () => {
      const typ = övergång.value
      övergång.value = ''
      påÖvergång(val, typ)
    }
  }

  function rensa() {
    val.clear()
    dragIndex = null
    lista.replaceChildren()
    mål?.replaceChildren()
  }

  function rita(data) {
    rensa()
    längd = data.slides.length
    const skala = 156 / Math.max(data.storlek.bredd, data.storlek.hojd)
    mål?.append(new Option('Sist', längd))
    if (alla) visaVal()
    data.slides.forEach((slide, i) => {
      const kort = document.createElement('button')
      kort.type = 'button'
      kort.className = 'sorterare-kort'
      kort.draggable = true
      kort.dataset.index = String(i)
      kort.setAttribute('aria-label', `Bild ${i + 1}`)

      const thumb = document.createElement('div')
      thumb.className = 'sorterare-thumb'
      thumb.style.width = `${data.storlek.bredd * skala}px`
      thumb.style.height = `${data.storlek.hojd * skala}px`
      const stage = document.createElement('div')
      ritaSlide(stage, slide, data.storlek, data.tema, { miniatyr: true })
      efterRitning?.(stage, slide)
      stage.style.transform = `scale(${skala})`
      thumb.append(stage)

      const nummer = document.createElement('span')
      nummer.className = 'sorterare-nummer'
      nummer.textContent = String(i + 1)

      kort.append(thumb, nummer)
      kort.addEventListener('click', () => påVäljBild(i))

      kort.addEventListener('dragstart', (händelse) => {
        dragIndex = i
        händelse.dataTransfer.effectAllowed = 'move'
        kort.classList.add('dragas')
      })
      kort.addEventListener('dragend', () => {
        kort.classList.remove('dragas')
        dragIndex = null
      })
      kort.addEventListener('dragover', (händelse) => {
        händelse.preventDefault()
        händelse.dataTransfer.dropEffect = 'move'
        kort.classList.add('drag-over')
      })
      kort.addEventListener('dragleave', () => kort.classList.remove('drag-over'))
      kort.addEventListener('drop', (händelse) => {
        händelse.preventDefault()
        kort.classList.remove('drag-over')
        if (dragIndex === null || dragIndex === i) return
        påFlytta(dragIndex, i)
      })

      if (!alla) {
        lista.append(kort)
        return
      }
      mål.append(new Option(`Före bild ${i + 1}`, i))
      const post = document.createElement('div')
      post.className = 'sorterare-post'
      const etikett = document.createElement('label')
      const ruta = document.createElement('input')
      ruta.type = 'checkbox'
      ruta.setAttribute('aria-label', `Markera bild ${i + 1}`)
      ruta.onchange = () => {
        if (ruta.checked) val.add(i)
        else val.delete(i)
        visaVal()
      }
      const effekt = [...övergång.options].find(val => val.value === slide.övergång)
      etikett.append(ruta, effekt?.text ?? 'Ingen övergång')
      post.append(kort, etikett)
      lista.append(post)
    })
  }

  function fokusera(index) {
    lista.children[index]?.querySelector('button').focus()
  }

  return { rita, rensa, fokusera }
}
