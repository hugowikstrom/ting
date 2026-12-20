// node scripts/prova-omstart.mjs — Chrome behåller fliken när servern dör
// precis före namnbytet. Läs om från disk efter ett manuellt återförsök.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ROT, skapaWebbläsare, startaServer } from './e2e/hjalp.mjs'

const browser = await skapaWebbläsare()
try {
  for (const app of ['ark', 'mail', 'drive']) {
    const rot = await mkdtemp(join(ROT, 'var/omstart-'))
    const sida = await browser.newPage({ serviceWorkers: 'block' })
    sida.setDefaultTimeout(7500)
    let server
    try {
      server = await startaServer(rot, { miljö: {
        NODE_OPTIONS: '--import=./scripts/e2e/omstart.mjs',
        TEST_MAPP: app === 'drive' ? 'drive/objekt' : app,
      } })
      const adress = server.bas + '/' + app
      const slut = once(server.barn, 'exit')
      const avbryt = () => writeFile(join(rot, 'avbryt'), '')
      async function startaOm() {
        assert.equal((await slut)[0], 77)
        server = await startaServer(rot, { miljö: { TING_PORT: String(server.port) } })
      }
      console.log('Provar', app)
      await sida.goto(adress)
      if (app === 'ark') {
        await sida.click('#startvy [data-kommando="nytt-ark"]')
        const cell = sida.locator('.cell[data-rad="1"][data-kol="1"]')
        await cell.click()
        await avbryt()
        await sida.keyboard.type('98765')
        await sida.keyboard.press('Enter')
        await sida.waitForSelector('#forsok-spara')
        assert.match(await cell.textContent(), /98\s?765/)
        await startaOm()
        await sida.click('#forsok-spara')
        await sida.locator('#sparat').filter({ hasText: /^Sparat/ }).waitFor()
        await sida.reload()
        assert.match(await cell.textContent(), /98\s?765/)
      } else if (app === 'mail') {
        await sida.click('#skriv-knapp')
        await sida.fill('#skriv-amne', 'Ursprung')
        await sida.click('#skriv-utkast')
        await sida.waitForSelector('#skriv-status:has-text("Utkast sparat")')
        await avbryt()
        await sida.fill('#skriv-amne', 'Återställt 🍓')
        await sida.click('#skriv-utkast')
        await sida.waitForSelector('#skriv-fel')
        assert.equal(await sida.inputValue('#skriv-amne'), 'Återställt 🍓')
        await startaOm()
        await sida.click('#skriv-utkast')
        await sida.waitForSelector('#skriv-status:has-text("Utkast sparat")')
        await sida.reload()
        await sida.click('[data-mapp="utkast"]')
        await sida.waitForSelector('.mail-rad:has-text("Återställt 🍓")')
      } else {
        const svar = await sida.request.post(server.bas + '/api/drive/mappar', { data: { namn: 'Före' } })
        assert.ok(svar.ok())
        await sida.reload()
        const rad = sida.locator('.objekt', { hasText: 'Före' })
        await rad.locator('.radmeny summary').click()
        await rad.locator('[data-atgard="byt-namn"]').click()
        await sida.fill('#textdialog-falt', 'Efter 🍓')
        const spara = '#textdialog-form button[value="ok"]'
        await avbryt()
        await sida.click(spara)
        await sida.waitForSelector('#textdialog-fel')
        assert.equal(await sida.inputValue('#textdialog-falt'), 'Efter 🍓')
        await startaOm()
        await sida.click(spara)
        await sida.waitForSelector('.objekt-namn:has-text("Efter 🍓")')
        await sida.reload()
        await sida.waitForSelector('.objekt-namn:has-text("Efter 🍓")')
      }
      console.log(app, 'godkänd efter omstart och omladdning')
    } finally {
      await sida.close()
      if (server?.barn.exitCode === null) {
        const slut = once(server.barn, 'exit')
        server.barn.kill()
        await slut
      }
      await rm(rot, { recursive: true, force: true })
    }
  }
} finally {
  await browser.close()
}
