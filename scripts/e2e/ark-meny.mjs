import assert from 'node:assert/strict'

export async function testaArkMeny(page) {
  const rubrik = page.locator('.meny summary').first()
  await rubrik.focus()
  const fokus = () => page.evaluate(() => document.activeElement.textContent.trim())
  await page.keyboard.press('ArrowDown')
  assert.equal(await fokus(), 'Nytt kalkylark')
  await page.keyboard.press('End')
  assert.equal(await fokus(), 'Se jämförelsefilmen')
  await page.keyboard.press('Home')
  assert.equal(await fokus(), 'Nytt kalkylark')
  await page.keyboard.press('s')
  assert.match(await fokus(), /^Skriv ut/)
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.textContent('.meny[open] summary'), 'Redigera')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowUp')
  assert.equal(await fokus(), 'Se jämförelsefilmen')
  await page.keyboard.press('Escape')
  assert.equal(await fokus(), 'Ark')
  assert.equal(await page.locator('.meny[open]').count(), 0)
}

export async function testaUtskrift(page, skriv = false) {
  await page.locator('.meny summary').first().click()
  await page.click('[data-kommando="skriv-ut"]')
  const dialog = page.locator('#ark-forhandsvisning')
  await dialog.waitFor()
  assert.match(await dialog.innerText(), /A1:D3/)
  assert.equal(await dialog.locator('td').nth(3).textContent(), '40')
  assert.ok(await dialog.evaluate(el => el.getBoundingClientRect().right <= innerWidth))
  if (skriv) {
    await page.evaluate(() => {
      const skrivUt = window.print
      window.print = () => {
        window.utskrivet = document.querySelector('body.utskrift-aktiv > #utskrift')?.innerText
        window.print = skrivUt
      }
    })
    await dialog.getByText('Skriv ut / PDF').click()
    assert.match(await page.evaluate(() => window.utskrivet), /40/)
  } else await dialog.getByText('Avbryt').click()
  await page.waitForSelector('#utskrift', { state: 'detached' })
}
