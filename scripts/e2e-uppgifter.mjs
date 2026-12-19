// E2E för uppgiftslistan: snabbtillägg, vyer, listor, detaljredigering,
// ansvarig och borttagning.

import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-uppgifter-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  const { page } = await e2e.nySida(browser)
  try {
    await page.goto(`${server.bas}/uppgifter`, { waitUntil: 'networkidle' })
    await page.waitForSelector('#listor .nav-val')
    e2e.kolla(
      'standardslistan finns',
      (await page.textContent('#listor')).includes('Mina uppgifter'),
    )
    await e2e.taSkarmbild(page, 'e2e-uppgifter')

    await page.fill('#ny-uppgift', 'Skicka veckorapport')
    await page.press('#ny-uppgift', 'Enter')
    await page.waitForSelector('.uppgift-rad')
    e2e.kolla(
      'uppgiften skapas i I dag',
      (await page.textContent('.uppgift-titel')) === 'Skicka veckorapport',
    )
    const idag = await page.evaluate(() => {
      const nu = new Date()
      const två = (tal) => String(tal).padStart(2, '0')
      return `${nu.getFullYear()}-${två(nu.getMonth() + 1)}-${två(nu.getDate())}`
    })
    e2e.kolla(
      'I dag sätter dagens datum',
      (await page.inputValue('#uppgift-forfaller')) === idag,
    )

    await page.click('.uppgift-kryss')
    await page.waitForSelector('#uppgiftslista .tillstand-tomt')
    e2e.kolla('avbockad uppgift lämnar I dag', true)

    await page.click('.uppgifter-nav [data-vy="kommande"]')
    await page.waitForTimeout(250)
    await page.fill('#ny-uppgift', 'Planera nästa vecka')
    await page.press('#ny-uppgift', 'Enter')
    await page.waitForSelector('.uppgift-rad')
    e2e.kolla(
      'kommande uppgift hamnar i Kommande',
      (await page.textContent('.uppgift-titel')) === 'Planera nästa vecka',
    )

    await page.click('#ny-lista')
    await page.waitForSelector('#fragadialog[open]')
    await page.fill('#fraga-falt', 'Arbete')
    await page.click('#fragadialog button[value="ok"]')
    await page.waitForFunction(() =>
      [...document.querySelectorAll('#listor .listnamn')]
        .some((nod) => nod.textContent === 'Arbete'))
    e2e.kolla('en egen lista kan skapas', true)

    await page.fill('#ny-uppgift', 'Skriv offert')
    await page.press('#ny-uppgift', 'Enter')
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.uppgift-titel')]
        .some((nod) => nod.textContent === 'Skriv offert'))

    await page.fill('#uppgift-titel', 'Skriv offert till Lars')
    await page.waitForTimeout(800)
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.uppgift-titel')]
        .some((nod) => nod.textContent === 'Skriv offert till Lars'))
    e2e.kolla('titeln kan redigeras i detaljpanelen', true)

    await page.click('#uppgift-ansvarig input')
    await page.type('#uppgift-ansvarig input', 'anna')
    await page.waitForSelector('.personvaljare-rad')
    await page.click('.personvaljare-rad')
    await page.waitForSelector('.uppgift-rad .uppgift-avatar')
    e2e.kolla('ansvarig kan väljas', true)

    await page.click('#uppgift-ta-bort')
    await page.waitForSelector('#bekraftelsedialog[open]')
    await page.click('#bekraftelsedialog button[value="ok"]')
    await page.waitForFunction(() =>
      ![...document.querySelectorAll('.uppgift-titel')]
        .some((nod) => nod.textContent === 'Skriv offert till Lars'))
    e2e.kolla('uppgiften kan tas bort', true)

    e2e.kolla(
      'inga sidfel i uppgifterna',
      e2e.sidfel.length === 0,
      e2e.sidfel.join(' | '),
    )
  } finally {
    await e2e.stäng(browser, server, dataDir)
  }
  e2e.sammanfatta()
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
