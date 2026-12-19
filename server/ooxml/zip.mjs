// Läsning av zip-arkiv (Office Open XML). Ingen tredjepart, bara node:zlib.
// Vi håller oss till det som en xlsx-fil faktiskt använder: en enda disk,
// central katalog och metod 0 (lagrad) eller 8 (deflate).

import { inflateRawSync } from 'node:zlib'

export const ZIP_GRANSER = {
  maxPoster: 2000,
  maxKomprimerad: 8 * 1024 * 1024,
  maxUppackad: 100 * 1024 * 1024,
  maxPerPost: 64 * 1024 * 1024,
}

// Word- och PowerPoint-filer är större än kalkylark: de bär bilder och
// mediamappar. Samma skydd mot dekompressionsbomber, bara högre tak.
export const ZIP_GRANSER_KONTOR = Object.freeze({
  maxPoster: 5000,
  maxKomprimerad: 32 * 1024 * 1024,
  maxUppackad: 200 * 1024 * 1024,
  maxPerPost: 64 * 1024 * 1024,
})

const SIGNATUR_EOCD = 0x06054b50
const SIGNATUR_CENTRAL = 0x02014b50
const SIGNATUR_LOKAL = 0x04034b50

const CRC_TABELL = (() => {
  const tabell = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    tabell[i] = c >>> 0
  }
  return tabell
})()

export function crc32(data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data)
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABELL[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function fel(meddelande) {
  return new Error(meddelande)
}

function hittaEocd(buf) {
  const slut = buf.length - 22
  const start = Math.max(0, slut - 0xffff)
  for (let i = slut; i >= start; i--) {
    if (buf.readUInt32LE(i) === SIGNATUR_EOCD) return i
  }
  return -1
}

function avkodaNamn(buf, flaggor) {
  // Bit 11 betyder UTF-8. I praktiken är alla xlsx-namn ASCII.
  return buf.toString('utf8')
}

// Listar postnamnen i ett zip-arkiv utan att packa upp något. Används för att
// känna igen docx/pptx/xlsx från deras innehåll (Content_Types + delnamn) utan
// att först dekomprimera hela filen.
export function listaZipNamn(data, granser = {}) {
  const tak = { ...ZIP_GRANSER, ...granser }
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data)

  if (buf.length < 22) throw fel('Filen är för kort för att vara ett zip-arkiv')
  if (buf.length > tak.maxKomprimerad) throw fel('Zip-filen är för stor')

  const eocd = hittaEocd(buf)
  if (eocd < 0) throw fel('Hittar inte slutet av zip-arkivet (EOCD)')

  const antalPoster = buf.readUInt16LE(eocd + 10)
  const centralStorlek = buf.readUInt32LE(eocd + 12)
  const centralStart = buf.readUInt32LE(eocd + 16)

  if (antalPoster === 0xffff || centralStart === 0xffffffff || centralStorlek === 0xffffffff) {
    throw fel('ZIP64-arkiv stöds inte')
  }
  if (antalPoster > tak.maxPoster) throw fel('Zip-filen har för många poster')
  if (centralStart + centralStorlek > buf.length) {
    throw fel('Zip-arkivets centrala katalog är utanför filen')
  }

  const namn = []
  let offset = centralStart
  for (let n = 0; n < antalPoster; n++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== SIGNATUR_CENTRAL) {
      throw fel('Zip-arkivets centrala katalog är trasig')
    }
    const flaggor = buf.readUInt16LE(offset + 8)
    const namnLangd = buf.readUInt16LE(offset + 28)
    const extraLangd = buf.readUInt16LE(offset + 30)
    const kommentarLangd = buf.readUInt16LE(offset + 32)
    if (namnLangd === 0 || offset + 46 + namnLangd > buf.length) {
      throw fel('Zip-posten saknar giltigt namn')
    }
    if (flaggor & 0x1) throw fel('Zip-posten är krypterad, det stöds inte')
    namn.push(avkodaNamn(buf.subarray(offset + 46, offset + 46 + namnLangd), flaggor))
    offset += 46 + namnLangd + extraLangd + kommentarLangd
  }
  return namn
}

// Läser ett zip-arkiv och returnerar en Map med postnamn som nyckel.
// granser kan skrivas över i tester.
export function lasZip(data, granser = {}) {
  const tak = { ...ZIP_GRANSER, ...granser }
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data)

  if (buf.length < 22) {
    throw fel('Filen är för kort för att vara ett zip-arkiv')
  }
  if (buf.length > tak.maxKomprimerad) {
    throw fel(
      `Zip-filen är för stor (${buf.length} byte, högst ${tak.maxKomprimerad} byte tillåtna)`,
    )
  }

  const eocd = hittaEocd(buf)
  if (eocd < 0) {
    throw fel('Hittar inte slutet av zip-arkivet (EOCD)')
  }

  const disk = buf.readUInt16LE(eocd + 4)
  const centralDisk = buf.readUInt16LE(eocd + 6)
  const posterDennaDisk = buf.readUInt16LE(eocd + 8)
  const antalPoster = buf.readUInt16LE(eocd + 10)
  const centralStorlek = buf.readUInt32LE(eocd + 12)
  const centralStart = buf.readUInt32LE(eocd + 16)

  if (disk !== 0 || centralDisk !== 0 || posterDennaDisk !== antalPoster) {
    throw fel('Flerdelade zip-arkiv stöds inte')
  }
  if (antalPoster === 0xffff || centralStart === 0xffffffff || centralStorlek === 0xffffffff) {
    throw fel('ZIP64-arkiv stöds inte')
  }
  if (antalPoster > tak.maxPoster) {
    throw fel(`Zip-filen har för många poster (${antalPoster}, högst ${tak.maxPoster} tillåtna)`)
  }
  if (centralStart + centralStorlek > buf.length) {
    throw fel('Zip-arkivets centrala katalog är utanför filen')
  }

  const poster = new Map()
  let offset = centralStart
  let summaUppackad = 0

  for (let n = 0; n < antalPoster; n++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== SIGNATUR_CENTRAL) {
      throw fel('Zip-arkivets centrala katalog är trasig')
    }

    const flaggor = buf.readUInt16LE(offset + 8)
    const metod = buf.readUInt16LE(offset + 10)
    const crc = buf.readUInt32LE(offset + 16)
    const komprimerad = buf.readUInt32LE(offset + 20)
    const uppackad = buf.readUInt32LE(offset + 24)
    const namnLangd = buf.readUInt16LE(offset + 28)
    const extraLangd = buf.readUInt16LE(offset + 30)
    const kommentarLangd = buf.readUInt16LE(offset + 32)
    const lokalOffset = buf.readUInt32LE(offset + 42)

    if (namnLangd === 0 || offset + 46 + namnLangd > buf.length) {
      throw fel('Zip-posten saknar giltigt namn')
    }
    const namn = avkodaNamn(
      buf.subarray(offset + 46, offset + 46 + namnLangd),
      flaggor,
    )

    if (flaggor & 0x1) {
      throw fel(`Zip-posten "${namn}" är krypterad, det stöds inte`)
    }
    if (uppackad > tak.maxPerPost) {
      throw fel(
        `Zip-posten "${namn}" är för stor när den packas upp (högst ${tak.maxPerPost} byte per post)`,
      )
    }
    summaUppackad += uppackad
    if (summaUppackad > tak.maxUppackad) {
      throw fel(
        `Zip-filen är för stor när den packas upp (högst ${tak.maxUppackad} byte tillåtna)`,
      )
    }
    if (komprimerad > tak.maxKomprimerad) {
      throw fel(`Zip-posten "${namn}" är för stor`)
    }

    // Katalogposter (namn som slutar på /) innehåller ingen data.
    if (!namn.endsWith('/')) {
      if (lokalOffset + 30 > buf.length || buf.readUInt32LE(lokalOffset) !== SIGNATUR_LOKAL) {
        throw fel(`Zip-posten "${namn}" saknar giltig lokal rubrik`)
      }
      const lokalNamnLangd = buf.readUInt16LE(lokalOffset + 26)
      const lokalExtraLangd = buf.readUInt16LE(lokalOffset + 28)
      const dataStart = lokalOffset + 30 + lokalNamnLangd + lokalExtraLangd
      const dataSlut = dataStart + komprimerad

      if (dataSlut > buf.length) {
        throw fel(`Zip-posten "${namn}" är trunkerad`)
      }

      const rå = buf.subarray(dataStart, dataSlut)
      let innehall
      if (metod === 0) {
        innehall = Buffer.from(rå)
      } else if (metod === 8) {
        try {
          innehall = inflateRawSync(rå, { maxOutputLength: Math.max(1, uppackad + 1) })
        } catch (felInflate) {
          if (felInflate.code === 'ERR_BUFFER_TOO_LARGE') {
            throw fel(`Zip-posten "${namn}" packas upp till mer än den angivna storleken`)
          }
          throw fel(`Kan inte packa upp zip-posten "${namn}": ${felInflate.message}`)
        }
      } else {
        throw fel(`Zip-posten "${namn}" använder komprimeringsmetod ${metod}, som inte stöds`)
      }

      if (innehall.length !== uppackad) {
        throw fel(
          `Zip-posten "${namn}" har fel storlek efter uppackning (${innehall.length} mot ${uppackad} byte)`,
        )
      }
      if (crc32(innehall) !== crc) {
        throw fel(`CRC32 stämmer inte för zip-posten "${namn}"`)
      }

      poster.set(namn, innehall)
    }

    offset += 46 + namnLangd + extraLangd + kommentarLangd
  }

  return poster
}
