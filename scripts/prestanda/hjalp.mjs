// Gemensam prestandamätning. Mätpunkterna har samma namn i alla appar
// (import, första rendering, tangentlatens, autosave, export) och sparas som
// en baslinje i var/prestanda/<app>.json.
//
//   const p = skapaPrestanda('dokument')
//   await p.mät('import_ms', () => importera(fil))
//   await p.utvärdera({ tak: { import_ms: 5000 } })
//
// Ett grovt brott mot taket fäller körningen. En regression över 2× mot
// baslinjen rapporteras men fäller inte, eftersom mått på en delad maskin
// hoppar.

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ROT, dagensDatum } from '../jamfor-gemensam.mjs'

export function minneMiB() {
  return process.memoryUsage().heapUsed / 1024 / 1024
}

export function skapaPrestanda(app, { rot = ROT } = {}) {
  const mätvärden = {}

  async function mät(namn, fn) {
    const start = performance.now()
    let resultat
    try {
      resultat = fn()
      if (resultat && typeof resultat.then === 'function') resultat = await resultat
    } finally {
      const ms = performance.now() - start
      mätvärden[namn] = Math.round(ms * 100) / 100
      console.log(`${namn}: ${ms.toFixed(1)} ms`)
    }
    return { resultat, ms: mätvärden[namn] }
  }

  function baslinjeVag() {
    return join(rot, 'var', 'prestanda', `${app}.json`)
  }

  async function läsBaslinje() {
    try {
      return JSON.parse(await readFile(baslinjeVag(), 'utf8'))
    } catch {
      return null
    }
  }

  async function utvärdera({ tak = {}, sparaBaslinje = true } = {}) {
    const baslinje = await läsBaslinje()
    const brott = []
    const regressioner = []

    for (const [namn, gräns] of Object.entries(tak)) {
      if (!(namn in mätvärden)) continue
      if (mätvärden[namn] > gräns) {
        brott.push({ namn, värde: mätvärden[namn], tak: gräns })
      }
    }

    if (baslinje?.mätvärden) {
      for (const [namn, värde] of Object.entries(mätvärden)) {
        const tidigare = baslinje.mätvärden[namn]
        if (typeof tidigare !== 'number' || tidigare <= 0) continue
        if (värde > Math.max(tidigare * 2, tidigare + 50)) {
          regressioner.push({ namn, värde, tidigare, faktor: värde / tidigare })
        }
      }
    }

    console.log(`\nHeap: ${minneMiB().toFixed(1)} MiB`)
    if (brott.length) {
      console.log('\nÖver taket:')
      for (const post of brott) console.log(`  ${post.namn}: ${post.värde} ms (tak ${post.tak})`)
      process.exitCode = 1
    }
    if (regressioner.length) {
      console.log('\nRegression mot baslinjen:')
      for (const post of regressioner) {
        console.log(
          `  ${post.namn}: ${post.värde} ms mot ${post.tidigare} ms (${post.faktor.toFixed(1)}×)`,
        )
      }
    }
    if (!brott.length && !regressioner.length) console.log('\nInga brott och inga regressioner.')

    const sammanfattning = { app, datum: dagensDatum(), mätvärden, tak, brott, regressioner }
    await mkdir(join(rot, 'var', 'prestanda'), { recursive: true })
    if (sparaBaslinje) {
      await writeFile(baslinjeVag(), `${JSON.stringify(sammanfattning, null, 2)}\n`, 'utf8')
    }
    return sammanfattning
  }

  return { mät, utvärdera, mätvärden, läsBaslinje }
}
