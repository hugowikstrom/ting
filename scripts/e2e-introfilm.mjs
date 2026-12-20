// Kör efter att filmerna har byggts. Prova även byte av skärmbredd i samma flik.
import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import { skapaDataKatalog, skapaWebbläsare, startaServer } from './e2e/hjalp.mjs'

const katalog = await skapaDataKatalog('ting-filmtest-')
const server = await startaServer(katalog)
const browser = await skapaWebbläsare()
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  const kontrollera = async (knapp, namn, bredd) => {
    await page.click(knapp)
    const video = page.locator('.filmdialog[open] video')
    await video.waitFor()
    assert.equal(await video.getAttribute('src'), `/filmer/intro-${namn}.mp4`)
    await page.waitForFunction(bredd => {
      const film = document.querySelector('.filmdialog video')
      return film.videoWidth === bredd && film.currentTime > 0
    }, bredd)
    console.log(`✔ ${namn}`)
  }
  for (const app of ['start', 'drive', 'dokument', 'ark', 'presentation', 'rita', 'mail', 'meet', 'kalender', 'uppgifter', 'projekt', 'kontakter']) {
    await page.goto(server.bas + '/' + (app === 'start' ? '' : app))
    await page.waitForSelector('.filmdialog', { state: 'attached' })
    for (const width of [640, 641]) {
      await page.setViewportSize({ width, height: 800 })
      await kontrollera('.skal-film', width === 640 ? app + '-mobil' : app, width === 640 ? 720 : 1280)
      if (app === 'start' && width === 640) {
        await kontrollera('[data-film="intro-varianter"]', 'varianter', 1280)
        await kontrollera('[data-film="intro-wasm"]', 'wasm', 1280)
      }
      await page.click('.filmdialog-stang')
    }
  }
} finally {
  await browser.close()
  server.barn.kill('SIGTERM')
  await rm(katalog, { recursive: true, force: true })
}
