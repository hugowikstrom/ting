import { testaTitellista } from './e2e/titellista.mjs'
// E2E för skrivarens kärna: skriva, rubrik, lista, fet, justering,
// ångra/gör om, spara, ladda om, Drive-länk och versionskonflikt.
//
//   npm run e2e:dokument

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  ROT,
  skapaE2E,
  skapaDataKatalog,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'
import { testaClaude2 } from './e2e/dokument-claude2.mjs'
import { testaSidlayout } from './e2e/dokument-sidlayout.mjs'

const e2e = skapaE2E()

async function markeraAllt(page, väljare) {
  await page.evaluate((selektor) => {
    const el = document.querySelector(selektor)
    const intervall = document.createRange()
    intervall.selectNodeContents(el)
    const urval = window.getSelection()
    urval.removeAllRanges()
    urval.addRange(intervall)
  }, väljare)
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-dokument-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  const { page } = await e2e.nySida(browser)

  try {
    await testaTitellista(browser, server.bas, 'dokument')
    await page.goto(`${server.bas}/dokument`)
    await page.waitForSelector('#nytt-dokument')
    e2e.kolla('startvyn visas', (await page.textContent('#startvy h1')).trim() === 'Skrivaren')
    await testaSidlayout(page, e2e)

    await page.click('#nytt-dokument')
    await page.waitForURL(/\/dokument\?id=/)
    await page.waitForSelector('.dok-stycke')
    const id = new URL(page.url()).searchParams.get('id')
    e2e.kolla('nytt dokument öppnas', Boolean(id))

    await page.click('.dok-stycke')
    await page.keyboard.type('x')
    await page.keyboard.press('Backspace')
    e2e.kolla('sista raderade tecknet lämnar ingen falsk radbrytning', await page.locator('.dok-stycke:empty').count() === 1)
    await page.click('#ensam-rad')
    e2e.kolla('ensam rad kan tillåtas', await page.locator('.dok-stycke[data-ensam-rad]').count() === 1)
    await page.click('#ensam-rad')
    e2e.kolla('ensam rad kan skyddas igen', await page.locator('.dok-stycke[data-ensam-rad]').count() === 0)
    await page.click('#hall-ihop')
    e2e.kolla('håll ihop med nästa aktiverar sidvillkoret', await page.locator('.dok-stycke[data-hall-ihop]').count() === 1)
    await page.click('#hall-ihop')
    e2e.kolla('håll ihop kan stängas av', await page.locator('.dok-stycke[data-hall-ihop]').count() === 0)
    await page.fill('#titel', 'Mötesanteckningar')
    await page.click('.dok-stycke')
    await page.keyboard.type('Dagordning')
    await page.selectOption('#stilval', 'Rubrik1')
    await page.waitForSelector('.dok-rubrik')
    e2e.kolla('rubrik skapas', (await page.textContent('.dok-rubrik')) === 'Dagordning')

    await page.click('.dok-rubrik')
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Första punkten')
    await page.click('[data-lista="punkt"]')
    await page.waitForSelector('.dok-lista-block li')
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Andra punkten')
    e2e.kolla(
      'punktlistan får två punkter',
      (await page.locator('.dok-lista-block li').allInnerTexts()).join('|') === 'Första punkten|Andra punkten',
    )

    await markeraAllt(page, '.dok-lista-block li')
    await page.click('[data-format="fet"]')
    await page.waitForTimeout(100)
    e2e.kolla(
      'fet markering sparas som run',
      (await page.locator('.dok-lista-block li span[data-fet="1"]').count()) === 1,
    )

    await page.keyboard.press('Control+z')
    await page.waitForTimeout(100)
    e2e.kolla(
      'ångra tar bort fetstilen',
      (await page.locator('.dok-lista-block li span[data-fet="1"]').count()) === 0,
    )
    await page.keyboard.press('Control+y')
    await page.waitForTimeout(100)
    e2e.kolla(
      'gör om återställer fetstilen',
      (await page.locator('.dok-lista-block li span[data-fet="1"]').count()) === 1,
    )

    await page.click('.dok-rubrik')
    await page.click('[data-justering="center"]')
    await page.waitForTimeout(100)
    const justering = await page.locator('.dok-rubrik').evaluate((el) => el.style.textAlign)
    e2e.kolla('rubriken centreras', justering === 'center', justering)

    const ord = await page.textContent('#ord')
    e2e.kolla('ordräknaren räknar', /^[1-9]\d* ord$/.test(ord), ord)

    await e2e.taSkarmbild(page, 'e2e-dokument')

    await page.waitForFunction(() => /Sparat/.test(document.querySelector('#sparat').textContent), null, {
      timeout: 5000,
    })
    await page.reload()
    await page.waitForSelector('.dok-rubrik')
    e2e.kolla('titeln finns kvar', (await page.inputValue('#titel')) === 'Mötesanteckningar')
    e2e.kolla('rubriken finns kvar', (await page.textContent('.dok-rubrik')) === 'Dagordning')
    e2e.kolla(
      'listan finns kvar efter omladdning',
      (await page.locator('.dok-lista-block li').allInnerTexts()).join('|') === 'Första punkten|Andra punkten',
    )
    e2e.kolla(
      'fetstilen finns kvar efter omladdning',
      (await page.locator('.dok-lista-block li span[data-fet="1"]').count()) === 1,
    )
    e2e.kolla(
      'justeringen finns kvar efter omladdning',
      (await page.locator('.dok-rubrik').evaluate((el) => el.style.textAlign)) === 'center',
    )

    const påDisk = JSON.parse(await readFile(join(dataDir, 'dokument', `${id}.json`), 'utf8'))
    e2e.kolla('disken har blockmodellen', påDisk.block[0].typ === 'rubrik' && påDisk.block[1].typ === 'lista')
    e2e.kolla(
      'disken har fetstilen',
      påDisk.block[1].punkter[0].runs.some((run) => run.fet === true),
    )

    // Drive-länken följer titeln.
    await page.goto(`${server.bas}/drive`)
    await page.waitForSelector('.objekt-namn:has-text("Mötesanteckningar")', { timeout: 5000 })
    e2e.kolla('dokumentet syns i Drive med rätt namn', true)

    // Två flikar med samma version. Håll tillbaka nättrafiken så att båda
    // hunnit skriva innan A sparas. B måste få konflikten via händelseströmmen
    // innan dess egen sparning får nå servern.
    await page.goto(`${server.bas}/dokument?id=${id}`)
    await page.waitForSelector('.dok-rubrik')
    const { page: page2 } = await e2e.nySida(browser)
    await page2.goto(`${server.bas}/dokument?id=${id}`)
    await page2.waitForSelector('.dok-rubrik')

    const sparväg = `**/api/dokument/${id}?klient=*`
    const bådaSkrivit = Promise.withResolvers()
    const konfliktVisad = Promise.withResolvers()
    for (const [flik, spärr] of [[page, bådaSkrivit], [page2, konfliktVisad]]) {
      await flik.route(sparväg, async rutt => {
        if (rutt.request().method() === 'PUT') await spärr.promise
        await rutt.continue()
      })
    }
    await page.click('.dok-rubrik')
    await page.keyboard.press('End')
    await page.keyboard.type(' A')

    await page2.click('.dok-rubrik')
    await page2.keyboard.press('End')
    await page2.keyboard.type(' B')
    bådaSkrivit.resolve()
    try {
      await page2.waitForSelector('#konflikt', { timeout: 8000 })
    } finally {
      konfliktVisad.resolve()
    }

    e2e.kolla('den andra fliken får konflikt', await page2.locator('#konflikt').isVisible())
    e2e.kolla('den första fliken har ingen konflikt', !(await page.locator('#konflikt').isVisible()))

    const efter = JSON.parse(await readFile(join(dataDir, 'dokument', `${id}.json`), 'utf8'))
    e2e.kolla(
      'konflikten skrev inte över disken',
      efter.block.some((block) => (block.runs ?? []).some((run) => run.text.includes(' A'))) &&
        !efter.block.some((block) => (block.runs ?? []).some((run) => run.text.includes(' B'))),
    )

    // Två fräscha flikar på samma dokument: visarindikatorn ska visa den
    // andra personen, och en fliken utan osparade ändringar ska tyst ladda om
    // sig själv när den andra sparar — utan att man klickar något.
    const { page: live1 } = await e2e.nySida(browser)
    await live1.goto(`${server.bas}/dokument?id=${id}`)
    await live1.waitForSelector('.dok-rubrik')
    const { page: live2 } = await e2e.nySida(browser)
    await live2.goto(`${server.bas}/dokument?id=${id}`)
    await live2.waitForSelector('.dok-rubrik')
    await live1.waitForSelector('#dok-visare .dok-visare-person', { timeout: 5000 })
    e2e.kolla('visarindikatorn ser den andra fliken', true)

    await live1.click('.dok-rubrik')
    await live1.keyboard.press('End')
    await live1.keyboard.type(' C')
    await live1.waitForTimeout(900)
    await live2.waitForFunction(
      () => document.querySelector('.dok-rubrik')?.textContent?.includes(' C'),
      { timeout: 5000 },
    )
    e2e.kolla('andra fliken uppdateras automatiskt', true)
    e2e.kolla(
      'andra fliken fick ingen konflikt av auto-uppdateringen',
      !(await live2.locator('#konflikt').isVisible()),
    )

    // --- Del 3: tabell, bild, länk, marginaler, ersätt, export/import ---
    const bild = await readFile(join(ROT, 'tests/fixtures/bild.png'))
    const bildupp = await fetch(`${server.bas}/api/drive/filer?namn=bild.png`, {
      method: 'POST',
      body: bild,
    })
    e2e.kolla('testbilden laddas upp till Drive', bildupp.status === 201)

    const { page: page3 } = await e2e.nySida(browser)
    await page3.goto(`${server.bas}/dokument`)
    await page3.click('#nytt-dokument')
    await page3.waitForURL(/\/dokument\?id=/)
    await page3.waitForSelector('.dok-stycke')
    await page3.keyboard.type('Länktext att formatera')

    await markeraAllt(page3, '.dok-stycke')
    await page3.click('.meny summary:has-text("Infoga")')
    await page3.click('[data-kommando="lank"]')
    await page3.fill('#textdialog-falt', 'https://example.com')
    await page3.click('#textdialog-form button[value="ok"]')
    await page3.waitForSelector('.dok-stycke a')
    e2e.kolla(
      'länken får rätt adress',
      (await page3.locator('.dok-stycke a').getAttribute('href')) === 'https://example.com',
    )

    await page3.click('.meny summary:has-text("Infoga")')
    await page3.click('[data-kommando="tabell"]')
    await page3.fill('#tabell-rader', '2')
    await page3.fill('#tabell-kolumner', '2')
    await page3.click('#tabell-form button[value="ok"]')
    await page3.waitForSelector('.dok-tabell td')
    await page3.locator('.dok-tabell td').first().click()
    await page3.keyboard.type('Cell A')
    await page3.keyboard.press('Tab')
    await page3.keyboard.type('Cell B')
    e2e.kolla(
      'tabellceller kan redigeras',
      (await page3.locator('.dok-tabell td').first().innerText()) === 'Cell A' &&
        (await page3.locator('.dok-tabell td').nth(1).innerText()) === 'Cell B',
    )

    await page3.click('.meny summary:has-text("Infoga")')
    await page3.click('[data-kommando="bild"]')
    await page3.waitForSelector('#bildlista button')
    await page3.click('#bildlista button')
    await page3.waitForSelector('.dok-bild img')
    e2e.kolla('bilden infogas från Drive', true)

    await page3.click('.meny summary:has-text("Infoga")')
    await page3.click('[data-kommando="sidbrytning"]')
    await page3.waitForSelector('.dok-sidbrytning')
    e2e.kolla('sidbrytning infogas', true)

    await page3.click('.meny summary:has-text("Sida")')
    await page3.click('[data-kommando="marginaler"]')
    await page3.fill('#marginal-topp', '40')
    await page3.click('#marginal-form button[value="ok"]')
    await page3.waitForTimeout(120)
    const marginal = await page3.locator('#sida').evaluate((el) => el.style.paddingTop)
    e2e.kolla('marginalen ändras', marginal === '53.3333px', marginal)

    await page3.click('.meny summary:has-text("Redigera")')
    await page3.click('[data-kommando="ersatt"]')
    await page3.fill('#ersatt-sok', 'LÄNKTEXT')
    await page3.press('#ersatt-sok', 'Enter')
    e2e.kolla('sökningen skiljer först på skiftläge',
      await page3.textContent('#ersatt-resultat') === 'Inga träffar.')
    await page3.uncheck('#ersatt-skiftlage')
    await page3.click('#ersatt-nasta')
    e2e.kolla('förhandsvisningen visar träffen i sitt sammanhang',
      await page3.textContent('#ersatt-resultat mark') === 'Länktext' &&
      (await page3.textContent('#ersatt-resultat')).includes('att formatera'))
    await page3.fill('#ersatt-sok', 'Länktext')
    await page3.fill('#ersatt-med', 'Ersatt')
    await page3.click('#ersatt-alla')
    await page3.waitForTimeout(150)
    e2e.kolla(
      'ersätt alla ändrar texten men behåller länken',
      (await page3.textContent('.dok-stycke a')) === 'Ersatt att formatera' &&
        (await page3.locator('.dok-stycke a').getAttribute('href')) === 'https://example.com',
    )

    await page3.waitForFunction(() => /Sparat/.test(document.querySelector('#sparat').textContent), null, {
      timeout: 5000,
    })
    await page3.reload()
    await page3.waitForSelector('.dok-tabell td')
    e2e.kolla(
      'tabellen finns kvar efter omladdning',
      (await page3.locator('.dok-tabell td').first().innerText()) === 'Cell A',
    )
    e2e.kolla('bilden finns kvar efter omladdning', (await page3.locator('.dok-bild img').count()) === 1)
    e2e.kolla('länken finns kvar efter omladdning', (await page3.locator('.dok-stycke a').count()) === 1)
    e2e.kolla(
      'marginalen finns kvar efter omladdning',
      (await page3.locator('#sida').evaluate((el) => el.style.paddingTop)) === '53.3333px',
    )

    const [nedladdning] = await Promise.all([
      page3.waitForEvent('download'),
      (async () => {
        await page3.click('.meny summary:has-text("Arkiv")')
        await page3.click('[data-kommando="ladda-ner"]')
      })(),
    ])
    const docx = await readFile(await nedladdning.path())
    e2e.kolla('docx-exporten är ett zip-paket', docx.subarray(0, 2).toString() === 'PK' && docx.length > 1000)

    const återimport = await fetch(`${server.bas}/api/dokument/import?namn=Rundtur.docx`, {
      method: 'POST',
      body: docx,
    })
    e2e.kolla('den exporterade filen kan importeras igen', återimport.status === 201)
    const importerad = await återimport.json()
    e2e.kolla(
      'rundturen behåller tabell och bild',
      importerad.block.some((block) => block.typ === 'tabell') &&
        importerad.block.some((block) => block.typ === 'bild'),
    )

    await page3.goto(`${server.bas}/dokument`)
    await page3.waitForSelector('#nytt-dokument')
    await page3.click('.meny summary:has-text("Arkiv")')
    await page3.click('[data-kommando="importera"]')
    await page3.setInputFiles('#filvaljare', join(ROT, 'tests/fixtures/docx/lista_tabell_bild.docx'))
    await page3.waitForURL(/\/dokument\?id=/)
    await page3.waitForSelector('.dok-tabell')
    e2e.kolla('docx-import öppnar dokumentet', true)
    e2e.kolla('importerad tabell syns', (await page3.locator('.dok-tabell td').count()) === 6)
    e2e.kolla('importerad bild syns', (await page3.locator('.dok-bild img').count()) === 1)

    await page3.emulateMedia({ media: 'print' })
    e2e.kolla('verktygsraden döljs vid utskrift', !(await page3.locator('#verktygsrad').isVisible()))
    await page3.emulateMedia({ media: 'screen' })

    // En omladdning före autosparning ska gå att avbryta.
    await page3.click('#titel')
    await page3.fill('#titel', 'Osparad ändring')
    const varning = page3.waitForEvent('dialog', { timeout: 3000 })
    await page3.evaluate(() => { setTimeout(() => location.reload(), 0) })
    const dialog = await varning
    const varnad = dialog.type() === 'beforeunload'
    await dialog.dismiss()
    e2e.kolla('omladdning mitt i redigering kan avbrytas utan textförlust',
      varnad && await page3.inputValue('#titel') === 'Osparad ändring')

    await page3.waitForFunction(() => document.querySelector('#sparat').textContent.includes('Sparat'))
    // Fördröj svaren så att två manuella sparningar hamnar i samma kö.
    const stig = '**/api/dokument/*'
    const första = Promise.withResolvers()
    const andra = Promise.withResolvers()
    const kö = [första, andra]
    await page3.context().route(stig, async (rutt) => {
      if (rutt.request().method() === 'PUT') await kö.shift()?.promise
      await rutt.continue()
    })
    const ärSparning = (begäran) => begäran.method() === 'PUT'
    const start = page3.context().waitForEvent('request', ärSparning)
    await page3.fill('#titel', 'Första')
    await page3.keyboard.press('Control+s')
    await start
    const nästa = page3.context().waitForEvent('request', ärSparning)
    await page3.fill('#titel', 'Andra')
    await page3.keyboard.press('Control+s')
    första.resolve()
    await nästa
    e2e.kolla('varningen kvarstår tills hela kön sparats', await page3.evaluate(() =>
      !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))))
    const slut = page3.context().waitForEvent('response', svar => ärSparning(svar.request()))
    andra.resolve()
    e2e.kolla('nästa sparning använder senaste bekräftade version', (await slut).ok())
    await page3.context().unroute(stig)

    await testaClaude2({ e2e, browser, server })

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
