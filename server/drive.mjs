// Drive: mappar, binärfiler och länkar till ting-apparnas egna dokument.
//
// Varje objekt är en JSON-fil i data/drive/objekt/. Binärfiler har sina bytes
// i data/drive/innehall/<blob>; användarens filnamn är bara metadata och
// används aldrig som sökväg. Indexet byggs vid start och hålls i minnet.
//
// Läs- och skrivmönstret är medvetet enkelt: ingen databas, inga beroenden.

import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { läsRitningSvg } from './rita-format.mjs'
import { lasRitning, skapaRitning } from './rita.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { crc32, listaZipNamn, ZIP_GRANSER_KONTOR } from './ooxml/zip.mjs'
import { skrivZip } from './ooxml/zip-skriv.mjs'
import { lasDokument, listaDokument, skapaDokument, taBortDokument } from './dokument.mjs'
import { importeraArk, lasArk, listaArk, skapaArk, taBortArk } from './ark.mjs'
import { lasPresentation, skapaPresentation, taBortPresentation } from './presentation.mjs'
import { läsOdf } from './import-odf.mjs'
import { lasDocx } from './docx/las.mjs'
import { skrivDocx } from './docx/skriv.mjs'
import { lasPptx } from './pptx/las.mjs'
import { skrivPptx } from './pptx/skriv.mjs'
import { skrivXlsx } from './xlsx/skriv.mjs'
import { normaliseraEpost } from './lagring.mjs'

export const STANDARD_FILTAK = 64 * 1024 * 1024
export const STANDARD_TAK = 10 * 1024 * 1024 * 1024
export const MAX_NAMN = 200
// Så många äldre versioner av en uppladdad fil sparas. Den äldsta gallras.
export const MAX_VERSIONER = 10
// Ett zip-arkiv byggs i minnet; urvalet får därför inte vara hur stort som helst.
export const STANDARD_ZIPTAK = 256 * 1024 * 1024
const MAX_ZIP_POSTER = 2000

const SLAG_ANDELSE = { dokument: '.docx', ark: '.xlsx', presentation: '.pptx' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const SLAG = new Set(['mapp', 'binar', 'dokument', 'ark', 'presentation'])

const SLAG_MIME = {
  dokument: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ark: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  presentation: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

const MIME = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  text: 'text/plain; charset=utf-8',
  zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  bin: 'application/octet-stream',
}

function fel(status, meddelande) {
  return Object.assign(new Error(meddelande), { status })
}

export function giltigtUuid(id) {
  return typeof id === 'string' && UUID.test(id)
}

export function normaliseraFilnamn(namn) {
  let text = String(namn ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim()

  const tecken = [...text]
  if (tecken.length > MAX_NAMN) text = tecken.slice(0, MAX_NAMN).join('').trim()
  if (text === '' || text === '.' || text === '..') text = 'Namnlös'
  return text
}

// Ett namn i ett zip-arkiv får aldrig bli en sökväg. Filnamnet i Drive är
// fritt (det är bara metadata), så avgränsare och enhetsbokstäver byts ut
// först här, där namnet blir en plats i någons filsystem.
export function zipNamn(namn) {
  const rent = String(namn ?? '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
  if (rent === '' || /^\.+$/.test(rent)) return 'Namnlös'
  return rent
}

function börjarMed(buffer, text) {
  const bytes = Buffer.from(text, 'latin1')
  return buffer.length >= bytes.length && buffer.subarray(0, bytes.length).equals(bytes)
}

function serUtSomSvg(buffer) {
  const bit = buffer.subarray(0, 8192)
  if (bit.includes(0)) return false
  const text = bit.toString('utf8').replace(/^﻿/, '').trimStart()
  return /^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!doctype[^>]*>\s*)?<svg[\s>]/i.test(text)
}

function serUtSomText(buffer) {
  const bit = buffer.subarray(0, 8192)
  if (bit.includes(0)) return false
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bit)
    return true
  } catch {
    return false
  }
}

// Typen avgörs alltid av innehållet, aldrig av filnamnet. Filnamnet är bara
// metadata; en HTML-fil som döpts till .png blir text, inte en bild.
export function bestamMime(buffer) {
  const data = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)

  if (börjarMed(data, '%PDF-')) return { mime: MIME.pdf, filtyp: 'pdf' }
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: MIME.png, filtyp: 'png' }
  }
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return { mime: MIME.jpeg, filtyp: 'jpeg' }
  }
  if (börjarMed(data, 'GIF87a') || börjarMed(data, 'GIF89a')) {
    return { mime: MIME.gif, filtyp: 'gif' }
  }
  if (data.length >= 12 && börjarMed(data, 'RIFF') && data.subarray(8, 12).toString('latin1') === 'WEBP') {
    return { mime: MIME.webp, filtyp: 'webp' }
  }
  if (data.length >= 12 && börjarMed(data, 'RIFF') && data.subarray(8, 12).toString('latin1') === 'WAVE') {
    return { mime: MIME.wav, filtyp: 'wav' }
  }
  if (data.length >= 8 && data.subarray(4, 8).toString('latin1') === 'ftyp') {
    return { mime: MIME.mp4, filtyp: 'mp4' }
  }
  if (data.length >= 4 && data.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) {
    return { mime: MIME.webm, filtyp: 'webm' }
  }
  if (börjarMed(data, 'OggS')) {
    return { mime: MIME.ogg, filtyp: 'ogg' }
  }
  if (börjarMed(data, 'ID3')) {
    return { mime: MIME.mp3, filtyp: 'mp3' }
  }

  if (data.length >= 4 && data[0] === 0x50 && data[1] === 0x4b && (data[2] === 0x03 || data[2] === 0x05)) {
    let namn = []
    try {
      namn = listaZipNamn(data, ZIP_GRANSER_KONTOR)
    } catch {
      return { mime: MIME.zip, filtyp: 'zip' }
    }
    const har = new Set(namn)
    if (har.has('[Content_Types].xml')) {
      if (har.has('word/document.xml')) return { mime: MIME.docx, filtyp: 'docx' }
      if (har.has('ppt/presentation.xml')) return { mime: MIME.pptx, filtyp: 'pptx' }
      if (har.has('xl/workbook.xml')) return { mime: MIME.xlsx, filtyp: 'xlsx' }
    }
    return { mime: MIME.zip, filtyp: 'zip' }
  }

  if (serUtSomSvg(data)) return { mime: MIME.svg, filtyp: 'svg' }
  if (serUtSomText(data)) return { mime: MIME.text, filtyp: 'text' }
  return { mime: MIME.bin, filtyp: 'bin' }
}

// Direktöppnade SVG-filer ska laddas ner. Drive kan ändå visa dem som bild via <img>.
export function visasInline(mime) {
  return (
    mime === MIME.pdf ||
    mime === MIME.png ||
    mime === MIME.jpeg ||
    mime === MIME.gif ||
    mime === MIME.webp ||
    mime === MIME.mp4 ||
    mime === MIME.webm ||
    mime === MIME.mp3 ||
    mime === MIME.ogg ||
    mime === MIME.wav ||
    mime === MIME.text
  )
}

function utanÄndelse(namn) {
  const punkt = namn.lastIndexOf('.')
  return punkt > 0 ? namn.slice(0, punkt) : namn
}

function standardNamn(typ) {
  if (typ === 'ark') return 'Namnlöst kalkylark'
  if (typ === 'presentation') return 'Namnlös presentation'
  return 'Namnlöst dokument'
}

export function skapaDrive({
  dataDir,
  filTak = STANDARD_FILTAK,
  tak = STANDARD_TAK,
  zipTak = STANDARD_ZIPTAK,
  zipIndex = null,
} = {}) {
  if (!dataDir) throw new Error('Drive kräver en datakatalog')

  const objektMapp = join(dataDir, 'drive', 'objekt')
  const innehallMapp = join(dataDir, 'drive', 'innehall')
  const objekt = new Map()
  const nativeNycklar = new Map()
  let söktexterÄndrade = true
  let oläsbara = 0
  let använt = 0
  // Arbetstråden läser en ögonblicksbild och får aldrig synka eller ändra indexet.
  let init = zipIndex ? Promise.resolve() : null
  if (zipIndex) for (const post of zipIndex) registrera(post)

  function objektVag(id) {
    return join(objektMapp, `${id}.json`)
  }

  function blobVag(blob) {
    return join(innehallMapp, blob)
  }

  function hämta(id) {
    if (!giltigtUuid(id)) return null
    return objekt.get(id) ?? null
  }

  // Ett objekt ligger i papperskorgen om det självt eller någon mapp ovanför
  // är kastad. Barnen till en kastad mapp märks inte var för sig, så varje
  // vy, delningslänk och åtgärd måste fråga den här funktionen.
  function iKorgen(post) {
    const sedda = new Set()
    let kvar = post
    while (kvar) {
      if (kvar.kastad) return true
      if (!kvar.foralder || sedda.has(kvar.id)) return false
      sedda.add(kvar.id)
      kvar = objekt.get(kvar.foralder)
    }
    return false
  }

  function versionsStorlek(post) {
    let summa = 0
    for (const version of post.versioner ?? []) summa += Number(version.storlek) || 0
    return summa
  }

  function giltigtObjekt(data) {
    return (
      data &&
      typeof data === 'object' &&
      giltigtUuid(data.id) &&
      SLAG.has(data.slag) &&
      typeof data.namn === 'string' &&
      (data.foralder === null || data.foralder === undefined || giltigtUuid(data.foralder)) &&
      Number.isInteger(data.version)
    )
  }

  function registrera(data) {
    objekt.set(data.id, data)
    if (data.mal?.typ && data.mal?.id) {
      nativeNycklar.set(`${data.mal.typ}:${data.mal.id}`, data.id)
    }
  }

  async function skrivObjekt(data) {
    const fil = objektVag(data.id)
    const tmp = `${fil}.${randomUUID()}.tmp`
    await writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
    await rename(tmp, fil)
    söktexterÄndrade = true
  }

  async function skrivBlob(blob, data) {
    const fil = blobVag(blob)
    const tmp = `${fil}.${randomUUID()}.tmp`
    await writeFile(tmp, data)
    await rename(tmp, fil)
  }

  const jämförNamn = typeof Intl === 'undefined'
    ? (a, b) => a.localeCompare(b)
    : new Intl.Collator('sv', { sensitivity: 'base' }).compare

  function namnUpptaget(namn, foralder, utomId = null) {
    for (const annat of objekt.values()) {
      if (annat.kastad || annat.id === utomId || annat.foralder !== foralder) continue
      if (jämförNamn(annat.namn, namn) === 0) return true
    }
    return false
  }

  function uniktNamn(namn, foralder, utomId = null) {
    if (!namnUpptaget(namn, foralder, utomId)) return namn
    const punkt = namn.lastIndexOf('.')
    const bas = punkt > 0 ? namn.slice(0, punkt) : namn
    const ändelse = punkt > 0 ? namn.slice(punkt) : ''
    for (let n = 2; n < 10_000; n += 1) {
      const kandidat = `${bas} (${n})${ändelse}`
      if (!namnUpptaget(kandidat, foralder, utomId)) return kandidat
    }
    return `${bas} (${randomUUID().slice(0, 8)})${ändelse}`
  }

  function valideraFörälder(foralder, utomId = null) {
    if (foralder === null || foralder === undefined) return null
    if (!giltigtUuid(foralder)) throw fel(400, 'Ogiltig mapp')
    const mapp = objekt.get(foralder)
    if (!mapp || iKorgen(mapp) || mapp.slag !== 'mapp') throw fel(400, 'Mappen finns inte')

    if (utomId) {
      let kvar = foralder
      const sedda = new Set()
      while (kvar) {
        if (kvar === utomId) throw fel(400, 'En mapp kan inte flyttas in i sig själv')
        if (sedda.has(kvar)) throw fel(400, 'Mappstrukturen är trasig')
        sedda.add(kvar)
        kvar = objekt.get(kvar)?.foralder ?? null
      }
    }
    return foralder
  }

  function vagen(foralder) {
    const ut = []
    let kvar = foralder
    const sedda = new Set()
    while (kvar) {
      if (sedda.has(kvar)) break
      sedda.add(kvar)
      const mapp = objekt.get(kvar)
      if (!mapp) break
      ut.unshift({ id: mapp.id, namn: mapp.namn })
      kvar = mapp.foralder
    }
    return ut
  }

  async function skapaPost(slag, namn, foralder, extra = {}) {
    const nu = new Date().toISOString()
    const id = randomUUID()
    const data = {
      id,
      slag,
      namn: uniktNamn(normaliseraFilnamn(namn), foralder ?? null),
      foralder: foralder ?? null,
      storlek: 0,
      mime: SLAG_MIME[slag] ?? null,
      blob: null,
      mal: null,
      version: 1,
      skapad: nu,
      andrad: nu,
      kastad: null,
      stjarna: false,
      farg: null,
      oppnadSenast: null,
      delning: null,
      ...extra,
    }
    // Länken minns vilket namn som kom från ting-dokumentet. Om användaren
    // byter namn i Drive nollställs det, så titeln inte skriver över valet.
    if (data.mal?.typ && data.mal?.id) data.synkadTitel = data.namn
    await skrivObjekt(data)
    registrera(data)
    return data
  }

  async function skapaLänk(typ, malId, foralder, namn) {
    const nyckel = `${typ}:${malId}`
    const befintligId = nativeNycklar.get(nyckel)
    if (befintligId) {
      const länk = objekt.get(befintligId)
      if (länk) {
        if (länk.kastad) {
          länk.kastad = null
          länk.version += 1
          länk.andrad = new Date().toISOString()
          await skrivObjekt(länk)
        }
        return länk
      }
      nativeNycklar.delete(nyckel)
    }

    return skapaPost(typ, namn || standardNamn(typ), foralder, {
      mal: { typ, id: malId },
      mime: SLAG_MIME[typ] ?? null,
    })
  }

  async function listaPresentationer() {
    let filer = []
    try {
      filer = await readdir(join(dataDir, 'presentationer'))
    } catch (felLäs) {
      if (felLäs.code !== 'ENOENT') throw felLäs
    }
    const ut = []
    for (const fil of filer) {
      if (!fil.endsWith('.json')) continue
      try {
        const data = JSON.parse(await readFile(join(dataDir, 'presentationer', fil), 'utf8'))
        if (giltigtUuid(data.id)) ut.push({ typ: 'presentation', id: data.id, titel: data.titel })
      } catch {
        // En trasig presentationsfil ska inte stoppa Drive.
      }
    }
    return ut
  }

  async function nativeKällor() {
    const ut = []
    try {
      for (const dok of await listaDokument(dataDir)) {
        ut.push({ typ: 'dokument', id: dok.id, titel: dok.titel })
      }
    } catch (felLäs) {
      console.error('drive: kunde inte läsa dokumentlistan:', felLäs.message)
    }
    try {
      for (const ark of await listaArk(dataDir)) {
        ut.push({ typ: 'ark', id: ark.id, titel: ark.titel })
      }
    } catch (felLäs) {
      console.error('drive: kunde inte läsa kalkylarkslistan:', felLäs.message)
    }
    ut.push(...(await listaPresentationer()))
    return ut
  }

  // Idempotent: skapar en rotlänk för varje inbyggt dokument som saknar en,
  // och tar bort länkar vars mål inte längre finns. Körs vid start.
  async function synkaNative() {
    const källor = await nativeKällor()
    const sedda = new Set()
    let skapade = 0
    let borttagna = 0

    for (const källa of källor) {
      const nyckel = `${källa.typ}:${källa.id}`
      sedda.add(nyckel)

      const befintligId = nativeNycklar.get(nyckel)
      if (befintligId) {
        const länk = objekt.get(befintligId)
        if (länk) {
          const önskat = normaliseraFilnamn(källa.titel || standardNamn(källa.typ))
          if (länk.synkadTitel !== undefined && länk.namn === länk.synkadTitel && önskat !== länk.namn) {
            länk.namn = uniktNamn(önskat, länk.foralder, länk.id)
            länk.synkadTitel = länk.namn
            länk.version += 1
            länk.andrad = new Date().toISOString()
            await skrivObjekt(länk)
          }
        }
        continue
      }

      await skapaLänk(källa.typ, källa.id, null, källa.titel || standardNamn(källa.typ))
      skapade += 1
    }

    // En ofullständig lista bevisar inte att målet är borta. Behåll även
    // mapp, namn och papperskorgsstatus när filen inte gick att tolka.
    const mappar = new Map([['ark', 'ark'], ['dokument', 'dokument'], ['presentation', 'presentationer']])
    const kvar = new Map()
    for (const [nyckel, länkId] of [...nativeNycklar]) {
      if (sedda.has(nyckel)) continue
      const länk = objekt.get(länkId)
      if (!länk) {
        nativeNycklar.delete(nyckel)
        continue
      }
      const mapp = mappar.get(länk.mal.typ)
      if (mapp) {
        if (!kvar.has(mapp)) {
          try {
            kvar.set(mapp, new Set(await readdir(join(dataDir, mapp))))
          } catch (fel) {
            kvar.set(mapp, fel.code === 'ENOENT' ? new Set() : null)
          }
        }
        const filer = kvar.get(mapp)
        if (!filer || filer.has(länk.mal.id + '.json')) continue
      }
      await rm(objektVag(länk.id), { force: true })
      objekt.delete(länk.id)
      nativeNycklar.delete(nyckel)
      borttagna += 1
    }

    return { skapade, borttagna }
  }

  async function initiera() {
    await mkdir(objektMapp, { recursive: true })
    await mkdir(innehallMapp, { recursive: true })

    let filer = []
    try {
      filer = await readdir(objektMapp)
    } catch (felLäs) {
      if (felLäs.code !== 'ENOENT') throw felLäs
    }

    // Läs parallellt med begränsat antal öppna filer. Registrera i samma
    // ordning som förut även när en senare läsning blir klar först.
    const metadata = filer.filter(fil => fil.endsWith('.json'))
    for (let i = 0; i < metadata.length; i += 16) {
      const grupp = metadata.slice(i, i + 16)
      const svar = await Promise.allSettled(grupp.map(async fil => {
        const data = JSON.parse(await readFile(join(objektMapp, fil), 'utf8'))
        if (!giltigtObjekt(data) || fil !== data.id + '.json') return null
        return { data, bytes: versionsStorlek(data) }
      }))
      for (const { value } of svar) {
        if (!value) {
          oläsbara++
          continue
        }
        const { data, bytes } = value
        registrera(data)
        if (data.blob) använt += Number(data.storlek) || 0
        använt += bytes
      }
    }

    await synkaNative()
  }

  function säkerställ() {
    init ??= initiera()
    return init
  }

  const namnordning = typeof Intl === 'undefined' ? globalThis.jämförFilnamn
    : new Intl.Collator('sv', { numeric: true, sensitivity: 'base' }).compare

  // Äldre filväljare begär fortfarande en osidad lista.
  function katalogsida(resultat, fråga) {
    if (!fråga?.has('sida')) return resultat
    const sortering = fråga.get('sortering')
    const alla = resultat.objekt
    // Bara vid uttryckligt massval. Behåll versionen för konfliktkontroll vid flytt.
    if (fråga.has('markera')) {
      return { val: alla.map(({ id, version, foralder }) => ({ id, version, foralder })) }
    }
    alla.sort((a, b) => {
      const mappar = Number(b.slag === 'mapp') - Number(a.slag === 'mapp')
      if (mappar) return mappar
      const ordning = sortering === 'namn' ? namnordning(a.namn, b.namn)
        : sortering === 'omvant' ? namnordning(b.namn, a.namn)
        : sortering === 'storlek' ? (b.storlek || 0) - (a.storlek || 0)
          : String(b.andrad ?? '').localeCompare(String(a.andrad ?? ''))
      return ordning || a.id.localeCompare(b.id)
    })
    const totalt = alla.length
    const sida = Math.max(0, Math.min(Math.ceil(totalt / 100) - 1, Math.floor(Number(fråga.get('sida'))) || 0))
    const start = sida * 100
    const mappar = alla.findIndex(post => post.slag !== 'mapp')
    return { ...resultat, totalt, sida, antalMappar: mappar < 0 ? totalt : mappar,
      objekt: alla.slice(start, start + 100) }
  }

  async function lista(foralder = null, fråga) {
    await säkerställ()
    let mapp = null
    if (foralder) {
      if (!giltigtUuid(foralder)) throw fel(404, 'Mappen finns inte')
      mapp = objekt.get(foralder)
      if (!mapp || iKorgen(mapp) || mapp.slag !== 'mapp') throw fel(404, 'Mappen finns inte')
    }

    const poster = [...objekt.values()]
      .filter((post) => !post.kastad && post.foralder === (mapp?.id ?? null))
    if (!fråga?.has('sida')) poster.sort((a, b) => {
        const aMapp = a.slag === 'mapp'
        const bMapp = b.slag === 'mapp'
        if (aMapp !== bMapp) return aMapp ? -1 : 1
        return jämförNamn(a.namn, b.namn)
      })

    return katalogsida({ objekt: poster, oläsbara, mapp, vagen: vagen(mapp?.id ?? null), kvot: kvot() }, fråga)
  }

  function kategoriFörMime(mime) {
    if (!mime) return 'ovrigt'
    if (mime.startsWith('image/')) return 'bilder'
    if (mime.startsWith('video/') || mime.startsWith('audio/')) return 'media'
    if (/wordprocessingml|spreadsheetml|presentationml|pdf|^text\//.test(mime)) return 'dokument'
    return 'ovrigt'
  }

  function kvot() {
    const perTyp = {
      dokument: { antal: 0, storlek: 0 },
      bilder: { antal: 0, storlek: 0 },
      media: { antal: 0, storlek: 0 },
      ovrigt: { antal: 0, storlek: 0 },
    }
    let antalBinar = 0
    for (const post of objekt.values()) {
      if (post.slag === 'mapp' || iKorgen(post)) continue
      if (post.slag === 'binar') antalBinar += 1
      const kategori = kategoriFörMime(post.mime)
      perTyp[kategori].antal += 1
      perTyp[kategori].storlek += post.storlek || 0
    }
    return { använt, tak, filtak: filTak, antal: antalBinar, perTyp }
  }

  async function skapaMapp({ namn, foralder = null } = {}) {
    await säkerställ()
    const parent = valideraFörälder(foralder)
    return skapaPost('mapp', namn, parent)
  }

  async function mappar() {
    await säkerställ()
    return [...objekt.values()]
      .filter((post) => post.slag === 'mapp' && !iKorgen(post))
      .map((post) => ({ id: post.id, namn: post.namn, vagen: vagen(post.id) }))
      .sort((a, b) => jämförNamn(a.namn, b.namn))
  }

  async function laddaUpp({ namn, foralder = null, data } = {}) {
    await säkerställ()
    const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data ?? [])
    if (bytes.length > filTak) {
      throw fel(413, `Filen är för stor (${bytes.length} byte, högst ${filTak} tillåtna)`)
    }
    const parent = valideraFörälder(foralder)
    if (använt + bytes.length > tak) {
      throw fel(507, 'Driven har inte plats för fler filer')
    }

    const typ = bestamMime(bytes)
    const blob = randomUUID()
    await skrivBlob(blob, bytes)
    try {
      const post = await skapaPost('binar', namn, parent, {
        storlek: bytes.length,
        mime: typ.mime,
        blob,
      })
      använt += bytes.length
      return post
    } catch (felSkriv) {
      await rm(blobVag(blob), { force: true })
      throw felSkriv
    }
  }

  async function kopieraObjekt(id) {
    await säkerställ()
    const original = hämtaObjekt(id)
    if (original.slag !== 'binar' || !original.blob) {
      throw fel(409, 'Bara uppladdade filer kan kopieras')
    }
    const bytes = await readFile(blobVag(original.blob))
    if (använt + bytes.length > tak) {
      throw fel(507, 'Driven har inte plats för en kopia')
    }
    const blob = randomUUID()
    await skrivBlob(blob, bytes)
    try {
      const punkt = original.namn.lastIndexOf('.')
      const bas = punkt > 0 ? original.namn.slice(0, punkt) : original.namn
      const ändelse = punkt > 0 ? original.namn.slice(punkt) : ''
      const post = await skapaPost('binar', `${bas} (kopia)${ändelse}`, original.foralder, {
        storlek: bytes.length,
        mime: original.mime,
        blob,
      })
      använt += bytes.length
      return post
    } catch (felSkriv) {
      await rm(blobVag(blob), { force: true })
      throw felSkriv
    }
  }

  async function bilderFör(block, bilder) {
    if (!block || typeof block !== 'object') return
    if (block.typ === 'bild' && block.fil && !bilder.has(block.fil)) {
      try {
        const { post, data } = await läsInnehåll(block.fil)
        bilder.set(block.fil, { data, mime: post.mime, namn: post.namn })
      } catch {
        // En saknad bild ska inte stoppa exporten.
      }
    }
    if (block.typ === 'tabell') {
      for (const rad of block.rader ?? []) {
        for (const cell of rad) {
          for (const del of cell.block ?? []) await bilderFör(del, bilder)
        }
      }
    }
  }

  // Ett ting-dokument paketeras i sitt utbytesformat, samma som Ladda ner ger.
  async function exporteraNative(post) {
    const { typ, id } = post.mal ?? {}
    if (typ === 'ark') {
      const bok = await lasArk(dataDir, id)
      return bok ? skrivXlsx(bok) : null
    }
    if (typ === 'dokument') {
      const dok = await lasDokument(dataDir, id)
      if (!dok) return null
      const bilder = new Map()
      for (const block of [...(dok.block ?? []), ...(dok.sidhuvud ?? []), ...(dok.sidfot ?? [])]) {
        await bilderFör(block, bilder)
      }
      return skrivDocx(dok, bilder)
    }
    if (typ === 'presentation') {
      const presentation = await lasPresentation(dataDir, id)
      if (!presentation) return null
      const bilder = new Map()
      for (const slide of presentation.slides ?? []) {
        for (const element of slide.element ?? []) await bilderFör(element, bilder)
      }
      return skrivPptx(presentation, bilder)
    }
    return null
  }

  // Serialisera både läsning och komprimering så att flera stora urval
  // inte ryms i minnet samtidigt. Huvudtråden fortsätter betjäna andra.
  let zipKö = Promise.resolve()
  let antalJobb = 0

  async function köaZip(idLista, exportval = null) {
    if (antalJobb >= 3) throw fel(429, 'Kön för zip-filer är full. Försök igen om en stund.')
    antalJobb++
    const jobb = zipKö.then(async () => {
      await säkerställ()
      return new Promise((klar, avvisa) => {
        const tråd = new Worker(new URL('./drive-zip.mjs', import.meta.url), {
          workerData: { dataDir, zipTak, zipIndex: [...objekt.values()], idLista, exportval },
        })
        let resultat
        tråd.once('message', data => { resultat = data })
        tråd.once('error', avvisa)
        tråd.once('exit', kod => {
          if (kod || !resultat) return avvisa(fel(500, 'Paketeringen avbröts'))
          if (resultat.fel) return avvisa(fel(resultat.status, resultat.fel))
          klar(resultat)
        })
      })
    })
    zipKö = jobb.then(() => {}, () => {})
    try {
      return await jobb
    } finally {
      antalJobb--
    }
  }

  // Paketerar urvalet: uppladdade filer som de är, mappar med hela sitt
  // innehåll och ting-dokument som docx, xlsx eller pptx. Det som inte går
  // att ta med räknas upp i `utelamnade` i stället för att försvinna tyst.
  async function batchZip(idLista) {
    await säkerställ()
    const valda = []
    const valdaId = new Set()
    for (const id of idLista ?? []) {
      const post = hämtaObjekt(id)
      if (valdaId.has(post.id)) continue
      valdaId.add(post.id)
      valda.push(post)
    }

    // Ett objekt som redan följer med via en vald mapp tas inte med en gång till.
    function ingårIVald(post) {
      const sedda = new Set()
      let kvar = post.foralder
      while (kvar && !sedda.has(kvar)) {
        if (valdaId.has(kvar)) return true
        sedda.add(kvar)
        kvar = objekt.get(kvar)?.foralder ?? null
      }
      return false
    }

    const poster = []
    const utelamnade = []
    const upptagna = new Set()
    let storlek = 0

    function ledigt(mapp, namn) {
      const punkt = namn.lastIndexOf('.')
      const bas = punkt > 0 ? namn.slice(0, punkt) : namn
      const ändelse = punkt > 0 ? namn.slice(punkt) : ''
      let kandidat = namn
      for (let n = 2; upptagna.has(`${mapp}${kandidat}`.toLocaleLowerCase('sv')); n += 1) {
        kandidat = `${bas} (${n})${ändelse}`
      }
      upptagna.add(`${mapp}${kandidat}`.toLocaleLowerCase('sv'))
      return kandidat
    }

    function räkna(antalByte) {
      storlek += antalByte
      if (storlek > zipTak) {
        throw fel(413, `Urvalet är för stort för att paketeras (högst ${Math.floor(zipTak / (1024 * 1024))} MB). Välj färre filer.`)
      }
      if (poster.length >= MAX_ZIP_POSTER) {
        throw fel(413, `Urvalet har för många filer för att paketeras (högst ${MAX_ZIP_POSTER}). Välj färre filer.`)
      }
    }

    async function läggTill(post, mapp, djup) {
      if (post.slag === 'mapp') {
        if (djup > 50) return
        const namn = ledigt(mapp, zipNamn(post.namn))
        const barn = [...objekt.values()]
          .filter((annat) => annat.foralder === post.id && !annat.kastad)
          .sort((a, b) => jämförNamn(a.namn, b.namn))
        for (const annat of barn) await läggTill(annat, `${mapp}${namn}/`, djup + 1)
        return
      }
      if (post.slag === 'binar') {
        if (!post.blob || !giltigtUuid(post.blob)) {
          utelamnade.push(post.namn)
          return
        }
        räkna(Number(post.storlek) || 0)
        let data
        try {
          data = await readFile(blobVag(post.blob))
        } catch {
          utelamnade.push(post.namn)
          return
        }
        poster.push({ namn: `${mapp}${ledigt(mapp, zipNamn(post.namn))}`, data })
        return
      }
      let data = null
      try {
        data = await exporteraNative(post)
      } catch (felExport) {
        console.error('drive: kunde inte exportera till zip:', felExport.message)
      }
      if (!data) {
        utelamnade.push(post.namn)
        return
      }
      räkna(data.length)
      const ändelse = SLAG_ANDELSE[post.slag] ?? ''
      const rent = zipNamn(post.namn)
      const namn = rent.toLowerCase().endsWith(ändelse) ? rent : `${rent}${ändelse}`
      poster.push({ namn: `${mapp}${ledigt(mapp, namn)}`, data })
    }

    for (const post of valda) {
      if (ingårIVald(post)) continue
      await läggTill(post, '', 0)
    }
    if (!poster.length) {
      throw fel(400, utelamnade.length
        ? 'Inget i urvalet gick att paketera'
        : 'Det finns inga filer att paketera i urvalet')
    }
    return { data: skrivZip(poster), antal: poster.length, utelamnade }
  }

  // --- Versioner av uppladdade filer ------------------------------------
  // Aktuellt innehåll ligger som förut i post.blob. Äldre innehåll sparas i
  // post.versioner (äldst först). Objekt utan fältet är version 1 utan historik.

  function versionslista(post) {
    const äldre = (post.versioner ?? []).map((version) => ({
      nr: version.nr,
      storlek: version.storlek,
      mime: version.mime,
      sparad: version.sparad,
      aktuell: false,
    }))
    return [
      {
        nr: post.versionsnr ?? 1,
        storlek: post.storlek,
        mime: post.mime,
        sparad: post.innehallSparat ?? post.skapad,
        aktuell: true,
      },
      ...äldre.reverse(),
    ]
  }

  function binärPost(id) {
    const post = hämtaObjekt(id)
    if (post.slag !== 'binar' || !post.blob || !giltigtUuid(post.blob)) {
      throw fel(409, 'Bara uppladdade filer har versioner')
    }
    return post
  }

  function läggUndanAktuell(post) {
    post.versioner = [...(post.versioner ?? []), {
      nr: post.versionsnr ?? 1,
      blob: post.blob,
      storlek: post.storlek,
      mime: post.mime,
      sparad: post.innehallSparat ?? post.skapad,
    }]
  }

  async function versioner(id) {
    await säkerställ()
    return { versioner: versionslista(binärPost(id)), tak: MAX_VERSIONER }
  }

  async function nyVersion(id, data) {
    await säkerställ()
    const post = binärPost(id)
    const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data ?? [])
    if (bytes.length > filTak) {
      throw fel(413, `Filen är för stor (${bytes.length} byte, högst ${filTak} tillåtna)`)
    }
    if (använt + bytes.length > tak) throw fel(507, 'Driven har inte plats för en ny version')

    const blob = randomUUID()
    await skrivBlob(blob, bytes)
    const före = { ...post, versioner: [...(post.versioner ?? [])] }
    const högsta = Math.max(post.versionsnr ?? 1, ...(post.versioner ?? []).map((v) => v.nr || 0))
    läggUndanAktuell(post)
    const gallrade = post.versioner.splice(0, Math.max(0, post.versioner.length - MAX_VERSIONER))
    post.blob = blob
    post.storlek = bytes.length
    post.mime = bestamMime(bytes).mime
    post.versionsnr = högsta + 1
    post.innehallSparat = new Date().toISOString()
    // En tidigare import till ett ting-dokument gällde det gamla innehållet.
    post.oppnad = null
    post.version += 1
    post.andrad = post.innehallSparat
    try {
      await skrivObjekt(post)
    } catch (felSkriv) {
      Object.assign(post, före)
      await rm(blobVag(blob), { force: true })
      throw felSkriv
    }
    använt += bytes.length
    for (const version of gallrade) {
      await rm(blobVag(version.blob), { force: true })
      använt = Math.max(0, använt - (Number(version.storlek) || 0))
    }
    return { objekt: post, versioner: versionslista(post) }
  }

  function hittaVersion(post, nr) {
    const tal = Number(nr)
    const version = (post.versioner ?? []).find((v) => v.nr === tal)
    if (!Number.isInteger(tal) || !version || !giltigtUuid(version.blob)) {
      throw fel(404, 'Versionen finns inte')
    }
    return version
  }

  function versionInnehall(id, nr) {
    const post = binärPost(id)
    if (Number(nr) === (post.versionsnr ?? 1)) return { post, version: null, fil: blobVag(post.blob) }
    const version = hittaVersion(post, nr)
    return { post, version, fil: blobVag(version.blob) }
  }

  // Återställning gör den gamla versionen till en ny aktuell version. Det som
  // var aktuellt läggs i historiken, så inget innehåll går förlorat.
  async function återställVersion(id, nr) {
    await säkerställ()
    const post = binärPost(id)
    const version = hittaVersion(post, nr)
    const högsta = Math.max(post.versionsnr ?? 1, ...(post.versioner ?? []).map((v) => v.nr || 0))
    läggUndanAktuell(post)
    post.versioner = post.versioner.filter((v) => v !== version)
    post.blob = version.blob
    post.storlek = version.storlek
    post.mime = version.mime
    post.versionsnr = högsta + 1
    post.innehallSparat = new Date().toISOString()
    post.oppnad = null
    post.version += 1
    post.andrad = post.innehallSparat
    await skrivObjekt(post)
    return { objekt: post, versioner: versionslista(post), aterstalld: version.nr }
  }

  function hämtaObjekt(id) {
    const post = hämta(id)
    if (!post || iKorgen(post)) throw fel(404, 'Objektet finns inte')
    return post
  }

  function innehall(id) {
    const post = hämtaObjekt(id)
    if (post.slag !== 'binar' || !post.blob || !giltigtUuid(post.blob)) {
      throw fel(409, 'Objektet har inget binärt innehåll')
    }
    return { post, fil: blobVag(post.blob) }
  }

  async function läsInnehåll(id) {
    const { post, fil } = innehall(id)
    try {
      return { post, data: await readFile(fil) }
    } catch (felLäs) {
      if (felLäs.code === 'ENOENT') throw fel(404, 'Filen finns inte längre')
      throw felLäs
    }
  }

  async function laddaUppBilder(bilder) {
    const karta = new Map()
    for (const bild of bilder ?? []) {
      try {
        const post = await laddaUpp({
          namn: bild.namn,
          foralder: null,
          data: bild.data,
        })
        karta.set(bild.id, post.id)
      } catch (felBild) {
        console.error('drive: kunde inte spara importbilden:', felBild.message)
      }
    }
    return karta
  }

  function bytBildReferenser(block, karta) {
    if (!block || typeof block !== 'object') return
    if (block.typ === 'bild' && karta.has(block.fil)) block.fil = karta.get(block.fil)
    if (block.typ === 'tabell') {
      for (const rad of block.rader ?? []) {
        for (const cell of rad) {
          for (const del of cell.block ?? []) bytBildReferenser(del, karta)
        }
      }
    }
  }

  // En trasig eller fientlig fil ska ge ett besked, inte ett internt fel.
  function tolkaImport(las) {
    try {
      return las()
    } catch (felImport) {
      if (felImport.status) throw felImport
      const orsak = felImport instanceof RangeError ? 'filen är för djupt nästlad' : felImport.message
      throw fel(400, `Kunde inte läsa filen: ${orsak}`)
    }
  }

  async function sparaGrafik(fil, alternativ) {
    const karta = await laddaUppBilder(fil.bilder)
    if (karta.size !== (fil.bilder?.length ?? 0)) throw fel(422, 'Alla bilder kunde inte sparas. Kontrollera ledigt utrymme i Drive.')
    function koppla(element) {
      if (element.typ === 'bild' && karta.has(element.fil)) element.fil = karta.get(element.fil)
      for (const barn of element.barn ?? []) koppla(barn)
    }
    for (const sida of fil.slides ?? fil.sidor) {
      for (const element of sida.element ?? []) koppla(element)
    }
    return fil.typ === 'ritning' ? skapaRitning(dataDir, fil, alternativ) : skapaPresentation(dataDir, fil, alternativ)
  }

  async function importeraGrafik(data, namn, typ, alternativ) {
    await säkerställ()
    const fil = tolkaImport(() => typ === 'ritning' && /[.]svg$/i.test(namn)
      ? läsRitningSvg(data, utanÄndelse(namn))
      : typ === 'ritning' || /[.]odp$/i.test(namn)
      ? läsOdf(data, utanÄndelse(namn))
      : lasPptx(data, { titel: namn, redigerbar: true }))
    if (typ === 'ritning' ? !fil.sidor : !fil.slides) throw fel(400, 'Fel filtyp för den här appen.')
    return sparaGrafik(fil, alternativ)
  }

  async function oppna(id) {
    await säkerställ()
    const post = hämtaObjekt(id)
    if (post.slag !== 'binar') throw fel(409, 'Objektet är redan ett ting-dokument')
    if (!post.blob) throw fel(409, 'Objektet har inget innehåll')

    // En fil som redan öppnats en gång öppnas igen mot samma ting-dokument i
    // stället för att importeras på nytt.
    // Rita har egen filista. Originalet i Drive minns vilken ritning som öppnades.
    if (post.oppnad?.typ === 'ritning') {
      const innehall = await lasRitning(dataDir, post.oppnad.id)
      if (innehall) return { objekt: post, innehall }
    }
    if (post.oppnad?.länk) {
      const befintlig = objekt.get(post.oppnad.länk)
      let innehallDok = null
      if (post.oppnad.typ === 'ark') innehallDok = await lasArk(dataDir, post.oppnad.id)
      else if (post.oppnad.typ === 'dokument') innehallDok = await lasDokument(dataDir, post.oppnad.id)
      else if (post.oppnad.typ === 'presentation') innehallDok = await lasPresentation(dataDir, post.oppnad.id)
      if (befintlig && innehallDok) {
        if (befintlig.kastad) {
          befintlig.kastad = null
          befintlig.version += 1
          befintlig.andrad = new Date().toISOString()
          await skrivObjekt(befintlig)
        }
        return { objekt: befintlig, innehall: innehallDok }
      }
      post.oppnad = null
    }

    let data
    try {
      data = await readFile(blobVag(post.blob))
    } catch (felLäs) {
      if (felLäs.code === 'ENOENT') throw fel(404, 'Filen finns inte längre')
      throw felLäs
    }
    const typ = bestamMime(data)
    const titel = utanÄndelse(post.namn) || standardNamn('dokument')

    if (typ.filtyp === 'zip' && /\.od[tspg]$/i.test(post.namn)) {
      const odf = tolkaImport(() => läsOdf(data, titel))
      const innehall = odf.typ === 'ark' ? await skapaArk(dataDir, odf)
        : odf.typ === 'dokument' ? await skapaDokument(dataDir, odf)
          : await sparaGrafik(odf)
      const länk = odf.typ === 'ritning' ? null : await skapaLänk(odf.typ, innehall.id, post.foralder, titel)
      post.oppnad = { typ: odf.typ, id: innehall.id, länk: länk?.id }
      post.version += 1
      post.andrad = new Date().toISOString()
      await skrivObjekt(post)
      return { objekt: länk ?? post, innehall }
    }

    if (typ.filtyp === 'docx') {
      const importerad = tolkaImport(() => lasDocx(data, { titel }))
      const karta = await laddaUppBilder(importerad.bilder)
      for (const block of importerad.block ?? []) bytBildReferenser(block, karta)
      for (const block of importerad.sidhuvud ?? []) bytBildReferenser(block, karta)
      for (const block of importerad.sidfot ?? []) bytBildReferenser(block, karta)
      const innehallDok = await skapaDokument(dataDir, {
        titel: importerad.titel,
        sida: importerad.sida,
        stilar: importerad.stilar,
        block: importerad.block,
        sidhuvud: importerad.sidhuvud,
        sidfot: importerad.sidfot,
      })
      const länk = await skapaLänk('dokument', innehallDok.id, post.foralder, innehallDok.titel || titel)
      post.oppnad = { typ: 'dokument', id: innehallDok.id, länk: länk.id }
      post.version += 1
      post.andrad = new Date().toISOString()
      await skrivObjekt(post)
      return { objekt: länk, innehall: innehallDok }
    }

    if (typ.filtyp === 'pptx') {
      const importerad = tolkaImport(() => lasPptx(data, { titel, redigerbar: true }))
      const innehallDok = await sparaGrafik(importerad)
      const länk = await skapaLänk('presentation', innehallDok.id, post.foralder, innehallDok.titel || titel)
      post.oppnad = { typ: 'presentation', id: innehallDok.id, länk: länk.id }
      post.version += 1
      post.andrad = new Date().toISOString()
      await skrivObjekt(post)
      return { objekt: länk, innehall: innehallDok }
    }

    if (typ.filtyp !== 'xlsx') {
      throw fel(415, 'Filen går inte att öppna som ett ting-dokument')
    }

    let innehallDok
    try {
      innehallDok = await importeraArk(dataDir, data, { titel })
    } catch (felImport) {
      if (felImport.status) throw felImport
      throw fel(400, `Kunde inte läsa filen: ${felImport.message}`)
    }
    const länk = await skapaLänk('ark', innehallDok.id, post.foralder, innehallDok.titel || titel)
    post.oppnad = { typ: 'ark', id: innehallDok.id, länk: länk.id }
    post.version += 1
    post.andrad = new Date().toISOString()
    await skrivObjekt(post)
    return { objekt: länk, innehall: innehallDok }
  }

  async function skapaNative({ typ, titel = '', foralder = null } = {}) {
    await säkerställ()
    const parent = valideraFörälder(foralder)
    let innehallDok
    if (typ === 'dokument') {
      innehallDok = await skapaDokument(dataDir, { titel })
    } else if (typ === 'ark') {
      innehallDok = await skapaArk(dataDir, { titel })
    } else if (typ === 'presentation') {
      innehallDok = await skapaPresentation(dataDir, { titel })
    } else {
      throw fel(400, 'Okänd dokumenttyp')
    }

    const länk = await skapaLänk(typ, innehallDok.id, parent, innehallDok.titel || titel)
    return { objekt: länk, innehall: innehallDok }
  }

  async function ändra(id, ändringar = {}) {
    await säkerställ()
    const original = hämtaObjekt(id)
    const post = { ...original }

    if (!Number.isInteger(ändringar.version)) throw fel(400, 'version krävs')
    if (ändringar.version !== post.version) {
      return { konflikt: true, aktuell: post }
    }

    let foralder = post.foralder
    if ('foralder' in ändringar) {
      const ny = ändringar.foralder ?? null
      valideraFörälder(ny, post.id)
      foralder = ny
    }

    let namn = post.namn
    if (typeof ändringar.namn === 'string') {
      namn = normaliseraFilnamn(ändringar.namn)
    }
    if (namn !== post.namn || foralder !== post.foralder) {
      namn = uniktNamn(namn, foralder, post.id)
    }
    // Ett namnbyte i Drive är ett medvetet val; då slutar titeln i ting styra.
    if (namn !== post.namn) post.synkadTitel = null

    if ('farg' in ändringar) {
      const ny = ändringar.farg
      if (ny === null || ny === '') {
        post.farg = null
      } else if (typeof ny === 'string' && /^#[0-9a-f]{6}$/i.test(ny)) {
        post.farg = ny.toLowerCase()
      } else {
        throw fel(400, 'Ogiltig färg')
      }
    }

    post.namn = namn
    post.foralder = foralder
    post.version += 1
    post.andrad = new Date().toISOString()
    await skrivObjekt(post)
    Object.assign(original, post)
    return { objekt: post }
  }

  // Delning: en valfri länk (vem som helst med token) och/eller namngivna
  // externa inbjudningar (en token per e-postadress). Tokens är slumpade
  // UUID:er (122 bitar) — oguessbara, och varje token pekar bara på det EGNA
  // objektet den skapades för. Ingen riktig e-post skickas (simulerat/demo-
  // läge) — anroparen får tillbaka en länk att dela manuellt.
  function saneraRättighet(r) {
    return r === 'redigera' ? 'redigera' : 'visa'
  }

  async function skapaDelningslänk(id, { rattighet } = {}) {
    await säkerställ()
    const post = hämtaObjekt(id)
    post.delning ??= { lank: null, inbjudna: [] }
    post.delning.lank = {
      token: randomUUID(),
      rattighet: saneraRättighet(rattighet),
      skapad: new Date().toISOString(),
    }
    post.andrad = new Date().toISOString()
    await skrivObjekt(post)
    return { objekt: post }
  }

  async function inaktiveraDelningslänk(id) {
    await säkerställ()
    const post = hämtaObjekt(id)
    if (post.delning) post.delning.lank = null
    post.andrad = new Date().toISOString()
    await skrivObjekt(post)
    return { objekt: post }
  }

  async function bjudInExtern(id, { epost, rattighet } = {}) {
    await säkerställ()
    const post = hämtaObjekt(id)
    const ren = normaliseraEpost(epost)
    if (!ren) throw fel(400, 'Ogiltig e-postadress')
    post.delning ??= { lank: null, inbjudna: [] }
    post.delning.inbjudna = post.delning.inbjudna.filter((i) => i.epost !== ren)
    post.delning.inbjudna.push({
      token: randomUUID(),
      epost: ren,
      rattighet: saneraRättighet(rattighet),
      skapad: new Date().toISOString(),
    })
    post.andrad = new Date().toISOString()
    await skrivObjekt(post)
    return { objekt: post }
  }

  async function återkallaInbjudan(id, token) {
    await säkerställ()
    const post = hämtaObjekt(id)
    if (post.delning) {
      post.delning.inbjudna = post.delning.inbjudna.filter((i) => i.token !== token)
    }
    post.andrad = new Date().toISOString()
    await skrivObjekt(post)
    return { objekt: post }
  }

  // Slår upp en delningstoken (länk ELLER inbjudan) mot alla icke-kastade
  // objekt. Linjär sökning är gott nog för arbetsytans storlek (samma
  // avvägning som sok()); tokens är inte avsedda att slås upp ofta.
  function lösDelningstoken(token) {
    if (typeof token !== 'string' || !token) return null
    for (const post of objekt.values()) {
      if (!post.delning || iKorgen(post)) continue
      if (post.delning.lank?.token === token) {
        return { post, rattighet: post.delning.lank.rattighet, extern: null }
      }
      const inbjudan = post.delning.inbjudna?.find((i) => i.token === token)
      if (inbjudan) return { post, rattighet: inbjudan.rattighet, extern: inbjudan.epost }
    }
    return null
  }

  async function markeraOppnad(id) {
    await säkerställ()
    const post = hämtaObjekt(id)
    post.oppnadSenast = new Date().toISOString()
    await skrivObjekt(post)
    return post
  }

  async function senastOppnade(antal = 100, fråga) {
    await säkerställ()
    return katalogsida({
      objekt: [...objekt.values()]
        .filter((post) => post.slag !== 'mapp' && post.oppnadSenast && !iKorgen(post))
        .sort((a, b) => String(b.oppnadSenast ?? '').localeCompare(String(a.oppnadSenast ?? '')))
        .slice(0, Math.max(1, Math.min(500, antal))),
    }, fråga)
  }

  async function växlaStjärna(id) {
    await säkerställ()
    const post = hämtaObjekt(id)
    post.stjarna = !post.stjarna
    post.version += 1
    post.andrad = new Date().toISOString()
    await skrivObjekt(post)
    return post
  }

  async function stjärnmärkta(fråga) {
    await säkerställ()
    return katalogsida({
      objekt: [...objekt.values()]
        .filter((post) => post.stjarna && !iKorgen(post))
        .sort((a, b) => jämförNamn(a.namn, b.namn)),
    }, fråga)
  }

  async function tillPapperskorg(id) {
    await säkerställ()
    const post = hämtaObjekt(id)
    post.kastad = new Date().toISOString()
    post.version += 1
    post.andrad = post.kastad
    await skrivObjekt(post)
    return post
  }

  async function papperskorg() {
    await säkerställ()
    const poster = [...objekt.values()]
      .filter((post) => post.kastad)
      .sort((a, b) => String(b.kastad).localeCompare(String(a.kastad)))
    return { objekt: poster, kvot: kvot() }
  }

  async function återställ(id) {
    await säkerställ()
    const post = hämta(id)
    if (!post || !post.kastad) throw fel(409, 'Objektet ligger inte i papperskorgen')

    let foralder = post.foralder
    const mapp = foralder ? objekt.get(foralder) : null
    if (!mapp || iKorgen(mapp) || mapp.slag !== 'mapp') foralder = null

    post.kastad = null
    post.foralder = foralder
    post.namn = uniktNamn(post.namn, foralder, post.id)
    post.version += 1
    post.andrad = new Date().toISOString()
    await skrivObjekt(post)
    return post
  }

  function samlaTräd(id, sedda = new Set()) {
    if (sedda.has(id)) return []
    sedda.add(id)
    const ut = [id]
    for (const post of objekt.values()) {
      if (post.foralder === id) ut.push(...samlaTräd(post.id, sedda))
    }
    return ut
  }

  // Sök även i grupper och tabellceller. Läs ett dokument i taget och
  // gör sökningen först vid permanent radering, aldrig vid vanlig listning.
  async function kontrolleraRadering(id) {
    await säkerställ()
    const post = hämta(id)
    if (!post) throw fel(404, 'Objektet finns inte')
    if (!post.kastad) throw fel(409, 'Flytta objektet till papperskorgen först')

    const idn = samlaTräd(id)
    const filer = new Set(idn.filter(nyckel => objekt.get(nyckel)?.slag === 'binar'))
    const träffar = []
    function används(värde) {
      if (!värde || typeof värde !== 'object') return false
      if (filer.has(värde.fil)) return true
      return Object.values(värde).some(används)
    }
    if (filer.size) {
      for (const [katalog, app, läs] of [
        ['dokument', 'Skrivaren', lasDokument],
        ['presentationer', 'Presentationer', lasPresentation],
        ['ritningar', 'Rita', lasRitning],
      ]) {
        let namn
        try {
          namn = await readdir(join(dataDir, katalog))
        } catch (e) {
          if (e.code === 'ENOENT') continue
          throw e
        }
        for (const fil of namn.sort()) {
          if (!fil.endsWith('.json') || !giltigtUuid(fil.slice(0, -5))) continue
          const dok = await läs(dataDir, fil.slice(0, -5))
          if (används(dok)) träffar.push([fil, app + ' – ' + dok.titel])
        }
      }
    }
    if (!post.kastad || !objekt.has(id)) throw fel(409, 'Papperskorgen har ändrats')
    // Koden knyter bekräftelsen till listan. I den lokala utgåvan
    // räcker en kontrollsumma för att upptäcka ändringar mellan dialogerna.
    let kod = ''
    if (träffar.length) {
      const lista = Buffer.from(JSON.stringify([idn, träffar]))
      kod = createHash ? createHash('sha256').update(lista).digest('hex') : String(crc32(lista))
    }
    return { kod, anvandning: träffar.map(([, namn]) => namn), idn }
  }

  async function raderaPermanent(id, bekräftelse = '') {
    const { kod, idn } = await kontrolleraRadering(id)
    if (kod && kod !== bekräftelse) {
      throw fel(409, 'Filer används i andra dokument. Kontrollera listan igen innan du raderar.')
    }
    let borttagna = 0
    for (const objektId of idn) {
      const aktuell = objekt.get(objektId)
      if (!aktuell) continue
      if (aktuell.blob && giltigtUuid(aktuell.blob)) {
        await rm(blobVag(aktuell.blob), { force: true })
        if (aktuell.slag === 'binar') använt = Math.max(0, använt - (Number(aktuell.storlek) || 0))
      }
      for (const version of aktuell.versioner ?? []) {
        if (!giltigtUuid(version.blob)) continue
        await rm(blobVag(version.blob), { force: true })
        använt = Math.max(0, använt - (Number(version.storlek) || 0))
      }
      // Länken till ett ting-dokument är dokumentets plats i Drive. Raderas
      // den för alltid ska dokumentet följa med; annars skapar nästa synk en
      // ny länk och det raderade dyker upp igen.
      if (aktuell.mal?.typ && aktuell.mal?.id) {
        if (aktuell.mal.typ === 'dokument') await taBortDokument(dataDir, aktuell.mal.id)
        else if (aktuell.mal.typ === 'ark') await taBortArk(dataDir, aktuell.mal.id)
        else if (aktuell.mal.typ === 'presentation') await taBortPresentation(dataDir, aktuell.mal.id)
      }
      await rm(objektVag(objektId), { force: true })
      objekt.delete(objektId)
      söktexterÄndrade = true
      if (aktuell.mal?.typ && aktuell.mal?.id) {
        nativeNycklar.delete(`${aktuell.mal.typ}:${aktuell.mal.id}`)
      }
      borttagna += 1
    }
    return { borttagna }
  }

  async function sok(q, fråga) {
    await säkerställ()
    const text = String(q ?? '').normalize('NFC').trim().toLocaleLowerCase('sv')
    if (!text) return { objekt: [] }
    const poster = [...objekt.values()]
      .filter((post) => post.namn.toLocaleLowerCase('sv').includes(text) && !iKorgen(post))
    if (fråga?.has('sida')) return katalogsida({ objekt: poster }, fråga)
    return { objekt: poster.sort((a, b) => jämförNamn(a.namn, b.namn)).slice(0, 200) }
  }

  // Håll söktexten utanför objekt som skickas till klienter. Versionsbyte
  // ger ny blobnyckel. Begränsa även minnet om alla filer är ren text.
  const söktexter = new Map()
  let byggerIndex
  async function fyllSöktexter() {
    söktexterÄndrade = false
    const urval = [...objekt.values()].filter(p => p.slag === 'binar' && p.mime === MIME.text &&
      p.storlek <= 16384 && giltigtUuid(p.blob) && !iKorgen(p))
      .sort((a, b) => b.andrad.localeCompare(a.andrad)).slice(0, 2000)
    const aktuella = new Set(urval.map(p => p.blob))
    for (const id of söktexter.keys()) if (!aktuella.has(id)) söktexter.delete(id)
    const saknas = [...aktuella].filter(id => !söktexter.has(id))
    for (let i = 0; i < saknas.length; i += 16) {
      await Promise.all(saknas.slice(i, i + 16).map(async id => {
        try {
          const text = (await readFile(blobVag(id), 'utf8')).normalize().replace(/\s+/gu, ' ')
          söktexter.set(id, { text, gemener: text.toLowerCase() })
        } catch (fel) {
          if (fel.code !== 'ENOENT') throw fel
        }
      }))
    }
  }

  async function sökFiler(ord, sedan) {
    await säkerställ()
    while (söktexterÄndrade || byggerIndex) {
      byggerIndex ??= fyllSöktexter().catch(fel => {
        söktexterÄndrade = true
        throw fel
      }).finally(() => { byggerIndex = null })
      await byggerIndex
    }
    // Läs aktuell version och kontrollera synligheten efter sista await.
    const träffar = []
    for (const p of objekt.values()) {
      if (p.slag !== 'binar' || p.andrad < sedan) continue
      const del = söktexter.get(p.blob)
      const namn = p.namn.normalize().toLowerCase()
      if (ord.every(o => namn.includes(o) || del?.gemener.includes(o)) && !iKorgen(p)) {
        träffar.push({ id: p.id, namn: p.namn, andrad: p.andrad, text: del?.text ?? '' })
      }
    }
    return träffar.sort((a, b) => b.andrad.localeCompare(a.andrad)).slice(0, 11)
  }

  async function senaste(antal = 100, fråga) {
    await säkerställ()
    return katalogsida({
      objekt: [...objekt.values()]
        .filter((post) => !iKorgen(post))
        .sort((a, b) => String(b.andrad ?? '').localeCompare(String(a.andrad ?? '')))
        .slice(0, Math.max(1, Math.min(500, antal))),
    }, fråga)
  }

  // Ordna skrivningar mot samma index så att t.ex. en stjärna inte
  // skriver över ett namnbyte som ännu inte hunnit flyttas till disk.
  let ändringskö = Promise.resolve()
  function iTur(åtgärd) {
    return (...argumenten) => {
      const svar = ändringskö.then(() => åtgärd(...argumenten))
      ändringskö = svar.then(() => {}, () => {})
      return svar
    }
  }

  return {
    init: säkerställ,
    importeraGrafik: iTur(importeraGrafik),
    synligtMål(typ, id) {
      const länk = objekt.get(nativeNycklar.get(typ + ':' + id))
      return !länk || !iKorgen(länk)
    },
    sökFiler,
    synkaNative: iTur(synkaNative),
    lista,
    senaste,
    senastOppnade,
    markeraOppnad: iTur(markeraOppnad),
    kvot,
    skapaMapp: iTur(skapaMapp),
    mappar,
    laddaUpp: iTur(laddaUpp),
    kopieraObjekt: iTur(kopieraObjekt),
    exporteraNative,
    exporteraKontor: exportval => köaZip(null, exportval),
    batchZip: zipIndex || !Worker ? batchZip : köaZip,
    versioner,
    nyVersion: iTur(nyVersion),
    versionInnehall,
    återställVersion: iTur(återställVersion),
    hämta: hämtaObjekt,
    innehall,
    läsInnehåll,
    oppna: iTur(oppna),
    skapaNative: iTur(skapaNative),
    ändra: iTur(ändra),
    skapaDelningslänk: iTur(skapaDelningslänk),
    inaktiveraDelningslänk: iTur(inaktiveraDelningslänk),
    bjudInExtern: iTur(bjudInExtern),
    återkallaInbjudan: iTur(återkallaInbjudan),
    lösDelningstoken,
    växlaStjärna: iTur(växlaStjärna),
    stjärnmärkta,
    tillPapperskorg: iTur(tillPapperskorg),
    papperskorg,
    återställ: iTur(återställ),
    kontrolleraRadering,
    raderaPermanent: iTur(raderaPermanent),
    sok,
    filTak,
    tak,
    zipTak,
  }
}
