import assert from 'node:assert/strict'

export async function testaTitellista(browser, bas, app) {
  const sida = await browser.newPage()
  try {
    const poster = ['Öar', 'År 10', 'År 2', 'Äng 🍎' + 'x'.repeat(150)].map((titel, i) =>
      ({ titel, id: String(i), andrad: new Date().toISOString() }))
    await sida.route('**/api/' + app, r => r.fulfill({ json: { [app]: poster } }))
    if (app === 'dokument') {
      await sida.route('**/api/dokument', r => r.abort(), { times: 1 })
      await sida.goto(bas + '/dokument')
      await sida.getByText('Kunde inte läsa dokumentlistan.').waitFor({ timeout: 2000 })
      await sida.getByRole('button', { name: 'Försök igen' }).click()
    } else await sida.goto(bas + '/ark')
    const namn = sida.locator('.' + app + 'rad-namn')
    await namn.first().waitFor()
    const knapp = app === 'ark' ? '#startvy [data-kommando="nytt-ark"]' : '#nytt-dokument'
    const antal = await sida.evaluate(selektor => {
      const anropa = window.fetch
      let försök = 0
      window.fetch = (url, val) => {
        if (val?.method !== 'POST') return anropa(url, val)
        försök++
        return Promise.reject(new TypeError('Nätet nere'))
      }
      const ny = document.querySelector(selektor)
      ny.click()
      ny.click()
      window.fetch = anropa
      return försök
    }, knapp)
    assert.equal(antal, 1, 'Dubbelklick ska bara skapa ett objekt')
    await sida.getByText(/^Kunde inte skapa /).first().waitFor({ timeout: 2000 })
    if (app === 'ark') {
      await sida.route('**/api/ark/0', r => r.fulfill({ status: 409, json: { fel: 'Borttagning nekad' } }))
      await sida.locator('.arkrad-bort').first().click()
      await sida.click('.bekraftelse-ok')
      await sida.getByText('Borttagning nekad').waitFor({ timeout: 2000 })
      assert.equal(await namn.count(), 4)
    } else {
      await sida.route('**/api/dokument/0', r => r.abort())
      await sida.locator('.dokumentrad .farlig').first().click()
      await sida.click('.bekraftelse-ok')
      await sida.getByText('Kunde inte ta bort dokumentet.').waitFor({ timeout: 2000 })
      assert.equal(await namn.count(), 4)
    }
    const filter = sida.getByRole('searchbox', { name: 'Filtrera på titel' })
    for (const width of [390, 1280]) {
      await sida.setViewportSize({ width, height: 844 })
      for (const colorScheme of ['light', 'dark']) {
        await sida.emulateMedia({ colorScheme })
        for (const tema of ['ting', 'strikt', 'candy', 'cartoon', 'google', 'microsoft', 'libreoffice', 'flower-power', '8-bit', 'svartvit']) {
          await sida.evaluate(t => document.documentElement.dataset.tema = t, tema)
          await filter.fill('ångbåt')
          await sida.getByText('Ingen titel matchar.').waitFor()
          await filter.fill('år')
          await sida.getByLabel('Sortera efter').selectOption('namn')
          assert.deepEqual(await namn.allTextContents(), ['År 2', 'År 10'])
          await filter.fill('äng 🍎')
          assert.deepEqual(await namn.allTextContents(), [poster[3].titel])
          assert.ok(await sida.locator('#startvy').evaluate(el => el.scrollWidth <= el.clientWidth))
          await filter.press('Escape')
          await sida.getByLabel('Sortera efter').selectOption('senast')
          assert.deepEqual(await namn.allTextContents(), poster.map(p => p.titel))
        }
      }
    }
  } finally {
    await sida.close()
  }
}
