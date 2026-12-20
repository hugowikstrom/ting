import { provaSparKö } from './e2e/sparko.mjs'
// E2E för Rita: skapa ritning, textruta, formverktyg (flytt/storlek),
// frihandspenna, bild från Drive, flera sidor, omladdning och
// versionskonflikt.
//
//   npm run e2e:rita

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  ROT,
  skapaE2E,
  skapaDataKatalog,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

async function markeraText(page) {
  await page.evaluate(() => {
    const el = document.querySelector('#duk .p-text')
    const intervall = document.createRange()
    intervall.selectNodeContents(el)
    const urval = window.getSelection()
    urval.removeAllRanges()
    urval.addRange(intervall)
  })
}

async function dra(page, locator, dx, dy) {
  const box = await locator.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(100)
}

async function hämta(page, bas, id) {
  return (await fetch(`${bas}/api/ritningar/${id}`)).json()
}

async function kontrolleraGrupper(page) {
  const knapp = (id) => page.locator(`#verktygsrad [data-kommando="${id}"]`)
  const valda = page.locator('#duk > .vald')
  await page.fill('#titel', 'Ångra ändring')
  await knapp('angra').click()
  e2e.kolla('ångra återställer även titelfältet', await page.inputValue('#titel') === 'Flödesskiss')
  await page.locator('.slid').last().click()
  await knapp('ny-bild').click()
  await knapp('angra').click()
  e2e.kolla('ångra ny sida visar giltigt sidnummer', await page.textContent('#bildstatus') === 'Sida 2/2')
  await page.locator('.slid').first().click()
  await page.keyboard.press('Control+a')
  e2e.kolla('Ctrl+A väljer alla objekt på sidan', await valda.count() === 4)
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 840 })
  e2e.kolla('miniatyren ryms i sidknappen på mobil', await page.locator('.slid').first().evaluate((el) =>
    el.querySelector('.slid-thumb').getBoundingClientRect().right <= el.getBoundingClientRect().right))
  await page.locator('.menyrad').getByText('Format', { exact: true }).click()
  await page.locator('[data-kommando="markera-alla"]').click()
  e2e.kolla('menyn markerar alla objekt på mobil', await valda.count() === 4)
  await knapp('gruppera').click()
  const streck = page.locator('#duk .p-grupp .p-frihand-svg')
  e2e.kolla('pennstrecket syns i gruppen', await streck.count() === 1)
  await page.keyboard.press('Control+z')
  e2e.kolla('ångra gruppering återställer alla objekt', await page.locator('#duk > .p-element').count() === 4)
  await page.keyboard.press('Control+y')
  await page.waitForFunction(() => /Sparat/.test(document.querySelector('#sparat').textContent))
  await page.reload()
  await page.waitForFunction(() => document.querySelector('#bildstatus').textContent.includes('/2'))
  e2e.kolla('gruppens fyra objekt finns kvar efter omladdning',
    await page.locator('#duk .p-grupp-barn').count() === 4 && await streck.count() === 1)

  await page.click('#penna-knapp')
  const duk = await page.locator('#duk').boundingBox()
  const cdp = await page.context().newCDPSession(page)
  for (const [i, type] of ['touchStart', 'touchMove', 'touchMove', 'touchEnd'].entries()) {
    await cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: duk.x + 30 + i * 40, y: duk.y + 30 + i * 50 }],
    })
  }
  await cdp.detach()
  await page.locator('#duk > .p-el-frihand').waitFor({ timeout: 1500 })
  e2e.kolla('pennan ritar även med fingret', await page.locator('#duk > .p-el-frihand').count() === 1)
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-rita-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  const { page } = await e2e.nySida(browser)

  try {
    const bild = await readFile(join(ROT, 'tests/fixtures/bild.png'))
    const bildupp = await fetch(`${server.bas}/api/drive/filer?namn=bild.png`, {
      method: 'POST',
      body: bild,
    })
    e2e.kolla('testbilden laddas upp', bildupp.status === 201)

    await page.goto(`${server.bas}/rita`)
    await page.waitForSelector('#ny-presentation')
    e2e.kolla('startvyn visas', (await page.textContent('#startvy h1')).trim() === 'Ritningar')

    await page.click('#ny-presentation')
    await page.waitForSelector('#storleksdialog[open]')
    await page.click('#storlek-form button[value="ok"]')
    await page.waitForURL(/\/rita\?id=/)
    await page.waitForSelector('#duk')
    const id = new URL(page.url()).searchParams.get('id')
    e2e.kolla('ny ritning öppnas', Boolean(id))
    await page.fill('#titel', 'Flödesskiss')

    await page.click('#verktygsrad [data-kommando="text"]')
    await page.waitForSelector('#duk .p-text')
    await page.locator('#duk .p-text').dblclick()
    await markeraText(page)
    await page.keyboard.type('Rubrik')
    await page.waitForTimeout(120)
    e2e.kolla('textrutan kan redigeras', (await page.textContent('#duk .p-text')) === 'Rubrik')

    await page.click('#verktygsrad [data-kommando="rektangel"]')
    await page.waitForSelector('#duk .p-el-form')
    const rektangel = page.locator('#duk .p-element.vald')
    const före = await rektangel.evaluate((el) => ({ left: el.style.left, top: el.style.top }))
    await dra(page, rektangel, 70, 45)
    const efter = await rektangel.evaluate((el) => ({ left: el.style.left, top: el.style.top }))
    e2e.kolla('formen flyttas', före.left !== efter.left && före.top !== efter.top)

    const handtag = page.locator('#duk .p-handtag-se')
    const storlekFöre = await rektangel.evaluate((el) => ({ w: el.style.width, h: el.style.height }))
    await dra(page, handtag, 45, 35)
    const storlekEfter = await rektangel.evaluate((el) => ({ w: el.style.width, h: el.style.height }))
    e2e.kolla('formen ändrar storlek', storlekFöre.w !== storlekEfter.w)

    // Frihandspenna: aktivera verktyget och dra ett stråk över duken.
    await page.click('#penna-knapp')
    e2e.kolla('pennverktyget aktiveras', (await page.getAttribute('#penna-knapp', 'aria-pressed')) === 'true')
    const dukBox = await page.locator('#duk').boundingBox()
    await page.mouse.move(dukBox.x + 40, dukBox.y + 40)
    await page.mouse.down()
    await page.mouse.move(dukBox.x + 120, dukBox.y + 90, { steps: 4 })
    await page.mouse.move(dukBox.x + 200, dukBox.y + 60, { steps: 4 })
    await page.mouse.up()
    await page.waitForTimeout(150)
    e2e.kolla('frihandslinjen skapas', (await page.locator('#duk .p-frihand-svg').count()) === 1)
    await page.click('#penna-knapp')
    e2e.kolla('pennverktyget stängs av', (await page.getAttribute('#penna-knapp', 'aria-pressed')) === 'false')

    await page.click('#verktygsrad [data-kommando="bild"]')
    await page.waitForSelector('#bildlista button')
    await page.click('#bildlista button')
    await page.waitForSelector('#duk .p-bild')
    e2e.kolla('bild från Drive infogas', true)

    await page.fill('#titel', 'Flödesskiss')
    await page.click('#verktygsrad [data-kommando="ny-bild"]')
    await page.waitForTimeout(150)
    e2e.kolla('ny sida läggs till', (await page.locator('.slid').count()) === 2)
    await page.click('#verktygsrad [data-kommando="duplicera-bild"]')
    await page.waitForTimeout(100)
    e2e.kolla('sida kan dupliceras', (await page.locator('.slid').count()) === 3)
    await page.click('#verktygsrad [data-kommando="ta-bort-bild"]')
    await page.waitForTimeout(100)
    e2e.kolla('sida kan tas bort', (await page.locator('.slid').count()) === 2)

    await page.locator('.slid').first().click()
    await page.waitForTimeout(100)

    await e2e.taSkarmbild(page, 'e2e-rita')

    await page.waitForFunction(() => /Sparat/.test(document.querySelector('#sparat').textContent), null, {
      timeout: 5000,
    })
    await provaSparKö(page, e2e, '/api/ritningar/' + id)
    await page.reload()
    await page.waitForSelector('#duk .p-element')
    e2e.kolla('titeln finns kvar', (await page.inputValue('#titel')) === 'Flödesskiss')
    e2e.kolla('sidorna finns kvar', (await page.locator('.slid').count()) === 2)
    e2e.kolla('texten finns kvar', (await page.textContent('#duk .p-text')) === 'Rubrik')
    e2e.kolla('bilden finns kvar', (await page.locator('#duk .p-bild').count()) === 1)
    e2e.kolla('frihandslinjen finns kvar', (await page.locator('#duk .p-frihand-svg').count()) === 1)

    const påDisk = JSON.parse(
      await readFile(join(dataDir, 'ritningar', `${id}.json`), 'utf8'),
    )
    e2e.kolla('disken har två sidor', påDisk.sidor.length === 2)
    e2e.kolla(
      'disken har text, form, bild och frihand',
      påDisk.sidor[0].element.some((el) => el.typ === 'text') &&
        påDisk.sidor[0].element.some((el) => el.typ === 'form') &&
        påDisk.sidor[0].element.some((el) => el.typ === 'bild') &&
        påDisk.sidor[0].element.some((el) => el.typ === 'frihand' && el.punkter.length >= 2),
    )

    const { page: gruppSida } = await e2e.nySida(browser)
    const kopia = await fetch(`${server.bas}/api/ritningar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(påDisk),
    }).then((svar) => svar.json())
    await gruppSida.goto(`${server.bas}/rita?id=${kopia.id}`)
    await gruppSida.waitForSelector('#duk .p-text')
    await kontrolleraGrupper(gruppSida)

    // Konflikt: den flik som öppnades först men sparar sist får 409.
    const { page: page2 } = await e2e.nySida(browser)
    await page2.goto(`${server.bas}/rita?id=${id}`)
    await page2.waitForSelector('#duk .p-text')

    await page.locator('#duk .p-text').dblclick()
    await page.keyboard.press('End')
    await page.keyboard.type(' A')

    await page2.locator('#duk .p-text').dblclick()
    await page2.keyboard.press('End')
    await page2.keyboard.type(' B')

    await page.waitForTimeout(1600)

    e2e.kolla('den andra fliken får konflikt', await page2.locator('#konflikt').isVisible())
    const efterKonflikt = await hämta(page, server.bas, id)
    e2e.kolla(
      'konflikten skrev inte över disken',
      (efterKonflikt.sidor[0].element.find((el) => el.typ === 'text')?.runs ?? [])
        .some((run) => run.text.includes(' A')) &&
        !(efterKonflikt.sidor[0].element.find((el) => el.typ === 'text')?.runs ?? [])
          .some((run) => run.text.includes(' B')),
    )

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
