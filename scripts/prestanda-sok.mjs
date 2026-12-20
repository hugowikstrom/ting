// Mät ett kallt och ett varmt index utan att ändra någon arbetsyta.
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { skapaSökindex } from '../server/sok.mjs'
import { skrivJson } from '../server/lagring.mjs'

await mkdir('var/prestanda', { recursive: true })
const data = await mkdtemp('var/prestanda/sok-')
const index = skapaSökindex(data)
const fil = i => join(data, 'uppgifter/uppgifter', i + '.json')
const post = i => ({
  id: String(i), typ: 'uppgift', titel: 'Månadsmöte ' + i,
  andrad: new Date(1700000000000 + i).toISOString(),
  anteckning: 'Granska protokollet före nästa avstämning. '.repeat(12) + 'Beställning-' + i,
})
async function mät(ord, antal) {
  const start = performance.now()
  const träffar = await index.sök('uppgifter', ord)
  const tid = performance.now() - start
  assert.equal(träffar.length, antal)
  return tid
}
try {
  await mkdir(join(data, 'uppgifter/uppgifter'), { recursive: true })
  for (let i = 0; i < 10000; i += 25) {
    await Promise.all(Array.from({ length: 25 }, (_, j) => writeFile(fil(i+j), JSON.stringify(post(i+j)))))
  }
  const kall = await mät('protokoll', 11)
  const tider = []
  for (let i = 0; i < 100; i++) tider.push(await mät('beställning-' + (9000+i), 1))
  tider.sort((a,b) => a-b)
  const vanlig = await mät('protokoll', 11)
  await skrivJson(fil(9000), { ...post(9000), anteckning: 'Äppelträden' })
  const ändrad = await mät('äppelträd', 1)
  await mät('beställning-9000', 0)
  console.log({ kall, median: tider[49], p95: tider[94], vanlig, ändrad })
} finally {
  index.stäng()
  await rm(data, { force: true, recursive: true })
}
