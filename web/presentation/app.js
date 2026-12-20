import '../film.js'
import { mallar, skapaFrånMall } from './mallar.js'
import { api, jsonKropp } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { kopplaMeny } from '../kontor/meny.js'
import { skapaBesked } from '../kontor/besked.js'
import { skapaAutosparning } from '../kontor/autosparning.js'
import { skapaModell, tomtElement } from './modell.js'
import { skapaDuk, ritaSlide } from './duk.js'
import { redigerbar, ritaKopplingar } from '../rita/lager.js'
import { öppnaObjekt } from './objekt.js'
import { kopplaInteraktion } from './interaktion.js'
import { kopplaVerktyg } from './verktygsrad.js'
import { startaVisning } from './visning.js'
import { sökBilder } from './sok.js'
import { skapaSorterare } from './sorterare.js'
import { öppnaPresentatörsvy } from './presentator.js'
import { initieraKommentarer } from '../kontor/kommentarer.js'
import { bekräfta } from '../kontor/bekraftelse.js'

initieraAI({ app: 'presentation' })

const startvy = document.querySelector('#startvy')
const presentationslista = document.querySelector('#presentationslista')
const nyKnapp = document.querySelector('#ny-presentation')
const redigerareEl = document.querySelector('#redigerare')
const titelFalt = document.querySelector('#titel')
const sparatFalt = document.querySelector('#sparat')
const bildstatusEl = document.querySelector('#bildstatus')
const layoutstatusEl = document.querySelector('#layoutstatus')
const temaPanel = document.querySelector('#temapanel')
const temaLista = document.querySelector('#tema-lista')
const temaKnapp = document.querySelector('#tema-knapp')
const temaStang = document.querySelector('#tema-stang')
const slidpanelKnapp = document.querySelector('#slidpanel-knapp')
const slidezoom = document.querySelector('#slidezoom')
const anteckningsbarFalt = document.querySelector('#anteckningsbar-falt')

// anteckningsbarFalt är ett enradigt <input> — webbläsaren klipper tyst bort
// \n ur .value när ett flerstyckestexten tilldelas. Visa då bara en platt
// förhandsvisning och lås fältet, så att en trivial redigering där inte av
// misstag skriver tillbaka den plattade texten och tar bort styckeindelningen.
function synkaAnteckningsbarFalt(text) {
  if (!anteckningsbarFalt) return
  const flerStycken = text.includes('\n')
  anteckningsbarFalt.value = flerStycken ? text.replace(/\n+/g, ' ') : text
  anteckningsbarFalt.readOnly = flerStycken
  anteckningsbarFalt.title = flerStycken
    ? 'Flera stycken — öppna anteckningspanelen för att redigera.'
    : ''
}
const slidpanelEl = document.querySelector('.slidpanel')
const sorterareEl = document.querySelector('#sorterare')
const sorterareKnapp = document.querySelector('#sorterare-knapp')

const TEMAN = [
  { namn: 'Enkel ljus', typsnitt: 'Liberation Sans', farger: { bakgrund: '#ffffff', text: '#202124', accent: '#1a73e8' } },
  { namn: 'Varm', typsnitt: 'Georgia', farger: { bakgrund: '#fdf7ee', text: '#3b2f27', accent: '#a3523b' } },
  { namn: 'Mörk', typsnitt: 'Liberation Sans', farger: { bakgrund: '#202124', text: '#f1f3f4', accent: '#8ab4f8' } },
  { namn: 'Skog', typsnitt: 'Liberation Serif', farger: { bakgrund: '#eef4ea', text: '#243b2a', accent: '#2e7d4f' } },
  { namn: 'Hav', typsnitt: 'Liberation Sans', farger: { bakgrund: '#eaf4f6', text: '#0b3b42', accent: '#007b83' } },
  { namn: 'Solnedgång', typsnitt: 'Georgia', farger: { bakgrund: '#fff4e6', text: '#5c2e0a', accent: '#f29900' } },
  { namn: 'Lavendel', typsnitt: 'Liberation Serif', farger: { bakgrund: '#f5eefb', text: '#3a2a4d', accent: '#9334e6' } },
  { namn: 'Skiffer', typsnitt: 'Liberation Sans', farger: { bakgrund: '#eceff1', text: '#263238', accent: '#5f6368' } },
]
const verktygsrad = document.querySelector('#verktygsrad')
const dukram = document.querySelector('#dukram')
const dukEl = document.querySelector('#duk')
const slidlista = document.querySelector('#slidlista')
const anteckningar = document.querySelector('#anteckningar')
const konflikt = document.querySelector('#konflikt')
const konfliktText = document.querySelector('#konflikt-text')
const laddaOm = document.querySelector('#ladda-om')
const presVisare = document.querySelector('#pres-visare')
const KLIENT = globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
const bilddialog = document.querySelector('#bilddialog')
const bildsok = document.querySelector('#bildsok')
const bildlista = document.querySelector('#bildlista')
const mediadialog = document.querySelector('#mediadialog')
const mediasok = document.querySelector('#mediasok')
const medialista = document.querySelector('#medialista')
const handoutdialog = document.querySelector('#handoutdialog')
const handoutrutnat = document.querySelector('#handoutrutnat')
const handoutSkrivUt = document.querySelector('#handout-skriv-ut')
const handoutLayout = document.querySelector('#handout-layout')
const handoutAnteckningar = document.querySelector('#handout-anteckningar')
const handoutStatus = document.querySelector('#handout-status')
// Pappersformatet måste sättas via @page, som varken går att styra med en
// klass eller med ett style-attribut. Sidans CSP (style-src 'self')
// blockerar dessutom en egen <style>-tagg, så regeln skrivs med
// insertRule i det redan inlästa arket — CSSOM träffas inte av spärren.
let handoutRegel = -1

function sättUtskriftsformat(css) {
  const ark = document.querySelector('link[href$="/presentation/presentation.css"]')?.sheet
  if (!ark) return
  try {
    if (handoutRegel >= 0 && handoutRegel < ark.cssRules.length) ark.deleteRule(handoutRegel)
    handoutRegel = ark.insertRule(css, ark.cssRules.length)
  } catch {
    // Går inte regeln att skriva får utskriften webbläsarens standardformat.
  }
}

const tabelldialog = document.querySelector('#tabelldialog')
const tabellRader = document.querySelector('#tabell-rader')
const tabellKolumner = document.querySelector('#tabell-kolumner')
const filvaljare = document.querySelector('#filvaljare')

const besked = skapaBesked(document.querySelector('#besked'))

let presentation = null
let modell = null
let duk = null
let interaktion = null
let verktyg = null
let sorterare = null
let autosparning = null
let index = 0
let presentatörSession = null
let bildsokTimer = null
let mediasokTimer = null
let thumbsTimer = null
let zoomFaktor = 1
let kommentarer = null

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
    const slide = modell?.data().slides[index]
    // Ett svar hör till sin tråd, inte till den bild man råkar stå på.
    const mal = extra.svarPa || !slide
      ? null
      : { slideId: slide.id, ...(duk?.valtId() ? { elementId: duk.valtId() } : {}) }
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
  document.title = 'Presentation · ting'

  const { svar, data } = await api('/api/presentationer')
  if (!svar.ok || !data) {
    presentationslista.replaceChildren(Object.assign(document.createElement('p'), {
      className: 'tom-lista',
      textContent: 'Kunde inte läsa presentationslistan.',
    }))
    return
  }
  ritaPresentationer(data.presentationer ?? [])
}

function ritaPresentationer(lista) {
  presentationslista.replaceChildren()
  if (!lista.length) {
    presentationslista.append(Object.assign(document.createElement('p'), {
      className: 'tom-lista',
      textContent: 'Inga presentationer än.',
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
      window.location.href = `/presentation?id=${encodeURIComponent(post.id)}`
    })

    const meta = document.createElement('span')
    meta.className = 'presentationsrad-meta'
    meta.textContent = `${post.antalSlides ?? 0} bilder · ${datum(post.andrad)}`

    const bort = document.createElement('button')
    bort.type = 'button'
    bort.className = 'knapp-liten farlig'
    bort.textContent = 'Ta bort'
    bort.addEventListener('click', async () => {
      const ok = await bekräfta({ titel: 'Ta bort presentation', text: `Ta bort "${post.titel || 'Namnlös'}"?` })
      if (!ok) return
      const resultat = await api(`/api/presentationer/${post.id}`, { method: 'DELETE' })
      if (!resultat.svar.ok) {
        besked.visa(resultat.data?.fel ?? 'Kunde inte ta bort presentationen.')
        return
      }
      await visaStart()
    })

    rad.append(namn, meta, bort)
    presentationslista.append(rad)
  }
}

const mallval = document.querySelector('#presentation-mall')
const mallInnehåll = document.querySelector('#mall-innehall')
for (const mall of mallar) mallval.add(new Option(mall.namn, mall.namn))
function valdMall() {
  return mallar.find(mall => mall.namn === mallval.value)
}
mallval.addEventListener('change', () => {
  const mall = valdMall()
  mallInnehåll.hidden = !mall
  mallInnehåll.textContent = mall ? mall.bilder.map(([rubrik]) => rubrik).join(' · ') : ''
})

const storleksdialog = document.querySelector('#storleksdialog')
const storlekFormatVal = document.querySelector('#storlek-format')
const storlekAnpassadRad = document.querySelector('#storlek-anpassad-rad')
const storlekBredd = document.querySelector('#storlek-bredd')
const storlekHojd = document.querySelector('#storlek-hojd')

function uppdateraSpecialmått() {
  const standard = storlekFormatVal.value !== 'anpassad'
  storlekAnpassadRad.hidden = standard
  storlekBredd.disabled = standard
  storlekHojd.disabled = standard
}
storlekFormatVal.addEventListener('change', uppdateraSpecialmått)

function nyPresentation() {
  mallval.value = ''
  mallInnehåll.hidden = true
  storleksdialog.returnValue = ''
  storlekFormatVal.value = '960x540'
  uppdateraSpecialmått()
  storleksdialog.showModal()
}

storleksdialog.addEventListener('close', () => {
  if (storleksdialog.returnValue !== 'ok') return
  let storlek = null
  if (storlekFormatVal.value === 'anpassad') {
    storlek = { bredd: Number(storlekBredd.value) || 960, hojd: Number(storlekHojd.value) || 540 }
  } else {
    const [bredd, hojd] = storlekFormatVal.value.split('x').map(Number)
    storlek = { bredd, hojd }
  }
  skapaPresentationMedStorlek(storlek)
})

async function skapaPresentationMedStorlek(storlek) {
  const mall = valdMall()
  const utkast = mall ? skapaFrånMall(mall, storlek) : { titel: '' }
  const { svar, data } = await api('/api/presentationer', jsonKropp({ ...utkast, storlek }, 'POST'))
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Kunde inte skapa presentationen.')
    return
  }
  window.location.href = `/presentation?id=${encodeURIComponent(data.id)}`
}

// --- Redigeraren ----------------------------------------------------

let gränsvarningVisad = false

function påÄndring(typ = 'struktur') {
  const data = modell?.data()
  if (data && (data.slides.length > 200 || data.slides.some((slide) => (slide.element?.length ?? 0) > 1000))) {
    if (!gränsvarningVisad) {
      gränsvarningVisad = true
      besked.visa('Presentationen är större än ting kan spara (200 bilder eller 1000 element per bild). Ta bort något innan du fortsätter.')
    }
    return
  }
  autosparning?.schemalägg()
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

function ritaTeman() {
  if (!temaLista || !modell) return
  const nu = modell.data().tema ?? {}
  temaLista.replaceChildren()
  for (const tema of TEMAN) {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.className = 'tema-kort'
    const aktiv = JSON.stringify(nu.farger) === JSON.stringify(tema.farger) &&
      nu.typsnitt === tema.typsnitt
    if (aktiv) knapp.classList.add('aktiv')

    const förhands = document.createElement('div')
    förhands.className = 'tema-forhands'
    förhands.style.background = tema.farger.bakgrund
    förhands.style.color = tema.farger.text
    const rubrik = document.createElement('strong')
    rubrik.textContent = 'Rubrik'
    const prickar = document.createElement('span')
    for (const färg of [tema.farger.accent, tema.farger.text]) {
      const prick = document.createElement('i')
      prick.style.background = färg
      prickar.append(prick)
    }
    förhands.append(rubrik, prickar)

    const namn = document.createElement('span')
    namn.className = 'tema-namn'
    namn.textContent = tema.namn
    knapp.append(förhands, namn)
    knapp.addEventListener('click', () => {
      modell.sättTema({ typsnitt: tema.typsnitt, farger: tema.farger })
      påÄndring('struktur')
      ritaTeman()
    })
    temaLista.append(knapp)
  }
}

temaKnapp?.addEventListener('click', () => {
  temaPanel.hidden = !temaPanel.hidden
  if (!temaPanel.hidden) ritaTeman()
})
temaStang?.addEventListener('click', () => {
  temaPanel.hidden = true
})

const LAYOUT_ETIKETTER = {
  tom: 'Tom',
  titel: 'Titel',
  'titel-innehall': 'Titel och innehåll',
  'enbart-titel': 'Enbart titel',
  'tva-innehall': 'Två innehåll',
  'rubrik-bild': 'Rubrik och bild',
}

function layoutEtikett(layout) {
  return LAYOUT_ETIKETTER[layout] ?? 'Anpassad'
}

function ritaAllt({ endastVal = false } = {}) {
  if (!modell) return
  const data = modell.data()
  if (!data.slides[index]) {
    index = data.slides.length - 1
    duk.avmarkera()
  }
  titelFalt.value = data.titel ?? ''
  const bild = modell.slide(index)
  const valda = new Set(duk.valda())
  if (bild.element.some(el => valda.has(el.id) && !redigerbar(bild, el))) duk.avmarkera()
  duk.rita(index)
  dukEl.style.zoom = String(skalaFörDuk())
  if (bildstatusEl) {
    bildstatusEl.textContent = `Bild ${index + 1}/${data.slides.length}`
  }
  if (layoutstatusEl) {
    layoutstatusEl.textContent = `Layout: ${layoutEtikett(data.slides[index]?.layout)}`
  }
  // Byter man bara vilken bild som visas (ingen bild har lagts till, tagits
  // bort eller ändrats) räcker det att flytta aktiv-markeringen — att bygga
  // om alla upp till 200 miniatyrer på varje klick/piltangent är kännbart.
  if (endastVal) markeraAktivMiniatyr()
  else ritaSlidlista()
  if (!sorterareEl.hidden) sorterare?.rita(data)
  if (document.activeElement !== anteckningar) {
    anteckningar.value = data.slides[index]?.anteckningar ?? ''
  }
  if (anteckningsbarFalt && document.activeElement !== anteckningsbarFalt) {
    synkaAnteckningsbarFalt(data.slides[index]?.anteckningar ?? '')
  }
  document.title = `${data.titel || 'Namnlös'} · Presentation · ting`
  verktyg?.uppdatera()
  presentatörSession?.byt(index)
}

function växlaPresentatörsvy() {
  if (!modell) return
  if (presentatörSession && !presentatörSession.fönster.closed) {
    presentatörSession.stäng()
    presentatörSession = null
    return
  }
  presentatörSession = öppnaPresentatörsvy({ modell, index, visaBesked: (t) => besked.visa(t) })
}

function markeraAktivMiniatyr() {
  for (const knapp of slidlista.children) {
    knapp.classList.toggle('aktiv', Number(knapp.dataset.index) === index)
  }
}

function ritaSlidlista() {
  if (!modell) return
  const data = modell.data()
  const skala = 0.14
  slidlista.replaceChildren()

  for (const [i, slide] of data.slides.entries()) {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.className = `slid${i === index ? ' aktiv' : ''}`
    knapp.dataset.index = String(i)

    const nummer = document.createElement('span')
    nummer.className = 'slid-nummer'
    nummer.textContent = `Bild ${i + 1}`

    const thumb = document.createElement('div')
    thumb.className = 'slid-thumb'
    thumb.style.width = `${data.storlek.bredd * skala}px`
    thumb.style.height = `${data.storlek.hojd * skala}px`
    const stage = document.createElement('div')
    ritaSlide(stage, slide, data.storlek, data.tema, { miniatyr: true })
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
  const { svar, data } = await api(`/api/presentationer/${encodeURIComponent(id)}`)
  if (!svar.ok || !data) {
    besked.visa(data?.fel ?? (svar.ok ? 'Kunde inte läsa presentationen.' : 'Presentationen finns inte.'))
    return visaStart()
  }

  presentation = data
  modell = skapaModell(data)
  index = 0
  try {
    const sparatIndex = Number(sessionStorage.getItem(`ting-presentation-bild-${id}`))
    sessionStorage.removeItem(`ting-presentation-bild-${id}`)
    if (Number.isInteger(sparatIndex) && sparatIndex >= 0 && sparatIndex < (data.slides?.length ?? 0)) {
      index = sparatIndex
    }
  } catch {
    // sessionStorage kan vara otillgängligt (privat läge); strunta i det.
  }

  duk = skapaDuk({
    stage: dukEl,
    modell,
    påVälj: () => verktyg?.uppdatera(),
    påÄndra: (typ) => påÄndring(typ),
  })

  interaktion = kopplaInteraktion({
    stage: dukEl,
    modell,
    duk,
    index: () => index,
    påÄndra: (typ) => påÄndring(typ),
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
    påPresentera: () => {
      startaVisning({ modell, startIndex: index })
    },
    påBild: () => öppnaBildDialog(),
    påTabell: () => infogaTabell(),
    påMedia: () => öppnaMediaDialog(),
    påObjekt: () => öppnaObjekt({ modell, index, duk, påÄndra: påÄndring }),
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
    },
    påPlacera: (val, före, duplicera) => {
      const start = modell.placeraBilder(val, före, duplicera)
      if (start === null) return
      index = start
      duk.avmarkera()
      påÄndring('struktur')
      sorterare.fokusera(start)
    },
    påVisa: urval => startaVisning({ modell, urval }),
    påÖvergång: (val, typ) => {
      if (modell.sättÖvergångar(val, typ)) påÄndring('struktur')
    },
  })

  autosparning = skapaAutosparning({
    varnaVidOmladdning: true,
    data: () => {
      const json = modell.tillJson()
      json.titel = titelFalt.value.trim()
      return json
    },
    spara: (json, slutspara) => api(`/api/presentationer/${presentation.id}`, { slutspara, ...jsonKropp({ ...json, version: presentation.version }) }),
    påStatus: (status) => {
      if (status.typ === 'sparar') {
        setStatus('Sparar…')
      } else if (status.typ === 'sparat') {
        modell.sättVersion(status.data.version)
        presentation.version = status.data.version
        if (autosparning.harVäntande()) return
        setStatus(`Sparat ${klockslag(status.data.andrad)}`)
      } else if (status.typ === 'konflikt') {
        konflikt.hidden = false
        konfliktText.textContent =
          'Presentationen har ändrats i en annan flik. Ladda om för att fortsätta därifrån.'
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
    källa = new EventSource(`/api/presentationer/${encodeURIComponent(id)}/strom?klient=${encodeURIComponent(KLIENT)}`)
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
  if (!presentation || payload.version <= presentation.version) return
  if (autosparning?.harVäntande() || autosparning?.ärKonflikt()) {
    konflikt.hidden = false
    konfliktText.textContent =
      'Presentationen har ändrats av någon annan. Ladda om för att fortsätta därifrån.'
    setStatus('Konflikt', true)
    return
  }
  try {
    sessionStorage.setItem(`ting-presentation-bild-${presentation.id}`, String(index))
  } catch {
    // Strunta i det, bilden hoppar i värsta fall till första.
  }
  window.location.reload()
}

// --- Bilder från Drive ----------------------------------------------

// Varje sökning får ett eget nummer. Ett svar som kommer efter en nyare
// sökning kastas, annars kan ett långsamt svar måla över ett nyare.
let bildsökning = 0
let mediasökning = 0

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

function öppnaBildDialog() {
  bildsok.value = ''
  if (!bilddialog.open) bilddialog.showModal()
  fyllBilder()
}

function frågaDialog(dialog) {
  return new Promise((klar) => {
    const påStäng = () => {
      dialog.removeEventListener('close', påStäng)
      klar(dialog.returnValue === 'ok')
    }
    dialog.addEventListener('close', påStäng)
    dialog.returnValue = ''
    dialog.showModal()
  })
}

async function infogaTabell() {
  tabellRader.value = '3'
  tabellKolumner.value = '3'
  if (!(await frågaDialog(tabelldialog))) return

  const rader = Math.max(1, Math.min(30, Number(tabellRader.value) || 3))
  const kolumner = Math.max(1, Math.min(10, Number(tabellKolumner.value) || 3))
  const data = modell.data()
  const bredd = Math.round(data.storlek.bredd * 0.6)
  const hojd = Math.round(data.storlek.hojd * 0.4)
  const id = modell.läggTillElement(index, tomtElement('tabell', {
    rader: Array.from({ length: rader }, () =>
      Array.from({ length: kolumner }, () => ({ text: '' })),
    ),
    x: Math.round((data.storlek.bredd - bredd) / 2),
    y: Math.round((data.storlek.hojd - hojd) / 2),
    bredd,
    hojd,
  }))
  if (id) duk.välj(id)
  påÄndring('struktur')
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

// --- Video/ljud från Drive -------------------------------------------

async function fyllMedia(text = '') {
  const omgång = ++mediasökning
  medialista.replaceChildren(Object.assign(document.createElement('p'), {
    className: 'tom-lista',
    textContent: 'Läser filer…',
  }))

  const { svar, data } = await api(
    text ? `/api/drive/sok?q=${encodeURIComponent(text)}` : '/api/drive',
  )
  if (omgång !== mediasökning) return
  if (!svar.ok) {
    medialista.replaceChildren(Object.assign(document.createElement('p'), {
      className: 'tom-lista',
      textContent: 'Kunde inte läsa Drive.',
    }))
    return
  }

  const poster = (data.objekt ?? []).filter(
    (post) => post.slag === 'binar'
      && ((post.mime ?? '').startsWith('video/') || (post.mime ?? '').startsWith('audio/')),
  )

  medialista.replaceChildren()
  if (!poster.length) {
    medialista.append(Object.assign(document.createElement('p'), {
      className: 'tom-lista',
      textContent: 'Ingen video eller ljud i Drive.',
    }))
    return
  }

  for (const post of poster) {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    const namn = document.createElement('span')
    namn.textContent = `${(post.mime ?? '').startsWith('video/') ? '🎬' : '🎵'} ${post.namn}`
    knapp.append(namn)
    knapp.addEventListener('click', () => {
      mediadialog.close()
      infogaMedia(post)
    })
    medialista.append(knapp)
  }
}

function öppnaMediaDialog() {
  mediasok.value = ''
  if (!mediadialog.open) mediadialog.showModal()
  fyllMedia()
}

function infogaMedia(post) {
  const media = (post.mime ?? '').startsWith('video/') ? 'video' : 'ljud'
  const bredd = media === 'video' ? 480 : 360
  const hojd = media === 'video' ? 270 : 60
  const id = modell.läggTillElement(index, tomtElement('media', {
    media,
    fil: post.id,
    bredd,
    hojd,
    x: Math.round((modell.data().storlek.bredd - bredd) / 2),
    y: Math.round((modell.data().storlek.hojd - hojd) / 2),
  }))
  if (id) duk.välj(id)
  påÄndring('struktur')
}

mediasok?.addEventListener('input', () => {
  mediasökning++
  clearTimeout(mediasokTimer)
  mediasokTimer = setTimeout(() => fyllMedia(mediasok.value.trim()), 250)
})

// --- Handout (utskriftsvy) --------------------------------------------

// Hur många spalter förhandsvisningen läggs i. 1 bild per sida får en
// egen, liggande pappersstorlek; de andra läggs i rutnät på stående.
const HANDOUTSPALTER = { 1: 1, 2: 1, 4: 2, 6: 2 }

let handoutOmgång = 0

async function ritaHandout() {
  if (!modell) return
  const data = modell.data()
  const perSida = Number(handoutLayout?.value) || 6
  const medAnteckningar = Boolean(handoutAnteckningar?.checked)
  handoutSkrivUt.disabled = true
  const omgång = ++handoutOmgång
  handoutrutnat.dataset.perSida = String(perSida)
  handoutrutnat.replaceChildren()
  // Miniatyren ska fylla sin spalt men aldrig spränga dialogen: räkna
  // skalan ur den plats rutnätet faktiskt har.
  // På smal skärm läggs förhandsvisningen i en spalt (se presentation.css).
  const smal = window.matchMedia('(max-width: 560px)').matches
  const spalter = smal ? 1 : HANDOUTSPALTER[perSida] ?? 2
  const mellanrum = 12 * (spalter - 1)
  // Rutnätets egen vaddering, mellanrummet mellan spalterna och ramens
  // vaddering och kant måste bort, annars sticker miniatyren ut.
  const plats = Math.max(110, (handoutrutnat.clientWidth - 16 - mellanrum) / spalter - 22)
  const skala = Math.min(0.7, plats / data.storlek.bredd)
  sättUtskriftsformat(perSida === 1
    ? '@page { size: landscape; margin: 8mm; }'
    : '@page { size: portrait; margin: 10mm; }')

  // Med många bilder tar renderingen flera sekunder. Rita i omgångar och
  // berätta hur långt det gått i stället för att låsa gränssnittet tyst.
  const klumpar = 8
  for (const [i, slide] of data.slides.entries()) {
    if (omgång !== handoutOmgång) return
    const ram = document.createElement('div')
    ram.className = 'handout-ram'
    const thumb = document.createElement('div')
    thumb.className = 'handout-thumb'
    thumb.style.width = `${data.storlek.bredd * skala}px`
    thumb.style.height = `${data.storlek.hojd * skala}px`
    const stage = document.createElement('div')
    ritaSlide(stage, slide, data.storlek, data.tema, { miniatyr: true })
    stage.style.transform = `scale(${skala})`
    thumb.append(stage)
    const nummer = document.createElement('p')
    nummer.className = 'handout-nummer'
    nummer.textContent = `${i + 1}`
    ram.append(thumb, nummer)
    if (medAnteckningar) {
      const anteckning = document.createElement('p')
      anteckning.className = 'handout-anteckning'
      anteckning.textContent = slide.anteckningar?.trim() || '—'
      ram.append(anteckning)
    }
    handoutrutnat.append(ram)
    if (data.slides.length > klumpar && (i + 1) % klumpar === 0) {
      handoutStatus.textContent = `Förbereder bild ${i + 1} av ${data.slides.length}…`
      await new Promise((klar) => setTimeout(klar, 0))
    }
  }
  if (omgång !== handoutOmgång) return
  handoutSkrivUt.disabled = false
  const sidor = Math.ceil(data.slides.length / perSida)
  handoutStatus.textContent =
    `${data.slides.length} ${data.slides.length === 1 ? 'bild' : 'bilder'} på ${sidor} ${sidor === 1 ? 'sida' : 'sidor'}.`
}

function öppnaHandout() {
  if (!modell) return
  if (!handoutdialog.open) handoutdialog.showModal()
  handoutStatus.textContent = 'Förbereder…'
  ritaHandout()
}

handoutLayout?.addEventListener('change', ritaHandout)
handoutAnteckningar?.addEventListener('change', ritaHandout)
// En modal dialog ligger i webbläsarens översta lager och kapas efter
// första utskriftssidan. Låt rutnätet brytas i dokumentets vanliga flöde.
window.addEventListener('beforeprint', () => {
  if (handoutdialog.open) document.body.append(handoutrutnat)
})
window.addEventListener('afterprint', () => {
  if (handoutrutnat.parentElement === document.body) handoutStatus.after(handoutrutnat)
})
handoutSkrivUt?.addEventListener('click', () => window.print())

// --- Ångra, tangentbord och status ----------------------------------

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

async function taBortPresentation() {
  if (!presentation) return
  const ok = await bekräfta({
    titel: 'Ta bort presentation',
    text: `Ta bort "${titelFalt.value.trim() || 'Namnlös'}"?`,
  })
  if (!ok) return
  const { svar, data } = await api(`/api/presentationer/${presentation.id}`, { method: 'DELETE' })
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Kunde inte ta bort presentationen.')
    return
  }
  window.location.href = '/presentation'
}

function tryckKommando(kommando) {
  const knapp = verktygsrad.querySelector(`[data-kommando="${kommando}"]`)
  if (knapp && !knapp.disabled) knapp.click()
}

function importera() {
  filvaljare.click()
}

async function laddaNer() {
  if (!presentation) return
  if (autosparning?.ärKonflikt()) {
    besked.visa('Lös konflikten innan du laddar ner presentationen.')
    return
  }
  await autosparning?.vänta()
  if (autosparning?.ärKonflikt() || autosparning?.harVäntande()) {
    besked.visa('Spara klart ändringarna innan du laddar ner presentationen.')
    return
  }
  const a = document.createElement('a')
  a.href = `/api/presentationer/${presentation.id}/pptx`
  a.download = `${titelFalt.value.trim() || 'presentation'}.pptx`
  document.body.append(a)
  a.click()
  a.remove()
}

filvaljare.addEventListener('change', async () => {
  const fil = filvaljare.files?.[0]
  filvaljare.value = ''
  if (!fil) return
  if (fil.size > 32 * 1024 * 1024) {
    besked.visa('Filen är för stor (högst 32 MiB).')
    return
  }

  setStatus('Importerar…')
  try {
    const svar = await fetch(
      `/api/presentationer/import?namn=${encodeURIComponent(fil.name)}`,
      { method: 'POST', body: fil },
    )
    let data = null
    try {
      data = await svar.json()
    } catch {
      data = null
    }
    if (!svar.ok) {
      setStatus('–')
      besked.visa(data?.fel ?? `Importen misslyckades (${svar.status})`)
      return
    }
    window.location.href = `/presentation?id=${encodeURIComponent(data.id)}`
  } catch (fel) {
    setStatus('–')
    besked.visa(`Importen misslyckades: ${fel.message}`)
  }
})

// --- Händelser ------------------------------------------------------

kopplaMeny(document)

nyKnapp.addEventListener('click', nyPresentation)
laddaOm.addEventListener('click', () => window.location.reload())

titelFalt.addEventListener('input', () => {
  if (!modell) return
  modell.sättTitel(titelFalt.value)
  påÄndring('text')
})

anteckningar.addEventListener('input', () => {
  if (!modell) return
  modell.sättAnteckningar(index, anteckningar.value)
  synkaAnteckningsbarFalt(anteckningar.value)
  påÄndring('text')
})

anteckningsbarFalt?.addEventListener('input', () => {
  if (!modell) return
  modell.sättAnteckningar(index, anteckningsbarFalt.value)
  anteckningar.value = anteckningsbarFalt.value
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
  duk.avmarkera()
  sorterareEl.hidden = false
  sorterare?.rita(modell.data())
}

function stängSorterare() {
  if (!sorterareEl || sorterareEl.hidden) return
  sorterareEl.hidden = true
  sorterare.rensa()
  ritaAllt()
}

function växlaSorterare() {
  if (sorterareEl?.hidden === false) stängSorterare()
  else öppnaSorterare()
}

sorterareKnapp?.addEventListener('click', växlaSorterare)

bildsok.addEventListener('input', () => {
  bildsökning++
  clearTimeout(bildsokTimer)
  bildsokTimer = setTimeout(() => fyllBilder(bildsok.value.trim()), 250)
})

function öppnaSökning() {
  sökBilder(modell.data().slides, (bild, id) => {
    stängSorterare()
    index = bild
    duk.avmarkera()
    ritaAllt({ endastVal: true })
    if (id) duk.välj(id)
    slidlista.querySelector('.aktiv')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    dukEl.focus({ preventScroll: true })
  })
}

document.addEventListener('keydown', (händelse) => {
  if (!modell || händelse.defaultPrevented || document.querySelector('dialog[open], .presentation-visning')) return
  const ctrl = händelse.ctrlKey || händelse.metaKey
  if (ctrl && !händelse.shiftKey && händelse.key.toLowerCase() === 'f') {
    händelse.preventDefault()
    öppnaSökning()
    return
  }
  const iFält = Boolean(
    händelse.target.closest?.('input, textarea, select, [contenteditable="true"]'),
  )

  // När fokus ligger i ett inmatningsfält ska webbläsarens normala
  // tangentbeteende gälla. Dukens Ctrl+Z, Delete och pilar får inte kapa
  // titel, talaranteckningar eller textredigering.
  if (iFält && !sorterareEl.contains(händelse.target)) {
    if (ctrl && händelse.key.toLowerCase() === 's') {
      händelse.preventDefault()
      autosparning?.sparaNu()
    }
    return
  }

  if (ctrl) {
    const tangent = händelse.key.toLowerCase()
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

  if (!sorterareEl.hidden) {
    if (händelse.key === 'Escape') stängSorterare()
    return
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
    const element = modell.data().slides[index]?.element.find((del) => del.id === valt)
    if (!element) return
    const x = element.x + riktning[0]
    const y = element.y + riktning[1]
    modell.uppdateraElement(index, valt, { x, y }, `tangent:${valt}`)
    duk.flyttaElement(valt, x, y)
    påÄndring('drag')
  }
})

document.addEventListener('click', (händelse) => {
  const knapp = händelse.target.closest('[data-kommando]')
  if (!knapp) return
  // Verktygsraden har egna lyssnare; menyn går via den här vägen.
  if (knapp.closest('#verktygsrad')) return
  const kommando = knapp.dataset.kommando
  if (!modell && !['ny', 'stang', 'importera'].includes(kommando)) {
    besked.visa('Öppna en presentation först.')
    return
  }

  if (kommando === 'ny') nyPresentation()
  else if (kommando === 'importera') importera()
  else if (kommando === 'ladda-ner') laddaNer()
  else if (kommando === 'ta-bort') taBortPresentation()
  else if (kommando === 'stang') window.location.href = '/'
  else if (kommando === 'presentera') startaVisning({ modell, startIndex: index })
  else if (kommando === 'helskarm') växlaHelskärm()
  else if (kommando === 'visa-anteckningar') {
    const panel = document.querySelector('.anteckningspanel')
    if (panel) panel.hidden = !panel.hidden
  }
  else if (kommando === 'sok') öppnaSökning()
  else if (kommando === 'sorterare') växlaSorterare()
  else if (kommando === 'handout') öppnaHandout()
  else if (kommando === 'presentatorsvy') växlaPresentatörsvy()
  else tryckKommando(kommando)
})

function växlaHelskärm() {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen()
}

const id = new URLSearchParams(window.location.search).get('id')
if (id) {
  öppna(id).catch((fel) => {
    console.error(fel)
    besked.visa('Kunde inte öppna presentationen.')
    visaStart()
  })
} else {
  visaStart().catch((fel) => {
    console.error(fel)
    besked.visa('Kunde inte läsa presentationslistan.')
  })
}
