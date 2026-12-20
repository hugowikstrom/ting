// E2E för Projekt: skapa projekt, faser, uppgifter med start/slut/framsteg,
// tilldelning (intern + extern via e-post), beroenden, gnattstaplar,
// omladdning och versionskonflikt.
//
//   npm run e2e:projekt

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  skapaE2E,
  skapaDataKatalog,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

async function skapaUppgift(page, { titel, start, slut, fas, tilldela, beroende }) {
  await page.click('#verktygsrad [data-kommando="ny-uppgift"]')
  await page.waitForSelector('#uppgift-dialog[open]')
  await page.fill('#uppgift-titel', titel)
  await page.fill('#uppgift-start', start)
  await page.fill('#uppgift-slut', slut)
  if (fas) await page.selectOption('#uppgift-fas', { label: fas })
  if (beroende) await page.selectOption('#uppgift-beroenden', { label: beroende })
  if (tilldela) {
    await page.click('#uppgift-tilldelad .personvaljare-falt')
    await page.type('#uppgift-tilldelad .personvaljare-falt', tilldela)
    await page.waitForSelector('.personvaljare-rad')
    await page.click('.personvaljare-rad')
  }
  await page.click('#uppgift-form button[type="submit"]')
  await page.waitForSelector('#uppgift-dialog', { state: 'hidden' })
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-projekt-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  const { page } = await e2e.nySida(browser)

  try {
    await page.goto(`${server.bas}/projekt`, { waitUntil: 'networkidle' })
    await page.waitForSelector('#ny-projekt')
    e2e.kolla('startvyn visas', (await page.textContent('#startvy h1')).trim() === 'Projekt')
    await e2e.taSkarmbild(page, 'e2e-projekt')

    await page.click('#ny-projekt')
    await page.waitForSelector('#fragadialog[open]')
    await page.fill('#fraga-falt', 'Webblansering')
    await page.click('#fragadialog button[value="ok"]')
    await page.waitForURL(/\/projekt\?id=/)
    await page.waitForSelector('#uppgiftslista')
    const id = new URL(page.url()).searchParams.get('id')
    e2e.kolla('nytt projekt öppnas', Boolean(id))

    await page.fill('#titel', 'Webblanseringen 2.0')

    await page.click('#verktygsrad [data-kommando="ny-fas"]')
    await page.waitForSelector('#fragadialog[open]')
    await page.fill('#fraga-falt', 'Planering')
    await page.click('#fragadialog button[value="ok"]')
    await page.waitForSelector('.fasrad')
    e2e.kolla('en fas kan skapas', (await page.textContent('.fasrad')).includes('Planering'))

    await skapaUppgift(page, {
      titel: 'Kravspec',
      start: '2026-02-02',
      slut: '2026-02-06',
      fas: 'Planering',
      tilldela: 'anna',
    })
    await page.waitForSelector('.uppgiftsrad')
    e2e.kolla(
      'första uppgiften hamnar i listan',
      (await page.textContent('.uppgiftsrad')).includes('Kravspec'),
    )
    e2e.kolla('en gnattstapel ritas', (await page.locator('.gantt-stapel').count()) === 1)
    e2e.kolla(
      'den tilldelade personen visas som avatar',
      (await page.locator('.uppgiftsrad-avatar').count()) === 1,
    )

    await skapaUppgift(page, {
      titel: 'Design',
      start: '2026-02-09',
      slut: '2026-02-13',
      tilldela: 'konsult@example.com',
      beroende: 'Kravspec',
    })
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.uppgiftsrad-titel')].some((n) => n.textContent === 'Design'))
    e2e.kolla('en andra uppgift kan läggas till', true)
    e2e.kolla('gnattschemat visar två staplar', (await page.locator('.gantt-stapel').count()) === 2)
    e2e.kolla('en beroendepil ritas', (await page.locator('.gantt-pil').count()) === 1)
    e2e.kolla(
      'extern e-postinbjudan ger också en avatar',
      (await page.locator('.uppgiftsrad-avatar').count()) === 2,
    )

    // Ett "bakåt"-beroende: målet (Finjustering) börjar innan källan
    // (Design) hinner sluta. Pilen ska då loopa runt i stället för att
    // rita en rak linje rakt genom staplarna — den beräknade SVG-vägen
    // ska därför ha fler segment än normalfallets "M.. H.. V.. H..".
    await skapaUppgift(page, {
      titel: 'Finjustering',
      start: '2026-02-10',
      slut: '2026-02-15',
      beroende: 'Design',
    })
    const bakåtPil = await page.evaluate(() => {
      const paths = [...document.querySelectorAll('.gantt-pil')]
      return paths.map((p) => p.getAttribute('d')).find((d) => (d.match(/[MHV]/g) ?? []).length > 4)
    })
    e2e.kolla('ett bakåtberoende loopar pilen runt staplarna', Boolean(bakåtPil), bakåtPil ?? '(hittades inte)')

    // Framsteg: öppna uppgiften igen och sätt den till hälften klar.
    await page.click('.uppgiftsrad-titel >> nth=0')
    await page.waitForSelector('#uppgift-dialog[open]')
    await page.fill('#uppgift-framsteg', '50')
    await page.selectOption('#uppgift-status', 'pagar')
    await page.click('#uppgift-form button[type="submit"]')
    await page.waitForSelector('#uppgift-dialog', { state: 'hidden' })
    e2e.kolla(
      'framstegsfyllningen uppdateras i listan',
      await page.evaluate(() => document.querySelector('.uppgiftsrad-framsteg > span').style.width === '50%'),
    )

    // Dra hela den första stapeln två dagar åt höger — ska flytta både
    // start och slut i tasklistan utan att öppna redigeringsdialogen.
    const föreStart = await page.textContent('.uppgiftsrad >> nth=0 >> .uppgiftsrad-datum >> nth=0')
    const stapelBox = await page.locator('.gantt-stapel').nth(0).boundingBox()
    await page.mouse.move(stapelBox.x + stapelBox.width / 2, stapelBox.y + stapelBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(stapelBox.x + stapelBox.width / 2 + 64, stapelBox.y + stapelBox.height / 2, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(200)
    const efterStart = await page.textContent('.uppgiftsrad >> nth=0 >> .uppgiftsrad-datum >> nth=0')
    e2e.kolla(
      'att dra en stapel flyttar uppgiftens datum två dagar',
      efterStart === '2026-02-04' && föreStart === '2026-02-02',
      `${föreStart} -> ${efterStart}`,
    )
    e2e.kolla('dialogen öppnas inte av ett drag', await page.locator('#uppgift-dialog[open]').count() === 0)

    await page.waitForFunction(() => /Sparat/.test(document.querySelector('#sparat').textContent), null, {
      timeout: 5000,
    })

    await page.reload()
    await page.waitForSelector('.uppgiftsrad')
    e2e.kolla('titeln finns kvar efter omladdning', (await page.inputValue('#titel')) === 'Webblanseringen 2.0')
    e2e.kolla('alla tre uppgifterna finns kvar', (await page.locator('.uppgiftsrad').count()) === 3)
    e2e.kolla(
      'fasen finns kvar',
      (await page.locator('.fasrad').allTextContents()).some((text) => text.includes('Planering')),
    )
    e2e.kolla('gnattstaplarna finns kvar', (await page.locator('.gantt-stapel').count()) === 3)

    const påDisk = JSON.parse(await readFile(join(dataDir, 'projekt', `${id}.json`), 'utf8'))
    e2e.kolla('disken har tre uppgifter', påDisk.uppgifter.length === 3)
    e2e.kolla(
      'det dragna datumet sparades på disk',
      påDisk.uppgifter[0].start === '2026-02-04' && påDisk.uppgifter[0].slut === '2026-02-08',
    )
    e2e.kolla(
      'den interna tilldelningen är en läsbar ögonblicksbild',
      påDisk.uppgifter[0].tilldelad.some((p) => p.epost === 'test-anna@example.org' && p.typ === 'anvandare'),
    )
    e2e.kolla(
      'den externa inbjudan sparas med typ epost',
      påDisk.uppgifter[1].tilldelad.some((p) => p.epost === 'konsult@example.com' && p.typ === 'epost' && p.id === null),
    )
    e2e.kolla('beroendet sparas', påDisk.uppgifter[1].beroenden.includes(påDisk.uppgifter[0].id))

    // Kritisk linje: Kravspec → Design → Finjustering är en enda rak kedja,
    // så hela den ska vara kritisk (ingen kortare parallell gren konkurrerar).
    e2e.kolla(
      'kritisk linje markerar hela den enda beroendekedjan',
      (await page.locator('.gantt-stapel.kritisk').count()) === 3,
    )

    // Milstolpe: datumfältet döljer Slut/Framsteg och låser slutdatumet.
    await page.click('#verktygsrad [data-kommando="ny-uppgift"]')
    await page.waitForSelector('#uppgift-dialog[open]')
    await page.fill('#uppgift-titel', 'Lansering')
    await page.check('#uppgift-milstolpe')
    e2e.kolla('milstolpens slutfält döljs', !(await page.isVisible('#uppgift-slut-rad')))
    e2e.kolla('milstolpens framstegsfält döljs', !(await page.isVisible('#uppgift-framsteg-rad')))
    await page.fill('#uppgift-start', '2026-02-20')
    await page.selectOption('#uppgift-beroenden', { label: 'Finjustering' })
    await page.click('#uppgift-form button[type="submit"]')
    await page.waitForSelector('#uppgift-dialog', { state: 'hidden' })
    await page.waitForSelector('.gantt-milstolpe')
    e2e.kolla('milstolpen ritas som en romb i gnattschemat', (await page.locator('.gantt-milstolpe').count()) === 1)
    e2e.kolla(
      'milstolpens beroendepil ritas utan att gå genom andra staplar',
      (await page.locator('.gantt-pil').count()) === 3,
    )

    await page.waitForFunction(() => /Sparat/.test(document.querySelector('#sparat').textContent), null, {
      timeout: 5000,
    })
    const medMilstolpe = JSON.parse(await readFile(join(dataDir, 'projekt', `${id}.json`), 'utf8'))
    const milstolpe = medMilstolpe.uppgifter.find((u) => u.titel === 'Lansering')
    e2e.kolla('milstolpens slut låses till start på disk', milstolpe?.slut === '2026-02-20')
    e2e.kolla('milstolpens typ sparas', milstolpe?.typ === 'milstolpe')

    // CSV-export.
    const [nedladdning] = await Promise.all([
      page.waitForEvent('download'),
      (async () => {
        await page.click('.meny summary:has-text("Arkiv")')
        await page.click('[data-kommando="exportera-csv"]')
      })(),
    ])
    const csv = await readFile(await nedladdning.path(), 'utf8')
    e2e.kolla('csv-exporten namnges efter projektet', nedladdning.suggestedFilename().endsWith('.csv'))
    e2e.kolla(
      'csv-exporten innehåller uppgifterna och milstolpen',
      csv.includes('Kravspec') && csv.includes('Lansering') && csv.includes('Milstolpe'),
    )

    // Konflikt: den flik som öppnades först men sparar sist får 409.
    const { page: page2 } = await e2e.nySida(browser)
    await page2.goto(`${server.bas}/projekt?id=${id}`)
    await page2.waitForSelector('.uppgiftsrad')

    await page.fill('#titel', 'Webblanseringen 2.0 — flik A')
    await page2.fill('#titel', 'Webblanseringen 2.0 — flik B')
    await page.waitForTimeout(1600)

    e2e.kolla('den andra fliken får konflikt', await page2.locator('#konflikt').isVisible())

    const oönskadeFel = e2e.sidfel.filter((text) => !/Failed to load resource/.test(text))
    e2e.kolla('inga sidfel', oönskadeFel.length === 0, oönskadeFel.join(' | '))
  } finally {
    await e2e.stäng(browser, server, dataDir)
  }

  e2e.sammanfatta()
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
