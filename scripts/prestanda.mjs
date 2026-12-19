// Enkel prestandamätning för motorn på ett stort ark: 2 000 rader × 52
// kolumner, varav en formelkolumn. Körs med `node scripts/prestanda.mjs`.

import { skapaBok } from '../web/ark/motor/bok.js'
import { talTillKol } from '../web/ark/motor/referens.js'

const rader = Number(process.argv[2] ?? 2000)
const kolumner = 52

const celler = {}
for (let rad = 1; rad <= rader; rad += 1) {
  for (let kol = 1; kol <= kolumner - 1; kol += 1) {
    celler[`${talTillKol(kol)}${rad}`] = { v: (rad * 7 + kol) % 100 }
  }
  celler[`${talTillKol(kolumner)}${rad}`] = {
    f: `=SUM(A${rad}:Z${rad})`,
  }
}

const blad = [{
  namn: 'Stort',
  celler,
  rader,
  kolumner,
}]

function mät(namn, fn) {
  const start = performance.now()
  const resultat = fn()
  const ms = performance.now() - start
  console.log(`${namn}: ${ms.toFixed(0)} ms`)
  return { resultat, ms }
}

console.log(`Ark: ${rader} × ${kolumner} (${Object.keys(celler).length} celler)\n`)

const { resultat: motor, ms: första } = mät('Skapa och räkna om', () => {
  const bok = skapaBok(blad, {})
  bok.omrakna()
  return bok
})

const { ms: andra } = mät('Räkna om efter en ändring', () => {
  motor.satt('Stort', 'A1', { v: 12345 })
  motor.omrakna()
})

const { ms: tredje } = mät('Räkna om igen utan ändring', () => {
  motor.omrakna()
})

const { ms: fjärde } = mät('Läs 1 000 cellvärden', () => {
  for (let rad = 1; rad <= 1000; rad += 1) {
    motor.varde('Stort', `${talTillKol(kolumner)}${rad}`)
  }
})

const minne = process.memoryUsage()
console.log(`\nHeap: ${(minne.heapUsed / 1024 / 1024).toFixed(1)} MiB`)
console.log(
  `\nSammanfattning: första ${första.toFixed(0)} ms, ändring ${andra.toFixed(0)} ms, ` +
  `omräkning ${tredje.toFixed(0)} ms, läsning ${fjärde.toFixed(0)} ms`,
)

const gräns = 3000
if ([första, andra, tredje, fjärde].some((ms) => ms > gräns)) {
  console.log(`\nÖver ${gräns} ms — värt att titta på.`)
  process.exitCode = 1
}
