// Projektets läge: hur många uppgifter som är klara, hur stor del av arbetet
// som är gjort, vad som är försenat och när planen tar slut. Rena funktioner
// utan DOM, så att både redigeraren, projektlistan på servern och testerna
// kan räkna på samma sätt.

const DAG_MS = 24 * 60 * 60 * 1000
const DATUM = /^\d{4}-\d{2}-\d{2}$/

function ärDatum(värde) {
  return typeof värde === 'string' && DATUM.test(värde)
}

function dagar(uppgift) {
  if (!ärDatum(uppgift.start) || !ärDatum(uppgift.slut)) return 1
  const längd = Math.round((Date.parse(`${uppgift.slut}T00:00:00Z`) - Date.parse(`${uppgift.start}T00:00:00Z`)) / DAG_MS) + 1
  return Number.isFinite(längd) && längd > 0 ? längd : 1
}

function andel(uppgift) {
  if (uppgift.status === 'klar') return 100
  const värde = Number(uppgift.framsteg)
  return Number.isFinite(värde) ? Math.min(100, Math.max(0, värde)) : 0
}

export function idagIso(nu = new Date()) {
  return `${nu.getFullYear()}-${String(nu.getMonth() + 1).padStart(2, '0')}-${String(nu.getDate()).padStart(2, '0')}`
}

// Försenad = slutdatumet har passerat utan att uppgiften är klar. Samma dag
// som slutdatumet räknas inte: då pågår sista dagen fortfarande.
export function ärFörsenad(uppgift, idag = idagIso()) {
  return Boolean(uppgift) && uppgift.status !== 'klar' && ärDatum(uppgift.slut) && uppgift.slut < idag
}

// Framsteget vägs efter uppgifternas längd i dagar: en klar tvåveckorsuppgift
// betyder mer för helheten än en klar endagsuppgift.
export function projektläge(uppgifter, idag = idagIso()) {
  const lista = Array.isArray(uppgifter) ? uppgifter : []
  let klara = 0
  let forsenade = 0
  let vikt = 0
  let gjort = 0
  let start = null
  let slut = null
  for (const post of lista) {
    const u = post && typeof post === 'object' ? post : {}
    if (u.status === 'klar') klara += 1
    if (ärFörsenad(u, idag)) forsenade += 1
    const längd = dagar(u)
    vikt += längd
    gjort += längd * andel(u)
    if (ärDatum(u.start) && (start === null || u.start < start)) start = u.start
    if (ärDatum(u.slut) && (slut === null || u.slut > slut)) slut = u.slut
  }
  return {
    antal: lista.length,
    klara,
    forsenade,
    framsteg: vikt ? Math.round(gjort / vikt) : 0,
    start,
    slut,
  }
}

export function datumtext(iso) {
  if (!ärDatum(iso)) return ''
  const [år, månad, dag] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(år, månad - 1, dag))
}

export function lägestext(läge) {
  if (!läge?.antal) return ''
  const delar = [`${läge.klara} av ${läge.antal} klara`, `${läge.framsteg} %`]
  if (läge.forsenade) delar.push(läge.forsenade === 1 ? '1 försenad' : `${läge.forsenade} försenade`)
  if (läge.slut) delar.push(`slutar ${datumtext(läge.slut)}`)
  return delar.join(' · ')
}
