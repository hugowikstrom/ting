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
