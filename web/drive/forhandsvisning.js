// Förhandsvisning i en dialog. Bilder (inkl. SVG, alltid via <img> som
// aldrig kör inbäddad script), video, ljud, PDF och text visas direkt;
// OOXML visas aldrig inline, utan laddas ner eller öppnas i respektive app.

export function skapaFörhandsvisning({ dialog, påLaddaNer, påÖppna }) {
  const titel = dialog.querySelector('#forhands-titel')
  const innehåll = dialog.querySelector('#forhands-innehall')
  const nerKnapp = dialog.querySelector('#forhands-ladda-ner')
  const oppnaKnapp = dialog.querySelector('#forhands-oppna')
  let aktuell = null
  let begäran = 0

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

    const url = `/api/drive/objekt/${post.id}/innehall`
    const mime = post.mime ?? ''
    const kanÖppnas =
      post.slag === 'dokument' ||
      post.slag === 'ark' ||
      post.slag === 'presentation' ||
      /(wordprocessingml|spreadsheetml|presentationml)/.test(mime)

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
    stäng: () => {
      begäran += 1
      if (dialog.open) dialog.close()
    },
  }
}
