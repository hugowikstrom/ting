// Bygger jämförelsefilmen för presentationerna: ting, LibreOffice Impress
// och en tydligt märkt Google Slides-panel.
//
//   npm run film:presentation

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

const SOURCE = join(ROT, 'tests/fixtures/pptx/former.pptx')
const UT = join(ROT, 'web/filmer/ting-presentation-impress.mp4')

async function main() {
  const dataDir = await skapaDataKatalog('ting-film-presentation-')
  const arbete = await mkdtemp(join(tmpdir(), 'ting-film-pres-'))
  const server = await startaServer(dataDir)
  const xvfb = await startaXvfb()

  try {
    const buffer = await readFile(SOURCE)
    const svar = await fetch(`${server.bas}/api/presentationer/import?namn=former.pptx`, {
      method: 'POST',
      body: buffer,
    })
    if (!svar.ok) throw new Error(`import ${svar.status}`)
    const presentation = await svar.json()

    const app = join(arbete, 'ting.mp4')
    await spelaInApp({
      bas: server.bas,
      stig: `/presentation?id=${presentation.id}`,
      sekunder: 18,
      utfil: app,
      handlingar: async (page) => {
        await page.waitForSelector('#duk .p-element')
        await page.waitForTimeout(1000)
        await page.locator('#duk .p-element').first().click()
        await page.waitForTimeout(1200)
        const ruta = page.locator('#duk .p-element').nth(1)
        const box = await ruta.boundingBox()
        if (box) {
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
          await page.mouse.down()
          await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 30, { steps: 8 })
          await page.mouse.up()
        }
        await page.waitForTimeout(900)
        await page.click('#verktygsrad [data-kommando="presentera"]')
        await page.waitForSelector('.presentation-visning')
        await page.waitForTimeout(1300)
        await page.keyboard.press('Escape')
        await page.waitForTimeout(900)
        await page.locator('#duk .p-element').first().click()
      },
    })

    const lo = join(arbete, 'libreoffice.mp4')
    await spelaInLibreOffice({
      fil: SOURCE,
      app: 'impress',
      display: xvfb.display,
      sekunder: 18,
      utfil: lo,
    })

    const google = join(arbete, 'google.mp4')
    await skapaPlatshållare({
      utfil: google,
      rubrik: 'Google Slides',
      undertext: 'kräver inloggning — ingen offentlig fil användes',
      sekunder: 18,
    })

    await komponeraFilm({
      paneler: [
        { fil: app, etikett: 'ting' },
        { fil: lo, etikett: 'LibreOffice Impress' },
        { fil: google, etikett: 'Google Slides (ej med)' },
      ],
      utfil: UT,
      titel: 'Presentationer i ting',
      undertext: 'Samma PPTX i tre miljöer',
      fotnot: 'Google-panelen kräver inloggning. Jämförelsen är ting mot LibreOffice Impress.',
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
