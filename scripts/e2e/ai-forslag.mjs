// Endast modellens svar ersätts. Godkännandet går till en riktig demokopia.
export async function testaFörslag(page, bas, e2e) {
  const underlag = 'Boka rum i Örebro 🌲'
  const anrop = []
  const sparat = []
  await page.route('**/api/ai/forslag', async rutt => {
    anrop.push(rutt.request().postDataJSON())
    await rutt.fulfill({ json: { text: 'Förslag' } })
  })
  page.on('request', begäran => {
    if (begäran.url().endsWith('/api/ai/godkann')) sparat.push(begäran.postDataJSON())
  })
  await page.goto(bas + '/dokument')
  await page.click('#nytt-dokument')
  await page.click('.dok-stycke')
  await page.keyboard.insertText(underlag)
  await page.click('.ai-orb')
  let antal = 0
  for (const [val, text, app] of [
    ['uppgifter', 'Ring Åsa\nBoka rum', 'uppgifter'],
    ['presentation', 'Örebro | Ny konferens\nPlan | Ring Åsa', 'presentation'],
    ['sammanfatta', 'Boka konferens i Örebro', 'dokument'],
  ]) {
    await page.selectOption('.ai-val', val)
    e2e.kolla(val + ' visar dokumentet före anrop', anrop.length === antal &&
      (await page.inputValue('.ai-underlag')).includes(underlag))
    await page.fill('.ai-underlag', underlag)
    await page.click('.ai-skapa')
    await page.waitForSelector('.ai-forslag')
    e2e.kolla(val + ' förhandsvisas utan att sparas', sparat.length === antal &&
      anrop[antal]?.text === underlag && anrop[antal]?.val === val &&
      await page.inputValue('.ai-forslag') === 'Förslag')
    const brister = []
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 })
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme })
        for (const tema of ['ting', 'strikt', 'candy', 'cartoon', 'google', 'microsoft', 'libreoffice', 'flower-power', '8-bit', 'svartvit']) {
          const ryms = await page.locator('.ai-panel').evaluate((panel, tema) => {
            document.documentElement.dataset.tema = tema
            const ruta = panel.getBoundingClientRect()
            return ruta.width > 0 && ruta.left >= 0 && ruta.right <= innerWidth &&
              ruta.top >= 0 && ruta.bottom <= innerHeight && panel.scrollWidth <= panel.clientWidth
          }, tema)
          if (!ryms) brister.push([width, colorScheme, tema])
        }
      }
    }
    e2e.kolla(val + ' ryms i alla teman på mobil och dator', !brister.length, JSON.stringify(brister))
    await page.fill('.ai-forslag', text)
    const godkänt = page.waitForResponse(s => s.url().endsWith('/api/ai/godkann'))
    await page.click('.ai-skapa')
    const svar = await godkänt
    const data = await svar.json()
    e2e.kolla(val + ' sparar ändringen i rätt app', svar.status() === 201 &&
      data.app === app && sparat[antal]?.text === text, JSON.stringify(data))
    await page.waitForSelector('.ai-status[data-typ=klar]')
    e2e.kolla('innehållet öppnas på begäran i en ny flik', await page.isVisible('.ai-status a[target=_blank]'))
    await page.click('.ai-stang')
    await page.click('.ai-orb')
    antal++
  }
  await page.click('.ai-stang')
  const lista = await (await fetch(bas + '/api/uppgifter')).json()
  e2e.kolla('båda redigerade uppgifterna finns', lista.uppgifter.map(u => u.titel).sort().join() === 'Boka rum,Ring Åsa')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(bas + '/meet')
  await page.click('#lobby-skapa')
  await page.click('#visa-chatt')
  await page.fill('#chattfalt', underlag)
  await page.press('#chattfalt', 'Enter')
  await page.waitForSelector('.chatt-text')
  await page.getByText('Uppgifter med lokal AI', { exact: true }).click()
  e2e.kolla('möteschatten kan granskas på mobil utan modellanrop',
    await page.inputValue('.ai-val') === 'uppgifter' &&
    (await page.inputValue('.ai-underlag')).includes(underlag) && anrop.length === antal)
  await page.click('.ai-stang')
  await page.fill('#chattfalt', 'Ring Sofia')
  await page.press('#chattfalt', 'Enter')
  await page.locator('.chatt-text', { hasText: 'Ring Sofia' }).first().waitFor()
  await page.getByText('Uppgifter med lokal AI', { exact: true }).click()
  e2e.kolla('återöppnad panel läser ny chatt utan modellanrop',
    (await page.inputValue('.ai-underlag')).includes('Ring Sofia') && anrop.length === antal)
  await page.click('.ai-stang')
  const { anvandare } = await (await fetch(bas + '/api/anvandare')).json()
  const hugo = anvandare.find(a => a.epost === 'test-hugo@example.org')
  await fetch(bas + '/api/mail/meddelanden', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ amne: 'Konferens', text: underlag, till: [hugo.id], mapp: 'inkorg' }),
  })
  await page.goto(bas + '/mail')
  await page.click('.mail-rad')
  await page.waitForSelector('.lasare-amne')
  await page.getByRole('button', { name: 'Lokal AI', exact: true }).click()
  await page.selectOption('.ai-val', 'sammanfatta')
  e2e.kolla('tråden kan sammanfattas på mobil', (await page.inputValue('.ai-underlag')).includes(underlag))
  await page.selectOption('.ai-val', 'svar')
  await page.click('.ai-skapa')
  await page.fill('.ai-forslag', 'Tack, Åsa')
  await page.click('.ai-skapa')
  await page.waitForSelector('#skriv-text', { timeout: 5000 })
  e2e.kolla('utkastet ligger öppet och osänt', (await page.innerText('#skriv-text')).includes('Tack, Åsa') &&
    anrop.at(-1)?.val === 'svar' && sparat.length === antal)
}
