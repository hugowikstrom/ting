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
        body: JSON.stringify({ namn: 'Åäö'.repeat(50) + '🌿' }),
      })
      return (await svar.json()).rum
    })

    let antalErbjudanden = 0
    for (const sida of [ett.page, två.page]) {
      sida.on('request', (begäran) => {
        if (begäran.url().endsWith('/signal') && begäran.postDataJSON().typ === 'erbjudande') {
          antalErbjudanden++
        }
      })
      await sida.goto(`${server.bas}/meet?rum=${rum.id}`, { waitUntil: 'networkidle' })
      await sida.waitForSelector('#lobby-rum:not([hidden])')
      // Gå med när båda spåren finns och kameran faktiskt ger bild.
      await sida.waitForFunction(() => {
        const video = document.querySelector('#lobby-video')
        return video.videoWidth > 0 && video.srcObject.getAudioTracks().length > 0
      })
      await sida.click('#lobby-ga-med')
      await sida.waitForSelector('#rum:not([hidden])')
    }

    await ett.page.waitForFunction(() =>
      document.querySelector('#deltagarantal')?.textContent === '2', null, { timeout: 15_000 })
    await två.page.waitForFunction(() =>
      document.querySelector('#deltagarantal')?.textContent === '2', null, { timeout: 15_000 })
    e2e.kolla('båda deltagarna syns i rummet', true)

    await ett.page.waitForFunction(() => {
      const rutor = [...document.querySelectorAll('#videorutnat .video-tile')]
      return rutor.some((ruta) =>
        !ruta.textContent.includes('Du (') &&
        ruta.querySelector('video')?.videoWidth > 0)
    }, null, { timeout: 20_000 })
    e2e.kolla('fjärrvideon får bildrutor', true)
    e2e.kolla('en enda deltagare inleder videoförhandlingen', antalErbjudanden === 1,
      String(antalErbjudanden))
    await e2e.taSkarmbild(ett.page, 'e2e-meet')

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

    await två.page.setViewportSize({ width: 390, height: 844 })
    e2e.kolla('långt namn ryms i mötesrummet', await två.page.evaluate(() =>
      document.querySelector('.rum-topp').scrollWidth <= innerWidth))
    await två.page.evaluate(() => window.valjTema('svartvit'))
    await två.page.click('#kontroll-reaktion')
    e2e.kolla('reaktionerna är åtkomliga på mobil', await två.page.evaluate(() => {
      const knapp = document.querySelector('[data-emoji]')
      const { x, y } = knapp.getBoundingClientRect()
      return document.elementFromPoint(x + 5, y + 5) === knapp
    }))
    await två.page.click('#kontroll-reaktion')
    await två.page.click('#kontroll-kamera')
    await två.page.fill('#chattfalt', 'Eget utkast')
    await två.page.click('#kontroll-lamna')
    await två.page.waitForSelector('#bekraftelsedialog[open]')
    await två.page.click('#bekraftelsedialog button[value="ok"]')
    await ett.page.waitForFunction(() =>
      document.querySelector('#deltagarantal')?.textContent === '1', null, { timeout: 10_000 })
    e2e.kolla('den som lämnar försvinner ur listan', true)

    await två.page.waitForSelector('#lobby-video')
    await två.page.waitForFunction(() => document.querySelector('#lobby-video').srcObject?.getVideoTracks().length)
    e2e.kolla('utkast följer inte med till nästa möte', !await två.page.inputValue('#chattfalt'))
    e2e.kolla('avstängd kamera förblir av i förhandsvisningen', await två.page.evaluate(() =>
      !document.querySelector('#lobby-video').srcObject.getVideoTracks()[0].enabled))
    e2e.kolla('långa namn ryms i lobbyn', await två.page.evaluate(() =>
      document.querySelector('#lobby').scrollWidth <= innerWidth))
    await ett.page.keyboard.press('Control+d')
    await ett.page.keyboard.press('Control+e')
    e2e.kolla('genvägar på mikrofon och kamera', await ett.page.evaluate(() =>
      document.querySelector('#kontroll-mikrofon').ariaPressed === 'true' &&
      document.querySelector('#kontroll-kamera').ariaPressed === 'false'))
    await två.page.uncheck('#lobby-mikrofon')
    await två.page.check('#lobby-kamera')
    e2e.kolla('förhandsvisningen följer valen i lobbyn', await två.page.evaluate(() => {
      const ström = document.querySelector('#lobby-video').srcObject
      return ström.getVideoTracks()[0].enabled && !ström.getAudioTracks()[0].enabled
    }))
    // Fördröj behörigheten för samtalet men neka förhandsvisningen.
    await två.page.addInitScript(() => {
      const öppna = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = async (val) => {
        if (val.video.width.ideal === 640) throw new DOMException('Nekad', 'NotAllowedError')
        window.senStröm = await öppna(val)
        return new Promise((klar) => { window.tillåt = () => klar(window.senStröm) })
      }
      window.EventSource = class extends EventSource {
        constructor(url) {
          super(url)
          window.mötesström = this
        }
      }
    })
    await två.page.goto(`${server.bas}/meet?rum=${rum.id}`)
    await två.page.uncheck('#lobby-mikrofon')
    await två.page.click('#lobby-ga-med')
    await två.page.waitForFunction(() => window.tillåt && document.querySelector('#deltagarantal').textContent === '2')
    const läge = två.page.waitForRequest('**/media', { timeout: 2000 }).catch(() => null)
    await två.page.evaluate(() => {
      window.mötesström.dispatchEvent(new MessageEvent('insläppt', { data: '{"deltagare":[]}' }))
    })
    const begäran = await läge
    e2e.kolla('insläpp synkar mikrofon och kamera', begäran?.postDataJSON().kamera && begäran.postDataJSON().mikrofon === false)
    await två.page.click('#kontroll-lamna')
    await två.page.click('#bekraftelsedialog button[value="ok"]')
    await två.page.waitForSelector('#lobby')
    await två.page.evaluate(() => window.tillåt())
    e2e.kolla('sent tillstånd efter lämna stoppar spåren', await två.page.evaluate(() =>
      window.senStröm.getTracks().every(spår => spår.readyState === 'ended')))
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
