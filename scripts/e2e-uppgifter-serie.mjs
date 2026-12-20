// Kan även köras med en redan inloggad Chrome-flik mot demokopian.
export async function provaSerie(page, bas, kolla, datum) {
  const titel = 'Möte åäö 🪴 ' + Date.now()
  const vy = '[data-vy="paminnelser"]'
  const rad = `.uppgift-rad:has-text("${titel}")`
  const ångra = '#besked button'
  const api = bas + '/api/uppgifter/uppgifter/'
  let id
  const läs = async () => (await (await page.request.get(api + id)).json()).uppgift
  const spara = async (gör) => {
    const före = await läs()
    await gör()
    for (let i = 0; i < 50; i++) {
      const uppgift = await läs()
      if (uppgift.version > före.version) return uppgift
      await page.waitForTimeout(100)
    }
    throw new Error('Uppgiften sparades inte')
  }
  await page.goto(bas + '/uppgifter?vy=paminnelser', { waitUntil: 'networkidle' })
  await page.fill('#ny-uppgift', titel)
  await page.press('#ny-uppgift', 'Enter')
  await page.waitForSelector(rad + '.vald')
  id = await page.getAttribute(rad, 'data-id')
  await spara(() => page.selectOption('#uppgift-upprepning', 'vecka'))
  await spara(async () => {
    await page.fill('#uppgift-intervall', '2')
    await page.press('#uppgift-intervall', 'Tab')
  })
  const post = await spara(() => page.fill('#uppgift-slut', datum(15)))
  kolla('intervall och slutdatum sparas', post.upprepning.intervall === 2 && post.upprepning.slutDatum === datum(15))
  await page.goBack()
  await page.waitForSelector('#detalj-innehall', { state: 'hidden' })
  await page.goto(bas + '/uppgifter?vy=kommande', { waitUntil: 'networkidle' })
  kolla('påminnelse syns även utanför aktuell vy', /\(\d+\)/.test(await page.textContent(vy)))
  await page.click(vy)
  await page.waitForSelector(rad)
  await page.context().grantPermissions(['notifications'], { origin: bas })
  await page.click('#notiser')
  await page.waitForFunction(async () => {
    const registrering = await navigator.serviceWorker.ready
    return (await registrering.getNotifications()).some(n => n.title === 'ting · Uppgifter')
  }, null, { timeout: 5000 })
  await page.click('#notiser')
  kolla('webbläsarnotisen kan slås på och av', await page.textContent('#notiser') === 'Slå på notiser')
  const klar = await spara(() => page.click(rad + ' .uppgift-kryss'))
  await page.waitForSelector(rad, { state: 'detached' })
  const nästa = (await (await page.request.get(api + klar.nastaId)).json()).uppgift
  kolla('varannan vecka skapar rätt nästa förekomst', nästa.forfaller === datum(14))
  await page.click(ångra)
  await page.waitForSelector(rad)
  kolla('ångra tar tillbaka den nya förekomsten', (await page.request.get(api + klar.nastaId)).status() === 404)
  await page.click(rad + ' .uppgift-kropp')
  const taBort = async () => {
    await page.click('#uppgift-ta-bort')
    await page.click('#bekraftelsedialog button[value="ok"]')
    await page.waitForSelector(rad, { state: 'detached' })
  }
  await taBort()
  await page.click(ångra)
  await page.waitForSelector(rad)
  const åter = (await (await page.request.get(api + post.id)).json()).uppgift
  kolla('ångra borttagning bevarar id och serie', åter.titel === titel && !åter.klar && åter.upprepning.intervall === 2)
  await page.click(rad + ' .uppgift-kropp')
  await taBort()
}
