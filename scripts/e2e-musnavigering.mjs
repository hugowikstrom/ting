// Musnavigering i kalkylarket: klick, drag, shift-klick, rad- och
// kolumnhuvuden, fyllhandtag, dubbelklick och formelfältet.
//
//   npm run e2e:mus

import { skapaE2E, skapaDataKatalog, skapaWebbläsare, startaServer } from './e2e/hjalp.mjs'

const e2e = skapaE2E()

async function cell(page, rad, kol) {
  return page.locator(`.cell[data-rad="${rad}"][data-kol="${kol}"]`)
}

async function mitt(page, locator) {
  const box = await locator.boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function klickaCell(page, rad, kol) {
  await (await cell(page, rad, kol)).click()
  await page.waitForTimeout(40)
}

async function skrivCell(page, rad, kol, text) {
  await klickaCell(page, rad, kol)
  await page.keyboard.type(text)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(60)
}

async function dra(page, från, till) {
  const a = await mitt(page, från)
  const b = await mitt(page, till)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move(b.x, b.y, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(80)
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-mus-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  const { page } = await e2e.nySida(browser)

  try {
    await page.goto(`${server.bas}/ark`)
    await page.waitForSelector('#startvy:not([hidden])')
    await page.click('#startvy [data-kommando="nytt-ark"]')
    await page.waitForURL(/\/ark\?id=/)
    await page.waitForSelector('.cell')

    await skrivCell(page, 1, 1, '10')
    await skrivCell(page, 2, 1, '20')
    await skrivCell(page, 3, 1, '30')
    e2e.kolla('celler kan skrivas med musklick', (await (await cell(page, 1, 1)).textContent()) === '10')

    await klickaCell(page, 2, 2)
    e2e.kolla(
      'klick markerar rätt cell',
      (await page.inputValue('#namnruta')) === 'B2' &&
        (await (await cell(page, 2, 2)).getAttribute('class')).includes('ankare'),
      await page.inputValue('#namnruta'),
    )

    await dra(page, await cell(page, 1, 1), await cell(page, 3, 3))
    e2e.kolla('drag markerar ett område', (await page.inputValue('#namnruta')) === 'A1:C3', await page.inputValue('#namnruta'))
    e2e.kolla(
      'området ritar markering',
      (await page.locator('.cell.vald').count()) === 8,
      String(await page.locator('.cell.vald').count()),
    )

    await klickaCell(page, 1, 1)
    await page.keyboard.down('Shift')
    await klickaCell(page, 2, 2)
    await page.keyboard.up('Shift')
    e2e.kolla('shift-klick utökar markeringen', (await page.inputValue('#namnruta')) === 'A1:B2', await page.inputValue('#namnruta'))

    await page.locator('.radhuvud[data-rad="2"]').click()
    await page.waitForTimeout(60)
    e2e.kolla('radhuvudet markerar hela raden', /^A2:[A-Z]+2$/.test(await page.inputValue('#namnruta')), await page.inputValue('#namnruta'))

    await page.locator('.kolhuvud[data-kol="3"]').click()
    await page.waitForTimeout(60)
    e2e.kolla('kolumnhuvudet markerar hela kolumnen', /^C1:C\d+$/.test(await page.inputValue('#namnruta')), await page.inputValue('#namnruta'))

    await klickaCell(page, 1, 1)
    const handtag = page.locator('.fyllhandtag')
    e2e.kolla('fyllhandtaget syns vid en cell', await handtag.isVisible())
    const h = await handtag.boundingBox()
    const mål = await mitt(page, await cell(page, 3, 1))
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
    await page.mouse.down()
    await page.mouse.move(mål.x, mål.y, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(120)
    e2e.kolla(
      'fyllhandtaget fyller nedåt',
      (await page.inputValue('#namnruta')) === 'A1:A3' &&
        (await (await cell(page, 2, 1)).textContent()) !== '',
      `${await page.inputValue('#namnruta')} / ${await (await cell(page, 2, 1)).textContent()}`,
    )

    await klickaCell(page, 1, 1)
    await (await cell(page, 1, 1)).dblclick()
    await page.waitForSelector('input[aria-label="Cellinnehåll"]')
    await page.fill('input[aria-label="Cellinnehåll"]', '99')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(80)
    e2e.kolla('dubbelklick redigerar cellen', (await (await cell(page, 1, 1)).textContent()) === '99')

    await klickaCell(page, 1, 3)
    await page.fill('#formelfalt', '=1+2')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(80)
    e2e.kolla('formelfältet räknar', (await (await cell(page, 1, 3)).textContent()) === '3', await (await cell(page, 1, 3)).textContent())

    await e2e.taSkarmbild(page, 'e2e-musnavigering')

    const oönskadeFel = e2e.sidfel.filter((text) => !/Failed to load resource/.test(text))
    e2e.kolla('inga sidfel', oönskadeFel.length === 0, oönskadeFel.join(' | '))
  } finally {
    await e2e.stäng(browser, server, dataDir)
  }

  e2e.sammanfatta()
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
