// Tio frågor en person på kontoret skulle ställa, med rätt svar nedskrivet
// i förväg. Skriptet mäter hur många av dem sökningen och personvyn klarar.
//
//   node scripts/sok-matning.mjs            # utan webb och utan modell
//   node scripts/sok-matning.mjs --ai       # med den lokala modellen
//   node scripts/sok-matning.mjs --webb     # med en låtsassökmotor
//   node scripts/sok-matning.mjs --ai --webb --utforligt
//
// Skriptet upptäcker själv vad servern klarar: finns inte /api/sok/alla
// faller det tillbaka på att fråga varje app var för sig, precis som
// gränssnittet gjorde innan det här arbetet. Samma frågor och samma fasit
// mäts alltså före och efter.

import { createServer } from 'node:http'
import { startaKontor } from './sok/fixtur.mjs'
import { chatta } from '../server/ai.mjs'

const flaggor = new Set(process.argv.slice(2))
const medAi = flaggor.has('--ai')
const medWebb = flaggor.has('--webb')
const utförligt = flaggor.has('--utforligt')

// --- Låtsassökmotor (SearXNG:s JSON-protokoll) --------------------------
async function startaLåtsasmotor() {
  const träffar = [
    { title: 'Kontorssvit – Wikipedia', url: 'https://sv.wikipedia.org/wiki/Kontorssvit', content: 'En kontorssvit är ett paket med program för ordbehandling, kalkyl och presentationer.' },
    { title: 'Vad är en kontorssvit?', url: 'https://example.org/kontorssvit', content: 'Genomgång av begreppet kontorssvit och vanliga alternativ.' },
  ]
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    if (url.pathname !== '/search' || url.searchParams.get('format') !== 'json') {
      res.writeHead(404).end('{}')
      return
    }
    const q = (url.searchParams.get('q') ?? '').toLowerCase()
    const svar = träffar.filter(t => q.split(/\s+/).some(ord => ord.length > 3 &&
      (t.title.toLowerCase().includes(ord) || t.content.toLowerCase().includes(ord))))
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ query: q, number_of_results: svar.length, results: svar }))
  })
  await new Promise(klar => server.listen(0, '127.0.0.1', klar))
  return {
    adress: `http://127.0.0.1:${server.address().port}`,
    stäng: () => new Promise(klar => server.close(klar)),
  }
}

// --- Frågorna -------------------------------------------------------------
// vy: 'sok' frågar sökrutan, 'person' öppnar Annas kort i Kontakter.
// vänta: allt som måste synas. förbjudet: sådant som aldrig får synas.
function frågor(f) {
  return [
    {
      nr: 1,
      fråga: 'vilka dokument har jag och anna jobbat på',
      vy: 'person',
      person: f.anna.id,
      vänta: [`Budget ${new Date().getFullYear() + 1}`, 'Styrelsemöte december'],
      förbjudet: ['Avtalsgenomgång'],
      not: 'Dokument och presentationer som både Hugo och Anna rört.',
    },
    {
      nr: 2,
      fråga: 'vad hände med budgeten i november',
      vy: 'sok',
      vänta: ['Budgeten i november', 'Budgetgenomgång'],
      not: 'Brevet från Anna och mötet den 18 november.',
    },
    {
      nr: 3,
      fråga: 'hitta presentationen jag visade för styrelsen',
      vy: 'sok',
      vänta: ['Styrelsemöte december'],
      not: 'Presentationen med anteckningen om styrelsen.',
    },
    {
      nr: 4,
      fråga: 'vad sa anna om budgeten i höstas',
      vy: 'sok',
      vänta: ['Budgeten i november'],
      not: 'Annas brev om att budgeten skjuts till december.',
    },
    {
      nr: 5,
      fråga: 'visa all kommunikation med anna',
      vy: 'person',
      person: f.anna.id,
      slag: ['brev-in', 'brev-ut', 'mote', 'dokument', 'chatt', 'uppgift'],
      not: 'Tidslinjen ska bära alla sex slagen, inte bara brev och möten.',
    },
    {
      nr: 6,
      fråga: 'vilka filer har jag delat med anna',
      vy: 'person',
      person: f.anna.id,
      vänta: ['Styrelseunderlag.pdf'],
      förbjudet: ['Loneoversyn.pdf'],
      not: 'Drive-filen som är delad med Annas adress.',
    },
    {
      nr: 7,
      fråga: 'vilken uppgift gav jag anna',
      vy: 'person',
      person: f.anna.id,
      vänta: ['Skicka budgetsiffror'],
      förbjudet: ['Boka lokal'],
      not: 'Uppgiften Hugo lade på Anna.',
    },
    {
      nr: 8,
      fråga: 'vad skrev anna i budgetrummet',
      vy: 'person',
      person: f.anna.id,
      vänta: ['Siffran blir 420 000 för hyran.'],
      förbjudet: ['arvode till 65 000'],
      not: 'Chatten ur Budgetrummet, aldrig ur HR-rummet.',
    },
    {
      nr: 9,
      fråga: 'vad är lokalhyran',
      vy: 'sok',
      vänta: ['Lokalhyran'],
      not: 'Eriks brev om hyreshöjningen.',
    },
    {
      nr: 10,
      fråga: 'vad är en kontorssvit',
      vy: 'sok',
      vänta: ['Kontorssvit – Wikipedia'],
      webb: true,
      not: 'En webbträff vägs in bland kontorets egna.',
    },
  ]
}

// --- Hämta svaret ur servern ------------------------------------------------
const APPAR = ['dokument', 'ark', 'presentation', 'rita', 'projekt', 'drive',
  'kalender', 'uppgifter', 'kontakter', 'mail', 'meet']

async function svarFrånSök(json, headers, fråga, { alla, ai }) {
  if (alla) {
    const sökväg = '/api/sok/alla?' + new URLSearchParams({
      q: fråga, dagar: '', ...(ai ? { ai: '1' } : {}), webb: '1',
    })
    const { svar, data } = await json(sökväg, { headers })
    if (!svar.ok) return { texter: [], fel: svar.status }
    const texter = []
    for (const grupp of data.träffar ?? []) {
      for (const träff of grupp.träffar ?? []) {
        texter.push([träff.titel, träff.före, träff.träff, träff.efter, träff.plats].filter(Boolean).join(' '))
      }
    }
    return { texter, tolkning: data.tolkning, sammanfattning: data.sammanfattning }
  }
  // Gammal väg: hela frågan skickas till varje app var för sig.
  const texter = []
  await Promise.all(APPAR.map(async app => {
    const { svar, data } = await json('/api/sok/' + app + '?' + new URLSearchParams({ q: fråga, dagar: '' }), { headers })
    if (!svar.ok) return
    for (const träff of data.träffar ?? []) {
      texter.push([träff.titel, träff.före, träff.träff, träff.efter, träff.plats].filter(Boolean).join(' '))
    }
  }))
  return { texter }
}

async function svarFrånPerson(json, headers, personId) {
  const { svar, data } = await json(`/api/personer/${personId}/aktivitet?limit=200`, { headers })
  if (!svar.ok) return { texter: [], slag: [], fel: svar.status }
  const poster = data.tidslinje ?? []
  return {
    texter: poster.map(p => [p.titel, p.utdrag, p.text].filter(Boolean).join(' ')),
    slag: [...new Set(poster.map(p => p.typ))],
  }
}

function bedöm(fråga, svar) {
  const text = svar.texter.join('\n')
  const saknas = (fråga.vänta ?? []).filter(v => !text.includes(v))
  const läckt = (fråga.förbjudet ?? []).filter(v => text.includes(v))
  const slagSaknas = (fråga.slag ?? []).filter(s => !svar.slag?.includes(s))
  return {
    klarat: !saknas.length && !läckt.length && !slagSaknas.length,
    saknas, läckt, slagSaknas,
  }
}

async function kör() {
  const motor = medWebb ? await startaLåtsasmotor() : null
  const kontor = await startaKontor({
    sökmotor: motor ? `${motor.adress}/search` : null,
    ai: medAi ? { chatta } : {},
  })
  const cookie = await kontor.loggaIn()
  const headers = { cookie }

  // Vad klarar den här servern?
  const prov = await kontor.json('/api/sok/alla?q=prov', { headers })
  const harAlla = prov.svar.status === 200 && Boolean(prov.data?.tolkning)
  const provPerson = await kontor.json(`/api/personer/${kontor.fasit.anna.id}/aktivitet`, { headers })
  const harSlag = Array.isArray(provPerson.data?.slag)

  console.log(`Sökvägen: ${harAlla ? '/api/sok/alla (samlad)' : 'en fråga per app (gammal väg)'}`)
  console.log(`Personvyn: ${harSlag ? 'filtrerbar tidslinje' : 'kapad tidslinje (brev och möten)'}`)
  console.log(`Webben: ${medWebb ? 'låtsasmotor' : 'av'}   Modellen: ${medAi ? 'på' : 'av'}`)
  console.log('')

  const lista = frågor(kontor.fasit)
  let klarade = 0
  for (const fråga of lista) {
    const svar = fråga.vy === 'person'
      ? await svarFrånPerson(kontor.json, headers, fråga.person)
      : await svarFrånSök(kontor.json, headers, fråga.fråga, { alla: harAlla, ai: medAi })
    const dom = bedöm(fråga, svar)
    if (dom.klarat) klarade++
    const märke = dom.klarat ? '✓' : '✗'
    console.log(`${märke} ${String(fråga.nr).padStart(2)}. ${fråga.fråga}`)
    if (!dom.klarat) {
      if (dom.saknas.length) console.log(`      saknas: ${dom.saknas.join(' | ')}`)
      if (dom.slagSaknas.length) console.log(`      slag som saknas: ${dom.slagSaknas.join(', ')}`)
      if (dom.läckt.length) console.log(`      LÄCKT: ${dom.läckt.join(' | ')}`)
      if (svar.fel) console.log(`      svarskod: ${svar.fel}`)
    }
    if (utförligt) {
      if (svar.tolkning) console.log(`      tolkning: ${JSON.stringify(svar.tolkning)}`)
      if (svar.sammanfattning?.text) console.log(`      svar: ${svar.sammanfattning.text.slice(0, 200)}`)
      for (const rad of svar.texter.slice(0, 8)) console.log(`      · ${rad.slice(0, 120)}`)
    }
  }

  console.log('')
  console.log(`Resultat: ${klarade} av ${lista.length}`)

  await kontor.stäng()
  await motor?.stäng()
  return klarade
}

kör().then(() => process.exit(0), fel => { console.error(fel); process.exit(1) })
