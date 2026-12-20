import { provaSparKö } from './e2e/sparko.mjs'
// E2E för presentationernas kärna: bilder, text, former, bild från Drive,
// flytt, storlek, rotation, z-ordning, talaranteckningar, presentationsläge,
// omladdning och versionskonflikt.
//
//   npm run e2e:presentation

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
  return (await fetch(`${bas}/api/presentationer/${id}`)).json()
}

async function meny(page, kommando) {
  const knapp = page.locator(`.menyrad [data-kommando="${kommando}"]`)
  await knapp.locator('xpath=ancestor::details/summary').click()
  await knapp.click()
}

// Utskriftsvyn: layoutval, talaranteckningar och besked om antal sidor.
async function kontrolleraUtskrift(page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.evaluate(() => window.valjTema('ting'))
  await meny(page, 'handout')
  await page.waitForSelector('#handoutdialog[open] .handout-ram')
  const antalBilder = await page.locator('.slid').count()
  e2e.kolla('utskriftsvyn visar alla bilder',
    (await page.locator('#handoutrutnat .handout-ram').count()) === antalBilder)
  e2e.kolla('varje ram har ett bildnummer',
    (await page.locator('.handout-nummer').allTextContents()).join(',') ===
      [...Array(antalBilder)].map((_, i) => i + 1).join(','))
  e2e.kolla('beskedet räknar sidorna',
    /på \d+ sid/.test(await page.textContent('#handout-status')),
    await page.textContent('#handout-status'))

  await page.selectOption('#handout-layout', '1')
  await page.waitForFunction(() => document.querySelector('#handoutrutnat').dataset.perSida === '1')
  e2e.kolla('en bild per sida ger lika många sidor som bilder',
    (await page.textContent('#handout-status')).includes(`${antalBilder} sidor`),
    await page.textContent('#handout-status'))
  const bredd = await page.locator('.handout-thumb').first().evaluate((el) => el.offsetWidth)
  await page.selectOption('#handout-layout', '6')
  await page.waitForFunction(() => document.querySelector('#handoutrutnat').dataset.perSida === '6')
  const smalare = await page.locator('.handout-thumb').first().evaluate((el) => el.offsetWidth)
  e2e.kolla('sex per sida ger mindre miniatyrer än en per sida', smalare < bredd, `${smalare} < ${bredd}`)

  e2e.kolla('anteckningar är av från början', (await page.locator('.handout-anteckning').count()) === 0)
  await page.check('#handout-anteckningar')
  await page.waitForSelector('.handout-anteckning')
  e2e.kolla('anteckningar följer med varje bild',
    (await page.locator('.handout-anteckning').count()) === antalBilder)
  await page.selectOption('#handout-layout', '1')
  const pdf = await page.pdf({ preferCSSPageSize: true })
  const sidor = pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length
  e2e.kolla('PDF ger en sida per bild med anteckningar', sidor === antalBilder, sidor)
  await page.uncheck('#handout-anteckningar')
  await page.waitForFunction(() => document.querySelectorAll('.handout-anteckning').length === 0)
  e2e.kolla('anteckningar går att stänga av igen', true)
  await page.evaluate(() => document.querySelector('#handoutdialog').close())
}

// Presentatörsvyn: klockan ska gå att pausa, nollställa och få en måltid.
async function kontrolleraPresentatorsvy(page) {
  // Bilden behöver något att visa: lägg till en textruta först.
  await page.click('#verktygsrad [data-kommando="text"]')
  await page.waitForSelector('#duk .p-element', { state: 'attached' })
  const [vy] = await Promise.all([
    page.waitForEvent('popup'),
    meny(page, 'presentatorsvy'),
  ])
  await vy.waitForSelector('#pres-tid')
  e2e.kolla('presentatörsvyn visar aktuell och nästa bild',
    (await vy.locator('#pres-nu .presentation-stage').count()) === 1)
  // Sidans CSP tillåter inga style-attribut i inklistrad HTML. Kopieras
  // bilden in som text tappar varje objekt sitt läge och sin storlek.
  const lägen = await vy.locator('#pres-nu .p-element').evaluateAll(
    (lista) => lista.map((el) => [el.style.left, el.style.width]))
  e2e.kolla('objekten behåller läge och storlek i presentatörsvyn',
    lägen.length > 0 && lägen.every(([x, b]) => x && b), JSON.stringify(lägen))
  e2e.kolla('bilden skalas ner till ramen',
    await vy.locator('#pres-nu .presentation-stage').evaluate(
      (el) => el.style.transform.startsWith('scale(')))
  // Ett <style>-block som skrivs in som markup blockeras av sidans CSP:
  // utan egen stilfil står hela presentatörsvyn ostilad.
  const stil = await vy.locator('.pres-topprad').evaluate((el) => ({
    topprad: getComputedStyle(el).display,
    ram: getComputedStyle(document.querySelector('.pres-ram-nu')).width,
    tema: document.documentElement.dataset.tema ?? '',
  }))
  e2e.kolla('presentatörsvyns stilar laddas', stil.topprad === 'flex' && stil.ram === '560px',
    JSON.stringify(stil))
  e2e.kolla('presentatörsvyn ärver temat', stil.tema === await page.evaluate(() => document.documentElement.dataset.tema ?? ''), stil.tema)
  e2e.kolla('klockan börjar på noll', (await vy.textContent('#pres-tid')) === '00:00')
  e2e.kolla('bildklockan syns', (await vy.textContent('#pres-bildtid')).startsWith('På bilden'))
  e2e.kolla('ingen måltid visas utan mål', await vy.locator('#pres-kvar').isHidden())

  await vy.click('#pres-paus')
  e2e.kolla('pausknappen byter text och läge',
    (await vy.textContent('#pres-paus')) === 'Fortsätt' &&
      (await vy.getAttribute('#pres-paus', 'aria-pressed')) === 'true')
  e2e.kolla('pausen märks ut utan att bara byta färg',
    await vy.locator('#pres-tid.pres-pausad').count() === 1)
  await vy.click('#pres-paus')
  e2e.kolla('fortsätt tar tillbaka pausknappen', (await vy.textContent('#pres-paus')) === 'Pausa')

  await vy.fill('#pres-mal', '1')
  e2e.kolla('måltiden visar tid kvar',
    /^Kvar 0[01]:\d\d$/.test(await vy.textContent('#pres-kvar')),
    await vy.textContent('#pres-kvar'))
  await vy.click('#pres-nollstall')
  e2e.kolla('nollställ sätter klockan till noll', (await vy.textContent('#pres-tid')) === '00:00')
  await vy.fill('#pres-mal', '')
  e2e.kolla('utan mål försvinner tid kvar igen', await vy.locator('#pres-kvar').isHidden())
  await vy.close()
}

async function provaObjekt(page) {
  const tryck = namn => page.click(`#verktygsrad [data-kommando="${namn}"]`)
  const val = page.locator('#objektlista input')
  const klar = () => page.click('#objektdialog [value="ok"]')
  const linje = page.locator('#duk .rita-kopplingar line')
  await tryck('rektangel')
  await tryck('ellips')
  await tryck('objekt')
  await val.first().check()
  e2e.kolla('objektlistan ryms', await page.locator('#objektdialog').evaluate(el => el.scrollWidth <= el.clientWidth))
  await page.click('#koppla-objekt')
  const x = await linje.getAttribute('x2')
  await page.keyboard.press('Shift+ArrowRight')
  e2e.kolla('kopplingen följer formen', Number(await linje.getAttribute('x2')) === Number(x) + 10)
  await tryck('objekt')
  await val.last().uncheck()
  await page.selectOption('#objektpunkt', 'topp-hoger')
  await page.selectOption('#objekteffekt', 'glid')
  await page.selectOption('#objektlager', 'underlag')
  await page.selectOption('#bild-underlag', 'last')
  await klar()
  await page.waitForSelector('#duk .p-element[inert]')
  await page.keyboard.press('Control+s')
  await page.waitForFunction(() => document.querySelector('#sparat').textContent.includes('Sparat'))
  await page.reload()
  await page.waitForSelector('#duk .p-element[inert]')
  e2e.kolla('lås och koppling finns kvar efter omladdning', await linje.count() === 1)
  const x1 = Number(await linje.getAttribute('x1'))
  e2e.kolla('hörnfäste vid högerkant', await page.locator('#duk > .p-element').first()
    .evaluate((el, x) => parseFloat(el.style.left) + parseFloat(el.style.width) === x, x1))
  await tryck('presentera')
  const former = page.locator('.visning-ram .p-element:visible')
  e2e.kolla('animerat objekt väntar', await former.count() === 1)
  await page.locator('.visning-ram').click()
  e2e.kolla('klick visar nästa objekt', await former.count() === 2)
  await page.keyboard.press('ArrowLeft')
  e2e.kolla('bakåt ångrar animeringen', await former.count() === 1)
  await page.keyboard.press('Escape')
  await tryck('objekt')
  await page.selectOption('#bild-underlag', 'dolt')
  await klar()
  e2e.kolla('dolt underlag döljer även kopplingen', !await linje.count() && await page.locator('#duk > .p-element:visible').count() === 1)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+y')
  await tryck('objekt')
  await page.selectOption('#bild-underlag', '')
  await klar()
  await tryck('objekt')
  await val.first().check()
  await val.last().check()
  await page.selectOption('#objektlager', 'mellan2')
  await page.click('#koppla-objekt')
  await tryck('objekt')
  await page.selectOption('#bild-mellan2', 'last')
  await klar()
  e2e.kolla('låst mellanlager', await page.locator('#duk > [inert]').count() === 2)
  await page.keyboard.press('Control+z')
  await tryck('objekt')
  await val.first().check()
  await val.last().check()
  await page.selectOption('#objektlager', 'forgrund')
  await klar()
  await tryck('gruppera')
  await tryck('triangel')
  await tryck('objekt')
  await val.first().check()
  await klar()
  await tryck('gruppera')
  e2e.kolla('två gruppnivåer på duken', await page.locator('#duk .p-grupp .p-grupp .p-form').count() === 2)
  await tryck('avgruppera')
  e2e.kolla('den inre gruppen finns kvar', await page.locator('#duk > .p-el-grupp .p-form').count() === 2)
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-presentation-')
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

    const långTitel = 'Åäö🌿'.repeat(35)
    await fetch(server.bas + '/api/presentationer', {
      method: 'POST', body: JSON.stringify({ titel: långTitel }),
    })
    await page.goto(`${server.bas}/presentation`)
    await page.waitForSelector('.presentationsrad')
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 })
      e2e.kolla(`långa namn och radknappar ryms vid ${width} px`, await page.evaluate(() =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector('.presentationsrad .farlig').getBoundingClientRect().right <= innerWidth &&
        document.querySelector('.presentationsrad-namn').clientWidth > 35))
    }
    await page.click('#ny-presentation')
    await page.selectOption('#storlek-format', 'anpassad')
    await page.fill('#storlek-bredd', '12')
    e2e.kolla('ogiltigt specialmått stoppar skapandet', !await page.locator('#storlek-form').evaluate(form => form.checkValidity()))
    await page.selectOption('#storlek-format', '960x540')
    e2e.kolla('dolt specialmått blockerar inte standardformat', await page.locator('#storlek-form').evaluate(form => form.checkValidity()))
    await page.keyboard.press('Escape')
    for (const [mall, rubrik] of [['Lägesrapport', 'Lägesrapport'], ['Beslutsmöte', 'Beslutsmöte'], ['Lektion', 'Dagens ämne']]) {
      await page.click('#ny-presentation')
      await page.selectOption('#presentation-mall', mall)
      await page.selectOption('#storlek-format', '540x960')
      e2e.kolla(`mobil förhandsvisar ${mall}`, (await page.innerText('#mall-innehall')).includes(rubrik) &&
        await page.locator('#storleksdialog').evaluate(el => el.scrollWidth <= el.clientWidth))
      await page.click('#storlek-form button[value="ok"]')
      await page.waitForURL(/presentation\?id=/)
      await page.waitForSelector('#duk .p-text')
      const skapad = await hämta(page, server.bas, new URL(page.url()).searchParams.get('id'))
      e2e.kolla(`${mall} ger fyra stående bilder med text och anteckningar`,
        skapad.storlek.bredd === 540 && skapad.slides.length === 4 &&
        skapad.slides.every(bild => bild.anteckningar && bild.element.length === 2) &&
        await page.locator('#duk .p-text').first().textContent() === rubrik)
      await page.goBack()
      await page.waitForSelector('#ny-presentation')
    }
    await page.click('#ny-presentation')
    await page.selectOption('#presentation-mall', { index: 0 })
    await page.selectOption('#storlek-format', '960x540')
    await page.click('#storlek-form button[value="ok"]')
    await page.waitForSelector('#duk')
    await provaObjekt(page)
    await page.goto(server.bas + '/presentation')
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.waitForSelector('#ny-presentation')
    e2e.kolla('startvyn visas', (await page.textContent('#startvy h1')).trim() === 'Presentationer')

    await page.click('#ny-presentation')
    await page.waitForSelector('#storleksdialog[open]')
    await page.click('#storlek-form button[value="ok"]')
    await page.waitForURL(/\/presentation\?id=/)
    await page.waitForSelector('#duk')
    const id = new URL(page.url()).searchParams.get('id')
    e2e.kolla('ny presentation öppnas', Boolean(id))
    await page.fill('#titel', 'Lägesbild Q4')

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

    const rotera = page.locator('#duk .p-rotera')
    await dra(page, rotera, 60, 40)
    const rotation = await rektangel.evaluate((el) => el.style.transform)
    e2e.kolla('formen kan roteras', !/rotate\(0deg\)/.test(rotation), rotation)

    const rektangelId = await rektangel.getAttribute('data-id')
    await page.click('#verktygsrad [data-kommando="ellips"]')
    await page.waitForSelector('#duk .p-form-ellips')
    await dra(page, page.locator('#duk .p-element.vald'), 320, 220)
    await page.locator(`#duk .p-element[data-id="${rektangelId}"] .p-form`).click()
    await page.click('#verktygsrad [data-kommando="fram"]')
    await page.waitForTimeout(100)
    const sistaId = await page.locator('#duk .p-element').last().getAttribute('data-id')
    e2e.kolla('z-ordningen kan ändras', sistaId === rektangelId)

    const antalFöre = await page.locator('#duk .p-element').count()
    await page.click('#verktygsrad [data-kommando="duplicera-element"]')
    await page.waitForTimeout(100)
    e2e.kolla('element kan kopieras', (await page.locator('#duk .p-element').count()) === antalFöre + 1)
    await page.click('#verktygsrad [data-kommando="ta-bort-element"]')
    await page.waitForTimeout(100)
    e2e.kolla('element kan tas bort', (await page.locator('#duk .p-element').count()) === antalFöre)

    await page.click('#verktygsrad [data-kommando="bild"]')
    await page.waitForSelector('#bildlista button')
    await page.click('#bildlista button')
    await page.waitForSelector('#duk .p-bild')
    e2e.kolla('bild från Drive infogas', true)

    // Två sökningar efter varandra: den första görs långsam så att svaren
    // kommer i fel ordning. Listan ska visa den sista sökningens träffar.
    await fetch(`${server.bas}/api/drive/filer?namn=sen-bild.png`, { method: 'POST', body: bild })
    let fördröjda = 0
    await page.route('**/api/drive/sok*', async (route) => {
      fördröjda += 1
      if (fördröjda === 1) await new Promise((klar) => setTimeout(klar, 1500))
      await route.continue()
    })
    await page.click('#verktygsrad [data-kommando="bild"]')
    await page.waitForSelector('#bildlista button')
    await page.fill('#bildsok', 'bild')
    await page.waitForTimeout(400)
    await page.fill('#bildsok', 'sen-bild')
    await page.waitForTimeout(2500)
    const träffnamn = (await page.locator('#bildlista button span').allTextContents()).join(',')
    e2e.kolla('ett sent söksvar målar inte över ett nyare', träffnamn === 'sen-bild.png', träffnamn)
    await page.unroute('**/api/drive/sok*')
    await page.evaluate(() => document.querySelector('#bilddialog').close())
    await page.waitForTimeout(100)

    // Kommentarer: författare, omnämnande, tråd och filter.
    await page.keyboard.press('Control+Alt+m')
    await page.fill('.kommentarspanel-form textarea', 'Kan vi flytta rubriken? @anna')
    await page.waitForSelector('.kommentar-personer:not([hidden]) button')
    await page.click('.kommentar-personer button:text-is("Test Anna")')
    const medOmnämnande = await page.inputValue('.kommentarspanel-form textarea')
    e2e.kolla('@ fyller i ett helt namn', medOmnämnande === 'Kan vi flytta rubriken? @Test Anna ', medOmnämnande)
    await page.click('.kommentarspanel-form button[type=submit]')
    await page.waitForSelector('.kommentarspanel-lista .kommentar')
    e2e.kolla(
      'den egna kommentaren visar rätt författare direkt',
      (await page.textContent('.kommentarspanel-lista .kommentar strong')) === 'Test Hugo',
      await page.textContent('.kommentarspanel-lista .kommentar strong'),
    )
    e2e.kolla('omnämnandet märks ut i texten',
      (await page.textContent('.kommentar-omnamnande')) === '@Test Anna')

    await page.click('.kommentar-åtgärder button:text-is("Svara")')
    await page.fill('.kommentar-svarsform textarea', 'Ja, flytta den uppåt.')
    await page.click('.kommentar-svarsform button')
    await page.waitForSelector('.kommentar-svar')
    e2e.kolla('svaret hamnar i tråden', await page.locator('.kommentarspanel-lista > .kommentar').count() === 1 &&
      await page.locator('.kommentar-svar').count() === 1)

    await page.selectOption('.kommentarfilter select', 'mig')
    e2e.kolla('filtret "nämner mig" döljer trådar utan omnämnande av mig',
      await page.locator('.kommentarspanel-lista > .kommentar').count() === 0)
    await page.selectOption('.kommentarfilter select', '')
    await page.fill('.kommentarfilter input', 'flytta den uppåt')
    e2e.kolla('sökning hittar en tråd på svarets text',
      await page.locator('.kommentarspanel-lista > .kommentar').count() === 1)
    await page.fill('.kommentarfilter input', '')
    e2e.kolla('röstknappen ligger inte över panelens skicka-knapp',
      await page.locator('.ai-orb').isHidden())
    await page.keyboard.press('Escape')

    await page.click('#verktygsrad [data-kommando="tabell"]')
    await page.waitForSelector('#tabelldialog[open]')
    await page.fill('#tabell-rader', '2')
    await page.fill('#tabell-kolumner', '2')
    await page.click('#tabell-form button[value="ok"]')
    await page.waitForSelector('#duk .p-tabell td')
    await page.locator('#duk .p-tabell td').first().dblclick()
    await page.waitForTimeout(100)
    await page.keyboard.type('Cell A')
    await page.keyboard.press('Control+s')
    await page.waitForFunction(() => document.querySelector('#sparat').textContent.startsWith('Sparat'))
    const sparadTabell = (await hämta(page, server.bas, id)).slides[0].element.find(el => el.typ === 'tabell')
    e2e.kolla('Ctrl+S sparar cellen medan markören är kvar', sparadTabell?.rader[0][0].text === 'Cell A')
    await page.evaluate(() => document.activeElement?.blur())
    await page.waitForTimeout(150)
    e2e.kolla(
      'tabellceller kan redigeras',
      (await page.locator('#duk .p-tabell td').first().innerText()) === 'Cell A',
    )

    await page.evaluate(() => {
      const fält = document.querySelector('#bakgrund')
      fält.value = '#fff2cc'
      fält.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await page.waitForTimeout(100)
    e2e.kolla(
      'bakgrunden ändras',
      (await page.locator('#duk').evaluate((el) => el.style.background)).includes('255, 242, 204'),
    )

    await page.fill('#anteckningar', 'Första bildens anteckning')
    await page.click('#verktygsrad [data-kommando="ny-bild"]')
    await page.waitForTimeout(150)
    e2e.kolla('ny bild läggs till', (await page.locator('.slid').count()) === 2)
    await page.fill('#anteckningar', 'Andra bildens anteckning')
    await page.click('#verktygsrad [data-kommando="duplicera-bild"]')
    await page.waitForTimeout(100)
    e2e.kolla('bild kan dupliceras', (await page.locator('.slid').count()) === 3)
    await page.click('#verktygsrad [data-kommando="ta-bort-bild"]')
    await page.waitForTimeout(100)
    e2e.kolla('bild kan tas bort', (await page.locator('.slid').count()) === 2)

    await page.locator('.slid').first().click()
    await page.waitForTimeout(100)
    await page.click('#verktygsrad [data-kommando="flytta-ner"]')
    await page.waitForTimeout(150)
    e2e.kolla(
      'bilder kan flyttas',
      (await page.locator('.slid.aktiv').getAttribute('data-index')) === '1',
    )
    await page.click('#verktygsrad [data-kommando="flytta-upp"]')
    await page.waitForTimeout(150)

    await e2e.taSkarmbild(page, 'e2e-presentation')

    await page.click('.meny summary:has-text("Visa")')
    await page.click('[data-kommando="sok"]')
    const sök = page.locator('#sokdialog input')
    const träffar = page.locator('.soktraffar button')
    await sök.fill('finns inte')
    e2e.kolla('sökning utan träff ger besked', await page.textContent('#sokdialog [role="status"]') === 'Inga träffar')
    await sök.fill('ANTECKNING')
    e2e.kolla('träff i båda talaranteckningarna', await träffar.count() === 2)
    await träffar.last().click()
    e2e.kolla('sökning går till vald bild', await page.inputValue('#anteckningar') === 'Andra bildens anteckning')
    await page.keyboard.press('Control+f')
    await sök.fill('rubrik')
    e2e.kolla('sökning hittar text oavsett skiftläge', await träffar.count() === 1)
    await sök.fill('cell a')
    await sök.press('Enter')
    e2e.kolla('Enter markerar tabellen med träffen', await page.locator('#duk .p-el-tabell.vald').count() === 1)
    const valdTabell = page.locator('#duk .p-element.vald')
    const läge = await valdTabell.evaluate(el => el.style.left)
    await page.click('#verktygsrad [data-kommando="tabell"]')
    await page.locator('#tabell-form button[value="ok"]').focus()
    await page.keyboard.press('ArrowLeft')
    e2e.kolla('pil i dialog flyttar inte markerat objekt', await valdTabell.evaluate(el => el.style.left) === läge)
    await page.keyboard.press('Escape')
    await page.click('#verktygsrad [data-kommando="presentera"]')
    await page.waitForSelector('.presentation-visning')
    e2e.kolla('presentationsläget startar', (await page.textContent('.visning-raknare')) === '1 / 2')
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(100)
    e2e.kolla('piltangenten byter bild', (await page.textContent('.visning-raknare')) === '2 / 2')
    e2e.kolla('pil i bildspel flyttar inte markerat objekt', await valdTabell.evaluate(el => el.style.left) === läge)
    await page.keyboard.press('o')
    await page.locator('.visning-miniatyr').first().click()
    e2e.kolla('översikten går till vald bild utan extra steg', await page.textContent('.visning-raknare') === '1 / 2')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(100)
    e2e.kolla('Escape lämnar presentationsläget', (await page.locator('.presentation-visning').count()) === 0)

    await page.waitForFunction(() => /Sparat/.test(document.querySelector('#sparat').textContent), null, {
      timeout: 5000,
    })
    await provaSparKö(page, e2e, '/api/presentationer/' + id)
    await page.reload()
    await page.waitForSelector('#duk .p-element')
    e2e.kolla('titeln finns kvar', (await page.inputValue('#titel')) === 'Lägesbild Q4')
    e2e.kolla('bilderna finns kvar', (await page.locator('.slid').count()) === 2)
    e2e.kolla('texten finns kvar', (await page.textContent('#duk .p-text')) === 'Rubrik')
    e2e.kolla('bilden finns kvar', (await page.locator('#duk .p-bild').count()) === 1)
    e2e.kolla(
      'tabellen finns kvar',
      (await page.locator('#duk .p-tabell td').first().innerText()) === 'Cell A',
    )
    e2e.kolla(
      'anteckningen finns kvar',
      (await page.inputValue('#anteckningar')) === 'Första bildens anteckning',
    )

    const [nedladdning] = await Promise.all([
      page.waitForEvent('download'),
      (async () => {
        await page.click('.meny summary:has-text("Arkiv")')
        await page.click('[data-kommando="ladda-ner"]')
      })(),
    ])
    const pptx = await readFile(await nedladdning.path())
    e2e.kolla('pptx-exporten är ett zip-paket', pptx.subarray(0, 2).toString() === 'PK' && pptx.length > 2000)

    const påDisk = JSON.parse(
      await readFile(join(dataDir, 'presentationer', `${id}.json`), 'utf8'),
    )
    e2e.kolla('disken har två bilder', påDisk.slides.length === 2)
    e2e.kolla(
      'disken har text, form och bild',
      påDisk.slides[0].element.some((el) => el.typ === 'text') &&
        påDisk.slides[0].element.some((el) => el.typ === 'form') &&
        påDisk.slides[0].element.some((el) => el.typ === 'bild'),
    )

    // Konflikt: den flik som öppnades först men sparar sist får 409.
    const { page: page2 } = await e2e.nySida(browser)
    await page2.goto(`${server.bas}/presentation?id=${id}`)
    await page2.waitForSelector('#duk .p-text')

    // Båda flikarna skriver med osparade ändringar samtidigt (realistiskt
    // samtidig-redigeringsscenario) — fliken som sparar sist ska få
    // konflikten direkt via sin egen SSE-ström istället för att behöva vänta
    // på ett eget misslyckat sparningsförsök. Skriver man istället EFTER att
    // den andra fliken redan hunnit spara (inga osparade ändringar än) laddar
    // den tysta auto-uppdateringen om sidan istället för att visa konflikt —
    // se "andra fliken uppdateras automatiskt" längre ner.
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
      (efterKonflikt.slides[0].element.find((el) => el.typ === 'text')?.runs ?? [])
        .some((run) => run.text.includes(' A')) &&
        !(efterKonflikt.slides[0].element.find((el) => el.typ === 'text')?.runs ?? [])
          .some((run) => run.text.includes(' B')),
    )

    // Två fräscha flikar på samma presentation: visarindikatorn ska visa den
    // andra personen, och en flik utan osparade ändringar ska tyst ladda om
    // sig själv när den andra sparar — utan att man klickar något.
    const { page: live1 } = await e2e.nySida(browser)
    await live1.goto(`${server.bas}/presentation?id=${id}`)
    await live1.waitForSelector('#duk .p-text')
    const { page: live2 } = await e2e.nySida(browser)
    await live2.goto(`${server.bas}/presentation?id=${id}`)
    await live2.waitForSelector('#duk .p-text')
    await live1.waitForSelector('#pres-visare .dok-visare-person', { timeout: 5000 })
    e2e.kolla('visarindikatorn ser den andra fliken', true)

    await live1.locator('#duk .p-text').dblclick()
    await live1.keyboard.press('End')
    await live1.keyboard.type(' C')
    await live1.waitForTimeout(900)
    await live2.waitForFunction(
      () => document.querySelector('#duk .p-text')?.textContent?.includes(' C'),
      { timeout: 5000 },
    )
    e2e.kolla('andra fliken uppdateras automatiskt', true)
    e2e.kolla(
      'andra fliken fick ingen konflikt av auto-uppdateringen',
      !(await live2.locator('#konflikt').isVisible()),
    )

    const { page: page4 } = await e2e.nySida(browser)
    await page4.goto(`${server.bas}/presentation`)
    await page4.waitForSelector('#ny-presentation')
    await page4.click('.meny summary:has-text("Arkiv")')
    await page4.click('[data-kommando="importera"]')
    await page4.setInputFiles('#filvaljare', join(ROT, 'tests/fixtures/pptx/former.pptx'))
    await page4.waitForURL(/\/presentation\?id=/)
    await page4.waitForSelector('#duk .p-el-form')
    e2e.kolla('pptx-import öppnar presentationen', (await page4.locator('#duk .p-element').count()) === 4)

    const original = await page4.inputValue('#titel')
    await page4.fill('#titel', 'Nytt utkast')
    await page4.click('#verktygsrad [data-kommando="angra"]')
    e2e.kolla('ångra återställer titelfältet', await page4.inputValue('#titel') === original)
    await page4.click('#verktygsrad [data-kommando="gor-om"]')
    e2e.kolla('gör om återställer titeländringen', await page4.inputValue('#titel') === 'Nytt utkast')

    // Om sparningen misslyckas under exporten är filen på servern för gammal.
    await page4.context().route('**/api/presentationer/*', rutt =>
      rutt.fulfill({ status: 503, json: { fel: 'Tillfälligt avbrott' } }))
    let nedladdad = false
    page4.on('download', () => { nedladdad = true })
    await page4.click('.meny summary:has-text("Arkiv")')
    await page4.click('[data-kommando="ladda-ner"]')
    await page4.waitForFunction(() => document.querySelector('#sparat').textContent.includes('Kunde inte spara'))
    await page4.waitForTimeout(300)
    e2e.kolla('misslyckad sparning stoppar export av äldre version',
      !nedladdad && await page4.isVisible('#besked'))

    const { page: översikt } = await e2e.nySida(browser)
    const skapa = async antal => {
      const svar = await fetch(server.bas + '/api/presentationer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slides: Array.from({ length: antal }, (_, i) => ({ anteckningar: 'Åäö 🌍 ' + i })) }),
      })
      const { id } = await svar.json()
      await översikt.goto(server.bas + '/presentation?id=' + id)
      await översikt.waitForSelector('#duk')
      return id
    }
    await skapa(200)
    const verktyg = namn => översikt.locator('#verktygsrad [data-kommando="' + namn + '"]')
    e2e.kolla('vid 200 bilder går det inte att skapa en osparbar bild',
      await verktyg('ny-bild').isDisabled() && await verktyg('duplicera-bild').isDisabled())
    const sortId = await skapa(3)
    const sorterare = översikt.locator('#sorterare-knapp')
    const kort = översikt.locator('.sorterare-kort')
    await översikt.click('.meny summary:has-text("Visa")')
    await översikt.click('[data-kommando="visa-anteckningar"]')
    await sorterare.click()
    await verktyg('ny-bild').click()
    e2e.kolla('öppen sorterare visar ny bild', await kort.count() === 4)
    await verktyg('angra').click()
    e2e.kolla('ångra uppdaterar sorteraren', await kort.count() === 3)
    await sorterare.click()
    e2e.kolla('dold anteckningspanel förblir dold efter sortering', !await översikt.isVisible('.anteckningspanel'))

    await översikt.setViewportSize({ width: 390, height: 844 })
    await översikt.emulateMedia({ colorScheme: 'dark' })
    await översikt.evaluate(() => window.valjTema('svartvit'))
    await sorterare.click()
    const välj = i => översikt.locator('.sorterare-post input').nth(i).check()
    await välj(2)
    await välj(0)
    await översikt.selectOption('#sortera-mal', '1')
    await översikt.click('#sortera-kopiera')
    e2e.kolla('två kopior i ursprunglig ordning får plats på mobil',
      await kort.count() === 5 && await översikt.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await välj(1)
    await välj(2)
    await översikt.click('#sortera-flytta')
    await översikt.click('#sortera-alla')
    await översikt.focus('#sortera-overgang')
    await översikt.selectOption('#sortera-overgang', 'glid')
    await översikt.keyboard.press('Control+z')
    e2e.kolla('alla övergångar kan ångras i ett steg',
      await översikt.locator('.sorterare-post label:has-text("Ingen övergång")').count() === 5)
    await verktyg('gor-om').click()
    await översikt.waitForFunction(() => document.querySelector('#sparat').textContent.startsWith('Sparat'))
    const bilder = (await hämta(översikt, server.bas, sortId)).slides
    e2e.kolla('flytt bevarar ordning och kopior får egna id',
      bilder.map(b => b.anteckningar.at(-1)).join() === '0,1,2,0,2' && new Set(bilder.map(b => b.id)).size === 5)
    e2e.kolla('övergångar sparas för alla markerade bilder', bilder.every(b => b.övergång === 'glid'))

    await välj(2)
    await välj(4)
    await översikt.selectOption('#sortera-overgang', 'svep')
    await välj(2)
    await välj(4)
    await översikt.click('#sortera-visa')
    e2e.kolla('urvalet visar bara markerade bilder med svep',
      await översikt.textContent('.visning-raknare') === '1 / 2' && await översikt.isVisible('.visning-svep'))
    await översikt.keyboard.press('ArrowRight')
    e2e.kolla('sista bilden i urvalet', await översikt.textContent('.visning-raknare') === '2 / 2')
    await översikt.click('.visning-avsluta')
    await kontrolleraUtskrift(översikt)
    await kontrolleraPresentatorsvy(översikt)
    // Trohet mot en importerad pptx: runs i samma stycke ska flyta inline,
    // textrutans marginal ska gälla, ett snitt som saknas ska bytas mot ett
    // som finns med vikten ur namnet, hängande indrag ska synas och en sned
    // kopplingslinje ska ritas med pilspets.
    const { page: trohet } = await e2e.nySida(browser, { viewport: { width: 1440, height: 900 } })
    const trohetSvar = await fetch(server.bas + '/api/presentationer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titel: 'Trohet',
        storlek: { bredd: 1280, hojd: 720 },
        slides: [{
          element: [
            {
              typ: 'text', x: 40, y: 40, bredd: 600, hojd: 80,
              justering: 'vanster', lodratt: 'topp',
              insats: { vanster: 9.6, topp: 4.8, hoger: 9.6, botten: 4.8 },
              runs: [
                { text: 'Vi bygger, ', storlek: 18, farg: '#206050', teckensnitt: 'Urbanist SemiBold' },
                { text: 'tillsammans', storlek: 18, farg: '#b08050', teckensnitt: 'Urbanist' },
              ],
            },
            {
              typ: 'text', x: 40, y: 200, bredd: 600, hojd: 160,
              justering: 'vanster', lodratt: 'topp',
              stycken: [
                { marL: 48, indent: -48 },
                { marL: 48, indent: -48 },
              ],
              runs: [{ text: '01 Första punkten\n02 Andra punkten', storlek: 14 }],
            },
            {
              typ: 'text', x: 40, y: 380, bredd: 600, hojd: 310,
              krympning: { skala: 0.75, minskning: 0.1 },
              stycken: [
                { punkt: '•', radavstand: { andel: 1.1 }, fore: { pt: 6 } },
                { numrering: 'alphaUcPeriod', start: 3 },
                { numrering: 'alphaUcPeriod' }, { punkt: false },
              ],
              runs: [{ text: 'å', versaler: 'all', storlek: 18 },
                { text: 'äö\ntre\nfyra\nslut', versaler: 'small', storlek: 18 }],
            },
            {
              typ: 'bild', fil: (await bildupp.json()).id, bildform: 'ellipse',
              x: 700, y: 380, bredd: 120, hojd: 120,
            },
            {
              typ: 'form', form: 'linje', x: 700, y: 200, bredd: 240, hojd: 160,
              fyllning: 'transparent',
              linje: {
                farg: '#206050', bredd: 2, pilSlut: true,
                fran: { x: 0, y: 1 }, till: { x: 1, y: 0 },
              },
              runs: [],
            },
          ],
        }],
      }),
    })
    const trohetId = (await trohetSvar.json()).id
    await trohet.goto(`${server.bas}/presentation?id=${trohetId}`)
    await trohet.waitForSelector('#duk .p-text')
    const mätt = await trohet.evaluate(() => {
      const texter = [...document.querySelectorAll('#duk .p-el-text')]
      const första = texter[0].querySelector('.p-text')
      const spans = [...första.querySelectorAll('span')]
      const rutor = spans.map((s) => s.getBoundingClientRect())
      const stil = getComputedStyle(spans[0])
      const stycke = texter[1].querySelectorAll('.p-stycke')[1]
      const styckeStil = getComputedStyle(stycke)
      const linje = document.querySelector('#duk .p-form-linje svg line')
      return {
        antalStycken: första.querySelectorAll('.p-stycke').length,
        sammaRad: Math.abs(rutor[0].top - rutor[1].top) < 1,
        iFoljd: rutor[1].left > rutor[0].left,
        vansterMarginal: getComputedStyle(första).paddingLeft,
        snitt: stil.fontFamily,
        vikt: stil.fontWeight,
        original: spans[0].dataset.teckensnitt,
        styckeIndrag: [styckeStil.paddingLeft, styckeStil.textIndent],
        linjePunkter: linje && [linje.getAttribute('x1'), linje.getAttribute('y1'), linje.getAttribute('x2'), linje.getAttribute('y2')],
        pilspets: Boolean(linje?.getAttribute('marker-end')),
      }
    })
    e2e.kolla('runs i samma stycke ligger på samma rad',
      mätt.antalStycken === 1 && mätt.sammaRad && mätt.iFoljd, JSON.stringify(mätt))
    e2e.kolla('textrutans marginal används', mätt.vansterMarginal === '9.6px', mätt.vansterMarginal)
    e2e.kolla('ett snitt som saknas byts mot ett som finns, med vikten ur namnet',
      !/Urbanist/.test(mätt.snitt) && mätt.vikt === '600' && mätt.original === 'Urbanist SemiBold',
      `${mätt.snitt} ${mätt.vikt} ${mätt.original}`)
    e2e.kolla('hängande indrag ritas ut',
      mätt.styckeIndrag[0] === '48px' && mätt.styckeIndrag[1] === '-48px', mätt.styckeIndrag.join(' '))
    e2e.kolla('sned kopplingslinje ritas med pilspets',
      mätt.pilspets && mätt.linjePunkter?.join() === '0,160,240,0', JSON.stringify(mätt.linjePunkter))

    for (const width of [1280, 390]) for (const colorScheme of ['light', 'dark']) {
      await trohet.setViewportSize({ width, height: 900 })
      await trohet.emulateMedia({ colorScheme })
      for (const tema of ['ting', 'candy', 'svartvit']) {
        await trohet.evaluate(t => window.valjTema(t), tema)
        const resultat = await trohet.evaluate(async () => {
          const { läsRuns } = await import('/presentation/duk.js')
          const ruta = document.querySelectorAll('#duk .p-text')[2]
          const rader = [...ruta.children]
          const [a, b] = [...rader[0].children].map(el => getComputedStyle(el))
          return [
            rader.map(r => r.dataset.punkt).join('|'),
            getComputedStyle(rader[0], '::before').content,
            a.textTransform, b.fontVariantCaps, a.fontSize, a.lineHeight,
            getComputedStyle(rader[0]).marginTop,
            läsRuns(ruta).map(r => r.text).join(''),
            getComputedStyle(document.querySelector('#duk .p-bild').parentElement).clipPath.startsWith('ellipse'),
          ]
        })
        e2e.kolla(`listor, bildmask och textpassning ${width} ${colorScheme} ${tema}`,
          resultat.join('/') === '•|C.|D.|/"•"/uppercase/small-caps/18px/18px/8px/åäö\ntre\nfyra\nslut/true', JSON.stringify(resultat))
      }
    }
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
