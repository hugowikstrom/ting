import '../film.js'
import { redigerbar, ritaKopplingar, MELLANLAGER } from './lager.js'
import { kopplaMarkering } from './markering.js'
import { ritningTillSvg } from './svg.js'
import { api, jsonKropp } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { kopplaMeny } from '../kontor/meny.js'
import { skapaBesked } from '../kontor/besked.js'
import { skapaAutosparning } from '../kontor/autosparning.js'
import { skapaModell, tomtElement } from '../presentation/modell.js'
import { skapaDuk, ritaSlide } from '../presentation/duk.js'
import { kopplaInteraktion } from '../presentation/interaktion.js'
import { kopplaVerktyg } from '../presentation/verktygsrad.js'
import { skapaSorterare } from '../presentation/sorterare.js'
import { initieraKommentarer } from '../kontor/kommentarer.js'
import { bekräfta } from '../kontor/bekraftelse.js'

initieraAI({ app: 'ritning' })

const startvy = document.querySelector('#startvy')
const ritningslista = document.querySelector('#presentationslista')
const nyKnapp = document.querySelector('#ny-presentation')
const redigerareEl = document.querySelector('#redigerare')
const titelFalt = document.querySelector('#titel')
const sparatFalt = document.querySelector('#sparat')
const bildstatusEl = document.querySelector('#bildstatus')
const slidpanelKnapp = document.querySelector('#slidpanel-knapp')
const slidezoom = document.querySelector('#slidezoom')
const slidpanelEl = document.querySelector('.slidpanel')
const dukKolumnEl = document.querySelector('.duk-kolumn')
const sorterareEl = document.querySelector('#sorterare')
const sorterareKnapp = document.querySelector('#sorterare-knapp')
const pennaKnapp = document.querySelector('#penna-knapp')

const verktygsrad = document.querySelector('#verktygsrad')
const dukram = document.querySelector('#dukram')
const dukEl = document.querySelector('#duk')
const slidlista = document.querySelector('#slidlista')
const konflikt = document.querySelector('#konflikt')
const konfliktText = document.querySelector('#konflikt-text')
const laddaOm = document.querySelector('#ladda-om')
const presVisare = document.querySelector('#pres-visare')
const KLIENT = globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
const bilddialog = document.querySelector('#bilddialog')
const bildsok = document.querySelector('#bildsok')
const bildlista = document.querySelector('#bildlista')
const formdialog = document.querySelector('#formdialog')
const formlista = document.querySelector('#formlista')

// Formbiblioteket. Rutorna ritas med dukens egna klasser, så paletten
// visar exakt den form som infogas.
const FORMBIBLIOTEK = [
  ['rektangel', 'Rektangel'],
  ['rundad-rektangel', 'Rundad'],
  ['ellips', 'Ellips'],
  ['triangel', 'Triangel'],
  ['romb', 'Romb'],
  ['hexagon', 'Hexagon'],
  ['parallellogram', 'Parallellogram'],
  ['chevron', 'Processteg'],
  ['plus', 'Plus'],
  ['stjärna', 'Stjärna'],
  ['pil', 'Pil'],
  ['dubbelpil', 'Dubbelpil'],
  ['linje', 'Linje'],
]

const besked = skapaBesked(document.querySelector('#besked'))

// Rutnätet ritas i duken och objekten fäster mot det. Valet sparas i
// webbläsaren, inte i ritningen: det är ett arbetsläge, inte innehåll.
const RUTNÄTSNYCKEL = 'ting-rita-rutnat'
const rutnätVal = document.querySelector('#rutnat')
let rutnätSteg = 0

function sättRutnät(steg) {
  rutnätSteg = [10, 20, 40].includes(Number(steg)) ? Number(steg) : 0
  if (rutnätVal) rutnätVal.value = String(rutnätSteg)
  dukEl.classList.toggle('rita-rutnat', rutnätSteg > 0)
  dukEl.style.setProperty('--rutnat', `${rutnätSteg || 20}px`)
  try {
    localStorage.setItem(RUTNÄTSNYCKEL, String(rutnätSteg))
  } catch {
    // Spärrad lagring: valet gäller då bara den öppna sidan.
  }
}

try {
  sättRutnät(localStorage.getItem(RUTNÄTSNYCKEL))
} catch {
  sättRutnät(0)
}
rutnätVal?.addEventListener('change', () => sättRutnät(rutnätVal.value))

let ritning = null
let modell = null
let duk = null
let interaktion = null
let verktyg = null
let sorterare = null
let autosparning = null
let index = 0
let bildsokTimer = null
let thumbsTimer = null
let zoomFaktor = 1
let kommentarer = null
let pennaAktiv = false
let ritarStråk = null

function klockslag(iso) {
  if (!iso) return '–'
  return new Intl.DateTimeFormat('sv-SE', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

function datum(iso) {
  if (!iso) return ''
  return new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))
}

kommentarer = initieraKommentarer({
  svar: true,
  hämta: () => modell?.data().kommentarer ?? [],
  läggTill: (text, extra = {}) => {
    const sida = modell?.data().slides[index]
    // Ett svar hör till sin tråd, inte till den sida man råkar stå på.
    const mal = extra.svarPa || !sida
      ? null
      : { slideId: sida.id, ...(duk?.valtId() ? { elementId: duk.valtId() } : {}) }
    if (modell?.läggTillKommentar(text, { ...extra, mal })) påÄndring('struktur')
  },
  lös: (id, lost) => {
    modell?.sättKommentarLöst(id, lost)
    påÄndring('struktur')
  },
  taBort: (id) => {
    modell?.taBortKommentar(id)
    påÄndring('struktur')
  },
})

function setStatus(text, fel = false) {
  sparatFalt.textContent = text
  sparatFalt.classList.toggle('fel', fel)
}

// --- Startvyn -------------------------------------------------------

async function visaStart() {
  startvy.hidden = false
  redigerareEl.hidden = true
  verktygsrad.hidden = true
  titelFalt.hidden = true
  document.title = 'Rita · ting'

  const { svar, data } = await api('/api/ritningar')
  if (!svar.ok) {
    ritningslista.replaceChildren(Object.assign(document.createElement('p'), {
      className: 'tom-lista',
      textContent: 'Kunde inte läsa ritningslistan.',
    }))
    return
  }
  ritaRitningar(data.ritningar ?? [])
}

function ritaRitningar(lista) {
  ritningslista.replaceChildren()
  if (!lista.length) {
    ritningslista.append(Object.assign(document.createElement('p'), {
      className: 'tom-lista',
      textContent: 'Inga ritningar än.',
    }))
    return
  }

  for (const post of lista) {
    const rad = document.createElement('div')
    rad.className = 'presentationsrad'

    const namn = document.createElement('button')
    namn.type = 'button'
    namn.className = 'presentationsrad-namn'
    namn.textContent = post.titel || 'Namnlös'
    namn.addEventListener('click', () => {
      window.location.href = `/rita?id=${encodeURIComponent(post.id)}`
    })

    const meta = document.createElement('span')
    meta.className = 'presentationsrad-meta'
    meta.textContent = `${post.antalSidor ?? 0} sidor · ${datum(post.andrad)}`

    const bort = document.createElement('button')
    bort.type = 'button'
    bort.className = 'knapp-liten farlig'
    bort.textContent = 'Ta bort'
    bort.addEventListener('click', async () => {
      const ok = await bekräfta({ titel: 'Ta bort ritning', text: `Ta bort "${post.titel || 'Namnlös'}"?` })
      if (!ok) return
      const resultat = await api(`/api/ritningar/${post.id}`, { method: 'DELETE' })
      if (!resultat.svar.ok) {
        besked.visa(resultat.data?.fel ?? 'Kunde inte ta bort ritningen.')
        return
      }
      await visaStart()
    })

    rad.append(namn, meta, bort)
    ritningslista.append(rad)
  }
}

const storleksdialog = document.querySelector('#storleksdialog')
const storlekFormatVal = document.querySelector('#storlek-format')
const storlekAnpassadRad = document.querySelector('#storlek-anpassad-rad')
const storlekBredd = document.querySelector('#storlek-bredd')
const storlekHojd = document.querySelector('#storlek-hojd')

function visaStorleksfält() {
  const standard = storlekFormatVal.value !== 'anpassad'
  storlekAnpassadRad.hidden = standard
  storlekBredd.disabled = standard
  storlekHojd.disabled = standard
}
storlekFormatVal.addEventListener('change', visaStorleksfält)

async function nyRitning() {
  if (!storleksdialog) return skapaRitningMedStorlek(null)
  storlekFormatVal.value = '960x540'
  visaStorleksfält()
  storleksdialog.showModal()
}

storleksdialog?.addEventListener('close', () => {
  if (storleksdialog.returnValue !== 'ok') return
  let storlek = null
  if (storlekFormatVal.value === 'anpassad') {
    storlek = { bredd: Number(storlekBredd.value) || 960, hojd: Number(storlekHojd.value) || 540 }
  } else {
    const [bredd, hojd] = storlekFormatVal.value.split('x').map(Number)
    storlek = { bredd, hojd }
  }
  skapaRitningMedStorlek(storlek)
})

async function skapaRitningMedStorlek(storlek) {
  const { svar, data } = await api('/api/ritningar', jsonKropp({ titel: '', ...(storlek ? { storlek } : {}) }, 'POST'))
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Kunde inte skapa ritningen.')
    return
  }
  window.location.href = `/rita?id=${encodeURIComponent(data.id)}`
}

// --- Redigeraren ----------------------------------------------------

let gränsvarningVisad = false

function påÄndring(typ = 'struktur') {
  const data = modell?.data()
  if (data && (data.slides.length > 200 || data.slides.some((sida) => (sida.element?.length ?? 0) > 1000))) {
    if (!gränsvarningVisad) {
      gränsvarningVisad = true
      besked.visa('Ritningen är större än ting kan spara (200 sidor eller 1000 element per sida). Ta bort något innan du fortsätter.')
    }
    return
  }
  autosparning?.schemalägg()
  if (typ === 'struktur') {
    const sida = modell.slide(index)
    if (sida?.kopplingar?.length) {
      const idn = new Set(sida.element.map(el => el.id))
      sida.kopplingar = sida.kopplingar.filter(par => par.every(id => idn.has(id)))
    }
  }
  if (typ === 'drag') ritaKopplingar(dukEl, modell.slide(index))
  if (typ === 'text' || typ === 'drag') {
    schemaläggThumbs()
    verktyg?.uppdatera()
    return
  }
  if (typ === 'drag-slut') {
    ritaSlidlista()
    return
  }
  ritaAllt()
}

function schemaläggThumbs() {
  clearTimeout(thumbsTimer)
  thumbsTimer = setTimeout(() => ritaSlidlista(), 500)
}

function skalaFörDuk() {
  const data = modell.data()
  const rekt = dukram.getBoundingClientRect()
  return Math.max(
    0.15,
    Math.min(
      (rekt.width - 40) / data.storlek.bredd,
      (rekt.height - 40) / data.storlek.hojd,
    ) * zoomFaktor,
  )
}

let zoomTimer = null

function anpassaZoom() {
  if (!modell) return
  dukEl.style.zoom = String(skalaFörDuk())
}

window.addEventListener('resize', () => {
  clearTimeout(zoomTimer)
  zoomTimer = setTimeout(anpassaZoom, 80)
})

function ritaAllt({ endastVal = false } = {}) {
  if (!modell) return
  const data = modell.data()
  if (!data.slides[index]) {
    index = data.slides.length - 1
    duk.avmarkera()
  }
  titelFalt.value = data.titel ?? ''
  const sida = modell.slide(index)
  const valda = new Set(duk.valda())
  if (sida.element.some(el => valda.has(el.id) && !redigerbar(sida, el))) duk.avmarkera()
  duk.rita(index)
  uppdateraKopplingsknapp()
  dukEl.style.zoom = String(skalaFörDuk())
  if (bildstatusEl) {
    bildstatusEl.textContent = `Sida ${index + 1}/${data.slides.length}`
  }
  if (endastVal) markeraAktivMiniatyr()
  else ritaSlidlista()
  document.title = `${data.titel || 'Namnlös'} · Rita · ting`
  verktyg?.uppdatera()
}

function markeraAktivMiniatyr() {
  for (const knapp of slidlista.children) {
    knapp.classList.toggle('aktiv', Number(knapp.dataset.index) === index)
  }
}

function ritaSlidlista() {
  if (!modell) return
  const data = modell.data()
  const skala = Math.min(0.14, 134 / data.storlek.bredd, 76 / data.storlek.hojd)
  slidlista.replaceChildren()

  for (const [i, sida] of data.slides.entries()) {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.className = `slid${i === index ? ' aktiv' : ''}`
    knapp.dataset.index = String(i)

    const nummer = document.createElement('span')
    nummer.className = 'slid-nummer'
    nummer.textContent = `Sida ${i + 1}`

    const thumb = document.createElement('div')
    thumb.className = 'slid-thumb'
    thumb.style.width = `${data.storlek.bredd * skala}px`
    thumb.style.height = `${data.storlek.hojd * skala}px`
    const stage = document.createElement('div')
    ritaSlide(stage, sida, data.storlek, null, { miniatyr: true })
    stage.style.transform = `scale(${skala})`
    thumb.append(stage)

    knapp.append(nummer, thumb)
    knapp.addEventListener('click', () => {
      index = i
      duk.avmarkera()
      ritaAllt({ endastVal: true })
    })
    slidlista.append(knapp)
  }
}

async function öppna(id) {
  const { svar, data } = await api(`/api/ritningar/${encodeURIComponent(id)}`)
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Ritningen finns inte.')
    return visaStart()
  }

  // skapaModell/ritaSlide förväntar sig en presentations-liknande form med
  // "slides" — ritningens data kallas "sidor" i API:t men delar annars
  // exakt samma elementmodell, så vi mappar bara fältnamnet här.
  ritning = data
  modell = skapaModell({ ...data, slides: data.sidor })
  index = 0

  duk = skapaDuk({
    stage: dukEl,
    modell,
    påVälj: () => {
      verktyg?.uppdatera()
      uppdateraKopplingsknapp()
    },
    påÄndra: (typ) => påÄndring(typ),
  })

  kopplaMarkering(dukEl, duk, flyttaValda)
  interaktion = kopplaInteraktion({
    stage: dukEl,
    modell,
    duk,
    index: () => index,
    påÄndra: (typ) => påÄndring(typ),
    rutnät: () => rutnätSteg,
  })

  verktyg = kopplaVerktyg({
    rot: verktygsrad,
    modell,
    duk,
    index: () => index,
    påÄndra: (typ) => påÄndring(typ),
    påBesked: (text) => besked.visa(text),
    påBytBild: (nytt) => {
      index = nytt
      duk.avmarkera()
      ritaAllt()
    },
    påBild: () => öppnaBildDialog(),
  })

  sorterare = skapaSorterare({
    rot: sorterareEl,
    påVäljBild: (i) => {
      index = i
      duk.avmarkera()
      stängSorterare()
    },
    påFlytta: (från, till) => {
      const ny = modell.flyttaSlideTill(från, till)
      if (index === från) index = ny
      else if (från < index && index <= till) index -= 1
      else if (till <= index && index < från) index += 1
      påÄndring('struktur')
      sorterare.rita(modell.data())
    },
  })

  autosparning = skapaAutosparning({
    varnaVidOmladdning: true,
    data: () => {
      const json = modell.tillJson()
      json.titel = titelFalt.value.trim()
      json.sidor = json.slides
      delete json.slides
      delete json.tema
      return json
    },
    spara: (json, slutspara) => api(`/api/ritningar/${ritning.id}`, { slutspara, ...jsonKropp({ ...json, version: ritning.version }) }),
    påStatus: (status) => {
      if (status.typ === 'sparar') {
        setStatus('Sparar…')
      } else if (status.typ === 'sparat') {
        modell.sättVersion(status.data.version)
        ritning.version = status.data.version
        if (autosparning.harVäntande()) return
        setStatus(`Sparat ${klockslag(status.data.andrad)}`)
      } else if (status.typ === 'konflikt') {
        konflikt.hidden = false
        konfliktText.textContent =
          'Ritningen har ändrats i en annan flik. Ladda om för att fortsätta därifrån.'
        setStatus('Konflikt', true)
      } else if (status.typ === 'fel') {
        setStatus(`Kunde inte spara: ${status.fel.message}`, true)
      }
    },
  })

  ansultLiveStrom(id)

  startvy.hidden = true
  redigerareEl.hidden = false
  verktygsrad.hidden = false
  titelFalt.hidden = false
  titelFalt.value = data.titel ?? ''
  ritaAllt()
  kommentarer?.rita()
  setStatus('–')
}

// --- Live-närvaro och autouppdatering ---------------------------------

function ritaVisare(visare) {
  if (!presVisare) return
  const övriga = visare.filter((person) => person.klientId !== KLIENT)
  presVisare.replaceChildren(
    ...övriga.map((person) => {
      const el = document.createElement('span')
      el.className = 'dok-visare-person'
      el.style.setProperty('--visare-farg', person.farg || '#1a73e8')
      el.textContent = person.initialer || '?'
      el.title = person.namn || 'Okänd'
      return el
    }),
  )
  presVisare.hidden = övriga.length === 0
}

function ansultLiveStrom(id) {
  let källa
  try {
    källa = new EventSource(`/api/ritningar/${encodeURIComponent(id)}/strom?klient=${encodeURIComponent(KLIENT)}`)
  } catch {
    return
  }
  källa.addEventListener('valkommen', (e) => {
    try {
      ritaVisare(JSON.parse(e.data).visare ?? [])
    } catch {
      // Trasig payload - ignorera.
    }
  })
  källa.addEventListener('visare', (e) => {
    try {
      ritaVisare(JSON.parse(e.data).visare ?? [])
    } catch {
      // Trasig payload - ignorera.
    }
  })
  källa.addEventListener('sparat', (e) => {
    let payload
    try {
      payload = JSON.parse(e.data)
    } catch {
      return
    }
    if (!Number.isInteger(payload.version)) return
    // Även den egna sparningen aviseras, ibland långt före HTTP-svaret.
    autosparning.inväntaKö().then(() => hanteraFjärrSparat(payload))
  })
}

function hanteraFjärrSparat(payload) {
  if (!ritning || payload.version <= ritning.version) return
  if (autosparning?.harVäntande() || autosparning?.ärKonflikt()) {
    konflikt.hidden = false
    konfliktText.textContent =
      'Ritningen har ändrats av någon annan. Ladda om för att fortsätta därifrån.'
    setStatus('Konflikt', true)
    return
  }
  window.location.reload()
}

// --- Bilder från Drive ----------------------------------------------

let bildsökning = 0

async function fyllBilder(text = '') {
  const omgång = ++bildsökning
  bildlista.replaceChildren(Object.assign(document.createElement('p'), {
    className: 'tom-lista',
    textContent: 'Läser bilder…',
  }))

  const { svar, data } = await api(
    text ? `/api/drive/sok?q=${encodeURIComponent(text)}` : '/api/drive',
  )
  if (omgång !== bildsökning) return
  if (!svar.ok) {
    bildlista.replaceChildren(Object.assign(document.createElement('p'), {
      className: 'tom-lista',
      textContent: 'Kunde inte läsa Drive.',
    }))
    return
  }

  const poster = (data.objekt ?? []).filter(
    (post) => post.slag === 'binar' && (post.mime ?? '').startsWith('image/') && post.mime !== 'image/svg+xml',
  )

  bildlista.replaceChildren()
  if (!poster.length) {
    bildlista.append(Object.assign(document.createElement('p'), {
      className: 'tom-lista',
      textContent: 'Inga bilder i Drive.',
    }))
    return
  }

  for (const post of poster) {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    const bild = document.createElement('img')
    bild.src = `/api/drive/objekt/${post.id}/innehall`
    bild.alt = ''
    bild.loading = 'lazy'
    const namn = document.createElement('span')
    namn.textContent = post.namn
    knapp.append(bild, namn)
    knapp.addEventListener('click', () => {
      bilddialog.close()
      infogaBild(post)
    })
    bildlista.append(knapp)
  }
}

function infogaForm(form) {
  const extra = form === 'linje'
    ? { form, bredd: 400, hojd: 40, fyllning: 'transparent', linje: { farg: '#202124', bredd: 3 } }
    : { form }
  const id = modell.läggTillElement(index, tomtElement('form', extra))
  if (id) duk.välj(id)
  påÄndring('struktur')
}

function öppnaFormbibliotek() {
  if (!modell) return
  if (!formlista.children.length) {
    for (const [form, namn] of FORMBIBLIOTEK) {
      const knapp = document.createElement('button')
      knapp.type = 'button'
      knapp.dataset.form = form
      const prov = document.createElement('span')
      prov.className = `formprov p-form p-form-${form}`
      prov.setAttribute('aria-hidden', 'true')
      if (form === 'ellips') prov.style.borderRadius = '50%'
      if (form === 'rundad-rektangel') prov.style.borderRadius = '6px'
      const etikett = document.createElement('span')
      etikett.textContent = namn
      knapp.append(prov, etikett)
      knapp.addEventListener('click', () => {
        formdialog.close()
        infogaForm(form)
      })
      formlista.append(knapp)
    }
  }
  if (!formdialog.open) formdialog.showModal()
}

function öppnaBildDialog() {
  clearTimeout(bildsokTimer)
  bildsok.value = ''
  if (!bilddialog.open) bilddialog.showModal()
  fyllBilder()
}

async function infogaBild(post) {
  let bredd = 480
  let hojd = 320
  const bild = new Image()
  bild.src = `/api/drive/objekt/${post.id}/innehall`
  await new Promise((klar) => {
    bild.onload = klar
    bild.onerror = klar
  })
  if (bild.naturalWidth && bild.naturalHeight) {
    const skala = Math.min(1, 640 / bild.naturalWidth, 400 / bild.naturalHeight)
    bredd = Math.max(1, Math.round(bild.naturalWidth * skala))
    hojd = Math.max(1, Math.round(bild.naturalHeight * skala))
  }

  const id = modell.läggTillElement(index, tomtElement('bild', {
    fil: post.id,
    bredd,
    hojd,
    x: Math.round((modell.data().storlek.bredd - bredd) / 2),
    y: Math.round((modell.data().storlek.hojd - hojd) / 2),
    text: post.namn,
  }))
  if (id) duk.välj(id)
  påÄndring('struktur')
}

bildsok.addEventListener('input', () => {
  bildsökning++
  clearTimeout(bildsokTimer)
  bildsokTimer = setTimeout(() => fyllBilder(bildsok.value.trim()), 250)
})

// --- Frihandspenna ----------------------------------------------------
//
// Pekarhändelser på duken fångas HÄR, innan kopplaInteraktion() binder sina
// egna lyssnare på samma element — i pennläge stoppas händelsen med
// stopImmediatePropagation() så att markering/drag i interaktion.js aldrig
// ser den, annars släpps den igenom oförändrad till interaktion.js.

function duktTillProcent(händelse) {
  const rekt = dukEl.getBoundingClientRect()
  return {
    x: (händelse.clientX - rekt.left) / rekt.width,
    y: (händelse.clientY - rekt.top) / rekt.height,
  }
}

function sättPennaAktiv(aktiv) {
  pennaAktiv = aktiv
  pennaKnapp?.setAttribute('aria-pressed', String(aktiv))
  dukEl.classList.toggle('rita-pennlage', aktiv)
}

pennaKnapp?.addEventListener('click', () => sättPennaAktiv(!pennaAktiv))
document.querySelector('#formbibliotek-knapp')?.addEventListener('click', öppnaFormbibliotek)

function kopplaPenna() {
  dukEl.addEventListener('pointerdown', (händelse) => {
    if (!pennaAktiv || !modell) return
    händelse.stopImmediatePropagation()
    händelse.preventDefault()
    duk.avmarkera()
    ritarStråk = [duktTillProcent(händelse)]
    dukEl.setPointerCapture?.(händelse.pointerId)

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 100 100')
    svg.setAttribute('preserveAspectRatio', 'none')
    svg.style.position = 'absolute'
    svg.style.inset = '0'
    svg.style.width = '100%'
    svg.style.height = '100%'
    svg.style.pointerEvents = 'none'
    const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline')
    polyline.setAttribute('class', 'rita-forhandsstrok')
    svg.append(polyline)
    dukEl.append(svg)
  })

  dukEl.addEventListener('pointermove', (händelse) => {
    if (!pennaAktiv || !ritarStråk) return
    händelse.stopImmediatePropagation()
    ritarStråk.push(duktTillProcent(händelse))
    // Rita en levande förhandsvisning direkt i SVG:n medan man drar, utan
    // att gå via modellen för varje punkt (för tungt i stora drag).
    const förhand = dukEl.querySelector('.rita-forhandsstrok')
    if (förhand) {
      förhand.setAttribute(
        'points',
        ritarStråk.map((p) => `${p.x * 100},${p.y * 100}`).join(' '),
      )
    }
  }, true)

  dukEl.addEventListener('pointerup', (händelse) => {
    if (!pennaAktiv || !ritarStråk) return
    händelse.stopImmediatePropagation()
    const punkter = ritarStråk
    ritarStråk = null
    dukEl.querySelector('.rita-forhandsstrok')?.closest('svg')?.remove()
    if (punkter.length < 2) return

    const minX = Math.min(...punkter.map((p) => p.x))
    const maxX = Math.max(...punkter.map((p) => p.x))
    const minY = Math.min(...punkter.map((p) => p.y))
    const maxY = Math.max(...punkter.map((p) => p.y))
    const data = modell.data()
    const x = Math.round(minX * data.storlek.bredd)
    const y = Math.round(minY * data.storlek.hojd)
    const bredd = Math.max(4, Math.round((maxX - minX) * data.storlek.bredd))
    const hojd = Math.max(4, Math.round((maxY - minY) * data.storlek.hojd))
    const relativa = punkter.map((p) => ({
      x: maxX > minX ? (p.x - minX) / (maxX - minX) : 0.5,
      y: maxY > minY ? (p.y - minY) / (maxY - minY) : 0.5,
    }))

    const id = modell.läggTillElement(index, tomtElement('frihand', {
      x, y, bredd, hojd, punkter: relativa,
    }))
    if (id) duk.välj(id)
    påÄndring('struktur')
  }, true)

  dukEl.addEventListener('pointercancel', () => {
    ritarStråk = null
    dukEl.querySelector('.rita-forhandsstrok')?.closest('svg')?.remove()
  }, true)
}

// --- Ångra, tangentbord och status ----------------------------------

const mått = document.querySelector('#matt')
const måttfält = mått.querySelectorAll('input')

function visaMått() {
  const element = modell.slide(index).element.find(el => el.id === duk.valtId())
  if (!element || duk.valda().length !== 1) {
    besked.visa('Markera ett objekt för att ange position och storlek.')
    return
  }
  for (const fält of måttfält) {
    fält.value = Math.round((element[fält.name] ?? 0) * 10) / 10
  }
  mått.querySelector('#fastpunkt').value = element.fastpunkt ?? ''
  mått.showModal()
}

document.querySelector('#matt-avbryt').addEventListener('click', () => mått.close())
mått.addEventListener('submit', () => {
  const nya = Object.fromEntries([...måttfält].map(fält => [fält.name, fält.valueAsNumber]))
  nya.fastpunkt = mått.querySelector('#fastpunkt').value
  modell.uppdateraElement(index, duk.valtId(), nya)
  påÄndring('struktur')
})

function flyttaValda(dx, dy, grupp) {
  const valda = new Set(duk.valda())
  for (const el of modell.slide(index).element) {
    if (!valda.has(el.id)) continue
    const x = el.x + dx
    const y = el.y + dy
    modell.uppdateraElement(index, el.id, { x, y }, grupp)
    duk.flyttaElement(el.id, x, y)
  }
  påÄndring('drag')
}

const lager = document.querySelector('#lager')
const placering = document.querySelector('#placering')
const underlagsval = document.querySelector('#underlagsval')
for (const id of MELLANLAGER.toReversed()) {
  const rad = underlagsval.cloneNode(true)
  rad.removeAttribute('id')
  rad.firstChild.textContent = 'Lager ' + id.at(-1)
  rad.querySelector('select').id = id
  underlagsval.before(rad)
}
const lagerval = lager.querySelectorAll('select:not(#placering)')

function visaLager() {
  placering.value = ''
  placering.disabled = !duk.valda().length
  for (const val of lagerval) val.value = modell.slide(index)[val.id] ?? ''
  lager.showModal()
}

lager.addEventListener('submit', e => {
  if (e.submitter.value !== 'ok') return
  const valda = new Set(duk.valda())
  modell.ändraSida(index, sida => {
    for (const val of lagerval) sida[val.id] = val.value
    if (!placering.value) return
    for (const el of sida.element) {
      if (!valda.has(el.id)) continue
      el.underlag = placering.value === 'underlag'
      if (MELLANLAGER.includes(placering.value)) el.lager = placering.value
      else delete el.lager
    }
  })
  påÄndring()
})

function valdKoppling() {
  const [a, b] = duk.valda()
  return modell.slide(index).kopplingar?.find(par => par.includes(a) && par.includes(b))
}

function uppdateraKopplingsknapp() {
  document.querySelector('[data-kommando="koppla"]').textContent =
    duk.valda().length === 2 && valdKoppling() ? 'Ta bort koppling' : 'Koppla ihop två objekt'
}

function koppla() {
  const valda = duk.valda()
  if (valda.length !== 2) return besked.visa('Dra en ram runt två objekt eller välj dem med Skift.')
  const befintlig = valdKoppling()
  if (!befintlig && modell.slide(index).kopplingar?.length >= 1000) return besked.visa('Högst 1000 kopplingar per sida.')
  modell.ändraSida(index, sida => {
    sida.kopplingar ??= []
    if (befintlig) sida.kopplingar = sida.kopplingar.filter(par => par !== befintlig)
    else sida.kopplingar.push(valda)
  })
  påÄndring()
}

function markeraAlla() {
  sättPennaAktiv(false)
  const sida = modell.slide(index)
  duk.väljFlera(sida.element.filter(el => redigerbar(sida, el)).map(el => el.id))
}

function ångra() {
  if (modell?.ångra()) {
    duk.avmarkera()
    ritaAllt()
    autosparning?.schemalägg()
  }
}

function görOm() {
  if (modell?.görOm()) {
    duk.avmarkera()
    ritaAllt()
    autosparning?.schemalägg()
  }
}

async function taBortRitning() {
  if (!ritning) return
  const ok = await bekräfta({
    titel: 'Ta bort ritning',
    text: `Ta bort "${titelFalt.value.trim() || 'Namnlös'}"?`,
  })
  if (!ok) return
  const { svar, data } = await api(`/api/ritningar/${ritning.id}`, { method: 'DELETE' })
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Kunde inte ta bort ritningen.')
    return
  }
  window.location.href = '/rita'
}

function tryckKommando(kommando) {
  const knapp = verktygsrad.querySelector(`[data-kommando="${kommando}"]`)
  if (knapp && !knapp.disabled) knapp.click()
}

async function laddaNerPng() {
  if (!modell) return
  const data = modell.data()
  // En fristående SVG ärver inte sidans CSS. Rita i originalstorlek utan
  // urval och handtag och bädda in dukens stilar och eventuella bilder.
  const stage = ritaSlide(document.createElement('div'), data.slides[index], data.storlek, data.tema)
  const stil = document.createElement('style')
  const mall = document.querySelector('link[href$="/presentation/presentation.css"]').sheet
  stil.textContent = [...mall.cssRules]
    .filter(regel => regel.selectorText?.startsWith('.p-') || regel.selectorText === '.presentation-stage')
    .map(regel => regel.cssText).join('\n')
  stage.prepend(stil)
  try {
    for (const bild of stage.querySelectorAll('img')) {
      await bild.decode()
      const kopia = document.createElement('canvas')
      kopia.width = bild.naturalWidth
      kopia.height = bild.naturalHeight
      kopia.getContext('2d').drawImage(bild, 0, 0)
      bild.src = kopia.toDataURL()
    }
  } catch {
    besked.visa('Kunde inte läsa en bild i ritningen.')
    return
  }
  // Enkel rastrering utan externa beroenden: bygg om sidans DOM som en
  // SVG <foreignObject> och rita den på en <canvas> — fungerar för alla
  // element som redan renderas som HTML/CSS, precis det duken gör.
  const xml = new XMLSerializer().serializeToString(stage)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${data.storlek.bredd}" height="${data.storlek.hojd}">` +
    `<foreignObject width="100%" height="100%">${xml}</foreignObject></svg>`
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  const bild = new Image()
  await new Promise((klar, fel) => {
    bild.onload = klar
    bild.onerror = fel
    bild.src = url
  }).catch(() => null)
  const canvas = document.createElement('canvas')
  canvas.width = data.storlek.bredd
  canvas.height = data.storlek.hojd
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = data.slides[index]?.bakgrund ?? '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  try {
    ctx.drawImage(bild, 0, 0)
  } catch {
    besked.visa('Kunde inte exportera PNG (bilder från Drive blockerar rastreringen).')
    return
  }
  const a = document.createElement('a')
  a.href = canvas.toDataURL('image/png')
  a.download = `${titelFalt.value.trim() || 'ritning'}.png`
  document.body.append(a)
  a.click()
  a.remove()
}

async function laddaNerOdg() {
  await autosparning.vänta()
  if (autosparning.harVäntande() || autosparning.ärKonflikt()) return besked.visa('Spara ritningen före export.')
  try {
    const svar = await fetch('/api/ritningar/' + ritning.id + '/odg')
    if (!svar.ok) throw new Error()
    const länk = document.createElement('a')
    länk.href = URL.createObjectURL(await svar.blob())
    länk.download = (titelFalt.value.trim() || 'ritning') + '.odg'
    länk.click()
    setTimeout(() => URL.revokeObjectURL(länk.href), 10000)
  } catch {
    besked.visa('Kunde inte exportera ODG. Kontrollera anslutningen och ritningens bilder.')
  }
}

async function laddaNerSvg() {
  if (!modell) return
  const data = modell.data()
  try {
    const svg = await ritningTillSvg(data.slides[index], data.storlek, data.tema)
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${titelFalt.value.trim() || 'ritning'}.svg`
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    besked.visa('SVG-filen är hämtad.')
  } catch {
    besked.visa('Kunde inte skriva SVG-filen.')
  }
}

// --- Händelser ------------------------------------------------------

kopplaMeny(document)

const filvaljare = document.querySelector('#filvaljare')
filvaljare.addEventListener('change', async () => {
  const fil = filvaljare.files?.[0]
  filvaljare.value = ''
  if (!fil || filvaljare.disabled) return
  if (fil.size > 32 * 1024 ** 2) return besked.visa('Filen är för stor (högst 32 MiB).')
  filvaljare.disabled = true
  try {
    besked.visa('Importerar ritningen…')
    const { svar, data } = await api('/api/ritningar/import?namn=' + encodeURIComponent(fil.name), { method: 'POST', body: fil })
    if (!svar.ok) return besked.visa(data?.fel ?? 'Kunde inte läsa ritningen.')
    window.location.href = '/rita?id=' + encodeURIComponent(data.id)
  } catch {
    besked.visa('Kunde inte importera ritningen. Kontrollera anslutningen.')
  } finally {
    filvaljare.disabled = false
  }
})

nyKnapp.addEventListener('click', nyRitning)
laddaOm.addEventListener('click', () => window.location.reload())

titelFalt.addEventListener('input', () => {
  if (!modell) return
  modell.sättTitel(titelFalt.value)
  påÄndring('text')
})

slidezoom?.addEventListener('change', () => {
  zoomFaktor = Number(slidezoom.value) || 1
  ritaAllt()
})

slidpanelKnapp?.addEventListener('click', () => {
  const dold = slidpanelEl.hidden
  slidpanelEl.hidden = !dold
  redigerareEl.classList.toggle('utan-slidpanel', !dold)
  ritaAllt()
})

function öppnaSorterare() {
  if (!modell || !sorterareEl) return
  slidpanelEl.hidden = true
  if (dukKolumnEl) dukKolumnEl.hidden = true
  sorterareEl.hidden = false
  sorterare?.rita(modell.data())
}

function stängSorterare() {
  if (!sorterareEl || sorterareEl.hidden) return
  sorterareEl.hidden = true
  slidpanelEl.hidden = redigerareEl.classList.contains('utan-slidpanel')
  if (dukKolumnEl) dukKolumnEl.hidden = false
  ritaAllt()
}

function växlaSorterare() {
  if (sorterareEl?.hidden === false) stängSorterare()
  else öppnaSorterare()
}

sorterareKnapp?.addEventListener('click', växlaSorterare)

document.addEventListener('keydown', (händelse) => {
  if (!modell || document.querySelector('dialog[open]')) return
  const ctrl = händelse.ctrlKey || händelse.metaKey
  const iFält = Boolean(
    händelse.target.closest?.('input, textarea, select, [contenteditable="true"]'),
  )

  if (iFält) {
    if (ctrl && händelse.key.toLowerCase() === 's') {
      händelse.preventDefault()
      autosparning?.sparaNu()
    }
    return
  }

  if (händelse.key === 'Escape' && pennaAktiv) {
    sättPennaAktiv(false)
    return
  }

  if (ctrl) {
    const tangent = händelse.key.toLowerCase()
    if (!händelse.shiftKey && tangent === 'a' && sorterareEl.hidden) {
      händelse.preventDefault()
      markeraAlla()
      return
    }
    if (!händelse.shiftKey && ['b', 'i', 'u'].includes(tangent) && duk?.valtId()) {
      händelse.preventDefault()
      const format = tangent === 'b' ? 'fet' : tangent === 'i' ? 'kursiv' : 'understruken'
      verktygsrad.querySelector(`[data-textformat="${format}"]`)?.click()
      return
    }
    if (!händelse.shiftKey && tangent === 'z') {
      händelse.preventDefault()
      ångra()
      return
    }
    if ((händelse.shiftKey && tangent === 'z') || tangent === 'y') {
      händelse.preventDefault()
      görOm()
      return
    }
    if (tangent === 's') {
      händelse.preventDefault()
      autosparning?.sparaNu()
      return
    }
  }

  const valt = duk?.valtId()
  if (!valt) {
    if (händelse.key === 'PageDown' && index < modell.data().slides.length - 1) {
      index += 1
      ritaAllt({ endastVal: true })
    } else if (händelse.key === 'PageUp' && index > 0) {
      index -= 1
      ritaAllt({ endastVal: true })
    }
    return
  }

  if (händelse.key === 'Delete' || händelse.key === 'Backspace') {
    händelse.preventDefault()
    const valda = duk.valda?.() ?? (valt ? [valt] : [])
    for (const id of valda) modell.taBortElement(index, id)
    duk.avmarkera()
    påÄndring('struktur')
    return
  }

  if (händelse.key === 'Escape') {
    duk.avmarkera()
    verktyg?.uppdatera()
    return
  }

  if (händelse.key === 'Enter') {
    const element = modell.data().slides[index]?.element.find((del) => del.id === valt)
    if (element?.typ === 'text') {
      händelse.preventDefault()
      duk.börjaRedigera(valt)
    }
    return
  }

  const steg = händelse.shiftKey ? 10 : 1
  const riktning = {
    ArrowLeft: [-steg, 0],
    ArrowRight: [steg, 0],
    ArrowUp: [0, -steg],
    ArrowDown: [0, steg],
  }[händelse.key]
  if (riktning) {
    händelse.preventDefault()
    flyttaValda(...riktning, `tangent:${duk.valda().join(',')}`)
  }
})

document.addEventListener('click', (händelse) => {
  const knapp = händelse.target.closest('[data-kommando]')
  if (!knapp) return
  if (knapp.closest('#verktygsrad')) return
  const kommando = knapp.dataset.kommando
  if (kommando === 'importera') return filvaljare.click()
  if (!modell && !['ny', 'stang'].includes(kommando)) {
    besked.visa('Öppna en ritning först.')
    return
  }

  if (kommando === 'ny') nyRitning()
  else if (kommando === 'formbibliotek') öppnaFormbibliotek()
  else if (kommando === 'matt') visaMått()
  else if (kommando === 'koppla') koppla()
  else if (kommando === 'lager') visaLager()
  else if (kommando === 'markera-alla') {
    stängSorterare()
    markeraAlla()
  } else if (kommando === 'ladda-ner') laddaNerPng()
  else if (kommando === 'ladda-ner-odg') laddaNerOdg()
  else if (kommando === 'ladda-ner-svg') laddaNerSvg()
  else if (kommando === 'ta-bort') taBortRitning()
  else if (kommando === 'stang') window.location.href = '/'
  else if (kommando === 'helskarm') växlaHelskärm()
  else if (kommando === 'sorterare') växlaSorterare()
  else tryckKommando(kommando)
})

function växlaHelskärm() {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen()
}

const id = new URLSearchParams(window.location.search).get('id')
if (id) {
  kopplaPenna()
  öppna(id).catch((fel) => {
    console.error(fel)
    besked.visa('Kunde inte öppna ritningen.')
    visaStart()
  })
} else {
  visaStart().catch((fel) => {
    console.error(fel)
    besked.visa('Kunde inte läsa ritningslistan.')
  })
}
