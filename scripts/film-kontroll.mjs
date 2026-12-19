// Kontrollerar jämförelsefilmerna: att de finns, är 1920×1080, ligger på
// 20–35 sekunder och går att avkoda från början till slut. Det är en
// smoke-grind för filmerna, inte en granskning av innehållet.
//
//   npm run film:kontroll

import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { ROT } from './jamfor-gemensam.mjs'

const FILMER = [
  ['kalkylark', 'ting-sheets-calc.mp4'],
  ['dokument', 'ting-dokument-writer.mp4'],
  ['presentation', 'ting-presentation-impress.mp4'],
]

function ffprobe(fil) {
  const svar = spawnSync(
    'ffprobe',
    [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height,duration',
      '-of', 'json',
      fil,
    ],
    { encoding: 'utf8' },
  )
  if (svar.error) throw new Error(`ffprobe saknas: ${svar.error.message}`)
  if (svar.status !== 0) {
    throw new Error(`ffprobe kunde inte läsa ${fil}: ${svar.stderr.trim()}`)
  }
  const data = JSON.parse(svar.stdout)
  return data.streams?.[0] ?? {}
}

function spelbar(fil) {
  const svar = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-i', fil, '-f', 'null', '-'],
    { encoding: 'utf8' },
  )
  return svar.status === 0 && !svar.stderr.trim()
}

const fel = []
for (const [namn, filnamn] of FILMER) {
  const fil = join(ROT, 'web/filmer', filnamn)
  try {
    const stream = ffprobe(fil)
    const bredd = Number(stream.width)
    const hojd = Number(stream.height)
    const langd = Number(stream.duration)

    if (bredd !== 1920 || hojd !== 1080) {
      fel.push(`${namn}: ${bredd}×${hojd}, väntade 1920×1080`)
    }
    if (!Number.isFinite(langd) || langd < 20 || langd > 35) {
      fel.push(`${namn}: ${langd} s, väntade 20–35 s`)
    }
    if (!spelbar(fil)) {
      fel.push(`${namn}: filen gick inte att avkoda`)
    }
    if (fel.every((post) => !post.startsWith(`${namn}:`))) {
      console.log(`✔ ${namn}: ${bredd}×${hojd}, ${langd.toFixed(0)} s, ${filnamn}`)
    }
  } catch (felMeddelande) {
    fel.push(`${namn}: ${felMeddelande.message}`)
  }
}

if (fel.length) {
  console.error('\nFilmerna är inte gröna:')
  for (const post of fel) console.error(`  ✘ ${post}`)
  process.exitCode = 1
} else {
  console.log(`\n${FILMER.length} filmer gröna.`)
}
