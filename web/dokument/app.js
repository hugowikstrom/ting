import { skapaTitellista } from '../kontor/titellista.js'
import '../film.js'
import { api, jsonKropp, kvitteraKopia } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { kopplaMeny } from '../kontor/meny.js'
import { skapaBesked } from '../kontor/besked.js'
import { skapaAutosparning } from '../kontor/autosparning.js'
import { initieraKommentarer } from '../kontor/kommentarer.js'
import { initieraStilpanel } from './stilpanel.js'
import { initieraRubriknavigator } from './navigator.js'
import { initieraÄndringshistorik } from './historik.js'
import { skapaModell } from './modell.js'
import { skapaRedigerare } from './redigerare.js'
import { kopplaVerktyg } from './verktygsrad.js'
import { paginera, skrivUt } from './utskrift.js'
import { bekräfta, fråga } from '../kontor/bekraftelse.js'
import { initieraVersioner } from './versioner.js'

initieraAI({ app: 'dokument' })

const startvy = document.querySelector('#startvy')
const dokumentlista = document.querySelector('#dokumentlista')
const visaTitlar = skapaTitellista(dokumentlista, skapaDokumentrad, 'Inga dokument än.')
const nyttKnapp = document.querySelector('#nytt-dokument')
const redigerareEl = document.querySelector('#redigerare')
const titelFalt = document.querySelector('#titel')
const sparatFalt = document.querySelector('#sparat')
const verktygsrad = document.querySelector('#verktygsrad')
const sidaEl = document.querySelector('#sida')
const sidhuvudEl = document.querySelector('#sidhuvud')
const sidfotEl = document.querySelector('#sidfot')
const dokInnehall = document.querySelector('#dok-innehall')
const ordFalt = document.querySelector('#ord')
const teckenFalt = document.querySelector('#tecken')
const sidorEl = document.querySelector('#sidor')
const sidRäknare = document.querySelector('#sidor-räknare')
const sidstorlekStatus = document.querySelector('#sidstorlek-status')
const zoomVal = document.querySelector('#zoom')
const linjal = document.querySelector('.dok-linjal')
const linjalVanster = document.querySelector('.linjal-vanster')
const linjalHoger = document.querySelector('.linjal-hoger')
const linjalIndrag = document.querySelector('.linjal-indrag')
if (linjal) linjal.hidden = localStorage.getItem('ting-visa-linjal') === 'nej'
let zoom = 1
const konflikt = document.querySelector('#konflikt')
const konfliktText = document.querySelector('#konflikt-text')
const laddaOm = document.querySelector('#ladda-om')
const sparaKopia = document.querySelector('#spara-kopia')
const dokVisare = document.querySelector('#dok-visare')
const KLIENT = globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
const angraKnapp = document.querySelector('#angra')
const gorOmKnapp = document.querySelector('#gor-om')
const sokFalt = document.querySelector('#sok')
const sokKnapp = document.querySelector('#sok-knapp')
const filvaljare = document.querySelector('#filvaljare')

const tabelldialog = document.querySelector('#tabelldialog')
const tabellForm = document.querySelector('#tabell-form')
const tabellRader = document.querySelector('#tabell-rader')
const tabellKolumner = document.querySelector('#tabell-kolumner')

const bilddialog = document.querySelector('#bilddialog')
const bildsok = document.querySelector('#bildsok')
const bildlista = document.querySelector('#bildlista')

const marginaldialog = document.querySelector('#marginaldialog')
const marginalForm = document.querySelector('#marginal-form')
const marginalTopp = document.querySelector('#marginal-topp')
const marginalBotten = document.querySelector('#marginal-botten')
const marginalVanster = document.querySelector('#marginal-vanster')
const marginalHoger = document.querySelector('#marginal-hoger')
const marginalStorlek = document.querySelector('#marginal-storlek')
const marginalOrientering = document.querySelector('#marginal-orientering')
const marginalSidnummer = document.querySelector('#marginal-sidnummer')
const marginalVattenstampel = document.querySelector('#marginal-vattenstampel')

// Stående (porträtt) mått i punkter (72 pt/tum).
const SIDSTORLEKAR = {
  a4: { bredd: 595, hojd: 842 },
  letter: { bredd: 612, hojd: 792 },
  a5: { bredd: 420, hojd: 595 },
}

function gissaSidstorlek(sida) {
  const liggande = sida.bredd > sida.hojd
  const [kort, lang] = liggande ? [sida.hojd, sida.bredd] : [sida.bredd, sida.hojd]
  let bästaNamn = 'a4'
  let bästaAvstånd = Infinity
  for (const [namn, mått] of Object.entries(SIDSTORLEKAR)) {
    const avstånd = Math.abs(mått.bredd - kort) + Math.abs(mått.hojd - lang)
    if (avstånd < bästaAvstånd) {
      bästaAvstånd = avstånd
      bästaNamn = namn
    }
  }
  return { storlek: bästaNamn, orientering: liggande ? 'liggande' : 'staende' }
}

const kortkommandodialog = document.querySelector('#kortkommandodialog')
const specialteckendialog = document.querySelector('#specialteckendialog')

const ersattdialog = document.querySelector('#ersattdialog')
const ersattSkiftlage = document.querySelector('#ersatt-skiftlage')
const ersattResultat = document.querySelector('#ersatt-resultat')
const ersattSok = document.querySelector('#ersatt-sok')
const ersattMed = document.querySelector('#ersatt-med')
const ersattNasta = document.querySelector('#ersatt-nasta')
const ersattAlla = document.querySelector('#ersatt-alla')
const ersattEn = document.querySelector('#ersatt-en')
const ordrakningdialog = document.querySelector('#ordrakningdialog')
const ordrakningRader = document.querySelector('#ordrakning-rader')
const ordrakningNot = document.querySelector('#ordrakning-not')

const textDialog = document.querySelector('#textdialog')
const textForm = document.querySelector('#textdialog-form')
const textFalt = document.querySelector('#textdialog-falt')

let bildsokTimer = null

const besked = skapaBesked(document.querySelector('#besked'))

let dok = null
let modell = null
let redigerare = null
let verktyg = null
let autosparning = null
let köadeSparningar = 0
let kommentarer = null

kommentarer = initieraKommentarer({
  hämta: () => modell?.data().kommentarer ?? [],
  läggTill: (text) => {
    // Fältet i panelen har fokus när kommentaren skickas, så det aktuella
    // urvalet är borta. Behåll det senaste urvalet i dokumentet i stället.
    const del = redigerare?.urval()?.[0] ?? redigerare?.senasteUrval()?.[0]
    const mal = del
      ? {
        blockIndex: del.blockIndex,
        ...(del.punktIndex !== null && del.punktIndex !== undefined
          ? { punktIndex: del.punktIndex }
          : {}),
        start: del.start,
        slut: del.slut,
      }
      : null
    if (modell?.läggTillKommentar(text, mal)) påÄndring()
  },
  lös: (id, lost) => {
    modell?.sättKommentarLöst(id, lost)
    påÄndring()
  },
  taBort: (id) => {
    modell?.taBortKommentar(id)
    påÄndring()
  },
})

initieraStilpanel({
  stilval: document.querySelector('#stilval'),
  textfarg: document.querySelector('#textfarg'),
})

const rubriknavigator = initieraRubriknavigator({
  hämtaBlock: () => modell?.data().block ?? [],
  hoppaTill: (blockIndex) => {
    dokInnehall.querySelector(`[data-block="${blockIndex}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    redigerare?.fokusera(blockIndex, null, 0)
  },
})

const ändringshistorik = initieraÄndringshistorik({
  hämtaLogg: () => modell?.hämtaÄndringslogg() ?? [],
})

function klockslag(iso) {
  if (!iso) return '–'
  return new Intl.DateTimeFormat('sv-SE', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

function datum(iso) {
  if (!iso) return ''
  return new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))
}

function setStatus(text, fel = false) {
  sparatFalt.textContent = text
  sparatFalt.classList.toggle('fel', fel)
}

const SIDSTORLEKSNAMN = { a4: 'A4', letter: 'Letter', a5: 'A5' }

const TAL = new Intl.NumberFormat('sv-SE')

// Senaste markeringen i dokumenttexten. Den finns kvar när fokus går till en
// meny eller dialog, så att Ordräkning kan redovisa den.
let markeradeDelar = []

function uppdateraOrd() {
  const allt = modell?.statistik() ?? { ord: 0, tecken: 0 }
  const del = markeradeDelar.length ? modell?.statistik(markeradeDelar) : null
  ordFalt.textContent = del && del.tecken
    ? `${TAL.format(del.ord)} av ${TAL.format(allt.ord)} ord`
    : `${TAL.format(allt.ord)} ord`
  if (teckenFalt) teckenFalt.textContent = `${TAL.format(allt.tecken)} tecken`
  if (sidstorlekStatus && modell) {
    const { storlek, orientering } = gissaSidstorlek(modell.data().sida)
    const namn = SIDSTORLEKSNAMN[storlek] ?? 'A4'
    sidstorlekStatus.textContent =
      `${namn}${orientering === 'liggande' ? ' · Liggande' : ''} · 96 dpi`
  }
}

let pagineringsTimer = null

function uppdateraInnehallsforteckning() {
  const toc = dokInnehall?.querySelectorAll('.dok-toc-rad')
  if (!toc?.length) return
  let sida = 1
  const sidaFörBlock = new Map()
  for (const el of dokInnehall.children) {
    if (el.classList.contains('dok-sidbrytning')) continue
    if (el.classList.contains('dok-sidspacer')) {
      sida += 1
      continue
    }
    if (el.dataset.block !== undefined) sidaFörBlock.set(el.dataset.block, sida)
    if (el.dataset.ankare) {
      for (const barn of el.children) sidaFörBlock.set(barn.dataset.block, sida)
    }
    sida += el.querySelectorAll('.dok-sidspacer').length
  }
  for (const rad of toc) {
    const span = rad.querySelector('.dok-toc-sida')
    const sidnr = sidaFörBlock.get(rad.dataset.tocMal)
    // Bara talet, som i Word: "Sida 4" tar plats och stämmer inte med vad
    // sidhuvudet och sidfoten skriver.
    if (span) span.textContent = sidnr ? String(sidnr) : ''
  }
}

function schemaläggPaginering() {
  clearTimeout(pagineringsTimer)
  pagineringsTimer = setTimeout(() => {
    if (!modell) return
    const antal = paginera({
      rot: dokInnehall,
      sida: modell.data().sida,
      sidhuvud: sidhuvudEl,
      sidfot: sidfotEl,
      zoom,
    })
    if (sidRäknare) sidRäknare.textContent = antal === 1 ? '1 sida' : `${antal} sidor`
    uppdateraInnehallsforteckning()
  }, 60)
}

document.querySelector('#infoga-lank')?.addEventListener('click', infogaLänk)
document.querySelector('#infoga-bild')?.addEventListener('click', öppnaBildDialog)

zoomVal?.addEventListener('change', () => {
  zoom = Number(zoomVal.value) / 100 || 1
  if (sidorEl) sidorEl.style.zoom = String(zoom)
  schemaläggPaginering()
})

function uppdateraLinjal() {
  if (!modell || !linjal) return
  const marginal = modell.data().sida.marginal
  const pxPerPt = 96 / 72
  const vänster = marginal.vanster * pxPerPt
  if (linjalVanster) linjalVanster.style.left = `${vänster}px`
  if (linjalHoger) linjalHoger.style.left = `${794 - marginal.hoger * pxPerPt}px`
  if (linjalHoger) linjalHoger.style.right = 'auto'
  const nu = redigerare?.aktuell()
  const block = nu ? modell.data().block[nu.blockIndex] : null
  if (linjalIndrag) {
    linjalIndrag.hidden = !block
    linjalIndrag.style.left = `${vänster + (block?.indrag ?? 0)}px`
  }
}

function kopplaLinjal() {
  if (!linjal) return
  const pxPerPt = 96 / 72
  function görDragbar(handtag, typ) {
    handtag.addEventListener('pointerdown', (händelse) => {
      if (!modell) return
      händelse.preventDefault()
      handtag.setPointerCapture?.(händelse.pointerId)
      const rekt = linjal.getBoundingClientRect()
      const rör = (rörelse) => {
        const x = Math.max(0, Math.min(rekt.width, rörelse.clientX - rekt.left))
        if (typ === 'vanster') {
          const pt = Math.round(x / pxPerPt)
          modell.sättSida({ marginal: { vanster: Math.max(12, Math.min(300, pt)) } })
        } else if (typ === 'hoger') {
          const pt = Math.round((rekt.width - x) / pxPerPt)
          modell.sättSida({ marginal: { hoger: Math.max(12, Math.min(300, pt)) } })
        } else {
          const nu = redigerare?.aktuell()
          if (!nu || nu.cell) return
          const marginal = modell.data().sida.marginal.vanster * pxPerPt
          modell.sättIndrag(nu.blockIndex, Math.max(0, Math.round(x - marginal)))
          redigerare.rita()
          redigerare.fokusera(nu.blockIndex, nu.punktIndex, 0)
        }
        tillämpaSida()
        schemaläggPaginering()
        uppdateraLinjal()
      }
      const släpp = () => {
        window.removeEventListener('pointermove', rör)
      }
      window.addEventListener('pointermove', rör)
      window.addEventListener('pointerup', släpp, { once: true })
      window.addEventListener('pointercancel', släpp, { once: true })
    })
  }
  görDragbar(linjalVanster, 'vanster')
  görDragbar(linjalHoger, 'hoger')
  görDragbar(linjalIndrag, 'indrag')
}

kopplaLinjal()

function påÄndring(typ = 'text') {
  // Förteckningen följer rubrikerna medan man skriver. Sidnumren räknas om
  // först när en rad faktiskt ändrats.
  if (typ !== 'struktur' && redigerare?.uppdateraFörteckningar()) schemaläggPaginering()
  uppdateraOrd()
  uppdateraLinjal()
  autosparning?.schemalägg()
  verktyg?.uppdatera()
  if (typ === 'struktur') rubriknavigator?.uppdatera()
  if (typ === 'struktur') schemaläggPaginering()
}

// --- Startvyn -------------------------------------------------------

async function visaStart() {
  visaTitlar(null)
  startvy.hidden = false
  redigerareEl.hidden = true
  verktygsrad.hidden = true
  titelFalt.hidden = true
  document.title = 'Dokument · ting'

  dokumentlista.textContent = 'Läser dokument…'
  const { svar, data } = await api('/api/dokument').catch(() => ({}))
  if (!svar?.ok || !Array.isArray(data?.dokument)) {
    const igen = document.createElement('button')
    igen.type = 'button'
    igen.className = 'knapp'
    igen.textContent = 'Försök igen'
    igen.addEventListener('click', visaStart)
    dokumentlista.replaceChildren('Kunde inte läsa dokumentlistan. ', igen)
    return
  }
  visaTitlar(data.dokument)
}

function skapaDokumentrad(post) {
  const rad = document.createElement('div')
  rad.className = 'dokumentrad'

  const namn = document.createElement('button')
  namn.type = 'button'
  namn.className = 'dokumentrad-namn'
  namn.textContent = post.titel || 'Namnlös'
  namn.addEventListener('click', () => {
    window.location.href = `/dokument?id=${encodeURIComponent(post.id)}`
  })

  const tid = document.createElement('span')
  tid.className = 'dokumentrad-tid'
  tid.textContent = datum(post.andrad)

  const bort = document.createElement('button')
  bort.type = 'button'
  bort.className = 'knapp-liten farlig'
  bort.textContent = 'Ta bort'
  bort.addEventListener('click', async () => {
    const ok = await bekräfta({ titel: 'Ta bort dokument', text: `Ta bort "${post.titel || 'Namnlös'}"?` })
    if (!ok) return
    bort.disabled = true
    const resultat = await api(`/api/dokument/${post.id}`, { method: 'DELETE' }).catch(() => ({}))
    if (!resultat.svar?.ok) {
      bort.disabled = false
      besked.visa(resultat.data?.fel ?? 'Kunde inte ta bort dokumentet.')
      return
    }
    await visaStart()
  })

  rad.append(namn, tid, bort)
  return rad
}

let skapar = false
window.addEventListener('pageshow', () => { skapar = false })

async function nyttDokument() {
  if (skapar) return
  skapar = true
  const { svar, data } = await api('/api/dokument', jsonKropp({ titel: '' }, 'POST')).catch(() => ({}))
  if (!svar?.ok || !data?.id) {
    skapar = false
    besked.visa(data?.fel ?? 'Kunde inte skapa dokumentet.')
    return
  }
  window.location.href = `/dokument?id=${encodeURIComponent(data.id)}`
}

// --- Dokumentet -----------------------------------------------------

function tillämpaSida() {
  const sida = modell.data().sida
  const px = (pt) => `${(Number(pt) * 96) / 72}px`
  const m = sida.marginal
  sidaEl.style.width = px(sida.bredd)
  sidaEl.style.minHeight = px(sida.hojd)
  sidaEl.style.padding = `${px(m.topp)} ${px(m.hoger)} ${px(m.botten)} ${px(m.vanster)}`
  sidaEl.style.setProperty('--dok-margin-top', px(m.topp))
  sidaEl.style.setProperty('--dok-margin-bottom', px(m.botten))
  sidaEl.style.setProperty('--dok-margin-left', px(m.vanster))
  sidaEl.style.setProperty('--dok-margin-right', px(m.hoger))
  uppdateraLinjal()
}

let dokStröm = null

function renderaVisare(visare) {
  if (!dokVisare) return
  const andra = (visare ?? []).filter((person) => person.klientId !== KLIENT)
  dokVisare.replaceChildren()
  for (const person of andra.slice(0, 6)) {
    const cirkel = document.createElement('span')
    cirkel.className = 'dok-visare-person'
    cirkel.style.setProperty('--visare-farg', person.farg || '#1a73e8')
    cirkel.title = person.namn
    cirkel.textContent = person.initialer || '?'
    dokVisare.append(cirkel)
  }
  dokVisare.hidden = andra.length === 0
}

function öppnaDokumentStröm(id) {
  dokStröm?.close()
  dokStröm = new EventSource(`/api/dokument/${id}/strom?klient=${KLIENT}`)
  dokStröm.addEventListener('valkommen', (händelse) => {
    renderaVisare(JSON.parse(händelse.data).visare)
  })
  dokStröm.addEventListener('visare', (händelse) => {
    renderaVisare(JSON.parse(händelse.data).visare)
  })
  dokStröm.addEventListener('sparat', (händelse) => {
    const nyData = JSON.parse(händelse.data)
    if (!dok || nyData.version <= dok.version) return
    if (köadeSparningar || autosparning?.harVäntande() || autosparning?.ärKonflikt()) {
      // Vi har egna osparade ändringar — visa konfliktbannern direkt istället
      // för att vänta tills nästa egna sparningsförsök upptäcker den.
      konflikt.hidden = false
      konfliktText.textContent =
        `Dokumentet har ändrats av ${nyData.ändratAv || 'någon annan'} i en annan flik. Ladda om för att fortsätta därifrån, eller spara din version som en kopia.`
      setStatus('Konflikt', true)
      return
    }
    // Inga lokala osparade ändringar — samma kod som "Ladda om"-knappen,
    // bara automatiskt.
    window.location.reload()
  })
}

window.addEventListener('pageshow', (händelse) => {
  if (händelse.persisted && dok) window.location.reload()
})

window.addEventListener('pagehide', () => dokStröm?.close())

// Sista anropet vid pagehide kan avbrytas av webbläsaren.
function varnaFörOsparat(händelse) {
  händelse.preventDefault()
  händelse.returnValue = true
}

async function öppna(id) {
  const { svar, data } = await api(`/api/dokument/${encodeURIComponent(id)}`)
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Dokumentet finns inte.')
    return visaStart()
  }

  if (!Array.isArray(data?.block)) {
    besked.visa('Kunde inte läsa dokumentet. Försök igen.')
    return visaStart()
  }

  dok = data
  modell = skapaModell(data)

  redigerare = skapaRedigerare({
    rot: dokInnehall,
    sidhuvud: sidhuvudEl,
    sidfot: sidfotEl,
    modell,
    påÄndring,
  })

  verktyg = kopplaVerktyg({
    rot: verktygsrad,
    modell,
    redigerare,
    påÄndring,
    påBesked: (text) => besked.visa(text),
  })

  autosparning = skapaAutosparning({
    data: () => {
      const json = modell.tillJson()
      json.titel = titelFalt.value.trim()
      köadeSparningar++
      return json
    },
    spara: async (json, slutspara) => {
      // Texten fryses när jobbet köas, versionen först när föregående
      // sparning har fått svar. Annars får vi konflikt med oss själva.
      json.version = dok.version
      try {
        return await api(`/api/dokument/${dok.id}?klient=${encodeURIComponent(KLIENT)}`, { slutspara, ...jsonKropp(json) })
      } finally {
        köadeSparningar--
      }
    },
    påStatus: (status) => {
      if (status.typ === 'sparar') {
        window.addEventListener('beforeunload', varnaFörOsparat)
        setStatus('Sparar…')
      } else if (status.typ === 'sparat') {
        modell.sättVersion(status.data.version)
        dok.version = status.data.version
        if (köadeSparningar || autosparning.harVäntande()) return
        window.removeEventListener('beforeunload', varnaFörOsparat)
        setStatus(status.data.version < 0 ? 'Sparat lokalt' : `Sparat ${klockslag(status.data.andrad)}`)
      } else if (status.typ === 'konflikt') {
        konflikt.hidden = false
        konfliktText.textContent =
          'Dokumentet har ändrats i en annan flik. Ladda om för att fortsätta därifrån, eller spara din version som en kopia.'
        setStatus('Konflikt', true)
      } else if (status.typ === 'fel') {
        setStatus(`Kunde inte spara: ${status.fel.message}`, true)
      }
    },
  })

  startvy.hidden = true
  redigerareEl.hidden = false
  verktygsrad.hidden = false
  titelFalt.hidden = false
  titelFalt.value = data.titel ?? ''
  document.title = `${data.titel || 'Namnlös'} · Dokument · ting`

  tillämpaSida()
  redigerare.rita()
  verktyg.uppdatera()
  uppdateraOrd()
  rubriknavigator?.uppdatera()
  schemaläggPaginering()
  kommentarer?.rita()
  setStatus('–')
  öppnaDokumentStröm(id)
  const träff = new URLSearchParams(location.hash.slice(1)).get('text')
  if (träff) {
    sokFalt.value = träff.slice(0, 100)
    uppdateraSökmarkeringar()
    const första = CSS.highlights?.get('sok-traff')?.values().next().value
    första?.startContainer.parentElement.scrollIntoView({ block: 'center' })
  }

  if (data.block.length === 1 && (data.block[0].runs ?? []).length === 0) {
    redigerare.fokusera(0, null, 0)
  }
}

function ångra() {
  if (!modell || !modell.ångra()) return
  redigerare.rita()
  verktyg.uppdatera()
  uppdateraOrd()
  rubriknavigator?.uppdatera()
  schemaläggPaginering()
  autosparning?.schemalägg()
}

function görOm() {
  if (!modell || !modell.görOm()) return
  redigerare.rita()
  verktyg.uppdatera()
  uppdateraOrd()
  rubriknavigator?.uppdatera()
  schemaläggPaginering()
  autosparning?.schemalägg()
}

async function taBort() {
  if (!dok) return
  const ok = await bekräfta({ titel: 'Ta bort dokument', text: `Ta bort "${titelFalt.value.trim() || 'Namnlös'}"?` })
  if (!ok) return
  const { svar, data } = await api(`/api/dokument/${dok.id}`, { method: 'DELETE' })
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Kunde inte ta bort dokumentet.')
    return
  }
  window.removeEventListener('beforeunload', varnaFörOsparat)
  window.location.href = '/dokument'
}

function sök() {
  const text = sokFalt.value.trim()
  if (!text) return
  const träff = window.find(text, false, false, true)
  if (!träff) besked.visa('Inga fler träffar.')
}

function uppdateraSökmarkeringar() {
  if (!window.CSS?.highlights) return
  const text = sokFalt.value.trim()
  if (!text) {
    CSS.highlights.delete('sok-traff')
    return
  }
  const sökLower = text.toLowerCase()
  const ranges = []
  const walker = document.createTreeWalker(dokInnehall, NodeFilter.SHOW_TEXT)
  let nod
  while ((nod = walker.nextNode())) {
    const innehåll = nod.textContent.toLowerCase()
    let från = 0
    let index
    while ((index = innehåll.indexOf(sökLower, från)) !== -1) {
      const range = new Range()
      range.setStart(nod, index)
      range.setEnd(nod, index + text.length)
      ranges.push(range)
      från = index + text.length
    }
  }
  CSS.highlights.set('sok-traff', new Highlight(...ranges))
}

// --- Infoga och layout ----------------------------------------------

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

function frågaText({ rubrik, etikett, värde = '', ok = 'Spara' }) {
  document.querySelector('#textdialog-rubrik').textContent = rubrik
  document.querySelector('#textdialog-etikett').textContent = etikett
  const okKnapp = textForm.querySelector('button[value="ok"]')
  if (okKnapp) okKnapp.textContent = ok
  textFalt.value = värde

  return new Promise((klar) => {
    const påStäng = () => {
      textDialog.removeEventListener('close', påStäng)
      klar(textDialog.returnValue === 'ok' ? textFalt.value.trim() : null)
    }
    textDialog.addEventListener('close', påStäng)
    textDialog.returnValue = ''
    textDialog.showModal()
    textFalt.focus()
    textFalt.select()
  })
}

function aktuellBlockIndex() {
  const nu = redigerare?.aktuell()
  if (nu) return nu.blockIndex
  return Math.max(0, (modell?.data().block.length ?? 1) - 1)
}

function ritaOm() {
  redigerare.rita()
  tillämpaSida()
  verktyg?.uppdatera()
  uppdateraOrd()
  schemaläggPaginering()
}

async function infogaTabell() {
  tabellRader.value = '3'
  tabellKolumner.value = '3'
  if (!(await frågaDialog(tabelldialog))) return

  const rader = Math.max(1, Math.min(100, Number(tabellRader.value) || 3))
  const kolumner = Math.max(1, Math.min(10, Number(tabellKolumner.value) || 3))
  const block = {
    typ: 'tabell',
    rader: Array.from({ length: rader }, () =>
      Array.from({ length: kolumner }, () => ({
        block: [{ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [] }],
      })),
    ),
  }

  const index = aktuellBlockIndex()
  modell.läggTillBlockEfter(index, block)
  ritaOm()
  redigerare.fokusera(index + 1, null, 0, { rad: 0, kol: 0 })
  påÄndring('struktur')
}

async function fyllBilder(text = '') {
  bildlista.replaceChildren(Object.assign(document.createElement('p'), {
    className: 'tom-lista',
    textContent: 'Läser bilder…',
  }))

  const { svar, data } = await api(
    text ? `/api/drive/sok?q=${encodeURIComponent(text)}` : '/api/drive',
  )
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

async function infogaBild(post) {
  let bredd = 320
  let hojd = 180
  const bild = new Image()
  bild.src = `/api/drive/objekt/${post.id}/innehall`
  await new Promise((klar) => {
    bild.onload = klar
    bild.onerror = klar
  })
  if (bild.naturalWidth && bild.naturalHeight) {
    const skala = Math.min(1, 560 / bild.naturalWidth)
    bredd = Math.max(1, Math.round(bild.naturalWidth * skala))
    hojd = Math.max(1, Math.round(bild.naturalHeight * skala))
  }

  const index = aktuellBlockIndex()
  modell.läggTillBlockEfter(index, { typ: 'bild', fil: post.id, bredd, hojd, text: '' })
  ritaOm()
  påÄndring('struktur')
}

function öppnaBildDialog() {
  bildsok.value = ''
  if (!bilddialog.open) {
    bilddialog.returnValue = ''
    bilddialog.showModal()
  }
  fyllBilder()
}

async function infogaLänk() {
  const aktuellt = redigerare.urval()
  const delar = aktuellt.length ? aktuellt : redigerare.senasteUrval()
  if (!delar.length) {
    besked.visa('Markera texten som ska bli en länk.')
    return
  }

  const href = await frågaText({
    rubrik: 'Infoga länk',
    etikett: 'Webbadress',
    värde: 'https://',
    ok: 'Infoga',
  })
  if (!href) return

  try {
    const url = new URL(href)
    if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) throw new Error('protokoll')
  } catch {
    besked.visa('Ange en http-, https- eller mailto-adress.')
    return
  }

  modell.formateraUrval(delar, { lank: { href } })
  redigerare.rita()
  redigerare.återställUrval(delar[0], delar[delar.length - 1])
  påÄndring('struktur')
}

function infogaSidbrytning() {
  const index = aktuellBlockIndex()
  modell.läggTillBlockEfter(index, { typ: 'sidbrytning' })
  ritaOm()
  påÄndring('struktur')
}

function infogaInnehallsforteckning() {
  const index = aktuellBlockIndex()
  modell.läggTillBlockEfter(index, { typ: 'innehallsforteckning' })
  ritaOm()
  påÄndring('struktur')
}

async function infogaFotnot() {
  const nu = redigerare.aktuell()
  if (!nu || nu.cell) return besked.visa('Klicka i dokumenttexten utanför tabellen först.')
  const fotnot = await frågaText({ rubrik: 'Infoga fotnot', etikett: 'Nottext', ok: 'Infoga' })
  if (!fotnot) return
  const fokus = modell.infogaText(nu.blockIndex, nu.punktIndex, nu.slut, [[{ text: '*', fotnot }]])
  redigerare.rita()
  if (fokus) redigerare.fokusera(fokus.blockIndex, fokus.punktIndex, fokus.offset)
  påÄndring('struktur')
}

function öppnaSpecialtecken() {
  if (!specialteckendialog.open) {
    specialteckendialog.returnValue = ''
    specialteckendialog.showModal()
  }
}

function infogaSpecialtecken(tecken) {
  const nu = redigerare?.aktuell()
  if (!nu) {
    besked.visa('Klicka i dokumenttexten först.')
    return
  }
  if (nu.cell) {
    besked.visa('Specialtecken kan inte infogas i en tabellcell än.')
    return
  }
  const fokus = modell.infogaText(nu.blockIndex, nu.punktIndex, nu.start, tecken)
  redigerare.rita()
  if (fokus) redigerare.fokusera(fokus.blockIndex, fokus.punktIndex, fokus.offset)
  påÄndring('struktur')
}

function växlaRubriknumrering() {
  if (!dokInnehall) return
  const på = !dokInnehall.classList.contains('visa-rubriknumrering')
  dokInnehall.classList.toggle('visa-rubriknumrering', på)
  localStorage.setItem('ting-visa-rubriknumrering', på ? 'ja' : 'nej')
}

function växlaRadnumrering() {
  if (!dokInnehall) return
  const på = !dokInnehall.classList.contains('visa-radnumrering')
  dokInnehall.classList.toggle('visa-radnumrering', på)
  localStorage.setItem('ting-visa-radnumrering', på ? 'ja' : 'nej')
}

if (dokInnehall && localStorage.getItem('ting-visa-rubriknumrering') === 'ja') {
  dokInnehall.classList.add('visa-rubriknumrering')
}
if (dokInnehall && localStorage.getItem('ting-visa-radnumrering') === 'ja') {
  dokInnehall.classList.add('visa-radnumrering')
}

function formateraDatumTid() {
  return new Intl.DateTimeFormat('sv-SE', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date())
}

async function öppnaMarginaler() {
  const sida = modell.data().sida
  const marginal = sida.marginal
  marginalTopp.value = String(marginal.topp)
  marginalBotten.value = String(marginal.botten)
  marginalVanster.value = String(marginal.vanster)
  marginalHoger.value = String(marginal.hoger)
  const gissning = gissaSidstorlek(sida)
  marginalStorlek.value = gissning.storlek
  marginalOrientering.value = gissning.orientering
  if (marginalSidnummer) marginalSidnummer.checked = Boolean(sida.visaSidnummer)
  if (marginalVattenstampel) marginalVattenstampel.value = sida.vattenstampel ?? ''
  if (!(await frågaDialog(marginaldialog))) return

  const tal = (värde, standard) => {
    const n = Number(värde)
    return Number.isFinite(n) ? Math.min(400, Math.max(0, n)) : standard
  }
  const mått = SIDSTORLEKAR[marginalStorlek.value] ?? SIDSTORLEKAR.a4
  const liggande = marginalOrientering.value === 'liggande'
  modell.sättSida({
    bredd: liggande ? mått.hojd : mått.bredd,
    hojd: liggande ? mått.bredd : mått.hojd,
    marginal: {
      topp: tal(marginalTopp.value, marginal.topp),
      botten: tal(marginalBotten.value, marginal.botten),
      vanster: tal(marginalVanster.value, marginal.vanster),
      hoger: tal(marginalHoger.value, marginal.hoger),
    },
    visaSidnummer: Boolean(marginalSidnummer?.checked),
    vattenstampel: (marginalVattenstampel?.value ?? '').trim(),
  })
  ritaOm()
  påÄndring('struktur')
}

function öppnaErsätt() {
  nollställSökning()
  ersattSok.value = ''
  ersattMed.value = ''
  if (!ersattdialog.open) {
    ersattdialog.returnValue = ''
    ersattdialog.showModal()
  }
  ersattSok.focus()
}

async function tabellKommando(kommando) {
  const nu = redigerare?.aktuell()
  if (!nu?.cell) {
    besked.visa('Ställ markören i en tabellcell först.')
    return
  }
  const { blockIndex } = nu
  const { rad, kol } = nu.cell
  let fokus = null
  if (kommando === 'tabell-rad-over') fokus = modell.infogaTabellRad(blockIndex, rad, true)
  else if (kommando === 'tabell-rad-under') fokus = modell.infogaTabellRad(blockIndex, rad, false)
  else if (kommando === 'tabell-kol-vanster') fokus = modell.infogaTabellKolumn(blockIndex, kol, true)
  else if (kommando === 'tabell-kol-hoger') fokus = modell.infogaTabellKolumn(blockIndex, kol, false)
  else if (kommando === 'tabell-ta-bort-rad') fokus = modell.taBortTabellRad(blockIndex, rad)
  else if (kommando === 'tabell-ta-bort-kol') fokus = modell.taBortTabellKolumn(blockIndex, kol)
  else if (kommando === 'tabell-kolbredd') {
    const block = modell.data().block[blockIndex]
    const nuvarande = block?.kolumnbredder?.[kol] ?? 120
    const svar = await fråga({
      titel: 'Kolumnbredd',
      etikett: 'Bredd i pixlar',
      standardvärde: String(nuvarande),
      bekräftaText: 'Ändra',
    })
    if (svar === null) return
    fokus = modell.sattTabellkolumnbredd(blockIndex, kol, Number(svar))
  } else if (kommando === 'tabell-cellfarg') {
    const cell = modell.data().block[blockIndex]?.rader?.[rad]?.[kol]
    const svar = await fråga({
      titel: 'Cellfärg',
      etikett: 'Färg (#rrggbb, tom för ingen)',
      standardvärde: cell?.bakgrund ?? '#fff2cc',
      bekräftaText: 'Ändra',
    })
    if (svar === null) return
    const farg = svar.trim()
    if (farg && !/^#[0-9a-f]{6}$/i.test(farg)) {
      besked.visa('Färgen måste vara i formatet #rrggbb.')
      return
    }
    fokus = modell.sattCellbakgrund(blockIndex, rad, kol, farg || null)
  } else if (kommando === 'tabell-zebra') {
    fokus = modell.växlaTabellstil(blockIndex, 'zebra')
  } else if (kommando === 'tabell-rubrikrad') {
    fokus = modell.växlaTabellstil(blockIndex, 'rubrikrad')
  }
  if (!fokus) return
  const struktur = [
    'tabell-rad-over', 'tabell-rad-under',
    'tabell-kol-vanster', 'tabell-kol-hoger',
    'tabell-ta-bort-rad', 'tabell-ta-bort-kol',
  ].includes(kommando)
  redigerare.rita()
  redigerare.fokusera(
    fokus.blockIndex,
    null,
    0,
    struktur ? { rad: 0, kol: 0 } : { rad, kol },
  )
  påÄndring('struktur')
}

function importera() {
  filvaljare.click()
}

async function laddaNer() {
  if (!dok) return
  if (autosparning?.ärKonflikt()) {
    besked.visa('Lös konflikten innan du laddar ner dokumentet.')
    return
  }
  await autosparning?.vänta()
  const a = document.createElement('a')
  a.href = `/api/dokument/${dok.id}/docx`
  a.download = `${titelFalt.value.trim() || 'dokument'}.docx`
  document.body.append(a)
  a.click()
  a.remove()
}

// --- Händelser ------------------------------------------------------

kopplaMeny(document)

nyttKnapp.addEventListener('click', nyttDokument)
angraKnapp.addEventListener('click', ångra)
gorOmKnapp.addEventListener('click', görOm)
laddaOm.addEventListener('click', () => {
  // Varningen för osparat gäller inte här: knappen finns för att släppa
  // den egna versionen och hämta den som ligger på servern.
  window.removeEventListener('beforeunload', varnaFörOsparat)
  autosparning?.stäng()
  window.location.reload()
})

// Vid konflikt går den egna texten annars bara att rädda genom att kopiera
// den för hand. Kopian blir ett eget dokument; originalet rörs inte.
sparaKopia.addEventListener('click', async () => {
  if (!modell) return
  sparaKopia.disabled = true
  const lokalVersion = dok.version === Number(konflikt.dataset.lokalVersion) ? dok.version : null
  const json = modell.tillJson()
  delete json.version
  delete json.kommentarer
  json.titel = `${titelFalt.value.trim() || 'Namnlös'} (min version)`.slice(0, 200)
  const { svar, data } = await api('/api/dokument', jsonKropp(json, 'POST'))
  if (!svar.ok) {
    sparaKopia.disabled = false
    besked.visa(data?.fel ?? 'Kunde inte spara kopian.')
    return
  }
  window.removeEventListener('beforeunload', varnaFörOsparat)
  await kvitteraKopia(lokalVersion)
  autosparning?.stäng()
  window.location.href = `/dokument?id=${encodeURIComponent(data.id)}`
})

// --- Ordräkning -----------------------------------------------------

document.addEventListener('selectionchange', () => {
  if (!redigerare || !modell) return
  const aktiv = document.activeElement
  // En dialog eller meny som tar fokus ska inte nollställa markeringen.
  if (aktiv && aktiv !== document.body && !aktiv.closest('#dok-innehall, #sidhuvud, #sidfot')) return
  const delar = redigerare.urval().filter((del) => del.blockIndex !== undefined && del.blockIndex !== null)
  const ändrad = JSON.stringify(delar) !== JSON.stringify(markeradeDelar)
  markeradeDelar = delar
  if (ändrad) uppdateraOrd()
})

function öppnaOrdräkning() {
  if (!modell) return
  const allt = modell.statistik()
  const del = markeradeDelar.length ? modell.statistik(markeradeDelar) : null
  const lästid = (minuter) => (minuter ? `${TAL.format(minuter)} min` : '–')
  const rader = [
    ['Ord', 'ord', TAL.format],
    ['Tecken med blanksteg', 'tecken', TAL.format],
    ['Tecken utan blanksteg', 'teckenUtanBlanksteg', TAL.format],
    ['Stycken', 'stycken', TAL.format],
    ['Lästid', 'lästidMinuter', lästid],
  ]
  ordrakningRader.replaceChildren(...rader.map(([namn, fält, format]) => {
    const rad = document.createElement('tr')
    rad.dataset.falt = fält
    const rubrik = document.createElement('th')
    rubrik.scope = 'row'
    rubrik.textContent = namn
    const hela = document.createElement('td')
    hela.textContent = format(allt[fält])
    const vald = document.createElement('td')
    vald.textContent = del ? format(del[fält]) : '–'
    rad.append(rubrik, hela, vald)
    return rad
  }))
  ordrakningNot.textContent = del
    ? 'Lästiden räknas på 230 ord i minuten. Sidhuvud och sidfot räknas inte.'
    : 'Markera text i dokumentet för att räkna bara den. Lästiden räknas på 230 ord i minuten.'
  if (!ordrakningdialog.open) ordrakningdialog.showModal()
}

// --- Versionshistorik -----------------------------------------------

const versioner = initieraVersioner({
  dialog: document.querySelector('#versionsdialog'),
  lista: document.querySelector('#versioner-lista'),
  visning: document.querySelector('#versioner-visning'),
  besked: document.querySelector('#versioner-besked'),
  sparaKnapp: document.querySelector('#versioner-spara'),
  återställKnapp: document.querySelector('#versioner-aterstall'),
  dokumentId: () => dok.id,
  klientId: KLIENT,
  // Det som står i fönstret ska vara sparat innan en version tas eller
  // återställs; annars hamnar de senaste ändringarna utanför historiken.
  sparaFörst: async () => {
    await autosparning?.vänta()
    await autosparning?.inväntaKö()
    return !autosparning?.ärKonflikt() && !autosparning?.harVäntande()
  },
  påÅterställd: () => {
    window.removeEventListener('beforeunload', varnaFörOsparat)
    autosparning?.stäng()
    window.location.reload()
  },
})

function öppnaVersioner() {
  if (autosparning?.ärKonflikt()) {
    besked.visa('Lös konflikten innan du öppnar versionshistoriken.')
    return
  }
  versioner.öppna()
}
sokKnapp.addEventListener('click', sök)
sokFalt.addEventListener('keydown', (händelse) => {
  if (händelse.key === 'Enter') {
    händelse.preventDefault()
    sök()
  }
})
sokFalt.addEventListener('input', uppdateraSökmarkeringar)

textForm.addEventListener('submit', (händelse) => {
  if (händelse.submitter?.value === 'ok' && !textFalt.value.trim()) {
    händelse.preventDefault()
    textFalt.focus()
  }
})

// Dialoger med både "Avbryt" och en primär knapp (i den ordningen i
// markupen, för rätt visuell layout) stänger annars som avbrutna om man
// trycker Enter i ett fält — webbläsaren väljer första submit-knappen i
// formuläret vid implicit inskickning, inte den primära.
function paEnterKlickaPrimär(form, ...fält) {
  const primär = form.querySelector('button[value="ok"]')
  if (!primär) return
  for (const f of fält) {
    f?.addEventListener('keydown', (händelse) => {
      if (händelse.key !== 'Enter') return
      händelse.preventDefault()
      primär.click()
    })
  }
}
paEnterKlickaPrimär(tabellForm, tabellRader, tabellKolumner)
paEnterKlickaPrimär(
  marginalForm,
  marginalTopp, marginalBotten, marginalVanster, marginalHoger, marginalVattenstampel,
)
paEnterKlickaPrimär(textForm, textFalt)

specialteckendialog?.addEventListener('click', (händelse) => {
  const knapp = händelse.target.closest('[data-tecken]')
  if (!knapp) return
  specialteckendialog.close()
  infogaSpecialtecken(knapp.dataset.tecken)
})

bildsok.addEventListener('input', () => {
  clearTimeout(bildsokTimer)
  bildsokTimer = setTimeout(() => fyllBilder(bildsok.value.trim()), 250)
})

// En modal dialog gör dokumentet inaktivt för window.find. Visa därför
// träffen i sitt sammanhang i dialogen, med samma sökning som Ersätt alla.
// Platsen för den visade träffen: textdelens ordningsnummer och teckenläge.
let träffplats = null
let visadTräff = null

function nollställSökning() {
  träffplats = null
  visadTräff = null
  ersattResultat.replaceChildren()
}

function efter(träff, plats) {
  return träff.delnr > plats.delnr || (träff.delnr === plats.delnr && träff.start >= plats.start)
}

// Visar första träffen på eller efter platsen och börjar om från början
// när dokumentet är slut. Träffarna räknas om varje gång, så att numret
// stämmer även efter en ersättning eller Ångra.
function visaTräff(plats, inledning = '') {
  const alla = [...modell.sökträffar(ersattSok.value, ersattSkiftlage.checked)]
  if (!alla.length) {
    nollställSökning()
    ersattResultat.textContent = `${inledning}${inledning ? 'Inga fler träffar.' : 'Inga träffar.'}`
    return null
  }
  let index = plats ? alla.findIndex((träff) => efter(träff, plats)) : 0
  if (index < 0) index = 0
  const träff = alla[index]
  visadTräff = träff
  träffplats = { delnr: träff.delnr, start: träff.start }
  const { text, start, slut } = träff
  const markering = document.createElement('mark')
  markering.textContent = text.slice(start, slut)
  ersattResultat.replaceChildren(
    `${inledning}Träff ${index + 1} av ${alla.length} · `,
    (start > 30 ? '…' : '') + text.slice(Math.max(0, start - 30), start),
    markering,
    text.slice(slut, slut + 30) + (slut + 30 < text.length ? '…' : ''),
  )
  return träff
}

ersattdialog.addEventListener('close', nollställSökning)
ersattSok.addEventListener('input', nollställSökning)
ersattSkiftlage.addEventListener('change', nollställSökning)
ersattNasta.addEventListener('click', () => {
  if (!ersattSok.value) return
  visaTräff(träffplats ? { delnr: träffplats.delnr, start: träffplats.start + 1 } : null)
})

// Ersätter bara den visade träffen och går vidare till nästa. Första
// trycket visar träffen, så att inget ersätts osett.
ersattEn.addEventListener('click', () => {
  if (!ersattSok.value) {
    ersattResultat.textContent = 'Ange vad som ska ersättas.'
    return
  }
  if (!visadTräff) {
    visaTräff(null)
    return
  }
  const träff = visadTräff
  if (!modell.ersättTräff(träff, ersattMed.value)) {
    visaTräff(träffplats)
    return
  }
  ritaOm()
  påÄndring('struktur')
  // Fortsätt efter den insatta texten: en ersättning som själv innehåller
  // sökordet ska inte hittas igen.
  visaTräff({ delnr: träff.delnr, start: träff.start + ersattMed.value.length }, 'Ersatt. ')
})

// Dialogen stänger annars direkt om man trycker Enter i fälten, eftersom
// "Stäng" är den enda knappen av typ submit i formuläret.
for (const fält of [ersattSok, ersattMed]) {
  fält.addEventListener('keydown', (händelse) => {
    if (händelse.key !== 'Enter') return
    händelse.preventDefault()
    ersattNasta.click()
  })
}

ersattAlla.addEventListener('click', () => {
  const term = ersattSok.value
  if (!term) {
    ersattResultat.textContent = 'Ange vad som ska ersättas.'
    return
  }
  nollställSökning()
  const antal = modell.ersättAlla(term, ersattMed.value, ersattSkiftlage.checked)
  if (!antal) {
    ersattResultat.textContent = 'Inga träffar.'
    return
  }
  ritaOm()
  påÄndring('struktur')
  ersattResultat.textContent = antal === 1 ? '1 träff ersattes.' : `${antal} träffar ersattes.`
})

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
      `/api/dokument/import?namn=${encodeURIComponent(fil.name)}`,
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
    window.location.href = `/dokument?id=${encodeURIComponent(data.id)}`
  } catch (fel) {
    setStatus('–')
    besked.visa(`Importen misslyckades: ${fel.message}`)
  }
})

titelFalt.addEventListener('input', () => {
  if (!modell) return
  modell.sättTitel(titelFalt.value)
  påÄndring()
})

document.addEventListener('keydown', (händelse) => {
  if (!modell) return
  const ctrl = händelse.ctrlKey || händelse.metaKey
  const iDokument = Boolean(
    document.activeElement?.closest?.('#dok-innehall, #sidhuvud, #sidfot'),
  )

  if (iDokument && (händelse.altKey && (händelse.key === 'ArrowUp' || händelse.key === 'ArrowDown'))) {
    const nu = redigerare?.aktuell()
    if (!nu || nu.cell) return
    händelse.preventDefault()
    const fokus = modell.flyttaBlock(nu.blockIndex, händelse.key === 'ArrowUp' ? -1 : 1)
    if (fokus) {
      redigerare.rita()
      redigerare.fokusera(fokus.blockIndex, null, 0)
      påÄndring()
    }
    return
  }

  if (iDokument && ctrl) {
    const tangent = händelse.key.toLowerCase()
    if (!händelse.shiftKey && (tangent === 'b' || tangent === 'i' || tangent === 'u')) {
      händelse.preventDefault()
      const format = tangent === 'b' ? 'fet' : tangent === 'i' ? 'kursiv' : 'understruken'
      document.querySelector(`[data-format="${format}"]`)?.click()
      return
    }
    if (tangent === 'k') {
      händelse.preventDefault()
      infogaLänk()
      return
    }
    if (händelse.key === 'Enter') {
      händelse.preventDefault()
      infogaSidbrytning()
      return
    }
  }

  if (!ctrl) return
  const tangent = händelse.key.toLowerCase()
  if (händelse.shiftKey && tangent === 'c') {
    händelse.preventDefault()
    öppnaOrdräkning()
    return
  }
  if (!händelse.shiftKey && tangent === 'h') {
    händelse.preventDefault()
    öppnaErsätt()
    return
  }
  // I vanliga textfält (dialoger, sökrutan, titeln, kommentarer) hör Ångra
  // och Gör om till fältet. Annars ångras dokumentet bakom en öppen dialog.
  const mål = händelse.target
  const iFält = !iDokument && (mål instanceof HTMLInputElement ||
    mål instanceof HTMLTextAreaElement || mål instanceof HTMLSelectElement ||
    mål?.isContentEditable)
  if (iFält && (tangent === 'z' || tangent === 'y')) return
  if (!händelse.shiftKey && tangent === 'z') {
    händelse.preventDefault()
    ångra()
  } else if ((händelse.shiftKey && tangent === 'z') || tangent === 'y') {
    händelse.preventDefault()
    görOm()
  } else if (tangent === 's') {
    händelse.preventDefault()
    autosparning?.sparaNu()
  }
})

document.addEventListener('click', (händelse) => {
  const knapp = händelse.target.closest('[data-kommando]')
  if (!knapp) return
  const kommando = knapp.dataset.kommando
  const kräverDokument = [
    'ladda-ner', 'skriv-ut', 'tabell', 'bild', 'lank', 'fotnot', 'sidbrytning', 'ersatt', 'marginaler',
    'klipp-ut', 'kopiera', 'klistra-in', 'specialtecken', 'visa-rubriknumrering', 'datum-tid',
    'visa-radnumrering', 'innehallsforteckning', 'ordrakning', 'versioner',
  ]
  if (kräverDokument.includes(kommando) && !modell) {
    besked.visa('Öppna ett dokument först.')
    return
  }

  if (kommando === 'nytt') nyttDokument()
  else if (kommando === 'importera') importera()
  else if (kommando === 'ladda-ner') laddaNer()
  else if (kommando === 'skriv-ut') skrivUt(modell?.data().sida)
  else if (kommando === 'ta-bort') taBort()
  else if (kommando === 'tabell') infogaTabell()
  else if (kommando === 'bild') öppnaBildDialog()
  else if (kommando === 'fotnot') infogaFotnot()
  else if (kommando === 'lank') infogaLänk()
  else if (kommando === 'sidbrytning') infogaSidbrytning()
  else if (kommando === 'innehallsforteckning') infogaInnehallsforteckning()
  else if (kommando === 'ersatt') öppnaErsätt()
  else if (kommando === 'marginaler') öppnaMarginaler()
  else if (kommando.startsWith('tabell-')) tabellKommando(kommando)
  else if (kommando === 'klipp-ut') klippUtKopieraKlistraIn('cut')
  else if (kommando === 'kopiera') klippUtKopieraKlistraIn('copy')
  else if (kommando === 'klistra-in') klippUtKopieraKlistraIn('paste')
  else if (kommando === 'visa-linjal') växlaLinjal()
  else if (kommando === 'helskarm') växlaHelskärm()
  else if (kommando === 'zoom-in') justeraZoom(25)
  else if (kommando === 'zoom-ut') justeraZoom(-25)
  else if (kommando === 'kortkommandon') kortkommandodialog.showModal()
  else if (kommando === 'ordrakning') öppnaOrdräkning()
  else if (kommando === 'versioner') öppnaVersioner()
  else if (kommando === 'specialtecken') öppnaSpecialtecken()
  else if (kommando === 'datum-tid') infogaSpecialtecken(formateraDatumTid())
  else if (kommando === 'visa-radnumrering') växlaRadnumrering()
  else if (kommando === 'visa-rubriknumrering') växlaRubriknumrering()
  else if (kommando === 'stang') window.location.href = '/'
})

function iRedigerbartFält() {
  return Boolean(document.activeElement?.closest?.('#dok-innehall, #sidhuvud, #sidfot'))
}

async function klippUtKopieraKlistraIn(åtgärd) {
  if (!iRedigerbartFält()) {
    besked.visa('Klicka i dokumenttexten först.')
    return
  }
  if (åtgärd === 'cut') document.execCommand('cut')
  else if (åtgärd === 'copy') document.execCommand('copy')
  else {
    try {
      const text = await navigator.clipboard.readText()
      document.execCommand('insertText', false, text)
    } catch {
      besked.visa('Använd Ctrl+V för att klistra in.')
    }
  }
}

function växlaLinjal() {
  if (!linjal) return
  const dold = linjal.hidden
  linjal.hidden = !dold
  localStorage.setItem('ting-visa-linjal', String(linjal.hidden ? 'nej' : 'ja'))
}

function växlaHelskärm() {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen()
}

function justeraZoom(delta) {
  if (!zoomVal) return
  const alternativ = Array.from(zoomVal.options).map((o) => Number(o.value))
  const nuIndex = alternativ.indexOf(Number(zoomVal.value))
  const index = Math.min(
    alternativ.length - 1,
    Math.max(0, (nuIndex === -1 ? alternativ.indexOf(100) : nuIndex) + (delta > 0 ? 1 : -1)),
  )
  zoomVal.value = String(alternativ[index])
  zoomVal.dispatchEvent(new Event('change'))
}

const id = new URLSearchParams(window.location.search).get('id')
if (id) {
  öppna(id).catch((fel) => {
    console.error(fel)
    besked.visa('Kunde inte öppna dokumentet.')
    visaStart()
  })
} else {
  visaStart().catch((fel) => {
    console.error(fel)
    besked.visa('Kunde inte läsa dokumentlistan.')
  })
}

document.addEventListener('lokalt-sparad', ({ detail }) => {
  if (dok?.id !== detail.serverId || dok.version !== detail.lokalVersion) return
  dok.version = detail.version
  modell.sättVersion(detail.version)
  if (!autosparning.harVäntande()) setStatus('Synkat')
})
