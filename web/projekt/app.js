import { api, jsonKropp } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { skapaBesked } from '../kontor/besked.js'
import { skapaAutosparning } from '../kontor/autosparning.js'
import { kopplaMeny } from '../kontor/meny.js'
import { bekräfta, fråga } from '../kontor/bekraftelse.js'
import { initieraKommentarer } from '../kontor/kommentarer.js'
import { skapaPersonvaljare } from '../kontor/personvaljare.js'
import { skapaModell } from './modell.js'
import { skapaGantt } from './gantt.js'
import { beräknaKritiskLinje } from './kritisklinje.js'

const FASFARGER = ['#1a73e8', '#188038', '#f29900', '#9334e6', '#d93025', '#007b83', '#e8710a', '#137333']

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

const besked = skapaBesked(document.querySelector('#besked'))

const KLIENT = globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`

let projekt = null
let modell = null
let autosparning = null
let kommentarer = null
let personValjare = null
let rader = []

const gantt = skapaGantt({
  element: ganttRotEl,
  påKlicka: (id) => öppnaUppgiftDialog(id),
  påÄndraDatum: (id, datum) => {
    modell?.uppdateraUppgift(id, datum)
    påÄndring()
  },
})

function initialer(namn) {
  const delar = String(namn ?? '').trim().split(/\s+/).filter(Boolean)
  if (!delar.length) return '?'
  if (delar.length === 1) return delar[0].slice(0, 2).toUpperCase()
  return `${delar[0][0]}${delar[delar.length - 1][0]}`.toUpperCase()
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
    meta.textContent = `${post.antalUppgifter ?? 0} uppgifter · ${klockslag(post.andrad)}`

    const bort = document.createElement('button')
    bort.type = 'button'
    bort.className = 'knapp-liten farlig'
    bort.textContent = 'Ta bort'
    bort.addEventListener('click', async () => {
      const ok = await bekräfta({ titel: 'Ta bort projekt', text: `Ta bort "${post.titel || 'Namnlöst'}"?` })
      if (!ok) return
      const resultat = await api(`/api/projekt/${post.id}`, { method: 'DELETE' })
      if (!resultat.svar.ok) {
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

function idagIso() {
  const nu = new Date()
  return `${nu.getFullYear()}-${String(nu.getMonth() + 1).padStart(2, '0')}-${String(nu.getDate()).padStart(2, '0')}`
}

function läggTillDagarIso(iso, antal) {
  const [år, månad, dag] = iso.split('-').map(Number)
  const d = new Date(år, månad - 1, dag)
  d.setDate(d.getDate() + antal)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function byggRader() {
  const data = modell.data()
  const ut = []
  const använda = new Set()
  for (const fas of data.faser) {
    ut.push({ typ: 'fas', fas })
    for (const u of data.uppgifter) {
      if (u.fas === fas.id) {
        ut.push({ typ: 'uppgift', uppgift: u })
        använda.add(u.id)
      }
    }
  }
  const övriga = data.uppgifter.filter((u) => !använda.has(u.id))
  if (övriga.length) {
    if (data.faser.length) ut.push({ typ: 'fas', fas: { id: null, namn: 'Utan fas', farg: '#5f6368' } })
    for (const u of övriga) ut.push({ typ: 'uppgift', uppgift: u })
  }
  return ut
}

function ritaUppgiftslista() {
  uppgiftslistaEl.replaceChildren()
  for (const rad of rader) {
    if (rad.typ === 'fas') {
      const header = document.createElement('div')
      header.className = 'fasrad'
      header.style.background = rad.fas.farg
      const prick = document.createElement('span')
      prick.className = 'fasrad-prick'
      header.append(prick, document.createTextNode(rad.fas.namn))
      if (rad.fas.id) {
        const bort = document.createElement('button')
        bort.type = 'button'
        bort.className = 'fasrad-bort'
        bort.textContent = 'Ta bort fas'
        bort.addEventListener('click', async () => {
          const ok = await bekräfta({ titel: 'Ta bort fas', text: `Ta bort fasen "${rad.fas.namn}"? Uppgifterna behålls.` })
          if (!ok) return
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
    knapp.className = `uppgiftsrad status-${u.status}`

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
    knapp.append(slut)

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
  gantt.rita(rader, beräknaKritiskLinje(modell?.data().uppgifter ?? []))
}

function påÄndring() {
  rader = byggRader()
  ritaUppgiftslista()
  ritaGantt()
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
  hämta: () => modell?.data().kommentarer ?? [],
  läggTill: (text) => {
    if (modell?.läggTillKommentar(text)) autosparning?.schemalägg()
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

async function öppna(id) {
  const { svar, data } = await api(`/api/projekt/${encodeURIComponent(id)}`)
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Projektet finns inte.')
    return visaStart()
  }

  projekt = data
  modell = skapaModell(data)
  rader = byggRader()

  autosparning = skapaAutosparning({
    data: () => {
      const json = modell.tillJson()
      json.titel = titelFalt.value.trim()
      return json
    },
    spara: (json) => api(`/api/projekt/${projekt.id}`, jsonKropp(json)),
    påStatus: (status) => {
      if (status.typ === 'sparar') {
        setStatus('Sparar…')
      } else if (status.typ === 'sparat') {
        modell.sättVersion(status.data.version)
        projekt.version = status.data.version
        setStatus(`Sparat ${klockslag(status.data.andrad)}`)
      } else if (status.typ === 'konflikt') {
        konflikt.hidden = false
        konfliktText.textContent = 'Projektet har ändrats i en annan flik. Ladda om för att fortsätta därifrån.'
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
  ritaUppgiftslista()
  ritaGantt()
  kommentarer?.rita()
  setStatus('–')
}

skrollaSynk(uppgiftslistaEl, ganttRotEl)
skrollaSynk(ganttRotEl, uppgiftslistaEl)

// --- Live-närvaro och autouppdatering ---------------------------------

function ritaVisare(visare) {
  if (!presVisare) return
  const övriga = visare.filter((person) => person.klientId !== KLIENT)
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
  källa.addEventListener('valkommen', (e) => {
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

function hanteraFjärrSparat(payload) {
  if (!projekt || payload.version <= projekt.version) return
  if (autosparning?.harVäntande() || autosparning?.ärKonflikt()) {
    konflikt.hidden = false
    konfliktText.textContent = 'Projektet har ändrats av någon annan. Ladda om för att fortsätta därifrån.'
    setStatus('Konflikt', true)
    return
  }
  window.location.reload()
}

// --- Uppgiftsdialogen --------------------------------------------------

const uppgiftDialog = document.querySelector('#uppgift-dialog')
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

uf.framsteg.addEventListener('input', () => {
  uf.framstegVärde.textContent = `${uf.framsteg.value} %`
})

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

function fyllBeroendenVal(uppgiftId, valda) {
  uf.beroenden.replaceChildren()
  for (const u of modell.data().uppgifter) {
    if (u.id === uppgiftId) continue
    const opt = new Option(u.titel, u.id)
    if (valda.includes(u.id)) opt.selected = true
    uf.beroenden.append(opt)
  }
}

function öppnaUppgiftDialog(id) {
  if (!modell) return
  const befintlig = id ? modell.data().uppgifter.find((u) => u.id === id) : null
  uppgiftRubrik.textContent = befintlig ? 'Redigera uppgift' : 'Ny uppgift'
  uf.id.value = befintlig?.id ?? ''
  uf.titel.value = befintlig?.titel ?? ''
  uf.milstolpe.checked = befintlig?.typ === 'milstolpe'
  sättMilstolpeLäge(uf.milstolpe.checked)
  uf.beskrivning.value = befintlig?.beskrivning ?? ''
  uf.start.value = befintlig?.start ?? idagIso()
  uf.slut.value = befintlig?.slut ?? läggTillDagarIso(idagIso(), 7)
  uf.status.value = befintlig?.status ?? 'ej-paborjad'
  uf.framsteg.value = String(befintlig?.framsteg ?? 0)
  uf.framstegVärde.textContent = `${uf.framsteg.value} %`
  fyllFasVal(befintlig?.fas ?? '')
  fyllBeroendenVal(befintlig?.id ?? null, befintlig?.beroenden ?? [])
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
}

uppgiftForm.addEventListener('submit', (händelse) => {
  händelse.preventDefault()
  const titel = uf.titel.value.trim()
  if (!titel) {
    uf.fel.textContent = 'Uppgiften behöver en titel.'
    uf.fel.hidden = false
    return
  }
  if (uf.slut.value < uf.start.value) {
    uf.fel.textContent = 'Slutdatumet kan inte ligga före startdatumet.'
    uf.fel.hidden = false
    return
  }

  const milstolpe = uf.milstolpe.checked
  const indata = {
    titel,
    typ: milstolpe ? 'milstolpe' : 'uppgift',
    beskrivning: uf.beskrivning.value,
    start: uf.start.value,
    slut: milstolpe ? uf.start.value : uf.slut.value,
    fas: uf.fas.value || null,
    status: uf.status.value,
    framsteg: milstolpe ? (uf.status.value === 'klar' ? 100 : 0) : Number(uf.framsteg.value),
    tilldelad: personValjare?.värdet() ?? [],
    beroenden: [...uf.beroenden.selectedOptions].map((o) => o.value),
    farg: uf.fargAuto.checked ? null : uf.farg.value,
  }

  if (uf.id.value) {
    modell.uppdateraUppgift(uf.id.value, indata)
  } else {
    modell.läggTillUppgift(indata)
  }
  uppgiftDialog.close()
  påÄndring()
})

uf.taBort.addEventListener('click', async () => {
  if (!uf.id.value) return
  const ok = await bekräfta({ titel: 'Ta bort uppgift', text: `Ta bort "${uf.titel.value}"?` })
  if (!ok) return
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
  const index = modell.data().faser.length
  modell.läggTillFas(namn, FASFARGER[index % FASFARGER.length])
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

// --- CSV-export ----------------------------------------------------------

function csvFält(värde) {
  const text = String(värde ?? '')
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function exporteraCsv() {
  if (!modell) return
  const data = modell.data()
  const fasNamn = new Map(data.faser.map((f) => [f.id, f.namn]))
  const rader = [
    ['Uppgift', 'Typ', 'Fas', 'Tilldelad', 'Start', 'Slut', 'Framsteg', 'Status', 'Beroende av'],
    ...data.uppgifter.map((u) => [
      u.titel,
      u.typ === 'milstolpe' ? 'Milstolpe' : 'Uppgift',
      u.fas ? fasNamn.get(u.fas) ?? '' : '',
      (u.tilldelad ?? []).map((p) => p.namn).join('; '),
      u.start,
      u.slut,
      `${u.framsteg}%`,
      { 'ej-paborjad': 'Ej påbörjad', pagar: 'Pågår', klar: 'Klar' }[u.status] ?? u.status,
      (u.beroenden ?? [])
        .map((id) => data.uppgifter.find((annan) => annan.id === id)?.titel)
        .filter(Boolean)
        .join('; '),
    ]),
  ]
  // BOM:en först så att Excel tolkar filen som UTF-8 i stället för
  // Windows-1252 (annars blir å/ä/ö fel vid öppning).
  const csv = `﻿${rader.map((rad) => rad.map(csvFält).join(',')).join('\r\n')}`
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const länk = document.createElement('a')
  länk.href = url
  länk.download = `${titelFalt.value.trim() || 'projekt'}.csv`
  länk.click()
  URL.revokeObjectURL(url)
}

// --- Händelser ----------------------------------------------------------

kopplaMeny(document)

nyKnapp.addEventListener('click', nyttProjekt)
laddaOm.addEventListener('click', () => window.location.reload())

titelFalt.addEventListener('input', () => {
  if (!modell) return
  modell.sättTitel(titelFalt.value)
  autosparning?.schemalägg()
})

zoomval.addEventListener('change', () => {
  gantt.sättZoom(zoomval.value)
  ritaGantt()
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
  else if (kommando === 'exportera-csv') exporteraCsv()
  else if (kommando === 'stang') window.location.href = '/'
})

const id = new URLSearchParams(window.location.search).get('id')
if (id) {
  öppna(id).catch((fel) => {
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
