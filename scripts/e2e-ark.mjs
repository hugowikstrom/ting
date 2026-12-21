import { testaTitellista } from './e2e/titellista.mjs'
import { testaSamredigering } from './e2e/ark-samtidigt.mjs'
import { testaOds } from './e2e-ods.mjs'
import { testaArkMeny, testaUtskrift } from './e2e/ark-meny.mjs'
// E2E mot en riktig ting-server. Skapar ett tillfälligt datakatalog, startar
// servern på en ledig port och kör webbläsaren genom det viktigaste flödet:
// skriv, formel, klistra in, ångra, ladda om, två sessioner, spara på disk.
//
//   node scripts/e2e-ark.mjs
//
// Kräver Chrome och playwright-core (sätt PLAYWRIGHT_CORE om den ligger
// någon annanstans än i fishy).

import { spawn } from 'node:child_process'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const rot = fileURLToPath(new URL('..', import.meta.url))
const playwrightCore =
  process.env.PLAYWRIGHT_CORE ?? '/home/hugo/fishy/node_modules/playwright-core/index.mjs'
const chrome = process.env.CHROME ?? '/usr/bin/google-chrome'

const kontroll = []
function kolla(namn, villkor, detalj = '') {
  kontroll.push({ namn, ok: Boolean(villkor), detalj })
  console.log(`${villkor ? '✔' : '✖'} ${namn}${villkor ? '' : ` — ${detalj}`}`)
}

function vanta(ms) {
  return new Promise((klar) => setTimeout(klar, ms))
}

async function startaServer(dataDir) {
  const barn = spawn(process.execPath, ['server/index.mjs'], {
    cwd: rot,
    env: {
      ...process.env,
      TING_PORT: '0',
      TING_DATA: dataDir,
      TING_SEEDA: 'test',
      TING_TEST_LAGE: '1',
      TING_TEST_ANVANDARE: 'test-hugo@example.org',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const port = await new Promise((klar, fel) => {
    let text = ''
    const tidsgräns = setTimeout(() => fel(new Error('Servern startade inte')), 8000)
    barn.stdout.on('data', (bit) => {
      text += bit.toString()
      const traff = /http:\/\/[^:]+:(\d+)/.exec(text)
      if (traff) {
        clearTimeout(tidsgräns)
        klar(Number(traff[1]))
      }
    })
    barn.stderr.on('data', (bit) => process.stderr.write(bit))
    barn.on('exit', (kod) => {
      clearTimeout(tidsgräns)
      fel(new Error(`Servern avslutades med kod ${kod}`))
    })
  })

  return { barn, port }
}

async function cell(page, rad, kol) {
  return page.locator(`.cell[data-rad="${rad}"][data-kol="${kol}"]`)
}

async function text(page, rad, kol) {
  return (await cell(page, rad, kol)).textContent()
}

async function skriv(page, rad, kol, textvärde, { enter = true } = {}) {
  await (await cell(page, rad, kol)).click()
  await page.keyboard.type(textvärde)
  if (enter) await page.keyboard.press('Enter')
  await vanta(80)
}

async function klistraIn(page, tsv) {
  await page.evaluate((text) => {
    const dt = new DataTransfer()
    dt.setData('text/plain', text)
    const handelse = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(handelse, 'clipboardData', { value: dt })
    document.querySelector('#rutnat').dispatchEvent(handelse)
  }, tsv)
  await vanta(120)
}

const TEMAN = ['ting', 'strikt', 'candy', 'cartoon', 'google', 'microsoft', 'libreoffice', 'flower-power', '8-bit', 'svartvit']

async function nyttArk(page, bas) {
  await page.goto(`${bas}/ark`)
  await page.click('#startvy [data-kommando="nytt-ark"]')
  await page.waitForURL(/\/ark\?id=/)
  await page.waitForSelector('.cell')
  return new URL(page.url()).searchParams.get('id')
}

async function meny(page, namn, kommando) {
  await page.click(`.meny summary:has-text("${namn}")`)
  await page.click(`.meny [data-kommando="${kommando}"]`)
}

async function flik(page, namn) {
  await page.locator('.flik').filter({ hasText: new RegExp(`^${namn}$`) }).click()
  await vanta(120)
}

async function sparat(page) {
  await page.locator('#sparat').filter({ hasText: /^Sparat/ }).waitFor({ timeout: 8000 })
}

// Kontrast mellan text och bakgrund i en dialog, så att ett tema inte gör
// de nya dialogerna oläsliga. Returnerar det lägsta förhållandet.
async function lagstaKontrast(page, dialog) {
  return page.evaluate((id) => {
    const tillRgb = (text) => {
      const duk = document.createElement('canvas').getContext('2d')
      duk.fillStyle = '#000'
      duk.fillStyle = text
      duk.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = duk.getImageData(0, 0, 1, 1).data
      return { r, g, b, a: a / 255 }
    }
    const ljus = ({ r, g, b }) => {
      const k = [r, g, b].map((v) => {
        const x = v / 255
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]
    }
    const bakgrundFor = (element) => {
      for (let e = element; e; e = e.parentElement) {
        const farg = tillRgb(getComputedStyle(e).backgroundColor)
        if (farg.a > 0.9) return farg
      }
      return { r: 255, g: 255, b: 255, a: 1 }
    }
    let lagst = 21
    let antal = 0
    for (const element of document.querySelectorAll(`#${id} h3, #${id} label, #${id} p, #${id} button, #${id} select`)) {
      if (!element.offsetParent || element.disabled) continue
      const a = ljus(tillRgb(getComputedStyle(element).color))
      const b = ljus(bakgrundFor(element))
      lagst = Math.min(lagst, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))
      antal += 1
    }
    // Inget mätt är inte godkänt: då har väljarna slutat träffa.
    return antal >= 5 ? lagst : 0
  }, dialog)
}

async function claude2(kontext, bas, dataDir) {
  const page = await kontext.newPage()
  const fel = []
  page.on('pageerror', (e) => fel.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') fel.push(m.text())
  })
  await page.setViewportSize({ width: 1280, height: 800 })
  const id = await nyttArk(page, bas)

  // Tal så som andra kalkylprogram lägger dem på urklipp, och en citerad
  // cell med radbrytning.
  await (await cell(page, 1, 1)).click()
  await klistraIn(page, [
    'Region\tSäljare\tBelopp',
    'Norr\tÅsa\t1\u00a0234,50 kr',
    'Syd\tÖrjan\t250,00 kr',
    'norr\tÅsa\t65,50 kr',
    'Öst\t"Ärla\nBerg"\t75,00 kr',
    'Syd\tÖrjan\t250,00 kr',
  ].join('\r\n'))
  await skriv(page, 8, 3, '=SUMMA(C2:C6)'.replace('SUMMA', 'SUM'))
  kolla('belopp med tusentalsavgränsare och kr klistras in som tal och går att summera',
    (await text(page, 8, 3)) === '1875', await text(page, 8, 3))
  kolla('en citerad cell med radbrytning blir en cell, inte två rader',
    (await text(page, 5, 2)).includes('Ärla') && (await text(page, 6, 1)) === 'Syd', await text(page, 5, 2))

  // Nya kalkylfunktioner, på svenska och engelska.
  await skriv(page, 9, 3, '=SUBTOTAL(9,C2:C6)')
  await skriv(page, 10, 3, '=DATEDIF(DATE(2020,1,15),DATE(2026,12,20),"Y")')
  await skriv(page, 11, 3, '=COUNTUNIQUE(A2:A6)')
  kolla('SUBTOTAL, DATEDIF och COUNTUNIQUE räknar',
    (await text(page, 9, 3)) === '1875' &&
    (await text(page, 10, 3)) === '6' && (await text(page, 11, 3)) === '3',
    [await text(page, 9, 3), await text(page, 10, 3), await text(page, 11, 3)].join(' | '))

  // Autofilter: delsumman räknar bara synliga rader, summan räknar alla.
  await (await cell(page, 1, 1)).click()
  await meny(page, 'Data', 'autofilter')
  await page.locator('#filterlista label', { hasText: 'Syd' }).locator('input').uncheck()
  await page.click('#filter-anvand')
  await vanta(150)
  kolla('delsumman hoppar över bortfiltrerade rader, summan gör det inte',
    (await text(page, 9, 3)) === '1375' && (await text(page, 8, 3)) === '1875',
    [await text(page, 9, 3), await text(page, 8, 3)].join(' | '))
  await meny(page, 'Data', 'rensa-filter')
  await vanta(150)

  // Ta bort dubbletter.
  await (await cell(page, 1, 1)).click()
  await page.keyboard.down('Shift')
  await (await cell(page, 6, 3)).click()
  await page.keyboard.up('Shift')
  await meny(page, 'Data', 'ta-bort-dubbletter')
  kolla('dialogen för dubbletter visar området', (await page.textContent('#dubblett-omrade')).includes('A1:C6'),
    await page.textContent('#dubblett-omrade'))
  await page.click('#dubblett-ta-bort')
  await vanta(150)
  kolla('dubbletten togs bort och beskedet säger hur många',
    (await text(page, 6, 1)) === '' && (await text(page, 5, 1)) === 'Öst' &&
    (await page.textContent('#besked')).includes('Tog bort 1 dubblett'), await page.textContent('#besked'))
  kolla('summan följer med när dubbletten försvinner',
    (await text(page, 8, 3)) === '1625', await text(page, 8, 3))
  await page.keyboard.press('Control+z')
  await vanta(150)
  kolla('ångra lägger tillbaka dubbletten', (await text(page, 6, 1)) === 'Syd')
  await page.keyboard.press('Control+y')
  await vanta(150)

  // Sammanställning.
  await (await cell(page, 1, 1)).click()
  await page.keyboard.down('Shift')
  await (await cell(page, 5, 3)).click()
  await page.keyboard.up('Shift')
  await meny(page, 'Data', 'sammanstall')
  kolla('sammanställningen föreslår textkolumn att gruppera efter och talkolumn att räkna på',
    await page.inputValue('#sammanstall-grupp') === '1' && await page.inputValue('#sammanstall-varde') === '3')
  await page.screenshot({ path: join(rot, 'var/design-skarmbilder/claude-2/ark/sammanstallning-dialog.png') })
  await page.click('#sammanstall-skapa')
  await page.waitForSelector('.flik.aktiv:has-text("Sammanställning")')
  await vanta(150)
  kolla('sammanställningen ligger på ett eget blad med en rad per grupp',
    (await text(page, 1, 2)) === 'Summa av Belopp' && (await text(page, 2, 1)) === 'Norr' &&
    (await text(page, 2, 2)).replace(/\s/g, ' ') === '1 300,00 kr' &&
    (await text(page, 5, 1)) === 'Totalt' && (await text(page, 5, 2)).replace(/\s/g, ' ') === '1 625,00 kr',
    [await text(page, 1, 2), await text(page, 2, 1), await text(page, 2, 2), await text(page, 5, 2)].join(' | '))
  await page.screenshot({ path: join(rot, 'var/design-skarmbilder/claude-2/ark/sammanstallning.png') })

  // Källan ändras: sammanställningen räknas om.
  await flik(page, 'Blad1')
  await skriv(page, 3, 3, '1000')
  await flik(page, 'Sammanställning')
  await vanta(150)
  kolla('sammanställningen räknas om när källan ändras',
    (await text(page, 3, 2)).replace(/\s/g, ' ') === '1 000,00 kr', await text(page, 3, 2))

  // Sök i alla blad.
  await flik(page, 'Blad1')
  await (await cell(page, 1, 1)).click()
  await page.keyboard.press('Control+f')
  await page.fill('#soktext', 'Totalt')
  await page.click('#sok-nasta')
  kolla('sökning i bara det aktiva bladet hittar inte det som står på ett annat',
    !(await page.inputValue('#soktext')) || !(await page.textContent('#sokresultat')).includes('Träff'),
    await page.textContent('#sokresultat'))
  await page.check('#sok-alla-blad')
  await page.click('#sok-nasta')
  await vanta(150)
  kolla('sök i alla blad byter blad och säger var träffen finns',
    (await page.textContent('#sokresultat')) === 'Träff i Sammanställning, A5' &&
    (await page.textContent('.flik.aktiv')).includes('Sammanställning'),
    await page.textContent('#sokresultat'))
  await page.fill('#soktext', 'Örjan')
  await page.fill('#ersatttext', 'Östen')
  await page.click('#ersatt-alla')
  kolla('ersätt alla över alla blad redovisar antalet', (await page.textContent('#sokresultat')).startsWith('Ersatta celler: 1.'),
    await page.textContent('#sokresultat'))
  await page.fill('#soktext', 'SUMIFS')
  await page.check('#sok-i-formler')
  await page.click('#ersatt-alla')
  kolla('träffar i formler ersätts inte, och det sägs',
    (await page.textContent('#sokresultat')) === '3 träffar i formler lämnades orörda.', await page.textContent('#sokresultat'))
  await page.uncheck('#sok-i-formler')
  // Varv 1: ett tal som visas med tusentalsavgränsare ska förbli ett tal.
  await page.fill('#soktext', '234')
  await page.fill('#ersatttext', '999')
  await page.click('#ersatt-alla')
  await page.click('#sokdialog [value="stang"]')
  await flik(page, 'Blad1')
  await vanta(150)
  kolla('ersättning i ett formaterat belopp ger ett tal som fortfarande summeras',
    (await text(page, 2, 3)).replace(/\s/g, ' ') === '1 999,50 kr' &&
    (await text(page, 8, 3)) === '3140',
    [await text(page, 2, 3), await text(page, 8, 3)].join(' | '))

  // Kopiera: andra program får det som syns, ting får formler och format.
  await (await cell(page, 2, 3)).click()
  await page.keyboard.down('Shift')
  await (await cell(page, 8, 3)).click()
  await page.keyboard.up('Shift')
  const urklipp = await page.evaluate(() => {
    const dt = new DataTransfer()
    const h = new Event('copy', { bubbles: true, cancelable: true })
    Object.defineProperty(h, 'clipboardData', { value: dt })
    document.querySelector('#rutnat').dispatchEvent(h)
    return { text: dt.getData('text/plain'), html: dt.getData('text/html') }
  })
  kolla('kopierad text är det som syns, inte formeln',
    urklipp.text.replace(/\s/g, ' ').startsWith('1 999,50 kr') && urklipp.text.endsWith('3140') && !urklipp.text.includes('=SUM'), urklipp.text)
  kolla('kopian har också en tabell för ordbehandlare', /<table[^>]*><tbody><tr><td[^>]*>1[\s\u00a0]999,50[\s\u00a0]kr<\/td>/.test(urklipp.html),
    urklipp.html.slice(0, 200).replace(/data-ting-ark="[^"]*"/, ''))
  // Klistra in i en annan flik: formeln och formatet följer med.
  const annan = await kontext.newPage()
  await nyttArk(annan, bas)
  await (await cell(annan, 2, 5)).click()
  await annan.evaluate((data) => {
    const dt = new DataTransfer()
    dt.setData('text/plain', data.text)
    dt.setData('text/html', data.html)
    const h = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(h, 'clipboardData', { value: dt })
    document.querySelector('#rutnat').dispatchEvent(h)
  }, urklipp)
  await vanta(200)
  await (await cell(annan, 8, 5)).click()
  kolla('inklistring i en annan flik behåller formeln, flyttad, och formatet',
    await annan.inputValue('#formelfalt') === '=SUM(E2:E6)' && (await text(annan, 8, 5)) === '3140' &&
    (await text(annan, 2, 5)).replace(/\s/g, ' ') === '1 999,50 kr',
    `${await annan.inputValue('#formelfalt')} | ${await text(annan, 8, 5)}`)
  await annan.close()

  // Skyddat blad: klistra in, dubbletter och sortering stoppas med besked.
  await page.click('.meny summary:has-text("Ark")')
  await page.click('#skydda-blad')
  await (await cell(page, 2, 1)).click()
  await klistraIn(page, 'ändrat')
  kolla('skyddat blad stoppar inklistring och säger varför',
    (await text(page, 2, 1)) === 'Norr' && (await page.textContent('#besked')).includes('skyddat'),
    await page.textContent('#besked'))
  await meny(page, 'Data', 'ta-bort-dubbletter')
  kolla('skyddat blad stoppar ta bort dubbletter',
    !(await page.locator('#dubblettdialog').evaluate((d) => d.open)) &&
    (await page.textContent('#besked')).includes('skyddat'))
  await meny(page, 'Data', 'sortera-fallande')
  kolla('skyddat blad stoppar sortering', (await text(page, 2, 1)) === 'Norr' && (await page.textContent('#besked')).includes('skyddat'),
    await page.textContent('#besked'))
  await page.click('.meny summary:has-text("Ark")')
  await page.click('#skydda-blad')

  // Villkorsstyrd formatering med färgskala ska finnas kvar efter omladdning.
  await (await cell(page, 2, 3)).click()
  await page.keyboard.down('Shift')
  await (await cell(page, 5, 3)).click()
  await page.keyboard.up('Shift')
  await meny(page, 'Format', 'villkor')
  await page.selectOption('#villkortyp', 'fargskala')
  await page.click('#villkor-oppna')
  await vanta(200)
  const bakgrund = async () => (await cell(page, 2, 3)).evaluate((e) => getComputedStyle(e).backgroundColor)
  // Skalan väljer bakgrunden åt användaren och måste då också hålla texten läsbar.
  const svagast = await page.evaluate(() => {
    const tal = (text) => text.match(/[\d.]+/g).slice(0, 3).map(Number)
    const ljus = (rgb) => {
      const k = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
      return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]
    }
    let lagst = 21
    for (const rad of [2, 3, 4, 5]) {
      const stil = getComputedStyle(document.querySelector(`.cell[data-rad="${rad}"][data-kol="3"]`))
      const a = ljus(tal(stil.color))
      const b = ljus(tal(stil.backgroundColor))
      lagst = Math.min(lagst, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))
    }
    return lagst
  })
  kolla('texten är läsbar i alla celler i färgskalan', svagast >= 4.5, `lägsta kontrast ${svagast.toFixed(2)}`)
  const fore = await bakgrund()
  await sparat(page)
  await page.reload()
  await page.waitForSelector('.cell')
  await vanta(300)
  kolla('färgskalan finns kvar efter omladdning', fore !== 'rgba(0, 0, 0, 0)' && (await bakgrund()) === fore,
    `${fore} → ${await bakgrund()}`)

  // Tur och retur genom .xlsx: villkor, sammanställningens formler och
  // beloppens format ska överleva.
  const svar = await page.request.get(`${bas}/api/ark/${id}/xlsx`)
  const tillbaka = await page.request.post(`${bas}/api/ark/import?namn=Retur`, { data: await svar.body() })
  const retur = await tillbaka.json()
  const blad1 = retur.blad.find((b) => b.namn === 'Blad1')
  const sammanst = retur.blad.find((b) => b.namn === 'Sammanställning')
  kolla('xlsx tur och retur bevarar färgskalan, formlerna och beloppen',
    blad1.villkor.some((v) => v.typ === 'fargskala' && v.omrade === 'C2:C5') &&
    sammanst.celler.B2.f.startsWith('=SUMIFS(') && blad1.celler.C2.v === 1999.5 &&
    retur.format[blad1.celler.C2.stil].nummerformat === '#,##0.00 kr',
    JSON.stringify([blad1.villkor, sammanst.celler.B2, blad1.celler.C2]))

  // En regel för hela bladet, som i filer från andra program där regeln
  // gäller hela kolumner: rutnätet ska ritas direkt ändå.
  const storSkala = await page.evaluate(async () => {
    const ny = await (await fetch('/api/ark', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ titel: 'Stor skala' }),
    })).json()
    ny.blad[0].celler = { A1: { v: 1 }, A2: { v: 5 }, A3: { v: 9 }, B1: { v: 'text' } }
    ny.blad[0].villkor = [{ id: 'v', omrade: 'A1:XFD1048576', typ: 'fargskala' }]
    await fetch(`/api/ark/${ny.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(ny),
    })
    return ny.id
  })
  const skalsida = await kontext.newPage()
  const start = Date.now()
  let ritad = false
  try {
    await skalsida.goto(`${bas}/ark?id=${storSkala}`, { timeout: 8000 })
    await skalsida.waitForFunction(
      () => document.querySelector('.cell[data-rad="3"][data-kol="1"]')?.textContent === '9', null, { timeout: 8000 })
    ritad = true
  } catch {
    ritad = false
  }
  kolla('en färgskala över hela bladet hindrar inte rutnätet från att ritas', ritad, `${Date.now() - start} ms`)
  if (ritad) {
    const farger = await skalsida.evaluate(() => ['1,1', '3,1', '1,2', '5,1'].map((p) => {
      const [rad, kol] = p.split(',')
      return getComputedStyle(document.querySelector(`.cell[data-rad="${rad}"][data-kol="${kol}"]`)).backgroundColor
    }))
    kolla('skalan färgar talen och lämnar text och tomma celler orörda',
      farger[0] !== farger[1] && farger[2] === farger[3], farger.join(' | '))
  }
  await skalsida.close().catch(() => {})

  // Alla teman, ljust och mörkt, skrivbord och mobil: dialogerna ska vara
  // läsliga, rymmas på skärmen och göra sitt jobb.
  const lagen = [
    { namn: 'skrivbord', vy: { width: 1280, height: 800 } },
    { namn: 'mobil', vy: { width: 390, height: 844 } },
  ]
  for (const lage of lagen) {
    await page.setViewportSize(lage.vy)
    for (const farg of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: farg })
      const svaga = []
      const utanfor = []
      for (const tema of TEMAN) {
        await page.evaluate((t) => {
          localStorage.setItem('ting-tema', t)
          document.documentElement.dataset.tema = t
        }, tema)
        await vanta(40)
        for (const [kommando, dialog] of [['sammanstall', 'sammanstalldialog'], ['ta-bort-dubbletter', 'dubblettdialog'],
          ['malsok', 'malsokdialog'], ['datavalidering', 'valideringdialog'], ['villkor', 'villkordialog']]) {
          await (await cell(page, 1, 1)).click()
          await page.evaluate((k) => document.querySelector(`.meny [data-kommando="${k}"]`).click(), kommando)
          await page.waitForSelector(`#${dialog}[open]`)
          const kontrast = await lagstaKontrast(page, dialog)
          if (kontrast < 4.5) svaga.push(`${tema}/${dialog}: ${kontrast.toFixed(2)}`)
          const ruta = await page.locator(`#${dialog}`).boundingBox()
          if (ruta.x < 0 || ruta.y < 0 || ruta.x + ruta.width > lage.vy.width + 0.5 || ruta.y + ruta.height > lage.vy.height + 0.5) {
            utanfor.push(`${tema}/${dialog}`)
          }
          if (dialog === 'sammanstalldialog' && (tema === 'ting' || tema === '8-bit' || tema === 'svartvit')) {
            await page.screenshot({
              path: join(rot, `var/design-skarmbilder/claude-2/ark/sammanstallning-${tema}-${lage.namn}-${farg === 'dark' ? 'morkt' : 'ljust'}.png`),
            })
          }
          await page.click(`#${dialog} [value="stang"]`)
        }
      }
      kolla(`nya dialoger är läsliga i alla tio teman (${lage.namn}, ${farg === 'dark' ? 'mörkt' : 'ljust'})`,
        svaga.length === 0, svaga.join(', '))
      kolla(`nya dialoger ryms på skärmen i alla tio teman (${lage.namn}, ${farg === 'dark' ? 'mörkt' : 'ljust'})`,
        utanfor.length === 0, utanfor.join(', '))
    }
  }

  // Mobil: hela flödet med sammanställning går att göra på 390 px.
  await page.evaluate(() => {
    localStorage.setItem('ting-tema', 'ting')
    document.documentElement.dataset.tema = 'ting'
  })
  await page.emulateMedia({ colorScheme: 'light' })
  await (await cell(page, 1, 1)).click()
  await page.evaluate(() => document.querySelector('.meny [data-kommando="sammanstall"]').click())
  await page.selectOption('#sammanstall-funktion', 'antal')
  kolla('valet av värdekolumn döljs när raderna bara räknas', await page.isHidden('#sammanstall-varde-rad'))
  await page.click('#sammanstall-skapa')
  await page.waitForSelector('.flik.aktiv:has-text("Sammanställning 2")')
  await vanta(150)
  kolla('sammanställning på mobil räknar antal rader per grupp',
    (await text(page, 1, 2)) === 'Antal Region' && (await text(page, 2, 2)) === '2',
    [await text(page, 1, 2), await text(page, 2, 2)].join(' | '))
  await page.screenshot({ path: join(rot, 'var/design-skarmbilder/claude-2/ark/sammanstallning-mobil.png') })
  await page.setViewportSize({ width: 1280, height: 800 })

  const paDisk = JSON.parse(await readFile(join(dataDir, 'ark', `${id}.json`), 'utf8'))
  kolla('färgskalan ligger på disk med sina färger',
    paDisk.blad[0].villkor.some((v) => v.typ === 'fargskala' && /^#/.test(v.fargMin ?? '#') ), JSON.stringify(paDisk.blad[0].villkor))
  kolla('inga sidfel i de nya flödena', fel.length === 0, fel.join(' | '))
  await page.close()
}

async function provaSparfel(browser, bas, dataDir) {
  const sida = await browser.newPage({ serviceWorkers: 'block' })
  const id = await nyttArk(sida, bas)
  const fil = join(dataDir, 'ark', id + '.json')
  // Ett ark som ryms vid ordinarie sparning ska också gå att rädda som kopia
  // när det passerat den gamla gränsen på åtta MiB för nya ark.
  const bok = JSON.parse(await readFile(fil, 'utf8'))
  const långText = 'å'.repeat(5000)
  for (let rad = 1; rad <= 900; rad++) bok.blad[0].celler['Z' + rad] = { v: långText }
  const original = JSON.stringify(bok)
  await writeFile(fil, original)
  await sida.reload()
  await sida.waitForSelector('.cell')
  const stig = '**/api/ark/' + id + '?*'
  await sida.route(stig, route => route.fulfill({ status: 200, body: '' }))
  await klistraIn(sida, 'Åäö 🌱\t=10+2')
  await sida.keyboard.press('Control+s')
  await sida.waitForSelector('#forsok-spara', { timeout: 8000 })
  kolla('tomt sparbesked kvitterar inte ändringar', await sida.isVisible('#forsok-spara'))
  await sida.unroute(stig)
  await writeFile(fil, '{')
  const annan = await browser.newPage()
  await annan.goto(sida.url())
  await annan.waitForSelector('#forsok-oppna')
  kolla('trasig fil skiljs från saknad fil', await annan.isVisible('#forsok-oppna'))
  const avslag = sida.waitForResponse(svar => svar.request().method() === 'PUT' && svar.status() === 500)
  await sida.click('#forsok-spara')
  await avslag
  await sida.waitForSelector('#forsok-spara:enabled', { timeout: 3000 })
  kolla('trasig fil lämnas kvar och celler kan räddas',
    await readFile(fil, 'utf8') === '{' && await text(sida, 1, 1) === 'Åäö 🌱')
  for (const width of [390, 1280]) {
    await sida.setViewportSize({ width, height: 800 })
    for (const colorScheme of ['light', 'dark']) {
      await sida.emulateMedia({ colorScheme })
      for (const tema of TEMAN) {
        await sida.evaluate(t => document.documentElement.dataset.tema = t, tema)
        const ruta = await sida.locator('#radda-ark').boundingBox()
        if (!ruta || ruta.x < 0 || ruta.x + ruta.width > width) throw Error('Räddningsknappen ryms inte i ' + tema)
      }
    }
  }
  const hämtning = sida.waitForEvent('download')
  await sida.click('#radda-ark')
  const kopia = await hämtning
  await writeFile(fil, original)
  await annan.click('#forsok-oppna')
  await annan.waitForSelector('.cell')
  await annan.setInputFiles('#filvaljare', {
    name: kopia.suggestedFilename(), mimeType: 'application/json', buffer: await readFile(await kopia.path()),
  })
  await annan.waitForURL(url => url.searchParams.get('id') !== id)
  await annan.waitForSelector('.cell')
  const kopieId = new URL(annan.url()).searchParams.get('id')
  const återläst = JSON.parse(await readFile(join(dataDir, 'ark', kopieId + '.json'), 'utf8'))
  kolla('kopia över åtta MiB bevarar formeln och sista långa cellen',
    återläst.blad[0].celler.B1.f === '=10+2' && återläst.blad[0].celler.Z900.v === långText)
  kolla('räddningskopian öppnas separat med text och formel',
    await text(annan, 1, 1) === 'Åäö 🌱' && await text(annan, 1, 2) === '12')
  await sida.click('#forsok-spara')
  await sparat(sida)
  await sida.reload()
  await sida.waitForSelector('.cell')
  kolla('nytt försök sparar originalet utan mer inmatning', await text(sida, 1, 1) === 'Åäö 🌱')
  await sida.close()
  await annan.close()
}

async function main() {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-e2e-'))
  const { chromium } = await import(playwrightCore)
  const browser = await chromium.launch({ executablePath: chrome, headless: true })
  const server = await startaServer(dataDir)
  const bas = `http://127.0.0.1:${server.port}`
  const sidor = []
  const fel = []

  try {
    await testaTitellista(browser, bas, 'ark')
    await testaOds(browser, bas)
    await testaSamredigering(browser, bas)
    await provaAnalys(browser, bas)
    await provaSparfel(browser, bas, dataDir)
    const kontext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await kontext.newPage()
    sidor.push(page)
    page.on('pageerror', (e) => fel.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') fel.push(m.text())
    })

    await page.goto(`${bas}/ark`)
    await page.waitForSelector('#startvy:not([hidden])')
    kolla('startvyn visas', (await page.textContent('#startvy h2')) === 'Kalkylark')

    await page.click('#startvy [data-kommando="nytt-ark"]')
    await page.waitForURL(/\/ark\?id=/)
    const id = new URL(page.url()).searchParams.get('id')
    await page.waitForSelector('.cell')
    kolla('nytt kalkylark öppnas', Boolean(id), page.url())
    await testaArkMeny(page)

    await (await cell(page, 1, 1)).click()
    await klistraIn(page, '2\t3\t=A1*B1\n4\t5\t=A2*B2')
    kolla('formler i inklistrad text förskjuts lika långt som tabellen', (await text(page, 2, 3)) === '20')
    await page.keyboard.press('Control+z')
    await vanta(120)
    await skriv(page, 1, 1, 'Artikel')
    await skriv(page, 1, 2, 'Pris')
    await skriv(page, 1, 3, 'Antal')
    await skriv(page, 2, 1, 'Pärm')
    await skriv(page, 2, 2, '10')
    await skriv(page, 2, 3, '2')
    await skriv(page, 3, 1, 'Penna')
    await skriv(page, 3, 2, '5')
    await skriv(page, 3, 3, '4')
    await skriv(page, 1, 4, '=B2*C2+B3*C3')

    kolla('formeln räknar', (await text(page, 1, 4)) === '40', await text(page, 1, 4))
    await testaUtskrift(page, true)

    await (await cell(page, 1, 6)).click()
    await klistraIn(page, '1\t2\t3\n4\t5\t6\n7\t8\t9')
    kolla('klistra in 3×3', (await text(page, 1, 6)) === '1' && (await text(page, 3, 8)) === '9')

    await page.keyboard.press('Control+z')
    await vanta(120)
    kolla('ångra tömmer inklistringen', (await text(page, 1, 6)) === '')
    await page.keyboard.press('Control+y')
    await vanta(120)
    kolla('gör om återställer', (await text(page, 3, 8)) === '9')

    await vanta(1100)
    await page.reload()
    await page.waitForSelector('.cell')
    await vanta(250)
    kolla('värdet finns kvar efter omladdning', (await text(page, 1, 4)) === '40', await text(page, 1, 4))
    kolla('inklistringen finns kvar', (await text(page, 3, 8)) === '9')

    await page.screenshot({ path: join(rot, 'var/skarmbilder/e2e-ark.png') })

    const paDisk = JSON.parse(await readFile(join(dataDir, 'ark', `${id}.json`), 'utf8'))
    kolla('arbetsboken ligger på disk', paDisk.blad[0].celler.D1.f === '=B2*C2+B3*C3')
    kolla('cachat värde sparas', paDisk.blad[0].celler.D1.v === 40, JSON.stringify(paDisk.blad[0].celler.D1))

    // Fördröj det första svaret så att båda sparningarna hamnar i samma kö.
    const stig = `**/api/ark/${id}?*`
    await kontext.route(stig, async (route) => {
      const svar = await route.fetch()
      await vanta(250)
      await route.fulfill({ response: svar })
    })
    await page.fill('#titel', 'Ångström')
    await page.keyboard.press('Control+s')
    await page.fill('#titel', 'Ångström 🌲')
    const andraSvar = kontext.waitForEvent('response', (svar) =>
      svar.request().method() === 'PUT' && svar.request().postDataJSON().titel === 'Ångström 🌲')
    await page.keyboard.press('Control+s')
    kolla('köad sparning utgår från föregående svar', (await andraSvar).ok())
    await kontext.unroute(stig)
    await page.reload()
    await page.waitForSelector('.cell')
    kolla('senaste titeln sparades', await page.inputValue('#titel') === 'Ångström 🌲')

    // Två sessioner: den andra öppnar samma version och hamnar i konflikt.
    const kontext2 = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page2 = await kontext2.newPage()
    sidor.push(page2)
    page2.on('pageerror', (e) => fel.push(e.message))
    await page2.goto(`${bas}/ark?id=${id}`)
    await page2.waitForSelector('.cell')

    await skriv(page2, 4, 1, 'utkast', { enter: false })
    await skriv(page, 4, 2, '42')
    await sparat(page)
    await vanta(1400)
    await page2.keyboard.press('Escape')
    await page2.locator('.cell[data-rad="4"][data-kol="2"]').filter({ hasText: /^42$/ }).waitFor({ timeout: 8000 })
    kolla('avbrutet utkast följs av uppdatering från den andra fliken', await text(page2, 4, 2) === '42')
    await skriv(page2, 3, 2, '=A3+5', { enter: false })
    await skriv(page, 3, 1, '12')
    await sparat(page)
    await page2.keyboard.press('Enter')
    await sparat(page2)
    const ihop = JSON.parse(await readFile(join(dataDir, 'ark', `${id}.json`), 'utf8'))
    kolla('samtidiga ändringar i olika celler bevaras och räknas om',
      ihop.blad[0].celler.A3?.v === 12 && ihop.blad[0].celler.B3?.v === 17)
    for (const sida of [page, page2]) {
      await sida.reload()
      await sida.waitForSelector('.cell')
    }
    await skriv(page2, 2, 2, '99', { enter: false })
    await skriv(page, 2, 2, '11')
    await sparat(page)
    await page2.keyboard.press('Enter')
    await page2.waitForSelector('#konflikt', { timeout: 8000 })

    kolla('första fliken sparade', !(await page.locator('#konflikt').isVisible()))
    kolla('andra fliken får konflikt', await page2.locator('#konflikt').isVisible())

    const efter = JSON.parse(await readFile(join(dataDir, 'ark', `${id}.json`), 'utf8'))
    kolla('konflikten skrev inte över disken', efter.blad[0].celler.B2.v === 11, String(efter.blad[0].celler.B2.v))

    await page2.screenshot({ path: join(rot, 'var/skarmbilder/e2e-konflikt.png') })

    await page2.setViewportSize({ width: 390, height: 844 })
    await page2.emulateMedia({ colorScheme: 'dark' })
    await page2.click('#spara-kopia', { timeout: 3000 })
    await page2.waitForURL(url => url.searchParams.get('id') !== id)
    await page2.waitForSelector('.cell')
    kolla('den andra flikens ändring finns kvar i en separat kopia', await text(page2, 2, 2) === '99')
    const original = JSON.parse(await readFile(join(dataDir, 'ark', `${id}.json`), 'utf8'))
    kolla('kopian ändrade inte originalet', original.blad[0].celler.B2.v === 11)

    // Import och svenskt formelläge i en tredje flik.
    const page3 = await kontext.newPage()
    sidor.push(page3)
    page3.on('pageerror', (e) => fel.push(e.message))
    await page3.route('**/api/ark', r => r.fulfill({ status: 200, body: '' }), { times: 1 })
    await page3.goto(`${bas}/ark`)
    await page3.getByRole('button', { name: 'Försök igen' }).click()
    await page3.waitForSelector('#arklista .arkrad')
    await page3.waitForSelector('#startvy:not([hidden])')
    kolla(
      'startvyn listar kalkylark',
      (await page3.locator('.arkrad').count()) >= 1,
      String(await page3.locator('.arkrad').count()),
    )

    await page3.setInputFiles(
      '#filvaljare',
      join(rot, 'tests/fixtures/xlsx/grund.xlsx'),
    )
    await page3.waitForURL(/\/ark\?id=/)
    await page3.waitForSelector('.cell')
    kolla('import öppnar arbetsboken', (await text(page3, 1, 1)) === 'Hej', await text(page3, 1, 1))
    kolla('importerad formel räknar', (await text(page3, 1, 2)) === '43', await text(page3, 1, 2))
    kolla(
      'importerade blad finns',
      (await page3.locator('.flik:not(.flik-nytt)').count()) === 3,
      String(await page3.locator('.flik:not(.flik-nytt)').count()),
    )

    await page3.click('#formelfalt')
    await page3.fill('#formelfalt', 'Pågående 🌱')
    const varning = page3.waitForEvent('dialog', { timeout: 2000 }).catch(() => null)
    await page3.evaluate(() => { setTimeout(() => location.reload(), 0) })
    const dialog = await varning
    if (dialog) await dialog.dismiss()
    kolla('omladdning mitt i cellredigering går att avbryta',
      dialog?.type() === 'beforeunload' && await page3.inputValue('#formelfalt') === 'Pågående 🌱')
    await page3.keyboard.press('Escape')

    await page3.click('.meny summary:has-text("Data")')
    await page3.click('#svenskt-lage')
    await skriv(page3, 6, 1, '=1,5+2')
    kolla('svenskt formelläge räknar decimalkomma', (await text(page3, 6, 1)) === '3,5', await text(page3, 6, 1))
    await (await cell(page3, 6, 1)).click()
    kolla(
      'formeln lagras kanoniskt',
      (await page3.inputValue('#formelfalt')) === '=1.5+2',
      await page3.inputValue('#formelfalt'),
    )

    await page3.screenshot({ path: join(rot, 'var/skarmbilder/e2e-import.png') })
    await page3.setViewportSize({ width: 390, height: 844 })
    await (await cell(page3, 7, 1)).click()
    await klistraIn(page3, 'Å.ö 🌲\nå.ö\nÅ.ö\nÅxö')
    await page3.keyboard.press('Control+f')
    await page3.fill('#soktext', 'Å.ö')
    await page3.fill('#ersatttext', '$&$$')
    await page3.press('#soktext', 'Enter')
    kolla('Enter söker nästa utan att stänga dialogen',
      await page3.isVisible('#sokdialog') && await page3.inputValue('#namnruta') === 'A7')
    await page3.keyboard.press('Control+f')
    kolla('sökdialogen ryms på mobilen', await page3.locator('#sokdialog').evaluate(
      (el) => el.scrollWidth <= el.clientWidth))
    await page3.check('#sok-hel-cell')
    await page3.click('#sok-nasta')
    kolla('helcell hoppar över delträffar', await page3.inputValue('#namnruta') === 'A8')
    await page3.check('#sok-skiftlage')
    await page3.click('#sok-nasta')
    kolla('skiftläge skiljer på å och Å', await page3.inputValue('#namnruta') === 'A9')
    kolla('träffen syns även i helskärmsdialogen', (await page3.innerText('#sokdialog')).includes('A9'))
    await page3.click('#ersatt-ett')
    kolla('Ersätt skriver dollartecken bokstavligt',
      await text(page3, 9, 1) === '$&$$')
    await page3.uncheck('#sok-skiftlage')
    await page3.click('#ersatt-alla')
    kolla('Ersätt alla respekterar helcell och skriver dollartecken bokstavligt',
      await text(page3, 8, 1) === '$&$$' && await text(page3, 7, 1) === 'Å.ö 🌲' &&
      await text(page3, 10, 1) === 'Åxö')
    await page3.click('#sokdialog [value="stang"]')
    await page3.keyboard.press('Control+z')
    kolla('ångra återställer ersättningen', await text(page3, 8, 1) === 'å.ö')
    await page3.keyboard.press('Control+f')
    await page3.fill('#soktext', 'saknas i arket')
    await page3.click('#ersatt-alla')
    await page3.click('#sokdialog [value="stang"]')
    await page3.keyboard.press('Control+y')
    kolla('ersätt alla utan träff behåller gör om', await text(page3, 8, 1) === '$&$$')
    await page3.setViewportSize({ width: 1280, height: 800 })
    await page3.click('.meny summary:has-text("Ark")')
    await page3.click('#skydda-blad')
    await page3.keyboard.press('Control+f')
    kolla('skyddat blad tillåter sökning men förhindrar ersättning',
      await page3.isEnabled('#sok-nasta') && await page3.isDisabled('#ersatt-ett') &&
      await page3.isDisabled('#ersatt-alla'))
    // --- Varv claude-2 ------------------------------------------------
    await provaRegler(browser, bas)
    await claude2(kontext, bas, dataDir)
    kolla('inga sidfel', fel.length === 0, fel.join(' | '))
  } finally {
    await browser.close()
    server.barn.kill('SIGTERM')
    await rm(dataDir, { recursive: true, force: true })
  }

  const misslyckade = kontroll.filter((k) => !k.ok)
  console.log(`\n${kontroll.length - misslyckade.length}/${kontroll.length} kontroller gröna`)
  if (misslyckade.length) process.exitCode = 1
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})

async function provaAnalys(browser, bas) {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(4500)
  page.on('pageerror', e => console.error(e.message))
  await nyttArk(page, bas)
  await (await cell(page, 1, 1)).click()
  await klistraIn(page, 'Ort\tÅr\tPris\nÅmål\t2025\t10\nÖrebro\t2026\t20\nÅmål\t2026\t30')
  const gaTill = async text => {
    await page.fill('#namnruta', text)
    await page.press('#namnruta', 'Enter')
  }
  await gaTill('C2:C4')
  await meny(page, 'Infoga', 'namnge')
  await page.fill('#namnnamn', 'Årets_pris')
  await page.fill('#namnomrade', 'C2:nej')
  await page.click('#namn-spara')
  kolla('felaktig adress förklaras i namndialogen', !!await page.textContent('#namn-fel'))
  await page.fill('#namnomrade', 'C2:C4')
  await page.click('#namn-spara')
  await gaTill('D1')
  await klistraIn(page, '=SUM(årets_pris)')
  kolla('formel med områdesnamn oavsett versaler', await text(page, 1, 4) === '60')
  await gaTill('A1:C4')
  await meny(page, 'Data', 'pivot')
  await page.selectOption('#pivot-axel', '2')
  await page.selectOption('#sammanstall-varde', '3')
  await page.click('#sammanstall-skapa')
  await page.waitForSelector('.flik.aktiv:has-text("Pivottabell")')
  kolla('pivottabellen visar rad-, kolumn- och totalsumma',
    await text(page, 2, 4) === '40' && await text(page, 4, 3) === '50' && await text(page, 4, 4) === '60')
  await page.keyboard.press('Control+s')
  await sparat(page)
  await page.reload()
  await page.waitForSelector('.cell')
  await flik(page, 'Pivottabell')
  await meny(page, 'Data', 'pivot')
  kolla('fält och källa bevaras efter omladdning', await page.textContent('#sammanstall-skapa') === 'Ersätt bladet')
  await page.selectOption('#sammanstall-funktion', 'antal')
  await page.click('#sammanstall-skapa')
  await vanta(100)
  kolla('pivottabellen kan räknas om med andra fält', await text(page, 4, 4) === '3')
  await gaTill('ÅRETS_PRIS')
  kolla('namnrutan byter blad och markerar området', await page.inputValue('#namnruta') === 'C2:C4')
  await gaTill('A1:C4')
  await meny(page, 'Infoga', 'diagram')
  await page.selectOption('#diagramtyp', 'yta')
  await page.click('#diagram-skapa')
  await page.waitForSelector('.diagram-redigera')
  kolla('två ytor i samma diagram', await page.locator('.diagram svg polygon').count() === 2)
  await page.click('.diagram-redigera')
  await page.selectOption('#diagramtyp', 'ring')
  await page.locator('#diagramserier input[type=checkbox]').first().uncheck()
  await page.locator('#diagramserier input[type=text]').last().fill('Belopp')
  await page.click('#diagram-skapa')
  await page.keyboard.press('Control+s')
  await sparat(page)
  await page.goto(page.url() + '&blad=Blad1&cell=C2')
  await page.reload()
  await page.waitForSelector('.diagram-redigera')
  kolla('sökträff väljer rätt cell', await page.inputValue('#namnruta') === 'C2')
  await page.click('.diagram-redigera')
  kolla('redigerad serie och diagramtyp sparas', await page.inputValue('#diagramtyp') === 'ring' &&
    await page.locator('#diagramserier input[type=text]').last().inputValue() === 'Belopp' &&
    await page.locator('#diagramserier input:checked').count() === 1)
  await page.keyboard.press('Escape')
  await gaTill('A1:C4')
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      for (const kommando of ['pivot', 'diagram', 'namnge']) {
        await page.evaluate(k => document.querySelector('.meny [data-kommando="' + k + '"]').click(), kommando)
        const ok = await page.evaluate(teman => teman.every(tema => {
          document.documentElement.dataset.tema = tema
          const d = document.querySelector('dialog[open]')
          return d && d.scrollWidth <= d.clientWidth + 1 && d.offsetWidth <= innerWidth
        }), TEMAN)
        kolla(kommando + ' i alla teman ' + width + ' ' + colorScheme, ok)
        await page.keyboard.press('Escape')
      }
    }
  }
  await page.close()
}

async function provaRegler(browser, bas) {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(5000)
  await nyttArk(page, bas)
  await skriv(page, 1, 1, '2')
  await skriv(page, 1, 2, '=A1*5')
  await (await cell(page, 1, 2)).click()
  await meny(page, 'Data', 'malsok')
  await page.fill('#malvarde', '30')
  await page.fill('#malvariabel', 'A1')
  await page.click('#malsokdialog button[type=submit]')
  kolla('målsökning ändrar talet', await text(page, 1, 1) === '6')
  await (await cell(page, 1, 1)).click()
  await meny(page, 'Format', 'villkor')
  await page.selectOption('#villkortyp', 'formel')
  await page.fill('#villkorvarde', '=A1>5')
  await page.click('#villkor-oppna')
  for (const [typ, varden] of [['lista', '6,7'], ['intervall', '1;7'], ['formel', '=A1<8']]) {
    await (await cell(page, 1, 1)).click()
    await meny(page, 'Data', 'datavalidering')
    await page.selectOption('#valideringtyp', typ)
    await page.fill('#valideringvarden', varden)
    await page.click('#validering-anvand')
    await skriv(page, 1, 1, '9')
    kolla(typ + ' avvisar med besked', (await page.innerText('#besked')).includes('A1') && await text(page, 1, 1) === '6')
    await page.keyboard.press('Escape')
  }
  await sparat(page)
  await page.reload()
  const ruta = await cell(page, 1, 1)
  kolla('egen färgregel bevaras', await ruta.evaluate(e => e.style.backgroundColor) === 'rgb(252, 232, 230)')
  await page.close()
}
