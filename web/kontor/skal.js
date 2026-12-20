// Gemensamt skal: appväxlare och användarmeny. Modulen monterar sig i
// #ting-skal (eller i toppraden) och kräver en session; annars skickas
// användaren till inloggningen.

const APPAR = [
  { namn: 'Drive', stig: '/drive', bokstav: 'D', klass: 'drive' },
  { namn: 'Skrivaren', stig: '/dokument', bokstav: 'S', klass: 'dokument' },
  { namn: 'Kalkylark', stig: '/ark', bokstav: 'A', klass: 'ark' },
  { namn: 'Presentationer', stig: '/presentation', bokstav: 'P', klass: 'presentation' },
  { namn: 'Rita', stig: '/rita', bokstav: 'R', klass: 'rita' },
  { namn: 'Mail', stig: '/mail', bokstav: 'M', klass: 'mail' },
  { namn: 'Kalender', stig: '/kalender', bokstav: 'K', klass: 'kalender' },
  { namn: 'Meet', stig: '/meet', bokstav: 'V', klass: 'meet' },
  { namn: 'Uppgifter', stig: '/uppgifter', bokstav: 'U', klass: 'uppgifter' },
  { namn: 'Projekt', stig: '/projekt', bokstav: 'Pj', klass: 'projekt' },
  { namn: 'Kontakter', stig: '/kontakter', bokstav: 'Ko', klass: 'kontakter' },
]

function el(tagg, klass = '', text = '') {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text) nod.textContent = text
  return nod
}

function stängAlla(skal) {
  for (const panel of skal.querySelectorAll('.skal-panel, .skal-konto')) panel.hidden = true
  for (const knapp of skal.querySelectorAll('[aria-expanded]')) knapp.setAttribute('aria-expanded', 'false')
}

function växla(knapp, panel) {
  const varÖppen = !panel.hidden
  for (const annan of knapp.closest('.skal').querySelectorAll('.skal-panel, .skal-konto')) {
    annan.hidden = true
  }
  for (const annan of knapp.closest('.skal').querySelectorAll('[aria-expanded]')) {
    annan.setAttribute('aria-expanded', 'false')
  }
  if (!varÖppen) {
    panel.hidden = false
    knapp.setAttribute('aria-expanded', 'true')
  }
}

async function loggaUt() {
  try {
    await fetch('/api/autentisering/logga-ut', { method: 'POST' })
  } finally {
    window.location.href = '/inloggning'
  }
}

async function start() {
  const skal = document.querySelector('#ting-skal') ??
    document.querySelector('.topprad') ??
    document.querySelector('.topp')
  if (!skal) return
  skal.classList.add('skal')
  if (skal.id !== 'ting-skal') {
    // Utan en egen plats lägger vi oss sist i toppraden.
    const behållare = el('div')
    behållare.id = 'ting-skal'
    skal.append(behållare)
    return
  }

  let anvandare
  try {
    const svar = await fetch('/api/autentisering/jag', { headers: { accept: 'application/json' } })
    if (svar.status === 401) {
      const nasta = `${window.location.pathname}${window.location.search}`
      window.location.replace(`/inloggning?nasta=${encodeURIComponent(nasta)}`)
      return
    }
    if (!svar.ok) return
    anvandare = (await svar.json()).anvandare
  } catch {
    return
  }
  if (!anvandare) return

  skal.replaceChildren()

  const apparKnapp = el('button', 'skal-knapp skal-appar')
  apparKnapp.type = 'button'
  apparKnapp.setAttribute('aria-label', 'Appar')
  apparKnapp.setAttribute('aria-expanded', 'false')
  const rutnät = el('span', 'skal-rutnät')
  rutnät.setAttribute('aria-hidden', 'true')
  for (let i = 0; i < 9; i += 1) rutnät.append(el('span'))
  apparKnapp.append(rutnät)

  const appPanel = el('div', 'skal-panel')
  appPanel.hidden = true
  appPanel.setAttribute('role', 'menu')
  for (const app of APPAR) {
    const länk = el('a', `skal-app skal-${app.klass}`)
    länk.href = app.stig
    länk.setAttribute('role', 'menuitem')
    const ikon = el('span', 'skal-app-ikon', app.bokstav)
    ikon.setAttribute('aria-hidden', 'true')
    länk.append(ikon, el('span', 'skal-app-namn', app.namn))
    appPanel.append(länk)
  }

  // Introduktionsfilmen för den app man står i. Spelaren ligger i film.js.
  const app = window.location.pathname.split('/')[1] || 'start'
  const filmKnapp = el('button', 'skal-knapp skal-film')
  filmKnapp.type = 'button'
  filmKnapp.dataset.film = `intro-${app}`
  filmKnapp.title = 'Introduktionsfilm'
  filmKnapp.setAttribute('aria-label', 'Se introduktionsfilmen')
  const spela = el('span', 'skal-spela')
  spela.setAttribute('aria-hidden', 'true')
  filmKnapp.append(spela)
  if (!document.querySelector('link[href="/film.css"]')) {
    const stil = el('link')
    stil.rel = 'stylesheet'
    stil.href = '/film.css'
    document.head.append(stil)
  }
  import('/film.js').catch(() => { filmKnapp.hidden = true })

  const kontoKnapp = el('button', 'skal-knapp skal-avatar', anvandare.initialer ?? '–')
  kontoKnapp.type = 'button'
  kontoKnapp.setAttribute('aria-label', `Konto: ${anvandare.namn}`)
  kontoKnapp.setAttribute('aria-expanded', 'false')
  kontoKnapp.style.setProperty('--skal-farg', anvandare.farg ?? '#1a73e8')

  const kontoPanel = el('div', 'skal-konto')
  kontoPanel.hidden = true
  kontoPanel.append(
    el('p', 'skal-namn', anvandare.namn),
    el('p', 'skal-epost', anvandare.epost),
  )
  const kontaktLänk = el('a', 'skal-kontolänk', 'Kontakter')
  kontaktLänk.href = '/kontakter'
  const utKnapp = el('button', 'skal-ut', 'Logga ut')
  utKnapp.type = 'button'
  utKnapp.addEventListener('click', loggaUt)
  kontoPanel.append(kontaktLänk, utKnapp)

  const höger = el('div', 'skal-höger')
  höger.append(filmKnapp, apparKnapp, appPanel, kontoKnapp, kontoPanel)
  skal.append(höger)

  apparKnapp.addEventListener('click', () => växla(apparKnapp, appPanel))
  kontoKnapp.addEventListener('click', () => växla(kontoKnapp, kontoPanel))

  document.addEventListener('click', (händelse) => {
    if (!höger.contains(händelse.target)) stängAlla(skal)
  })
  document.addEventListener('keydown', (händelse) => {
    if (händelse.key === 'Escape') stängAlla(skal)
  })
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/service-worker.js').catch(() => {})
}

start()
