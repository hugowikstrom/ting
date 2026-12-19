// E2E för Meet: två webbläsarkontexter med fejkad kamera/mikrofon, samma rum,
// deltagarlista, fjärrvideo, mediastatus, chatt och lämna.

import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-meet-')
  const browser = await skapaWebbläsare({
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-features=WebRtcHideLocalIpsWithMdns',
    ],
  })
  const server = await startaServer(dataDir)
  const ett = await e2e.nySida(browser)
  const två = await e2e.nySida(browser)
  try {
    await ett.page.goto(`${server.bas}/meet`, { waitUntil: 'networkidle' })
    const rum = await ett.page.evaluate(async () => {
      const svar = await fetch('/api/moten', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ namn: 'Paritetsmöte' }),
      })
      return (await svar.json()).rum
    })

    for (const sida of [ett.page, två.page]) {
      await sida.goto(`${server.bas}/meet?rum=${rum.id}`, { waitUntil: 'networkidle' })
      await sida.waitForSelector('#lobby-rum:not([hidden])')
      await sida.click('#lobby-ga-med')
      await sida.waitForSelector('#rum:not([hidden])')
    }

    await ett.page.waitForFunction(() =>
      document.querySelector('#deltagarantal')?.textContent === '2', null, { timeout: 15_000 })
    await två.page.waitForFunction(() =>
      document.querySelector('#deltagarantal')?.textContent === '2', null, { timeout: 15_000 })
    e2e.kolla('båda deltagarna syns i rummet', true)
    await e2e.taSkarmbild(ett.page, 'e2e-meet')

    await ett.page.waitForFunction(() => {
      const rutor = [...document.querySelectorAll('#videorutnat .video-tile')]
      return rutor.some((ruta) =>
        !ruta.textContent.includes('Du (') &&
        ruta.querySelector('video')?.videoWidth > 0)
    }, null, { timeout: 20_000 })
    e2e.kolla('fjärrvideon får bildrutor', true)

    const ljud = await ett.page.evaluate(() => {
      const video = document.querySelector('#videorutnat .video-tile video')
      const spår = video?.srcObject?.getAudioTracks?.()[0]
      const inställningar = spår?.getSettings?.() ?? {}
      return {
        echo: inställningar.echoCancellation,
        brus: inställningar.noiseSuppression,
        förstärkning: inställningar.autoGainControl,
      }
    })
    e2e.kolla(
      'ljudet får ekodämpning och brusreducering',
      ljud.echo === true && ljud.brus === true,
      JSON.stringify(ljud),
    )

    await ett.page.click('#kontroll-bakgrund')
    await ett.page.click('[data-bakgrund="oskarp"]')
    await ett.page.waitForFunction(() =>
      document.querySelector('#kontroll-bakgrund')?.classList.contains('aktiv'))
    await två.page.waitForFunction(() => {
      const ruta = [...document.querySelectorAll('#videorutnat .video-tile')]
        .find((tile) => !tile.textContent.includes('Du ('))
      return ruta?.querySelector('video')?.videoWidth > 0
    }, null, { timeout: 10_000 })
    e2e.kolla('oskarp bakgrund skickar video', true)
    await ett.page.click('#kontroll-bakgrund')
    await ett.page.click('[data-bakgrund="av"]')

    await ett.page.click('#kontroll-mikrofon')
    await två.page.waitForFunction(() =>
      document.querySelector('#deltagarlista')?.textContent?.includes('Mikrofon av'),
      null, { timeout: 5000 })
    e2e.kolla('mediastatus syns hos motparten', true)

    await ett.page.click('#visa-chatt')
    await två.page.click('#visa-chatt')
    await ett.page.fill('#chattfalt', 'Hej från ett')
    await ett.page.press('#chattfalt', 'Enter')
    await två.page.waitForFunction(() =>
      document.querySelector('#chattlista')?.textContent?.includes('Hej från ett'),
      null, { timeout: 5000 })
    e2e.kolla('chatten når motparten', true)

    await två.page.fill('#chattfalt', 'Hej från två')
    await två.page.press('#chattfalt', 'Enter')
    await ett.page.waitForFunction(() =>
      document.querySelector('#chattlista')?.textContent?.includes('Hej från två'),
      null, { timeout: 5000 })
    e2e.kolla('chatten når tillbaka', true)

    await två.page.click('#kontroll-lamna')
    await två.page.waitForSelector('#bekraftelsedialog[open]')
    await två.page.click('#bekraftelsedialog button[value="ok"]')
    await ett.page.waitForFunction(() =>
      document.querySelector('#deltagarantal')?.textContent === '1', null, { timeout: 10_000 })
    e2e.kolla('den som lämnar försvinner ur listan', true)

    const oväntade = e2e.sidfel.filter((text) =>
      !/Failed to load resource/.test(text) &&
      !/status of 401/.test(text))
    e2e.kolla('inga oväntade sidfel i Meet', oväntade.length === 0, oväntade.join(' | '))
  } finally {
    await e2e.stäng(browser, server, dataDir)
  }
  e2e.sammanfatta()
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
