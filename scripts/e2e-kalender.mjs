import { readFile } from 'node:fs/promises'
import { provaInbjudan, provaNyPåminnelse } from './e2e/kalender-inbjudan.mjs'
// E2E för kalendern: månads-, vecko- och agendavy, skapa/redigera/ta bort,
// deltagare, Meet-länk och uppgiftsöverlägg.

import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

import { provaKalenderfil } from './e2e/kalender-ics.mjs'
import { planera } from './e2e-kalender-planera.mjs'
import { provaFel, provaImport, provaKalendrar, provaMobil, provaSerier, provaSökOchVyer, provaTeman } from './e2e/kalender-claude3.mjs'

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

    for (const [bredd, tema, colorScheme] of [[390, 'svartvit', 'dark'], [1280, 'candy', 'light']]) {
      await page.setViewportSize({ width: bredd, height: 844 })
      await page.emulateMedia({ colorScheme })
      await page.evaluate(id => window.valjTema(id), tema)
      for (const term of ['ANNA', 'Projektmöte'.normalize('NFD')]) {
        await page.fill('#sok', term)
        await page.waitForSelector('.sokresultat')
        e2e.kolla(`Kalendersökning ${term} i ${tema} vid ${bredd} px`,
          (await page.textContent('.sokresultat')).includes('Projektmöte'))
        await page.press('#sok', 'Escape')
        await page.waitForSelector('.dag-cell')
      }
    }
    await page.evaluate(() => window.valjTema('ting'))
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
    const hämtning = page.waitForEvent("download")
    await page.click("#motesfil")
    const fil = await (await hämtning).path()
    e2e.kolla("arrangören kan hämta en mötesinbjudan", (await readFile(fil, "utf8")).includes("METHOD:REQUEST"))
    const möte = await page.getAttribute('#handelse-meetlank a', 'href')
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
    e2e.kolla('redigering behåller Meet-rummet', await page.getAttribute('#handelse-meetlank a', 'href') === möte)
    await page.evaluate(() => {
      const hämta = window.fetch
      window.fetch = (url, val) => {
        if (val?.method !== 'DELETE') return hämta(url, val)
        window.fetch = hämta
        return Promise.reject(new TypeError('Nätet nere'))
      }
    })
    await page.click('#handelse-ta-bort')
    await page.click('#bekraftelsedialog button[value="ok"]')
    await page.waitForSelector('#bekraftelsedialog', { state: 'hidden' })
    await page.waitForSelector('#handelse-fel')
    e2e.kolla('nätfel vid borttagning lämnar dialogen öppen med feltext',
      await page.isVisible('#handelse-fel') && await page.isVisible('#handelse-dialog'))
    await page.click('#handelse-ta-bort')
    await page.waitForSelector('#bekraftelsedialog[open]')
    await page.click('#bekraftelsedialog button[value="ok"]')
    await page.waitForFunction((datum) =>
      !document.querySelector(`.dag-cell[data-datum="${datum}"] .kalender-chip:not(.uppgift-chip)`), dag)
    e2e.kolla('händelsen kan tas bort', true)

    await page.goto(`${server.bas}/kalender?datum=2026-03-29&vy=vecka`)
    const söndag = page.locator('.vecka-kolumn[data-datum="2026-03-29"]')
    await söndag.click({ position: { x: 8, y: 1128 } })
    e2e.kolla('23.30 ger slut nästa dag', await page.inputValue('#handelse-slutdatum') === '2026-03-30')
    await page.keyboard.press('Escape')

    await page.evaluate(async () => {
      const jag = await (await fetch('/api/autentisering/jag')).json()
      await fetch('/api/kalender', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          titel: 'Vårmöte', startDatum: '2026-03-15', startTid: '09:00', slutTid: '10:00',
          deltagare: [jag.anvandare.id], upprepning: { typ: 'vecka', intervall: 2 },
        }),
      })
    })
    await page.reload()
    await söndag.locator('.vecka-handelse').click()
    e2e.kolla('redigering av senare tillfälle visar seriens start', await page.inputValue('#handelse-startdatum') === '2026-03-15')
    await page.click('[data-svar="ja"]')
    await page.waitForSelector('[data-svar="ja"][aria-pressed="true"]')
    e2e.kolla('svar behåller aktuell förekomst och uppdaterar versionen',
      await söndag.locator('.vecka-handelse').count() === 1 && await page.inputValue('#handelse-version') === '2')

    e2e.kolla('seriens intervall visas', await page.inputValue('#handelse-intervall') === '2')
    await page.fill('#handelse-intervall', '1')
    let släpp
    const vänta = new Promise(klar => { släpp = klar })
    await page.route('**/api/kalender/*', async route => {
      await vänta
      await route.continue()
    }, { times: 1 })
    await page.click('#handelse-spara')
    e2e.kolla('en pågående sparning skyddar mot att påbörja en kopia',
      await page.isDisabled('#handelse-kopiera'))
    släpp()
    await page.waitForSelector('#handelse-dialog', { state: 'hidden' })
    await söndag.locator('.vecka-handelse').waitFor()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.selectOption('#vyval', 'agenda')
    const tillfällen = page.locator('.agenda-rad').filter({ hasText: 'Vårmöte' })
    await tillfällen.nth(2).waitFor()
    e2e.kolla('byte till varje vecka behåller starten och visar tre söndagar i mars',
      await tillfällen.count() === 3)
    await tillfällen.last().click()
    await page.click('#handelse-kopiera')
    e2e.kolla('kopian utgår från det valda tillfället utan upprepning eller svar',
      await page.inputValue('#handelse-startdatum') === '2026-03-29' &&
      await page.inputValue('#handelse-upprepning') === '' &&
      await page.isHidden('#handelse-svar-rad') &&
      await page.locator('#handelse-deltagare .personchip').count() === 1)
    await page.fill('#handelse-titel', 'Kopia åäö 🦉')
    await page.click('#handelse-spara')
    await page.locator('.agenda-rad').filter({ hasText: 'Kopia åäö 🦉' }).waitFor()
    e2e.kolla('kopian sparas separat och originalserien finns kvar', await tillfällen.count() === 3)

    await page.goto(server.bas + '/kalender?datum=2026-03-29&vy=manad')
    const kopia = page.locator('.kalender-chip').filter({ hasText: 'Kopia åäö 🦉' })
    await kopia.press('Enter')
    e2e.kolla('Enter på händelsen öppnar den för redigering', await page.inputValue('#handelse-titel') === 'Kopia åäö 🦉')
    await page.locator('#handelse-kopiera').press('c')
    e2e.kolla('kortkommandon bakom dialogen får inte kasta redigeringen', await page.inputValue('#handelse-titel') === 'Kopia åäö 🦉')
    await page.keyboard.press('Escape')
    await page.goto(server.bas + '/kalender?datum=2026-06-20&vy=manad')
    await page.waitForSelector('.dag-cell')
    e2e.kolla('midsommardagen är röd, midsommarafton är en afton',
      await page.isVisible('[data-datum="2026-06-20"].helgdag') && !await page.isVisible('[data-datum="2026-06-19"].helgdag'))
    await page.goto(server.bas + '/kalender?datum=2026-12-24&vy=manad')
    await page.waitForSelector('.dag-cell')
    e2e.kolla('juldagen är röd och julafton är en afton',
      await page.isVisible('[data-datum="2026-12-25"].helgdag') && !await page.isVisible('[data-datum="2026-12-24"].helgdag'))
    await page.goto(server.bas + '/kalender?datum=2027-01-01&vy=manad')
    await page.waitForSelector('.dag-cell')
    e2e.kolla('vecka 53 följs av vecka 1 vid nyår 2027, nyårsafton är inte röd',
      await page.isVisible('[data-datum="2026-12-28"] .veckonummer:text("53")') &&
      await page.isVisible('[data-datum="2027-01-04"] .veckonummer:text("1")') &&
      !await page.isVisible('[data-datum="2026-12-31"].helgdag') &&
      await page.isVisible('[data-datum="2027-01-01"].helgdag'))
    await page.setViewportSize({ width: 1280, height: 844 })
    await planera(page, server.bas, e2e.kolla)
    await page.goto(server.bas + '/kalender?datum=2026-03-16&vy=vecka')
    await page.click('#ny-handelse')
    await page.fill('#handelse-titel', 'Midnatt')
    await page.fill('#handelse-starttid', '23:00')
    await page.fill('#handelse-sluttid', '00:00')
    await page.fill('#handelse-slutdatum', '2026-03-15')
    await page.click('#handelse-spara')
    e2e.kolla('felaktigt slutdatum får fokus och kopplat besked',
      await page.isVisible('#handelse-slutdatum:focus[aria-invalid="true"][aria-describedby="handelse-fel"]'))
    await page.fill('#handelse-slutdatum', '2026-03-17')
    await page.click('#handelse-spara')
    const natt = page.locator('.vecka-handelse').filter({ hasText: 'Midnatt' })
    await natt.first().waitFor()
    e2e.kolla('möte till midnatt upptar ingen tid nästa dag', await natt.count() === 1)
    await provaKalenderfil(page, server.bas, e2e.kolla)
    // Varv claude-3: rättade fel och nya funktioner.
    await provaFel(page, server.bas, e2e.kolla)
    await provaSerier(page, server.bas, e2e.kolla)
    await provaKalendrar(page, server.bas, e2e.kolla)
    await provaImport(page, server.bas, e2e.kolla)
    await provaSökOchVyer(page, server.bas, e2e.kolla)
    await provaMobil(page, server.bas, e2e.kolla, { browser, e2e })
    await provaTeman(page, server.bas, e2e.kolla)
    await page.addInitScript(() => {
      Object.defineProperty(window, 'Notification', { configurable: true, value: {
        permission: 'default',
        async requestPermission() { window.frågade = true; return 'granted' },
      } })
    })
    await provaInbjudan(page, server.bas, e2e.kolla)
    await page.click('#ny-handelse')
    await page.click('#systemnotis')
    e2e.kolla('systemnotiser kan aktiveras med ett uttryckligt val',
      await page.evaluate(() => window.frågade) && await page.isHidden('#systemnotis'))
    await page.keyboard.press('Escape')
    await provaNyPåminnelse(page, server.bas, e2e.kolla)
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
