// Gemensam E2E-hjälp: starta en riktig server på ledig port, öppna Chrome
// via playwright-core, samla sidfel och räkna kontroller. Skripten i
// scripts/e2e-*.mjs använder samma mönster; nya app-skript använder den här
// modulen i stället för att kopiera det.

import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROT = fileURLToPath(new URL('../..', import.meta.url))
export const PLAYWRIGHT_CORE =
  process.env.PLAYWRIGHT_CORE ?? '/home/hugo/fishy/node_modules/playwright-core/index.mjs'
export const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome'

export function vanta(ms) {
  return new Promise((klar) => setTimeout(klar, ms))
}

export async function skapaWebbläsare(options = {}) {
  const { chromium } = await import(PLAYWRIGHT_CORE)
  return chromium.launch({ executablePath: CHROME, headless: true, ...options })
}

export async function startaServer(dataDir, {
  miljö = {},
  tidsgräns = 10_000,
  inloggning = 'test',
} = {}) {
  const testmiljö = inloggning === 'test'
    ? {
      TING_TEST_LAGE: '1',
      TING_TEST_ANVANDARE: 'test-hugo@ting.local',
    }
    : {
      TING_TEST_LAGE: '',
      TING_TEST_ANVANDARE: '',
    }
  const barn = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROT,
    env: {
      ...process.env,
      TING_PORT: '0',
      TING_DATA: dataDir,
      TING_SEEDA: 'test',
      ...testmiljö,
      ...miljö,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const port = await new Promise((klar, fel) => {
    let text = ''
    const timer = setTimeout(() => fel(new Error('Servern startade inte')), tidsgräns)
    barn.stdout.on('data', (bit) => {
      text += bit.toString()
      const traff = /http:\/\/[^:]+:(\d+)/.exec(text)
      if (traff) {
        clearTimeout(timer)
        klar(Number(traff[1]))
      }
    })
    barn.stderr.on('data', (bit) => process.stderr.write(bit))
    barn.on('exit', (kod) => {
      clearTimeout(timer)
      fel(new Error(`Servern avslutades med kod ${kod}`))
    })
  })

  return { barn, port, bas: `http://127.0.0.1:${port}` }
}

export async function skapaDataKatalog(prefix = 'ting-e2e-') {
  return mkdtemp(join(tmpdir(), prefix))
}

export async function loggaInKonto(bas, epost = 'test-hugo@ting.local', losenord = 'test1234') {
  const svar = await fetch(`${bas}/api/autentisering/logga-in`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ epost, losenord }),
  })
  let data = null
  try {
    data = await svar.json()
  } catch {
    data = null
  }
  const setCookie = svar.headers.get('set-cookie') ?? ''
  const par = setCookie.split(';')[0]
  const lika = par.indexOf('=')
  return {
    svar,
    data,
    konto: lika > 0
      ? { name: par.slice(0, lika), value: par.slice(lika + 1), url: bas }
      : null,
  }
}

export async function loggaInSida(page, bas, epost = 'test-hugo@ting.local', losenord = 'test1234') {
  await page.goto(`${bas}/inloggning`, { waitUntil: 'networkidle' })
  await page.fill('#epost', epost)
  await page.click('#visaLosenord')
  await page.fill('#losenord', losenord)
  await page.click('#inloggningsknapp')
  await page.waitForURL((url) => !url.pathname.startsWith('/inloggning'), { timeout: 10_000 })
}

export function skapaE2E({ skarmbilder = true } = {}) {
  const kontroller = []
  const sidor = []
  const sidfel = []

  function kolla(namn, villkor, detalj = '') {
    const ok = Boolean(villkor)
    kontroller.push({ namn, ok, detalj })
    console.log(`${ok ? '✔' : '✖'} ${namn}${ok ? '' : ` — ${detalj}`}`)
    return ok
  }

  async function nySida(browser, {
    viewport = { width: 1280, height: 800 },
    konto = null,
  } = {}) {
    const kontext = await browser.newContext({ viewport })
    if (konto) await kontext.addCookies([konto])
    const page = await kontext.newPage()
    sidor.push({ kontext, page })
    page.on('pageerror', (fel) => sidfel.push(fel.message))
    page.on('console', (meddelande) => {
      if (meddelande.type() === 'error') sidfel.push(meddelande.text())
    })
    return { kontext, page }
  }

  async function taSkarmbild(page, namn) {
    if (!skarmbilder) return
    const katalog = join(ROT, 'var', 'skarmbilder')
    await mkdir(katalog, { recursive: true })
    await page.screenshot({ path: join(katalog, `${namn}.png`) })
  }

  function sammanfatta() {
    const misslyckade = kontroller.filter((k) => !k.ok)
    console.log(`\n${kontroller.length - misslyckade.length}/${kontroller.length} kontroller gröna`)
    if (misslyckade.length) {
      for (const kontroll of misslyckade) {
        console.log(`  ✖ ${kontroll.namn}${kontroll.detalj ? ` — ${kontroll.detalj}` : ''}`)
      }
      process.exitCode = 1
    }
    return { antal: kontroller.length, misslyckade }
  }

  async function stäng(browser, server, dataDir) {
    for (const { kontext } of sidor) {
      await kontext.close().catch(() => {})
    }
    await browser?.close().catch(() => {})
    server?.barn?.kill('SIGTERM')
    if (dataDir) await rm(dataDir, { recursive: true, force: true })
  }

  return {
    kolla,
    nySida,
    taSkarmbild,
    sammanfatta,
    stäng,
    kontroller,
    sidor,
    sidfel,
  }
}
