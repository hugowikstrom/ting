// Bygger jämförelsefilmen för skrivaren: ting, LibreOffice Writer och en
// tydligt märkt Google-panel (Google Docs kräver inloggning, ingen offentlig
// fil används).
//
//   npm run film:dokument

import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { ROT } from './jamfor-gemensam.mjs'
import { skapaDataKatalog, startaServer } from './e2e/hjalp.mjs'
import {
  startaXvfb,
  spelaInApp,
  spelaInLibreOffice,
  skapaPlatshållare,
  komponeraFilm,
} from './film/hjalp.mjs'

const SOURCE = join(ROT, 'tests/fixtures/docx/formatering.docx')
const UT = join(ROT, 'web/filmer/ting-dokument-writer.mp4')

async function main() {
  const dataDir = await skapaDataKatalog('ting-film-dokument-')
  const arbete = await mkdtemp(join(tmpdir(), 'ting-film-dok-'))
  const server = await startaServer(dataDir)
  const xvfb = await startaXvfb()

  try {
    const buffer = await readFile(SOURCE)
    const svar = await fetch(`${server.bas}/api/dokument/import?namn=formatering.docx`, {
      method: 'POST',
      body: buffer,
    })
    if (!svar.ok) throw new Error(`import ${svar.status}`)
    const dok = await svar.json()

    const app = join(arbete, 'ting.mp4')
    await spelaInApp({
      bas: server.bas,
      stig: `/dokument?id=${dok.id}`,
      sekunder: 18,
      utfil: app,
      handlingar: async (page) => {
        await page.waitForSelector('.dok-rubrik, .dok-stycke')
        await page.waitForTimeout(1000)
        await page.locator('.dok-rubrik').first().click()
        await page.waitForTimeout(1300)
        await page.locator('.dok-stycke').first().click()
        await page.waitForTimeout(1100)
        await page.mouse.wheel(0, 320)
        await page.waitForTimeout(1300)
        await page.mouse.wheel(0, -320)
        await page.waitForTimeout(900)
        await page.locator('.dok-stycke').nth(1).click()
        await page.waitForTimeout(1200)
      },
    })

    const lo = join(arbete, 'libreoffice.mp4')
    await spelaInLibreOffice({
      fil: SOURCE,
      app: 'writer',
      display: xvfb.display,
      sekunder: 18,
      utfil: lo,
    })

    const google = join(arbete, 'google.mp4')
    await skapaPlatshållare({
      utfil: google,
      rubrik: 'Google Docs',
      undertext: 'kräver inloggning — ingen offentlig fil användes',
      sekunder: 18,
    })

    await komponeraFilm({
      paneler: [
        { fil: app, etikett: 'ting' },
        { fil: lo, etikett: 'LibreOffice Writer' },
        { fil: google, etikett: 'Google Docs (ej med)' },
      ],
      utfil: UT,
      titel: 'Dokument i ting',
      undertext: 'Samma DOCX i tre miljöer',
      fotnot: 'Google-panelen kräver inloggning. Jämförelsen är ting mot LibreOffice Writer.',
    })
    console.log(`Film: ${UT}`)
  } finally {
    xvfb.stop()
    server.barn.kill('SIGTERM')
    await rm(arbete, { recursive: true, force: true })
    await rm(dataDir, { recursive: true, force: true })
  }
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
