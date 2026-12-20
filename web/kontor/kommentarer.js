// Delad kommentarspanel för skrivaren, kalkylarket, presentationerna, Rita
// och Projekt. Appen äger modellen; modulen äger bara panelen och anropar
// tillbaka. Panelen kan visa trådar (ett svar pekar på trådens rot) i de
// appar som skickar vidare svarPa till sin modell — de övriga får samma
// platta lista som förut.

const MAX_TECKEN = 2000
const MAX_KOMMENTARER = 200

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

// Ett omnämnande är @ följt av ett eller två namnord. Samma mönster används
// när texten märks upp och när panelen räknar vilka som gäller mig.
const OMNÄMNANDE = /@([\p{L}][\p{L}\p{M}'-]*(?: [\p{L}][\p{L}\p{M}'-]*)?)/gu

export function omnämnda(text) {
  return [...String(text ?? '').matchAll(OMNÄMNANDE)].map((träff) => träff[1])
}

// Namnet matchar om hela namnet nämns, eller bara förnamnet.
export function nämner(text, namn) {
  if (!namn) return false
  const hela = namn.trim().toLowerCase()
  const förnamn = hela.split(/\s+/)[0]
  return omnämnda(text).some((ett) => {
    const kandidat = ett.toLowerCase()
    return kandidat === hela || kandidat === förnamn
  })
}

// Texten sätts alltid som text, aldrig som HTML. Omnämnanden blir egna
// element med både form och text, så de syns även i Svartvit.
function skrivText(mål, text, jag) {
  mål.replaceChildren()
  let sist = 0
  for (const träff of String(text ?? '').matchAll(OMNÄMNANDE)) {
    if (träff.index > sist) mål.append(text.slice(sist, träff.index))
    const chip = document.createElement('b')
    chip.className = 'kommentar-omnamnande'
    chip.textContent = träff[0]
    if (jag && nämner(träff[0], jag)) chip.classList.add('mig')
    mål.append(chip)
    sist = träff.index + träff[0].length
  }
  if (sist < text.length) mål.append(text.slice(sist))
}

export function initieraKommentarer({
  hämta,
  läggTill,
  lös,
  taBort,
  knappText = 'Kommentar',
  svar = false,
}) {
  const knapp = document.createElement('button')
  knapp.type = 'button'
  knapp.className = 'verktyg kommentar-knapp'
  knapp.id = 'kommentar-knapp'
  knapp.setAttribute('aria-label', 'Kommentarer (Ctrl+Alt+M)')
  knapp.title = 'Kommentarer (Ctrl+Alt+M)'
  knapp.textContent = knappText
  const märke = document.createElement('span')
  märke.className = 'kommentar-marke'
  märke.hidden = true
  märke.setAttribute('aria-hidden', 'true')
  knapp.append(märke)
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
        <option value="mina">Mina inlägg</option>
        <option value="mig">Nämner mig</option>
      </select>
    </div>
    <div class="kommentarspanel-lista"></div>
    <ul class="kommentar-personer" aria-label="Personer" hidden></ul>
    <form class="kommentarspanel-form">
      <textarea rows="3" placeholder="Skriv en kommentar, @ nämner någon…" aria-label="Ny kommentar"></textarea>
      <span role="alert"></span>
      <button type="submit">Kommentera</button>
    </form>
  `
  document.body.append(panel)

  const lista = panel.querySelector('.kommentarspanel-lista')
  const form = panel.querySelector('.kommentarspanel-form')
  const falt = form.querySelector('textarea')
  const personlista = panel.querySelector('.kommentar-personer')
  const stang = panel.querySelector('.kommentarspanel-stang')

  const sök = panel.querySelector('.kommentarfilter input')
  const filter = panel.querySelector('.kommentarfilter select')
  sök.addEventListener('input', rita)
  filter.addEventListener('change', rita)

  // Den inloggades namn används dels som författare på kommentarer som ännu
  // inte sparats (servern stämplar sedan samma namn), dels för filtret och
  // märket "nämner mig".
  let jag = null
  fetch('/api/autentisering/jag', { headers: { accept: 'application/json' } })
    .then((svarJag) => (svarJag.ok ? svarJag.json() : null))
    .then((data) => {
      jag = data?.anvandare?.namn ?? null
      uppdateraMärke()
      rita()
    })
    .catch(() => {})

  let öppetSvar = null
  const svarsutkast = new Map()

  function uppdateraMärke() {
    const antal = (hämta() ?? []).filter(
      (post) => !post.lost && jag && nämner(post.text, jag) && post.forfattare !== jag,
    ).length
    märke.hidden = antal === 0
    märke.textContent = antal > 99 ? '99+' : String(antal)
    knapp.setAttribute(
      'aria-label',
      antal ? `Kommentarer (Ctrl+Alt+M), ${antal} nämner dig` : 'Kommentarer (Ctrl+Alt+M)',
    )
  }

  function passarFilter(post, fråga) {
    if (filter.value === 'mina' && (!jag || post.forfattare !== jag)) return false
    if (filter.value === 'mig' && !(jag && nämner(post.text, jag))) return false
    if (['oppna', 'losta'].includes(filter.value) && Boolean(post.lost) !== (filter.value === 'losta')) {
      return false
    }
    return !fråga || [post.text, post.forfattare, malText(post.mal)]
      .some((värde) => värde?.toLowerCase().includes(fråga))
  }

  function ritaPost(post, ärSvar) {
    const rad = document.createElement('article')
    rad.className = `${ärSvar ? 'kommentar kommentar-svar' : 'kommentar'}${post.lost ? ' lost' : ''}`
    rad.dataset.id = post.id
    const header = document.createElement('header')
    const namn = document.createElement('strong')
    namn.textContent = post.forfattare ?? jag ?? 'ting'
    const när = document.createElement('span')
    när.textContent = tid(post.skapad)
    header.append(namn, när)
    const text = document.createElement('p')
    skrivText(text, post.text, jag)
    rad.append(header, text)
    if (!ärSvar) {
      const plats = document.createElement('small')
      plats.textContent = malText(post.mal)
      rad.append(plats)
    }
    return rad
  }

  function rita() {
    // Märket på knappen ska stämma även när panelen är stängd.
    uppdateraMärke()
    const alla = hämta() ?? []
    // En borttagen tråd kan inte längre öppnas. Gör svaret åtkomligt
    // även om tråden togs bort från en annan flik med panelen stängd.
    for (const [id, text] of svarsutkast) {
      if (alla.some(post => post.id === id)) continue
      falt.value = falt.value ? falt.value + '\n' + text : text
      fel.textContent = 'Tråden togs bort. Ditt oskickade svar finns i kommentarsfältet.'
      svarsutkast.delete(id)
      if (öppetSvar === id) öppetSvar = null
      bevakaUtkast()
    }
    if (panel.hidden) return
    const fråga = sök.value.trim().toLowerCase()
    const svarFör = new Map()
    for (const post of alla) {
      if (!post.svarPa) continue
      if (!svarFör.has(post.svarPa)) svarFör.set(post.svarPa, [])
      svarFör.get(post.svarPa).push(post)
    }
    // En tråd visas om roten eller något av svaren passar filtret.
    const rötter = alla.filter((post) => !post.svarPa).filter((post) =>
      passarFilter(post, fråga) || (svarFör.get(post.id) ?? []).some((ett) => passarFilter(ett, fråga)),
    )
    // Svar vars rot har försvunnit visas ändå, så ingen text göms undan.
    const idn = new Set(alla.filter((post) => !post.svarPa).map((post) => post.id))
    const föräldralösa = alla.filter((post) => post.svarPa && !idn.has(post.svarPa))
      .filter((post) => passarFilter(post, fråga))

    // Behåll svar och markör även när en annan användares ändring ritar om listan.
    const aktivt = lista.querySelector('.kommentar-svarsform textarea:focus')
    const markering = aktivt && [aktivt.selectionStart, aktivt.selectionEnd]
    lista.replaceChildren()
    if (!rötter.length && !föräldralösa.length) {
      const tom = document.createElement('p')
      tom.className = 'kommentarspanel-tom'
      tom.textContent = alla.length ? 'Inga träffar.' : 'Inga kommentarer än.'
      lista.append(tom)
      uppdateraMärke()
      return
    }

    for (const post of [...rötter, ...föräldralösa]) {
      const rad = ritaPost(post, false)
      for (const ett of svarFör.get(post.id) ?? []) rad.append(ritaPost(ett, true))

      const åtgärder = document.createElement('div')
      åtgärder.className = 'kommentar-åtgärder'
      if (svar && !post.lost) {
        const svarKnapp = document.createElement('button')
        svarKnapp.type = 'button'
        svarKnapp.textContent = 'Svara'
        svarKnapp.addEventListener('click', () => {
          öppetSvar = öppetSvar === post.id ? null : post.id
          rita()
          if (öppetSvar) {
            lista.querySelector(`.kommentar[data-id="${CSS.escape(post.id)}"] textarea`)?.focus()
          }
        })
        åtgärder.append(svarKnapp)
      }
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
      rad.append(åtgärder)

      if (svar && !post.lost && öppetSvar === post.id) {
        const svarsform = document.createElement('form')
        svarsform.className = 'kommentar-svarsform'
        const fält = document.createElement('textarea')
        fält.rows = 2
        fält.setAttribute('aria-label', 'Svar på kommentaren')
        fält.placeholder = 'Svara…'
        fält.value = svarsutkast.get(post.id) ?? ''
        fält.addEventListener('input', () => {
          if (fält.value.trim()) svarsutkast.set(post.id, fält.value)
          else svarsutkast.delete(post.id)
          bevakaUtkast()
        })
        const skicka = document.createElement('button')
        skicka.type = 'submit'
        skicka.textContent = 'Svara'
        svarsform.append(fält, skicka)
        svarsform.addEventListener('submit', (händelse) => {
          händelse.preventDefault()
          const text = fält.value.trim()
          if (!text) return
          if (!skickaIn(text, { svarPa: post.id })) return
          svarsutkast.delete(post.id)
          bevakaUtkast()
          öppetSvar = null
          rita()
        })
        rad.append(svarsform)
      }
      lista.append(rad)
    }
    if (markering) {
      const nytt = lista.querySelector('.kommentar-svarsform textarea')
      nytt?.focus({ preventScroll: true })
      nytt?.setSelectionRange(...markering)
    }
  }

  function öppna() {
    panel.hidden = false
    rita()
    falt.focus()
  }

  function växla() {
    if (panel.hidden) öppna()
    else stäng()
  }

  function stäng() {
    panel.hidden = true
    personlista.hidden = true
    öppetSvar = null
  }

  knapp.addEventListener('click', växla)
  stang.addEventListener('click', stäng)
  const fel = form.querySelector('[role=alert]')

  function skickaIn(text, extra = {}) {
    const antal = hämta()?.length ?? 0
    if (text.length > MAX_TECKEN) {
      fel.textContent = `Korta kommentaren till högst ${MAX_TECKEN} tecken. Emoji kan ta två platser.`
      return false
    }
    if (antal >= MAX_KOMMENTARER) {
      fel.textContent = `Filen har redan ${MAX_KOMMENTARER} kommentarer. Ta bort en innan du fortsätter.`
      return false
    }
    läggTill(text, { ...extra, ...(jag ? { forfattare: jag } : {}) })
    if (!(hämta()?.length > antal)) {
      fel.textContent = 'Öppna en fil innan du kommenterar.'
      return false
    }
    fel.textContent = ''
    return true
  }

  function bevakaUtkast() {
    if (falt.value.trim() || svarsutkast.size) window.addEventListener('beforeunload', varna)
    else window.removeEventListener('beforeunload', varna)
  }

  function varna(händelse) {
    händelse.preventDefault()
    händelse.returnValue = true
  }

  // --- Omnämnanden ----------------------------------------------------
  let personserie = 0
  let personTimer = null

  function ordFöreMarkören() {
    const före = falt.value.slice(0, falt.selectionStart ?? falt.value.length)
    return /@([\p{L}\p{M}'-]*)$/u.exec(före)
  }

  function stängPersoner() {
    personlista.hidden = true
    personlista.replaceChildren()
  }

  function väljPerson(namn) {
    const träff = ordFöreMarkören()
    if (!träff) return
    const start = (falt.selectionStart ?? falt.value.length) - träff[0].length
    const slut = falt.selectionStart ?? falt.value.length
    const nyText = `${falt.value.slice(0, start)}@${namn} ${falt.value.slice(slut)}`
    falt.value = nyText
    const position = start + namn.length + 2
    falt.setSelectionRange(position, position)
    stängPersoner()
    falt.focus()
  }

  async function sökPersoner() {
    const träff = ordFöreMarkören()
    if (!träff || träff[1].length < 1) {
      stängPersoner()
      return
    }
    const min = ++personserie
    let personer = []
    try {
      const svarP = await fetch(`/api/personer?q=${encodeURIComponent(träff[1])}`, {
        headers: { accept: 'application/json' },
      })
      if (min !== personserie) return
      personer = svarP.ok ? ((await svarP.json()).personer ?? []).slice(0, 6) : []
    } catch {
      if (min === personserie) stängPersoner()
      return
    }
    if (min !== personserie) return
    personlista.replaceChildren()
    if (!personer.length) {
      stängPersoner()
      return
    }
    for (const person of personer) {
      const rad = document.createElement('li')
      const val = document.createElement('button')
      val.type = 'button'
      val.textContent = person.namn
      val.addEventListener('click', () => väljPerson(person.namn))
      rad.append(val)
      personlista.append(rad)
    }
    personlista.hidden = false
  }

  falt.addEventListener('input', () => {
    fel.textContent = ''
    bevakaUtkast()
    clearTimeout(personTimer)
    personTimer = setTimeout(sökPersoner, 160)
  })
  falt.addEventListener('keydown', (händelse) => {
    if (personlista.hidden) return
    if (händelse.key === 'Escape') {
      händelse.stopPropagation()
      stängPersoner()
    } else if (händelse.key === 'ArrowDown') {
      händelse.preventDefault()
      personlista.querySelector('button')?.focus()
    }
  })

  form.addEventListener('submit', (händelse) => {
    händelse.preventDefault()
    const text = falt.value.trim()
    if (!text) return
    if (!skickaIn(text)) return
    sök.value = ''
    filter.value = ''
    falt.value = ''
    bevakaUtkast()
    stängPersoner()
    rita()
    lista.scrollTop = lista.scrollHeight
  })

  document.addEventListener('keydown', (händelse) => {
    if (!panel.hidden && händelse.key === 'Escape' && panel.contains(händelse.target)) {
      if (!personlista.hidden) return
      stäng()
      knapp.focus()
      return
    }
    if ((händelse.ctrlKey || händelse.metaKey) &&
        händelse.altKey && händelse.key.toLowerCase() === 'm') {
      händelse.preventDefault()
      växla()
    }
  })

  return { rita, öppna, växla, uppdateraMärke }
}
