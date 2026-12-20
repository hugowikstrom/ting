// Mät vid den statiska servern. Playwright ser även lokalt besvarade anrop.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { skapaWebbläsare } from './e2e/hjalp.mjs'
import { skapaServer } from './wasm-server.mjs'

const mapp = 'var/design-skarmbilder/wasm'
await mkdir(mapp, { recursive: true })
const nätanrop = []
const sidfel = []
const server = skapaServer()
server.prependListener('request', (req) => {
  if (/^\/api(?:\/|\?|$)/.test(req.url)) nätanrop.push(req.url)
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const bas = `http://127.0.0.1:${server.address().port}`
let webbläsare

try {
  webbläsare = await skapaWebbläsare()
  const sida = await webbläsare.newPage({ viewport: { width: 1440, height: 900 } })
  sida.setDefaultTimeout(12000)
  sida.on('pageerror', fel => sidfel.push(fel.message))

  async function bild(namn) {
    await sida.screenshot({ path: `${mapp}/${namn}.png` })
  }

  async function öppna(namn) {
    await sida.goto(bas, { waitUntil: 'networkidle' })
    await sida.locator('.kontor-lankar').getByRole('link', { name: namn, exact: true }).click()
  }

  async function laddaOmSparadFil() {
    await sida.locator('#sparat').filter({ hasText: /Sparat/ }).waitFor({ state: 'attached' })
    assert.ok(new URL(sida.url()).searchParams.get('id'))
    await sida.reload()
  }

  await öppna('Skrivaren')
  await sida.click('#nytt-dokument')
  await sida.waitForSelector('.dok-stycke')
  await sida.fill('#titel', 'Mötesanteckningar')
  await sida.click('.dok-stycke')
  await sida.keyboard.type('Dagordning för projektmötet')
  await laddaOmSparadFil()
  await sida.locator('.dok-stycke').filter({ hasText: 'Dagordning för projektmötet' }).waitFor()
  assert.equal(await sida.inputValue('#titel'), 'Mötesanteckningar')
  await bild('skrivaren')
  console.log('Dokumentet finns kvar')

  await öppna('Kalkylark')
  await sida.click('#startvy [data-kommando="nytt-ark"]')
  const cell = kol => sida.locator(`.cell[data-rad="1"][data-kol="${kol}"]`)
  for (const [kol, värde] of [[1, '6'], [2, '7'], [3, '=A1*B1']]) {
    await cell(kol).click()
    await sida.keyboard.type(värde)
    await sida.keyboard.press('Enter')
  }
  await cell(3).filter({ hasText: /^42$/ }).waitFor()
  await laddaOmSparadFil()
  await cell(3).filter({ hasText: /^42$/ }).waitFor()
  await cell(3).click()
  assert.equal(await sida.inputValue('#formelfalt'), '=A1*B1')
  await bild('kalkylark')
  console.log('Formeln och resultatet finns kvar')

  await öppna('Kalender')
  await sida.click('.dag-cell.idag')
  await sida.fill('#handelse-titel', 'Projektmöte')
  await sida.fill('#handelse-starttid', '10:00')
  await sida.fill('#handelse-sluttid', '11:00')
  await sida.click('#handelse-spara')
  const möte = sida.locator('.dag-cell.idag .kalender-chip').filter({ hasText: 'Projektmöte' })
  await möte.waitFor()
  await sida.reload()
  await möte.waitFor()
  await bild('kalender')
  console.log('Kalenderhändelsen finns kvar')

  await sida.goto(bas, { waitUntil: 'networkidle' })
  await bild('startsida')
  for (const knapp of ['.ai-orb', '.kontor-lankar a[href="/meet"]', '.kontor-lankar a[href="/mail"]']) {
    const fråga = sida.waitForEvent('dialog')
    const klick = sida.click(knapp)
    const dialog = await fråga
    assert.match(dialog.message(), /webbvarianten/)
    await dialog.dismiss()
    await klick
  }

  // Töm Wasm-minnet så att nästa läsning måste komma från IndexedDB.
  const cdp = await sida.context().newCDPSession(sida)
  await cdp.send('ServiceWorker.enable')
  await cdp.send('ServiceWorker.stopAllWorkers')
  await sida.context().setOffline(true)
  await sida.reload()
  await sida.waitForSelector('.dokument-namn:has-text("Mötesanteckningar")')
  console.log('Omstart utan nätverk lyckades')

  for (const app of ['Presentationer', 'Rita']) {
    await öppna(app)
    await sida.click('#ny-presentation')
    await sida.click('#storlek-form button[value="ok"]')
    await sida.click('#verktygsrad [data-kommando="rektangel"]')
    await sida.waitForSelector('#duk .p-el-form')
    await laddaOmSparadFil()
    await sida.waitForSelector('#duk .p-el-form')
    console.log(app, 'har kvar rektangeln')
  }

  await öppna('Projekt')
  await sida.click('#ny-projekt')
  await sida.fill('#fraga-falt', 'Renovering')
  await sida.click('#fragadialog button[value="ok"]')
  await sida.click('#verktygsrad [data-kommando="ny-fas"]')
  await sida.fill('#fraga-falt', 'Planering')
  await sida.click('#fragadialog button[value="ok"]')
  await sida.waitForSelector('.fasrad')
  await laddaOmSparadFil()
  await sida.waitForSelector('.fasrad:has-text("Planering")')
  console.log('Projektfasen finns kvar')

  await öppna('Kontakter')
  await sida.click('#ny-kontakt')
  await sida.fill('#person-namn', 'Lars Holm')
  await sida.fill('#person-epost', 'lars@example.org')
  await sida.click('#person-spara')
  await sida.waitForSelector('.katalog-rad:has-text("Lars Holm")')
  await sida.reload()
  await sida.waitForSelector('.katalog-rad:has-text("Lars Holm")')
  console.log('Kontakten finns kvar')

  await öppna('Uppgifter')
  await sida.waitForSelector('#listor .nav-val')
  await sida.fill('#ny-uppgift', 'Skicka protokoll')
  await sida.press('#ny-uppgift', 'Enter')
  await sida.waitForSelector('.uppgift-rad')
  await sida.reload()
  await sida.waitForSelector('.uppgift-rad:has-text("Skicka protokoll")')
  console.log('Uppgiften finns kvar')

  await öppna('Drive')
  await sida.waitForSelector('.objekt-namn:has-text("Mötesanteckningar")')
  await sida.setInputFiles('#filvaljare', {
    name:'prov.txt', mimeType:'text/plain', buffer:Buffer.from('Återläsning'),
  })
  await sida.waitForSelector('.objekt-namn:has-text("prov.txt")')
  await sida.reload()
  await sida.waitForSelector('.objekt-namn:has-text("prov.txt")')
  console.log('Drive visar dokument och uppladdning')

  await sida.goto(bas, { waitUntil:'networkidle' })
  const hämtning = sida.waitForEvent('download')
  await sida.click('#exportera-ting')
  const fil = await (await hämtning).path()
  const ny = await webbläsare.newPage()
  ny.setDefaultTimeout(10000)
  await ny.goto(bas, { waitUntil:'networkidle' })
  await ny.waitForSelector('text=Inga dokument än.')
  ny.once('dialog', dialog => dialog.accept())
  await ny.setInputFiles('.lokala-data input', fil)
  await ny.waitForSelector('.dokument-namn:has-text("Mötesanteckningar")')
  const läs = () => fetch('/api/lokal').then(s => s.json())
  assert.deepEqual(await ny.evaluate(läs), await sida.evaluate(läs))
  console.log('Alla filer återställda i en ny profil')
  const status = await ny.evaluate(async () => (await fetch('/api/lokal', {
    method:'PUT', body:JSON.stringify({ ting:1, filer:{ '/lokalt/fel.json':'YWJj' } }),
  })).status)
  assert.equal(status, 400)
  assert.deepEqual(await ny.evaluate(läs), await sida.evaluate(läs))
  assert.deepEqual(sidfel, [])
} finally {
  await webbläsare?.close()
  server.close()
  assert.deepEqual(nätanrop, [], 'API-anrop nådde den statiska servern')
}
console.log('Inga API-anrop nådde nätverket')
