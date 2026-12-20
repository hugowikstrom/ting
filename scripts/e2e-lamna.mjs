// Kontrollera lagringen från en annan klient, även när fliken är helt borta.
import { createServer, request } from 'node:http'
import { rm } from 'node:fs/promises'
import { skapaDataKatalog, skapaWebbläsare, startaServer } from './e2e/hjalp.mjs'

const katalog = await skapaDataKatalog()
const server = await startaServer(katalog)
const chrome = await skapaWebbläsare()
let fördröj
const mellanhand = createServer((inåt, utåt) => {
  const anrop = request(server.bas + inåt.url, { method: inåt.method, headers: inåt.headers }, async svar => {
    if (fördröj && ['POST', 'PUT'].includes(inåt.method)) await fördröj()
    utåt.writeHead(svar.statusCode, svar.headers)
    svar.pipe(utåt)
  })
  anrop.on('error', () => utåt.destroy())
  utåt.on('close', () => anrop.destroy())
  inåt.pipe(anrop)
})
await new Promise(klar => mellanhand.listen(0, '127.0.0.1', klar))
const kontext = await chrome.newContext({ baseURL: 'http://127.0.0.1:' + mellanhand.address().port })
const appar = {
  dokument: ['#nytt-dokument', 'dokument'],
  presentation: ['#ny-presentation', 'presentationer'],
  rita: ['#ny-presentation', 'ritningar'],
  ark: ['#startvy [data-kommando="nytt-ark"]', 'ark'],
  projekt: [], drive: [], uppgifter: [], mail: [], kalender: [],
}

async function öppna(sida, app, namn) {
  if (app === 'drive') await kontext.request.post('/api/drive/mappar', { data: { namn: 'Före ' + namn } })
  if (app === 'projekt') {
    const { id } = await (await kontext.request.post('/api/projekt', { data: { titel: 'Före' } })).json()
    await sida.goto('/projekt?id=' + id)
    await sida.waitForSelector('#titel:visible')
    return ['#titel', '/api/projekt/' + id]
  }
  await sida.goto('/' + app)
  await sida.waitForFunction(() => navigator.serviceWorker.controller !== null)
  const [knapp, api] = appar[app]
  if (knapp) {
    await sida.click(knapp)
    if (knapp === '#ny-presentation') await sida.click('#storlek-form button[value="ok"]')
    await sida.waitForURL(/\?id=/)
    await sida.waitForSelector('#titel:visible')
    return [app === 'ark' ? '#formelfalt' : '#titel', '/api/' + api + '/' + new URL(sida.url()).searchParams.get('id')]
  }
  if (app === 'drive') {
    const rad = sida.locator('.objekt', { hasText: 'Före ' + namn })
    await rad.locator('.radmeny summary').click()
    await rad.locator('[data-atgard="byt-namn"]').click()
    return ['#textdialog-falt', '/api/drive']
  }
  if (app === 'uppgifter') {
    await sida.fill('#ny-uppgift', 'Före')
    await sida.press('#ny-uppgift', 'Enter')
    await sida.waitForSelector('.uppgift-rad.vald')
    return ['#uppgift-titel', '/api/uppgifter?vy=alla']
  }
  if (app === 'mail') {
    await sida.click('#skriv-knapp')
    return ['#skriv-amne', '/api/mail/tradar?mapp=utkast']
  }
  await sida.locator('.dag-cell').first().click()
  return ['#handelse-titel']
}

async function prova(app, sätt) {
  const sida = await kontext.newPage()
  sida.setDefaultTimeout(5000)
  sida.on('dialog', dialog => dialog.accept())
  const namn = 'Åäö 🌱 ' + app + sätt
  const [fält, stig] = await öppna(sida, app, namn)
  await sida.click(fält)
  await sida.fill(fält, namn)
  if (app === 'drive') {
    await sida.click('#textdialog-form button[value="ok"]')
  }
  if (sätt === 'stäng') await Promise.all([sida.waitForEvent('close'), sida.close({ runBeforeUnload: true })])
  if (sätt === 'länk') {
    await sida.evaluate(() => {
      const länk = document.createElement('a')
      länk.href = '/'
      länk.click()
    })
    await sida.waitForURL('/')
  }
  if (sätt === 'ladda om') await sida.reload()
  if (stig) {
    const slut = Date.now() + 1500
    do {
      const svar = await kontext.request.get(stig)
      if (svar.ok() && (await svar.text()).includes('"' + namn + '"')) return true
      await new Promise(klar => setTimeout(klar, 50))
    } while (Date.now() < slut)
    return false
  }
  const ny = sida.isClosed() ? await kontext.newPage() : sida
  if (sätt !== 'ladda om') await ny.goto('/kalender')
  await ny.waitForSelector('.dag-cell')
  const hittat = await ny.isVisible(fält) && await ny.inputValue(fält) === namn
  if (hittat) await ny.keyboard.press('Escape')
  await ny.close()
  return hittat
}

// Håll kvar första svaret även efter att servern har skrivit. Nästa
// version (och ett nytt utkasts id) är fortfarande okänd för fliken.
async function långsamtSvar(app, { extra = false, töm = false } = {}) {
  const sida = await kontext.newPage()
  sida.setDefaultTimeout(5000)
  sida.on('dialog', dialog => dialog.accept())
  const namn = töm ? '(Inget ämne)' : 'Sista 🌿 ' + app + (extra ? ' tre' : '')
  const [fält, stig] = await öppna(sida, app, namn)
  const första = Promise.withResolvers()
  const släpp = Promise.withResolvers()
  fördröj = () => {
    första.resolve()
    return släpp.promise
  }
  try {
    await sida.fill(fält, 'Första ' + app)
    if (app === 'ark') await sida.press(fält, 'Enter')

    await Promise.race([första.promise, sida.waitForTimeout(4000).then(() => { throw Error('Ingen sparning') })])
    if (extra) {
      await sida.fill(fält, 'Mellan')
      await sida.keyboard.press('Control+s')
    }
    await sida.fill(fält, töm ? '' : namn)
    if (extra) {
      // Återgå till samma flik. Även mellanliggande jobb måste få
      // sina svar i rätt ordning utan konflikt med den egna versionen.
      await sida.evaluate(() => window.dispatchEvent(new Event('pagehide')))
      fördröj = null
      släpp.resolve()
      await sida.waitForFunction(() => document.querySelector('#sparat').textContent.startsWith('Sparat'))
      if (await sida.isVisible('#konflikt')) return false
    }
    await Promise.all([sida.waitForEvent('close'), sida.close({ runBeforeUnload: true })])
  } finally {
    fördröj = null
    släpp.resolve()
  }
  for (let i = 0; i < 30; i++) {
    const text = await (await kontext.request.get(stig)).text()
    if (text.includes('"' + namn + '"') && !(app === 'mail' && text.includes('Första mail'))) return true
    await new Promise(klar => setTimeout(klar, 60))
  }
  return false
}

async function tvåKalenderutkast() {
  const flikar = await Promise.all([kontext.newPage(), kontext.newPage()])
  for (const [i, sida] of flikar.entries()) {
    await öppna(sida, 'kalender')
    await sida.fill('#handelse-titel', 'Möte ' + i)
  }
  for (const sida of flikar) {
    await sida.goto('/')
    await sida.close()
  }
  const titlar = []
  for (let i = 0; i < 2; i++) {
    const sida = await kontext.newPage()
    await sida.goto('/kalender')
    await sida.waitForSelector('.dag-cell')
    titlar.push(await sida.inputValue('#handelse-titel'))
    await sida.keyboard.press('Escape')
    await sida.close()
  }
  if (titlar.sort().join() !== 'Möte 0,Möte 1') throw new Error('Förlorat utkast ' + titlar)
}

try {
  for (const app of ['ark', 'presentation', 'rita', 'dokument', 'projekt', 'mail', 'uppgifter']) {
    const ok = await långsamtSvar(app).catch(fel => { console.error(app, fel.message); return false })
    console.log(app, 'långsamt svar', ok)
    if (!ok) process.exitCode = 1
  }
  if (!await långsamtSvar('mail', { töm: true })) throw Error('Tömt ämne återkom')
  if (!await långsamtSvar('ark', { extra: true })) throw Error('Tre ändringar i arkets kö')
  if (!await långsamtSvar('presentation', { extra: true })) throw Error('Tre ändringar i samma kö')
  await tvåKalenderutkast()
  for (const sätt of ['ladda om', 'länk', 'stäng']) {
    for (const app of Object.keys(appar)) {
      const ok = await prova(app, sätt).catch(fel => { console.error(app, fel.message); return false })
      console.log(app, sätt, ok)
      if (!ok) process.exitCode = 1
      for (const sida of kontext.pages()) await sida.close()
    }
  }
} finally {
  await chrome.close()
  mellanhand.close()
  server.barn.kill()
  await rm(katalog, { recursive: true, force: true })
}
