import { kanImporteras } from './katalog.js'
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
const bulkFlytta = document.querySelector('#bulk-flytta')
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
const sparadSortering = localStorage.getItem('ting-drive-sortering')
let sortering = [...sorteringEl.options].some(val => val.value === sparadSortering)
  ? sparadSortering : 'andrad'

let lista = { sida: 0, totalt: 0 }

function läsSida(stig, sida) {
  const fråga = new URLSearchParams({ sida, sortering })
  return api(stig + (stig.includes('?') ? '&' : '?') + fråga).then(({ svar, data }) => {
    if (svar.ok && !Array.isArray(data?.objekt)) throw new Error('Tomt listsvar')
    return { svar, data: { ...data, stig, sortering } }
  })
}

function förstaSida(stig) {
  const samma = stig === lista.stig && sortering === lista.sortering
  return läsSida(stig, samma ? lista.sida : 0)
}

async function bytSida(nummer) {
  const min = ++serie
  try {
    const { svar, data } = await läsSida(lista.stig, nummer)
    if (min !== serie) return false
    if (!svar.ok) throw new Error()
    visaResultat(data)
    return true
  } catch {
    if (min === serie) besked.visa('Kunde inte läsa sidan. Försök igen.')
    return false
  }
}

async function allaVal() {
  const start = lista
  if (start.totalt === poster.length) return poster
  try {
    const stig = start.stig + (start.stig.includes('?') ? '&' : '?') + 'sida=0&markera=1'
    const { svar, data } = await api(stig)
    if (lista !== start) return
    if (!svar.ok || data?.val?.length !== start.totalt) throw new Error()
    const versioner = new Map(data.val.map(post => [post.id, post.version]))
    if (versioner.size !== start.totalt || poster.some(post =>
      !versioner.has(post.id) || versioner.get(post.id) !== post.version)) throw new Error()
    return data.val
  } catch {
    besked.visa('Kunde inte markera hela listan. Läs om och försök igen.')
  }
}

function visaResultat(data) {
  lista = data
  poster = data.objekt
  rita()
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

// --- Katalogen -------------------------------------------------------

const katalog = skapaKatalog({
  element: katalogEl,
  bytSida, allaVal,
  påÖppna: (post) => öppna(post),
  påÅtgärd: (åtgärd, post) => körÅtgärd(åtgärd, post),
  påVal: () => uppdateraBulk(),
  påStjärna: (post) => växlaStjärna(post),
  påFörhandsvisa: (post) => {
    if (post.slag !== 'mapp') förhandsvisning.öppna(post)
  },
})

// --- Vyer och webbläsarens historik -------------------------------------
// Varje vy har en adress: /drive, ?mapp=<id>, ?vy=senaste och ?q=sökord.
// Bakåt och framåt i webbläsaren går mellan dem, och en adress går att
// öppna direkt eller ladda om.

const LISTVYER = ['senaste', 'oppnade', 'stjarnmarkta', 'lagring']

function adressFör(tillstånd) {
  const fråga = new URLSearchParams()
  if (tillstånd.vy === 'mapp' && tillstånd.mapp) fråga.set('mapp', tillstånd.mapp)
  else if (tillstånd.vy === 'sok' && tillstånd.q) fråga.set('q', tillstånd.q)
  else if (LISTVYER.includes(tillstånd.vy)) fråga.set('vy', tillstånd.vy)
  const text = fråga.toString()
  return window.location.pathname + (text ? `?${text}` : '')
}

function tillståndUrAdress() {
  const fråga = new URLSearchParams(window.location.search)
  const q = (fråga.get('q') ?? '').trim()
  if (q) return { vy: 'sok', q }
  const mappId = fråga.get('mapp')
  if (mappId) return { vy: 'mapp', mapp: mappId }
  const val = fråga.get('vy')
  if (LISTVYER.includes(val)) return { vy: val }
  return { vy: 'start' }
}

function nuvarandeTillstånd() {
  if (vy === 'sok') return { vy, q: sok }
  if (vy === 'mapp' && mapp) return { vy, mapp: mapp.id }
  if (LISTVYER.includes(vy)) return { vy }
  return { vy: 'start' }
}

// Visar en vy utan att röra historiken.
function visa(tillstånd) {
  if (tillstånd.vy === 'sok') {
    clearTimeout(sokTimer)
    if (sokFalt.value.trim() !== tillstånd.q) sokFalt.value = tillstånd.q
    return sökNu(tillstånd.q)
  }
  if (tillstånd.vy === 'senaste') return visaSenaste()
  if (tillstånd.vy === 'oppnade') return visaÖppnade()
  if (tillstånd.vy === 'stjarnmarkta') return visaStjärnmärkta()
  if (tillstånd.vy === 'lagring') return visaLagring()
  return ladda(tillstånd.vy === 'mapp' ? tillstånd.mapp : null)
}

function gåTill(tillstånd, { ersätt = false, historik = null } = {}) {
  const adress = adressFör(tillstånd)
  if (adress !== window.location.pathname + window.location.search) {
    window.history[ersätt ? 'replaceState' : 'pushState'](historik, '', adress)
  }
  return visa(tillstånd)
}

// Läser om den vy som visas, till exempel efter ett namnbyte. Sökningar och
// listvyer ska ligga kvar; förr hamnade man i filens mapp.
function laddaOm() {
  return visa(nuvarandeTillstånd())
}

window.addEventListener('popstate', () => {
  if (förhandsvisning.ärÖppen()) förhandsvisning.stäng()
  visa(tillståndUrAdress())
})

async function växlaStjärna(post) {
  const { svar, data } = await api(`/api/drive/objekt/${post.id}/stjarna`, { method: 'POST' })
  if (!svar.ok) {
    besked.visa(data?.fel ?? `Kunde inte ändra stjärnmärkningen (${svar.status})`)
    return
  }
  if (vy === 'stjarnmarkta' && !data.objekt.stjarna) katalog.avmarkera(post.id)
  await laddaOm()
}

function uppdateraBulk() {
  const antal = katalog.valda().length
  markeraAlla.disabled = !poster.length || antal === lista.totalt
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
  await laddaOm()
}

async function laddaNerZip(idn = katalog.valda(), filnamn = 'drive.zip') {
  if (!idn.length) return
  setStatus('I kö för paketering…')
  let svar
  try {
    svar = await fetch('/api/drive/zip', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idn }),
    })
  } catch {
    setStatus('Klart')
    besked.visa('Kunde inte paketera filerna.')
    return
  }
  setStatus('Klart')
  if (!svar.ok) {
    let feltext = 'Kunde inte paketera filerna.'
    try {
      feltext = (await svar.json())?.fel ?? feltext
    } catch {
      // Behåll det allmänna beskedet.
    }
    besked.visa(feltext)
    return
  }
  const antal = Number(svar.headers.get('x-ting-zip-antal')) || 0
  const utelämnade = Number(svar.headers.get('x-ting-zip-utelamnade')) || 0
  let blob
  try {
    blob = await svar.blob()
  } catch {
    besked.visa('Nedladdningen avbröts. Försök igen.')
    return
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filnamn
  document.body.append(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
  if (utelämnade) {
    besked.visa(`${antal} ${antal === 1 ? 'fil' : 'filer'} paketerades. ${utelämnade} kunde inte tas med.`)
  } else if (antal) {
    besked.visa(antal === 1 ? 'En fil paketerades.' : `${antal} filer paketerades.`)
  }
}

bulkZip.addEventListener('click', () => laddaNerZip())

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
  await laddaOm()
}

async function flyttaValda() {
  const valda = katalog.valdaPoster()
  if (!valda.length) return
  const { svar, data } = await api('/api/drive/mappar')
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Kunde inte läsa mapplistan.')
    return
  }
  const mål = await frågaFlytta(valda, data.mappar ?? [])
  if (mål === undefined) return
  let flyttade = 0
  let misslyckade = 0
  for (const post of valda) {
    if ((post.foralder ?? null) === mål) continue
    try {
      const resultat = await api(`/api/drive/objekt/${post.id}`, jsonKropp({
        foralder: mål,
        version: post.version,
      }))
      if (resultat.svar.ok) flyttade += 1
      else misslyckade += 1
    } catch {
      misslyckade += 1
    }
  }
  if (misslyckade) besked.visa(`${misslyckade} av ${valda.length} objekt kunde inte flyttas.`)
  else if (flyttade) besked.visa(flyttade === 1 ? 'Ett objekt flyttades.' : `${flyttade} objekt flyttades.`)
  katalog.rensaVal()
  await laddaOm()
}

markeraAlla.addEventListener('click', katalog.markeraAlla)
bulkTaBort.addEventListener('click', taBortValda)
bulkFlytta.addEventListener('click', flyttaValda)
bulkRensa.addEventListener('click', () => {
  katalog.rensaVal()
  rita()
})

const förhandsvisning = skapaFörhandsvisning({
  dialog: document.querySelector('#forhandsvisning'),
  påLaddaNer: laddaNer,
  påÖppna: öppnaITing,
  // Bläddringen går genom filerna i den ordning katalogen visar dem.
  hämtaLista: () => ({
    filer: poster.filter(post => post.slag !== 'mapp'),
    start: Math.max(0, lista.sida * 100 - lista.antalMappar),
    antal: lista.totalt - lista.antalMappar,
  }),
  bytSida: steg => bytSida(lista.sida + steg),
})

function rita() {
  katalog.rita(poster, lista)
  uppdateraBulk()
  ritaBrödsmulor(brotEl, vagen, {
    påNavigera: (id) => gåTill(id ? { vy: 'mapp', mapp: id } : { vy: 'start' }),
    sok,
  })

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
  const { svar, data } = await förstaSida(stig)
  if (min !== serie) return

  if (svar.status === 404 && mappId) {
    // Mappen är borttagen: adressen ska inte peka kvar på den.
    window.history.replaceState(null, '', adressFör({ vy: 'start' }))
    return ladda(null)
  }
  if (!svar.ok) {
    setStatus(`Kunde inte läsa: ${data?.fel ?? svar.status}`, true)
    return
  }

  document.querySelector('#drive-varning').hidden = !data.oläsbara
  mapp = data.mapp ?? null
  vagen = data.vagen ?? []
  kvot = data.kvot ?? kvot
  visaResultat(data)
  setStatus('Klart')
}

async function sökNu(text) {
  const min = ++serie
  setStatus('Söker…')
  const { svar, data } = await förstaSida(`/api/drive/sok?q=${encodeURIComponent(text)}`)
  if (min !== serie) return
  if (!svar.ok) {
    setStatus(`Sökningen misslyckades: ${data?.fel ?? svar.status}`, true)
    return
  }
  sok = text
  vy = 'sok'
  visaResultat(data)
  setStatus('Klart')
}

async function visaSenaste() {
  const min = ++serie
  setStatus('Läser…')
  rensaSökning()
  const { svar, data } = await förstaSida('/api/drive/senaste')
  if (min !== serie) return
  if (!svar.ok) {
    setStatus(`Kunde inte läsa senaste: ${data?.fel ?? svar.status}`, true)
    return
  }
  vy = 'senaste'
  mapp = null
  vagen = []
  visaResultat(data)
  setStatus('Klart')
}

async function visaStjärnmärkta() {
  const min = ++serie
  setStatus('Läser…')
  rensaSökning()
  const { svar, data } = await förstaSida('/api/drive/stjarnmarkta')
  if (min !== serie) return
  if (!svar.ok) {
    setStatus(`Kunde inte läsa stjärnmärkta: ${data?.fel ?? svar.status}`, true)
    return
  }
  vy = 'stjarnmarkta'
  mapp = null
  vagen = []
  visaResultat(data)
  setStatus('Klart')
}

async function visaÖppnade() {
  const min = ++serie
  setStatus('Läser…')
  rensaSökning()
  const { svar, data } = await förstaSida('/api/drive/senast-oppnade')
  if (min !== serie) return
  if (!svar.ok) {
    setStatus(`Kunde inte läsa öppnade: ${data?.fel ?? svar.status}`, true)
    return
  }
  vy = 'oppnade'
  mapp = null
  vagen = []
  visaResultat(data)
  setStatus('Klart')
}

async function visaLagring() {
  const min = ++serie
  vy = 'lagring'
  mapp = null
  vagen = []
  rensaSökning()
  lista = { sida: 0, totalt: 0 }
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
    if (val === 'start') gåTill({ vy: 'start' })
    else if (LISTVYER.includes(val)) gåTill({ vy: val })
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
  if (post.slag === 'mapp') return gåTill({ vy: 'mapp', mapp: post.id })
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
  if (post.slag === 'binar' && kanImporteras(post)) {
    setStatus('Öppnar…')
    const { svar, data } = await api(`/api/drive/objekt/${post.id}/oppna`, { method: 'POST' })
    if (!svar.ok) {
      setStatus('Klart')
      besked.visa(data?.fel ?? `Kunde inte öppna filen (${svar.status})`)
      return
    }
    window.location.href = data.innehall?.typ === 'ritning'
      ? '/rita?id=' + encodeURIComponent(data.innehall.id) : appUrl(data.objekt)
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
  let aktuell = post
  const resultat = await frågaText({
    rubrik: 'Byt namn',
    etikett: 'Nytt namn',
    värde: post.namn,
    spara: async namn => {
      if (namn === aktuell.namn) return { svar: { ok: true }, data: aktuell }
      const resultat = await api(`/api/drive/objekt/${post.id}`, {
        ...jsonKropp({ namn, version: aktuell.version }), slutspara: true,
      })
      if (resultat.svar.status === 409 && resultat.data?.aktuell) {
        aktuell = resultat.data.aktuell
        if (namn === aktuell.namn) return { svar: { ok: true }, data: aktuell }
        resultat.data.fel = `Objektet har ändrats och heter nu ”${aktuell.namn}”. Spara igen för att använda ditt namn.`
      }
      return resultat
    },
  })
  if (resultat || aktuell !== post) {
    const namn = (resultat?.objekt ?? resultat ?? aktuell).namn
    if (vy === 'sok' && !namn?.toLocaleLowerCase('sv').includes(sok.normalize('NFC').toLocaleLowerCase('sv'))) {
      katalog.avmarkera(post.id)
    }
    return laddaOm()
  }
}

async function flytta(post) {
  const { svar, data } = await api('/api/drive/mappar')
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Kunde inte läsa mapplistan.')
    return
  }
  const vald = await frågaFlytta([post], data.mappar ?? [])
  if (vald === undefined) return

  const { svar: svar2, data: data2 } = await api(`/api/drive/objekt/${post.id}`, jsonKropp({
    foralder: vald,
    version: post.version,
  }))
  if (svar2.status === 409) {
    besked.visa('Objektet har ändrats i en annan flik. Laddar om…')
    return laddaOm()
  }
  if (!svar2.ok) {
    besked.visa(data2?.fel ?? `Kunde inte flytta (${svar2.status})`)
    return
  }
  katalog.avmarkera(post.id)
  return laddaOm()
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
  katalog.avmarkera(post.id)
  besked.visa(`“${post.namn}” ligger i papperskorgen.`)
  return laddaOm()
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
    return laddaOm()
  }
  if (!svar.ok) {
    besked.visa(data?.fel ?? `Kunde inte ändra mappfärgen (${svar.status})`)
    return
  }
  return laddaOm()
}

async function kopieraInternLänk(post) {
  const stig = post.slag === 'mapp' ? adressFör({ vy: 'mapp', mapp: post.id }) : appUrl(post)
  const länk = new URL(stig, location.origin).href
  try {
    await navigator.clipboard.writeText(länk)
    besked.visa('Intern länk kopierad. Mottagaren behöver redan ha åtkomst.')
  } catch {
    window.prompt('Kopiera intern länk. Mottagaren behöver redan ha åtkomst.', länk)
  }
}

function körÅtgärd(åtgärd, post) {
  if (åtgärd === 'intern-lank') return kopieraInternLänk(post)
  if (åtgärd === 'oppna' || åtgärd === 'forhandsvisa') return öppna(post)
  if (åtgärd === 'ladda-ner') return laddaNer(post)
  if (åtgärd === 'oppna-i-ting') return öppnaITing(post)
  if (åtgärd === 'byt-namn') return bytNamn(post)
  if (åtgärd === 'flytta') return flytta(post)
  if (åtgärd === 'kopiera') return kopiera(post)
  if (åtgärd === 'mappfarg') return mappfärg(post)
  if (åtgärd === 'dela') return dela(post)
  if (åtgärd === 'zip') return laddaNerZip([post.id], `${post.namn.replace(/[\\/:*?"<>|]/g, '-')}.zip`)
  if (åtgärd === 'versioner') return visaVersioner(post)
  if (åtgärd === 'ta-bort') return taBort(post)
  return undefined
}

// --- Skapa -----------------------------------------------------------

async function skapaMapp() {
  const foralder = mapp?.id ?? null
  const resultat = await frågaText({
    rubrik: 'Ny mapp', etikett: 'Namn', ok: 'Skapa',
    spara: namn => api('/api/drive/mappar', jsonKropp({ namn, foralder }, 'POST')),
  })
  if (resultat) return laddaOm()
}

async function skapaNative(typ) {
  const standard = typ === 'ark'
    ? 'Namnlöst kalkylark'
    : typ === 'presentation'
      ? 'Namnlös presentation'
      : 'Namnlöst dokument'
  const foralder = mapp?.id ?? null
  const data = await frågaText({
    rubrik: typ === 'ark'
      ? 'Nytt kalkylark'
      : typ === 'presentation'
        ? 'Ny presentation'
        : 'Nytt dokument',
    etikett: 'Titel',
    värde: standard,
    ok: 'Skapa',
    spara: titel => api('/api/drive/skapa', jsonKropp({ typ, titel, foralder }, 'POST')),
  })
  if (data) window.location.href = appUrl(data.objekt)
}

// --- Uppladdning -----------------------------------------------------

async function laddaUppFiler(filer) {
  if (!filer.length) return
  // Filerna hamnar i mappen som visas. Från Senaste, Stjärnmärkta, en
  // sökning och de andra listvyerna hamnar de i Start.
  const mål = vy === 'mapp' ? mapp?.id : null
  const målNamn = vy === 'mapp' ? null : 'Start'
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
    const plats = målNamn && vy !== 'start' ? ` till ${målNamn}` : ''
    besked.visa(klara === 1 ? `Filen laddades upp${plats}.` : `${klara} filer laddades upp${plats}.`)
    if (serie === startSerie) await laddaOm()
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
    if (text) {
      // Första sökordet blir ett steg i historiken; fortsatt skrivande byter
      // bara ut det, så Bakåt leder ut ur sökningen i ett steg.
      gåTill({ vy: 'sok', q: text }, { ersätt: vy === 'sok', historik: { sok: true } })
    } else if (vy === 'sok') {
      if (window.history.state?.sok) window.history.back()
      else gåTill({ vy: 'start' }, { ersätt: true })
    }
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
      await laddaOm()
    })

    const radera = document.createElement('button')
    radera.type = 'button'
    radera.className = 'knapp-liten farlig'
    radera.textContent = 'Radera för alltid'
    radera.addEventListener('click', async () => {
      const stig = `/api/drive/objekt/${post.id}/permanent`
      radera.disabled = true
      try {
        const { svar, data } = await api(stig)
        if (!papperskorgDialog.open || !radera.isConnected) return
        if (!svar.ok || !Array.isArray(data?.anvandning)) {
          besked.visa(data?.fel ?? 'Kunde inte kontrollera var filerna används.')
          return
        }
        const fråga = post.slag === 'mapp'
          ? `Radera “${post.namn}” och allt i mappen för alltid?`
          : post.slag === 'binar'
            ? `Radera “${post.namn}” och alla dess versioner för alltid?`
            : `Radera “${post.namn}” för alltid? Dokumentet försvinner även från appen.`
        const varning = data.anvandning.length
          ? '\n\nBilder eller media kan försvinna här\n' + data.anvandning.join('\n')
          : ''
        // Escape får inte återanvända ett tidigare ja.
        const dialog = document.querySelector('#bekraftelsedialog')
        if (dialog?.open) return
        if (dialog) dialog.returnValue = ''
        const ok = await bekräfta({
          titel: 'Radera för alltid',
          text: fråga + ' Det går inte att ångra.' + varning,
          bekräftaText: 'Radera',
        })
        if (!ok) return
        const resultat = await api(stig, { method: 'DELETE', headers: { 'X-Ting-Bekrafta': data.kod } })
        if (!resultat.svar.ok) {
          besked.visa(resultat.data?.fel ?? 'Kunde inte radera.')
          return
        }
        await fyllPapperskorg()
        await laddaOm()
      } catch {
        besked.visa('Kontakten med servern bröts. Läs in papperskorgen igen.')
      } finally {
        radera.disabled = false
      }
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

textForm.querySelector('button[value="avbryt"]').addEventListener('click', () => textDialog.close())

function frågaText({ rubrik, etikett, värde = '', ok = 'Spara', spara }) {
  document.querySelector('#textdialog-rubrik').textContent = rubrik
  document.querySelector('#textdialog-etikett').textContent = etikett
  const fel = document.querySelector('#textdialog-fel')
  fel.hidden = true
  fel.textContent = ''
  textForm.querySelector('button[value="ok"]').textContent = ok
  textFalt.value = värde

  return new Promise(klar => {
    let resultat = null
    textDialog.oncancel = händelse => {
      if (textFalt.readOnly) händelse.preventDefault()
    }
    textDialog.onclose = () => {
      textForm.onsubmit = textDialog.oncancel = textDialog.onclose = null
      klar(resultat)
    }
    textForm.onsubmit = async händelse => {
      if (händelse.submitter?.value !== 'ok') return
      händelse.preventDefault()
      const namn = textFalt.value.trim()
      if (textFalt.readOnly) return
      if (!namn) {
        fel.textContent = 'Skriv ett namn.'
        fel.hidden = false
        return textFalt.focus()
      }
      fel.hidden = true
      textFalt.readOnly = true
      for (const knapp of textForm.querySelectorAll('button')) knapp.disabled = true
      try {
        const { svar, data } = await spara(namn)
        if (svar.ok && data) {
          resultat = data
          textDialog.close()
          return
        }
        fel.textContent = svar.status >= 500 ? 'Kunde inte spara. Försök igen.' : data?.fel ?? 'Kunde inte bekräfta sparningen.'
      } catch {
        fel.textContent = 'Inget svar från Drive. Kontrollera anslutningen och försök igen.'
      } finally {
        textFalt.readOnly = false
        for (const knapp of textForm.querySelectorAll('button')) knapp.disabled = false
      }
      fel.hidden = false
      textFalt.focus()
    }
    textDialog.showModal()
    textFalt.focus()
    textFalt.select()
  })
}

const flyttaDialog = document.querySelector('#flyttadialog')
const flyttaFalt = document.querySelector('#flytta-mal')

function frågaFlytta(valda, mappar) {
  const flyttas = new Set(valda.map((post) => post.id))
  document.querySelector('#flytta-rubrik').textContent =
    valda.length === 1 ? 'Flytta' : `Flytta ${valda.length} objekt`
  flyttaFalt.replaceChildren()
  flyttaFalt.add(new Option('Drive (rot)', ''))
  for (const mappPost of mappar) {
    // En mapp kan inte flyttas in i sig själv eller i något den innehåller.
    if (mappPost.vagen.some((del) => flyttas.has(del.id))) continue
    const djup = Math.max(0, mappPost.vagen.length - 1)
    flyttaFalt.add(new Option(`${'\u00a0\u00a0'.repeat(djup)}${mappPost.namn}`, mappPost.id))
  }
  flyttaFalt.value = valda[0].foralder ?? ''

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

  delaEpostFält.onkeydown = (händelse) => {
    if (händelse.key !== 'Enter') return
    händelse.preventDefault()
    delaBjudKnapp.click()
  }

  delaStängKnapp.onclick = () => delaDialog.close()
}

// --- Versioner ---------------------------------------------------------
// En uppladdad fil kan få nytt innehåll utan att byta namn, plats eller
// delningslänk. Äldre innehåll ligger kvar och går att hämta eller återställa.

const versionsDialog = document.querySelector('#versionsdialog')
const versionsNamn = document.querySelector('#versioner-namn')
const versionsLista = document.querySelector('#versioner-lista')
const versionsFel = document.querySelector('#versioner-fel')
const versionsStatus = document.querySelector('#versioner-status')
const versionsNy = document.querySelector('#versioner-ny')
const versionsFil = document.querySelector('#versionsfil')
const VERSIONSDATUM = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'medium', timeStyle: 'short' })
let versionsPost = null
let versionerÄndrade = false

function versionsDatum(iso) {
  const datum = new Date(iso)
  return Number.isNaN(datum.getTime()) ? '' : VERSIONSDATUM.format(datum)
}

function ritaVersioner(versioner) {
  versionsLista.replaceChildren()
  for (const version of versioner) {
    const rad = document.createElement('li')
    rad.className = 'version-rad'
    rad.dataset.version = String(version.nr)

    const info = document.createElement('div')
    info.className = 'version-info'
    const rubrik = document.createElement('span')
    rubrik.className = 'version-rubrik'
    rubrik.textContent = version.aktuell ? `Version ${version.nr} · aktuell` : `Version ${version.nr}`
    const meta = document.createElement('span')
    meta.className = 'version-meta'
    meta.textContent = [versionsDatum(version.sparad), formateraStorlek(version.storlek)].filter(Boolean).join(' · ')
    info.append(rubrik, meta)

    const knappar = document.createElement('div')
    knappar.className = 'version-knappar'
    const hämta = document.createElement('a')
    hämta.className = 'knapp-liten'
    hämta.textContent = 'Ladda ner'
    hämta.href = `/api/drive/objekt/${versionsPost.id}/versioner/${version.nr}/innehall`
    hämta.download = ''
    hämta.setAttribute('aria-label', `Ladda ner version ${version.nr}`)
    knappar.append(hämta)
    if (!version.aktuell) {
      const återställ = document.createElement('button')
      återställ.type = 'button'
      återställ.className = 'knapp-liten'
      återställ.textContent = 'Återställ'
      återställ.setAttribute('aria-label', `Återställ version ${version.nr}`)
      återställ.addEventListener('click', () => ändraVersion(
        `/api/drive/objekt/${versionsPost.id}/versioner/${version.nr}/aterstall`,
        { method: 'POST' },
        `Version ${version.nr} är återställd som aktuell version.`,
      ))
      knappar.append(återställ)
    }
    rad.append(info, knappar)
    versionsLista.append(rad)
  }
}

async function ändraVersion(stig, val, klartext) {
  versionsFel.hidden = true
  versionsStatus.textContent = 'Sparar…'
  const kontroller = versionsDialog.querySelectorAll('button')
  for (const kontroll of kontroller) kontroll.disabled = true
  try {
    const svar = await fetch(stig, val)
    let data = null
    try {
      data = await svar.json()
    } catch {
      data = null
    }
    if (!svar.ok || !data?.versioner) throw new Error(data?.fel ?? `Kunde inte spara (${svar.status})`)
    versionerÄndrade = true
    versionsPost = data.objekt
    ritaVersioner(data.versioner)
    versionsStatus.textContent = klartext
  } catch (orsak) {
    versionsStatus.textContent = ''
    versionsFel.textContent = orsak.message
    versionsFel.hidden = false
  } finally {
    for (const kontroll of kontroller) kontroll.disabled = false
  }
}

async function visaVersioner(post) {
  const { svar, data } = await api(`/api/drive/objekt/${post.id}/versioner`)
  if (!svar.ok) {
    besked.visa(data?.fel ?? `Kunde inte läsa versionerna (${svar.status})`)
    return
  }
  versionsPost = post
  versionerÄndrade = false
  versionsNamn.textContent = post.namn
  versionsFel.hidden = true
  versionsStatus.textContent = ''
  ritaVersioner(data.versioner ?? [])
  versionsDialog.showModal()
}

versionsNy.addEventListener('click', () => versionsFil.click())

versionsFil.addEventListener('change', () => {
  const fil = versionsFil.files[0]
  versionsFil.value = ''
  if (!fil || !versionsPost) return
  if (kvot && fil.size > kvot.filtak) {
    versionsFel.textContent = `${fil.name} är för stor (högst ${formateraStorlek(kvot.filtak)}).`
    versionsFel.hidden = false
    return
  }
  ändraVersion(
    `/api/drive/objekt/${versionsPost.id}/versioner`,
    { method: 'POST', body: fil },
    'Den nya versionen är uppladdad.',
  )
})

versionsDialog.addEventListener('close', () => {
  versionsPost = null
  if (versionerÄndrade) laddaOm()
})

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
  sortering = sorteringEl.value || 'andrad'
  localStorage.setItem('ting-drive-sortering', sortering)
  laddaOm()
})

katalog.sättLäge(sparatLäge === 'rutnat' ? 'rutnat' : 'lista')
vaxlaLage.textContent = katalog.läge() === 'lista' ? 'Rutnät' : 'Lista'

vaxlaLage.addEventListener('click', () => {
  const nytt = katalog.läge() === 'lista' ? 'rutnat' : 'lista'
  katalog.sättLäge(nytt)
  localStorage.setItem('ting-drive-lage', nytt)
  vaxlaLage.textContent = nytt === 'lista' ? 'Rutnät' : 'Lista'
})

Promise.resolve(visa(tillståndUrAdress())).catch((fel) => {
  console.error(fel)
  setStatus('Kunde inte läsa Drive', true)
})
