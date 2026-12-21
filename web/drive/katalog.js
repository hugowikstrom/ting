// Renderar Drive-katalogen som lista eller rutnät. All text sätts med
// textContent; användarens filnamn blir aldrig markup.

const IKONER = {
  mapp: '📁',
  dokument: '📄',
  ark: '📊',
  presentation: '📽️',
  pdf: '📕',
  bild: '🖼️',
  video: '🎬',
  ljud: '🎵',
  text: '📝',
  zip: '🗜️',
  office: '📄',
  bin: '📦',
}

function ikonFör(post) {
  if (post.slag !== 'binar') return IKONER[post.slag] ?? IKONER.bin
  const mime = post.mime ?? ''
  if (mime === 'application/pdf') return IKONER.pdf
  if (mime.startsWith('image/')) return IKONER.bild
  if (mime.startsWith('video/')) return IKONER.video
  if (mime.startsWith('audio/')) return IKONER.ljud
  if (mime.startsWith('text/')) return IKONER.text
  if (mime === 'application/zip') return IKONER.zip
  if (mime.includes('wordprocessingml') || mime.includes('spreadsheetml') || mime.includes('presentationml')) {
    return IKONER.office
  }
  return IKONER.bin
}

function typEtikett(post) {
  if (post.slag === 'mapp') return 'Mapp'
  if (post.slag === 'dokument') return 'Dokument'
  if (post.slag === 'ark') return 'Kalkylark'
  if (post.slag === 'presentation') return 'Presentation'
  const mime = post.mime ?? ''
  if (mime === 'application/pdf') return 'PDF'
  if (mime === 'image/png') return 'PNG'
  if (mime === 'image/jpeg') return 'JPEG'
  if (mime === 'image/gif') return 'GIF'
  if (mime === 'image/webp') return 'WebP'
  if (mime === 'image/svg+xml') return 'SVG'
  if (mime === 'video/mp4') return 'MP4'
  if (mime === 'video/webm') return 'WebM'
  if (mime === 'audio/mpeg') return 'MP3'
  if (mime === 'audio/ogg') return 'OGG'
  if (mime === 'audio/wav') return 'WAV'
  if (mime.startsWith('text/')) return 'Text'
  if (mime.includes('wordprocessingml')) return 'DOCX'
  if (mime.includes('spreadsheetml')) return 'XLSX'
  if (mime.includes('presentationml')) return 'PPTX'
  if (mime === 'application/zip') return 'ZIP'
  return 'Fil'
}

// Jämför mot det avrundade visningsvärdet, inte rådata — annars visas t.ex.
// 1 048 575 B (en byte under 1 MB) som "1024,0 kB" istället för att gå upp
// till nästa enhet.
function avrundarTill1024(varde) {
  return Math.round(varde * 10) / 10 >= 1024
}

export function formateraStorlek(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  const kB = n / 1024
  if (!avrundarTill1024(kB)) return `${kB.toFixed(1).replace('.', ',')} kB`
  const mB = n / 1024 ** 2
  if (!avrundarTill1024(mB)) return `${mB.toFixed(1).replace('.', ',')} MB`
  return `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} GB`
}

const DATUM = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short' })

function formateraDatum(iso) {
  if (!iso) return ''
  try {
    return DATUM.format(new Date(iso))
  } catch {
    return ''
  }
}

export function kanImporteras(post) {
  return /(wordprocessingml|spreadsheetml|presentationml)/.test(post.mime ?? '') ||
    (post.mime === 'application/zip' && /[.]od[tspg]$/i.test(post.namn))
}

function åtgärderFör(post) {
  const ut = []
  if (post.slag === 'mapp') {
    ut.push({ id: 'oppna', text: 'Öppna' })
    ut.push({ id: 'zip', text: 'Ladda ner som zip' })
    ut.push({ id: 'mappfarg', text: 'Mappfärg…' })
  } else if (post.slag === 'binar') {
    ut.push({ id: 'forhandsvisa', text: 'Förhandsvisa' })
    ut.push({ id: 'ladda-ner', text: 'Ladda ner' })
    if (kanImporteras(post)) {
      ut.push({ id: 'oppna-i-ting', text: 'Öppna i ting' })
    }
    ut.push({ id: 'kopiera', text: 'Kopiera' })
    ut.push({ id: 'versioner', text: 'Versioner…' })
    ut.push({ id: 'dela', text: 'Dela…' })
  } else {
    ut.push({ id: 'oppna', text: 'Öppna' })
    ut.push({ id: 'ladda-ner', text: 'Ladda ner' })
    ut.push({ id: 'dela', text: 'Dela…' })
  }
  if (!window.lokalBas && (post.slag === 'mapp' || ['dokument', 'ark', 'presentation'].includes(post.mal?.typ))) {
    ut.push({ id: 'intern-lank', text: 'Kopiera intern länk' })
  }
  ut.push({ id: 'byt-namn', text: 'Byt namn…' })
  ut.push({ id: 'flytta', text: 'Flytta…' })
  ut.push({ id: 'ta-bort', text: 'Ta bort' })
  return ut
}

export function skapaKatalog({
  element,
  påÖppna,
  påÅtgärd,
  bytSida, allaVal,
  påVal = () => {},
  påStjärna = () => {},
  påFörhandsvisa = () => {},
}) {
  let läge = 'lista'
  const valda = new Map()
  let postKarta = new Map()

  function sättLäge(nytt) {
    läge = nytt === 'rutnat' ? 'rutnat' : 'lista'
    element.classList.toggle('lista', läge === 'lista')
    element.classList.toggle('rutnat', läge === 'rutnat')
  }

  function skapaObjekt(post) {
    const rad = document.createElement('div')
    rad.className = 'objekt'
    rad.dataset.id = post.id
    rad.dataset.slag = post.slag
    rad.tabIndex = 0
    if (post.slag === 'mapp' && post.farg) rad.style.setProperty('--objekt-farg', post.farg)

    const markering = document.createElement('input')
    markering.type = 'checkbox'
    markering.className = 'objekt-val'
    markering.checked = valda.has(post.id)
    markering.setAttribute('aria-label', `Markera ${post.namn}`)
    markering.addEventListener('click', (händelse) => händelse.stopPropagation())
    markering.addEventListener('change', () => {
      valSerie++
      if (markering.checked) valda.set(post.id, post)
      else valda.delete(post.id)
      rad.classList.toggle('vald', markering.checked)
      visaSidval()
      påVal()
    })
    rad.classList.toggle('vald', markering.checked)

    const öppna = document.createElement('button')
    öppna.type = 'button'
    öppna.className = 'objekt-oppna'
    öppna.title = post.slag === 'mapp' ? 'Öppna mappen' : 'Öppna'

    const ikon = document.createElement('span')
    ikon.className = 'objekt-ikon'
    ikon.setAttribute('aria-hidden', 'true')
    ikon.textContent = ikonFör(post)

    const text = document.createElement('span')
    text.className = 'objekt-text'

    const namn = document.createElement('span')
    namn.className = 'objekt-namn'
    namn.textContent = post.namn

    const meta = document.createElement('span')
    meta.className = 'objekt-meta'
    const delar = [typEtikett(post)]
    if (post.slag === 'binar' && post.storlek) delar.push(formateraStorlek(post.storlek))
    const datum = formateraDatum(post.andrad)
    if (datum) delar.push(datum)
    meta.textContent = delar.join(' · ')

    text.append(namn, meta)
    öppna.append(ikon, text)
    öppna.addEventListener('click', () => påÖppna(post))

    const stjärna = document.createElement('button')
    stjärna.type = 'button'
    stjärna.className = `objekt-stjarna ${post.stjarna ? 'aktiv' : ''}`.trim()
    stjärna.textContent = post.stjarna ? '★' : '☆'
    // Etiketten namnger filen; läget sägs med aria-pressed. Förr hette alla
    // radernas knappar likadant för en skärmläsare.
    stjärna.setAttribute('aria-label', `Stjärnmärk ${post.namn}`)
    stjärna.setAttribute('aria-pressed', String(Boolean(post.stjarna)))
    stjärna.title = post.stjarna ? 'Ta bort stjärna' : 'Stjärnmärk'
    stjärna.addEventListener('click', (händelse) => {
      händelse.stopPropagation()
      påStjärna(post)
    })

    const meny = document.createElement('details')
    meny.className = 'radmeny'
    const summary = document.createElement('summary')
    summary.textContent = '⋯'
    summary.setAttribute('aria-label', `Åtgärder för ${post.namn}`)
    const lista = document.createElement('div')
    lista.className = 'radmeny-lista'

    for (const åtgärd of åtgärderFör(post)) {
      const knapp = document.createElement('button')
      knapp.type = 'button'
      knapp.textContent = åtgärd.text
      knapp.dataset.atgard = åtgärd.id
      knapp.addEventListener('click', (händelse) => {
        händelse.stopPropagation()
        if (händelse.detail === 0) summary.focus()
        meny.open = false
        påÅtgärd(åtgärd.id, post)
      })
      lista.append(knapp)
    }

    meny.append(summary, lista)
    meny.addEventListener('toggle', () => {
      meny.classList.remove('uppat')
      lista.style.maxHeight = ''
      // På telefonen är menyn ett blad i fönstrets nederkant (se drive.css).
      if (!meny.open || window.innerWidth <= 760) return
      const knapp = summary.getBoundingClientRect()
      const höjd = lista.getBoundingClientRect().height
      const under = window.innerHeight - knapp.bottom - 12
      const över = knapp.top - 12
      if (höjd <= under) return
      if (höjd <= över || över > under) meny.classList.add('uppat')
      // Ryms menyn åt inget håll får den rulla i stället för att klippas.
      lista.style.maxHeight = `${Math.max(120, Math.max(under, över))}px`
    })
    rad.append(markering, öppna, stjärna, meny)
    return rad
  }

  const perSida = 100
  const sidor = document.querySelector('#drivesidor')
  const sidval = document.querySelector('#drive-sidval')
  const välj = document.querySelector('#drivesida')
  const förra = document.querySelector('#drive-forra')
  const nästa = document.querySelector('#drive-nasta')
  let sida = 0
  let senast
  let valSerie = 0

  async function visaSida(nummer, fokus) {
    const lyckades = await bytSida(nummer)
    välj.value = String(sida)
    if (lyckades && fokus) element[fokus]?.focus()
  }

  function helaSidanVald() {
    return [...postKarta.keys()].every(id => valda.has(id))
  }

  function visaSidval() {
    sidval.textContent = helaSidanVald() ? 'Avmarkera sidan' : 'Markera sidan'
  }

  sidval.addEventListener('click', () => {
    valSerie++
    const rensa = helaSidanVald()
    for (const [id, post] of postKarta) {
      if (rensa) valda.delete(id)
      else valda.set(id, post)
    }
    visaVal()
  })

  välj.addEventListener('change', () => visaSida(Number(välj.value)))
  förra.addEventListener('click', () => visaSida(sida - 1))
  nästa.addEventListener('click', () => visaSida(sida + 1))

  function rita(poster, { stig, totalt, sida: nummer }) {
    if (stig !== senast) valda.clear()
    senast = stig
    sida = nummer
    postKarta = new Map(poster.map(post => [post.id, post]))
    for (const post of poster) if (valda.has(post.id)) valda.set(post.id, post)
    sidor.hidden = totalt <= perSida
    välj.replaceChildren()
    if (!sidor.hidden) {
      for (let i = 0; i * perSida < totalt; i++) {
        const slut = Math.min(totalt, (i + 1) * perSida)
        välj.add(new Option(`${i * perSida + 1}–${slut} av ${totalt}`, String(i)))
      }
    }
    välj.value = String(sida)
    förra.disabled = sida === 0
    nästa.disabled = (sida + 1) * perSida >= totalt
    visaSidval()
    element.replaceChildren(...poster.map(skapaObjekt))
  }

  async function markeraAlla() {
    const min = ++valSerie
    const alla = await allaVal()
    if (!alla || min !== valSerie) return
    valda.clear()
    for (const post of alla) valda.set(post.id, post)
    visaVal()
  }

  function visaVal() {
    visaSidval()
    for (const rad of element.querySelectorAll('.objekt')) {
      const vald = valda.has(rad.dataset.id)
      rad.classList.toggle('vald', vald)
      rad.querySelector('.objekt-val').checked = vald
    }
    påVal()
  }

  // Radmenyn är en <details> och stänger sig inte själv. Ett klick utanför,
  // en annan rads meny eller Escape ska stänga den, annars ligger flera
  // menyer öppna över varandra.
  function stängRadmenyer(utom = null) {
    for (const meny of element.querySelectorAll('.radmeny[open]')) {
      if (meny !== utom) meny.open = false
    }
  }

  document.addEventListener('click', (händelse) => {
    stängRadmenyer(händelse.target.closest?.('.radmeny') ?? null)
  })

  element.addEventListener('focusout', händelse => {
    const meny = händelse.target.closest('.radmeny[open]')
    if (meny && !meny.contains(händelse.relatedTarget)) meny.open = false
  })

  element.addEventListener('keydown', händelse => {
    const meny = händelse.target.closest('.radmeny')
    const tangent = händelse.key
    if (!meny || händelse.ctrlKey || händelse.altKey || händelse.metaKey) return
    if (tangent === 'Escape' && meny.open) {
      meny.querySelector('summary').focus()
      meny.open = false
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(tangent)) {
      meny.open = true
      const val = [...meny.querySelectorAll('button:enabled')]
      const i = val.indexOf(händelse.target)
      if (tangent === 'Home') val[0]?.focus()
      else if (tangent === 'End') val.at(-1)?.focus()
      else if (tangent === 'ArrowUp') val[i <= 0 ? val.length - 1 : i - 1]?.focus()
      else val[(i + 1) % val.length]?.focus()
    } else return
    händelse.preventDefault()
  })

  // Tangentbordsnavigering: pil upp/ner flyttar fokus mellan rader, Delete
  // tar bort den fokuserade raden, Enter öppnar den. Bara när fokus ligger
  // på själva radcontainern (inte på kryssrutan/knapparna i den, som redan
  // har sin egen tangentbordshantering).
  element.addEventListener('keydown', (händelse) => {
    const rad = händelse.target.closest?.('.objekt')
    if (rad && (händelse.ctrlKey || händelse.metaKey) && händelse.key.toLowerCase() === 'a') {
      händelse.preventDefault()
      markeraAlla()
      return
    }
    if (!rad || händelse.target !== rad) return
    const rader = [...element.querySelectorAll('.objekt')]
    const index = rader.indexOf(rad)
    if (händelse.key === 'ArrowDown') {
      händelse.preventDefault()
      if (index === rader.length - 1 && !nästa.disabled) {
        visaSida(sida + 1, 'firstElementChild')
      } else rader[index + 1]?.focus()
    } else if (händelse.key === 'ArrowUp') {
      händelse.preventDefault()
      if (index === 0 && sida > 0) {
        visaSida(sida - 1, 'lastElementChild')
      } else rader[index - 1]?.focus()
    } else if (händelse.key === 'Enter') {
      händelse.preventDefault()
      const post = postKarta.get(rad.dataset.id)
      if (post) påÖppna(post)
    } else if (händelse.key === ' ') {
      // Mellanslag ger en snabb titt utan att lämna listan.
      händelse.preventDefault()
      const post = postKarta.get(rad.dataset.id)
      if (post) påFörhandsvisa(post)
    } else if (händelse.key === 'Delete' || händelse.key === 'Backspace') {
      händelse.preventDefault()
      const post = postKarta.get(rad.dataset.id)
      if (post) påÅtgärd('ta-bort', post)
    }
  })

  return {
    rita,
    sättLäge,
    markeraAlla,
    läge: () => läge,
    valda: () => [...valda.keys()],
    valdaPoster: () => [...valda.values()],
    avmarkera: id => valda.delete(id),
    rensaVal: () => {
      valSerie++
      valda.clear()
      påVal()
    },
  }
}

export function ritaBrödsmulor(element, vagen, { påNavigera, sok = '' } = {}) {
  element.replaceChildren()

  const rot = document.createElement('button')
  rot.type = 'button'
  rot.className = 'brot-knapp'
  rot.textContent = 'Drive'
  rot.addEventListener('click', () => påNavigera(null))
  element.append(rot)

  if (sok) {
    const skilj = document.createElement('span')
    skilj.className = 'brot-skilj'
    skilj.textContent = '›'
    const text = document.createElement('span')
    text.className = 'brot-nu'
    text.textContent = `Sökresultat för “${sok}”`
    element.append(skilj, text)
    return
  }

  for (const mapp of vagen) {
    const skilj = document.createElement('span')
    skilj.className = 'brot-skilj'
    skilj.textContent = '›'
    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.className = 'brot-knapp'
    knapp.textContent = mapp.namn
    knapp.addEventListener('click', () => påNavigera(mapp.id))
    element.append(skilj, knapp)
  }
}
