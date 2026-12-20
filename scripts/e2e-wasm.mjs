import { testaFilsök, testaVäxlare } from './e2e/start.mjs'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { appendFile, cp, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { skapaWebbläsare, startaServer, loggaInSida } from './e2e/hjalp.mjs'
import { skapaServer } from './wasm-server.mjs'
import { skapaServer as skapaTing } from '../server/ting.mjs'
import { bygg } from '../wasm/bygg.mjs'
import { testaAppar, testaRadering } from './e2e/wasm-mobil.mjs'
import { testaOffice } from './e2e/wasm-office.mjs'
import { testaStorFil } from './e2e/wasm-stor.mjs'
import { testaDriveClaude2 } from './e2e/wasm-drive-claude2.mjs'
import { testaDokumentClaude2 } from './e2e/wasm-dokument-claude2.mjs'
import { testaArkClaude2 } from './e2e/wasm-ark-claude2.mjs'

const mapp = 'var/design-skarmbilder/wasm'
await mkdir(mapp, { recursive:true })
const prov = await mkdtemp(mapp + '/prov-')
const fel = []
const webbläsare = await skapaWebbläsare()
const statisk = skapaServer()
let server

async function lyssna(tjänst) {
  tjänst.listen(0, '127.0.0.1')
  await once(tjänst, 'listening')
  return 'http://127.0.0.1:' + tjänst.address().port
}

async function nySida(width, bas) {
  const sida = await webbläsare.newPage({ viewport:{ width, height:width === 390 ? 844 : 900 } })
  sida.setDefaultTimeout(18000)
  sida.on('pageerror', e => fel.push(e.message))
  sida.on('response', svar => {
    if (svar.url().includes('/api/') && (!svar.url().startsWith(bas + '/api/') || !svar.fromServiceWorker())) {
      fel.push('API utanför lokal worker ' + svar.url())
    }
  })
  return sida
}

async function startsida(sida, bas) {
  await sida.goto(bas + '/meet')
  await sida.waitForSelector('.webbvariant a')
  assert.equal(sida.url(), bas + '/')
  assert.equal(await sida.getAttribute('.webbvariant a', 'href'),
    (bas.endsWith('/lokalt') ? server.bas : 'https://ting.nattviken.com') + '/meet')
  await sida.click('.webbvariant button')
  await sida.waitForSelector('#temaknapp')
  const teman = await sida.locator('[data-temaval]').evaluateAll(val => val.map(v => v.dataset.temaval))
  assert.equal(teman.length, 10)
  for (const id of teman) {
    await sida.click('#temaknapp')
    await sida.click('[data-temaval="' + id + '"]')
    assert.equal(await sida.getAttribute('html', 'data-tema'), id)
  }
  await sida.reload()
  await sida.waitForSelector('#temaknapp')
  assert.equal(await sida.getAttribute('html', 'data-tema'), teman.at(-1))
  const mobil = sida.viewportSize().width === 390
  await testaVäxlare(sida)
  await testaFilsök(sida)
  if (bas.endsWith('/lokalt')) {
    await sida.click('.skal-film')
    await sida.waitForFunction(() => document.querySelector('.filmdialog video')?.readyState >= 1)
    assert.equal(await sida.getAttribute('.filmdialog video', 'src'),
      '/lokalt/filmer/intro-start' + (mobil ? '-mobil' : '') + '.mp4')
    await sida.click('.filmdialog-stang')
  }
  await sida.screenshot({path:mapp + (mobil ? '/startsida-mobil.png' : '/startsida.png')})
  for (const knapp of ['.ai-orb', '.kontor-lankar a[href$="/meet"]', '.kontor-lankar a[href$="/mail"]']) {
    await sida.click(knapp)
    await sida.waitForSelector('.webbvariant a')
    assert.match(await sida.innerText('.webbvariant'), /webbvarianten/)
    await sida.click('.webbvariant button')
  }
}

async function kopiera(sida, bas) {
  const hämtning = sida.waitForEvent('download')
  await sida.click('#exportera-ting')
  const fil = await (await hämtning).path()
  const ny = await nySida(sida.viewportSize().width, bas)
  await ny.goto(bas + '/')
  await ny.waitForSelector('text=Inga dokument än.')
  ny.once('dialog', dialog => dialog.accept())
  await ny.setInputFiles('.lokala-data input', fil)
  await ny.waitForSelector('.dokument-namn:has-text("Mötesanteckningar")')
  const url = bas + '/api/lokal'
  const läs = adress => fetch(adress).then(s => s.json())
  const original = await sida.evaluate(läs, url)
  assert.deepEqual(await ny.evaluate(läs, url), original)
  assert.equal(await ny.getAttribute('html', 'data-tema'), 'svartvit')
  const status = await ny.evaluate(async adress => (await fetch(adress, {
    method:'PUT', body:JSON.stringify({ ting:1, filer:{ '/lokalt/fel.json':'YWJj' } }),
  })).status, url)
  assert.equal(status, 400)
  assert.deepEqual(await ny.evaluate(läs, url), original)
  console.log('Alla filer och temat återställda i en ny profil')
  await testaRadering(ny, bas)
  await ny.close()
}

async function samdrift(rot) {
  const bas = rot + '/lokalt'
  const sida = await webbläsare.newPage()
  sida.setDefaultTimeout(15000)
  sida.on('pageerror', e => fel.push(e.message))
  await sida.goto(rot + '/inloggning')
  await sida.evaluate(async () => { await navigator.serviceWorker.ready })
  await sida.getByText('Kör ting lokalt i webbläsaren').click()
  await sida.waitForSelector('#temaknapp')
  const styr = () => sida.evaluate(() => navigator.serviceWorker.controller.scriptURL)
  assert.equal(await styr(), bas + '/service-worker.js')
  await sida.click('#temaknapp')
  await sida.click('[data-temaval="candy"]')
  await sida.click('.kontor-lankar a[href$="/mail"]')
  assert.equal(await sida.getAttribute('.webbvariant a', 'href'), rot + '/mail')
  await sida.click('.webbvariant a')
  await sida.waitForURL(/\/inloggning/)
  await loggaInSida(sida, rot)
  await sida.goto(rot + '/mail')
  await sida.waitForSelector('.mail-lista')
  assert.equal(await styr(), rot + '/service-worker.js')
  assert.equal(await sida.getAttribute('html', 'data-tema'), 'ting')
  await sida.setViewportSize({width:390,height:844})
  await sida.getByRole('button', {name:'Mer', exact:true}).click()
  assert.equal(await sida.getAttribute('.skal-panel .skal-variant', 'href'), '/lokalt/')
  await sida.getByRole('button', {name:'Mer', exact:true}).click()
  await sida.click('.skal-avatar')
  await sida.click('.skal-konto .skal-variant')
  await sida.waitForSelector('text=Inga dokument än.')
  assert.equal(await styr(), bas + '/service-worker.js')
  assert.equal(await sida.getAttribute('html', 'data-tema'), 'candy')
  const cache = await sida.evaluate(() => caches.keys())
  assert.ok(cache.some(n => n.startsWith('ting-skal-')))
  assert.ok(cache.some(n => n.startsWith('ting-wasm:/lokalt/:')))
  await sida.goto(rot + '/mail')
  await sida.waitForSelector('.mail-lista')
  await sida.close()

  // Omvänd ordning i en ny profil. Webbens clients.claim() får inte
  // ta över den lokala fliken, även när användaren loggar in bredvid.
  const profil = await webbläsare.newContext({ viewport:{ width:390, height:844 } })
  profil.setDefaultTimeout(15000)
  profil.on('weberror', händelse => fel.push(händelse.error().message))
  const lokal = await profil.newPage()
  await lokal.goto(bas + '/drive')
  await lokal.waitForSelector('#temaknapp')
  const webb = await profil.newPage()
  await loggaInSida(webb, rot)
  await webb.goto(rot + '/mail')
  await webb.waitForSelector('.mail-lista')
  await webb.evaluate(async () => { await navigator.serviceWorker.ready })
  await lokal.reload()
  await lokal.waitForSelector('#temaknapp')
  const konto = () => fetch(window.lokalBas ? '/lokalt/api/autentisering/jag' : '/api/autentisering/jag')
    .then(s => s.json()).then(data => data.anvandare.id)
  const tider = await lokal.evaluate(async () => {
    const body = 'BEGIN:VEVENT\nSUMMARY:Vår\nDTSTART:20260329T003000Z\nDTEND:20260329T013000Z\nEND:VEVENT'
    await fetch('/lokalt/api/kalender/importera', { method: 'POST', body })
    const svar = await fetch('/lokalt/api/kalender')
    const [post] = (await svar.json()).handelser
    return [post.startTid, post.slutTid]
  })
  assert.deepEqual(tider, ['01:30', '03:30'])
  assert.equal(await lokal.evaluate(konto), 'system')
  assert.notEqual(await webb.evaluate(konto), 'system')
  await profil.close()
  console.log('Inloggning, Mail och lokala data fungerar på samma ursprung')
}

// Bygg om en isolerad kopia så att en riktig uppdatering inte ändrar dist/.
async function uppdatering() {
  const webDir = prov + '/web'
  const ut = prov + '/dist/lokalt'
  const tjänst = skapaTing({ webDir, dataDir:prov + '/data' })
  const bas = await lyssna(tjänst) + '/lokalt'
  try {
    assert.equal((await fetch(bas + '/')).status, 503)
    await cp('web', webDir, {recursive:true})
    await bygg('/lokalt/', ut, webDir)
    const sida = await nySida(1440, bas)
    await sida.goto(bas + '/drive')
    await sida.waitForSelector('#temaknapp')
    await sida.setInputFiles('#filvaljare', {name:'kvar.txt', mimeType:'text/plain', buffer:Buffer.from('sparad')})
    await sida.waitForSelector('.objekt-namn:has-text("kvar.txt")')
    const läs = () => sida.evaluate(() => fetch('/lokalt/api/lokal').then(s => s.json()))
    const före = await läs()
    await appendFile(webDir + '/stil.css', '\n:root { --prov: uppdaterad }')
    await bygg('/lokalt/', ut, webDir)
    await sida.evaluate(async () => {
      const sw = navigator.serviceWorker
      const byte = new Promise(klar => sw.addEventListener('controllerchange', () => klar(), {once:true}))
      await (await sw.ready).update()
      await byte
    })
    await sida.reload()
    await sida.waitForSelector('.objekt-namn:has-text("kvar.txt")')
    assert.equal(await sida.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--prov').trim()), 'uppdaterad')
    assert.deepEqual(await läs(), före)
    await sida.close()
    console.log('Nytt bygge aktiverades med oförändrade filer')
  } finally { tjänst.close() }
}

try {
  statisk.prependListener('request', req => {
    if (req.url.startsWith('/api/')) fel.push(req.url)
  })
  const fristående = await lyssna(statisk)
  server = await startaServer(prov + '/konton', { inloggning:'konto' })
  const bas = server.bas + '/lokalt'
  for (const stig of ['/api/autentisering/jag','/data/test','/..%2fapi/drive']) {
    assert.equal((await fetch(bas + stig)).status, 404)
  }
  assert.equal((await fetch(bas + '/quickjs.wasm')).headers.get('content-type'), 'application/wasm')
  const manifest = await (await fetch(bas + '/manifest.webmanifest')).json()
  for (const fält of ['id', 'start_url', 'scope']) assert.equal(manifest[fält], '/lokalt/')
  assert.equal((await fetch(bas + '/ark/')).status, 200)
  await samdrift(server.bas)
  await uppdatering()
  for (const [adress, bredd] of [[fristående,1440],[bas,1440],[bas,390]]) {
    console.log(adress, bredd, 'px')
    const sida = await nySida(bredd, adress)
    await testaAppar(sida, adress)
    await sida.locator('.objekt', {hasText:'prov.txt'}).locator('.radmeny summary').click()
    await sida.click('[data-atgard="dela"]:visible')
    await sida.waitForSelector('.webbvariant a')
    await sida.click('.webbvariant button')
    await startsida(sida, adress)
    const cdp = await sida.context().newCDPSession(sida)
    await cdp.send('ServiceWorker.enable')
    // Ställ om nätet medan Chrome fortfarande har en aktiv worker att nå.
    await sida.context().setOffline(true)
    await cdp.send('ServiceWorker.stopAllWorkers')
    await sida.reload()
    await sida.waitForSelector('.dokument-namn:has-text("Mötesanteckningar")')
    console.log('Omstart utan nätverk lyckades')
    await kopiera(sida, adress)
    await sida.close()
    if (adress === bas) {
      const office = await nySida(bredd, bas)
      await testaOffice(office, bas)
      await testaDokumentClaude2(office, bas)
      await office.close()
      const ark = await nySida(bredd, bas)
      await testaArkClaude2(ark, bas)
      await ark.close()
      const drive = await nySida(bredd, bas)
      await testaStorFil(drive, bas)
      await drive.close()
      const driveNytt = await nySida(bredd, bas)
      await testaDriveClaude2(driveNytt, bas)
      await driveNytt.close()
    }
    assert.deepEqual(fel, [])
  }
} finally {
  await webbläsare.close()
  server?.barn.kill()
  statisk.close()
  await rm(prov, {recursive:true, force:true})
}
console.log('Inga lokala API-anrop nådde nätverket')
