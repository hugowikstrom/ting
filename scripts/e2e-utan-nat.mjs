import { rm } from 'node:fs/promises'
import { skapaModell } from '../web/ark/modell.js'
import assert from 'node:assert/strict'
import { skapaDataKatalog, skapaWebbläsare, startaServer } from './e2e/hjalp.mjs'

const dir = await skapaDataKatalog()
const { barn, bas } = await startaServer(dir)
const chrome = await skapaWebbläsare()
const mobil = process.env.MOBIL === "1"
const kontext = await chrome.newContext(mobil ? { viewport: { width: 390, height: 844 }, colorScheme: "dark" } : {})
kontext.setDefaultTimeout(7500)
kontext.on('page', sida => sida.on('pageerror', console.error))
let sida = await kontext.newPage()
const vänta = async text => sida.locator('.skal-lokalt').filter({ hasText: text }).waitFor()
async function öppnaIgen() {
  const url = sida.url()
  await sida.close()
  sida = await kontext.newPage()
  await sida.goto(bas + '/')
  const mål = new URL(url)
  const länk = mål.pathname + (['/ark', '/dokument'].includes(mål.pathname) ? '?id=' + mål.searchParams.get('id') : '')
  await sida.locator('a[href="' + länk + '"]').click()
  await vänta('1 i kö')
}
try {
  await sida.goto(bas + '/uppgifter')
  if (mobil) await sida.evaluate(() => localStorage.setItem("ting-tema", "svartvit"))
  await sida.click('.skal-avatar')
  sida.once('dialog', d => d.accept())
  await sida.getByText('Arbeta utan nät', { exact: true }).click()
  await sida.waitForSelector('html[data-lokalt]')
  for (const app of ['dokument', 'ark', 'uppgifter', 'kalender']) {
    console.log('Provar', app)
    let stig
    if (['ark', 'dokument'].includes(app)) {
      const ny = await (await sida.request.post(bas + '/api/' + app, { data: { titel: 'Före' } })).json()
      stig = bas + '/api/' + app + '/' + ny.id
      await sida.goto(bas + '/' + app + '?id=' + ny.id)
      await sida.waitForFunction(() => document.querySelector('#titel').value === 'Före')
    } else await sida.goto(bas + '/' + app, {waitUntil:'networkidle'})
    await sida.waitForSelector('html[data-lokalt]')
    await kontext.setOffline(true)
    await vänta('Utan nät')
    let titel = 'På ön 🌳 ' + app
    if (stig) {
      await sida.fill('#titel', 'Tillfällig')
      await vänta('1 i kö')
      if (app === 'dokument') {
        await sida.click('.dok-stycke')
        await sida.keyboard.insertText('Öns protokoll')
      } else {
        await sida.click('.cell[data-rad="1"][data-kol="1"]')
        await sida.keyboard.type('873')
        await sida.keyboard.press('Enter')
      }
      await sida.fill('#titel', titel)
      await sida.waitForTimeout(1200)
    } else if (app === 'uppgifter') {
      await sida.fill('#ny-uppgift', titel)
      await sida.press('#ny-uppgift', 'Enter')
    } else {
      await sida.click('#ny-handelse')
      await sida.fill('#handelse-titel', titel)
      await sida.click('#handelse-spara')
    }
    await vänta('1 i kö')
    await öppnaIgen()
    if (stig) await sida.waitForFunction(t => document.querySelector('#titel').value === t, titel)
    else await sida.getByText(titel, { exact: true }).first().waitFor()
    if (app === 'ark') {
      const bok = skapaModell(await (await fetch(stig)).json())
      bok.infogaRader(1)
      bok.skriv('A1', 'Ny på nätet')
      const svar = await fetch(stig, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(bok.data) })
      assert.equal(svar.status, 200)
    }
    await kontext.setOffline(false)
    await sida.waitForSelector('.skal-lokalt', { state: 'hidden' })
    if (app === 'ark') {
      await sida.locator('.cell[data-rad="2"][data-kol="1"]').filter({ hasText: '873' }).waitFor()
    }
    if (app === 'uppgifter') {
      await sida.waitForSelector('.uppgift-rad:not([data-id^="lokal-"])')
      if (!await sida.isVisible('#uppgift-titel')) await sida.getByText(titel, { exact: true }).first().click()
      await kontext.setOffline(true)
      titel += ' igen'
      await sida.fill('#uppgift-titel', titel)
      await vänta('1 i kö')
      await kontext.setOffline(false)
      await sida.waitForSelector('.skal-lokalt', { state: 'hidden' })
      const data = await (await sida.request.get(bas + '/api/uppgifter?status=alla')).json()
      assert.equal(data.uppgifter.filter(rad => rad.titel.startsWith('På ön')).length, 1)
      assert.ok(data.uppgifter.some(rad => rad.titel === titel))
    }
    await sida.reload()
    if (stig) {
      const sparad = await (await sida.request.get(stig)).json()
      assert.equal(sparad.titel, titel)
      if (app === 'dokument') assert.equal(sparad.block[0].runs[0].text, 'Öns protokoll')
      else {
        assert.equal(sparad.blad[0].celler.A1.v, 'Ny på nätet')
        assert.equal(sparad.blad[0].celler.A2.v, 873)
      }
    }
    else await sida.getByText(titel, { exact: true }).first().waitFor()
  }
  const fil = await (await sida.request.post(bas + '/api/dokument', { data: { titel: 'Bas' } })).json()
  const url = bas + '/api/dokument/' + fil.id
  await sida.goto(bas + '/dokument?id=' + fil.id)
  await sida.waitForFunction(() => document.querySelector('#titel').value === 'Bas')
  await kontext.setOffline(true)
  await sida.fill('#titel', 'Min')
  await vänta('1 i kö')
  assert.equal((await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...fil, titel: 'Annan' }) })).status, 200)
  await kontext.setOffline(false)
  await vänta('Konflikt')
  await sida.click('#spara-kopia')
  await sida.waitForURL(u => u.searchParams.get('id') !== fil.id)
  await sida.waitForFunction(() => document.querySelector('#titel').value.startsWith('Min'))
  await sida.waitForSelector('.skal-lokalt', { state: 'hidden' })
  assert.equal((await (await sida.request.get(url)).json()).titel, 'Annan')
  console.log('Alla fyra appar och konflikt godkända')
} catch (fel) {
  console.error((await sida.locator('body').innerText()).slice(-400))
  throw fel
} finally {
  await chrome.close()
  barn.kill()
  await rm(dir, { recursive: true, force: true })
}
