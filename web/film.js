// En filmknapp som öppnar jämförelsefilmen i en dialog. Modulen laddas av
// skrivbordet och alla tre apparna; knappen markeras med data-film och väljer
// film ur manifestet nedan. Utan värde visas kalkylarkets film.

const FILMER = {
  ark: {
    kalla: '/filmer/ting-sheets-calc.mp4',
    beskrivning: 'ting, Google Sheets och LibreOffice Calc sida vid sida',
    text: 'ting · Google Sheets · LibreOffice Calc — samma fruktbudget i tre appar. 25 sekunder, ljudlös.',
  },
  dokument: {
    kalla: '/filmer/ting-dokument-writer.mp4',
    beskrivning: 'ting, Google Docs och LibreOffice Writer sida vid sida',
    text: 'ting · Google Docs · LibreOffice Writer — samma DOCX i tre miljöer. Google-panelen kräver inloggning; jämförelsen är ting mot Writer. 25 sekunder, ljudlös.',
  },
  presentation: {
    kalla: '/filmer/ting-presentation-impress.mp4',
    beskrivning: 'ting, Google Slides och LibreOffice Impress sida vid sida',
    text: 'ting · Google Slides · LibreOffice Impress — samma PPTX i tre miljöer. Google-panelen kräver inloggning; jämförelsen är ting mot Impress. 25 sekunder, ljudlös.',
  },
}

const STANDARD = 'ark'

function valjFilm(nyckel) {
  return FILMER[nyckel] ?? FILMER[STANDARD]
}

function skapaDialog() {
  const dialog = document.createElement('dialog')
  dialog.className = 'filmdialog'
  dialog.setAttribute('aria-label', 'Jämförelsefilm')

  const innehall = document.createElement('div')
  innehall.className = 'filmdialog-innehall'

  const video = document.createElement('video')
  video.controls = true
  video.playsInline = true
  video.preload = 'metadata'

  const stang = document.createElement('button')
  stang.type = 'button'
  stang.className = 'filmdialog-stang'
  stang.setAttribute('aria-label', 'Stäng filmen')
  stang.textContent = '×'
  stang.addEventListener('click', () => dialog.close())

  const text = document.createElement('p')
  text.className = 'filmdialog-text'

  innehall.append(stang, video, text)
  dialog.append(innehall)

  dialog.addEventListener('click', (handelse) => {
    if (handelse.target === dialog) dialog.close()
  })
  dialog.addEventListener('close', () => video.pause())

  return { dialog, video, text }
}

if (!document.querySelector('.filmdialog')) {
  const { dialog, video, text } = skapaDialog()
  document.body.append(dialog)

  document.addEventListener('click', (handelse) => {
    const knapp = handelse.target.closest('[data-film]')
    if (!knapp) return
    handelse.preventDefault()

    const nyckel = knapp.dataset.film || STANDARD
    const film = valjFilm(nyckel)
    if (video.dataset.nyckel !== nyckel) {
      video.src = film.kalla
      video.dataset.nyckel = nyckel
      video.setAttribute('aria-label', film.beskrivning)
      text.textContent = film.text
    }

    if (!dialog.open) dialog.showModal()
    video.currentTime = 0
    video.play().catch(() => {
      // Autoplay kan nekas; spelarens kontroller finns kvar.
    })
  })

  document.addEventListener('keydown', (handelse) => {
    if (handelse.key === 'Escape' && dialog.open) dialog.close()
  })
}
