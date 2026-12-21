// Den publika bokningssidan. Den körs utan inloggning, så den importerar
// ingenting ur web/kontor/ — de modulerna ligger bakom autentiseringen och
// skulle ge 401 här. Allt sidan behöver står i den här filen.
//
// Tiderna kommer från servern som { datum, tid, instans }: datum och tid är
// väggtid hos den som bokas, instans är samma tidpunkt absolut. Sidan visar
// alltid instans i besökarens egen tidszon, men skickar tillbaka datum och
// tid, så att ingen omräkning behöver ske två gånger.
//
// Bokningsnyckeln ligger i länkens fragment (#...), som webbläsaren aldrig
// skickar till servern. Den går i stället med i kroppen på varje anrop, så
// att den inte hamnar i någon åtkomstlogg.

const laddar = document.querySelector('#laddar')
const felRam = document.querySelector('#fel')
const felRubrik = document.querySelector('#fel-rubrik')
const felText = document.querySelector('#fel-text')
const väljRam = document.querySelector('#valj')
const titel = document.querySelector('#titel')
const vardar = document.querySelector('#vardar')
const fakta = document.querySelector('#fakta')
const beskrivning = document.querySelector('#beskrivning')
const zonval = document.querySelector('#tidszon')
const zonbesked = document.querySelector('#zonbesked')
const tidigare = document.querySelector('#tidigare')
const senare = document.querySelector('#senare')
const period = document.querySelector('#period')
const dagarRam = document.querySelector('#dagar')
const ingaTider = document.querySelector('#inga-tider')
const tiderRam = document.querySelector('#tider-ram')
const tiderRubrik = document.querySelector('#tider-rubrik')
const tiderRam2 = document.querySelector('#tider')
const uppgifterRam = document.querySelector('#uppgifter-ram')
const uppgifter = document.querySelector('#uppgifter')
const valdTid = document.querySelector('#vald-tid')
const formFel = document.querySelector('#form-fel')
const avbryt = document.querySelector('#avbryt')
const bekräfta = document.querySelector('#bekrafta')
const klart = document.querySelector('#klart')
const klartRubrik = document.querySelector('#klart-rubrik')
const klartTid = document.querySelector('#klart-tid')
const klartText = document.querySelector('#klart-text')
const klartLänk = document.querySelector('#klart-lank')
const klartFel = document.querySelector('#klart-fel')
const icsLänk = document.querySelector('#ics')
const bokaOmKnapp = document.querySelector('#boka-om')
const avbokaKnapp = document.querySelector('#avboka')
const beskedRuta = document.querySelector('#besked')

const DAGAR_PER_PERIOD = 14

let token = ''
let typ = null
let bokningsId = ''
let nyckel = ''
let bokning = null
let periodStart = idag()
let tider = []
let vald = null
let zon = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
let läge = 'boka'
let beskedTimer = null

function besked(text) {
  clearTimeout(beskedTimer)
  beskedRuta.textContent = text
  beskedRuta.hidden = false
  beskedTimer = setTimeout(() => {
    beskedRuta.hidden = true
    beskedRuta.textContent = ''
  }, 3200)
}

function två(tal) {
  return String(tal).padStart(2, '0')
}

function idag() {
  const nu = new Date()
  return `${nu.getFullYear()}-${två(nu.getMonth() + 1)}-${två(nu.getDate())}`
}

function läggTill(datum, antal) {
  const [år, månad, dag] = datum.split('-').map(Number)
  const d = new Date(år, månad - 1, dag + antal, 12)
  return `${d.getFullYear()}-${två(d.getMonth() + 1)}-${två(d.getDate())}`
}

function visa(element, synlig) {
  if (element) element.hidden = !synlig
}

function visaFel(rubrik, text) {
  laddar.hidden = true
  visa(väljRam, false)
  visa(uppgifterRam, false)
  visa(klart, false)
  felRubrik.textContent = rubrik
  felText.textContent = text
  visa(felRam, true)
}

async function anrop(stig, data = null) {
  // cache: 'no-store' utöver serverns huvud: lediga tider ändras hela
  // tiden, och ett cachat 410 skulle överleva att länken slås på igen.
  const svar = await fetch(stig, data
    ? { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }
    : { cache: 'no-store' })
  let kropp = null
  try {
    kropp = await svar.json()
  } catch {
    kropp = null
  }
  return { svar, data: kropp }
}

// --- Tid i besökarens egen zon ----------------------------------------

function zonFormat(valjanden) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: zon, ...valjanden })
}

function lokalTid(instans) {
  return zonFormat({ hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(instans))
}

function lokaltDatum(instans) {
  const delar = {}
  for (const del of zonFormat({ year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(instans))) delar[del.type] = del.value
  return `${delar.year}-${delar.month}-${delar.day}`
}

function skrivDatum(datum, { kort = false } = {}) {
  const [år, månad, dag] = datum.split('-').map(Number)
  return new Intl.DateTimeFormat('sv-SE', kort
    ? { weekday: 'short', day: 'numeric', month: 'short' }
    : { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(år, månad - 1, dag, 12))
}

function fyllZonval() {
  const zoner = typeof Intl.supportedValuesOf === 'function'
    ? Intl.supportedValuesOf('timeZone')
    : []
  const lista = zoner.includes(zon) || !zoner.length ? zoner : [zon, ...zoner]
  zonval.replaceChildren()
  for (const namn of (lista.length ? lista : [zon])) {
    const val = document.createElement('option')
    val.value = namn
    val.textContent = namn.replace(/_/g, ' ')
    zonval.append(val)
  }
  zonval.value = zon
}

function skrivZonbesked() {
  if (!typ) return
  zonbesked.textContent = typ.tidszon === zon
    ? 'Samma tidszon som värden.'
    : `Tiderna visas i din tid. Värden har ${typ.tidszon.replace(/_/g, ' ')}.`
}

// --- Lediga tider ------------------------------------------------------

async function hämtaTider() {
  const från = periodStart
  const till = läggTill(periodStart, DAGAR_PER_PERIOD - 1)
  period.textContent = `${skrivDatum(från, { kort: true })} – ${skrivDatum(till, { kort: true })}`
  dagarRam.replaceChildren()
  visa(tiderRam, false)
  // Vid ombokning räknas den egna bokningen bort, så att tiden man står på
  // och tiderna intill den går att välja igen.
  const { svar, data } = läge === 'boka-om'
    ? await anrop(`/api/boka/bokning/${encodeURIComponent(bokningsId)}/tider`, { nyckel, fran: från, till })
    : await anrop(`/api/boka/${encodeURIComponent(token)}/tider?fran=${från}&till=${till}`)
  if (!svar.ok) {
    besked(data?.fel ?? 'Det gick inte att hämta tiderna.')
    return
  }
  tider = []
  for (const dag of data.dagar ?? []) {
    for (const post of dag.tider) tider.push({ datum: dag.datum, tid: post.tid, instans: post.instans })
  }
  ritaDagar()
}

// Dagarna grupperas efter besökarens egen dag, inte värdens: en kväll i
// Stockholm är eftermiddag i New York, och då ska tiden ligga under rätt dag.
function dagsgrupper() {
  const grupper = new Map()
  for (const post of tider) {
    const dag = lokaltDatum(post.instans)
    if (!grupper.has(dag)) grupper.set(dag, [])
    grupper.get(dag).push(post)
  }
  for (const lista of grupper.values()) lista.sort((a, b) => a.instans.localeCompare(b.instans))
  return [...grupper.entries()].sort((a, b) => a[0].localeCompare(b[0]))
}

function ritaDagar() {
  const grupper = dagsgrupper()
  dagarRam.replaceChildren()
  visa(ingaTider, grupper.length === 0)
  for (const [dag, lista] of grupper) {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.className = 'boka-dag'
    knapp.dataset.datum = dag
    knapp.setAttribute('role', 'listitem')
    const namn = document.createElement('span')
    namn.className = 'boka-dag-namn'
    namn.textContent = skrivDatum(dag, { kort: true })
    const antal = document.createElement('span')
    antal.className = 'boka-dag-antal'
    antal.textContent = lista.length === 1 ? '1 tid' : `${lista.length} tider`
    knapp.append(namn, antal)
    knapp.addEventListener('click', () => ritaTider(dag))
    dagarRam.append(knapp)
  }
  if (grupper.length) ritaTider(grupper[0][0])
}

function ritaTider(dag) {
  for (const knapp of dagarRam.querySelectorAll('.boka-dag')) {
    knapp.classList.toggle('vald', knapp.dataset.datum === dag)
  }
  const lista = dagsgrupper().find(([datum]) => datum === dag)?.[1] ?? []
  tiderRubrik.textContent = skrivDatum(dag)
  tiderRam2.replaceChildren()
  for (const post of lista) {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.className = 'boka-tid'
    knapp.dataset.tid = post.tid
    knapp.dataset.datum = post.datum
    knapp.textContent = lokalTid(post.instans)
    knapp.addEventListener('click', () => väljTid(post))
    tiderRam2.append(knapp)
  }
  visa(tiderRam, lista.length > 0)
}

function beskrivVald(post) {
  const slut = new Date(new Date(post.instans).getTime() + typ.langd * 60000)
  const slutTid = zonFormat({ hour: '2-digit', minute: '2-digit', hour12: false }).format(slut)
  return `${skrivDatum(lokaltDatum(post.instans))} kl. ${lokalTid(post.instans)}–${slutTid} (${zon.replace(/_/g, ' ')})`
}

function väljTid(post) {
  vald = post
  valdTid.textContent = beskrivVald(post)
  formFel.hidden = true
  visa(uppgifterRam, true)
  uppgifterRam.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  document.querySelector('#namn').focus()
}

// --- Boka ---------------------------------------------------------------

uppgifter.addEventListener('submit', async (händelse) => {
  händelse.preventDefault()
  if (!vald) return
  bekräfta.disabled = true
  formFel.hidden = true
  const kropp = {
    namn: document.querySelector('#namn').value.trim(),
    epost: document.querySelector('#epost').value.trim(),
    meddelande: document.querySelector('#meddelande').value.trim(),
    datum: vald.datum,
    tid: vald.tid,
    tidszon: zon,
  }
  const stig = läge === 'boka-om'
    ? `/api/boka/bokning/${encodeURIComponent(bokningsId)}/boka-om`
    : `/api/boka/${encodeURIComponent(token)}/boka`
  const { svar, data } = await anrop(stig, läge === 'boka-om' ? { ...kropp, nyckel } : kropp)
  bekräfta.disabled = false
  if (!svar.ok) {
    formFel.textContent = data?.fel ?? `Fel ${svar.status}`
    formFel.hidden = false
    if (svar.status === 409) await hämtaTider()
    return
  }
  if (data.nyckel) nyckel = data.nyckel
  bokning = data.bokning
  bokningsId = data.bokning.id
  visaKlart(data.ics, läge === 'boka-om' ? 'Tiden är ombokad' : 'Tiden är bokad')
  // Länken till den egna bokningen går att spara. Nyckeln ligger i
  // fragmentet och skickas aldrig till servern.
  history.replaceState(null, '', `/boka/bokning/${bokningsId}#${nyckel}`)
})

avbryt.addEventListener('click', () => {
  visa(uppgifterRam, false)
  vald = null
})

function visaKlart(ics, rubrik) {
  laddar.hidden = true
  visa(felRam, false)
  visa(väljRam, false)
  visa(uppgifterRam, false)
  klartRubrik.textContent = rubrik
  const avbokad = bokning.status === 'avbokad'
  klartTid.textContent = bokning.instans
    ? beskrivVald({ instans: bokning.instans, datum: bokning.datum, tid: bokning.tid })
    : `${skrivDatum(bokning.datum)} kl. ${bokning.tid}`
  klartText.textContent = avbokad
    ? 'Bokningen är avbokad. Mötet är borttaget ur kalendern.'
    : `${bokning.bokningstyp?.namn ?? ''} med ${bokning.namn}. En bekräftelse visas här; spara länken om du vill ändra tiden.`
  if (ics) {
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
    if (icsLänk.dataset.url) URL.revokeObjectURL(icsLänk.dataset.url)
    icsLänk.dataset.url = URL.createObjectURL(blob)
    icsLänk.href = icsLänk.dataset.url
    icsLänk.download = avbokad ? 'avbokning.ics' : 'bokning.ics'
    icsLänk.textContent = avbokad ? 'Hämta avbokningen (.ics)' : 'Lägg till i din kalender (.ics)'
  }
  visa(icsLänk, Boolean(ics))
  visa(bokaOmKnapp, !avbokad)
  visa(avbokaKnapp, !avbokad)
  klartLänk.textContent = avbokad ? '' : 'Länk att spara: ' + location.href
  visa(klart, true)
}

avbokaKnapp.addEventListener('click', async () => {
  avbokaKnapp.disabled = true
  klartFel.hidden = true
  const { svar, data } = await anrop(`/api/boka/bokning/${encodeURIComponent(bokningsId)}/avboka`, { nyckel })
  avbokaKnapp.disabled = false
  if (!svar.ok) {
    klartFel.textContent = data?.fel ?? `Fel ${svar.status}`
    klartFel.hidden = false
    return
  }
  bokning = data.bokning
  visaKlart(data.ics, 'Bokningen är avbokad')
  besked('Bokningen är avbokad.')
})

bokaOmKnapp.addEventListener('click', async () => {
  läge = 'boka-om'
  const { svar, data } = await anrop(`/api/boka/${encodeURIComponent(token)}`)
  if (!svar.ok) {
    klartFel.textContent = data?.fel ?? 'Bokningslänken går inte att nå längre.'
    klartFel.hidden = false
    return
  }
  typ = data.bokning
  ritaTyp()
  visa(klart, false)
  visa(väljRam, true)
  document.querySelector('#namn').value = bokning.namn ?? ''
  document.querySelector('#epost').value = bokning.epost ?? ''
  document.querySelector('#meddelande').value = bokning.meddelande ?? ''
  bekräfta.textContent = 'Boka om till den nya tiden'
  await hämtaTider()
})

// --- Start ---------------------------------------------------------------

function ritaTyp() {
  titel.textContent = typ.namn
  vardar.textContent = typ.vardar?.length
    ? (typ.vardar.length === 1 ? `Med ${typ.vardar[0].namn}` : `Med ${typ.vardar.map((v) => v.namn).join(', ')}`)
    : ''
  const delar = [`${typ.langd} minuter`]
  if (typ.plats) delar.push(typ.plats)
  fakta.textContent = delar.join(' · ')
  beskrivning.textContent = typ.beskrivning ?? ''
  visa(beskrivning, Boolean(typ.beskrivning))
  skrivZonbesked()
}

tidigare.addEventListener('click', async () => {
  const nytt = läggTill(periodStart, -DAGAR_PER_PERIOD)
  periodStart = nytt < idag() ? idag() : nytt
  await hämtaTider()
})

senare.addEventListener('click', async () => {
  periodStart = läggTill(periodStart, DAGAR_PER_PERIOD)
  await hämtaTider()
})

zonval.addEventListener('change', () => {
  zon = zonval.value
  skrivZonbesked()
  ritaDagar()
  if (vald) valdTid.textContent = beskrivVald(vald)
})

async function start() {
  fyllZonval()
  const delar = location.pathname.replace(/\/+$/, '').split('/').filter(Boolean)
  if (delar[0] !== 'boka' || delar.length < 2) {
    return visaFel('Länken fungerar inte', 'Adressen saknar en bokningslänk.')
  }

  if (delar[1] === 'bokning') {
    bokningsId = delar[2] ?? ''
    nyckel = decodeURIComponent(location.hash.replace(/^#/, ''))
    if (!bokningsId || !nyckel) {
      return visaFel('Länken fungerar inte', 'Den hemliga delen av länken saknas. Använd hela länken ur bekräftelsen.')
    }
    const { svar, data } = await anrop(`/api/boka/bokning/${encodeURIComponent(bokningsId)}/visa`, { nyckel })
    if (!svar.ok) {
      return visaFel('Bokningen hittades inte', 'Länken är ogiltig eller så är bokningen borttagen.')
    }
    bokning = data.bokning
    typ = { ...bokning.bokningstyp, vardar: [] }
    token = bokning.bokningstyp?.token ?? ''
    laddar.hidden = true
    visaKlart(data.ics, bokning.status === 'avbokad' ? 'Bokningen är avbokad' : 'Din bokning')
    return
  }

  token = delar[1]
  const { svar, data } = await anrop(`/api/boka/${encodeURIComponent(token)}`)
  if (!svar.ok) {
    return visaFel(
      svar.status === 410 ? 'Bokningslänken är avstängd' : 'Länken fungerar inte',
      data?.fel ?? 'Länken är ogiltig eller har stängts av.',
    )
  }
  typ = data.bokning
  ritaTyp()
  laddar.hidden = true
  visa(väljRam, true)
  await hämtaTider()
}

start().catch(() => visaFel('Något gick fel', 'Ladda om sidan och försök igen.'))
