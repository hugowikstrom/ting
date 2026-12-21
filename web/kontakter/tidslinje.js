// Tidslinjen på ett personkort: allt som hänt mellan er, i en bläddringsbar
// lista med filter per slag. Servern avgör vad som får synas — se
// behörighetsreglerna överst i server/personvy.mjs. Klienten visar bara.

import { api } from '../kontor/api.js'

const SIDSTORLEK = 20

const SLAGNAMN = {
  brev: 'Brev',
  mote: 'Möten',
  dokument: 'Dokument',
  fil: 'Filer',
  chatt: 'Chatt',
  uppgift: 'Uppgifter',
}

// Ordet som står först på raden. Riktningen skrivs ut, så att den syns utan
// färg och utan ikon.
const ORD = {
  'brev-ut': 'Skickat',
  'brev-in': 'Mottaget',
  mote: 'Möte',
  dokument: 'Dokument',
  ark: 'Kalkylark',
  presentation: 'Presentation',
  ritning: 'Ritning',
  fil: 'Fil',
  chatt: 'Chatt',
  uppgift: 'Uppgift',
  projekt: 'Projektkort',
}

const DATUM = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'long' })

function el(tagg, klass = '', text = '') {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text) nod.textContent = text
  return nod
}

function datumtext(värde) {
  const tid = new Date(värde)
  return Number.isNaN(tid.getTime()) ? '' : DATUM.format(tid)
}

function rad(post) {
  const li = el('li', `tidslinje-post tidslinje-${post.typ}`)
  li.dataset.slag = post.slag
  li.append(el('span', 'tidslinje-slag', ORD[post.typ] ?? 'Post'))
  const länk = el('a', 'tidslinje-titel', post.titel || 'Namnlös')
  länk.href = post.väg
  li.append(länk)
  if (post.bada) li.append(el('span', 'tidslinje-bada', 'Ni båda'))
  if (post.utdrag) li.append(el('span', 'tidslinje-utdrag', post.utdrag))
  li.append(el('span', 'tidslinje-tid', datumtext(post.datum)))
  return li
}

/**
 * Ritar tidslinjen i `sektion`. `första` är svaret som personkortet redan
 * hämtat, så att inget anrop görs två gånger.
 *
 * @param {HTMLElement} sektion
 * @param {string} personId
 * @param {object} första — svaret från /api/personer/<id>/aktivitet
 * @param {() => boolean} aktuell — falskt när användaren bytt person
 */
export function monteraTidslinje(sektion, personId, första, aktuell = () => true) {
  if (!första?.tidslinje?.length) return
  let valtSlag = ''
  let hämtar = false

  sektion.append(el('span', 'detalj-etikett', 'Tidslinje'))

  const filterrad = el('div', 'tidslinje-filter')
  filterrad.setAttribute('role', 'group')
  filterrad.setAttribute('aria-label', 'Filtrera tidslinjen')
  sektion.append(filterrad)

  const lista = el('ol', 'detalj-tidslinje')
  sektion.append(lista)

  const besked = el('p', 'tidslinje-besked')
  besked.setAttribute('role', 'status')
  sektion.append(besked)

  const merKnapp = el('button', 'knapp-liten tidslinje-mer', 'Visa fler')
  merKnapp.type = 'button'
  sektion.append(merKnapp)

  function ritaFilter(antal, totalt) {
    filterrad.replaceChildren()
    const val = [['', 'Allt', totalt]]
    for (const slag of första.slag ?? []) {
      if (antal?.[slag]) val.push([slag, SLAGNAMN[slag] ?? slag, antal[slag]])
    }
    // Ett enda slag behöver inget filter.
    if (val.length <= 2) return
    for (const [slag, namn, räknare] of val) {
      const knapp = el('button', 'tidslinje-filterknapp', `${namn} ${räknare}`)
      knapp.type = 'button'
      knapp.dataset.slag = slag
      knapp.setAttribute('aria-pressed', String(slag === valtSlag))
      knapp.addEventListener('click', () => {
        if (slag === valtSlag) return
        valtSlag = slag
        läs(0, true)
      })
      filterrad.append(knapp)
    }
  }

  async function läs(offset, nollställ) {
    if (hämtar) return
    hämtar = true
    merKnapp.disabled = true
    besked.textContent = offset ? 'Hämtar fler…' : 'Hämtar…'
    let data
    try {
      const fråga = new URLSearchParams({ offset: String(offset), limit: String(SIDSTORLEK) })
      if (valtSlag) fråga.set('slag', valtSlag)
      const svar = await api(`/api/personer/${encodeURIComponent(personId)}/aktivitet?${fråga}`)
      if (!svar.svar.ok) throw new Error()
      data = svar.data
    } catch {
      hämtar = false
      merKnapp.disabled = false
      besked.textContent = 'Kunde inte hämta fler poster.'
      return
    }
    hämtar = false
    if (!aktuell() || !lista.isConnected) return
    if (nollställ) lista.replaceChildren()
    for (const post of data.tidslinje) lista.append(rad(post))
    ritaFilter(data.antal, Object.values(data.antal ?? {}).reduce((a, b) => a + b, 0))
    merKnapp.hidden = !data.harFler
    merKnapp.disabled = false
    merKnapp.dataset.offset = String(offset + data.tidslinje.length)
    const visade = lista.children.length
    besked.textContent = data.totalt
      ? `Visar ${visade} av ${data.totalt}${valtSlag ? ` ${(SLAGNAMN[valtSlag] ?? valtSlag).toLowerCase()}` : ''}.`
      : 'Inget att visa.'
  }

  merKnapp.addEventListener('click', () => läs(Number(merKnapp.dataset.offset) || 0, false))

  // Första sidan finns redan i svaret personkortet hämtade.
  for (const post of första.tidslinje) lista.append(rad(post))
  ritaFilter(första.antal, Object.values(första.antal ?? {}).reduce((a, b) => a + b, 0))
  merKnapp.hidden = !första.harFler
  merKnapp.dataset.offset = String(första.tidslinje.length)
  besked.textContent = `Visar ${första.tidslinje.length} av ${första.totalt}.`
}
