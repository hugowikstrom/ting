// Visuell jämförelse av presentationerna mot LibreOffice Impress: varje bild
// skärmdumpas från duken och jämförs med Impress PDF-rendering via SSIM.
//
//   npm run jamfor:presentation-visuell
//   node scripts/jamfor-presentation-visuell.mjs --antal=10 --krav

import { copyFile, mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { basename, join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  ROT,
  argument,
  ärSatt,
  dagensDatum,
  samlaFiler,
  skrivRapport,
} from './jamfor-gemensam.mjs'
import { skapaDataKatalog, skapaWebbläsare, startaServer } from './e2e/hjalp.mjs'
import {
  konverteraTillPdf,
  jämförSidor,
  pdfTillPng,
} from './visuell/hjalp.mjs'

const antal = Number(argument('antal', '0'))
const katalog = argument('katalog', '/home/hugo/pecka-drive')
const kräv = ärSatt('krav')
const krävLibreOffice = ärSatt('krav-libreoffice')

function harSoffice() {
  return spawnSync('soffice', ['--version'], { encoding: 'utf8' }).status === 0
}

async function väljFiler() {
  const fixtures = []
  for (const fil of (await readdir(join(ROT, 'tests/fixtures/pptx'))).sort()) {
    if (fil.endsWith('.pptx')) fixtures.push(join(ROT, 'tests/fixtures/pptx', fil))
  }
  if (antal > 0) {
    const urval = await samlaFiler({ katalog, ändelser: ['.pptx'], antal })
    return [...fixtures, ...urval.valda.map((post) => post.fil)]
  }
  return fixtures
}

async function skärmdumpaBilder(page, mapp, storlek) {
  const antalSlides = await page.locator('.slid').count()
  if (!antalSlides) return []
  await page.locator('.slid').first().click()
  await page.waitForTimeout(80)
  await page.evaluate(({ bredd, hojd }) => {
    document.querySelector('.topprad')?.style.setProperty('display', 'none')
    document.querySelector('#verktygsrad')?.style.setProperty('display', 'none')
    document.querySelector('.slidpanel')?.style.setProperty('display', 'none')
    document.querySelector('.anteckningspanel')?.style.setProperty('display', 'none')
    document.querySelector('.konflikt')?.style.setProperty('display', 'none')
    const ram = document.querySelector('#dukram')
    ram.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;display:flex;align-items:flex-start;justify-content:flex-start;padding:0;overflow:visible;background:#fff;border:0'
    const duk = document.querySelector('#duk')
    duk.style.zoom = '1'
    duk.style.width = `${bredd}px`
    duk.style.height = `${hojd}px`
  }, storlek)

  const filer = []
  for (let i = 0; i < antalSlides; i += 1) {
    await page.evaluate(() => {
      const duk = document.querySelector('#duk')
      duk.style.zoom = '1'
    })
    const fil = join(mapp, `bild-${i + 1}.png`)
    await page.locator('#duk').screenshot({ path: fil })
    filer.push(fil)
    if (i + 1 < antalSlides) {
      await page.keyboard.press('PageDown')
      await page.waitForTimeout(120)
    }
  }
  return filer
}

async function main() {
  if (!harSoffice()) {
    const meddelande = 'LibreOffice saknas'
    if (krävLibreOffice) {
      console.error(meddelande)
      process.exitCode = 1
      return
    }
    console.log(`${meddelande} — hoppar över.`)
    return
  }

  const filer = await väljFiler()
  const dataDir = await skapaDataKatalog('ting-visuell-presentation-')
  const arbete = await mkdtemp(join(tmpdir(), 'ting-visuell-pres-'))
  const profil = join(arbete, 'profil')
  const server = await startaServer(dataDir)
  const browser = await skapaWebbläsare()
  const kontext = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    deviceScaleFactor: 1,
  })
  const page = await kontext.newPage()

  const perFil = []
  const avvikelser = []
  const alla = []

  try {
    for (const [index, fil] of filer.entries()) {
      const namn = basename(fil)
      const mapp = join(arbete, `fil-${index}`)
      const { mkdir } = await import('node:fs/promises')
      await mkdir(mapp, { recursive: true })
      try {
        const buffer = await readFile(fil)
        const importerad = await fetch(
          `${server.bas}/api/presentationer/import?namn=${encodeURIComponent(namn)}`,
          { method: 'POST', body: buffer },
        )
        if (!importerad.ok) throw new Error(`import ${importerad.status}`)
        const presentation = await importerad.json()

        await page.goto(`${server.bas}/presentation?id=${presentation.id}`)
        await page.waitForSelector('#duk .p-element')
        await page.waitForTimeout(250)
        const storlek = {
          bredd: presentation.storlek.bredd,
          höjd: presentation.storlek.hojd,
        }
        const våra = await skärmdumpaBilder(page, mapp, storlek)

        const original = join(mapp, 'original.pptx')
        await copyFile(fil, original)
        const loPdf = konverteraTillPdf(original, mapp, profil)
        const deras = await pdfTillPng(loPdf, join(mapp, 'lo'), 'sida')
        const resultat = await jämförSidor(våra, deras, {
          bredd: storlek.bredd,
          höjd: storlek.höjd,
          mapp,
        })
        const ssimVärden = resultat.sidor.map((sida) => sida.ssim)
        const minSsim = ssimVärden.length ? Math.min(...ssimVärden) : 0
        const snitt = ssimVärden.length
          ? ssimVärden.reduce((summa, värde) => summa + värde, 0) / ssimVärden.length
          : 0
        perFil.push({
          fil: namn,
          sidor: resultat.sidaAntal,
          minSsim: Number(minSsim.toFixed(4)),
          snittSsim: Number(snitt.toFixed(4)),
          detaljer: resultat.sidor,
        })
        alla.push({ ...perFil.at(-1), fixture: fil.includes('/tests/fixtures/') })

        const gräns = fil.includes('/tests/fixtures/') ? 0.90 : 0.85
        if (minSsim < gräns) {
          avvikelser.push({
            klass: 'visuell',
            fil: namn,
            beskrivning: `SSIM ${minSsim.toFixed(3)} under ${gräns}`,
          })
        }
        console.log(
          `✔ ${namn}: min ${minSsim.toFixed(3)}, snitt ${snitt.toFixed(3)} (${resultat.sidor.length} bilder)`,
        )
      } catch (fel) {
        perFil.push({ fil: namn, fel: fel.message })
        avvikelser.push({ klass: 'fel', fil: namn, beskrivning: fel.message })
        console.log(`✖ ${namn}: ${fel.message}`)
      } finally {
        await rm(mapp, { recursive: true, force: true })
      }
    }
  } finally {
    await browser.close()
    await server.barn.kill('SIGTERM')
    await rm(arbete, { recursive: true, force: true })
    await rm(dataDir, { recursive: true, force: true })
  }

  const fixtures = alla.filter((post) => post.fixture)
  const sammanfattning = {
    katalog,
    antalFiler: filer.length,
    fixtures: fixtures.length,
    fixtureMinSsim: fixtures.length
      ? Number(Math.min(...fixtures.map((post) => post.minSsim)).toFixed(4))
      : 0,
    fixtureSnittSsim: fixtures.length
      ? Number(
        (fixtures.reduce((summa, post) => summa + post.snittSsim, 0) / fixtures.length).toFixed(4),
      )
      : 0,
    kändaBegränsningar: [
      'Duken renderas av webbläsaren, Impress via PDF — typsnitt och kantutjämning skiljer.',
      'Grupper, diagram och SmartArt saknas i båda flödena.',
    ],
  }
  const rapport = await skrivRapport({
    app: 'presentation-visuell',
    datum: dagensDatum(),
    perFil,
    sammanfattning,
    avvikelser,
  })
  console.log(`\nFixtures: min ${sammanfattning.fixtureMinSsim}, snitt ${sammanfattning.fixtureSnittSsim}`)
  console.log(`Rapport: ${rapport}`)
  if (kräv && sammanfattning.fixtureMinSsim < 0.90) process.exitCode = 1
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
