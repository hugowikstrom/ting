// Drives funktioner från varv claude-2 i den lokala utgåvan: adresser och
// historik, bläddring i förhandsvisningen, versioner, zip av mapp med
// ting-dokument och flytt av flera. Allt ska gå genom den lokala workern
// och finnas kvar när den startas om.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { lasZip } from '../../server/ooxml/zip.mjs'

export async function testaDriveClaude2(sida, bas) {
  const api = (stig, val) => sida.evaluate(async ([adress, inställning]) => {
    const svar = await fetch(adress, inställning)
    return { status: svar.status, data: await svar.json().catch(() => null) }
  }, [bas + stig, val ?? {}])
  const json = data => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })
  const radmeny = async (namn, åtgärd) => {
    const rad = sida.locator('.objekt', { hasText: namn })
    await rad.locator('.radmeny summary').click()
    await rad.locator(`[data-atgard="${åtgärd}"]`).click()
  }

  await sida.goto(bas + '/drive', { waitUntil: 'networkidle' })
  // Nätet kan vara tyst innan den lokala workern hunnit starta appen.
  await sida.waitForSelector('#tomt:not([hidden])')
  await sida.waitForSelector('#katalog', { state: 'attached' })
  const mapp = (await api('/api/drive/mappar', json({ namn: 'Lokal mapp' }))).data
  const under = (await api('/api/drive/mappar', json({ namn: 'Lokal undermapp', foralder: mapp.id }))).data
  await api('/api/drive/skapa', json({ typ: 'dokument', titel: 'Lokalt dokument', foralder: mapp.id }))

  // Adresser och historik under den lokala roten.
  await sida.goto(`${bas}/drive?mapp=${mapp.id}`)
  await sida.waitForSelector('#lage:has-text("Lokal mapp")')
  await sida.setInputFiles('#filvaljare', [
    { name: 'ett.txt', mimeType: 'text/plain', buffer: Buffer.from('första') },
    { name: 'tva.txt', mimeType: 'text/plain', buffer: Buffer.from('andra') },
  ])
  await sida.waitForFunction(() => document.querySelectorAll('.objekt').length === 4)
  await sida.selectOption('#sortering', 'namn')
  await sida.click('.objekt-namn:has-text("Lokal undermapp")')
  await sida.waitForSelector('#lage:has-text("Lokal undermapp")')
  assert.equal(new URL(sida.url()).pathname, new URL(bas).pathname + '/drive')
  assert.equal(new URL(sida.url()).searchParams.get('mapp'), under.id)
  await sida.goBack()
  await sida.waitForSelector('#lage:has-text("Lokal mapp")')
  await sida.goForward()
  await sida.waitForSelector('#lage:has-text("Lokal undermapp")')
  await sida.reload()
  await sida.waitForSelector('#lage:has-text("Lokal undermapp")')
  await sida.goBack()
  await sida.waitForSelector('.objekt-namn:has-text("ett.txt")')
  await sida.fill('#sok', 'tva')
  await sida.waitForSelector('#lage:has-text("Sökresultat")')
  assert.equal(new URL(sida.url()).searchParams.get('q'), 'tva')
  await sida.goBack()
  await sida.waitForSelector('#lage:has-text("Lokal mapp")')
  console.log('Bakåt, framåt och omladdning följer mappar och sökning lokalt')

  // Bläddra i förhandsvisningen.
  await sida.locator('.objekt', { hasText: 'ett.txt' }).focus()
  await sida.keyboard.press(' ')
  await sida.waitForSelector('#forhandsvisning[open] .forhands-text:has-text("första")')
  assert.equal(await sida.textContent('#forhands-plats'), '1 av 3')
  await sida.click('#forhands-nasta')
  await sida.waitForFunction(() => document.querySelector('#forhands-titel').textContent === 'Lokalt dokument')
  await sida.keyboard.press('ArrowRight')
  await sida.waitForSelector('.forhands-text:has-text("andra")')
  await sida.keyboard.press('Escape')

  // Versioner: ny, återställ, hämta äldre. Ska överleva att workern startas om.
  await radmeny('ett.txt', 'versioner')
  await sida.waitForSelector('#versionsdialog[open]')
  await sida.setInputFiles('#versionsfil', { name: 'nytt.txt', mimeType: 'text/plain', buffer: Buffer.from('första, omarbetad') })
  await sida.waitForSelector('.version-rad[data-version="2"]')
  const hämtning = sida.waitForEvent('download')
  await sida.click('[aria-label="Ladda ner version 1"]')
  const gammal = await hämtning
  assert.equal(gammal.suggestedFilename(), 'ett (version 1).txt')
  assert.equal(await readFile(await gammal.path(), 'utf8'), 'första')
  await sida.keyboard.press('Escape')
  const cdp = await sida.context().newCDPSession(sida)
  await cdp.send('ServiceWorker.enable')
  await cdp.send('ServiceWorker.stopAllWorkers')
  await sida.reload()
  await sida.waitForSelector('.objekt-namn:has-text("ett.txt")')
  await sida.selectOption('#sortering', 'namn')
  await radmeny('ett.txt', 'versioner')
  await sida.waitForSelector('.version-rad[data-version="2"]')
  assert.deepEqual(await sida.locator('.version-rubrik').allTextContents(), ['Version 2 · aktuell', 'Version 1'])
  await sida.click('[aria-label="Återställ version 1"]')
  await sida.waitForSelector('.version-rad[data-version="3"]')
  await sida.keyboard.press('Escape')
  await sida.click('.objekt-namn:has-text("ett.txt")')
  await sida.waitForSelector('.forhands-text')
  assert.equal(await sida.textContent('.forhands-text'), 'första')
  await sida.keyboard.press('Escape')
  console.log('Versioner sparas, överlever omstart och går att återställa lokalt')

  // Zip av mappen med undermapp och ting-dokument.
  await sida.click('#brot .brot-knapp:has-text("Drive")')
  await sida.waitForSelector('.objekt-namn:has-text("Lokal mapp")')
  const zip = sida.waitForEvent('download')
  await radmeny('Lokal mapp', 'zip')
  const arkiv = await zip
  assert.equal(arkiv.suggestedFilename(), 'Lokal mapp.zip')
  const filer = lasZip(await readFile(await arkiv.path()))
  assert.deepEqual([...filer.keys()].sort(), [
    'Lokal mapp/Lokalt dokument.docx', 'Lokal mapp/ett.txt', 'Lokal mapp/tva.txt',
  ])
  assert.equal(Buffer.from(filer.get('Lokal mapp/ett.txt')).toString(), 'första')
  assert.equal(Buffer.from(filer.get('Lokal mapp/Lokalt dokument.docx')).subarray(0, 2).toString(), 'PK')

  // Flytta flera markerade.
  await sida.click('.objekt-namn:has-text("Lokal mapp")')
  await sida.waitForSelector('.objekt-namn:has-text("tva.txt")')
  await sida.locator('.objekt', { hasText: 'ett.txt' }).locator('.objekt-val').check()
  await sida.locator('.objekt', { hasText: 'tva.txt' }).locator('.objekt-val').check()
  await sida.click('#bulk-flytta')
  await sida.selectOption('#flytta-mal', under.id)
  await sida.click('#flytta-form button[value="ok"]')
  await sida.waitForSelector('#besked:has-text("2 objekt flyttades")')
  await sida.click('.objekt-namn:has-text("Lokal undermapp")')
  await sida.waitForFunction(() => document.querySelectorAll('.objekt').length === 2)

  // En kastad mapp tar sitt innehåll med sig ur sökningen.
  await sida.goBack()
  await sida.waitForSelector('.objekt-namn:has-text("Lokal undermapp")')
  await radmeny('Lokal undermapp', 'ta-bort')
  await sida.click('#bekraftelsedialog button[value="ok"]')
  await sida.waitForSelector('.objekt-namn:has-text("Lokal undermapp")', { state: 'detached' })
  assert.deepEqual((await api('/api/drive/sok?q=tva')).data.objekt, [])
  console.log('Zip av mapp, flytt av flera och papperskorgens räckvidd fungerar lokalt')
}
