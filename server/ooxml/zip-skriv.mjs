// Skriver zip-arkiv (Office Open XML) utan tredjepartsberoenden.
// Vi använder deflate (metod 8) som standard, en enda disk och en vanlig
// central katalog. CRC32 återanvänds från läsaren så att båda sidorna räknar
// på samma sätt.

import { deflateRawSync } from 'node:zlib'
import { crc32 } from './zip.mjs'

const SIGNATUR_LOKAL = 0x04034b50
const SIGNATUR_CENTRAL = 0x02014b50
const SIGNATUR_EOCD = 0x06054b50

const FLAGGOR_UTF8 = 0x0800
const METOD_DEFLATE = 8

const MAX_POSTER = 2000

// DOS-tid har två sekunders upplösning och räknar årtal från 1980.
function dosTid(nu = new Date()) {
  let ar = nu.getFullYear()
  if (ar < 1980) ar = 1980
  if (ar > 2107) ar = 2107

  const tid =
    (nu.getHours() << 11) | (nu.getMinutes() << 5) | Math.floor(nu.getSeconds() / 2)
  const datum = ((ar - 1980) << 9) | ((nu.getMonth() + 1) << 5) | nu.getDate()
  return { tid, datum }
}

function tillBuffer(data) {
  if (Buffer.isBuffer(data)) return data
  if (typeof data === 'string') return Buffer.from(data, 'utf8')
  if (data instanceof Uint8Array) return Buffer.from(data)
  return null
}

function normaliseraPoster(poster, maxPoster) {
  const lista = []

  if (poster instanceof Map) {
    for (const [namn, data] of poster) lista.push({ namn, data })
  } else if (Array.isArray(poster)) {
    for (const post of poster) {
      if (!post || typeof post !== 'object') {
        throw new TypeError('Zip-posten måste vara ett objekt med namn och data')
      }
      lista.push({ namn: post.namn, data: post.data })
    }
  } else {
    throw new TypeError('skrivZip väntar sig en lista eller en Map med poster')
  }

  if (lista.length > maxPoster) {
    throw new Error(`För många zip-poster (${lista.length}, högst ${maxPoster} tillåtna)`)
  }

  const namnSet = new Set()
  return lista.map((post, index) => {
    if (typeof post.namn !== 'string' || post.namn === '') {
      throw new Error(`Zip-post ${index + 1} saknar namn`)
    }
    if (namnSet.has(post.namn)) {
      throw new Error(`Zip-posten "${post.namn}" finns två gånger`)
    }
    namnSet.add(post.namn)

    const data = tillBuffer(post.data)
    if (!data) {
      throw new TypeError(`Zip-posten "${post.namn}" saknar binär data`)
    }
    const namn = Buffer.from(post.namn, 'utf8')
    if (namn.length > 0xffff) {
      throw new Error(`Zip-postens namn "${post.namn}" är för långt`)
    }
    return { namn, data }
  })
}

export function skrivZip(poster, { odf = false, maxPoster = MAX_POSTER } = {}) {
  const lista = normaliseraPoster(poster, Math.min(65534, maxPoster))
  const { tid, datum } = dosTid()

  const lokala = []
  const centrala = []
  let offset = 0

  for (const post of lista) {
    // OpenDocument kräver att den första posten mimetype ligger okomprimerad.
    const metod = odf && offset === 0 ? 0 : METOD_DEFLATE
    const komprimerad = metod === 0 ? post.data : deflateRawSync(post.data, { level: 9 })
    const crc = crc32(post.data)

    if (komprimerad.length > 0xffffffff || post.data.length > 0xffffffff) {
      throw new Error(`Zip-posten "${post.namn.toString('utf8')}" är för stor för zip-formatet`)
    }
    if (offset > 0xffffffff) {
      throw new Error('Zip-arkivet är för stort för zip-formatet (ZIP64 krävs)')
    }

    const lokal = Buffer.alloc(30)
    lokal.writeUInt32LE(SIGNATUR_LOKAL, 0)
    lokal.writeUInt16LE(20, 4)
    lokal.writeUInt16LE(FLAGGOR_UTF8, 6)
    lokal.writeUInt16LE(metod, 8)
    lokal.writeUInt16LE(tid, 10)
    lokal.writeUInt16LE(datum, 12)
    lokal.writeUInt32LE(crc, 14)
    lokal.writeUInt32LE(komprimerad.length, 18)
    lokal.writeUInt32LE(post.data.length, 22)
    lokal.writeUInt16LE(post.namn.length, 26)
    lokal.writeUInt16LE(0, 28)

    const lokalDel = Buffer.concat([lokal, post.namn, komprimerad])
    lokala.push(lokalDel)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(SIGNATUR_CENTRAL, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(FLAGGOR_UTF8, 8)
    central.writeUInt16LE(metod, 10)
    central.writeUInt16LE(tid, 12)
    central.writeUInt16LE(datum, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(komprimerad.length, 20)
    central.writeUInt32LE(post.data.length, 24)
    central.writeUInt16LE(post.namn.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(offset, 42)

    centrala.push(Buffer.concat([central, post.namn]))
    offset += lokalDel.length
  }

  const centralBuf = Buffer.concat(centrala)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(SIGNATUR_EOCD, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(lista.length, 8)
  eocd.writeUInt16LE(lista.length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...lokala, centralBuf, eocd])
}
