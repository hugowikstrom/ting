// Delad kommentarspanel för skrivaren, kalkylarket och presentationerna.
// Appen äger modellen; modulen äger bara panelen och anropar tillbaka.

function tid(iso) {
  try {
    return new Intl.DateTimeFormat('sv-SE', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return ''
  }
}

function malText(mal) {
  if (!mal) return ''
  if (mal.citat) return `”${mal.citat}”`
  if (mal.omrade) return `${mal.blad ? `${mal.blad}!` : ''}${mal.omrade}`
  if (mal.elementId) return 'Markerat element'
  if (mal.blockIndex !== undefined) return `Block ${Number(mal.blockIndex) + 1}`
  return ''
}

export function initieraKommentarer({ hämta, läggTill, lös, taBort, knappText = 'Kommentar' }) {
  const knapp = document.createElement('button')
  knapp.type = 'button'
  knapp.className = 'verktyg kommentar-knapp'
  knapp.id = 'kommentar-knapp'
  knapp.setAttribute('aria-label', 'Kommentarer (Ctrl+Alt+M)')
  knapp.title = 'Kommentarer (Ctrl+Alt+M)'
  knapp.textContent = knappText
  // Skrivaren och presentationerna har #verktygsrad; kalkylarket använder
  // bara klassen, så knappen måste hitta dit också.
  const verktygsrad =
    document.querySelector('#verktygsrad') ?? document.querySelector('.verktygsrad')
  if (verktygsrad) verktygsrad.append(knapp)

  const panel = document.createElement('aside')
  panel.className = 'kommentarspanel'
  panel.hidden = true
  panel.setAttribute('aria-label', 'Kommentarer')
  panel.innerHTML = `
    <header class="kommentarspanel-topp">
      <h2>Kommentarer</h2>
      <button type="button" class="kommentarspanel-stang" aria-label="Stäng kommentarer">×</button>
    </header>
    <div class="kommentarfilter">
      <input type="search" aria-label="Sök kommentarer" placeholder="Sök kommentarer">
      <select aria-label="Kommentarstatus">
        <option value="">Alla</option>
        <option value="oppna">Öppna</option>
        <option value="losta">Lösta</option>
      </select>
    </div>
    <div class="kommentarspanel-lista"></div>
    <form class="kommentarspanel-form">
      <textarea rows="3" placeholder="Skriv en kommentar…" aria-label="Ny kommentar"></textarea>
      <span role="alert"></span>
      <button type="submit">Kommentera</button>
    </form>
  `
  document.body.append(panel)

  const lista = panel.querySelector('.kommentarspanel-lista')
  const form = panel.querySelector('form')
  const falt = panel.querySelector('textarea')
  const stang = panel.querySelector('.kommentarspanel-stang')

  const sök = panel.querySelector('input')
  const filter = panel.querySelector('select')
  sök.addEventListener('input', rita)
  filter.addEventListener('change', rita)

  function rita() {
    if (panel.hidden) return
    const alla = hämta() ?? []
    const fråga = sök.value.trim().toLowerCase()
    const kommentarer = alla.filter(post => {
      if (filter.value && Boolean(post.lost) !== (filter.value === 'losta')) return false
      return !fråga || [post.text, post.forfattare, malText(post.mal)]
        .some(värde => värde?.toLowerCase().includes(fråga))
    })
    lista.replaceChildren()
    if (!kommentarer.length) {
      const tom = document.createElement('p')
      tom.className = 'kommentarspanel-tom'
      tom.textContent = alla.length ? 'Inga träffar.' : 'Inga kommentarer än.'
      lista.append(tom)
      return
    }
    for (const post of kommentarer) {
      const rad = document.createElement('article')
      rad.className = post.lost ? 'kommentar lost' : 'kommentar'
      const header = document.createElement('header')
      const namn = document.createElement('strong')
      namn.textContent = post.forfattare ?? 'ting'
      const när = document.createElement('span')
      när.textContent = tid(post.skapad)
      header.append(namn, när)
      const text = document.createElement('p')
      text.textContent = post.text
      const plats = document.createElement('small')
      plats.textContent = malText(post.mal)
      const åtgärder = document.createElement('div')
      åtgärder.className = 'kommentar-åtgärder'
      const lösKnapp = document.createElement('button')
      lösKnapp.type = 'button'
      lösKnapp.textContent = post.lost ? 'Öppna igen' : 'Markera löst'
      lösKnapp.addEventListener('click', () => {
        lös?.(post.id, !post.lost)
        rita()
      })
      const bort = document.createElement('button')
      bort.type = 'button'
      bort.textContent = 'Ta bort'
      bort.addEventListener('click', () => {
        taBort?.(post.id)
        rita()
      })
      åtgärder.append(lösKnapp, bort)
      rad.append(header, text, plats, åtgärder)
      lista.append(rad)
    }
  }

  function öppna() {
    panel.hidden = false
    rita()
    falt.focus()
  }

  function växla() {
    if (panel.hidden) öppna()
    else panel.hidden = true
  }

  knapp.addEventListener('click', växla)
  stang.addEventListener('click', () => {
    panel.hidden = true
  })
  const fel = form.querySelector('[role=alert]')
  function varna(händelse) {
    if (!falt.value.trim()) return
    händelse.preventDefault()
    händelse.returnValue = true
  }
  falt.addEventListener('input', () => {
    fel.textContent = ''
    if (falt.value.trim()) window.addEventListener('beforeunload', varna)
    else window.removeEventListener('beforeunload', varna)
  })
  form.addEventListener('submit', (händelse) => {
    händelse.preventDefault()
    const text = falt.value.trim()
    if (!text) return
    const antal = hämta()?.length ?? 0
    if (text.length > 2000) {
      fel.textContent = 'Korta kommentaren till högst 2 000 tecken. Emoji kan ta två platser.'
      return
    }
    if (antal >= 200) {
      fel.textContent = 'Filen har redan 200 kommentarer. Ta bort en innan du fortsätter.'
      return
    }
    läggTill(text)
    if (!(hämta()?.length > antal)) {
      fel.textContent = 'Öppna en fil innan du kommenterar.'
      return
    }
    sök.value = filter.value = ''
    window.removeEventListener('beforeunload', varna)
    fel.textContent = ''
    falt.value = ''
    rita()
    lista.scrollTop = lista.scrollHeight
  })
  document.addEventListener('keydown', (händelse) => {
    if (!panel.hidden && händelse.key === 'Escape' && panel.contains(händelse.target)) {
      panel.hidden = true
      knapp.focus()
      return
    }
    if ((händelse.ctrlKey || händelse.metaKey) &&
        händelse.altKey && händelse.key.toLowerCase() === 'm') {
      händelse.preventDefault()
      växla()
    }
  })

  return { rita, öppna, växla }
}
