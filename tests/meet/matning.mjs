// Mäter urskiljningen mot provsekvenserna och skriver bilder under var/.
// Körs för hand:  node tests/meet/matning.mjs
// Med --bilder sparas en PNG per scen med kamerabild, sanning och mask.

import { deflateSync } from 'node:zlib'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { skapaUrskiljning } from '../../web/meet/urskiljning.js'
import { SCENER, skapaScen, ellipsmask, kör } from './urskiljning-prov.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))

function crc32(buf) {
  let c = ~0
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}

function bit(typ, data) {
  const längd = Buffer.alloc(4)
  längd.writeUInt32BE(data.length)
  const kropp = Buffer.concat([Buffer.from(typ, 'latin1'), data])
  const summa = Buffer.alloc(4)
  summa.writeUInt32BE(crc32(kropp))
  return Buffer.concat([längd, kropp, summa])
}

// Minimal PNG, sann färg utan alfa. Bara node:zlib behövs.
function png(bredd, höjd, rgb) {
  const rader = Buffer.alloc((bredd * 3 + 1) * höjd)
  for (let y = 0; y < höjd; y++) {
    rader[y * (bredd * 3 + 1)] = 0
    rgb.copy
      ? rgb.copy(rader, y * (bredd * 3 + 1) + 1, y * bredd * 3, (y + 1) * bredd * 3)
      : Buffer.from(rgb.subarray(y * bredd * 3, (y + 1) * bredd * 3))
        .copy(rader, y * (bredd * 3 + 1) + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(bredd, 0)
  ihdr.writeUInt32BE(höjd, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bit('IHDR', ihdr),
    bit('IDAT', deflateSync(rader, { level: 9 })),
    bit('IEND', Buffer.alloc(0)),
  ])
}

// Tre paneler bredvid varandra: kamerabilden, sanningen och maskens resultat.
function paneler(bredd, höjd, rgba, sanning, mask) {
  const ut = Buffer.alloc(bredd * 3 * höjd * 3)
  const sätt = (panel, x, y, r, g, b) => {
    const k = (y * bredd * 3 + panel * bredd + x) * 3
    ut[k] = r; ut[k + 1] = g; ut[k + 2] = b
  }
  for (let y = 0; y < höjd; y++) {
    for (let x = 0; x < bredd; x++) {
      const i = y * bredd + x
      sätt(0, x, y, rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2])
      const s = sanning[i] ? 255 : 30
      sätt(1, x, y, s, s, s)
      const m = mask[i]
      // Grön där masken och sanningen är överens, röd där de inte är det.
      const rätt = (m >= 128) === Boolean(sanning[i])
      sätt(2, x, y, rätt ? m * 0.3 : 220, rätt ? Math.max(40, m) : 60, rätt ? m * 0.3 : 60)
    }
  }
  return ut
}

function rad(namn, r) {
  return [
    namn.padEnd(10),
    (r.iou * 100).toFixed(1).padStart(6),
    (r.iouLägst * 100).toFixed(1).padStart(7),
    (r.rätt * 100).toFixed(1).padStart(7),
    (r.missadPerson * 100).toFixed(1).padStart(8),
    (r.läcktBakgrund * 100).toFixed(1).padStart(8),
    (r.flimmer * 100).toFixed(2).padStart(9),
  ].join(' ')
}

const sparaBilder = process.argv.includes('--bilder')
const katalog = `${ROT}var/urskiljning`
if (sparaBilder) await mkdir(katalog, { recursive: true })

console.log('scen         IoU%  lägst%   rätt%  missad%   läckt%  flimmer%')
const alla = { ny: [], rum: [], gammal: [] }
for (const namn of Object.keys(SCENER)) {
  const scen = skapaScen(namn)
  const ny = kör(skapaUrskiljning, scen)
  const rum = kör(skapaUrskiljning, scen, { läsRum: true })
  const gammal = kör(() => ({ mata: () => ellipsmask(scen.bredd, scen.höjd), tillstånd: 'fast' }), scen)
  alla.ny.push(ny)
  alla.rum.push(rum)
  alla.gammal.push(gammal)
  console.log(rad(namn, ny))
  console.log(rad('  (rum)', rum))
  console.log(rad('  (ellips)', gammal))
  if (sparaBilder) {
    const { rgba } = scen.ruta(scen.rutor - 1)
    await writeFile(`${katalog}/${namn}.png`,
      png(scen.bredd * 3, scen.höjd, paneler(scen.bredd, scen.höjd, rgba, ny.sistaSanning, ny.sistaMask)))
  }
}
const snitt = (lista, n) => lista.reduce((s, v) => s + v[n], 0) / lista.length
console.log('—')
console.log(`snitt IoU: ny ${(snitt(alla.ny, 'iou') * 100).toFixed(1)} %, ` +
  `med inläst rum ${(snitt(alla.rum, 'iou') * 100).toFixed(1)} %, ` +
  `fast ellips ${(snitt(alla.gammal, 'iou') * 100).toFixed(1)} %`)
if (sparaBilder) console.log(`bilder i ${katalog}`)
