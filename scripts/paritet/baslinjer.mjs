// UI-baslinjer för paritetsloopen. Baslinjen är vår egen tidigare skärmbild,
// inte Google: den fångar visuella regressioner mellan varv. Arbetsbaslinjer
// ligger i var/paritet/baslinjer/ och uppdateras bara med en explicit flagga.

import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { ROT } from '../e2e/hjalp.mjs'
import { slug } from './rapport.mjs'
import { ssim } from '../visuell/hjalp.mjs'

const TROSKEL = 0.985

export function skapaBaslinjeJämförare({ katalog, uppdatera = false, tröskel = TROSKEL }) {
  const rot = join(ROT, 'var', 'paritet', 'baslinjer')

  return async function jämför({ scenario, steg, fil }) {
    if (!steg.skarmbild) return null
    const relativ = join(scenario.app, slug(scenario.id), steg.skarmbild)
    const baslinje = join(rot, relativ)

    if (uppdatera || !existsSync(baslinje)) {
      await mkdir(dirname(baslinje), { recursive: true })
      await copyFile(fil, baslinje)
      return null
    }

    const värde = ssim(baslinje, fil)
    if (värde >= tröskel) return null

    const diffMapp = join(katalog, 'diff')
    await mkdir(diffMapp, { recursive: true })
    const diff = join(diffMapp, `${slug(scenario.id)}-${steg.skarmbild}`)
    const svar = spawnSync('magick', [
      baslinje,
      fil,
      '-compose', 'difference',
      '-composite',
      diff,
    ], { encoding: 'utf8' })
    if (svar.status !== 0) {
      // Diffbilden är ett stöd, inte ett krav; fyndet gäller ändå.
    }

    return {
      titel: `Visuell avvikelse i "${steg.namn}" (SSIM ${värde.toFixed(4)})`,
      förväntat: `SSIM ≥ ${tröskel}`,
      fick: `${värde.toFixed(4)} mot baslinjen`,
      allvar: 'P3',
      klass: 'utseende',
      skarmbild: steg.skarmbild,
      ssim: värde,
    }
  }
}

export async function lasBaslinjeManifest() {
  const fil = join(ROT, 'var', 'paritet', 'baslinjer', 'manifest.json')
  if (!existsSync(fil)) return null
  return JSON.parse(await readFile(fil, 'utf8'))
}

export async function skrivBaslinjeManifest(data) {
  const fil = join(ROT, 'var', 'paritet', 'baslinjer', 'manifest.json')
  await mkdir(dirname(fil), { recursive: true })
  await writeFile(fil, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
}
