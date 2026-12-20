// E2E för Projekt: skapa projekt, faser, uppgifter med start/slut/framsteg,
// tilldelning (intern + extern via e-post), beroenden, gnattstaplar,
// omladdning och versionskonflikt.
//
//   npm run e2e:projekt

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { lasXlsx } from '../server/xlsx/las.mjs'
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


// --- Varv claude-1: rättningar och nya funktioner ---------------------

function isoPlus(dagar) {
  const d = new Date()
  d.setDate(d.getDate() + dagar)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Varje kontroll körs för sig så att ett fel i en inte döljer de andra.
async function prova(namn, fn) {
  try {
    await fn()
  } catch (fel) {
    e2e.kolla(namn, false, String(fel.message).split('\n')[0])
  }
}

async function hämtaXlsx(sida) {
  await sida.click('.meny summary:has-text("Arkiv")')
  const [kopia] = await Promise.all([
    sida.waitForEvent('download', { timeout: 5000 }),
    sida.click('[data-kommando="exportera-json"]'),
  ])
  const data = JSON.parse(await readFile(await kopia.path(), 'utf8'))
  e2e.kolla('JSON innehåller projektets uppgifter och faser',
    kopia.suggestedFilename() === data.titel + '.json' && data.uppgifter.length && Array.isArray(data.faser))
  await sida.click('.meny summary:has-text("Arkiv")')
  const [fil] = await Promise.all([
    sida.waitForEvent('download', { timeout: 5000 }),
    sida.click('[data-kommando="exportera-xlsx"]'),
  ])
  const bok = lasXlsx(await readFile(await fil.path()))
  return { namn: fil.suggestedFilename(), blad: bok.blad[0] }
}

async function varvKontroller(browser, server, page) {
  const anrop = page.request
  async function skapa(data) {
    const svar = await anrop.post(`${server.bas}/api/projekt`, { data })
    return svar.json()
  }
  async function läs(id) {
    return (await anrop.get(`${server.bas}/api/projekt/${id}`)).json()
  }
  async function öppna(sida, id) {
    await sida.goto(`${server.bas}/projekt?id=${id}`)
    await sida.waitForSelector('#titel:not([hidden])')
  }
  const sparat = (sida) => sida.waitForFunction(
    () => /Sparat/.test(document.querySelector('#sparat').textContent), null, { timeout: 5000 })

  await prova('ett tomt projekt förklarar hur man börjar', async () => {
    const tomt = await skapa({ titel: 'Tomt' })
    await öppna(page, tomt.id)
    e2e.kolla('ett tomt projekt förklarar hur man börjar', await page.isVisible('#tomt-projekt'))
    await page.click('#tomt-projekt [data-kommando="ny-uppgift"]')
    await page.waitForSelector('#uppgift-dialog[open]')
    await page.fill('#uppgift-titel', 'Första')
    await page.click('#uppgift-form button[type="submit"]')
    await page.waitForSelector('.uppgiftsrad')
    e2e.kolla('det tomma läget försvinner när första uppgiften finns', !(await page.isVisible('#tomt-projekt')))
    await sparat(page)
  })

  await prova('Mina vid sent kontosvar', async () => {
    const egen = await skapa({ titel: 'Mina', uppgifter: [
      { titel: 'Min', tilldelad: [{ epost: 'test-hugo@example.org' }] }, { titel: 'Annan' },
    ] })
    const sida = await browser.newPage()
    const { promise, resolve } = Promise.withResolvers()
    try {
      await sida.route('**/api/autentisering/jag', async route => {
        await promise
        await route.continue()
      })
      await sida.goto(server.bas + '/projekt?id=' + egen.id, { waitUntil: 'domcontentloaded' })
      await sida.check('#filter-mina')
      resolve()
      await sida.waitForSelector('#egna-vyer:enabled')
      e2e.kolla('Mina visar min uppgift när kontot hämtats',
        await sida.locator('.uppgiftsrad').count() === 1 && await sida.textContent('.uppgiftsrad-titel') === 'Min')
    } finally {
      resolve()
      await sida.close()
    }
  })

  await prova('filtrera på borttagen fas', async () => {
    const egen = await skapa({ titel: 'Fasfilter', faser: [{ namn: 'Fas' }], uppgifter: [{ titel: 'Kvar' }] })
    egen.uppgifter[0].fas = egen.faser[0].id
    await anrop.put(`${server.bas}/api/projekt/${egen.id}`, { data: egen })
    await öppna(page, egen.id)
    await page.selectOption('#filter-fas', egen.faser[0].id)
    await page.click('.fasrad-bort')
    await page.click('.bekraftelse-ok')
    await sparat(page)
    e2e.kolla('uppgiften visas direkt när den filtrerade fasen tas bort',
      await page.inputValue('#filter-fas') === '' && await page.locator('.uppgiftsrad').count() === 1)
  })

  const plan = await skapa({
    titel: 'Åäö 🚀 Plan',
    faser: [{ namn: 'Planering' }],
    uppgifter: [
      { titel: 'Klar sak', start: isoPlus(-10), slut: isoPlus(-8), framsteg: 100, status: 'klar' },
      { titel: 'Sen sak', start: isoPlus(-6), slut: isoPlus(-2), framsteg: 0, status: 'pagar' },
      { titel: 'Kommande', start: isoPlus(1), slut: isoPlus(5), framsteg: 0 },
      { titel: 'Mål', typ: 'milstolpe', start: isoPlus(8) },
    ],
  })
  plan.uppgifter[2].beroenden = [plan.uppgifter[1].id]
  plan.uppgifter[1].fas = plan.faser[0].id
  await anrop.put(`${server.bas}/api/projekt/${plan.id}`, { data: plan })

  await prova('egna vyer och koppling till Uppgifter', async () => {
    const { listor } = await (await anrop.get(server.bas + '/api/uppgifter/listor')).json()
    const { uppgift } = await (await anrop.post(server.bas + '/api/uppgifter/uppgifter', {
      data: { listaId: listor[0].id, titel: 'Översyn 🚀' },
    })).json()
    const egen = await skapa({ titel: 'Koppling', uppgifter: plan.uppgifter })
    await öppna(page, egen.id)
    await page.click('#visa-tavla')
    await page.fill('#filter-sok', 'Kommande')
    e2e.kolla('tavlan visar även beroenden utanför urvalet',
      (await page.textContent('.tavlakort-meta')).includes('Väntar på Sen sak'))
    await page.click('#egna-vyer')
    await page.fill('#vy-namn', 'Min översikt 🚀')
    await page.press('#vy-namn', 'Enter')
    await page.click('.tavlakort-titel')
    await page.click('#hamta-koppling')
    await page.waitForSelector('#uppgift-koppling:not(:disabled)')
    e2e.kolla('fokus följer med till uppgiftsvalet', await page.evaluate(() => document.activeElement.id === 'uppgift-koppling'))
    await page.selectOption('#uppgift-koppling', uppgift.id)
    await page.click('#uppgift-form button[type="submit"]')
    await sparat(page)
    const sparad = await läs(egen.id)
    e2e.kolla('bara id sparas, ingen kopia av uppgiften',
      sparad.uppgifter[2].uppgiftId === uppgift.id && !JSON.stringify(sparad).includes(uppgift.titel))
    await page.reload()
    await page.click('#egna-vyer')
    await page.click('#vy-lista button:first-child')
    e2e.kolla('egen vy återställer både tavla och filter efter omladdning',
      await page.isVisible('#tavla') && await page.locator('.tavlakort').count() === 1 &&
      await page.inputValue('#filter-sok') === 'Kommande')
    const [flik] = await Promise.all([page.waitForEvent('popup'), page.click('.tavlakort-lank')])
    await flik.waitForFunction(titel => document.querySelector('#uppgift-titel')?.value === titel, uppgift.titel)
    e2e.kolla('länken öppnar rätt uppgift', flik.url().includes(uppgift.id))
    await flik.close()
    await page.click('.tavlakort-titel')
    await page.selectOption('#uppgift-koppling', '')
    await page.click('#uppgift-form button[type="submit"]')
    await sparat(page)
    const kvar = await (await anrop.get(server.bas + '/api/uppgifter')).json()
    e2e.kolla('borttagen koppling lämnar uppgiften kvar',
      !(await läs(egen.id)).uppgifter[2].uppgiftId && kvar.uppgifter.some(u => u.id === uppgift.id))
    await page.click('#egna-vyer')
    await page.click('#vy-lista button:last-child')
    await page.click('.bekraftelse-ok')
    await page.waitForSelector('#vy-lista button', { state: 'detached' })
    e2e.kolla('egen vy borttagen', await page.locator('#vy-lista button').count() === 0)
  })

  await prova('uppgiftsraderna fyller listan och linjerar med rubrikerna', async () => {
    await öppna(page, plan.id)
    await page.waitForSelector('.uppgiftsrad')
    const mått = await page.evaluate(() => {
      const lista = document.querySelector('#uppgiftslista').getBoundingClientRect()
      const rad = document.querySelector('.uppgiftsrad')
      const huvud = [...document.querySelectorAll('.uppgiftslista-huvud > span')].map((n) => Math.round(n.getBoundingClientRect().left))
      const celler = [...rad.children].map((n) => Math.round(n.getBoundingClientRect().left))
      const listrader = [...document.querySelectorAll('#uppgiftslista > *')].map((n) => Math.round(n.getBoundingClientRect().top))
      const ganttrader = [...document.querySelectorAll('.gantt-faslinje, .gantt-stapelrad')].map((n) => Math.round(n.getBoundingClientRect().top)).sort((a, b) => a - b)
      return { bredd: Math.round(rad.getBoundingClientRect().width), lista: Math.round(lista.width), huvud, celler, listrader, ganttrader }
    })
    e2e.kolla('uppgiftsraderna fyller listans bredd', mått.bredd === mått.lista, `${mått.bredd} av ${mått.lista}`)
    e2e.kolla(
      'kolumnerna linjerar med rubrikerna',
      mått.huvud.every((x, i) => Math.abs(x - mått.celler[i]) <= 1),
      `${mått.huvud} / ${mått.celler}`,
    )
    e2e.kolla(
      'listans rader ligger i höjd med schemats rader',
      mått.listrader.length === mått.ganttrader.length && mått.listrader.every((y, i) => Math.abs(y - mått.ganttrader[i]) <= 1),
      `${mått.listrader} / ${mått.ganttrader}`,
    )
  })

  await prova('marginal och filter i uppgiftslistan', async () => {
    await öppna(page, plan.id)
    await page.waitForSelector('.uppgiftsrad')
    try {
    // "Sen sak" slutar isoPlus(-2) och "Kommande" börjar isoPlus(1): två
    // lediga dagar emellan. Milstolpen isoPlus(8) är projektets sista dag.
    const marginaler = await page.$$eval('.uppgiftsrad',
      (rader) => rader.map((rad) => [
        rad.querySelector('.uppgiftsrad-titel').textContent,
        rad.querySelector('.uppgiftsrad-marginal').textContent,
      ]))
    const karta = Object.fromEntries(marginaler)
    // Kommande har tre dagar kvar till milstolpen, och Sen sak ärver dem
    // plus sina egna två lediga dagar. Klar sak har ingen efterföljare och
    // räknas mot projektets sista dag.
    e2e.kolla('marginalen räknas på planens glapp',
      karta['Sen sak'] === '5 d' && karta['Kommande'] === '3 d' &&
        karta['Klar sak'] === '16 d' && karta['Mål'] === 'ingen',
      JSON.stringify(karta))

    await page.click('.uppgiftsrad:has-text("Kommande")')
    await page.waitForSelector('#uppgift-dialog[open]')
    e2e.kolla('dialogen förklarar marginalen',
      (await page.textContent('#uppgift-marginal')).startsWith('Marginal: 3 dagar'),
      await page.textContent('#uppgift-marginal'))
    await page.press('#uppgift-dialog', 'Escape')

    await page.fill('#filter-sok', 'sak')
    await page.waitForFunction(() => document.querySelectorAll('.uppgiftsrad').length === 2)
    e2e.kolla('fritextfiltret visar hur stor del som syns',
      (await page.textContent('#filter-antal')) === '2 av 4 uppgifter',
      await page.textContent('#filter-antal'))
    e2e.kolla('schemat följer filtret',
      (await page.locator('.gantt-stapel').count()) === 2)

    await page.fill('#filter-sok', '')
    await page.selectOption('#filter-status', 'kritisk')
    await page.waitForFunction(() => document.querySelectorAll('.uppgiftsrad').length === 1)
    const utanMarginal = await page.$$eval('.uppgiftsrad-titel', (n) => n.map((e) => e.textContent))
    e2e.kolla('Utan marginal visar bara det som styr slutdatumet',
      utanMarginal.length === 1 && utanMarginal[0].includes('Mål'),
      JSON.stringify(utanMarginal))

    await page.selectOption('#filter-fas', { label: 'Planering' })
    await page.waitForFunction(() => document.querySelectorAll('.uppgiftsrad').length === 0)
    e2e.kolla('tomma faser faller bort ur ett urval',
      (await page.locator('.fasrad').count()) === 0)

    await page.click('#filter-rensa')
    await page.waitForFunction(() => document.querySelectorAll('.uppgiftsrad').length === 4)
    e2e.kolla('Rensa tar tillbaka alla uppgifter',
      (await page.textContent('#filter-antal')) === '4 uppgifter' &&
        await page.isHidden('#filter-rensa'))

    // Ingen marginal måste synas utan färg.
    await page.evaluate(() => window.valjTema('svartvit'))
    await page.waitForTimeout(300)
    const svartvit = await page.evaluate(() => {
      const ingen = document.querySelector('.uppgiftsrad-ingen-marginal')
      const annan = [...document.querySelectorAll('.uppgiftsrad-marginal')]
        .find((n) => !n.classList.contains('uppgiftsrad-ingen-marginal'))
      const a = getComputedStyle(ingen)
      const b = getComputedStyle(annan)
      return { vikt: a.fontWeight, annanVikt: b.fontWeight, linje: a.textDecorationLine, text: ingen.textContent }
    })
    e2e.kolla('ingen marginal märks utan färg i Svartvit',
      Number(svartvit.vikt) > Number(svartvit.annanVikt) &&
        svartvit.linje.includes('underline') && svartvit.text === 'ingen',
      JSON.stringify(svartvit))
    } finally {
      // Filtret är en vy, inte data: lämna aldrig ett urval kvar åt de
      // kontroller som kommer efter, inte ens när något gått fel.
      await page.evaluate(() => window.valjTema('ting'))
      await öppna(page, plan.id)
      await page.waitForSelector('.uppgiftsrad')
    }
  })

  await prova('tavlan visar och flyttar uppgifter', async () => {
    await öppna(page, plan.id)
    await page.waitForSelector('.uppgiftsrad')
    try {
      await page.click('#visa-tavla')
      await page.waitForSelector('.tavlakort')
      const antal = await page.$$eval('.tavlakolumn',
        (kolumner) => Object.fromEntries(kolumner.map((k) => [k.dataset.status,
          k.querySelectorAll('.tavlakort').length])))
      e2e.kolla('tavlan delar upp uppgifterna efter läge',
        antal['ej-paborjad'] === 2 && antal.pagar === 1 && antal.klar === 1,
        JSON.stringify(antal))
      e2e.kolla('schemat är dolt när tavlan visas', await page.isHidden('#projekt-split'))

      // Menyn på kortet är det som fungerar på pekskärm.
      await page.selectOption('.tavlakolumn[data-status="pagar"] .tavlakort-flytta', 'klar')
      await page.waitForFunction(() =>
        document.querySelector('.tavlakolumn[data-status="klar"]').querySelectorAll('.tavlakort').length === 2)
      await sparat(page)
      const sparad = await läs(plan.id)
      const sen = sparad.uppgifter.find((u) => u.titel === 'Sen sak')
      e2e.kolla('en flytt på tavlan sparas med klardatum och framsteg',
        sen.status === 'klar' && sen.framsteg === 100 && sen.klardatum === isoPlus(0),
        JSON.stringify({ status: sen.status, framsteg: sen.framsteg, klardatum: sen.klardatum }))

      // Korten ligger i fasordning, inte i modellens: peka ut kortet på titeln.
      await page.selectOption(
        '.tavlakort:has(.tavlakort-titel:text-is("Sen sak")) .tavlakort-flytta', 'pagar')
      await page.waitForFunction(() =>
        document.querySelector('.tavlakolumn[data-status="pagar"]').querySelectorAll('.tavlakort').length === 1)
      await sparat(page)
      const omstartad = (await läs(plan.id)).uppgifter.find(u => u.id === sen.id)
      e2e.kolla('återöppnat kort lämnar 100 procent och rensar klardatum',
        omstartad.status === 'pagar' && omstartad.framsteg < 100 && !omstartad.klardatum)

      await page.fill('#filter-sok', 'Mål')
      await page.waitForFunction(() => document.querySelectorAll('.tavlakort').length === 1)
      e2e.kolla('filtret gäller också på tavlan', true)
      await page.click('#filter-rensa')
      await page.waitForFunction(() => document.querySelectorAll('.tavlakort').length === 4)

      await page.click('.tavlakolumn[data-status="klar"] .tavlakort-titel')
      await page.waitForSelector('#uppgift-dialog[open]')
      e2e.kolla('ett kort öppnar uppgiften', (await page.inputValue('#uppgift-titel')).length > 0)
      await page.press('#uppgift-dialog', 'Escape')
    } finally {
      await page.click('#visa-schema')
      await page.waitForSelector('.gantt-stapel')
    }
  })

  await prova('tavlan på telefon och i Svartvit', async () => {
    const { page: mobil, kontext } = await e2e.nySida(browser, { viewport: { width: 390, height: 844 } })
    try {
      await kontext.addCookies(await page.context().cookies())
      await mobil.goto(`${server.bas}/projekt?id=${plan.id}`, { waitUntil: 'domcontentloaded' })
      await mobil.waitForSelector('.uppgiftsrad')
      await mobil.evaluate(() => window.valjTema('svartvit'))
      await mobil.click('#visa-tavla')
      await mobil.waitForSelector('.tavlakort')
      const mått = await mobil.evaluate(() => {
        const rot = document.documentElement
        const kolumner = [...document.querySelectorAll('.tavlakolumn')]
          .map((k) => Math.round(k.getBoundingClientRect().left))
        const meny = document.querySelector('.tavlakort-flytta').getBoundingClientRect()
        const sen = document.querySelector('.tavlakort.forsenad .tavlakort-forsenad')
        return {
          spill: rot.scrollWidth - rot.clientWidth,
          enSpalt: new Set(kolumner).size === 1,
          menyhöjd: Math.round(meny.height),
          sentext: sen?.textContent ?? '',
        }
      })
      e2e.kolla('mobil: tavlan spränger inte sidan', mått.spill === 0, `${mått.spill}px`)
      e2e.kolla('mobil: kolumnerna ligger under varandra', mått.enSpalt)
      e2e.kolla('mobil: flyttmenyn går att träffa', mått.menyhöjd >= 40, `${mått.menyhöjd}px`)
      // I Svartvit finns ingen röd färg kvar: ordet måste stå där.
      e2e.kolla('Svartvit: försenad står i ord på kortet', mått.sentext === 'Försenad', mått.sentext)
      await e2e.taSkarmbild(mobil, 'e2e-projekt-tavla-mobil')
    } finally {
      await kontext.close()
    }
  })

  await prova('projektets läge sammanfattas', async () => {
    const text = (await page.textContent('#projekt-lage')).replace(/\s+/g, ' ')
    e2e.kolla('projektets läge sammanfattas', /1 av 4 klara/.test(text) && /1 försenad/.test(text) && /%/.test(text), text)
    e2e.kolla('den försenade uppgiften märks ut i listan', (await page.locator('.uppgiftsrad.forsenad').count()) === 1 &&
      (await page.textContent('.uppgiftsrad.forsenad')).includes('Sen sak'))
    e2e.kolla('den försenade stapeln märks ut i schemat', (await page.locator('.gantt-stapel.forsenad').count()) === 1)
    // Markera den som klar: både märkningen och sammanfattningen följer med.
    await page.click('.uppgiftsrad.forsenad')
    await page.waitForSelector('#uppgift-dialog[open]')
    await page.selectOption('#uppgift-status', 'klar')
    e2e.kolla('status Klar sätter framsteget till 100 %', (await page.inputValue('#uppgift-framsteg')) === '100')
    await page.fill('#uppgift-framsteg', '40')
    e2e.kolla('sänkt framsteg tar en klar uppgift tillbaka till Pågår', (await page.inputValue('#uppgift-status')) === 'pagar')
    await page.fill('#uppgift-framsteg', '100')
    e2e.kolla('100 % framsteg sätter status Klar', (await page.inputValue('#uppgift-status')) === 'klar')
    e2e.kolla('klardatum föreslås när uppgiften blir klar', (await page.inputValue('#uppgift-klardatum')) === isoPlus(0),
      await page.inputValue('#uppgift-klardatum'))
    await page.click('#uppgift-form button[type="submit"]')
    await page.waitForSelector('#uppgift-dialog', { state: 'hidden' })
    // En klar uppgift ska öppnas med sitt datum, inte med ett tomt fält.
    await page.click('.uppgiftsrad.status-klar')
    await page.waitForSelector('#uppgift-dialog[open]')
    e2e.kolla('en klar uppgift öppnas med sitt klardatum', (await page.inputValue('#uppgift-klardatum')) === isoPlus(0),
      await page.inputValue('#uppgift-klardatum'))
    await page.click('#uppgift-dialog [data-dialog-stang]')
    await page.waitForSelector('#uppgift-dialog', { state: 'hidden' })
    const efter = (await page.textContent('#projekt-lage')).replace(/\s+/g, ' ')
    e2e.kolla('läget räknas om när en uppgift blir klar', /2 av 4 klara/.test(efter) && !/försenad/.test(efter), efter)
    await sparat(page)
    await page.goto(`${server.bas}/projekt`)
    await page.waitForSelector('.projektrad')
    const rad = page.locator('.projektrad', { hasText: 'Åäö 🚀 Plan' })
    e2e.kolla('projektlistan visar hur långt projektet kommit', /2 av 4 klara/.test(await rad.textContent()), await rad.textContent())
    e2e.kolla('projektlistan har en framstegsmätare', (await rad.locator('.projektrad-matare').count()) === 1)
  })

  await prova('schemat går att styra med tangentbordet', async () => {
    await öppna(page, plan.id)
    await page.waitForSelector('.gantt-stapel')
    const stapel = page.locator('.gantt-stapel[aria-label^="Kommande"]')
    await stapel.focus()
    await page.keyboard.press('Enter')
    await page.waitForSelector('#uppgift-dialog[open]', { timeout: 2000 }).catch(() => {})
    e2e.kolla('Enter på en stapel öppnar uppgiften', (await page.locator('#uppgift-dialog[open]').count()) === 1)
    e2e.kolla('rätt uppgift öppnas', (await page.inputValue('#uppgift-titel')) === 'Kommande')
    await page.keyboard.press('Escape')
    await page.locator('.gantt-stapel[aria-label^="Kommande"]').focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    let u = await page.evaluate(() => [...document.querySelectorAll('.uppgiftsrad')].find((r) => r.textContent.includes('Kommande')).textContent)
    e2e.kolla('högerpil flyttar uppgiften en dag i taget', u.includes(isoPlus(3)) && u.includes(isoPlus(7)), u)
    e2e.kolla(
      'fokus stannar på stapeln efter flytten',
      await page.evaluate(() => document.activeElement?.getAttribute('aria-label')?.startsWith('Kommande') ?? false),
    )
    await page.keyboard.press('Shift+ArrowLeft')
    u = await page.evaluate(() => [...document.querySelectorAll('.uppgiftsrad')].find((r) => r.textContent.includes('Kommande')).textContent)
    e2e.kolla('skift och vänsterpil kortar uppgiften en dag', u.includes(isoPlus(3)) && u.includes(isoPlus(6)), u)
    await sparat(page)
    const disk = await läs(plan.id)
    const kommande = disk.uppgifter.find((x) => x.titel === 'Kommande')
    e2e.kolla('tangentbordsflytten sparas', kommande.start === isoPlus(3) && kommande.slut === isoPlus(6), `${kommande.start}–${kommande.slut}`)
  })

  await prova('Idag-knappen visar dagens datum i schemat', async () => {
    const synlig = () => page.evaluate(() => {
      const rot = document.querySelector('#gantt-rot').getBoundingClientRect()
      const linje = document.querySelector('.gantt-idag')?.getBoundingClientRect()
      return Boolean(linje) && linje.left >= rot.left && linje.right <= rot.right
    })
    e2e.kolla('schemat öppnas med dagens datum i bild', await synlig())
    await page.evaluate(() => { document.querySelector('#gantt-rot').scrollLeft = 0 })
    await page.selectOption('#zoomval', 'vecka')
    await page.setViewportSize({ width: 700, height: 800 })
    await page.evaluate(() => { document.querySelector('#gantt-rot').scrollLeft = 99999 })
    await page.click('#ga-till-idag')
    await page.waitForTimeout(100)
    e2e.kolla('Idag-knappen visar dagens datum i schemat', await synlig())
    await page.setViewportSize({ width: 1280, height: 800 })
  })

  await prova('en uppgift kan inte bero på något som beror på den själv', async () => {
    await page.click('.uppgiftsrad:has-text("Sen sak")')
    await page.waitForSelector('#uppgift-dialog[open]')
    const val = await page.evaluate(() => Object.fromEntries(
      [...document.querySelectorAll('#uppgift-beroenden option')].map((o) => [o.textContent.replace(/ \(.*/, ''), o.disabled])))
    e2e.kolla('en uppgift kan inte bero på något som beror på den själv', val.Kommande === true && val['Klar sak'] === false, JSON.stringify(val))
    await page.keyboard.press('Escape')
    e2e.kolla('bara milstolpen saknar marginal i schemat',
      await page.locator('.gantt-stapel.kritisk').count() === 0 &&
      await page.locator('.gantt-milstolpe.kritisk').count() === 1)
  })

  await prova('datum långt fram i tiden låser inte schemat', async () => {
    const långt = await skapa({
      titel: 'Långt fram',
      uppgifter: [
        { titel: 'Nära', start: '2026-12-01', slut: '2026-12-05' },
        { titel: 'Fel år', start: '2026-12-01', slut: '9999-12-31' },
      ],
    })
    await page.goto(`${server.bas}/projekt?id=${långt.id}`, { timeout: 15_000 })
    await page.waitForSelector('.uppgiftsrad', { timeout: 15_000 })
    const celler = await page.locator('.gantt-dag').count()
    e2e.kolla('datum långt fram i tiden låser inte schemat', celler > 0 && celler <= 1200, `${celler} dagar ritade`)
    e2e.kolla('schemat säger att tidslinjen är avkortad', await page.isVisible('.gantt-avkortad'))
    await page.click('.uppgiftsrad:has-text("Fel år")')
    await page.waitForSelector('#uppgift-dialog[open]')
    await page.click('#uppgift-form button[type="submit"]')
    e2e.kolla(
      'dialogen stoppar en uppgift som är orimligt lång',
      (await page.locator('#uppgift-dialog[open]').count()) === 1 && /år/.test(await page.textContent('#uppgift-fel')),
    )
    e2e.kolla('för lång uppgift kopplar felet till slutdatum',
      await page.isVisible('#uppgift-slut:focus[aria-invalid="true"][aria-describedby="uppgift-fel"]'))
    await page.fill('#uppgift-slut', '2026-12-10')
    await page.click('#uppgift-form button[type="submit"]')
    await page.waitForSelector('#uppgift-dialog', { state: 'hidden' })
    e2e.kolla('med rimliga datum visas hela tidslinjen igen', !(await page.isVisible('.gantt-avkortad')))
    await sparat(page)
  })

  await prova('en ändring överlever en omedelbar omladdning', async () => {
    const snabb = await skapa({ titel: 'Snabb' })
    await öppna(page, snabb.id)
    await page.fill('#titel', 'Snabb och ändrad')
    await page.reload()
    await page.waitForSelector('#titel:not([hidden])')
    e2e.kolla('en ändring överlever en omedelbar omladdning', (await page.inputValue('#titel')) === 'Snabb och ändrad', await page.inputValue('#titel'))
    await page.fill('#titel', 'Lämnad direkt')
    await page.click('a.logga')
    await page.waitForURL((url) => url.pathname === '/')
    await page.waitForTimeout(300)
    e2e.kolla('en ändring överlever att man lämnar sidan direkt', (await läs(snabb.id)).titel === 'Lämnad direkt')
  })

  await prova('en öppen dialog överlever att någon annan sparar', async () => {
    const delat = await skapa({ titel: 'Delat' })
    const { page: annan } = await e2e.nySida(browser)
    await öppna(page, delat.id)
    await öppna(annan, delat.id)
    await page.click('#verktygsrad [data-kommando="ny-uppgift"]')
    await page.waitForSelector('#uppgift-dialog[open]')
    await page.fill('#uppgift-titel', 'Halvskriven')
    await annan.fill('#titel', 'Delat, ändrat av en annan')
    await sparat(annan)
    await page.waitForTimeout(1200)
    e2e.kolla(
      'en öppen dialog överlever att någon annan sparar',
      (await page.locator('#uppgift-dialog[open]').count()) === 1 &&
        (await page.inputValue('#uppgift-titel').catch(() => '')) === 'Halvskriven',
    )
    // När dialogen sparas ska den andras ändring finnas kvar och uppgiften läggas till.
    await page.click('#uppgift-form button[type="submit"]')
    await page.waitForSelector('#uppgift-dialog', { state: 'hidden' })
    await page.waitForTimeout(2000)
    const disk = await läs(delat.id)
    e2e.kolla(
      'uppgiften sparas ovanpå den andras ändring',
      disk.titel === 'Delat, ändrat av en annan' && disk.uppgifter.some((u) => u.titel === 'Halvskriven'),
      `${disk.titel} · ${disk.uppgifter.map((u) => u.titel)}`,
    )
    await annan.context().close()
  })

  await prova('två samtidiga flyttar och egen historik', async () => {
    const plan = await skapa({ titel: 'Tillsammans', uppgifter: [
      { titel: 'Åsa 🗓', start: isoPlus(0) }, { titel: 'Örjan', start: isoPlus(1) },
    ] })
    const mobil = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
    try {
      await Promise.all([öppna(page, plan.id), öppna(mobil, plan.id)])
      await mobil.evaluate(() => window.valjTema('candy'))
      await mobil.click('#visa-tavla')
      await page.waitForSelector('.dok-visare-person', { state: 'attached', timeout: 3000 })
      const stapel = page.locator('.gantt-stapel').first()
      const kort = mobil.locator('.tavlakort').last()
      await Promise.all([stapel.press('ArrowRight'), kort.locator('select').selectOption('klar')])
      const kontroll = async (dag, status) => {
        await Promise.all([page, mobil].map(sida => sida.waitForFunction(([dag, status]) =>
          document.querySelector('#tavla').hidden ?
            document.querySelectorAll('.uppgiftsrad')[1].classList.contains('status-' + status) :
            document.querySelector('.tavlakort-datum')?.textContent.startsWith(dag),
        [isoPlus(dag), status], { timeout: 4000 })))
        const [a, b] = (await läs(plan.id)).uppgifter
        return a.start === isoPlus(dag) && b.status === status
      }
      e2e.kolla('schema och tavla behåller varandras samtidiga flyttar', await kontroll(1, 'klar'))
      await page.keyboard.press('Control+z')
      e2e.kolla('ångra i schemat behåller den andras kort', await kontroll(0, 'klar'))
      await page.keyboard.press('Control+Shift+z')
      e2e.kolla('gör om i schemat behåller kortet', await kontroll(1, 'klar'))
      await mobil.click('#projekt-angra', { timeout: 3000 })
      e2e.kolla('ångra på mobilen behåller datumet', await kontroll(1, 'ej-paborjad'))
      await mobil.click('#projekt-gor-om')
      e2e.kolla('gör om på mobilen behåller datumet', await kontroll(1, 'klar'))
      await page.locator('.uppgiftsrad').first().click()
      await mobil.waitForSelector('.tavlakort .projekt-markering', { timeout: 3000 })
      e2e.kolla('öppen uppgift visas med personnamn på tavlan',
        Boolean(await mobil.locator('.projekt-markering').first().getAttribute('title')))
      await page.keyboard.press('Escape')
      await mobil.waitForSelector('.projekt-markering', { state: 'detached', timeout: 3000 })

      await mobil.context().setOffline(true)
      await page.fill('#titel', 'Ändrat under avbrottet')
      await sparat(page)
      await mobil.waitForTimeout(600)
      e2e.kolla('läsaren saknar uppdatering under nätavbrott',
        await mobil.inputValue('#titel') === 'Tillsammans')
      await mobil.context().setOffline(false)
      await mobil.waitForFunction(() => document.querySelector('#titel').value === 'Ändrat under avbrottet',
        null, { timeout: 6000 })
      e2e.kolla('läsaren får missad ändring vid återanslutningen', true)
    } finally {
      await mobil.close()
    }
  })

  await prova('ändring mellan hämtning och liveanslutning visas', async () => {
    const plan = await skapa({ titel: 'Före anslutning' })
    const adress = `${server.bas}/api/projekt/${plan.id}`
    await page.route(adress, async (route) => {
      const svar = await route.fetch()
      await anrop.put(adress, { data: { version: 1, titel: 'Ny vid anslutning' } })
      await route.fulfill({ response: svar })
    }, { times: 1 })
    await öppna(page, plan.id)
    await page.waitForFunction(() => document.querySelector('#titel').value === 'Ny vid anslutning', null, { timeout: 5000 })
    e2e.kolla('ändring mellan hämtning och liveanslutning visas', true)
  })

  await prova('ändrad fas under bekräftelse', async () => {
    const plan = await skapa({ titel: 'Fasradering', faser: [{ namn: 'Bygg' }], uppgifter: [{ titel: 'Tak' }] })
    await öppna(page, plan.id)
    await page.click('.fasrad-bort')
    await page.waitForSelector('#bekraftelsedialog[open]')
    plan.uppgifter[0].fas = plan.faser[0].id
    await anrop.put(server.bas + '/api/projekt/' + plan.id, { data: { ...plan, titel: 'Flyttad' } })
    await page.waitForFunction(() => document.title.startsWith('Flyttad'))
    await page.click('.bekraftelse-ok')
    await page.waitForSelector('#bekraftelsedialog', { state: 'hidden' })
    e2e.kolla('gammal bekräftelse tar inte bort en nyss inflyttad uppgifts fas',
      await page.isVisible('.fasrad:has-text("Bygg") + .uppgiftsrad:has-text("Tak")'))
  })

  await prova('fasbyte i tre flikar med nätavbrott', async () => {
    const plan = await skapa({ titel: 'Fasval', faser: [{ namn: 'Bygg' }, { namn: 'Test' }],
      uppgifter: [{ titel: 'Start' }] })
    const mobil = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
    const tredje = await browser.newPage()
    try {
      await Promise.all([page, mobil, tredje].map(async sida => {
        await öppna(sida, plan.id)
        await sida.click('.uppgiftsrad')
      }))
      await mobil.evaluate(() => window.valjTema('svartvit'))
      await mobil.context().setOffline(true)
      await mobil.selectOption('#uppgift-fas', { label: 'Bygg' })
      const spara = '#uppgift-form button[type="submit"]'
      await mobil.click(spara)
      await page.fill('#uppgift-titel', 'Nästa steg')
      await page.click(spara)
      await sparat(page)
      await mobil.context().setOffline(false)
      await sparat(mobil)
      const [kort] = (await läs(plan.id)).uppgifter
      e2e.kolla('offlineflytten bevarar nytt namn', kort.titel === 'Nästa steg' && kort.fas === plan.faser[0].id)
      await tredje.waitForSelector('.fasrad:has-text("Bygg") + .uppgiftsrad:has-text("Nästa steg")', { timeout: 5000 })
      await tredje.selectOption('#uppgift-fas', { label: 'Test' })
      await tredje.click(spara)
      e2e.kolla('båda fasvalen syns i den tredje fliken', /Test.*Bygg/.test(await tredje.textContent('#uppgift-fel')))
    } finally {
      await mobil.close()
      await tredje.close()
    }
  })

  await prova('samtidig redigering av samma uppgift', async () => {
    const delat = await skapa({ titel: 'Före', uppgifter: [{ titel: 'Gemensam' }] })
    await öppna(page, delat.id)
    await page.focus('#titel')
    await anrop.put(`${server.bas}/api/projekt/${delat.id}`, { data: { version: 1, titel: 'Efter' } })
    await page.waitForFunction(() => document.title.startsWith('Efter'), null, { timeout: 5000 })
    e2e.kolla('ett orört fokuserat titelfält följer fjärrändringar', await page.inputValue('#titel') === 'Efter')
    await page.click('.uppgiftsrad')
    await page.fill('#uppgift-titel', 'Mitt utkast')
    delat.uppgifter[0].titel = 'Annans ändring'
    await anrop.put(`${server.bas}/api/projekt/${delat.id}`, { data: { version: 2, uppgifter: delat.uppgifter } })
    await page.waitForSelector('.uppgiftsrad:has-text("Annans ändring")', { timeout: 5000 })
    await page.click('#uppgift-form button[type="submit"]')
    e2e.kolla('en gammal dialog skriver inte över någon annans ändring',
      await page.isVisible('#uppgift-fel') && await page.inputValue('#uppgift-titel') === 'Mitt utkast' &&
      await page.isVisible('.uppgiftsrad:has-text("Annans ändring")'))
    await page.keyboard.press('Escape')
  })

  await prova('uppföljning och pekskärm', async () => {
    const tilldelad = [{ epost: 'test@example.org', namn: '🚀 Åsa Örn' }]
    const nytt = await skapa({
      faser: [{ namn: 'Fas' }],
      uppgifter: [
        { titel: 'Bygg', start: isoPlus(1), slut: isoPlus(5), tilldelad },
        { titel: 'Granska', start: isoPlus(4), slut: isoPlus(6), tilldelad },
        { titel: 'Leverans', start: isoPlus(6), typ: 'milstolpe', tilldelad },
      ],
    })
    const mobil = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
    try {
      await öppna(mobil, nytt.id)
      await mobil.waitForSelector('.gantt-stapel')
      const fasfärg = () => mobil.locator('.fasrad').first().evaluate(n => getComputedStyle(n).backgroundColor)
      const före = await fasfärg()
      await mobil.evaluate(() => window.valjTema('svartvit'))
      e2e.kolla('fasen följer tema', före !== await fasfärg())
      e2e.kolla('kritisk linje har dubbel kant i Svartvit', await mobil.locator('.gantt-stapel.kritisk').evaluate(n =>
        getComputedStyle(n).boxShadow !== 'none' && n.getAttribute('aria-label').includes('kritisk')))
      e2e.kolla('initialer hoppar över emoji', await mobil.textContent('.uppgiftsrad-avatar') === 'ÅÖ')
      e2e.kolla('mobilrader är lika höga i listan och schemat', await mobil.evaluate(() =>
        ['.fasrad', '.uppgiftsrad', '.gantt-stapelrad'].every(s => document.querySelector(s).offsetHeight === 48)))
      e2e.kolla('ej påbörjad stapel behåller kontrasten', await mobil.locator('.gantt-stapel').first().evaluate(n => getComputedStyle(n).opacity === '1'))
      e2e.kolla('schemats former ryms inom sina rader på telefon', await mobil.evaluate(() =>
        [...document.querySelectorAll('.gantt-stapel,.gantt-milstolpe')].every(n => {
          const ram = n.parentElement.getBoundingClientRect()
          const form = n.getBoundingClientRect()
          return form.top >= ram.top && form.bottom <= ram.bottom
        })))
      await mobil.click('#visa-uppfoljning', { timeout: 2000 })
      e2e.kolla('beläggning visar överlapp', (await mobil.textContent('#resurser')).includes('2 samtidigt'))
      await mobil.click('#spara-baslinje')
      await mobil.keyboard.press('Escape')
      await sparat(mobil)
      const session = await mobil.context().newCDPSession(mobil)
      const ruta = await mobil.locator('.gantt-stapel').first().boundingBox()
      const punkt = { x: ruta.x + ruta.width / 2, y: ruta.y + ruta.height / 2 }
      for (const [type, dx] of [['touchStart', 0], ['touchMove', 32], ['touchMove', 64], ['touchEnd', 64]]) {
        await session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ ...punkt, x: punkt.x + dx }] })
      }
      await mobil.waitForFunction(datum => document.querySelector('.uppgiftsrad-datum').textContent === datum, isoPlus(3), { timeout: 3000 })
      await sparat(mobil)
      await mobil.reload()
      await mobil.click('#visa-uppfoljning')
      e2e.kolla('pekdrag sparas och jämförs med baslinjen', (await mobil.textContent('#avvikelser')).includes('+2 dagar') &&
        await mobil.locator('.gantt-baslinje').count() === 3)
      await mobil.click('#milstolpar button')
      await mobil.selectOption('#uppgift-status', 'klar')
      await mobil.fill('#uppgift-klardatum', isoPlus(5))
      await mobil.click('#uppgift-form button[type=submit]')
      await sparat(mobil)
      await mobil.reload()
      await mobil.click('#visa-uppfoljning')
      e2e.kolla('milstolpens utfall jämförs med baslinjen', (await mobil.textContent('#avvikelser')).includes('−1 dag'))
      const krockar = await mobil.locator('#konflikter button').allTextContents()
      e2e.kolla('konflikter pekar ut båda arbetena utan milstolpen', krockar.length === 2 &&
        krockar.some(r => r.includes('Bygg')) && krockar.some(r => r.includes('Granska')))
      const annat = await skapa({ titel: 'Andra projektet', uppgifter: [
        { titel: 'Montera', start: isoPlus(5), slut: isoPlus(9), tilldelad },
        { titel: 'Färdigt', start: isoPlus(5), slut: isoPlus(9), status: 'klar', tilldelad },
      ] })
      await mobil.press('#jamfor-projekt', 'Enter')
      const andra = mobil.locator('#andra-bokningar a', { hasText: 'Montera' })
      await andra.waitFor({ timeout: 5000 })
      e2e.kolla('samma person i ett annat projekt, bara öppna arbeten',
        await andra.getAttribute('href') === '/projekt?id=' + annat.id &&
        !(await mobil.textContent('#andra-bokningar')).includes('Färdigt') &&
        !(await mobil.textContent('#rapport-text')).includes('Montera'))
      const vecka = await mobil.textContent('#aterblick')
      e2e.kolla('återblicken minns flytt och avslut', vecka.includes('Bygg · Flyttad') && vecka.includes('Leverans · Klar'), vecka)
      await mobil.evaluate(() => { window.print = () => { window.utskriven = true } })
      await mobil.press('#skriv-rapport', 'Enter')
      await mobil.emulateMedia({ media: 'print' })
      const rapport = await mobil.textContent('#rapport-utskrift')
      e2e.kolla('utskriften visar bara rapporten med kritisk linje och marginal', await mobil.evaluate(() => window.utskriven) &&
        await mobil.isVisible('#rapport-utskrift') && !await mobil.isVisible('#uppfoljning') &&
        rapport.includes('Kritisk linje') && rapport.includes('Marginal') && rapport.includes('−1 dag'), rapport)
      await mobil.emulateMedia({ media: 'screen' })
      await mobil.press('#brev-rapport', 'Enter')
      await mobil.waitForSelector('#skriv-text')
      e2e.kolla('brevet går att granska i Mail', (await mobil.inputValue('#skriv-amne')).startsWith('Lägesrapport') &&
        (await mobil.innerText('#skriv-text')).includes('🚀 Åsa Örn') && (await mobil.innerText('#skriv-text')).includes('−1 dag'))

    } finally {
      await mobil.close()
    }
  })

  await prova('mobil: läge, Idag och tangentbord utan sidspill', async () => {
    for (const [tema, schema] of [['ting', 'light'], ['8-bit', 'dark'], ['svartvit', 'light']]) {
      const kontext = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: schema })
      await kontext.addInitScript((t) => localStorage.setItem('ting-tema', t), tema)
      const mobil = await kontext.newPage()
      mobil.on('pageerror', (fel) => e2e.sidfel.push(fel.message))
      await öppna(mobil, plan.id)
      await mobil.waitForSelector('.gantt-stapel')
      await mobil.waitForSelector('#temaknapp')
      const mått = await mobil.evaluate(() => {
        const rot = document.documentElement
        const läge = document.querySelector('#projekt-lage')
        const idag = document.querySelector('#ga-till-idag').getBoundingClientRect()
        const stil = getComputedStyle(läge)
        return {
          spill: rot.scrollWidth - rot.clientWidth,
          läge: läge.checkVisibility() && läge.textContent.includes('klara'),
          idag: idag.width >= 44 && idag.height >= 44,
          kontrast: stil.color !== stil.backgroundColor,
        }
      })
      e2e.kolla(`mobil ${tema} ${schema}: inget sidspill i projektet`, mått.spill === 0, `${mått.spill}px`)
      e2e.kolla(`mobil ${tema} ${schema}: läget syns`, mått.läge)
      e2e.kolla(`mobil ${tema} ${schema}: Idag-knappen är en full tryckyta`, mått.idag)
      await mobil.evaluate(() => { document.querySelector('#gantt-rot').scrollLeft = 0 })
      await mobil.locator('#ga-till-idag').scrollIntoViewIfNeeded()
      await mobil.click('#ga-till-idag')
      await mobil.waitForTimeout(100)
      e2e.kolla(`mobil ${tema} ${schema}: Idag rullar schemat till dagens datum`, await mobil.evaluate(() => {
        const rot = document.querySelector('#gantt-rot').getBoundingClientRect()
        const linje = document.querySelector('.gantt-idag').getBoundingClientRect()
        return linje.left >= rot.left && linje.right <= rot.right
      }))
      const { namn, blad } = await hämtaXlsx(mobil)
      e2e.kolla(`mobil ${tema} ${schema}: exportera projektet till XLSX`,
        namn === 'Åäö 🚀 Plan.xlsx' && blad.celler.A2.v === 'Klar sak' && blad.celler.G2.v === 1)
      await kontext.close()
    }
  })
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
    // utan någon ledig dag sedan Kravspec flyttades.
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

    await prova('XLSX med datum, framsteg och beroenden', async () => {
      await page.fill('#titel', 'Åäö 🚀')
      const { namn, blad } = await hämtaXlsx(page)
      const c = blad.celler
      e2e.kolla('XLSX inväntar sparningen och använder den nya titeln', namn === 'Åäö 🚀.xlsx')
      e2e.kolla('XLSX med datum, framsteg och beroenden',
        c.A1.v === 'Uppgift' && c.E2.v === Date.parse('2026-02-04') / 86400000 + 25569 &&
        c.G2.v === 0.5 && c.I3.v === 'Kravspec' && c.B5.v === 'Milstolpe')
    })

    // Konflikt: den flik som öppnades först men sparar sist får 409.
    const { page: page2 } = await e2e.nySida(browser)
    await page2.goto(`${server.bas}/projekt?id=${id}`)
    await page2.waitForSelector('.uppgiftsrad')

    await page.fill('#titel', 'Webblanseringen 2.0 — flik A')
    await page2.fill('#titel', 'Webblanseringen 2.0 — flik B')
    await page.waitForTimeout(1600)

    e2e.kolla('den andra fliken får konflikt', await page2.locator('#konflikt').isVisible())

    await prova('lokal konfliktkopia', async () => {
      const [kopia] = await Promise.all([
        page2.waitForEvent('download', { timeout: 3000 }),
        page2.click('#konflikt-kopia', { timeout: 3000 }),
      ])
      const lokal = JSON.parse(await readFile(await kopia.path(), 'utf8'))
      e2e.kolla('konfliktkopian innehåller det egna utkastet', lokal.titel === 'Webblanseringen 2.0 — flik B')
    })

    await varvKontroller(browser, server, page)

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
