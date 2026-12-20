// En filmknapp som öppnar en film i en dialog. Modulen laddas av skalet i
// varje app; knappen markeras med data-film och väljer film ur manifestet
// nedan. Utan värde visas kalkylarkets jämförelsefilm.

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

// Berättade introduktionsfilmer, en per app. Byggs med `npm run film:intro`.
const INTRO = {
  start: 'skrivbordet',
  drive: 'Drive',
  dokument: 'Skrivaren',
  ark: 'Kalkylark',
  presentation: 'Presentationer',
  rita: 'Rita',
  mail: 'Mail',
  meet: 'Meet',
  kalender: 'Kalender',
  uppgifter: 'Uppgifter',
  projekt: 'Projekt',
  kontakter: 'Kontakter',
}
const LIGGANDE = {
  wasm: 'WebAssembly',
  varianter: 'webb, mobil och WebAssembly',
}
for (const [nyckel, namn] of Object.entries({ ...INTRO, ...LIGGANDE })) {
  FILMER[`intro-${nyckel}`] = {
    kalla: `/filmer/intro-${nyckel}.mp4`,
    mobil: INTRO[nyckel] ? `/filmer/intro-${nyckel}-mobil.mp4` : null,
    beskrivning: `Introduktion till ${namn}`,
    text: `Introduktion till ${namn} i ting. Med berättarröst.`,
    rubrik: 'Introduktionsfilm',
  }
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

  const fler = document.createElement('nav')
  fler.setAttribute('aria-label', 'Fler introduktionsfilmer')
  for (const [id, titel] of Object.entries({ start: 'Skrivbordet', varianter: 'Välj variant', wasm: 'WebAssembly' })) {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.dataset.film = `intro-${id}`
    knapp.textContent = titel
    fler.append(knapp)
  }
  innehall.append(stang, video, text, fler)
  dialog.append(innehall)

  dialog.addEventListener('click', (handelse) => {
    if (handelse.target === dialog) dialog.close()
  })
  dialog.addEventListener('close', () => video.pause())

  return { dialog, video, text, fler }
}

if (!document.querySelector('.filmdialog')) {
  const { dialog, video, text, fler } = skapaDialog()
  document.body.append(dialog)

  document.addEventListener('click', (handelse) => {
    const knapp = handelse.target.closest('[data-film]')
    if (!knapp) return
    handelse.preventDefault()

    const nyckel = knapp.dataset.film || STANDARD
    const film = valjFilm(nyckel)
    const kalla = film.mobil && matchMedia('(max-width: 640px)').matches ? film.mobil : film.kalla
    fler.hidden = !document.body.classList.contains('start')
    for (const val of fler.children) val.hidden = val.dataset.film === nyckel
    if (video.getAttribute('src') !== kalla) {
      video.src = kalla
      video.dataset.nyckel = nyckel
      video.setAttribute('aria-label', film.beskrivning)
      dialog.setAttribute('aria-label', film.rubrik ?? 'Jämförelsefilm')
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
