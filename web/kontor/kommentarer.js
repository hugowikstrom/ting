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
    <div class="kommentarspanel-lista"></div>
    <form class="kommentarspanel-form">
      <textarea rows="3" placeholder="Skriv en kommentar…" aria-label="Ny kommentar"></textarea>
      <button type="submit">Kommentera</button>
    </form>
  `
  document.body.append(panel)

  const lista = panel.querySelector('.kommentarspanel-lista')
  const form = panel.querySelector('form')
  const falt = panel.querySelector('textarea')
  const stang = panel.querySelector('.kommentarspanel-stang')

  function rita() {
    const kommentarer = hämta() ?? []
    lista.replaceChildren()
    if (!kommentarer.length) {
      const tom = document.createElement('p')
      tom.className = 'kommentarspanel-tom'
      tom.textContent = 'Inga kommentarer än.'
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
  form.addEventListener('submit', (händelse) => {
    händelse.preventDefault()
    const text = falt.value.trim()
    if (!text) return
    läggTill(text)
    falt.value = ''
    rita()
  })
  document.addEventListener('keydown', (händelse) => {
    if ((händelse.ctrlKey || händelse.metaKey) &&
        händelse.altKey && händelse.key.toLowerCase() === 'm') {
      händelse.preventDefault()
      växla()
    }
  })

  return { rita, öppna, växla }
}
