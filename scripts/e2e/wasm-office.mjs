import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

export async function testaOffice(sida, bas) {
  await sida.goto(bas + '/drive', { waitUntil: 'networkidle' })
  // Nätet kan vara tyst innan den lokala workern hunnit starta appen.
  await sida.waitForSelector('#tomt:not([hidden])')
  await sida.setInputFiles('#filvaljare', 'tests/fixtures/bild.png')
  await sida.waitForSelector('.objekt-namn:has-text("bild.png")')
  await sida.goto(bas + '/dokument')
  await sida.click('#nytt-dokument')
  await sida.waitForSelector('.dok-stycke')
  await sida.click('.meny summary:has-text("Infoga")')
  await sida.click('[data-kommando="bild"]')
  await sida.click('#bildlista button')
  await sida.locator('.dok-bild img').evaluate(bild => bild.decode())
  await sida.locator('#sparat').filter({ hasText: /Sparat/ }).waitFor({ state: 'attached' })
  await sida.reload()
  await sida.locator('.dok-bild img').evaluate(bild => bild.decode())
  console.log('Bild från Drive finns kvar i dokumentet')

  async function kontrollera(app) {
    if (app === 'dokument') {
      await sida.waitForSelector('.dok-tabell')
      assert.equal(await sida.locator('.dok-tabell td').count(), 6)
      await sida.locator('.dok-bild img').evaluate(bild => bild.decode())
    } else if (app === 'ark') {
      await sida.waitForSelector('.cell')
      const cell = kol => sida.locator(`.cell[data-rad="1"][data-kol="${kol}"]`).innerText()
      assert.equal(await cell(1), 'Hej')
      assert.equal(await cell(2), '43')
    } else {
      await sida.waitForSelector('#duk .p-el-form')
      assert.equal(await sida.locator('#duk .p-element').count(), 4)
    }
  }

  for (const [app, typ, namn] of [
    ['dokument', 'docx', 'lista_tabell_bild'],
    ['ark', 'xlsx', 'grund'],
    ['presentation', 'pptx', 'former'],
  ]) {
    async function importera(fil) {
      await sida.goto(`${bas}/${app}`, { waitUntil: 'networkidle' })
      await sida.setInputFiles('#filvaljare', fil)
      await sida.waitForURL(url => url.searchParams.has('id'))
      await kontrollera(app)
    }
    await importera(`tests/fixtures/${typ}/${namn}.${typ}`)
    await sida.reload()
    await kontrollera(app)
    await sida.click('.meny:has([data-kommando="ladda-ner"]) summary')
    const buffer = await exportera('[data-kommando="ladda-ner"]')
    assert.equal(buffer.subarray(0, 2).toString(), 'PK')
    await importera({ name: `Rundtur.${typ}`, mimeType: 'application/octet-stream', buffer })
    console.log(typ, 'import, omladdning, export och återimport')
  }

  async function exportera(knapp) {
    const [fil] = await Promise.all([sida.waitForEvent('download'), sida.click(knapp)])
    return readFile(await fil.path())
  }

  await sida.goto(bas + '/kontakter', { waitUntil: 'networkidle' })
  await sida.click('#ny-kontakt')
  await sida.fill('#person-namn', 'Vera Vik')
  await sida.fill('#person-epost', 'vera@example.org')
  await sida.click('#person-spara')
  await sida.waitForSelector('.detalj-namn:has-text("Vera Vik")')
  if (await sida.isVisible('#mobil-bak')) await sida.click('#mobil-bak')
  const kontakter = (await exportera('#exportera-alla')).toString()
  assert.match(kontakter, /Vera Vik/)
  await sida.setInputFiles('#importfil', {
    name: 'kontakter.vcf', mimeType: 'text/vcard',
    buffer: Buffer.from(kontakter.replaceAll('Vera', 'Vera2').replaceAll('vera@', 'vera2@')),
  })
  await sida.waitForSelector('#import-dialog[open] #import-lista:has-text("Vera2 Vik")')
  await sida.click('#import-bekrafta')
  await sida.waitForSelector('.katalog-rad:has-text("Vera2 Vik")')

  // Ett urval av kontakter exporteras med samma namn flera gånger i
  // frågesträngen (?id=a&id=b). Den lokala servern måste läsa alla, inte
  // bara den första.
  const urval = await sida.evaluate(async () => {
    const katalog = await (await fetch('api/personer?typ=kontakt')).json()
    const två = katalog.personer.slice(0, 2)
    const fråga = två.map((person) => `id=${encodeURIComponent(person.id)}`).join('&')
    const text = await (await fetch(`api/personer/vcard?${fråga}`)).text()
    return { namn: två.map((person) => person.namn), antal: (text.match(/BEGIN:VCARD/g) ?? []).length, text }
  })
  assert.equal(urval.antal, 2)
  for (const namn of urval.namn) assert.ok(urval.text.includes(namn), namn)
  console.log('vCard export och import, även av ett urval')

  await sida.goto(bas + '/kalender', { waitUntil: 'networkidle' })
  await sida.click('#ny-handelse')
  await sida.fill('#handelse-titel', 'Årsmöte')
  await sida.fill('#handelse-starttid', '10:00')
  await sida.fill('#handelse-sluttid', '11:00')
  await sida.click('#handelse-spara')
  await sida.waitForSelector(':is(button.agenda-rad, .kalender-chip):has-text("Årsmöte")')
  const kalender = (await exportera('#exportera-ics')).toString()
  assert.match(kalender, /Årsmöte/)
  await sida.setInputFiles('#importera-ics-falt', {
    name: 'kalender.ics', mimeType: 'text/calendar',
    buffer: Buffer.from(kalender.replace('Årsmöte', 'Julfest').replace('UID:', 'UID:nytt-')),
  })
  // Importen förhandsgranskas innan något sparas (varv claude-3).
  await sida.click('#import-dialog[open] #import-bekrafta')
  await sida.waitForSelector(':is(button.agenda-rad, .kalender-chip):has-text("Julfest")')
  console.log('iCalendar export och import')
}
