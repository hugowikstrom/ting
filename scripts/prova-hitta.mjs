// Läsprov mot demot på 8297. Sätt TING_DEMOLOSEN i miljön.
import assert from 'node:assert/strict'
import { skapaWebbläsare } from './e2e/hjalp.mjs'

const bas = 'http://127.0.0.1:8297'
const browser = await skapaWebbläsare()
const sida = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' })
sida.setDefaultTimeout(7500)
const fel = []
sida.on('pageerror', e => fel.push(e.message))
try {
  await sida.goto(bas + '/')
  await sida.fill('#epost', 'hugo@example.org')
  await sida.fill('#losenord', process.env.TING_DEMOLOSEN)
  await sida.click('#inloggningsknapp')
  await sida.waitForSelector('.skal-sok')
  for (const width of [390, 1280]) {
    await sida.setViewportSize({ width, height: 844 })
    for (const colorScheme of ['light', 'dark']) {
      await sida.emulateMedia({ colorScheme })
      for (const tema of ['ting', '8-bit', 'svartvit']) {
        await sida.evaluate(t => localStorage.setItem('ting-tema', t), tema)
        for (const [app, fält] of [
          ['meet', '#lobby-senaste input'], ['kalender', '#sok'],
          ['uppgifter', '#uppgift-sok'], ['mail', '#mail-sok'], ['ark', null], ['', null],
        ]) {
          await sida.goto(bas + '/' + app)
          await sida.waitForSelector('.skal-sok', { state: 'attached' })
          assert.equal(await sida.getAttribute('html', 'data-tema'), tema)
          if (fält && await sida.isVisible(fält)) {
            await sida.fill(fält, 'Åäö 🚄'.repeat(20))
            await sida.fill(fält, '')
          }
          await sida.locator('.skal-sok').press('Enter')
          await sida.fill('.kontorssok input', 'helt-utan-träff-🦄')
          await sida.press('.kontorssok input', 'Enter')
          await sida.waitForSelector('.kontorssok p:text("Inga träffar.")')
          await sida.fill('.kontorssok input', 'a')
          await sida.selectOption('.sokfilter select[aria-label="App"]', app || 'kontakter')
          await sida.waitForSelector('.kontorssok mark')
          assert.ok(await sida.locator('.kontorssok').evaluate(d => d.scrollWidth <= d.clientWidth))
          await sida.keyboard.press('Escape')
          console.log(width, colorScheme, tema, app || 'start')
        }
      }
    }
  }
  assert.deepEqual(fel, [])
} finally { await browser.close() }
