import { api, jsonKropp } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { kopplaMeny } from '../kontor/meny.js'
import { skapaBesked } from '../kontor/besked.js'
import { bekräfta } from '../kontor/bekraftelse.js'
import { skapaKatalog, ritaBrödsmulor, formateraStorlek } from './katalog.js'
import { skapaFörhandsvisning } from './forhandsvisning.js'

initieraAI({ app: 'drive' })

const katalogEl = document.querySelector('#katalog')
const brotEl = document.querySelector('#brot')
const tomtEl = document.querySelector('#tomt')
const tomtRubrik = document.querySelector('#tomt-rubrik')
const tomtText = document.querySelector('#tomt-text')
const lageEl = document.querySelector('#lage')
const sokFalt = document.querySelector('#sok')
const sparatFalt = document.querySelector('#sparat')
const filvaljare = document.querySelector('#filvaljare')
const slappzon = document.querySelector('#slappzon')
const vaxlaLage = document.querySelector('#vaxla-lage')
const sorteringEl = document.querySelector('#sortering')
const lagringFyll = document.querySelector('#lagring-fyll')
const lagringText = document.querySelector('#lagring-text')
const papperskorgKnapp = document.querySelector('#papperskorg-knapp')
const papperskorgDialog = document.querySelector('#papperskorgdialog')
const papperskorgLista = document.querySelector('#papperskorg-lista')
const markeraAlla = document.querySelector('#markera-alla')
const bulkEl = document.querySelector('#bulk')
const bulkAntal = document.querySelector('#bulk-antal')
const bulkTaBort = document.querySelector('#bulk-ta-bort')
const bulkZip = document.querySelector('#bulk-zip')
const bulkRensa = document.querySelector('#bulk-rensa')
const lagringDetalj = document.querySelector('#lagring-detalj')
const nyKnapp = document.querySelector('#ny-knapp')
const navVyer = [...document.querySelectorAll('.nav-val')]

const besked = skapaBesked(document.querySelector('#besked'))

let mapp = null
let vagen = []
let poster = []
let kvot = null
let sok = ''
let sokTimer = null
let serie = 0
let vy = 'start'
let sortering =
  localStorage.getItem('ting-drive-sortering') === 'namn' ||
  localStorage.getItem('ting-drive-sortering') === 'storlek'
    ? localStorage.getItem('ting-drive-sortering')
    : 'andrad'

const kollator = new Intl.Collator('sv', { numeric: true, sensitivity: 'base' })

function sorterade(poster) {
  return [...poster].sort((a, b) => {
    const aMapp = a.slag === 'mapp'
    const bMapp = b.slag === 'mapp'
    if (aMapp !== bMapp) return aMapp ? -1 : 1
    if (sortering === 'namn') return kollator.compare(a.namn ?? '', b.namn ?? '')
    if (sortering === 'storlek') {
      return (Number(b.storlek) || 0) - (Number(a.storlek) || 0)
    }
    return String(b.andrad ?? '').localeCompare(String(a.andrad ?? ''))
  })
}

function setStatus(text, fel = false) {
  sparatFalt.textContent = text
  sparatFalt.classList.toggle('fel', fel)
}

function appUrl(post) {
  const id = post?.mal?.id
  if (!id) return '/'
  if (post.mal.typ === 'dokument') return `/dokument?id=${encodeURIComponent(id)}`
  if (post.mal.typ === 'ark') return `/ark?id=${encodeURIComponent(id)}`
  if (post.mal.typ === 'presentation') return `/presentation?id=${encodeURIComponent(id)}`
  return '/'
}

function ärOffice(mime) {
  return /(wordprocessingml|spreadsheetml|presentationml)/.test(mime ?? '')
}

// --- Katalogen -------------------------------------------------------

const katalog = skapaKatalog({
  element: katalogEl,
  påÖppna: (post) => öppna(post),
  påÅtgärd: (åtgärd, post) => körÅtgärd(åtgärd, post),
  påVal: () => uppdateraBulk(),
  påStjärna: (post) => växlaStjärna(post),
})

async function växlaStjärna(post) {
  const { svar, data } = await api(`/api/drive/objekt/${post.id}/stjarna`, { method: 'POST' })
  if (!svar.ok) {
    besked.visa(data?.fel ?? `Kunde inte ändra stjärnmärkningen (${svar.status})`)
    return
  }
  if (vy === 'stjarnmarkta' && !data.objekt.stjarna) {
    poster = poster.filter((p) => p.id !== post.id)
  } else {
    const i = poster.findIndex((p) => p.id === post.id)
    if (i !== -1) poster[i] = data.objekt
  }
  rita()
}

function uppdateraBulk() {
  const antal = katalog.valda().length
  markeraAlla.disabled = !poster.length || antal === poster.length
  bulkEl.hidden = antal === 0
  bulkAntal.textContent = `${antal} markerade`
}

const KATEGORI_NAMN = { dokument: 'Dokument', bilder: 'Bilder', media: 'Video och ljud', ovrigt: 'Övrigt' }

function ritaLagringDetalj() {
  lagringDetalj.replaceChildren()
  if (!kvot?.perTyp) {
    lagringDetalj.hidden = true
    return
  }
  for (const [kategori, namn] of Object.entries(KATEGORI_NAMN)) {
    const info = kvot.perTyp[kategori]
    if (!info || !info.antal) continue
    const rad = document.createElement('li')
    rad.textContent = `${namn}: ${formateraStorlek(info.storlek)} (${info.antal} st)`
    lagringDetalj.append(rad)
  }
  lagringDetalj.hidden = lagringDetalj.children.length === 0
}

async function kopiera(post) {
  const { svar, data } = await api(`/api/drive/objekt/${post.id}/kopiera`, { method: 'POST' })
  if (!svar.ok) {
    besked.visa(data?.fel ?? `Kunde inte kopiera (${svar.status})`)
    return
  }
  besked.visa(`“${data.objekt.namn}” skapades`)
  if (vy === 'senaste') await visaSenaste()
  else await ladda(mapp?.id ?? null)
}

async function laddaNerZip() {
  const idn = katalog.valda()
  if (!idn.length) return
  let svar
  try {
    svar = await fetch('/api/drive/zip', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idn }),
    })
  } catch {
    besked.visa('Kunde inte paketera filerna.')
    return
  }
  if (!svar.ok) {
    besked.visa('Kunde inte paketera filerna.')
    return
  }
  const blob = await svar.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'drive.zip'
  document.body.append(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

bulkZip.addEventListener('click', laddaNerZip)

async function taBortValda() {
  const idn = katalog.valda()
  if (!idn.length) return
  const ok = await bekräfta({
    titel: 'Ta bort objekt',
    text: `Ta bort ${idn.length} objekt? Objekten ligger kvar i papperskorgen.`,
  })
  if (!ok) return
  let misslyckade = 0
  for (const id of idn) {
    try {
      const { svar } = await api(`/api/drive/objekt/${id}`, { method: 'DELETE' })
      if (!svar.ok) misslyckade++
    } catch {
      misslyckade++
    }
  }
  if (misslyckade) besked.visa(`${misslyckade} av ${idn.length} objekt kunde inte tas bort.`)
  katalog.rensaVal()
  if (vy === 'senaste') await visaSenaste()
  else if (vy === 'oppnade') await visaÖppnade()
  else if (vy === 'stjarnmarkta') await visaStjärnmärkta()
  else if (vy === 'sok') await sökNu(sok)
  else await ladda()
}

markeraAlla.addEventListener('click', katalog.markeraAlla)
bulkTaBort.addEventListener('click', taBortValda)
bulkRensa.addEventListener('click', () => {
  katalog.rensaVal()
  rita()
})

const förhandsvisning = skapaFörhandsvisning({
  dialog: document.querySelector('#forhandsvisning'),
  påLaddaNer: laddaNer,
  påÖppna: öppnaITing,
})

function rita() {
  katalog.rita(sorterade(poster))
  uppdateraBulk()
  ritaBrödsmulor(brotEl, vagen, { påNavigera: (id) => ladda(id), sok })

  lageEl.textContent = vy === 'senaste'
    ? 'Senaste'
    : vy === 'oppnade'
      ? 'Öppnade av mig'
      : vy === 'stjarnmarkta'
        ? 'Stjärnmärkta'
        : vy === 'lagring'
          ? 'Lagring'
          : vy === 'papperskorg'
            ? 'Papperskorg'
            : sok
              ? 'Sökresultat'
              : (mapp?.namn ?? 'Start')
  for (const knapp of navVyer) {
    knapp.classList.toggle('aktiv', knapp.dataset.vy === vy)
  }
  tomtEl.hidden = poster.length > 0
  lagringDetalj.hidden = true
  if (!poster.length) {
    if (vy === 'lagring') {
      tomtRubrik.textContent = 'Lagring'
      tomtText.textContent = kvot
        ? `${formateraStorlek(kvot.använt)} av ${formateraStorlek(kvot.tak)} används. ${formateraStorlek(Math.max(0, kvot.tak - kvot.använt))} är ledigt.`
        : 'Kunde inte läsa lagringsutrymmet.'
      ritaLagringDetalj()
    } else if (vy === 'senaste') {
      tomtRubrik.textContent = 'Inget nyligen ändrat'
      tomtText.textContent = 'Filer du skapar eller laddar upp dyker upp här.'
    } else if (vy === 'oppnade') {
      tomtRubrik.textContent = 'Inget öppnat än'
      tomtText.textContent = 'Filer du öppnar dyker upp här.'
    } else if (vy === 'stjarnmarkta') {
      tomtRubrik.textContent = 'Inga stjärnmärkta objekt'
      tomtText.textContent = 'Klicka på stjärnan vid ett objekt för att samla det här.'
    } else if (sok) {
      tomtRubrik.textContent = 'Inga träffar'
      tomtText.textContent = `Inget i Drive matchar “${sok}”. Prova ett annat sökord.`
    } else if (mapp) {
      tomtRubrik.textContent = 'Mappen är tom'
      tomtText.textContent = 'Ladda upp en fil eller skapa en undermapp.'
    } else {
      tomtRubrik.textContent = 'Här är tomt'
      tomtText.textContent = 'Ladda upp en fil eller skapa en mapp.'
    }
  }

  if (kvot) {
    const procent = kvot.tak ? Math.min(100, (kvot.använt / kvot.tak) * 100) : 0
    lagringFyll.style.width = `${procent > 0 ? Math.max(procent, 1) : 0}%`
    lagringText.textContent = `${formateraStorlek(kvot.använt)} av ${formateraStorlek(kvot.tak)}`
  }

  document.title = `${mapp?.namn ?? (sok ? 'Sök' : 'Drive')} · Drive · ting`
}

function rensaSökning() {
  clearTimeout(sokTimer)
  sok = ''
  sokFalt.value = ''
}

async function ladda(mappId = mapp?.id ?? null) {
  const min = ++serie
  setStatus('Läser…')
  vy = mappId ? 'mapp' : 'start'
  rensaSökning()

  const stig = mappId ? `/api/drive?mapp=${encodeURIComponent(mappId)}` : '/api/drive'
  const { svar, data } = await api(stig)
  if (min !== serie) return

  if (svar.status === 404 && mappId) {
    return ladda(null)
  }
  if (!svar.ok) {
    setStatus(`Kunde inte läsa: ${data?.fel ?? svar.status}`, true)
    return
  }

  mapp = data.mapp ?? null
  vagen = data.vagen ?? []
  poster = data.objekt ?? []
  kvot = data.kvot ?? kvot
  rita()
  setStatus('Klart')
}

async function sökNu(text) {
  const min = ++serie
  setStatus('Söker…')
  const { svar, data } = await api(`/api/drive/sok?q=${encodeURIComponent(text)}`)
  if (min !== serie) return
  if (!svar.ok) {
    setStatus(`Sökningen misslyckades: ${data?.fel ?? svar.status}`, true)
    return
  }
  sok = text
  vy = 'sok'
  poster = data.objekt ?? []
  rita()
  setStatus('Klart')
}

async function visaSenaste() {
  const min = ++serie
  setStatus('Läser…')
  rensaSökning()
  const { svar, data } = await api('/api/drive/senaste')
  if (min !== serie) return
  if (!svar.ok) {
    setStatus(`Kunde inte läsa senaste: ${data?.fel ?? svar.status}`, true)
    return
  }
  vy = 'senaste'
  mapp = null
  vagen = []
  poster = data.objekt ?? []
  rita()
  setStatus('Klart')
}

async function visaStjärnmärkta() {
  const min = ++serie
  setStatus('Läser…')
  rensaSökning()
  const { svar, data } = await api('/api/drive/stjarnmarkta')
  if (min !== serie) return
  if (!svar.ok) {
    setStatus(`Kunde inte läsa stjärnmärkta: ${data?.fel ?? svar.status}`, true)
    return
  }
  vy = 'stjarnmarkta'
  mapp = null
  vagen = []
  poster = data.objekt ?? []
  rita()
  setStatus('Klart')
}

async function visaÖppnade() {
  const min = ++serie
  setStatus('Läser…')
  rensaSökning()
  const { svar, data } = await api('/api/drive/senast-oppnade')
  if (min !== serie) return
  if (!svar.ok) {
    setStatus(`Kunde inte läsa öppnade: ${data?.fel ?? svar.status}`, true)
    return
  }
  vy = 'oppnade'
  mapp = null
  vagen = []
  poster = data.objekt ?? []
  rita()
  setStatus('Klart')
}

async function visaLagring() {
  const min = ++serie
  vy = 'lagring'
  mapp = null
  vagen = []
  rensaSökning()
  poster = []
  try {
    const { svar, data } = await api('/api/drive/kvot')
    if (svar.ok) kvot = data
  } catch {
    // Kvoten visas som okänd om anropet misslyckas.
  }
  if (min !== serie) return
  rita()
  setStatus('Klart')
}

nyKnapp.addEventListener('click', (händelse) => {
  // Det ursprungliga klicket utanför menyn skulle annars stänga den igen.
  händelse.stopPropagation()
  const meny = document.querySelector('#skapa-meny summary')
  meny.focus()
  meny.click()
})

for (const knapp of navVyer) {
  knapp.addEventListener('click', () => {
    const val = knapp.dataset.vy
    if (val === 'start') ladda(null)
    else if (val === 'senaste') visaSenaste()
    else if (val === 'oppnade') visaÖppnade()
    else if (val === 'stjarnmarkta') visaStjärnmärkta()
    else if (val === 'lagring') visaLagring()
    else if (val === 'papperskorg') {
      for (const annan of navVyer) annan.classList.toggle('aktiv', annan === knapp)
      papperskorgKnapp.click()
    }
  })
}

// --- Åtgärder --------------------------------------------------------

function markeraOppnad(post) {
  api(`/api/drive/objekt/${post.id}/oppnad`, { method: 'POST', keepalive: true }).catch(() => {})
}

async function öppna(post) {
  if (post.slag === 'mapp') return ladda(post.id)
  markeraOppnad(post)
  if (post.slag === 'binar') return förhandsvisning.öppna(post)
  return öppnaITing(post)
}

async function öppnaITing(post) {
  markeraOppnad(post)
  if (post.slag === 'dokument' || post.slag === 'ark' || post.slag === 'presentation') {
    window.location.href = appUrl(post)
    return
  }
  if (post.slag === 'binar' && ärOffice(post.mime)) {
    setStatus('Öppnar…')
    const { svar, data } = await api(`/api/drive/objekt/${post.id}/oppna`, { method: 'POST' })
    if (!svar.ok) {
      setStatus('Klart')
      besked.visa(data?.fel ?? `Kunde inte öppna filen (${svar.status})`)
      return
    }
    window.location.href = appUrl(data.objekt)
    return
  }
  besked.visa('Filen kan inte öppnas i ting.')
}

function laddaNer(post) {
  const a = document.createElement('a')
  if (post.slag === 'binar') {
    a.href = `/api/drive/objekt/${post.id}/innehall`
    a.download = post.namn
  } else if (post.slag === 'ark' && post.mal?.id) {
    a.href = `/api/ark/${post.mal.id}/xlsx`
    a.download = `${post.namn}.xlsx`
  } else if (post.slag === 'dokument' && post.mal?.id) {
    a.href = `/api/dokument/${post.mal.id}/docx`
    a.download = `${post.namn}.docx`
  } else if (post.slag === 'presentation' && post.mal?.id) {
    a.href = `/api/presentationer/${post.mal.id}/pptx`
    a.download = `${post.namn}.pptx`
  } else {
    besked.visa('Nedladdning för det här dokumentet stöds inte.')
    return
  }
  document.body.append(a)
  a.click()
  a.remove()
}

async function bytNamn(post) {
  const namn = await frågaText({
    rubrik: 'Byt namn',
    etikett: 'Nytt namn',
    värde: post.namn,
    ok: 'Spara',
  })
  if (namn === null || namn === post.namn) return

  const { svar, data } = await api(`/api/drive/objekt/${post.id}`, {
    ...jsonKropp({ namn, version: post.version }), slutspara: true,
  })
  if (svar.status === 409) {
    besked.visa('Objektet har ändrats i en annan flik. Laddar om…')
    return ladda(post.foralder)
  }
  if (!svar.ok) {
    besked.visa(data?.fel ?? `Kunde inte byta namn (${svar.status})`)
    return
  }
  return ladda(post.foralder)
}

async function flytta(post) {
  const { svar, data } = await api('/api/drive/mappar')
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Kunde inte läsa mapplistan.')
    return
  }
  const vald = await frågaFlytta(post, data.mappar ?? [])
  if (vald === undefined) return

  const { svar: svar2, data: data2 } = await api(`/api/drive/objekt/${post.id}`, jsonKropp({
    foralder: vald,
    version: post.version,
  }))
  if (svar2.status === 409) {
    besked.visa('Objektet har ändrats i en annan flik. Laddar om…')
    return ladda()
  }
  if (!svar2.ok) {
    besked.visa(data2?.fel ?? `Kunde inte flytta (${svar2.status})`)
    return
  }
  return ladda()
}

async function taBort(post) {
  const ok = await bekräfta({
    titel: 'Ta bort objekt',
    text: `Ta bort “${post.namn}”? Objektet ligger kvar i papperskorgen.`,
  })
  if (!ok) return
  const { svar, data } = await api(`/api/drive/objekt/${post.id}`, { method: 'DELETE' })
  if (!svar.ok) {
    besked.visa(data?.fel ?? `Kunde inte ta bort (${svar.status})`)
    return
  }
  besked.visa(`“${post.namn}” ligger i papperskorgen.`)
  return ladda()
}

async function mappfärg(post) {
  const färg = await frågaFärg(post.farg)
  if (färg === undefined) return
  const { svar, data } = await api(`/api/drive/objekt/${post.id}`, jsonKropp({
    farg: färg || null,
    version: post.version,
  }))
  if (svar.status === 409) {
    besked.visa('Mappen har ändrats i en annan flik. Laddar om…')
    return ladda(post.foralder)
  }
  if (!svar.ok) {
    besked.visa(data?.fel ?? `Kunde inte ändra mappfärgen (${svar.status})`)
    return
  }
  return ladda(mapp?.id ?? null)
}

function körÅtgärd(åtgärd, post) {
  if (åtgärd === 'oppna' || åtgärd === 'forhandsvisa') return öppna(post)
  if (åtgärd === 'ladda-ner') return laddaNer(post)
  if (åtgärd === 'oppna-i-ting') return öppnaITing(post)
  if (åtgärd === 'byt-namn') return bytNamn(post)
  if (åtgärd === 'flytta') return flytta(post)
  if (åtgärd === 'kopiera') return kopiera(post)
  if (åtgärd === 'mappfarg') return mappfärg(post)
  if (åtgärd === 'dela') return dela(post)
  if (åtgärd === 'ta-bort') return taBort(post)
  return undefined
}

// --- Skapa -----------------------------------------------------------

async function skapaMapp() {
  const namn = await frågaText({ rubrik: 'Ny mapp', etikett: 'Namn', värde: '', ok: 'Skapa' })
  if (namn === null) return

  const { svar, data } = await api('/api/drive/mappar', jsonKropp({
    namn,
    foralder: mapp?.id ?? null,
  }, 'POST'))
  if (!svar.ok) {
    besked.visa(data?.fel ?? `Kunde inte skapa mappen (${svar.status})`)
    return
  }
  return ladda()
}

async function skapaNative(typ) {
  const standard = typ === 'ark'
    ? 'Namnlöst kalkylark'
    : typ === 'presentation'
      ? 'Namnlös presentation'
      : 'Namnlöst dokument'
  const titel = await frågaText({
    rubrik: typ === 'ark'
      ? 'Nytt kalkylark'
      : typ === 'presentation'
        ? 'Ny presentation'
        : 'Nytt dokument',
    etikett: 'Titel',
    värde: standard,
    ok: 'Skapa',
  })
  if (titel === null) return

  const { svar, data } = await api('/api/drive/skapa', jsonKropp({
    typ,
    titel,
    foralder: mapp?.id ?? null,
  }, 'POST'))
  if (!svar.ok) {
    besked.visa(data?.fel ?? `Kunde inte skapa dokumentet (${svar.status})`)
    return
  }
  window.location.href = appUrl(data.objekt)
}

// --- Uppladdning -----------------------------------------------------

async function laddaUppFiler(filer) {
  if (!filer.length) return
  const mål = mapp?.id
  const startSerie = serie
  let klara = 0

  for (const [index, fil] of filer.entries()) {
    if (kvot && fil.size > kvot.filtak) {
      besked.visa(`${fil.name} är för stor (högst ${formateraStorlek(kvot.filtak)}).`)
      continue
    }
    setStatus(`Laddar upp ${index + 1}/${filer.length}: ${fil.name}`)

    const parametrar = new URLSearchParams({ namn: fil.name })
    if (mål) parametrar.set('foralder', mål)

    try {
      const svar = await fetch(`/api/drive/filer?${parametrar}`, { method: 'POST', body: fil })
      if (!svar.ok) {
        let feltext = `Fel ${svar.status}`
        try {
          feltext = (await svar.json())?.fel ?? feltext
        } catch {
          // Behåll statuskoden.
        }
        besked.visa(`${fil.name}: ${feltext}`)
      } else {
        klara += 1
      }
    } catch (fel) {
      besked.visa(`${fil.name}: ${fel.message}`)
    }
  }

  setStatus('Klart')
  if (klara) {
    besked.visa(klara === 1 ? 'Filen laddades upp.' : `${klara} filer laddades upp.`)
    if (serie === startSerie) await ladda()
  }
}

filvaljare.addEventListener('change', () => {
  const filer = [...filvaljare.files]
  filvaljare.value = ''
  laddaUppFiler(filer)
})

function harFiler(händelse) {
  return Array.from(händelse.dataTransfer?.types ?? []).includes('Files')
}

let släppRäknare = 0
document.addEventListener('dragenter', (händelse) => {
  if (!harFiler(händelse)) return
  släppRäknare += 1
  slappzon.hidden = false
})
document.addEventListener('dragleave', (händelse) => {
  if (!harFiler(händelse)) return
  släppRäknare = Math.max(0, släppRäknare - 1)
  if (!släppRäknare) slappzon.hidden = true
})
document.addEventListener('dragover', (händelse) => {
  if (!harFiler(händelse)) return
  händelse.preventDefault()
  händelse.dataTransfer.dropEffect = 'copy'
})
document.addEventListener('drop', (händelse) => {
  if (!harFiler(händelse)) return
  händelse.preventDefault()
  släppRäknare = 0
  slappzon.hidden = true
  laddaUppFiler([...händelse.dataTransfer.files])
})

// --- Sök -------------------------------------------------------------

sokFalt.addEventListener('input', () => {
  clearTimeout(sokTimer)
  const text = sokFalt.value.trim()
  sokTimer = setTimeout(() => {
    if (text) sökNu(text)
    else ladda(mapp?.id ?? null)
  }, 250)
})

// --- Papperskorg -----------------------------------------------------

async function fyllPapperskorg() {
  papperskorgLista.replaceChildren()
  const laddar = document.createElement('p')
  laddar.className = 'tom-lista'
  laddar.textContent = 'Läser papperskorgen…'
  papperskorgLista.append(laddar)

  const { svar, data } = await api('/api/drive/papperskorg')
  if (!svar.ok) {
    papperskorgLista.replaceChildren(Object.assign(document.createElement('p'), {
      className: 'tom-lista',
      textContent: data?.fel ?? 'Kunde inte läsa papperskorgen.',
    }))
    return
  }

  kvot = data.kvot ?? kvot
  papperskorgLista.replaceChildren()

  if (!data.objekt?.length) {
    const tom = document.createElement('p')
    tom.className = 'tom-lista'
    tom.textContent = 'Papperskorgen är tom.'
    papperskorgLista.append(tom)
    return
  }

  for (const post of data.objekt) {
    const rad = document.createElement('div')
    rad.className = 'papperskorg-rad'

    const info = document.createElement('div')
    info.className = 'papperskorg-info'
    const namn = document.createElement('span')
    namn.className = 'papperskorg-namn'
    namn.textContent = post.namn
    const meta = document.createElement('span')
    meta.className = 'papperskorg-meta'
    meta.textContent = post.slag === 'mapp' ? 'Mapp' : formateraStorlek(post.storlek ?? 0)
    info.append(namn, meta)

    const knappar = document.createElement('div')
    knappar.className = 'papperskorg-knappar'

    const återställ = document.createElement('button')
    återställ.type = 'button'
    återställ.className = 'knapp-liten'
    återställ.textContent = 'Återställ'
    återställ.addEventListener('click', async () => {
      const resultat = await api(`/api/drive/objekt/${post.id}/aterstall`, { method: 'POST' })
      if (!resultat.svar.ok) {
        besked.visa(resultat.data?.fel ?? 'Kunde inte återställa.')
        return
      }
      await fyllPapperskorg()
      await ladda()
    })

    const radera = document.createElement('button')
    radera.type = 'button'
    radera.className = 'knapp-liten farlig'
    radera.textContent = 'Radera för alltid'
    radera.addEventListener('click', async () => {
      const ok = await bekräfta({
        titel: 'Radera för alltid',
        text: `Radera “${post.namn}” för alltid? Det går inte att ångra.`,
      })
      if (!ok) return
      const resultat = await api(`/api/drive/objekt/${post.id}/permanent`, { method: 'DELETE' })
      if (!resultat.svar.ok) {
        besked.visa(resultat.data?.fel ?? 'Kunde inte radera.')
        return
      }
      await fyllPapperskorg()
      await ladda()
    })

    knappar.append(återställ, radera)
    rad.append(info, knappar)
    papperskorgLista.append(rad)
  }
}

papperskorgKnapp.addEventListener('click', async () => {
  await fyllPapperskorg()
  if (!papperskorgDialog.open) papperskorgDialog.showModal()
})

papperskorgDialog.addEventListener('close', () => {
  for (const annan of navVyer) annan.classList.toggle('aktiv', annan.dataset.vy === vy)
})

// --- Dialoger --------------------------------------------------------

const textDialog = document.querySelector('#textdialog')
const textForm = document.querySelector('#textdialog-form')
const textFalt = document.querySelector('#textdialog-falt')

textForm.addEventListener('submit', (händelse) => {
  if (händelse.submitter?.value === 'ok' && !textFalt.value.trim()) {
    händelse.preventDefault()
    textFalt.focus()
  }
})

function frågaText({ rubrik, etikett, värde = '', ok = 'Spara' }) {
  document.querySelector('#textdialog-rubrik').textContent = rubrik
  document.querySelector('#textdialog-etikett').textContent = etikett
  const okKnapp = textForm.querySelector('button[value="ok"]')
  if (okKnapp) okKnapp.textContent = ok
  textFalt.value = värde

  return new Promise((klar) => {
    const påStäng = () => {
      textForm.removeEventListener('submit', vidBekräftelse)
      textDialog.removeEventListener('close', påStäng)
      klar(textDialog.returnValue === 'ok' ? textFalt.value.trim() : null)
    }
    // close kan komma först efter att användaren lämnat sidan.
    function vidBekräftelse(händelse) {
      if (!händelse.defaultPrevented && händelse.submitter?.value === 'ok') klar(textFalt.value.trim())
    }
    textForm.addEventListener('submit', vidBekräftelse)
    textDialog.addEventListener('close', påStäng)
    textDialog.returnValue = ''
    textDialog.showModal()
    textFalt.focus()
    textFalt.select()
  })
}

const flyttaDialog = document.querySelector('#flyttadialog')
const flyttaFalt = document.querySelector('#flytta-mal')

function frågaFlytta(post, mappar) {
  flyttaFalt.replaceChildren()
  flyttaFalt.add(new Option('Drive (rot)', ''))
  for (const mappPost of mappar) {
    if (mappPost.id === post.id) continue
    if (mappPost.vagen.some((del) => del.id === post.id)) continue
    const djup = Math.max(0, mappPost.vagen.length - 1)
    flyttaFalt.add(new Option(`${'  '.repeat(djup)}${mappPost.namn}`, mappPost.id))
  }
  flyttaFalt.value = post.foralder ?? ''

  return new Promise((klar) => {
    const påStäng = () => {
      flyttaDialog.removeEventListener('close', påStäng)
      klar(flyttaDialog.returnValue === 'ok' ? (flyttaFalt.value || null) : undefined)
    }
    flyttaDialog.addEventListener('close', påStäng)
    flyttaDialog.returnValue = ''
    flyttaDialog.showModal()
  })
}

const fargDialog = document.querySelector('#fargdialog')
const fargLista = document.querySelector('#farg-lista')
const FÄRGVAL = ['', '#1a73e8', '#188038', '#d93025', '#f9ab00', '#9334e6', '#007b83', '#616161']

function frågaFärg(nuvarande) {
  let vald = nuvarande || ''
  fargLista.replaceChildren()
  for (const färg of FÄRGVAL) {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.className = 'farg-swatch'
    knapp.style.background = färg || 'var(--g-surface-2, #e8eaed)'
    knapp.setAttribute('aria-label', färg ? `Färg ${färg}` : 'Ingen färg')
    knapp.setAttribute('aria-pressed', String(färg === vald))
    knapp.addEventListener('click', () => {
      vald = färg
      for (const barn of fargLista.children) {
        barn.setAttribute('aria-pressed', String(barn === knapp))
      }
    })
    fargLista.append(knapp)
  }

  return new Promise((klar) => {
    const påStäng = () => {
      fargDialog.removeEventListener('close', påStäng)
      klar(fargDialog.returnValue === 'ok' ? vald : undefined)
    }
    fargDialog.addEventListener('close', påStäng)
    fargDialog.returnValue = ''
    fargDialog.showModal()
  })
}

// --- Dela --------------------------------------------------------------
// Delning är simulerad/demo: inga riktiga e-postmeddelanden skickas.
// Inbjudningslänkar visas direkt i gränssnittet för manuell delning.

const delaDialog = document.querySelector('#deladialog')
const delaNamnEl = document.querySelector('#dela-namn')
const delaLankAktiv = document.querySelector('#dela-lank-aktiv')
const delaLankRad = document.querySelector('#dela-lank-rad')
const delaLankRättighet = document.querySelector('#dela-lank-rattighet')
const delaLankFält = document.querySelector('#dela-lank-falt')
const delaLankKopiera = document.querySelector('#dela-lank-kopiera')
const delaEpostFält = document.querySelector('#dela-epost')
const delaBjudRättighet = document.querySelector('#dela-bjud-rattighet')
const delaBjudKnapp = document.querySelector('#dela-bjud-knapp')
const delaDemoNotis = document.querySelector('#dela-demo-notis')
const delaInbjudnaLista = document.querySelector('#dela-inbjudna-lista')
const delaStängKnapp = document.querySelector('#dela-stang')

function delaLänkUrl(token) {
  return `${window.location.origin}/dela/${token}`
}

function ritaInbjudna(post, ändraDelning) {
  delaInbjudnaLista.replaceChildren()
  for (const inbjudan of post.delning?.inbjudna ?? []) {
    const rad = document.createElement('li')
    const text = document.createElement('span')
    text.textContent = `${inbjudan.epost} · ${inbjudan.rattighet === 'redigera' ? 'kan redigera' : 'kan visa'}`
    const återkalla = document.createElement('button')
    återkalla.type = 'button'
    återkalla.className = 'dela-aterkalla'
    återkalla.textContent = 'Återkalla'
    återkalla.addEventListener('click', () =>
      ändraDelning(`bjud-in/${encodeURIComponent(inbjudan.token)}`, { method: 'DELETE' }))
    rad.append(text, återkalla)
    delaInbjudnaLista.append(rad)
  }
}

function dela(post) {
  const fel = document.querySelector('#dela-fel')
  delaNamnEl.textContent = `"${post.namn}"`
  delaDemoNotis.hidden = true
  delaEpostFält.value = ''
  fel.hidden = true

  function visaDelning() {
    const länk = post.delning?.lank
    delaLankAktiv.checked = Boolean(länk)
    delaLankRad.hidden = !länk
    delaLankRättighet.value = länk?.rattighet ?? 'visa'
    delaLankFält.value = länk ? delaLänkUrl(länk.token) : ''
    ritaInbjudna(post, ändraDelning)
  }

  async function ändraDelning(stig, val) {
    fel.hidden = true
    delaDemoNotis.hidden = true
    const kontroller = delaDialog.querySelectorAll('input, select, button')
    for (const kontroll of kontroller) kontroll.disabled = true
    delaDialog.oncancel = händelse => händelse.preventDefault()
    try {
      const { svar, data } = await api(`/api/drive/objekt/${post.id}/dela/${stig}`, {
        ...val, signal: AbortSignal.timeout(10000),
      })
      if (!svar.ok || !data?.objekt) throw new Error(data?.fel ?? 'Kunde inte ändra delningen.')
      // Även katalogens rad ska ha rätt delning när dialogen öppnas igen.
      post.delning = data.objekt.delning
      return true
    } catch (orsak) {
      fel.textContent = orsak.name === 'Error' ? orsak.message : 'Kontrollera delningen genom att ladda om sidan.'
      fel.hidden = false
      return false
    } finally {
      for (const kontroll of kontroller) kontroll.disabled = false
      delaDialog.oncancel = null
      visaDelning()
    }
  }

  visaDelning()
  delaDialog.showModal()

  delaLankAktiv.onchange = () => ändraDelning('lank', delaLankAktiv.checked
    ? jsonKropp({ rattighet: delaLankRättighet.value }, 'POST')
    : { method: 'DELETE' })

  delaLankRättighet.onchange = async () => {
    if (await ändraDelning('lank', jsonKropp({ rattighet: delaLankRättighet.value }, 'POST'))) {
      delaDemoNotis.textContent = 'Länken bytte rättighet. Den gamla länken slutade gälla.'
      delaDemoNotis.hidden = false
    }
  }

  delaLankKopiera.onclick = async () => {
    if (!delaLankFält.value) return
    try {
      await navigator.clipboard.writeText(delaLankFält.value)
      besked.visa('Länken kopierad.')
    } catch {
      delaLankFält.select()
      besked.visa('Kunde inte kopiera automatiskt — markerad för manuell kopiering.')
    }
  }

  delaBjudKnapp.onclick = async () => {
    const epost = delaEpostFält.value.trim()
    if (!epost) return
    const klar = await ändraDelning('bjud-in', jsonKropp({
      epost,
      rattighet: delaBjudRättighet.value,
    }, 'POST'))
    if (!klar) return
    const ny = post.delning.inbjudna.find((i) => i.epost === epost.toLowerCase())
    delaDemoNotis.hidden = false
    delaDemoNotis.textContent = ny
      ? `DEMO-LÄGE: inget riktigt mejl skickades. Dela länken manuellt: ${delaLänkUrl(ny.token)}`
      : 'DEMO-LÄGE: inget riktigt mejl skickades.'
    delaEpostFält.value = ''
  }

  delaStängKnapp.onclick = () => delaDialog.close()
}

// --- Menyer och start ------------------------------------------------

kopplaMeny(document)

document.addEventListener('click', (händelse) => {
  const knapp = händelse.target.closest('[data-kommando]')
  if (!knapp) return
  const kommando = knapp.dataset.kommando
  if (kommando === 'ny-mapp') skapaMapp()
  else if (kommando === 'nytt-dokument') skapaNative('dokument')
  else if (kommando === 'nytt-ark') skapaNative('ark')
  else if (kommando === 'ny-presentation') skapaNative('presentation')
  else if (kommando === 'ladda-upp') filvaljare.click()
})

const sparatLäge = localStorage.getItem('ting-drive-lage')
sorteringEl.value = sortering
sorteringEl.addEventListener('change', () => {
  sortering = ['namn', 'storlek'].includes(sorteringEl.value) ? sorteringEl.value : 'andrad'
  localStorage.setItem('ting-drive-sortering', sortering)
  rita()
})

katalog.sättLäge(sparatLäge === 'rutnat' ? 'rutnat' : 'lista')
vaxlaLage.textContent = katalog.läge() === 'lista' ? 'Rutnät' : 'Lista'

vaxlaLage.addEventListener('click', () => {
  const nytt = katalog.läge() === 'lista' ? 'rutnat' : 'lista'
  katalog.sättLäge(nytt)
  localStorage.setItem('ting-drive-lage', nytt)
  vaxlaLage.textContent = nytt === 'lista' ? 'Rutnät' : 'Lista'
})

ladda().catch((fel) => {
  console.error(fel)
  setStatus('Kunde inte läsa Drive', true)
})
