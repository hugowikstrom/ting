// E2E mot en riktig ting-server: mappar, uppladdning, förhandsvisning,
// nedladdning, sökning, flytt, papperskorg, skapa dokument och öppna xlsx.
//
//   npm run e2e:drive

import { mkdir, rename, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { skrivZip } from '../server/ooxml/zip-skriv.mjs'
import { lasZip } from '../server/ooxml/zip.mjs'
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

const TEMAN = ['ting', 'strikt', 'candy', 'cartoon', 'google', 'microsoft', 'libreoffice', 'flower-power', '8-bit', 'svartvit']

function wav(sekunder = 3) {
  const antal = 8000 * sekunder
  const b = Buffer.alloc(44 + antal)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + antal, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(8000, 24)
  b.writeUInt32LE(8000, 28)
  b.writeUInt16LE(1, 32)
  b.writeUInt16LE(8, 34)
  b.write('data', 36)
  b.writeUInt32LE(antal, 40)
  for (let i = 0; i < antal; i += 1) b[44 + i] = 128 + Math.round(30 * Math.sin(i / 6))
  return b
}

// Kontrast mellan ett elements text och den yta som faktiskt syns bakom den.
function kontrast(page, selektor) {
  return page.locator(selektor).first().evaluate((el) => {
    const tal = (färg) => färg.match(/[\d.]+/g).map(Number)
    const lum = ([r, g, b]) => {
      const [x, y, z] = [r, g, b].map((v) => {
        const d = v / 255
        return d <= 0.03928 ? d / 12.92 : ((d + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * x + 0.7152 * y + 0.0722 * z
    }
    let yta = null
    for (let nod = el; nod && !yta; nod = nod.parentElement) {
      const färg = tal(getComputedStyle(nod).backgroundColor)
      if (färg.length < 4 || färg[3] > 0.9) yta = färg
    }
    const a = lum(tal(getComputedStyle(el).color))
    const b = lum(yta ?? [255, 255, 255])
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  })
}

function inomFönstret(page, selektor) {
  return page.locator(selektor).first().evaluate((el) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.left >= -0.5 && r.right <= window.innerWidth + 0.5 &&
      r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5
  })
}

async function api(page, stig, val = {}) {
  return page.evaluate(async ([adress, inställning]) => {
    const svar = await fetch(adress, inställning)
    return { status: svar.status, data: await svar.json().catch(() => null) }
  }, [stig, val])
}

const jsonPost = (data) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })

// Korsgranskningen i varv claude-2: fel som hittades i webbläsaren och de
// nya funktionerna (historik, bläddring, zip av mappar, versioner, flytt av
// flera). Kör på en egen sida mot samma server.
async function granskning(browser, server, { text }) {
  const { page } = await e2e.nySida(browser)
  const bas = server.bas
  await page.goto(`${bas}/drive`)
  await page.waitForSelector('#katalog')

  // Egen mapp med känt innehåll.
  const mapp = (await api(page, '/api/drive/mappar', jsonPost({ namn: 'Granskning' }))).data
  const under = (await api(page, '/api/drive/mappar', jsonPost({ namn: 'Undermapp', foralder: mapp.id }))).data
  await api(page, '/api/drive/skapa', jsonPost({ typ: 'presentation', titel: 'Bildspel', foralder: mapp.id }))
  await page.goto(`${bas}/drive?mapp=${mapp.id}`)
  await page.waitForSelector('.objekt-namn:has-text("Undermapp")')
  e2e.kolla('en mapp går att öppna direkt på sin adress', await page.textContent('#lage') === 'Granskning')
  await page.context().grantPermissions(['clipboard-write', 'clipboard-read'])
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    await radMeny(page, 'Undermapp', 'intern-lank')
    await page.waitForFunction(async url => await navigator.clipboard.readText() === url, bas + '/drive?mapp=' + under.id)
    await radMeny(page, 'Bildspel', 'intern-lank')
    await page.waitForFunction(async () => (await navigator.clipboard.readText()).startsWith(location.origin + '/presentation?id='))
    e2e.kolla('intern länk till mapp och presentation ' + width, true)
  }
  await page.setInputFiles('#filvaljare', [
    { name: 'alfa.txt', mimeType: 'text/plain', buffer: text },
    { name: 'beta.wav', mimeType: 'audio/wav', buffer: wav() },
    { name: 'gamma.txt', mimeType: 'text/plain', buffer: Buffer.from('tredje filen') },
  ])
  await page.waitForFunction(() => document.querySelectorAll('.objekt').length === 5)
  await page.selectOption('#sortering', 'namn')

  // --- Fel: radmenyn stängdes aldrig ---
  const radA = page.locator('.objekt', { hasText: 'alfa.txt' })
  // Raden ovanför: den öppna menyn täcker knapparna på raderna under sig.
  const radB = page.locator('.objekt', { hasText: 'Undermapp' })
  await radA.locator('.radmeny summary').click()
  await radB.locator('.radmeny summary').click()
  e2e.kolla('en annan rads meny stänger den första',
    await page.locator('.radmeny[open]').count() === 1 && await radB.locator('.radmeny[open]').count() === 1)
  await page.click('#lage')
  e2e.kolla('klick utanför stänger radmenyn', await page.locator('.radmeny[open]').count() === 0)
  await radA.locator('.radmeny summary').focus()
  await page.keyboard.press('Enter')
  await radA.locator('[data-atgard="byt-namn"]').focus()
  await page.keyboard.press('Escape')
  e2e.kolla('Escape stänger radmenyn och lämnar fokus på knappen',
    await page.locator('.radmeny[open]').count() === 0 &&
    await radA.locator('.radmeny summary').evaluate((el) => el === document.activeElement))

  // --- Fel: en åtgärd i sökresultatet kastade ut användaren ur sökningen ---
  await page.fill('#sok', 'gamma')
  await page.waitForSelector('#lage:has-text("Sökresultat")')
  await radMeny(page, 'gamma.txt', 'byt-namn')
  await page.fill('#textdialog-falt', 'gamma 2.txt')
  await page.click('#textdialog-form button[value="ok"]')
  await page.waitForSelector('.objekt-namn:has-text("gamma 2.txt")')
  e2e.kolla('namnbyte i sökresultatet behåller sökningen',
    await page.textContent('#lage') === 'Sökresultat' && await page.inputValue('#sok') === 'gamma' &&
    await page.locator('.objekt').count() === 1)

  // --- Ny: bakåt och framåt i webbläsaren ---
  e2e.kolla('sökningen har en egen adress', new URL(page.url()).searchParams.get('q') === 'gamma')
  await page.goBack()
  await page.waitForSelector('#lage:has-text("Granskning")')
  e2e.kolla('Bakåt lämnar sökningen och tömmer sökfältet',
    await page.inputValue('#sok') === '' && await page.locator('.objekt').count() === 5)
  await page.goForward()
  await page.waitForSelector('#lage:has-text("Sökresultat")')
  e2e.kolla('Framåt återställer sökningen', await page.inputValue('#sok') === 'gamma')
  await page.fill('#sok', '')
  await page.waitForSelector('#lage:has-text("Granskning")')
  await page.click('.objekt-namn:has-text("Undermapp")')
  await page.waitForSelector('#lage:has-text("Undermapp")')
  await page.click('[data-vy="senaste"]')
  await page.waitForSelector('#lage:has-text("Senaste")')
  e2e.kolla('vyn Senaste har en egen adress', new URL(page.url()).searchParams.get('vy') === 'senaste')
  await page.reload()
  await page.waitForSelector('.objekt')
  e2e.kolla('omladdning stannar i vyn', await page.textContent('#lage') === 'Senaste' &&
    await page.locator('.nav-val.aktiv').getAttribute('data-vy') === 'senaste')
  await page.goBack()
  await page.waitForSelector('#lage:has-text("Undermapp")')
  await page.goBack()
  await page.waitForSelector('#lage:has-text("Granskning")')
  e2e.kolla('Bakåt går mapp för mapp', await page.locator('#brot .brot-knapp').count() === 2)
  await page.goForward()
  await page.waitForSelector('#lage:has-text("Undermapp")')
  e2e.kolla('Framåt går in i mappen igen', new URL(page.url()).searchParams.get('mapp') === under.id)
  await page.goBack()
  await page.waitForSelector('#lage:has-text("Granskning")')
  await page.goto(`${bas}/drive?mapp=00000000-0000-4000-8000-000000000000`)
  await page.waitForSelector('#lage:has-text("Start")')
  e2e.kolla('en adress till en borttagen mapp leder till Start', !new URL(page.url()).search)
  await page.goto(`${bas}/drive?mapp=${mapp.id}`)
  await page.waitForSelector('.objekt-namn:has-text("alfa.txt")')
  await page.selectOption('#sortering', 'namn')

  // --- Ny: bläddra i förhandsvisningen, och fel: ljudet spelade vidare ---
  await page.locator('.objekt', { hasText: 'alfa.txt' }).focus()
  await page.keyboard.press(' ')
  await page.waitForSelector('#forhandsvisning[open] .forhands-text')
  e2e.kolla('mellanslag förhandsvisar den markerade raden',
    await page.textContent('#forhands-titel') === 'alfa.txt' && await page.textContent('#forhands-plats') === '1 av 4')
  await page.keyboard.press('ArrowRight')
  await page.waitForSelector('#forhandsvisning .forhands-ljud')
  e2e.kolla('högerpil visar nästa fil', await page.textContent('#forhands-titel') === 'beta.wav' &&
    await page.textContent('#forhands-plats') === '2 av 4')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('#forhands-titel').textContent === 'gamma 2.txt')
  e2e.kolla('bläddringen stannar på sista filen', await page.textContent('#forhands-plats') === '4 av 4' &&
    await page.getAttribute('#forhands-nasta', 'aria-disabled') === 'true')
  await page.keyboard.press('ArrowLeft')
  await page.waitForFunction(() => document.querySelector('#forhands-titel').textContent === 'Bildspel')
  e2e.kolla('vänsterpil går tillbaka även från sista filen', await page.isVisible('#forhands-oppna'))
  await page.click('#forhands-fore')
  await page.waitForSelector('#forhandsvisning .forhands-ljud')
  await page.evaluate(() => {
    window.__ljud = document.querySelector('.forhands-ljud')
    window.__ljud.muted = true
    return window.__ljud.play()
  })
  await page.waitForFunction(() => !window.__ljud.paused)
  await page.keyboard.press('Escape')
  await page.waitForSelector('#forhandsvisning:not([open])', { state: 'attached' })
  // open försvinner före close-händelsen som rensar spelaren.
  await page.waitForFunction(() => !window.__ljud.isConnected && window.__ljud.paused)
  e2e.kolla('ljudet tystnar när förhandsvisningen stängs',
    await page.evaluate(() => !window.__ljud.isConnected && document.querySelector('#forhands-innehall').childElementCount === 0))

  // --- Ny: versioner ---
  await radMeny(page, 'alfa.txt', 'versioner')
  await page.waitForSelector('#versionsdialog[open]')
  e2e.kolla('versionsdialogen visar första versionen som aktuell',
    (await page.locator('.version-rubrik').allTextContents()).join('|') === 'Version 1 · aktuell')
  await page.setInputFiles('#versionsfil', { name: 'annat-namn.txt', mimeType: 'text/plain', buffer: Buffer.from('Andra utkastet') })
  await page.waitForSelector('.version-rad[data-version="2"]')
  e2e.kolla('ny version blir aktuell och den gamla finns kvar',
    (await page.locator('.version-rubrik').allTextContents()).join('|') === 'Version 2 · aktuell|Version 1' &&
    (await page.textContent('#versioner-status')).includes('uppladdad'))
  const [gammal] = await Promise.all([
    page.waitForEvent('download'),
    page.click('[aria-label="Ladda ner version 1"]'),
  ])
  e2e.kolla('en äldre version laddas ner med versionsnumret i namnet',
    gammal.suggestedFilename() === 'alfa (version 1).txt' &&
    hash(await readFile(await gammal.path())) === hash(text))
  await page.click('#versionsdialog form button')
  await page.waitForSelector('#versionsdialog:not([open])', { state: 'attached' })
  await page.waitForSelector('.objekt:has-text("alfa.txt") .objekt-meta:has-text("14 B")')
  e2e.kolla('filen behåller sitt namn och visar den nya storleken', true)
  await page.click('.objekt-namn:has-text("alfa.txt")')
  await page.waitForSelector('.forhands-text:has-text("Andra utkastet")')
  await page.keyboard.press('Escape')
  await radMeny(page, 'alfa.txt', 'versioner')
  await page.click('[aria-label="Återställ version 1"]')
  await page.waitForSelector('.version-rad[data-version="3"]')
  e2e.kolla('återställning skapar en ny aktuell version och sparar den ersatta',
    (await page.locator('.version-rubrik').allTextContents()).join('|') === 'Version 3 · aktuell|Version 2')
  await page.route('**/versioner', (route) => route.fulfill({ status: 507, json: { fel: 'Driven har inte plats för en ny version' } }), { times: 1 })
  await page.setInputFiles('#versionsfil', { name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('x') })
  await page.waitForSelector('#versioner-fel:not([hidden])')
  e2e.kolla('avvisad version ger fel i dialogen och ändrar inget',
    (await page.textContent('#versioner-fel')).includes('inte plats') && await page.locator('.version-rad').count() === 2)
  await page.keyboard.press('Escape')
  await page.click('.objekt-namn:has-text("alfa.txt")')
  await page.waitForSelector('.forhands-text:has-text("Hej från Drive")')
  e2e.kolla('den återställda versionen är den som visas', true)
  await page.keyboard.press('Escape')
  e2e.kolla('mappar och ting-dokument saknar Versioner',
    await page.locator('.objekt:has-text("Undermapp") [data-atgard="versioner"]').count() === 0 &&
    await page.locator('.objekt:has-text("Bildspel") [data-atgard="versioner"]').count() === 0)

  // --- Ny: zip med mappar och ting-dokument ---
  await page.click('#brot .brot-knapp:has-text("Drive")')
  await page.waitForSelector('.objekt-namn:has-text("Granskning")')
  const [mappZip] = await Promise.all([
    page.waitForEvent('download'),
    radMeny(page, 'Granskning', 'zip'),
  ])
  const zipNamn = [...lasZip(await readFile(await mappZip.path())).keys()].sort()
  e2e.kolla('en mapp laddas ner som zip med undermappar och ting-dokument',
    mappZip.suggestedFilename() === 'Granskning.zip' &&
    zipNamn.join('|') === 'Granskning/Bildspel.pptx|Granskning/alfa.txt|Granskning/beta.wav|Granskning/gamma 2.txt',
    zipNamn.join('|'))
  await page.waitForSelector('#besked:has-text("4 filer paketerades")')
  e2e.kolla('beskedet säger hur många filer som kom med', true)
  await page.locator('.objekt', { hasText: 'Granskning' }).locator('.objekt-val').check()
  await page.locator('.objekt', { hasText: 'Möte' }).locator('.objekt-val').check()
  const [blandat] = await Promise.all([page.waitForEvent('download'), page.click('#bulk-zip')])
  const blandadeNamn = [...lasZip(await readFile(await blandat.path())).keys()]
  e2e.kolla('ett blandat urval tar med både mappen och dokumentet',
    blandadeNamn.includes('Möte.docx') && blandadeNamn.includes('Granskning/alfa.txt') && blandadeNamn.length === 5,
    blandadeNamn.join('|'))
  await page.click('#bulk-rensa')
  await page.route('**/api/drive/zip', (route) => route.fulfill({ status: 413, json: { fel: 'Urvalet är för stort för att paketeras' } }), { times: 1 })
  await radMeny(page, 'Granskning', 'zip')
  await page.waitForSelector('#besked:has-text("för stort")')
  e2e.kolla('ett för stort urval förklaras i stället för ett allmänt fel', true)

  // --- Ny: flytta flera markerade ---
  await page.click('.objekt-namn:has-text("Granskning")')
  await page.waitForSelector('.objekt-namn:has-text("alfa.txt")')
  await page.locator('.objekt', { hasText: 'alfa.txt' }).locator('.objekt-val').check()
  await page.locator('.objekt', { hasText: 'gamma 2.txt' }).locator('.objekt-val').check()
  await page.locator('.objekt', { hasText: 'Undermapp' }).locator('.objekt-val').check()
  await page.click('#bulk-flytta')
  await page.waitForSelector('#flyttadialog[open]')
  const mål = (await page.locator('#flytta-mal option').allTextContents()).map((namn) => namn.trim())
  e2e.kolla('flytt av flera erbjuder inte de markerade mapparna som mål',
    await page.textContent('#flytta-rubrik') === 'Flytta 3 objekt' && !mål.includes('Undermapp') && mål.includes('Granskning'),
    mål.join('|'))
  await page.keyboard.press('Escape')
  await page.locator('.objekt', { hasText: 'Undermapp' }).locator('.objekt-val').uncheck()
  await page.click('#bulk-flytta')
  await page.selectOption('#flytta-mal', under.id)
  await page.click('#flytta-form button[value="ok"]')
  await page.waitForSelector('#besked:has-text("2 objekt flyttades")')
  await page.waitForSelector('.objekt-namn:has-text("alfa.txt")', { state: 'detached' })
  e2e.kolla('de markerade filerna flyttas och markeringen släpps',
    await page.locator('.objekt').count() === 3 && await page.isHidden('#bulk'))
  await page.click('.objekt-namn:has-text("Undermapp")')
  await page.waitForSelector('.objekt-namn:has-text("gamma 2.txt")')
  e2e.kolla('filerna finns i målmappen', await page.locator('.objekt').count() === 2)

  // --- Fel: innehållet i en kastad mapp låg kvar i sökningen ---
  const delad = (await api(page, `/api/drive/sok?q=gamma`)).data.objekt[0]
  const länk = (await api(page, `/api/drive/objekt/${delad.id}/dela/lank`, jsonPost({}))).data.objekt.delning.lank.token
  await page.click('#brot .brot-knapp:has-text("Granskning")')
  await radMeny(page, 'Undermapp', 'ta-bort')
  await page.click('#bekraftelsedialog button[value="ok"]')
  await page.waitForSelector('.objekt-namn:has-text("Undermapp")', { state: 'detached' })
  await page.fill('#sok', 'gamma')
  await page.waitForSelector('#tomt-rubrik:has-text("Inga träffar")')
  e2e.kolla('filer i en kastad mapp syns inte i sökningen', await page.locator('.objekt').count() === 0)
  e2e.kolla('delningslänken till en fil i en kastad mapp slutar fungera',
    (await api(page, `/api/dela/${länk}`)).status === 404)
  await page.fill('#sok', '')
  await page.waitForSelector('#lage:has-text("Granskning")')
  await page.click('#papperskorg-knapp')
  await page.click('.papperskorg-rad:has-text("Undermapp") button:has-text("Återställ")')
  await page.waitForFunction(() => !document.querySelector('.papperskorg-rad'))
  await page.keyboard.press('Escape')
  await page.waitForSelector('.objekt-namn:has-text("Undermapp")')
  e2e.kolla('återställning från papperskorgen stannar i den öppna mappen',
    await page.textContent('#lage') === 'Granskning' && (await api(page, `/api/dela/${länk}`)).status === 200)

  // --- Uppladdning från en sökning säger var filen hamnade ---
  await page.fill('#sok', 'beta')
  await page.waitForSelector('#lage:has-text("Sökresultat")')
  const uppladdad = page.waitForRequest('**/api/drive/filer?*')
  await page.setInputFiles('#filvaljare', { name: 'från-sökning.txt', mimeType: 'text/plain', buffer: text })
  e2e.kolla('en fil som laddas upp från en sökning hamnar i Start, inte i en mapp som inte syns',
    !new URL((await uppladdad).url()).searchParams.has('foralder'))
  await page.waitForSelector('#besked:has-text("laddades upp till Start")')
  e2e.kolla('beskedet säger var filen hamnade och sökningen ligger kvar', await page.textContent('#lage') === 'Sökresultat')
  await page.fill('#sok', '')
  await page.waitForSelector('#lage:has-text("Granskning")')

  // --- Radera för alltid säger vad som följer med ---
  const kastas = (await api(page, '/api/drive/mappar', jsonPost({ namn: 'Kastas' }))).data
  const bild = (await api(page, `/api/drive/filer?namn=bild.png&foralder=${kastas.id}`, { method: 'POST', body: 'bild' })).data
  await api(page, '/api/dokument', jsonPost({ titel: 'Översikt 🌲', block: [{ typ: 'bild', fil: bild.id }] }))
  await api(page, `/api/drive/objekt/${kastas.id}`, { method: 'DELETE' })
  await page.click('#papperskorg-knapp')
  await page.click('.papperskorg-rad:has-text("Kastas") button:has-text("Radera för alltid")')
  await page.waitForSelector('#bekraftelsedialog[open]')
  e2e.kolla('bild i kastad mapp visar var den används', (await page.textContent('#bekraftelsedialog')).includes('Skrivaren – Översikt 🌲'))
  e2e.kolla('radering av en mapp för alltid nämner innehållet',
    (await page.textContent('#bekraftelsedialog')).includes('allt i mappen'))
  await page.click('#bekraftelsedialog button[value="ok"]')
  await page.waitForSelector('.papperskorg-rad:has-text("Kastas")', { state: 'detached' })
  await page.keyboard.press('Escape')

  // --- Skärmläsare: stjärnan namnger filen och säger sitt läge ---
  const stjärna = page.locator('.objekt', { hasText: 'beta.wav' }).locator('.objekt-stjarna')
  const före = [await stjärna.getAttribute('aria-label'), await stjärna.getAttribute('aria-pressed')]
  await stjärna.click()
  await page.waitForSelector('.objekt:has-text("beta.wav") .objekt-stjarna[aria-pressed="true"]')
  e2e.kolla('stjärnknappen har filens namn och läge för skärmläsare',
    före.join('|') === 'Stjärnmärk beta.wav|false')
  await page.goto(`${bas}/drive?vy=stjarnmarkta`)
  await page.waitForSelector('.objekt-namn:has-text("beta.wav")')
  await page.locator('.objekt-stjarna').click()
  await page.waitForSelector('#tomt-rubrik:has-text("Inga stjärnmärkta")')
  e2e.kolla('stjärnmärkta har en egen adress och töms när stjärnan tas bort', true)
  await page.goBack()
  await page.waitForSelector('#lage:has-text("Granskning")')

  // --- Fel: stjärna och meny låg ovanpå varandra i rutnätet ---
  await page.click('#vaxla-lage')
  const överlapp = await page.locator('.objekt').first().evaluate((rad) => {
    const a = rad.querySelector('.objekt-stjarna').getBoundingClientRect()
    const b = rad.querySelector('.radmeny summary').getBoundingClientRect()
    return a.right > b.left && b.right > a.left && a.bottom > b.top && b.bottom > a.top
  })
  e2e.kolla('stjärnan och menyn överlappar inte i rutnätet', !överlapp)
  await page.click('#vaxla-lage')

  // --- Fel: delningssidans text ("det här presentationet") ---
  const pres = (await api(page, '/api/drive/sok?q=Bildspel')).data.objekt[0]
  const presLänk = (await api(page, `/api/drive/objekt/${pres.id}/dela/lank`, jsonPost({}))).data.objekt.delning.lank.token
  const gäst = await e2e.nySida(browser, { viewport: { width: 390, height: 844 } })
  await gäst.page.goto(`${bas}/dela/${presLänk}`)
  await gäst.page.waitForSelector('#innehall:not([hidden])')
  e2e.kolla('delningssidan böjer orden rätt',
    (await gäst.page.textContent('#begransning')).includes('den här presentationen') &&
    (await gäst.page.textContent('#meta')).startsWith('Delad presentation') &&
    (await gäst.page.title()).startsWith('Bildspel'),
    await gäst.page.textContent('#begransning'))
  e2e.kolla('inloggningslänken på delningssidan har texten mitt i knappen', await gäst.page.locator('#logga-in-lank').evaluate((a) => {
    const ruta = a.getBoundingClientRect()
    const område = document.createRange()
    område.selectNodeContents(a)
    const text = område.getBoundingClientRect()
    return Math.abs((text.top + text.bottom) / 2 - (ruta.top + ruta.bottom) / 2) < 3
  }))
  await gäst.kontext.close()

  // --- Alla tio teman, telefon och skrivbord, ljust och mörkt ---
  let sämst = { värde: Infinity, var: '' }
  let lägen = 0
  const brister = []
  for (const colorScheme of ['light', 'dark']) {
    for (const bredd of [390, 1280]) {
      const kontext = await browser.newContext({ viewport: { width: bredd, height: bredd === 390 ? 844 : 800 }, colorScheme })
      const sida = await kontext.newPage()
      sida.on('pageerror', (fel) => e2e.sidfel.push(fel.message))
      for (const tema of TEMAN) {
        const plats = `${tema} ${bredd} ${colorScheme}`
        await sida.goto(`${bas}/drive?mapp=${mapp.id}`)
        await sida.evaluate((id) => localStorage.setItem('ting-tema', id), tema)
        await sida.reload()
        await sida.waitForSelector('.objekt-namn:has-text("beta.wav")')
        if (await sida.getAttribute('html', 'data-tema') !== tema) brister.push(`${plats}: temat sattes inte`)

        // Radmenyn för sista raden ska rymmas ovanför fönstrets nederkant.
        const sista = sida.locator('.objekt').last()
        await sista.locator('.radmeny summary').click()
        if (!await inomFönstret(sida, '.radmeny[open] .radmeny-lista')) brister.push(`${plats}: radmenyn går utanför fönstret`)
        await sida.keyboard.press('Escape')
        // Samma sak för en mapprad, som i Svartvit har ett eget filter.
        await sida.locator('.objekt[data-slag="mapp"] .radmeny summary').first().click()
        if (!await inomFönstret(sida, '.radmeny[open] .radmeny-lista')) brister.push(`${plats}: mappens radmeny går utanför fönstret`)
        if (bredd === 390) {
          // På telefonen är menyn ett blad över hela bredden, strax ovanför appraden.
          const blad = await sida.locator('.radmeny[open] .radmeny-lista').evaluate((el) => {
            const r = el.getBoundingClientRect()
            return { vänster: r.left, höger: window.innerWidth - r.right, botten: window.innerHeight - r.bottom }
          })
          if (blad.vänster > 12 || blad.höger > 12 || blad.botten < 60 || blad.botten > 90) {
            brister.push(`${plats}: mappens radmeny är inte ett bottenblad (${JSON.stringify(blad)})`)
          }
        }
        for (const selektor of ['.radmeny[open] .radmeny-lista button']) {
          const värde = await kontrast(sida, selektor)
          if (värde < sämst.värde) sämst = { värde, var: `${plats} ${selektor}` }
        }
        await sida.keyboard.press('Escape')

        // Rutnätet: namn och uppgifter ska gå att läsa på kortens yta.
        await sida.click('#vaxla-lage')
        for (const selektor of ['.rutnat .objekt-namn', '.rutnat .objekt-meta']) {
          const värde = await kontrast(sida, selektor)
          if (värde < sämst.värde) sämst = { värde, var: `${plats} ${selektor}` }
        }
        await sida.click('#vaxla-lage')

        await sida.locator('.objekt', { hasText: 'beta.wav' }).locator('.radmeny summary').click()
        await sida.locator('.objekt', { hasText: 'beta.wav' }).locator('[data-atgard="versioner"]').click()
        await sida.waitForSelector('#versionsdialog[open]')
        for (const selektor of ['#versionsdialog', '.version-knappar a', '#versioner-ny']) {
          if (!await inomFönstret(sida, selektor)) brister.push(`${plats}: ${selektor} ryms inte`)
        }
        for (const selektor of ['.version-rubrik', '.version-meta', '.version-knappar a', '#versioner-ny', '.versioner-hjalp']) {
          const värde = await kontrast(sida, selektor)
          if (värde < sämst.värde) sämst = { värde, var: `${plats} ${selektor}` }
        }
        await sida.keyboard.press('Escape')

        await sida.click('.objekt-namn:has-text("beta.wav")')
        await sida.waitForSelector('#forhandsvisning[open]')
        for (const selektor of ['#forhandsvisning', '#forhands-fore', '#forhands-nasta', '#forhandsvisning .dialog-stang']) {
          if (!await inomFönstret(sida, selektor)) brister.push(`${plats}: ${selektor} ryms inte`)
        }
        for (const selektor of ['#forhands-plats', '#forhands-nasta', '#forhands-ladda-ner']) {
          const värde = await kontrast(sida, selektor)
          if (värde < sämst.värde) sämst = { värde, var: `${plats} ${selektor}` }
        }
        await sida.keyboard.press('Escape')

        await sida.locator('.objekt-val').first().check()
        if (!await sida.locator('#bulk-flytta').evaluate((el) => el.getBoundingClientRect().right <= window.innerWidth)) {
          brister.push(`${plats}: Flytta ryms inte i markeringsraden`)
        }
        if (await sida.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) {
          brister.push(`${plats}: sidan rullar i sidled`)
        }
        lägen += 1
      }
      await kontext.close()
    }
  }
  e2e.kolla(`nya funktioner ryms i alla teman och bredder (${lägen} lägen)`, lägen === 40 && brister.length === 0, brister.join(' | '))
  e2e.kolla('text i rutnät, menyer, versioner och bläddring har kontrast minst 4,5 i alla teman',
    sämst.värde >= 4.5, `${sämst.värde.toFixed(2)} i ${sämst.var}`)
}

async function återhämtning(browser) {
  const dataDir = await skapaDataKatalog('ting-drive-fel-')
  const katalog = join(dataDir, 'drive', 'objekt')
  await mkdir(katalog, { recursive: true })
  const skadad = join(katalog, 'trasig.json')
  await writeFile(skadad, '{')
  const server = await startaServer(dataDir)
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } })
    await page.goto(server.bas + '/drive')
    await page.waitForSelector('#tomt:not([hidden])')
    e2e.kolla('trasig metadata ger synlig varning och ligger kvar',
      await page.isVisible('#drive-varning') && await readFile(skadad, 'utf8') === '{')
    await api(page, '/api/drive/mappar', jsonPost({ namn: 'Före' }))
    await page.reload()
    await radMeny(page, 'Före', 'byt-namn')
    const nytt = 'Återställ 🔧'
    await page.fill('#textdialog-falt', nytt)
    // Skrivningen ska misslyckas också som root.
    await rename(katalog, katalog + '-paus')
    const spara = '#textdialog-form button[value="ok"]'
    await page.press('#textdialog-falt', 'Enter')
    await page.waitForSelector('#textdialog-fel', { timeout: 3000 }).catch(() => {})
    await rename(katalog + '-paus', katalog)
    e2e.kolla('felbeskedet beskriver namnfältet', await page.isVisible('#textdialog-falt:focus[aria-describedby="textdialog-fel"]'))
    const lista = (await api(page, '/api/drive')).data.objekt
    e2e.kolla('misslyckat namnbyte syns inte i indexet', lista[0].namn === 'Före' && lista[0].version === 1)
    if (e2e.kolla('namnet kan rättas och sparas igen', await page.isVisible('#textdialog-fel') &&
      await page.inputValue('#textdialog-falt') === nytt)) {
      await page.click(spara)
      await page.getByText(nytt, { exact: true }).waitFor()
      e2e.kolla('nytt försök skriver till disk',
        JSON.parse(await readFile(join(katalog, lista[0].id + '.json'), 'utf8')).namn === nytt)
    }

    await page.evaluate(async () => {
      for (let i = 0; i < 205; i++) {
        const svar = await fetch('/api/drive/filer?namn=Fil%20' + i, { method: 'POST', body: 'Åäö' })
        if (!svar.ok) throw new Error('Kunde inte skapa provfil')
      }
      localStorage.setItem('ting-drive-sortering', 'namn')
    })
    const första = page.waitForResponse('**/api/drive/sok?*')
    await page.goto(server.bas + '/drive?q=Fil')
    const resultat = await (await första).json()
    e2e.kolla('servern skickar 100 av 205 sökträffar', resultat.totalt === 205 && resultat.objekt.length === 100)
    await page.waitForSelector('.objekt')
    if (e2e.kolla('stor katalog bygger bara första sidan', await page.locator('.objekt').count() === 100)) {
      await page.selectOption('#sortering', 'omvant')
      await page.locator('.objekt-namn').first().filter({ hasText: 'Fil 204' }).waitFor()
      await page.reload()
      await page.waitForSelector('.objekt')
      e2e.kolla('omvänd namnordning gäller hela sökningen efter omladdning',
        await page.inputValue('#sortering') === 'omvant' &&
        await page.locator('.objekt-namn').first().textContent() === 'Fil 204')
      await page.selectOption('#sortering', 'namn')
      await page.waitForFunction(() => document.querySelector('.objekt-namn')?.textContent === 'Fil 0')
      await page.locator('.objekt-val').first().check()
      await page.locator('.objekt').last().focus()
      await page.keyboard.press('ArrowDown')
      await page.locator('.objekt:focus').getByText('Fil 100', { exact: true }).waitFor()
      e2e.kolla('pil ned passerar sidgränsen', await page.textContent('.objekt:focus .objekt-namn') === 'Fil 100')
      await page.keyboard.press('ArrowUp')
      await page.locator('.objekt:focus').getByText('Fil 99', { exact: true }).waitFor()
      e2e.kolla('pil upp hittar föregående sida med markering',
        await page.textContent('.objekt:focus .objekt-namn') === 'Fil 99' && await page.locator('.objekt-val').first().isChecked())
      // Ett utbytt objekt ger fortfarande samma antal, men får inte väljas i smyg.
      await page.route('**/api/drive/sok?*markera=1', async route => {
        const { val } = await (await route.fetch()).json()
        const synlig = await page.locator('.objekt').first().getAttribute('data-id')
        val.find(post => post.id === synlig).id = 'ersatt'
        await route.fulfill({ json: { val } })
      }, { times: 1 })
      await page.click('#markera-alla')
      await page.locator('#besked', { hasText: 'Kunde inte markera' }).waitFor({ timeout: 2000 })
      e2e.kolla('utbytt fil avbryter massval och bevarar tidigare val',
        await page.textContent('#bulk-antal') === '1 markerade')
      await page.locator('.objekt').first().focus()
      await page.keyboard.press('Control+a')
      await page.getByText('205 markerade').waitFor()
      await page.click('#vaxla-lage')
      await page.selectOption('#drivesida', '2')
      await page.getByText('Fil 204', { exact: true }).waitFor()
      e2e.kolla('markera alla omfattar sista sidan i rutnät',
        await page.textContent('#bulk-antal') === '205 markerade' && await page.locator('.rutnat .vald').count() === 5)
      await page.click('#drive-sidval')
      e2e.kolla('avmarkera sidan behåller val på övriga sidor',
        await page.textContent('#bulk-antal') === '200 markerade' && await page.locator('.vald.objekt').count() === 0)
      await page.press('#drive-sidval', 'Enter')
      e2e.kolla('markera sidan med tangentbordet väljer de fem igen',
        await page.textContent('#bulk-antal') === '205 markerade' && await page.locator('.objekt-val:checked').count() === 5)
      const brister = []
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 844 })
        for (const colorScheme of ['light', 'dark']) {
          await page.emulateMedia({ colorScheme })
          for (const tema of TEMAN) {
            await page.evaluate(id => document.documentElement.dataset.tema = id, tema)
            await page.click('#drive-forra')
            await page.click('#drive-nasta')
            await page.getByText('Fil 204', { exact: true }).waitFor()
            if (!await page.evaluate(() => [...document.querySelectorAll('#drivesidor > *')].every(el => {
              const ruta = el.getBoundingClientRect()
              return ruta.width > 0 && ruta.left >= 0 && ruta.right <= innerWidth
            })) || await page.inputValue('#drivesida') !== '2') brister.push([width, colorScheme, tema])
          }
        }
      }
      await radMeny(page, 'Fil 204', 'byt-namn')
      await page.fill('#textdialog-falt', 'Annat namn')
      await page.press('#textdialog-falt', 'Enter')
      await page.getByText('204 markerade').waitFor()
      e2e.kolla('fil som lämnat sökningen ingår inte i massvalet', !await page.getByText('Fil 204', { exact: true }).count())
      e2e.kolla('sidvalet ryms och fungerar i alla 40 lägen', !brister.length, JSON.stringify(brister))
    }
    await page.close()
  } finally {
    server.barn.kill()
    await rm(dataDir, { recursive: true, force: true })
  }
}

async function provaOpenDocument(page, bas) {
  for (const [app, typ, format] of [['rita', 'drawing', 'odg'], ['presentation', 'presentation', 'odp']]) {
    const name = 'Ön 🌿.' + format
    const xml = `<office:document-content><office:body><office:${typ}><draw:page>
      <draw:rect svg:x="2cm" svg:y="1cm" svg:width="7cm" svg:height="3cm">
        <text:p>Åland 🌿</text:p>
      </draw:rect></draw:page></office:${typ}></office:body></office:document-content>`
    const fil = { name, mimeType: 'application/zip', buffer: skrivZip(new Map([['content.xml', xml]])) }
    await page.goto(bas + '/drive')
    await page.setInputFiles('#filvaljare', fil)
    await radMeny(page, name, 'oppna-i-ting')
    await page.waitForURL('**/' + app + '?id=*')
    await page.waitForSelector('#duk:has-text("Åland")')
    const url = page.url()
    await page.goto(bas + '/drive')
    await radMeny(page, name, 'oppna-i-ting')
    await page.waitForURL(url)
    e2e.kolla(format + ' från Drive öppnar samma arbetskopia igen', true)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(bas + '/' + app)
    await page.evaluate(() => window.valjTema('svartvit'))
    const [val] = await Promise.all([page.waitForEvent('filechooser'), page.click('#startvy [data-kommando="importera"]')])
    await val.setFiles(fil)
    await page.waitForURL('**/' + app + '?id=*')
    await page.reload()
    await page.waitForSelector('#duk:has-text("Åland")')
    e2e.kolla(format + ' via mobilens filval finns kvar efter omladdning', page.url() !== url)
    if (app === 'presentation') {
      await page.route('**/api/presentationer/*', route => route.fulfill({ status: 200, body: '{' }), { times: 1 })
      await page.reload()
      await page.locator('#besked').filter({ hasText: 'Kunde inte läsa presentationen' }).waitFor({ timeout: 5000 })
      e2e.kolla('avbruten filhämtning visar presentationslistan och ett besked', await page.isVisible('#startvy'))
    }
    await page.setViewportSize({ width: 1280, height: 800 })
  }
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
    await återhämtning(browser)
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

    await granskning(browser, server, { text })
    await provaOpenDocument(page, server.bas)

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
