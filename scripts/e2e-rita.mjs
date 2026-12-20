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

// Formbiblioteket: paletten infogar formen och saneringen behåller den.
async function kontrolleraFormbibliotek(page) {
  await page.click('#formbibliotek-knapp')
  await page.waitForSelector('#formdialog[open] .formlista button')
  const antal = await page.locator('#formlista button').count()
  e2e.kolla('formpaletten visar hela biblioteket', antal === 13, String(antal))
  e2e.kolla(
    'varje form har ett namn, inte bara en bild',
    (await page.locator('#formlista button').allTextContents()).every((text) => text.trim().length > 2),
  )
  const före = await page.locator('#duk .p-el-form').count()
  await page.click('#formlista button[data-form="romb"]')
  await page.waitForTimeout(100)
  e2e.kolla('paletten är stängd efter valet', !(await page.locator('#formdialog').evaluate((d) => d.open)))
  e2e.kolla('romben infogas', (await page.locator('#duk .p-form-romb').count()) === 1)
  e2e.kolla('den nya formen är markerad', await page.locator('#duk .p-element.vald .p-form-romb').count() === 1)
  e2e.kolla('formen lades till utöver de gamla', (await page.locator('#duk .p-el-form').count()) === före + 1)
  await page.click('#verktygsrad [data-kommando="angra"]')
  await page.waitForTimeout(100)
  e2e.kolla('ett ångra tar bort den infogade formen', (await page.locator('#duk .p-form-romb').count()) === 0)
}

// Rutnätet: syns i duken, fäster vid flytt och minns sig över omladdning.
async function kontrolleraRutnat(page) {
  await page.selectOption('#rutnat', '40')
  e2e.kolla('rutnätet syns i duken', await page.locator('#duk.rita-rutnat').count() === 1)
  const form = page.locator('#duk .p-el-form').first()
  await form.click()
  const läget = () => form.evaluate((el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) }))
  const före = await läget()
  await dra(page, form, 23, 17)
  const efter = await läget()
  e2e.kolla('objektet fäster mot rutnätet', efter.x % 40 === 0 && efter.y % 40 === 0, JSON.stringify(efter))
  e2e.kolla('objektet flyttade sig faktiskt', efter.x !== före.x || efter.y !== före.y)
  // Lämna tillbaka geometrin: senare kontroller läser samma ritning.
  await page.keyboard.press('Control+z')
  e2e.kolla('ett ångra återställer flytten', JSON.stringify(await läget()) === JSON.stringify(före))

  await page.reload()
  await page.waitForSelector('#duk .p-element')
  e2e.kolla('rutnätsvalet minns sig', (await page.inputValue('#rutnat')) === '40' &&
    await page.locator('#duk.rita-rutnat').count() === 1)
  await page.selectOption('#rutnat', '0')
  e2e.kolla('rutnätet går att stänga av', await page.locator('#duk.rita-rutnat').count() === 0)
  // Omladdningen tog bort markeringen; välj om inför nästa kontroll.
  await page.locator('#duk .p-el-form').first().click()
}

// SVG-exporten: riktiga figurer, inget <foreignObject>, inga skript.
async function kontrolleraSvg(page) {
  const text = await page.evaluate(async () => {
    const svar = await fetch(`/api/ritningar/${new URLSearchParams(location.search).get('id')}`)
    const ritning = await svar.json()
    const { ritningTillSvg } = await import('/rita/svg.js')
    return ritningTillSvg(ritning.sidor[0], ritning.storlek, ritning.tema)
  })
  e2e.kolla('svg börjar med en xml-deklaration', text.startsWith('<?xml'))
  e2e.kolla('svg har rätt storlek', /width="960" height="540"/.test(text), text.slice(0, 200))
  e2e.kolla('svg innehåller riktiga figurer', /<rect |<ellipse |<polygon |<line /.test(text))
  e2e.kolla('svg använder inte foreignObject', !/foreignObject/.test(text))
  e2e.kolla('svg innehåller inga skript', !/<script|javascript:/i.test(text))
  const taggar = [...text.matchAll(/<(\w+)[\s/>]/g)].map((m) => m[1])
  e2e.kolla('svg bär med sig texten som text', taggar.includes('text'), taggar.join(','))
  const diagonal = await page.evaluate(async () => {
    const { ritningTillSvg } = await import('/rita/svg.js')
    const linje = { fran: { x: 0, y: 1 }, till: { x: 1, y: 0 } }
    const element = [{ typ: 'form', form: 'linje', x: 5, y: 10, bredd: 90, hojd: 50, linje }]
    return ritningTillSvg({ element }, { bredd: 200, hojd: 100 })
  })
  e2e.kolla('sned linje från Draw behåller riktningen i SVG', diagonal.includes('<line x1="5" y1="60" x2="95" y2="10"'))
  const dukEfter = await page.locator('body > div[style*="-20000px"]').count()
  e2e.kolla('mätkopian städas bort efter exporten', dukEfter === 0)
}

async function kontrolleraMått(page) {
  await meny(page, 'matt')
  await page.fill('#matt [name=x]', '420')
  await page.fill('#matt [name=bredd]', '160')
  await page.fill('#matt [name=rotation]', '12')
  await page.selectOption('#fastpunkt', 'hoger')
  await page.click('#matt button[type=submit]')
  e2e.kolla('exakt position, bredd och rotation', await page.locator('#duk .vald').evaluate(el =>
    el.style.left === '420px' && el.style.width === '160px' && el.style.transform === 'rotate(12deg)'))
  await meny(page, 'matt')
  e2e.kolla('formens fästpunkt bevaras', await page.inputValue('#fastpunkt') === 'hoger')
  await page.click('#matt-avbryt')
  await page.keyboard.press('Control+z')
}

async function provaFlerLager(page) {
  const storlek = page.viewportSize()
  for (const [bredd, tema, läge, lager, hörn] of [
    [storlek.width,'ting','light','mellan1','topp-vanster'],
    [390,'svartvit','dark','mellan2','botten-hoger'],
    [390,'candy','light','mellan3','topp-hoger'],
  ]) {
    await page.setViewportSize({ width:bredd, height:840 })
    await page.emulateMedia({ colorScheme:läge })
    await page.evaluate(id => valjTema(id), tema)
    const form = page.locator('#duk > .p-el-form').first()
    await form.click()
    await meny(page, 'matt')
    await page.selectOption('#fastpunkt', hörn)
    await page.click('#matt button[type=submit]')
    await meny(page, 'lager')
    await page.selectOption('#placering', lager)
    await page.selectOption('#'+lager, 'dolt')
    await page.click('#lager button[value=ok]')
    e2e.kolla(tema + ' döljer bara markerad form i ' + lager, !await form.isVisible() && await page.locator('#duk > .p-el-text').first().isVisible())
    await page.waitForFunction(() => /Sparat/.test(document.querySelector('#sparat').textContent))
    await page.reload()
    await page.waitForSelector('#duk > .p-el-text')
    await meny(page, 'lager')
    e2e.kolla(tema + ' minns lagerläget', await page.inputValue('#'+lager) === 'dolt')
    await page.selectOption('#'+lager, '')
    await page.click('#lager button[value=ok]')
    await form.click()
    await meny(page, 'matt')
    e2e.kolla(tema + ' minns fästpunkten', await page.inputValue('#fastpunkt') === hörn)
    await page.click('#matt-avbryt')
    await meny(page, 'lager')
    await page.selectOption('#placering', 'forgrund')
    await page.click('#lager button[value=ok]')
  }
  await page.evaluate(() => valjTema('ting'))
  await page.emulateMedia({ colorScheme:'light' })
  await page.setViewportSize(storlek)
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
  await meny(page, 'markera-alla')
  await meny(page, 'gruppera')
  await page.waitForFunction(() => /Sparat/.test(document.querySelector('#sparat').textContent))
  for (const format of ['svg', 'odg']) {
    const väntar = page.waitForEvent('download')
    await meny(page, 'ladda-ner-' + format)
    const fil = await väntar
    const bytes = await readFile(await fil.path())
    if (format === 'svg') e2e.kolla('SVG tar med bilder även i undergrupper', bytes.includes('<image href="data:image/png'))
    const svar = await page.request.post(new URL('/api/ritningar/import?namn=ny.' + format, page.url()).href, { data:bytes })
    const ritning = await svar.json()
    const sida = ritning.sidor?.at(format === 'svg' ? 0 : 1)
    const barn = sida?.element[0]?.barn?.find(el => el.typ === 'grupp')?.barn
    e2e.kolla(format + ' behåller grupper i två nivåer och bild', barn?.length === 4 && barn.some(el => el.typ === 'bild'), ritning.fel)
    if (format === 'odg') e2e.kolla('ODG behåller alla sidor och kopplingen', ritning.sidor?.length === 3 && ritning.sidor[0].kopplingar?.length === 1)
  }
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

    await kontrolleraFormbibliotek(page)
    await kontrolleraRutnat(page)
    await kontrolleraSvg(page)
    await kontrolleraMått(page)
    const lagerkopia = await fetch(`${server.bas}/api/ritningar`, {
      method:'POST', headers:{ 'Content-Type':'application/json' },
      body:JSON.stringify({ sidor:[{ element:[{ typ:'text', runs:[{ text:'Åäö 🎨' }] }, { typ:'form', x:420 }] }] }),
    }).then(svar => svar.json())
    const { page: lagersida } = await e2e.nySida(browser)
    await lagersida.goto(`${server.bas}/rita?id=${lagerkopia.id}`)
    await lagersida.waitForSelector('#duk .p-el-form')
    await provaFlerLager(lagersida)
    await lagersida.close()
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
