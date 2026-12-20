import { idagIso } from './lage.js'
import { bekräfta } from '../kontor/bekraftelse.js'

// En person räknas en gång per uppgift. Avslutade arbeten och milstolpar
// behöver ingen återstående arbetstid. Båda änddagarna ingår.
export function beläggning(uppgifter) {
  const personer = new Map()
  for (const u of uppgifter) {
    if (u.typ === 'milstolpe' || u.status === 'klar') continue
    const sedda = new Set()
    for (const p of u.tilldelad ?? []) {
      const nyckel = p.epost?.toLowerCase() || p.id
      if (sedda.has(nyckel)) continue
      sedda.add(nyckel)
      if (!personer.has(nyckel)) personer.set(nyckel, { person: p, arbeten: [] })
      personer.get(nyckel).arbeten.push(u)
    }
  }
  for (const rad of personer.values()) {
    rad.arbeten.sort((a, b) => a.start.localeCompare(b.start))
    const händelser = rad.arbeten.flatMap(u => [[u.start, 1], [u.slut, -1]])
    händelser.sort(([a, x], [b, y]) => a.localeCompare(b) || y - x)
    rad.topp = 0
    let aktiva = 0
    for (const [dag, ändring] of händelser) {
      aktiva += ändring
      if (aktiva > rad.topp) {
        rad.topp = aktiva
        rad.dag = dag
      }
    }
  }
  return [...personer.values()].sort((a, b) => b.topp - a.topp || a.person.namn.localeCompare(b.person.namn, 'sv'))
}

function avvikelse(u, plan) {
  const klar = u.status === 'klar'
  const slut = klar ? u.klardatum : u.slut
  const resultat = klar ? 'Klar ' + (slut || 'utan slutdatum') : 'Planerat slut ' + slut
  if (!plan) return 'Tillkommen · ' + resultat
  const dagar = (Date.parse(slut) - Date.parse(plan.slut)) / 86400000
  const delta = dagar === 0 ? 'enligt plan' : (dagar > 0 ? '+' : '−') + Math.abs(dagar) + (Math.abs(dagar) === 1 ? ' dag' : ' dagar')
  return 'Baslinje ' + plan.slut + ' · ' + resultat + (slut ? ' · ' + delta : '')
}

export function kopplaUppföljning({ hämta, ändra, öppna }) {
  const dialog = document.querySelector('#uppfoljning')
  const spara = dialog.querySelector('#spara-baslinje')
  function rad(rot, text, u) {
    const nod = document.createElement(u ? 'button' : 'p')
    if (u) {
      nod.type = 'button'
      nod.addEventListener('click', () => {
        dialog.close()
        öppna(u.id)
      })
    }
    nod.textContent = text
    rot.append(nod)
  }

  function rita() {
    if (!dialog.open) return
    const { uppgifter, baslinje } = hämta()
    const resurser = dialog.querySelector('#resurser')
    const mål = dialog.querySelector('#milstolpar')
    const jämför = dialog.querySelector('#avvikelser')
    resurser.replaceChildren()
    mål.replaceChildren()
    jämför.replaceChildren()
    for (const { person, arbeten, dag, topp } of beläggning(uppgifter)) {
      const grupp = document.createElement('details')
      const rubrik = document.createElement('summary')
      rubrik.textContent = person.namn + ' · ' + (topp > 1 ? topp + ' samtidigt ' + dag : arbeten.length + ' utan överlapp')
      grupp.append(rubrik)
      for (const u of arbeten) rad(grupp, u.titel + ' · ' + u.start + ' – ' + u.slut, u)
      resurser.append(grupp)
    }
    const fria = uppgifter.filter(u => u.typ !== 'milstolpe' && u.status !== 'klar' && !u.tilldelad?.length)
    if (fria.length) rad(resurser, 'Utan ansvarig · ' + fria.length)
    if (!resurser.childElementCount) rad(resurser, 'Inga öppna arbeten.')
    for (const u of uppgifter.filter(u => u.typ === 'milstolpe').sort((a, b) => a.start.localeCompare(b.start))) {
      const status = u.status === 'klar' ? 'Nådd' : u.start < idagIso() ? 'Försenad' : 'Väntar'
      rad(mål, u.start + ' · ' + u.titel + ' · ' + status, u)
    }
    if (!mål.childElementCount) rad(mål, 'Välj Milstolpe när du skapar en uppgift.')
    spara.disabled = !uppgifter.length
    spara.textContent = baslinje ? 'Ersätt baslinje' : 'Spara baslinje'
    if (!baslinje) {
      rad(jämför, 'Spara dagens plan för att jämföra slutdatum när uppgifter flyttas eller blir klara.')
      return
    }
    rad(jämför, 'Sparad ' + baslinje.datum)
    const plan = new Map(baslinje.rader.map(r => [r.id, r]))
    for (const u of uppgifter) {
      rad(jämför, u.titel + ' · ' + avvikelse(u, plan.get(u.id)), u)
      plan.delete(u.id)
    }
    for (const u of plan.values()) rad(jämför, u.titel + ' · Borttagen · Baslinje ' + u.slut)
  }

  spara.addEventListener('click', async () => {
    const data = hämta()
    if (data.baslinje && !await bekräfta({
      titel: 'Ersätt baslinje', text: 'Den tidigare planen ersätts för alla i projektet.', bekräftaText: 'Ersätt',
    })) return
    if (data !== hämta()) return
    data.baslinje = { datum: idagIso(), rader: data.uppgifter.map(({ id, titel, start, slut }) => ({ id, titel, start, slut })) }
    ändra()
  })
  document.querySelector('#visa-uppfoljning').addEventListener('click', () => {
    dialog.showModal()
    rita()
  })
  return rita
}
