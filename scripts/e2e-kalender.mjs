// E2E för kalendern: månads-, vecko- och agendavy, skapa/redigera/ta bort,
// deltagare, Meet-länk och uppgiftsöverlägg.

import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

function idag() {
  const nu = new Date()
  const två = (tal) => String(tal).padStart(2, '0')
  return `${nu.getFullYear()}-${två(nu.getMonth() + 1)}-${två(nu.getDate())}`
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-kalender-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  const { page } = await e2e.nySida(browser)
  const dag = idag()
  try {
    await page.goto(`${server.bas}/kalender`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.dag-cell')
    e2e.kolla(
      'månadsvyn visar sex veckor',
      (await page.locator('.dag-cell').count()) === 42,
    )
    await e2e.taSkarmbild(page, 'e2e-kalender')

    await page.click(`.dag-cell[data-datum="${dag}"]`)
    await page.waitForSelector('#handelse-dialog[open]')
    await page.fill('#handelse-titel', 'Projektmöte')
    await page.fill('#handelse-starttid', '10:00')
    await page.fill('#handelse-sluttid', '11:00')
    await page.fill('#handelse-plats', 'Rum 2')
    await page.click('#handelse-deltagare input')
    await page.type('#handelse-deltagare input', 'anna')
    await page.waitForSelector('.personvaljare-rad')
    await page.click('.personvaljare-rad')
    await page.check('#handelse-meet')
    await page.click('#handelse-spara')
    await page.waitForSelector(`.dag-cell[data-datum="${dag}"] .kalender-chip`)
    e2e.kolla(
      'händelsen syns i månadsvyn',
      (await page.textContent(`.dag-cell[data-datum="${dag}"] .kalender-chip`)).includes('Projektmöte'),
    )

    await page.click(`.dag-cell[data-datum="${dag}"] .kalender-chip`)
    await page.waitForSelector('#handelse-dialog[open]')
    e2e.kolla(
      'deltagaren sparades',
      (await page.locator('#handelse-deltagare .personchip').count()) === 1,
    )
    e2e.kolla(
      'Meet-länken finns i dialogen',
      await page.locator('#handelse-meetlank a').isVisible(),
    )
    await page.fill('#handelse-titel', 'Projektmöte 2')
    await page.click('#handelse-spara')
    await page.waitForFunction((datum) =>
      document.querySelector(`.dag-cell[data-datum="${datum}"] .kalender-chip`)
        ?.textContent?.includes('Projektmöte 2'), dag)
    e2e.kolla('händelsen kan redigeras', true)

    await page.selectOption('#vyval', 'vecka')
    await page.waitForSelector('.vecka-kolumn')
    e2e.kolla(
      'veckovyn visar sju dagar',
      (await page.locator('.vecka-kolumn').count()) === 7,
    )
    e2e.kolla(
      'den tidsatta händelsen syns i veckovyn',
      (await page.locator('.vecka-handelse').count()) >= 1,
    )

    await page.selectOption('#vyval', 'agenda')
    await page.waitForSelector('.agenda-dag')
    e2e.kolla(
      'agendan listar händelsen',
      (await page.textContent('.agenda')).includes('Projektmöte 2'),
    )

    await page.evaluate(async (datum) => {
      const listor = await (await fetch('/api/uppgifter/listor')).json()
      await fetch('/api/uppgifter/uppgifter', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          listaId: listor.listor[0].id,
          titel: 'Kalenderuppgift',
          forfaller: datum,
        }),
      })
    }, dag)

    await page.goto(`${server.bas}/kalender`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.uppgift-chip')
    e2e.kolla('uppgifter med förfallodatum syns i kalendern', true)
    await page.click('.uppgift-chip')
    await page.waitForURL(/\/uppgifter\?uppgift=/)
    await page.waitForSelector('#uppgift-titel')
    e2e.kolla(
      'uppgiftschippet öppnar rätt uppgift',
      (await page.inputValue('#uppgift-titel')) === 'Kalenderuppgift',
    )

    await page.goto(`${server.bas}/kalender`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.dag-cell')
    await page.click(`.dag-cell[data-datum="${dag}"] .kalender-chip:not(.uppgift-chip)`)
    await page.waitForSelector('#handelse-dialog[open]')
    await page.click('#handelse-ta-bort')
    await page.waitForSelector('#bekraftelsedialog[open]')
    await page.click('#bekraftelsedialog button[value="ok"]')
    await page.waitForFunction((datum) =>
      !document.querySelector(`.dag-cell[data-datum="${datum}"] .kalender-chip:not(.uppgift-chip)`), dag)
    e2e.kolla('händelsen kan tas bort', true)

    e2e.kolla(
      'inga sidfel i kalendern',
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
