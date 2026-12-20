// Versionshistorik: servern sparar läget som skrivs över, högst en gång per
// tio minuter. Här listas versionerna, en vald version förhandsvisas som den
// såg ut, och den kan göras till dokumentets nya läge.

import { api, jsonKropp } from '../kontor/api.js'
import { bekräfta, fråga } from '../kontor/bekraftelse.js'
import { ytklass } from './redigerare.js'

const TID = new Intl.DateTimeFormat('sv-SE', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
})
const TID_MED_ÅR = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
})

function tidstext(iso) {
  const tid = new Date(iso)
  if (Number.isNaN(tid.getTime())) return 'Okänd tid'
  return (tid.getFullYear() === new Date().getFullYear() ? TID : TID_MED_ÅR).format(tid)
}

function el(tagg, klass, text) {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text !== undefined) nod.textContent = text
  return nod
}

// Förhandsvisningen är skrivskyddad och byggs med textContent: versionens
// innehåll blir aldrig HTML.
function ritaRuns(mål, runs) {
  for (const run of runs ?? []) {
    let nod = el('span', '', run.text)
    if (run.fet) nod.style.fontWeight = 'bold'
    if (run.kursiv) nod.style.fontStyle = 'italic'
    const streck = [run.understruken && 'underline', run.genomstruken && 'line-through'].filter(Boolean)
    if (streck.length) nod.style.textDecoration = streck.join(' ')
    if (run.upphojd) nod.style.verticalAlign = 'super'
    if (run.nedsankt) nod.style.verticalAlign = 'sub'
    if (run.upphojd || run.nedsankt) nod.style.fontSize = '0.75em'
    if (run.farg) {
      nod.style.color = run.farg
      nod.dataset.farg = '1'
    }
    if (run.markering) {
      nod.style.backgroundColor = run.markering
      nod.dataset.markering = '1'
      nod.classList.add(ytklass(run.markering))
    }
    if (run.lank?.href) {
      const länk = el('span', 'versioner-lank')
      länk.title = run.lank.href
      länk.append(nod)
      nod = länk
    }
    mål.append(nod)
  }
}

function ritaBlock(mål, block) {
  if (!block) return
  if (block.typ === 'rubrik') {
    const rubrik = el('p', `versioner-rubrik versioner-rubrik-${block.niva ?? 1}`)
    rubrik.setAttribute('role', 'heading')
    rubrik.setAttribute('aria-level', String(block.niva ?? 1))
    ritaRuns(rubrik, block.runs)
    mål.append(rubrik)
  } else if (block.typ === 'stycke') {
    const stycke = el('p')
    if (block.justering === 'center') stycke.style.textAlign = 'center'
    else if (block.justering === 'hoger') stycke.style.textAlign = 'right'
    ritaRuns(stycke, block.runs)
    if (!stycke.childNodes.length) stycke.append(el('br'))
    mål.append(stycke)
  } else if (block.typ === 'lista') {
    const lista = el(block.ordnad ? 'ol' : 'ul', block.checklista ? 'versioner-checklista' : '')
    for (const punkt of block.punkter ?? []) {
      const rad = el('li')
      if (punkt.niva) rad.style.marginLeft = `${punkt.niva * 1.2}em`
      if (block.checklista) rad.append(el('span', 'versioner-kryss', punkt.klar ? '☑ ' : '☐ '))
      ritaRuns(rad, punkt.runs)
      lista.append(rad)
    }
    mål.append(lista)
  } else if (block.typ === 'tabell') {
    const tabell = el('table', 'versioner-tabell')
    for (const rad of block.rader ?? []) {
      const tr = el('tr')
      for (const cell of rad) {
        const td = el('td')
        if (cell.bakgrund) {
          td.style.backgroundColor = cell.bakgrund
          td.classList.add(ytklass(cell.bakgrund))
        }
        for (const del of cell.block ?? []) ritaBlock(td, del)
        tr.append(td)
      }
      tabell.append(tr)
    }
    mål.append(tabell)
  } else if (block.typ === 'bild') {
    mål.append(el('p', 'versioner-plats', block.text ? `Bild: ${block.text}` : 'Bild'))
  } else if (block.typ === 'sidbrytning') {
    mål.append(el('p', 'versioner-plats', 'Sidbrytning'))
  } else if (block.typ === 'innehallsforteckning') {
    mål.append(el('p', 'versioner-plats', 'Innehållsförteckning'))
  }
}

export function initieraVersioner({
  dialog,
  lista,
  visning,
  besked,
  sparaKnapp,
  återställKnapp,
  dokumentId,
  klientId,
  sparaFörst,
  påÅterställd,
}) {
  let versioner = []
  let vald = null
  let hämtning = 0

  function sättBesked(text) {
    besked.textContent = text
  }

  function ritaLista() {
    lista.replaceChildren()
    for (const version of versioner) {
      const rad = el('li')
      const knapp = el('button', 'versioner-rad')
      knapp.type = 'button'
      knapp.dataset.version = version.id
      knapp.setAttribute('aria-pressed', String(version.id === vald))
      knapp.append(el('span', 'versioner-tid', version.namn || tidstext(version.tid)))
      const detaljer = [
        version.namn ? tidstext(version.tid) : null,
        version.av,
        version.ord === 1 ? '1 ord' : `${version.ord} ord`,
      ].filter(Boolean)
      knapp.append(el('span', 'versioner-detalj', detaljer.join(' · ')))
      knapp.addEventListener('click', () => välj(version.id))
      rad.append(knapp)
      lista.append(rad)
    }
  }

  async function välj(id) {
    vald = id
    återställKnapp.disabled = true
    ritaLista()
    const min = ++hämtning
    const { svar, data } = await api(
      `/api/dokument/${dokumentId()}/versioner/${encodeURIComponent(id)}`)
    if (min !== hämtning) return
    if (!svar.ok) {
      visning.replaceChildren(el('p', 'versioner-plats', data?.fel ?? 'Kunde inte läsa versionen.'))
      return
    }
    visning.replaceChildren()
    if (data.titel) visning.append(el('p', 'versioner-titel', data.titel))
    for (const block of data.sidhuvud ?? []) ritaBlock(visning, block)
    for (const block of data.block ?? []) ritaBlock(visning, block)
    for (const block of data.sidfot ?? []) ritaBlock(visning, block)
    visning.scrollTop = 0
    återställKnapp.disabled = false
  }

  async function ladda() {
    const { svar, data } = await api(`/api/dokument/${dokumentId()}/versioner`)
    if (!svar.ok) {
      versioner = []
      ritaLista()
      sättBesked(data?.fel ?? 'Kunde inte läsa versionerna.')
      return
    }
    versioner = data.versioner ?? []
    if (!versioner.some((version) => version.id === vald)) {
      vald = null
      återställKnapp.disabled = true
      visning.replaceChildren(el('p', 'versioner-plats', versioner.length
        ? 'Välj en version för att se hur dokumentet såg ut.'
        : 'Här visas den version du väljer.'))
    }
    ritaLista()
    sättBesked(versioner.length
      ? 'Äldre lägen sparas automatiskt medan du skriver, högst ett var tionde minut.'
      : 'Inga äldre versioner än. De sparas automatiskt medan du skriver.')
  }

  sparaKnapp.addEventListener('click', async () => {
    const namn = await fråga({
      titel: 'Spara version',
      etikett: 'Namn på versionen',
      platshållare: 'T.ex. Skickad till styrelsen',
      bekräftaText: 'Spara',
    })
    if (namn === null || namn === undefined) return
    if (!(await sparaFörst())) {
      sättBesked('Dokumentet kunde inte sparas. Versionen sparades inte.')
      return
    }
    const { svar, data } = await api(
      `/api/dokument/${dokumentId()}/versioner`, jsonKropp({ namn: String(namn) }, 'POST'))
    if (!svar.ok) {
      sättBesked(data?.fel ?? 'Kunde inte spara versionen.')
      return
    }
    await ladda()
    sättBesked('Versionen är sparad.')
  })

  återställKnapp.addEventListener('click', async () => {
    const version = versioner.find((post) => post.id === vald)
    if (!version) return
    const ok = await bekräfta({
      titel: 'Återställ version',
      text: `Dokumentet får innehållet från ${version.namn ? `"${version.namn}"` : tidstext(version.tid)}. Dagens läge sparas som en egen version, så att du kan gå tillbaka.`,
      bekräftaText: 'Återställ',
    })
    if (!ok) return
    if (!(await sparaFörst())) {
      sättBesked('Dokumentet kunde inte sparas. Inget återställdes.')
      return
    }
    const { svar, data } = await api(
      `/api/dokument/${dokumentId()}/versioner/${encodeURIComponent(version.id)}/aterstall?klient=${encodeURIComponent(klientId)}`,
      jsonKropp({}, 'POST'),
    )
    if (!svar.ok) {
      sättBesked(data?.fel ?? 'Kunde inte återställa versionen.')
      return
    }
    dialog.close()
    påÅterställd(data)
  })

  return {
    async öppna() {
      vald = null
      versioner = []
      lista.replaceChildren()
      visning.replaceChildren()
      återställKnapp.disabled = true
      sättBesked('Läser versioner…')
      if (!dialog.open) dialog.showModal()
      await ladda()
    },
  }
}
