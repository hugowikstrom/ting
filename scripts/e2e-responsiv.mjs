import { kontrolleraNamn, provaTangentbord, provaMötesval, provaRadmeny } from './e2e/appkontroller.mjs'
// E2E för responsiva ytor: ingen horisontell överflödning och synliga
// primära åtgärder på mobil och surfplatta.

import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

const SIDOR = [
  { app: 'drive', rad: '.objekt-namn:has-text("Mobil")', detalj: '#brot .brot-knapp:has-text("Mobil")' },
  { app: 'dokument', rad: '.dokumentrad-namn', detalj: '.dok-stycke' },
  { app: 'ark', rad: '.arkrad-namn', detalj: '.cell' },
  { app: 'presentation', rad: '.presentationsrad-namn', detalj: '#duk' },
  { app: 'rita', rad: '.presentationsrad-namn', detalj: '#duk' },
  { app: 'mail', rad: '.mail-rad', detalj: '.lasare-amne' },
  { app: 'meet', rad: '.senaste-rad', detalj: '#rum', tillbaka: '#kontroll-lamna' },
  { app: 'kalender', rad: 'button.agenda-rad, .kalender-chip', detalj: '#handelse-dialog[open]', tillbaka: '#handelse-dialog [data-dialog-stang]' },
  { app: 'uppgifter', rad: '.uppgift-titel', detalj: '.uppgift-detalj.öppen #uppgift-titel', tillbaka: '#detalj-stang' },
  { app: 'projekt', rad: '.projektrad-namn', detalj: '#redigerare' },
  { app: 'kontakter', rad: '.katalog-rad', detalj: '.detalj-namn' },
]

async function skapaObjekt(bas, anrop) {
  const api = bas + '/api/'
  const idag = new Date().toLocaleDateString('sv-SE')
  const { anvandare } = await (await anrop.get(api + 'anvandare')).json()
  const hugo = anvandare.find((post) => post.epost === 'test-hugo@example.org')
  const { listor } = await (await anrop.get(api + 'uppgifter/listor')).json()
  async function skapa(stig, data = { titel: 'Mobil' }) {
    const svar = await anrop.post(api + stig, { data })
    if (!svar.ok()) throw new Error(stig + ': ' + await svar.text())
  }
  for (const typ of ['dokument', 'ark', 'presentationer', 'ritningar', 'projekt']) await skapa(typ)
  await skapa('drive/mappar', { namn: 'Mobil', foralder: null })
  await skapa('moten', { namn: 'Mobil' })
  await skapa('mail/meddelanden', { amne: 'Mobil', text: 'Hej', till: [hugo.id], mapp: 'inkorg' })
  await skapa('uppgifter/uppgifter', { listaId: listor[0].id, titel: 'Mobil', forfaller: idag })
  await skapa('kalender', { titel: 'Mobil', helaDagen: true, startDatum: idag, slutDatum: idag })
}

async function kontrollera(page, namn, mobil) {
  await kontrolleraNamn(page, namn, e2e.kolla)
  const mått = await page.evaluate(() => {
    const rot = document.documentElement
    const meny = document.querySelector('.mobilrad')
    const rad = meny?.getBoundingClientRect()
    // Ett modalt blad täcker med avsikt alla underliggande knappar.
    const dialog = document.querySelector('dialog:modal')
    const små = new Set()
    const småFält = new Set()
    for (const knapp of document.querySelectorAll('button, a[href], summary, input, select, textarea, [role="button"]')) {
      const { width, height } = knapp.getBoundingClientRect()
      if (!width || !height || !knapp.checkVisibility() || knapp.closest('details:not([open]) > :not(summary)')) continue
      const namn = knapp.id || knapp.className || knapp.tagName
      if (width < 44 || height < 44) små.add(namn + ' ' + Math.floor(width) + '×' + Math.floor(height))
      if (knapp.matches('input, select, textarea') && parseFloat(getComputedStyle(knapp).fontSize) < 16) {
        småFält.add(namn)
      }
    }
    return {
      spill: rot.scrollWidth - rot.clientWidth,
      botten: rad && rad.height >= 44 && rad.bottom === innerHeight &&
        (!!dialog || [...meny.children].every((knapp) => {
          const yta = knapp.getBoundingClientRect()
          return knapp.contains(document.elementFromPoint(yta.x + yta.width / 2, yta.y + yta.height / 2))
        })),
      små: [...små],
      småFält: [...småFält],
    }
  })
  e2e.kolla(namn + ' utan sidspill', mått.spill === 0, mått.spill + 'px')
  if (mobil) {
    e2e.kolla(namn + ' visar bottenrad', mått.botten)
    e2e.kolla(namn + ' har minst 16 px i fält', !mått.småFält.length, mått.småFält.join(', '))
    e2e.kolla(namn + ' har minst 44 × 44 px tryckytor', !mått.små.length, mått.små.join(', '))
  }
}

async function provaWebbapp(page, bas) {
  await page.goto(bas + '/')
  const cdp = await page.context().newCDPSession(page)
  const { data, errors } = await cdp.send('Page.getAppManifest')
  const manifest = JSON.parse(data)
  e2e.kolla('Chrome läser installationsnamn, startadress och färg', !errors.length &&
    manifest.name === 'ting – kontoret' && manifest.short_name === 'ting' &&
    manifest.start_url === '/' && manifest.display === 'standalone' && manifest.theme_color === '#fffefa')
  for (const storlek of [192, 512]) {
    const ikon = manifest.icons.find(i => i.sizes === `${storlek}x${storlek}`)
    e2e.kolla('installerbar ikon ' + storlek, await page.evaluate(async ({ ikon, storlek }) => {
      const bild = new Image()
      bild.src = ikon.src
      await bild.decode()
      return bild.naturalWidth === storlek && bild.naturalHeight === storlek
    }, { ikon, storlek }))
  }
  await cdp.detach()
  for (const [läge, färg] of [['dark', '#1c2b2d'], ['light', '#fffefa']]) {
    await page.emulateMedia({ colorScheme: läge })
    await page.waitForFunction(f => document.querySelector('meta[name="theme-color"]').content === f, färg)
    e2e.kolla('webbappens temafärg i ' + läge, true)
  }
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.context().setOffline(true)
  try {
    const svar = await page.goto(bas + '/drive')
    e2e.kolla('felsidan behåller hänvisningsskyddet utan nät', svar.headers()['referrer-policy'] === 'same-origin')
    await page.getByRole('heading', { name: 'Ingen anslutning' }).waitFor()
  } finally {
    await page.context().setOffline(false)
  }
  await page.getByRole('link', { name: 'Försök igen' }).click()
  await page.waitForSelector('#temaknapp')
  e2e.kolla('felsidan återgår till samma app efter nätavbrott', new URL(page.url()).pathname === '/drive')
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-responsiv-')
  const browser = await skapaWebbläsare({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  })
  const server = await startaServer(dataDir)
  try {
    for (const [bredd, höjd] of [[390, 844], [768, 1024]]) {
      const { page } = await e2e.nySida(browser, {
        viewport: { width: bredd, height: höjd },
      })
      const mobil = bredd === 390
      if (mobil) await skapaObjekt(server.bas, page.request)
      page.setDefaultTimeout(5000)
      if (mobil) await provaWebbapp(page, server.bas)
      for (const { app, rad, detalj, tillbaka = '#mobil-bak' } of SIDOR) {
        const namn = app + ' ' + bredd + 'px'
        try {
          await page.goto(server.bas + '/' + app, { waitUntil: 'domcontentloaded' })
          await page.waitForSelector(rad)
          await page.waitForSelector('#temaknapp')
          await kontrollera(page, namn, mobil)
          if (!mobil) await page.setViewportSize({ width: 1440, height: 900 })
          if (app === 'drive') await provaRadmeny(page, e2e.kolla)
          if (mobil && app === 'drive') {
            const mer = page.getByRole('button', { name: 'Mer', exact: true })
            await mer.click()
            await page.waitForSelector('.skal-panel .skal-kontakter')
            await mer.click()
            await page.waitForSelector('.skal-panel', { state: 'hidden' })
          }
          await page.click(rad)
          if (app === 'meet') await page.click('#lobby-ga-med')
          await page.waitForSelector(detalj)
          await page.waitForSelector('#temaknapp')
          if (!mobil) {
            if (app === 'meet') await provaMötesval(page, e2e.kolla)
            await kontrolleraNamn(page, app + ' 1440px detalj', e2e.kolla)
            await provaTangentbord(page, app, e2e.kolla)
            await page.setViewportSize({ width: bredd, height: höjd })
            continue
          }
          await kontrollera(page, namn + ' detalj', true)
          await page.click(tillbaka)
          if (app === 'meet') await page.click('#bekraftelsedialog button[value="ok"]')
          await page.waitForSelector(rad)
          await page.waitForSelector(detalj, { state: 'hidden' })
          e2e.kolla(namn + ' öppnar objekt och återgår till listan', true)
        } catch (fel) {
          e2e.kolla(namn + ' flöde', false, fel.message)
        }
      }
      await page.context().close()
    }
    const oväntade = e2e.sidfel.filter((text) =>
      !/Failed to load resource/.test(text) &&
      !/status of 401/.test(text))
    e2e.kolla('inga oväntade sidfel i responsivitetstestet', oväntade.length === 0, oväntade.join(' | '))
  } finally {
    await e2e.stäng(browser, server, dataDir)
  }
  e2e.sammanfatta()
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
