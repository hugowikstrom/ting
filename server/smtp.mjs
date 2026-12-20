// Minimal SMTP-klient utan externa beroenden — ting är medvetet ett
// nollberoende-projekt. Två lägen:
//
//   * okrypterat mot en lokal relä (Mailpit på 127.0.0.1:1025) — standard,
//     inget lämnar maskinen
//   * STARTTLS (587) eller direkt TLS (465) med inloggning mot en riktig
//     mejlserver, t.ex. smtp.gmail.com för en Google Workspace-brevlåda
//
// Inloggningsuppgifter skickas aldrig över en okrypterad anslutning till
// något annat än den egna maskinen.

import { createConnection } from 'node:net'
import { connect as tlsAnslut } from 'node:tls'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { join } from 'node:path'

import { createSign } from 'node:crypto'

const STANDARD_TIMEOUT_MS = 10_000
const LOKALA = ['127.0.0.1', 'localhost', '::1']

// Läser svar rad för rad. Ett SMTP-svar kan vara flerradigt ("250-…" tills
// sista raden "250 …") och flera svar kan komma i samma paket.
function skapaLäsare(socket) {
  let buffert = ''
  let väntande = null
  let fel = null
  const försök = () => {
    if (!väntande) return
    if (fel) {
      const { reject } = väntande
      väntande = null
      reject(fel)
      return
    }
    const rader = []
    let rest = buffert
    for (;;) {
      const slut = rest.indexOf('\r\n')
      if (slut < 0) return
      const rad = rest.slice(0, slut)
      rest = rest.slice(slut + 2)
      rader.push(rad)
      if (rad[3] !== '-') break
    }
    buffert = rest
    const { resolve } = väntande
    väntande = null
    resolve({ kod: Number(rader.at(-1).slice(0, 3)), text: rader.join('\n') })
  }
  const påData = (bit) => {
    buffert += bit.toString('utf8')
    försök()
  }
  const påFel = (orsak) => {
    fel = orsak instanceof Error ? orsak : new Error('SMTP-anslutningen bröts')
    försök()
  }
  socket.on('data', påData)
  socket.on('error', påFel)
  socket.on('close', () => påFel(new Error('SMTP-servern stängde anslutningen')))
  socket.on('timeout', () => påFel(new Error('SMTP-anslutningen tog för lång tid')))
  return {
    svar: () => new Promise((resolve, reject) => {
      väntande = { resolve, reject }
      försök()
    }),
    släpp: () => {
      socket.off('data', påData)
      socket.off('error', påFel)
      socket.removeAllListeners('close')
      socket.removeAllListeners('timeout')
      return buffert
    },
  }
}

function skriv(socket, rad) {
  return new Promise((resolve, reject) => {
    socket.write(`${rad}\r\n`, (fel) => (fel ? reject(fel) : resolve()))
  })
}

async function kommando(socket, läsare, rad, förväntad, vad = rad) {
  if (rad !== null) await skriv(socket, rad)
  const svar = await läsare.svar()
  if (svar.kod !== förväntad) {
    // Kommandot kan innehålla lösenord — felet nämner bara vad som gjordes.
    throw new Error(`SMTP nekade ${vad}: ${svar.text.replace(/\s+/g, ' ').slice(0, 300)}`)
  }
  return svar
}

function väntaPå(socket, händelse) {
  return new Promise((resolve, reject) => {
    socket.once(händelse, resolve)
    socket.once('error', reject)
    socket.once('timeout', () => reject(new Error('SMTP-anslutningen tog för lång tid')))
  })
}

// Ämnesrader och namn med å, ä, ö måste kodas (RFC 2047).
function kodatOrd(text) {
  return /^[\x20-\x7e]*$/.test(text)
    ? text
    : `=?UTF-8?B?${Buffer.from(text, 'utf8').toString('base64')}?=`
}

function utanRadbrytning(text) {
  return String(text ?? '').replace(/[\r\n]+/g, ' ').trim()
}

function adressDel(adress) {
  const ren = utanRadbrytning(adress)
  if (!/^[^\s@<>]+@[^\s@<>]+$/.test(ren)) throw new Error('Ogiltig e-postadress i utskicket')
  return ren
}

export function byggBrev({ från, frånNamn = '', till, ämne, text, värd = hostname() }) {
  const avsändare = adressDel(från)
  const kropp = Buffer.from(String(text ?? '').replace(/\r?\n/g, '\r\n'), 'utf8')
    .toString('base64').replace(/(.{76})/g, '$1\r\n')
  return [
    `From: ${frånNamn ? `${kodatOrd(utanRadbrytning(frånNamn))} <${avsändare}>` : avsändare}`,
    `To: ${adressDel(till)}`,
    `Subject: ${kodatOrd(utanRadbrytning(ämne))}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${randomBytes(16).toString('hex')}@${avsändare.split('@')[1] || värd}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    'Auto-Submitted: auto-generated',
    '',
    kropp,
  ].join('\r\n')
}

// Öppnar anslutningen, förhandlar kryptering och loggar in. Returnerar en
// socket redo för MAIL FROM.
async function öppna({ host, port, säker, användare, lösenord, timeout }) {
  // Avgörs innan något skickas: uppgifterna får inte ens riskera att gå i
  // klartext över nätet.
  if (användare && !säker && !LOKALA.includes(host)) {
    throw new Error('SMTP-inloggning kräver en krypterad anslutning (starttls eller tls)')
  }
  let socket = säker === 'tls'
    ? tlsAnslut({ host, port, servername: host })
    : createConnection({ host, port })
  socket.setTimeout(timeout)
  await väntaPå(socket, säker === 'tls' ? 'secureConnect' : 'connect')
  let läsare = skapaLäsare(socket)
  await kommando(socket, läsare, null, 220, 'anslutningen')
  let ehlo = await kommando(socket, läsare, `EHLO ${hostname() || 'ting.local'}`, 250, 'EHLO')

  if (säker === 'starttls') {
    await kommando(socket, läsare, 'STARTTLS', 220, 'STARTTLS')
    läsare.släpp()
    const krypterad = tlsAnslut({ socket, servername: host })
    krypterad.setTimeout(timeout)
    await väntaPå(krypterad, 'secureConnect')
    socket = krypterad
    läsare = skapaLäsare(socket)
    ehlo = await kommando(socket, läsare, `EHLO ${hostname() || 'ting.local'}`, 250, 'EHLO')
  }

  if (användare) {
    const plain = Buffer.from(`\0${användare}\0${lösenord ?? ''}`, 'utf8').toString('base64')
    await kommando(socket, läsare, `AUTH PLAIN ${plain}`, 235, 'inloggningen')
  }
  return { socket, läsare, ehlo: ehlo.text }
}

// Skickar ett textmail. Kastar vid fel istället för att svälja dem —
// anroparen avgör om ett misslyckat utskick ska vara ödesdigert.
export async function skickaMail({
  host,
  port = 1025,
  från,
  frånNamn = '',
  till,
  ämne,
  text,
  säker = false,
  användare = '',
  lösenord = '',
  timeout = STANDARD_TIMEOUT_MS,
}) {
  if (!host) throw new Error('SMTP-värd saknas')
  if (!från || !till) throw new Error('Avsändare och mottagare krävs')
  const brev = byggBrev({ från, frånNamn, till, ämne, text })

  let socket = null
  try {
    const anslutning = await öppna({ host, port, säker, användare, lösenord, timeout })
    socket = anslutning.socket
    const { läsare } = anslutning
    await kommando(socket, läsare, `MAIL FROM:<${adressDel(från)}>`, 250, 'avsändaren')
    await kommando(socket, läsare, `RCPT TO:<${adressDel(till)}>`, 250, 'mottagaren')
    await kommando(socket, läsare, 'DATA', 354, 'DATA')
    // Byte-stuffing: en rad som börjar med "." måste dubbleras, annars
    // tolkar servern den som slutmarkören.
    await skriv(socket, brev.replace(/\r\n\./g, '\r\n..'))
    await kommando(socket, läsare, '.', 250, 'brevet')
    await skriv(socket, 'QUIT').catch(() => {})
  } finally {
    socket?.destroy()
  }
}

// Provar anslutning, kryptering och (om uppgifter finns) inloggning utan att
// skicka något. Används av `node scripts/mejl.mjs prova`.
export async function provaAnslutning(inställning) {
  let socket = null
  try {
    const anslutning = await öppna({ timeout: STANDARD_TIMEOUT_MS, ...inställning })
    socket = anslutning.socket
    await skriv(socket, 'QUIT').catch(() => {})
    return { krypterad: Boolean(socket.encrypted), inloggad: Boolean(inställning.användare) }
  } finally {
    socket?.destroy()
  }
}

// Mejlinställningarna. Miljövariabler går först; annars läses
// ~/.config/ting/mejl.env (rättighet 600, utanför git) så att lösenordet kan
// läggas in utan att röra tjänstefilen. Utan någotdera gäller det lokala
// reläet på 1025, som fångar allt.
export function mejlInställningar(fil = join(homedir(), '.config', 'ting', 'mejl.env')) {
  const filen = {}
  try {
    // Tester ska aldrig styras av (eller mejla via) maskinens riktiga inställning.
    const iTest = arguments.length === 0 && (process.env.NODE_TEST_CONTEXT || process.env.TING_TEST_LAGE === '1')
    for (const rad of iTest ? [] : readFileSync(fil, 'utf8').split('\n')) {
      const i = rad.indexOf('=')
      if (i < 0 || rad.trim().startsWith('#')) continue
      filen[rad.slice(0, i).trim()] = rad.slice(i + 1).trim().replace(/^["']|["']$/g, '')
    }
  } catch {
    // Ingen fil — standardvärden gäller.
  }
  const läs = (namn, standard = '') => process.env[namn] ?? filen[namn] ?? standard
  const host = läs('TING_SMTP_HOST', '127.0.0.1')
  const googleNyckel = läs('TING_GOOGLE_NYCKEL')
  const port = Number(läs('TING_SMTP_PORT', '1025'))
  const säkerVal = läs('TING_SMTP_SAKER', port === 465 ? 'tls' : port === 587 ? 'starttls' : '')
  return {
    host,
    port,
    säker: ['tls', 'starttls'].includes(säkerVal) ? säkerVal : false,
    användare: läs('TING_SMTP_ANVANDARE'),
    lösenord: läs('TING_SMTP_LOSENORD'),
    från: läs('TING_SMTP_FRAN', 'proj@nattviken.com'),
    frånNamn: läs('TING_SMTP_NAMN', 'ting'),
    // Adressen som länkar i mejlen ska peka på, t.ex. https://ting.exempel.se.
    publikUrl: läs('TING_PUBLIK_URL').replace(/\/+$/, ''),
    // Vem som får skapa konto via inloggningslänk (av | domaner | oppen).
    registrering: läs('TING_REGISTRERING'),
    regDomäner: läs('TING_REG_DOMANER'),
    // Hash av kontorets lösenord (skapas med `node scripts/mejl.mjs klientlosen`).
    // Finns den måste en ny enhet ange lösenordet innan en länk mejlas.
    klientLösenHash: läs('TING_KLIENTLOSEN_HASH'),
    // Sökväg till en Google-tjänstekontonyckel med domänvid delegering. Finns
    // den skickas mejlen genom Gmail-API:t som avsändaradressen, utan lösenord.
    googleNyckel,
    // Sant när utskicken bara hamnar i den lokala testbrevlådan.
    fångas: !googleNyckel && LOKALA.includes(host) && port === 1025,
  }
}

// ---------- Gmail-API med tjänstekonto ----------
//
// Workspace-domäner kan låta ett tjänstekonto agera som en brevlåda. Då behövs
// inget lösenord: nyckelfilen signerar en kortlivad begäran och Google svarar
// med en åtkomsttoken som gäller en timme.

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const GMAIL_SKICKA_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send'
const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.compose'

const base64url = (data) => Buffer.from(data).toString('base64url')
let googleToken = { värde: '', för: '', gårUt: 0 }

async function googleSvar(svar, vad) {
  const text = await svar.text()
  if (svar.ok) return text ? JSON.parse(text) : {}
  let fel = `HTTP ${svar.status}`
  try {
    const j = JSON.parse(text)
    fel = j.error_description || j.error?.message || j.error || fel
  } catch {
    // Behåll statuskoden.
  }
  throw new Error(`${vad}: ${String(fel).slice(0, 200)}`)
}

export async function hämtaGoogleToken({ googleNyckel, från, timeout = STANDARD_TIMEOUT_MS, hämta = fetch }) {
  let nyckel
  try {
    nyckel = JSON.parse(readFileSync(googleNyckel, 'utf8'))
  } catch {
    throw new Error('Google-nyckeln gick inte att läsa (TING_GOOGLE_NYCKEL)')
  }
  if (!nyckel.client_email || !nyckel.private_key) throw new Error('Google-nyckeln saknar client_email eller private_key')
  const för = `${nyckel.client_email}:${från}`
  if (googleToken.för === för && Date.now() < googleToken.gårUt - 60_000) return googleToken.värde
  const nu = Math.floor(Date.now() / 1000)
  const osignerad = `${base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64url(
    JSON.stringify({ iss: nyckel.client_email, sub: från, scope: GMAIL_SCOPE, aud: GOOGLE_TOKEN_URL, iat: nu, exp: nu + 3600 }),
  )}`
  const signatur = createSign('RSA-SHA256').update(osignerad).sign(nyckel.private_key)
  const svar = await hämta(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${osignerad}.${base64url(signatur)}` }),
    signal: AbortSignal.timeout(timeout),
  })
  const j = await googleSvar(svar, 'Google nekade åtkomst')
  googleToken = { värde: j.access_token, för, gårUt: Date.now() + (Number(j.expires_in) || 3600) * 1000 }
  return googleToken.värde
}

export async function skickaViaGoogle({ googleNyckel, från, frånNamn, till, ämne, text, timeout = STANDARD_TIMEOUT_MS, hämta = fetch }) {
  const token = await hämtaGoogleToken({ googleNyckel, från, timeout, hämta })
  const svar = await hämta(GMAIL_SKICKA_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ raw: base64url(byggBrev({ från, frånNamn, till, ämne, text })) }),
    signal: AbortSignal.timeout(timeout),
  })
  await googleSvar(svar, 'Gmail tog inte emot brevet')
}

// En väg in för alla utskick: Gmail-API:t när en nyckel är angiven, annars SMTP.
export function skicka(inställning, brev) {
  if (inställning.googleNyckel) return skickaViaGoogle({ ...inställning, ...brev })
  return skickaMail({ ...inställning, ...brev })
}
