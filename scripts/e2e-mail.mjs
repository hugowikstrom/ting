// E2E för mailen: läsa, stjärna, svara, skriva utkast till extern adress,
// söka, skräp och återställa.

import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'
import { provaMailutbyte } from './e2e/mail-utbyte.mjs'
import { körClaude3, stubbaAI } from './e2e/mail-claude3.mjs'

import { readFile, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import { skapaMeddelande, mailMapp } from '../server/mail.mjs'

const e2e = skapaE2E()

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-mail-')
  const browser = await skapaWebbläsare()
  let server = await startaServer(dataDir)
  const { page, kontext } = await e2e.nySida(browser)
  await stubbaAI(kontext)
  try {
    await page.goto(`${server.bas}/mail`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.mail-lista')

    // Skapa ett inkommande mail i den lokala postlådan.
    await page.evaluate(async () => {
      const användare = await (await fetch('/api/anvandare')).json()
      const hugo = användare.anvandare.find((post) => post.epost === 'test-hugo@example.org')
      await fetch('/api/mail/meddelanden', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          amne: 'Veckans status',
          text: 'Hej! Här är veckans status.',
          till: [hugo.id],
          mapp: 'inkorg',
          las: false,
        }),
      })
    })
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('.mail-rad')
    e2e.kolla(
      'inkorgen visar meddelandet',
      (await page.textContent('.mail-amne')).includes('Veckans status'),
    )
    await e2e.taSkarmbild(page, 'e2e-mail')

    await page.click('.mail-rad')
    await page.waitForSelector('.lasare-amne')
    e2e.kolla(
      'tråden kan läsas',
      (await page.textContent('.meddelande-text')).includes('veckans status'),
    )

    await page.click('.lasare-atgarder button:has-text("☆")')
    await page.waitForFunction(() =>
      document.querySelector('.lasare-atgarder button')?.textContent?.includes('★'))
    e2e.kolla('mailet kan stjärnmärkas', true)

    await page.click('.lasare-atgarder button:has-text("Svara")')
    await page.waitForSelector('#skriv-panel:not([hidden])')
    e2e.kolla(
      'svaret adresseras till avsändaren',
      (await page.locator('#skriv-till .personchip').count()) === 1,
    )
    e2e.kolla(
      'svaret får Re:-ämne',
      (await page.inputValue('#skriv-amne')).startsWith('Re:'),
    )
    await page.fill('#skriv-text', 'Tack för statusen!')
    await page.waitForTimeout(900)
    await page.click('#skriv-skicka')
    await page.waitForSelector('#skriv-panel', { state: 'hidden' })
    await page.click('.mapp-rad[data-mapp="skickat"]')
    await page.waitForSelector('.mail-rad')
    e2e.kolla(
      'svaret hamnar i Skickat',
      (await page.textContent('.mail-amne')).includes('Re: Veckans status'),
    )

    await page.click('#skriv-knapp')
    await page.waitForSelector('#skriv-panel:not([hidden])')
    await page.fill('#skriv-till input', 'extern@example.com')
    await page.press('#skriv-till input', 'Enter')
    await page.fill('#skriv-amne', 'Offert')
    await page.fill('#skriv-text', 'Hej! Här är offerten.')
    await page.fill('#skriv-etiketter', 'Jobb')
    await page.click('#skriv-utkast')
    await page.waitForFunction(() =>
      document.querySelector('#skriv-status')?.textContent?.includes('Utkast sparat'))
    await page.click('#skriv-stang')
    await page.click('.mapp-rad[data-mapp="utkast"]')
    await page.waitForSelector('.mail-rad')
    e2e.kolla(
      'utkastet finns i Utkast',
      (await page.textContent('.mail-amne')).includes('Offert'),
    )
    e2e.kolla(
      'utkastet har etiketten Jobb',
      (await page.textContent('.mail-etiketter')).includes('Jobb'),
    )

    await page.click('.mail-rad')
    await page.click('button:has-text("Fortsätt utkast")')
    await page.fill('#skriv-text', 'Ångström 😃')
    await page.click('#skriv-utkast')
    await page.waitForFunction(() => /Utkast sparat|Konflikt/.test(document.querySelector('#skriv-status').textContent))
    e2e.kolla('öppning av utkast ger rätt version', (await page.textContent('#skriv-status')) === 'Utkast sparat')
    await page.click('#skriv-stang')

    await page.fill('#mail-sok', 'Offert')
    await page.waitForFunction(() =>
      document.querySelectorAll('.mail-rad').length === 1)
    e2e.kolla('sökningen filtrerar trådarna', true)
    await page.fill('#mail-sok', '')
    await page.waitForTimeout(300)

    await page.click('.mapp-rad[data-mapp="skickat"]')
    await page.waitForSelector('.mail-rad')
    await page.click('.mail-rad')
    await page.waitForSelector('.lasare-amne')
    await page.click('.lasare-atgarder button:has-text("Ta bort")')
    await page.waitForSelector('.tillstand-tomt')
    await page.click('.mapp-rad[data-mapp="skrap"]')
    await page.waitForSelector('.mail-rad')
    e2e.kolla('tråden ligger i papperskorgen', true)
    await page.click('.mail-rad')
    await page.waitForSelector('.lasare-atgarder button:has-text("Återställ")')
    const storlek = page.viewportSize()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.click('.lasare-atgarder button:has-text("Återställ")')
    await page.waitForSelector('.mail-rad', { state: 'hidden' })
    e2e.kolla('återställt brev lämnar papperskorgens läsare på mobil', !await page.isVisible('#mail-lasare.öppen'))
    await page.setViewportSize(storlek)
    await page.click('.mapp-rad[data-mapp="skickat"]')
    await page.waitForSelector('.mail-rad')
    e2e.kolla('tråden kan återställas', true)

    await page.click('#skriv-knapp')
    await page.fill('#skriv-amne', 'Stäng direkt')
    e2e.kolla('osparat brev skyddas vid omladdning', await page.evaluate(() =>
      !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))))
    await page.click('#skriv-stang')
    await page.waitForSelector('#skriv-panel', { state: 'hidden' })
    const utkast = async () => page.evaluate(async () =>
      (await (await fetch('/api/mail/tradar?mapp=utkast')).json()).tradar)
    e2e.kolla('stäng före autosparning sparar ändringen', (await utkast()).some(rad => rad.amne === 'Stäng direkt'))

    await page.context().route('**/api/mail/meddelanden', async route => {
      const response = await route.fetch()
      await page.waitForTimeout(1100)
      await route.fulfill({ response })
    }, { times: 1 })
    await page.click('#skriv-knapp')
    await page.fill('#skriv-amne', 'Första')
    await page.click('#skriv-utkast')
    await page.fill('#skriv-amne', 'Andra')
    await page.waitForFunction(() => document.querySelector('#skriv-status').textContent === 'Utkast sparat')
    const rader = await utkast()
    e2e.kolla('ändring under pågående sparning köas', rader.some(rad => rad.amne === 'Andra') && !rader.some(rad => rad.amne === 'Första'))
    await page.click('#skriv-knapp')
    e2e.kolla('nytt klick på Skriv behåller pågående brev', await page.inputValue('#skriv-amne') === 'Andra')
    await page.click('#skriv-stang')

    await page.setViewportSize({ width: 390, height: 844 })
    await page.evaluate(() => window.valjTema('8-bit'))
    await page.click('#skriv-knapp')
    e2e.kolla('skicka ryms på mobil', await page.evaluate(() =>
      document.querySelector('#skriv-skicka').getBoundingClientRect().right <= document.querySelector('#skriv-panel').getBoundingClientRect().right))
    await page.click('#skriv-stang')

    await page.route('**/api/drive', route => route.fulfill({ json: {
      objekt: [{ id: 'provbilaga', slag: 'binar', namn: 'ÅÄÖ 😃.txt', storlek: 100 }],
    } }))
    await page.click('#skriv-knapp')
    await page.click('#skriv-bifoga')
    let släpp
    const väntar = new Promise(resolve => { släpp = resolve })
    await page.route('**/api/drive/sok?*', async route => {
      if (route.request().url().endsWith('=gammal')) {
        await väntar
        await route.fulfill({ json: { objekt: [] } })
      } else await route.fulfill({ json: { objekt: [{ id: 'provbilaga', slag: 'binar', namn: 'ÅÄÖ 😃.txt', storlek: 100 }] } })
    })
    await Promise.all([page.waitForRequest('**/sok?q=gammal'), page.fill('#bilagasok', 'gammal')])
    await Promise.all([page.waitForResponse('**/sok?q=ny'), page.fill('#bilagasok', 'ny')])
    await page.waitForSelector('.bilaga-val')
    const sent = page.waitForResponse('**/sok?q=gammal')
    släpp()
    await (await sent).finished()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    e2e.kolla('sent bilagesvar ersätter inte senaste träffen', await page.isVisible('.bilaga-val'))
    await page.fill('#bilagasok', '')
    await page.click('.bilaga-val')
    await page.click('#skriv-stang')
    await page.waitForSelector('#skriv-panel', { state: 'hidden' })
    e2e.kolla('utkast med enbart bilaga sparas', (await utkast()).some(rad => rad.amne === '(Inget ämne)'))

    await page.reload({ waitUntil: 'networkidle' })
    await page.click('[data-mapp="utkast"]')
    await page.waitForSelector('.mail-rad')
    await page.check('#mail-bilaga')
    await page.waitForFunction(() => document.querySelectorAll('.mail-rad').length === 1)
    await page.click('.mail-rad')
    e2e.kolla('Med bilaga hittar sparad bilaga efter omladdning på mobil',
      (await page.locator('.bilaga-lank').innerText()).includes('ÅÄÖ 😃.txt'))
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.check('#mail-olasta')
    await page.waitForSelector('#mail-lista .tillstand-tomt')
    e2e.kolla('Olästa utesluter läst tråd med bilaga', await page.locator('.mail-rad').count() === 0)
    await page.uncheck('#mail-bilaga')
    await page.waitForSelector('.mail-rad')
    e2e.kolla('Olästa hittar kvarvarande oläst utkast',
      (await page.locator('.mail-amne').allTextContents()).includes('Andra'))

    // Ett försenat nätfel från förra filtret får inte ersätta den nya listan.
    await page.evaluate(() => {
      const hämta = window.fetch
      window.fetch = (url, val) => {
        if (!String(url).startsWith('/api/mail/tradar?')) return hämta(url, val)
        window.fetch = hämta
        return new Promise((_, avvisa) => {
          window.avbrytHämtning = () => avvisa(new TypeError('Nätfel'))
        })
      }
    })
    await page.check('#mail-bilaga')
    await page.uncheck('#mail-bilaga')
    await page.waitForSelector('.mail-rad')
    await page.evaluate(() => window.avbrytHämtning())
    e2e.kolla('sent nätfel lämnar senaste träffarna kvar',
      (await page.locator('.mail-amne').allTextContents()).includes('Andra'))

    await page.uncheck('#mail-olasta')
    await page.click('.mail-detaljer summary')
    await page.fill('#mail-fil', 'åäö 😃.TXT')
    await page.waitForFunction(() => document.querySelectorAll('.mail-rad').length === 1 &&
      document.querySelector('.mail-amne')?.textContent === '(Inget ämne)')
    e2e.kolla('bilagans namn med mellanslag oberoende av skiftläge', true)
    await page.fill('#mail-till', '2000-01-01')
    await page.waitForSelector('#mail-lista .tillstand-tomt')
    await page.fill('#mail-till', '2100-01-01')
    await page.waitForSelector('.mail-rad')
    await page.fill('#mail-fran', '2099-01-01')
    await page.waitForSelector('#mail-lista .tillstand-tomt')
    e2e.kolla('båda datumgränserna kan kombineras med filnamn', true)
    await page.click('#mail-spara-filter')
    await page.click('#mail-rensa')
    await page.selectOption('#mail-filterval', { index: 1 })
    e2e.kolla('sparad sökning återställer filnamn och båda datum',
      await page.inputValue('#mail-fil') === 'åäö 😃.TXT' && await page.inputValue('#mail-fran') === '2099-01-01' &&
      await page.inputValue('#mail-till') === '2100-01-01')
    await page.click('#mail-ta-bort-filter')
    e2e.kolla('sparad sökning kan tas bort', await page.locator('#mail-filterval option').count() === 1)
    await page.click('#mail-rensa')

    const flik = await page.context().newPage()
    flik.on('pageerror', fel => e2e.sidfel.push(fel.message))
    await flik.setViewportSize({ width: 390, height: 844 })
    await flik.goto(server.bas + '/mail')
    await flik.click('[data-mapp="utkast"]')
    for (const sida of [page, flik]) {
      await sida.click('.mail-rad:has-text("Stäng direkt")')
      await sida.click('button:has-text("Fortsätt utkast")')
    }
    await page.fill('#skriv-amne', 'Version A')
    await page.click('#skriv-stang')
    await page.waitForSelector('#skriv-panel', { state: 'hidden' })
    await flik.fill('#skriv-amne', 'Version B')
    await flik.click('#skriv-utkast')
    await flik.waitForSelector('#skriv-nytt-utkast')
    e2e.kolla('andra flikens text finns kvar vid konflikt', await flik.inputValue('#skriv-amne') === 'Version B')
    const radering = flik.waitForResponse(svar => svar.request().method() === 'DELETE')
    await flik.click('#skriv-släng')
    e2e.kolla('Släng i äldre flik nekas', (await radering).status() === 409)
    await flik.click('#skriv-nytt-utkast')
    await flik.waitForFunction(() => document.querySelector('#skriv-status').textContent === 'Utkast sparat')
    await flik.click('#skriv-stang')
    const versioner = (await utkast()).map(rad => rad.amne)
    e2e.kolla('Spara som nytt utkast på mobil bevarar båda versionerna',
      versioner.includes('Version A') && versioner.includes('Version B'))
    await flik.close()

    const kryss = page.locator('.mail-rad:has-text("Offert") .mail-kryss')
    await kryss.uncheck()
    await kryss.check()
    await page.click('#mail-bulk-rensa')
    e2e.kolla('Avmarkera tömmer även kryssrutorna', !await kryss.isChecked())
    await kryss.uncheck()
    await kryss.check()
    await page.evaluate(() => {
      const hämta = window.fetch
      window.fetch = (url, val) => {
        if (!String(url).endsWith('/arkivera')) return hämta(url, val)
        window.fetch = hämta
        return Promise.resolve(Response.json({ fel: 'Simulerat fel' }, { status: 500 }))
      }
    })
    await page.click('#mail-bulk-arkivera')
    await page.waitForFunction(() => /arkiverades|misslyckades/.test(document.querySelector('#besked').textContent))
    e2e.kolla('misslyckad massåtgärd ger fel och behåller markeringen',
      (await page.textContent('#besked')).includes('misslyckades') && await kryss.isChecked())

    await page.press('.mail-detaljer summary', 'Enter')
    e2e.kolla('Enter på filterrubriken fäller ihop datumvalet', !await page.isVisible('#mail-fran'))
    await page.click('#filterregler-knapp')
    await page.waitForSelector('#filterreglerdialog[open]')
    await page.keyboard.press('Escape')
    e2e.kolla('Escape stänger filterdialogen', !await page.isVisible('#filterreglerdialog'))

    await körClaude3({ e2e, browser, page, bas: server.bas })
    await provaMailutbyte(page, server.bas, (...args) => e2e.kolla(...args))

    e2e.kolla(
      'inga sidfel i mailen',
      e2e.sidfel.length === 0,
      e2e.sidfel.join(' | '),
    )

    // Isolera väntade nätfel från de ordinarie sidfelskontrollerna.
    const prov = await browser.newContext({ serviceWorkers: 'block' })
    await stubbaAI(prov)
    const sida = await prov.newPage()
    const fel = []
    sida.on('pageerror', e => fel.push(e.message))
    for (let i = 0; i < 245; i++) {
      await skapaMeddelande(dataDir, { mapp: 'inkorg', amne: i === 0 ? 'Uniktbrev' : 'Skalbrev ' + i, text: 'Åäö 📨' })
    }
    await sida.goto(server.bas + '/mail', { waitUntil: 'networkidle' })
    e2e.kolla('bara 50 trådar på första sidan', await sida.locator('.mail-rad').count() === 50)
    await sida.locator('.mail-kryss').first().check()
    await sida.evaluate(() => document.activeElement.blur())
    for (let i = 0; i < 51; i++) await sida.keyboard.press('j')
    await sida.waitForSelector('.mail-rad:nth-of-type(52).fokus')
    await sida.keyboard.press('k')
    await sida.keyboard.press('j')
    await sida.keyboard.press('Enter')
    await sida.waitForSelector('.mail-rad.fokus.vald:not(.olast)')
    await sida.click('.mail-rad.fokus .mail-stjarna')
    await sida.waitForSelector('.mail-rad.fokus .mail-stjarna.aktiv')
    e2e.kolla('J/K, Enter, läst, stjärna och markering över sidgränsen',
      await sida.locator('.mail-kryss').first().isChecked())
    for (const antal of [150, 200, 245]) {
      await sida.click('.mail-fler')
      await sida.waitForFunction(n => document.querySelectorAll('.mail-rad').length >= n, antal)
    }
    let insatt = false
    await sida.route('**/tradar?*offset=200*', async route => {
      await skapaMeddelande(dataDir, { mapp: 'inkorg', amne: 'Inkommet under uppdatering', text: 'Nytt' })
      insatt = true
      await route.continue()
    }, { times: 1 })
    const stjärnId = await sida.locator('.mail-rad').nth(210).getAttribute('data-trad')
    await sida.locator('.mail-stjarna').nth(210).click()
    await sida.waitForSelector(`.mail-rad[data-trad="${stjärnId}"] .mail-stjarna.aktiv`)
    const idn = await sida.locator('.mail-rad').evaluateAll(rader => rader.map(rad => rad.dataset.trad))
    e2e.kolla('inga dubbla rader vid inkommande brev under uppdatering', insatt && new Set(idn).size === idn.length)
    await sida.fill('#mail-sok', 'Uniktbrev')
    await sida.waitForFunction(() => document.querySelectorAll('.mail-rad').length === 1)
    await sida.waitForSelector('.mail-rad:has-text("Uniktbrev")')
    await sida.locator('.mail-rad-knapp').first().click()
    await sida.locator('#mail-lasare').getByRole('button', { name: 'Arkivera', exact: true }).click()
    await sida.waitForSelector('.mail-rad', { state: 'detached' })
    await sida.click('[data-mapp=arkiv]')
    await sida.click('.mail-rad-knapp')
    await sida.locator('#mail-lasare').getByRole('button', { name: 'Ta ur arkivet' }).click()
    await sida.waitForSelector('.mail-rad', { state: 'detached' })
    await sida.click('[data-mapp=inkorg]')
    await sida.waitForSelector('.mail-rad')
    e2e.kolla('sök i hela mappen, arkivera och ta ur arkivet', await sida.locator('.mail-rad').count() === 1)

    await sida.click('#skriv-knapp')
    await sida.fill('#skriv-amne', 'Räddat utkast')
    const sparat = sida.waitForResponse(r => r.url().endsWith('/meddelanden') && r.request().method() === 'POST')
    await sida.click('#skriv-utkast')
    const id = (await (await sparat).json()).meddelande.id
    const fil = mailMapp(dataDir) + '/' + id + '.json'
    const original = await readFile(fil)
    await writeFile(fil, '{')
    await sida.fill('#skriv-text', 'Återställ 📨')
    await sida.click('#skriv-stang')
    await sida.waitForSelector('#skriv-fel:not([hidden])')
    e2e.kolla('skadad fil ger råd och lämnar brevet öppet', /skadad/.test(await sida.textContent('#skriv-fel')) &&
      await sida.textContent('#skriv-text') === 'Återställ 📨' && await readFile(fil, 'utf8') === '{')
    await writeFile(fil, original)
    await sida.route('**/meddelanden/' + id, async route => {
      const stopp = once(server.barn, 'exit')
      server.barn.kill('SIGTERM')
      await stopp
      await route.continue()
    }, { times: 1 })
    await sida.click('#skriv-utkast')
    await sida.waitForFunction(() => /Försök igen/.test(document.querySelector('#skriv-fel').textContent))
    server = await startaServer(dataDir, { miljö: { TING_PORT: String(server.port) } })
    await sida.click('#skriv-utkast')
    await sida.waitForFunction(() => document.querySelector('#skriv-status').textContent === 'Utkast sparat')
    e2e.kolla('omstart vid sparning, försök igen i samma flik', JSON.parse(await readFile(fil)).text.includes('Återställ 📨') && !fel.length, fel.join(' | '))
    await prov.close()
  } finally {
    await e2e.stäng(browser, server, dataDir)
  }
  e2e.sammanfatta()
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
