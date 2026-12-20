import { api, jsonKropp, felmeddelande } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { skapaBesked } from '../kontor/besked.js'
import { bekräfta } from '../kontor/bekraftelse.js'
import { visaLaddning, visaTomt, visaFel } from '../kontor/tillstand.js'

const lista = document.querySelector('#katalog-lista')
const azSkena = document.querySelector('#az-skena')
const detalj = document.querySelector('#katalog-detalj')
const sok = document.querySelector('#sok')
const antal = document.querySelector('#katalog-antal')
const nyKontakt = document.querySelector('#ny-kontakt')
const importeraKnapp = document.querySelector('#importera-knapp')
const importFil = document.querySelector('#importfil')
const navKnappar = [...document.querySelectorAll('.nav-val')]
const dialog = document.querySelector('#person-dialog')
const form = document.querySelector('#person-form')
const dialogTitel = document.querySelector('#person-dialog-titel')
const dialogFel = document.querySelector('#person-fel')
const taBortKnapp = document.querySelector('#person-ta-bort')
const besked = skapaBesked(document.querySelector('#besked'))

const fält = {
  id: document.querySelector('#person-id'),
  version: document.querySelector('#person-version'),
  typ: document.querySelector('#person-typ'),
  namn: document.querySelector('#person-namn'),
  epost: document.querySelector('#person-epost'),
  telefon: document.querySelector('#person-telefon'),
  telefonExtra: document.querySelector('#person-telefon-extra'),
  titel: document.querySelector('#person-titel'),
  adress: document.querySelector('#person-adress'),
  fodelsedag: document.querySelector('#person-fodelsedag'),
  foretag: document.querySelector('#person-foretag'),
  grupp: document.querySelector('#person-grupp'),
  avdelning: document.querySelector('#person-avdelning'),
  anteckning: document.querySelector('#person-anteckning'),
  farg: document.querySelector('#person-farg'),
}

let personer = []
let redigerarAgent = null
let valdId = null
let aktivTyp = 'alla'
let aktivGrupp = ''
let sokText = ''
let jag = null
let sokTimer = null
let sidOffset = 0
let harFlerPersoner = false
const SIDSTORLEK = 50

const gruppFilter = document.querySelector('#grupp-filter')
let grupper = []

async function laddaGrupper() {
  try {
    const { svar, data } = await api('/api/personer/grupper')
    grupper = svar.ok ? (data.grupper ?? []) : []
  } catch {
    grupper = []
  }
  if (aktivGrupp && !grupper.includes(aktivGrupp)) aktivGrupp = ''
  ritaGruppfilter()
}

function ritaGruppfilter() {
  gruppFilter.replaceChildren()
  if (!grupper.length) return
  for (const grupp of grupper) {
    const knapp = el('button', `nav-val${grupp === aktivGrupp ? ' aktiv' : ''}`, grupp)
    knapp.type = 'button'
    knapp.addEventListener('click', () => {
      aktivGrupp = aktivGrupp === grupp ? '' : grupp
      ritaGruppfilter()
      ladda()
    })
    gruppFilter.append(knapp)
  }
}

function el(tagg, klass = '', text = '') {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text) nod.textContent = text
  return nod
}

function avatar(person, storlek = '') {
  const nod = el('span', `avatar ${storlek}`.trim(), person.initialer ?? '?')
  nod.style.setProperty('--avatar-farg', person.farg ?? '#1a73e8')
  nod.setAttribute('aria-hidden', 'true')
  return nod
}

function stjärnKnapp(person) {
  const knapp = el('button', `kontakt-stjarna${person.favorit ? ' aktiv' : ''}`, person.favorit ? '★' : '☆')
  knapp.type = 'button'
  knapp.setAttribute('aria-label', person.favorit ? 'Ta bort favorit' : 'Markera som favorit')
  knapp.addEventListener('click', (händelse) => {
    händelse.stopPropagation()
    växlaFavorit(person.id)
  })
  return knapp
}

function ritaLista() {
  lista.replaceChildren()
  const synliga = personer
  antal.textContent = `${synliga.length}${harFlerPersoner ? '+' : ''} ${synliga.length === 1 ? 'person' : 'personer'}`
  if (!synliga.length) {
    visaTomt(
      lista,
      'Inga personer',
      sokText || aktivGrupp ? 'Sökningen gav inga träffar.' : 'Skapa en kontakt för att börja.',
      sokText || aktivGrupp ? { text: 'Rensa sökning', fn: rensaSökning } : null,
    )
    azSkena.replaceChildren()
    return
  }

  const antalFavoriter = synliga.filter((person) => person.favorit).length
  let harVisatFavoritrubrik = false
  let harVisatOvrigrubrik = false

  for (const person of synliga) {
    if (antalFavoriter > 0) {
      if (!harVisatFavoritrubrik && person.favorit) {
        lista.append(el('p', 'katalog-sektion', 'Favoriter'))
        harVisatFavoritrubrik = true
      } else if (!harVisatOvrigrubrik && !person.favorit) {
        lista.append(el('p', 'katalog-sektion', 'Alla'))
        harVisatOvrigrubrik = true
      }
    }
    const rad = el('button', 'katalog-rad')
    rad.type = 'button'
    rad.dataset.id = person.id
    rad.dataset.bokstav = (person.namn?.trim()?.[0] ?? '').toUpperCase()
    rad.dataset.sektion = person.favorit ? 'favorit' : 'alla'
    if (person.id === valdId) rad.classList.add('vald')
    const text = el('span', 'katalog-rad-text')
    const namnRad = el('span', 'katalog-rad-namnrad')
    namnRad.append(el('span', 'katalog-rad-namn', person.namn))
    if (person.agent) namnRad.append(el('span', 'agent-badge', 'Agent'))
    text.append(
      namnRad,
      el('span', 'katalog-rad-meta', person.typ === 'anvandare'
        ? [person.titel, person.avdelning].filter(Boolean).join(' · ') || 'Användare'
        : [person.titel, person.foretag].filter(Boolean).join(' · ') || person.epost),
    )
    rad.append(avatar(person), text)
    if (person.typ === 'kontakt') rad.append(stjärnKnapp(person))
    rad.addEventListener('click', () => valj(person.id))
    lista.append(rad)
  }

  if (harFlerPersoner) {
    const visaFlerKnapp = el('button', 'visa-fler-knapp', 'Visa fler')
    visaFlerKnapp.type = 'button'
    visaFlerKnapp.addEventListener('click', laddaFler)
    lista.append(visaFlerKnapp)
  }

  ritaAzSkena(synliga)
}

function ritaAzSkena(synliga) {
  const bokstäver = [...new Set(
    synliga.map((person) => (person.namn?.trim()?.[0] ?? '').toUpperCase()).filter(Boolean),
  )].sort((a, b) => a.localeCompare(b, 'sv'))
  azSkena.replaceChildren()
  for (const bokstav of bokstäver) {
    const knapp = el('button', 'az-bokstav', bokstav)
    knapp.type = 'button'
    knapp.setAttribute('aria-label', `Hoppa till ${bokstav}`)
    knapp.addEventListener('click', () => {
      const mål = lista.querySelector(`.katalog-rad[data-bokstav="${bokstav}"][data-sektion="alla"]`)
        ?? lista.querySelector(`.katalog-rad[data-bokstav="${bokstav}"]`)
      mål?.scrollIntoView({ block: 'start' })
    })
    azSkena.append(knapp)
  }
}

function formateraFödelsedag(värde) {
  if (!värde) return ''
  const datum = new Date(`${värde}T00:00:00`)
  if (Number.isNaN(datum.getTime())) return ''
  return new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'long' }).format(datum)
}

function fältRad(etikett, värde, { länk = null } = {}) {
  const rad = el('div', 'detalj-fält')
  rad.append(el('span', 'detalj-etikett', etikett))
  if (!värde) {
    rad.append(el('span', 'detalj-varde damp', '–'))
    return rad
  }
  if (länk) {
    const a = el('a', 'detalj-varde', värde)
    a.href = länk
    rad.append(a)
  } else {
    rad.append(el('span', 'detalj-varde', värde))
  }
  return rad
}

function ritaDetalj() {
  detalj.replaceChildren()
  const person = personer.find((post) => post.id === valdId)
  if (!person) {
    visaTomt(detalj, 'Välj en person', 'Öppna en person i listan eller välj Ny kontakt.')
    return
  }

  const topp = el('div', 'detalj-topp')
  const identitet = el('div', 'detalj-identitet')
  identitet.append(
    avatar(person, 'avatar-stor'),
    el('h2', 'detalj-namn', person.namn),
    el('p', 'detalj-undertitel', person.typ === 'anvandare'
      ? [person.titel, person.avdelning].filter(Boolean).join(' · ') || 'Användare'
      : [person.titel, person.foretag].filter(Boolean).join(' · ') || 'Kontakt'),
  )
  const knappar = el('div', 'detalj-knappar')
  if (person.epost) {
    const mailKnapp = el('a', 'knapp-liten', 'Nytt mail')
    mailKnapp.href = `/mail?till=${encodeURIComponent(person.epost)}&tillNamn=${encodeURIComponent(person.namn ?? '')}`
    knappar.append(mailKnapp)
  }
  const vCardKnapp = el('a', 'knapp-liten', 'Exportera .vcf')
  vCardKnapp.href = `/api/kontakter/${person.id}/vcard`
  knappar.append(vCardKnapp)
  if (person.typ === 'kontakt') knappar.append(stjärnKnapp(person))
  const kanRedigera = person.typ === 'kontakt' ||
    jag?.roll === 'admin' ||
    jag?.id === person.id
  if (kanRedigera) {
    const redigera = el('button', 'knapp-liten', 'Redigera')
    redigera.type = 'button'
    redigera.addEventListener('click', () => öppnaForm(
      person.typ === 'kontakt' ? 'kontakt' : 'anvandare',
      person,
    ))
    knappar.append(redigera)
  }
  const roll = el('span', 'rollchip', person.typ === 'anvandare'
    ? (person.roll === 'admin' ? 'Admin' : 'Medlem')
    : 'Kontakt')
  knappar.append(roll)
  if (person.agent) knappar.append(el('span', 'agent-badge', `Agent · ${person.projekt || 'theoffice'}`))
  topp.append(identitet, knappar)

  if (!kanRedigera) {
    topp.append(el(
      'p',
      'skrivskyddad-notis',
      'Du kan inte redigera den här profilen. Bara administratörer eller personen själv kan ändra uppgifterna.',
    ))
  }

  const uppgifter = el('div', 'detalj-uppgifter')
  uppgifter.append(
    fältRad('E-post', person.epost, { länk: person.epost ? `mailto:${person.epost}` : null }),
    fältRad('Telefon', person.telefon, { länk: person.telefon ? `tel:${person.telefon}` : null }),
    fältRad('Telefon (extra)', person.telefonExtra, { länk: person.telefonExtra ? `tel:${person.telefonExtra}` : null }),
    fältRad('Adress', person.adress),
    fältRad('Födelsedag', formateraFödelsedag(person.fodelsedag)),
  )
  if (person.typ === 'kontakt') {
    uppgifter.append(
      fältRad('Företag', person.foretag),
      fältRad('Anteckning', person.anteckning),
    )
  } else {
    uppgifter.append(
      fältRad('Avdelning', person.avdelning),
      fältRad('Roll', person.roll === 'admin' ? 'Administratör' : 'Medlem'),
    )
  }

  const profil = el('div', 'detalj-profil')
  profil.append(
    el('p', 'detalj-sektion', 'Kontaktuppgifter'),
    uppgifter,
  )
  detalj.append(topp, profil)

  if (person.id !== jag?.id) laddaAktivitet(person)
}

const AKTIVITET_DATUM = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'long' })
const MÖTE_DATUM = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short' })

async function laddaAktivitet(person) {
  let data
  try {
    const svar = await api(`/api/personer/${person.id}/aktivitet`)
    if (!svar.svar.ok || valdId !== person.id) return
    data = svar.data
  } catch {
    return
  }
  if (!detalj.isConnected || valdId !== person.id) return

  const sektion = el('div', 'detalj-profil')
  sektion.append(el('p', 'detalj-sektion', 'Aktivitet'))

  const senast = el('div', 'detalj-fält')
  senast.append(el('span', 'detalj-etikett', 'Senast kontaktad'))
  senast.append(el(
    'span',
    data.senastKontaktad ? 'detalj-varde' : 'detalj-varde damp',
    data.senastKontaktad ? AKTIVITET_DATUM.format(new Date(data.senastKontaktad)) : 'Ingen tidigare kontakt hittad',
  ))
  sektion.append(senast)

  if (data.gemensammaMöten?.length) {
    const lista = el('ul', 'detalj-moten')
    for (const möte of data.gemensammaMöten) {
      const rad = el('li')
      const länk = el('a', '', möte.titel)
      länk.href = `/kalender?handelse=${encodeURIComponent(möte.id)}`
      const tid = möte.helaDagen
        ? new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short' }).format(new Date(möte.startDatum))
        : MÖTE_DATUM.format(new Date(`${möte.startDatum}T${möte.startTid ?? '00:00'}`))
      rad.append(länk, el('span', 'detalj-mote-tid', ` · ${tid}`))
      lista.append(rad)
    }
    sektion.append(el('span', 'detalj-etikett', 'Gemensamma kommande möten'), lista)
  }

  detalj.append(sektion)
}

document.addEventListener('visa-katalog', () => valj(null))

function valj(id) {
  valdId = id
  for (const rad of lista.querySelectorAll('.katalog-rad')) {
    rad.classList.toggle('vald', rad.dataset.id === id)
  }
  ritaDetalj()
}

async function ladda() {
  sidOffset = 0
  visaLaddning(lista, 'Läser katalogen…')
  try {
    const fråga = new URLSearchParams({ typ: aktivTyp, offset: '0', limit: String(SIDSTORLEK) })
    if (sokText) fråga.set('q', sokText)
    if (aktivGrupp) fråga.set('grupp', aktivGrupp)
    const { svar, data } = await api(`/api/personer?${fråga}`)
    if (!svar.ok) {
      visaFel(lista, felmeddelande(svar, data), { försök: ladda })
      return
    }
    personer = data.personer ?? []
    harFlerPersoner = Boolean(data.harFler)
    if (!personer.some((post) => post.id === valdId)) valdId = null
    ritaLista()
    ritaDetalj()
  } catch {
    visaFel(lista, 'Kunde inte läsa katalogen.', { försök: ladda })
  }
}

async function laddaFler() {
  const nästaOffset = sidOffset + SIDSTORLEK
  try {
    const fråga = new URLSearchParams({
      typ: aktivTyp,
      offset: String(nästaOffset),
      limit: String(SIDSTORLEK),
    })
    if (sokText) fråga.set('q', sokText)
    if (aktivGrupp) fråga.set('grupp', aktivGrupp)
    const { svar, data } = await api(`/api/personer?${fråga}`)
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    sidOffset = nästaOffset
    personer = [...personer, ...(data.personer ?? [])]
    harFlerPersoner = Boolean(data.harFler)
    ritaLista()
  } catch {
    besked.visa('Kunde inte läsa fler personer.')
  }
}

function öppnaForm(typ, person = null) {
  dialogFel.hidden = true
  dialogFel.textContent = ''
  redigerarAgent = typ === 'kontakt' && person
    ? { agent: Boolean(person.agent), projekt: person.projekt ?? '' }
    : null
  fält.id.value = person?.id ?? ''
  fält.version.value = person?.version ?? ''
  fält.typ.value = typ
  fält.namn.value = person?.namn ?? ''
  fält.epost.value = person?.epost ?? ''
  fält.telefon.value = person?.telefon ?? ''
  fält.telefonExtra.value = person?.telefonExtra ?? ''
  fält.titel.value = person?.titel ?? ''
  fält.adress.value = person?.adress ?? ''
  fält.fodelsedag.value = person?.fodelsedag ?? ''
  fält.foretag.value = person?.foretag ?? ''
  fält.grupp.value = person?.grupp ?? ''
  fält.avdelning.value = person?.avdelning ?? ''
  fält.anteckning.value = person?.anteckning ?? ''
  fält.farg.value = person?.farg ?? '#1a73e8'
  taBortKnapp.hidden = !(person && typ === 'kontakt')
  taBortKnapp.dataset.id = person?.id ?? ''
  taBortKnapp.dataset.version = person?.version ?? ''
  dialogTitel.textContent = person
    ? (typ === 'kontakt' ? 'Redigera kontakt' : 'Redigera profil')
    : 'Ny kontakt'
  for (const rad of form.querySelectorAll('[data-for]')) {
    rad.hidden = rad.dataset.for !== typ
  }
  dialog.showModal()
  fält.namn.focus()
}

function stängForm() {
  if (dialog.open) dialog.close()
}

form.addEventListener('submit', async (händelse) => {
  händelse.preventDefault()
  dialogFel.hidden = true
  const typ = fält.typ.value
  const id = fält.id.value
  const payload = {
    namn: fält.namn.value.trim(),
    epost: fält.epost.value.trim(),
    telefon: fält.telefon.value.trim(),
    telefonExtra: fält.telefonExtra.value.trim(),
    titel: fält.titel.value.trim(),
    adress: fält.adress.value.trim(),
    fodelsedag: fält.fodelsedag.value,
    farg: fält.farg.value,
    ...(typ === 'kontakt'
      ? {
        foretag: fält.foretag.value.trim(),
        grupp: fält.grupp.value.trim(),
        anteckning: fält.anteckning.value.trim(),
        ...(redigerarAgent ?? {}),
      }
      : { avdelning: fält.avdelning.value.trim() }),
  }
  if (id) payload.version = Number(fält.version.value)
  const knapp = form.querySelector('#person-spara')
  knapp.disabled = true
  try {
    const stig = id
      ? (typ === 'kontakt' ? `/api/kontakter/${id}` : `/api/anvandare/${id}`)
      : '/api/kontakter'
    const { svar, data } = await api(stig, jsonKropp(payload, id ? 'PUT' : 'POST'))
    if (!svar.ok) {
      dialogFel.textContent = felmeddelande(svar, data)
      dialogFel.hidden = false
      return
    }
    const person = data.kontakt ?? data.anvandare
    stängForm()
    besked.visa(id ? 'Sparat' : 'Kontakten skapades')
    await Promise.all([ladda(), laddaGrupper()])
    if (person) valj(person.id)
  } catch {
    dialogFel.textContent = 'Kunde inte spara. Försök igen.'
    dialogFel.hidden = false
  } finally {
    knapp.disabled = false
  }
})

taBortKnapp.addEventListener('click', async () => {
  const id = taBortKnapp.dataset.id
  if (!id) return
  const ok = await bekräfta({ titel: 'Ta bort kontakt', text: 'Ta bort kontakten?' })
  if (!ok) return
  const { svar, data } = await api(`/api/kontakter/${id}`, { method: 'DELETE' })
  if (!svar.ok && svar.status !== 204) {
    dialogFel.textContent = felmeddelande(svar, data)
    dialogFel.hidden = false
    return
  }
  stängForm()
  valdId = null
  besked.visa('Kontakten togs bort')
  await Promise.all([ladda(), laddaGrupper()])
})

for (const knapp of document.querySelectorAll('[data-dialog-stang]')) {
  knapp.addEventListener('click', stängForm)
}

nyKontakt.addEventListener('click', () => öppnaForm('kontakt'))
dialog.addEventListener('click', (händelse) => {
  if (händelse.target === dialog) stängForm()
})

for (const knapp of navKnappar) {
  knapp.addEventListener('click', () => {
    aktivTyp = knapp.dataset.typ
    for (const annan of navKnappar) annan.classList.toggle('aktiv', annan === knapp)
    valdId = null
    ladda()
  })
}

function rensaSökning() {
  sok.value = ''
  sokText = ''
  aktivGrupp = ''
  ritaGruppfilter()
  ladda()
}

async function växlaFavorit(id) {
  const { svar, data } = await api(`/api/kontakter/${id}/favorit`, { method: 'POST' })
  if (!svar.ok) {
    besked.visa(felmeddelande(svar, data))
    return
  }
  await ladda()
}

sok.addEventListener('input', () => {
  sokText = sok.value.trim()
  clearTimeout(sokTimer)
  sokTimer = setTimeout(ladda, 200)
})

importeraKnapp.addEventListener('click', () => importFil.click())
importFil.addEventListener('change', async () => {
  const fil = importFil.files?.[0]
  importFil.value = ''
  if (!fil) return
  importeraKnapp.disabled = true
  try {
    const text = await fil.text()
    const { svar, data } = await api(
      `/api/personer/importera?namn=${encodeURIComponent(fil.name)}`,
      { method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: text },
    )
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    const { skapade, hoppade } = data
    besked.visa(
      hoppade.length
        ? `${skapade} kontakt${skapade === 1 ? '' : 'er'} importerad${skapade === 1 ? '' : 'e'}, ${hoppade.length} hoppades över (redan i katalogen eller saknade namn/e-post).`
        : `${skapade} kontakt${skapade === 1 ? '' : 'er'} importerad${skapade === 1 ? '' : 'e'}.`,
    )
    await Promise.all([ladda(), laddaGrupper()])
  } catch {
    besked.visa('Kunde inte läsa filen.')
  } finally {
    importeraKnapp.disabled = false
  }
})

async function start() {
  try {
    const { svar, data } = await api('/api/autentisering/jag')
    if (svar.ok) jag = data.anvandare
  } catch {
    jag = null
  }
  await Promise.all([ladda(), laddaGrupper()])
}

start()
initieraAI({ app: 'kontakter' })
