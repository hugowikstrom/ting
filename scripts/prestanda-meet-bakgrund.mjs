// Mäter vad bakgrundseffekten kostar i en riktig webbläsare, med och utan
// kantförfining, på samma maskin och i samma körning.
//
//   node scripts/prestanda-meet-bakgrund.mjs
//   node scripts/prestanda-meet-bakgrund.mjs --sekunder 12 --lagen oskarp,skog
//
// Kameran är Chromes låtsaskamera, så siffrorna är jämförbara mellan körningar
// men säger inget om en riktig kameras brus. Det som mäts är motorns egen tid:
// bildrutor per sekund ut ur duken, tid per ruta, och hur den tiden fördelar
// sig mellan urskiljningen och kantfiltret.
//
// Maskinen kan köra annat samtidigt. Varje läge mäts därför både med och utan
// förfining omväxlande, och ordningen kastas om i andra varvet, så att en
// tillfällig belastning inte hamnar på bara den ena sidan.

import {
  loggaInKonto,
  skapaDataKatalog,
  skapaWebbläsare,
  startaServer,
  vanta,
} from './e2e/hjalp.mjs'
import { rm } from 'node:fs/promises'

function flagga(namn, standard) {
  const i = process.argv.indexOf('--' + namn)
  return i === -1 ? standard : process.argv[i + 1]
}

const SEKUNDER = Number(flagga('sekunder', 10))
const LÄGEN = String(flagga('lagen', 'oskarp,skog')).split(',')
const VARV = Number(flagga('varv', 2))

// Läser motorns mätvärden tills de har hunnit bli färska minst två
// mätperioder, så att uppstarten inte räknas med.
async function mät(sida, { läge, förfining, sekunder }) {
  await sida.evaluate(async ([läge, förfining]) => {
    const motor = window.tingBakgrundsmotor
    motor.sättFörfining(förfining)
    // Starta om på samma spår, så att storlekarna sätts om med den nya
    // inställningen och mätningen börjar från noll.
    await motor.stoppa()
    await motor.starta(window.kameraspår, { läge })
  }, [läge, förfining])

  // Låt uppstarten passera: första mätperioden räknas inte av motorn heller.
  await vanta(2500)
  const prover = []
  const slut = Date.now() + sekunder * 1000
  while (Date.now() < slut) {
    await vanta(500)
    const m = await sida.evaluate(() => {
      const m = window.tingBakgrundsmotor.mätning
      return {
        fps: m.fps, rutMs: m.rutMs, maskMs: m.maskMs, kantMs: m.kantMs,
        steg: m.steg, utbredd: m.utbredd, maskbredd: m.maskbredd,
        kantbredd: m.kantbredd, tillstånd: m.tillstånd,
      }
    })
    if (m.fps > 0) prover.push(m)
  }
  if (!prover.length) return null
  const medel = (n) => prover.reduce((s, p) => s + p[n], 0) / prover.length
  const sista = prover.at(-1)
  return {
    fps: medel('fps'),
    rutMs: medel('rutMs'),
    maskMs: medel('maskMs'),
    kantMs: medel('kantMs'),
    steg: sista.steg,
    utbredd: sista.utbredd,
    maskbredd: sista.maskbredd,
    kantbredd: sista.kantbredd,
    prover: prover.length,
  }
}

function rad(etikett, r) {
  if (!r) return `${etikett.padEnd(26)}  (inga mätvärden)`
  return [
    etikett.padEnd(26),
    r.fps.toFixed(1).padStart(6),
    r.rutMs.toFixed(2).padStart(9),
    r.maskMs.toFixed(2).padStart(9),
    r.kantMs.toFixed(2).padStart(9),
    String(r.steg).padStart(5),
    `${r.utbredd}×`.padStart(7),
    String(r.maskbredd).padStart(6),
    String(r.kantbredd).padStart(7),
  ].join(' ')
}

const dataDir = await skapaDataKatalog('ting-prestanda-meet-')
const browser = await skapaWebbläsare({
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
  ],
})
const server = await startaServer(dataDir, { inloggning: 'vanlig' })
try {
  const { konto } = await loggaInKonto(server.bas, 'test-hugo@example.org', 'test1234')
  const kontext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await kontext.addCookies([konto])
  const sida = await kontext.newPage()
  sida.on('console', (m) => {
    if (m.type() === 'error') console.error('  [sidfel]', m.text())
  })
  // Gå in i ett möte, så att motorn arbetar under samma villkor som i ett
  // riktigt samtal: videorutor som ritas ut och skickas.
  await sida.goto(`${server.bas}/meet`, { waitUntil: 'networkidle' })
  const rum = await sida.evaluate(async () => {
    const svar = await fetch('/api/moten', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ namn: 'Prestandamätning' }),
    })
    return (await svar.json()).rum
  })
  await sida.goto(`${server.bas}/meet?rum=${rum.id}`, { waitUntil: 'networkidle' })
  await sida.waitForSelector('#lobby-rum:not([hidden])', { timeout: 20_000 })
  await sida.waitForFunction(() => {
    const video = document.querySelector('#lobby-video')
    return video?.videoWidth > 0 && video.srcObject?.getAudioTracks().length > 0
  }, null, { timeout: 20_000 })
  await sida.click('#lobby-ga-med')
  await sida.waitForSelector('#rum:not([hidden])', { timeout: 20_000 })
  await sida.waitForFunction(() => window.tingBakgrundsmotor, null, { timeout: 20_000 })
  // Spara undan kamerans eget spår, så att motorn går att starta om på samma
  // källa mellan mätningarna. E2E-skripten gör likadant.
  await sida.waitForFunction(() => {
    const video = document.querySelector('.video-tile video')
    const spår = video?.srcObject?.getVideoTracks()[0]
    if (!spår || !video.videoWidth) return false
    window.kameraspår = spår
    return true
  }, null, { timeout: 20_000 })

  console.log(`bakgrundseffekten i Chrome, låtsaskamera, ${SEKUNDER} s per mätning, ` +
    `${VARV} varv\n`)
  console.log('läge                          fps   ms/ruta   mask ms   kant ms  steg      ut   mask   kant')

  const samlat = new Map()
  for (let varv = 0; varv < VARV; varv++) {
    for (const läge of LÄGEN) {
      // Kasta om ordningen varannat varv, så att en tillfällig belastning inte
      // alltid träffar samma sida av jämförelsen.
      const ordning = varv % 2 === 0 ? [false, true] : [true, false]
      for (const förfining of ordning) {
        const r = await mät(sida, { läge, förfining, sekunder: SEKUNDER })
        const nyckel = `${läge}|${förfining}`
        if (!samlat.has(nyckel)) samlat.set(nyckel, [])
        if (r) samlat.get(nyckel).push(r)
      }
    }
  }

  for (const läge of LÄGEN) {
    for (const förfining of [false, true]) {
      const alla = samlat.get(`${läge}|${förfining}`) ?? []
      if (!alla.length) {
        console.log(rad(`${läge}, ${förfining ? 'med' : 'utan'} kantfilter`, null))
        continue
      }
      const medel = (n) => alla.reduce((s, p) => s + p[n], 0) / alla.length
      console.log(rad(`${läge}, ${förfining ? 'med' : 'utan'} kantfilter`, {
        fps: medel('fps'), rutMs: medel('rutMs'), maskMs: medel('maskMs'),
        kantMs: medel('kantMs'), steg: alla.at(-1).steg, utbredd: alla.at(-1).utbredd,
        maskbredd: alla.at(-1).maskbredd, kantbredd: alla.at(-1).kantbredd,
      }))
    }
  }

  console.log('\nSå läses tabellen: ms/ruta är motorns hela arbete per bildruta,')
  console.log('mask ms är urskiljningen och kant ms är förfiningen, båda inom ms/ruta.')
  console.log('Vid 24 bildrutor i sekunden finns 41,7 ms att ta av.')
} finally {
  await browser.close().catch(() => {})
  server.barn?.kill('SIGTERM')
  await rm(dataDir, { recursive: true, force: true })
}
