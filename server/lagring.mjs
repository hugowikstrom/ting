import { filÄndrad } from './soksignal.mjs'
// Gemensam JSON-lagring för de nya kontorsapparna. Samma mönster som
// dokument/ark/presentation: en fil per objekt, atomisk skrivning och en
// kö per nyckel så att samtidiga sparningar inte korsar varandra.

import { chmod, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'

const köer = new Map()

export function skapaId() {
  return randomUUID()
}

export function nuIso() {
  return new Date().toISOString()
}

export function giltigtId(id) {
  return typeof id === 'string' && /^[a-z0-9-]{1,64}$/.test(id)
}

// Allmän JSON-läsning tillåter ofullständiga listor. För appdata kan
// ett tomt standardvärde däremot leda till att nästa sparning skriver
// över befintligt innehåll. Konton och enheter behåller tidigare beteende.
function appmapp(mapp) {
  return /(?:^|[/])(?:kontakter|mail|mail-forslag|kalender|moten|uppgifter[/](?:listor|uppgifter))$/.test(mapp)
}

function appfil(fil) {
  return appmapp(dirname(fil)) || /(?:^|[/])mail-(?:etikettfarger|filterregler|mallar|inkorg|larande)\.json$/.test(fil)
}

export async function lasJson(fil, standard = null) {
  try {
    return JSON.parse(await readFile(fil, 'utf8'))
  } catch (fel) {
    if (fel.code === 'ENOENT' || !appfil(fil)) return standard
    const meddelande = fel instanceof SyntaxError
      ? 'En datafil är skadad. Be administratören kontrollera filen och säkerhetskopian.'
      : 'Kunde inte läsa en datafil. Be administratören kontrollera lagringen.'
    throw Object.assign(new Error(meddelande, { cause: fel }), { status: 500, code: 'LASNING' })
  }
}

export async function skrivJson(fil, objekt) {
  await mkdir(dirname(fil), { recursive: true })
  const temp = `${fil}.${randomUUID()}.tmp`
  try {
    await writeFile(temp, `${JSON.stringify(objekt, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
      flush: true,
    })
    await rename(temp, fil)
    filÄndrad(fil)
  } catch (fel) {
    await rm(temp, { force: true }).catch(() => {})
    throw fel
  }
  // rename ärver temp-filens rättigheter, men chmod skyddar även filer som
  // skapats av en äldre version med vidöppna rättigheter.
  try {
    await chmod(fil, 0o600)
  } catch {
    // Filsystem utan stöd för chmod (t.ex. vissa nätmontage).
  }
}

export async function listaJson(mapp) {
  let namn
  try {
    namn = await readdir(mapp)
  } catch (fel) {
    if (fel.code === 'ENOENT' || !appmapp(mapp)) return []
    throw Object.assign(new Error('Kunde inte läsa mappen. Kontrollera lagringen.', { cause: fel }), { status: 500 })
  }
  const ut = []
  // Begränsa öppna filer och bevara ordningen från katalogen.
  const filer = namn.filter(fil => !fil.startsWith('.') && fil.endsWith('.json'))
  for (let i = 0; i < filer.length; i += 16) {
    const poster = await Promise.all(filer.slice(i, i + 16).map(fil => lasJson(join(mapp, fil))))
    for (const data of poster) {
      if (data && typeof data === 'object' && !Array.isArray(data)) ut.push(data)
    }
  }
  return ut
}

// Serialisera skrivningar per nyckel. En trasig operation får inte stoppa
// nästa; kön töms när den sista väntande operationen är klar.
export function serialisera(nyckel, fn) {
  const föregående = köer.get(nyckel) ?? Promise.resolve()
  const resultat = föregående.then(fn, fn)
  const säkrad = resultat.catch(() => {})
  köer.set(nyckel, säkrad)
  säkrad.finally(() => {
    if (köer.get(nyckel) === säkrad) köer.delete(nyckel)
  })
  return resultat
}

export function saneraText(varde, max = 100_000) {
  const text = (typeof varde === 'string' ? varde : String(varde ?? ''))
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  const tecken = [...text]
  return tecken.length > max ? tecken.slice(0, max).join('') : text
}

export function saneraEnkelText(varde, max = 200) {
  return saneraText(varde, max).trim()
}

export function normaliseraEpost(varde) {
  const epost = saneraText(varde, 254).trim().toLowerCase()
  if (!epost || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(epost)) return null
  return epost
}

export function saneraEpost(varde, standard = '') {
  return normaliseraEpost(varde) ?? standard
}

export function saneraFarg(varde, standard = '#1a73e8') {
  return typeof varde === 'string' && /^#[0-9a-f]{6}$/i.test(varde)
    ? varde.toLowerCase()
    : standard
}

export function arDatum(varde) {
  if (typeof varde !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(varde)) return false
  const [år, månad, dag] = varde.split('-').map(Number)
  const datum = new Date(år, månad - 1, dag, 12)
  return datum.getFullYear() === år &&
    datum.getMonth() === månad - 1 &&
    datum.getDate() === dag
}

export function arTid(varde) {
  return typeof varde === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(varde)
}

export function initialer(namn) {
  const delar = saneraEnkelText(namn, 120).normalize('NFC')
    .split(/\s+/)
    .map(del => del.replace(/[^\p{L}]/gu, ''))
    .filter(Boolean)
  if (!delar.length) return '?'
  if (delar.length === 1) return [...delar[0]].slice(0, 2).join('').toUpperCase()
  return `${[...delar[0]][0] ?? ''}${[...delar[delar.length - 1]][0] ?? ''}`.toUpperCase()
}

const FARGER = [
  '#1a73e8',
  '#188038',
  '#d93025',
  '#f29900',
  '#9334e6',
  '#007b83',
  '#e8710a',
  '#5f6368',
]

export function personfarg(seed) {
  const text = String(seed ?? '')
  let summa = 0
  for (const tecken of text) summa = (summa * 31 + tecken.codePointAt(0)) >>> 0
  return FARGER[summa % FARGER.length]
}

export function saneraEnum(varde, tillåtna, standard) {
  return tillåtna.includes(varde) ? varde : standard
}

const UPPREPNINGSTYPER = ['dag', 'vecka', 'manad', 'ar']

// Delad av kalender och uppgifter: ett enkelt återkommande-mönster utan
// undantag per instans (redigering/borttagning gäller hela serien).
export function saneraUpprepning(indata) {
  if (!UPPREPNINGSTYPER.includes(indata?.typ)) return null
  const intervall = Number.isFinite(Number(indata?.intervall)) && Number(indata.intervall) > 0
    ? Math.min(365, Math.floor(Number(indata.intervall)))
    : 1
  const slutDatum = arDatum(indata?.slutDatum) ? indata.slutDatum : null
  // Ankaret är seriens ursprungsdag. Det sätts av uppgifter.mjs och håller
  // månads- och årsserier kvar på rätt dag efter en kort månad.
  return {
    typ: indata.typ,
    intervall,
    slutDatum,
    ...(arDatum(indata?.ankare) ? { ankare: indata.ankare } : {}),
  }
}

const PÅMINNELSE_VAL = [0, 1, 2, 3, 7]

// Delad av kalender och uppgifter: ett enkelt "N dagar innan"-mönster (ingen
// klockslagsprecision — förfallodatum saknar tid i båda apparna).
export function saneraPåminnelse(indata) {
  const dagarInnan = Number(indata?.dagarInnan)
  if (!PÅMINNELSE_VAL.includes(dagarInnan)) return null
  return { dagarInnan }
}
