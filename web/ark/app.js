import { skapaTitellista } from '../kontor/titellista.js'
import { förenaBöcker } from './struktur.js'
import { skapaNärvaro } from './narvaro.js'
import { cellskillnader, jämförCeller, uppdateraBlad } from './sammanfoga.js'
import { kopplaMeny } from '../kontor/meny.js'
import { skapaAutosparning } from '../kontor/autosparning.js'
import { api, jsonKropp, kvitteraKopia } from '../kontor/api.js'
import '../film.js'
import { initieraAI } from '../kontor/ai.js'
import { skapaModell, referensTillText } from './modell.js'
import { skapaRutnat } from './rutnat.js'
import { skapaInteraktion } from './interaktion.js'
import { kopplaVerktyg } from './verktygsrad.js'
import { formateraVarde } from './motor/formatering.js'
import { initieraKommentarer } from '../kontor/kommentarer.js'
import { bekräfta, fråga } from '../kontor/bekraftelse.js'
import { tolkaReferens, talTillKol } from './motor/referens.js'

kopplaMeny(document)

const rutnatRot = document.querySelector('#rutnat')
const formelradEl = document.querySelector('.formelrad')
const startvy = document.querySelector('#startvy')
const arklista = document.querySelector('#arklista')
const visaTitlar = skapaTitellista(arklista, skapaArkrad, 'Inga kalkylark än.')
const titelFalt = document.querySelector('#titel')
const sparatFalt = document.querySelector('#sparat')
const urvalsstatus = document.querySelector('#urvalsstatus')
const varningsstatus = document.querySelector('#varningsstatus')
const flikar = document.querySelector('#flikar')
const namnruta = document.querySelector('#namnruta')
const formelfalt = document.querySelector('#formelfalt')
const filvaljare = document.querySelector('#filvaljare')
const konflikt = document.querySelector('#konflikt')
const konfliktText = document.querySelector('#konflikt-text')
const arkVisare = document.querySelector('#ark-visare')
const KLIENT = globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`

const sokdialog = document.querySelector('#sokdialog')
const sokresultat = document.querySelector('#sokresultat')
const soktext = document.querySelector('#soktext')
const ersatttext = document.querySelector('#ersatttext')
const sokIFormler = document.querySelector('#sok-i-formler')
const diagramdialog = document.querySelector('#diagramdialog')
const diagramtyp = document.querySelector('#diagramtyp')
const diagramtitel = document.querySelector('#diagramtitel')
const villkordialog = document.querySelector('#villkordialog')
const villkortyp = document.querySelector('#villkortyp')
const villkorvarde = document.querySelector('#villkorvarde')
const villkorvarde2 = document.querySelector('#villkorvarde2')
const villkorbakgrund = document.querySelector('#villkorbakgrund')
const villkorfarg = document.querySelector('#villkorfarg')
const filterdialog = document.querySelector('#filterdialog')
const filterlista = document.querySelector('#filterlista')
const valideringdialog = document.querySelector('#valideringdialog')
const sammanstalldialog = document.querySelector('#sammanstalldialog')
const sammanstallGrupp = document.querySelector('#sammanstall-grupp')
const sammanstallVarde = document.querySelector('#sammanstall-varde')
const sammanstallFunktion = document.querySelector('#sammanstall-funktion')
const dubblettdialog = document.querySelector('#dubblettdialog')
const sokAllaBlad = document.querySelector('#sok-alla-blad')
const valideringvarden = document.querySelector('#valideringvarden')
const namndialog = document.querySelector('#namndialog')
const namnnamn = document.querySelector('#namnnamn')
const namnomrade = document.querySelector('#namnomrade')
const klistraspecialdialog = document.querySelector('#klistraspecialdialog')

let sokPosition = null
let internUrklipp = null

let modell = null
let rutnat = null
let interaktion = null
let verktyg = null
let bok = null
let harKonflikt = false
let ospard = false
let andringsnummer = 0
let kommentarer = null
let es = null
let senasteVersion = 0
let synktimer
let närvaro

kommentarer = initieraKommentarer({
  svar: true,
  hämta: () => modell?.data.kommentarer ?? [],
  läggTill: (text, extra) => {
    if (!modell) return
    const u = modell.urval()
    const omrade = `${kolTillText(u.omrade.start.kol)}${u.omrade.start.rad}:` +
      `${kolTillText(u.omrade.slut.kol)}${u.omrade.slut.rad}`
    if (modell.läggTillKommentar(text, extra.svarPa ? null : { blad: modell.data.aktivaBlad, omrade }, extra)) {
      schemalaggSparning()
    }
  },
  lös: (id, lost) => {
    modell?.sättKommentarLöst(id, lost)
    schemalaggSparning()
  },
  taBort: (id) => {
    modell?.taBortKommentar(id)
    schemalaggSparning()
  },
})

function nummerformat(varde) {
  return new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 10 }).format(varde)
}

function klockslag(iso) {
  return new Intl.DateTimeFormat('sv-SE', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

function visaBesked(text) {
  if (interaktion) return interaktion.besked(text)
  const fel = document.querySelector('#importfel')
  fel.textContent = text
  fel.hidden = false
}

// --- Startvyn -------------------------------------------------------

async function visaStart() {
  visaTitlar(null)
  startvy.hidden = false
  rutnatRot.hidden = true
  titelFalt.value = ''
  arklista.textContent = 'Läser kalkylark…'
  const { svar, data } = await api('/api/ark').catch(() => ({}))
  if (!svar?.ok || !Array.isArray(data?.ark)) {
    const igen = document.createElement('button')
    igen.type = 'button'
    igen.className = 'knapp'
    igen.textContent = 'Försök igen'
    igen.addEventListener('click', visaStart)
    arklista.replaceChildren('Kunde inte läsa listan över kalkylark. ', igen)
    return
  }
  visaTitlar(data.ark)
}

function skapaArkrad(ettArk) {
  const rad = document.createElement('div')
  rad.className = 'arkrad'

  const namn = document.createElement('button')
  namn.type = 'button'
  namn.className = 'arkrad-namn'
  namn.textContent = ettArk.titel || 'Namnlös'
  namn.addEventListener('click', () => {
    window.location.href = `/ark?id=${encodeURIComponent(ettArk.id)}`
  })

  const tid = document.createElement('span')
  tid.className = 'arkrad-tid'
  tid.textContent = klockslag(ettArk.andrad)

  const bort = document.createElement('button')
  bort.type = 'button'
  bort.className = 'arkrad-bort'
  bort.textContent = 'Ta bort'
  bort.addEventListener('click', async () => {
    const ok = await bekräfta({ titel: 'Ta bort kalkylark', text: `Ta bort "${ettArk.titel || 'Namnlös'}"?` })
    if (!ok) return
    bort.disabled = true
    const { svar, data } = await api(`/api/ark/${ettArk.id}`, { method: 'DELETE' }).catch(() => ({}))
    if (!svar?.ok) {
      bort.disabled = false
      visaBesked(data?.fel ?? 'Kunde inte ta bort kalkylarket.')
      return
    }
    document.querySelector('#importfel').hidden = true
    await visaStart()
  })

  rad.append(namn, tid, bort)
  return rad
}

// --- Kalkylarket ----------------------------------------------------

function uppdateraStatus() {
  if (!modell) return
  const u = modell.urval()
  const ettBlad = modell.aktuelltBlad()

  let summa = 0
  let antal = 0
  for (let rad = u.omrade.start.rad; rad <= u.omrade.slut.rad; rad += 1) {
    for (let kol = u.omrade.start.kol; kol <= u.omrade.slut.kol; kol += 1) {
      const cell = ettBlad.celler[`${kolTillText(kol)}${rad}`]
      if (typeof cell?.v === 'number') {
        summa += cell.v
        antal += 1
      }
    }
  }

  if (antal > 0) {
    urvalsstatus.textContent =
      `Summa: ${nummerformat(summa)} · Medel: ${nummerformat(summa / antal)} · Antal: ${antal}`
  } else if (u.enskild) {
    urvalsstatus.textContent = ''
  } else {
    const rader = u.omrade.slut.rad - u.omrade.start.rad + 1
    const kolumner = u.omrade.slut.kol - u.omrade.start.kol + 1
    urvalsstatus.textContent = `${rader} × ${kolumner}`
  }

  const senaste = modell.senasteFel()
  const varningar = []
  if (senaste.cirklar.length) {
    varningar.push(`Cirkulär referens (${senaste.cirklar.length} celler)`)
  }
  if (senaste.okandaFunktioner.length) {
    varningar.push(`Okänd funktion: ${senaste.okandaFunktioner.join(', ')}`)
  }
  varningsstatus.textContent = varningar.join(' · ')
}

function kolTillText(kol) {
  let text = ''
  let kvar = kol
  while (kvar > 0) {
    const rest = (kvar - 1) % 26
    text = String.fromCharCode(65 + rest) + text
    kvar = Math.floor((kvar - 1) / 26)
  }
  return text
}

function ritaFlikar() {
  flikar.replaceChildren()
  if (!modell) return
  for (const ettBlad of modell.data.blad) {
    const flik = document.createElement('button')
    flik.type = 'button'
    flik.className = 'flik'
    flik.setAttribute('role', 'tab')
    flik.setAttribute('aria-selected', String(ettBlad.namn === modell.data.aktivaBlad))
    if (ettBlad.namn === modell.data.aktivaBlad) flik.classList.add('aktiv')
    flik.textContent = ettBlad.namn
    if (ettBlad.skyddat) {
      const lås = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      lås.setAttribute('class', 'ikon flik-las')
      lås.setAttribute('width', '12')
      lås.setAttribute('height', '12')
      lås.setAttribute('aria-hidden', 'true')
      lås.innerHTML = '<use href="/kontor/ikoner.svg#las"/>'
      flik.prepend(lås)
    }
    flik.title = ettBlad.skyddat
      ? 'Bladet är skyddat mot redigering. Dubbelklicka för att byta namn.'
      : 'Dubbelklicka för att byta namn'
    flik.addEventListener('click', () => {
      if (ettBlad.namn === modell.data.aktivaBlad) return
      modell.bytBlad(ettBlad.namn)
      rutnat.ritaOm()
      interaktion.efterUrval({ scroll: false })
    })
    flik.addEventListener('dblclick', () => bytNamnPåBlad(ettBlad.namn))
    flikar.append(flik)
  }

  const ny = document.createElement('button')
  ny.type = 'button'
  ny.className = 'flik flik-nytt'
  ny.textContent = '+'
  ny.title = 'Nytt blad'
  ny.addEventListener('click', () => skapaBlad())
  flikar.append(ny)

  uppdateraSkyddKnapp()
}

function uppdateraSkyddKnapp() {
  const knapp = document.querySelector('#skydda-blad')
  if (!knapp || !modell) return
  const skyddat = Boolean(modell.aktuelltBlad()?.skyddat)
  knapp.textContent = skyddat ? 'Ta bort skydd för bladet' : 'Skydda bladet…'
}

function skapaBlad() {
  if (modell.data.blad.length >= 500) {
    visaBesked('Ett kalkylark kan ha högst 500 blad.')
    return
  }
  modell.nyttBlad('Blad')
  rutnat.ritaOm()
  ritaFlikar()
  interaktion.efterUrval({ scroll: false })
}

function bytNamnPåBlad(gammalt) {
  const nytt = prompt('Bladets namn:', gammalt)
  if (nytt === null) return
  if (nytt.trim().length > 31) {
    visaBesked('Ett bladnamn får vara högst 31 tecken, som i Excel.')
    return
  }
  if (!modell.dopOmBlad(gammalt, nytt.trim())) {
    visaBesked('Namnet används redan eller är tomt.')
    return
  }
  ritaFlikar()
}

function schemalaggSparning() {
  andringsnummer++
  ospard = true
  if (!harKonflikt) autosparning.schemalägg()
}

window.addEventListener('beforeunload', (händelse) => {
  if (!ospard && !interaktion?.harUtkast()) return
  händelse.preventDefault()
  händelse.returnValue = true
})

// Registrera före autosparningen så att även den påbörjade cellen följer med.
window.addEventListener('pagehide', () => {
  if (interaktion?.harUtkast()) interaktion.avslutaRedigering()
})

function visaKonflikt(orsak) {
  harKonflikt = true
  ospard = true
  konflikt.hidden = false
  konfliktText.textContent = `${orsak || 'Kalkylarket har ändrats i en annan flik.'} Spara en kopia för att behålla dina ändringar. Omladdning kastar dem.`
  sparatFalt.textContent = 'Konflikt'
  sparatFalt.classList.add('fel')
}

const sparfel = document.querySelector('#sparfel')
const försökSpara = document.querySelector('#forsok-spara')
försökSpara.addEventListener('click', async () => {
  försökSpara.disabled = true
  try {
    await spara()
  } finally {
    försökSpara.disabled = false
  }
})
document.querySelector('#forsok-oppna').addEventListener('click', () => location.reload())

document.querySelector('#radda-ark').addEventListener('click', () => {
  if (interaktion.harUtkast() && !interaktion.avslutaRedigering()) return
  const fil = new Blob([JSON.stringify(modell.tillJson())], { type: 'application/json' })
  const länk = document.createElement('a')
  länk.download = (titelFalt.value.trim().slice(0, 60) || 'Kalkylark') + '.tingark'
  länk.href = URL.createObjectURL(fil)
  länk.click()
  setTimeout(() => URL.revokeObjectURL(länk.href), 30000)
})

// Vanlig inmatning behöver bara läsa källcellen och de formler som
// faktiskt räknats om. Behåll adresserna tills hela sparkön kvitterats.
let berörda = new Map()
function noteraCell(blad, ref) {
  berörda.set(blad + '!' + ref, { blad, ref })
}

const autosparning = skapaAutosparning({
  fördröjning: 350,
  // Läs modellen vid sändning. En föregående köplats kan ha fogat
  // in andras celler. JSON-kroppen fryser innehållet före första await.
  data: () => null,
  spara: async (_, slutspara) => {
    if (harKonflikt) return { svar: { status: 409 } }
    for (let försök = 0; ; försök++) {
      // Lokala läskopior och överlämning vid sidbyte kräver en hel arbetsbok.
      const hela = slutspara || window.lokalBas || bok.version < 0 ||
        document.documentElement.hasAttribute('data-lokalt') || localStorage.getItem('ting-utan-nat')
      const lokal = modell.data
      const cellbyten = hela ? null : cellskillnader(bok, lokal, försök ? null : berörda)
      const kropp = cellbyten?.length && cellbyten.length <= 10000 ? { cellbyten } : lokal
      const resultat = await api('/api/ark/' + bok.id + '?klient=' + encodeURIComponent(KLIENT), {
        ...jsonKropp({ ...kropp, version: bok.version }), slutspara,
      })
      const { svar, data } = resultat
      if (svar.ok && (data?.id !== bok.id || !Number.isInteger(data.version))) {
        throw new Error('Saknar bekräftelse från servern.')
      }
      const annan = data?.aktuell
      if (svar.status !== 409 || !annan || slutspara) return resultat
      const { konflikt, ändringar } = jämförCeller(bok, modell.data, cellskillnader(bok, annan))
      if (konflikt && försök < 5 && !interaktion.redigerar()) {
        const förenad = förenaBöcker(bok, modell.data, annan)
        if (!förenad.bok) {
          resultat.orsak = förenad.konflikt
          return resultat
        }
        visaNyBok(förenad.bok)
      } else if (konflikt || försök >= 5 || interaktion.redigerar(ändringar)) {
        resultat.orsak = konflikt || 'Det kom fler ändringar under tiden du skrev.'
        return resultat
      } else modell.taEmotCeller(ändringar)
      sättBas(annan)
      berörda = null
    }
  },
  påKonflikt: resultat => visaKonflikt(resultat.orsak),
  påStatus({ typ, data, fel }) {
    if (harKonflikt) return
    sparfel.hidden = typ !== 'fel'
    if (typ === 'sparat') {
      sättBas(data)
      if (autosparning.harVäntande()) return
      berörda = new Map()
      ospard = false
      sparatFalt.textContent = data.version < 0 ? 'Sparat lokalt' : `Sparat ${klockslag(data.andrad)}`
    } else if (typ === 'sparar') {
      sparatFalt.textContent = 'Sparar…'
    } else if (typ === 'fel') {
      sparatFalt.textContent = fel instanceof TypeError ? 'Kunde inte nå servern' : `Kunde inte spara: ${fel.message}`
    }
    sparatFalt.classList.toggle('fel', typ === 'fel')
  },
})

function spara() {
  if (interaktion?.harUtkast()) interaktion.avslutaRedigering()
  return autosparning.vänta()
}

document.querySelector('#spara-kopia').addEventListener('click', async ({ currentTarget: knapp }) => {
  if (interaktion.harUtkast() && !interaktion.avslutaRedigering()) return
  knapp.disabled = true
  const nummer = andringsnummer
  const lokalVersion = bok.version === Number(konflikt.dataset.lokalVersion) ? bok.version : null
  try {
    const kopia = modell.tillJson()
    kopia.titel = 'Kopia av ' + (titelFalt.value.trim() || 'Namnlöst kalkylark')
    const { svar, data } = await api('/api/ark', jsonKropp(kopia, 'POST'))
    if (!svar.ok) throw new Error(data?.fel ?? 'Kunde inte spara kopian.')
    if (nummer !== andringsnummer || interaktion.harUtkast()) {
      visaBesked('Kopian är sparad men saknar dina senaste ändringar.')
      return
    }
    await kvitteraKopia(lokalVersion)
    ospard = false
    window.location.href = '/ark?id=' + encodeURIComponent(data.id)
  } catch (fel) {
    visaBesked(fel.message)
  } finally {
    knapp.disabled = false
  }
})

function ritaVisare(lista) {
  if (!arkVisare) return
  arkVisare.replaceChildren()
  for (const post of lista) {
    if (post.klientId === KLIENT) continue
    const avatar = document.createElement('span')
    avatar.className = 'visare-avatar'
    avatar.style.setProperty('--visare-farg', post.farg || '#1a73e8')
    avatar.textContent = post.initialer || '?'
    avatar.title = post.namn || 'Någon annan'
    arkVisare.append(avatar)
  }
}

function sättBas(data) {
  if (data.cellbyten) {
    uppdateraBlad(bok.blad, data.cellbyten)
    bok.version = data.version
    bok.andrad = data.andrad
  } else bok = data
  modell.data.version = bok.version
  modell.data.andrad = bok.andrad
}

function visaNyBok(ny) {
  modell.taEmotBok(ny)
  titelFalt.value = ny.titel
  rutnat.ritaOm()
  ritaFlikar()
  fyllPanel()
  kommentarer?.rita()
  visaBesked('Arbetsboken har uppdaterats. Ångrahistoriken börjar om.')
}

function upptagen(byten) {
  return ospard || harKonflikt || bok.version < 0 || interaktion.redigerar(byten)
}

// Vid ett versionshopp, nätavbrott eller paus under egen redigering behövs
// en ny bas. Kontrollera tillståndet även efter att hämtningen har svarat.
function synka(data) {
  senasteVersion = Math.max(senasteVersion, data.version ?? 0)
  if (harKonflikt || bok.version < 0 || senasteVersion <= bok.version) return
  clearTimeout(synktimer)
  if (!upptagen(data.cellbyten) && data.version === bok.version + 1 && data.cellbyten) {
    const { ändringar } = jämförCeller(bok, modell.data, data.cellbyten)
    if (ändringar) {
      modell.taEmotCeller(ändringar)
      sättBas(data)
      if (senasteVersion <= bok.version) return
    }
  }
  synktimer = setTimeout(async () => {
    if (harKonflikt || bok.version < 0 || senasteVersion <= bok.version) return
    if (!upptagen()) {
      try {
        const { svar, data: ny } = await api('/api/ark/' + bok.id)
        if (svar.ok && !upptagen() && ny.version > bok.version) {
          const { ändringar } = jämförCeller(bok, modell.data, cellskillnader(bok, ny))
          if (ändringar) modell.taEmotCeller(ändringar)
          else visaNyBok(ny)
          sättBas(ny)
        }
      } catch { /* Försök igen när anslutningen återvänder. */ }
    }
    synka({})
  }, navigator.onLine ? 400 : 3000)
}

function öppnaStröm() {
  if (!bok || window.lokalBas) return
  es?.close()
  närvaro ??= skapaNärvaro(modell, rutnat, '/api/ark/' + bok.id + '/markering?klient=' + KLIENT, KLIENT, ritaVisare)
  es = new EventSource('/api/ark/' + bok.id + '/strom?klient=' + KLIENT)
  es.addEventListener('valkommen', e => {
    const data = JSON.parse(e.data)
    närvaro.lista(data.visare, true)
    synka(data)
  })
  es.addEventListener('visare', e => närvaro.lista(JSON.parse(e.data).visare))
  es.addEventListener('markering', e => närvaro.markera(JSON.parse(e.data)))
  es.addEventListener('sparat', e => synka(JSON.parse(e.data)))
  es.addEventListener('error', () => närvaro.kopplaFrån())
}

window.addEventListener('online', öppnaStröm)
window.addEventListener('pageshow', e => { if (e.persisted) öppnaStröm() })
window.addEventListener('pagehide', () => es?.close())

let skapar = false
window.addEventListener('pageshow', () => { skapar = false })

async function skapaTomt() {
  if (skapar) return
  skapar = true
  const { svar, data } = await api('/api/ark', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ titel: '' }),
  }).catch(() => ({}))
  if (!svar?.ok || !data?.id) {
    skapar = false
    visaBesked('Kunde inte skapa kalkylarket.')
    return
  }
  window.location.href = `/ark?id=${encodeURIComponent(data.id)}`
}

async function importeraKopia(fil) {
  if (fil.size > 64 * 1024 * 1024) return visaBesked('Kopian är större än 64 MB.')
  const kopia = JSON.parse(await fil.text())
  if (kopia?.typ !== 'ark' || !Array.isArray(kopia.blad)) return visaBesked('Ogiltig kalkylarkskopia.')
  kopia.titel = 'Kopia av ' + (kopia.titel || 'Namnlöst kalkylark')
  const { svar, data } = await api('/api/ark?format=tingark', jsonKropp(kopia, 'POST'))
  if (!svar.ok || !data?.id) return visaBesked(data?.fel ?? 'Kunde inte läsa kopian.')
  window.location.href = '/ark?id=' + encodeURIComponent(data.id)
}

async function importera(fil) {
  if (!fil) return
  if (/\.tingark$/i.test(fil.name)) return importeraKopia(fil)
  sparatFalt.textContent = 'Importerar…'
  const ods = /\.ods$/i.test(fil.name)
  const namn = fil.name.replace(/\.(xlsx|ods)$/i, '')
  const svar = await fetch(
    `/api/ark/import?namn=${encodeURIComponent(namn)}`,
    {
      method: 'POST',
      headers: {
        'content-type': ods ? 'application/vnd.oasis.opendocument.spreadsheet'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
      body: await fil.arrayBuffer(),
    },
  )
  const data = await svar.json().catch(() => null)
  if (!svar.ok) {
    sparatFalt.textContent = '–'
    visaBesked(data?.fel ?? 'Kunde inte importera filen.')
    return
  }
  window.location.href = `/ark?id=${encodeURIComponent(data.id)}`
}

async function taBortKalkylark() {
  const ok = await bekräfta({
    titel: 'Ta bort kalkylark',
    text: `Ta bort "${titelFalt.value || 'Namnlös'}"? Det går inte att ångra.`,
  })
  if (!ok) return
  await autosparning.inväntaKö()
  await api(`/api/ark/${bok.id}`, { method: 'DELETE' })
  window.location.href = '/ark'
}

function efterArkkommando({ scroll = false } = {}) {
  rutnat.ritaOm()
  interaktion.efterUrval({ scroll })
  ritaFlikar()
}

function markering() {
  return modell.urval().omrade
}

function skrivUtKalkyl() {
  const ettBlad = modell?.aktuelltBlad()
  if (!ettBlad) return
  let minRad, maxRad, minKol, maxKol
  if (ettBlad.utskriftsomrade) {
    ;({ start: { rad: minRad, kol: minKol }, slut: { rad: maxRad, kol: maxKol } } = ettBlad.utskriftsomrade)
  } else {
    minRad = minKol = Infinity
    maxRad = maxKol = 0
    for (const adress of Object.keys(ettBlad.celler)) {
      const punkt = tolkaReferens(adress)
      if (!punkt) continue
      minRad = Math.min(minRad, punkt.rad)
      maxRad = Math.max(maxRad, punkt.rad)
      minKol = Math.min(minKol, punkt.kol)
      maxKol = Math.max(maxKol, punkt.kol)
    }
    if (!maxRad) return visaBesked('Kalkylarket är tomt.')
  }

  const begränsat = !ettBlad.utskriftsomrade && (maxRad - minRad >= 500 || maxKol - minKol >= 50)
  if (begränsat) {
    maxRad = Math.min(maxRad, minRad + 499)
    maxKol = Math.min(maxKol, minKol + 49)
  }
  if ((maxRad - minRad + 1) * (maxKol - minKol + 1) > 100_000) {
    return visaBesked('Välj ett mindre utskriftsområde, högst 100 000 celler.')
  }

  const box = document.createElement('div')
  box.id = 'utskrift'
  const rubrik = document.createElement('h1')
  rubrik.textContent = ettBlad.namn
  const tabell = document.createElement('table')
  tabell.className = 'utskrift-tabell'

  for (let rad = minRad; rad <= maxRad; rad += 1) {
    const tr = document.createElement('tr')
    for (let kol = minKol; kol <= maxKol; kol += 1) {
      const td = document.createElement('td')
      const cell = modell.hamtaCell({ blad: ettBlad.namn, rad, kol })
      const stil = cell?.stil ? modell.data.format[cell.stil] ?? {} : {}
      td.textContent = formateraVarde(cell?.v ?? null, stil.nummerformat, {
        datum1904: modell.data.datum1904,
      })
      if (stil.fet) td.style.fontWeight = '700'
      if (stil.kursiv) td.style.fontStyle = 'italic'
      if (stil.genomstruken) td.style.textDecoration = 'line-through'
      else if (stil.understruken) td.style.textDecoration = 'underline'
      if (stil.justering) td.style.textAlign = { vanster: 'left', center: 'center', hoger: 'right' }[stil.justering]
      if (stil.bakgrund) td.style.background = stil.bakgrund
      if (stil.farg) td.style.color = stil.farg
      if (stil.storlek) td.style.fontSize = `${stil.storlek}pt`
      tr.append(td)
    }
    tabell.append(tr)
  }

  box.append(rubrik, tabell)
  const dialog = document.createElement('dialog')
  dialog.id = 'ark-forhandsvisning'
  dialog.setAttribute('aria-label', 'Förhandsgranska utskrift')
  const område = document.createElement('p')
  område.textContent = `Utskrift · ${talTillKol(minKol)}${minRad}:${talTillKol(maxKol)}${maxRad}`
  if (begränsat) område.append(' · Bara en del av bladet visas. Markera ett utskriftsområde för ett annat urval.')
  const skriv = document.createElement('button')
  skriv.textContent = 'Skriv ut / PDF'
  skriv.className = 'knapp'
  const avbryt = document.createElement('button')
  avbryt.textContent = 'Avbryt'
  avbryt.className = 'knapp'
  avbryt.onclick = () => dialog.close()
  skriv.onclick = () => {
    dialog.close()
    document.body.append(box)
    document.body.classList.add('utskrift-aktiv')
    try {
      window.print()
    } finally {
      box.remove()
      document.body.classList.remove('utskrift-aktiv')
    }
  }
  dialog.append(område, skriv, avbryt, box)
  dialog.onclose = () => dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
}

function visaCell(ref) {
  const cell = modell.hamtaCell(ref)
  const stil = cell?.stil ? modell.data.format[cell.stil] : null
  return formateraVarde(cell?.v ?? null, stil?.nummerformat, {
    datum1904: modell.data.datum1904,
  })
}

// Vid "Sök i formler" jämförs formel-strängen för formelceller; övriga
// celler söks som vanligt mot det visade värdet.
function sokbarText(ref) {
  if (sokIFormler?.checked) {
    const cell = modell.hamtaCell(ref)
    if (cell?.f) return cell.f
  }
  return visaCell(ref)
}

function sorteradeCeller(ettBlad = modell.aktuelltBlad()) {
  return Object.keys(ettBlad.celler)
    .map((ref) => {
      const traff = /^([A-Z]{1,3})([0-9]+)$/.exec(ref)
      if (!traff) return null
      let kol = 0
      for (const tecken of traff[1]) kol = kol * 26 + (tecken.charCodeAt(0) - 64)
      return { ref, rad: Number(traff[2]), kol }
    })
    .filter(Boolean)
    .sort((a, b) => (a.rad - b.rad) || (a.kol - b.kol))
}

function oppnaSokdialog() {
  const skyddat = Boolean(modell.aktuelltBlad()?.skyddat)
  document.querySelector('#ersatt-ett').disabled = skyddat
  document.querySelector('#ersatt-alla').disabled = skyddat
  if (!sokdialog.open) sokdialog.showModal()
  soktext.focus()
  soktext.select()
}

function sokmonster() {
  const vad = soktext.value
  if (!vad) return null
  const bokstavligt = vad.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const uttryck = document.querySelector('#sok-hel-cell').checked ? `^${bokstavligt}$` : bokstavligt
  return new RegExp(uttryck, document.querySelector('#sok-skiftlage').checked ? 'u' : 'iu')
}

function ersattText(text, monster) {
  // En funktion behåller även ersättningar som "$&" och "$$" ordagrant.
  return text.replace(monster, () => ersatttext.value)
}

// Bladen i sökordning: det aktiva först, sedan resten i flikordning.
function sokblad() {
  const alla = modell.data.blad
  if (!sokAllaBlad?.checked) return [modell.aktuelltBlad()]
  const start = Math.max(0, alla.findIndex((b) => b.namn === modell.data.aktivaBlad))
  return alla.map((_, index) => alla[(start + index) % alla.length])
}

function hittaNasta() {
  const monster = sokmonster()
  if (!monster) return false
  const blad = sokblad()
  const flera = blad.length > 1

  // Ett varv: resten av det aktiva bladet, de andra bladen och till sist
  // början av det aktiva bladet fram till utgångspunkten.
  for (let steg = 0; steg <= blad.length; steg += 1) {
    const ettBlad = blad[steg % blad.length]
    let celler = sorteradeCeller(ettBlad)
    if (steg === 0 || steg === blad.length) {
      let index = -1
      if (sokPosition) {
        index = celler.findIndex((c) => c.rad === sokPosition.rad && c.kol === sokPosition.kol)
        if (index === -1) {
          index = celler.findIndex((c) =>
            c.rad > sokPosition.rad || (c.rad === sokPosition.rad && c.kol > sokPosition.kol)) - 1
          if (index === -2) index = celler.length - 1
        }
      }
      celler = steg === 0 ? celler.slice(index + 1) : celler.slice(0, index + 1)
    }
    for (const post of celler) {
      const ref = { blad: ettBlad.namn, rad: post.rad, kol: post.kol }
      if (!monster.test(sokbarText(ref))) continue
      if (ettBlad.namn !== modell.data.aktivaBlad) modell.bytBlad(ettBlad.namn)
      sokresultat.value = flera ? `Träff i ${ettBlad.namn}, ${post.ref}` : `Träff i ${post.ref}`
      sokPosition = { rad: post.rad, kol: post.kol }
      modell.angeUrval(ref)
      interaktion.efterUrval()
      return true
    }
  }
  return false
}

function ersattEtt() {
  const monster = sokmonster()
  if (!monster) return false
  const u = modell.urval()
  const cell = modell.hamtaCell(u.aktiv)
  if (cell && !cell.f && monster.test(visaCell(u.aktiv))) {
    if (modell.aktuelltBlad()?.skyddat) {
      sokresultat.value = 'Bladet är skyddat. Ta bort skyddet för att ersätta.'
      return true
    }
    const text = visaCell(u.aktiv)
    const ersattningsmonster = new RegExp(monster, monster.flags + 'g')
    modell.skriv(u.aktiv, ersattText(text, ersattningsmonster), {
      typ: typeof cell.v === 'string' ? 'text' : 'auto',
    })
    sokresultat.value = `Ersatte i ${namnruta.value}`
    interaktion.efterUrval()
    return true
  }
  const iFormel = Boolean(cell?.f) && monster.test(sokbarText(u.aktiv))
  const hittade = hittaNasta()
  if (iFormel && !hittade) {
    sokresultat.value = 'Träffen står i en formel. Formler ersätts inte.'
    return true
  }
  return hittade
}

// Ersätter i värdeceller. Formler lämnas alltid orörda, och skyddade blad
// hoppas över; båda redovisas så att "Inga träffar" inte döljer något.
function ersattAlla() {
  const monster = sokmonster()
  const utfall = { ersatta: 0, formler: 0, skyddade: 0 }
  if (!monster) return utfall
  const ersattningsmonster = new RegExp(monster, monster.flags + 'g')
  const traffar = []
  for (const ettBlad of sokblad()) {
    for (const [ref, cell] of Object.entries(ettBlad.celler)) {
      if (cell.f) {
        if (monster.test(sokbarText({ blad: ettBlad.namn, ref })) ||
            monster.test(visaCell({ blad: ettBlad.namn, ref }))) utfall.formler += 1
        continue
      }
      const stil = cell.stil ? modell.data.format[cell.stil] : null
      const text = formateraVarde(cell.v ?? null, stil?.nummerformat, {
        datum1904: modell.data.datum1904,
      })
      if (!monster.test(text)) continue
      if (ettBlad.skyddat) utfall.skyddade += 1
      else traffar.push({ blad: ettBlad.namn, ref, cell, text })
    }
  }

  // En tom transaktion skulle rensa Gör om trots att inget ändrades.
  if (!traffar.length) return utfall
  const aktivt = modell.data.aktivaBlad
  modell.transaktion(() => {
    try {
      for (const { blad, ref, cell, text } of traffar) {
        // skriv() gäller det aktiva bladets skydd; växla dit utan att rita om.
        modell.data.aktivaBlad = blad
        modell.skriv({ blad, ref }, ersattText(text, ersattningsmonster), {
          typ: typeof cell.v === 'string' ? 'text' : 'auto',
        })
      }
    } finally {
      modell.data.aktivaBlad = aktivt
    }
  })
  utfall.ersatta = traffar.length
  interaktion.efterUrval()
  return utfall
}

function ersattningsbesked(utfall) {
  const delar = []
  if (utfall.ersatta) delar.push(`Ersatta celler: ${utfall.ersatta}.`)
  if (utfall.formler) {
    delar.push(utfall.formler === 1
      ? 'En träff i en formel lämnades orörd.'
      : `${utfall.formler} träffar i formler lämnades orörda.`)
  }
  if (utfall.skyddade) {
    delar.push(utfall.skyddade === 1
      ? 'En träff på ett skyddat blad lämnades orörd.'
      : `${utfall.skyddade} träffar på skyddade blad lämnades orörda.`)
  }
  return delar.length ? delar.join(' ') : 'Inga träffar.'
}

function omradestext(o) {
  return `${kolTillText(o.start.kol)}${o.start.rad}:${kolTillText(o.slut.kol)}${o.slut.rad}`
}

const pivotAxel = document.querySelector('#pivot-axel')
function oppnaSammanstallning(pivot = false) {
  const sparad = pivot && modell.aktuelltBlad().pivot
  const val = modell.sammanstallningsval(pivot)
  if (!val) {
    visaBesked('Markera en tabell med rubrikrad och minst en rad data.')
    return
  }
  if (!sparad) {
    modell.angeUrval(
      { blad: val.omrade.blad, ...val.omrade.start },
      { blad: val.omrade.blad, ...val.omrade.slut },
    )
    interaktion.efterUrval({ scroll: false })
  }
  document.querySelector('#sammanstall-rubrik').textContent = pivot ? 'Pivottabell' : 'Sammanställning'
  document.querySelector('#pivot-axel-rad').hidden = !pivot
  document.querySelector('#pivot-hjalp').hidden = !pivot
  document.querySelector('#sammanstall-hjalp').hidden = pivot
  document.querySelector('#pivot-fel').textContent = ''
  document.querySelector('#sammanstall-skapa').textContent = sparad ? 'Ersätt bladet' : 'Skapa'
  document.querySelector('#pivot-hjalp').textContent = sparad
    ? 'Hela detta blad ersätts med en ny beräkning från samma område. Du kan ångra ändringen.'
    : 'Grupperna blir rader på ett nytt blad. Välj Data → Pivottabell på det bladet för att ändra fält eller uppdatera värden från samma område.'
  const ettBlad = modell.blad(val.omrade.blad)
  const arTal = (kol) => typeof ettBlad.celler[`${kolTillText(kol)}${val.omrade.start.rad + 1}`]?.v === 'number'
  for (const lista of [sammanstallGrupp, sammanstallVarde, pivotAxel]) {
    lista.replaceChildren(...val.kolumner.map((kolumn) => {
      const alternativ = document.createElement('option')
      alternativ.value = String(kolumn.kol)
      alternativ.textContent = kolumn.rubrik
      return alternativ
    }))
  }
  // Rimligt förval: gruppera efter första textkolumnen, räkna på första talkolumnen.
  const grupp = val.kolumner.find((k) => !arTal(k.kol)) ?? val.kolumner[0]
  const varde = val.kolumner.find((k) => arTal(k.kol) && k.kol !== grupp.kol) ?? val.kolumner.at(-1)
  const axel = val.kolumner.find((k) => k.kol !== grupp.kol && k.kol !== varde.kol) ?? varde
  sammanstallGrupp.value = String(sparad?.gruppKol ?? grupp.kol)
  pivotAxel.value = String(sparad?.axelKol ?? axel.kol)
  sammanstallVarde.value = String(sparad?.vardeKol ?? varde.kol)
  sammanstallFunktion.value = sparad?.funktion ?? 'summa'
  document.querySelector('#sammanstall-varde-rad').hidden = sammanstallFunktion.value === 'antal'
  document.querySelector('#sammanstall-omrade').textContent =
    `Tabellen ${omradestext(val.omrade)} på ${val.omrade.blad}. Första raden är rubriker.`
  sammanstalldialog.showModal()
  sammanstallGrupp.focus()
}

function oppnaDubbletter() {
  if (modell.aktuelltBlad()?.skyddat) {
    visaBesked('Bladet är skyddat. Ta bort skyddet för att ta bort dubbletter.')
    return
  }
  const o = modell.dataomrade()
  if (!o || o.start.rad === o.slut.rad) {
    visaBesked('Markera minst två rader att jämföra.')
    return
  }
  modell.angeUrval({ blad: o.blad, ...o.start }, { blad: o.blad, ...o.slut })
  interaktion.efterUrval({ scroll: false })
  document.querySelector('#dubblett-omrade').textContent = `Området ${omradestext(o)} på ${o.blad}.`
  dubblettdialog.showModal()
  document.querySelector('#dubblett-rubrikrad').focus()
}

function tolkaVillkorsvarde(text) {
  const rent = String(text).trim()
  if (rent !== '' && /^-?[0-9]+([.,][0-9]+)?$/.test(rent)) {
    return Number(rent.replace(',', '.'))
  }
  return rent
}

function öppnaAutofilter() {
  const ettBlad = modell.data.blad.find((b) => b.namn === modell.data.aktivaBlad)
  if (!ettBlad) return
  const kol = modell.urval().aktiv.kol
  const dolda = new Set(ettBlad.autofilter?.[kol] ?? [])
  const radErFörVärde = new Map()
  for (let rad = 1; rad <= Math.min(ettBlad.rader, 2000); rad += 1) {
    const cell = ettBlad.celler[`${kolTillText(kol)}${rad}`]
    if (!cell || cell.v === null || cell.v === undefined || cell.v === '') continue
    const text = String(formateraVarde(cell.v, cell.stil ? modell.data.format[cell.stil]?.nummerformat : undefined, {
      datum1904: modell.data.datum1904,
    }) ?? '')
    if (!radErFörVärde.has(text)) radErFörVärde.set(text, [])
    radErFörVärde.get(text).push(rad)
  }
  filterlista.replaceChildren()
  filterlista.dataset.kol = String(kol)
  for (const [text, rader] of radErFörVärde) {
    const label = document.createElement('label')
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.dataset.rader = rader.join(',')
    checkbox.checked = !dolda.has(rader[0])
    label.append(checkbox, document.createTextNode(text))
    filterlista.append(label)
  }
  if (!radErFörVärde.size) {
    filterlista.append(Object.assign(document.createElement('p'), { textContent: 'Inga värden att filtrera på.' }))
  }
  filterdialog.showModal()
}

const diagramserier = document.querySelector('#diagramserier')
const diagramfel = document.querySelector('#diagramfel')
let redigeratDiagram = null

function oppnaDiagram(spec = null) {
  if (modell.aktuelltBlad().skyddat) return visaBesked('Bladet är skyddat.')
  if (!spec && modell.aktuelltBlad().diagram.length >= 50) {
    return visaBesked('Ett blad kan ha högst 50 diagram.')
  }
  const { start, slut } = spec?.omrade ?? modell.urval().omrade
  if (slut.rad - start.rad >= 5000 || slut.kol - start.kol >= 100 ||
      (start.rad === slut.rad && start.kol === slut.kol)) {
    visaBesked('Markera minst två celler, högst 5 000 rader och 100 kolumner.')
    return
  }
  redigeratDiagram = spec?.id ?? null
  diagramtitel.value = spec?.titel ?? ''
  diagramtyp.value = spec?.typ ?? 'stapel'
  diagramfel.textContent = ''
  document.querySelector('#diagramdialog-rubrik').textContent = spec ? 'Redigera diagram' : 'Infoga diagram'
  document.querySelector('#diagram-skapa').textContent = spec ? 'Spara' : 'Infoga'
  const legend = document.createElement('legend')
  legend.textContent = 'Serier'
  diagramserier.replaceChildren(legend)
  const fran = Math.min(start.kol + 1, slut.kol)
  for (let kol = start.kol; kol <= slut.kol; kol++) {
    const serie = spec?.serier?.find(s => s.kol === kol)
    if (kol < fran && !serie) continue
    const rad = document.createElement('div')
    rad.className = 'dialog-falt'
    const etikett = document.createElement('label')
    const val = document.createElement('input')
    val.type = 'checkbox'
    val.value = String(kol)
    val.checked = spec?.serier ? Boolean(serie) : kol < fran + (spec ? 1 : 8)
    const bokstav = talTillKol(kol)
    etikett.append(val, bokstav)
    const namn = document.createElement('input')
    namn.type = 'text'
    namn.maxLength = 80
    namn.setAttribute('aria-label', 'Serienamn för kolumn ' + bokstav)
    const rubrik = modell.aktuelltBlad().celler[bokstav + start.rad]?.v
    namn.placeholder = typeof rubrik === 'string' ? rubrik : 'Kolumn ' + bokstav
    namn.value = serie?.namn ?? ''
    rad.append(etikett, namn)
    diagramserier.append(rad)
  }
  diagramdialog.showModal()
  diagramtitel.focus()
}

const mal = document.querySelector('#malsokdialog')
const valtyp = document.querySelector('#valideringtyp')
function visaValhjalp() {
  document.querySelector('#valideringhjalp').textContent = {
    lista: 'Ett värde per rad eller separera med komma',
    intervall: 'Minsta och största tal, ett per rad',
    formel: 'Formel för första cellen, till exempel =A1>0',
  }[valtyp.value]
}
valtyp.onchange = visaValhjalp
visaValhjalp()

function kopplaDialoger() {
  sokdialog.addEventListener('close', () => {
    sokresultat.value = ''
    sokPosition = null
  })
  sokdialog.addEventListener('input', (handelse) => {
    sokresultat.value = ''
    if (handelse.target !== ersatttext) sokPosition = null
  })
  sokdialog.addEventListener('submit', (handelse) => {
    if (handelse.submitter?.value === 'stang') return
    handelse.preventDefault()
    if (!hittaNasta()) sokresultat.value = 'Inga träffar.'
  })
  document.querySelector('#ersatt-ett').addEventListener('click', () => {
    if (!ersattEtt()) sokresultat.value = 'Inga träffar.'
  })
  document.querySelector('#ersatt-alla').addEventListener('click', () => {
    sokresultat.value = ersattningsbesked(ersattAlla())
  })

  sammanstallFunktion.addEventListener('change', () => {
    document.querySelector('#sammanstall-varde-rad').hidden = sammanstallFunktion.value === 'antal'
  })
  document.querySelector('#sammanstall-skapa').addEventListener('click', () => {
    try {
      const pivot = !document.querySelector('#pivot-axel-rad').hidden
      const skapa = pivot ? modell.pivot : modell.sammanstall
      const resultat = skapa({
        axelKol: Number(pivotAxel.value),
        gruppKol: Number(sammanstallGrupp.value),
        vardeKol: Number(sammanstallVarde.value),
        funktion: sammanstallFunktion.value,
      })
      sammanstalldialog.close()
      efterArkkommando()
      interaktion.fokusera()
      if (pivot) return visaBesked(`Pivottabellen finns på bladet ${resultat.blad}.`)
      visaBesked(`Sammanställningen har ${resultat.grupper} ${resultat.grupper === 1 ? 'grupp' : 'grupper'} och ligger på bladet ${resultat.blad}.`)
    } catch (fel) {
      document.querySelector('#pivot-fel').textContent = fel.message
    }
  })
  document.querySelector('#dubblett-ta-bort').addEventListener('click', () => {
    dubblettdialog.close()
    try {
      const resultat = modell.taBortDubbletter({
        rubrikrad: document.querySelector('#dubblett-rubrikrad').checked,
      })
      efterArkkommando()
      interaktion.fokusera()
      visaBesked(resultat.borttagna
        ? `Tog bort ${resultat.borttagna} ${resultat.borttagna === 1 ? 'dubblett' : 'dubbletter'}. ${resultat.kvar} rader är kvar. Ångra med Ctrl+Z.`
        : 'Inga dubbletter hittades.')
    } catch (fel) {
      visaBesked(fel.message)
    }
  })

  document.querySelector('#diagram-skapa').addEventListener('click', () => {
    const serier = Array.from(diagramserier.querySelectorAll('input:checked'), val => ({
      kol: Number(val.value),
      namn: val.parentElement.nextElementSibling.value.trim(),
    }))
    if (serier.length < 1 || serier.length > 8) {
      diagramfel.textContent = 'Välj mellan en och åtta serier.'
      return
    }
    const spec = { typ: diagramtyp.value, titel: diagramtitel.value.trim(), serier }
    if (redigeratDiagram !== null) modell.andraDiagram(redigeratDiagram, spec)
    else modell.laggTillDiagram(spec)
    diagramdialog.close()
    rutnat.rita()
  })

  function uppdateraVillkorfält() {
    const typ = villkortyp.value
    villkorvarde.placeholder = typ === 'formel' ? '=A1>10' : ''
    const ärFärgskala = typ === 'fargskala'
    const behöverInteVärde = ärFärgskala || typ === 'tom' || typ === 'inteTom'
    document.querySelector('#villkorvarde-rad').hidden = behöverInteVärde
    document.querySelector('#villkorvarde2-rad').hidden = ärFärgskala || typ !== 'mellan'
    document.querySelector('#villkorbakgrund-etikett').firstChild.textContent =
      ärFärgskala ? 'Lägsta färg' : 'Bakgrund'
    document.querySelector('#villkorfarg-etikett').firstChild.textContent =
      ärFärgskala ? 'Högsta färg' : 'Textfärg'
  }
  villkortyp.addEventListener('change', uppdateraVillkorfält)
  uppdateraVillkorfält()

  document.querySelector('#villkor-oppna').addEventListener('click', () => {
    const typ = villkortyp.value
    if (typ === 'fargskala') {
      modell.sattVillkor({ typ, fargMin: villkorbakgrund.value, fargMax: villkorfarg.value })
    } else {
      let varde
      try {
        varde = typ === 'formel' ? modell.regelFormel(villkorvarde.value) : tolkaVillkorsvarde(villkorvarde.value)
        if (typeof varde === 'string' && varde.length > 200) throw new Error()
      } catch {
        villkorvarde.setCustomValidity('Ange ett giltigt villkor på högst 200 tecken.')
        villkorvarde.reportValidity()
        villkorvarde.setCustomValidity('')
        return
      }
      modell.sattVillkor({
        typ,
        varde,
        varde2: tolkaVillkorsvarde(villkorvarde2.value),
        bakgrund: villkorbakgrund.value,
        farg: villkorfarg.value,
      })
    }
    villkordialog.close()
    rutnat.rita()
  })
  document.querySelector('#villkor-ta-bort').addEventListener('click', () => {
    modell.taBortVillkor()
    villkordialog.close()
    rutnat.rita()
  })

  document.querySelector('#filter-alla').addEventListener('click', () => {
    for (const cb of filterlista.querySelectorAll('input[type="checkbox"]')) cb.checked = true
  })
  document.querySelector('#filter-inga').addEventListener('click', () => {
    for (const cb of filterlista.querySelectorAll('input[type="checkbox"]')) cb.checked = false
  })
  document.querySelector('#filter-anvand').addEventListener('click', () => {
    const kol = Number(filterlista.dataset.kol)
    const dolda = []
    for (const cb of filterlista.querySelectorAll('input[type="checkbox"]')) {
      if (!cb.checked) dolda.push(...cb.dataset.rader.split(',').map(Number))
    }
    modell.sattAutofilter(kol, dolda)
    filterdialog.close()
    efterArkkommando()
  })

  const lasTal = text => text.trim() ? Number(text.trim().replace(',', '.')) : NaN
  mal.querySelector('button[type="button"]').onclick = () => mal.close()
  mal.querySelector('form').onsubmit = handelse => {
    handelse.preventDefault()
    const falt = id => mal.querySelector(id).value.trim().toUpperCase()
    try {
      const svar = modell.malsok(falt('#malcell'), lasTal(falt('#malvarde')), falt('#malvariabel'))
      mal.close()
      efterArkkommando()
      visaBesked('Nytt värde i ' + falt('#malvariabel') + ': ' + svar.toLocaleString('sv-SE', { maximumSignificantDigits: 12 }))
    } catch (fel) {
      mal.querySelector('[role=alert]').textContent = fel.message
    }
  }

  function uppdateraValidering(taBort) {
    try {
      const typ = valtyp.value
      const text = valideringvarden.value.trim()
      let regel = null
      if (!taBort && typ === 'lista') {
        const varden = text.split(/[\n,]/).map(v => v.trim()).filter(Boolean)
        if (!varden.length || varden.length > 200 || varden.some(v => v.length > 200)) {
          throw new Error('Ange 1–200 värden med högst 200 tecken vardera.')
        }
        regel = { typ, varden }
      } else if (!taBort && typ === 'intervall') {
        const [min, max, extra] = text.split(/[\n;]/).map(lasTal)
        if (!Number.isFinite(min) || !Number.isFinite(max) || extra !== undefined || min > max) {
          throw new Error('Ange två tal i stigande ordning.')
        }
        regel = { typ, min, max }
      } else if (!taBort) {
        regel = { typ, formel: modell.regelFormel(text) }
        if (regel.formel.length > 200) throw new Error('Formeln får ha högst 200 tecken.')
      }
      if (!modell.sattValidering(regel)) throw new Error('Bladet är skyddat.')
      valideringdialog.close()
      rutnat.rita()
    } catch (fel) {
      valideringdialog.querySelector('[role=alert]').textContent = fel.message
    }
  }
  document.querySelector('#validering-anvand').onclick = () => uppdateraValidering(false)
  document.querySelector('#validering-ta-bort').onclick = () => uppdateraValidering(true)

  document.querySelector('#namn-spara').addEventListener('click', () => {
    const namn = namnnamn.value.trim()
    const delar = namnomrade.value.trim().toUpperCase().split(':')
    const fel = document.querySelector('#namn-fel')
    if (!namn || delar.some((ref) => !tolkaReferens(ref)) || delar.length > 2) {
      fel.textContent = 'Ange ett namn och ett område, till exempel A1:B10.'
      return
    }
    const start = delar[0]
    const slut = delar[1] ?? delar[0]
    if (!modell.namnge(namn, start, slut)) {
      fel.textContent = 'Namnet är ogiltigt eller upptaget.'
      return
    }
    namndialog.close()
    visaBesked(`Området heter nu ${namn}.`)
  })

  document.querySelector('#klistraspecial-ok').addEventListener('click', () => {
    klistraspecialdialog.close()
    if (!internUrklipp) {
      visaBesked('Kopiera celler med Kopiera-kommandot först.')
      return
    }
    const typ = klistraspecialdialog.querySelector('input[name="klistratyp"]:checked')?.value ?? 'varden'
    try {
      modell.klistraOmradeData(modell.urval().aktiv, internUrklipp, typ)
    } catch (fel) {
      visaBesked(fel.message)
    }
    interaktion.efterUrval()
  })
}

function kopplaModell() {
  modell.paAndring((handelse, _, punkt, följder) => {
    if (handelse === 'fjarr') {
      interaktion.efterUrval({ scroll: false })
      verktyg.uppdatera()
      uppdateraStatus()
    } else if (handelse === 'andring') {
      if (!punkt) berörda = null
      else if (berörda) {
        noteraCell(punkt.blad, referensTillText(punkt))
        for (const följd of följder) noteraCell(följd.namn, följd.a1)
      }
      rutnat.sättOmMått()
      rutnat.rita()
      verktyg.uppdatera()
      uppdateraStatus()
      schemalaggSparning()
    } else if (handelse === 'blad') {
      rutnat.ritaOm()
      ritaFlikar()
      interaktion.efterUrval({ scroll: false })
      uppdateraStatus()
      schemalaggSparning()
    } else {
      rutnat.rita()
      verktyg.uppdatera()
      uppdateraStatus()
    }
  })
}

async function startaKalkylark(id) {
  const { svar, data } = await api(`/api/ark/${encodeURIComponent(id)}`).catch(() => ({}))
  if (svar?.status === 404) {
    await visaStart()
    visaBesked('Kalkylarket finns inte.')
    return
  }

  if (!svar?.ok || !data?.blad?.length) {
    document.querySelector('#oppningsfel').hidden = false
    return
  }
  bok = data
  const svensktLage = localStorage.getItem('ting-sprak') === 'sv'
  modell = skapaModell(data, { sprak: svensktLage ? 'sv' : 'en' })
  const svenskKnapp = document.querySelector('#svenskt-lage')
  if (svenskKnapp) {
    svenskKnapp.textContent = `Svenskt formelläge: ${svensktLage ? 'på' : 'av'}`
  }
  startvy.hidden = true
  rutnatRot.hidden = false
  titelFalt.value = data.titel ?? ''

  rutnat = skapaRutnat(rutnatRot, { modell, oppnaDiagram })
  interaktion = skapaInteraktion({
    rot: rutnatRot,
    rutnat,
    modell,
    formelfalt,
    namnruta,
    paStatus: uppdateraStatus,
    visaBesked,
  })

  verktyg = kopplaVerktyg({
    modell,
    interaktion,
    efterAndring: () => {
      rutnat.rita()
      interaktion.efterUrval()
    },
    kommandon: {
      'nytt-ark': skapaTomt,
      oppna: () => {
        window.location.href = '/ark'
      },
      importera: () => filvaljare.click(),
      'ladda-ner': async () => {
        if (harKonflikt) {
          visaBesked('Lös konflikten innan du laddar ner kalkylarket.')
          return
        }
        await spara()
        if (harKonflikt) {
          visaBesked('Lös konflikten innan du laddar ner kalkylarket.')
          return
        }
        // Filen byggs av det som är sparat. Gick sparningen inte igenom
        // skulle nedladdningen sakna de senaste ändringarna utan att det syns.
        if (sparatFalt.classList.contains('fel')) {
          visaBesked('Kalkylarket kunde inte sparas, så filen skulle sakna dina senaste ändringar. Försök igen.')
          return
        }
        const länk = document.createElement('a')
        länk.href = `/api/ark/${bok.id}/xlsx`
        länk.download = `${titelFalt.value.trim() || 'kalkylark'}.xlsx`
        document.body.append(länk)
        länk.click()
        länk.remove()
      },
      'skriv-ut': () => skrivUtKalkyl(),
      'infoga-rad-over': () => {
        modell.infogaRader(markering().start.rad, 1)
        efterArkkommando()
      },
      'infoga-rad-under': () => {
        modell.infogaRader(markering().slut.rad + 1, 1)
        efterArkkommando()
      },
      'infoga-kolumn-fore': () => {
        modell.infogaKolumner(markering().start.kol, 1)
        efterArkkommando()
      },
      'infoga-kolumn-efter': () => {
        modell.infogaKolumner(markering().slut.kol + 1, 1)
        efterArkkommando()
      },
      'ta-bort-rader': () => {
        modell.taBortRader()
        efterArkkommando()
      },
      radhojd: () => {
        const o = markering()
        const blad = modell.aktuelltBlad()
        const nuvarande = blad.radhojder?.[String(o.start.rad)] ?? 24
        const svar = prompt('Radhöjd i pixlar:', String(nuvarande))
        if (svar === null) return
        const hojd = Number(String(svar).replace(',', '.'))
        if (!Number.isFinite(hojd) || hojd < 1 || hojd > 400) {
          visaBesked('Radhöjden måste vara mellan 1 och 400 pixlar.')
          return
        }
        for (let rad = o.start.rad; rad <= o.slut.rad; rad += 1) {
          modell.sattRadHojd(rad, hojd)
        }
        efterArkkommando()
      },
      'ta-bort-kolumner': () => {
        modell.taBortKolumner()
        efterArkkommando()
      },
      sammanfoga: async () => {
        const o = markering()
        let forlorarData = false
        for (let rad = o.start.rad; rad <= o.slut.rad && !forlorarData; rad += 1) {
          for (let kol = o.start.kol; kol <= o.slut.kol; kol += 1) {
            if (rad === o.start.rad && kol === o.start.kol) continue
            const cell = modell.hamtaCell({ blad: modell.data.aktivaBlad, rad, kol })
            if (cell && (cell.v !== undefined || cell.f)) {
              forlorarData = true
              break
            }
          }
        }
        if (forlorarData) {
          const ok = await bekräfta({
            titel: 'Sammanfoga celler',
            text: 'Sammanfogningen behåller bara innehållet i den övre vänstra cellen. Fortsätt?',
          })
          if (!ok) return
        }
        if (modell.sammanfoga(o.start, o.slut)) efterArkkommando()
      },
      'dela-upp': () => {
        if (modell.delaUpp(modell.urval().aktiv)) efterArkkommando()
      },
      'frys-vid': () => {
        const a = modell.urval().aktiv
        modell.sattFrys(a.rad - 1, a.kol - 1)
        efterArkkommando()
      },
      'frys-rader': () => {
        const a = modell.urval().aktiv
        const fruset = modell.aktuelltBlad().fruset ?? { rader: 0, kolumner: 0 }
        modell.sattFrys(a.rad - 1, fruset.kolumner)
        efterArkkommando()
      },
      'frys-kolumner': () => {
        const a = modell.urval().aktiv
        const fruset = modell.aktuelltBlad().fruset ?? { rader: 0, kolumner: 0 }
        modell.sattFrys(fruset.rader, a.kol - 1)
        efterArkkommando()
      },
      'ta-bort-frys': () => {
        modell.sattFrys(0, 0)
        efterArkkommando()
      },
      'sortera-stigande': () => {
        try {
          modell.sortera({ stigande: true })
          efterArkkommando()
        } catch (fel) {
          visaBesked(fel.message)
        }
      },
      'sortera-fallande': () => {
        try {
          modell.sortera({ stigande: false })
          efterArkkommando()
        } catch (fel) {
          visaBesked(fel.message)
        }
      },
      sok: oppnaSokdialog,
      sammanstall: oppnaSammanstallning,
      pivot: () => oppnaSammanstallning(true),
      'ta-bort-dubbletter': oppnaDubbletter,
      diagram: () => oppnaDiagram(),
      villkor: () => {
        villkordialog.showModal()
        villkorvarde.focus()
      },
      'dolj-rader': () => {
        modell.doljRader()
        efterArkkommando()
      },
      'visa-alla-rader': () => {
        modell.visaAllaRader()
        efterArkkommando()
      },
      'dolj-kolumner': () => {
        modell.doljKolumner()
        efterArkkommando()
      },
      'visa-alla-kolumner': () => {
        modell.visaAllaKolumner()
        efterArkkommando()
      },
      autofilter: () => öppnaAutofilter(),
      'rensa-filter': () => {
        modell.taBortAutofilter()
        efterArkkommando()
      },
      malsok: () => {
        const p = modell.urval().aktiv
        mal.querySelector('form').reset()
        mal.querySelector('#malcell').value = talTillKol(p.kol) + p.rad
        mal.querySelector('[role=alert]').textContent = ''
        mal.showModal()
        mal.querySelector('#malvarde').focus()
      },
      datavalidering: () => {
        const u = modell.urval()
        const cell = modell.hamtaCell?.(u.aktiv) ?? null
        const regel = cell?.validering
        valtyp.value = regel?.typ ?? 'lista'
        visaValhjalp()
        valideringdialog.querySelector('[role=alert]').textContent = ''
        valideringvarden.value = regel?.typ === 'intervall' ? [regel.min, regel.max].join('\n')
          : regel?.formel ?? (regel?.varden ?? []).join('\n')
        valideringdialog.showModal()
        valideringvarden.focus()
      },
      namnge: () => {
        const o = markering()
        namnnamn.value = ''
        document.querySelector('#namn-fel').textContent = ''
        namnomrade.value = `${kolTillText(o.start.kol)}${o.start.rad}` +
          (o.start.rad === o.slut.rad && o.start.kol === o.slut.kol
            ? ''
            : `:${kolTillText(o.slut.kol)}${o.slut.rad}`)
        namndialog.showModal()
        namnnamn.focus()
      },
      'rensa-fyllning': () => {
        modell.sattStil(modell.urval().aktiv, { bakgrund: null }, { omrade: true })
        interaktion.efterUrval()
      },
      kopiera: () => {
        interaktion.fokusera()
        document.execCommand('copy')
        const o = modell.urval().omrade
        internUrklipp = modell.kopieraOmradeData(o.start, o.slut)
      },
      'klipp-ut': () => {
        interaktion.fokusera()
        document.execCommand('cut')
        const o = modell.urval().omrade
        internUrklipp = modell.kopieraOmradeData(o.start, o.slut)
      },
      'klistra-in': () => {
        interaktion.fokusera()
        if (!document.execCommand('paste')) {
          visaBesked('Använd Ctrl+V för att klistra in.')
        }
      },
      'klistra-in-special': () => {
        klistraspecialdialog.showModal()
      },
      'ta-bort-innehall': () => {
        const u = modell.urval()
        modell.taBortOmrade(u.aktiv, u.fokus)
        interaktion.efterUrval()
      },
      'markera-utskriftsomrade': () => {
        modell.sattUtskriftsomrade(markering())
        visaBesked('Utskriftsområdet är satt till markeringen.')
      },
      'rensa-utskriftsomrade': () => {
        modell.sattUtskriftsomrade(null)
        visaBesked('Utskriftsområdet är återställt till hela arket.')
      },
      cellkommentar: async () => {
        const u = modell.urval()
        const ref = `${kolTillText(u.aktiv.kol)}${u.aktiv.rad}`
        const cell = modell.hamtaCell?.(u.aktiv) ?? null
        const text = await fråga({
          titel: `Kommentar för ${ref}`,
          etikett: 'Kommentar',
          standardvärde: cell?.kommentar?.text ?? '',
          bekräftaText: 'Spara',
        })
        if (text === null) return
        modell.sattCellkommentar(text)
        efterArkkommando()
      },
      'skydda-blad': () => {
        const blad = modell.aktuelltBlad()
        const nu = !blad?.skyddat
        modell.sattSkydd(nu)
        ritaFlikar()
        visaBesked(nu ? 'Bladet är skyddat mot redigering.' : 'Skyddet är borttaget.')
      },
      'visa-rutnat': () => {
        rutnatRot.classList.toggle('dolj-rutnat')
      },
      'visa-formelrad': () => {
        if (formelradEl) formelradEl.hidden = !formelradEl.hidden
      },
      helskarm: () => {
        if (document.fullscreenElement) document.exitFullscreen()
        else document.documentElement.requestFullscreen()
      },
      'ta-bort-ark': taBortKalkylark,
      'nytt-blad': () => skapaBlad(),
      'svenskt-lage': () => {
        const nytt = modell.sprak() === 'sv' ? 'en' : 'sv'
        modell.sattSprak(nytt)
        localStorage.setItem('ting-sprak', nytt)
        document.querySelector('#svenskt-lage').textContent =
          `Svenskt formelläge: ${nytt === 'sv' ? 'på' : 'av'}`
        visaBesked(
          nytt === 'sv'
            ? 'Svenskt formelläge: ; mellan argument och , som decimal.'
            : 'Engelskt formelläge: , mellan argument och . som decimal.',
        )
      },
      'byt-namn-blad': () => bytNamnPåBlad(modell.data.aktivaBlad),
      'ta-bort-blad': async () => {
        const version = bok.version
        const namn = modell.data.aktivaBlad
        const ok = await bekräfta({
          titel: 'Ta bort blad',
          text: `Ta bort bladet "${modell.data.aktivaBlad}"?`,
        })
        if (!ok) return
        if (version !== bok.version || namn !== modell.data.aktivaBlad) {
          visaBesked('Arbetsboken har ändrats. Granska bladet innan du tar bort det.')
          return
        }
        if (!modell.taBortBlad(namn)) {
          visaBesked('Det sista bladet går inte att ta bort.')
          return
        }
        rutnat.ritaOm()
        ritaFlikar()
        interaktion.efterUrval({ scroll: false })
      },
    },
  })

  kopplaModell()
  kopplaDialoger()
  ritaFlikar()
  uppdateraStatus()
  fyllPanel()
  kommentarer?.rita()
  verktyg.uppdatera()
  interaktion.efterUrval({ scroll: false })
  const sokparametrar = new URLSearchParams(location.search)
  const sokblad = sokparametrar.get('blad')
  const sokcell = sokparametrar.get('cell')
  if (sokblad && modell.blad(sokblad) && tolkaReferens(sokcell)) väljOmråde(sokblad, sokcell)
  interaktion.fokusera()
  sparatFalt.textContent = data.version < 0 ? 'Sparat lokalt' : data.andrad
    ? `Sparat ${klockslag(data.andrad)}`
    : '–'
  öppnaStröm()
}

// Startvyn har ingen modell än, så menyvalen kopplas direkt.
document.addEventListener('click', (handelse) => {
  if (modell) return
  const knapp = handelse.target.closest('[data-kommando]')
  if (!knapp) return
  const kommando = knapp.dataset.kommando
  if (kommando === 'nytt-ark') skapaTomt()
  else if (kommando === 'importera') filvaljare.click()
  else if (kommando === 'oppna') window.location.href = '/ark'
  else visaBesked('Skapa eller öppna ett kalkylark först.')
})

const arkzoom = document.querySelector('#arkzoom')
const arkpanel = document.querySelector('#arkpanel')
const panelKnapp = document.querySelector('#panel-knapp')
const panelStang = document.querySelector('#panel-stang')
const namnlista = document.querySelector('#namnlista')
const villkorlista = document.querySelector('#villkorlista')

function väljOmråde(bladNamn, omrade) {
  if (!modell) return
  const [start, slut] = String(omrade).split(':')
  if (bladNamn && bladNamn !== modell.data.aktivaBlad && modell.blad(bladNamn)) {
    modell.bytBlad(bladNamn)
    rutnat.ritaOm()
    ritaFlikar()
  }
  modell.angeUrval(start, slut ?? start)
  interaktion.efterUrval({ scroll: true })
}

function fyllPanel() {
  if (!modell) return
  namnlista.replaceChildren()
  const namngivna = modell.data.namngivna ?? {}
  if (!Object.keys(namngivna).length) {
    namnlista.append(Object.assign(document.createElement('p'), {
      className: 'tom-lista',
      textContent: 'Inga namngivna områden.',
    }))
  }
  for (const [namn, varde] of Object.entries(namngivna)) {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.textContent = namn
    knapp.title = varde
    knapp.addEventListener('click', () => {
      const mal = modell.namnomrade(namn)
      if (mal) väljOmråde(mal.blad, mal.adress)
    })
    const taBort = document.createElement('button')
    taBort.type = 'button'
    taBort.textContent = 'Ta bort'
    taBort.setAttribute('aria-label', 'Ta bort namnet ' + namn)
    taBort.addEventListener('click', () => {
      modell.taBortNamn(namn)
      fyllPanel()
    })
    const rad = document.createElement('div')
    rad.append(knapp, taBort)
    namnlista.append(rad)
  }

  villkorlista.replaceChildren()
  const villkor = modell.aktuelltBlad()?.villkor ?? []
  if (!villkor.length) {
    villkorlista.append(Object.assign(document.createElement('p'), {
      className: 'tom-lista',
      textContent: 'Inga villkor.',
    }))
  }
  for (const regel of villkor) {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.textContent = `${regel.omrade} · ${regel.typ}`
    knapp.addEventListener('click', () => väljOmråde(null, regel.omrade))
    villkorlista.append(knapp)
  }
}

panelKnapp?.addEventListener('click', () => {
  arkpanel.hidden = !arkpanel.hidden
  if (!arkpanel.hidden) fyllPanel()
})
panelStang?.addEventListener('click', () => {
  arkpanel.hidden = true
})
arkzoom?.addEventListener('change', () => {
  rutnatRot.style.zoom = String(Number(arkzoom.value) / 100 || 1)
})

titelFalt.addEventListener('input', () => {
  if (!modell) return
  modell.data.titel = titelFalt.value
  schemalaggSparning()
})

document.addEventListener('keydown', (handelse) => {
  if ((handelse.ctrlKey || handelse.metaKey) && handelse.key.toLowerCase() === 's') {
    handelse.preventDefault()
    spara()
  }
  if (
    modell &&
    (handelse.ctrlKey || handelse.metaKey) &&
    (handelse.key.toLowerCase() === 'f' || handelse.key.toLowerCase() === 'h')
  ) {
    handelse.preventDefault()
    oppnaSokdialog()
  }
})

document.querySelector('#ladda-om').addEventListener('click', () => {
  window.location.reload()
})

document.querySelector('.meny [data-kommando="importera"]').textContent = 'Importera .xlsx, .ods eller .tingark…'
filvaljare.addEventListener('change', async () => {
  document.querySelector('#importfel').hidden = true
  const fil = filvaljare.files?.[0]
  filvaljare.value = ''
  try {
    if (fil) await importera(fil)
  } catch {
    sparatFalt.textContent = 'Import misslyckades'
    visaBesked('Kunde inte importera. Kontrollera filen och anslutningen.')
  }
})

async function start() {
  const id = new URLSearchParams(window.location.search).get('id')
  if (id) await startaKalkylark(id)
  else await visaStart()
}

start().catch((fel) => {
  console.error(fel)
  document.body.append(
    Object.assign(document.createElement('div'), {
      className: 'besked',
      textContent: `Kunde inte starta ting: ${fel.message}`,
    }),
  )
})

initieraAI({ app: 'ark' })

document.addEventListener('lokalt-sparad', ({ detail }) => {
  if (bok?.id !== detail.serverId || bok.version !== detail.lokalVersion) return
  if (detail.sammanslagen) {
    // En ny inmatning kan redan vara på väg. Då får den möta 409 och
    // jämföras mot den gamla lokala basen, aldrig kvittera en osedd bok.
    if (ospard || interaktion.redigerar()) {
      if (!ospard) schemalaggSparning()
      return
    }
    visaNyBok(detail.sammanslagen)
    sättBas(detail.sammanslagen)
  } else bok.version = modell.data.version = detail.version
  synka({})
  if (!autosparning.harVäntande()) sparatFalt.textContent = 'Synkat'
})

// Tjänstearbetaren äger kön. Samma modell och formelmotor används här
// också när arbetsboken stängts och öppnats igen utan nät.
navigator.serviceWorker?.addEventListener('message', ({ data, ports }) => {
  if (data?.typ !== 'ark-förena' || !ports[0]) return
  const { bas, lokal, annan } = data
  ports[0].postMessage(förenaBöcker(bas, lokal, annan))
})
