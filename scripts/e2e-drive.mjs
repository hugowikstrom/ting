// E2E mot en riktig ting-server: mappar, uppladdning, förhandsvisning,
// nedladdning, sökning, flytt, papperskorg, skapa dokument och öppna xlsx.
//
//   npm run e2e:drive

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  ROT,
  skapaE2E,
  skapaDataKatalog,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()
const FILTAK = 1024 * 1024

function hash(data) {
  return createHash('sha256').update(data).digest('hex')
}

async function menyVal(page, text) {
  await page.click('.meny summary:has-text("Skapa")')
  await page.click(`[data-kommando="${text}"]`)
}

async function radMeny(page, namn, åtgärd) {
  const rad = page.locator('.objekt', { hasText: namn })
  await rad.locator('.radmeny summary').click()
  await rad.locator(`[data-atgard="${åtgärd}"]`).click()
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-drive-')
  const filDir = await mkdtemp(join(tmpdir(), 'ting-e2e-drive-filer-'))
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir, { miljö: { TING_DRIVE_FILTAK: String(FILTAK) } })
  const { page } = await e2e.nySida(browser)

  const text = Buffer.from('Hej från Drive.\nAndra raden.\n')
  const textVag = join(filDir, 'anteckning.txt')
  const spoofVag = join(filDir, 'falsk.png')
  await writeFile(textVag, text)
  await writeFile(spoofVag, '<!doctype html><script>alert(1)</script>')

  try {
    await page.goto(`${server.bas}/drive`)
    await page.waitForSelector('#tomt:not([hidden])')
    e2e.kolla('tom Drive-sida visas', (await page.textContent('#tomt-rubrik')).trim() === 'Här är tomt')

    await page.click('#ny-knapp')
    e2e.kolla('Ny öppnar skapa-menyn', await page.isVisible('[data-kommando="ny-mapp"]'))
    await page.keyboard.press('Escape')
    await menyVal(page, 'ny-mapp')
    await page.fill('#textdialog-falt', 'Projekt')
    await page.click('#textdialog-form button[value="ok"]')
    await page.waitForSelector('.objekt-namn:has-text("Projekt")')
    e2e.kolla('mapp skapas', true)

    await page.click('.objekt-namn:has-text("Projekt")')
    await page.waitForSelector('#brot .brot-knapp:has-text("Projekt")')
    e2e.kolla(
      'brödsmulorna följer mappen',
      (await page.locator('#brot .brot-knapp').allTextContents()).join(' › ') === 'Drive › Projekt',
    )

    await page.setInputFiles('#filvaljare', [
      textVag,
      join(ROT, 'tests/fixtures/bild.png'),
      spoofVag,
    ])
    await page.waitForFunction(() => document.querySelectorAll('.objekt').length === 3, null, {
      timeout: 10_000,
    })
    e2e.kolla(
      'tre filer laddas upp',
      (await page.locator('.objekt-namn').allTextContents()).sort().join(',') ===
        'anteckning.txt,bild.png,falsk.png',
    )

    await page.locator('.objekt-val').first().check()
    await page.fill('#sok', 'saknas')
    await page.waitForSelector('#tomt:not([hidden])')
    e2e.kolla('tom sökning rensar verktygen för tidigare markeringar', await page.isHidden('#bulk'))
    await page.fill('#sok', 'bild')
    await page.click('#brot .brot-knapp:has-text("Drive")')
    await page.waitForTimeout(500)
    e2e.kolla('en väntande sökning tar inte över efter navigering', await page.textContent('#lage') === 'Start')
    await page.click('[data-vy="start"]')
    await page.click('.objekt-namn:has-text("Projekt")')

    await page.setViewportSize({ width: 390, height: 844 })
    await page.fill('#sok', 'Åäö'.repeat(50))
    await page.waitForSelector('#tomt:not([hidden])')
    e2e.kolla('långa sökord ryms på mobilen', await page.locator('.drive-huvud')
      .evaluate(el => el.scrollWidth <= el.clientWidth))
    await page.fill('#sok', '')
    await page.waitForSelector('.objekt')

    await page.click('#markera-alla')
    e2e.kolla('Markera alla på mobil ryms och väljer alla tre', await page.locator('.drive-huvud')
      .evaluate(el => el.scrollWidth <= el.clientWidth && el.querySelectorAll('.objekt-val:checked').length === 3))
    await page.click('#bulk-rensa')
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.locator('.objekt').first().press('Control+a')
    e2e.kolla('Ctrl+A väljer alla i katalogen', await page.textContent('#bulk-antal') === '3 markerade')
    await page.click('#bulk-rensa')
    await page.locator('.objekt-val').first().check()
    await page.route('**/api/drive/objekt/*', route =>
      route.fulfill({ status: 409, json: { fel: 'Konflikt' } }), { times: 1 })
    await page.click('#bulk-ta-bort')
    await Promise.all([
      page.waitForResponse(svar => svar.url().includes('/api/drive?mapp=')),
      page.click('#bekraftelsedialog button[value="ok"]'),
    ])
    e2e.kolla('misslyckad massborttagning ger besked', (await page.textContent('#besked')).includes('kunde inte tas bort'))
    await page.click('[data-vy="start"]')
    await page.click('.objekt-namn:has-text("Projekt")')

    const spoofRad = page.locator('.objekt', { hasText: 'falsk.png' })
    const spoofMeta = await spoofRad.locator('.objekt-meta').textContent()
    e2e.kolla('HTML döpt till .png blir text', spoofMeta.includes('Text'), spoofMeta)

    await page.click('.objekt-namn:has-text("anteckning.txt")')
    await page.waitForSelector('#forhandsvisning[open]')
    const förhandsText = await page.textContent('.forhands-text')
    e2e.kolla('textförhandsvisning visar innehållet', förhandsText.includes('Hej från Drive'))
    await e2e.taSkarmbild(page, 'e2e-drive-forhandsvisning')
    await page.click('#forhandsvisning .dialog-knappar form button')

    const bildKälla = await readFile(join(ROT, 'tests/fixtures/bild.png'))
    const [nedladdning] = await Promise.all([
      page.waitForEvent('download'),
      radMeny(page, 'bild.png', 'ladda-ner'),
    ])
    const nedladdad = await readFile(await nedladdning.path())
    e2e.kolla('nedladdningen är byte-för-byte identisk', hash(nedladdad) === hash(bildKälla))

    await radMeny(page, 'anteckning.txt', 'byt-namn')
    await page.fill('#textdialog-falt', 'protokoll.txt')
    await page.click('#textdialog-form button[value="ok"]')
    await page.waitForSelector('.objekt-namn:has-text("protokoll.txt")')
    e2e.kolla('namnbytet syns i listan', true)

    await page.fill('#sok', 'protokoll')
    await page.waitForTimeout(500)
    e2e.kolla(
      'sökningen hittar filen',
      (await page.locator('.objekt-namn').allTextContents()).join(',') === 'protokoll.txt',
    )
    e2e.kolla('sökningen visar brödsmula', (await page.textContent('#brot')).includes('Sökresultat'))
    await page.fill('#sok', '')
    await page.waitForTimeout(500)
    e2e.kolla(
      'ren sökning återgår till mappen',
      (await page.locator('.objekt').count()) === 3,
      String(await page.locator('.objekt').count()),
    )
    await e2e.taSkarmbild(page, 'e2e-drive')

    // Flytta protokollet till en ny mapp i roten.
    await page.click('#brot .brot-knapp:has-text("Drive")')
    await page.waitForSelector('.objekt-namn:has-text("Projekt")')
    await menyVal(page, 'ny-mapp')
    await page.fill('#textdialog-falt', 'Arkiv')
    await page.click('#textdialog-form button[value="ok"]')
    await page.waitForSelector('.objekt-namn:has-text("Arkiv")')

    await page.click('.objekt-namn:has-text("Projekt")')
    await page.waitForSelector('.objekt-namn:has-text("protokoll.txt")')
    await radMeny(page, 'protokoll.txt', 'flytta')
    await page.selectOption('#flytta-mal', { label: 'Arkiv' })
    await page.click('#flytta-form button[value="ok"]')
    await page.waitForSelector('.objekt-namn:has-text("protokoll.txt")', { state: 'detached' })
    e2e.kolla('filen flyttas bort från mappen', true)

    await page.click('#brot .brot-knapp:has-text("Drive")')
    await page.click('.objekt-namn:has-text("Arkiv")')
    await page.waitForSelector('.objekt-namn:has-text("protokoll.txt")')
    e2e.kolla('filen finns i målmappen', true)

    // Papperskorg och återställning.
    await radMeny(page, 'protokoll.txt', 'ta-bort')
    await page.waitForSelector('#bekraftelsedialog[open]')
    await page.click('#bekraftelsedialog button[value="ok"]')
    await page.waitForSelector('#tomt:not([hidden])')
    e2e.kolla('borttagen fil försvinner från mappen', true)

    await page.click('#papperskorg-knapp')
    await page.waitForSelector('#papperskorgdialog[open]')
    await page.waitForSelector('.papperskorg-namn:has-text("protokoll.txt")')
    e2e.kolla('papperskorgen visar filen', true)
    await e2e.taSkarmbild(page, 'e2e-drive-papperskorg')

    await page.click('.papperskorg-knappar button:has-text("Återställ")')
    await page.waitForFunction(() => document.querySelectorAll('.papperskorg-rad').length === 0)
    await page.click('#papperskorgdialog .dialog-knappar button')
    await page.waitForSelector('.objekt-namn:has-text("protokoll.txt")')
    e2e.kolla('återställd fil kommer tillbaka', true)

    // Skapa ett ting-dokument och öppna det från Drive.
    await page.click('#brot .brot-knapp:has-text("Drive")')
    await page.waitForSelector('.objekt-namn:has-text("Arkiv")')
    await menyVal(page, 'nytt-dokument')
    await page.fill('#textdialog-falt', 'Möte')
    await page.click('#textdialog-form button[value="ok"]')
    await page.waitForURL(/\/dokument\?id=/)
    e2e.kolla('skapa dokument öppnar skrivaren', true)

    await page.goto(`${server.bas}/drive`)
    await page.waitForSelector('.objekt-namn:has-text("Möte")')
    e2e.kolla('dokumentet syns som länk i Drive', true)

    // En xlsx laddas upp och öppnas i kalkylarket.
    await page.setInputFiles('#filvaljare', join(ROT, 'tests/fixtures/xlsx/grund.xlsx'))
    await page.waitForSelector('.objekt-namn:has-text("grund.xlsx")')
    await radMeny(page, 'grund.xlsx', 'oppna-i-ting')
    await page.waitForURL(/\/ark\?id=/, { timeout: 10_000 })
    await page.waitForSelector('.cell')
    const a1 = await page.locator('.cell[data-rad="1"][data-kol="1"]').textContent()
    e2e.kolla('xlsx öppnas som kalkylark', a1 === 'Hej', a1)

    // En för stor fil nekas av servern.
    await page.goto(`${server.bas}/drive`)
    await page.waitForSelector('#katalog')
    const nekad = await page.evaluate(async () => {
      const svar = await fetch('/api/drive/filer?namn=stor.bin', {
        method: 'POST',
        body: new Uint8Array(1_100_000),
      })
      return svar.status
    })
    e2e.kolla('för stor fil ger 413', nekad === 413, String(nekad))
    e2e.kolla(
      'den nekade filen syns inte',
      (await page.locator('.objekt-namn:has-text("stor.bin")').count()) === 0,
    )

    e2e.kolla('lagringsmätaren visar kvoten', (await page.textContent('#lagring-text')).includes('av'))

    await page.click('.objekt-namn:has-text("Arkiv")')
    await page.waitForSelector('#lage:has-text("Arkiv")')
    // Byt mapp medan den första filen fortfarande är på väg.
    let släpp
    const grind = new Promise(klar => { släpp = klar })
    const första = page.waitForRequest('**/api/drive/filer?namn=ett.txt*')
    const andra = page.waitForRequest('**/api/drive/filer?namn=tva.txt*')
    await page.route('**/api/drive/filer?namn=ett.txt*', async route => {
      await grind
      await route.continue()
    })
    await page.setInputFiles('#filvaljare', ['ett.txt', 'tva.txt'].map(name =>
      ({ name, buffer: text, mimeType: 'text/plain' })))
    const mål = new URL((await första).url()).searchParams.get('foralder')
    await page.click('[data-vy="start"]')
    await page.waitForSelector('#lage:has-text("Start")')
    släpp()
    e2e.kolla('hela uppladdningen stannar i ursprungsmappen',
      mål && new URL((await andra).url()).searchParams.get('foralder') === mål)
    await page.waitForSelector('#besked:has-text("2 filer")')

    const svg = { name: 'vik.svg', mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="8"/>') }
    await page.setInputFiles('#filvaljare', svg)
    await page.click('.objekt-namn:has-text("vik.svg")')
    await page.waitForFunction(() => document.querySelector('.forhands-bild')?.complete)
    e2e.kolla('SVG kan förhandsvisas som bild trots nedladdningshuvudet',
      await page.locator('.forhands-bild').evaluate(bild => bild.naturalWidth === 12))
    await page.keyboard.press('Escape')

    await radMeny(page, 'vik.svg', 'dela')
    await page.check('#dela-lank-aktiv')
    await page.waitForFunction(() => document.querySelector('#dela-lank-falt').value)
    const länk = await page.inputValue('#dela-lank-falt')
    await page.click('#dela-stang')
    await radMeny(page, 'vik.svg', 'dela')
    e2e.kolla('delningslänken visas när dialogen öppnas igen',
      await page.isChecked('#dela-lank-aktiv') && await page.inputValue('#dela-lank-falt') === länk)
    await page.route('**/dela/lank', route =>
      route.fulfill({ status: 409, json: { fel: 'Ändringen avvisades' } }), { times: 1 })
    await Promise.all([
      page.waitForResponse('**/dela/lank'),
      page.click('#dela-lank-aktiv'),
    ])
    await page.waitForSelector('#dela-fel:not([hidden])')
    e2e.kolla('nekad återkallning behåller länken och visar fel',
      await page.isChecked('#dela-lank-aktiv') && await page.inputValue('#dela-lank-falt') === länk &&
      (await page.textContent('#deladialog')).includes('Ändringen avvisades'))
    await page.click('#dela-stang')

    const oönskadeFel = e2e.sidfel.filter((text) => !/Failed to load resource/.test(text))
    e2e.kolla('inga sidfel', oönskadeFel.length === 0, oönskadeFel.join(' | '))
  } finally {
    await e2e.stäng(browser, server, dataDir)
    await rm(filDir, { recursive: true, force: true })
  }

  e2e.sammanfatta()
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
