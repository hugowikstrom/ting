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
