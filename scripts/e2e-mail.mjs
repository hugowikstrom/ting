// E2E för mailen: läsa, stjärna, svara, skriva utkast till extern adress,
// söka, skräp och återställa.

import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-mail-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  const { page } = await e2e.nySida(browser)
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
    await page.click('.lasare-atgarder button:has-text("Återställ")')
    await page.waitForTimeout(500)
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

    await page.route('**/api/mail/meddelanden', async route => {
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

    e2e.kolla(
      'inga sidfel i mailen',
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
