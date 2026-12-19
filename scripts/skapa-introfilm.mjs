// Bygger en narrerad introduktionsfilm (MP4) från en lista "scener":
// varje scen är en skärmbild + en text som läses upp med lokal TTS
// (piper, OpenAI-kompatibelt API på aiserver-tts.service, port 8082).
// Inget ljud eller videomaterial lämnar maskinen — allt körs lokalt.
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

async function läsUpp(text, ut) {
  const r = await fetch(`${TTS_BAS}/v1/audio/speech`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: RÖST, voice: RÖST, input: text }),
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
        `[0:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1[v]`,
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
