import { testaTillgänglighet, testaSkal } from './e2e/tillganglighet.mjs'
import { testaInnehåll, testaKontorssök, testaFilsök, testaVäxlare, testaStartfel } from './e2e/start.mjs'
import { loggaInSida, skapaDataKatalog, skapaE2E, skapaWebbläsare, startaServer } from './e2e/hjalp.mjs'

const teman = ['ting', 'strikt', 'candy', 'cartoon', 'google', 'microsoft', 'libreoffice', 'flower-power', '8-bit', 'svartvit']
const e2e = skapaE2E()
const dataDir = await skapaDataKatalog('ting-e2e-teman-')
const browser = await skapaWebbläsare()
const server = await startaServer(dataDir, { inloggning: 'riktig' })

try {
  const { page } = await e2e.nySida(browser)
  await page.goto(server.bas + '/inloggning')
  async function kontrolleraNamn(vy) {
    for (const roll of ['button', 'menuitem', 'menuitemradio', 'menu', 'dialog']) {
      const utanNamn = page.getByRole(roll, { name: '', exact: true })
      e2e.kolla(vy + ' har inga namnlösa ' + roll, !await utanNamn.count())
    }
  }
  await kontrolleraNamn('Inloggning')
  const aktivt = () => page.getAttribute('html', 'data-tema')
  e2e.kolla('ting är förvalt', await aktivt() === 'ting')
  await page.evaluate(() => localStorage.setItem('ting-tema', 'okänt'))
  await page.reload()
  e2e.kolla('okända värden ger standardtemat', await aktivt() === 'ting')
  await page.evaluate(() => localStorage.setItem('ting-tema', 'candy'))
  await page.reload()
  e2e.kolla('inloggningen läser temat och dess färger utan session',
    await aktivt() === 'candy' && await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() !== ''))
  await kontrolleraAllaLoggor(page, 'inloggning')
  await page.press('#epost', 'Enter')
  await page.focus('#lankKnapp')
  await testaTillgänglighet(page, teman, e2e.kolla, 'inloggning')
  await page.evaluate(() => valjTema('candy'))
  await loggaInSida(page, server.bas)
  e2e.kolla('startsidan behåller temat efter inloggning', await aktivt() === 'candy')

  for (const läge of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: läge })
    const accenter = new Set()
    for (const tema of teman) {
      await page.click('#temaknapp')
      const prov = await page.locator(`[data-temaval="${tema}"] span`).evaluate(
        el => getComputedStyle(el).getPropertyValue('--accent').trim(),
      )
      await page.click(`[data-temaval="${tema}"]`)
      const namn = `${tema} (${läge})`
      e2e.kolla(namn + ' väljs direkt', await aktivt() === tema)
      await kontrolleraLogga(page, 'startsida ' + namn, läge)
      const färger = await page.evaluate(() => {
        const stil = getComputedStyle(document.documentElement)
        return Object.fromEntries(['accent', 'ark', 'papper', 'bleck', 'damp', 'accent-mjuk']
          .map(namn => [namn, stil.getPropertyValue('--' + namn).trim()]))
      })
      e2e.kolla(namn + ' har egen accent som motsvarar provet',
        färger.accent === prov && !accenter.has(prov) && prov.length > 0)
      accenter.add(prov)
      for (const yta of ['ark', 'papper', 'accent-mjuk']) {
        for (const text of ['bleck', 'damp', 'accent']) {
          const kvot = kontrast(färger[text], färger[yta])
          e2e.kolla(namn + ' ' + text + ' på ' + yta, kvot >= 4.5, kvot.toFixed(2))
        }
      }
      await page.reload()
      e2e.kolla(namn + ' överlever omladdning', await aktivt() === tema)
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  for (const läge of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: läge })
    await page.evaluate(() => valjTema('ting'))
    await page.focus('#temaknapp')
    await page.keyboard.press('Enter')
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    e2e.kolla('Svartvit kan väljas med tangentbord på mobil ' + läge, await aktivt() === 'svartvit')
    e2e.kolla('Svartvit har synligt fokus, dold vik och plats på mobil ' + läge, await page.evaluate(() => {
      const knapp = document.querySelector('#temaknapp')
      const fokus = getComputedStyle(knapp)
      return knapp.matches(':focus-visible') && fokus.outlineStyle === 'solid' &&
        parseFloat(fokus.outlineWidth) >= 2 && getComputedStyle(document.querySelector('.vik')).display === 'none' &&
        document.documentElement.scrollWidth <= innerWidth
    }))
    await page.click('#temaknapp')
    e2e.kolla('Svartvit lämnar alla färgprov ofiltrerade ' + läge,
      await page.locator('.skal-färgprov').evaluateAll((prov, antal) =>
        prov.length === antal && prov.every(el => {
          for (; el; el = el.parentElement) {
            if (getComputedStyle(el).filter !== 'none') return false
          }
          return true
        }), teman.length))
    await page.keyboard.press('Escape')
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  for (const typ of ['dokument', 'ark', 'presentationer']) {
    const svar = await page.request.post(server.bas + '/api/' + typ, { data: { titel: 'Åäö 🌿 ' + typ } })
    e2e.kolla('Skapa ' + typ + ' för filsökning', svar.ok())
  }
  await page.reload()
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    await page.press('.skal-avatar', 'Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    e2e.kolla('Escape återför fokus till kontoknappen ' + width, await page.locator('.skal-avatar:focus').count())
    await page.press('.skal-avatar', 'Enter')
    await page.press('.skal-ut', 'Tab')
    e2e.kolla('Kontot stängs när fokus lämnar menyn ' + width, await page.isHidden('.skal-konto'))
    await page.press('.skal-avatar', 'ArrowDown')
    e2e.kolla('Pil ned öppnar kontot på första länken ' + width,
      await page.locator('.skal-konto a:first-of-type:focus').count())
    await kontrolleraNamn('Konto ' + width)
    await page.keyboard.press('End')
    e2e.kolla('End går till logga ut ' + width, await page.locator('.skal-ut:focus').count())
    await page.keyboard.press('Escape')
    await testaVäxlare(page)
    for (const [knapp, tangent, mål] of [
      [width === 390 ? '.mobilrad button' : '.skal-appar', 'p', '.skal-presentation'],
      ['#temaknapp', 'c', '[data-temaval="candy"]'],
    ]) {
      await page.press(knapp, 'ArrowDown')
      await kontrolleraNamn(knapp + ' ' + width)
      await page.keyboard.press(tangent)
      e2e.kolla('Bokstav går till ' + mål + ' ' + width, await page.locator(mål + ':focus').count())
      await page.keyboard.press('Escape')
    }
    for (const [knapp, panel] of [
      ['.skal-sok', '.kontorssok'], ['.skal-film', '.filmdialog'], ['.ai-orb', '.ai-panel'],
    ]) {
      await page.press(knapp, 'Enter')
      await page.waitForSelector(panel)
      await kontrolleraNamn(panel + ' ' + width)
      await page.keyboard.press('Escape')
      await page.waitForSelector(panel, { state: 'hidden' })
    }
    await testaFilsök(page)
  }
  await testaTillgänglighet(page, teman, e2e.kolla, 'start')
  await testaKontorssök(page, server.bas)
  await testaInnehåll(page, server.bas)
  await page.goto(server.bas + '/nytt')
  await page.waitForSelector('.nytt-post')
  await testaTillgänglighet(page, teman, e2e.kolla, 'nytt')
  const felprov = await page.context().newPage()
  await testaStartfel(felprov, server.bas, e2e.kolla)
  await felprov.close()
  await testaSkal(page, server.bas, teman, e2e.kolla)
  await page.goto(server.bas + '/mail')
  await kontrolleraAllaLoggor(page, 'appskal')
  e2e.kolla('inga sidfel', !e2e.sidfel.length, e2e.sidfel.join(' | '))
} finally {
  await e2e.stäng(browser, server, dataDir)
}
e2e.sammanfatta()

function kontrast(a, b) {
  function luminans(hex) {
    const [r, g, b] = hex.slice(1).match(hex.length === 4 ? /./g : /../g).map(del => {
      const kanal = parseInt(del.padEnd(2, del), 16) / 255
      return kanal <= 0.04045 ? kanal / 12.92 : ((kanal + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const x = luminans(a)
  const y = luminans(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

async function kontrolleraAllaLoggor(page, vy) {
  for (const läge of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: läge })
    for (const tema of teman) {
      await page.evaluate(id => valjTema(id), tema)
      await kontrolleraLogga(page, vy + ' ' + tema + ' (' + läge + ')', läge)
    }
  }
}

async function kontrolleraLogga(page, namn, läge) {
  const blå = läge === 'light' ? 'rgb(26, 115, 232)' : 'rgb(138, 180, 248)'
  const röd = läge === 'light' ? 'rgb(217, 48, 37)' : 'rgb(255, 137, 127)'
  const logga = await page.locator('.logga').evaluate(el => {
    const stil = getComputedStyle(el)
    const i = el.querySelector('.logga-i')
    const prick = getComputedStyle(i, '::after')
    return {
      namn: el.getAttribute('aria-label'), text: el.textContent,
      familj: stil.fontFamily.split(',')[0], vikt: stil.fontWeight,
      färg: stil.color, stam: getComputedStyle(i, '::before').color,
      prick: prick.color, synlig: prick.content !== 'none' && parseFloat(prick.width) > 0 &&
        prick.backgroundImage.includes(prick.color),
    }
  })
  e2e.kolla(namn + ' har sökbart och namngivet ordmärke', logga.namn === 'ting' && logga.text === 'ting')
  e2e.kolla(namn + ' har Georgia 600 i blått', logga.familj === 'Georgia' &&
    logga.vikt === '600' && logga.färg === blå && logga.stam === blå)
  e2e.kolla(namn + ' har röd prick', logga.synlig && logga.prick === röd)
}
