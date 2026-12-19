// Filmbygget: Xvfb + openbox för LibreOffice, Playwright-recordVideo för
// ting-panelen och ffmpeg för att sätta ihop tre paneler med etiketter,
// intro och outro. Allt körs lokalt.

import { copyFile, mkdtemp, mkdir, rm } from 'node:fs/promises'
import { spawn, spawnSync } from 'node:child_process'
import { basename, dirname, extname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { skapaWebbläsare } from '../e2e/hjalp.mjs'

const FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
const FONT_REGULAR = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
const BAKGRUND = '0x0e1319'

function k(varde) {
  return `'${String(varde).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

function vanta(ms) {
  return new Promise((klar) => setTimeout(klar, ms))
}

function kör(program, args, options = {}) {
  const svar = spawnSync(program, args, { encoding: 'utf8', ...options })
  if (svar.status !== 0) {
    throw new Error(`${program}: ${svar.stderr || svar.stdout || `kod ${svar.status}`}`)
  }
  return svar
}

export async function startaXvfb() {
  let display = null
  for (let n = 99; n <= 110; n += 1) {
    const kandidat = `:${n}`
    const finns = spawnSync('xdpyinfo', ['-display', kandidat], { encoding: 'utf8' })
    if (finns.status !== 0) {
      display = kandidat
      break
    }
  }
  if (!display) throw new Error('Hittade ingen ledig X-display')

  const xvfb = spawn('Xvfb', [display, '-screen', '0', '1920x1080x24', '-nolisten', 'tcp'], {
    stdio: 'ignore',
  })
  let uppe = false
  for (let i = 0; i < 40; i += 1) {
    await vanta(100)
    if (spawnSync('xdpyinfo', ['-display', display], { encoding: 'utf8' }).status === 0) {
      uppe = true
      break
    }
  }
  if (!uppe) {
    xvfb.kill()
    throw new Error('Xvfb startade inte')
  }

  const openbox = spawn('openbox', [], {
    env: { ...process.env, DISPLAY: display },
    stdio: 'ignore',
  })
  await vanta(500)
  return {
    display,
    stop: () => {
      openbox.kill()
      xvfb.kill()
    },
  }
}

export async function spelaInApp({ bas, stig, sekunder = 18, utfil, handlingar }) {
  const videoMapp = await mkdtemp(join(tmpdir(), 'ting-film-video-'))
  const browser = await skapaWebbläsare()
  try {
    const kontext = await browser.newContext({
      viewport: { width: 640, height: 1080 },
      recordVideo: { dir: videoMapp, size: { width: 640, height: 1080 } },
    })
    const page = await kontext.newPage()
    await page.goto(`${bas}${stig}`)
    await page.waitForSelector('body')
    const start = Date.now()
    if (handlingar) await handlingar(page)
    await vanta(Math.max(0, sekunder * 1000 - (Date.now() - start)))
    const video = page.video()
    await kontext.close()
    const webm = await video.path()
    await mkdir(dirname(utfil), { recursive: true })
    kör('ffmpeg', [
      '-y',
      '-i', webm,
      '-t', String(sekunder),
      '-vf', 'scale=640:1030:force_original_aspect_ratio=decrease,pad=640:1030:(ow-iw)/2:(oh-ih)/2:color=white',
      '-an',
      '-r', '25',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
      utfil,
    ])
    return utfil
  } finally {
    await browser.close()
    await rm(videoMapp, { recursive: true, force: true })
  }
}

async function väntaPåLibreOfficeFönster(display, namn) {
  for (let i = 0; i < 80; i += 1) {
    await vanta(250)
    const svar = spawnSync('xdotool', ['search', '--onlyvisible', '--name', '.*'], {
      env: { ...process.env, DISPLAY: display },
      encoding: 'utf8',
    })
    if (svar.status !== 0) continue
    let bästa = null
    let bästaPoäng = -1
    for (const rad of svar.stdout.trim().split('\n')) {
      const id = rad.trim()
      if (!id) continue
      const titel = spawnSync('xdotool', ['getwindowname', id], {
        env: { ...process.env, DISPLAY: display },
        encoding: 'utf8',
      }).stdout.trim()
      if (titel.includes('Document in Use') || titel.includes('Dokumentet används')) continue
      if (!titel.includes(namn) && !titel.includes('LibreOffice')) continue
      const geo = spawnSync('xdotool', ['getwindowgeometry', '--shell', id], {
        env: { ...process.env, DISPLAY: display },
        encoding: 'utf8',
      }).stdout
      const bredd = Number(/WIDTH=(\d+)/.exec(geo)?.[1] ?? 0)
      const hojd = Number(/HEIGHT=(\d+)/.exec(geo)?.[1] ?? 0)
      const poäng = (titel.includes(namn) ? 1000 : 0) + (titel.includes('LibreOffice') ? 100 : 0) + bredd * hojd / 100000
      if (poäng > bästaPoäng) {
        bästaPoäng = poäng
        bästa = id
      }
    }
    if (bästa) return bästa
  }
  throw new Error(`Hittade inget LibreOffice-fönster för ${namn}`)
}

export async function spelaInLibreOffice({ fil, app = 'writer', display, sekunder = 18, utfil }) {
  const profil = await mkdtemp(join(tmpdir(), 'ting-film-lo-'))
  const arbetsmapp = await mkdtemp(join(tmpdir(), 'ting-film-lofil-'))
  const kopia = join(arbetsmapp, `dokument${extname(fil)}`)
  await copyFile(fil, kopia)
  const program = app === 'impress' ? '--impress' : '--writer'
  const soffice = spawn(
    'soffice',
    [program, `-env:UserInstallation=file://${profil}`, kopia],
    {
      env: { ...process.env, DISPLAY: display },
      stdio: 'ignore',
    },
  )

  try {
    const fönster = await väntaPåLibreOfficeFönster(display, basename(kopia))
    const env = { ...process.env, DISPLAY: display }

    // Första starten med en ny profil visar välkomstguiden ovanpå dokumentet.
    // Den dyker upp en bit efter fönstret, så vänta in och stäng den först.
    await vanta(2500)
    for (let försök = 0; försök < 20; försök += 1) {
      const lista = spawnSync('wmctrl', ['-lG'], { env, encoding: 'utf8' }).stdout
      const välkomst = lista
        .split('\n')
        .find((linje) => /Welcome to LibreOffice/i.test(linje))
      if (välkomst) {
        const id = välkomst.trim().split(/\s+/)[0]
        spawnSync('wmctrl', ['-i', '-c', id], { env })
        await vanta(400)
      } else if (försök > 4) {
        break
      }
      await vanta(400)
    }

    // LibreOffice öppnar maximerat och kan maximera om sig när dokumentet
    // hunnit laddas. Storlekssätt tills bredden är 960 px tre kontroller i
    // rad; ett enda lyckat försök räcker inte, om maximeringen kommer efter.
    const bredd = () => {
      const rad = spawnSync('wmctrl', ['-lG'], { env, encoding: 'utf8' }).stdout
        .split('\n')
        .find((linje) => linje.startsWith(fönster))
      return Number(rad?.trim().split(/\s+/)[4] ?? 0)
    }
    let stabila = 0
    for (let försök = 0; försök < 40 && stabila < 3; försök += 1) {
      if (bredd() > 1000 || stabila === 0) {
        spawnSync('wmctrl', ['-i', '-r', fönster, '-b', 'remove,maximized_vert,maximized_horz'], { env })
        spawnSync('wmctrl', ['-i', '-r', fönster, '-e', '0,0,0,960,1030'], { env })
      }
      spawnSync('wmctrl', ['-i', '-a', fönster], { env })
      await vanta(300)
      stabila = bredd() > 0 && bredd() <= 1000 ? stabila + 1 : 0
    }
    await vanta(500)
    // Dokumentet öppnas med markören i slutet, vilket scrollar sidan åt
    // höger. Klicka i dokumentytan så att fönstret får tangentbordsfokus,
    // och zooma ut så att hela sidan ryms i bildrutan. Nycklarna måste vara
    // riktiga XTEST-händelser; XSendEvent ignoreras av LibreOffice.
    spawnSync('xdotool', ['mousemove', '700', '300', 'click', '1'], { env })
    await vanta(300)
    for (let n = 0; n < 2; n += 1) {
      spawnSync('xdotool', ['key', 'ctrl+minus'], { env })
      await vanta(250)
    }
    await vanta(800)

    const ffmpeg = spawn('ffmpeg', [
      '-y',
      '-loglevel', 'error',
      '-f', 'x11grab',
      '-framerate', '25',
      '-video_size', '960x1030',
      '-i', `${display}.0+0+0`,
      '-t', String(sekunder),
      '-an',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
      utfil,
    ], { stdio: ['ignore', 'ignore', 'pipe'] })

    let ffmpegFel = ''
    ffmpeg.stderr.on('data', (bit) => {
      ffmpegFel += bit.toString()
    })
    const ffmpegKlar = new Promise((klar, fel) => {
      ffmpeg.on('exit', (kod) => {
        if (kod === 0) klar()
        else fel(new Error(`ffmpeg kod ${kod}: ${ffmpegFel.slice(-800)}`))
      })
      ffmpeg.on('error', fel)
    })

    for (let tid = 0; tid < sekunder - 1; tid += 2) {
      await vanta(2000)
      spawnSync('xdotool', ['key', 'Page_Down'], { env })
    }

    await ffmpegKlar
    return utfil
  } finally {
    soffice.kill('SIGTERM')
    spawnSync('pkill', ['-f', `-env:UserInstallation=file://${profil}`], { encoding: 'utf8' })
    await rm(profil, { recursive: true, force: true })
    await rm(arbetsmapp, { recursive: true, force: true })
  }
}

export async function skapaPlatshållare({ utfil, rubrik, undertext, sekunder = 18 }) {
  const mapp = await mkdtemp(join(tmpdir(), 'ting-film-plats-'))
  const png = join(mapp, 'panel.png')
  try {
    kör('magick', [
      '-size', '640x1030',
      'xc:#0e1319',
      '-font', FONT,
      '-pointsize', '26',
      '-fill', '#e6edf3',
      '-gravity', 'center',
      '-annotate', '+0-140', rubrik,
      '-font', FONT_REGULAR,
      '-pointsize', '18',
      '-fill', '#8b949e',
      '-annotate', '+0-80', undertext,
      png,
    ])
    kör('ffmpeg', [
      '-y',
      '-loop', '1',
      '-i', png,
      '-t', String(sekunder),
      '-r', '25',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
      utfil,
    ])
    return utfil
  } finally {
    await rm(mapp, { recursive: true, force: true })
  }
}

function drawtext(text, x, y, storlek, färg = '#e6edf3', fet = true) {
  return `drawtext=fontfile=${fet ? FONT : FONT_REGULAR}:text=${k(text)}:fontcolor=${färg}:fontsize=${storlek}:x=${x}:y=${y}`
}

export async function komponeraFilm({
  paneler,
  utfil,
  titel,
  undertext,
  fotnot,
}) {
  const mapp = await mkdtemp(join(tmpdir(), 'ting-film-'))
  const intro = join(mapp, 'intro.mp4')
  const outro = join(mapp, 'outro.mp4')
  const jämförelse = join(mapp, 'jamforelse.mp4')

  try {
    kör('ffmpeg', [
      '-y',
      '-f', 'lavfi',
      '-i', `color=c=${BAKGRUND}:s=1920x1080:d=3:r=25`,
      '-vf', [
        drawtext(titel, '(w-text_w)/2', '400', 62, '#9ecbff'),
        drawtext(undertext, '(w-text_w)/2', '510', 30, '#e6edf3', false),
        'setsar=1',
      ].join(','),
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '20',
      '-pix_fmt', 'yuv420p',
      intro,
    ])
    kör('ffmpeg', [
      '-y',
      '-f', 'lavfi',
      '-i', `color=c=${BAKGRUND}:s=1920x1080:d=4:r=25`,
      '-vf', [
        drawtext(titel, '(w-text_w)/2', '390', 56, '#9ecbff'),
        drawtext(fotnot, '(w-text_w)/2', '500', 28, '#e6edf3', false),
        'setsar=1',
      ].join(','),
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '20',
      '-pix_fmt', 'yuv420p',
      outro,
    ])

    const filter = paneler.map((panel, index) => {
      const label = panel.etikett
      const etikett = drawtext(label, '20', '14', 22)
      return `[${index}:v]trim=duration=18,setpts=PTS-STARTPTS,scale=640:1030:force_original_aspect_ratio=decrease,pad=640:1030:(ow-iw)/2:(oh-ih)/2:color=white,pad=640:1080:0:50:color=${BAKGRUND},${etikett}[v${index}]`
    }).join(';') + `;[v0][v1][v2]hstack=inputs=3,setsar=1[out]`

    kör('ffmpeg', [
      '-y',
      ...paneler.flatMap((panel) => ['-i', panel.fil]),
      '-filter_complex', filter,
      '-map', '[out]',
      '-t', '18',
      '-r', '25',
      '-an',
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '20',
      '-pix_fmt', 'yuv420p',
      jämförelse,
    ])
    kör('ffmpeg', [
      '-y',
      '-i', intro,
      '-i', jämförelse,
      '-i', outro,
      '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[out]',
      '-map', '[out]',
      '-r', '25',
      '-an',
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '20',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      utfil,
    ])
    return utfil
  } finally {
    await rm(mapp, { recursive: true, force: true })
  }
}
