// Ägarens vyer för bokningslänkar och arbetsgrupper. Egen modul vid sidan
// av kalender/app.js: ingenting här rör kalenderrutnätet, och app.js behöver
// inte växa. Dialogerna ligger i kalender.html och stängs av app.js:s
// gemensamma [data-stang-dialog]-hanterare.

import { api, jsonKropp, felmeddelande } from '../kontor/api.js'
import { skapaBesked } from '../kontor/besked.js'
import { bekräfta } from '../kontor/bekraftelse.js'
import { formateraDatum, idag, läggTillDagar, minuterFrånMidnatt, veckodagsnamn } from '../kontor/tid.js'

const besked = skapaBesked(document.querySelector('#besked'))

const bokningarDialog = document.querySelector('#bokningar-dialog')
const bokningslista = document.querySelector('#bokningslista')
const bokningarFel = document.querySelector('#bokningar-fel')
const typDialog = document.querySelector('#bokningstyp-dialog')
const typForm = document.querySelector('#bokningstyp-form')
const typFel = document.querySelector('#bokningstyp-fel')
const typRubrik = document.querySelector('#bokningstyp-rubrik')
const taBortTypKnapp = document.querySelector('#bokningstyp-ta-bort')
const tiderRam = document.querySelector('#bokningstyp-tider')
const resurserRam = document.querySelector('#bokningstyp-resurser')
const längdVal = document.querySelector('#bokningstyp-langd')
const egenRad = document.querySelector('#bokningstyp-egen-rad')
const bokningarListaDialog = document.querySelector('#bokningar-lista-dialog')
const bokningarLista = document.querySelector('#bokningar-lista')

const grupperDialog = document.querySelector('#arbetsgrupper-dialog')
const grupplista = document.querySelector('#grupplista')
const grupperFel = document.querySelector('#arbetsgrupper-fel')
const gruppDialog = document.querySelector('#arbetsgrupp-dialog')
const gruppForm = document.querySelector('#arbetsgrupp-form')
const gruppFel = document.querySelector('#arbetsgrupp-fel')
const gruppRubrik = document.querySelector('#arbetsgrupp-rubrik')
const taBortGruppKnapp = document.querySelector('#arbetsgrupp-ta-bort')
const medlemmarRam = document.querySelector('#arbetsgrupp-medlemmar')
const profilTider = document.querySelector('#profil-tider')
const gruppvyDialog = document.querySelector('#gruppvy-dialog')
const gruppvy = document.querySelector('#gruppvy')
const gruppvyDag = document.querySelector('#gruppvy-dag')

const VECKODAGAR = [1, 2, 3, 4, 5, 6, 7]
const TIMME_FÖRST = 7
const TIMME_SIST = 19

let typer = []
let grupper = []
let resurser = []
let personer = []
let profil = null
let kalendrar = []
let gruppvyId = ''
let gruppvyDatum = idag()

function text(nod, värde) {
  nod.textContent = värde ?? ''
  return nod
}

function skapa(tagg, klass, innehåll) {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (innehåll !== undefined) nod.textContent = innehåll
  return nod
}

function visaFel(nod, meddelande) {
  nod.textContent = meddelande
  nod.hidden = !meddelande
}

// --- Öppettider per veckodag -------------------------------------------
// Två fönster per dag räcker för det vanliga fallet: förmiddag och
// eftermiddag med lunch emellan. Servern tar emot fler, men de går inte att
// ställa in här.

function byggTidsrader(ram, prefix) {
  ram.replaceChildren()
  for (const dag of VECKODAGAR) {
    const rad = skapa('div', 'bokningstid-rad')
    const kryss = document.createElement('input')
    kryss.type = 'checkbox'
    kryss.id = `${prefix}-dag-${dag}`
    const etikett = document.createElement('label')
    etikett.className = 'bokningstid-namn'
    etikett.htmlFor = kryss.id
    etikett.textContent = veckodagsnamn(nästaMedVeckodag(dag), { kort: true })
    rad.append(kryss, etikett)
    for (const nummer of [1, 2]) {
      for (const sida of ['fran', 'till']) {
        const fält = document.createElement('input')
        fält.type = 'time'
        fält.className = 'bokningstid-falt'
        fält.id = `${prefix}-${sida}-${dag}-${nummer}`
        fält.setAttribute('aria-label',
          `${sida === 'fran' ? 'Från' : 'Till'} ${nummer === 1 ? 'förmiddag' : 'eftermiddag'}`)
        rad.append(fält)
      }
    }
    ram.append(rad)
  }
}

// Veckodagsnamnet behöver ett datum. Ta närmaste dag med rätt veckodag.
function nästaMedVeckodag(dag) {
  let datum = idag()
  for (let steg = 0; steg < 7; steg += 1) {
    const d = new Date(`${datum}T12:00:00`)
    const veckodag = d.getDay() === 0 ? 7 : d.getDay()
    if (veckodag === dag) return datum
    datum = läggTillDagar(datum, 1)
  }
  return datum
}

function fyllTider(prefix, dagar) {
  for (const dag of VECKODAGAR) {
    const fönster = dagar?.[dag] ?? dagar?.[String(dag)] ?? []
    document.querySelector(`#${prefix}-dag-${dag}`).checked = fönster.length > 0
    for (const nummer of [1, 2]) {
      const post = fönster[nummer - 1]
      document.querySelector(`#${prefix}-fran-${dag}-${nummer}`).value = post?.fran ?? (nummer === 1 ? '09:00' : '')
      document.querySelector(`#${prefix}-till-${dag}-${nummer}`).value = post?.till ?? (nummer === 1 ? '17:00' : '')
    }
  }
}

function läsTider(prefix) {
  const ut = {}
  for (const dag of VECKODAGAR) {
    if (!document.querySelector(`#${prefix}-dag-${dag}`).checked) continue
    const fönster = []
    for (const nummer of [1, 2]) {
      const fran = document.querySelector(`#${prefix}-fran-${dag}-${nummer}`).value
      const till = document.querySelector(`#${prefix}-till-${dag}-${nummer}`).value
      if (fran && till && minuterFrånMidnatt(till) > minuterFrånMidnatt(fran)) fönster.push({ fran, till })
    }
    if (fönster.length) ut[dag] = fönster
  }
  return ut
}

// --- Bokningstyper ------------------------------------------------------

async function laddaTyper() {
  const { svar, data } = await api('/api/bokning/typer')
  if (!svar.ok) {
    visaFel(bokningarFel, felmeddelande(svar, data))
    return
  }
  typer = data.typer ?? []
  ritaTyper()
}

function länkFör(typ) {
  return `${location.origin}/boka/${typ.token}`
}

function ritaTyper() {
  bokningslista.replaceChildren()
  if (!typer.length) {
    bokningslista.append(skapa('p', 'upprepning-info',
      'Du har ingen bokningslänk än. Skapa en, dela länken, och låt andra välja bland dina lediga tider.'))
    return
  }
  for (const typ of typer) {
    const rad = skapa('div', 'bokningsrad')
    rad.dataset.id = typ.id
    const vänster = skapa('div', 'bokningsrad-text')
    vänster.append(skapa('span', 'bokningsrad-namn', typ.namn))
    const fakta = [`${typ.langd} min`]
    if (typ.resurser.length > 1) fakta.push(`${typ.resurser.length} personer`)
    if (!typ.aktiv) fakta.push('avstängd')
    vänster.append(skapa('span', 'bokningsrad-fakta', fakta.join(' · ')))
    const länk = document.createElement('a')
    länk.className = 'bokningsrad-lank'
    länk.href = länkFör(typ)
    länk.target = '_blank'
    länk.rel = 'noopener'
    länk.textContent = länkFör(typ)
    vänster.append(länk)

    const knappar = skapa('div', 'bokningsrad-knappar')
    const kopiera = skapa('button', 'knapp-liten', 'Kopiera länk')
    kopiera.type = 'button'
    kopiera.dataset.kopiera = typ.id
    kopiera.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(länkFör(typ))
        besked.visa('Länken är kopierad')
      } catch {
        besked.visa('Kunde inte kopiera. Markera länken och kopiera själv.')
      }
    })
    const växla = skapa('button', 'knapp-liten', typ.aktiv ? 'Stäng av' : 'Slå på')
    växla.type = 'button'
    växla.dataset.vaxla = typ.id
    växla.addEventListener('click', () => sparaTyp({ ...typ, aktiv: !typ.aktiv }, typ.id))
    const visaBokningar = skapa('button', 'knapp-liten', 'Bokningar')
    visaBokningar.type = 'button'
    visaBokningar.addEventListener('click', () => öppnaBokningar(typ))
    const ändra = skapa('button', 'knapp-liten', 'Ändra')
    ändra.type = 'button'
    ändra.dataset.andra = typ.id
    ändra.addEventListener('click', () => öppnaTyp(typ))
    knappar.append(kopiera, växla, visaBokningar, ändra)
    rad.append(vänster, knappar)
    bokningslista.append(rad)
  }
}

async function laddaResurser() {
  const { svar, data } = await api('/api/bokning/resurser')
  resurser = svar.ok ? data.resurser ?? [] : []
}

function ritaResurser(valda = []) {
  resurserRam.replaceChildren()
  if (!resurser.length) {
    resurserRam.append(skapa('p', 'upprepning-info',
      'Ingen har gjort sig bokningsbar för dig än. Skapa en arbetsgrupp och be dem slå på det själva.'))
    return
  }
  for (const resurs of resurser) {
    const rad = skapa('label', 'bokningsresurs')
    const kryss = document.createElement('input')
    kryss.type = 'checkbox'
    kryss.dataset.resurs = resurs.id
    const vald = valda.find((r) => r.id === resurs.id)
    kryss.checked = Boolean(vald)
    const namn = skapa('span', 'bokningsresurs-namn', resurs.namn)
    const valfriEtikett = skapa('label', 'bokningsresurs-valfri')
    const valfri = document.createElement('input')
    valfri.type = 'checkbox'
    valfri.dataset.valfri = resurs.id
    valfri.checked = vald?.valfri === true
    valfriEtikett.append(valfri, skapa('span', null, 'valfri'))
    rad.append(kryss, namn, valfriEtikett)
    resurserRam.append(rad)
  }
}

async function laddaKalendrar() {
  const { svar, data } = await api('/api/kalender/kalendrar')
  kalendrar = svar.ok ? data.kalendrar ?? [] : []
  const val = document.querySelector('#bokningstyp-kalender')
  val.replaceChildren()
  for (const kalender of kalendrar) {
    const post = document.createElement('option')
    post.value = kalender.id
    post.textContent = kalender.namn
    val.append(post)
  }
}

function öppnaTyp(typ = null) {
  visaFel(typFel, '')
  text(typRubrik, typ ? 'Ändra bokningstyp' : 'Ny bokningstyp')
  document.querySelector('#bokningstyp-id').value = typ?.id ?? ''
  document.querySelector('#bokningstyp-namn').value = typ?.namn ?? ''
  document.querySelector('#bokningstyp-beskrivning').value = typ?.beskrivning ?? ''
  document.querySelector('#bokningstyp-plats').value = typ?.plats ?? ''
  document.querySelector('#bokningstyp-meet').checked = typ?.skapaMeet === true
  document.querySelector('#bokningstyp-aktiv').checked = typ ? typ.aktiv !== false : true
  document.querySelector('#bokningstyp-framforhallning').value = typ?.framforhallningTimmar ?? 4
  document.querySelector('#bokningstyp-horisont').value = typ?.horisontDagar ?? 30
  document.querySelector('#bokningstyp-paus').value = typ?.pausMinuter ?? 0
  document.querySelector('#bokningstyp-maxperdag').value = typ?.maxPerDag ?? ''
  document.querySelector('#bokningstyp-kalender').value = typ?.kalender ?? kalendrar[0]?.id ?? ''
  const längd = typ?.langd ?? 30
  const standard = ['15', '30', '45', '60']
  längdVal.value = standard.includes(String(längd)) ? String(längd) : 'eget'
  document.querySelector('#bokningstyp-egen').value = längd
  egenRad.hidden = längdVal.value !== 'eget'
  fyllTider('bokningstyp', typ?.dagar ?? { 1: [{ fran: '09:00', till: '17:00' }], 2: [{ fran: '09:00', till: '17:00' }], 3: [{ fran: '09:00', till: '17:00' }], 4: [{ fran: '09:00', till: '17:00' }], 5: [{ fran: '09:00', till: '17:00' }] })
  ritaResurser((typ?.resurser ?? []).filter((r) => r.id !== typ?.agare))
  taBortTypKnapp.hidden = !typ
  taBortTypKnapp.dataset.id = typ?.id ?? ''
  typDialog.showModal()
}

async function sparaTyp(kropp, id) {
  const { svar, data } = await api(id ? `/api/bokning/typer/${id}` : '/api/bokning/typer',
    jsonKropp(kropp, id ? 'PUT' : 'POST'))
  if (!svar.ok) {
    visaFel(typFel, felmeddelande(svar, data))
    return null
  }
  await laddaTyper()
  return data.bokningstyp
}

längdVal.addEventListener('change', () => {
  egenRad.hidden = längdVal.value !== 'eget'
})

typForm.addEventListener('submit', async (händelse) => {
  händelse.preventDefault()
  visaFel(typFel, '')
  const id = document.querySelector('#bokningstyp-id').value
  const valda = [...resurserRam.querySelectorAll('[data-resurs]')]
    .filter((kryss) => kryss.checked)
    .map((kryss) => ({
      id: kryss.dataset.resurs,
      valfri: resurserRam.querySelector(`[data-valfri="${kryss.dataset.resurs}"]`)?.checked === true,
    }))
  const maxPerDag = document.querySelector('#bokningstyp-maxperdag').value
  const kropp = {
    namn: document.querySelector('#bokningstyp-namn').value.trim(),
    beskrivning: document.querySelector('#bokningstyp-beskrivning').value,
    plats: document.querySelector('#bokningstyp-plats').value,
    langd: längdVal.value === 'eget'
      ? Number(document.querySelector('#bokningstyp-egen').value)
      : Number(längdVal.value),
    skapaMeet: document.querySelector('#bokningstyp-meet').checked,
    aktiv: document.querySelector('#bokningstyp-aktiv').checked,
    kalender: document.querySelector('#bokningstyp-kalender').value,
    framforhallningTimmar: Number(document.querySelector('#bokningstyp-framforhallning').value),
    horisontDagar: Number(document.querySelector('#bokningstyp-horisont').value),
    pausMinuter: Number(document.querySelector('#bokningstyp-paus').value),
    maxPerDag: maxPerDag === '' ? null : Number(maxPerDag),
    dagar: läsTider('bokningstyp'),
    resurser: valda,
  }
  if (!Object.keys(kropp.dagar).length) {
    visaFel(typFel, 'Öppna minst en veckodag.')
    return
  }
  const sparad = await sparaTyp(kropp, id)
  if (!sparad) return
  typDialog.close()
  besked.visa(id ? 'Bokningstypen är sparad' : 'Bokningslänken är klar att dela')
})

taBortTypKnapp.addEventListener('click', async () => {
  const id = taBortTypKnapp.dataset.id
  if (!id) return
  if (!(await bekräfta({
    titel: 'Ta bort bokningstypen',
    text: 'Länken slutar fungera. Redan bokade möten ligger kvar i kalendern.',
  }))) return
  const { svar, data } = await api(`/api/bokning/typer/${id}`, { method: 'DELETE' })
  if (!svar.ok) {
    visaFel(typFel, felmeddelande(svar, data))
    return
  }
  typDialog.close()
  await laddaTyper()
  besked.visa('Bokningstypen är borttagen')
})

async function öppnaBokningar(typ) {
  bokningarLista.replaceChildren(skapa('p', 'upprepning-info', 'Laddar…'))
  bokningarListaDialog.showModal()
  const { svar, data } = await api(`/api/bokning/typer/${typ.id}/bokningar`)
  bokningarLista.replaceChildren()
  if (!svar.ok) {
    bokningarLista.append(skapa('p', 'dialog-fel', felmeddelande(svar, data)))
    return
  }
  const poster = data.bokningar ?? []
  if (!poster.length) {
    bokningarLista.append(skapa('p', 'upprepning-info', 'Ingen har bokat den här tiden än.'))
    return
  }
  for (const post of poster) {
    const rad = skapa('div', 'bokningsrad')
    const vänster = skapa('div', 'bokningsrad-text')
    vänster.append(skapa('span', 'bokningsrad-namn', `${formateraDatum(post.datum)} kl. ${post.tid}`))
    vänster.append(skapa('span', 'bokningsrad-fakta',
      `${post.namn} · ${post.epost}${post.status === 'avbokad' ? ' · avbokad' : ''}`))
    if (post.meddelande) vänster.append(skapa('span', 'bokningsrad-fakta', post.meddelande))
    const knappar = skapa('div', 'bokningsrad-knappar')
    const ics = document.createElement('a')
    ics.className = 'knapp-liten'
    ics.href = `/api/bokning/bokningar/${post.id}/ics`
    ics.download = 'bokning.ics'
    ics.textContent = 'Hämta .ics'
    knappar.append(ics)
    rad.append(vänster, knappar)
    bokningarLista.append(rad)
  }
}

// --- Arbetsgrupper -------------------------------------------------------

async function laddaGrupper() {
  await läsJag()
  const [gruppSvar, profilSvar, personSvar] = await Promise.all([
    api('/api/arbetsgrupper'),
    api('/api/bokning/profil'),
    api('/api/anvandare'),
  ])
  if (!gruppSvar.svar.ok) {
    visaFel(grupperFel, felmeddelande(gruppSvar.svar, gruppSvar.data))
    return
  }
  grupper = gruppSvar.data.grupper ?? []
  profil = profilSvar.svar.ok ? profilSvar.data.profil : null
  personer = personSvar.svar.ok ? personSvar.data.anvandare ?? [] : []
  ritaProfil()
  ritaGrupper()
}

function ritaProfil() {
  document.querySelector('#profil-bokningsbar').checked = profil?.bokningsbar === true
  document.querySelector('#profil-framforhallning').value = profil?.framforhallningTimmar ?? 4
  document.querySelector('#profil-paus').value = profil?.pausMinuter ?? 0
  fyllTider('profil', profil?.dagar ?? {})
}

let jagId = ''

async function läsJag() {
  if (jagId) return jagId
  const { svar, data } = await api('/api/autentisering/jag')
  jagId = svar.ok ? data.anvandare?.id ?? '' : ''
  return jagId
}

function mittId() {
  return jagId
}

function minPost(grupp) {
  const mig = mittId()
  return grupp.medlemmar?.find((m) => m.id === mig) ?? null
}

function ritaGrupper() {
  grupplista.replaceChildren()
  if (!grupper.length) {
    grupplista.append(skapa('p', 'upprepning-info',
      'Du är inte med i någon arbetsgrupp. Skapa en och bjud in dina närmaste.'))
    return
  }
  for (const grupp of grupper) {
    const ram = skapa('section', 'gruppkort')
    ram.dataset.id = grupp.id
    const topp = skapa('div', 'gruppkort-topp')
    topp.append(skapa('h3', 'gruppkort-namn', grupp.namn))
    const knappar = skapa('div', 'bokningsrad-knappar')
    const min = minPost(grupp)
    if (min?.medlemskap === 'medlem') {
      const vy = skapa('button', 'knapp-liten', 'Visa kalender')
      vy.type = 'button'
      vy.dataset.gruppvy = grupp.id
      vy.addEventListener('click', () => öppnaGruppvy(grupp))
      knappar.append(vy)
    }
    if (grupp.agare === mittId()) {
      const ändra = skapa('button', 'knapp-liten', 'Ändra')
      ändra.type = 'button'
      ändra.addEventListener('click', () => öppnaGrupp(grupp))
      knappar.append(ändra)
    }
    topp.append(knappar)
    ram.append(topp)

    const medlemmar = skapa('ul', 'gruppmedlemmar')
    for (const medlem of grupp.medlemmar ?? []) {
      const rad = skapa('li', 'gruppmedlem')
      const etiketter = [
        medlem.medlemskap === 'medlem' ? null : medlem.medlemskap === 'nekad' ? 'tackade nej' : 'inbjuden',
        medlem.medlemskap === 'medlem' && medlem.insyn === 'detaljer' ? 'delar detaljer' : null,
        medlem.bokningsbar ? 'bokningsbar' : null,
      ].filter(Boolean)
      rad.append(skapa('span', 'gruppmedlem-namn', medlem.namn))
      if (etiketter.length) rad.append(skapa('span', 'gruppmedlem-fakta', etiketter.join(' · ')))
      medlemmar.append(rad)
    }
    ram.append(medlemmar)

    if (min) ram.append(mittSvar(grupp, min))
    grupplista.append(ram)
  }
}

function mittSvar(grupp, min) {
  const ram = skapa('div', 'gruppsvar')
  if (min.medlemskap !== 'medlem') {
    ram.append(skapa('span', 'upprepning-info', 'Du är inbjuden till den här gruppen.'))
    const ja = skapa('button', 'knapp-liten', 'Gå med')
    ja.type = 'button'
    ja.dataset.gaMed = grupp.id
    ja.addEventListener('click', () => sparaMedlemskap(grupp.id, { medlemskap: 'medlem' }))
    const nej = skapa('button', 'knapp-liten', 'Tacka nej')
    nej.type = 'button'
    nej.addEventListener('click', () => sparaMedlemskap(grupp.id, { medlemskap: 'nekad' }))
    ram.append(ja, nej)
    return ram
  }
  const insyn = skapa('label', 'kryssrad')
  const kryss = document.createElement('input')
  kryss.type = 'checkbox'
  kryss.dataset.insyn = grupp.id
  kryss.checked = min.insyn === 'detaljer'
  kryss.addEventListener('change', () =>
    sparaMedlemskap(grupp.id, { insyn: kryss.checked ? 'detaljer' : 'upptagen' }))
  insyn.append(kryss, skapa('span', null, 'Gruppen får se mina mötestitlar och deltagare'))
  const bokning = skapa('label', 'kryssrad')
  const kryss2 = document.createElement('input')
  kryss2.type = 'checkbox'
  kryss2.dataset.bokningsbar = grupp.id
  kryss2.checked = min.bokningsbar === true
  kryss2.addEventListener('change', () =>
    sparaMedlemskap(grupp.id, { bokningsbar: kryss2.checked }))
  bokning.append(kryss2, skapa('span', null, 'Gruppen får lägga mig i sina bokningslänkar'))
  ram.append(insyn, bokning)
  return ram
}

async function sparaMedlemskap(id, kropp) {
  const { svar, data } = await api(`/api/arbetsgrupper/${id}/medlemskap`, jsonKropp(kropp, 'PUT'))
  if (!svar.ok) {
    visaFel(grupperFel, felmeddelande(svar, data))
    return
  }
  visaFel(grupperFel, '')
  await laddaGrupper()
  await laddaResurser()
  besked.visa('Sparat')
}

function öppnaGrupp(grupp = null) {
  visaFel(gruppFel, '')
  text(gruppRubrik, grupp ? 'Ändra arbetsgrupp' : 'Ny arbetsgrupp')
  document.querySelector('#arbetsgrupp-id').value = grupp?.id ?? ''
  document.querySelector('#arbetsgrupp-namn').value = grupp?.namn ?? ''
  document.querySelector('#arbetsgrupp-beskrivning').value = grupp?.beskrivning ?? ''
  medlemmarRam.replaceChildren()
  const mig = mittId()
  for (const person of personer) {
    if (person.id === mig) continue
    const rad = skapa('label', 'bokningsresurs')
    const kryss = document.createElement('input')
    kryss.type = 'checkbox'
    kryss.dataset.medlem = person.id
    kryss.checked = Boolean(grupp?.medlemmar?.some((m) => m.id === person.id))
    rad.append(kryss, skapa('span', 'bokningsresurs-namn', person.namn))
    medlemmarRam.append(rad)
  }
  taBortGruppKnapp.hidden = !grupp || grupp.agare !== mig
  taBortGruppKnapp.dataset.id = grupp?.id ?? ''
  gruppDialog.showModal()
}

gruppForm.addEventListener('submit', async (händelse) => {
  händelse.preventDefault()
  visaFel(gruppFel, '')
  const id = document.querySelector('#arbetsgrupp-id').value
  const kropp = {
    namn: document.querySelector('#arbetsgrupp-namn').value.trim(),
    beskrivning: document.querySelector('#arbetsgrupp-beskrivning').value,
    medlemmar: [...medlemmarRam.querySelectorAll('[data-medlem]')]
      .filter((kryss) => kryss.checked)
      .map((kryss) => kryss.dataset.medlem),
  }
  const { svar, data } = await api(id ? `/api/arbetsgrupper/${id}` : '/api/arbetsgrupper',
    jsonKropp(kropp, id ? 'PUT' : 'POST'))
  if (!svar.ok) {
    visaFel(gruppFel, felmeddelande(svar, data))
    return
  }
  gruppDialog.close()
  await laddaGrupper()
  besked.visa(id ? 'Arbetsgruppen är sparad' : 'Arbetsgruppen är skapad')
})

taBortGruppKnapp.addEventListener('click', async () => {
  const id = taBortGruppKnapp.dataset.id
  if (!id) return
  if (!(await bekräfta({
    titel: 'Ta bort arbetsgruppen',
    text: 'Medlemmarna slutar se varandras kalendrar. Bokningslänkar som använder dem slutar erbjuda tider.',
  }))) return
  const { svar, data } = await api(`/api/arbetsgrupper/${id}`, { method: 'DELETE' })
  if (!svar.ok) {
    visaFel(gruppFel, felmeddelande(svar, data))
    return
  }
  gruppDialog.close()
  await laddaGrupper()
  besked.visa('Arbetsgruppen är borttagen')
})

document.querySelector('#profil-spara').addEventListener('click', async () => {
  const kropp = {
    bokningsbar: document.querySelector('#profil-bokningsbar').checked,
    framforhallningTimmar: Number(document.querySelector('#profil-framforhallning').value),
    pausMinuter: Number(document.querySelector('#profil-paus').value),
    dagar: läsTider('profil'),
  }
  const { svar, data } = await api('/api/bokning/profil', jsonKropp(kropp, 'PUT'))
  if (!svar.ok) {
    visaFel(grupperFel, felmeddelande(svar, data))
    return
  }
  profil = data.profil
  besked.visa('Dina bokningsinställningar är sparade')
})

// --- Gruppens kalender ---------------------------------------------------
// En dag i taget med en kolumn per medlem, som veckovyn i Outlook. Blocken
// är tonade rutor; en titel ritas bara när medlemmen själv har valt det.

async function öppnaGruppvy(grupp) {
  gruppvyId = grupp.id
  gruppvyDatum = idag()
  gruppvyDialog.showModal()
  await ritaGruppvy()
}

async function ritaGruppvy() {
  text(gruppvyDag, formateraDatum(gruppvyDatum, { veckodag: true }))
  const { svar, data } = await api(
    `/api/arbetsgrupper/${gruppvyId}/kalender?fran=${gruppvyDatum}&till=${gruppvyDatum}`)
  gruppvy.replaceChildren()
  if (!svar.ok) {
    gruppvy.append(skapa('p', 'dialog-fel', felmeddelande(svar, data)))
    return
  }
  const personer = data.personer ?? []
  gruppvy.style.setProperty('--gruppvy-kolumner', String(personer.length))
  // Märk vilken dag som faktiskt är ritad, så att ett snabbt bläddrande
  // inte förväxlas med en färdig vy.
  gruppvy.dataset.datum = gruppvyDatum

  const timmar = skapa('div', 'gruppvy-timmar')
  for (let timme = TIMME_FÖRST; timme <= TIMME_SIST; timme += 1) {
    timmar.append(skapa('span', 'gruppvy-timme', `${String(timme).padStart(2, '0')}:00`))
  }
  gruppvy.append(timmar)

  for (const person of personer) {
    const kolumn = skapa('div', 'gruppvy-kolumn')
    kolumn.dataset.person = person.id
    kolumn.append(skapa('span', 'gruppvy-namn', person.namn))
    const yta = skapa('div', 'gruppvy-yta')
    for (let timme = TIMME_FÖRST; timme <= TIMME_SIST; timme += 1) {
      yta.append(skapa('div', 'gruppvy-rad'))
    }
    for (const post of person.handelser ?? []) {
      const block = skapa('div', 'gruppvy-block')
      const start = post.helaDagen || post.startDatum < gruppvyDatum
        ? TIMME_FÖRST * 60
        : minuterFrånMidnatt(post.startTid ?? '00:00') ?? TIMME_FÖRST * 60
      const slut = post.helaDagen || post.slutDatum > gruppvyDatum
        ? (TIMME_SIST + 1) * 60
        : minuterFrånMidnatt(post.slutTid ?? '23:59') ?? (TIMME_SIST + 1) * 60
      const total = (TIMME_SIST + 1 - TIMME_FÖRST) * 60
      const från = Math.max(0, start - TIMME_FÖRST * 60)
      const till = Math.min(total, slut - TIMME_FÖRST * 60)
      if (till <= 0 || från >= total) continue
      block.style.top = `${(från / total) * 100}%`
      block.style.height = `${Math.max(2, ((till - från) / total) * 100)}%`
      // Upptagen tid utan insyn får ingen text: bara att tiden är tagen.
      block.textContent = post.insyn === 'detaljer' ? post.titel ?? '' : ''
      block.title = post.insyn === 'detaljer' ? [post.titel, post.plats].filter(Boolean).join(' · ') : 'Upptagen'
      if (post.insyn !== 'detaljer') block.classList.add('gruppvy-block-upptagen')
      yta.append(block)
    }
    kolumn.append(yta)
    gruppvy.append(kolumn)
  }
  if (!personer.length) {
    gruppvy.append(skapa('p', 'upprepning-info', 'Ingen i gruppen har svarat ja än.'))
  }
}

document.querySelector('#gruppvy-foregaende').addEventListener('click', async () => {
  gruppvyDatum = läggTillDagar(gruppvyDatum, -1)
  await ritaGruppvy()
})
document.querySelector('#gruppvy-nasta').addEventListener('click', async () => {
  gruppvyDatum = läggTillDagar(gruppvyDatum, 1)
  await ritaGruppvy()
})

// --- Start ---------------------------------------------------------------

// Samma placering som filverktygen i app.js: på breda skärmar finns
// sidopanelen, och då ska verktygsraden inte växa förbi sökfältet. På smala
// skärmar är panelen dold och knapparna står kvar i verktygsraden.
const bredSkärm = matchMedia('(min-width: 1081px)')
function placeraBokningsverktyg() {
  const mål = bredSkärm.matches
    ? document.querySelector('#kalender-bokningsverktyg')
    : document.querySelector('.kalender-verktyg')
  for (const nod of document.querySelectorAll('#bokningslankar-knapp, #arbetsgrupper-knapp')) {
    if (nod.parentElement !== mål) mål.append(nod)
  }
}
bredSkärm.addEventListener('change', placeraBokningsverktyg)
placeraBokningsverktyg()

byggTidsrader(tiderRam, 'bokningstyp')
byggTidsrader(profilTider, 'profil')

document.querySelector('#bokningslankar-knapp').addEventListener('click', async () => {
  visaFel(bokningarFel, '')
  bokningarDialog.showModal()
  await Promise.all([laddaTyper(), laddaResurser(), laddaKalendrar()])
})

document.querySelector('#ny-bokningstyp').addEventListener('click', () => öppnaTyp())

document.querySelector('#arbetsgrupper-knapp').addEventListener('click', async () => {
  visaFel(grupperFel, '')
  grupperDialog.showModal()
  await laddaGrupper()
})

document.querySelector('#ny-arbetsgrupp').addEventListener('click', () => öppnaGrupp())

for (const ruta of [bokningarDialog, typDialog, bokningarListaDialog, grupperDialog, gruppDialog, gruppvyDialog]) {
  ruta.addEventListener('click', (händelse) => {
    if (händelse.target === ruta) ruta.close()
  })
}
