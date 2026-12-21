import { fältfel } from '../kontor/tillstand.js'
import { api, jsonKropp } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { skapaBesked } from '../kontor/besked.js'
import { skapaAutosparning } from '../kontor/autosparning.js'
import { kopplaMeny } from '../kontor/meny.js'
import { bekräfta, fråga } from '../kontor/bekraftelse.js'
import { initieraKommentarer } from '../kontor/kommentarer.js'
import { skapaPersonvaljare } from '../kontor/personvaljare.js'
import { lika, skillnad, tillämpa } from './samarbete.js'
import { skapaModell } from './modell.js'
import { skapaGantt, MAX_DAGAR } from './gantt.js'
import { byggCsv } from './csv.js'
import { projektläge, lägestext, ärFörsenad, idagIso } from './lage.js'
import { beräknaKritiskLinje, beräknaMarginal } from './kritisklinje.js'
import { kopplaUppföljning } from './uppfoljning.js'
import { kopplaVyer } from './vyer.js'
import { kopplaUppgifter } from './koppling.js'
import { skapaTavla } from './tavla.js'

const startvy = document.querySelector('#startvy')
const projektlista = document.querySelector('#projektlista')
const nyKnapp = document.querySelector('#ny-projekt')
const redigerareEl = document.querySelector('#redigerare')
const titelFalt = document.querySelector('#titel')
const sparatFalt = document.querySelector('#sparat')
const presVisare = document.querySelector('#pres-visare')
const verktygsrad = document.querySelector('#verktygsrad')
const zoomval = document.querySelector('#zoomval')
const konflikt = document.querySelector('#konflikt')
const konfliktText = document.querySelector('#konflikt-text')
const laddaOm = document.querySelector('#ladda-om')
const uppgiftslistaEl = document.querySelector('#uppgiftslista')
const uppgiftslistaRotEl = document.querySelector('#uppgiftslista-rot')
const ganttRotEl = document.querySelector('#gantt-rot')
const lägeEl = document.querySelector('#projekt-lage')
const lägeText = document.querySelector('#projekt-lage-text')
const lägeFyllning = document.querySelector('#projekt-lage-fyllning')
const tomtProjekt = document.querySelector('#tomt-projekt')
const filterEl = document.querySelector('#projekt-filter')
const filterSök = document.querySelector('#filter-sok')
const filterFas = document.querySelector('#filter-fas')
const filterStatus = document.querySelector('#filter-status')
const filterMina = document.querySelector('#filter-mina')
const filterAntal = document.querySelector('#filter-antal')
const filterRensa = document.querySelector('#filter-rensa')
const tavlaEl = document.querySelector('#tavla')
const splitEl = document.querySelector('#projekt-split')
const visaSchemaKnapp = document.querySelector('#visa-schema')
const visaTavlaKnapp = document.querySelector('#visa-tavla')

const besked = skapaBesked(document.querySelector('#besked'))

const KLIENT = globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`

let projekt = null
let modell = null
let autosparning = null
let kommentarer = null
let personValjare = null
let rader = []
// Marginal per uppgift, räknad om vid varje ritning. Tom karta vid cykel.
let marginaler = new Map()
let jag = null

const gantt = skapaGantt({
  element: ganttRotEl,
  påKlicka: (id) => öppnaUppgiftDialog(id),
  påÄndraDatum: (id, datum) => {
    modell?.uppdateraUppgift(id, datum)
    påÄndring()
  },
})

const ritaUppföljning = kopplaUppföljning({
  historik: () => projekt.historik ?? [],
  sparat: async () => {
    await autosparning.vänta()
    return !autosparning.harVäntande() && !autosparning.ärKonflikt()
  },
  hämta: () => modell.data(),
  ändra: påÄndring,
  öppna: öppnaUppgiftDialog,
})

function initialer(namn) {
  const delar = String(namn ?? '').normalize().match(/\p{L}+/gu) ?? []
  if (!delar.length) return '?'
  const tecken = delar.length > 1 ? [[...delar[0]][0], [...delar.at(-1)][0]] : [...delar[0]].slice(0, 2)
  return tecken.join('').toUpperCase()
}

function avatarfärg(seed) {
  const palett = ['#1a73e8', '#188038', '#d93025', '#f29900', '#9334e6', '#007b83', '#e8710a', '#5f6368']
  let summa = 0
  for (const tecken of String(seed ?? '')) summa = (summa * 31 + tecken.codePointAt(0)) >>> 0
  return palett[summa % palett.length]
}

function klockslag(iso) {
  if (!iso) return '–'
  return new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))
}

function setStatus(text, fel = false) {
  sparatFalt.textContent = text
  sparatFalt.classList.toggle('fel', fel)
}

// --- Startvyn --------------------------------------------------------

async function visaStart() {
  startvy.hidden = false
  redigerareEl.hidden = true
  verktygsrad.hidden = true
  titelFalt.hidden = true
  document.title = 'Projekt · ting'

  const { svar, data } = await api('/api/projekt')
  if (!svar.ok) {
    projektlista.replaceChildren(Object.assign(document.createElement('p'), {
      className: 'tom-lista',
      textContent: 'Kunde inte läsa projektlistan.',
    }))
    return
  }
  ritaProjektlista(data.projekt ?? [])
}

function ritaProjektlista(lista) {
  projektlista.replaceChildren()
  if (!lista.length) {
    projektlista.append(Object.assign(document.createElement('p'), {
      className: 'tom-lista',
      textContent: 'Inga projekt än.',
    }))
    return
  }

  for (const post of lista) {
    const rad = document.createElement('div')
    rad.className = 'projektrad'

    const namn = document.createElement('button')
    namn.type = 'button'
    namn.className = 'projektrad-namn'
    namn.textContent = post.titel || 'Namnlöst'
    namn.addEventListener('click', () => {
      window.location.href = `/projekt?id=${encodeURIComponent(post.id)}`
    })

    const meta = document.createElement('span')
    meta.className = 'projektrad-meta'
    const antal = post.antalUppgifter ?? 0
    if (antal) {
      const mätare = document.createElement('span')
      mätare.className = 'projektrad-matare'
      mätare.setAttribute('aria-hidden', 'true')
      const fyllning = document.createElement('span')
      fyllning.style.width = `${Math.max(0, Math.min(100, post.framsteg ?? 0))}%`
      mätare.append(fyllning)
      const läge = document.createElement('span')
      läge.textContent = `${post.klara ?? 0} av ${antal} klara`
      meta.append(mätare, läge)
      if (post.forsenade) {
        const sena = document.createElement('span')
        sena.className = 'projektrad-sena'
        sena.textContent = post.forsenade === 1 ? '1 försenad' : `${post.forsenade} försenade`
        meta.append(sena)
      }
    } else {
      meta.append(Object.assign(document.createElement('span'), { textContent: 'Inga uppgifter än' }))
    }
    meta.append(Object.assign(document.createElement('span'), {
      className: 'projektrad-tid',
      textContent: klockslag(post.andrad),
    }))

    const bort = document.createElement('button')
    bort.type = 'button'
    bort.className = 'knapp-liten farlig'
    bort.textContent = 'Ta bort'
    bort.setAttribute('aria-label', `Ta bort ${post.titel || 'Namnlöst'}`)
    bort.addEventListener('click', async () => {
      const ok = await bekräfta({ titel: 'Ta bort projekt', text: `Ta bort "${post.titel || 'Namnlöst'}"?` })
      if (!ok) return
      bort.disabled = true
      const resultat = await api(`/api/projekt/${post.id}`, { method: 'DELETE' })
      if (!resultat.svar.ok) {
        bort.disabled = false
        // Någon annan kan ha hunnit ta bort projektet: läs om listan då.
        if (resultat.svar.status === 404) return visaStart()
        besked.visa(resultat.data?.fel ?? 'Kunde inte ta bort projektet.')
        return
      }
      await visaStart()
    })

    rad.append(namn, meta, bort)
    projektlista.append(rad)
  }
}

async function nyttProjekt() {
  const titel = await fråga({
    titel: 'Nytt projekt',
    etikett: 'Titel',
    platshållare: 'T.ex. Webblansering',
    bekräftaText: 'Skapa',
  })
  if (titel === null) return
  const { svar, data } = await api('/api/projekt', jsonKropp({ titel }, 'POST'))
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Kunde inte skapa projektet.')
    return
  }
  window.location.href = `/projekt?id=${encodeURIComponent(data.id)}`
}

// --- Redigeraren -------------------------------------------------------

function läggTillDagarIso(iso, antal) {
  const [år, månad, dag] = iso.split('-').map(Number)
  const d = new Date(år, månad - 1, dag)
  d.setDate(d.getDate() + antal)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// --- Filter -------------------------------------------------------------
// Filtret arbetar bara på vad som visas: modellen och det som sparas rörs
// inte. Schemat och listan ritas från samma rader, så de följs åt.

kopplaVyer({
  nyckel: () => 'ting-projekt-vyer:' + jag.id + ':' + projekt.id,
  läsFilter: () => ({
    sök: filterSök.value, fas: filterFas.value, status: filterStatus.value, mina: filterMina.checked, vyläge,
  }),
  använd(vy) {
    filterSök.value = vy.sök ?? ''
    filterFas.value = vy.fas
    if (vy.fas && !filterFas.value) besked.visa('Fasen är borttagen. Visar alla faser.')
    filterStatus.value = vy.status
    filterMina.checked = vy.mina === true
    sättVyläge(vy.vyläge === 'tavla' ? 'tavla' : 'schema')
  },
})

function filterAktivt() {
  return Boolean(filterSök.value.trim() || filterFas.value || filterStatus.value || filterMina.checked)
}

function uppgiftSynlig(u, idag) {
  const text = filterSök.value.trim().toLowerCase()
  if (text && !`${u.titel} ${u.beskrivning ?? ''}`.toLowerCase().includes(text)) return false
  if (filterFas.value && (u.fas ?? '') !== (filterFas.value === 'utan' ? '' : filterFas.value)) return false
  if (filterStatus.value === 'forsenad') {
    if (!ärFörsenad(u, idag)) return false
  } else if (filterStatus.value === 'kritisk') {
    if (marginaler.get(u.id) !== 0) return false
  } else if (filterStatus.value && u.status !== filterStatus.value) return false
  if (filterMina.checked) {
    const mina = (u.tilldelad ?? []).some((p) => p.id === jag?.id ||
      (jag?.epost && p.epost && p.epost.toLowerCase() === jag.epost.toLowerCase()))
    if (!mina) return false
  }
  return true
}

function fyllFasfilter(faser) {
  const valt = filterFas.value
  const val = [['', 'Alla faser'], ...faser.map((fas) => [fas.id, fas.namn]), ['utan', 'Utan fas']]
  filterFas.replaceChildren(...val.map(([värde, text]) => {
    const nod = document.createElement('option')
    nod.value = värde
    nod.textContent = text
    return nod
  }))
  filterFas.value = val.some(([värde]) => värde === valt) ? valt : ''
}

function uppdateraFilterrad(synliga, totalt) {
  const aktivt = filterAktivt()
  filterEl.hidden = totalt === 0
  filterRensa.hidden = !aktivt
  filterAntal.textContent = aktivt
    ? `${synliga} av ${totalt} uppgifter`
    : `${totalt} uppgifter`
}

for (const fält of [filterSök, filterFas, filterStatus, filterMina]) {
  fält.addEventListener(fält === filterSök ? 'input' : 'change', ritaAllt)
}
filterRensa.addEventListener('click', () => {
  filterSök.value = ''
  filterFas.value = ''
  filterStatus.value = ''
  filterMina.checked = false
  ritaAllt()
})

function byggRader() {
  const data = modell.data()
  const ut = []
  const idag = idagIso()
  fyllFasfilter(data.faser)
  const synliga = data.uppgifter.filter((u) => uppgiftSynlig(u, idag))
  uppdateraFilterrad(synliga.length, data.uppgifter.length)
  const grupper = new Map(data.faser.map(fas => [fas.id, []]))
  const övriga = []
  for (const u of synliga) (grupper.get(u.fas) ?? övriga).push(u)
  function grupp(fas, uppgifter, färg) {
    if (fas) ut.push({ typ: 'fas', fas, färg })
    for (const uppgift of uppgifter) ut.push({ typ: 'uppgift', uppgift, färg })
  }
  const aktivt = filterAktivt()
  data.faser.forEach((fas, i) => {
    const färg = 'color-mix(in srgb, var(--accent) ' + (100 - i % 4 * 23) + '%, var(--bleck))'
    // En tom fas hör hemma i den ofiltrerade vyn, men inte i ett urval:
    // då är rubriken bara en rad utan innehåll.
    if (aktivt && grupper.get(fas.id).length === 0) return
    grupp(fas, grupper.get(fas.id), färg)
  })
  if (övriga.length) grupp(data.faser.length ? { id: null, namn: 'Utan fas' } : null, övriga, 'var(--damp)')
  return ut
}

function ritaUppgiftslista() {
  uppgiftslistaEl.replaceChildren()
  const idag = idagIso()
  for (const rad of rader) {
    if (rad.typ === 'fas') {
      const header = document.createElement('div')
      header.className = 'fasrad'
      header.style.setProperty('--fas', rad.färg)
      const prick = document.createElement('span')
      prick.className = 'fasrad-prick'
      const fasnamn = document.createElement('span')
      fasnamn.className = 'fasrad-namn'
      fasnamn.textContent = rad.fas.namn
      fasnamn.title = rad.fas.namn
      header.append(prick, fasnamn)
      if (rad.fas.id) {
        const bort = document.createElement('button')
        bort.type = 'button'
        bort.className = 'fasrad-bort'
        bort.textContent = 'Ta bort fas'
        bort.addEventListener('click', async () => {
          const medlemmar = () => modell.data().uppgifter.filter(u => u.fas === rad.fas.id).map(u => u.id)
          const före = medlemmar()
          const ok = await bekräfta({ titel: 'Ta bort fas', text: `Ta bort fasen "${rad.fas.namn}"? Uppgifterna behålls.` })
          if (!ok) return
          if (!lika(före, medlemmar()) || !modell.data().faser.some(f => lika(f, rad.fas))) {
            return besked.visa('Fasen har ändrats. Kontrollera uppgifterna innan du tar bort fasen.')
          }
          modell.taBortFas(rad.fas.id)
          påÄndring()
        })
        header.append(bort)
      }
      uppgiftslistaEl.append(header)
      continue
    }

    const u = rad.uppgift
    const knapp = document.createElement('button')
    knapp.type = 'button'
    const sen = ärFörsenad(u, idag)
    knapp.dataset.id = u.id
    knapp.className = `uppgiftsrad status-${u.status}${sen ? ' forsenad' : ''}`

    const titel = document.createElement('span')
    titel.className = 'uppgiftsrad-titel'
    if (u.typ === 'milstolpe') {
      const ikon = document.createElement('span')
      ikon.className = 'uppgiftsrad-milstolpe-ikon'
      ikon.title = 'Milstolpe'
      titel.append(ikon)
    }
    titel.append(document.createTextNode(u.titel))
    knapp.append(titel)

    const personer = document.createElement('span')
    personer.className = 'uppgiftsrad-personer'
    for (const p of (u.tilldelad ?? []).slice(0, 4)) {
      const avatar = document.createElement('span')
      avatar.className = 'uppgiftsrad-avatar'
      avatar.style.setProperty('--avatar-farg', avatarfärg(p.epost || p.id || p.namn))
      avatar.textContent = initialer(p.namn)
      avatar.title = p.namn
      personer.append(avatar)
    }
    knapp.append(personer)

    const start = document.createElement('span')
    start.className = 'uppgiftsrad-datum'
    start.textContent = u.start
    knapp.append(start)

    const slut = document.createElement('span')
    slut.className = 'uppgiftsrad-datum'
    slut.textContent = u.slut
    if (sen) {
      slut.classList.add('uppgiftsrad-sen')
      slut.title = 'Försenad: slutdatumet har passerat'
      const märke = document.createElement('span')
      märke.className = 'dold-text'
      märke.textContent = ' (försenad)'
      slut.append(märke)
    }
    knapp.append(slut)

    // Marginal: dagar kvar innan uppgiften skjuter projektets sista dag
    // framför sig. Noll betyder att den styr slutdatumet.
    const marginal = document.createElement('span')
    marginal.className = 'uppgiftsrad-marginal'
    const dagar = marginaler.get(u.id)
    if (dagar === undefined) {
      marginal.textContent = '–'
      marginal.title = 'Marginalen kan inte räknas ut: beroendena bildar en slinga'
    } else if (dagar === 0) {
      marginal.textContent = 'ingen'
      marginal.classList.add('uppgiftsrad-ingen-marginal')
      marginal.title = 'Ingen marginal: blir uppgiften sen flyttas projektets slutdatum'
    } else {
      marginal.textContent = `${dagar} d`
      marginal.title = `${dagar} dagars marginal innan projektets slutdatum påverkas`
    }
    knapp.append(marginal)

    const framsteg = document.createElement('span')
    framsteg.className = 'uppgiftsrad-framsteg'
    if (u.typ !== 'milstolpe') {
      const fyllning = document.createElement('span')
      fyllning.style.width = `${Math.max(0, Math.min(100, u.framsteg))}%`
      framsteg.append(fyllning)
    }
    knapp.append(framsteg)

    knapp.addEventListener('click', () => öppnaUppgiftDialog(u.id))
    uppgiftslistaEl.append(knapp)
  }
}

function ritaGantt() {
  const uppgifter = modell?.data().uppgifter ?? []
  const idag = idagIso()
  const försenade = new Set(uppgifter.filter((u) => ärFörsenad(u, idag)).map((u) => u.id))
  gantt.rita(rader, beräknaKritiskLinje(uppgifter, marginaler), försenade, modell.data().baslinje)
}

// Sammanfattningen ovanför schemat och det tomma läget följer modellen.
function ritaLäge() {
  const data = modell.data()
  const läge = projektläge(data.uppgifter)
  lägeEl.hidden = läge.antal === 0
  lägeText.textContent = lägestext(läge)
  lägeFyllning.style.width = `${läge.framsteg}%`
  lägeEl.classList.toggle('har-forsenade', läge.forsenade > 0)
  const tomt = data.uppgifter.length === 0 && data.faser.length === 0
  tomtProjekt.hidden = !tomt
}

// --- Tavla --------------------------------------------------------------
// Tavlan delar filter, marginal och färger med listan; bara ordningen skiljer.

let vyläge = 'schema'

const tavla = skapaTavla({
  element: tavlaEl,
  initialer,
  avatarfärg,
  påÖppna: (id) => öppnaUppgiftDialog(id),
  påFlytta: (id, status) => {
    const u = modell?.data().uppgifter.find((post) => post.id === id)
    if (!u || u.status === status) return
    modell.uppdateraUppgift(id, {
      status,
      framsteg: status === 'klar' ? 100 : status === 'ej-paborjad' ? 0 : Math.min(u.framsteg, 95),
      klardatum: status === 'klar' ? idagIso() : null,
    })
    påÄndring()
  },
})

function sättVyläge(nytt) {
  vyläge = nytt
  const tavlaVald = nytt === 'tavla'
  splitEl.hidden = tavlaVald
  tavlaEl.hidden = !tavlaVald
  for (const [knapp, vald] of [[visaSchemaKnapp, !tavlaVald], [visaTavlaKnapp, tavlaVald]]) {
    knapp.classList.toggle('aktiv', vald)
    knapp.setAttribute('aria-pressed', String(vald))
  }
  // Zoom och Idag styr bara schemat.
  for (const fält of [zoomval, document.querySelector('#ga-till-idag')]) {
    if (fält) fält.disabled = tavlaVald
  }
  ritaAllt()
}

visaSchemaKnapp.addEventListener('click', () => sättVyläge('schema'))
visaTavlaKnapp.addEventListener('click', () => sättVyläge('tavla'))

function ritaTavla() {
  const data = modell.data()
  const idag = idagIso()
  const uppgifter = rader.filter((rad) => rad.typ === 'uppgift').map((rad) => rad.uppgift)
  const färger = new Map(rader.filter((rad) => rad.typ === 'uppgift')
    .map((rad) => [rad.uppgift.id, rad.färg]))
  tavla.rita({
    uppgifter,
    faser: data.faser,
    alla: data.uppgifter,
    marginaler,
    färger,
    försenade: new Set(uppgifter.filter((u) => ärFörsenad(u, idag)).map((u) => u.id)),
  })
}

function ritaAllt() {
  marginaler = beräknaMarginal(modell?.data().uppgifter ?? [])
  rader = byggRader()
  // Bara den vy som syns ritas: med hundratals uppgifter är schemat det
  // dyraste arbetet, och det ritas om när man går tillbaka till det.
  if (vyläge === 'tavla') {
    ritaTavla()
  } else {
    ritaUppgiftslista()
    ritaGantt()
  }
  ritaLäge()
  ritaUppföljning()
  ritaMarkeringar()
}

let föregåendePlan
const ångra = []
const görOm = []

function historikKnapp(id, text, från, till) {
  const knapp = document.createElement('button')
  knapp.id = id
  knapp.type = 'button'
  knapp.className = 'knapp-liten'
  knapp.textContent = text
  knapp.disabled = true
  knapp.addEventListener('click', () => {
    if (!från.length || autosparning.ärKonflikt()) return
    const steg = från.at(-1)
    const { plan, fel } = tillämpa(modell.data(), steg, från === ångra)
    if (fel) return besked.visa(fel + ' Planen behålls.')
    till.push(från.pop())
    modell = skapaModell(plan)
    visaHistorik()
    ritaAllt()
    autosparning.schemalägg()
  })
  return knapp
}

const ångraKnapp = historikKnapp('projekt-angra', 'Ångra', ångra, görOm)
const görOmKnapp = historikKnapp('projekt-gor-om', 'Gör om', görOm, ångra)
verktygsrad.querySelector('.verktygsgrupp').append(ångraKnapp, görOmKnapp)
document.addEventListener('keydown', e => {
  if (!modell || !(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('dialog[open]') ||
      e.target.closest('input,textarea,select,[contenteditable]')) return
  const tangent = e.key.toLowerCase()
  if (tangent !== 'z' && tangent !== 'y') return
  e.preventDefault()
  const knapp = e.shiftKey || tangent === 'y' ? görOmKnapp : ångraKnapp
  knapp.click()
})

function visaHistorik() {
  föregåendePlan = structuredClone(modell.data())
  ångraKnapp.disabled = !ångra.length
  görOmKnapp.disabled = !görOm.length
}

function påÄndring() {
  const steg = skillnad(föregåendePlan, modell.data(), true)
  if (steg.length) {
    ångra.push(steg)
    if (ångra.length > 50) ångra.shift()
    görOm.length = 0
    visaHistorik()
  }
  ritaAllt()
  autosparning?.schemalägg()
}

function skrollaSynk(källa, mål) {
  let låst = false
  källa.addEventListener('scroll', () => {
    if (låst) return
    låst = true
    mål.scrollTop = källa.scrollTop
    låst = false
  })
}

kommentarer = initieraKommentarer({
  svar: true,
  hämta: () => modell?.data().kommentarer ?? [],
  läggTill: (text, extra) => {
    if (modell?.läggTillKommentar(text, null, extra)) autosparning?.schemalägg()
  },
  lös: (id, lost) => {
    modell?.sättKommentarLöst(id, lost)
    autosparning?.schemalägg()
  },
  taBort: (id) => {
    modell?.taBortKommentar(id)
    autosparning?.schemalägg()
  },
})

let pågåendeSparning = Promise.resolve()

window.addEventListener('pageshow', (händelse) => {
  if (händelse.persisted && projekt) window.location.reload()
})

function visaPlan(data) {
  modell = skapaModell(data)
  if (titelFalt.value !== data.titel) titelFalt.value = data.titel
  document.title = `${data.titel || 'Namnlöst'} · Projekt · ting`
  visaHistorik()
  ritaAllt()
  kommentarer.rita()
}

// Varje försök kontrolleras mot serverns versionsnummer. Om två flikar
// hann ändra olika kort lägger vi om även de ändringar som tillkommit
// under anropet innan vi försöker igen. Behåll utkastet vid krock.
async function skickaPlan(slutspara) {
  for (let försök = 0; försök < 5; försök++) {
    const json = modell.tillJson()
    json.titel = titelFalt.value.trim()
    const { svar, data } = await api(`/api/projekt/${projekt.id}`, {
      ...jsonKropp({ ...json, version: projekt.version }), slutspara,
    })
    if (svar.status !== 409 || !data?.aktuell) return { svar, data }
    const { plan, fel } = tillämpa(data.aktuell, skillnad(projekt, modell.data()))
    if (fel) return { svar, data: { ...data, fel } }
    projekt = data.aktuell
    visaPlan(plan)
  }
  throw new Error('Flera andra sparar just nu. Försök igen.')
}

function sparaProjektet(_, slutspara) {
  pågåendeSparning = skickaPlan(slutspara)
  return pågåendeSparning
}

async function öppna(id) {
  const { svar, data } = await api(`/api/projekt/${encodeURIComponent(id)}`)
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Projektet finns inte.')
    // Adressen pekar inte längre på något: gå till listan så att en
    // omladdning inte visar samma fel igen.
    window.history.replaceState(null, '', '/projekt')
    return visaStart()
  }

  projekt = data
  modell = skapaModell(data)
  visaHistorik()

  autosparning = skapaAutosparning({
    // Läs vid sändning så att en köad sparning utgår från en eventuell
    // sammanslagning i föregående sparning.
    data: () => null,
    fördröjning: 350,
    spara: sparaProjektet,
    påStatus: (status) => {
      if (status.typ === 'sparar') {
        setStatus('Sparar…')
      } else if (status.typ === 'sparat') {
        modell.sättVersion(status.data.version)
        projekt = status.data
        ritaUppföljning()
        if (!autosparning.harVäntande() && skillnad(modell.data(), projekt).length) visaPlan(projekt)
        setStatus(`Sparat ${klockslag(status.data.andrad)}`)
      } else if (status.typ === 'konflikt') {
        konflikt.hidden = false
        konfliktText.textContent = (status.data?.fel || 'Samtidig ändring.') + ' Din version är inte sparad. Hämta en kopia före omladdning.'
        setStatus('Konflikt', true)
      } else if (status.typ === 'fel') {
        setStatus(`Kunde inte spara: ${status.fel.message}`, true)
      }
    },
  })

  anslutLiveStrom(id)

  startvy.hidden = true
  redigerareEl.hidden = false
  verktygsrad.hidden = false
  titelFalt.hidden = false
  titelFalt.value = data.titel ?? ''
  document.title = `${data.titel || 'Namnlöst'} · Projekt · ting`
  ritaAllt()
  gantt.gåTillIdag()
  kommentarer?.rita()
  setStatus('–')
}

skrollaSynk(uppgiftslistaEl, ganttRotEl)
skrollaSynk(ganttRotEl, uppgiftslistaEl)

// --- Live-närvaro och autouppdatering ---------------------------------

const markeringar = new Map()
let deltagare = []
let ansluten = false
let markerad = null
let markeringKö = Promise.resolve()

function markera(uppgift) {
  markerad = uppgift
  if (!ansluten) return
  markeringKö = markeringKö.then(() => api(`/api/projekt/${projekt.id}/markering`,
    jsonKropp({ klientId: KLIENT, uppgift }, 'POST'))).catch(() => {})
}

function ritaMarkeringar() {
  for (const nod of redigerareEl.querySelectorAll('.projekt-markering')) nod.remove()
  for (const person of deltagare) {
    const id = markeringar.get(person.klientId)
    if (!id) continue
    const nod = (vyläge === 'tavla' ? tavlaEl : uppgiftslistaEl)
      .querySelector(`[data-id="${CSS.escape(id)}"] :is(.tavlakort-titel,.uppgiftsrad-titel)`)
    if (!nod) continue
    const märke = document.createElement('span')
    märke.className = 'projekt-markering'
    märke.title = person.namn
    märke.textContent = person.initialer
    märke.style.setProperty('--avatar-farg', person.farg)
    nod.prepend(märke)
  }
}

function ritaVisare(visare) {
  if (!presVisare) return
  const övriga = visare.filter((person) => person.klientId !== KLIENT)
  deltagare = övriga
  for (const id of markeringar.keys()) {
    if (!övriga.some(person => person.klientId === id)) markeringar.delete(id)
  }
  ritaMarkeringar()
  presVisare.replaceChildren(
    ...övriga.map((person) => {
      const el = document.createElement('span')
      el.className = 'dok-visare-person'
      el.style.setProperty('--visare-farg', person.farg || '#137333')
      el.textContent = person.initialer || '?'
      el.title = person.namn || 'Okänd'
      return el
    }),
  )
  presVisare.hidden = övriga.length === 0
}

function anslutLiveStrom(id) {
  let källa
  try {
    källa = new EventSource(`/api/projekt/${encodeURIComponent(id)}/strom?klient=${encodeURIComponent(KLIENT)}`)
  } catch {
    return
  }
  källa.addEventListener('error', () => {
    ansluten = false
    ritaVisare([])
  })
  källa.addEventListener('markering', e => {
    const { klientId, uppgift } = JSON.parse(e.data)
    markeringar.set(klientId, uppgift)
    ritaMarkeringar()
  })
  källa.addEventListener('valkommen', (e) => {
    ansluten = true
    if (markerad) markera(markerad)
    try {
      ritaVisare(JSON.parse(e.data).visare ?? [])
    } catch {
      // Trasig payload — ignorera.
    }
  })
  källa.addEventListener('visare', (e) => {
    try {
      ritaVisare(JSON.parse(e.data).visare ?? [])
    } catch {
      // Trasig payload — ignorera.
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
    setTimeout(() => hanteraFjärrSparat(payload), 250)
  })
}

// Någon annan har sparat. Finns inget osparat här hämtas den nya versionen
// in i den öppna sidan. Sidan laddas inte om: en öppen dialog med halvskriven
// text, rullningsläget och zoomen ska finnas kvar.
let hämtarFjärr = false
let nästaFjärrversion = 0

// Chrome kan behålla strömmen genom ett kort avbrott trots att GET för
// senaste ändringen misslyckades. Då kommer inget nytt välkomstbesked.
window.addEventListener('online', () => {
  if (projekt) hanteraFjärrSparat({ version: Number.MAX_SAFE_INTEGER })
})

async function hanteraFjärrSparat(payload) {
  // Beskedet om den egna sparningen kan komma före svaret på den. Vänta in
  // svaret, annars ser den egna versionen ut som någon annans.
  await pågåendeSparning.catch(() => {})
  if (!projekt || payload.version <= projekt.version) return
  if (hämtarFjärr) {
    nästaFjärrversion = Math.max(nästaFjärrversion, payload.version)
    return
  }
  if (autosparning?.harVäntande() || autosparning?.ärKonflikt()) return
  if (redigerareEl.querySelector('.dras')) return setTimeout(() => hanteraFjärrSparat(payload), 250)

  hämtarFjärr = true
  try {
    const { svar, data } = await api(`/api/projekt/${encodeURIComponent(projekt.id)}`)
    if (svar.status === 404) {
      besked.visa('Projektet har tagits bort.')
      window.location.href = '/projekt'
      return
    }
    if (!svar.ok || !data) return
    if (data.version <= projekt.version) return
    // En ändring kan ha gjorts här medan svaret var på väg.
    if (autosparning?.harVäntande() || autosparning?.ärKonflikt()) return
    if (redigerareEl.querySelector('.dras')) return setTimeout(() => hanteraFjärrSparat(payload), 250)

    projekt = data
    visaPlan(data)
    setStatus(`Uppdaterat ${klockslag(data.andrad)}`)
  } catch {
    // Nästa sparning får i stället en vanlig versionskonflikt.
  } finally {
    hämtarFjärr = false
    const version = nästaFjärrversion
    nästaFjärrversion = 0
    if (version > projekt.version) hanteraFjärrSparat({ version })
  }
}

// --- Uppgiftsdialogen --------------------------------------------------

const uppgiftDialog = document.querySelector('#uppgift-dialog')
const koppling = kopplaUppgifter(uppgiftDialog)
const uppgiftForm = document.querySelector('#uppgift-form')
const uppgiftRubrik = document.querySelector('#uppgift-rubrik')
const uppgiftSlutRad = document.querySelector('#uppgift-slut-rad')
const uppgiftFramstegRad = document.querySelector('#uppgift-framsteg-rad')
const uppgiftStartEtikett = document.querySelector('#uppgift-start-etikett')
const uf = {
  id: document.querySelector('#uppgift-id'),
  titel: document.querySelector('#uppgift-titel'),
  milstolpe: document.querySelector('#uppgift-milstolpe'),
  beskrivning: document.querySelector('#uppgift-beskrivning'),
  start: document.querySelector('#uppgift-start'),
  slut: document.querySelector('#uppgift-slut'),
  fas: document.querySelector('#uppgift-fas'),
  status: document.querySelector('#uppgift-status'),
  framsteg: document.querySelector('#uppgift-framsteg'),
  framstegVärde: document.querySelector('#uppgift-framsteg-varde'),
  tilldelad: document.querySelector('#uppgift-tilldelad'),
  beroenden: document.querySelector('#uppgift-beroenden'),
  farg: document.querySelector('#uppgift-farg'),
  fargAuto: document.querySelector('#uppgift-farg-auto'),
  fel: document.querySelector('#uppgift-fel'),
  taBort: document.querySelector('#uppgift-ta-bort'),
}

// Status och framsteg hålls ihop: Klar betyder 100 %, och 100 % betyder Klar.
// Sänks framsteget på en klar uppgift går den tillbaka till Pågår.
uf.framsteg.addEventListener('input', () => {
  const värde = Number(uf.framsteg.value)
  uf.framstegVärde.textContent = `${värde} %`
  if (värde >= 100) uf.status.value = 'klar'
  else if (uf.status.value === 'klar') uf.status.value = 'pagar'
  else if (värde > 0 && uf.status.value === 'ej-paborjad') uf.status.value = 'pagar'
})

uf.status.addEventListener('change', () => {
  if (uf.status.value === 'klar') uf.framsteg.value = '100'
  else if (Number(uf.framsteg.value) >= 100) uf.framsteg.value = uf.status.value === 'pagar' ? '95' : '0'
  uf.framstegVärde.textContent = `${uf.framsteg.value} %`
})

const klardatum = document.querySelector('#uppgift-klardatum')
function visaKlardatum() {
  const klar = uf.status.value === 'klar'
  klardatum.parentElement.hidden = !klar
  klardatum.disabled = !klar
  if (klar && !klardatum.value) klardatum.value = idagIso()
}
uf.framsteg.addEventListener('input', visaKlardatum)
uf.status.addEventListener('change', visaKlardatum)

uf.fargAuto.addEventListener('change', () => {
  uf.farg.disabled = uf.fargAuto.checked
})

// En milstolpe har ingen varaktighet och inget procentuellt framsteg —
// Slut-fältet låses till Start-datumet och framstegsfältet göms (Status
// räcker för att markera en milstolpe som nådd).
function sättMilstolpeLäge(aktiv) {
  uppgiftSlutRad.hidden = aktiv
  uppgiftFramstegRad.hidden = aktiv
  uppgiftStartEtikett.textContent = aktiv ? 'Datum' : 'Start'
  if (aktiv) uf.slut.value = uf.start.value
}

uf.milstolpe.addEventListener('change', () => sättMilstolpeLäge(uf.milstolpe.checked))
uf.start.addEventListener('input', () => {
  if (uf.milstolpe.checked) uf.slut.value = uf.start.value
})

function fyllFasVal(valtId) {
  uf.fas.replaceChildren(new Option('Ingen fas', ''))
  for (const fas of modell.data().faser) {
    const opt = new Option(fas.namn, fas.id)
    if (fas.id === valtId) opt.selected = true
    uf.fas.append(opt)
  }
}

// Alla uppgifter som direkt eller i flera led beror på den givna. De kan
// inte väljas som beroenden: då skulle kedjan gå runt i en cirkel.
function beroendeAv(uppgiftId) {
  const uppgifter = modell.data().uppgifter
  const ut = new Set()
  const kö = [uppgiftId]
  while (kö.length) {
    const id = kö.pop()
    for (const u of uppgifter) {
      if (!ut.has(u.id) && (u.beroenden ?? []).includes(id)) {
        ut.add(u.id)
        kö.push(u.id)
      }
    }
  }
  return ut
}

function fyllBeroendenVal(uppgiftId, valda) {
  uf.beroenden.replaceChildren()
  const spärrade = uppgiftId ? beroendeAv(uppgiftId) : new Set()
  for (const u of modell.data().uppgifter) {
    if (u.id === uppgiftId) continue
    const spärrad = spärrade.has(u.id)
    const opt = new Option(spärrad ? `${u.titel} (beror på den här)` : u.titel, u.id)
    opt.disabled = spärrad
    if (!spärrad && valda.includes(u.id)) opt.selected = true
    uf.beroenden.append(opt)
  }
  document.querySelector('#uppgift-beroenden-hjalp').hidden = spärrade.size === 0
}

let öppnadUppgift

function uppgiftOförändrad() {
  if (!uf.id.value) return true
  const nu = modell.data().uppgifter.find((u) => u.id === uf.id.value)
  if (lika(nu, öppnadUppgift)) return true
  uf.fel.textContent = 'Uppgiften har ändrats eller tagits bort i en annan flik. Kopiera din text och öppna uppgiften på nytt.'
  uf.fel.hidden = false
  return false
}

const marginalText = document.querySelector('#uppgift-marginal')

// Förklarar i dialogen varför en uppgift är kritisk, eller hur mycket den
// tål. En ny uppgift har ingen plats i kedjan ännu och får ingen text.
function visaMarginal(befintlig) {
  const dagar = befintlig ? marginaler.get(befintlig.id) : undefined
  marginalText.hidden = dagar === undefined
  if (dagar === undefined) return
  marginalText.textContent = dagar === 0
    ? 'Marginal: ingen. Blir den här uppgiften sen flyttas projektets slutdatum.'
    : `Marginal: ${dagar} ${dagar === 1 ? 'dag' : 'dagar'} innan projektets slutdatum påverkas.`
}

function öppnaUppgiftDialog(id) {
  if (!modell) return
  const befintlig = id ? modell.data().uppgifter.find((u) => u.id === id) : null
  uppgiftRubrik.textContent = befintlig ? 'Redigera uppgift' : 'Ny uppgift'
  öppnadUppgift = structuredClone(befintlig)
  koppling.visa(befintlig?.uppgiftId)
  uf.id.value = befintlig?.id ?? ''
  uf.titel.value = befintlig?.titel ?? ''
  uf.milstolpe.checked = befintlig?.typ === 'milstolpe'
  sättMilstolpeLäge(uf.milstolpe.checked)
  uf.beskrivning.value = befintlig?.beskrivning ?? ''
  uf.start.value = befintlig?.start ?? idagIso()
  uf.slut.value = befintlig?.slut ?? läggTillDagarIso(idagIso(), 7)
  uf.status.value = befintlig?.status ?? 'ej-paborjad'
  // Värdet först, visningen sedan: annars skrivs dagens föreslagna datum
  // genast över och en klar uppgift utan datum öppnas med ett tomt fält.
  klardatum.value = befintlig?.klardatum ?? ''
  visaKlardatum()
  uf.framsteg.value = String(befintlig?.framsteg ?? 0)
  uf.framstegVärde.textContent = `${uf.framsteg.value} %`
  fyllFasVal(befintlig?.fas ?? '')
  fyllBeroendenVal(befintlig?.id ?? null, befintlig?.beroenden ?? [])
  visaMarginal(befintlig)
  uf.fargAuto.checked = !befintlig?.farg
  uf.farg.disabled = uf.fargAuto.checked
  uf.farg.value = befintlig?.farg ?? '#137333'
  uf.fel.hidden = true
  uf.taBort.hidden = !befintlig

  personValjare ??= skapaPersonvaljare({
    element: uf.tilldelad,
    flera: true,
    tillåtEpost: true,
    platshållare: 'Lägg till medarbetare eller e-post…',
  })
  // sätt()/töm() nollställer bara de valda cheparna — ett kvarglömt
  // sökord i textfältet (skriven men aldrig vald) överlever annars till
  // nästa uppgift. Rensa det explicit innan dialogen visas.
  const sokFalt = uf.tilldelad.querySelector('.personvaljare-falt')
  if (sokFalt) sokFalt.value = ''
  personValjare.sätt(befintlig?.tilldelad ?? [])

  uppgiftDialog.showModal()
  if (befintlig) markera(befintlig.id)
}

uppgiftDialog.addEventListener('close', () => {
  if (markerad) markera(null)
})

const visaFältfel = fältfel(uppgiftForm, uf.fel)

uppgiftForm.addEventListener('submit', (händelse) => {
  händelse.preventDefault()
  const titel = uf.titel.value.trim()
  if (!titel) {
    return visaFältfel(uf.titel, 'Uppgiften behöver en titel.')
  }
  if (uf.slut.value < uf.start.value) {
    return visaFältfel(uf.slut, 'Slutdatumet kan inte ligga före startdatumet.')
  }

  const milstolpe = uf.milstolpe.checked
  const längd = (Date.parse(`${uf.slut.value}T00:00:00Z`) - Date.parse(`${uf.start.value}T00:00:00Z`)) / 86_400_000
  if (!Number.isFinite(längd) || (!milstolpe && längd > MAX_DAGAR)) {
    return visaFältfel(uf.slut, 'En uppgift kan vara högst tre år lång. Kontrollera årtalen.')
  }
  const indata = {
    titel,
    typ: milstolpe ? 'milstolpe' : 'uppgift',
    beskrivning: uf.beskrivning.value,
    uppgiftId: koppling.värde(),
    start: uf.start.value,
    slut: milstolpe ? uf.start.value : uf.slut.value,
    fas: uf.fas.value || null,
    status: uf.status.value,
    klardatum: uf.status.value === 'klar' && klardatum.value ? klardatum.value : null,
    framsteg: milstolpe ? (uf.status.value === 'klar' ? 100 : 0) : Number(uf.framsteg.value),
    tilldelad: personValjare?.värdet() ?? [],
    beroenden: [...uf.beroenden.selectedOptions].filter((o) => !o.disabled).map((o) => o.value),
    farg: uf.fargAuto.checked ? null : uf.farg.value,
  }

  // Under tiden dialogen varit öppen kan fasen eller ett beroende
  // ha försvunnit. Kontrollera även helt nya kort före sparning.
  const id = uf.id.value
  const nu = modell.data()
  if (id && !nu.uppgifter.some(u => u.id === id)) return uppgiftOförändrad()
  const till = { ...öppnadUppgift, ...indata, id: id || 'ny-uppgift' }
  const { plan, fel } = tillämpa(nu, [{
    namn: 'uppgifter', id: till.id, från: öppnadUppgift ?? undefined, till, plats: nu.uppgifter.length,
  }])
  if (fel) {
    uf.fel.textContent = fel + ' Ditt utkast är kvar här.'
    uf.fel.hidden = false
    return
  }
  if (id) modell.uppdateraUppgift(id, plan.uppgifter.find(u => u.id === id))
  else modell.läggTillUppgift(indata)
  uppgiftDialog.close()
  påÄndring()
})

uf.taBort.addEventListener('click', async () => {
  if (!uf.id.value) return
  const ok = await bekräfta({ titel: 'Ta bort uppgift', text: `Ta bort "${uf.titel.value}"?` })
  if (!ok || !uppgiftOförändrad()) return
  modell.taBortUppgift(uf.id.value)
  uppgiftDialog.close()
  påÄndring()
})

for (const knapp of document.querySelectorAll('[data-dialog-stang]')) {
  knapp.addEventListener('click', () => uppgiftDialog.close())
}
uppgiftDialog.addEventListener('click', (händelse) => {
  if (händelse.target === uppgiftDialog) uppgiftDialog.close()
})

async function nyFas() {
  if (!modell) return
  const namn = await fråga({ titel: 'Ny fas', etikett: 'Namn', platshållare: 'T.ex. Planering', bekräftaText: 'Lägg till' })
  if (!namn) return
  modell.läggTillFas(namn)
  påÄndring()
}

async function taBortProjekt() {
  if (!projekt) return
  const ok = await bekräfta({ titel: 'Ta bort projekt', text: `Ta bort "${titelFalt.value.trim() || 'Namnlöst'}"?` })
  if (!ok) return
  const { svar, data } = await api(`/api/projekt/${projekt.id}`, { method: 'DELETE' })
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Kunde inte ta bort projektet.')
    return
  }
  window.location.href = '/projekt'
}

// --- Export ----------------------------------------------------------

function exporteraJson() {
  const data = { ...modell.tillJson(), titel: titelFalt.value.trim() }
  laddaNer(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'json')
}

function exporteraCsv() {
  if (!modell) return
  laddaNer(new Blob([byggCsv(modell.data())], { type: 'text/csv;charset=utf-8' }), 'csv')
}

async function exporteraXlsx(knapp) {
  knapp.disabled = true
  try {
    await autosparning.vänta()
    if (autosparning.harVäntande() || autosparning.ärKonflikt()) {
      besked.visa('Projektet måste vara sparat innan du kan exportera XLSX.')
      return
    }
    const svar = await fetch(`/api/projekt/${projekt.id}/xlsx?version=${projekt.version}`)
    if (svar.status === 409) return besked.visa('Projektet har ändrats. Ladda om och försök igen.')
    if (!svar.ok) throw new Error()
    laddaNer(await svar.blob(), 'xlsx')
  } catch {
    besked.visa('Kunde inte exportera projektet. Försök igen.')
  } finally {
    knapp.disabled = false
  }
}

function laddaNer(blob, filtyp) {
  const url = URL.createObjectURL(blob)
  const länk = document.createElement('a')
  länk.href = url
  länk.download = `${titelFalt.value.trim() || 'projekt'}.${filtyp}`
  länk.click()
  // Webbläsaren hinner börja läsa blobben innan adressen släpps.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// --- Händelser ----------------------------------------------------------

kopplaMeny(document)

nyKnapp.addEventListener('click', nyttProjekt)
const kopia = document.createElement('button')
kopia.type = 'button'
kopia.className = 'knapp-liten'
kopia.id = 'konflikt-kopia'
kopia.addEventListener('click', exporteraJson)
kopia.textContent = 'Hämta kopia'
laddaOm.before(kopia)
laddaOm.addEventListener('click', () => window.location.reload())

titelFalt.addEventListener('input', () => {
  if (!modell) return
  modell.sättTitel(titelFalt.value)
  autosparning?.schemalägg()
})

window.matchMedia('(max-width: 640px)').addEventListener('change', () => {
  if (modell) ritaGantt()
})

zoomval.addEventListener('change', () => {
  gantt.sättZoom(zoomval.value)
  ritaGantt()
  gantt.gåTillIdag()
})

document.querySelector('#ga-till-idag').addEventListener('click', () => {
  if (!gantt.gåTillIdag()) besked.visa('Dagens datum ligger utanför projektets tidslinje.')
})

document.addEventListener('click', (händelse) => {
  const knapp = händelse.target.closest('[data-kommando]')
  if (!knapp) return
  const kommando = knapp.dataset.kommando
  if (!modell && !['ny', 'stang'].includes(kommando)) {
    besked.visa('Öppna ett projekt först.')
    return
  }

  if (kommando === 'ny') nyttProjekt()
  else if (kommando === 'ny-uppgift') öppnaUppgiftDialog(null)
  else if (kommando === 'ny-fas') nyFas()
  else if (kommando === 'ta-bort') taBortProjekt()
  else if (kommando === 'exportera-json') exporteraJson()
  else if (kommando === 'exportera-csv') exporteraCsv()
  else if (kommando === 'exportera-xlsx') exporteraXlsx(knapp)
  else if (kommando === 'stang') window.location.href = '/'
})

const id = new URLSearchParams(window.location.search).get('id')
if (id) {
  öppna(id).then(() => {
    const vald = new URLSearchParams(location.search).get('uppgift')
    if (vald && modell?.data().uppgifter.some(u => u.id === vald)) öppnaUppgiftDialog(vald)
  }).catch((fel) => {
    console.error(fel)
    besked.visa('Kunde inte öppna projektet.')
    visaStart()
  })
} else {
  visaStart().catch((fel) => {
    console.error(fel)
    besked.visa('Kunde inte läsa projektlistan.')
  })
}

initieraAI({ app: 'projekt' })

// Egna vyer sparas per konto. Rita om Mina om svaret dröjt.
api('/api/autentisering/jag')
  .then(({ svar, data }) => {
    if (!svar.ok || !data?.anvandare?.id) return
    jag = data.anvandare
    document.querySelector('#egna-vyer').disabled = false
    if (modell && filterMina.checked) ritaAllt()
  })
  .catch(() => {})
