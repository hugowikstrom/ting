import assert from 'node:assert/strict'

export async function testaVäxlare(sida) {
  const knapp = sida.viewportSize().width === 390 ? '.mobilrad button' : '.skal-appar'
  await sida.focus(knapp)
  await sida.keyboard.press('Enter')
  assert.equal(await sida.locator('.skal-panel .skal-drive:focus').count(), 1)
  await sida.keyboard.press('ArrowDown')
  assert.equal(await sida.locator('.skal-panel .skal-presentation:focus').count(), 1)
  await sida.keyboard.press('End')
  assert.equal(await sida.locator('.skal-panel .skal-variant:focus').count(), 1)
  await sida.keyboard.press('Home')
  await sida.evaluate(() => {
    document.querySelector('.skal-panel .skal-drive').addEventListener('click', event => {
      event.preventDefault()
      event.currentTarget.dataset.vald = 'ja'
    }, { once: true })
  })
  await sida.keyboard.press('Space')
  assert.equal(await sida.getAttribute('.skal-panel .skal-drive', 'data-vald'), 'ja')
  await sida.keyboard.press('Escape')
  assert.equal(await sida.locator(knapp + ':focus').count(), 1)
  assert.equal(await sida.getAttribute(knapp, 'aria-expanded'), 'false')
}

export async function testaStartfel(sida, bas, kolla) {
  let försök = 0
  await sida.route('**/api/dokument', async anrop => {
    if (anrop.request().method() === 'POST') försök++
    await anrop.fulfill({ json: { fel: 'Tillfälligt fel' }, status: 503 })
  })
  await sida.goto(bas + '/', { waitUntil: 'networkidle' })
  kolla('Apparna finns kvar vid läsfel', await sida.isVisible('.kontor-lankar'))
  kolla('Läsfelet visas vid listan', (await sida.innerText('#lista')).includes('Tillfälligt fel'))
  kolla('Övriga listor laddas', await sida.locator('#ark-lista > *').count() > 0)
  await sida.evaluate(() => {
    document.querySelector('#nytt').click()
    document.querySelector('#nytt').click()
  })
  await sida.waitForSelector('#skapafel')
  kolla('Dubbelklick ger ett försök', försök === 1, försök)
  kolla('Skapandefel syns och kan provas igen', await sida.isVisible('#skapafel') && await sida.isEnabled('#nytt'))
}

export async function testaFilsök(sida) {
  const namn = sida.locator('.sidopanel .dokument-namn')
  const sök = sida.locator('#filsok')
  await sida.waitForSelector('#lista .dokument')
  await sida.waitForSelector('#ark-lista > *')
  await sida.waitForSelector('#presentationslista > *')
  const alla = await namn.allTextContents()
  const fråga = alla[0].toLowerCase()
  await sök.fill('ÅäÖ🫐'.repeat(50))
  assert.equal(await sida.locator('.dokument:visible').count(), 0)
  assert.ok(await sida.isVisible('#traffar'))
  await sök.fill(fråga)
  assert.deepEqual(await sida.locator('.dokument:visible .dokument-namn').allTextContents(),
    alla.filter(titel => titel.toLowerCase().includes(fråga)))
  await sök.press('Escape')
  assert.equal(await sida.locator('.dokument:visible').count(), alla.length)
}
