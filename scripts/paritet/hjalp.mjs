// Scenario-kontext för paritetsloopen: en färsk server och data-katalog per
// scenario, en webbläsarkontext med sidfel-insamling, steg med skärmbild och
// kontroller som automatiskt blir fynd när de är röda.

import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import {
  PLAYWRIGHT_CORE,
  skapaDataKatalog,
  startaServer,
} from '../e2e/hjalp.mjs'
import { fingerprint, slug } from './rapport.mjs'

const OFARLIGA_KONSOL = [
  /Failed to load resource/,
  /favicon/i,
]

const DYNAMISKA = '#sparat, .sparat, #besked, .besked, .toast, [data-dynamisk]'

function ärOfarlig(text) {
  return OFARLIGA_KONSOL.some((mönster) => mönster.test(text))
}

export async function skapaScenarioKontext({
  scenario,
  browser,
  katalog,
  varv = 0,
  jämförBaslinje = null,
}) {
  const dataDir = await skapaDataKatalog(`ting-paritet-${scenario.app}-`)
  const server = await startaServer(dataDir)
  const kontext = await browser.newContext({
    viewport: scenario.viewport ?? { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  })

  const mapp = join(katalog, scenario.app, slug(scenario.id))
  await mkdir(mapp, { recursive: true })

  const sidor = []
  const fel = []
  const kontroller = []
  const stegPoster = []
  const fynd = []
  const seddaFingerprints = new Set()
  let nuvarandeSteg = 'start'

  async function registreraFynd(post) {
    const fp = fingerprint({
      app: scenario.app,
      scenario: scenario.id,
      steg: post.steg ?? nuvarandeSteg,
      namn: post.titel,
      fel: post.fick ?? '',
    })
    if (seddaFingerprints.has(fp)) return
    seddaFingerprints.add(fp)
    fynd.push({
      fingerprint: fp,
      app: scenario.app,
      scenario: scenario.id,
      steg: post.steg ?? nuvarandeSteg,
      titel: post.titel,
      förväntat: post.förväntat ?? '',
      fick: post.fick ?? '',
      allvar: post.allvar ?? 'P3',
      klass: post.klass ?? 'beteende',
      skarmbild: post.skarmbild ?? null,
    })
  }

  function kopplaFel(page) {
    page.on('pageerror', (e) => {
      fel.push({ typ: 'pageerror', steg: nuvarandeSteg, text: e.message })
    })
    page.on('console', (meddelande) => {
      if (meddelande.type() !== 'error') return
      const text = meddelande.text()
      if (ärOfarlig(text)) return
      fel.push({ typ: 'konsol', steg: nuvarandeSteg, text })
    })
    page.on('requestfailed', (begäran) => {
      const orsak = begäran.failure()?.errorText ?? ''
      if (/ERR_ABORTED/.test(orsak)) return
      fel.push({
        typ: 'natverk',
        steg: nuvarandeSteg,
        text: `${begäran.method()} ${begäran.url()} ${orsak}`,
      })
    })
  }

  async function nySida(options = {}) {
    const sida = await kontext.newPage()
    if (options.viewport) await sida.setViewportSize(options.viewport)
    kopplaFel(sida)
    sidor.push(sida)
    return sida
  }

  const page = await nySida()

  async function taSkarmbild(namn, index, extra = {}) {
    const filnamn = `${String(index).padStart(2, '0')}-${slug(namn)}.png`
    const fil = join(mapp, filnamn)
    await page.evaluate(() => document.fonts?.ready ?? null).catch(() => {})
    await page
      .evaluate(() => new Promise((klar) => requestAnimationFrame(() => requestAnimationFrame(klar))))
      .catch(() => {})
    const mask = extra.mask ?? [page.locator(DYNAMISKA)]
    await page.screenshot({
      path: fil,
      animations: 'disabled',
      caret: 'hide',
      mask,
      maskColor: '#ffffff',
    })
    return filnamn
  }

  async function steg(namn, fn, options = {}) {
    nuvarandeSteg = namn
    const start = performance.now()
    let resultat
    try {
      resultat = await fn()
    } catch (e) {
      const skarmbild = await taSkarmbild(namn, stegPoster.length + 1).catch(() => null)
      stegPoster.push({
        namn,
        ms: Math.round(performance.now() - start),
        skarmbild,
        fel: e.message,
      })
      await registreraFynd({
        titel: `Steget "${namn}" kastade ett fel`,
        förväntat: 'steget ska gå att köra',
        fick: e.message,
        allvar: options.allvar ?? 'P2',
        klass: options.klass ?? 'beteende',
        skarmbild,
      })
      throw e
    }
    const ms = Math.round(performance.now() - start)
    const skarmbild = options.skarmbild === false
      ? null
      : await taSkarmbild(namn, stegPoster.length + 1)
    const post = { namn, ms, skarmbild }
    stegPoster.push(post)

    if (skarmbild && options.ssim !== false && jämförBaslinje) {
      const avvikelse = await jämförBaslinje({
        scenario,
        steg: post,
        fil: join(mapp, skarmbild),
        allvar: options.allvar ?? 'P3',
        klass: options.klass ?? 'utseende',
      })
      if (avvikelse) await registreraFynd(avvikelse)
    }
    return resultat
  }

  function kolla(namn, villkor, detalj = '', options = {}) {
    const ok = Boolean(villkor)
    kontroller.push({ namn, ok, detalj })
    if (!ok) {
      registreraFynd({
        titel: namn,
        förväntat: namn,
        fick: detalj,
        allvar: options.allvar ?? 'P3',
        klass: options.klass ?? 'beteende',
      })
    }
    return ok
  }

  async function väntaTills(fn, { timeout = 5000, intervall = 100 } = {}) {
    const slut = Date.now() + timeout
    let senaste
    while (Date.now() < slut) {
      senaste = await fn()
      if (senaste) return senaste
      await new Promise((klar) => setTimeout(klar, intervall))
    }
    return senaste
  }

  async function stäng() {
    for (const sida of sidor) await sida.close().catch(() => {})
    await kontext.close().catch(() => {})
    server?.barn?.kill('SIGTERM')
    await rm(dataDir, { recursive: true, force: true }).catch(() => {})
  }

  return {
    scenario,
    varv,
    page,
    nySida,
    bas: server.bas,
    dataDir,
    mapp,
    steg,
    kolla,
    fynd: registreraFynd,
    väntaTills,
    stäng,
    sidor,
    fel,
    kontroller,
    resultat: () => ({
      id: scenario.id,
      app: scenario.app,
      titel: scenario.titel,
      status: 'kör',
      ms: 0,
      steg: stegPoster,
      kontroller,
      fynd,
      fel,
    }),
    // playwright-core laddas av e2e-hjälpen; exporteras här för scenario-hjälp.
    playwrightKälla: PLAYWRIGHT_CORE,
  }
}
