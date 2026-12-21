import { api } from '../kontor/api.js'
import { beräknaMarginal } from './kritisklinje.js'
import { idagIso, lägestext, projektläge, ärFörsenad } from './lage.js'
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

// Sorterade intervall. Det längsta pågående arbetet och nästa start
// räcker för att avgöra om en rad överlappar minst en annan.
export function krockar(arbeten) {
  let slut = ''
  return arbeten.filter((u, i) => {
    const krock = u.start <= slut || arbeten[i + 1]?.start <= u.slut
    if (u.slut > slut) slut = u.slut
    return krock
  })
}

function rapport(data, konflikter, vecka) {
  const { titel, baslinje, uppgifter } = data
  const rader = ['Lägesrapport · ' + titel, idagIso(), lägestext(projektläge(uppgifter)) || 'Inga uppgifter']
  const marginal = beräknaMarginal(uppgifter)
  const plan = new Map(baslinje?.rader.map(u => [u.id, u]))
  rader.push('', 'Resurskonflikter i projektet', ...(konflikter.length ? konflikter : ['Inga överlapp']))
  rader.push('', 'Senaste sju dagarna', ...vecka, '', 'Plan och utfall')
  if (!baslinje) rader.push('Ingen baslinje sparad')
  for (const u of uppgifter) {
    const dagar = marginal.get(u.id)
    const delar = [u.titel]
    if (ärFörsenad(u)) delar.push('Försenad')
    if (u.typ === 'milstolpe') delar.push('Milstolpe')
    if (u.status !== 'klar' && dagar != null) delar.push(dagar === 0 ? 'Kritisk linje' : 'Marginal ' + dagar + ' d')
    delar.push(baslinje ? avvikelse(u, plan.get(u.id)) : u.status === 'klar' ? 'Klar ' + (u.klardatum ?? '') : 'Planerat slut ' + u.slut)
    rader.push(delar.join(' · '))
    plan.delete(u.id)
  }
  for (const u of plan.values()) rader.push(u.titel + ' · Borttagen · Baslinje ' + u.slut)
  return rader.join('\n')
}

export function kopplaUppföljning({ hämta, ändra, öppna, historik, sparat }) {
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

  const text = dialog.querySelector('#rapport-text')
  const fel = dialog.querySelector('#rapport-fel')
  const brev = dialog.querySelector('#brev-rapport')
  dialog.querySelector('#skriv-rapport').addEventListener('click', () => {
    window.print()
  })
  brev.addEventListener('click', async () => {
    brev.disabled = true
    try {
      if (!await sparat()) {
        fel.textContent = 'Spara projektet innan du öppnar Mail.'
        return
      }
      if (!dialog.open) return
      const brevtext = text.textContent
      const prov = document.createElement('div')
      prov.textContent = brevtext
      if (prov.innerHTML.replaceAll('\n', '<br>').length > 100000) {
        fel.textContent = 'Rapporten är för lång för ett brev. Skriv ut den som PDF i stället.'
        return
      }
      sessionStorage.setItem('ting-rapport', brevtext)
      location.assign('/mail?rapport=1')
    } catch {
      fel.textContent = 'Kunde inte öppna rapporten i Mail.'
    } finally {
      brev.disabled = false
    }
  })

  // Hämtas på begäran. Andra projekts uppgifter följer inte med i brevet.
  const jämförProjekt = dialog.querySelector('#jamfor-projekt')
  const andra = dialog.querySelector('#andra-bokningar')
  let jämförelse = 0
  jämförProjekt.addEventListener('click', async () => {
    const nr = ++jämförelse
    jämförProjekt.disabled = true
    andra.textContent = 'Jämför bokningar…'
    try {
      const { svar, data } = await api('/api/projekt?bokningar=1')
      if (nr !== jämförelse) return
      if (!svar.ok) throw new Error()
      const eget = hämta()
      const egna = new Map(beläggning(eget.uppgifter).map(rad =>
        [rad.person.epost?.toLowerCase() || rad.person.id, rad]))
      andra.replaceChildren()
      for (const projekt of data.projekt) {
        if (projekt.id === eget.id) continue
        for (const bokning of projekt.bokningar) {
          for (const nyckel of new Set(bokning.personer)) {
            const resurs = egna.get(nyckel)
            if (!resurs) continue
            const träff = resurs.arbeten.find(u => u.start <= bokning.slut && bokning.start <= u.slut &&
              !(u.uppgiftId && u.uppgiftId === bokning.uppgiftId))
            if (!träff) continue
            const länk = document.createElement('a')
            länk.href = '/projekt?id=' + encodeURIComponent(projekt.id)
            länk.textContent = [resurs.person.namn, projekt.titel, bokning.titel,
              bokning.start + ' – ' + bokning.slut].join(' · ')
            const rad = document.createElement('p')
            rad.append(länk)
            andra.append(rad)
          }
        }
      }
      if (!andra.childElementCount) andra.textContent = 'Inga överlapp med andra projekt.'
    } catch {
      if (nr === jämförelse) andra.textContent = 'Kunde inte jämföra alla projekt. Försök igen.'
    } finally {
      if (nr === jämförelse) jämförProjekt.disabled = false
    }
  })

  function rita() {
    if (!dialog.open) return
    jämförelse++
    jämförProjekt.disabled = false
    andra.replaceChildren()
    const { uppgifter, baslinje } = hämta()
    const resurser = dialog.querySelector('#resurser')
    const mål = dialog.querySelector('#milstolpar')
    const jämför = dialog.querySelector('#avvikelser')
    resurser.replaceChildren()
    mål.replaceChildren()
    jämför.replaceChildren()
    const konflikter = dialog.querySelector('#konflikter')
    const återblick = dialog.querySelector('#aterblick')
    konflikter.replaceChildren()
    återblick.replaceChildren()
    const överlapp = []
    const index = new Map(uppgifter.map(u => [u.id, u]))
    const vecka = []
    for (const { tid, id, text } of historik()) {
      if (Date.now() - Date.parse(tid) > 7 * 86400000) continue
      const u = index.get(id)
      const beskrivning = [idagIso(new Date(tid)), u?.titel ?? 'Borttagen uppgift', text].join(' · ')
      vecka.push(beskrivning)
      rad(återblick, beskrivning, u)
      if (vecka.length === 30) {
        vecka.push('Visar de 30 senaste ändringarna.')
        rad(återblick, vecka.at(-1))
        break
      }
    }
    if (!vecka.length) {
      vecka.push('Inga registrerade ändringar av uppgifter.')
      rad(återblick, vecka[0])
    }
    for (const { person, arbeten, dag, topp } of beläggning(uppgifter)) {
      if (topp > 1) {
        for (const u of krockar(arbeten)) {
          const beskrivning = person.namn + ' · ' + u.titel + ' · ' + u.start + ' – ' + u.slut
          rad(konflikter, beskrivning, u)
          överlapp.push(beskrivning)
        }
      }
      const grupp = document.createElement('details')
      const rubrik = document.createElement('summary')
      rubrik.textContent = person.namn + ' · ' + (topp > 1 ? topp + ' samtidigt ' + dag : arbeten.length + ' utan överlapp')
      grupp.append(rubrik)
      for (const u of arbeten) rad(grupp, u.titel + ' · ' + u.start + ' – ' + u.slut, u)
      resurser.append(grupp)
    }
    if (!överlapp.length) rad(konflikter, 'Inga överlapp.')
    text.textContent = rapport(hämta(), överlapp, vecka)
    document.querySelector('#rapport-utskrift').textContent = text.textContent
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
    fel.textContent = ''
    dialog.showModal()
    rita()
  })
  return rita
}
