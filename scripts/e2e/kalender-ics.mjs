import { readFile } from 'node:fs/promises'

export async function provaKalenderfil(page, bas, kolla) {
  await page.goto(bas + '/kalender?datum=2026-03-29&vy=agenda')
  const titel = 'Vårtid åäö 🦉 ' + Date.now()
  const innehåll = [
    'BEGIN:VCALENDAR', 'VERSION:2.0',
    'BEGIN:VEVENT', 'SUMMARY:' + titel,
    'DTSTART:20260329T003000Z', 'DTEND:20260329T013000Z',
    'END:VEVENT', 'BEGIN:VEVENT', 'SUMMARY:Serie ' + titel,
    'DTSTART:20260315T090000', 'DTEND:20260315T100000',
    'RRULE:FREQ=WEEKLY;UNTIL=20260329T235959', 'EXDATE:20260322T090000',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n')
  const fält = page.locator('#importera-ics-falt')
  const besked = page.locator('#besked')
  const fil = { name: 'vår.ics', mimeType: 'text/calendar', buffer: Buffer.from(innehåll) }
  await page.evaluate(() => {
    const hämta = window.fetch
    window.fetch = (url, val) => {
      if (!String(url).startsWith('/api/kalender/importera')) return hämta(url, val)
      window.fetch = hämta
      return Promise.reject(new TypeError('Nätavbrott'))
    }
  })
  await fält.setInputFiles(fil)
  await besked.filter({ hasText: 'Kontrollera kalendern' }).waitFor({ timeout: 3000 })
  kolla('nätavbrott vid import ger besked och släpper knappen', await page.isEnabled('#importera-ics-knapp'))
  await fält.setInputFiles({ ...fil, buffer: Buffer.alloc(2 * 1024 * 1024 + 1) })
  kolla('för stor kalenderfil stoppas före uppladdning', (await besked.innerText()).includes('2 MiB'))
  const filval = page.waitForEvent('filechooser')
  await page.click('#importera-ics-knapp')
  await (await filval).setFiles(fil)
  // Sedan varv claude-3 visas först vad importen kommer att göra.
  await page.waitForSelector('#import-dialog[open]')
  kolla('förhandsgranskningen listar filens två händelser som nya',
    await page.locator('#import-lista .import-rad[data-lage="ny"] input:checked').count() === 2)
  await page.click('#import-bekrafta')
  const rader = page.locator('.agenda-rad').filter({ hasText: titel })
  await rader.nth(2).waitFor()
  kolla('ICS visar två söndagar och hoppar över den avbokade', await rader.count() === 3)
  const hämtning = page.waitForEvent('download')
  await page.click('#exportera-ics')
  const text = await readFile(await (await hämtning).path(), 'utf8')
  const poster = text.replace(/\r\n /g, '').split('BEGIN:VEVENT').filter(rad => rad.includes(titel))
  kolla('export efter import har svensk tid, serie och undantag',
    poster.length === 2 &&
    poster.some(rad => rad.includes('DTSTART:20260329T013000') && rad.includes('DTEND:20260329T033000')) &&
    poster.some(rad => rad.includes('RRULE:FREQ=WEEKLY;UNTIL=20260329T235959') && rad.includes('EXDATE:20260322T090000')))
  return text
}
