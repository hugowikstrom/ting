import { readFile } from 'node:fs/promises'

export async function provaInbjudan(page, bas, kolla) {
  const titel = 'Årets möte 🦉 ' + Date.now()
  await page.goto(bas + '/kalender?datum=2028-05-04&vy=agenda')
  const fil = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'METHOD:REQUEST', 'BEGIN:VEVENT',
    'UID:' + Date.now() + '@example.org', 'SEQUENCE:2', 'SUMMARY:' + titel,
    'DTSTART:20280504T090000', 'DTEND:20280504T100000',
    'ORGANIZER:mailto:ordforande@example.org', 'ATTENDEE:mailto:annan@example.org',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n')
  await page.setInputFiles('#importera-ics-falt', { name: 'möte.ics', mimeType: 'text/calendar', buffer: Buffer.from(fil) })
  await page.click('#import-bekrafta')
  const möte = page.locator('.agenda-rad').filter({ hasText: titel })
  await möte.click()
  kolla('vidarebefordrad inbjudan visar arrangören', (await page.innerText('#motesstatus')).includes('vidarebefordrad från ordforande@example.org'))
  await page.click('[data-svar="ja"]')
  const hämtning = page.waitForEvent('download')
  await page.click('#motesfil')
  const svar = await readFile(await (await hämtning).path(), 'utf8')
  kolla('svarsfilen behåller mötets identitet och version', svar.includes('METHOD:REPLY') &&
    svar.includes('PARTSTAT=ACCEPTED') && svar.includes('SEQUENCE:2') && svar.includes(fil.match(/UID:.+/)[0]))
  await page.keyboard.press('Escape')
  await page.click('#ny-handelse')
  for (const namn of ['anna', 'hugo']) {
    await page.fill('#handelse-deltagare input', namn)
    await page.locator('.personvaljare-rad').first().click()
  }
  await page.fill('#handelse-startdatum', '2028-05-04')
  await page.fill('#handelse-slutdatum', '2028-05-04')
  await page.click('#hitta-tid summary')
  await page.click('#sok-tid')
  await page.waitForSelector('#upptagna-tider div')
  kolla('fri/upptagen visar två personer och den importerade bokningen',
    await page.locator('#upptagna-tider div').count() === 2 &&
    (await page.innerText('#upptagna-tider')).includes('09:00–10:00'))
  await page.keyboard.press('Escape')
  await möte.click()
  await page.click('#handelse-ta-bort')
  await page.click('#bekraftelsedialog button[value="ok"]')
  await möte.waitFor({ state: 'detached' })
}
