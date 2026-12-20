// Mötesrum. I den här fasen lagras bara metadata och chatt; WebRTC och
// signalering byggs ovanpå samma rum i Meet-fasen.

import { join } from 'node:path'
import {
  giltigtId,
  lasJson,
  listaJson,
  nuIso,
  saneraEnkelText,
  saneraText,
  serialisera,
  skapaId,
  skrivJson,
} from './lagring.mjs'

function fel(status, meddelande) {
  throw Object.assign(new Error(meddelande), { status })
}

export function mötesMapp(dataDir) {
  return join(dataDir, 'moten')
}

function saneraRum(indata, { id, skapad, andrad, skapadAv = null }) {
  const namn = saneraEnkelText(indata?.namn, 160) || 'Möte'
  return {
    id,
    typ: 'mote',
    namn,
    skapadAv: skapadAv ?? indata?.skapadAv ?? null,
    chatt: Array.isArray(indata?.chatt) ? indata.chatt.slice(-500) : [],
    omrostningar: Array.isArray(indata?.omrostningar) ? indata.omrostningar.slice(-20) : [],
    version: 1,
    skapad,
    andrad,
  }
}

// Det som får lämna servern utan att man är insläppt i rummet. Chatten och
// omröstningarna hör till mötet och skickas bara i händelseströmmen.
export function publiktRum(rum) {
  if (!rum) return null
  return {
    id: rum.id,
    typ: 'mote',
    namn: rum.namn,
    skapadAv: rum.skapadAv ?? null,
    version: rum.version,
    skapad: rum.skapad,
    andrad: rum.andrad,
  }
}

export async function listaRum(dataDir, { antal = 20 } = {}) {
  const poster = await listaJson(mötesMapp(dataDir))
  return poster
    .filter((post) => post.typ === 'mote' && giltigtId(post.id))
    .sort((a, b) => String(b.andrad).localeCompare(String(a.andrad)))
    .slice(0, Math.max(1, Math.min(100, antal)))
}

export async function lasRum(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(join(mötesMapp(dataDir), `${id}.json`))
  return post?.typ === 'mote' ? post : null
}

export async function skapaRum(dataDir, {
  namn = 'Möte',
  skapadAv = null,
} = {}) {
  return serialisera('mote-skapande', async () => {
    const nu = nuIso()
    const rum = saneraRum({ namn }, {
      id: skapaId(),
      skapad: nu,
      andrad: nu,
      skapadAv,
    })
    await skrivJson(join(mötesMapp(dataDir), `${rum.id}.json`), rum)
    return rum
  })
}

export async function sparaRum(dataDir, rum) {
  return serialisera(`mote:${rum.id}`, async () => {
    const befintlig = await lasRum(dataDir, rum.id)
    if (!befintlig) fel(404, 'Mötet finns inte')
    const uppdaterad = {
      ...befintlig,
      namn: saneraEnkelText(rum.namn, 160) || befintlig.namn,
      version: befintlig.version + 1,
      andrad: nuIso(),
    }
    await skrivJson(join(mötesMapp(dataDir), `${rum.id}.json`), uppdaterad)
    return uppdaterad
  })
}

function saneraChattBilaga(post) {
  if (!post || !giltigtId(post.id)) return null
  return {
    id: post.id,
    namn: saneraEnkelText(post.namn, 200) || 'Fil',
    mime: typeof post.mime === 'string' ? post.mime.slice(0, 100) : '',
  }
}

export function saneraChattmeddelande(indata, { av = null } = {}) {
  const bilaga = saneraChattBilaga(indata?.bilaga)
  const text = saneraText(indata?.text, 2000).trim()
  if (!text && !bilaga) fel(400, 'Tomt meddelande')
  return {
    id: skapaId(),
    av: av ? { id: av.id, namn: av.namn } : null,
    text,
    bilaga,
    tid: nuIso(),
  }
}

// --- Runtime för anslutna rum --------------------------------------
// Deltagare och SSE-strömmar lever bara i minnet. Chatten sparas i rummets
// JSON-fil så att den finns kvar efter en omstart.

const aktiva = new Map()

function sse(res, händelse, data) {
  res.write(`event: ${händelse}\ndata: ${JSON.stringify(data)}\n\n`)
}

function deltagareLista(rum) {
  return [...rum.deltagare.values()].map((post) => ({
    id: post.id,
    anvandareId: post.anvandareId,
    namn: post.namn,
    initialer: post.initialer,
    farg: post.farg,
    kamera: post.kamera,
    mikrofon: post.mikrofon,
    skarm: post.skarm,
    handUppe: post.handUppe ?? false,
    handSedan: post.handUppe ? post.handSedan ?? null : null,
    anslutenSedan: post.anslutenSedan,
  }))
}

function broadcast(rum, händelse, data, { utom = null } = {}) {
  for (const post of rum.deltagare.values()) {
    if (post.id === utom) continue
    try {
      sse(post.svar, händelse, data)
    } catch {
      // En stängd anslutning städas via close-händelsen.
    }
  }
}

function runtime(id) {
  let rum = aktiva.get(id)
  if (!rum) {
    rum = {
      deltagare: new Map(),
      chattTider: new Map(),
      vantande: new Map(),
      gränser: new Map(),
      återanslutning: new Map(),
      vardfrist: null,
    }
    aktiva.set(id, rum)
  }
  return rum
}

function vantandeLista(rum) {
  return [...rum.vantande.values()].map((post) => ({
    id: post.id,
    namn: post.namn,
    initialer: post.initialer,
    farg: post.farg,
  }))
}

// Väntlistan rör bara värden. Övriga deltagare ska inte se vilka som väntar.
function skickaVäntlista(rum) {
  const vantande = vantandeLista(rum)
  for (const post of rum.deltagare.values()) {
    if (!rum.skapadAv || post.anvandareId !== rum.skapadAv) continue
    try {
      sse(post.svar, 'vantande', { vantande })
    } catch {
      // Stängs av close-hanteraren.
    }
  }
}

// Så länge får värdens ström vara bruten (nätavbrott, omladdning) innan de
// som väntar släpps in av sig själva.
const VÄRDFRIST_MS = 15_000
let värdfrist = VÄRDFRIST_MS

export function sättVärdfrist(ms = VÄRDFRIST_MS) {
  värdfrist = ms
}

function värdÄrAnsluten(rum, skapadAv) {
  if (!skapadAv) return false
  for (const post of rum.deltagare.values()) {
    if (post.anvandareId === skapadAv) return true
  }
  return false
}

export function aktivaDeltagare(id) {
  const rum = aktiva.get(id)
  return rum ? deltagareLista(rum) : []
}

// Är kontot insläppt i mötet just nu? Den som väntar på att bli insläppt,
// och den som aldrig anslutit, räknas inte.
export function ärInsläppt(id, anvandareId) {
  if (!anvandareId) return false
  const rum = aktiva.get(id)
  if (!rum) return false
  for (const post of rum.deltagare.values()) {
    if (post.anvandareId === anvandareId) return true
  }
  return false
}

export function kontrolleraMötesklient(id, klientId, anvandare) {
  const rum = aktiva.get(id)
  const post = rum?.deltagare.get(klientId) ?? rum?.vantande.get(klientId)
  if (post && post.anvandareId !== (anvandare?.id ?? null)) {
    fel(403, 'Mötesanslutningen tillhör ett annat konto')
  }
}

export async function anslutRum(dataDir, id, {
  klientId,
  anvandare,
  kamera = false,
  mikrofon = false,
  skarm = false,
  svar,
}) {
  const metadata = await lasRum(dataDir, id)
  if (!metadata) fel(404, 'Mötet finns inte')
  if (!giltigtId(klientId)) fel(400, 'Ogiltigt klient-id')
  if (svar.destroyed) return
  kontrolleraMötesklient(id, klientId, anvandare)
  const rum = runtime(id)
  rum.skapadAv ??= metadata.skapadAv ?? null
  rum.dataDir = dataDir
  const befintlig = rum.deltagare.get(klientId) ?? rum.vantande.get(klientId)
  const konto = anvandare?.id
  const frist = rum.återanslutning.get(konto)
  const redanGodkänd = ärInsläppt(id, konto) || Boolean(frist)
  if (frist) {
    clearTimeout(frist.timer)
    rum.återanslutning.delete(konto)
  }
  if (befintlig) {
    rum.vantande.delete(klientId)
    const varMed = rum.deltagare.delete(klientId)
    try {
      befintlig.svar.end()
    } catch {
      // Redan stängd.
    }
    // Klienten har stängt sina videoanslutningar före återanslutningen. De
    // andra måste göra detsamma, annars möter ett nytt erbjudande en gammal
    // anslutning och bilden kommer aldrig tillbaka.
    if (varMed) broadcast(rum, 'deltagare', { deltagare: deltagareLista(rum) })
  }

  // Väntrum: bara aktivt om mötet har en värd OCH värden redan är ansluten
  // OCH det inte är värden själv som försöker gå med (värden går alltid
  // direkt in). Annars går alla med direkt precis som tidigare — rör inte
  // det beteendet.
  const ärVärden = Boolean(metadata.skapadAv) && anvandare?.id === metadata.skapadAv
  if (ärVärden && rum.vardfrist) {
    clearTimeout(rum.vardfrist)
    rum.vardfrist = null
  }
  const värdenNära = värdÄrAnsluten(rum, metadata.skapadAv) || Boolean(rum.vardfrist)
  if (metadata.skapadAv && !ärVärden && !redanGodkänd && värdenNära) {
    const väntare = {
      id: klientId,
      anvandareId: anvandare?.id ?? null,
      namn: anvandare?.namn ?? 'Gäst',
      initialer: anvandare?.initialer ?? '?',
      farg: anvandare?.farg ?? '#1a73e8',
      svar,
    }
    rum.vantande.set(klientId, väntare)
    sse(svar, 'vantar', { klientId })
    skickaVäntlista(rum)
    return väntare
  }

  const deltagare = {
    id: klientId,
    anvandareId: anvandare?.id ?? null,
    namn: anvandare?.namn ?? 'Gäst',
    initialer: anvandare?.initialer ?? '?',
    farg: anvandare?.farg ?? '#1a73e8',
    kamera: kamera === true,
    mikrofon: mikrofon === true,
    skarm: skarm === true,
    handUppe: false,
    anslutenSedan: nuIso(),
    svar,
  }
  rum.deltagare.set(klientId, deltagare)
  sse(svar, 'valkommen', {
    klientId,
    rum: { id: metadata.id, namn: metadata.namn },
    deltagare: deltagareLista(rum),
    chatt: (metadata.chatt ?? []).slice(-200),
    omrostningar: omröstningarFör(metadata, deltagare.anvandareId),
    vantande: ärVärden ? vantandeLista(rum) : undefined,
  })
  // Den nya deltagaren har redan listan i välkomsten; övriga behöver bara
  // uppdateringen.
  broadcast(rum, 'deltagare', { deltagare: deltagareLista(rum) }, { utom: klientId })
  return deltagare
}

async function kontrolleraVärd(dataDir, id, rum, fran) {
  const post = rum.deltagare.get(fran)
  if (!post) fel(410, 'Deltagaren är inte ansluten')
  const metadata = await lasRum(dataDir, id)
  if (!metadata) fel(404, 'Mötet finns inte')
  if (!metadata.skapadAv || post.anvandareId !== metadata.skapadAv) {
    fel(403, 'Bara mötesvärden kan göra det här')
  }
}

function insläpptData(rum, metadata, deltagare) {
  return {
    klientId: deltagare.id,
    rum: metadata ? { id: metadata.id, namn: metadata.namn } : undefined,
    deltagare: deltagareLista(rum),
    chatt: (metadata?.chatt ?? []).slice(-200),
    omrostningar: metadata ? omröstningarFör(metadata, deltagare.anvandareId) : [],
  }
}

export async function släppIn(dataDir, id, { fran, till } = {}) {
  const rum = aktiva.get(id)
  if (!rum) fel(410, 'Ingen är ansluten')
  await kontrolleraVärd(dataDir, id, rum, fran)
  const väntare = rum.vantande.get(till)
  if (!väntare) fel(404, 'Ingen väntar med det id:t')
  rum.vantande.delete(till)
  const { svar, ...resten } = väntare
  const deltagare = {
    ...resten,
    kamera: false,
    mikrofon: false,
    skarm: false,
    handUppe: false,
    anslutenSedan: nuIso(),
    svar,
  }
  rum.deltagare.set(till, deltagare)
  const metadata = await lasRum(dataDir, id)
  sse(svar, 'insläppt', insläpptData(rum, metadata, deltagare))
  broadcast(rum, 'deltagare', { deltagare: deltagareLista(rum) }, { utom: till })
  skickaVäntlista(rum)
  return deltagareLista(rum)
}

export async function nekaTillträde(dataDir, id, { fran, till } = {}) {
  const rum = aktiva.get(id)
  if (!rum) fel(410, 'Ingen är ansluten')
  await kontrolleraVärd(dataDir, id, rum, fran)
  const väntare = rum.vantande.get(till)
  if (!väntare) fel(404, 'Ingen väntar med det id:t')
  rum.vantande.delete(till)
  try {
    sse(väntare.svar, 'nekad', {})
    väntare.svar.end()
  } catch {
    // Redan stängd.
  }
  skickaVäntlista(rum)
  return true
}

export function kopplaBort(id, klientId, svar, { frist = Boolean(svar) } = {}) {
  const rum = aktiva.get(id)
  if (!rum) return
  // En ersatt ström kan stängas efter att nästa redan har anslutit.
  const aktuell = rum.deltagare.get(klientId) ?? rum.vantande.get(klientId)
  if (!aktuell || (svar && aktuell.svar !== svar)) return
  if (rum.vantande.delete(klientId)) skickaVäntlista(rum)
  const post = rum.deltagare.get(klientId)
  const värdLämnar = Boolean(rum.skapadAv) && post?.anvandareId === rum.skapadAv
  rum.deltagare.delete(klientId)
  // Bara sista flikens nätavbrott ger en kort frist. Spara vilken klient
  // det var, eftersom ett uttryckligt avsked kan nå oss efter strömmens slut.
  const konto = post?.anvandareId
  if (frist && värdfrist > 0 && konto && !värdLämnar && !ärInsläppt(id, konto)) {
    const timer = setTimeout(() => rum.återanslutning.delete(konto), värdfrist)
    timer.unref()
    rum.återanslutning.set(konto, { klientId, timer })
  }
  rum.chattTider.delete(klientId)
  rum.reaktionTider?.delete(klientId)
  broadcast(rum, 'deltagare', { deltagare: deltagareLista(rum) })

  // Väntrummet är bara meningsfullt medan värden är ansluten (se anslutRum).
  // Lämnar värden utan att släppa in eller neka de väntande skulle de annars
  // fastna. Ett uttryckligt Lämna släpper in dem direkt. En bruten ström kan
  // vara ett nätavbrott eller en omladdning: då får värden en frist att komma
  // tillbaka innan dörren öppnas.
  // Under fristen får även nya gäster vänta, också om ingen väntade när
  // strömmen bröts.
  if (värdLämnar && !värdÄrAnsluten(rum, rum.skapadAv)) {
    clearTimeout(rum.vardfrist)
    rum.vardfrist = null
    if (frist && värdfrist > 0) {
      rum.vardfrist = setTimeout(() => {
        rum.vardfrist = null
        if (aktiva.get(id) !== rum) return
        if (!värdÄrAnsluten(rum, rum.skapadAv) && rum.vantande.size) släppInAllaVäntande(rum, id)
        städaRum(id, rum)
      }, värdfrist)
      rum.vardfrist.unref?.()
    } else if (rum.vantande.size) {
      släppInAllaVäntande(rum, id)
    }
  }
  städaRum(id, rum)
}

function städaRum(id, rum) {
  if (rum.deltagare.size || rum.vantande.size || rum.vardfrist || aktiva.get(id) !== rum) return
  for (const { timer } of rum.återanslutning.values()) clearTimeout(timer)
  for (const { timer } of rum.gränser.values()) clearTimeout(timer)
  aktiva.delete(id)
}

function släppInAllaVäntande(rum, id) {
  const nya = []
  for (const [vid, väntare] of [...rum.vantande]) {
    rum.vantande.delete(vid)
    const { svar, ...resten } = väntare
    const ny = {
      ...resten,
      kamera: false,
      mikrofon: false,
      skarm: false,
      handUppe: false,
      anslutenSedan: nuIso(),
      svar,
    }
    rum.deltagare.set(vid, ny)
    nya.push(ny)
  }
  const skicka = (metadata) => {
    for (const ny of nya) {
      if (rum.deltagare.get(ny.id) !== ny) continue
      try {
        sse(ny.svar, 'insläppt', insläpptData(rum, metadata, ny))
      } catch {
        // Redan stängd.
      }
    }
  }
  // Deltagarlistan går ut direkt. Chatthistoriken kräver en läsning från disk
  // och följer med när den är klar.
  if (rum.dataDir) {
    lasRum(rum.dataDir, id).then(skicka, () => skicka(null))
  } else {
    skicka(null)
  }
  broadcast(rum, 'deltagare', { deltagare: deltagareLista(rum) })
}

// Glidande tidsfönster per konto och rum, även över flikbyten. ICE-kandidater
// kommer i skurar. Stora signaler förbrukar flera platser i samma fönster.
function begränsa(rum, post, typ, tak, period, kostnad = 1) {
  const nyckel = typ + ':' + (post.anvandareId ?? post.id)
  const nu = Date.now()
  const förra = rum.gränser.get(nyckel)
  const tider = förra?.tider.filter(tid => nu - tid < period) ?? []
  if (tider.length + kostnad > tak) fel(429, 'För många försök, vänta en stund')
  for (let i = 0; i < kostnad; i++) tider.push(nu)
  clearTimeout(förra?.timer)
  const timer = setTimeout(() => rum.gränser.delete(nyckel), period)
  timer.unref()
  rum.gränser.set(nyckel, { tider, timer })
}

export function uppdateraMedia(id, { fran, kamera, mikrofon, skarm, handUppe }) {
  const rum = aktiva.get(id)
  if (!rum) fel(410, 'Ingen är ansluten')
  const post = rum.deltagare.get(fran)
  if (!post) fel(410, 'Deltagaren är inte ansluten')
  begränsa(rum, post, 'media', 20, 10_000)
  if (typeof kamera === 'boolean') post.kamera = kamera
  if (typeof mikrofon === 'boolean') post.mikrofon = mikrofon
  if (typeof skarm === 'boolean') post.skarm = skarm
  if (typeof handUppe === 'boolean' && handUppe !== post.handUppe) {
    post.handUppe = handUppe
    // Talkön: den som räckte upp handen först står först.
    post.handSedan = handUppe ? Date.now() : null
  }
  broadcast(rum, 'deltagare', { deltagare: deltagareLista(rum) })
  return deltagareLista(rum)
}

export function signalera(dataDir, id, { fran, till, typ, data } = {}) {
  const rum = aktiva.get(id)
  if (!rum) fel(410, 'Ingen är ansluten')
  if (!rum.deltagare.has(fran)) fel(410, 'Deltagaren är inte ansluten')
  if (!rum.deltagare.has(till)) fel(410, 'Mottagaren är inte ansluten')
  if (!['erbjudande', 'svar', 'kandidat'].includes(typ)) fel(400, 'Okänd signaltyp')
  const text = JSON.stringify(data ?? null)
  if (text.length > 64 * 1024) fel(413, 'Signalen är för stor')
  begränsa(rum, rum.deltagare.get(fran), 'signal', 80, 10_000, Math.ceil(Buffer.byteLength(text) / 8192))
  sse(rum.deltagare.get(till).svar, 'signal', { fran, typ, data })
  return true
}

export async function skickaChatt(dataDir, id, { fran, text, bilaga, anvandare } = {}) {
  const rum = aktiva.get(id)
  if (!rum) fel(410, 'Ingen är ansluten')
  const post = rum.deltagare.get(fran)
  if (!post) fel(410, 'Deltagaren är inte ansluten')
  const nu = Date.now()
  const tider = (rum.chattTider.get(fran) ?? []).filter((tid) => nu - tid < 60_000)
  if (tider.length >= 30) fel(429, 'För många meddelanden')
  tider.push(nu)
  rum.chattTider.set(fran, tider)

  const meddelande = saneraChattmeddelande({ text, bilaga }, {
    av: anvandare ? { id: anvandare.id, namn: anvandare.namn } : { id: post.anvandareId, namn: post.namn },
  })
  await serialisera(`mote:${id}`, async () => {
    const metadata = await lasRum(dataDir, id)
    if (!metadata) fel(404, 'Mötet finns inte')
    metadata.chatt = [...(metadata.chatt ?? []), meddelande].slice(-500)
    await skrivJson(join(mötesMapp(dataDir), `${id}.json`), {
      ...metadata,
      andrad: nuIso(),
    })
  })
  broadcast(rum, 'chatt', { meddelande })
  return meddelande
}

// --- Omröstningar ---------------------------------------------------
// En omröstning hör till rummet och sparas i dess fil, så att resultatet
// finns kvar efter mötet. En röst per konto; den går att ändra tills
// omröstningen avslutas. Vem som röstat på vad lämnar aldrig servern.

function omröstningVy(post, anvandareId) {
  const roster = post.roster ?? {}
  const antal = new Map(post.alternativ.map((alt) => [alt.id, 0]))
  for (const val of Object.values(roster)) {
    for (const id of val) if (antal.has(id)) antal.set(id, antal.get(id) + 1)
  }
  return {
    id: post.id,
    fraga: post.fraga,
    flerval: post.flerval === true,
    alternativ: post.alternativ.map((alt) => ({ id: alt.id, text: alt.text, antal: antal.get(alt.id) })),
    rostande: Object.keys(roster).length,
    minRost: anvandareId ? roster[anvandareId] ?? [] : [],
    skapadAv: post.skapadAv ?? null,
    skapad: post.skapad,
    avslutad: post.avslutad ?? null,
  }
}

function omröstningarFör(metadata, anvandareId) {
  return (metadata.omrostningar ?? []).map((post) => omröstningVy(post, anvandareId))
}

function skickaOmröstning(rum, post) {
  for (const deltagare of rum.deltagare.values()) {
    try {
      sse(deltagare.svar, 'omrostning', { omrostning: omröstningVy(post, deltagare.anvandareId) })
    } catch {
      // Stängs av close-hanteraren.
    }
  }
}

function deltagareEllerFel(id, fran) {
  const rum = aktiva.get(id)
  if (!rum) fel(410, 'Ingen är ansluten')
  const post = rum.deltagare.get(fran)
  if (!post) fel(410, 'Deltagaren är inte ansluten')
  return { rum, post }
}

async function ändraRumsfil(dataDir, id, ändra) {
  return serialisera(`mote:${id}`, async () => {
    const metadata = await lasRum(dataDir, id)
    if (!metadata) fel(404, 'Mötet finns inte')
    const resultat = await ändra(metadata)
    await skrivJson(join(mötesMapp(dataDir), `${id}.json`), { ...metadata, andrad: nuIso() })
    return resultat
  })
}

export async function skapaOmröstning(dataDir, id, { fran, fraga, alternativ, flerval, anvandare } = {}) {
  const { rum, post } = deltagareEllerFel(id, fran)
  begränsa(rum, post, 'omrostning', 6, 60_000)
  const text = saneraEnkelText(fraga, 200)
  if (!text) fel(400, 'Skriv en fråga')
  const val = (Array.isArray(alternativ) ? alternativ : [])
    .map((alt) => saneraEnkelText(alt, 100))
    .filter(Boolean)
  if (val.length < 2) fel(400, 'Ange minst två alternativ')
  if (val.length > 8) fel(400, 'Högst åtta alternativ')
  if (new Set(val.map((alt) => alt.toLocaleLowerCase('sv'))).size !== val.length) {
    fel(400, 'Två alternativ är likadana')
  }
  const ny = {
    id: skapaId(),
    fraga: text,
    flerval: flerval === true,
    alternativ: val.map((alt) => ({ id: skapaId(), text: alt })),
    roster: {},
    skapadAv: { id: anvandare?.id ?? post.anvandareId, namn: anvandare?.namn ?? post.namn },
    skapad: nuIso(),
    avslutad: null,
  }
  await ändraRumsfil(dataDir, id, (metadata) => {
    const pågående = (metadata.omrostningar ?? []).filter((p) => !p.avslutad)
    if (pågående.length >= 3) fel(409, 'Avsluta en omröstning innan du startar en ny')
    metadata.omrostningar = [...(metadata.omrostningar ?? []), ny].slice(-20)
  })
  skickaOmröstning(rum, ny)
  return omröstningVy(ny, ny.skapadAv.id)
}

export async function rösta(dataDir, id, { fran, omrostning, val, anvandare } = {}) {
  const { rum, post } = deltagareEllerFel(id, fran)
  const konto = anvandare?.id ?? post.anvandareId
  if (!konto) fel(403, 'Röstning kräver ett konto')
  begränsa(rum, post, 'rosta', 15, 10_000)
  const valda = [...new Set(Array.isArray(val) ? val : [val])].filter((v) => typeof v === 'string')
  const uppdaterad = await ändraRumsfil(dataDir, id, (metadata) => {
    const mål = (metadata.omrostningar ?? []).find((p) => p.id === omrostning)
    if (!mål) fel(404, 'Omröstningen finns inte')
    if (mål.avslutad) fel(409, 'Omröstningen är avslutad')
    const giltiga = new Set(mål.alternativ.map((alt) => alt.id))
    if (valda.some((v) => !giltiga.has(v))) fel(400, 'Okänt alternativ')
    if (!mål.flerval && valda.length > 1) fel(400, 'Välj ett alternativ')
    mål.roster ??= {}
    if (valda.length) mål.roster[konto] = valda
    else delete mål.roster[konto]
    return mål
  })
  skickaOmröstning(rum, uppdaterad)
  return omröstningVy(uppdaterad, konto)
}

export async function avslutaOmröstning(dataDir, id, { fran, omrostning, anvandare } = {}) {
  const { rum, post } = deltagareEllerFel(id, fran)
  const konto = anvandare?.id ?? post.anvandareId
  let meddelande = null
  const uppdaterad = await ändraRumsfil(dataDir, id, (metadata) => {
    const mål = (metadata.omrostningar ?? []).find((p) => p.id === omrostning)
    if (!mål) fel(404, 'Omröstningen finns inte')
    if (mål.avslutad) fel(409, 'Omröstningen är redan avslutad')
    if (konto !== mål.skapadAv?.id && konto !== metadata.skapadAv) {
      fel(403, 'Bara den som startade omröstningen eller mötesvärden kan avsluta den')
    }
    mål.avslutad = nuIso()
    // Resultatet läggs i chatten så att det följer med i mötesanteckningarna.
    const vy = omröstningVy(mål, null)
    meddelande = {
      id: skapaId(),
      av: { id: konto, namn: anvandare?.namn ?? post.namn },
      text: `Omröstning: ${vy.fraga} — ${vy.alternativ.map((alt) => `${alt.text}: ${alt.antal}`).join(', ')} ` +
        `(${vy.rostande} röstande)`,
      bilaga: null,
      tid: nuIso(),
    }
    metadata.chatt = [...(metadata.chatt ?? []), meddelande].slice(-500)
    return mål
  })
  skickaOmröstning(rum, uppdaterad)
  broadcast(rum, 'chatt', { meddelande })
  return omröstningVy(uppdaterad, konto)
}

const REAKTIONER = new Set(['👍', '❤️', '😂', '👏', '🎉'])

export function skickaReaktion(id, { fran, emoji, anvandare } = {}) {
  const rum = aktiva.get(id)
  if (!rum) fel(410, 'Ingen är ansluten')
  const post = rum.deltagare.get(fran)
  if (!post) fel(410, 'Deltagaren är inte ansluten')
  if (!REAKTIONER.has(emoji)) fel(400, 'Okänd reaktion')
  const nu = Date.now()
  const tider = (rum.reaktionTider?.get(fran) ?? []).filter((tid) => nu - tid < 10_000)
  if (tider.length >= 10) fel(429, 'För många reaktioner')
  rum.reaktionTider ??= new Map()
  tider.push(nu)
  rum.reaktionTider.set(fran, tider)
  const av = anvandare ? { id: anvandare.id, namn: anvandare.namn } : { id: post.anvandareId, namn: post.namn }
  broadcast(rum, 'reaktion', { fran, av, emoji })
  return true
}

export async function tystaAlla(dataDir, id, { fran } = {}) {
  const rum = aktiva.get(id)
  if (!rum) fel(410, 'Ingen är ansluten')
  const post = rum.deltagare.get(fran)
  if (!post) fel(410, 'Deltagaren är inte ansluten')
  const metadata = await lasRum(dataDir, id)
  if (!metadata) fel(404, 'Mötet finns inte')
  if (!metadata.skapadAv || post.anvandareId !== metadata.skapadAv) {
    fel(403, 'Bara mötesvärden kan tysta alla')
  }
  broadcast(rum, 'tystaAlla', {}, { utom: fran })
  return true
}

// sidbyte: fliken stängs eller laddas om. Värden kan vara på väg tillbaka, så
// de som väntar får samma frist som vid en bruten ström.
export function lämnaRum(id, klientId, { sidbyte = false, anvandareId } = {}) {
  const rum = aktiva.get(id)
  const frist = rum?.återanslutning.get(anvandareId)
  if (!sidbyte && frist && frist.klientId === klientId) {
    clearTimeout(frist.timer)
    rum.återanslutning.delete(anvandareId)
  }
  kopplaBort(id, klientId, null, { frist: sidbyte })
}

export function skrivSSE(res, händelse, data) {
  sse(res, händelse, data)
}

export function skrivHeartbeat(res) {
  try {
    res.write(': ping\n\n')
  } catch {
    // Stängs av close-hanteraren.
  }
}
