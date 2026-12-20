// AI-vägen: tala eller klistra in en uppgift, få ett färdigt ting-dokument.
//
// Ljudet går till STT-routern på 8084 (whisper.cpp, lokalt). Texten går till
// LLM-gatewayen på 4000 med tings egen appnyckel, precis som husets andra
// appar. Svaret är JSON med ett mål (ark, dokument eller presentation) och
// skapas genom samma sanering som allt annat — modellen får aldrig skriva
// förbi servervalideringen.

import { readFileSync, writeFileSync, mkdirSync, existsSync, chmodSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { skapaDokument } from './dokument.mjs'
import { skapaArk, sparaArk } from './ark.mjs'
import { skapaPresentation } from './presentation.mjs'
import { skapaRitning } from './rita.mjs'
import { skapaHändelse } from './kalender.mjs'
import { skapaLista, listaListor, skapaUppgift } from './uppgifter.mjs'
import { skapaMeddelande } from './mail.mjs'
import { skapaKontakt } from './personer.mjs'
import { skapaProjekt } from './projekt.mjs'

const HEMLIGHETER = '/home/hugo/aiserver/.env'
export const LLM_BAS = process.env.TING_LLM_URL || process.env.LLM_BASE_URL || 'http://127.0.0.1:4000'
export const STT_BAS = process.env.TING_STT_URL || process.env.STT_URL || 'http://127.0.0.1:8084'
export const LLM_MODELL = process.env.TING_LLM_MODELL || 'standard'

function appnamn() {
  const p = resolve(fileURLToPath(import.meta.url))
  const rel = relative(homedir(), p)
  if (rel.startsWith('..')) return 'ting'
  let delar = rel.split('/')
  if (delar[0] === 'git' && delar[1] === 'hugowikstrom') delar = delar.slice(2)
  return delar[0] || 'ting'
}

function masterNyckel() {
  for (const namn of ['LITELLM_MASTER_KEY', 'LLM_API_KEY']) {
    if (process.env[namn]) return process.env[namn]
  }
  try {
    for (const rad of readFileSync(HEMLIGHETER, 'utf8').split('\n')) {
      const i = rad.indexOf('=')
      if (i < 0) continue
      const namn = rad.slice(0, i).trim()
      if (namn !== 'LLM_API_KEY' && namn !== 'LITELLM_MASTER_KEY') continue
      const varde = rad.slice(i + 1).trim().replace(/^["']|["']$/g, '')
      if (varde) return varde
    }
  } catch {
    // Ingen fil, ingen nyckel.
  }
  return null
}

let cachadNyckel = null

export async function gatewayNyckel() {
  if (cachadNyckel) return cachadNyckel
  if (process.env.TING_LLM_NYCKEL) return (cachadNyckel = process.env.TING_LLM_NYCKEL)

  const app = appnamn()
  const fil = join(homedir(), '.config', 'llm-gateway', `${app}.key`)
  if (existsSync(fil)) {
    const sparad = readFileSync(fil, 'utf8').trim()
    if (sparad) return (cachadNyckel = sparad)
  }

  const master = masterNyckel()
  if (!master) return null

  const skapa = async () => {
    const r = await fetch(`${LLM_BAS}/key/generate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${master}` },
      body: JSON.stringify({ key_alias: `app-${app}`, metadata: { app } }),
      signal: AbortSignal.timeout(15_000),
    })
    return { status: r.status, kropp: await r.json().catch(() => ({})) }
  }

  try {
    let { status, kropp } = await skapa()
    if (status === 400 && /already exists/i.test(JSON.stringify(kropp))) {
      await fetch(`${LLM_BAS}/key/delete`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${master}` },
        body: JSON.stringify({ key_aliases: [`app-${app}`] }),
        signal: AbortSignal.timeout(15_000),
      })
      ;({ status, kropp } = await skapa())
    }
    const ny = kropp?.key
    if (!ny) {
      console.warn(`[ting] Fick ingen egen gatewaynyckel (${status}) — använder master_key.`)
      return (cachadNyckel = master)
    }
    mkdirSync(dirname(fil), { recursive: true })
    writeFileSync(fil, ny)
    chmodSync(fil, 0o600)
    return (cachadNyckel = ny)
  } catch (fel) {
    console.warn(`[ting] Gatewaynyckeln gick inte att hämta (${fel.message}) — använder master_key.`)
    return (cachadNyckel = master)
  }
}

export async function chatta({ meddelanden, tak = 6000, format = null, tid = 120_000 }) {
  const nyckel = await gatewayNyckel()
  if (!nyckel) throw new Error('Ingen LLM-nyckel — gatewayen är inte nåbar')

  const kropp = {
    model: LLM_MODELL,
    messages: meddelanden,
    max_completion_tokens: tak,
  }
  if (format) kropp.response_format = format

  const r = await fetch(`${LLM_BAS}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${nyckel}` },
    body: JSON.stringify(kropp),
    signal: AbortSignal.timeout(tid),
  })
  if (!r.ok) {
    const text = await r.text().catch(() => '')
    // Tjänstens svar kan innehålla delar av användarens text.
    throw Object.assign(new Error(`Språkmodellens svarskod var ${r.status}`), {
      status: 502,
      provaUtanFormat: r.status === 400 || /response_format|json_object|json_schema|not support|unavailable/i.test(text),
    })
  }
  const data = await r.json()
  return {
    text: data?.choices?.[0]?.message?.content ?? '',
    modell: r.headers.get('x-litellm-model-name') || data?.model || LLM_MODELL,
    slut: data?.choices?.[0]?.finish_reason ?? null,
  }
}

export async function transkribera(buffer, { mime = 'audio/webm', namn = 'tal.webm' } = {}) {
  const form = new FormData()
  form.append('file', new Blob([buffer], { type: mime }), namn)
  form.append('model', 'kb-sv')
  form.append('language', 'sv')
  form.append('app', 'ting')
  form.append('response_format', 'json')

  const r = await fetch(`${STT_BAS}/v1/audio/transcriptions`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(180_000),
  })
  const text = await r.text().catch(() => '')
  if (!r.ok) {
    throw Object.assign(new Error(`Taligenkänningens svarskod var ${r.status}`), { status: 502 })
  }
  let data = null
  try {
    data = JSON.parse(text)
  } catch {
    data = { text }
  }
  return String(data?.text ?? '').trim()
}

// Svaret måste vara ett vanligt objekt. En lista, en siffra eller null är
// giltig JSON men saknar fälten vi läser, och gav tidigare ett råt
// TypeError i stället för ett begripligt besked.
function ärObjekt(värde) {
  return Boolean(värde) && typeof värde === 'object' && !Array.isArray(värde)
}

function extraheraJson(text) {
  let kandidat = String(text ?? '').trim()
  kandidat = kandidat.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim()
  try {
    const tolkat = JSON.parse(kandidat)
    if (ärObjekt(tolkat)) return tolkat
  } catch {
    // Prova att plocka ut det första objektet ur svaret i stället.
  }
  const start = kandidat.indexOf('{')
  const slut = kandidat.lastIndexOf('}')
  if (start >= 0 && slut > start) {
    try {
      const tolkat = JSON.parse(kandidat.slice(start, slut + 1))
      if (ärObjekt(tolkat)) return tolkat
    } catch {
      // Fortsätt till fel.
    }
  }
  throw new Error('Modellen svarade inte med giltig JSON')
}

// appHint är den app användaren satt igång AI-panelen ifrån (se initieraAI i
// web/kontor/ai.js). Den används bara som fallback när modellen svarar med
// ett mål vi inte känner igen — ett tecken på mikrofondistorsion eller
// tvetydig text, inte ett tvång. 'kontakter' (appens namn) mappas till
// mål 'kontakt' (den skapade sakens namn); 'meet' mappas till 'kalender'
// eftersom ett bokat möte med en Meet-länk är vad "AI i Meet" rimligen
// betyder — appen har annars ingen egen "skapa dokument"-motsvarighet.
const MÅL_FRÅN_APPHINT = {
  ark: 'ark',
  dokument: 'dokument',
  presentation: 'presentation',
  ritning: 'ritning',
  kalender: 'kalender',
  uppgifter: 'uppgifter',
  mail: 'mail',
  kontakter: 'kontakt',
  projekt: 'projekt',
  meet: 'kalender',
}

function normaliseraMål(varde, appHint) {
  const mål = String(varde ?? '').toLowerCase()
  if (['ark', 'kalkylark', 'sheet', 'spreadsheet'].includes(mål)) return 'ark'
  if (['dokument', 'document', 'doc', 'protokoll'].includes(mål)) return 'dokument'
  if (['presentation', 'slides', 'bildspel'].includes(mål)) return 'presentation'
  if (['ritning', 'rita', 'drawing', 'skiss'].includes(mål)) return 'ritning'
  if (['kalender', 'handelse', 'händelse', 'mote', 'möte', 'event', 'calendar'].includes(mål)) return 'kalender'
  if (['uppgifter', 'uppgift', 'todo', 'att-gora', 'att göra', 'checklista'].includes(mål)) return 'uppgifter'
  if (['mail', 'epost', 'e-post', 'email', 'brev'].includes(mål)) return 'mail'
  if (['kontakt', 'kontakter', 'contact', 'person'].includes(mål)) return 'kontakt'
  if (['projekt', 'project', 'gnattschema', 'gantt'].includes(mål)) return 'projekt'
  return MÅL_FRÅN_APPHINT[appHint] ?? 'dokument'
}

function dagensDatumKontext() {
  const nu = new Date()
  const iso = nu.toISOString().slice(0, 10)
  const veckodagar = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag']
  return `${iso} (${veckodagar[nu.getDay()]})`
}

function systemprompt(datumKontext) {
  return `Du är ting, ett svenskt kontor. Användaren dikterar en uppgift. Skapa innehållet direkt och svara ENDAST med ett JSON-objekt, utan markdown och utan förklaringar.

Dagens datum: ${datumKontext}. Tolka relativa datum ("imorgon", "på fredag", "om två veckor") mot detta.

Välj mål — läs igenom HELA listan innan du bestämmer dig, gissa inte på det första som passar ungefär:
- "kalender" NÄR ANVÄNDAREN VILL BOKA/SCHEMALÄGGA något som ska hända i framtiden: "boka [möte/tid] med X", "boka in", "schemalägg", ett datum/klockslag + vem det gäller. Det här är det vanligaste felet att missa — en diktering med ett möte, ett klockslag eller "imorgon/på fredag/nästa vecka" och en person är så gott alltid "kalender", INTE "dokument", även om ordet "möte" nämns.
- "dokument" bara för text som ska LÄSAS i efterhand och inte har ett eget datum att boka: protokoll SKRIVET EFTER ett möte, brev, rapporter, anteckningar om något som redan hänt eller ska skrivas ihop.
- "ark" för budgetar, tabeller, kalkyler och siffror.
- "presentation" för bildspel.
- "ritning" för en skiss, ett diagram eller en vektorritning med former.
- "uppgifter" för en eller flera att-göra-poster utan ett specifikt klockslag (städa, handla, ringa någon "någon gång innan fredag").
- "mail" för att skriva utkast till ett mejl.
- "kontakt" för att lägga till en person i kontaktkatalogen.
- "projekt" för en projektplan med faser och uppgifter i ett gnattschema.

Exempel på skillnaden: "boka ett möte med Anna imorgon kl 14" → kalender. "skriv ner vad vi kom fram till på gårdagens möte" → dokument.

Gemensamt: {"mål":"...","titel":"kort titel"}

Om mål är ark:
{"mål":"ark","titel":"...","ark":{"blad":[{"namn":"Budget","rader":[["Kategori","Belopp/mån","Kommentar"],["Boende",9000,"antagande"]]}]}}
Första raden är rubriker. Tal skrivs som tal. Formler får börja med = (t.ex. =SUM(B2:B5)). Märk antaganden i text; hitta inte på exakta fakta som om de vore kända.

Om mål är dokument:
{"mål":"dokument","titel":"...","dokument":{"block":[{"typ":"rubrik","niva":1,"runs":[{"text":"..."}]},{"typ":"stycke","runs":[{"text":"..."}]},{"typ":"lista","ordnad":false,"punkter":[{"niva":0,"runs":[{"text":"..."}]}]}]}}
Använd bara blocktyperna rubrik, stycke, lista och tabell. Tabell: {"typ":"tabell","rader":[[{"block":[{"typ":"stycke","runs":[{"text":"..."}]}]}]]}. För ett protokoll: datum, deltagare, punkter, beslut och åtgärder.

Om mål är presentation:
{"mål":"presentation","titel":"...","presentation":{"slides":[{"bakgrund":"#ffffff","anteckningar":"...","element":[{"typ":"text","x":60,"y":40,"bredd":840,"hojd":100,"runs":[{"text":"Rubrik","storlek":40,"fet":true}]}]}]}}
Använd 960×540-koordinater. 3–6 bilder. Endast text- och formelement. Håll texten kort.

Om mål är ritning:
{"mål":"ritning","titel":"...","ritning":{"sidor":[{"bakgrund":"#ffffff","element":[{"typ":"form","form":"rektangel","x":60,"y":60,"bredd":300,"hojd":140,"fyllning":"#e8f0fe"},{"typ":"text","x":80,"y":90,"bredd":260,"hojd":60,"runs":[{"text":"Etikett"}]}]}]}}
Använd 960×540-koordinater. Formtyper: rektangel, rundad-rektangel, ellips, linje, pil, triangel, stjärna. Bra för flödesscheman och enkla diagram — håll det till 5–15 element.

Om mål är kalender:
{"mål":"kalender","titel":"Mötestitel","kalender":{"startDatum":"ÅÅÅÅ-MM-DD","startTid":"HH:MM","slutDatum":"ÅÅÅÅ-MM-DD","slutTid":"HH:MM","helaDagen":false,"plats":"...","beskrivning":"..."}}
Om ingen tid nämns, sätt helaDagen:true och utelämna start/slutTid. Hitta inte på en plats eller beskrivning om inget sägs — lämna dem som tomma strängar.

Om mål är uppgifter:
{"mål":"uppgifter","titel":"kort sammanfattning","uppgifter":{"lista":"Namn på listan, tomt om inget sägs","todos":[{"titel":"...","anteckning":"","forfaller":"ÅÅÅÅ-MM-DD eller null","prioritet":"lag|normal|hog"}]}}
En diktering kan innehålla flera uppgifter ("handla mjölk och posta brevet") — lägg då till flera poster i todos.

Om mål är mail:
{"mål":"mail","titel":"ämnesraden","mail":{"till":["namn@exempel.se"],"amne":"...","text":"brödtext, hälsningsfras inkluderad"}}
Lägg bara till en adress i till om användaren faktiskt säger en e-postadress eller ett namn som kan vara en adress. Hitta aldrig på en adress.

Om mål är kontakt:
{"mål":"kontakt","titel":"personens namn","kontakt":{"namn":"...","epost":"...","telefon":"","foretag":"","roll":"","anteckning":""}}
En kontakt kräver en riktig e-postadress. Om ingen e-postadress nämns, svara ändå med mål "kontakt" men lämna epost tomt — servern avvisar det med ett tydligt felmeddelande i stället för att du hittar på en adress.

Om mål är projekt:
{"mål":"projekt","titel":"projektnamn","projekt":{"faser":[{"namn":"Planering"}],"uppgifter":[{"titel":"...","start":"ÅÅÅÅ-MM-DD","slut":"ÅÅÅÅ-MM-DD","fas":"Planering","beroendeAv":["Titel på en tidigare uppgift"]}]}}
beroendeAv refererar till andra uppgifters titlar i samma svar (inte id). Lämna faser som en TOM lista ([]) om inga naturliga faser nämns eller om du är osäker på vad de ska heta — uppgifterna hamnar då direkt i projektet. Varje post i faser MÅSTE ha ett eget, beskrivande namn (t.ex. "Planering", "Byggnation", "Avslut") — lägg aldrig till en fas utan namn eller flera faser med samma generiska namn.

Skriv på svenska, var konkret och rimlig. Användarens nuvarande app är ett tips, inte ett tvång — vad som faktiskt sägs avgör målet. En budgetbegäran i skrivaren ska bli ett ark; en bokning i skrivaren ska ändå bli kalender.`
}

function raderTillCeller(rader) {
  const celler = {}
  const lista = Array.isArray(rader) ? rader.slice(0, 500) : []
  for (const [radIndex, rad] of lista.entries()) {
    if (!Array.isArray(rad)) continue
    for (const [kolIndex, värde] of rad.slice(0, 50).entries()) {
      if (värde === null || värde === undefined || värde === '') continue
      let bokstav = ''
      let kvar = kolIndex + 1
      while (kvar > 0) {
        const rest = (kvar - 1) % 26
        bokstav = String.fromCharCode(65 + rest) + bokstav
        kvar = Math.floor((kvar - 1) / 26)
      }
      const ref = `${bokstav}${radIndex + 1}`
      if (typeof värde === 'number' || typeof värde === 'boolean') {
        celler[ref] = { v: värde }
      } else if (typeof värde === 'string' && värde.startsWith('=')) {
        celler[ref] = { f: värde }
      } else {
        celler[ref] = { v: String(värde) }
      }
    }
  }
  return celler
}

async function skapaArkFran(dataDir, titel, ark) {
  const bok = await skapaArk(dataDir, { titel })
  const källa = Array.isArray(ark?.blad) ? ark.blad : []
  const blad = (källa.length ? källa : [{ namn: 'Blad1', rader: [] }]).slice(0, 20).map((ett, index) => ({
    namn: String(ett?.namn || `Blad${index + 1}`).slice(0, 31),
    celler: raderTillCeller(ett?.rader),
    rader: 1000,
    kolumner: 26,
    kolumnbredder: {},
    radhojder: {},
    fruset: { rader: 0, kolumner: 0 },
    sammanfogade: [],
    villkor: [],
    diagram: [],
  }))
  const sparat = await sparaArk(dataDir, bok.id, {
    version: 1,
    titel,
    blad,
    format: {},
    namngivna: {},
  })
  if (sparat.saknas) throw new Error('Kalkylarket försvann under skapandet')
  if (sparat.konflikt) throw new Error('Kalkylarket ändrades under skapandet')
  return sparat.bok
}

function giltigtDatumFormat(v) {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
}

function giltigtTidFormat(v) {
  return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
}

async function skapaKalenderFran(dataDir, titel, kalender, { användare } = {}) {
  const idag = new Date().toISOString().slice(0, 10)
  const startDatum = giltigtDatumFormat(kalender?.startDatum) ? kalender.startDatum : idag
  const slutDatum = giltigtDatumFormat(kalender?.slutDatum) ? kalender.slutDatum : startDatum
  const heldag = kalender?.helaDagen === true || !giltigtTidFormat(kalender?.startTid)
  const händelse = await skapaHändelse(dataDir, {
    titel,
    startDatum,
    slutDatum,
    helaDagen: heldag,
    ...(heldag ? {} : {
      startTid: kalender.startTid,
      slutTid: giltigtTidFormat(kalender?.slutTid) ? kalender.slutTid : kalender.startTid,
    }),
    plats: kalender?.plats,
    beskrivning: kalender?.beskrivning,
  }, { skapadAv: användare?.id ?? null })
  return { app: 'kalender', id: händelse.id, titel: händelse.titel, datum: händelse.startDatum }
}

// Första uppgiften blir djuplänken (?uppgift=) — övriga hamnar tyst i samma
// lista. Listan återanvänds om en med exakt samma namn redan finns, annars
// skapas en ny; dikterar man utan listnamn hamnar allt i den första
// obefintliga/äldsta listan för att inte spamma nya listor i onödan.
async function skapaUppgifterFran(dataDir, titel, uppgifterData, { användare } = {}) {
  const todos = Array.isArray(uppgifterData?.todos) && uppgifterData.todos.length
    ? uppgifterData.todos
    : [{ titel }]
  const önskatNamn = typeof uppgifterData?.lista === 'string' ? uppgifterData.lista.trim() : ''
  const befintliga = await listaListor(dataDir)
  let lista = önskatNamn
    ? befintliga.find((l) => l.namn.toLowerCase() === önskatNamn.toLowerCase())
    : befintliga[0]
  if (!lista) lista = await skapaLista(dataDir, { namn: önskatNamn || 'Mina uppgifter' })

  let första = null
  for (const todo of todos.slice(0, 20)) {
    const skapad = await skapaUppgift(dataDir, {
      listaId: lista.id,
      titel: todo?.titel || titel,
      anteckning: todo?.anteckning,
      forfaller: giltigtDatumFormat(todo?.forfaller) ? todo.forfaller : null,
      prioritet: todo?.prioritet,
    }, { skapadAv: användare?.id ?? null })
    första ??= skapad
  }
  return { app: 'uppgifter', id: första.id, titel: första.titel }
}

async function skapaMailFran(dataDir, titel, mailData, { användare } = {}) {
  const till = Array.isArray(mailData?.till)
    ? mailData.till.filter((v) => typeof v === 'string' && v.trim()).slice(0, 20)
    : []
  const meddelande = await skapaMeddelande(dataDir, {
    amne: mailData?.amne || titel,
    text: mailData?.text || '',
    till,
    mapp: 'utkast',
  }, { anvandare: användare ?? null })
  return { app: 'mail', id: meddelande.id, titel: meddelande.amne }
}

async function skapaKontaktFran(dataDir, titel, kontaktData) {
  const epost = typeof kontaktData?.epost === 'string' ? kontaktData.epost.trim() : ''
  if (!epost) {
    throw Object.assign(new Error('Kontakten behöver en e-postadress — nämn den och försök igen.'), { status: 400 })
  }
  const kontakt = await skapaKontakt(dataDir, {
    namn: kontaktData?.namn || titel,
    epost,
    telefon: kontaktData?.telefon,
    foretag: kontaktData?.foretag,
    titel: kontaktData?.roll,
    anteckning: kontaktData?.anteckning,
  })
  return { app: 'kontakter', id: kontakt.id, titel: kontakt.namn }
}

// beroendeAv pekar på andra uppgifters TITLAR inom samma svar (modellen har
// inga riktiga id:n att tillgå) — en karta titel→id byggs i samma ordning
// som uppgifterna skapas så att ett beroende på en tidigare rad alltid går
// att slå upp.
async function skapaProjektFran(dataDir, titel, projektData, { användare } = {}) {
  const faserKälla = Array.isArray(projektData?.faser) ? projektData.faser : []
  const fasIdFrånNamn = new Map()
  // En fas utan namn är inte en fas — samma princip som saneraFas i
  // server/projekt.mjs (droppa i stället för att hitta på "Fas", annars
  // hamnar flera identiska, oanvändbara faser i gnattschemat).
  const faser = faserKälla.slice(0, 20)
    .map((f) => ({ id: randomUUID(), namn: typeof f?.namn === 'string' ? f.namn.trim() : '', farg: f?.farg }))
    .filter((f) => f.namn)
  for (const f of faser) fasIdFrånNamn.set(f.namn.toLowerCase(), f.id)

  const idFrånTitel = new Map()
  const uppgifterKälla = Array.isArray(projektData?.uppgifter) ? projektData.uppgifter : []
  const uppgifter = uppgifterKälla.slice(0, 200).map((u) => {
    const id = randomUUID()
    if (typeof u?.titel === 'string') idFrånTitel.set(u.titel.toLowerCase(), id)
    return { ...u, id }
  }).map((u) => ({
    id: u.id,
    titel: u.titel || titel,
    start: giltigtDatumFormat(u.start) ? u.start : undefined,
    slut: giltigtDatumFormat(u.slut) ? u.slut : undefined,
    fas: typeof u.fas === 'string' ? fasIdFrånNamn.get(u.fas.toLowerCase()) ?? null : null,
    beroenden: Array.isArray(u.beroendeAv)
      ? u.beroendeAv
        .map((ref) => typeof ref === 'string' ? idFrånTitel.get(ref.toLowerCase()) : null)
        .filter(Boolean)
      : [],
  }))

  const projekt = await skapaProjekt(dataDir, { titel, faser, uppgifter }, { författare: användare?.namn ?? null })
  return { app: 'projekt', id: projekt.id, titel: projekt.titel }
}

async function skapaRitningFran(dataDir, titel, ritningData, { användare } = {}) {
  const sidor = Array.isArray(ritningData?.sidor) ? ritningData.sidor : []
  const ritning = await skapaRitning(dataDir, { titel, sidor }, { författare: användare?.namn ?? null })
  return { app: 'ritning', id: ritning.id, titel: ritning.titel }
}

export async function skapaFranData(dataDir, data, transkript = '', { användare } = {}) {
  const appHint = data.__appHint
  const mål = normaliseraMål(data?.mål, appHint)
  const titel = String(data?.titel || 'AI-utkast').slice(0, 200)

  if (mål === 'ark') {
    const bok = await skapaArkFran(dataDir, titel, data?.ark ?? {})
    return { app: 'ark', id: bok.id, titel: bok.titel, transkript }
  }

  if (mål === 'presentation') {
    const slides = Array.isArray(data?.presentation?.slides) ? data.presentation.slides : []
    const presentation = await skapaPresentation(dataDir, { titel, slides }, { författare: användare?.namn ?? null })
    return { app: 'presentation', id: presentation.id, titel: presentation.titel, transkript }
  }

  if (mål === 'ritning') {
    const resultat = await skapaRitningFran(dataDir, titel, data?.ritning ?? {}, { användare })
    return { ...resultat, transkript }
  }

  if (mål === 'kalender') {
    const resultat = await skapaKalenderFran(dataDir, titel, data?.kalender ?? {}, { användare })
    return { ...resultat, transkript }
  }

  if (mål === 'uppgifter') {
    const resultat = await skapaUppgifterFran(dataDir, titel, data?.uppgifter ?? {}, { användare })
    return { ...resultat, transkript }
  }

  if (mål === 'mail') {
    const resultat = await skapaMailFran(dataDir, titel, data?.mail ?? {}, { användare })
    return { ...resultat, transkript }
  }

  if (mål === 'kontakt') {
    const resultat = await skapaKontaktFran(dataDir, titel, data?.kontakt ?? {})
    return { ...resultat, transkript }
  }

  if (mål === 'projekt') {
    const resultat = await skapaProjektFran(dataDir, titel, data?.projekt ?? {}, { användare })
    return { ...resultat, transkript }
  }

  const block = Array.isArray(data?.dokument?.block)
    ? data.dokument.block
    : Array.isArray(data?.block)
      ? data.block
      : []
  const dok = await skapaDokument(dataDir, { titel, block }, { författare: användare?.namn ?? null })
  return { app: 'dokument', id: dok.id, titel: dok.titel, transkript }
}

// Användaren kan låsa målet i AI-panelen i stället för att låta modellen
// gissa. Värdena är samma som normaliseraMål ger tillbaka.
export const AI_MÅL = Object.freeze([
  'dokument', 'ark', 'presentation', 'ritning',
  'kalender', 'uppgifter', 'mail', 'kontakt', 'projekt',
])

export async function tolkaOchSkapa(dataDir, text, {
  app = 'dokument',
  användare = null,
  mål = null,
} = {}) {
  const transkript = String(text ?? '').trim()
  if (!transkript) throw new Error('Ingen text att tolka')

  const valtMål = AI_MÅL.includes(mål) ? mål : null
  const meddelanden = [
    {
      role: 'system',
      content: `${systemprompt(dagensDatumKontext())}\nNuvarande app: ${app}.` +
        (valtMål
          ? `\nAnvändaren har själv valt målet "${valtMål}". Använd exakt det målet och svara med fälten för det, även om texten verkar passa något annat.`
          : ''),
    },
    { role: 'user', content: transkript },
  ]

  let svar
  try {
    svar = await chatta({
      meddelanden,
      format: { type: 'json_object' },
    })
  } catch (fel) {
    // Vissa leverantörer avvisar response_format. Schemat finns i
    // systemprompten, så ett försök utan räcker.
    if (!fel.provaUtanFormat) {
      throw fel
    }
    svar = await chatta({ meddelanden })
  }

  const data = extraheraJson(svar.text)
  data.__appHint = app
  if (valtMål) data.mål = valtMål
  const resultat = await skapaFranData(dataDir, data, transkript, { användare })
  return { ...resultat, modell: svar.modell }
}
