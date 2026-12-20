// Skrivaren i wasm-varianten, varv claude-2: nya funktioner och rättningar
// ska fungera när servern körs i tjänstearbetaren under /lokalt/.
//
// Anropas från scripts/e2e-wasm.mjs på samma sätt som testaOffice:
//   import { testaDokumentClaude2 } from './e2e/wasm-dokument-claude2.mjs'
//   await testaDokumentClaude2(office, bas)

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

export async function testaDokumentClaude2(sida, bas) {
  const sparat = () => sida.locator('#sparat').filter({ hasText: /Sparat/ }).waitFor({ state: 'attached' })
  const meny = async (namn, kommando) => {
    await sida.click(`.meny summary:has-text("${namn}")`)
    await sida.click(`.meny[open] [data-kommando="${kommando}"]`)
  }
  // Tjänstearbetaren svarar på API-anrop under variantens egen sökväg.
  const rot = new URL(bas).pathname.replace(/\/$/, '')
  const api = (stig) => sida.evaluate(async (adress) => (await fetch(adress)).json(), `${rot}/${stig}`)

  // Import från LibreOffice: titel utan ändelse, rätt rubriknivåer, sidnummer.
  await sida.goto(`${bas}/dokument`, { waitUntil: 'networkidle' })
  await sida.setInputFiles('#filvaljare', {
    name: 'Årsmöte Östersund.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: await readFile('tests/fixtures/docx/libreoffice.docx'),
  })
  await sida.waitForURL((url) => url.searchParams.has('id'))
  await sida.waitForSelector('.dok-rubrik-1')
  assert.equal(await sida.inputValue('#titel'), 'Årsmöte Östersund')
  assert.equal(await sida.locator('.dok-rubrik-1').count(), 1)
  assert.ok(await sida.locator('.dok-rubrik-2').count() >= 2)
  assert.equal(await sida.locator('.dok-rubrik-nummer').count(), 0)
  const importId = new URL(sida.url()).searchParams.get('id')
  assert.equal((await api(`api/dokument/${importId}`)).sida.visaSidnummer, true)

  // Innehållsförteckning som följer rubriken och överlever export och import.
  await sida.click('.dok-rubrik-1')
  await sida.keyboard.press('Home')
  await meny('Infoga', 'innehallsforteckning')
  await sida.waitForSelector('.dok-toc-rad')
  await sida.click('.dok-rubrik-1')
  // Ctrl+End: på en smal skärm radbryts rubriken, och End stannar vid radens slut.
  await sida.keyboard.press('Control+End')
  await sida.keyboard.type(' 2026')
  await sida.waitForFunction(() => document.querySelector('.dok-toc-text')?.textContent.endsWith(' 2026'))
  await sparat()
  const [fil] = await Promise.all([sida.waitForEvent('download'), meny('Arkiv', 'ladda-ner')])
  assert.equal(fil.suggestedFilename(), 'Årsmöte Östersund.docx')
  const exporterad = await readFile(await fil.path())
  await sida.goto(`${bas}/dokument`, { waitUntil: 'networkidle' })
  await sida.setInputFiles('#filvaljare', { name: 'Retur.docx', mimeType: 'application/octet-stream', buffer: exporterad })
  await sida.waitForURL((url) => url.searchParams.has('id') && url.searchParams.get('id') !== importId)
  await sida.waitForSelector('.dok-toc-rad')
  assert.match(await sida.textContent('.dok-toc-text'), / 2026$/)
  console.log('Skrivaren: LibreOffice-import, levande innehållsförteckning och docx tur och retur')

  // Nytt dokument: ordräkning, ersätt en träff, versionshistorik.
  await sida.goto(`${bas}/dokument`, { waitUntil: 'networkidle' })
  await sida.click('#nytt-dokument')
  await sida.waitForSelector('.dok-stycke')
  await sida.keyboard.type('katt och katt')
  assert.equal(await sida.textContent('#ord'), '3 ord')
  await sida.click('#ord')
  await sida.waitForSelector('#ordrakningdialog[open]')
  assert.equal(await sida.textContent('#ordrakning-rader tr[data-falt="tecken"] td'), '13')
  await sida.keyboard.press('Escape')
  await sparat()
  const id = new URL(sida.url()).searchParams.get('id')

  await sida.click('.dok-stycke')
  await sida.keyboard.press('Control+h')
  await sida.fill('#ersatt-sok', 'katt')
  await sida.fill('#ersatt-med', 'hund')
  await sida.click('#ersatt-en')
  assert.match(await sida.textContent('#ersatt-resultat'), /^Träff 1 av 2/)
  await sida.click('#ersatt-en')
  assert.equal(await sida.textContent('.dok-stycke'), 'hund och katt')
  await sida.click('#ersattdialog button[value="stang"]')
  await sparat()
  await sida.waitForFunction(async (adress) =>
    (await (await fetch(adress)).json()).block[0].runs[0].text === 'hund och katt', `${rot}/api/dokument/${id}`)

  await meny('Arkiv', 'versioner')
  await sida.waitForSelector('.versioner-rad')
  await sida.click('.versioner-rad >> nth=-1')
  await sida.waitForFunction(() => !document.querySelector('#versioner-aterstall').disabled)
  const äldre = await sida.textContent('#versioner-visning')
  assert.ok(!äldre.includes('hund'), äldre)
  await sida.click('#versioner-aterstall')
  await Promise.all([sida.waitForEvent('load'), sida.click('dialog[open] button[value="ok"]')])
  await sida.waitForSelector('.dok-stycke')
  assert.ok(!(await sida.textContent('.dok-stycke')).includes('hund'))
  const versioner = (await api(`api/dokument/${id}/versioner`)).versioner
  assert.equal(versioner[0].namn, 'Före återställning')
  console.log('Skrivaren: ordräkning, ersätt en träff och versionshistorik med återställning')

  // Texten ska finnas kvar när sidan lämnas strax efter en ändring.
  await sida.click('.dok-stycke')
  await sida.keyboard.press('Control+End')
  await sida.keyboard.type(' sist')
  sida.once('dialog', (dialog) => dialog.accept())
  await sida.goto(`${bas}/drive`)
  await sida.waitForFunction(async (adress) =>
    (await (await fetch(adress)).json()).block[0].runs[0].text.endsWith(' sist'), `${rot}/api/dokument/${id}`, { timeout: 5000 })
  console.log('Skrivaren: ändring strax före sidbyte sparas')
}
