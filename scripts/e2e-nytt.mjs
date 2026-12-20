// E2E för sidan Nytt i ting: posterna visas dag för dag, filter och sökning
// fungerar med mus och tangentbord, sidan nås från skalet och skrivbordet,
// och mobilbredden saknar sidspill i ljust och mörkt läge.

import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import {
  ROT,
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()
const poster = JSON.parse(await readFile(join(ROT, 'web/nytt/nytt.json'), 'utf8'))
const dagar = new Set(poster.map((post) => post.datum))
const antalAv = (villkor) => poster.filter(villkor).length

async function synliga(page) {
  return page.locator('.nytt-post').count()
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-nytt-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  const { page } = await e2e.nySida(browser)
  try {
    // Vägen in: skrivbordet och appväxlaren.
    await page.goto(server.bas + '/', { waitUntil: 'networkidle' })
    await page.click('.kontor-lankar a[href="/nytt"]')
    await page.waitForSelector('.nytt-post')
    e2e.kolla('skrivbordet länkar till Nytt i ting', new URL(page.url()).pathname === '/nytt')

    // Rutan på skrivbordet ska ha samma form som de andra apparna och ligga
    // sist i rutnätet. Det får bara finnas ett ställe som leder till /nytt.
    await page.goto(server.bas + '/', { waitUntil: 'networkidle' })
    await page.waitForSelector('.kontor-lankar a[href="/nytt"]')
    const ruta = await page.evaluate(() => {
      const länkar = [...document.querySelectorAll('.kontor-lankar > a')]
      const nytt = länkar.at(-1)
      const form = (nod) => {
        const låda = nod.getBoundingClientRect()
        const stil = getComputedStyle(nod)
        return [Math.round(låda.width), Math.round(låda.height), stil.display,
          stil.borderRadius, stil.boxShadow, stil.gridAutoFlow].join('|')
      }
      return {
        sist: nytt?.getAttribute('href'),
        // Skalets egen rad räknas inte: den hör till appväxlaren, inte sidan.
        länkar: [...document.querySelectorAll('a[href="/nytt"]')]
          .filter((nod) => !nod.closest('#ting-skal')).length,
        ikon: nytt?.querySelector('svg use')?.getAttribute('href'),
        svgMått: form(nytt.querySelector('svg')) === form(länkar[0].querySelector('svg')),
        samma: form(nytt) === form(länkar[0]),
      }
    })
    e2e.kolla('Nytt i ting är en ruta sist i rutnätet', ruta.sist === '/nytt', ruta.sist)
    e2e.kolla('rutan har samma form och storlek som de andra', ruta.samma && ruta.svgMått)
    e2e.kolla('rutan har en egen ikon i appar.svg', ruta.ikon === '/kontor/appar.svg#nytt', ruta.ikon)
    e2e.kolla('skrivbordet leder till Nytt i ting på ett enda ställe', ruta.länkar === 1, `${ruta.länkar} länkar`)

    await page.goto(server.bas + '/kontakter', { waitUntil: 'networkidle' })
    await page.click('#ting-skal .skal-appar')
    await page.click('#ting-skal .skal-panel .skal-nytt')
    await page.waitForSelector('.nytt-post')
    e2e.kolla('appväxlaren öppnar Nytt i ting', new URL(page.url()).pathname === '/nytt')
    e2e.kolla('sidan har skalet med temaväljare och konto',
      await page.locator('#temaknapp').count() === 1 && await page.locator('.skal-avatar').count() === 1)

    await page.keyboard.press('Tab')
    e2e.kolla('Första tabbstoppet hoppar över skalet', await page.locator('.skal-hoppa:focus').count())
    await page.keyboard.press('Enter')
    e2e.kolla('Hopplänken fokuserar innehållet', await page.locator('main:focus').count())

    // Posterna.
    e2e.kolla('alla poster visas', await synliga(page) === poster.length, `${await synliga(page)} av ${poster.length}`)
    e2e.kolla('posterna är grupperade per dag', await page.locator('.nytt-dag').count() === dagar.size)
    const dagordning = await page.locator('.nytt-dag').evaluateAll((noder) => noder.map((nod) => nod.dataset.datum))
    e2e.kolla('senaste dagen står överst',
      dagordning.join() === [...dagar].sort().reverse().join(), dagordning.join())
    const första = page.locator('.nytt-post').first()
    e2e.kolla('en post visar typ, app, rubrik och text',
      (await första.locator('.nytt-typ').textContent()).length > 0 &&
      (await första.locator('.nytt-appnamn').textContent()).length > 0 &&
      (await första.locator('.nytt-rubrik').textContent()) === poster[0].rubrik &&
      (await första.locator('.nytt-text').textContent()) === poster[0].text)
    e2e.kolla('dagrubriken är ett datum i klartext',
      /\d{4}/.test(await page.locator('.nytt-dagrubrik time').first().textContent()) &&
      await page.locator('.nytt-dagrubrik time').first().getAttribute('datetime') === dagordning[0])
    await e2e.taSkarmbild(page, 'e2e-nytt')

    // Filter på typ.
    for (const typ of ['funktion', 'rattning', 'iakttagelse', 'jamforelse']) {
      await page.click(`.nytt-val[data-typ="${typ}"]`)
      const väntat = antalAv((post) => post.typ === typ)
      const typer = await page.locator('.nytt-post').evaluateAll((noder) => noder.map((nod) => nod.dataset.typ))
      e2e.kolla(`typfiltret ${typ} visar bara den typen`,
        typer.length === väntat && typer.every((t) => t === typ), `${typer.length} av väntade ${väntat}`)
      if (!väntat) {
        e2e.kolla(`typfiltret ${typ} utan poster visar ett tomt läge`, await page.locator('.tillstand-tomt').count() === 1)
      }
    }
    e2e.kolla('valt filter markeras med aria-pressed',
      await page.getAttribute('.nytt-val[data-typ="jamforelse"]', 'aria-pressed') === 'true' &&
      await page.getAttribute('.nytt-val[data-typ="alla"]', 'aria-pressed') === 'false')
    await page.click('.nytt-val[data-typ="alla"]')

    // Filter på app.
    const appar = await page.locator('#app-filter option').evaluateAll((noder) => noder.map((nod) => nod.value))
    e2e.kolla('appfiltret listar apparna som har poster',
      appar[0] === 'alla' && new Set(appar.slice(1)).size === new Set(poster.map((post) => post.app)).size)
    const app = poster[0].app
    await page.selectOption('#app-filter', app)
    e2e.kolla('appfiltret visar bara vald app',
      await synliga(page) === antalAv((post) => post.app === app) &&
      (await page.locator('.nytt-post').evaluateAll((noder) => noder.every((nod) => nod.dataset.app === noder[0].dataset.app))))

    // Filter kombineras och hamnar i adressen, så att en omladdning behåller dem.
    await page.click('.nytt-val[data-typ="funktion"]')
    const kombinerat = antalAv((post) => post.app === app && post.typ === 'funktion')
    e2e.kolla('typ och app kombineras', await synliga(page) === kombinerat)
    e2e.kolla('filtren står i adressen', page.url().includes('typ=funktion') && page.url().includes(`app=${app}`))
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('.nytt-post, .tillstand-tomt')
    e2e.kolla('filtren överlever en omladdning',
      await synliga(page) === kombinerat &&
      await page.getAttribute('.nytt-val[data-typ="funktion"]', 'aria-pressed') === 'true' &&
      await page.inputValue('#app-filter') === app)
    e2e.kolla('antalet berättar hur många som visas',
      (await page.textContent('#nytt-antal')).includes(`av ${poster.length}`))
    await page.goto(server.bas + '/nytt', { waitUntil: 'networkidle' })
    await page.waitForSelector('.nytt-post')

    // Sökning.
    const ord = poster[0].rubrik.split(/\s+/).sort((a, b) => b.length - a.length)[0].toLocaleLowerCase('sv')
    const hö = (post) => `${post.rubrik} ${post.text}`.toLocaleLowerCase('sv')
    await page.fill('#sok', ord.toLocaleUpperCase('sv'))
    const träffar = await synliga(page)
    e2e.kolla('sökningen hittar poster oavsett versaler',
      träffar >= antalAv((post) => hö(post).includes(ord)) && träffar >= 1 && träffar < poster.length + 1,
      `${träffar} träffar på ”${ord}”`)
    await page.fill('#sok', 'zzqx finns inte')
    await page.waitForSelector('.tillstand-tomt')
    e2e.kolla('sökning utan träffar visar ett tomt läge med återställning',
      await synliga(page) === 0 && await page.locator('.tillstand-tomt button').count() === 1)
    await page.click('.tillstand-tomt button')
    e2e.kolla('Rensa filter visar allt igen',
      await synliga(page) === poster.length && await page.inputValue('#sok') === '' &&
      new URL(page.url()).search === '')

    e2e.kolla('Rensa filter återför fokus till sökfältet', await page.locator('#sok:focus').count())
    e2e.kolla('Kortkommandot kan stängas av', await page.locator('#snabbsok').count())
    if (await page.locator('#snabbsok').count()) {
      await page.uncheck('#snabbsok')
      await page.reload()
      await page.waitForSelector('.nytt-post')
      await page.keyboard.press('/')
      e2e.kolla('Avstängt kortkommando överlever omladdning', !await page.locator('#sok:focus').count())
      await page.check('#snabbsok')
    }

    // Tangentbord: snedstreck till sökfältet, Escape tömmer, filtren nås med Tab.
    await page.locator('.nytt-topp h1').click()
    await page.keyboard.press('/')
    e2e.kolla('snedstreck flyttar fokus till sökfältet',
      await page.evaluate(() => document.activeElement?.id === 'sok'))
    await page.keyboard.type('tema')
    e2e.kolla('sökning från tangentbordet filtrerar', await synliga(page) < poster.length)
    await page.keyboard.press('Escape')
    e2e.kolla('Escape tömmer sökfältet', await page.inputValue('#sok') === '' && await synliga(page) === poster.length)
    await page.focus('.nytt-val[data-typ="alla"]')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    e2e.kolla('typfiltren går att välja med Tab och Enter',
      await page.getAttribute('.nytt-val[data-typ="funktion"]', 'aria-pressed') === 'true' &&
      await synliga(page) === antalAv((post) => post.typ === 'funktion'))
    const fokusring = await page.evaluate(() => {
      const stil = getComputedStyle(document.activeElement)
      return stil.outlineStyle !== 'none' && parseFloat(stil.outlineWidth) >= 2
    })
    e2e.kolla('fokus syns på filterknappen', fokusring)
    await page.click('.nytt-val[data-typ="alla"]')

    // Nyhetsmärket: en liten ring med antalet nyheter sedan senaste besöket.
    // Tjänstearbetaren hämtar datafilen förbi page.route, så antalen provas i
    // en egen flik utan tjänstearbetare.
    const märkeKontext = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })
    const märke = await märkeKontext.newPage()
    e2e.sidor.push({ kontext: märkeKontext, page: märke })
    märke.on('pageerror', (fel) => e2e.sidfel.push(fel.message))
    const falska = (antal) => Array.from({ length: antal }, (_, i) => ({
      datum: '2026-12-20', typ: 'funktion', app: 'ting', rubrik: `Nyhet ${i + 1}`, text: `Text ${i + 1}.`,
    }))
    const nyhetsfil = (antal) => märke.route('**/nytt/nytt.json', (rutt) => rutt.fulfill({
      contentType: 'application/json', body: JSON.stringify(falska(antal)),
    }))
    const sättBesök = (dag, antal) => märke.evaluate(([d, a]) => {
      localStorage.setItem('ting-nytt-besok', JSON.stringify({ tid: '2026-01-01T00:00:00.000Z', dag: d, antal: a }))
    }, [dag, antal])
    const märkenPå = (väljare) => märke.locator(väljare + ' .nytt-marke').allTextContents()
    const allaMärken = () => märke.locator('.nytt-marke').count()
    const laddaStart = async () => {
      await märke.reload({ waitUntil: 'networkidle' })
      await märke.waitForSelector('.kontor-lankar a[href="/nytt"]')
    }

    await nyhetsfil(7)
    await märke.goto(server.bas + '/', { waitUntil: 'networkidle' })
    await märke.waitForSelector('.kontor-lankar a[href="/nytt"]')
    await märke.waitForFunction(() => localStorage.getItem('ting-nytt-besok') !== null)
    e2e.kolla('första besöket räknas som läst och visar inget märke', await allaMärken() === 0,
      (await märke.locator('.nytt-marke').allTextContents()).join())

    await sättBesök('2026-12-19', 0)
    await laddaStart()
    await märke.waitForSelector('.kontor-lankar .nytt-marke')
    const sju = {
      ruta: await märkenPå('.kontor-lankar a[href="/nytt"]'),
      knapp: await märkenPå('.skal-appar'),
      rad: await märkenPå('.skal-panel .skal-nytt'),
    }
    e2e.kolla('märket visar antalet på rutan, i växlaren och på växlarknappen',
      [sju.ruta, sju.knapp, sju.rad].every((värden) => värden.join() === '7'), JSON.stringify(sju))
    e2e.kolla('märket är runt och följer temat', await märke.evaluate(() => {
      const stil = getComputedStyle(document.querySelector('.kontor-lankar .nytt-marke'))
      const prov = document.createElement('i')
      prov.style.color = 'var(--accent)'
      document.body.append(prov)
      const accent = getComputedStyle(prov).color
      prov.remove()
      return parseFloat(stil.borderRadius) >= 9 && stil.backgroundColor === accent
    }))
    e2e.kolla('siffran läses begripligt av skärmläsare',
      await märke.getAttribute('.kontor-lankar a[href="/nytt"]', 'aria-label') ===
        'Nytt i ting, 7 nyheter sedan ditt senaste besök' &&
      (await märke.getAttribute('.skal-panel .skal-nytt', 'aria-label') ?? '').includes('7 nyheter') &&
      (await märke.getAttribute('.skal-appar', 'aria-label') ?? '').includes('7 nyheter') &&
      await märke.locator('.nytt-marke:not([aria-hidden="true"])').count() === 0,
      await märke.getAttribute('.skal-appar', 'aria-label'))

    // Poster som läggs till samma dag som besöket räknas från antalet då.
    await sättBesök('2026-12-20', 5)
    await laddaStart()
    await märke.waitForSelector('.kontor-lankar .nytt-marke')
    e2e.kolla('poster samma dag som besöket räknas från antalet då',
      (await märkenPå('.kontor-lankar a[href="/nytt"]')).join() === '2')

    await märke.unroute('**/nytt/nytt.json')
    await nyhetsfil(140)
    await sättBesök('2026-12-19', 0)
    await laddaStart()
    await märke.waitForSelector('.kontor-lankar .nytt-marke')
    e2e.kolla('fler än 99 nyheter visas som 99+',
      (await märkenPå('.kontor-lankar a[href="/nytt"]')).join() === '99+')

    await sättBesök('2027-01-01', 0)
    await laddaStart()
    e2e.kolla('inget märke alls när antalet är noll',
      await allaMärken() === 0 &&
      await märke.getAttribute('.skal-appar', 'aria-label') === 'Appar' &&
      await märke.getAttribute('.kontor-lankar a[href="/nytt"]', 'aria-label') === null)

    // Märket följer med till alla appar och nollställs av ett besök på sidan.
    await sättBesök('2026-12-19', 0)
    await märke.goto(server.bas + '/kontakter', { waitUntil: 'networkidle' })
    await märke.waitForSelector('.skal-appar .nytt-marke')
    e2e.kolla('märket syns i skalet i andra appar', (await märkenPå('.skal-appar')).join() === '99+')
    await märke.setViewportSize({ width: 390, height: 844 })
    await märke.reload({ waitUntil: 'networkidle' })
    await märke.waitForSelector('.mobilrad .nytt-marke')
    const mobilMärke = await märke.evaluate(() => {
      const rad = document.querySelector('.mobilrad').getBoundingClientRect()
      const nod = document.querySelector('.mobilrad .nytt-marke').getBoundingClientRect()
      return { inom: nod.top >= rad.top && nod.right <= rad.right && nod.bottom <= rad.bottom, höjd: nod.height }
    })
    e2e.kolla('mobil: knappen Mer bär märket utan att trängas',
      mobilMärke.inom && mobilMärke.höjd >= 16 &&
      await märke.getByRole('button', { name: 'Mer', exact: true }).count() === 1,
      JSON.stringify(mobilMärke))
    await märke.setViewportSize({ width: 1280, height: 800 })

    await märke.goto(server.bas + '/nytt', { waitUntil: 'networkidle' })
    await märke.waitForSelector('.nytt-post')
    e2e.kolla('nyhetssidan själv visar inget märke', await allaMärken() === 0)
    await märke.goto(server.bas + '/kontakter', { waitUntil: 'networkidle' })
    await märke.waitForSelector('.skal-appar')
    e2e.kolla('ett besök på sidan nollställer märket', await allaMärken() === 0,
      (await märke.locator('.nytt-marke').allTextContents()).join())
    await märke.unroute('**/nytt/nytt.json')

    // Posttext får aldrig tolkas som HTML, och en trasig fil ska ge ett begripligt fel.
    // Tjänstearbetaren hämtar datafilen själv, förbi page.route, så de här
    // stegen körs i en egen flik utan tjänstearbetare.
    const kontext = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })
    const prov = await kontext.newPage()
    e2e.sidor.push({ kontext, page: prov })
    prov.on('pageerror', (fel) => e2e.sidfel.push(fel.message))
    await prov.goto(server.bas + '/nytt', { waitUntil: 'networkidle' })
    await prov.route('**/nytt/nytt.json', (rutt) => rutt.fulfill({
      contentType: 'application/json',
      body: JSON.stringify([
        { datum: '2026-12-21', typ: 'rattning', app: 'mail', rubrik: '<img src=x onerror="window.__xss=1">Räksmörgås 🎉', text: '<b>fet</b> ' + 'långtord'.repeat(60) },
        { datum: 'inte ett datum', typ: 'funktion', app: 'mail', rubrik: 'Ska inte visas', text: 'x' },
        { datum: '2026-12-19', typ: 'okänd', app: 'nyapp', rubrik: 'Okänd typ och app', text: 'Visas ändå.' },
      ]),
    }))
    await prov.reload({ waitUntil: 'networkidle' })
    await prov.waitForSelector('.nytt-post')
    e2e.kolla('posttext visas som text, aldrig som HTML',
      await prov.locator('.nytt-post img, .nytt-post b').count() === 0 &&
      await prov.evaluate(() => window.__xss === undefined) &&
      (await prov.locator('.nytt-rubrik').first().textContent()).includes('Räksmörgås 🎉'))
    e2e.kolla('poster utan giltigt datum hoppas över och okända värden visas ändå',
      await synliga(prov) === 2 && await prov.locator('.nytt-dag').count() === 2 &&
      (await prov.locator('#app-filter option').allTextContents()).includes('nyapp'),
      `${await prov.locator('.nytt-post').count()} poster, ${await prov.locator('.nytt-dag').count()} dagar, ${await prov.locator('#app-filter option').allTextContents()}`)
    e2e.kolla('ett långt ord utan mellanrum spiller inte i sidled',
      await prov.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
        document.querySelector('.nytt-ram').scrollWidth <= document.querySelector('.nytt-ram').clientWidth))
    await prov.unroute('**/nytt/nytt.json')

    await prov.route('**/nytt/nytt.json', (rutt) => rutt.fulfill({ contentType: 'application/json', body: '{ trasig' }))
    await prov.reload({ waitUntil: 'networkidle' })
    await prov.waitForSelector('.tillstand-fel')
    e2e.kolla('en trasig nyhetsfil ger ett fel med Försök igen',
      (await prov.textContent('.tillstand-fel')).includes('gick inte att tolka') &&
      await prov.locator('.tillstand-fel button').count() === 1)
    await prov.fill('#sok', 'Åäö')
    e2e.kolla('Sökning vid läsfel lämnar Försök igen åtkomlig', await prov.isVisible('.tillstand-fel button'))
    await prov.fill('#sok', '')
    await prov.unroute('**/nytt/nytt.json')
    await prov.click('.tillstand-fel button')
    await prov.waitForSelector('.nytt-post')
    e2e.kolla('Försök igen läser in nyheterna', await synliga(prov) === poster.length)

    e2e.kolla('Försök igen återför fokus till sökfältet', await prov.locator('#sok:focus').count())

    // Teman: sidan ska läsa temats färger i ljust och mörkt läge.
    for (const läge of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: läge })
      for (const tema of ['ting', 'svartvit', '8-bit']) {
        await page.evaluate((id) => window.valjTema(id), tema)
        // Vänta på själva färgövergången även när Chrome har fullt upp.
        await page.locator('.nytt-val[aria-pressed="true"]').first().evaluate(async knapp => {
          await Promise.all(knapp.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished))
        })
        const färger = await page.evaluate(() => {
          const rot = getComputedStyle(document.documentElement)
          const lös = (namn) => {
            const prov = document.createElement('i')
            prov.style.color = `var(--${namn})`
            document.body.append(prov)
            const färg = getComputedStyle(prov).color
            prov.remove()
            return färg
          }
          const kort = getComputedStyle(document.querySelector('.nytt-post'))
          const vald = getComputedStyle(document.querySelector('.nytt-val[aria-pressed="true"]'))
          return {
            kort: kort.backgroundColor === lös('ark') && kort.color === lös('bleck'),
            vald: vald.backgroundColor === lös('accent') && vald.color === lös('ark'),
            schema: rot.getPropertyValue('--ark').trim(),
          }
        })
        e2e.kolla(`${tema} (${läge}): kort och valt filter följer temat`, färger.kort && färger.vald, JSON.stringify(färger))
      }
    }
    await page.evaluate(() => window.valjTema('ting'))
    await page.emulateMedia({ colorScheme: 'light' })

    // Mobil.
    for (const läge of ['light', 'dark']) {
      const mobil = await e2e.nySida(browser, { viewport: { width: 390, height: 844 } })
      await mobil.page.emulateMedia({ colorScheme: läge })
      await mobil.page.goto(server.bas + '/nytt', { waitUntil: 'networkidle' })
      await mobil.page.waitForSelector('.nytt-post')
      await mobil.page.waitForSelector('.mobilrad')
      const mått = await mobil.page.evaluate(() => {
        const rot = document.documentElement
        const rad = document.querySelector('.mobilrad').getBoundingClientRect()
        const små = []
        for (const nod of document.querySelectorAll('.nytt-ram button, .nytt-ram select, .topprad input')) {
          const { width, height } = nod.getBoundingClientRect()
          if (width < 44 || height < 44) små.push(`${nod.id || nod.dataset.typ} ${Math.floor(width)}×${Math.floor(height)}`)
        }
        const sista = [...document.querySelectorAll('.nytt-post')].at(-1)
        sista.scrollIntoView({ block: 'end' })
        return {
          spill: rot.scrollWidth - rot.clientWidth,
          botten: Math.round(rad.bottom) === innerHeight && rad.height >= 44,
          små,
          fält: parseFloat(getComputedStyle(document.querySelector('#sok')).fontSize),
          sistaSynlig: sista.getBoundingClientRect().bottom <= rad.top + 1,
        }
      })
      e2e.kolla(`mobil (${läge}) utan sidspill`, mått.spill === 0, `${mått.spill}px`)
      e2e.kolla(`mobil (${läge}) visar bottenraden`, mått.botten)
      e2e.kolla(`mobil (${läge}) har minst 44 × 44 px tryckytor`, !mått.små.length, mått.små.join(', '))
      e2e.kolla(`mobil (${läge}) har minst 16 px i sökfältet`, mått.fält >= 16, `${mått.fält}px`)
      e2e.kolla(`mobil (${läge}): sista posten går att rulla fram ovanför bottenraden`, mått.sistaSynlig)
      if (läge === 'light') {
        await mobil.page.getByRole('button', { name: 'Mer', exact: true }).click()
        await mobil.page.waitForSelector('.skal-panel .skal-nytt')
        e2e.kolla('mobil: Nytt i ting finns under Mer', await mobil.page.locator('.skal-panel .skal-nytt').isVisible())
        await mobil.page.getByRole('button', { name: 'Mer', exact: true }).click()
        await mobil.page.click('.nytt-val[data-typ="rattning"]')
        e2e.kolla('mobil: typfiltret fungerar',
          await mobil.page.locator('.nytt-post').count() === antalAv((post) => post.typ === 'rattning'))
        await mobil.page.click('.nytt-val[data-typ="alla"]')
        await mobil.page.evaluate(() => document.querySelector('.nytt-ram').scrollTo(0, 0))
      }
      await e2e.taSkarmbild(mobil.page, `e2e-nytt-mobil-${läge === 'light' ? 'ljus' : 'mork'}`)
    }

    // Utan inloggning lämnas varken sidan eller datafilen ut. Testservern
    // loggar in alla från den egna maskinen, så det här kräver en server
    // med riktig inloggning.
    const låstData = await skapaDataKatalog('ting-e2e-nytt-last-')
    const låst = await startaServer(låstData, { inloggning: 'riktig' })
    try {
      const svar = await fetch(låst.bas + '/nytt/nytt.json', { redirect: 'manual' })
      const sida = await fetch(låst.bas + '/nytt', { redirect: 'manual' })
      e2e.kolla('utan inloggning lämnas nyheterna inte ut',
        svar.status === 404 && sida.status === 302 &&
        (sida.headers.get('location') ?? '').startsWith('/inloggning?nasta=%2Fnytt'),
        `${svar.status} ${sida.status} ${sida.headers.get('location')}`)
    } finally {
      låst.barn.kill('SIGTERM')
      await rm(låstData, { recursive: true, force: true })
    }

    const oväntade = e2e.sidfel.filter((text) => !/Failed to load resource/.test(text))
    e2e.kolla('inga sidfel på Nytt i ting', oväntade.length === 0, oväntade.join(' | '))
  } finally {
    await e2e.stäng(browser, server, dataDir)
  }
  e2e.sammanfatta()
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
