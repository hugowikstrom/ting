// Bildsorteraren: ett rutnät över alla bilder i presentationen, med
// drag-och-släpp-omordning. Ren vy — modellen ändras bara via callbacks
// (likt duk.js), aldrig direkt härifrån. Återanvänder samma ritaSlide-
// miniatyrmönster som slidpanelen.

import { ritaSlide } from './duk.js'

export function skapaSorterare({ rot, påVäljBild, påFlytta }) {
  let dragIndex = null
  let data = null

  function rita(nyData) {
    if (nyData) data = nyData
    if (!data) return
    const skala = 0.22
    rot.replaceChildren()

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

      rot.append(kort)
    })
  }

  return { rita }
}
