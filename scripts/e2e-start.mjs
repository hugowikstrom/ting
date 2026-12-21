// E2E för skrivbordet: veckoöversikten med möten, uppgifter och födelsedagar
// de närmaste sju dagarna, samt genvägarna som går att plocka bort en och en.

import { readFile } from 'node:fs/promises'
import { lasZip } from '../server/ooxml/zip.mjs'
import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

function isoDag(förskjutning) {
  const d = new Date()
  d.setDate(d.getDate() + förskjutning)
  const två = (tal) => String(tal).padStart(2, '0')
  return `${d.getFullYear()}-${två(d.getMonth() + 1)}-${två(d.getDate())}`
}

// Födelsedagen räknas på dag och månad: året sätts långt bak så att åldern
// blir ett riktigt tal.
function födelsedag(förskjutning) {
  return `1990-${isoDag(förskjutning).slice(5)}`
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-start-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  const { page } = await e2e.nySida(browser)
  try {
    const anrop = page.request
    await anrop.post(`${server.bas}/api/kalender`, {
      data: { titel: 'Veckomöte', startDatum: isoDag(2), startTid: '09:30', slutTid: '10:00' },
    })
    await anrop.post(`${server.bas}/api/kalender`, {
      data: { titel: 'Planeringsdag', startDatum: isoDag(1), helaDagen: true },
    })
    const listor = await (await anrop.get(`${server.bas}/api/uppgifter/listor`)).json()
    await anrop.post(`${server.bas}/api/uppgifter/uppgifter`, {
      data: {
        listaId: listor.listor[0].id,
        titel: 'Skicka veckorapporten',
        forfaller: isoDag(2),
        forfallerTid: '13:00',
      },
    })
    // Långt bort i tiden: ska inte med i de sju dagarna.
    await anrop.post(`${server.bas}/api/uppgifter/uppgifter`, {
      data: { listaId: listor.listor[0].id, titel: 'Långt bort', forfaller: isoDag(40) },
    })
    await anrop.post(`${server.bas}/api/kontakter`, {
      data: { namn: 'Siri Sol', epost: 'siri@example.org', fodelsedag: födelsedag(3) },
    })
    // En fil att öppna, så att genvägslistan har något att visa.
    await anrop.post(`${server.bas}/api/dokument`, { data: { titel: 'Veckoanteckningar', text: 'Skärgårdsprotokoll' } })

    let släppLista
    const vänta = new Promise(klar => { släppLista = klar })
    await page.route('**/api/dokument', async rutt => {
      await vänta
      await rutt.continue()
    }, { times: 1 })
    await page.goto(`${server.bas}/`, { waitUntil: 'domcontentloaded' })
    e2e.kolla('apparna går att öppna medan listorna läses',
      await page.isVisible('.kontor-lankar a[href="/drive"]') &&
      await page.isVisible('#filladdning'))
    släppLista()
    await page.waitForSelector('#lista .dokument')
    await page.waitForSelector('#filladdning', { state: 'hidden' })
    await page.waitForSelector('#vecka:not([hidden])')

    const poster = await page.$$eval('.vecka-post', (rader) => rader.map((rad) => [
      rad.querySelector('.vecka-slag').textContent,
      rad.querySelector('.vecka-titel').textContent,
      rad.querySelector('.vecka-titel').getAttribute('href'),
      rad.querySelector('.vecka-tid').textContent,
      rad.dataset.dag,
    ]))
    const titlar = poster.map((post) => post[1])
    e2e.kolla('veckoöversikten samlar möten, uppgifter och födelsedagar',
      titlar.includes('Veckomöte') && titlar.includes('Planeringsdag') &&
      titlar.includes('Skicka veckorapporten') && titlar.some((t) => t.startsWith('Siri Sol fyller')),
      JSON.stringify(titlar))
    e2e.kolla('det som ligger längre fram än sju dagar utelämnas',
      !titlar.includes('Långt bort'))
    e2e.kolla('posterna ligger i datumordning',
      poster.every((post, i) => i === 0 || poster[i - 1][4] <= post[4]),
      JSON.stringify(poster.map((post) => post[4])))

    const möte = poster.find((post) => post[1] === 'Veckomöte')
    const uppgift = poster.find((post) => post[1] === 'Skicka veckorapporten')
    e2e.kolla('varje post länkar in i rätt app',
      möte[2] === `/kalender?vy=dag&datum=${isoDag(2)}` && uppgift[2] === '/uppgifter?vy=kommande',
      `${möte[2]} / ${uppgift[2]}`)
    e2e.kolla('klockslaget på uppgiften syns i översikten', uppgift[3] === '13:00', uppgift[3])

    const rubriker = await page.$$eval('.vecka-dag', (n) => n.map((e) => e.textContent))
    e2e.kolla('de två första dagarna heter I dag och I morgon',
      rubriker[0] === 'I dag' || rubriker[0] === 'I morgon', JSON.stringify(rubriker))
    e2e.kolla('sammanfattningen räknar varje slag',
      /möten|möte/.test(await page.textContent('#vecka-sammanfattning')) &&
      /uppgift/.test(await page.textContent('#vecka-sammanfattning')),
      await page.textContent('#vecka-sammanfattning'))

    // Slaget måste gå att skilja åt utan färg.
    await page.evaluate(() => window.valjTema('svartvit'))
    await page.waitForTimeout(350)
    const former = await page.evaluate(() => {
      const stil = (väljare) => {
        const nod = document.querySelector(väljare)
        if (!nod) return null
        const s = getComputedStyle(nod)
        return { stil: s.borderTopStyle, bredd: s.borderTopWidth, text: nod.textContent }
      }
      return {
        möte: stil('.vecka-mote .vecka-slag'),
        uppgift: stil('.vecka-uppgift .vecka-slag'),
        fodelsedag: stil('.vecka-fodelsedag .vecka-slag'),
      }
    })
    e2e.kolla('Svartvit: slagen skiljs åt med ord och form, inte färg',
      former.möte.text === 'Möte' && former.uppgift.text === 'Uppgift' &&
      former.fodelsedag.text === 'Födelsedag' &&
      former.uppgift.stil !== former.möte.stil &&
      parseFloat(former.fodelsedag.bredd) > parseFloat(former.möte.bredd),
      JSON.stringify(former))
    await page.evaluate(() => window.valjTema('ting'))

    for (const [funktion, id, ja, nej] of [
      ['bekräfta', '#bekraftelsedialog', true, false],
      ['fråga', '#fragadialog', 'Åäö 🚀', null],
    ]) {
      for (const avbryt of [false, true]) {
        const svar = page.evaluate(async namn => {
          const dialoger = await import('/kontor/bekraftelse.js')
          return dialoger[namn]({ standardvärde: 'Åäö 🚀', titel: 'Testfråga' })
        }, funktion)
        await page.waitForSelector(id + '[open]')
        e2e.kolla(funktion + ' har uppläst rubrik och namngivna knappar',
          await page.getByRole('dialog', { name: 'Testfråga' }).count() === 1 &&
          !await page.locator(id).getByRole('button', { name: '', exact: true }).count())
        if (avbryt) await page.keyboard.press('Escape')
        else await page.click(id + ' button[type=submit]')
        e2e.kolla(funktion + (avbryt ? ' avbryts med Escape även efter OK' : ' ger rätt värde'),
          await svar === (avbryt ? nej : ja))
      }
    }

    // Ett fel i en enda grupp ska varken dölja övriga träffar eller
    // tvinga fram nya anrop till varje app.
    let nekade = 0
    await page.route('**/api/sok/**', rutt => {
      nekade++
      return rutt.fulfill({ status: 401 })
    })
    await page.click('.skal-sok')
    await page.fill('.kontorssok input', 'skärgårdsprotokoll')
    await page.press('.kontorssok input', 'Enter')
    await page.waitForFunction(() => {
      const status = document.querySelector('.kontorssok p').textContent
      return status && status !== 'Söker…'
    })
    e2e.kolla('nekad sökning upprepas inte i varje app', nekade === 1, nekade)
    // Vi nekade med flit, och webbläsaren skriver alltid ut ett 401-svar i
    // konsolen. Ta bort just det, annars faller kontrollen av sidfel på slutet
    // för något provet självt orsakade.
    for (let i = e2e.sidfel.length - 1; i >= 0; i--) {
      if (/401/.test(e2e.sidfel[i])) e2e.sidfel.splice(i, 1)
    }
    await page.unroute('**/api/sok/**')
    // Vi nekade med flit, och webbläsaren skriver alltid ut ett 401-svar i
    // konsolen. Ta bort just det, annars faller kontrollen av sidfel på slutet
    // för något provet självt orsakade.
    for (let i = e2e.sidfel.length - 1; i >= 0; i--) {
      if (/401/.test(e2e.sidfel[i])) e2e.sidfel.splice(i, 1)
    }
    await page.keyboard.press('Escape')

    const sökanrop = []
    await page.route('**/api/sok/**', async rutt => {
      sökanrop.push(new URL(rutt.request().url()).pathname)
      const svar = await rutt.fetch()
      const json = await svar.json()
      json.träffar = json.träffar.map(grupp => grupp.app === 'mail' ? { app: 'mail', fel: true } : grupp)
      await rutt.fulfill({ json })
    })
    await page.click('.skal-sok')
    await page.fill('.kontorssok input', 'skärgårdsprotokoll')
    await page.waitForSelector('.kontorssok p:text("Kunde inte söka i Mail")')
    e2e.kolla('en gemensam fråga hittar dokumenttext även vid bortfall i Mail',
      sökanrop.join() === '/api/sok/alla' &&
      (await page.innerText('.kontorssok mark')) === 'Skärgårdsprotokoll')
    await page.unroute('**/api/sok/**')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('#sok')?.value === 'Skärgårdsprotokoll')
    e2e.kolla('Enter öppnar rätt text i Skrivaren', page.url().includes('/dokument?id='))
    await page.goBack()

    // --- Genvägar ----------------------------------------------------
    await page.waitForSelector('#genvagar:not([hidden])')
    await page.click('.lista .dokument')
    await page.waitForSelector('#dokument-titel, #titel')
    await page.goBack()
    await page.waitForSelector('#genvagar:not([hidden])')
    await page.waitForSelector('#senaste .genvagsrad')
    e2e.kolla('en öppnad fil hamnar bland senast öppnade',
      (await page.locator('#senaste .genvagsrad').count()) === 1)

    await page.focus('#senaste .genvag-bort')
    await page.evaluate(() => document.dispatchEvent(new Event('filval')))
    e2e.kolla('uppdaterad lista bevarar fokus på borttagningsknappen',
      await page.locator('#senaste .genvag-bort:focus').count())
    await page.click('#senaste .genvag-bort')
    await page.waitForFunction(() => document.querySelectorAll('#senaste .genvagsrad').length === 0)
    e2e.kolla('en enskild genväg kan plockas bort',
      (await page.textContent('#filbesked')) === 'Filen togs bort ur listan.',
      await page.textContent('#filbesked'))
    e2e.kolla('rensaknappen försvinner när listan är tom', await page.isHidden('#glom-senaste'))

    // --- Mobil -------------------------------------------------------
    const { page: mobil, kontext } = await e2e.nySida(browser, { viewport: { width: 390, height: 844 } })
    try {
      await kontext.addCookies(await page.context().cookies())
      await mobil.goto(`${server.bas}/`, { waitUntil: 'domcontentloaded' })
      await mobil.waitForSelector('#vecka:not([hidden])')
      const mått = await mobil.evaluate(() => {
        const rot = document.documentElement
        const vecka = document.querySelector('#vecka').getBoundingClientRect()
        const appar = document.querySelector('.kontor-lankar').getBoundingClientRect()
        return {
          spill: rot.scrollWidth - rot.clientWidth,
          under: Math.round(vecka.top) >= Math.round(appar.bottom),
          bredd: Math.round(vecka.width),
          ram: Math.round(rot.clientWidth),
        }
      })
      e2e.kolla('mobil: skrivbordet spränger inte sidan', mått.spill === 0, `${mått.spill}px`)
      e2e.kolla('mobil: veckan ligger under apprutorna, inte bredvid', mått.under,
        JSON.stringify(mått))
      await e2e.taSkarmbild(mobil, 'e2e-start-vecka-mobil')
      await mobil.route('**/api/kalender?*', rutt => rutt.fulfill({ json: {
        handelser: Array.from({ length: 31 }, (_, i) =>
          ({ titel: 'Pass ' + (i + 1), startDatum: isoDag(0), helaDagen: true })),
      } }))
      await mobil.route('**/api/personer/fodelsedagar?*', rutt => rutt.fulfill({ body: 'Ogiltigt svar' }))
      await mobil.reload()
      await mobil.waitForSelector('.vecka-post')
      e2e.kolla('veckan berättar om bortfall', (await mobil.innerText('#vecka')).includes('Kunde inte läsa födelsedagar'))
      e2e.kolla('även den sista uppgiften i en full vecka går att nå', await mobil.isVisible('#vecka-mer'))
      if (await mobil.isVisible('#vecka-mer')) {
        await mobil.click('#vecka-mer')
        e2e.kolla('hela veckan syns', await mobil.locator('.vecka-post').count() === 32 &&
          await mobil.isVisible('.vecka-uppgift'))
      }
      // En långsam modulhämtning får inte lämna en synlig men död knapp.
      let släpp
      const väntan = new Promise(klar => { släpp = klar })
      await mobil.route('**/flytta/app.js', async rutt => { await väntan; await rutt.continue() })
      await mobil.click('#flytta')
      await mobil.waitForSelector('#app')
      e2e.kolla('filval väntar på importmodulen', await mobil.isDisabled('#valj') && await mobil.isDisabled('#katalog'))
      släpp()
      await mobil.waitForSelector('#valj:enabled')
      const fil = {
        name: 'Öar.vcf', mimeType: 'text/vcard',
        buffer: Buffer.from('BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Åsa Ö 🚀\r\nEMAIL:asa@example.org\r\nEND:VCARD\r\n'),
      }
      const välj = async () => {
        await mobil.setInputFiles('#filer', fil)
        await mobil.waitForSelector('#poster li')
      }
      await välj()
      await mobil.click('#rensa')
      await välj()
      e2e.kolla('granskning och avbrott lämnar katalogen orörd',
        (await mobil.textContent('#poster')).includes('Ny · Åsa Ö 🚀'))
      await mobil.click('#spara')
      await mobil.getByText('Importerad · Åsa Ö 🚀').waitFor()
      await välj()
      e2e.kolla('dubblett kan inte importeras igen',
        (await mobil.textContent('#poster')).includes('Dubblett') && await mobil.isHidden('#spara'))
      await mobil.selectOption('#app', 'kontakter')
      const [zip] = await Promise.all([mobil.waitForEvent('download'), mobil.click('.flytt form button')])
      const arkiv = lasZip(await readFile(await zip.path()))
      e2e.kolla('mobil exporterar kontakterna med innehållsförteckning',
        arkiv.get('Kontakter.vcf').toString().includes('Åsa Ö 🚀') && arkiv.has('Innehåll.md'))
      e2e.kolla('mobil flyttsida utan sidspill',
        await mobil.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector('main').scrollWidth <= innerWidth))
    } finally {
      await kontext.close()
    }

    e2e.kolla('inga sidfel på skrivbordet', e2e.sidfel.length === 0, e2e.sidfel.join(' | '))
  } finally {
    await e2e.stäng(browser, server, dataDir)
  }
  e2e.sammanfatta()
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
