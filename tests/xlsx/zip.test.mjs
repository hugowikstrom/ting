import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync } from 'node:zlib'
import { lasZip, crc32 } from '../../server/xlsx/zip.mjs'

function byggZip(poster) {
  const lokala = []
  const centrala = []
  let offset = 0

  for (const post of poster) {
    const namn = Buffer.from(post.namn, 'utf8')
    const data = Buffer.from(post.data ?? '')
    const metod = post.metod === 0 ? 0 : 8
    const komprimerad = metod === 0 ? data : deflateRawSync(data)
    const crc = post.crc ?? crc32(data)
    const uppackad = post.deklaradUppackad ?? data.length

    const lokal = Buffer.alloc(30)
    lokal.writeUInt32LE(0x04034b50, 0)
    lokal.writeUInt16LE(20, 4)
    lokal.writeUInt16LE(0, 6)
    lokal.writeUInt16LE(metod, 8)
    lokal.writeUInt16LE(0, 10)
    lokal.writeUInt16LE(0, 12)
    lokal.writeUInt32LE(crc, 14)
    lokal.writeUInt32LE(komprimerad.length, 18)
    lokal.writeUInt32LE(uppackad, 22)
    lokal.writeUInt16LE(namn.length, 26)
    lokal.writeUInt16LE(0, 28)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0, 8)
    central.writeUInt16LE(metod, 10)
    central.writeUInt16LE(0, 12)
    central.writeUInt16LE(0, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(komprimerad.length, 20)
    central.writeUInt32LE(uppackad, 24)
    central.writeUInt16LE(namn.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(offset, 42)

    const lokalDel = Buffer.concat([lokal, namn, komprimerad])
    lokala.push(lokalDel)
    centrala.push(Buffer.concat([central, namn]))
    offset += lokalDel.length
  }

  const centralBuf = Buffer.concat(centrala)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(poster.length, 8)
  eocd.writeUInt16LE(poster.length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...lokala, centralBuf, eocd])
}

test('crc32 ger kända värden', () => {
  assert.equal(crc32(Buffer.from('abc')), 0x352441c2)
  assert.equal(crc32(Buffer.alloc(0)), 0)
})

test('läser lagrade och deflaterade poster', () => {
  const text = 'Hej, ting. '.repeat(100)
  const zip = byggZip([
    { namn: 'lagrad.txt', data: text, metod: 0 },
    { namn: 'packad.txt', data: text, metod: 8 },
    { namn: 'tom.txt', data: '', metod: 0 },
  ])

  const poster = lasZip(zip)
  assert.deepEqual([...poster.keys()], ['lagrad.txt', 'packad.txt', 'tom.txt'])
  assert.equal(poster.get('lagrad.txt').toString('utf8'), text)
  assert.equal(poster.get('packad.txt').toString('utf8'), text)
  assert.equal(poster.get('tom.txt').length, 0)
})

test('avvisar fil utan EOCD', () => {
  const zip = byggZip([{ namn: 'a.txt', data: 'a' }])
  zip.writeUInt32LE(0, zip.length - 22)
  assert.throws(() => lasZip(zip), /EOCD/)
})

test('verifierar CRC32', () => {
  const zip = byggZip([{ namn: 'a.txt', data: 'abcdef', crc: 1 }])
  assert.throws(() => lasZip(zip), /CRC32/)
})

test('en zip-bomb med orimlig uppackad storlek avvisas', () => {
  const zip = byggZip([
    { namn: 'bomb.txt', data: 'x', deklaradUppackad: 100 * 1024 * 1024 },
  ])
  assert.throws(() => lasZip(zip), /för stor när den packas upp/)
})

test('en post som ljuger om sin storlek avvisas', () => {
  const data = Buffer.alloc(200 * 1024)
  const zip = byggZip([{ namn: 'lögn.txt', data, deklaradUppackad: 10 }])
  assert.throws(() => lasZip(zip), /packas upp/)
})

test('tak för uppackad total, antal poster och komprimerad storlek', () => {
  const tva = byggZip([
    { namn: 'a.txt', data: Buffer.alloc(1000) },
    { namn: 'b.txt', data: Buffer.alloc(1000) },
  ])
  assert.throws(() => lasZip(tva, { maxUppackad: 1500 }), /packas upp/)
  assert.throws(() => lasZip(tva, { maxPoster: 1 }), /för många poster/)
  assert.throws(() => lasZip(tva, { maxKomprimerad: 100 }), /för stor/)
})

test('avvisar okänd komprimeringsmetod', () => {
  const zip = byggZip([{ namn: 'a.txt', data: 'a' }])
  // Metodfältet ligger på offset 8 i den lokala rubriken och offset 10 i
  // den centrala katalogen; byt bara i den centrala posten.
  const centralStart = zip.readUInt32LE(zip.length - 22 + 16)
  zip.writeUInt16LE(12, centralStart + 10)
  assert.throws(() => lasZip(zip), /komprimeringsmetod 12/)
})
