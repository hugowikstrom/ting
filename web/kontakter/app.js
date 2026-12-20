import { csvFält } from '../kontor/csv.js'
import { api, jsonKropp, felmeddelande } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { skapaBesked } from '../kontor/besked.js'
import { bekräfta, fråga as frågaDialog } from '../kontor/bekraftelse.js'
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
  chef: document.querySelector('#person-chef'),
  foretag: document.querySelector('#person-foretag'),
  grupp: document.querySelector('#person-grupp'),
  etiketter: document.querySelector('#person-etiketter'),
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
let totalt = 0
// Varje läsning av listan får ett nummer. Ett svar som hunnit bli gammalt
// (användaren har skrivit vidare eller bytt flik) kastas.
let laddNr = 0
let laddarFler = false
let färgVald = false
const väntandeFavoriter = new Set()
// Företagsvyn: utan valt företag listas företagen, med valt företag listas
// personerna där. Urvalet är flervalsläget i listan.
let valtForetag = ''
let foretagslista = []
let urvalsläge = false
const urval = new Set()
const urvalRad = document.querySelector('#urval')
const urvalAntal = document.querySelector('#urval-antal')
const urvalAlla = document.querySelector('#urval-alla')
const urvalGrupp = document.querySelector('#urval-grupp')
const urvalCsv = document.querySelector('#urval-csv')
const urvalExport = document.querySelector('#urval-export')
const urvalTaBort = document.querySelector('#urval-ta-bort')
const väljFleraKnapp = document.querySelector('#valj-flera')
const SIDSTORLEK = 50
const FÖDELSEDAGSFÖNSTER = 60
const STANDARDFÄRG = '#06605b'

const gruppFilter = document.querySelector('#grupp-filter')
let grupper = []

async function laddaGrupper() {
  // I födelsedagsvyn behålls gruppvalet inte: den visar alla.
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
  document.querySelector('#grupper').replaceChildren(...grupper.map(namn => new Option(namn, namn)))
  gruppFilter.replaceChildren()
  if (!grupper.length) return
  for (const grupp of grupper) {
    const knapp = el('button', `nav-val${grupp === aktivGrupp ? ' aktiv' : ''}`, grupp)
    knapp.type = 'button'
    knapp.setAttribute('aria-pressed', String(grupp === aktivGrupp))
    knapp.addEventListener('click', () => {
      aktivGrupp = aktivGrupp === grupp ? '' : grupp
      ritaGruppfilter()
      gruppFilter.querySelectorAll(".nav-val")[grupper.indexOf(grupp)]?.focus()
      ladda()
    })
    gruppFilter.append(knapp)
  }
  if (aktivGrupp) {
    const knapp = el('button', 'knapp-liten', 'Mejla gruppen')
    knapp.id = 'mejla-grupp'
    knapp.addEventListener('click', () => mejlaGrupp(aktivGrupp, knapp))
    gruppFilter.prepend(knapp)
  }
}

async function mejlaGrupp(grupp, knapp) {
  knapp.disabled = true
  try {
    // Alla i gruppen, även om listan är filtrerad eller bara första sidan syns.
    const { svar, data } = await api('/api/kontakter')
    if (!svar.ok) return besked.visa(felmeddelande(svar, data))
    if (!knapp.isConnected) return
    const alla = data.kontakter.filter(p => p.grupp === grupp || p.etiketter?.includes(grupp))
    const till = alla.filter(p => p.epost).map(({ id, namn, epost, typ }) => ({ id, namn, epost, typ }))
    if (!till.length) return besked.visa('Ingen i gruppen har e-postadress.')
    if (till.length > 50) return besked.visa('Mail kan ha högst 50 mottagare. Dela upp gruppen.')
    const ok = await bekräfta({
      titel: 'Mejla hela gruppen ' + grupp,
      text: till.length + ' mottagare i Till. Alla ser varandras adresser. ' +
        (alla.length > till.length ? (alla.length - till.length) + ' utan e-post hoppas över.' : ''),
      bekräftaText: 'Öppna Mail',
    })
    if (!ok) return
    sessionStorage.setItem('ting-grupputskick', JSON.stringify(till))
    location.assign('/mail?grupputskick=1')
  } catch {
    besked.visa('Kunde inte öppna gruppen i Mail.')
  } finally {
    knapp.disabled = false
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
  nod.style.setProperty('--avatar-farg', person.farg ?? STANDARDFÄRG)
  nod.setAttribute('aria-hidden', 'true')
  if (person.harFoto && !person.borttagen && storlek === 'avatar-stor') visaFoto(person.id, nod)
  return nod
}

// Läs bara inbäddade rasterbilder. En importerad webbadress ska aldrig
// få webbläsaren att kontakta en extern server när kortet öppnas.
async function visaFoto(id, nod) {
  try {
    const svar = await fetch('/api/kontakter/' + id + '/vcard')
    if (!svar.ok || !nod.isConnected) return
    const text = (await svar.text()).replace(/\r\n /g, '')
    const foto = /^(?:[\w-]+\.)?PHOTO(?:;[^:\r\n]*)?:(?:data:image\/(?:jpeg|png|gif|webp);base64,)?([a-z0-9+/]+=*)\r?$/im.exec(text)
    if (!foto) return
    const typ = [['iVBOR', 'png'], ['/9j/', 'jpeg'], ['R0lG', 'gif'], ['UklG', 'webp']]
      .find(([start]) => foto[1].startsWith(start))?.[1]
    if (!typ) return
    const bild = new Image()
    bild.alt = ''
    bild.src = 'data:image/' + typ + ';base64,' + foto[1]
    await bild.decode()
    nod.replaceChildren(bild)
  } catch {
    // Initialerna står kvar om bilden är trasig eller inte går att läsa.
  }
}

function stjärnKnapp(person) {
  const knapp = el('button', `kontakt-stjarna${person.favorit ? ' aktiv' : ''}`, person.favorit ? '★' : '☆')
  knapp.type = 'button'
  knapp.setAttribute('aria-label', person.favorit ? 'Ta bort favorit' : 'Markera som favorit')
  knapp.addEventListener('click', (händelse) => {
    händelse.stopPropagation()
    växlaFavorit(person.id)
  })
  // Enter och mellanslag ska gälla stjärnan,
  // och pilarna ska inte flytta markeringen härifrån.
  knapp.addEventListener('keydown', (händelse) => händelse.stopPropagation())
  return knapp
}

// Första tecknet som en hel bokstav. Emoji och siffror samlas under #.
function bokstavFör(namn) {
  const första = [...String(namn ?? '').trim()][0] ?? ''
  if (!första) return ''
  return /\p{L}/u.test(första) ? första.toLocaleUpperCase('sv') : '#'
}

function lokalDag(datum = new Date()) {
  const mm = String(datum.getMonth() + 1).padStart(2, '0')
  const dd = String(datum.getDate()).padStart(2, '0')
  return `${datum.getFullYear()}-${mm}-${dd}`
}

function omDagar(dagar) {
  if (dagar === 0) return 'Idag'
  if (dagar === 1) return 'I morgon'
  return `Om ${dagar} dagar`
}

const FÖDELSEDAG_KORT = new Intl.DateTimeFormat('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' })

function födelsedagsrad(post) {
  if (!Number.isFinite(post?.dagarKvar)) return ''
  // Åldern står före datumet: den får inte klippas bort på en smal skärm.
  const delar = [omDagar(post.dagarKvar)]
  if (post.fyller > 0) delar.push(`fyller ${post.fyller}`)
  const dag = new Date(`${post.datum}T00:00:00`)
  if (!Number.isNaN(dag.getTime())) delar.push(FÖDELSEDAG_KORT.format(dag))
  return delar.join(' · ')
}

// Företagen i katalogen, med antal och en väg in till personerna.
function ritaForetagslista() {
  lista.replaceChildren()
  lista.classList.remove('fodelsedagar')
  azSkena.replaceChildren()
  const sök = sokText.toLowerCase()
  const synliga = foretagslista.filter((post) => !sök || post.namn.toLowerCase().includes(sök))
  antal.textContent = `${synliga.length} ${synliga.length === 1 ? 'företag' : 'företag'}`
  if (!synliga.length) {
    visaTomt(
      lista,
      sök ? 'Inga företag' : 'Inga företag än',
      sök
        ? 'Sökningen gav inga träffar.'
        : 'Skriv ett företag på en kontakt så samlas alla som arbetar där här.',
      sök ? { text: 'Rensa sökning', fn: rensaSökning } : null,
    )
    return
  }
  for (const post of synliga) {
    const rad = el('div', 'katalog-rad foretagsrad')
    const knapp = el('button', 'katalog-person')
    knapp.type = 'button'
    const text = el('span', 'katalog-rad-text')
    text.append(
      el('span', 'katalog-rad-namn', post.namn),
      el('span', 'katalog-rad-meta', `${post.antal} ${post.antal === 1 ? 'person' : 'personer'}`),
    )
    knapp.append(text)
    rad.append(knapp)
    rad.addEventListener('click', () => {
      valtForetag = post.namn
      valj(null, { historik: 'ersätt' })
      ladda()
    })
    lista.append(rad)
  }
}

async function läsOrganisation() {
  const { svar, data } = await api('/api/kontakter?organisation=1')
  if (!svar.ok) throw new Error(felmeddelande(svar, data))
  return data.kontakter
}

let trädNr = 0

async function visaOrganisation(företag) {
  const ruta = document.querySelector('#organisation')
  const innehåll = document.querySelector('#organisation-innehall')
  const nr = ++trädNr
  document.querySelector('#organisation-titel').textContent = företag
  innehåll.textContent = 'Hämtar organisationen…'
  ruta.showModal()
  try {
    const alla = await läsOrganisation()
    if (!ruta.open || trädNr !== nr) return
    const kollegor = alla.filter(p => p.foretag?.toLowerCase() === företag.toLowerCase())
    const grenar = new Map(kollegor.map(p => [p.id, el('ul')]))
    const träd = el('ul')
    for (const p of kollegor) {
      const rad = el('li')
      const länk = el('a', '', p.namn)
      länk.href = '/kontakter?person=' + encodeURIComponent(p.id)
      rad.append(länk, el('span', '', [p.titel, p.avdelning].filter(Boolean).join(' · ')), grenar.get(p.id))
      const gren = grenar.get(p.chefId)
      if (!gren && p.chefId) rad.append(el('small', '', 'Chef saknas på företaget'))
      const förälder = gren ?? träd
      förälder.append(rad)
    }
    innehåll.replaceChildren(träd)
    if (!kollegor.length) innehåll.textContent = 'Inga kontakter kvar på företaget.'
    else if (!kollegor.some(p => p.chefId)) {
      innehåll.prepend(el('p', '', 'Välj chef på ett kontaktkort för att visa vem som rapporterar till vem.'))
    }
  } catch {
    if (nr === trädNr) innehåll.textContent = 'Kunde inte hämta organisationen. Stäng och försök igen.'
  }
}

function ritaForetagshuvud() {
  const huvud = el('div', 'foretag-huvud')
  const tillbaka = el('button', 'knapp-liten', '← Alla företag')
  tillbaka.type = 'button'
  tillbaka.addEventListener('click', () => {
    valtForetag = ''
    valj(null, { historik: 'ersätt' })
    ladda()
  })
  const organisation = el('button', 'knapp-liten', 'Organisation')
  organisation.type = 'button'
  organisation.addEventListener('click', () => visaOrganisation(valtForetag))
  huvud.append(tillbaka, el('span', 'foretag-namn', valtForetag), organisation)
  lista.prepend(huvud)
}

function ritaLista() {
  if (aktivTyp === 'foretag' && !valtForetag) {
    ritaForetagslista()
    return
  }
  lista.replaceChildren()
  lista.classList.toggle('fodelsedagar', aktivTyp === 'fodelsedagar')
  if (aktivTyp === 'foretag') ritaForetagshuvud()
  const synliga = personer
  const födelsedagar = aktivTyp === 'fodelsedagar'
  antal.textContent = harFlerPersoner && totalt > synliga.length
    ? `${synliga.length} av ${totalt} personer`
    : `${synliga.length} ${synliga.length === 1 ? 'person' : 'personer'}`
  if (!synliga.length) {
    if (aktivTyp === 'dubbletter' && !sokText) {
      visaTomt(lista, 'Inga möjliga dubbletter', 'Här visas kontakter med samma namn eller telefonnummer.')
    } else if (aktivTyp === 'papperskorg' && !sokText) {
      visaTomt(lista, 'Papperskorgen är tom', 'Här kan du återställa borttagna kontakter.')
    } else if (födelsedagar && !sokText) {
      visaTomt(
        lista,
        'Inga födelsedagar på gång',
        `Ingen i katalogen fyller år de närmaste ${FÖDELSEDAGSFÖNSTER} dagarna. Lägg till födelsedag på en kontakt så syns den här i god tid.`,
      )
    } else {
      visaTomt(
        lista,
        'Inga personer',
        sokText || aktivGrupp ? 'Sökningen gav inga träffar.' : 'Skapa en kontakt för att börja.',
        sokText || aktivGrupp ? { text: 'Rensa sökning', fn: rensaSökning } : null,
      )
    }
    // visaTomt tömmer listan: vägen tillbaka från ett företag ritas om.
    if (aktivTyp === 'foretag') ritaForetagshuvud()
    azSkena.replaceChildren()
    return
  }

  const antalFavoriter = födelsedagar ? 0 : synliga.filter((person) => person.favorit).length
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
    const rad = el('div', 'katalog-rad')
    rad.tabIndex = -1
    const öppna = el('button', 'katalog-person')
    öppna.type = 'button'
    rad.dataset.id = person.id
    rad.dataset.bokstav = bokstavFör(person.namn)
    rad.dataset.sektion = person.favorit ? 'favorit' : 'alla'
    if (person.id === valdId) rad.classList.add('vald')
    const text = el('span', 'katalog-rad-text')
    const namnRad = el('span', 'katalog-rad-namnrad')
    namnRad.append(el('span', 'katalog-rad-namn', person.namn))
    if (person.agent) namnRad.append(el('span', 'agent-badge', 'Agent'))
    let meta = person.typ === 'anvandare'
      ? [person.titel, person.avdelning].filter(Boolean).join(' · ') || 'Användare'
      : [person.titel, person.foretag].filter(Boolean).join(' · ') || person.epost || person.telefon
    if (födelsedagar && person.födelsedag) meta = födelsedagsrad(person.födelsedag)
    text.append(namnRad, el('span', 'katalog-rad-meta', meta))
    öppna.append(avatar(person), text)
    if (urvalsläge) {
      // Bara kontakter kan markeras: användarkonton tas inte bort eller
      // grupperas härifrån.
      const kryss = document.createElement('input')
      kryss.type = 'checkbox'
      kryss.className = 'katalog-kryss'
      kryss.checked = urval.has(person.id)
      kryss.disabled = person.typ !== 'kontakt' || person.borttagen
      kryss.setAttribute('aria-label', `Markera ${person.namn}`)
      kryss.addEventListener('click', (händelse) => händelse.stopPropagation())
      kryss.addEventListener('change', () => {
        if (kryss.checked) urval.add(person.id)
        else urval.delete(person.id)
        rad.classList.toggle('markerad', kryss.checked)
        ritaUrvalsrad()
      })
      if (kryss.checked) rad.classList.add('markerad')
      rad.prepend(kryss)
    }
    rad.append(öppna)
    if (person.typ === 'kontakt' && !person.borttagen) rad.append(stjärnKnapp(person))
    rad.addEventListener('click', () => valj(person.id, { historik: person.borttagen ? 'ersätt' : 'lägg' }))
    lista.append(rad)
  }

  if (harFlerPersoner) {
    const visaFlerKnapp = el('button', 'visa-fler-knapp', 'Visa fler')
    visaFlerKnapp.type = 'button'
    visaFlerKnapp.addEventListener('click', laddaFler)
    lista.append(visaFlerKnapp)
  }

  if (födelsedagar) azSkena.replaceChildren()
  else ritaAzSkena(synliga)
}

// Pil upp och ned, Home och End flyttar mellan raderna.
lista.addEventListener('keydown', (händelse) => {
  const rader = [...lista.querySelectorAll('.katalog-rad')]
  const nu = rader.indexOf(händelse.target.closest('.katalog-rad'))
  if (nu < 0) return
  if (händelse.target === rader[nu] && ['Enter', ' '].includes(händelse.key)) {
    händelse.preventDefault()
    rader[nu].click()
    return
  }
  const mål = { ArrowDown: nu + 1, ArrowUp: nu - 1, Home: 0, End: rader.length - 1 }[händelse.key]
  if (mål === undefined) return
  händelse.preventDefault()
  rader[Math.max(0, Math.min(rader.length - 1, mål))].focus()
})

function ritaAzSkena(synliga) {
  const bokstäver = [...new Set(synliga.map((person) => bokstavFör(person.namn)).filter(Boolean))]
    .sort((a, b) => (a === '#') - (b === '#') || a.localeCompare(b, 'sv'))
  azSkena.replaceChildren()
  for (const bokstav of bokstäver) {
    const knapp = el('button', 'az-bokstav', bokstav)
    knapp.type = 'button'
    knapp.setAttribute('aria-label', bokstav === '#' ? 'Hoppa till övriga tecken' : `Hoppa till ${bokstav}`)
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
  const text = new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' }).format(datum)
  // Nästa födelsedag räknas i lokal tid. 29 februari firas den 28 andra år.
  const idag = new Date()
  idag.setHours(0, 0, 0, 0)
  const firas = (år) => {
    const dag = new Date(år, datum.getMonth(), datum.getDate())
    return dag.getMonth() === datum.getMonth() ? dag : new Date(år, datum.getMonth() + 1, 0)
  }
  let nästa = firas(idag.getFullYear())
  if (nästa < idag) nästa = firas(idag.getFullYear() + 1)
  const dagar = Math.round((nästa - idag) / 86_400_000)
  const fyller = nästa.getFullYear() - datum.getFullYear()
  if (fyller <= 0 || dagar > FÖDELSEDAGSFÖNSTER) return text
  return `${text} (fyller ${fyller} ${omDagar(dagar).toLowerCase()})`
}

async function kopiera(text, vad) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // Äldre webbläsare och sidor utan urklippsbehörighet.
    const ruta = el('textarea')
    ruta.value = text
    ruta.setAttribute('readonly', '')
    ruta.style.cssText = 'position:fixed;opacity:0'
    document.body.append(ruta)
    ruta.select()
    const gick = document.execCommand('copy')
    ruta.remove()
    if (!gick) {
      besked.visa('Kunde inte kopiera.')
      return
    }
  }
  besked.visa(`${vad} kopierad`)
}

function fältRad(etikett, värde, { länk = null, kopiera: kopierbar = '' } = {}) {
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
  if (kopierbar) {
    const knapp = el('button', 'detalj-kopiera', 'Kopiera')
    knapp.type = 'button'
    knapp.setAttribute('aria-label', `Kopiera ${kopierbar.toLowerCase()}`)
    knapp.addEventListener('click', () => kopiera(värde, kopierbar))
    rad.append(knapp)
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
  const skriv = el('button', 'knapp-liten', 'Skriv ut')
  skriv.addEventListener('click', () => skrivUt([person]))
  knappar.append(skriv)
  if (person.borttagen) {
    for (const [val, text] of [['aterstall', 'Återställ'], ['radera', 'Radera permanent']]) {
      const knapp = el('button', 'knapp-liten', text)
      knapp.addEventListener('click', () => ändraPapperskorg(person, val, knapp))
      knappar.append(knapp)
    }
    topp.append(identitet, knappar)
    detalj.append(topp, el('p', '', 'Borttagen ' + new Date(person.borttagen).toLocaleDateString('sv-SE')), kontaktuppgifter(person))
    return
  }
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
  if (person.typ === 'kontakt' && !person.agent) {
    const slåIhop = el('button', 'knapp-liten', 'Slå ihop…')
    slåIhop.addEventListener('click', () => jämför(person))
    knappar.append(slåIhop)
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

  const profil = el('div', 'detalj-profil')
  if (person.foretag && !person.borttagen) {
    const knapp = el('button', 'knapp-liten', 'Visa organisation')
    knapp.addEventListener('click', () => visaOrganisation(person.foretag))
    profil.append(knapp)
  }
  profil.append(el('p', 'detalj-sektion', 'Kontaktuppgifter'), kontaktuppgifter(person))
  detalj.append(topp, profil)
  if (person.id !== jag?.id) laddaAktivitet(person, profil)
}

function kontaktuppgifter(person) {
  const uppgifter = el('div', 'detalj-uppgifter')
  uppgifter.append(
    fältRad('E-post', person.epost, { länk: person.epost ? `mailto:${person.epost}` : null, kopiera: 'E-post' }),
    fältRad('Telefon', person.telefon, { länk: person.telefon ? `tel:${person.telefon}` : null, kopiera: 'Telefon' }),
    fältRad('Telefon (extra)', person.telefonExtra, {
      länk: person.telefonExtra ? `tel:${person.telefonExtra}` : null,
      kopiera: 'Extra telefon',
    }),
    fältRad('Adress', person.adress, { kopiera: 'Adress' }),
    fältRad('Födelsedag', formateraFödelsedag(person.fodelsedag)),
  )
  if (person.typ === 'kontakt') {
    uppgifter.append(
      fältRad('Företag', person.foretag),
      fältRad('Avdelning', person.avdelning),
      fältRad('Grupp', person.grupp),
      fältRad('Etiketter', person.etiketter?.join(' · ')),
      fältRad('Anteckning', person.anteckning),
    )
  } else {
    uppgifter.append(
      fältRad('Avdelning', person.avdelning),
      fältRad('Roll', person.roll === 'admin' ? 'Administratör' : 'Medlem'),
    )
  }

  return uppgifter
}

const AKTIVITET_DATUM = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'long' })
const MÖTE_DATUM = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short' })

async function laddaAktivitet(person, profil) {
  let data
  try {
    const svar = await api(`/api/personer/${person.id}/aktivitet`)
    if (!svar.svar.ok || valdId !== person.id) return
    data = svar.data
  } catch {
    return
  }
  if (!profil.isConnected || valdId !== person.id) return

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

  // Tidslinjen: brev och möten i en följd, senast först. Riktningen står i
  // ord, så att den syns utan färg och utan ikon.
  if (data.tidslinje?.length) {
    const rader = el('ol', 'detalj-tidslinje')
    for (const post of data.tidslinje) {
      const rad = el('li', `tidslinje-post tidslinje-${post.typ}`)
      const ord = { 'brev-ut': 'Skickat', 'brev-in': 'Mottaget', mote: 'Möte' }[post.typ]
      rad.append(el('span', 'tidslinje-slag', ord))
      const länk = el('a', 'tidslinje-titel', post.titel)
      // Kalendern öppnas på mötets dag, Mail på brevets tråd.
      länk.href = post.typ === 'mote'
        ? `/kalender?vy=dag&datum=${encodeURIComponent(post.startDatum)}`
        : `/mail?trad=${encodeURIComponent(post.id)}`
      rad.append(länk)
      const tid = new Date(post.datum)
      rad.append(el('span', 'tidslinje-tid',
        Number.isNaN(tid.getTime()) ? '' : AKTIVITET_DATUM.format(tid)))
      rader.append(rad)
    }
    sektion.append(el('span', 'detalj-etikett', 'Tidslinje'), rader)
  }

  detalj.append(sektion)
}

// Skalets tillbakaknapp på mobil. Kom vi hit genom att välja en person går
// vi tillbaka i historiken, så att webbläsarens bakåtknapp inte öppnar
// personen igen.
document.addEventListener('visa-katalog', () => {
  if (history.state?.tingPerson) history.back()
  else valj(null, { historik: 'ersätt' })
})

function personIAdressen() {
  return new URLSearchParams(location.search).get('person')
}

// Den valda personen står i adressen (?person=<id>), så att sidan kan
// laddas om, länkas och backas. historik: 'lägg' ger en ny post första
// gången en person öppnas, 'ersätt' skriver över den aktuella.
function skrivAdress(id, historik) {
  if (!historik || personIAdressen() === id) return
  const url = new URL(location.href)
  if (id) url.searchParams.set('person', id)
  else url.searchParams.delete('person')
  const lägg = historik === 'lägg' && id && !personIAdressen()
  history[lägg ? 'pushState' : 'replaceState'](id ? { tingPerson: lägg || Boolean(history.state?.tingPerson) } : null, '', url)
}

function valj(id, { historik = '' } = {}) {
  valdId = id
  skrivAdress(aktivTyp === 'papperskorg' ? null : id, historik)
  for (const rad of lista.querySelectorAll('.katalog-rad')) {
    rad.classList.toggle('vald', rad.dataset.id === id)
  }
  ritaDetalj()
}

window.addEventListener('popstate', () => {
  const id = personIAdressen()
  if (id && !personer.some((post) => post.id === id)) öppnaFrånAdress()
  else valj(id)
})

// Öppnar personen i adressen även när den inte finns bland de rader som
// lästs in (lång katalog, annan flik eller sökning).
async function öppnaFrånAdress() {
  const id = personIAdressen()
  if (!id) return
  if (!personer.some((post) => post.id === id)) {
    let person = null
    try {
      const { svar, data } = await api(`/api/personer/${encodeURIComponent(id)}`)
      if (svar.ok) person = data.person
    } catch {
      person = null
    }
    if (personIAdressen() !== id) return
    if (!person) {
      valj(null, { historik: 'ersätt' })
      besked.visa('Personen finns inte längre.')
      return
    }
    personer = [person, ...personer]
    ritaLista()
  }
  valj(id)
}

function listfråga(offset, limit = SIDSTORLEK) {
  // Företagsvyn hämtar vanliga personer, bara avgränsade till ett företag.
  const typ = aktivTyp === 'foretag' ? 'alla' : aktivTyp
  const fråga = new URLSearchParams({ typ, offset: String(offset), limit: String(limit) })
  if (sokText) fråga.set('q', sokText)
  if (aktivGrupp) fråga.set('grupp', aktivGrupp)
  if (aktivTyp === 'foretag' && valtForetag) fråga.set('foretag', valtForetag)
  return `/api/personer?${fråga}`
}

async function läsForetag() {
  const { svar, data } = await api('/api/personer/foretag')
  if (svar.ok) foretagslista = data.foretag ?? []
  return { svar, data: { personer: [], totalt: 0, harFler: false } }
}

// --- Markera flera ------------------------------------------------------
// Urvalet lever bara i den här vyn. Det töms när listan läses om, så att
// inget försvinner som användaren inte längre ser.

function ritaUrvalsrad() {
  // Markering hör hemma där det finns kontakter att markera: inte i
  // födelsedagar, papperskorgen eller företagslistan.
  väljFleraKnapp.hidden = ['fodelsedagar', 'papperskorg'].includes(aktivTyp) ||
    (aktivTyp === 'foretag' && !valtForetag)
  if (väljFleraKnapp.hidden && urvalsläge) {
    urvalsläge = false
    urval.clear()
  }
  urvalRad.hidden = !urvalsläge
  väljFleraKnapp.classList.toggle('aktiv', urvalsläge)
  väljFleraKnapp.setAttribute('aria-pressed', String(urvalsläge))
  väljFleraKnapp.textContent = urvalsläge ? 'Avsluta markering' : 'Markera flera'
  if (!urvalsläge) return
  urvalAlla.disabled = !personer.some(post => post.typ === 'kontakt' && !post.borttagen)
  urvalAntal.textContent = urval.size === 0
    ? 'Ingen markerad'
    : `${urval.size} ${urval.size === 1 ? 'markerad' : 'markerade'}`
  for (const knapp of [urvalGrupp, urvalExport, urvalCsv, urvalTaBort]) knapp.disabled = urval.size === 0
}

function markerbara() {
  return personer.filter((post) => post.typ === 'kontakt' && !post.borttagen)
}

väljFleraKnapp.addEventListener('click', () => {
  urvalsläge = !urvalsläge
  urval.clear()
  ritaUrvalsrad()
  ritaLista()
})

urvalAlla.addEventListener('click', () => {
  const alla = markerbara()
  const allaValda = alla.length > 0 && alla.every((post) => urval.has(post.id))
  urval.clear()
  if (!allaValda) for (const post of alla) urval.add(post.id)
  ritaUrvalsrad()
  ritaLista()
})

urvalCsv.addEventListener('click', () => {
  const rader = [['Namn', 'E-post', 'Telefon', 'Telefon extra', 'Företag', 'Titel',
    'Grupp', 'Adress', 'Födelsedag', 'Anteckning', 'Avdelning']]
  for (const p of markerbara()) {
    if (urval.has(p.id)) rader.push([p.namn, p.epost, p.telefon, p.telefonExtra, p.foretag,
      p.titel, p.grupp, p.adress, p.fodelsedag, p.anteckning, p.avdelning])
  }
  const csv = rader.map(rad => rad.map(csvFält).join(',')).join('\r\n')
  const länk = document.createElement('a')
  länk.download = 'kontakter.csv'
  länk.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  länk.click()
  setTimeout(() => URL.revokeObjectURL(länk.href), 1000)
})

urvalExport.addEventListener('click', () => {
  // Samma vCard-väg som Exportera alla, men bara för de markerade.
  const fråga = new URLSearchParams()
  for (const id of urval) fråga.append('id', id)
  const länk = document.createElement('a')
  länk.href = `/api/personer/vcard?${fråga}`
  länk.download = 'kontakter.vcf'
  document.body.append(länk)
  länk.click()
  länk.remove()
  besked.visa(`${urval.size} ${urval.size === 1 ? 'kontakt' : 'kontakter'} exporterade`)
})

urvalGrupp.addEventListener('click', async () => {
  const namn = await frågaDialog({
    titel: 'Sätt grupp',
    etikett: `Grupp för ${urval.size} ${urval.size === 1 ? 'kontakt' : 'kontakter'}`,
    bekräftaText: 'Sätt grupp',
  })
  if (namn === null) return
  await ändraUrval(async (person) => {
    const { svar, data } = await api(`/api/kontakter/${person.id}`, jsonKropp({
      ...person, grupp: namn.trim(), version: person.version,
    }, 'PUT'))
    return { svar, data }
  }, namn.trim() ? `Gruppen sattes till ${namn.trim()}` : 'Gruppen rensades')
})

urvalTaBort.addEventListener('click', async () => {
  const ok = await bekräfta({
    titel: 'Ta bort kontakter',
    text: `Flytta ${urval.size} ${urval.size === 1 ? 'kontakt' : 'kontakter'} till papperskorgen?`,
    bekräftaText: 'Ta bort',
    fara: true,
  })
  if (!ok) return
  await ändraUrval(async (person) => {
    const { svar, data } = await api(`/api/kontakter/${person.id}?version=${person.version}`,
      { method: 'DELETE' })
    return { svar, data }
  }, 'Kontakterna flyttades till papperskorgen')
})

// Kör en ändring på varje markerad kontakt, en i taget: servern är
// versionsstyrd och tål inte att samma katalog skrivs parallellt. Det som
// misslyckas räknas och redovisas i stället för att tyst försvinna.
async function ändraUrval(gör, klartext) {
  const valda = personer.filter((post) => urval.has(post.id))
  let lyckade = 0
  const misslyckade = []
  for (const knapp of [urvalAlla, urvalGrupp, urvalExport, urvalCsv, urvalTaBort]) knapp.disabled = true
  for (const person of valda) {
    try {
      const { svar } = await gör(person)
      if (svar.ok) lyckade += 1
      else misslyckade.push(person.namn)
    } catch {
      misslyckade.push(person.namn)
    }
  }
  urval.clear()
  besked.visa(misslyckade.length === 0
    ? `${klartext} (${lyckade})`
    : `${lyckade} ändrades, ${misslyckade.length} misslyckades: ${misslyckade.slice(0, 3).join(', ')}`)
  await ladda()
}

async function läsFödelsedagar() {
  const { svar, data } = await api(`/api/personer/fodelsedagar?idag=${lokalDag()}&dagar=${FÖDELSEDAGSFÖNSTER}`)
  if (!svar.ok) return { svar, data }
  const sök = sokText.toLowerCase()
  const poster = (data.fodelsedagar ?? [])
    .map(({ person, ...födelsedag }) => ({ ...person, födelsedag }))
    .filter((person) => !sök || String(person.namn ?? '').toLowerCase().includes(sök))
  return { svar, data: { personer: poster, totalt: poster.length, harFler: false } }
}

async function ladda() {
  const nr = ++laddNr
  sidOffset = 0
  // Inga åtgärder får avse rader som försvunnit, även vid läsfel.
  personer = []
  urval.clear()
  ritaUrvalsrad()
  visaLaddning(lista, 'Läser katalogen…')
  try {
    const { svar, data } = aktivTyp === 'fodelsedagar'
      ? await läsFödelsedagar()
      : aktivTyp === 'foretag' && !valtForetag
        ? await läsForetag()
        : await api(listfråga(0))
    if (nr !== laddNr) return
    if (!svar.ok) {
      visaFel(lista, felmeddelande(svar, data), { försök: ladda })
      return
    }
    personer = data.personer ?? []
    harFlerPersoner = Boolean(data.harFler)
    totalt = data.totalt ?? personer.length
    ritaUrvalsrad()
    // Före första valet rörs inte adressen: en länk till en person längre
    // ned i katalogen öppnas av öppnaFrånAdress när listan är läst.
    if (valdId && !personer.some((post) => post.id === valdId)) valj(null, { historik: 'ersätt' })
    else ritaDetalj()
    ritaLista()
  } catch {
    if (nr !== laddNr) return
    visaFel(lista, 'Kunde inte läsa katalogen.', { försök: ladda })
  }
}

async function laddaFler() {
  if (laddarFler) return
  laddarFler = true
  const nr = laddNr
  const nästaOffset = sidOffset + SIDSTORLEK
  try {
    const { svar, data } = await api(listfråga(nästaOffset))
    if (nr !== laddNr) return
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    sidOffset = nästaOffset
    // En person som redan visas (t.ex. öppnad via länk) läggs inte till igen.
    const kända = new Set(personer.map((post) => post.id))
    personer = [...personer, ...(data.personer ?? []).filter((post) => !kända.has(post.id))]
    harFlerPersoner = Boolean(data.harFler)
    totalt = data.totalt ?? personer.length
    ritaLista()
  } catch {
    besked.visa('Kunde inte läsa fler personer.')
  } finally {
    laddarFler = false
  }
}

function rensaAdressfel() {
  if (!fält.epost.hasAttribute('aria-invalid')) return
  fält.epost.removeAttribute('aria-invalid')
  fält.epost.removeAttribute('aria-describedby')
  dialogFel.hidden = true
}

fält.epost.addEventListener('input', rensaAdressfel)

let chefNr = 0
let chefskandidater = []

function visaChefer(vald) {
  const företag = fält.foretag.value.trim().toLowerCase()
  const möjliga = chefskandidater.filter(p => företag && p.id !== fält.id.value && p.foretag?.toLowerCase() === företag)
  fält.chef.replaceChildren(new Option('Ingen chef', ''))
  for (const p of möjliga) fält.chef.add(new Option([p.namn, p.avdelning, p.epost].filter(Boolean).join(' · '), p.id))
  if (vald && !möjliga.some(p => p.id === vald)) fält.chef.add(new Option('Tidigare chef saknas på företaget', vald))
  fält.chef.value = vald
}

fält.foretag.addEventListener('input', () => visaChefer(fält.chef.value))

async function laddaChefer(vald) {
  const nr = ++chefNr
  chefskandidater = []
  fält.chef.disabled = true
  fält.chef.replaceChildren(new Option('Hämtar chefer…', vald))
  try {
    const alla = await läsOrganisation()
    if (nr !== chefNr) return
    chefskandidater = alla
    visaChefer(vald)
    fält.chef.disabled = false
  } catch {
    if (nr === chefNr) fält.chef.replaceChildren(new Option('Kunde inte läsa chefer', vald))
  }
}

function öppnaForm(typ, person = null) {
  rensaAdressfel()
  dialogFel.hidden = true
  dialogFel.textContent = ''
  redigerarAgent = typ === 'kontakt' && person
    ? { agent: Boolean(person.agent), projekt: person.projekt ?? '' }
    : null
  fält.id.value = person?.id ?? ''
  fält.version.value = person?.version ?? ''
  fält.typ.value = typ
  fält.namn.value = person?.namn ?? ''
  fält.epost.required = typ !== 'kontakt'
  document.querySelector('label[for="person-epost"]').textContent = fält.epost.required ? 'E-post' : 'E-post (valfritt)'
  fält.epost.value = person?.epost ?? ''
  fält.telefon.value = person?.telefon ?? ''
  fält.telefonExtra.value = person?.telefonExtra ?? ''
  fält.titel.value = person?.titel ?? ''
  fält.adress.value = person?.adress ?? ''
  fält.fodelsedag.value = person?.fodelsedag ?? ''
  fält.foretag.value = person?.foretag ?? ''
  if (typ === 'kontakt') laddaChefer(person?.chefId ?? '')
  fält.grupp.value = person?.grupp ?? ''
  fält.etiketter.value = person?.etiketter?.join('\n') ?? ''
  fält.avdelning.value = person?.avdelning ?? ''
  fält.anteckning.value = person?.anteckning ?? ''
  fält.farg.value = person?.farg ?? STANDARDFÄRG
  // En ny kontakt får en egen färg av servern om ingen väljs här.
  färgVald = Boolean(person)
  document.querySelector('label[for="person-farg"]').textContent = person ? 'Färg' : 'Färg (väljs automatiskt om du inte ändrar)'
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

async function visaSparad(person) {
  const nr = laddNr + 1
  await Promise.all([ladda(), laddaGrupper()])
  if (!person || nr !== laddNr) return
  // Kortet kan ligga utanför första sidan efter en redigering.
  if (!personer.some(post => post.id === person.id)) {
    personer = [person, ...personer]
    ritaLista()
  }
  valj(person.id, { historik: 'lägg' })
}

function stängForm() {
  if (dialog.open) dialog.close()
}

form.addEventListener('submit', async (händelse) => {
  händelse.preventDefault()
  if (form.inert || taBortKnapp.disabled) return
  dialogFel.hidden = true
  rensaAdressfel()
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
    ...(färgVald ? { farg: fält.farg.value } : {}),
    ...(typ === 'kontakt'
      ? {
        foretag: fält.foretag.value.trim(),
        avdelning: fält.avdelning.value.trim(),
        chefId: fält.chef.value,
        grupp: fält.grupp.value.trim(),
        etiketter: fält.etiketter.value.split('\n'),
        anteckning: fält.anteckning.value.trim(),
        ...(redigerarAgent ?? {}),
      }
      : { avdelning: fält.avdelning.value.trim() }),
  }
  if (id) payload.version = Number(fält.version.value)
  const knapp = form.querySelector('#person-spara')
  form.inert = true
  knapp.disabled = true
  try {
    const stig = id
      ? (typ === 'kontakt' ? `/api/kontakter/${id}` : `/api/anvandare/${id}`)
      : '/api/kontakter'
    const { svar, data } = await api(stig, jsonKropp(payload, id ? 'PUT' : 'POST'))
    if (svar.status === 409 && data?.aktuell?.version) {
      // Någon annan hann före. Behåll det som står i formuläret och låt
      // användaren avgöra: spara igen eller avbryt.
      fält.version.value = data.aktuell.version
      dialogFel.textContent = 'Uppgifterna har ändrats på annat håll sedan du öppnade dem, till exempel i en annan flik. Spara igen för att låta dina ändringar gälla, eller avbryt för att se de nya.'
      dialogFel.hidden = false
      return
    }
    if (!svar.ok) {
      dialogFel.textContent = felmeddelande(svar, data)
      if (/e-postadress/i.test(dialogFel.textContent)) {
        fält.epost.setAttribute('aria-invalid', 'true')
        fält.epost.setAttribute('aria-describedby', dialogFel.id)
      }
      dialogFel.hidden = false
      return
    }
    const person = data.kontakt ?? data.anvandare
    stängForm()
    besked.visa(id ? 'Sparat' : 'Kontakten skapades')
    await visaSparad(person)
  } catch {
    dialogFel.textContent = 'Kunde inte spara. Försök igen.'
    dialogFel.hidden = false
  } finally {
    form.inert = false
    knapp.disabled = false
    if (fält.epost.hasAttribute('aria-invalid')) fält.epost.focus()
  }
})

dialog.addEventListener('cancel', (event) => {
  if (form.inert) event.preventDefault()
})

taBortKnapp.addEventListener('click', async () => {
  const id = taBortKnapp.dataset.id
  if (!id || taBortKnapp.disabled) return
  taBortKnapp.disabled = true
  try {
    const ok = await bekräfta({ titel: 'Ta bort kontakt', text: `Flytta ${fält.namn.value.trim() || 'kontakten'} till papperskorgen?` })
    if (!ok) return
    form.inert = true
    const { svar, data } = await api(`/api/kontakter/${id}?version=${taBortKnapp.dataset.version}`, { method: 'DELETE' })
    // 404 betyder att kontakten redan är borta, till exempel från en annan flik.
    if (!svar.ok && svar.status !== 204 && svar.status !== 404) {
      dialogFel.textContent = felmeddelande(svar, data)
      dialogFel.hidden = false
      return
    }
    stängForm()
    valj(null, { historik: 'ersätt' })
    besked.visa('Kontakten togs bort')
    await Promise.all([ladda(), laddaGrupper()])
  } catch {
    dialogFel.textContent = 'Kunde inte ta bort. Försök igen.'
    dialogFel.hidden = false
  } finally {
    form.inert = false
    taBortKnapp.disabled = false
  }
})

for (const knapp of document.querySelectorAll('[data-dialog-stang]')) {
  knapp.addEventListener('click', stängForm)
}

nyKontakt.addEventListener('click', () => öppnaForm('kontakt'))
fält.farg.addEventListener('input', () => { färgVald = true })
dialog.addEventListener('click', (händelse) => {
  if (händelse.target === dialog && !form.inert) stängForm()
})

for (const knapp of navKnappar) {
  knapp.addEventListener('click', () => {
    aktivTyp = knapp.dataset.typ
    for (const annan of navKnappar) {
      annan.classList.toggle('aktiv', annan === knapp)
      annan.setAttribute('aria-pressed', String(annan === knapp))
    }
    gruppFilter.hidden = !['alla', 'kontakt'].includes(aktivTyp)
    nyKontakt.disabled = aktivTyp === 'papperskorg'
    valtForetag = ''
    ritaUrvalsrad()
    if (gruppFilter.hidden && aktivGrupp) {
      aktivGrupp = ''
      ritaGruppfilter()
    }
    valj(null, { historik: 'ersätt' })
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

// Uppdaterar raden på plats i stället för att läsa om listan, så att
// inlästa sidor och rullningsläget finns kvar.
async function växlaFavorit(id) {
  if (väntandeFavoriter.has(id)) return
  väntandeFavoriter.add(id)
  try {
    const { svar, data } = await api(`/api/kontakter/${id}/favorit`, { method: 'POST' })
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      if (svar.status === 404) await ladda()
      return
    }
    const rullning = lista.scrollTop
    personer = personer.map((post) => (post.id === id ? { ...post, ...data.kontakt } : post))
    if (aktivTyp !== 'fodelsedagar') {
      personer.sort((a, b) => Number(Boolean(b.favorit)) - Number(Boolean(a.favorit)) ||
        String(a.namn ?? '').localeCompare(String(b.namn ?? ''), 'sv'))
    }
    ritaLista()
    lista.scrollTop = rullning
    ritaDetalj()
  } catch {
    besked.visa('Kunde inte ändra favoriten. Försök igen.')
  } finally {
    väntandeFavoriter.delete(id)
  }
}

sok.addEventListener('input', () => {
  sokText = sok.value.trim()
  clearTimeout(sokTimer)
  sokTimer = setTimeout(ladda, 200)
})

async function granskaImport({ nya, hoppade }) {
  const ruta = document.querySelector('#import-dialog')
  document.querySelector('#import-antal').textContent = `${nya.length} ${nya.length === 1 ? 'ny' : 'nya'}, ${hoppade.length} hoppas över.`
  const lista = document.querySelector('#import-lista')
  lista.textContent = [
    ...hoppade.map((post) => `Hoppar över ${post.namn} – ${post.orsak}`),
    ...nya.map((post) => `${post.namn} · ${post.epost || post.telefon || 'Utan e-post'}`),
  ].join('\n')
  document.querySelector('#import-bekrafta').disabled = nya.length === 0
  ruta.returnValue = ''
  ruta.showModal()
  lista.scrollTop = 0
  await new Promise((klar) => ruta.addEventListener('close', klar, { once: true }))
  lista.textContent = ''
  return ruta.returnValue === 'ok'
}

importeraKnapp.addEventListener('click', () => importFil.click())
importFil.addEventListener('change', async () => {
  const fil = importFil.files?.[0]
  importFil.value = ''
  if (!fil) return
  if (fil.size > 2 * 1024 * 1024) {
    besked.visa('Filen är för stor. Välj högst 2 MiB.')
    return
  }
  importeraKnapp.disabled = true
  try {
    const text = await fil.text()
    const skicka = (steg) => api(
      `/api/personer/${steg}?namn=${encodeURIComponent(fil.name)}`,
      { method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: text },
    )
    const kontroll = await skicka('forhandsgranska')
    if (!kontroll.svar.ok) {
      besked.visa(felmeddelande(kontroll.svar, kontroll.data))
      return
    }
    if (!await granskaImport(kontroll.data)) return
    // Kontrollera dubbletter igen vid import om katalogen hunnit ändras.
    const { svar, data } = await skicka('importera')
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    const { skapade, hoppade } = data
    besked.visa(
      hoppade.length
        ? `${skapade} kontakt${skapade === 1 ? '' : 'er'} importerad${skapade === 1 ? '' : 'e'}, ${hoppade.length} hoppades över (redan i katalogen eller saknade namn eller hade ogiltig e-postadress).`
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
  await öppnaFrånAdress()
}

start()
initieraAI({ app: 'kontakter' })

async function ändraPapperskorg(person, val, knapp) {
  if (knapp.disabled) return
  knapp.disabled = true
  const radera = val === 'radera'
  try {
    if (radera && !await bekräfta({
      titel: 'Radera permanent', text: `Radera ${person.namn} för alla? Detta går inte att ångra.`, bekräftaText: 'Radera',
    })) return
    const { svar, data } = await api(`/api/kontakter/${person.id}/${val}`, jsonKropp({ version: person.version }, 'POST'))
    if (!svar.ok) return besked.visa(felmeddelande(svar, data))
    besked.visa(radera ? 'Kontakten raderades' : 'Kontakten återställdes')
    await Promise.all([ladda(), laddaGrupper()])
  } catch {
    besked.visa('Kunde inte uppdatera papperskorgen.')
  } finally {
    knapp.disabled = false
  }
}

function sammaPerson(a, b) {
  if (a.namn.toLowerCase() === b.namn.toLowerCase()) return true
  const nummer = (p) => [p.telefon, p.telefonExtra].map(t => String(t ?? '').replace(/\D/g, ''))
  const andra = nummer(b)
  return nummer(a).some(t => t.length >= 5 && andra.includes(t))
}

async function jämför(person) {
  const ruta = document.querySelector('#sammanfoga')
  const val = document.querySelector('#andra-kortet')
  const resultat = document.querySelector('#resultat')
  const klar = document.querySelector('#sla-ihop')
  document.querySelector('#behallet-kort').textContent = `Behåll ${person.namn} · ${person.epost || person.telefon || 'Utan e-post'}. Avvikande uppgifter sparas i anteckningen.`
  klar.disabled = true
  val.replaceChildren(new Option('Välj en kontakt', ''))
  resultat.textContent = 'Hämtar kontakter…'
  ruta.showModal()
  const avbrott = new AbortController()
  ruta.addEventListener('close', () => avbrott.abort(), { once: true })
  try {
    const { svar, data } = await api('/api/kontakter', { signal: avbrott.signal })
    if (!svar.ok) {
      resultat.textContent = felmeddelande(svar, data)
      return
    }
    const andra = data.kontakter.filter(p => p.id !== person.id && !p.agent)
    const förslag = new Set(andra.filter(p => sammaPerson(person, p)))
    andra.sort((a, b) => Number(förslag.has(b)) - Number(förslag.has(a)))
    for (const p of andra) {
      val.add(new Option(`${förslag.has(p) ? 'Förslag · ' : ''}${p.namn} · ${p.epost || p.telefon || 'Utan e-post'}`, p.id))
    }
    resultat.textContent = andra.length ? '' : 'Det finns ingen annan kontakt att slå ihop med.'
    async function sammanfoga(bekräfta) {
      const b = andra.find(p => p.id === val.value)
      klar.disabled = true
      resultat.replaceChildren()
      if (!b) return
      const form = ruta.querySelector('form')
      form.inert = bekräfta
      try {
        const { svar, data } = await api(`/api/kontakter/${person.id}/sammanfoga`,
          jsonKropp({ andraId: b.id, andraVersion: b.version, version: person.version, bekräfta }, 'POST'))
        if (!bekräfta && (avbrott.signal.aborted || b.id !== val.value)) return
        if (!svar.ok) {
          resultat.textContent = felmeddelande(svar, data)
        } else if (bekräfta) {
          ruta.close()
          besked.visa('Kontakterna slogs ihop')
          await visaSparad(data.kontakt)
        } else {
          resultat.append(el('h3', '', 'Efter sammanslagning'), el('strong', '', data.kontakt.namn),
            el('p', '', [data.kontakt.titel, data.kontakt.foretag].filter(Boolean).join(' · ')),
            kontaktuppgifter(data.kontakt))
          klar.disabled = false
        }
      } catch {
        resultat.textContent = 'Kunde inte sammanfoga kontakterna.'
      } finally {
        if (bekräfta) form.inert = false
      }
    }
    val.onchange = () => sammanfoga(false)
    klar.onclick = () => sammanfoga(true)
    ruta.oncancel = (e) => { if (ruta.querySelector('form').inert) e.preventDefault() }
    ruta.addEventListener('close', () => {
      val.onchange = klar.onclick = ruta.oncancel = null
      val.replaceChildren()
      resultat.replaceChildren()
    }, { once: true })
    if (förslag.size) {
      val.selectedIndex = 1
      await sammanfoga(false)
    }
  } catch {
    if (!avbrott.signal.aborted) resultat.textContent = 'Kunde inte läsa kontakterna.'
  }
}

function skrivUt(poster) {
  if (!poster.length) return besked.visa('Inga personer att skriva ut.')
  const utskrift = document.querySelector('#utskrift')
  utskrift.replaceChildren()
  for (const post of poster) {
    const kort = el('article')
    kort.append(el('h2', '', post.namn))
    // I Födelsedagar bär raden ett eget födelsedagsobjekt. Posten själv har
    // inte fälten, så den får inte skickas vidare som om den vore det.
    const fält = [post.titel, post.foretag, post.avdelning, post.epost, post.telefon,
      post.telefonExtra, post.adress, post.födelsedag && födelsedagsrad(post.födelsedag)]
    kort.append(el('p', '', fält.filter(Boolean).join(' · ')))
    utskrift.append(kort)
  }
  window.print()
}

window.addEventListener('afterprint', () => document.querySelector('#utskrift').replaceChildren())
document.querySelector('#skriv-lista').addEventListener('click', async (event) => {
  const knapp = event.currentTarget
  knapp.disabled = true
  const fråga = listfråga(0)
  const poster = new Map()
  try {
    // Servern tillåter 200 per sida; större sidor gör utskrift av en lång
    // katalog fyra gånger snabbare än med listans vanliga sidstorlek.
    const SIDA = 200
    let offset = 0
    let varv = 0
    while (varv < 200) {
      varv += 1
      const { svar, data } = aktivTyp === 'fodelsedagar' ? await läsFödelsedagar() : await api(listfråga(offset, SIDA))
      if (fråga !== listfråga(0)) return
      if (!svar.ok) return besked.visa(felmeddelande(svar, data))
      for (const person of data.personer) poster.set(person.id, person)
      if (!data.harFler || !data.personer.length) break
      offset += data.personer.length
    }
    skrivUt([...poster.values()])
  } catch {
    besked.visa('Kunde inte skriva ut kontaktlistan.')
  } finally {
    knapp.disabled = false
  }
})
