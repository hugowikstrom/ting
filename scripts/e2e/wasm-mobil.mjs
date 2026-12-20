import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

export async function testaAppar(sida, bas) {
  const mobil = sida.viewportSize().width === 390
  const mapp = 'var/design-skarmbilder/wasm'
  async function bild(namn) {
    await sida.screenshot({ path: `${mapp}/${namn}${mobil ? '-mobil' : ''}.png` })
  }

  async function hämta(klicka) {
    const [fil] = await Promise.all([sida.waitForEvent('download'), klicka()])
    return readFile(await fil.path())
  }

  async function exportera(kommando) {
    await sida.click('.meny summary:has-text("Arkiv")')
    return hämta(() => sida.click(`[data-kommando="${kommando}"]`))
  }

  async function öppna(namn) {
    await sida.goto(bas + '/')
    await sida.waitForSelector('#temaknapp')
    await sida.locator('.kontor-lankar').getByRole('link', { name: namn, exact: true }).click()
    await sida.waitForSelector('#temaknapp')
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
  await sida.click(mobil ? '#ny-handelse' : '.dag-cell.idag')
  await sida.fill('#handelse-titel', 'Möte')
  await sida.fill('#handelse-starttid', '10:00')
  await sida.fill('#handelse-sluttid', '11:00')
  await sida.click('#handelse-spara')
  await sida.click('button.agenda-rad:has-text("Möte"), .kalender-chip:has-text("Möte")')
  await sida.fill('#handelse-titel', 'Projektmöte')
  await sida.click('#handelse-spara')
  const möte = sida.locator('button.agenda-rad, .dag-cell.idag .kalender-chip').filter({ hasText: 'Projektmöte' })
  await möte.waitFor()
  await sida.reload()
  await möte.waitFor()
  await bild('kalender')
  console.log('Kalenderhändelsen finns kvar')

  for (const app of ['Presentationer', 'Rita']) {
    await öppna(app)
    await sida.click('#ny-presentation')
    await sida.click('#storlek-form button[value="ok"]')
    await sida.click('#verktygsrad [data-kommando="rektangel"]')
    await sida.waitForSelector('#duk .p-el-form')
    await laddaOmSparadFil()
    await sida.waitForSelector('#duk .p-el-form')
    if (app === 'Rita') {
      const png = await exportera('ladda-ner')
      assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a')
      const innehåll = await sida.evaluate(async bytes => {
        const bild = await createImageBitmap(new Blob([new Uint8Array(bytes)]))
        const ritare = new OffscreenCanvas(100, 100).getContext('2d')
        ritare.drawImage(bild, 0, 0, 100, 100)
        const pixlar = ritare.getImageData(0, 0, 100, 100).data
        return new Uint32Array(pixlar.buffer).some(färg => färg !== 0xffffffff)
      }, [...png])
      assert.ok(innehåll, 'PNG-bilden ska visa rektangeln')
    }
    await bild(app.toLowerCase())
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
  await sida.click('#verktygsrad [data-kommando="ny-uppgift"]')
  await sida.fill('#uppgift-titel', 'Mät köket')
  await sida.selectOption('#uppgift-fas', { label: 'Planering' })
  await sida.click('#uppgift-form button[type="submit"]')
  await sida.waitForSelector('#uppgift-dialog', { state: 'hidden' })
  await laddaOmSparadFil()
  await sida.waitForSelector('.fasrad:has-text("Planering")')
  const csv = await exportera('exportera-csv')
  assert.match(csv.toString(), /Mät köket,Uppgift,Planering,/)
  await bild('projekt')
  console.log('Projektfasen finns kvar')

  await öppna('Kontakter')
  await sida.click('#ny-kontakt')
  await sida.fill('#person-namn', 'Lars')
  await sida.fill('#person-epost', 'lars@example.org')
  await sida.click('#person-spara')
  await sida.click('.detalj-knappar button:has-text("Redigera")')
  await sida.fill('#person-namn', 'Lars Holm')
  await sida.click('#person-spara')
  await sida.waitForSelector('.detalj-namn:has-text("Lars Holm")')
  if (mobil) await sida.click('#mobil-bak')
  await sida.reload()
  await sida.waitForSelector('.katalog-rad:has-text("Lars Holm")')
  await bild('kontakter')
  console.log('Kontakten finns kvar')

  await öppna('Uppgifter')
  await sida.waitForSelector('#listor .nav-val', { state: 'attached' })
  await sida.fill('#ny-uppgift', 'Skicka')
  await sida.press('#ny-uppgift', 'Enter')
  await sida.fill('#uppgift-titel', 'Skicka protokoll')
  await sida.waitForSelector('.uppgift-rad:has-text("Skicka protokoll")', { state: 'attached' })
  if (mobil) await sida.click('#detalj-stang')
  await sida.reload()
  await sida.waitForSelector('.uppgift-rad:has-text("Skicka protokoll")')
  await bild('uppgifter')
  console.log('Uppgiften finns kvar')

  await öppna('Drive')
  await sida.waitForSelector('.objekt-namn:has-text("Mötesanteckningar")')
  await sida.setInputFiles('#filvaljare', {
    name:'ny.txt', mimeType:'text/plain', buffer:Buffer.from('Återläsning'),
  })
  await radmeny(sida, 'ny.txt', 'byt-namn')
  await sida.fill('#textdialog-falt', 'prov.txt')
  await sida.click('#textdialog-form button[value="ok"]')
  await sida.waitForSelector('.objekt-namn:has-text("prov.txt")')
  await sida.reload()
  await sida.waitForSelector('.objekt-namn:has-text("prov.txt")')
  const text = await hämta(() => radmeny(sida, 'prov.txt', 'ladda-ner'))
  assert.equal(text.toString(), 'Återläsning')
  await bild('drive')
  console.log('Drive visar dokument och uppladdning')
}

async function radmeny(sida, namn, åtgärd) {
  const rad = sida.locator('.objekt', { hasText: namn })
  await rad.locator('.radmeny summary').click()
  await rad.locator(`[data-atgard="${åtgärd}"]`).click()
}

export async function testaRadering(sida, bas) {
  async function bekräfta(rad) {
    await sida.click('#bekraftelsedialog button[value="ok"]')
    await sida.waitForSelector(rad, { state: 'detached' })
  }

  await sida.goto(bas + '/drive')
  await radmeny(sida, 'prov.txt', 'ta-bort')
  await bekräfta('.objekt-namn:has-text("prov.txt")')

  await sida.goto(bas + '/uppgifter')
  await sida.click('.uppgift-titel:has-text("Skicka protokoll")')
  await sida.click('#uppgift-ta-bort')
  await bekräfta('.uppgift-rad:has-text("Skicka protokoll")')

  await sida.goto(bas + '/kontakter')
  await sida.click('.katalog-rad:has-text("Lars Holm")')
  await sida.click('.detalj-knappar button:has-text("Redigera")')
  await sida.click('#person-ta-bort')
  await bekräfta('.katalog-rad:has-text("Lars Holm")')

  await sida.goto(bas + '/kalender')
  const möte = 'button.agenda-rad:has-text("Projektmöte"), .kalender-chip:has-text("Projektmöte")'
  await sida.click(möte)
  await sida.click('#handelse-ta-bort')
  await bekräfta(möte)

  for (const app of ['dokument', 'ark', 'presentation', 'rita', 'projekt']) {
    await sida.goto(bas + '/' + app)
    const bort = '#startvy button:has-text("Ta bort")'
    await sida.click(bort)
    await bekräfta(bort)
  }
  await sida.goto(bas + '/drive')
  await sida.waitForSelector('#tomt:not([hidden])')
  assert.equal(await sida.locator('.objekt-namn').count(), 0)
  console.log('Borttagning i alla nio appar', sida.viewportSize().width, 'px')
}
