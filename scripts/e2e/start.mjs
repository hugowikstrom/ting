import assert from 'node:assert/strict'

export async function testaVäxlare(sida) {
  const knapp = sida.viewportSize().width === 390 ? '.mobilrad button' : '.skal-appar'
  await sida.focus(knapp)
  await sida.keyboard.press('Enter')
  assert.equal(await sida.locator('.skal-panel .skal-drive:focus').count(), 1)
  await sida.keyboard.press('ArrowDown')
  assert.equal(await sida.locator('.skal-panel .skal-presentation:focus').count(), 1)
  await sida.keyboard.press('End')
  assert.equal(await sida.locator('.skal-panel .skal-variant:focus').count(), 1)
  await sida.keyboard.press('Home')
  await sida.evaluate(() => {
    document.querySelector('.skal-panel .skal-drive').addEventListener('click', event => {
      event.preventDefault()
      event.currentTarget.dataset.vald = 'ja'
    }, { once: true })
  })
  await sida.keyboard.press('Space')
  assert.equal(await sida.getAttribute('.skal-panel .skal-drive', 'data-vald'), 'ja')
  await sida.keyboard.press('Escape')
  assert.equal(await sida.locator(knapp + ':focus').count(), 1)
  assert.equal(await sida.getAttribute(knapp, 'aria-expanded'), 'false')
}

export async function testaStartfel(sida, bas, kolla) {
  let försök = 0
  await sida.route('**/api/sok/alla?*', anrop => anrop.fulfill({ status: 503 }))
  await sida.route('**/api/sok/dokument?*', anrop => anrop.fulfill({ status: 503 }))
  await sida.route('**/api/dokument', async anrop => {
    if (anrop.request().method() === 'POST') försök++
    await anrop.fulfill({ json: { fel: 'Tillfälligt fel' }, status: 503 })
  })
  await sida.goto(bas + '/', { waitUntil: 'networkidle' })
  await sida.click('.skal-sok')
  await sida.fill('.kontorssok input', 'Åäö')
  await sida.press('.kontorssok input', 'Enter')
  await sida.waitForSelector('.kontorssok p:text("Kunde inte söka i Skrivaren")')
  kolla('En otillgänglig app lämnar andra sökträffar kvar', await sida.isVisible('.kontorssok a[href^="/ark?"]'))
  await sida.click('.kontorssok button[type="button"]')
  kolla('Apparna finns kvar vid läsfel', await sida.isVisible('.kontor-lankar'))
  kolla('Läsfelet visas vid listan', (await sida.innerText('#lista')).includes('Tillfälligt fel'))
  kolla('Övriga listor laddas', await sida.locator('#ark-lista > *').count() > 0)
  await sida.evaluate(() => {
    document.querySelector('#nytt').click()
    document.querySelector('#nytt').click()
  })
  await sida.waitForSelector('#skapafel')
  kolla('Dubbelklick ger ett försök', försök === 1, försök)
  kolla('Skapandefel syns och kan provas igen', await sida.isVisible('#skapafel') && await sida.isEnabled('#nytt'))
}

export async function testaFilsök(sida) {
  assert.equal(await sida.locator('.sidopanel h2').innerText(),
    await sida.evaluate(() => window.lokalBas ? 'Lokala filer' : 'Gemensamma filer'))
  const namn = sida.locator('.sidopanel .dokument-namn')
  const sök = sida.locator('#filsok')
  await sida.waitForSelector('#lista .dokument')
  await sida.waitForSelector('#ark-lista > *')
  await sida.waitForSelector('#presentationslista > *')
  const alla = await namn.allTextContents()
  const fråga = alla[0].toLowerCase()
  await sök.fill('ÅäÖ🫐'.repeat(50))
  assert.equal(await sida.locator('.dokument:visible').count(), 0)
  assert.ok(await sida.isVisible('#traffar'))
  await sök.fill(fråga)
  assert.deepEqual(await sida.locator('.dokument:visible .dokument-namn').allTextContents(),
    alla.filter(titel => titel.toLowerCase().includes(fråga)))
  await sök.press('Escape')
  assert.equal(await sida.locator('.dokument:visible').count(), alla.length)
}

export async function testaKontorssök(sida, bas) {
  const titel = 'Åäö 🌿'
  const skapa = async (väg, data) => {
    const svar = await sida.request.post(bas + '/api/' + väg, { data })
    assert.ok(svar.ok(), väg + ' ' + svar.status())
    return svar.json()
  }
  const { lista } = await skapa('uppgifter/listor', { namn: 'Sökprov' })
  await skapa('uppgifter/uppgifter', { listaId: lista.id, titel })
  await skapa('kontakter', { namn: titel, epost: 'sok@example.org' })
  await skapa('mail/meddelanden', { amne: titel, text: 'Sökprov' })
  await skapa('kalender', { titel, startDatum: '2026-12-20', helaDagen: true })
  await skapa('drive/filer?namn=' + encodeURIComponent(titel + '.txt'), Buffer.from('Äppelplockning 🍎'))
  await skapa('moten', { namn: titel })
  for (const typ of ['ritningar', 'projekt']) await skapa(typ, { titel })
  await sida.reload()
  const annan = await sida.context().newPage()
  try {
    await annan.goto(bas)
    await sida.click('#lista .fast-fil')
    await annan.waitForSelector('#fasta a')
    await sida.focus('#fasta a')
    await annan.click('#fasta a')
    await annan.waitForSelector('.skal-sok')
    await sida.waitForSelector('#senaste a')
    assert.equal(await sida.locator('#fasta a:focus').count(), 1)
    assert.match(annan.url(), /dokument\?id=/)
    await sida.reload()
    await sida.waitForSelector('#fasta a')
    assert.equal(await sida.getAttribute('#senaste a', 'href'), await sida.getAttribute('#fasta a', 'href'))
    await sida.click('#lista .fast-fil')
    assert.equal(await sida.locator('#fasta a').count(), 0)
  } finally { await annan.close() }
  for (const width of [390, 1280]) {
    await sida.setViewportSize({ width, height: 844 })
    await sida.press('.skal-sok', 'Enter')
    const fält = sida.locator('.kontorssok input')
    await fält.fill('ingen-träff-🦉')
    await fält.press('Enter')
    await sida.waitForSelector('.kontorssok p:text("Inga träffar.")')
    await fält.fill(titel)
    await fält.press('Enter')
    await sida.waitForSelector('.kontorssok p:text("Visar")')
    const appar = await sida.locator('.kontorssok h3').allTextContents()
    assert.deepEqual(appar, ['Skrivaren', 'Kalkylark', 'Presentationer', 'Rita', 'Projekt',
      'Drive', 'Kalender', 'Uppgifter', 'Kontakter', 'Mail', 'Meet'])
    assert.ok(await sida.locator('.kontorssok').evaluate(el => el.scrollWidth <= el.clientWidth))
    const länkar = sida.locator('.kontorssok a')
    await fält.press('ArrowDown')
    assert.ok(await länkar.first().evaluate(el => el === document.activeElement))
    await sida.keyboard.press('End')
    assert.ok(await länkar.last().evaluate(el => el === document.activeElement))
    await sida.keyboard.press('Home')
    await sida.keyboard.press('ArrowUp')
    assert.ok(await fält.evaluate(el => el === document.activeElement))
    const svar = sida.waitForResponse(r => r.url().includes('/api/sok/alla?'), { timeout: 5000 })
    await fält.fill('Äppelplockning')
    assert.ok((await svar).ok())
    await sida.waitForSelector('.kontorssok mark:text("Äppelplockning")')
    assert.equal(await sida.locator('.kontorssok h3').innerText(), 'Drive')
    await sida.press('.kontorssok button', 'Escape')
    await sida.waitForSelector('.skal-sok:focus')
  }
  // Ett köat close från en tidigare öppning får inte nollställa nästa sökning.
  await sida.evaluate(() => {
    const knapp = document.querySelector('.skal-sok')
    const dialog = document.querySelector('.kontorssok')
    knapp.click()
    dialog.close()
    knapp.click()
    dialog.querySelector('input').value = 'behåll'
  })
  await sida.evaluate(() => new Promise(klar => requestAnimationFrame(() => requestAnimationFrame(klar))))
  assert.equal(await sida.inputValue('.kontorssok input'), 'behåll')
  await sida.fill('.kontorssok input', titel)
  await sida.click('.kontorssok form button')
  await sida.click('.kontorssok a[href^="/mail?trad="]')
  await sida.waitForSelector('.lasare-amne')
  assert.equal(await sida.innerText('.lasare-amne'), titel)
  await sida.goBack()
  await sida.waitForSelector('#senaste a')
}

export async function testaInnehåll(sida, bas) {
  const skapa = async (väg, data) => {
    const svar = await sida.request.post(bas + '/api/' + väg, { data })
    assert.ok(svar.ok(), väg + ' ' + svar.status())
    return svar.json()
  }
  await skapa('dokument', { titel: 'Protokoll', text: 'Sjöbodar <em>prov</em> på ön' })
  await skapa('ark', { titel: 'Tabell', blad: [{ namn: 'Blad1', celler: {} },
    { namn: 'Vår', celler: { C5: { v: 'Sjöbodar' } } }] })
  await skapa('presentationer', { slides: [{}, { element: [{ typ: 'text', runs: [{ text: 'Sjöbodar' }] }] }],
    kommentarer: [{ text: 'Kopparplåt' }] })
  await skapa('projekt', { uppgifter: [{ titel: 'Plan', beskrivning: 'Sjöbodar' }] })
  await skapa('kalender', { titel: 'Visning', beskrivning: 'Sjöbodar', startDatum: '2026-03-15', helaDagen: true })
  await skapa('mail/meddelanden', { amne: 'Skärgård', text: 'Sjöbodar' })
  await skapa('moten', { namn: 'Sjöbodar 🌿' })
  for (let i = 0; i < 5; i++) await skapa('moten', { namn: 'Annat ' + i })
  for (const width of [390, 1280]) {
    await sida.setViewportSize({ width, height: 844 })
    for (const [app, mål, fråga = 'sjöboden'] of [
      ['dokument', '#sok'], ['ark', '#namnruta'], ['presentation', '#bildstatus'],
      ['presentation', '.kommentarspanel .kommentar', 'kopparplåt'],
      ['projekt', '#uppgift-dialog[open]'], ['kalender', '#handelse-dialog[open]'],
      ['mail', '.meddelande.traff'], ['meet', '#lobby-rum-namn'],
    ]) {
      await sida.goto(bas)
      await sida.click('.skal-sok')
      await sida.selectOption('.sokfilter select[aria-label="App"]', app)
      await sida.selectOption('.sokfilter select[aria-label="Tidsperiod"]', '7')
      await sida.fill('.kontorssok input', fråga)
      await sida.press('.kontorssok input', 'Enter')
      await sida.waitForSelector('.kontorssok mark', { timeout: 5000 })
      assert.equal(await sida.locator('.kontorssok h3').count(), 1)
      assert.equal(await sida.locator('.kontorssok em').count(), 0)
      await sida.click('.kontorssok a')
      await sida.waitForSelector(mål, { timeout: 6000, state: 'attached' })
      if (app === 'ark' || app === 'dokument') await sida.waitForFunction(([s,v]) => document.querySelector(s)?.value === v, [mål, app === 'ark' ? 'C5' : 'Sjöbod'])
      if (mål === '#bildstatus') await sida.waitForFunction(() => document.querySelector('#bildstatus')?.textContent.includes('2/2'))
      if (app === 'ark') assert.equal(await sida.inputValue(mål), 'C5')
      if (app === 'dokument') assert.equal(await sida.inputValue(mål), 'Sjöbod')
      if (mål === '#bildstatus') assert.match(await sida.textContent(mål), /2\/2/)
      if (app === 'kalender') assert.equal(await sida.inputValue('#handelse-titel'), 'Visning')
      if (app === 'meet') {
        await sida.fill('#lobby-senaste input', 'Ingentinghär')
        assert.equal(await sida.locator('.senaste-rad').count(), 0)
        await sida.fill('#lobby-senaste input', 'SJÖBOD')
        assert.match(await sida.innerText('.senaste-rad'), /Sjöbodar/)
      }
    }
  }
}
