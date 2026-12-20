// Kontroller för fel som korsgranskningen i varv claude-3 hittade i Meet.
// Anropas från scripts/e2e-meet.mjs med egna flikar och ett eget rum.

const UTAN_ENHETER = () => {
  navigator.mediaDevices.getUserMedia = async () => {
    throw new DOMException('Ingen enhet', 'NotFoundError')
  }
}

const SPÅRA = () => {
  window.samtal = []
  window.RTCPeerConnection = class extends RTCPeerConnection {
    constructor(...args) {
      super(...args)
      window.samtal.push(this)
    }
  }
  window.mötesströmmar = []
  window.EventSource = class extends EventSource {
    constructor(url) {
      super(url)
      window.mötesströmmar.push(this)
    }
  }
}

async function skapaRum(page, bas, namn) {
  await page.goto(`${bas}/meet`, { waitUntil: 'networkidle' })
  return page.evaluate(async (rumsnamn) => {
    const svar = await fetch('/api/moten', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ namn: rumsnamn }),
    })
    return (await svar.json()).rum
  }, namn)
}

function levandeVideo(page, antal) {
  return page.waitForFunction((n) =>
    [...document.querySelectorAll('.video-tile video')].filter((v) => v.videoWidth > 0).length >= n,
  antal, { timeout: 15_000 }).then(() => true, () => false)
}

export async function körFelkontroller({ e2e, server, sidaFör }) {
  const värd = await sidaFör('hugo')
  const gäst = await sidaFör('anna')
  await värd.page.addInitScript(SPÅRA)
  await gäst.page.addInitScript(SPÅRA)
  await gäst.page.addInitScript(UTAN_ENHETER)

  const rum = await skapaRum(värd.page, server.bas, 'Korsgranskning')
  await värd.page.goto(`${server.bas}/meet?rum=${rum.id}`, { waitUntil: 'networkidle' })
  await värd.page.waitForFunction(() => document.querySelector('#lobby-video').videoWidth > 0)
  await värd.page.click('#lobby-ga-med')
  await värd.page.waitForSelector('#rum:not([hidden])')
  await värd.page.click('#visa-chatt')
  await värd.page.fill('#chattfalt', 'Skrivet före insläppet <b>🌿</b>')
  await värd.page.press('#chattfalt', 'Enter')
  await värd.page.waitForSelector('.chatt-meddelande')

  // Gästen saknar kamera och mikrofon och går via väntrummet.
  await gäst.page.goto(`${server.bas}/meet?rum=${rum.id}`, { waitUntil: 'networkidle' })
  await gäst.page.click('#lobby-ga-med')
  await gäst.page.waitForSelector('#vantrum-overlay:visible')
  e2e.kolla('den som väntar ser inte chatten', await gäst.page.evaluate(async (id) => {
    const svar = await (await fetch(`/api/moten/${id}`)).text()
    return !svar.includes('Skrivet före') && !document.body.textContent.includes('Skrivet före')
  }, rum.id))

  e2e.kolla('väntrummet visar bara det som går att göra före insläppet', await gäst.page.evaluate(() => {
    const syns = (väljare) => document.querySelector(väljare).getClientRects().length > 0
    return !syns('#kontroll-skarm') && !syns('#kontroll-hand') && !syns('#kontroll-omrostning') &&
      !syns('#visa-chatt') && !syns('#rum-panel') && syns('#kontroll-lamna') && syns('#kontroll-enheter') &&
      document.querySelector('#vantrum-overlay').getAttribute('role') === 'status'
  }))

  // Värden laddar om: gästen ska fortfarande vänta, inte släppas in av sig själv.
  await värd.page.reload({ waitUntil: 'networkidle' })
  await värd.page.waitForFunction(() => document.querySelector('#lobby-video').videoWidth > 0)
  e2e.kolla('gästen väntar kvar medan värden laddar om', await gäst.page.isVisible('#vantrum-overlay'))
  await värd.page.click('#lobby-ga-med')
  await värd.page.waitForSelector('#vantandelista button', { timeout: 5000 }).catch(() => {})
  e2e.kolla('värden ser den väntande efter omladdningen',
    await värd.page.locator('#vantandelista button').count() === 2)
  await värd.page.click('#vantandelista button:first-of-type').catch(() => {})
  await gäst.page.waitForSelector('#vantrum-overlay', { state: 'hidden' })
  await gäst.page.waitForFunction(() => document.querySelector('#deltagarantal').textContent === '2')

  e2e.kolla('efter insläppet finns mötets kontroller tillbaka', await gäst.page.evaluate(() =>
    ['#kontroll-skarm', '#kontroll-hand', '#kontroll-omrostning', '#visa-chatt', '#rum-panel']
      .every((väljare) => document.querySelector(väljare).getClientRects().length > 0)))
  await gäst.page.click('#visa-chatt')
  e2e.kolla('den insläppta ser chatten som skrevs före insläppet',
    await gäst.page.waitForFunction(() =>
      document.querySelector('#chattlista').textContent.includes('Skrivet före insläppet <b>🌿</b>'),
    null, { timeout: 3000 }).then(() => true, () => false))

  // Utan enheter ska ingen tro att mikrofonen eller kameran är på.
  e2e.kolla('utan enheter visas mikrofon och kamera som av hos de andra',
    await värd.page.waitForFunction(() => {
      const rad = [...document.querySelectorAll('.deltagare-rad')].find((r) => r.textContent.includes('Anna'))
      return rad?.textContent.includes('Mikrofon av') && rad.textContent.includes('Kamera av')
    }, null, { timeout: 3000 }).then(() => true, () => false))
  e2e.kolla('utan enheter är knapparna för mikrofon och kamera inte intryckta',
    await gäst.page.evaluate(() =>
      document.querySelector('#kontroll-mikrofon').ariaPressed === 'false' &&
      document.querySelector('#kontroll-kamera').ariaPressed === 'false'))

  // Skärmdelning utan kamera: varje ny delning ska återanvända samma sändare.
  for (let varv = 0; varv < 4; varv++) {
    await gäst.page.click('#kontroll-skarm')
    await gäst.page.waitForFunction(() =>
      document.querySelector('#kontroll-skarm').textContent === 'Stoppa delning')
    if (varv === 0) {
      e2e.kolla('skärmen når fram från en deltagare utan kamera', await levandeVideo(värd.page, 2))
    }
    await gäst.page.click('#kontroll-skarm')
    await gäst.page.waitForFunction(() =>
      document.querySelector('#kontroll-skarm').textContent === 'Dela skärm')
  }
  await gäst.page.click('#kontroll-skarm')
  await gäst.page.waitForFunction(() =>
    document.querySelector('#kontroll-skarm').textContent === 'Stoppa delning')
  await värd.page.waitForTimeout(500)
  const mediarader = await värd.page.evaluate(() =>
    window.samtal.filter((pc) => pc.signalingState !== 'closed').map((pc) => pc.getTransceivers().length))
  e2e.kolla('upprepad skärmdelning lägger inte till nya mediarader', mediarader.every((n) => n <= 2),
    JSON.stringify(mediarader))
  e2e.kolla('femte delningen ger fortfarande bild', await levandeVideo(värd.page, 2))
  await gäst.page.click('#kontroll-skarm')

  // Händelseströmmen stängs för gott (t.ex. ett 502 från en mellanhand).
  // Sidan ska öppna en ny i stället för att stå kvar på "Återansluter…".
  await gäst.page.evaluate(() => {
    const ström = window.mötesströmmar.at(-1)
    ström.close()
    ström.onerror?.(new Event('error'))
  })
  e2e.kolla('en stängd händelseström öppnas igen', await gäst.page.waitForFunction(() =>
    window.mötesströmmar.length >= 2 && window.mötesströmmar.at(-1).readyState === 1 &&
    document.querySelector('#rum-status').textContent === 'Uppkopplad' &&
    document.querySelector('#deltagarantal').textContent === '2',
  null, { timeout: 12_000 }).then(() => true, () => false))
  e2e.kolla('återanslutningen kräver inget nytt insläpp', await gäst.page.isHidden('#vantrum-overlay'))
  e2e.kolla('bilden kommer tillbaka efter återanslutningen', await levandeVideo(gäst.page, 1))
  e2e.kolla('värden har en enda öppen anslutning efter gästens återanslutning',
    await värd.page.waitForFunction(() =>
      window.samtal.filter((pc) => pc.connectionState !== 'closed').length === 1 &&
      document.querySelector('#deltagarantal').textContent === '2',
    null, { timeout: 8000 }).then(() => true, () => false))

  // Rutorna ska gå att fästa med tangentbordet, inte bara med musklick.
  const fäst = värd.page.locator('.video-tile .video-fast').last()
  e2e.kolla('varje videoruta har en knapp för att fästa den', await fäst.count() === 1)
  if (await fäst.count()) {
    await fäst.focus()
    await värd.page.keyboard.press('Enter')
    e2e.kolla('Enter på knappen fäster rutan', await värd.page.evaluate(() =>
      document.querySelector('.video-tile.fokuserad .video-fast')?.ariaPressed === 'true'))
    await värd.page.keyboard.press('Enter')
    e2e.kolla('Enter igen lossar den', await värd.page.evaluate(() =>
      !document.querySelector('.video-tile.fokuserad')))
  }

  return { värd, gäst, rum }
}
