import { filappar, filväg, startaFilval } from './filval.js'

// Sök först vid bekräftelse. Varje källa använder samma API och urval som sin app.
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
  if (!window.lokalBas) appar.push(
    ['Mail', `/api/mail/tradar?mapp=alla&q=${q}`, data => data.tradar
      .map(t => [t.amne || 'Utan ämne', '/mail?trad=' + encodeURIComponent(t.trad)])],
    ['Meet', '/api/moten', data => data.moten.filter(r => innehåller(r.namn))
      .map(r => [r.namn, '/meet?rum=' + encodeURIComponent(r.id)])],
  )
  return appar
}

export function monteraSökning(rad, konto) {
  startaFilval(konto)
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
      <input type="search" aria-label="Sök i ting" placeholder="Namn eller sökord" maxlength="100" autofocus required>
      <button>Sök</button>
    </form>
    <p role="status"></p>
    <section aria-label="Sökresultat"></section>`
  document.body.append(dialog)
  const fält = dialog.querySelector('input')
  const resultat = dialog.querySelector('section')
  const status = dialog.querySelector('p')
  let pågående
  function rensa() {
    pågående?.abort()
    resultat.replaceChildren()
    status.textContent = ''
  }
  knapp.onclick = () => {
    rensa()
    fält.value = ''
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
  dialog.onkeydown = event => event.stopPropagation()
  fält.oninput = rensa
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
    await Promise.all(källor(fråga).map(async ([namn, adress, välj]) => {
      const grupp = document.createElement('div')
      resultat.append(grupp)
      try {
        const svar = await fetch(adress, { signal })
        if (!svar.ok) throw new Error()
        const träffar = välj(await svar.json())
        if (!träffar.length || signal.aborted) return
        const rubrik = document.createElement('h3')
        rubrik.textContent = namn
        grupp.append(rubrik)
        if (träffar.length > 10) begränsat = true
        for (const [titel, väg] of träffar.slice(0, 10)) {
          const länk = document.createElement('a')
          länk.href = väg
          länk.textContent = titel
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
