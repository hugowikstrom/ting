// Kalkylarkets nyheter från varv claude-2 i den lokala varianten (/lokalt/):
// inklistring av formaterade belopp, nya kalkylfunktioner, ta bort
// dubbletter, sammanställning, sök i alla blad, färgskala som sparas och
// .xlsx tur och retur med villkor och listor. Samma mönster som
// wasm-office.mjs: anropas med en sida och variantens basadress.
//
//   import { testaArkClaude2 } from './e2e/wasm-ark-claude2.mjs'
//   await testaArkClaude2(sida, bas)

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

export async function testaArkClaude2(sida, bas) {
  const cell = (rad, kol) => sida.locator(`.cell[data-rad="${rad}"][data-kol="${kol}"]`)
  const text = async (rad, kol) => (await cell(rad, kol).innerText()).replace(/\s/g, ' ')
  const meny = async (kommando) => {
    // Menyn är hopfälld på smala skärmar; kommandot är detsamma.
    await sida.evaluate((k) => document.querySelector(`.meny [data-kommando="${k}"]`).click(), kommando)
  }
  const flik = (namn) => sida.locator('.flik').filter({ hasText: new RegExp(`^${namn}$`) }).click()
  const sparat = () => sida.locator('#sparat').filter({ hasText: /^Sparat/ }).waitFor({ state: 'attached' })

  await sida.goto(`${bas}/ark`, { waitUntil: 'networkidle' })
  await sida.click('#startvy [data-kommando="nytt-ark"]')
  await sida.waitForURL((url) => url.searchParams.has('id'))
  await sida.waitForSelector('.cell')
  const id = new URL(sida.url()).searchParams.get('id')

  await cell(1, 1).click()
  await sida.evaluate((tsv) => {
    const dt = new DataTransfer()
    dt.setData('text/plain', tsv)
    const handelse = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(handelse, 'clipboardData', { value: dt })
    document.querySelector('#rutnat').dispatchEvent(handelse)
  }, [
    'Region\tSäljare\tBelopp',
    'Norr\tÅsa\t1\u00a0234,50 kr',
    'Syd\tÖrjan\t250,00 kr',
    'norr\tÅsa\t65,50 kr',
    'Syd\tÖrjan\t250,00 kr',
  ].join('\r\n'))
  assert.equal(await text(2, 3), '1 234,50 kr')

  await cell(7, 3).click()
  await sida.keyboard.type('=SUBTOTAL(9,C2:C5)')
  await sida.keyboard.press('Enter')
  await cell(8, 3).click()
  await sida.keyboard.type('=DATEDIF(DATE(2020,1,15),DATE(2026,12,20),"Y")')
  await sida.keyboard.press('Enter')
  assert.equal(await text(7, 3), '1800')
  assert.equal(await text(8, 3), '6')
  console.log('Inklistrade belopp är tal, SUBTOTAL och DATEDIF räknar')

  await cell(1, 1).click()
  await meny('ta-bort-dubbletter')
  await sida.waitForSelector('#dubblettdialog[open]')
  assert.match(await sida.innerText('#dubblett-omrade'), /A1:C5/)
  await sida.click('#dubblett-ta-bort')
  await sida.locator('#besked', { hasText: 'Tog bort 1 dubblett' }).waitFor()
  assert.equal(await text(5, 1), '')
  assert.equal(await text(7, 3), '1550')
  console.log('Ta bort dubbletter')

  await cell(1, 1).click()
  await meny('sammanstall')
  await sida.waitForSelector('#sammanstalldialog[open]')
  await sida.click('#sammanstall-skapa')
  await sida.waitForSelector('.flik.aktiv:has-text("Sammanställning")')
  assert.equal(await text(1, 2), 'Summa av Belopp')
  assert.equal(await text(2, 1), 'Norr')
  assert.equal(await text(2, 2), '1 300,00 kr')
  assert.equal(await text(4, 2), '1 550,00 kr')
  console.log('Sammanställning på eget blad')

  await flik('Blad1')
  await sida.keyboard.press('Control+f')
  await sida.fill('#soktext', 'Totalt')
  await sida.check('#sok-alla-blad')
  await sida.click('#sok-nasta')
  await sida.locator('#sokresultat', { hasText: 'Träff i Sammanställning, A4' }).waitFor()
  await sida.click('#sokdialog [value="stang"]')
  console.log('Sök i alla blad')

  await flik('Blad1')
  await cell(2, 3).click()
  await sida.keyboard.down('Shift')
  await cell(4, 3).click()
  await sida.keyboard.up('Shift')
  await meny('villkor')
  await sida.selectOption('#villkortyp', 'fargskala')
  await sida.click('#villkor-oppna')
  await cell(2, 1).click()
  await meny('datavalidering')
  await sida.fill('#valideringvarden', 'Norr\nSyd\nÖst')
  await sida.click('#validering-anvand')
  const farg = () => cell(2, 3).evaluate((e) => getComputedStyle(e).backgroundColor)
  const fore = await farg()
  assert.notEqual(fore, 'rgba(0, 0, 0, 0)')
  // Vänta tills just den här ändringen är sparad, inte en tidigare.
  await sida.waitForFunction(async (url) => {
    const bok = await (await fetch(url)).json()
    return Boolean(bok.blad[0].celler.A2?.validering)
  }, `${bas}/api/ark/${id}`)
  await sparat()

  // Läs tillbaka från den lokala lagringen: stoppa arbetaren och ladda om.
  const cdp = await sida.context().newCDPSession(sida)
  await cdp.send('ServiceWorker.enable')
  await cdp.send('ServiceWorker.stopAllWorkers')
  await sida.reload()
  await sida.waitForSelector('.cell')
  await sida.waitForSelector('.flik:has-text("Sammanställning")')
  assert.equal(await farg(), fore)
  console.log('Färgskalan finns kvar efter omstart av den lokala arbetaren')

  // .xlsx ut och in igen: villkor, lista, formler och format följer med.
  await sida.click('.meny:has([data-kommando="ladda-ner"]) summary')
  const [fil] = await Promise.all([sida.waitForEvent('download'), sida.click('[data-kommando="ladda-ner"]')])
  const buffer = await readFile(await fil.path())
  assert.equal(buffer.subarray(0, 2).toString(), 'PK')
  await sida.goto(`${bas}/ark`, { waitUntil: 'networkidle' })
  await sida.setInputFiles('#filvaljare', { name: 'Retur.xlsx', mimeType: 'application/octet-stream', buffer })
  await sida.waitForURL((url) => url.searchParams.has('id') && url.searchParams.get('id') !== id)
  await sida.waitForSelector('.cell')
  const nyttId = new URL(sida.url()).searchParams.get('id')
  const bok = await sida.evaluate((url) => fetch(url).then((s) => s.json()), `${bas}/api/ark/${nyttId}`)
  const blad1 = bok.blad.find((b) => b.namn === 'Blad1')
  const sammanstallning = bok.blad.find((b) => b.namn === 'Sammanställning')
  assert.ok(blad1.villkor.some((v) => v.typ === 'fargskala' && v.omrade === 'C2:C4'), JSON.stringify(blad1.villkor))
  assert.deepEqual(blad1.celler.A2.validering, { typ: 'lista', varden: ['Norr', 'Syd', 'Öst'] })
  assert.equal(blad1.celler.C2.v, 1234.5)
  assert.equal(bok.format[blad1.celler.C2.stil].nummerformat, '#,##0.00 kr')
  assert.match(sammanstallning.celler.B2.f, /^=SUMIFS\(/)
  await flik('Sammanställning')
  assert.equal(await text(2, 2), '1 300,00 kr')
  console.log('xlsx tur och retur med färgskala, lista, formler och format')
}
