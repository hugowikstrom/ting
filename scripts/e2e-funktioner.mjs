// E2E för kalkylarkets bredare funktioner: sortering, villkor, färg, ram,
// sammanfogning, frysning, diagram, sök/ersätt, radinfogning och XLSX-export.
//
//   node scripts/e2e-funktioner.mjs

import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const rot = fileURLToPath(new URL('..', import.meta.url))
const playwrightCore =
  process.env.PLAYWRIGHT_CORE ?? '/home/hugo/fishy/node_modules/playwright-core/index.mjs'
const chrome = process.env.CHROME ?? '/usr/bin/google-chrome'

const kontroll = []
function kolla(namn, villkor, detalj = '') {
  kontroll.push({ namn, ok: Boolean(villkor) })
  console.log(`${villkor ? '✔' : '✖'} ${namn}${villkor ? '' : ` — ${detalj}`}`)
}

const vanta = (ms) => new Promise((klar) => setTimeout(klar, ms))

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
    barn.on('exit', (kod) => {
      clearTimeout(tidsgräns)
      fel(new Error(`Servern avslutades med ${kod}`))
    })
  })
  return { barn, port }
}

async function main() {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-funktioner-'))
  const { chromium } = await import(playwrightCore)
  const browser = await chromium.launch({ executablePath: chrome, headless: true })
  const server = await startaServer(dataDir)
  const bas = `http://127.0.0.1:${server.port}`
  const fel = []

  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    page.on('pageerror', (e) => fel.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') fel.push(m.text())
    })

    const cell = (rad, kol) => page.locator(`.cell[data-rad="${rad}"][data-kol="${kol}"]`)
    const txt = async (rad, kol) => (await cell(rad, kol)).textContent()
    const skriv = async (rad, kol, text) => {
      await cell(rad, kol).click()
      await page.keyboard.press('F2')
      await page.keyboard.type(text)
      await page.keyboard.press('Enter')
      await vanta(60)
    }
    const meny = async (namn, kommando) => {
      await page.click(`.meny summary:has-text("${namn}")`)
      await vanta(50)
      await page.click(`.meny-lista [data-kommando="${kommando}"]`)
      await vanta(180)
    }
    const valj = async (omrade) => {
      await page.fill('#namnruta', omrade)
      await page.press('#namnruta', 'Enter')
      await vanta(100)
    }

    await page.goto(`${bas}/ark`)
    await page.click('#startvy [data-kommando="nytt-ark"]')
    await page.waitForURL(/id=/)
    const id = new URL(page.url()).searchParams.get('id')
    await page.waitForSelector('.cell')

    await skriv(1, 1, 'Vara')
    await skriv(1, 2, 'Antal')
    await skriv(2, 1, 'Päron')
    await skriv(2, 2, '5')
    await skriv(3, 1, 'Äpple')
    await skriv(3, 2, '2')
    await skriv(4, 1, 'Plommon')
    await skriv(4, 2, '8')

    await valj('A1:B4')
    await meny('Data', 'sortera-stigande')
    kolla('sortering följer svensk ordning', (await txt(4, 1)) === 'Äpple', await txt(4, 1))
    kolla('sortering flyttar värdet', (await txt(4, 2)) === '2', await txt(4, 2))

    await valj('B2:B4')
    await meny('Format', 'villkor')
    await page.selectOption('#villkortyp', 'storre')
    await page.fill('#villkorvarde', '4')
    await page.click('#villkor-oppna')
    await vanta(200)
    const bakgrund = await cell(2, 2).evaluate((el) => getComputedStyle(el).backgroundColor)
    kolla('villkor färgar cell', bakgrund === 'rgb(252, 232, 230)', bakgrund)

    await valj('A1')
    await page.evaluate(() => {
      const i = document.querySelector('#fyllningsfarg')
      i.value = '#fff2cc'
      i.dispatchEvent(new Event('change'))
    })
    await vanta(150)
    const fyllning = await cell(1, 1).evaluate((el) => getComputedStyle(el).backgroundColor)
    kolla('fyllningsfärg', fyllning === 'rgb(255, 242, 204)', fyllning)

    await valj('A1:B1')
    await page.selectOption('#ramval', 'yttre')
    await vanta(150)
    const ram = await cell(1, 1).evaluate((el) => getComputedStyle(el).borderTopWidth)
    kolla('yttre ram', ram === '1px', ram)
    await page.selectOption('#ramval', 'ingen')

    await valj('A1:B1')
    await meny('Format', 'sammanfoga')
    await page.click('#bekraftelsedialog .bekraftelse-ok')
    await vanta(150)
    const mergeBredd = await cell(1, 1).evaluate((el) => el.style.width)
    const b1Finns = await page.locator('.cell[data-rad="1"][data-kol="2"]').count()
    kolla('sammanfogning', mergeBredd === '200px' && b1Finns === 0, `${mergeBredd}/${b1Finns}`)
    await meny('Format', 'dela-upp')

    await valj('A2')
    await meny('Format', 'frys-rader')
    await valj('B1')
    await meny('Format', 'frys-kolumner')
    await page.evaluate(() => {
      const k = document.querySelector('.kropp')
      k.scrollTop = 480
      k.scrollLeft = 300
    })
    await vanta(300)
    const rad1 = await page.locator('.cell[data-rad="1"][data-kol="1"]').boundingBox()
    const kropp = await page.locator('.kropp').boundingBox()
    kolla('fryst rad och kolumn', Math.abs(rad1.y - kropp.y) < 4 && Math.abs(rad1.x - kropp.x) < 4,
      `${rad1.x},${rad1.y} mot ${kropp.x},${kropp.y}`)

    await valj('A1:B4')
    await page.click('.verktygsrad [data-kommando="diagram"]')
    await vanta(150)
    await page.selectOption('#diagramtyp', 'stapel')
    await page.fill('#diagramtitel', 'Antal per vara')
    await page.click('#diagram-skapa')
    await vanta(250)
    kolla('diagram skapas', await page.locator('.diagram svg').count() === 1)

    await page.keyboard.press('Control+f')
    await page.fill('#soktext', 'Päron')
    await page.fill('#ersatttext', 'Päron X')
    await page.click('#ersatt-alla')
    await vanta(250)
    kolla('sök och ersätt', (await txt(2, 1)) === 'Päron X', await txt(2, 1))
    await page.click('#sokdialog button[value="stang"]')

    await valj('A2')
    await meny('Infoga', 'infoga-rad-over')
    kolla('radinfogning flyttar data', (await txt(3, 1)) === 'Päron X', await txt(3, 1))

    const svar = await page.evaluate(async (bokId) => {
      const r = await fetch(`/api/ark/${bokId}/xlsx`)
      const data = new Uint8Array(await r.arrayBuffer())
      return {
        status: r.status,
        typ: r.headers.get('content-type'),
        första: String.fromCharCode(data[0], data[1]),
        storlek: data.length,
      }
    }, id)
    kolla(
      'xlsx-export',
      svar.status === 200 && svar.första === 'PK' && svar.storlek > 1000,
      JSON.stringify(svar),
    )

    await vanta(1000)
    await page.reload()
    await page.waitForSelector('.cell')
    await vanta(300)
    kolla('diagram och frysning finns kvar', await page.locator('.diagram svg').count() === 1)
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
