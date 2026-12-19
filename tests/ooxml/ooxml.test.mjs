import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lasZip, ZIP_GRANSER_KONTOR } from '../../server/ooxml/zip.mjs'
import { lasZip as gammalLasZip } from '../../server/xlsx/zip.mjs'
import { tolkaXml } from '../../server/ooxml/xml.mjs'
import { tolkaXml as gammalTolkaXml } from '../../server/xlsx/xml.mjs'
import { skrivZip } from '../../server/ooxml/zip-skriv.mjs'

function eocd({ antalPoster = 0, centralStorlek = 0, centralStart = 0 } = {}) {
  const buf = Buffer.alloc(22)
  buf.writeUInt32LE(0x06054b50, 0)
  buf.writeUInt16LE(0, 4)
  buf.writeUInt16LE(0, 6)
  buf.writeUInt16LE(antalPoster, 8)
  buf.writeUInt16LE(antalPoster, 10)
  buf.writeUInt32LE(centralStorlek, 12)
  buf.writeUInt32LE(centralStart, 16)
  return buf
}

test('gamla sökvägar re-exporterar samma funktioner', () => {
  assert.equal(gammalLasZip, lasZip)
  assert.equal(gammalTolkaXml, tolkaXml)
})

test('kontor-gränserna är högre men fortfarande begränsade', () => {
  assert.equal(ZIP_GRANSER_KONTOR.maxKomprimerad, 32 * 1024 * 1024)
  assert.equal(ZIP_GRANSER_KONTOR.maxUppackad, 200 * 1024 * 1024)
  assert.ok(ZIP_GRANSER_KONTOR.maxUppackad < Infinity)
})

test('ZIP64-arkiv avvisas', () => {
  const buf = eocd({ antalPoster: 0xffff })
  assert.throws(() => lasZip(buf), /ZIP64/)
})

test('krypterade poster avvisas', () => {
  const namn = Buffer.from('a')
  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE(20, 4)
  central.writeUInt16LE(20, 6)
  central.writeUInt16LE(1, 8) // flagga bit 0 = krypterad
  central.writeUInt16LE(0, 10)
  central.writeUInt16LE(namn.length, 28)
  const buf = Buffer.concat([
    central,
    namn,
    eocd({ antalPoster: 1, centralStorlek: central.length + namn.length }),
  ])
  assert.throws(() => lasZip(buf), /krypterad/)
})

test('skriv och läs tillbaka en post', () => {
  const zip = skrivZip(new Map([['word/document.xml', '<a>Hej & hej</a>']]))
  const poster = lasZip(zip)
  assert.equal(poster.get('word/document.xml').toString('utf8'), '<a>Hej & hej</a>')
})
