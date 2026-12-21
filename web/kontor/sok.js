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
    <section aria-label="Sökresultat"></section>`
  document.body.append(dialog)
  const fält = dialog.querySelector('input')
  const resultat = dialog.querySelector('section')
  const status = dialog.querySelector('p')
  const [app, tid] = dialog.querySelectorAll('select')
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
  }
  knapp.onclick = () => {
    rensa()
    fält.value = ''
    app.value = tid.value = ''
    dialog.showModal()
    fält.focus()
  }
  dialog.querySelector('button').onclick = () => dialog.close()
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
  dialog.querySelector('form').onsubmit = async event => {
    event.preventDefault()
    rensa()
    const fråga = fält.value.trim().normalize().toLowerCase()
    if (!fråga) {
      fält.focus()
      return
    }
    pågående = new AbortController()
    const { signal } = pågående
    status.textContent = 'Söker…'
    const fel = []
    let antal = 0
    let begränsat = false
    const parametrar = new URLSearchParams({ q: fråga, dagar: tid.value })
    async function hämta(adress) {
      const svar = await fetch(adress, { signal })
      if (!svar.ok) throw Object.assign(new Error(), { status: svar.status })
      return svar.json()
    }
    let samlat
    let nekat = false
    if (!window.lokalBas && !app.value) {
      try {
        samlat = (await hämta('/api/sok/alla?' + parametrar)).träffar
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
          if (post) {
            const utdrag = document.createElement('span')
            const träff = document.createElement('mark')
            träff.textContent = post.träff
            utdrag.append(post.plats ? post.plats + ' · ' : '', post.före, träff, post.efter)
            länk.append(utdrag)
            if (Number.isInteger(post.bild)) länk.onclick = () => {
              const id = new URL(länk.href).searchParams.get('id')
              try { sessionStorage.setItem('ting-presentation-bild-' + id, post.bild) } catch {}
            }
            if (post.plats === 'Kommentar') länk.hash = 'kommentar=' + encodeURIComponent(post.träff)
            else if (post.plats === 'Text') länk.hash = 'text=' + encodeURIComponent(post.träff)
          }
          grupp.append(länk)
          antal++
        }
      } catch {
        fel.push(namn)
      }
    }))
    if (signal.aborted) return
    status.textContent = (antal ? `Visar ${antal} ${antal === 1 ? 'träff' : 'träffar'}.` : 'Inga träffar.') +
      (begränsat ? ' Högst tio per app. Prova ett mer specifikt sökord.' : '') +
      (fel.length ? ' Kunde inte söka i ' + fel.join(', ') + '.' : '')
  }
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
