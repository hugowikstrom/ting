import { testaFörslag } from './e2e/ai-forslag.mjs'
// E2E för den flytande AI-knappen. Själva AI-svaret mockas i webbläsaren —
// den riktiga LLM- och STT-vägen provas separat — men panel, textväg,
// navigering och att knappen finns i alla appar testas här.
//
//   npm run e2e:ai

import { join } from 'node:path'
import {
  ROT,
  skapaE2E,
  skapaDataKatalog,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

async function skapaArkMedSvar(bas) {
  const skapad = await (await fetch(`${bas}/api/ark`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ titel: 'AI-ark' }),
  })).json()
  const blad = skapad.blad
  blad[0].namn = 'AI'
  blad[0].celler = { A1: { v: 'AI-svar' }, A2: { v: 42 } }
  const sparat = await fetch(`${bas}/api/ark/${skapad.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ version: 1, titel: 'AI-ark', blad, format: {}, namngivna: {} }),
  })
  if (!sparat.ok) throw new Error(`Kunde inte fylla arket: ${sparat.status}`)
  return skapad.id
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-ai-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  const { page } = await e2e.nySida(browser)

  try {
    const arkId = await skapaArkMedSvar(server.bas)

    for (const [stig, namn] of [
      ['/', 'skrivbordet'],
      ['/drive', 'Drive'],
      ['/dokument', 'skrivaren'],
      ['/ark', 'kalkylarket'],
      ['/presentation', 'presentationerna'],
      ['/rita', 'ritningen'],
      ['/kalender', 'kalendern'],
      ['/uppgifter', 'uppgifterna'],
      ['/mail', 'mailen'],
      ['/kontakter', 'kontakterna'],
      ['/projekt', 'projekten'],
      ['/meet', 'mötet'],
    ]) {
      await page.goto(`${server.bas}${stig}`)
      await page.waitForSelector('.ai-orb', { timeout: 5000 })
      e2e.kolla(`AI-knappen finns i ${namn}`, (await page.locator('.ai-orb').count()) === 1)
    }

    await page.goto(`${server.bas}/dokument`)
    await page.waitForSelector('.ai-orb')
    await page.route('**/api/ai/text', async (rutt) => {
      await rutt.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          app: 'ark',
          id: arkId,
          titel: 'AI-ark',
          transkript: 'Skapa en budget för fyra personer',
        }),
      })
    })

    await page.click('.ai-orb')
    await page.waitForSelector('.ai-panel:not([hidden])')
    e2e.kolla('panelen öppnas', true)
    e2e.kolla(
      'mikrofonknappen finns',
      (await page.locator('.ai-mik').count()) === 1,
    )
    await page.fill('.ai-text', 'Skapa en budget för fyra personer')
    await e2e.taSkarmbild(page, 'e2e-ai-panel')
    await page.click('.ai-skapa')

    await page.waitForURL(/\/ark\?id=/, { timeout: 10_000 })
    await page.waitForSelector('.cell')
    e2e.kolla('AI-svaret öppnas i rätt app', true)
    e2e.kolla(
      'AI-svaret syns i arket',
      (await page.locator('.cell[data-rad="1"][data-kol="1"]').textContent()) === 'AI-svar',
    )

    // En diktering från en annan app (här Kalender) ska navigera dit
    // AI-svarets eget app-fält pekar, inte bara tillbaka till startsidan.
    await page.goto(`${server.bas}/kalender`)
    await page.waitForSelector('.ai-orb')
    await page.unroute('**/api/ai/text')
    await page.route('**/api/ai/text', async (rutt) => {
      await rutt.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          app: 'kalender',
          id: 'd5a3e9f1-9b1a-4c7e-8b7b-1a2b3c4d5e6f',
          titel: 'Avstämning',
          datum: '2026-12-01',
          transkript: 'Boka avstämning den 1 december',
        }),
      })
    })
    await page.click('.ai-orb')
    await page.waitForSelector('.ai-panel:not([hidden])')
    await page.fill('.ai-text', 'Boka avstämning den 1 december')
    await page.click('.ai-skapa')
    await page.waitForURL(/\/kalender\?datum=2026-12-01&vy=agenda/, { timeout: 10_000 })
    e2e.kolla('AI-svaret från Kalender navigerar till rätt datum', true)
    await page.goto(`${server.bas}/ark?id=${arkId}`)
    await page.waitForSelector('.cell')
    await page.setViewportSize({ width: 390, height: 330 })
    await page.click('.ai-orb')
    e2e.kolla('hela AI-panelen ryms på låg skärm', await page.locator('.ai-panel').evaluate(p => p.getBoundingClientRect().top >= 0))
    const mikrofon = await page.evaluate(async () => {
      let antal = 0
      let stopp = 0
      let släpp
      const väntan = new Promise(resolve => { släpp = resolve })
      navigator.mediaDevices.getUserMedia = async () => {
        antal++
        await väntan
        return { getTracks: () => [{ stop: () => stopp++ }] }
      }
      const knapp = document.querySelector('.ai-mik')
      knapp.click()
      knapp.click()
      document.querySelector('.ai-stang').click()
      släpp()
      await new Promise(resolve => setTimeout(resolve, 20))
      return { antal, stopp, status: document.querySelector('.ai-status').textContent }
    })
    e2e.kolla('en mikrofonbegäran, sent svar stängs tyst', mikrofon.antal === 1 && mikrofon.stopp === 1 && !mikrofon.status)
    const stoppfel = await page.evaluate(async () => {
      const stoppade = []
      navigator.mediaDevices.getUserMedia = async () => ({
        getTracks: () => [1, 2].map(n => ({ stop: () => stoppade.push(n) })),
      })
      window.MediaRecorder = class {
        static isTypeSupported() { return true }
        start() {}
        stop() { throw new Error('Inspelningen avbröts') }
      }
      document.querySelector('.ai-orb').click()
      const knapp = document.querySelector('.ai-mik')
      knapp.click()
      await Promise.resolve()
      knapp.click()
      return { stoppade, redo: !knapp.disabled, fel: document.querySelector('.ai-status').dataset.typ }
    })
    e2e.kolla('fel vid stopp frigör båda spåren och låter användaren försöka igen',
      stoppfel.stoppade.join() === '1,2' && stoppfel.redo && stoppfel.fel === 'fel')
    // Målval och frågehistorik.
    await page.evaluate(() => localStorage.removeItem('ting-ai-historik'))
    await page.reload()
    await page.waitForSelector('.ai-orb')
    await page.click('.ai-orb')
    e2e.kolla('historiken är dold innan något frågats', await page.locator('.ai-historik').isHidden())
    await page.selectOption('.ai-mal', 'kalender')
    const skickat = []
    await page.route('**/api/ai/text', async (route) => {
      skickat.push(JSON.parse(route.request().postData()))
      await route.fulfill({ json: { app: 'kalender', titel: 'Möte', datum: '2026-12-21' } })
    })
    await page.fill('.ai-text', 'Boka ett möte med Åsa 🌲')
    await page.click('.ai-skapa')
    await page.waitForSelector('.ai-status[data-typ=klar]')
    e2e.kolla('valt mål följer med anropet', skickat[0]?.mal === 'kalender', JSON.stringify(skickat[0]))
    await page.click('.ai-stang')
    await page.unroute('**/api/ai/text')
    await page.click('.ai-orb')
    await page.fill('.ai-text', '')
    e2e.kolla('frågan hamnar i historiken', await page.locator('.ai-historik').isVisible() &&
      (await page.locator('.ai-historik option').allTextContents()).some(t => t.includes('Boka ett möte med Åsa 🌲')))
    await page.selectOption('.ai-historik', '0')
    e2e.kolla('en tidigare fråga fyller i textrutan',
      await page.inputValue('.ai-text') === 'Boka ett möte med Åsa 🌲')
    await page.selectOption('.ai-historik', 'rensa')
    e2e.kolla('historiken går att rensa', await page.locator('.ai-historik').isHidden() &&
      await page.evaluate(() => JSON.parse(localStorage.getItem('ting-ai-historik')).length === 0))
    await page.click('.ai-stang')

    await page.setViewportSize({ width: 390, height: 844 })
    await page.keyboard.press('Control+Alt+m')
    await page.fill('.kommentarspanel textarea', 'Örebro🌲'.repeat(50))
    await page.click('.kommentarspanel-form button')
    e2e.kolla('lång kommentar utan sidrullning', await page.locator('.kommentarspanel-lista').evaluate(p => p.scrollWidth <= p.clientWidth))
    await page.keyboard.press('Escape')
    e2e.kolla('Escape stänger kommentarer', await page.locator('.kommentarspanel').isHidden())
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 })
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme })
        for (const tema of await page.evaluate(() => Object.keys(window.tingTeman))) {
          await page.evaluate(t => { document.documentElement.dataset.tema = t }, tema)
          await page.click('.ai-orb')
          await page.fill('.ai-text', 'Åtgärd 🌲')
          await page.selectOption('.ai-mall', { label: 'Mötesprotokoll' })
          const mall = await page.inputValue('.ai-text')
          await page.keyboard.press('Escape')
          await page.keyboard.press('Control+Alt+m')
          await page.fill('.kommentarfilter input', 'öreBRO🌲')
          await page.selectOption('.kommentarfilter select', 'oppna')
          const träff = await page.locator('.kommentar').count()
          await page.selectOption('.kommentarfilter select', 'losta')
          e2e.kolla(`mall, sökning och status i ${tema} ${width} ${colorScheme}`,
            mall.startsWith('Skriv ett mötesprotokoll') && mall.endsWith('Åtgärd 🌲') &&
            träff === 1 && await page.locator('.kommentar').count() === 0)
          await page.keyboard.press('Escape')
        }
      }
    }

    // Kontrollera omladdning och sidbyte.
    await page.keyboard.press('Control+Alt+m')
    await page.fill('.kommentarspanel textarea', 'Utkast 🌲')
    e2e.kolla('osänt kommentarutkast varnar före omladdning', await page.evaluate(() =>
      !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))))
    const lång = 'å'.repeat(1999) + '🌲'
    await page.fill('.kommentarspanel textarea', lång)
    await page.click('.kommentarspanel-form button')
    e2e.kolla('för lång kommentar kvar för rättning utan delad emoji',
      await page.inputValue('.kommentarspanel textarea') === lång && await page.locator('.kommentar').count() === 0)
    await page.fill('.kommentarspanel textarea', '')
    await page.keyboard.press('Escape')
    await page.click('.ai-orb')
    await page.fill('.ai-text', 'Skriv ett brev')
    await page.route('**/api/ai/text', route => route.fulfill({ json: { app: 'mail', titel: 'Brev', id: 'ett' } }))
    await page.click('.ai-skapa')
    await page.waitForSelector('.ai-status[data-typ=klar]')
    e2e.kolla('förhindrar dubbel skapning under väntan på sidbyte', await page.isDisabled('.ai-skapa'))
    await page.click('.ai-stang')
    await page.waitForTimeout(1250)
    e2e.kolla('stängd panel avbryter fördröjt sidbyte', page.url().includes('/ark?id='))
    await page.goto(`${server.bas}/ark`)
    await page.waitForSelector('.ai-orb')
    await page.keyboard.press('Control+Alt+m')
    await page.fill('.kommentarspanel textarea', 'Öppna först')
    await page.click('.kommentarspanel-form button')
    e2e.kolla('behåller utkast utan öppet ark', await page.inputValue('.kommentarspanel textarea') === 'Öppna först')
    await page.fill('.kommentarspanel textarea', '')
    await testaFörslag(page, server.bas, e2e)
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
