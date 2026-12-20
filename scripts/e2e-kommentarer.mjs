// Två riktiga testkonton. Den ena nämner den andra som svarar i samma tråd.
import {
  loggaInKonto, skapaE2E, skapaDataKatalog, skapaWebbläsare, startaServer,
} from './e2e/hjalp.mjs'

const test = skapaE2E()
const dataDir = await skapaDataKatalog('ting-kommentarer-')
const browser = await skapaWebbläsare()
const server = await startaServer(dataDir, { inloggning: 'konto' })

async function sida(namn, width) {
  const { konto } = await loggaInKonto(server.bas, 'test-' + namn + '@example.org')
  if (!konto) throw new Error('Testkontot saknas')
  const { page } = await test.nySida(browser, { konto, viewport: { width, height: 844 } })
  page.setDefaultTimeout(5000)
  return page
}

async function prova(app, hugo, anna) {
  const url = server.bas + '/api/' + app
  const { id } = await (await hugo.request.post(url, { data: { titel: 'Trådar' } })).json()
  const fil = server.bas + '/' + app + '?id=' + id
  const öppna = async sida => {
    await sida.goto(fil)
    await sida.waitForSelector(app === 'ark' ? '.cell' : app === 'dokument' ? '.dok-stycke' : '#titel:not([hidden])')
    await sida.keyboard.press('Control+Alt+m')
    await sida.waitForSelector('.kommentarspanel')
  }
  async function spara(sida, knapp) {
    const läs = async () => (await sida.request.get(url + '/' + id)).json()
    const { version } = await läs()
    await sida.click(knapp)
    for (let i = 0; i < 50; i++) {
      if ((await läs()).version > version) return
      await sida.waitForTimeout(100)
    }
    throw new Error('Kommentaren sparades inte. ' + await sida.textContent('#sparat'))
  }

  await öppna(hugo)
  await hugo.fill('.kommentarspanel-form textarea', 'Fråga till @Ann')
  await hugo.click('.kommentar-personer button:has-text("Test Anna")')
  await spara(hugo, '.kommentarspanel-form button')
  test.kolla(app + ' visar författaren direkt', await hugo.textContent('.kommentar strong') === 'Test Hugo')
  await öppna(anna)
  await anna.waitForSelector('.kommentar-omnamnande.mig')
  test.kolla(app + ' räknar öppna omnämnanden', await anna.textContent('.kommentar-marke') === '1')
  await anna.selectOption('.kommentarfilter select', 'mina')
  test.kolla(app + ' skiljer egna inlägg från omnämnanden', await anna.locator('.kommentar').count() === 0)
  await anna.selectOption('.kommentarfilter select', 'mig')
  if (app === 'dokument') {
    // Skrivaren har fristående kommentarer. Prova användarens eget inlägg.
    await anna.fill('.kommentarspanel-form textarea', 'Min egen kommentar')
    await spara(anna, '.kommentarspanel-form button')
    await öppna(anna)
    await anna.selectOption('.kommentarfilter select', 'mina')
    await anna.waitForSelector('.kommentar')
    test.kolla('Skrivaren filtrerar på egen författare', await anna.locator('.kommentar').count() === 1 &&
      await anna.textContent('.kommentar p') === 'Min egen kommentar')
    return
  }
  const svara = '.kommentar-åtgärder button:has-text("Svara")'
  if (!test.kolla(app + ' har svar på tråden', await anna.isVisible(svara))) return
  await anna.click(svara)
  const fält = '.kommentar-svarsform textarea'
  await anna.fill(fält, 'Åtgärdat 🌲')
  await anna.fill('.kommentarfilter input', 'Test')
  test.kolla(app + ' behåller osänt svar efter filtrering', await anna.inputValue(fält) === 'Åtgärdat 🌲')
  await spara(anna, '.kommentar-svarsform button')
  await öppna(anna)
  await anna.selectOption('.kommentarfilter select', 'mina')
  test.kolla(app + ' visar tråden där jag har svarat', await anna.locator('.kommentar').count() === 2)
  await anna.selectOption('.kommentarfilter select', '')
  await anna.fill('.kommentarfilter input', 'åtgärdat')
  test.kolla(app + ' sökning på svar visar tråden efter omladdning',
    await anna.textContent('.kommentar-svar p') === 'Åtgärdat 🌲' &&
    await anna.textContent('.kommentar-svar strong') === 'Test Anna')
  await spara(anna, '.kommentar-åtgärder button:has-text("Markera löst")')
  test.kolla(app + ' löser hela tråden och släcker märket',
    await anna.locator('.kommentar.lost').count() === 2 && await anna.isHidden('.kommentar-marke'))
  await anna.selectOption('.kommentarfilter select', 'oppna')
  test.kolla(app + ' döljer lösta svar', await anna.locator('.kommentar').count() === 0)
  await anna.selectOption('.kommentarfilter select', 'losta')
  test.kolla(app + ' kräver återöppning innan fler svar', await anna.isHidden(svara))
  await anna.selectOption('.kommentarfilter select', '')
  await anna.click('.kommentar-åtgärder button:has-text("Öppna igen")')
  await anna.click(svara)
  await anna.fill(fält, 'Bevara mig')
  await anna.fill('.kommentarspanel-form textarea', 'Annan text')
  await spara(anna, '.kommentar-åtgärder button:has-text("Ta bort")')
  test.kolla(app + ' räddar utkast när tråden försvinner',
    await anna.inputValue('.kommentarspanel-form textarea') === 'Annan text\nBevara mig')
  await anna.fill('.kommentarspanel-form textarea', '')
  await öppna(anna)
  test.kolla(app + ' tar bort hela tråden', await anna.locator('.kommentar').count() === 0)
}

try {
  const hugo = await sida('hugo', 1280)
  const anna = await sida('anna', 390)
  await anna.emulateMedia({ colorScheme: 'dark' })
  for (const app of ['projekt', 'ark', 'dokument']) await prova(app, hugo, anna)
  test.kolla('inga sidfel', !test.sidfel.length, test.sidfel.join(' | '))
  test.sammanfatta()
} finally {
  await test.stäng(browser, server, dataDir)
}
