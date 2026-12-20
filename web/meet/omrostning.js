// Omröstningar i mötet: lista, röstning och formulär för en ny omröstning.
// Servern äger rösterna; modulen ritar bara det den får och skickar val.

function el(tagg, klass = '', text = '') {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text) nod.textContent = text
  return nod
}

function andel(antal, totalt) {
  return totalt ? Math.round((antal / totalt) * 100) : 0
}

export function rösttext(antal) {
  return antal === 1 ? '1 röst' : `${antal} röster`
}

export function skapaOmröstningar({ lista, form, skicka, visaFel, konto, ärVärd, påÄndring }) {
  let poster = []
  let upptagen = false

  const fråga = form.querySelector('[name=fraga]')
  const alternativrot = form.querySelector('.omrostning-alternativ')
  const fler = form.querySelector('[data-fler]')
  const flerval = form.querySelector('[name=flerval]')

  function alternativfält() {
    return [...alternativrot.querySelectorAll('input')]
  }

  function läggTillAlternativ(värde = '') {
    const nummer = alternativfält().length + 1
    const fält = el('input')
    fält.type = 'text'
    fält.maxLength = 100
    fält.autocomplete = 'off'
    fält.placeholder = `Alternativ ${nummer}`
    fält.setAttribute('aria-label', `Alternativ ${nummer}`)
    fält.value = värde
    alternativrot.append(fält)
    fler.disabled = nummer >= 8
    return fält
  }

  function återställFormulär() {
    fråga.value = ''
    flerval.checked = false
    alternativrot.replaceChildren()
    läggTillAlternativ()
    läggTillAlternativ()
  }

  fler.addEventListener('click', () => läggTillAlternativ().focus())

  form.addEventListener('submit', async (händelse) => {
    händelse.preventDefault()
    if (upptagen) return
    const alternativ = alternativfält().map((fält) => fält.value.trim()).filter(Boolean)
    if (!fråga.value.trim()) {
      visaFel('Skriv en fråga.')
      fråga.focus()
      return
    }
    if (alternativ.length < 2) {
      visaFel('Ange minst två alternativ.')
      alternativfält().find((fält) => !fält.value.trim())?.focus()
      return
    }
    upptagen = true
    const knapp = form.querySelector('[type=submit]')
    knapp.disabled = true
    try {
      const fel = await skicka('omrostning', {
        fraga: fråga.value.trim(),
        alternativ,
        flerval: flerval.checked,
      })
      if (fel) visaFel(fel)
      else {
        visaFel('')
        återställFormulär()
        form.hidden = true
        form.dispatchEvent(new CustomEvent('skapad'))
      }
    } finally {
      upptagen = false
      knapp.disabled = false
    }
  })

  async function rösta(post, val) {
    const fel = await skicka('rosta', { omrostning: post.id, val })
    visaFel(fel ?? '')
    // Vid fel ritas de sparade rösterna tillbaka.
    if (fel) rita()
  }

  function ritaPost(post) {
    const kort = el('article', 'omrostning')
    kort.dataset.id = post.id
    kort.classList.toggle('avslutad', Boolean(post.avslutad))
    kort.append(el('h3', 'omrostning-fraga', post.fraga))
    kort.append(el('p', 'omrostning-meta', [
      post.avslutad ? 'Avslutad' : 'Pågår',
      `${post.rostande} röstande`,
      post.flerval ? 'flera val' : '',
      post.skapadAv?.namn ? `av ${post.skapadAv.namn}` : '',
    ].filter(Boolean).join(' · ')))

    const flest = Math.max(0, ...post.alternativ.map((alt) => alt.antal))
    const grupp = el('div', 'omrostning-val')
    grupp.setAttribute('role', post.flerval ? 'group' : 'radiogroup')
    grupp.setAttribute('aria-label', post.fraga)
    for (const alt of post.alternativ) {
      const min = post.minRost.includes(alt.id)
      const rad = el(post.avslutad ? 'div' : 'label', 'omrostning-rad')
      rad.dataset.alternativ = alt.id
      rad.classList.toggle('min', min)
      if (!post.avslutad) {
        const ruta = el('input')
        ruta.type = post.flerval ? 'checkbox' : 'radio'
        ruta.name = `omrostning-${post.id}`
        ruta.value = alt.id
        ruta.checked = min
        ruta.addEventListener('change', () => {
          const val = [...grupp.querySelectorAll('input:checked')].map((nod) => nod.value)
          rösta(post, val)
        })
        rad.append(ruta)
      }
      const text = el('span', 'omrostning-text', alt.text)
      const märken = [
        min ? 'din röst' : '',
        post.avslutad && flest > 0 && alt.antal === flest ? 'flest röster' : '',
      ].filter(Boolean).join(', ')
      const siffra = el('span', 'omrostning-antal',
        `${rösttext(alt.antal)} · ${andel(alt.antal, post.rostande)} %${märken ? ` · ${märken}` : ''}`)
      const stapel = el('span', 'omrostning-stapel')
      stapel.setAttribute('aria-hidden', 'true')
      const fyllnad = el('span', 'omrostning-fyllnad')
      fyllnad.style.width = `${andel(alt.antal, post.rostande)}%`
      stapel.append(fyllnad)
      rad.append(text, siffra, stapel)
      grupp.append(rad)
    }
    kort.append(grupp)

    if (!post.avslutad) {
      const knappar = el('div', 'omrostning-knappar')
      if (post.minRost.length) {
        const ångra = el('button', 'knapp-liten', 'Ta tillbaka min röst')
        ångra.type = 'button'
        ångra.dataset.atgard = 'tillbaka'
        ångra.addEventListener('click', () => rösta(post, []))
        knappar.append(ångra)
      }
      if (ärVärd() || (konto() && post.skapadAv?.id === konto())) {
        const avsluta = el('button', 'knapp-liten', 'Avsluta och visa resultatet i chatten')
        avsluta.type = 'button'
        avsluta.dataset.atgard = 'avsluta'
        avsluta.addEventListener('click', async () => {
          avsluta.disabled = true
          const fel = await skicka('avsluta-omrostning', { omrostning: post.id })
          visaFel(fel ?? '')
          if (fel) avsluta.disabled = false
        })
        knappar.append(avsluta)
      }
      if (knappar.childElementCount) kort.append(knappar)
    }
    return kort
  }

  function rita() {
    // Behåll tangentbordsfokus på samma val när listan ritas om.
    const aktiv = document.activeElement
    const fokus = lista.contains(aktiv)
      ? {
          id: aktiv.closest('.omrostning')?.dataset.id,
          värde: aktiv.value,
          åtgärd: aktiv.dataset?.atgard,
        }
      : null
    lista.replaceChildren()
    if (!poster.length) {
      lista.append(el('p', 'chatt-info', 'Ingen omröstning ännu. Starta en för att fråga gruppen.'))
    }
    // Pågående först, senaste överst.
    const ordnade = [...poster].reverse().sort((a, b) => Number(Boolean(a.avslutad)) - Number(Boolean(b.avslutad)))
    for (const post of ordnade) lista.append(ritaPost(post))
    if (fokus?.id) {
      const kort = lista.querySelector(`.omrostning[data-id="${CSS.escape(fokus.id)}"]`)
      const mål = fokus.åtgärd
        ? kort?.querySelector(`[data-atgard="${fokus.åtgärd}"]`)
        : [...(kort?.querySelectorAll('input') ?? [])].find((nod) => nod.value === fokus.värde)
      ;(mål ?? kort?.querySelector('input, button'))?.focus()
    }
    påÄndring?.()
  }

  return {
    ersätt(nya) {
      poster = Array.isArray(nya) ? [...nya] : []
      rita()
    },
    // Returnerar true om omröstningen är ny för den här deltagaren.
    uppdatera(post) {
      const index = poster.findIndex((kandidat) => kandidat.id === post.id)
      if (index >= 0) poster[index] = post
      else poster.push(post)
      rita()
      return index < 0
    },
    töm() {
      poster = []
      återställFormulär()
      form.hidden = true
      rita()
    },
    obesvarade: () => poster.filter((post) => !post.avslutad && !post.minRost.length).length,
    pågående: () => poster.filter((post) => !post.avslutad).length,
    återställFormulär,
  }
}
