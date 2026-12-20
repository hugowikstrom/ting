// E2E för Meet: tre webbläsarkontexter med fejkad kamera/mikrofon, samma rum,
// deltagarlista, fjärrvideo, mediastatus, chatt och lämna.

import {
  loggaInKonto,
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'
import { körFelkontroller } from './e2e/meet-fel.mjs'
import { körFunktionskontroller } from './e2e/meet-funktioner.mjs'
import { provaBakgrund, provaStopp } from './e2e/meet-bakgrund.mjs'

const e2e = skapaE2E()

// Bakgrundsvalet är en popover som stängs när ett läge väljs men inte när en
// inställning ändras. Öppna den bara när den faktiskt är stängd.
async function öppnaBakgrundsval(sida) {
  if (await sida.isHidden('#bakgrundval')) await sida.click('#kontroll-bakgrund')
}

// Vänta på just det nya spåret. Den tidigare bilden kan fortfarande ha
// full bredd medan WebRTC slutför bytet.
async function inväntaBildruta(sida, effekt) {
  await sida.waitForFunction((effekt) => {
    const video = document.querySelector('.video-tile video')
    const spår = video?.srcObject?.getVideoTracks()[0]
    const valt = effekt ? window.tingBakgrundsmotor.spår : window.kameraspår
    return spår && spår === valt && video.videoWidth > 0 && video.readyState >= 2
  }, effekt, { timeout: 15_000 })
}

async function main() {
  const demo = process.env.MEET_DEMO === '1'
  const dataDir = demo ? null : await skapaDataKatalog('ting-e2e-meet-')
  const browser = await skapaWebbläsare({
    args: [
      '--use-fake-ui-for-media-stream',
      // Två låtsaskameror, så att byte av enhet går att prova.
      '--use-fake-device-for-media-stream=device-count=2',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-features=WebRtcHideLocalIpsWithMdns',
    ],
  })
  const server = demo ? { bas: 'http://127.0.0.1:8297' } : await startaServer(dataDir, { inloggning: 'vanlig' })
  try {
    async function sidaFör(namn) {
      const { konto } = await loggaInKonto(server.bas, (demo ? '' : 'test-') + namn + '@example.org',
        demo ? process.env.TING_DEMO_LOSENORD : 'test1234')
      return e2e.nySida(browser, { konto })
    }
    const ett = await sidaFör('hugo')
    const två = await sidaFör('hugo')
    const tre = await sidaFör('anna')
    await ett.page.goto(`${server.bas}/meet`, { waitUntil: 'networkidle' })
    await provaBakgrund(ett.page, e2e)
    await ett.page.press('#lobby-ga-med-kod', 'Enter')
    await ett.page.waitForSelector('#rum-kod:focus[aria-describedby="lobby-fel"][aria-invalid="true"]')
    e2e.kolla('tom möteskod ger besked vid fältet', await ett.page.isVisible('#lobby-fel'))
    await ett.page.fill('#rum-kod', 'rum')
    e2e.kolla('ny inmatning rensar kodfelet', await ett.page.isHidden('#lobby-fel'))
    const rum = await ett.page.evaluate(async () => {
      const svar = await fetch('/api/moten', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ namn: 'Åäö'.repeat(50) + '🌿' }),
      })
      return (await svar.json()).rum
    })

    await ett.page.addInitScript(() => {
      window.samtal = []
      window.RTCPeerConnection = class extends RTCPeerConnection {
        constructor(...args) {
          super(...args)
          window.samtal.push(this)
        }
      }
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

    await ett.page.evaluate(() => {
      window.kameraspår = document.querySelector('.video-tile video').srcObject.getVideoTracks()[0]
    })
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
    await öppnaBakgrundsval(ett.page)
    e2e.kolla('oskärpans styrka erbjuds bara för oskarp bakgrund',
      await ett.page.isVisible('#bakgrund-styrka') &&
      await ett.page.getAttribute('[data-oskarpa="mellan"]', 'aria-pressed') === 'true')
    await ett.page.click('[data-oskarpa="kraftig"]')
    e2e.kolla('vald oskärpa markeras',
      await ett.page.getAttribute('[data-oskarpa="kraftig"]', 'aria-pressed') === 'true')

    await inväntaBildruta(ett.page, true)
    const förhandsvisning = await ett.page.evaluate(() => document.querySelector('.video-tile video').srcObject.id)
    // Varje läge ska ge en levande bild hos motparten, och aldrig en trasig.
    for (const läge of ['kontor', 'himmel', 'skog']) {
      await öppnaBakgrundsval(ett.page)
      await ett.page.click(`[data-bakgrund="${läge}"]`)
      await ett.page.waitForFunction((id) =>
        document.querySelector(`[data-bakgrund="${id}"]`)?.getAttribute('aria-pressed') === 'true',
        läge, { timeout: 10_000 })
      await inväntaBildruta(ett.page, true)
      const mottagare = två.page.locator('.video-tile video:not([hidden])').evaluateAll(videor =>
        videor.find(v => !v.muted)?.getVideoPlaybackQuality().totalVideoFrames)
      await två.page.waitForFunction(antal =>
        [...document.querySelectorAll('.video-tile video')].find(v => !v.muted)
          ?.getVideoPlaybackQuality().totalVideoFrames > antal, await mottagare, { timeout: 10_000 })
      const levande = await ett.page.evaluate(() => {
        const spår = document.querySelector('.video-tile video')?.srcObject?.getVideoTracks()[0]
        return { läge: spår?.readyState, bredd: document.querySelector('.video-tile video')?.videoWidth }
      })
      e2e.kolla(`bakgrunden ${läge} ger ett levande spår`,
        levande.läge === 'live' && levande.bredd > 0, JSON.stringify(levande))
    }
    await öppnaBakgrundsval(ett.page)
    e2e.kolla('samma förhandsvisning behålls mellan effekter',
      await ett.page.evaluate(() => document.querySelector('.video-tile video').srcObject.id) === förhandsvisning)
    e2e.kolla('oskärpan göms för utbytta bakgrunder',
      await ett.page.isHidden('#bakgrund-styrka') &&
      await ett.page.isVisible('#bakgrund-las-rum'))
    await ett.page.click('#bakgrund-las-rum')
    await ett.page.waitForFunction(() =>
      document.querySelector('#bakgrund-status')?.textContent === 'Rummet är inläst.',
      null, { timeout: 15_000 })
    e2e.kolla('rummet går att läsa in under mötet', true)
    await ett.page.click('#bakgrund-glom-rum')
    e2e.kolla('rumsbilden kan glömmas utan att stänga av bakgrunden',
      await ett.page.isHidden('#bakgrund-glom-rum') && await ett.page.isVisible('#bakgrund-las-rum'))
    const mätt = await ett.page.evaluate(() => window.tingBakgrundsmotor.mätning)
    e2e.kolla('bakgrunden ritas utan att kväva bildrutan',
      mätt.rutMs > 0 && mätt.rutMs < 40, JSON.stringify(mätt))
    e2e.kolla('valet sparas till nästa gång', await ett.page.evaluate(() =>
      JSON.parse(localStorage.getItem('ting-meet-bakgrund') ?? '{}').läge === 'skog'))

    await öppnaBakgrundsval(ett.page)
    await ett.page.click('[data-bakgrund="av"]')
    await ett.page.waitForFunction(() =>
      !document.querySelector('#kontroll-bakgrund').classList.contains('aktiv'))
    await inväntaBildruta(ett.page, false)
    e2e.kolla('ingen bakgrund lämnar kameraspåret orört', await ett.page.evaluate(() => {
      const video = document.querySelector('.video-tile video')
      return video?.srcObject?.getVideoTracks()[0]?.readyState === 'live' && video.videoWidth > 0
    }))

    await provaStopp(ett.page, e2e)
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

    await öppnaBakgrundsval(ett.page)
    await ett.page.click('[data-bakgrund="skog"]')
    await ett.page.waitForFunction(() => window.tingBakgrundsmotor.igång)
    // Delning med avstängd kamera, både en befintlig och en nytillkommen mottagare.
    await ett.page.click('#kontroll-kamera')
    await ett.page.click('#kontroll-skarm')
    await två.page.waitForFunction(() => document.querySelector('#deltagarlista').textContent.includes('Delar skärm'))
    e2e.kolla('delad skärm syns även med kameran av', await två.page.evaluate(() =>
      [...document.querySelectorAll('.video-tile')].some(t => t.textContent.includes('Delar skärm') &&
        getComputedStyle(t.querySelector('video')).visibility === 'visible')))
    await tre.page.goto(ett.page.url())
    await tre.page.waitForFunction(() => document.querySelector('#lobby-video').videoWidth)
    await tre.page.click('#lobby-ga-med')
    await tre.page.waitForSelector('#vantrum-overlay:visible', { timeout: 5000 })
    await ett.page.click('#vantandelista button:first-of-type')
    await tre.page.waitForSelector('#vantrum-overlay', { state: 'hidden' })
    for (const { page } of [ett, två, tre]) {
      await page.waitForFunction(() => document.querySelector('#deltagarantal').textContent === '3' &&
        [...document.querySelectorAll('.video-tile video')].filter(v => v.videoWidth > 0).length === 3,
        null, { timeout: 15000 })
    }
    e2e.kolla('tre deltagare ser varandra efter väntrummet', true)
    e2e.kolla('även den insläppta får skärmspåret i stället för kameran', await ett.page.evaluate(() => {
      const delning = document.querySelector('.video-tile video').srcObject.getVideoTracks()[0]
      return window.samtal.filter(pc => pc.getSenders().some(s => s.track === delning)).length === 2
    }))
    await ett.page.click('#kontroll-skarm')
    await ett.page.click('#kontroll-kamera')
    e2e.kolla('skärmdelning återgår till vald effekt', await ett.page.evaluate(() =>
      window.tingBakgrundsmotor.igång && window.samtal.filter(pc =>
        pc.getSenders().some(s => s.track === window.tingBakgrundsmotor.spår)).length === 2))
    await öppnaBakgrundsval(ett.page)
    await ett.page.click('[data-bakgrund="av"]')
    await tre.page.click('#kontroll-lamna')
    await tre.page.click('#bekraftelsedialog button[value="ok"]')
    await tre.page.waitForSelector('#lobby')
    await ett.page.waitForFunction(() => document.querySelector('#deltagarantal').textContent === '2')
    e2e.kolla('lämnad anslutning stängs', await ett.page.evaluate(() =>
      window.samtal.some(pc => pc.connectionState === 'closed')))
    await tre.page.goto(ett.page.url())
    await tre.page.click('#lobby-ga-med')
    await tre.page.waitForSelector('#vantrum-overlay:visible')
    await ett.page.click('#vantandelista button:last-of-type')
    await tre.page.waitForSelector('#lobby')
    e2e.kolla('nekad gäst kommer tillbaka till lobbyn', true)

    const fil = 'Mötesunderlag-' + rum.id + '.txt'
    const uppladdad = await två.page.evaluate(async namn => {
      const svar = await fetch('/api/drive/filer?namn=' + encodeURIComponent(namn), {
        method: 'POST', body: 'Åäö 🎉'.repeat(250000),
      })
      return svar.ok
    }, fil)
    e2e.kolla('stort mötesunderlag i Drive', uppladdad)
    await två.page.click('#chatt-bifoga')
    await två.page.fill('#chattbilagasok', fil)
    const bilaga = två.page.getByRole('button', { name: fil })
    await bilaga.waitFor()
    await två.kontext.setOffline(true)
    const fel = två.page.waitForEvent('requestfailed', { predicate: r => r.url().endsWith('/chatt') })
    await bilaga.click()
    await fel
    await två.kontext.setOffline(false)
    e2e.kolla('kan försöka igen efter avbruten bilaga', await två.page.isVisible('#chattbilagadialog'))
    if (await två.page.isVisible('#chattbilagadialog')) {
      await bilaga.click()
      await ett.page.waitForSelector('.chatt-bilaga')
      e2e.kolla('bilagans namn når motparten', await ett.page.textContent('.chatt-bilaga') === '📎 ' + fil)
    }

    await två.kontext.setOffline(true)
    await två.page.fill('#chattfalt', 'Test vid nätavbrott 🎉')
    const misslyckad = två.page.waitForEvent('requestfailed', { predicate: r => r.url().endsWith('/chatt') })
    await två.page.press('#chattfalt', 'Enter')
    await misslyckad
    await två.kontext.setOffline(false)
    e2e.kolla('utkastet finns kvar vid nätavbrott', await två.page.inputValue('#chattfalt') === 'Test vid nätavbrott 🎉')

    await två.page.press('#chattfalt', 'Enter')
    e2e.kolla('kan skicka igen efter avbrottet', await ett.page.waitForFunction(() =>
      document.querySelector('#chattlista').textContent.includes('Test vid nätavbrott'), null, {timeout:3000}).then(() => true, () => false))

    const teman = await två.page.evaluate(() => Object.keys(window.tingTeman))
    for (const width of [1280, 390]) {
      await två.page.setViewportSize({ width, height: 844 })
      for (const colorScheme of ['light', 'dark']) {
        await två.page.emulateMedia({ colorScheme })
        for (const tema of teman) {
          await två.page.evaluate(id => window.valjTema(id), tema)
          await två.page.fill('#chattsok', 'MÖTESUNDERLAG')
          e2e.kolla(`chattfilter och spara ryms i ${tema} ${width} ${colorScheme}`, await två.page.evaluate(() => {
            const panel = document.querySelector('#rum-panel')
            return panel.scrollWidth <= panel.clientWidth &&
              document.querySelectorAll('.chatt-meddelande').length === 1 &&
              document.querySelector('.chatt-bilaga') && !document.querySelector('#spara-chatt').disabled
          }))
          await två.page.fill('#chattsok', '')
        }
      }
      await två.page.keyboard.press('Control+Shift+h')
      await ett.page.waitForSelector('.video-hand', { timeout: 5000 })
      await två.page.keyboard.press('Control+Shift+h')
      await ett.page.waitForSelector('.video-hand', { state: 'detached', timeout: 5000 })
      e2e.kolla('kortkommando för handuppräckning ' + width, true)
      await två.page.fill('#chattsok', 'saknas')
      e2e.kolla('tomt urval kan inte sparas ' + width, await två.page.isDisabled('#spara-chatt'))
      await två.page.fill('#chattsok', '🎉')
      const sparat = två.page.waitForResponse('**/api/dokument')
      await två.page.click('#spara-chatt')
      const dok = await (await sparat).json()
      e2e.kolla('bara synliga meddelanden sparas i dokumentet ' + width,
        dok.block.length === 2 && dok.block[1].runs[0].text.includes('Test vid nätavbrott 🎉'))
      const öppnat = två.page.waitForEvent('popup')
      await två.page.click('#besked button')
      const skrivaren = await öppnat
      await skrivaren.waitForURL('**/dokument?id=' + dok.id)
      await skrivaren.getByText('Test vid nätavbrott 🎉', { exact: false }).first().waitFor({ timeout: 10000 })
      await skrivaren.close()
      e2e.kolla('öppna anteckningarna i Skrivaren ' + width, true)
      await två.page.fill('#chattsok', '')
    }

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
    await öppnaBakgrundsval(två.page)
    e2e.kolla('bakgrundsvalet ryms och går att träffa på mobil', await två.page.evaluate(() => {
      const val = document.querySelector('#bakgrundval')
      const ruta = val.getBoundingClientRect()
      const knapp = val.querySelector('[data-bakgrund="oskarp"]')
      const k = knapp.getBoundingClientRect()
      return ruta.left >= -1 && ruta.right <= innerWidth + 1 &&
        document.elementFromPoint(k.x + k.width / 2, k.y + k.height / 2) === knapp
    }))
    await två.page.click('[data-bakgrund="oskarp"]')
    await två.page.waitForFunction(() =>
      document.querySelector('#kontroll-bakgrund').classList.contains('aktiv'))
    e2e.kolla('bakgrunden går att slå på från mobilen', await två.page.waitForFunction(() =>
      [...document.querySelectorAll('.video-tile video')].some((v) => v.videoWidth > 0),
      null, { timeout: 10_000 }).then(() => true, () => false))
    await öppnaBakgrundsval(två.page)
    await två.page.click('#bakgrund-las-rum')
    await två.page.click('#bakgrund-glom-rum', { timeout: 10_000 })
    e2e.kolla('glöm rumsbilden fungerar på mobil', await två.page.isHidden('#bakgrund-glom-rum') &&
      await två.page.isVisible('#bakgrund-las-rum'))
    await två.page.click('[data-bakgrund="av"]')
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

    // Bakgrunden ska gå att välja innan man går med, och minnas till nästa gång.
    await två.page.waitForSelector('#lobby-bakgrund:not([hidden])')
    await två.page.click('[data-lobbybakgrund="himmel"]')
    await två.page.waitForFunction(() =>
      document.querySelector('[data-lobbybakgrund="himmel"]')?.getAttribute('aria-pressed') === 'true')
    await två.page.waitForFunction(() => {
      const video = document.querySelector('#lobby-video')
      return video.srcObject?.getVideoTracks()[0] === window.tingBakgrundsmotor.spår && video.readyState >= 2
    }, null, { timeout: 15_000 })
    e2e.kolla('bakgrunden går att välja i lobbyn', await två.page.evaluate(() =>
      document.querySelector('#lobby-video').videoWidth > 0 && !window.tingBakgrundsmotor.spår.enabled))
    await två.page.reload()
    await två.page.waitForSelector('#lobby-bakgrund:not([hidden])')
    e2e.kolla('lobbyns bakgrundsval minns sig', await två.page.evaluate(() =>
      document.querySelector('[data-lobbybakgrund="himmel"]')?.getAttribute('aria-pressed') === 'true'))
    await två.page.click('[data-lobbybakgrund="av"]')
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
    // Två snabba klick innan första svaret kommer får bara skapa ett rum.
    await tre.page.goto(server.bas + '/meet')
    await tre.page.fill('#rum-namn', 'Dubbelt möte? 🌿')
    let skapade = 0
    await tre.page.route('**/api/moten', async route => {
      if (route.request().method() === 'POST') {
        skapade++
        await new Promise(klar => setTimeout(klar, 250))
      }
      await route.continue()
    })
    await tre.page.dblclick('#lobby-skapa')
    await tre.page.waitForSelector('#rum:visible')
    await tre.page.waitForFunction(() => document.querySelector('#deltagarantal').textContent === '1')
    e2e.kolla('dubbelklick skapar ett enda rum', skapade === 1, String(skapade))
    await tre.page.click('#visa-chatt')
    await tre.page.keyboard.type('Tillfalligt')
    await tre.page.keyboard.press('Control+z')
    e2e.kolla('ångra i chatten', !await tre.page.inputValue('#chattfalt'))
    await tre.page.keyboard.press('Control+Shift+z')
    e2e.kolla('gör om i chatten', await tre.page.inputValue('#chattfalt') === 'Tillfalligt')
    await tre.page.reload()
    await tre.page.waitForSelector('#lobby-rum:visible')
    e2e.kolla('omladdning återgår till förhandsgranskning', await tre.page.isHidden('#rum'))
    await tre.page.goBack()
    await tre.page.waitForSelector('#lobby:visible')
    e2e.kolla('bakåt återgår till lobbyn utan att gå med', await tre.page.isHidden('#rum'))
    for (const { kontext } of [ett, två, tre]) await kontext.close()
    await körFelkontroller({ e2e, server, sidaFör })
    for (const { kontext } of e2e.sidor.slice(3)) await kontext.close()
    await körFunktionskontroller({ e2e, server, sidaFör })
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
