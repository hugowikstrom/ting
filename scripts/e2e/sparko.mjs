// Fördröj första svaret även efter serverns liveavisering. Nästa ändring
// ska vara skyddad hela vägen tills också dess eget svar kommit fram.
export async function provaSparKö(page, e2e, stig) {
  const titel = await page.inputValue('#titel')
  const första = Promise.withResolvers()
  const andra = Promise.withResolvers()
  const kö = [första, andra]
  const sparar = req => req.method() === 'PUT' && req.url().endsWith(stig)
  const varnar = () => page.evaluate(() =>
    !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
  const fördröj = async rutt => {
    if (!sparar(rutt.request())) return rutt.continue()
    const grind = kö.shift()
    const response = await rutt.fetch()
    await grind.promise
    await rutt.fulfill({ response })
  }
  await page.context().route('**' + stig, fördröj)
  try {
    const start = page.context().waitForEvent('request', sparar)
    await page.fill('#titel', 'Åäö 🦉')
    await page.keyboard.press('Control+s')
    await start
    const nästa = page.context().waitForEvent('request', sparar)
    await page.fill('#titel', titel)
    await page.keyboard.press('Control+s')
    e2e.kolla('omladdning varnar under sparning', await varnar())
    await page.waitForTimeout(400)
    e2e.kolla('eget eko ger ingen konflikt', !await page.isVisible('#konflikt'))
    första.resolve()
    await nästa
    e2e.kolla('första svaret kvitterar inte hela kön',
      await varnar() && await page.textContent('#sparat') === 'Sparar…')
    const slut = page.context().waitForEvent('response', svar => sparar(svar.request()))
    andra.resolve()
    e2e.kolla('andra sparningen använder rätt version', (await slut).ok())
    await page.waitForFunction(() => document.querySelector('#sparat').textContent.startsWith('Sparat'))
    e2e.kolla('färdigsparad sida varnar inte', !await varnar())
  } finally {
    första.resolve()
    andra.resolve()
    await page.context().unroute('**' + stig, fördröj)
  }
}
