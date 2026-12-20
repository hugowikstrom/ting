import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'

export async function testaStorFil(sida, bas) {
  await sida.goto(bas + '/drive', { waitUntil: 'networkidle' })
  // Nätet kan vara tyst innan den lokala workern hunnit starta appen.
  await sida.waitForSelector('#tomt:not([hidden])')
  const buffer = randomBytes(20 * 1024 * 1024)
  const uppladdning = sida.waitForResponse(s => s.url().startsWith(bas + '/api/drive/filer?'), { timeout: 60000 })
  await sida.setInputFiles('#filvaljare', { name: 'stor.bin', mimeType: 'application/octet-stream', buffer })
  const svar = await uppladdning
  assert.equal(svar.status(), 201)
  await sida.waitForSelector('.objekt-namn:has-text("stor.bin")')

  // Tvinga fram en läsning från IndexedDB, även för själva filinnehållet.
  const cdp = await sida.context().newCDPSession(sida)
  await cdp.send('ServiceWorker.enable')
  await cdp.send('ServiceWorker.stopAllWorkers')
  await sida.reload()
  await sida.waitForSelector('.objekt-namn:has-text("stor.bin")')
  const { id, storlek } = await sida.evaluate(async url => {
    const { objekt } = await (await fetch(url)).json()
    return objekt.find(post => post.namn === 'stor.bin')
  }, bas + '/api/drive')
  assert.equal(storlek, buffer.length)
  const summa = await sida.evaluate(async url => {
    const svar = await fetch(url)
    if (!svar.ok) throw Error('Filhämtningen misslyckades')
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await svar.arrayBuffer())))
  }, bas + '/api/drive/objekt/' + id + '/innehall')
  assert.deepEqual(summa, [...createHash('sha256').update(buffer).digest()])
  console.log('Drive läste tillbaka 20 MiB med rätt kontrollsumma efter omstart')
}
