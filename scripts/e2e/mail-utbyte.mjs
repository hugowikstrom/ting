import { readFile } from 'node:fs/promises'
import { tolkaBrev } from '../../server/import-brev.mjs'

export async function provaMailutbyte(page, bas, kolla) {
  await page.goto(bas + '/mail', { waitUntil: 'networkidle' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.click('#filterregler-knapp')
  await page.fill('#filterregel-amne', 'Räksmörgås')
  await page.fill('#filterregel-etikett', 'Lunchtid')
  await page.check('#filterregel-stjarna')
  await page.click('#filterregel-lagg-till')
  await page.waitForSelector('#filterregel-lista li:has-text("Lunchtid")')
  const fel = []
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    for (const tema of await page.evaluate(() => Object.keys(window.tingTeman))) {
      const ryms = await page.evaluate(id => {
        window.valjTema(id)
        const ruta = document.querySelector('#filterreglerdialog')
        return ruta.scrollWidth <= ruta.clientWidth + 1 && ruta.getBoundingClientRect().right <= innerWidth
      }, tema)
      if (!ryms) fel.push(tema + ' ' + colorScheme)
    }
  }
  kolla('kombinerade regler ryms på mobil i alla teman', !fel.length, fel.join(', '))
  await page.keyboard.press('Escape')
  await page.click('a[href="/flytta#valj"]')
  await page.waitForLoadState('networkidle')
  const rå = [
    'From: Bo <bo@example.org>', 'To: Lo <lo@example.org>', 'Cc: Kim <kim@example.org>',
    'Subject: Räksmörgås 🦐', 'Message-ID: <mat@example.org>',
    'Content-Type: multipart/mixed; boundary="del"', '',
    '--del', 'Content-Type: text/plain', '', 'Hej från ön',
    '--del', 'Content-Disposition: attachment; filename="mat.txt"', '', 'Bröd', '--del--',
  ].join('\r\n')
  const många = rå.replace('--del--',
    '--del\r\nContent-Disposition: attachment; filename="stor.txt"\r\n\r\n' +
    'x'.repeat(5 * 1024 * 1024) + '\r\n' +
    '--del\r\nContent-Disposition: attachment; filename="extra.txt"\r\n\r\ny\r\n'.repeat(9) + '--del--')
  await page.setInputFiles('#filer', [{ name: 'stor.eml', mimeType: 'message/rfc822', buffer: Buffer.from(många) }])
  await page.waitForSelector('#poster strong')
  kolla('granskning av stort brev varnar före import av elva bilagor',
    (await page.textContent('#poster strong')).includes('10 bilagorna'))
  await page.click('#rensa')
  await page.setInputFiles('#filer', [{ name: 'meny.eml', mimeType: 'message/rfc822', buffer: Buffer.from(rå) }])
  await page.click('#spara')
  await page.waitForSelector('#poster li:has-text("Importerad")')
  await page.goto(bas + '/mail', { waitUntil: 'networkidle' })
  const rad = page.locator('.mail-rad:has-text("Räksmörgås")')
  kolla('ämnesregel stjärnmärker importerad EML', await rad.locator('.mail-stjarna.aktiv').isVisible())
  await rad.locator('.mail-rad-knapp').click()
  const [hämtat] = await Promise.all([page.waitForEvent('download'), page.click('.meddelande .mail-utbyte')])
  const [brev] = tolkaBrev(await readFile(await hämtat.path()), false)
  kolla('EML från läsaren innehåller ämne, kopia och bilaga',
    brev.amne === 'Räksmörgås 🦐' && brev.kopia[0]?.epost === 'kim@example.org' && brev.bilagefiler[0]?.data.toString() === 'Bröd')
  await page.click('.lasare-atgarder button:has-text("Vidarebefordra")')
  await page.waitForSelector('#skriv-bilagor .bilaga-namn')
  kolla('vidarebefordran tar med importerad bilaga', await page.textContent('#skriv-bilagor .bilaga-namn') === 'mat.txt')
  await page.click('#skriv-släng')
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.click('#filterregler-knapp')
  await page.click('#filterregel-lista li:has-text("Lunchtid") button')
  await page.waitForSelector('#filterregel-lista li:has-text("Lunchtid")', { state: 'detached' })
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.valjTema('ting'))
}
