import { filappar, filväg, startaFilval } from './filval.js'

const sökappar = [
  ['dokument', 'Skrivaren'], ['ark', 'Kalkylark'], ['presentation', 'Presentationer'],
  ['rita', 'Rita'], ['projekt', 'Projekt'], ['drive', 'Drive'], ['kalender', 'Kalender'],
  ['uppgifter', 'Uppgifter'], ['kontakter', 'Kontakter'], ['mail', 'Mail'], ['meet', 'Meet'],
]

// Lokala utgåvan har egna API:er utan serverindex.

function källor(fråga) {
  const q = encodeURIComponent(fråga)
  const innehåller = text => text?.normalize().toLowerCase().includes(fråga)
  const appar = filappar.map(([typ, väg, namn]) => [
    namn, `/api/${typ}`, data => data[typ]
      .filter(fil => innehåller(fil.titel || 'Namnlös'))
      .map(fil => [fil.titel || 'Namnlös', filväg(väg, fil.id)]),
  ])
  appar.push(
    ['Drive', `/api/drive/sok?q=${q}`, data => data.objekt.filter(fil => fil.slag === 'binar')
      .map(fil => [fil.namn, `/api/drive/objekt/${encodeURIComponent(fil.id)}/innehall`])],
    ['Kalender', '/api/kalender', data => data.handelser
      .filter(h => innehåller([h.titel, h.plats, h.beskrivning, h.startDatum].join(' ')))
      .map(h => [h.startDatum + ' · ' + h.titel, '/kalender?datum=' + encodeURIComponent(h.startDatum) + '&vy=agenda'])],
    ['Uppgifter', `/api/uppgifter?q=${q}`, data => data.uppgifter
      .map(u => [u.titel, '/uppgifter?uppgift=' + encodeURIComponent(u.id)])],
    ['Kontakter', `/api/personer?q=${q}`, data => data.personer
      .map(p => [p.namn + ' · ' + p.epost, '/kontakter?person=' + encodeURIComponent(p.id)])],
  )
  return appar
}

export function monteraSökning(rad, konto) {
  startaFilval(konto)
  const kommentar = new URLSearchParams(location.hash.slice(1)).get('kommentar')
  if (kommentar) visaKommentar(kommentar)
  const knapp = document.createElement('button')
  knapp.className = 'skal-knapp skal-sok'
  knapp.type = 'button'
  knapp.title = 'Sök i ting'
  knapp.setAttribute('aria-label', knapp.title)
  knapp.setAttribute('aria-haspopup', 'dialog')
  knapp.innerHTML = '<svg width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><use href="/kontor/ikoner.svg#sok"/></svg>'
  rad.append(knapp)

  const dialog = document.createElement('dialog')
  dialog.className = 'kontorssok'
  dialog.setAttribute('aria-labelledby', 'kontorsrubrik')
  dialog.innerHTML = `
    <div><h2 id="kontorsrubrik">Sök i ting</h2><button type="button">Stäng</button></div>
    <form role="search">
      <input type="search" aria-label="Sök i ting" placeholder="Sök i namn och innehåll" maxlength="100" autofocus required>
      <button>Sök</button>
    </form>
    <div class="sokfilter">
      <select aria-label="App"><option value="">Alla appar</option></select>
      <select aria-label="Tidsperiod" title="Senast ändrad eller brevets datum"><option value="">När som helst</option>
        <option value="1">Senaste dygnet</option><option value="7">Senaste veckan</option>
        <option value="30">Senaste 30 dagarna</option><option value="365">Senaste året</option>
      </select>
    </div>
    <small>Bläddra med ↑ och ↓. Öppna med Enter.</small>
    <p role="status"></p>
    <p class="soktolkning" hidden></p>
    <div class="soksvar" hidden></div>
    <section aria-label="Sökresultat"></section>`
  document.body.append(dialog)
  const fält = dialog.querySelector('input')
  const resultat = dialog.querySelector('section')
  const status = dialog.querySelector('p[role="status"]')
  const tolkningsrad = dialog.querySelector('.soktolkning')
  const svarsruta = dialog.querySelector('.soksvar')
  const [app, tid] = dialog.querySelectorAll('select')

  // Knappen som frågar den lokala språkmodellen. Ingen text lämnar servern
  // förrän någon trycker på den: en vanlig sökning rör aldrig modellen.
  const aiKnapp = document.createElement('button')
  aiKnapp.type = 'button'
  aiKnapp.className = 'sok-ai'
  aiKnapp.textContent = 'Fråga ting'
  aiKnapp.title = 'Låt den lokala språkmodellen tolka frågan och sammanfatta träffarna'
  if (!window.lokalBas) dialog.querySelector('.sokfilter').append(aiKnapp)

  if (window.lokalBas) app.parentElement.remove()
  else for (const [id, namn] of sökappar) app.add(new Option(namn, id))
  app.onchange = tid.onchange = () => {
    if (fält.value.trim()) dialog.querySelector('form').requestSubmit()
  }
  let väntetid
  let pågående
  function rensa() {
    clearTimeout(väntetid)
    pågående?.abort()
    resultat.replaceChildren()
    status.textContent = ''
    tolkningsrad.hidden = true
    tolkningsrad.textContent = ''
    svarsruta.hidden = true
    svarsruta.replaceChildren()
  }
  knapp.onclick = () => {
    rensa()
    fält.value = ''
    app.value = tid.value = ''
    dialog.showModal()
    fält.focus()
  }
  dialog.querySelector('div button').onclick = () => dialog.close()
  dialog.onclose = () => {
    if (dialog.open) return
    rensa()
    fält.value = ''
    knapp.focus()
  }
  dialog.onkeydown = event => {
    event.stopPropagation()
    // Escape i ett sökfält tas av webbläsaren, som tömmer fältet i stället för
    // att stänga rutan. Stäng den själva, så gör tangenten samma sak oavsett
    // var markören står.
    if (event.key === 'Escape') {
      event.preventDefault()
      dialog.close()
      return
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return
    const länk = resultat.contains(event.target)
    if (!länk && event.target !== fält) return
    const länkar = [...resultat.querySelectorAll('a')]
    if (!länkar.length) return
    const i = länkar.indexOf(event.target)
    let mål
    if (event.key === 'ArrowDown') mål = länkar[i + 1] ?? fält
    if (event.key === 'ArrowUp') mål = i === 0 ? fält : länkar[i - 1] ?? länkar.at(-1)
    if (länk && event.key === 'Home') mål = länkar[0]
    if (länk && event.key === 'End') mål = länkar.at(-1)
    if (!mål) return
    event.preventDefault()
    mål.focus()
  }
  fält.oninput = event => {
    rensa()
    if (!window.lokalBas && !event.isComposing && fält.value.trim().length >= 2) {
      väntetid = setTimeout(() => dialog.querySelector('form').requestSubmit(), 300)
    }
  }
  async function sök(medAi = false) {
    rensa()
    const fråga = fält.value.trim().normalize().toLowerCase()
    if (!fråga) {
      fält.focus()
      return
    }
    pågående = new AbortController()
    const { signal } = pågående
    status.textContent = medAi ? 'Söker och sammanfattar…' : 'Söker…'
    aiKnapp.disabled = true
    const fel = []
    let antal = 0
    let begränsat = false
    const parametrar = new URLSearchParams({ q: fråga, dagar: tid.value })
    if (medAi) parametrar.set('ai', '1')
    async function hämta(adress) {
      const svar = await fetch(adress, { signal })
      if (!svar.ok) throw Object.assign(new Error(), { status: svar.status })
      return svar.json()
    }
    let samlat
    let samlatSvar
    let nekat = false
    if (!window.lokalBas && !app.value) {
      try {
        samlatSvar = await hämta('/api/sok/alla?' + parametrar)
        samlat = samlatSvar.träffar
      } catch (avbrott) {
        if (signal.aborted) return
        // Är vi utloggade svarar varje app likadant. Fråga då inte elva gånger
        // till. Vid ett tillfälligt avbrott kan enskilda appar fortfarande
        // svara, och då är det värt att försöka.
        nekat = avbrott?.status === 401 || avbrott?.status === 403
      }
    }
    const urval = window.lokalBas
      ? källor(fråga).map(([namn, adress, välj]) => [namn, async () => välj(await hämta(adress))])
      : sökappar.filter(([id]) => !app.value || app.value === id).map(([id, namn]) => [namn, async () => {
        if (nekat) throw new Error()
        const grupp = samlat ? samlat.find(g => g.app === id) : await hämta('/api/sok/' + id + '?' + parametrar)
        if (!grupp || grupp.fel) throw new Error()
        return grupp.träffar.map(t => [t.titel, t.väg, t])
      }])
    const webbgrupp = samlat?.find(g => g.app === 'webb')
    if (webbgrupp?.träffar?.length) {
      urval.push(['Webben', async () => webbgrupp.träffar.map(t => [t.titel, t.väg, t])])
    }
    await Promise.all(urval.map(async ([namn, välj]) => {
      const grupp = document.createElement('div')
      resultat.append(grupp)
      try {
        const träffar = await välj()
        if (!träffar.length || signal.aborted) return
        const rubrik = document.createElement('h3')
        rubrik.textContent = namn
        grupp.append(rubrik)
        if (träffar.length > 10) begränsat = true
        for (const [titel, väg, post] of träffar.slice(0, 10)) {
          const länk = document.createElement('a')
          länk.href = väg
          länk.textContent = titel
          if (post?.webb) {
            // Webbträffar öppnas i en egen flik, utan referer till ting.
            länk.target = '_blank'
            länk.rel = 'noreferrer noopener'
          }
          if (post) {
            const utdrag = document.createElement('span')
            const träff = document.createElement('mark')
            träff.textContent = post.träff ?? ''
            utdrag.append(post.plats ? post.plats + ' · ' : '', post.före ?? '', träff, post.efter ?? '')
            länk.append(utdrag)
            if (Number.isInteger(post.bild)) länk.onclick = () => {
              const id = new URL(länk.href, location.href).searchParams.get('id')
              try { sessionStorage.setItem('ting-presentation-bild-' + id, post.bild) } catch {}
            }
            if (!post.webb && post.plats === 'Kommentar') länk.hash = 'kommentar=' + encodeURIComponent(post.träff)
            else if (!post.webb && post.plats === 'Text') länk.hash = 'text=' + encodeURIComponent(post.träff)
          }
          grupp.append(länk)
          antal++
        }
      } catch {
        fel.push(namn)
      }
    }))
    if (signal.aborted) return
    aiKnapp.disabled = false
    visaTolkning(samlatSvar?.tolkning)
    visaSvar(samlatSvar?.sammanfattning)
    if (samlatSvar?.webb?.fel) fel.push('webben')
    if (medAi && samlatSvar?.aiFel) fel.push('sammanfattningen')
    status.textContent = (antal ? `Visar ${antal} ${antal === 1 ? 'träff' : 'träffar'}.` : 'Inga träffar.') +
      (begränsat ? ' Högst tio per app. Prova ett mer specifikt sökord.' : '') +
      (fel.length ? ' Kunde inte söka i ' + fel.join(', ') + '.' : '')
  }

  // Så här lästes frågan. Visas bara när sökningen gjort något mer än att
  // leta efter orden rakt av, så att en vanlig sökning ser ut som förut.
  function visaTolkning(tolkning) {
    if (!tolkning) return
    const delar = []
    if (tolkning.personer?.length) delar.push('Person: ' + tolkning.personer.join(', '))
    if (tolkning.från && tolkning.till) delar.push('Tid: ' + tolkning.från + ' till ' + tolkning.till)
    if (tolkning.appar?.length) delar.push('App: ' + tolkning.appar.join(', '))
    if (tolkning.krav?.length) delar.push('Måste finnas: ' + tolkning.krav.join(', '))
    if (!delar.length && (tolkning.ord ?? []).length < 2) return
    delar.unshift('Sökord: ' + (tolkning.ord ?? []).join(', '))
    if (tolkning.avModell && tolkning.modell) delar.push('Tolkad av ' + tolkning.modell)
    tolkningsrad.textContent = delar.join(' · ')
    tolkningsrad.hidden = false
  }

  // Sammanfattningen med sina källor. Länkarna kommer ur träffarna, inte ur
  // modellens text.
  function visaSvar(sammanfattning) {
    if (!sammanfattning?.text) return
    const stycke = document.createElement('p')
    stycke.textContent = sammanfattning.text
    svarsruta.append(stycke)
    if (sammanfattning.källor?.length) {
      const lista = document.createElement('ol')
      for (const källa of sammanfattning.källor) {
        const rad = document.createElement('li')
        rad.value = källa.nr
        const länk = document.createElement('a')
        länk.href = källa.väg
        länk.textContent = källa.titel
        rad.append(länk, document.createTextNode(' · ' + källa.app))
        lista.append(rad)
      }
      svarsruta.append(lista)
    }
    svarsruta.hidden = false
  }

  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault()
    sök(false)
  }
  aiKnapp.onclick = () => sök(true)
}

// Apparna monterar panelen när filen har lästs in.
function visaKommentar(text) {
  const visa = () => {
    const knapp = document.querySelector('#kommentar-knapp')
    const sök = document.querySelector('.kommentarfilter input')
    if (!knapp || !sök || !knapp.getClientRects().length) return false
    if (sök.closest('aside').hidden) knapp.click()
    sök.value = text.slice(0, 100)
    sök.dispatchEvent(new Event('input'))
    sök.focus()
    return true
  }
  if (visa()) return
  const bevakare = new MutationObserver(() => {
    if (visa()) bevakare.disconnect()
  })
  bevakare.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] })
  setTimeout(() => bevakare.disconnect(), 10000)
}
