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

    await page.setViewportSize({ width: 390, height: 844 })
    e2e.kolla('telefonens båda inloggningsval har egna förklaringar',
      await page.evaluate(() => ['lankKnapp', 'inloggningsknapp'].every(id => {
        const knapp = document.getElementById(id)
        const hjälp = document.getElementById(knapp.getAttribute('aria-describedby'))
        return hjälp?.innerText.includes(id === 'lankKnapp' ? 'länken' : 'lösenord') &&
          knapp.getBoundingClientRect().height >= 44
      })))
    await page.fill('#epost', 'åäö🙂')
    await page.press('#epost', 'Enter')
    e2e.kolla('adressfelet hör till e-postfältet och visar rätt format',
      await page.locator('#epost:focus[aria-invalid="true"][aria-describedby="inloggningsfel"]').count() &&
      (await page.textContent('#inloggningsfel')).includes('namn@exempel.se'))

    // Simulera begränsad leverans utan att skicka mejl.
    const begäran = '**/api/autentisering/lank/begar'
    await page.route(begäran, (rutt) => rutt.fulfill({ json: { utanforDoman: true, fangas: true } }))
    await page.fill('#epost', 'a'.repeat(60) + '@example.org')
    e2e.kolla('tidigare adressfel försvinner när adressen ändras',
      await page.isHidden('#inloggningsfel') && !(await page.getAttribute('#epost', 'aria-invalid')))
    await page.press('#epost', 'Enter')
    await page.waitForSelector('#lankSkickad')
    e2e.kolla('bekräftelsen får fokus och lovar inte leverans till en spärrad domän',
      await page.locator('#lankSkickad h2:focus').count() &&
      !(await page.innerText('main')).includes('Mejlet är på väg') &&
      (await page.innerText('#lankExtra')).includes('bara'))
    e2e.kolla('lång adress ryms på mobil', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.click('#lankByt')
    await page.unroute(begäran)
    await page.fill('#epost', 'test-hugo@example.org')
    await page.press('#losenord', 'Enter')
    e2e.kolla('saknat lösenord markeras vid fältet',
      await page.locator('#losenord:focus[aria-invalid="true"][aria-describedby="inloggningsfel"]').count())
    await page.setViewportSize({ width: 1280, height: 800 })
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
    await nySida.page.fill('#epost', 'test-anna@example.org')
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
