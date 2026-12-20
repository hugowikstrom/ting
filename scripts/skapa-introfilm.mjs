// Bygger en narrerad introduktionsfilm (MP4) från en lista "scener":
// varje scen är en skärmbild + en text som läses upp med TTS över ett
// OpenAI-kompatibelt API. Utan inställningar används lokal piper
// (aiserver-tts.service, port 8082) och inget lämnar maskinen. Med
// TING_TTS_URL=https://api.openai.com och TING_TTS_NYCKEL skickas
// berättartexten till OpenAI och läses med deras röster.
//
//   TING_TTS_URL      bas-URL (standard http://127.0.0.1:8082)
//   TING_TTS_NYCKEL   API-nyckel, skickas som Bearer (ingen för lokal piper)
//   TING_TTS_MODELL   modell (standard: samma som rösten, så fungerar piper)
//   TING_TTS_ROST     röst
//   TING_TTS_STIL     anvisning om tonfall (bara modeller som stöder det)
//   TING_FILM_BREDD / TING_FILM_HOJD   bildstorlek (standard 1280 x 720)
//
//   node scripts/skapa-introfilm.mjs <scener.json> <output.mp4>
//
// scener.json: [{ "bild": "sökväg/till/skärmbild.png", "text": "Vad rösten säger." }, ...]
// Varje scen blir skärmbilden fryst i exakt så många sekunder som dess
// egen upplästa text tar, sedan konkateneras scenerna till en fil.

import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const kör = promisify(execFile)

const TTS_BAS = process.env.TING_TTS_URL || 'http://127.0.0.1:8082'
const RÖST = process.env.TING_TTS_ROST || 'sv_SE-alma-medium'
const MODELL = process.env.TING_TTS_MODELL || RÖST
const NYCKEL = process.env.TING_TTS_NYCKEL || ''
const STIL = process.env.TING_TTS_STIL || ''
const BREDD = Number(process.env.TING_FILM_BREDD) || 1280
const HÖJD = Number(process.env.TING_FILM_HOJD) || 720

async function läsUpp(text, ut) {
  const r = await fetch(`${TTS_BAS}/v1/audio/speech`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(NYCKEL ? { authorization: `Bearer ${NYCKEL}` } : {}) },
    body: JSON.stringify({ model: MODELL, voice: RÖST, input: text, ...(STIL ? { instructions: STIL } : {}) }),
    signal: AbortSignal.timeout(120_000),
  })
  if (!r.ok) throw new Error(`TTS ${r.status}: ${(await r.text()).slice(0, 300)}`)
  await writeFile(ut, Buffer.from(await r.arrayBuffer()))
}

async function ljudlängd(fil) {
  const { stdout } = await kör('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', fil,
  ])
  return Number(stdout.trim())
}

async function main() {
  const [scenerPath, utPath] = process.argv.slice(2)
  if (!scenerPath || !utPath) {
    console.error('Användning: node scripts/skapa-introfilm.mjs <scener.json> <output.mp4>')
    process.exitCode = 1
    return
  }

  const scener = JSON.parse(await readFile(scenerPath, 'utf8'))
  if (!Array.isArray(scener) || !scener.length) throw new Error('scener.json måste vara en icke-tom lista')

  const arbetsyta = await mkdtemp(join(tmpdir(), 'ting-introfilm-'))
  try {
    const klippfiler = []
    for (const [i, scen] of scener.entries()) {
      const ljud = join(arbetsyta, `tal-${i}.mp3`)
      await läsUpp(scen.text, ljud)
      const längd = await ljudlängd(ljud)
      const padding = 0.6 // liten tystnad i början/slutet så det inte känns avhugget
      const total = längd + padding

      const klipp = join(arbetsyta, `scen-${i}.mp4`)
      await kör('ffmpeg', [
        '-y',
        '-loop', '1', '-i', resolve(scen.bild),
        '-i', ljud,
        '-filter_complex',
        `[0:v]scale=${BREDD}:${HÖJD}:force_original_aspect_ratio=decrease,pad=${BREDD}:${HÖJD}:(ow-iw)/2:(oh-ih)/2,setsar=1[v]`,
        '-map', '[v]', '-map', '1:a',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '160k',
        '-af', `adelay=${Math.round((padding / 2) * 1000)}|${Math.round((padding / 2) * 1000)},apad=pad_dur=${padding / 2}`,
        '-t', String(total),
        '-r', '30',
        klipp,
      ])
      klippfiler.push(klipp)
      console.log(`  scen ${i + 1}/${scener.length} klar (${längd.toFixed(1)}s tal)`)
    }

    const listaPath = join(arbetsyta, 'lista.txt')
    await writeFile(listaPath, klippfiler.map((f) => `file '${f}'`).join('\n'))
    await kör('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', listaPath, '-c', 'copy', resolve(utPath)])
    console.log(`Klar: ${utPath}`)
  } finally {
    await rm(arbetsyta, { recursive: true, force: true })
  }
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
