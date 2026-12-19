// Visuell jämförelse av skrivaren mot LibreOffice Writer: vår A4-sida
// renderas via Playwright till PDF, Writer-versionen via soffice, och varje
// sida jämförs med SSIM och medelavvikelse.
//
//   npm run jamfor:dokument-visuell
//   node scripts/jamfor-dokument-visuell.mjs --antal=10 --krav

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
import {
  skapaDataKatalog,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'
import {
  konverteraTillPdf,
  jämförSidor,
  pdfTillPng,
  sidor as pdfSidor,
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
  for (const fil of (await readdir(join(ROT, 'tests/fixtures/docx'))).sort()) {
    if (fil.endsWith('.docx')) fixtures.push(join(ROT, 'tests/fixtures/docx', fil))
  }
  if (antal > 0) {
    const urval = await samlaFiler({ katalog, ändelser: ['.docx'], antal })
    return [...fixtures, ...urval.valda.map((post) => post.fil)]
  }
  return fixtures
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
  const dataDir = await skapaDataKatalog('ting-visuell-dokument-')
  const arbete = await mkdtemp(join(tmpdir(), 'ting-visuell-dok-'))
  const profil = join(arbete, 'profil')
  const server = await startaServer(dataDir)
  const browser = await skapaWebbläsare()
  const { page } = { page: await (await browser.newContext({
    viewport: { width: 1400, height: 1200 },
    deviceScaleFactor: 1,
  })).newPage() }

  const perFil = []
  const avvikelser = []
  const alla = []

  try {
    for (const [index, fil] of filer.entries()) {
      const namn = basename(fil)
      const mapp = join(arbete, `fil-${index}`)
      await mkdirOm(mapp)
      try {
        const buffer = await readFile(fil)
        const importerad = await fetch(
          `${server.bas}/api/dokument/import?namn=${encodeURIComponent(namn)}`,
          { method: 'POST', body: buffer },
        )
        if (!importerad.ok) throw new Error(`import ${importerad.status}`)
        const dok = await importerad.json()

        await page.goto(`${server.bas}/dokument?id=${dok.id}`)
        await page.waitForSelector('.dok-stycke, .dok-rubrik, .dok-tabell')
        await page.waitForTimeout(300)
        await page.emulateMedia({ media: 'print' })

        const breddPx = Math.round((dok.sida.bredd / 72) * 96)
        const hojdPx = Math.round((dok.sida.hojd / 72) * 96)
        const vårPdf = join(mapp, 'var.pdf')
        await page.pdf({
          path: vårPdf,
          width: `${dok.sida.bredd / 72}in`,
          height: `${dok.sida.hojd / 72}in`,
          margin: { top: '0', right: '0', bottom: '0', left: '0' },
          printBackground: true,
        })
        await page.emulateMedia({ media: 'screen' })

        const original = join(mapp, 'original.docx')
        await copyFile(fil, original)
        const loPdf = konverteraTillPdf(original, mapp, profil)

        const våraSidor = await pdfTillPng(vårPdf, join(mapp, 'var'), 'sida')
        const loSidor = await pdfTillPng(loPdf, join(mapp, 'lo'), 'sida')
        const resultat = await jämförSidor(våraSidor, loSidor, {
          bredd: breddPx,
          höjd: hojdPx,
          mapp,
        })
        const ssimVärden = resultat.sidor.map((sida) => sida.ssim)
        const minSsim = ssimVärden.length ? Math.min(...ssimVärden) : 0
        const snittSsim = ssimVärden.length
          ? ssimVärden.reduce((summa, värde) => summa + värde, 0) / ssimVärden.length
          : 0

        const post = {
          fil: namn,
          sidor: resultat.sidaAntal,
          minSsim: Number(minSsim.toFixed(4)),
          snittSsim: Number(snittSsim.toFixed(4)),
          detaljer: resultat.sidor,
        }
        perFil.push(post)
        alla.push({ ...post, fixture: fil.includes('/tests/fixtures/') })

        const gräns = fil.includes('/tests/fixtures/') ? 0.95 : 0.85
        if (minSsim < gräns) {
          avvikelser.push({
            klass: 'visuell',
            fil: namn,
            beskrivning: `SSIM ${minSsim.toFixed(3)} under ${gräns}`,
          })
        }
        console.log(
          `✔ ${namn}: min ${minSsim.toFixed(3)}, snitt ${snittSsim.toFixed(3)} (${resultat.sidor.length} sidor)`,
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
      'Vår sida renderas av webbläsaren, Writer av LibreOffice — typsnitt och radbrytning kan skilja.',
      'Sidbrytning och avsnitt med olika orientering är blockbaserad i ting.',
      'Bilder i dokumentet måste finnas i Drive för att synas i vår rendering.',
    ],
  }
  const rapport = await skrivRapport({
    app: 'dokument-visuell',
    datum: dagensDatum(),
    perFil,
    sammanfattning,
    avvikelser,
  })
  console.log(`\nFixtures: min ${sammanfattning.fixtureMinSsim}, snitt ${sammanfattning.fixtureSnittSsim}`)
  console.log(`Rapport: ${rapport}`)

  if (kräv && sammanfattning.fixtureMinSsim < 0.95) process.exitCode = 1
}

async function mkdirOm(mapp) {
  const { mkdir } = await import('node:fs/promises')
  await mkdir(mapp, { recursive: true })
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
