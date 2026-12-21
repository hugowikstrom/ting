// Gemensamt skal: teman, appväxlare och användarmeny. Modulen monterar sig i
// #ting-skal (eller i toppraden) och kräver en session; annars skickas
// användaren till inloggningen.

import { monteraSökning } from './sok.js'
import { märkEtikett, nyaSedanBesök, visaMärke } from '/nytt/marke.js'

const APPAR = [
  { namn: 'Drive', stig: '/drive', klass: 'drive' },
  { namn: 'Skrivaren', stig: '/dokument', klass: 'dokument' },
  { namn: 'Kalkylark', stig: '/ark', klass: 'ark' },
  { namn: 'Presentationer', stig: '/presentation', klass: 'presentation' },
  { namn: 'Rita', stig: '/rita', klass: 'rita' },
  { namn: 'Mail', stig: '/mail', klass: 'mail' },
  { namn: 'Kalender', stig: '/kalender', klass: 'kalender' },
  { namn: 'Meet', stig: '/meet', klass: 'meet' },
  { namn: 'Uppgifter', stig: '/uppgifter', klass: 'uppgifter' },
  { namn: 'Projekt', stig: '/projekt', klass: 'projekt' },
  { namn: 'Kontakter', stig: '/kontakter', klass: 'kontakter' },
  { namn: 'Nytt i ting', stig: '/nytt', klass: 'nytt' },
]

function el(tagg, klass = '', text = '') {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text) nod.textContent = text
  return nod
}

function stängAlla(skal) {
  for (const panel of skal.querySelectorAll('.skal-panel, .skal-konto, .skal-teman')) panel.hidden = true
  for (const knapp of skal.querySelectorAll('[aria-expanded]')) knapp.setAttribute('aria-expanded', 'false')
}

function växla(knapp, panel) {
  const varÖppen = !panel.hidden
  stängAlla(knapp.closest('.skal'))
  if (!varÖppen) {
    panel.hidden = false
    knapp.setAttribute('aria-expanded', 'true')
  }
}

// Även kontopanelens val kan tillkomma i efterhand när arbetet utan nät är redo.
function menyval(panel) {
  return [...panel.querySelectorAll('a, button:enabled')].filter(nod => nod.getClientRects().length)
}

function kopplaPanel(knapp, panel) {
  knapp.setAttribute('aria-controls', panel.id)
  knapp.addEventListener('keydown', händelse => {
    if (!['ArrowDown', 'ArrowUp'].includes(händelse.key)) return
    händelse.preventDefault()
    händelse.stopPropagation()
    if (panel.hidden) knapp.click()
    menyval(panel).at(händelse.key === 'ArrowUp' ? -1 : 0)?.focus()
  })
}

function bokstavsval(panel) {
  panel.addEventListener('keydown', händelse => {
    if (händelse.ctrlKey || händelse.metaKey || händelse.altKey || !/^\p{L}$/u.test(händelse.key)) return
    const val = menyval(panel)
    const start = val.indexOf(document.activeElement) + 1
    const ordning = [...val.slice(start), ...val.slice(0, start)]
    ordning.find(nod => nod.textContent.trim().toLowerCase().startsWith(händelse.key.toLowerCase()))?.focus()
    händelse.preventDefault()
    händelse.stopPropagation()
  })
}

function temaväljare(skal) {
  if (!window.tingTeman) return []

  const knapp = el('button', 'skal-knapp skal-temaknapp')
  knapp.id = 'temaknapp'
  knapp.type = 'button'
  knapp.title = 'Välj tema'
  knapp.setAttribute('aria-label', knapp.title)
  knapp.setAttribute('aria-haspopup', 'menu')
  knapp.setAttribute('aria-expanded', 'false')
  knapp.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.5a9.5 9.5 0 0 0 0 19c4 0 0-5.5 4-5.5h1.5c2.5 0 4-2 4-5C21.5 6 17 2.5 12 2.5Z"
      fill="none" stroke="currentColor" stroke-width="1.8"/>
    <g fill="currentColor"><circle cx="7" cy="12" r="1.5"/><circle cx="10" cy="7.5" r="1.5"/>
      <circle cx="16" cy="9" r="1.5"/></g></svg>`

  const meny = el('div', 'skal-teman')
  meny.id = 'skal-teman'
  kopplaPanel(knapp, meny)
  bokstavsval(meny)
  meny.hidden = true
  meny.setAttribute('role', 'menu')
  meny.setAttribute('aria-label', 'Tema')
  for (const [id, namn] of Object.entries(window.tingTeman)) {
    const val = el('button', 'skal-temaval')
    val.type = 'button'
    val.tabIndex = -1
    val.dataset.temaval = id
    val.setAttribute('role', 'menuitemradio')
    const prov = el('span', 'skal-färgprov')
    prov.dataset.tema = id
    val.append(prov, namn)
    val.addEventListener('click', () => {
      window.valjTema(id)
      stängAlla(skal)
      knapp.focus()
    })
    meny.append(val)
  }
  knapp.addEventListener('click', () => {
    växla(knapp, meny)
    if (meny.hidden) return
    for (const val of meny.children) {
      val.setAttribute('aria-checked', val.dataset.temaval === document.documentElement.dataset.tema)
    }
    meny.querySelector('[aria-checked="true"]').focus()
  })
  meny.addEventListener('keydown', (händelse) => {
    händelse.stopPropagation()
    const val = händelse.target
    switch (händelse.key) {
      case 'ArrowDown': (val.nextElementSibling ?? meny.firstElementChild).focus(); break
      case 'ArrowUp': (val.previousElementSibling ?? meny.lastElementChild).focus(); break
      case 'Home': meny.firstElementChild.focus(); break
      case 'End': meny.lastElementChild.focus(); break
      case 'Escape': stängAlla(skal); knapp.focus(); break
      default: return
    }
    händelse.preventDefault()
  })
  document.addEventListener('focusin', (händelse) => {
    if (meny.hidden || meny.contains(händelse.target) || händelse.target === knapp) return
    stängAlla(skal)
  })
  return [knapp, meny]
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

  // När dialogrubriken byts (t.ex. Skapa/Byt namn) följer namnet med.
  for (const dialog of document.querySelectorAll('dialog[id]:not([aria-labelledby], [aria-label])')) {
    const rubrik = dialog.querySelector('h2, h3')
    if (!rubrik) continue
    rubrik.id ||= dialog.id + '-dialogrubrik'
    dialog.setAttribute('aria-labelledby', rubrik.id)
  }

  const innehåll = document.querySelector('main')
  if (innehåll) {
    const hoppa = el('a', 'skal-hoppa', 'Hoppa till innehållet')
    innehåll.id ||= 'huvudinnehall'
    innehåll.tabIndex = -1
    hoppa.href = '#' + innehåll.id
    // Behåll appens adress och bakåthistorik även vid upprepade hopp.
    hoppa.addEventListener('click', händelse => {
      händelse.preventDefault()
      innehåll.focus()
    })
    document.body.prepend(hoppa)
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
    const ikon = el('span', 'skal-app-ikon')
    ikon.innerHTML = `<svg><use href="/kontor/appar.svg#${app.klass}"/></svg>`
    ikon.setAttribute('aria-hidden', 'true')
    länk.append(ikon, el('span', 'skal-app-namn', app.namn))
    appPanel.append(länk)
  }

  // Introduktionsfilmen för den app man står i. Spelaren ligger i film.js.
  const app = window.location.pathname.slice(window.lokalBas?.length ?? 1).split('/')[0] || 'start'
  const filmKnapp = el('button', 'skal-knapp skal-film')
  filmKnapp.type = 'button'
  // Nyhetssidan har ingen egen film; där visas skrivbordets.
  filmKnapp.dataset.film = `intro-${['nytt', 'flytta'].includes(app) ? 'start' : app}`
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

  const kontoPanel = el('div', 'skal-konto')
  kontoPanel.hidden = true
  kontoPanel.append(
    el('p', 'skal-namn', anvandare.namn),
    el('p', 'skal-epost', anvandare.epost),
  )
  const kontaktLänk = el('a', 'skal-kontolänk', 'Kontakter')
  kontaktLänk.href = '/kontakter'
  // Passkeys, enheter som kan godkänna en inloggning och koden i sms.
  const sakerhetLänk = el('a', 'skal-kontolänk', 'Säkerhet')
  sakerhetLänk.href = '/sakerhet.html'
  const utKnapp = el('button', 'skal-ut', 'Logga ut')
  utKnapp.type = 'button'
  utKnapp.addEventListener('click', loggaUt)
  const variant = el('a', 'skal-kontolänk skal-variant',
    window.lokalBas ? 'Öppna webbvarianten' : 'Kör ting lokalt i webbläsaren')
  variant.href = window.webbAdress ?? '/lokalt/'
  kontoPanel.append(kontaktLänk, sakerhetLänk, variant)
  if (!window.lokalBas) {
    if (navigator.serviceWorker && window.caches) lokaltLäge(kontoPanel, anvandare.id).catch(() => {})
    kontoPanel.append(utKnapp)
  }
  const genväg = variant.cloneNode(true)
  genväg.setAttribute('role', 'menuitem')
  appPanel.append(genväg)

  const höger = el('div', 'skal-höger')
  monteraSökning(höger, anvandare.id)
  höger.append(filmKnapp, ...temaväljare(skal), apparKnapp, appPanel, kontoKnapp, kontoPanel)
  skal.append(höger)
  const rad = el('nav', 'mobilrad')
  rad.setAttribute('aria-label', 'Snabbval')
  for (const id of ['drive', 'mail', 'kalender', 'uppgifter']) {
    const länk = appPanel.querySelector('.skal-' + id).cloneNode(true)
    länk.removeAttribute('role')
    if (app === id) länk.setAttribute('aria-current', 'page')
    rad.append(länk)
  }
  const mer = el('button', 'skal-app')
  mer.type = 'button'
  mer.setAttribute('aria-expanded', 'false')
  mer.append(rutnät.cloneNode(true), 'Mer')

  rad.append(mer)
  skal.append(rad)

  // Nyhetsmärket: hur många poster Nytt i ting har fått sedan användarens
  // senaste besök. Märket sitter på appväxlaren, på raden i panelen, på
  // knappen Mer i mobilraden och på rutan på skrivbordet. Siffran är dold för
  // skärmläsare; antalet står i stället i etiketten på länken eller knappen.
  const nyttRad = appPanel.querySelector('.skal-nytt')
  const nyttIkon = nyttRad?.querySelector('.skal-app-ikon')
  const nyttRuta = document.querySelector('.kontor-lankar a[href$="/nytt"]')

  function sättNyhetsmärke(antal) {
    const sedan = `${märkEtikett(antal)} sedan ditt senaste besök`
    for (const [behållare, nod] of [[nyttIkon, nyttRad], [nyttRuta, nyttRuta]]) {
      visaMärke(behållare, antal)
      if (!nod) continue
      if (antal) {
        nod.setAttribute('aria-label', `Nytt i ting, ${sedan}`)
        nod.title = `Nytt i ting: ${sedan}`
      } else {
        nod.removeAttribute('aria-label')
        nod.removeAttribute('title')
      }
    }
    visaMärke(apparKnapp, antal)
    apparKnapp.setAttribute('aria-label', antal ? `Appar, ${märkEtikett(antal)} i Nytt i ting sedan ditt senaste besök` : 'Appar')
    // Knappen Mer behåller sitt namn. Antalet står i beskrivningen i stället.
    visaMärke(mer, antal)
    if (antal) mer.title = `Nytt i ting: ${sedan}`
    else mer.removeAttribute('title')
  }

  // På själva nyhetssidan finns inget oläst kvar: där nollställer app.js
  // besöket och säger till när listan är läst.
  const påNyhetssidan = document.body.classList.contains('nytt-app')
  let senastRäknat = 0
  async function uppdateraNyhetsmärke(tvinga = false) {
    if (påNyhetssidan) return sättNyhetsmärke(0)
    if (!tvinga && Date.now() - senastRäknat < 30_000) return
    senastRäknat = Date.now()
    try {
      sättNyhetsmärke(await nyaSedanBesök())
    } catch {
      /* Nyheterna går inte att läsa just nu. Lämna märket som det är. */
    }
  }

  uppdateraNyhetsmärke(true)
  document.addEventListener('nytt-besokt', () => sättNyhetsmärke(0))
  window.addEventListener('storage', (händelse) => {
    if (händelse.key?.endsWith('ting-nytt-besok')) uppdateraNyhetsmärke(true)
  })
  window.addEventListener('pageshow', (händelse) => {
    if (händelse.persisted) uppdateraNyhetsmärke(true)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') uppdateraNyhetsmärke()
  })

  const topp = document.querySelector('.topprad')
  if (topp) {
    const bak = el('button', '', '←')
    bak.id = 'mobil-bak'
    bak.type = 'button'
    bak.setAttribute('aria-label', 'Tillbaka till listan')
    bak.addEventListener('click', () => {
      if (app === 'drive') {
        const väg = document.querySelectorAll('#brot .brot-knapp')
        väg[väg.length - 2]?.click()
      } else if (app === 'kontakter') {
        document.dispatchEvent(new Event('visa-katalog'))
      } else if (app === 'mail') {
        document.querySelector('.lasare-stang')?.click()
      } else {
        window.location.assign('/' + app)
      }
    })
    // Loggan står först i raden. Bakåtknappen får plats bredvid den.
    const logga = topp.querySelector('.logga')
    if (logga) logga.after(bak)
    else topp.prepend(bak)
  }

  skal.addEventListener('keydown', händelse => {
    if (['Enter', ' '].includes(händelse.key)) händelse.stopPropagation()
  })
  appPanel.id = 'skal-appar'
  bokstavsval(appPanel)
  appPanel.setAttribute('aria-label', 'Appar')
  const val = [...appPanel.children]
  for (const knapp of [apparKnapp, mer]) {
    kopplaPanel(knapp, appPanel)
    knapp.setAttribute('aria-haspopup', 'menu')
    knapp.addEventListener('click', () => {
      växla(knapp, appPanel)
      if (!appPanel.hidden) val[0].focus()
    })
  }
  appPanel.addEventListener('keydown', händelse => {
    händelse.stopPropagation()
    const index = val.indexOf(document.activeElement)
    // Apparna ligger i tre kolumner. Variantlänken har en egen rad.
    const sista = val.length - 1
    let nästa
    switch (händelse.key) {
      case ' ': if (!händelse.repeat) val[index]?.click(); break
      case 'ArrowRight': nästa = (index + 1) % val.length; break
      case 'ArrowLeft': nästa = (index + sista) % val.length; break
      case 'ArrowDown': nästa = Math.min(index + 3, sista); break
      case 'ArrowUp': nästa = index === sista ? sista - (sista % 3 || 3) : Math.max(index - 3, 0); break
      case 'Home': nästa = 0; break
      case 'End': nästa = sista; break
      case 'Escape': {
        const öppnare = skal.querySelector('[aria-expanded="true"]')
        stängAlla(skal)
        öppnare?.focus()
        break
      }
      default: return
    }
    händelse.preventDefault()
    if (nästa !== undefined) val[nästa].focus()
  })
  document.addEventListener('focusin', händelse => {
    if (!appPanel.hidden && !appPanel.contains(händelse.target) &&
        händelse.target !== mer && händelse.target !== apparKnapp) stängAlla(skal)
  })
  kontoPanel.id = 'skal-konto'
  kontoPanel.setAttribute('role', 'group')
  kontoPanel.setAttribute('aria-label', 'Konto')
  kopplaPanel(kontoKnapp, kontoPanel)
  bokstavsval(kontoPanel)
  kontoKnapp.addEventListener('click', () => växla(kontoKnapp, kontoPanel))
  kontoPanel.addEventListener('keydown', händelse => {
    händelse.stopPropagation()
    const val = menyval(kontoPanel)
    const index = val.indexOf(document.activeElement)
    switch (händelse.key) {
      case 'Home': val[0].focus(); break
      case 'End': val.at(-1).focus(); break
      case 'ArrowDown': val[(index + 1) % val.length].focus(); break
      case 'ArrowUp': val.at(index - 1).focus(); break
      case 'Escape': stängAlla(skal); kontoKnapp.focus(); break
      default: return
    }
    händelse.preventDefault()
  })
  document.addEventListener('focusin', händelse => {
    if (!kontoPanel.hidden && !kontoPanel.contains(händelse.target) &&
        händelse.target !== kontoKnapp) stängAlla(skal)
  })

  document.addEventListener('click', (händelse) => {
    if (!skal.contains(händelse.target)) stängAlla(skal)
  })
  document.addEventListener('keydown', (händelse) => {
    if (händelse.key === 'Escape') stängAlla(skal)
  })
}

if (!window.lokalBas && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/service-worker.js').catch(() => {})
}

start()

async function lokaltLäge(panel, id) {
  const sw = navigator.serviceWorker
  await sw.ready
  const konto = await (await caches.open('ting-lokal-anvandare')).match('/api/autentisering/jag')
  const på = konto && (await konto.json()).anvandare?.id === id
  const knapp = el('button', 'skal-kontolänk', på ? 'Stäng av arbete utan nät' : 'Arbeta utan nät')
  knapp.type = 'button'
  panel.querySelector('.skal-ut').before(knapp)
  function skicka(typ, data) {
    sw.controller?.postMessage({ typ: 'lokalt-' + typ, id, ...data })
  }
  knapp.onclick = () => {
    const fråga = på ? 'Ta bort lokala läskopior och ladda om sidan?' :
      'Använd bara på en egen enhet. Öppnade dokument, ark, uppgifter och kalendervyer sparas i webbläsaren. Oskickade ändringar ligger kvar även efter utloggning. Ladda om sidan och aktivera?'
    if (confirm(fråga)) skicka(på ? 'stopp' : 'start')
  }
  const ruta = el('button', 'skal-lokalt')
  ruta.type = 'button'
  ruta.hidden = true
  ruta.setAttribute('aria-live', 'polite')
  sw.addEventListener('message', ({ data }) => {
    if (data?.id !== id) return
    if (data.typ === 'lokalt-sparad') {
      document.dispatchEvent(new CustomEvent('lokalt-sparad', { detail: data }))
    }
    if (data.typ === 'lokalt-klart') {
      if (på) localStorage.removeItem('ting-utan-nat')
      else localStorage.setItem('ting-utan-nat', 'ja')
      location.reload()
    }
    if (data.typ === 'lokalt-läge') {
      knapp.disabled = data.antal > 0
      if (data.fel && data.stig === '/api' + location.pathname + '/' + new URLSearchParams(location.search).get('id')) {
        const konflikt = document.querySelector('#konflikt')
        if (konflikt) {
          konflikt.hidden = false
          document.querySelector('#konflikt-text').textContent =
            data.fel + ' · Spara din lokala version som kopia för att behålla båda versionerna.'
          konflikt.dataset.lokalVersion = data.version
        }
      }
      ruta.hidden = !data.antal && navigator.onLine
      ruta.textContent = data.fel ? data.fel + ' · Hämta egen kopia' :
        (navigator.onLine ? 'Väntar på synkning' : 'Utan nät') + ' · ' + data.antal + ' i kö'
      ruta.onclick = () => data.fel ? skicka('kopia', { stig: data.stig }) : skicka('synka')
    }
    if (data.typ === 'lokalt-fil') {
      const { lokal, stig } = data.post
      const länk = el('a')
      länk.href = URL.createObjectURL(new Blob([JSON.stringify(lokal, null, 2)], { type: 'application/json' }))
      länk.download = 'egen-kopia.json'
      länk.click()
      setTimeout(() => URL.revokeObjectURL(länk.href), 30000)
      setTimeout(() => {
        if (confirm('Har du kontrollerat att kopian sparats och vill slänga köposten ”' + lokal.titel + '”? Ladda sedan om för att se serverns version.')) {
          skicka('radera', { stig, version: lokal.version })
        }
      }, 1000)
    }
  })
  if (!på) return
  document.documentElement.dataset.lokalt = 'ja'
  document.body.append(ruta)
  const synka = () => skicka(navigator.onLine ? 'synka' : 'status')
  window.addEventListener('online', synka)
  window.addEventListener('offline', synka)
  setInterval(() => { if (!document.hidden && navigator.onLine && knapp.disabled) synka() }, 30000)
  synka()
}
