import { kanImporteras } from './katalog.js'
// Förhandsvisning i en dialog. Bilder (inkl. SVG, alltid via <img> som
// aldrig kör inbäddad script), video, ljud, PDF och text visas direkt;
// OOXML visas aldrig inline, utan laddas ner eller öppnas i respektive app.

export function skapaFörhandsvisning({ dialog, påLaddaNer, påÖppna, hämtaLista, bytSida }) {
  const titel = dialog.querySelector('#forhands-titel')
  const innehåll = dialog.querySelector('#forhands-innehall')
  const nerKnapp = dialog.querySelector('#forhands-ladda-ner')
  const oppnaKnapp = dialog.querySelector('#forhands-oppna')
  const föreKnapp = dialog.querySelector('#forhands-fore')
  const nästaKnapp = dialog.querySelector('#forhands-nasta')
  const plats = dialog.querySelector('#forhands-plats')
  let aktuell = null
  let begäran = 0

  // Bläddring mellan filerna i den vy som visas, utan att stänga dialogen.
  function uppdateraBläddring() {
    const { filer, start, antal } = hämtaLista()
    const platsHär = filer.findIndex(post => post.id === aktuell?.id)
    const index = start + platsHär
    const flera = platsHär !== -1 && antal > 1
    föreKnapp.hidden = !flera
    nästaKnapp.hidden = !flera
    plats.hidden = !flera
    if (!flera) return
    // aria-disabled i stället för disabled: en avstängd knapp med fokus
    // sväljer tangenttryckningar, och då går det inte att bläddra tillbaka.
    föreKnapp.setAttribute('aria-disabled', String(index === 0))
    nästaKnapp.setAttribute('aria-disabled', String(index === antal - 1))
    plats.textContent = `${index + 1} av ${antal}`
  }

  async function bläddra(steg) {
    const { filer, start, antal } = hämtaLista()
    const index = filer.findIndex(post => post.id === aktuell?.id)
    if (index < 0 || start + index + steg < 0 || start + index + steg >= antal) return
    let post = filer[index + steg]
    if (!post) {
      const min = begäran
      if (!await bytSida(steg) || min !== begäran || !dialog.open) return
      post = hämtaLista().filer.at(steg > 0 ? 0 : -1)
    }
    if (post) öppna(post)
  }

  föreKnapp.addEventListener('click', () => bläddra(-1))
  nästaKnapp.addEventListener('click', () => bläddra(1))
  dialog.addEventListener('keydown', (händelse) => {
    if (händelse.key !== 'ArrowLeft' && händelse.key !== 'ArrowRight') return
    if (händelse.altKey || händelse.ctrlKey || händelse.metaKey || händelse.shiftKey) return
    // Piltangenterna spolar i en spelare som har fokus.
    if (händelse.target.closest?.('video, audio, input, textarea, select')) return
    händelse.preventDefault()
    bläddra(händelse.key === 'ArrowLeft' ? -1 : 1)
  })

  // En stängd dialog ska vara tyst: utan det här spelar ljud och video
  // vidare bakom sidan, hur dialogen än stängdes.
  dialog.addEventListener('close', () => {
    begäran += 1
    aktuell = null
    innehåll.replaceChildren()
  })

  function meddelande(text) {
    const p = document.createElement('p')
    p.className = 'forhands-meddelande'
    p.textContent = text
    innehåll.append(p)
  }

  nerKnapp.addEventListener('click', () => {
    if (aktuell) påLaddaNer(aktuell)
  })
  oppnaKnapp.addEventListener('click', () => {
    if (aktuell) påÖppna(aktuell)
  })

  async function öppna(post) {
    const token = ++begäran
    aktuell = post
    titel.textContent = post.namn
    innehåll.replaceChildren()
    uppdateraBläddring()

    const url = `/api/drive/objekt/${post.id}/innehall`
    const mime = post.mime ?? ''
    const kanÖppnas =
      post.slag === 'dokument' ||
      post.slag === 'ark' ||
      post.slag === 'presentation' ||
      kanImporteras(post)

    nerKnapp.hidden = post.slag === 'mapp'
    oppnaKnapp.hidden = !kanÖppnas

    if (post.slag === 'mapp') {
      meddelande('Det här är en mapp.')
    } else if (post.slag !== 'binar') {
      meddelande('Det här är ett ting-dokument. Öppna det för att redigera.')
    } else if (mime === 'application/pdf') {
      const ram = document.createElement('iframe')
      ram.className = 'forhands-pdf'
      ram.title = `PDF: ${post.namn}`
      ram.src = url
      innehåll.append(ram)
    } else if (/^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(mime)) {
      const bild = document.createElement('img')
      bild.className = 'forhands-bild'
      bild.alt = post.namn
      bild.src = url
      bild.addEventListener('error', () => {
        if (token === begäran) meddelande('Bilden kunde inte visas. Ladda ner den i stället.')
      })
      innehåll.append(bild)
    } else if (mime.startsWith('video/')) {
      const video = document.createElement('video')
      video.className = 'forhands-video'
      video.controls = true
      video.src = url
      video.addEventListener('error', () => {
        if (token === begäran) meddelande('Videon kunde inte spelas upp. Ladda ner den i stället.')
      })
      innehåll.append(video)
    } else if (mime.startsWith('audio/')) {
      const ljud = document.createElement('audio')
      ljud.className = 'forhands-ljud'
      ljud.controls = true
      ljud.src = url
      ljud.addEventListener('error', () => {
        if (token === begäran) meddelande('Ljudet kunde inte spelas upp. Ladda ner det i stället.')
      })
      innehåll.append(ljud)
    } else if (mime.startsWith('text/')) {
      try {
        const svar = await fetch(url)
        if (!svar.ok) throw new Error(`Fel ${svar.status}`)
        const text = await svar.text()
        // En långsam tidigare förfrågan får aldrig skriva över en nyare fils
        // förhandsvisning.
        if (token !== begäran) return
        const för = document.createElement('pre')
        för.className = 'forhands-text'
        för.textContent = text.length > 200_000 ? `${text.slice(0, 200_000)}\n…` : text
        innehåll.append(för)
      } catch (fel) {
        if (token === begäran) meddelande(`Kunde inte läsa filen: ${fel.message}`)
      }
    } else if (kanÖppnas) {
      meddelande('Filen har ingen förhandsvisning. Öppna den i ting för att redigera.')
    } else {
      meddelande('Den här filtypen kan inte förhandsvisas. Ladda ner den i stället.')
    }

    if (!dialog.open) dialog.showModal()
  }

  return {
    öppna,
    ärÖppen: () => dialog.open,
    stäng: () => {
      begäran += 1
      if (dialog.open) dialog.close()
    },
  }
}
