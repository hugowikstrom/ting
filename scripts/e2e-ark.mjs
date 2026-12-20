// E2E mot en riktig ting-server. Skapar ett tillfälligt datakatalog, startar
// servern på en ledig port och kör webbläsaren genom det viktigaste flödet:
// skriv, formel, klistra in, ångra, ladda om, två sessioner, spara på disk.
//
//   node scripts/e2e-ark.mjs
//
// Kräver Chrome och playwright-core (sätt PLAYWRIGHT_CORE om den ligger
// någon annanstans än i fishy).

import { spawn } from 'node:child_process'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const rot = fileURLToPath(new URL('..', import.meta.url))
const playwrightCore =
  process.env.PLAYWRIGHT_CORE ?? '/home/hugo/fishy/node_modules/playwright-core/index.mjs'
const chrome = process.env.CHROME ?? '/usr/bin/google-chrome'

const kontroll = []
function kolla(namn, villkor, detalj = '') {
  kontroll.push({ namn, ok: Boolean(villkor), detalj })
  console.log(`${villkor ? '✔' : '✖'} ${namn}${villkor ? '' : ` — ${detalj}`}`)
}

function vanta(ms) {
  return new Promise((klar) => setTimeout(klar, ms))
}

async function startaServer(dataDir) {
  const barn = spawn(process.execPath, ['server/index.mjs'], {
    cwd: rot,
    env: {
      ...process.env,
      TING_PORT: '0',
      TING_DATA: dataDir,
      TING_SEEDA: 'test',
      TING_TEST_LAGE: '1',
      TING_TEST_ANVANDARE: 'test-hugo@example.org',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const port = await new Promise((klar, fel) => {
    let text = ''
    const tidsgräns = setTimeout(() => fel(new Error('Servern startade inte')), 8000)
    barn.stdout.on('data', (bit) => {
      text += bit.toString()
      const traff = /http:\/\/[^:]+:(\d+)/.exec(text)
      if (traff) {
        clearTimeout(tidsgräns)
        klar(Number(traff[1]))
      }
    })
    barn.stderr.on('data', (bit) => process.stderr.write(bit))
    barn.on('exit', (kod) => {
      clearTimeout(tidsgräns)
      fel(new Error(`Servern avslutades med kod ${kod}`))
    })
  })

  return { barn, port }
}

async function cell(page, rad, kol) {
  return page.locator(`.cell[data-rad="${rad}"][data-kol="${kol}"]`)
}

async function text(page, rad, kol) {
  return (await cell(page, rad, kol)).textContent()
}

async function skriv(page, rad, kol, textvärde, { enter = true } = {}) {
  await (await cell(page, rad, kol)).click()
  await page.keyboard.type(textvärde)
  if (enter) await page.keyboard.press('Enter')
  await vanta(80)
}

async function klistraIn(page, tsv) {
  await page.evaluate((text) => {
    const dt = new DataTransfer()
    dt.setData('text/plain', text)
    const handelse = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(handelse, 'clipboardData', { value: dt })
    document.querySelector('#rutnat').dispatchEvent(handelse)
  }, tsv)
  await vanta(120)
}

async function main() {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-e2e-'))
  const { chromium } = await import(playwrightCore)
  const browser = await chromium.launch({ executablePath: chrome, headless: true })
  const server = await startaServer(dataDir)
  const bas = `http://127.0.0.1:${server.port}`
  const sidor = []
  const fel = []

  try {
    const kontext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await kontext.newPage()
    sidor.push(page)
    page.on('pageerror', (e) => fel.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') fel.push(m.text())
    })

    await page.goto(`${bas}/ark`)
    await page.waitForSelector('#startvy:not([hidden])')
    kolla('startvyn visas', (await page.textContent('#startvy h2')) === 'Kalkylark')

    await page.click('#startvy [data-kommando="nytt-ark"]')
    await page.waitForURL(/\/ark\?id=/)
    const id = new URL(page.url()).searchParams.get('id')
    await page.waitForSelector('.cell')
    kolla('nytt kalkylark öppnas', Boolean(id), page.url())

    await skriv(page, 1, 1, 'Artikel')
    await skriv(page, 1, 2, 'Pris')
    await skriv(page, 1, 3, 'Antal')
    await skriv(page, 2, 1, 'Pärm')
    await skriv(page, 2, 2, '10')
    await skriv(page, 2, 3, '2')
    await skriv(page, 3, 1, 'Penna')
    await skriv(page, 3, 2, '5')
    await skriv(page, 3, 3, '4')
    await skriv(page, 1, 4, '=B2*C2+B3*C3')

    kolla('formeln räknar', (await text(page, 1, 4)) === '40', await text(page, 1, 4))

    await (await cell(page, 1, 6)).click()
    await klistraIn(page, '1\t2\t3\n4\t5\t6\n7\t8\t9')
    kolla('klistra in 3×3', (await text(page, 1, 6)) === '1' && (await text(page, 3, 8)) === '9')

    await page.keyboard.press('Control+z')
    await vanta(120)
    kolla('ångra tömmer inklistringen', (await text(page, 1, 6)) === '')
    await page.keyboard.press('Control+y')
    await vanta(120)
    kolla('gör om återställer', (await text(page, 3, 8)) === '9')

    await vanta(1100)
    await page.reload()
    await page.waitForSelector('.cell')
    await vanta(250)
    kolla('värdet finns kvar efter omladdning', (await text(page, 1, 4)) === '40', await text(page, 1, 4))
    kolla('inklistringen finns kvar', (await text(page, 3, 8)) === '9')

    await page.screenshot({ path: join(rot, 'var/skarmbilder/e2e-ark.png') })

    const paDisk = JSON.parse(await readFile(join(dataDir, 'ark', `${id}.json`), 'utf8'))
    kolla('arbetsboken ligger på disk', paDisk.blad[0].celler.D1.f === '=B2*C2+B3*C3')
    kolla('cachat värde sparas', paDisk.blad[0].celler.D1.v === 40, JSON.stringify(paDisk.blad[0].celler.D1))

    // Fördröj det första svaret så att båda sparningarna hamnar i samma kö.
    const stig = `**/api/ark/${id}?*`
    await page.route(stig, async (route) => {
      const svar = await route.fetch()
      await vanta(250)
      await route.fulfill({ response: svar })
    })
    await page.fill('#titel', 'Ångström')
    await page.keyboard.press('Control+s')
    await page.fill('#titel', 'Ångström 🌲')
    const andraSvar = page.waitForResponse((svar) =>
      svar.request().method() === 'PUT' && svar.request().postDataJSON().titel === 'Ångström 🌲')
    await page.keyboard.press('Control+s')
    kolla('köad sparning utgår från föregående svar', (await andraSvar).ok())
    await page.unroute(stig)
    await page.reload()
    await page.waitForSelector('.cell')
    kolla('senaste titeln sparades', await page.inputValue('#titel') === 'Ångström 🌲')

    // Två sessioner: den andra öppnar samma version och hamnar i konflikt.
    const kontext2 = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page2 = await kontext2.newPage()
    sidor.push(page2)
    page2.on('pageerror', (e) => fel.push(e.message))
    await page2.goto(`${bas}/ark?id=${id}`)
    await page2.waitForSelector('.cell')

    await skriv(page, 2, 2, '11')
    await vanta(1200)
    await skriv(page2, 2, 2, '99')
    await vanta(1300)

    kolla('första fliken sparade', !(await page.locator('#konflikt').isVisible()))
    kolla('andra fliken får konflikt', await page2.locator('#konflikt').isVisible())

    const efter = JSON.parse(await readFile(join(dataDir, 'ark', `${id}.json`), 'utf8'))
    kolla('konflikten skrev inte över disken', efter.blad[0].celler.B2.v === 11, String(efter.blad[0].celler.B2.v))

    await page2.screenshot({ path: join(rot, 'var/skarmbilder/e2e-konflikt.png') })

    // Import och svenskt formelläge i en tredje flik.
    const page3 = await kontext.newPage()
    sidor.push(page3)
    page3.on('pageerror', (e) => fel.push(e.message))
    await page3.goto(`${bas}/ark`)
    await page3.waitForSelector('#startvy:not([hidden])')
    kolla(
      'startvyn listar kalkylark',
      (await page3.locator('.arkrad').count()) >= 1,
      String(await page3.locator('.arkrad').count()),
    )

    await page3.setInputFiles(
      '#filvaljare',
      join(rot, 'tests/fixtures/xlsx/grund.xlsx'),
    )
    await page3.waitForURL(/\/ark\?id=/)
    await page3.waitForSelector('.cell')
    kolla('import öppnar arbetsboken', (await text(page3, 1, 1)) === 'Hej', await text(page3, 1, 1))
    kolla('importerad formel räknar', (await text(page3, 1, 2)) === '43', await text(page3, 1, 2))
    kolla(
      'importerade blad finns',
      (await page3.locator('.flik:not(.flik-nytt)').count()) === 3,
      String(await page3.locator('.flik:not(.flik-nytt)').count()),
    )

    await page3.click('#formelfalt')
    await page3.fill('#formelfalt', 'Pågående 🌱')
    const varning = page3.waitForEvent('dialog', { timeout: 2000 }).catch(() => null)
    await page3.evaluate(() => { setTimeout(() => location.reload(), 0) })
    const dialog = await varning
    if (dialog) await dialog.dismiss()
    kolla('omladdning mitt i cellredigering går att avbryta',
      dialog?.type() === 'beforeunload' && await page3.inputValue('#formelfalt') === 'Pågående 🌱')
    await page3.keyboard.press('Escape')

    await page3.click('.meny summary:has-text("Data")')
    await page3.click('#svenskt-lage')
    await skriv(page3, 6, 1, '=1,5+2')
    kolla('svenskt formelläge räknar decimalkomma', (await text(page3, 6, 1)) === '3,5', await text(page3, 6, 1))
    await (await cell(page3, 6, 1)).click()
    kolla(
      'formeln lagras kanoniskt',
      (await page3.inputValue('#formelfalt')) === '=1.5+2',
      await page3.inputValue('#formelfalt'),
    )

    await page3.screenshot({ path: join(rot, 'var/skarmbilder/e2e-import.png') })
    await page3.setViewportSize({ width: 390, height: 844 })
    await (await cell(page3, 7, 1)).click()
    await klistraIn(page3, 'Å.ö 🌲\nå.ö\nÅ.ö\nÅxö')
    await page3.keyboard.press('Control+f')
    await page3.fill('#soktext', 'Å.ö')
    await page3.fill('#ersatttext', '$&$$')
    await page3.press('#soktext', 'Enter')
    kolla('Enter söker nästa utan att stänga dialogen',
      await page3.isVisible('#sokdialog') && await page3.inputValue('#namnruta') === 'A7')
    await page3.keyboard.press('Control+f')
    kolla('sökdialogen ryms på mobilen', await page3.locator('#sokdialog').evaluate(
      (el) => el.scrollWidth <= el.clientWidth))
    await page3.check('#sok-hel-cell')
    await page3.click('#sok-nasta')
    kolla('helcell hoppar över delträffar', await page3.inputValue('#namnruta') === 'A8')
    await page3.check('#sok-skiftlage')
    await page3.click('#sok-nasta')
    kolla('skiftläge skiljer på å och Å', await page3.inputValue('#namnruta') === 'A9')
    kolla('träffen syns även i helskärmsdialogen', (await page3.innerText('#sokdialog')).includes('A9'))
    await page3.click('#ersatt-ett')
    kolla('Ersätt skriver dollartecken bokstavligt',
      await text(page3, 9, 1) === '$&$$')
    await page3.uncheck('#sok-skiftlage')
    await page3.click('#ersatt-alla')
    kolla('Ersätt alla respekterar helcell och skriver dollartecken bokstavligt',
      await text(page3, 8, 1) === '$&$$' && await text(page3, 7, 1) === 'Å.ö 🌲' &&
      await text(page3, 10, 1) === 'Åxö')
    await page3.click('#sokdialog [value="stang"]')
    await page3.keyboard.press('Control+z')
    kolla('ångra återställer ersättningen', await text(page3, 8, 1) === 'å.ö')
    await page3.keyboard.press('Control+f')
    await page3.fill('#soktext', 'saknas i arket')
    await page3.click('#ersatt-alla')
    await page3.click('#sokdialog [value="stang"]')
    await page3.keyboard.press('Control+y')
    kolla('ersätt alla utan träff behåller gör om', await text(page3, 8, 1) === '$&$$')
    await page3.setViewportSize({ width: 1280, height: 800 })
    await page3.click('.meny summary:has-text("Ark")')
    await page3.click('#skydda-blad')
    await page3.keyboard.press('Control+f')
    kolla('skyddat blad tillåter sökning men förhindrar ersättning',
      await page3.isEnabled('#sok-nasta') && await page3.isDisabled('#ersatt-ett') &&
      await page3.isDisabled('#ersatt-alla'))
    kolla('inga sidfel', fel.length === 0, fel.join(' | '))
  } finally {
    await browser.close()
    server.barn.kill('SIGTERM')
    await rm(dataDir, { recursive: true, force: true })
  }

  const misslyckade = kontroll.filter((k) => !k.ok)
  console.log(`\n${kontroll.length - misslyckade.length}/${kontroll.length} kontroller gröna`)
  if (misslyckade.length) process.exitCode = 1
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
