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

function åtgärderFör(post) {
  const ut = []
  if (post.slag === 'mapp') {
    ut.push({ id: 'oppna', text: 'Öppna' })
    ut.push({ id: 'mappfarg', text: 'Mappfärg…' })
  } else if (post.slag === 'binar') {
    ut.push({ id: 'forhandsvisa', text: 'Förhandsvisa' })
    ut.push({ id: 'ladda-ner', text: 'Ladda ner' })
    if (/(wordprocessingml|spreadsheetml|presentationml)/.test(post.mime ?? '')) {
      ut.push({ id: 'oppna-i-ting', text: 'Öppna i ting' })
    }
    ut.push({ id: 'kopiera', text: 'Kopiera' })
    ut.push({ id: 'dela', text: 'Dela…' })
  } else {
    ut.push({ id: 'oppna', text: 'Öppna' })
    ut.push({ id: 'ladda-ner', text: 'Ladda ner' })
    ut.push({ id: 'dela', text: 'Dela…' })
  }
  ut.push({ id: 'byt-namn', text: 'Byt namn…' })
  ut.push({ id: 'flytta', text: 'Flytta…' })
  ut.push({ id: 'ta-bort', text: 'Ta bort' })
  return ut
}

export function skapaKatalog({ element, påÖppna, påÅtgärd, påVal = () => {}, påStjärna = () => {} }) {
  let läge = 'lista'
  const valda = new Set()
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
      if (markering.checked) valda.add(post.id)
      else valda.delete(post.id)
      rad.classList.toggle('vald', markering.checked)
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
    stjärna.setAttribute('aria-label', post.stjarna ? 'Ta bort stjärna' : 'Stjärnmärk')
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
        meny.open = false
        påÅtgärd(åtgärd.id, post)
      })
      lista.append(knapp)
    }

    meny.append(summary, lista)
    rad.append(markering, öppna, stjärna, meny)
    return rad
  }

  function rita(poster) {
    element.replaceChildren()
    const idn = new Set(poster.map((post) => post.id))
    for (const id of [...valda]) if (!idn.has(id)) valda.delete(id)
    postKarta = new Map(poster.map((post) => [post.id, post]))
    for (const post of poster) element.append(skapaObjekt(post))
  }

  function markeraAlla() {
    for (const rad of element.querySelectorAll('.objekt')) {
      valda.add(rad.dataset.id)
      rad.classList.add('vald')
      rad.querySelector('.objekt-val').checked = true
    }
    påVal()
  }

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
      rader[Math.min(rader.length - 1, index + 1)]?.focus()
    } else if (händelse.key === 'ArrowUp') {
      händelse.preventDefault()
      rader[Math.max(0, index - 1)]?.focus()
    } else if (händelse.key === 'Enter') {
      händelse.preventDefault()
      const post = postKarta.get(rad.dataset.id)
      if (post) påÖppna(post)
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
    valda: () => [...valda],
    rensaVal: () => {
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
