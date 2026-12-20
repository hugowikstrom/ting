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
    version: 1,
    skapad,
    andrad,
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
      ...rum,
      id: befintlig.id,
      typ: 'mote',
      version: befintlig.version + 1,
      skapad: befintlig.skapad,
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
    rum = { deltagare: new Map(), chattTider: new Map(), vantande: new Map() }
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
  const befintlig = rum.deltagare.get(klientId) ?? rum.vantande.get(klientId)
  if (befintlig) {
    rum.vantande.delete(klientId)
    rum.deltagare.delete(klientId)
    try {
      befintlig.svar.end()
    } catch {
      // Redan stängd.
    }
  }

  // Väntrum: bara aktivt om mötet har en värd OCH värden redan är ansluten
  // OCH det inte är värden själv som försöker gå med (värden går alltid
  // direkt in). Annars går alla med direkt precis som tidigare — rör inte
  // det beteendet.
  const ärVärden = Boolean(metadata.skapadAv) && anvandare?.id === metadata.skapadAv
  if (metadata.skapadAv && !ärVärden && värdÄrAnsluten(rum, metadata.skapadAv)) {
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
    broadcast(rum, 'vantande', { vantande: vantandeLista(rum) })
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
  sse(svar, 'insläppt', { klientId: till, deltagare: deltagareLista(rum) })
  broadcast(rum, 'deltagare', { deltagare: deltagareLista(rum) }, { utom: till })
  broadcast(rum, 'vantande', { vantande: vantandeLista(rum) })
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
  broadcast(rum, 'vantande', { vantande: vantandeLista(rum) })
  return true
}

export function kopplaBort(id, klientId, svar) {
  const rum = aktiva.get(id)
  if (!rum) return
  // En ersatt ström kan stängas efter att nästa redan har anslutit.
  const aktuell = rum.deltagare.get(klientId) ?? rum.vantande.get(klientId)
  if (!aktuell || (svar && aktuell.svar !== svar)) return
  if (rum.vantande.delete(klientId)) {
    broadcast(rum, 'vantande', { vantande: vantandeLista(rum) })
  }
  const post = rum.deltagare.get(klientId)
  const värdLämnar = Boolean(rum.skapadAv) && post?.anvandareId === rum.skapadAv
  rum.deltagare.delete(klientId)
  broadcast(rum, 'deltagare', { deltagare: deltagareLista(rum) })

  // Väntrummet är bara meningsfullt medan värden är ansluten (se anslutRum).
  // Lämnar värden utan att släppa in/neka de väntande skulle de annars
  // fastna permanent — släpp in dem automatiskt istället, samma väg som en
  // riktig insläppning.
  if (värdLämnar && rum.vantande.size && !värdÄrAnsluten(rum, rum.skapadAv)) {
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
      try {
        sse(svar, 'insläppt', { klientId: vid, deltagare: deltagareLista(rum) })
      } catch {
        // Redan stängd.
      }
    }
    broadcast(rum, 'deltagare', { deltagare: deltagareLista(rum) })
    broadcast(rum, 'vantande', { vantande: [] })
  }

  if (!rum.deltagare.size && !rum.vantande.size) aktiva.delete(id)
}

export function uppdateraMedia(id, { fran, kamera, mikrofon, skarm, handUppe }) {
  const rum = aktiva.get(id)
  if (!rum) fel(410, 'Ingen är ansluten')
  const post = rum.deltagare.get(fran)
  if (!post) fel(410, 'Deltagaren är inte ansluten')
  if (typeof kamera === 'boolean') post.kamera = kamera
  if (typeof mikrofon === 'boolean') post.mikrofon = mikrofon
  if (typeof skarm === 'boolean') post.skarm = skarm
  if (typeof handUppe === 'boolean') post.handUppe = handUppe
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
  await serialisera(`mote-chatt:${id}`, async () => {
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

export function lämnaRum(id, klientId) {
  kopplaBort(id, klientId)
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
