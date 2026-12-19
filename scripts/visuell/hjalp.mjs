// Gemensam bildjämförelse: PDF → PNG och SSIM/medelavvikelse med ffmpeg och
// ImageMagick. Ingen tredjepart i Node.

import { mkdir, readdir, rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

export function konverteraTillPdf(fil, mapp, profil) {
  const svar = spawnSync(
    'soffice',
    [
      '--headless',
      `-env:UserInstallation=file://${profil}`,
      '--convert-to',
      'pdf',
      '--outdir',
      mapp,
      fil,
    ],
    { encoding: 'utf8', timeout: 180_000 },
  )
  if (svar.status !== 0) {
    throw new Error(svar.stderr || svar.stdout || 'soffice misslyckades')
  }
  return fil.replace(/\.[^.]+$/, '.pdf')
}

export async function pdfTillPng(pdf, mapp, prefix, dpi = 96) {
  await mkdir(mapp, { recursive: true })
  const svar = spawnSync('pdftoppm', ['-r', String(dpi), '-png', pdf, join(mapp, prefix)], {
    encoding: 'utf8',
    timeout: 120_000,
  })
  if (svar.status !== 0) throw new Error(svar.stderr || 'pdftoppm misslyckades')
  const filer = (await readdir(mapp))
    .filter((fil) => fil.startsWith(`${prefix}-`) && fil.endsWith('.png'))
    .sort((a, b) => {
      const na = Number(a.match(/-(\d+)\.png$/)?.[1] ?? 0)
      const nb = Number(b.match(/-(\d+)\.png$/)?.[1] ?? 0)
      return na - nb
    })
  return filer.map((fil) => join(mapp, fil))
}

export function sidor(pdf) {
  const svar = spawnSync('pdfinfo', [pdf], { encoding: 'utf8' })
  const match = /^Pages:\s+(\d+)/m.exec(svar.stdout ?? '')
  return match ? Number(match[1]) : 0
}

export async function normaliseraBild(källa, mål, bredd, höjd) {
  const svar = spawnSync('magick', [
    källa,
    '-resize',
    `${bredd}x${höjd}`,
    '-background',
    'white',
    '-gravity',
    'center',
    '-extent',
    `${bredd}x${höjd}`,
    mål,
  ], { encoding: 'utf8' })
  if (svar.status !== 0) throw new Error(svar.stderr || 'magick misslyckades')
  return mål
}

export function ssim(a, b) {
  const svar = spawnSync('ffmpeg', [
    '-hide_banner',
    '-i', a,
    '-i', b,
    '-lavfi', 'ssim',
    '-f', 'null',
    '-',
  ], { encoding: 'utf8', timeout: 60_000 })
  const text = `${svar.stderr ?? ''}\n${svar.stdout ?? ''}`
  const match = /All:([0-9.]+)/.exec(text)
  return match ? Number(match[1]) : 0
}

export function medelAvvikelse(a, b) {
  const svar = spawnSync('magick', [
    a,
    b,
    '-compose', 'difference',
    '-composite',
    '-colorspace', 'gray',
    '-format', '%[fx:mean]',
    'info:',
  ], { encoding: 'utf8', timeout: 60_000 })
  const varde = Number((svar.stdout ?? '').trim())
  return Number.isFinite(varde) ? varde : 1
}

export async function jämförSidor(våra, deras, { bredd, höjd, mapp }) {
  const antal = Math.min(våra.length, deras.length)
  const resultat = []
  for (let i = 0; i < antal; i += 1) {
    const a = join(mapp, `normaliserad-vår-${i + 1}.png`)
    const b = join(mapp, `normaliserad-deras-${i + 1}.png`)
    await normaliseraBild(våra[i], a, bredd, höjd)
    await normaliseraBild(deras[i], b, bredd, höjd)
    resultat.push({
      sida: i + 1,
      ssim: Number(ssim(a, b).toFixed(4)),
      avvikelse: Number(medelAvvikelse(a, b).toFixed(4)),
    })
  }
  return {
    sidor: resultat,
    sidaAntal: { vår: våra.length, deras: deras.length },
  }
}

export async function städa(...mappar) {
  for (const mapp of mappar) await rm(mapp, { recursive: true, force: true })
}
