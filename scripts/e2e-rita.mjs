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

async function meny(page, kommando) {
  const knapp = page.locator(`.menyrad [data-kommando="${kommando}"]`)
  await knapp.locator('xpath=ancestor::details/summary').click()
  await knapp.click()
}

async function kontrolleraMått(page) {
  await meny(page, 'matt')
  await page.fill('#matt [name=x]', '420')
  await page.fill('#matt [name=bredd]', '160')
  await page.fill('#matt [name=rotation]', '12')
  await page.click('#matt button[type=submit]')
  e2e.kolla('exakt position, bredd och rotation', await page.locator('#duk .vald').evaluate(el =>
    el.style.left === '420px' && el.style.width === '160px' && el.style.transform === 'rotate(12deg)'))
  await page.keyboard.press('Control+z')
}

async function kontrolleraRam(page) {
  const yta = await page.locator('#duk').boundingBox()
  const valda = page.locator('#duk > .vald')
  const cdp = await page.context().newCDPSession(page)
  async function draMedFinger(x1, y1, x2, y2) {
    for (const [type, x, y] of [['touchStart', x1, y1], ['touchMove', x2, y2], ['touchEnd']]) {
      await cdp.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
      })
    }
  }
  await draMedFinger(yta.x + 2, yta.y + 2, yta.x + yta.width - 2, yta.y + yta.height - 2)
  e2e.kolla('ramen väljer fyra objekt med fingret', await valda.count() === 4)
  const lägen = () => page.locator('#duk > .p-element').evaluateAll(lista => lista.map(el => parseFloat(el.style.left)))
  const före = await lägen()
  const form = await page.locator('#duk .p-el-form').boundingBox()
  const x = form.x + form.width / 2
  const y = form.y + form.height / 2
  await draMedFinger(x, y, x + 24, y)
  await cdp.detach()
  const efter = await lägen()
  e2e.kolla('fingerdrag flyttar alla lika långt', efter[0] > före[0] && efter.every((x, i) => x - före[i] === efter[0] - före[0]))
  await page.keyboard.press('Control+z')
  e2e.kolla('ett ångra återställer hela flytten', (await lägen()).every((x, i) => x === före[i]))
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
  const lägen = () => valda.evaluateAll(lista => lista.map(el => parseFloat(el.style.left)))
  const före = await lägen()
  await page.selectOption('#justera', 'vanster')
  e2e.kolla('alla justeras åt vänster', new Set(await lägen()).size === 1)
  await knapp('angra').click()
  e2e.kolla('ett ångra återställer hela justeringen', (await lägen()).every((x, i) => x === före[i]))
  await page.selectOption('#justera', 'distribuera-h')
  const rutor = await valda.evaluateAll(alla => alla.map(el => [parseFloat(el.style.left), parseFloat(el.style.width)]).sort((a,b) => a[0]-b[0]))
  const mellanrum = rutor.slice(1).map(([x], i) => x - rutor[i][0] - rutor[i][1])
  e2e.kolla('jämna avstånd efter fördelning', Math.max(...mellanrum) - Math.min(...mellanrum) <= 1)
  await knapp('angra').click()
  e2e.kolla('ett ångra återställer hela fördelningen', (await lägen()).every((x, i) => x === före[i]))
  await page.keyboard.press('Shift+ArrowRight')
  e2e.kolla('piltangenten flyttar hela markeringen', (await lägen()).every((x, i) => x === före[i] + 10))
  await page.keyboard.press('Control+z')

  // Verktygsraden ska arbeta på hela markeringen, inte bara på ett objekt.
  const antalFöre = await page.locator('#duk > .p-element').count()
  await page.keyboard.press('Control+a')
  await knapp('duplicera-element').click()
  e2e.kolla('kopiera dubblar hela markeringen',
    await page.locator('#duk > .p-element').count() === antalFöre * 2,
    String(await page.locator('#duk > .p-element').count()))
  e2e.kolla('kopiorna blir den nya markeringen', await valda.count() === antalFöre)
  await knapp('angra').click()
  e2e.kolla('ett ångra återställer hela kopieringen',
    await page.locator('#duk > .p-element').count() === antalFöre)

  await page.keyboard.press('Control+a')
  await knapp('ta-bort-element').click()
  e2e.kolla('ta bort tömmer hela markeringen',
    await page.locator('#duk > .p-element').count() === 0)
  await knapp('angra').click()
  e2e.kolla('ett ångra återställer alla borttagna',
    await page.locator('#duk > .p-element').count() === antalFöre)

  await page.keyboard.press('Control+a')
  const ordning = () => page.locator('#duk > .p-element').evaluateAll(l => l.map(el => el.dataset.id))
  const förstaId = (await ordning())[0]
  await page.keyboard.press('Escape')
  await page.locator(`#duk > .p-element[data-id="${förstaId}"]`).click()
  await knapp('fram').click()
  e2e.kolla('längst fram flyttar det markerade objektet sist',
    (await ordning()).at(-1) === förstaId)
  await knapp('angra').click()

  await page.keyboard.press('Escape')
  await page.locator('#duk > .p-element').first().click()
  await page.locator('#duk > .p-element').nth(1).click({ modifiers: ['Shift'] })
  await page.selectOption('#justera', 'distribuera-h')
  e2e.kolla('fördelning med två objekt ger besked',
    (await page.textContent('#besked')).includes('tre'),
    await page.textContent('#besked'))
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 840 })
  await page.waitForTimeout(150)
  await kontrolleraRam(page)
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

async function provaLager(page) {
  const linje = page.locator('#duk .rita-kopplingar line')
  await page.setViewportSize({ width: 390, height: 840 })
  await meny(page, 'markera-alla')
  await meny(page, 'koppla')
  await linje.waitFor({ state: 'attached' })
  const x = Number(await linje.getAttribute('x1'))
  await page.keyboard.press('Shift+ArrowRight')
  e2e.kolla('kopplingen följer objekten', Number(await linje.getAttribute('x1')) === x + 10)
  await meny(page, 'lager')
  await page.selectOption('#placering', 'underlag')
  await page.selectOption('#underlag', 'last')
  await page.click('#lager button[value=ok]')
  await page.keyboard.press('Control+a')
  e2e.kolla('låsta objekt väljs inte', await page.locator('#duk .vald').count() === 0)
  await page.waitForFunction(() => /Sparat/.test(document.querySelector('#sparat').textContent))
  await page.reload()
  await page.waitForSelector('#duk .p-element')
  e2e.kolla('lager och koppling sparade', await page.locator('#duk [inert]').count() === 2 && await linje.count() === 1)
  await meny(page, 'lager')
  await page.selectOption('#underlag', 'dolt')
  await page.click('#lager button[value=ok]')
  e2e.kolla('dolt underlag döljer även kopplingen', !await page.locator('#duk .p-element').first().isVisible() && !await linje.count())
  await meny(page, 'lager')
  await page.selectOption('#underlag', '')
  await page.click('#lager button[value=ok]')
  await meny(page, 'duplicera-bild')
  e2e.kolla('kopierad sida behåller koppling', await linje.count() === 1)
  await meny(page, 'markera-alla')
  await meny(page, 'koppla')
  e2e.kolla('ta bort kopplingen mellan två objekt', await linje.count() === 0)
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

    await fetch(`${server.bas}/api/ritningar`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titel: 'Åäö🎨'.repeat(60) }),
    })
    await page.goto(`${server.bas}/rita`)
    await page.waitForSelector('.presentationsrad')
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 840 })
      e2e.kolla(`långa namn ryms i listan vid ${width} px`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
    await page.waitForSelector('#ny-presentation')
    e2e.kolla('startvyn visas', (await page.textContent('#startvy h1')).trim() === 'Ritningar')

    await page.click('#ny-presentation')
    await page.waitForSelector('#storleksdialog[open]')
    await page.selectOption('#storlek-format', 'anpassad')
    await page.fill('#storlek-bredd', '12')
    await page.selectOption('#storlek-format', '960x540')
    e2e.kolla('dolda mått blockerar inte standardformat', await page.locator('#storlek-form').evaluate(form => form.checkValidity()))
    await page.selectOption('#storlek-format', 'anpassad')
    await page.fill('#storlek-bredd', '960')
    await page.selectOption('#storlek-format', '960x540')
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

    await meny(page, 'genomstruken')
    e2e.kolla('Format kan stryka över text', await page.locator('#duk [data-genomstruken]').count() === 1)
    await meny(page, 'genomstruken')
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

    await kontrolleraMått(page)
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
    let släpp
    const vänta = new Promise(klar => { släpp = klar })
    const sökning = '**/api/drive/sok?q=ok%C3%A4nd'
    await page.route(sökning, async rutt => {
      await vänta
      await rutt.fulfill({ json: { objekt: [] } })
    })
    const sentSvar = page.waitForResponse(sökning)
    const söker = page.waitForRequest(sökning)
    await page.fill('#bildsok', 'okänd')
    await söker
    await page.fill('#bildsok', 'bild')
    await page.waitForResponse('**/api/drive/sok?q=bild')
    await page.waitForSelector('#bildlista button')
    släpp()
    await sentSvar
    await page.waitForTimeout(100)
    e2e.kolla('sen bildsökning ersätter inte nyare träffar', await page.locator('#bildlista button').count() === 1)
    await page.fill('#bildsok', '')
    await page.waitForResponse('**/api/drive')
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
    await provaLager(gruppSida)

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
