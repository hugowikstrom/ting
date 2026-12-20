// node scripts/prestanda-listor.mjs [antal omgångar]
// Isolerad testserver. Samma listor i varje omgång, ny Chrome-kontext per vy.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { ROT, skapaWebbläsare, startaServer } from './e2e/hjalp.mjs'
import { skapaDrive } from '../server/drive.mjs'
import { skapaHändelse } from '../server/kalender.mjs'
import { taEmotMeddelande } from '../server/mail.mjs'
import { skapaKontakt } from '../server/personer.mjs'
import { skapaLista, skapaUppgift } from '../server/uppgifter.mjs'

// Utgå från ett sparat objekt per app, så att förberedelsen inte behöver
// läsa hela kontaktkatalogen och inkorgen för varje ny rad.
async function fyll(dataDir) {
  async function kopiera(mapp, antal, första, ändring) {
    const mall = JSON.parse(await readFile(join(dataDir, mapp, första.id + '.json'), 'utf8'))
    for (let i = 1; i < antal; i++) {
      const id = randomUUID()
      const post = { ...mall, id, ...await ändring(i, id) }
      await writeFile(join(dataDir, mapp, id + '.json'), JSON.stringify(post, null, 2))
    }
  }

  const drive = skapaDrive({ dataDir })
  const mapp = await drive.skapaMapp({ namn: 'Mätning' })
  const fil = await drive.laddaUpp({ foralder: mapp.id, namn: 'Rapport.txt', data: 'Årsrapport' })
  await kopiera('drive/objekt', 20000, fil, async i => {
    const blob = randomUUID()
    await writeFile(join(dataDir, 'drive/innehall', blob), 'Årsrapport')
    return { namn: 'Rapport ' + i + '.txt', blob }
  })
  const brev = await taEmotMeddelande(dataDir, {
    kanal: 'epost', fran: { epost: 'asa@example.org', namn: 'Åsa' },
    amne: 'Projektstart', text: 'Här är dagordningen för nästa möte. '.repeat(8),
  })
  await kopiera('mail', 20000, brev.meddelande, (i, id) => ({
    trad: id, amne: 'Projekt ' + i, datum: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
  }))
  const möte = await skapaHändelse(dataDir, {
    titel: 'Möte', startDatum: '2026-03-01', slutDatum: '2026-03-01',
    startTid: '10:00', slutTid: '11:00',
  })
  await kopiera('kalender', 2000, möte, i => {
    const dag = '2026-03-' + String(i % 31 + 1).padStart(2, '0')
    return { titel: 'Möte ' + i, startDatum: dag, slutDatum: dag }
  })
  const lista = await skapaLista(dataDir, { namn: 'Arbete' })
  const uppgift = await skapaUppgift(dataDir, { listaId: lista.id, titel: 'Kontroll' })
  await kopiera('uppgifter/uppgifter', 3000, uppgift, i => ({ titel: 'Kontroll ' + i }))
  const kontakt = await skapaKontakt(dataDir, { namn: 'Anna', epost: 'anna@example.com' })
  await kopiera('kontakter', 5000, kontakt, i => ({ namn: 'Person ' + i, epost: i + '@example.com' }))
  return mapp.id
}

async function mät(browser, adress, väljare, api, läge = 'lista') {
  const sida = await browser.newPage({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })
  try {
    await sida.addInitScript(läge => localStorage.setItem('ting-drive-lage', läge), läge)
    await sida.addInitScript(väljare => {
      function leta() {
        const rad = document.querySelector(väljare)
        if (!rad?.getClientRects().length) return requestAnimationFrame(leta)
        requestAnimationFrame(() => { window.radTid = performance.now() })
      }
      requestAnimationFrame(leta)
    }, väljare)
    await sida.goto(adress)
    await sida.waitForFunction(() => window.radTid)
    return await sida.evaluate(async ([väljare, api]) => {
      const bild = () => new Promise(klar => requestAnimationFrame(klar))
      let ram = document.querySelector(väljare)
      while (ram && (!/auto|scroll/.test(getComputedStyle(ram).overflowY) || ram.scrollHeight <= ram.clientHeight)) {
        ram = ram.parentElement
      }
      ram ??= document.scrollingElement
      const mått = {
        fcp_ms: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
        rad_ms: Math.round(window.radTid),
        byte: performance.getEntriesByType('resource').find(p => new URL(p.name).pathname === api)?.decodedBodySize,
        rader: document.querySelectorAll(väljare).length,
      }
      const steg = Math.min(120, (ram.scrollHeight - ram.clientHeight) / 60)
      if (steg > 0) {
        const tider = []
        let start = await bild()
        for (let i = 1; i <= 60; i++) {
          ram.scrollTop = steg * i
          const nu = await bild()
          tider.push(nu - start)
          start = nu
        }
        mått.rullat_px = ram.scrollTop
        mått.bild_p95_ms = +tider.sort((a, b) => a - b)[56].toFixed(1)
        mått.max_ms = +tider.at(-1).toFixed(1)
      }
      return mått
    }, [väljare, api])
  } finally {
    await sida.close()
  }
}

async function provaMail(browser, bas) {
  const sida = await browser.newPage({ serviceWorkers: 'block' })
  try {
    await sida.goto(bas + '/mail')
    await sida.waitForSelector('.mail-rad.olast')
    const svar = await sida.request.get(bas + '/api/mail/tradar?limit=50')
    const { tradar, totalt, harFler } = await svar.json()
    assert.equal(totalt, 20000)
    assert.equal(tradar.length, 50)
    assert.equal(harFler, true)
    console.log('Mail, första 50 trådarna i API:', (await svar.body()).length, 'byte')
    const nästa = await (await sida.request.get(bas + '/api/mail/tradar?limit=50&offset=50')).json()
    for (let i = 0; i < 51; i++) await sida.keyboard.press('j')
    const fokus = sida.locator('.mail-rad.fokus')
    await sida.waitForSelector(`.mail-rad.fokus[data-trad="${nästa.tradar[0].trad}"]`)
    assert.equal(await fokus.getAttribute('data-trad'), nästa.tradar[0].trad)
    await sida.keyboard.press('k')
    assert.equal(await fokus.getAttribute('data-trad'), tradar[49].trad)
    await sida.keyboard.press('Enter')
    await sida.waitForSelector('.mail-rad.vald:not(.olast)')
    const vald = `.mail-rad[data-trad="${tradar[49].trad}"]`
    await sida.click(vald + ' .mail-stjarna')
    await sida.waitForSelector(vald + ' .mail-stjarna.aktiv')
    await sida.locator('#mail-lasare').getByRole('button', { name: 'Markera som oläst' }).click()
    await sida.waitForSelector(vald + '.olast .mail-stjarna.aktiv')
    await sida.fill('#mail-sok', 'Projektstart')
    await sida.waitForFunction(() => document.querySelectorAll('.mail-rad').length === 1)
    assert.match(await sida.innerText('.mail-rad.olast'), /Projektstart/)
    console.log('Mail, J/K över sidgränsen, Enter, läst/oläst, stjärna och sökning godkända')
  } finally {
    await sida.close()
  }
}

const rot = join(ROT, 'var/prestanda')
await mkdir(rot, { recursive: true })
const dataDir = await mkdtemp(join(rot, 'listor-'))
let server, browser
try {
  const mapp = await fyll(dataDir)
  server = await startaServer(dataDir)
  browser = await skapaWebbläsare()
  for (let i = 0; i < Number(process.argv[2] ?? 1); i++) {
    for (const [vy, väljare, api, läge] of [
      ['mail', '.mail-rad', '/api/mail/tradar'],
      ['drive?mapp=' + mapp, '.objekt', '/api/drive'],
      ['drive?mapp=' + mapp, '.objekt', '/api/drive', 'rutnat'],
      ['kalender?datum=2026-03-01&vy=manad', '.kalender-chip', '/api/kalender'],
      ['kalender?datum=2026-03-01&vy=agenda', '.agenda-rad', '/api/kalender'],
      ['uppgifter?vy=alla', '.uppgift-rad', '/api/uppgifter'],
      ['kontakter', '.katalog-rad', '/api/personer'],
    ]) {
      console.log(vy.split('mapp=')[0] + (läge ?? ''), JSON.stringify(await mät(browser, server.bas + '/' + vy, väljare, api, läge)))
    }
  }
  for (const stig of ['/api/drive?mapp=' + mapp + '&sida=1', '/api/mail/tradar?limit=50&offset=50']) {
    const start = performance.now()
    const svar = await fetch(server.bas + stig)
    const data = await svar.json()
    assert.equal(data.totalt, 20000)
    console.log(stig.split('?')[0], 'andra sidan', (performance.now() - start).toFixed(1), 'ms')
  }
  await provaMail(browser, server.bas)
} finally {
  server?.barn.kill()
  await browser?.close()
  await rm(dataDir, { recursive: true, force: true })
}
