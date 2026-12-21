// Personvyn: allt som hänt mellan den inloggade och en annan person, i en
// enda tidslinje. Brev, möten, dokument, kalkylark, presentationer,
// ritningar, delade filer, möteschatt, uppgifter och projektkort.
//
// BEHÖRIGHET — läs det här innan något fält läggs till.
//
// Regeln är att tidslinjen aldrig får visa något som användaren inte redan
// kunde se genom att öppna respektive app själv. ting är ett gemensamt
// kontor: Skrivaren, Kalkylark, Presentationer, Rita, Drive, Kalender,
// Uppgifter, Projekt och Kontakter är synliga för alla inloggade, och Mail
// är en gemensam postlåda. De vyerna lägger alltså inte till någon
// behörighet — de sammanställer bara.
//
// Meets chatt är undantaget. Den lämnar servern bara till den som är
// insläppt i rummet (se `publiktRum` och `ärInsläppt` i moten.mjs, och
// fynd 2 i docs/utveckling/sakerhet-granskning.md). Därför gäller här:
//
//   1. Ett rum räknas som vårt bara om användaren själv skapade det (värden
//      släpps alltid in) ELLER själv har skrivit minst ett meddelande i det
//      (bevis på att hen varit insläppt).
//   2. Ur ett sådant rum visas bara motpartens egna rader.
//   3. Ur alla andra rum visas ingenting — varken rummets namn eller text.
//
// Varje fält som lämnar servern räknas upp uttryckligen nedan. Inga
// versioner, delningstoken, röster, lösenordshashar eller råa poster.

import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Tak per källa, så att ett stort kontor inte låser servern på ett
// personkort. Posterna läses i filsystemets ordning och sorteras efter tid.
const TAK_PER_KÄLLA = 4000

const SLAG_AV_TYP = {
  'brev-in': 'brev',
  'brev-ut': 'brev',
  mote: 'mote',
  dokument: 'dokument',
  ark: 'dokument',
  presentation: 'dokument',
  ritning: 'dokument',
  fil: 'fil',
  chatt: 'chatt',
  uppgift: 'uppgift',
  projekt: 'uppgift',
}

export const SLAG = ['brev', 'mote', 'dokument', 'fil', 'chatt', 'uppgift']

export const SLAGNAMN = {
  brev: 'Brev',
  mote: 'Möten',
  dokument: 'Dokument',
  fil: 'Filer',
  chatt: 'Chatt',
  uppgift: 'Uppgifter',
}

function jämförbart(text) {
  return String(text ?? '').normalize('NFC').trim().toLocaleLowerCase('sv')
}

function kort(text, längd = 160) {
  const ren = String(text ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim()
  return ren.length > längd ? `${ren.slice(0, längd - 1)}…` : ren
}

// Läser alla poster i en katalog med JSON-filer och plockar ut det lilla
// som tidslinjen behöver. En trasig fil hoppas över, som i app-listorna.
async function läsMapp(mapp, plocka) {
  let filer = []
  try {
    filer = await readdir(mapp)
  } catch (fel) {
    if (fel.code === 'ENOENT') return []
    throw fel
  }
  const ut = []
  let lästa = 0
  for (const fil of filer) {
    if (!/^[a-z0-9-]{1,64}\.json$/.test(fil)) continue
    if (++lästa > TAK_PER_KÄLLA) break
    let post
    try {
      post = JSON.parse(await readFile(join(mapp, fil), 'utf8'))
    } catch {
      continue
    }
    if (!post || post.borttagen) continue
    const resultat = plocka(post)
    if (resultat) ut.push(...(Array.isArray(resultat) ? resultat : [resultat]))
  }
  return ut
}

function harId(lista, id) {
  return Array.isArray(lista) && lista.some(p => p?.id === id)
}

// --- Brev ------------------------------------------------------------------
// Fält ut: riktning, trådens id, ämnet och en kort början på texten. Mail är
// en gemensam postlåda, så ingenting nytt blir synligt här. Papperskorgen och
// skräpet utesluts, som i sökindexet.
function brevPoster(meddelanden, jagId, personId) {
  const ut = []
  for (const m of meddelanden) {
    if (['papperskorg', 'skrap', 'skam'].includes(m.mapp)) continue
    const frånMig = m.fran?.id === jagId && (harId(m.till, personId) || harId(m.kopia, personId))
    const tillMig = m.fran?.id === personId && (harId(m.till, jagId) || harId(m.kopia, jagId))
    if (!frånMig && !tillMig) continue
    ut.push({
      typ: frånMig ? 'brev-ut' : 'brev-in',
      id: m.trad ?? m.id,
      titel: m.amne || '(utan ämne)',
      utdrag: kort(m.text),
      datum: m.datum,
      väg: `/mail?trad=${encodeURIComponent(m.trad ?? m.id)}&brev=${encodeURIComponent(m.id)}`,
    })
  }
  return ut
}

// --- Möten -----------------------------------------------------------------
// Fält ut: titel, dag, klockslag och platsen. Kalendern är gemensam.
function mötesPoster(händelser, jagId, personId) {
  const ut = []
  for (const h of händelser) {
    if (!harId(h.deltagare, personId) || !harId(h.deltagare, jagId)) continue
    ut.push({
      typ: 'mote',
      id: h.id,
      titel: h.titel || '(utan titel)',
      utdrag: kort(h.plats || h.beskrivning || ''),
      datum: h.startTid ? `${h.startDatum}T${h.startTid}` : h.startDatum,
      startDatum: h.startDatum,
      helaDagen: Boolean(h.helaDagen),
      väg: `/kalender?vy=dag&datum=${encodeURIComponent(h.startDatum)}&handelse=${encodeURIComponent(h.id)}`,
    })
  }
  return ut
}

// --- Skrivaren, Kalkylark, Presentationer, Rita -----------------------------
// Vem som rört en bok finns i `andradAv` (namnet på den som sparade senast)
// och i kommentarernas `forfattare`. Det är de enda spåren ting sparar
// utanför versionshistoriken, och de visas redan i apparna. Versionerna
// läses aldrig här.
const BÖCKER = [
  { mapp: ['dokument'], typ: 'dokument', väg: '/dokument' },
  { mapp: ['ark'], typ: 'ark', väg: '/ark' },
  { mapp: ['presentationer'], typ: 'presentation', väg: '/presentation' },
  { mapp: ['ritningar'], typ: 'ritning', väg: '/rita' },
]

function rördaAv(post) {
  const namn = new Set()
  if (post.andradAv) namn.add(jämförbart(post.andradAv))
  for (const kommentar of post.kommentarer ?? []) {
    if (kommentar?.forfattare) namn.add(jämförbart(kommentar.forfattare))
  }
  return namn
}

async function bokPoster(dataDir, jagNamn, personNamn) {
  const mitt = jämförbart(jagNamn)
  const dennes = jämförbart(personNamn)
  const ut = []
  for (const bok of BÖCKER) {
    for (const mapp of bok.mapp) {
      ut.push(...await läsMapp(join(dataDir, mapp), post => {
        if (!post.id || (post.typ && post.typ !== bok.typ && bok.typ !== 'dokument')) return null
        const namn = rördaAv(post)
        if (!namn.has(dennes)) return null
        return {
          typ: bok.typ,
          id: post.id,
          titel: post.titel || 'Namnlös',
          utdrag: '',
          datum: post.andrad || post.skapad || '',
          bada: namn.has(mitt),
          väg: `${bok.väg}?id=${encodeURIComponent(post.id)}`,
        }
      }))
    }
  }
  return ut
}

// --- Drive -----------------------------------------------------------------
// Filer som är delade med personens adress. Fält ut: namn och tid. Aldrig
// delningstoken, länkdelning eller blobnamn.
async function filPoster(drive, personEpost) {
  if (!drive?.senaste || !personEpost) return []
  const adress = jämförbart(personEpost)
  let objekt = []
  try {
    ({ objekt = [] } = await drive.senaste(500))
  } catch {
    return []
  }
  const ut = []
  for (const post of objekt) {
    if (post.slag !== 'binar') continue
    const inbjuden = (post.delning?.inbjudna ?? []).some(i => jämförbart(i?.epost) === adress)
    if (!inbjuden) continue
    ut.push({
      typ: 'fil',
      id: post.id,
      titel: post.namn,
      utdrag: 'Delad med er',
      datum: post.andrad || post.skapad || '',
      väg: `/api/drive/objekt/${encodeURIComponent(post.id)}/innehall`,
    })
  }
  return ut
}

// --- Meet -------------------------------------------------------------------
// Se behörighetsregeln överst i filen. Rummet måste vara vårt, och bara
// motpartens egna rader följer med.
async function chattPoster(dataDir, jagId, personId) {
  return läsMapp(join(dataDir, 'moten'), rum => {
    if (rum.typ !== 'mote' || !rum.id) return null
    const chatt = Array.isArray(rum.chatt) ? rum.chatt : []
    const vårtRum = rum.skapadAv === jagId || chatt.some(m => m?.av?.id === jagId)
    if (!vårtRum) return null
    const mina = chatt.filter(m => m?.av?.id === personId && typeof m.text === 'string' && m.text)
    if (!mina.length) return null
    return mina.map(m => ({
      typ: 'chatt',
      id: rum.id,
      titel: rum.namn || 'Möte',
      utdrag: kort(m.text, 240),
      datum: m.tid || rum.andrad || '',
      väg: `/meet?rum=${encodeURIComponent(rum.id)}`,
    }))
  })
}

// --- Uppgifter och projekt ----------------------------------------------------
// En uppgift tas med när den ena av oss är ansvarig och den andra lade in
// den. Fält ut: titel, anteckningens början, förfallodag.
async function uppgiftsPoster(dataDir, jagId, personId, arkiverade) {
  return läsMapp(join(dataDir, 'uppgifter', 'uppgifter'), post => {
    if (post.typ !== 'uppgift' || !post.id) return null
    if (arkiverade.has(post.listaId)) return null
    const ansvarig = post.ansvarigId
    const lade = post.skapadAv
    const mellanOss = (ansvarig === personId && lade === jagId) ||
      (ansvarig === jagId && lade === personId)
    if (!mellanOss) return null
    return {
      typ: 'uppgift',
      id: post.id,
      titel: post.titel || 'Namnlös',
      utdrag: kort(post.anteckning || (post.forfaller ? `Förfaller ${post.forfaller}` : '')),
      datum: post.andrad || post.skapad || '',
      bada: true,
      väg: `/uppgifter?uppgift=${encodeURIComponent(post.id)}`,
    }
  })
}

// Ett projektkort där vi båda är tilldelade. Personerna i `tilldelad` är
// redan upplösta av projekt.mjs till id, namn och adress.
async function projektPoster(dataDir, jagId, personId) {
  return läsMapp(join(dataDir, 'projekt'), projekt => {
    if (!projekt.id || !Array.isArray(projekt.uppgifter)) return null
    const ut = []
    for (const u of projekt.uppgifter) {
      const ids = (u.tilldelad ?? []).map(p => p?.id).filter(Boolean)
      if (!ids.includes(jagId) || !ids.includes(personId)) continue
      ut.push({
        typ: 'projekt',
        id: `${projekt.id}:${u.id}`,
        titel: u.titel,
        utdrag: kort(`${projekt.titel || 'Projekt'}${u.beskrivning ? ` · ${u.beskrivning}` : ''}`),
        datum: u.slut || projekt.andrad || '',
        bada: true,
        väg: `/projekt?id=${encodeURIComponent(projekt.id)}&uppgift=${encodeURIComponent(u.id)}`,
      })
    }
    return ut.length ? ut : null
  })
}

// --- Hela tidslinjen ------------------------------------------------------
export async function byggTidslinje(dataDir, {
  jag,
  person,
  drive = null,
  meddelanden = [],
  händelser = [],
  arkiveradeListor = new Set(),
} = {}) {
  if (!jag?.id || !person?.id || jag.id === person.id) return []
  const [böcker, filer, chatt, uppgifter, projekt] = await Promise.all([
    bokPoster(dataDir, jag.namn, person.namn),
    filPoster(drive, person.epost),
    chattPoster(dataDir, jag.id, person.id),
    uppgiftsPoster(dataDir, jag.id, person.id, arkiveradeListor),
    projektPoster(dataDir, jag.id, person.id),
  ])
  const poster = [
    ...brevPoster(meddelanden, jag.id, person.id),
    ...mötesPoster(händelser, jag.id, person.id),
    ...böcker, ...filer, ...chatt, ...uppgifter, ...projekt,
  ]
  for (const post of poster) post.slag = SLAG_AV_TYP[post.typ]
  poster.sort((a, b) => String(b.datum).localeCompare(String(a.datum)) ||
    String(a.id).localeCompare(String(b.id)))
  return poster
}

export function sidaAvTidslinje(poster, { slag = '', offset = 0, limit = 25 } = {}) {
  const antal = Object.fromEntries(SLAG.map(s => [s, 0]))
  for (const post of poster) if (post.slag in antal) antal[post.slag]++
  const valda = SLAG.includes(slag) ? poster.filter(post => post.slag === slag) : poster
  const start = Math.max(0, Math.min(valda.length, Math.floor(offset) || 0))
  const slut = start + Math.max(1, Math.min(200, Math.floor(limit) || 25))
  return {
    tidslinje: valda.slice(start, slut),
    slag: SLAG,
    antal,
    totalt: valda.length,
    harFler: slut < valda.length,
  }
}
