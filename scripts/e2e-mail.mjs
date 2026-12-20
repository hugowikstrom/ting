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
