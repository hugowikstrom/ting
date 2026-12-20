import assert from 'node:assert/strict'
import { odf } from '../server/export-format.mjs'

export async function testaOds(browser, bas) {
  const fil = {
    name: 'År 🚀.ODS', mimeType: 'application/vnd.oasis.opendocument.spreadsheet',
    buffer: odf({ typ: 'ark', blad: [
      { namn: 'År', celler: { A1: { v: 12 }, B1: { f: '=A1*2' } } },
      { namn: 'Översikt', celler: { A1: { v: 'Åäö 🚀' } } },
    ] }),
  }
  for (const [width, colorScheme, tema] of [[1280, 'light', 'ting'], [390, 'dark', 'svartvit'], [390, 'light', 'candy']]) {
    const page = await browser.newPage({ viewport: { width, height: 800 }, colorScheme })
    try {
      page.setDefaultTimeout(5000)
      await page.addInitScript(val => localStorage.setItem('ting-tema', val), tema)
      await page.goto(bas + '/ark')
      const välj = page.locator('#filvaljare')
      assert.match(await välj.getAttribute('accept'), /\.ods/)
      await välj.setInputFiles({ ...fil, buffer: Buffer.from('trasig') })
      await page.waitForSelector('#startvy [role=alert]:not(:empty)')
      const val = page.waitForEvent('filechooser')
      await page.click('#startvy [data-kommando=importera]')
      await (await val).setFiles(fil)
      await page.waitForURL(/\/ark\?id=/)
      await page.locator('.cell[data-rad="1"][data-kol="2"]').filter({ hasText: '24' }).waitFor()
      assert.equal(await page.inputValue('#titel'), 'År 🚀')
      await page.locator('#flikar').getByText('Översikt').click()
      await page.locator('.cell[data-rad="1"][data-kol="1"]').filter({ hasText: 'Åäö 🚀' }).waitFor()
      console.log('✔ ODS, felmeddelande, namn, formel och blad', tema, width, colorScheme)
    } finally {
      await page.close()
    }
  }
}
