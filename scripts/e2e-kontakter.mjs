// E2E för den gemensamma katalogen: lista, sök, skapa/redigera/ta bort
// kontakt samt personväljarens autocomplete.

import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-kontakter-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  const { page } = await e2e.nySida(browser)
  try {
    await page.goto(`${server.bas}/kontakter`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.katalog-rad')
    e2e.kolla(
      'katalogen listar användarna',
      (await page.locator('.katalog-rad').count()) === 2,
    )
    await e2e.taSkarmbild(page, 'e2e-kontakter')

    await page.click('.nav-val[data-typ="kontakt"]')
    await page.waitForSelector('.tillstand-tomt')
    e2e.kolla('kontaktfliken är tom från början', true)

    await page.click('#ny-kontakt')
    await page.waitForSelector('#person-dialog[open]')
    await page.fill('#person-namn', 'Lars Holm')
    await page.fill('#person-epost', 'lars@example.com')
    await page.fill('#person-telefon', '070-123 45 67')
    await page.fill('#person-titel', 'Inköpschef')
    await page.fill('#person-foretag', 'Exempel AB')
    await page.click('#person-spara')
    await page.waitForSelector('.katalog-rad:has-text("Lars Holm")')
    e2e.kolla(
      'kontakten skapas och syns i listan',
      (await page.textContent('.detalj-namn')) === 'Lars Holm',
    )

    const rad = page.locator('.katalog-rad', { hasText: 'Lars Holm' })
    await rad.click()
    await page.click('.detalj-knappar button:has-text("Redigera")')
    await page.waitForSelector('#person-dialog[open]')
    await page.fill('#person-titel', 'VD')
    await page.click('#person-spara')
    await page.waitForFunction(() =>
      document.querySelector('.detalj-undertitel')?.textContent?.includes('VD'))
    e2e.kolla('kontakten kan redigeras', true)

    await page.fill('#sok', 'lars')
    await page.waitForFunction(() =>
      document.querySelectorAll('.katalog-rad').length === 1)
    e2e.kolla(
      'sökningen filtrerar katalogen',
      (await page.locator('.katalog-rad').count()) === 1,
    )

    await page.click('.detalj-knappar button:has-text("Redigera")')
    await page.waitForSelector('#person-dialog[open]')
    await page.click('#person-ta-bort')
    await page.waitForSelector('#bekraftelsedialog[open]')
    await page.click('#bekraftelsedialog button[value="ok"]')
    await page.waitForSelector('.tillstand-tomt')
    e2e.kolla('kontakten kan tas bort', true)

    // Personväljaren testas direkt i sidan eftersom den återanvänds av flera
    // appar som ännu inte är byggda.
    await page.fill('#sok', '')
    await page.evaluate(async () => {
      const { skapaPersonvaljare } = await import('/kontor/personvaljare.js')
      const ruta = document.createElement('div')
      ruta.id = 'test-personvaljare'
      document.body.append(ruta)
      skapaPersonvaljare({
        element: ruta,
        flera: true,
        platshållare: 'Sök',
      })
    })
    await page.fill('#test-personvaljare input', 'hugo')
    await page.waitForSelector('.personvaljare-rad')
    await page.click('.personvaljare-rad')
    e2e.kolla(
      'personväljaren lägger till en person som chip',
      (await page.locator('.personchip').count()) === 1,
    )

    e2e.kolla(
      'inga sidfel i katalogen',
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
