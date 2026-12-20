// E2E för den riktiga inloggningsgrinden: omdirigering, fel lösenord,
// inloggning, djup länk, skal och utloggning. Ingen testbypass används här.

import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-auth-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir, { inloggning: 'riktig' })
  const { page } = await e2e.nySida(browser)
  try {
    await page.goto(`${server.bas}/`, { waitUntil: 'networkidle' })
    await page.waitForURL(/\/inloggning/)
    e2e.kolla(
      'anonyma skickas till inloggningen',
      new URL(page.url()).pathname === '/inloggning' &&
        new URL(page.url()).searchParams.get('nasta') === '/',
    )
    e2e.kolla(
      'inloggningsformuläret syns',
      await page.locator('#inloggningsform').isVisible(),
    )

    await page.fill('#epost', 'test-hugo@ting.local')
    await page.click('#visaLosenord')
    await page.fill('#losenord', 'fel-lösenord')
    await page.click('#inloggningsknapp')
    await page.waitForSelector('#inloggningsfel:not([hidden])')
    e2e.kolla(
      'fel lösenord ger ett tydligt fel',
      (await page.textContent('#inloggningsfel')).includes('Fel e-post eller lösenord'),
    )

    await page.fill('#losenord', 'test1234')
    await page.click('#inloggningsknapp')
    await page.waitForURL((url) => url.pathname === '/')
    await page.waitForSelector('#ting-skal .skal-avatar')
    e2e.kolla(
      'rätt lösenord öppnar arbetsytan',
      (await page.textContent('#ting-skal .skal-avatar')).trim().length > 0,
    )

    await page.click('#ting-skal .skal-appar')
    await page.waitForSelector('#ting-skal .skal-panel:not([hidden])')
    e2e.kolla(
      'appväxlaren visar apparna',
      (await page.locator('#ting-skal .skal-app').count()) >= 4,
    )

    const nySida = await e2e.nySida(browser)
    await nySida.page.goto(`${server.bas}/drive`, { waitUntil: 'networkidle' })
    await nySida.page.waitForURL(/\/inloggning/)
    e2e.kolla(
      'djup länk sparas som nasta',
      new URL(nySida.page.url()).searchParams.get('nasta') === '/drive',
    )
    await nySida.page.fill('#epost', 'test-anna@ting.local')
    await nySida.page.click('#visaLosenord')
    await nySida.page.fill('#losenord', 'test1234')
    await nySida.page.click('#inloggningsknapp')
    await nySida.page.waitForURL((url) => url.pathname === '/drive')
    e2e.kolla('djup länk öppnas efter inloggning', true)

    await page.click('#ting-skal .skal-avatar')
    await page.waitForSelector('#ting-skal .skal-konto:not([hidden])')
    await page.click('#ting-skal .skal-ut')
    await page.waitForURL(/\/inloggning/)
    const status = await page.evaluate(async () => {
      const svar = await fetch('/api/autentisering/jag')
      return svar.status
    })
    e2e.kolla('utloggning avslutar sessionen', status === 401, `status ${status}`)

    const oväntade = e2e.sidfel.filter((text) => !/status of 401/.test(text))
    e2e.kolla(
      'inga oväntade sidfel i inloggningsflödet',
      oväntade.length === 0,
      oväntade.join(' | '),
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
