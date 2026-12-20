// Bygger en berättad introduktionsfilm per app i ting.
//
//   npm run film:intro            alla appar
//   npm run film:intro -- mail    bara de uppräknade
//
// Skriptet startar en tillfällig server med demodata, fyller den med lite
// innehåll, tar skärmbilder i Chrome och låter scripts/skapa-introfilm.mjs
// läsa upp texten med lokal TTS och klippa ihop en MP4 per app i
// web/filmer/intro-<app>.mp4. Inget lämnar maskinen.

import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { ROT, skapaDataKatalog, skapaWebbläsare, startaServer } from './e2e/hjalp.mjs'

const kör = promisify(execFile)
const UT = join(ROT, 'web/filmer')
// TING_FILM_FORMAT=mobil ger stående filmer (720 x 1280) tagna i mobilbredd,
// sparade som intro-<app>-mobil.mp4.
const MOBIL = process.env.TING_FILM_FORMAT === 'mobil'
const ÄNDELSE = MOBIL ? '-mobil' : ''
const PAUS = 500

async function laddaUpp(bas, stig, fil, namn) {
  const svar = await fetch(`${bas}${stig}?namn=${encodeURIComponent(namn)}`, {
    method: 'POST',
    body: await readFile(join(ROT, 'tests/fixtures', fil)),
  })
  if (!svar.ok) throw new Error(`${stig} ${namn}: ${svar.status}`)
  return svar.json()
}

// Hämtar en sparad post, låter `ändra` byta ut innehållet och sparar den igen.
async function skrivOm(bas, stig, id, ändra) {
  const post = await (await fetch(`${bas}${stig}/${id}`)).json()
  ändra(post)
  const svar = await fetch(`${bas}${stig}/${id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(post),
  })
  if (!svar.ok) throw new Error(`${stig} PUT: ${svar.status}`)
}

const stycke = (text, stil = 'Normal', run = {}) => ({
  typ: 'stycke', stil, justering: 'vanster', runs: [{ text, ...run }],
})
const cell = (text, run = {}) => ({ block: [stycke(text, 'Normal', run)] })

const DOKUMENT = [
  stycke('Mötesanteckningar', 'Title'),
  stycke('Veckomöte, kontoret', 'Subtitle'),
  stycke('Närvarande', 'Rubrik1'),
  stycke('Hugo Lind, Anna Berg, Erik Sjöberg och Maria Ek.'),
  stycke('Beslut', 'Rubrik1'),
  {
    typ: 'lista',
    ordnad: false,
    punkter: [
      'Offerten till Exempel Bygg skickas på fredag.',
      'Nya webbplatsen lanseras i slutet av januari.',
      'Budgeten för första kvartalet är godkänd.',
    ].map((text) => ({ niva: 0, runs: [{ text }] })),
  },
  stycke('Att göra', 'Rubrik1'),
  {
    typ: 'tabell',
    kolumnbredder: [250, 110, 72],
    rader: [
      [cell('Uppgift', { fet: true }), cell('Ansvarig', { fet: true }), cell('Klart', { fet: true })],
      [cell('Skriva klart offerten'), cell('Anna'), cell('Fredag')],
      [cell('Boka fotograf'), cell('Maria'), cell('Vecka 2')],
      [cell('Testa nya webbplatsen'), cell('Erik'), cell('Vecka 3')],
    ],
  },
]

const text = (x, y, bredd, hojd, innehåll, storlek, extra = {}) => ({
  id: crypto.randomUUID(), typ: 'text', x, y, bredd, hojd, rotation: 0,
  justering: 'vanster', lodratt: 'topp', runs: [{ text: innehåll, storlek, ...extra }],
})
const ruta = (x, y, rubrik, fyllning) => ({
  id: crypto.randomUUID(), typ: 'form', form: 'rundad-rektangel', x, y, bredd: 330, hojd: 190,
  rotation: 0, fyllning, linje: { farg: '#1a73e8', bredd: 0, stil: 'heldragen' }, skugga: false,
  justering: 'mitten', lodratt: 'mitten', runs: [{ text: rubrik, storlek: 20, fet: true }],
})
const slid = (element, anteckningar = '') => ({
  id: crypto.randomUUID(), bakgrund: '#ffffff', bakgrundAnpassad: false, övergång: 'ingen',
  anteckningar, element,
})
const SLIDES = [
  slid([
    text(90, 90, 1000, 90, 'Tre steg mot en ny webbplats', 40, { fet: true, farg: '#1a4fa0' }),
    ruta(90, 260, 'Planera', '#e8f0fe'),
    ruta(475, 260, 'Bygga', '#e6f4ea'),
    ruta(860, 260, 'Lansera', '#fef7e0'),
    text(90, 520, 1000, 60, 'Kundpresentation · Exempel Bygg AB', 18, { farg: '#5f6368' }),
  ], 'Börja med att berätta varför vi gör om webbplatsen.'),
  slid([
    text(90, 90, 1000, 90, 'Tidsplan', 40, { fet: true, farg: '#1a4fa0' }),
    text(90, 220, 1000, 300, 'Januari: kravspec och design\nFebruari: utveckling\nMars: lansering', 26),
  ]),
  slid([
    text(90, 280, 1000, 100, 'Frågor?', 54, { fet: true, farg: '#1a4fa0' }),
  ]),
]

async function fråga(page, text) {
  await page.waitForSelector('#fragadialog[open]')
  await page.fill('#fraga-falt', text)
  await page.click('#fragadialog button[value="ok"]')
}

async function skrivCell(page, rad, kol, text) {
  await page.click(`.cell[data-rad="${rad}"][data-kol="${kol}"]`)
  await page.keyboard.type(text)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(60)
}

// Varje app: en funktion som får (page, bas, bild) och returnerar scener.
// bild(namn) tar en skärmbild och ger tillbaka sökvägen.
const APPAR = {
  drive: async (page, bas, bild) => {
    const mapp = async (namn) => {
      const svar = await fetch(`${bas}/api/drive/mappar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ namn }),
      })
      if (!svar.ok) throw new Error(`mapp ${namn}: ${svar.status}`)
    }
    await mapp('Kunder')
    await mapp('Ekonomi')
    await laddaUpp(bas, '/api/drive/filer', 'docx/formatering.docx', 'Offert Exempel Bygg.docx')
    await laddaUpp(bas, '/api/drive/filer', 'xlsx/grund.xlsx', 'Budget 2027.xlsx')
    await laddaUpp(bas, '/api/drive/filer', 'pptx/former.pptx', 'Kundpresentation.pptx')
    await fetch(`${bas}/api/drive/filer?namn=logotyp.png`, {
      method: 'POST',
      body: await readFile(join(ROT, 'web/ikon-512.png')),
    })
    await page.goto(`${bas}/drive`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.objekt-namn')
    const lista = await bild('lista')
    await page.click('.meny summary:has-text("Skapa")')
    await page.waitForTimeout(PAUS)
    const skapa = await bild('skapa')
    await page.keyboard.press('Escape')
    await page.click('body', { position: { x: 700, y: 600 } })
    await page.click('.objekt-namn:has-text("logotyp.png")')
    await page.waitForTimeout(900)
    const visa = await bild('forhandsvisning')
    return [
      { bild: lista, text: 'Det här är Drive i ting. Här ligger kontorets filer och mappar samlade, och alla i arbetsytan ser samma innehåll.' },
      { bild: skapa, text: 'Under Skapa gör du nya mappar och filer. Du kan också ladda upp egna filer, till exempel Word, Excel och PowerPoint.' },
      { bild: visa, text: 'Klicka på en fil för att förhandsgranska den. Stjärnmärk det du använder ofta, och det du tar bort hamnar i papperskorgen där det går att återställa.' },
    ]
  },

  dokument: async (page, bas, bild) => {
    const dok = await laddaUpp(bas, '/api/dokument/import', 'docx/lista_tabell_bild.docx', 'Mötesanteckningar.docx')
    await skrivOm(bas, '/api/dokument', dok.id, (post) => { post.block = DOKUMENT })
    await laddaUpp(bas, '/api/dokument/import', 'docx/formatering.docx', 'Offert.docx')
    await page.goto(`${bas}/dokument`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(PAUS)
    const start = await bild('start')
    await page.goto(`${bas}/dokument?id=${dok.id}`)
    await page.waitForSelector('.dok-rubrik, .dok-stycke')
    await page.waitForTimeout(800)
    const sida = await bild('sida')
    await page.click('.meny summary:has-text("Infoga")')
    await page.waitForTimeout(PAUS)
    const infoga = await bild('infoga')
    await page.keyboard.press('Escape')
    await page.click('.meny summary:has-text("Arkiv")')
    await page.waitForTimeout(PAUS)
    const arkiv = await bild('arkiv')
    return [
      { bild: start, text: 'Det här är Skrivaren, tings ordbehandlare. På startsidan ser du dina dokument och kan skapa ett nytt.' },
      { bild: sida, text: 'Du skriver på riktiga A fyra sidor med rubriker, listor, tabeller och bilder. Allt sparas automatiskt medan du skriver.' },
      { bild: infoga, text: 'I menyn Infoga lägger du till tabeller, bilder, länkar och sidbrytningar.' },
      { bild: arkiv, text: 'Under Arkiv öppnar du Word-filer och sparar tillbaka till Word eller PDF, så att du kan arbeta med dem som inte använder ting.' },
    ]
  },

  ark: async (page, bas, bild) => {
    await page.goto(`${bas}/ark`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(PAUS)
    const start = await bild('start')
    await page.click('button:visible:has-text("Nytt kalkylark")')
    await page.waitForSelector('#rutnat')
    await page.waitForTimeout(PAUS)
    const rader = [
      ['Post', 'Januari', 'Februari', 'Mars'],
      ['Hyra', '18000', '18000', '18000'],
      ['Löner', '92000', '92000', '95000'],
      ['Material', '6400', '7100', '5200'],
      ['Resor', '2300', '1800', '4100'],
      ['Summa'],
    ]
    await page.mouse.click(97, 158)
    await page.evaluate((text) => {
      const dt = new DataTransfer()
      dt.setData('text/plain', text)
      const handelse = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(handelse, 'clipboardData', { value: dt })
      document.querySelector('#rutnat').dispatchEvent(handelse)
    }, rader.map((rad) => rad.join('\t')).join('\n'))
    await page.fill('#titel', 'Budget första kvartalet').catch(() => {})
    await page.mouse.click(197, 278)
    for (const kol of ['B', 'C', 'D']) {
      await page.keyboard.type(`=SUM(${kol}2:${kol}5)`)
      await page.keyboard.press('Tab')
    }
    await page.mouse.click(197, 278)
    await page.waitForTimeout(PAUS)
    const blad = await bild('blad')
    await page.click('.meny summary:has-text("Data")')
    await page.waitForTimeout(PAUS)
    const data = await bild('data')
    return [
      { bild: start, text: 'Det här är Kalkylark i ting. Härifrån skapar du ett nytt ark eller öppnar ett du redan har.' },
      { bild: blad, text: 'Skriv tal och text direkt i rutorna. En formel börjar med likhetstecken, och längst upp i formelfältet ser du vad rutan innehåller. Här räknar formeln ihop månadens kostnader.' },
      { bild: data, text: 'I menyerna finns sortering, filter, talformat och diagram. Arket går att öppna från och spara till Excel.' },
    ]
  },

  presentation: async (page, bas, bild) => {
    const pres = await laddaUpp(bas, '/api/presentationer/import', 'pptx/former.pptx', 'Kundpresentation.pptx')
    await skrivOm(bas, '/api/presentationer', pres.id, (post) => { post.slides = SLIDES })
    await laddaUpp(bas, '/api/presentationer/import', 'pptx/tema.pptx', 'Lägesbild.pptx')
    await page.goto(`${bas}/presentation`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(PAUS)
    const start = await bild('start')
    await page.goto(`${bas}/presentation?id=${pres.id}`)
    await page.waitForSelector('#duk')
    await page.waitForTimeout(900)
    const duk = await bild('duk')
    await page.click('.meny summary:has-text("Infoga")')
    await page.waitForTimeout(PAUS)
    const infoga = await bild('infoga')
    await page.keyboard.press('Escape')
    await page.click('.meny summary:has-text("Visa")')
    await page.waitForTimeout(PAUS)
    const visa = await bild('visa')
    return [
      { bild: start, text: 'Det här är Presentationer i ting. Du börjar från en tom presentation eller öppnar en PowerPoint-fil.' },
      { bild: duk, text: 'Till vänster ligger bilderna i ordning, och i mitten redigerar du den valda bilden. Dra i ett element för att flytta det och i hörnen för att ändra storlek.' },
      { bild: infoga, text: 'Under Infoga finns textrutor, former, bilder och tabeller.' },
      { bild: visa, text: 'När du är klar presenterar du i helskärm och bläddrar med piltangenterna.' },
    ]
  },

  rita: async (page, bas, bild) => {
    await page.goto(`${bas}/rita`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(PAUS)
    const start = await bild('start')
    await page.click('#ny-presentation')
    await page.waitForSelector('#storleksdialog[open]')
    await page.click('#storlek-form button[value="ok"]')
    await page.waitForSelector('#duk')
    await page.fill('#titel', 'Flödesskiss')
    const dra = async (dx, dy) => {
      const ruta = await page.locator('#duk .p-element.vald').boundingBox()
      await page.mouse.move(ruta.x + ruta.width / 2, ruta.y + ruta.height / 2)
      await page.mouse.down()
      await page.mouse.move(ruta.x + ruta.width / 2 + dx, ruta.y + ruta.height / 2 + dy, { steps: 6 })
      await page.mouse.up()
    }
    await page.click('#verktygsrad [data-kommando="text"]')
    await page.waitForSelector('#duk .p-text')
    await page.locator('#duk .p-text').dblclick()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('Beställning till leverans')
    await page.keyboard.press('Escape')
    await page.click('#verktygsrad [data-kommando="rektangel"]')
    await dra(-40, 80)
    await page.click('#verktygsrad [data-kommando="ellips"]')
    await dra(260, 80)
    await page.click('#penna-knapp')
    await page.mouse.move(430, 362)
    await page.mouse.down()
    await page.mouse.move(490, 350, { steps: 8 })
    await page.mouse.move(560, 362, { steps: 8 })
    await page.mouse.up()
    await page.click('#penna-knapp')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(PAUS)
    const ritning = await bild('ritning')
    await page.click('.meny summary:has-text("Infoga")')
    await page.waitForTimeout(PAUS)
    const infoga = await bild('infoga')
    return [
      { bild: start, text: 'Det här är Rita, tings ritprogram för skisser, flöden och enkla illustrationer.' },
      { bild: ritning, text: 'Du lägger ut textrutor, rektanglar och ellipser, drar dem på plats och ritar på fri hand med pennan. En ritning kan ha flera sidor.' },
      { bild: infoga, text: 'Under Infoga hittar du fler former, pilar och bilder från Drive.' },
    ]
  },

  mail: async (page, bas, bild) => {
    await page.goto(`${bas}/mail`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.mail-rad')
    const inkorg = await bild('inkorg')
    await page.click('.mail-rad:has-text("Veckans status")')
    await page.waitForSelector('.lasare-amne')
    await page.waitForTimeout(PAUS)
    const lasare = await bild('lasare')
    await page.click('.mail-rad:has-text("Lisa Berg")')
    await page.waitForTimeout(900)
    const kanal = await bild('kanal')
    await page.click('#skriv-knapp')
    await page.waitForSelector('#skriv-panel:not([hidden])')
    await page.fill('#skriv-amne', 'Offert')
    await page.fill('#skriv-text', 'Hej! Här kommer offerten vi pratade om.')
    await page.waitForTimeout(PAUS)
    const skriv = await bild('skriv')
    return [
      { bild: inkorg, text: 'Det här är Mail i ting. Inkorgen samlar inte bara e-post, utan också meddelanden från WhatsApp, Instagram och webbchatten.' },
      { bild: lasare, text: 'Klicka på en tråd för att läsa den. Härifrån svarar du, vidarebefordrar, stjärnmärker eller arkiverar.' },
      { bild: kanal, text: 'Ett samtal från en chattkanal ser ut som en vanlig tråd, och svaret går tillbaka i samma kanal. Tings assistent kan föreslå ett svar som du godkänner eller skriver om.' },
      { bild: skriv, text: 'Med knappen Skriv skapar du ett nytt meddelande. Det sparas som utkast tills du skickar det.' },
    ]
  },

  meet: async (page, bas, bild) => {
    await page.goto(`${bas}/meet`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(PAUS)
    const lobby = await bild('lobby')
    await page.click('text=Veckomöte')
    await page.click('#lobby-ga-med')
    await page.waitForSelector('#rum:not([hidden])')
    await page.waitForTimeout(2500)
    const rum = await bild('rum')
    return [
      { bild: lobby, text: 'Det här är Meet, videomöten i ting. Skapa ett nytt möte, gå med via en länk eller välj ett av rummen du nyligen använt.' },
      { bild: rum, text: 'I mötet styr du kamera och mikrofon längst ner. Du kan dela skärmen, chatta med deltagarna och göra bakgrunden oskarp. Länken till rummet går att lägga i en kalenderbokning.' },
    ]
  },

  kalender: async (page, bas, bild) => {
    await page.goto(`${bas}/kalender`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.dag-cell')
    const manad = await bild('manad')
    await page.selectOption('#vyval', 'vecka')
    await page.waitForTimeout(700)
    const vecka = await bild('vecka')
    await page.selectOption('#vyval', 'manad')
    await page.waitForSelector('.dag-cell .kalender-chip')
    await page.click('.dag-cell button.kalender-chip')
    await page.waitForSelector('#handelse-dialog[open]')
    await page.waitForTimeout(PAUS)
    const handelse = await bild('handelse')
    return [
      { bild: manad, text: 'Det här är Kalender i ting. Månadsvyn visar arbetsytans delade kalender, tillsammans med uppgifter som har ett förfallodatum.' },
      { bild: vecka, text: 'Byt till vecka eller agenda när du vill se dagen i detalj.' },
      { bild: handelse, text: 'Klicka på en dag för att boka. Du anger tid och plats, bjuder in deltagare och kan lägga till en Meet-länk direkt i bokningen.' },
    ]
  },

  uppgifter: async (page, bas, bild) => {
    await page.goto(`${bas}/uppgifter`, { waitUntil: 'networkidle' })
    await page.waitForSelector('#listor .nav-val')
    await page.click('.uppgifter-nav [data-vy="alla"]')
    await page.waitForSelector('.uppgift-rad')
    await page.waitForTimeout(PAUS)
    const alla = await bild('alla')
    await page.click('.uppgift-rad .uppgift-titel, .uppgift-rad')
    await page.waitForSelector('#uppgift-titel')
    await page.waitForTimeout(PAUS)
    const detalj = await bild('detalj')
    return [
      { bild: alla, text: 'Det här är Uppgifter i ting. Till vänster väljer du mellan i dag, kommande och alla, eller en egen lista som Arbete och Privat.' },
      { bild: detalj, text: 'Skriv en ny uppgift i fältet överst. Klicka på en uppgift för att sätta förfallodatum, prioritet och vem som ansvarar. Uppgifter med datum syns också i kalendern.' },
    ]
  },

  projekt: async (page, bas, bild) => {
    await page.goto(`${bas}/projekt`, { waitUntil: 'networkidle' })
    await page.waitForSelector('#ny-projekt')
    await page.click('#ny-projekt')
    await fråga(page, 'Webblansering')
    await page.waitForURL(/\/projekt\?id=/)
    await page.waitForSelector('#uppgiftslista')
    const idag = new Date()
    const dag = (plus) => {
      const d = new Date(idag.getFullYear(), idag.getMonth(), idag.getDate() + plus)
      const två = (tal) => String(tal).padStart(2, '0')
      return `${d.getFullYear()}-${två(d.getMonth() + 1)}-${två(d.getDate())}`
    }
    for (const fas of ['Planering', 'Bygge']) {
      await page.click('#verktygsrad [data-kommando="ny-fas"]')
      await fråga(page, fas)
      await page.waitForSelector(`.fasrad:has-text("${fas}")`)
    }
    const uppgifter = [
      { titel: 'Kravspec', start: 1, slut: 5, fas: 'Planering', vem: 'anna' },
      { titel: 'Design', start: 6, slut: 12, fas: 'Planering', vem: 'maria', efter: 'Kravspec' },
      { titel: 'Utveckling', start: 13, slut: 24, fas: 'Bygge', vem: 'erik', efter: 'Design' },
      { titel: 'Lansering', start: 25, slut: 27, fas: 'Bygge', efter: 'Utveckling' },
    ]
    let dialog = null
    for (const u of uppgifter) {
      await page.click('#verktygsrad [data-kommando="ny-uppgift"]')
      await page.waitForSelector('#uppgift-titel')
      await page.fill('#uppgift-titel', u.titel)
      await page.fill('#uppgift-start', dag(u.start))
      await page.fill('#uppgift-slut', dag(u.slut))
      await page.selectOption('#uppgift-fas', { label: u.fas })
      if (u.efter) await page.selectOption('#uppgift-beroenden', { label: u.efter })
      if (u.vem) {
        await page.click('#uppgift-tilldelad .personvaljare-falt')
        await page.type('#uppgift-tilldelad .personvaljare-falt', u.vem)
        await page.waitForSelector('.personvaljare-rad')
        await page.click('.personvaljare-rad')
      }
      if (u.titel === 'Design') dialog = await bild('uppgift')
      await page.click('#uppgift-form button[type="submit"]')
      await page.waitForFunction((titel) =>
        [...document.querySelectorAll('.uppgiftsrad-titel')].some((n) => n.textContent === titel), u.titel)
    }
    await page.waitForTimeout(PAUS)
    const gantt = await bild('gantt')
    return [
      { bild: gantt, text: 'Det här är Projekt i ting. Till vänster står projektets faser och uppgifter, och till höger ritas de upp som ett gantschema över tiden.' },
      { bild: dialog, text: 'En uppgift får start- och slutdatum, en fas och en ansvarig. Du kan tilldela både kollegor och externa personer via e-post.' },
      { bild: gantt, text: 'Pilarna visar vad som måste bli klart före nästa steg. Flyttar du en uppgift ser du direkt hur resten av planen påverkas.' },
    ]
  },

  kontakter: async (page, bas, bild) => {
    await page.goto(`${bas}/kontakter`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.katalog-rad')
    const lista = await bild('lista')
    await page.click('.katalog-rad:has-text("Lars Holm")')
    await page.waitForTimeout(700)
    const detalj = await bild('detalj')
    await page.click('#ny-kontakt')
    await page.waitForSelector('#person-dialog[open]')
    await page.fill('#person-namn', 'Sara Lindqvist')
    await page.fill('#person-foretag', 'Nordljus Design')
    await page.waitForTimeout(PAUS)
    const ny = await bild('ny')
    return [
      { bild: lista, text: 'Det här är Kontakter i ting. Här finns både kollegorna i arbetsytan och era externa kontakter i samma katalog.' },
      { bild: detalj, text: 'Klicka på en person för att se uppgifterna. Härifrån når du e-post och telefon, och du kan stjärnmärka dem du ofta har kontakt med.' },
      { bild: ny, text: 'Med Ny kontakt lägger du till en person. Du kan också importera och exportera hela adressboken.' },
    ]
  },

  // Skrivbordet tas sist, när de andra apparna har fyllt det med innehåll.
  start: async (page, bas, bild) => {
    await page.goto(`${bas}/`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    const skrivbord = await bild('skrivbord')
    await page.click('.skal-appar, [aria-label*="ppar"]')
    await page.waitForTimeout(PAUS)
    const appar = await bild('appar')
    return [
      { bild: skrivbord, text: 'Välkommen till ting, ett europeiskt kontor på webben. Från skrivbordet når du alla appar, och till vänster ligger dina senaste dokument, kalkylark och presentationer.' },
      { bild: appar, text: 'Rutnätet uppe till höger finns i varje app, så att du snabbt kan byta mellan Drive, Skrivaren, Mail, Kalender och resten. Varje app har en egen introduktionsfilm.' },
    ]
  },
}

async function main() {
  const valda = process.argv.slice(2)
  const okända = valda.filter((namn) => !APPAR[namn])
  if (okända.length) throw new Error(`Okända appar: ${okända.join(', ')}`)
  const namnlista = Object.keys(APPAR).filter((namn) => !valda.length || valda.includes(namn))

  const dataDir = await skapaDataKatalog('ting-film-intro-')
  const arbete = await mkdtemp(join(tmpdir(), 'ting-film-intro-bilder-'))
  // Chromes låtsaskamera visar annars en grön testbild; en lugn färgtoning
  // ser bättre ut i filmen.
  const kamera = join(arbete, 'kamera.y4m')
  await kör('ffmpeg', [
    '-y', '-f', 'lavfi', '-i', 'gradients=s=640x360:c0=0x2b5876:c1=0x4e4376:d=2:r=10',
    '-t', '2', '-pix_fmt', 'yuv420p', kamera,
  ])
  const browser = await skapaWebbläsare({
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${kamera}`,
    ],
  })
  const server = await startaServer(dataDir, {
    tidsgräns: 30_000,
    miljö: { TING_SEEDA: 'demo', TING_TEST_ANVANDARE: 'hugo@example.org' },
  })
  await mkdir(UT, { recursive: true })
  const misslyckade = []

  try {
    for (const namn of namnlista) {
      const kontext = await browser.newContext(MOBIL
        ? { viewport: { width: 405, height: 720 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
        : { viewport: { width: 1280, height: 720 } })
      const page = await kontext.newPage()
      page.setDefaultTimeout(8000)
      const bild = async (del) => {
        const fil = join(arbete, `${namn}-${del}.png`)
        await page.screenshot({ path: fil })
        return fil
      }
      try {
        const scener = await APPAR[namn](page, server.bas, bild)
        const scenfil = join(arbete, `${namn}.json`)
        await writeFile(scenfil, JSON.stringify(scener, null, 2))
        const utfil = join(UT, `intro-${namn}${ÄNDELSE}.mp4`)
        await kör(process.execPath, [join(ROT, 'scripts/skapa-introfilm.mjs'), scenfil, utfil], {
          env: { ...process.env, ...(MOBIL ? { TING_FILM_BREDD: '720', TING_FILM_HOJD: '1280' } : {}) },
        })
        await kör('ffmpeg', ['-y', '-i', utfil, '-vframes', '1', '-q:v', '4', join(UT, `intro-${namn}${ÄNDELSE}.jpg`)])
        console.log(`✔ ${namn}: ${scener.length} scener → ${utfil}`)
      } catch (fel) {
        misslyckade.push(namn)
        console.log(`✖ ${namn}: ${fel.message.split('\n')[0]}`)
        await page.screenshot({ path: join(arbete, `${namn}-FEL.png`) }).catch(() => {})
      } finally {
        await kontext.close()
      }
    }
  } finally {
    await browser.close().catch(() => {})
    server.barn.kill('SIGTERM')
    await rm(dataDir, { recursive: true, force: true })
    if (process.env.TING_FILM_BEHALL) console.log(`Skärmbilder: ${arbete}`)
    else await rm(arbete, { recursive: true, force: true })
  }
  if (misslyckade.length) {
    console.log(`Misslyckade: ${misslyckade.join(', ')}`)
    process.exitCode = 1
  }
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
