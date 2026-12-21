import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { resolve, sep, extname } from 'node:path'

export const MAX_KROPP = 2 * 1024 * 1024
export const MAX_KROPP_ARK = 8 * 1024 * 1024
export const MAX_KROPP_DOCX = 32 * 1024 * 1024

export const TYPER = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
}

export const SÄKERHETS_HUVUDEN = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  // Inventera tilldelningar i webbläsaren utan att blockera befintliga redigerare.
  'Content-Security-Policy-Report-Only': "require-trusted-types-for 'script'",
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'; manifest-src 'self'; worker-src 'self'",
}

// Vackra adresser som pekar på en fil i web/.
const ALIAS = {
  '/ark': 'ark.html',
  '/skrivbord': 'index.html',
  '/drive': 'drive.html',
  '/dokument': 'dokument.html',
  '/presentation': 'presentation.html',
  '/rita': 'rita.html',
  '/inloggning': 'inloggning.html',
  '/kontakter': 'kontakter.html',
  '/uppgifter': 'uppgifter.html',
  '/projekt': 'projekt.html',
  '/kalender': 'kalender.html',
  '/mail': 'mail.html',
  '/meet': 'meet.html',
  '/flytta': 'flytta.html',
  '/nytt': 'nytt.html',
  '/sakerhet': 'sakerhet.html',
}

export function svara(res, status, kropp, typ = 'application/json; charset=utf-8') {
  if (status === 204) {
    res.writeHead(status, SÄKERHETS_HUVUDEN)
    res.end()
    return
  }
  const data = typeof kropp === 'string' ? kropp : JSON.stringify(kropp)
  res.writeHead(status, {
    ...SÄKERHETS_HUVUDEN,
    'Content-Type': typ,
    'Content-Length': Buffer.byteLength(data),
  })
  res.end(data)
}

export async function lasKropp(req, max = MAX_KROPP) {
  const langd = Number(req.headers['content-length'] ?? 0)
  if (langd > max) {
    throw Object.assign(new Error('För stor förfrågan'), { status: 413 })
  }

  const bitar = []
  let storlek = 0
  let forStor = false
  for await (const bit of req) {
    storlek += bit.length
    if (storlek > max) {
      forStor = true
      continue
    }
    bitar.push(bit)
  }
  if (forStor) {
    throw Object.assign(new Error('För stor förfrågan'), { status: 413 })
  }
  return Buffer.concat(bitar).toString('utf8')
}

export async function lasRakropp(req, max) {
  const langd = Number(req.headers['content-length'] ?? 0)
  if (langd > max) {
    throw Object.assign(new Error('För stor förfrågan'), { status: 413 })
  }

  const bitar = []
  let storlek = 0
  let forStor = false
  for await (const bit of req) {
    storlek += bit.length
    if (storlek > max) {
      forStor = true
      continue
    }
    bitar.push(bit)
  }
  if (forStor) {
    throw Object.assign(new Error('För stor förfrågan'), { status: 413 })
  }
  return Buffer.concat(bitar)
}

export function giltigtId(id) {
  return /^[a-z0-9-]{1,64}$/.test(id)
}

// Tolkar ett Range-huvud enligt RFC 7233, ett intervall i taget. Returnerar
// null när inget intervall efterfrågas, { ogiltig: true } när det inte går att
// uppfylla, annars { start, slut, längd }.
export function tolkaRange(intervall, längd) {
  if (intervall === undefined || intervall === null || intervall === '') return null

  const traff = /^bytes=(\d*)-(\d*)$/.exec(String(intervall).trim())
  if (!traff) return { ogiltig: true }

  let start
  let slut
  if (traff[1] === '') {
    const antal = Number(traff[2])
    if (!Number.isInteger(antal) || antal <= 0) return { ogiltig: true }
    start = Math.max(0, längd - antal)
    slut = längd - 1
  } else {
    start = Number(traff[1])
    slut = traff[2] === '' ? längd - 1 : Math.min(Number(traff[2]), längd - 1)
  }

  if (
    !Number.isInteger(start) || !Number.isInteger(slut) ||
    start < 0 || start >= längd || slut < start
  ) {
    return { ogiltig: true }
  }
  return { start, slut, längd: slut - start + 1 }
}

export function dispositionHuvud(disposition, filnamn) {
  const rent = String(filnamn ?? '')
    .normalize('NFC')
    .replace(/[\r\n]/g, '')
    .replace(/[\\/"]/g, '-')
    .slice(0, 200) || 'fil'
  const ascii = rent.replace(/[^\x20-\x7E]/g, '_')
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(rent)}`
}

// Strömmar en fil med stöd för HEAD och ett Range-intervall. Används av Drive
// för nedladdningar; tjanaStatisk har samma semantik men filen i minnet.
export async function tjanaFilström(
  res,
  req,
  fil,
  { typ = 'application/octet-stream', filnamn = '', disposition = 'inline', cache = 'no-store' } = {},
) {
  let info
  try {
    info = await stat(fil)
  } catch (fel) {
    if (fel.code === 'ENOENT') return svara(res, 404, { fel: 'Filen finns inte' })
    throw fel
  }
  if (!info.isFile()) return svara(res, 404, { fel: 'Filen finns inte' })

  const längd = info.size
  const gemensamma = {
    ...SÄKERHETS_HUVUDEN,
    'Content-Type': typ,
    'Accept-Ranges': 'bytes',
    'Cache-Control': cache,
  }
  if (filnamn) gemensamma['Content-Disposition'] = dispositionHuvud(disposition, filnamn)

  const intervall = tolkaRange(req.headers.range, längd)
  if (intervall?.ogiltig) {
    res.writeHead(416, { ...gemensamma, 'Content-Range': `bytes */${längd}` })
    return res.end()
  }

  if (intervall) {
    res.writeHead(206, {
      ...gemensamma,
      'Content-Range': `bytes ${intervall.start}-${intervall.slut}/${längd}`,
      'Content-Length': intervall.längd,
    })
    if (req.method === 'HEAD') return res.end()
    return strömma(res, createReadStream(fil, { start: intervall.start, end: intervall.slut }))
  }

  res.writeHead(200, { ...gemensamma, 'Content-Length': längd })
  if (req.method === 'HEAD') return res.end()
  return strömma(res, createReadStream(fil))
}

function strömma(res, ström) {
  ström.on('error', () => res.destroy())
  ström.pipe(res)
}

export async function tjanaStatisk(res, req, webDir, stig, lokalt = false) {
  const relativ = ALIAS[stig] ?? (stig === '/' ? 'index.html' : stig.replace(/^\/+/, ''))

  if (relativ.split('/').some((del) => del.startsWith('.'))) {
    return svara(res, 404, { fel: 'Hittades inte' })
  }

  const hel = resolve(webDir, relativ)
  const grans = webDir.endsWith(sep) ? webDir : webDir + sep
  if (!hel.startsWith(grans)) {
    return svara(res, 404, { fel: 'Hittades inte' })
  }

  let data
  try {
    data = await readFile(hel)
  } catch (fel) {
    if (lokalt && stig === '/' && fel.code === 'ENOENT') {
      return svara(res, 503, 'Den lokala utgåvan av ting är inte byggd. Serveradministratören behöver köra npm run bygg:wasm.', 'text/plain; charset=utf-8')
    }
    if (fel.code === 'ENOENT' || fel.code === 'EISDIR') {
      return svara(res, 404, { fel: 'Hittades inte' })
    }
    throw fel
  }

  const typ = TYPER[extname(hel).toLowerCase()] ?? 'application/octet-stream'
  const gemensamma = {
    ...SÄKERHETS_HUVUDEN,
    'Content-Type': typ,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
  }

  if (lokalt && stig === '/service-worker.js') {
    gemensamma['Service-Worker-Allowed'] = '/lokalt/'
    gemensamma['Content-Security-Policy'] = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'"
  }

  // Videospelaren begär byte-intervall när man spolar. Svara 206 i stället
  // för att skicka hela filen varje gång.
  const intervall = tolkaRange(req.headers.range, data.length)
  if (intervall?.ogiltig) {
    res.writeHead(416, { ...gemensamma, 'Content-Range': `bytes */${data.length}` })
    return res.end()
  }
  if (intervall) {
    const bit = data.subarray(intervall.start, intervall.slut + 1)
    res.writeHead(206, {
      ...gemensamma,
      'Content-Range': `bytes ${intervall.start}-${intervall.slut}/${data.length}`,
      'Content-Length': bit.length,
    })
    return res.end(req.method === 'HEAD' ? undefined : bit)
  }

  res.writeHead(200, {
    ...gemensamma,
    'Content-Length': data.length,
  })
  res.end(req.method === 'HEAD' ? undefined : data)
}
