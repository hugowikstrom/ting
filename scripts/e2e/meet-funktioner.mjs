// Kontroller för funktionerna från varv claude-3 i Meet: val av enheter,
// talarvy med fästa rutor, talkö och omröstningar. Anropas från
// scripts/e2e-meet.mjs. Chrome måste startas med två låtsaskameror
// (--use-fake-device-for-media-stream=device-count=2).

const SPÅRA = () => {
  window.samtal = []
  window.RTCPeerConnection = class extends RTCPeerConnection {
    constructor(...args) {
      super(...args)
      window.samtal.push(this)
    }
  }
}

async function gåMed(page, bas, rumId) {
  await page.goto(`${bas}/meet?rum=${rumId}`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.querySelector('#lobby-video').videoWidth > 0)
  await page.click('#lobby-ga-med')
  await page.waitForSelector('#rum:not([hidden])')
}

const vänta = (page, funktion, arg = null, timeout = 8000) =>
  page.waitForFunction(funktion, arg, { timeout }).then(() => true, () => false)

function allaSerAlla(sidor, antal) {
  return Promise.all(sidor.map(({ page }) => vänta(page, (n) =>
    document.querySelector('#deltagarantal').textContent === String(n) &&
    [...document.querySelectorAll('.video-tile video')].filter((v) => v.videoWidth > 0).length === n,
  antal, 20_000))).then((svar) => svar.every(Boolean))
}

// Den egna rutans klient-id, för att kunna peka ut den hos de andra.
const egetId = (page) => page.evaluate(() =>
  [...document.querySelectorAll('.video-tile')].find((t) => t.textContent.includes('Du ('))?.dataset.klient)

async function rörSigBilden(page, klientId) {
  return page.evaluate(async (id) => {
    const video = document.querySelector(`.video-tile[data-klient="${id}"] video`)
    if (!video?.videoWidth) return false
    const före = video.currentTime
    await new Promise((klar) => setTimeout(klar, 900))
    return video.currentTime > före
  }, klientId)
}

export async function körFunktionskontroller({ e2e, server, sidaFör }) {
  const anna = await sidaFör('anna')
  const hugo = await sidaFör('hugo')
  const flik = await sidaFör('hugo')
  for (const { page } of [anna, hugo, flik]) await page.addInitScript(SPÅRA)

  await hugo.page.goto(`${server.bas}/meet`, { waitUntil: 'networkidle' })
  const rum = await hugo.page.evaluate(async () => {
    const svar = await fetch('/api/moten', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ namn: 'Planering vecka 52' }),
    })
    return (await svar.json()).rum
  })

  // --- Enheter i lobbyn ------------------------------------------------
  await anna.page.goto(`${server.bas}/meet?rum=${rum.id}`, { waitUntil: 'networkidle' })
  await anna.page.waitForFunction(() => document.querySelector('#lobby-video').videoWidth > 0)
  await anna.page.waitForFunction(() => document.querySelectorAll('#lobby-enhet-mikrofon option').length >= 2)
  const lobbyval = await anna.page.evaluate(() =>
    [...document.querySelectorAll('#lobby-enheter .enhetsval-rad')].map((rad) => ({
      etikett: rad.querySelector('span').textContent,
      antal: rad.querySelectorAll('option').length,
      dold: rad.hidden,
    })))
  e2e.kolla('lobbyn listar mikrofoner, kameror och högtalare',
    lobbyval.length === 3 && lobbyval.every((rad) => !rad.dold && rad.antal >= 2) &&
    lobbyval.map((rad) => rad.etikett).join() === 'Mikrofon,Kamera,Högtalare', JSON.stringify(lobbyval))

  const andraMikrofon = await anna.page.evaluate(() =>
    [...document.querySelectorAll('#lobby-enhet-mikrofon option')].find((o) => o.textContent.endsWith('2')).value)
  await anna.page.selectOption('#lobby-enhet-mikrofon', andraMikrofon)
  e2e.kolla('förhandsvisningen byter till den valda mikrofonen', await vänta(anna.page, (id) =>
    document.querySelector('#lobby-video').srcObject?.getAudioTracks()[0]?.getSettings().deviceId === id &&
    document.querySelector('#lobby-video').videoWidth > 0, andraMikrofon))
  e2e.kolla('valet av mikrofon sparas i webbläsaren', await anna.page.evaluate((id) =>
    JSON.parse(localStorage.getItem('ting-meet-enheter')).mikrofon === id, andraMikrofon))
  await anna.page.reload({ waitUntil: 'networkidle' })
  e2e.kolla('den sparade mikrofonen väljs igen efter omladdning', await vänta(anna.page, (id) =>
    document.querySelector('#lobby-video').srcObject?.getAudioTracks()[0]?.getSettings().deviceId === id &&
    document.querySelector('#lobby-enhet-mikrofon').value === id, andraMikrofon))
  await anna.page.click('#lobby-ga-med')
  await anna.page.waitForSelector('#rum:not([hidden])')

  await gåMed(hugo.page, server.bas, rum.id)
  await gåMed(flik.page, server.bas, rum.id)
  const alla = [anna, hugo, flik]
  e2e.kolla('tre deltagare ser varandra före enhetsbytena', await allaSerAlla(alla, 3))
  const annaId = await egetId(anna.page)
  const flikId = await egetId(flik.page)
  const hugoId = await egetId(hugo.page)

  // --- Byte av enhet mitt i mötet -------------------------------------
  await anna.page.click('#kontroll-enheter')
  await anna.page.waitForSelector('#enhetsdialog[open]')
  e2e.kolla('enhetsdialogen visar mikrofonen som används', await anna.page.evaluate((id) =>
    document.querySelector('#rum-enhet-mikrofon').value === id, andraMikrofon))
  const andraKamera = await anna.page.evaluate(() =>
    [...document.querySelectorAll('#rum-enhet-kamera option')].find((o) => !o.selected).value)
  await anna.page.selectOption('#rum-enhet-kamera', andraKamera)
  e2e.kolla('kameran byts mitt i mötet', await vänta(anna.page, (id) => {
    const egen = [...document.querySelectorAll('.video-tile')].find((t) => t.textContent.includes('Du ('))
    const spår = egen.querySelector('video').srcObject?.getVideoTracks()[0]
    return spår?.getSettings().deviceId === id && spår.readyState === 'live' &&
      document.querySelector('#rum-enhet-kamera').value === id &&
      window.samtal.every((pc) => pc.getSenders().some((s) => s.track === spår))
  }, andraKamera))
  e2e.kolla('de andra får bild från den nya kameran', await rörSigBilden(hugo.page, annaId))

  const förstaMikrofon = await anna.page.evaluate((nu) =>
    [...document.querySelectorAll('#rum-enhet-mikrofon option')].find((o) => o.value !== nu && o.value !== 'default').value,
  andraMikrofon)
  await anna.page.selectOption('#rum-enhet-mikrofon', förstaMikrofon)
  e2e.kolla('mikrofonen byts mitt i mötet', await vänta(anna.page, (id) =>
    window.samtal.every((pc) => {
      const spår = pc.getSenders().find((s) => s.track?.kind === 'audio')?.track
      return spår?.getSettings().deviceId === id && spår.readyState === 'live'
    }) && document.querySelector('#rum-enhet-mikrofon').value === id, förstaMikrofon))

  const högtalare = await anna.page.evaluate(() =>
    [...document.querySelectorAll('#rum-enhet-hogtalare option')].find((o) => o.value !== 'default').value)
  await anna.page.selectOption('#rum-enhet-hogtalare', högtalare)
  e2e.kolla('högtalaren byts för alla deltagares ljud', await vänta(anna.page, (id) =>
    [...document.querySelectorAll('.video-tile')].filter((t) => !t.textContent.includes('Du ('))
      .every((t) => t.querySelector('video').sinkId === id), högtalare))
  const rader = await anna.page.evaluate(() => {
    const anslutningar = window.samtal.filter((pc) => pc.signalingState !== 'closed')
    return { antal: anslutningar.length, rader: anslutningar.map((pc) => pc.getTransceivers().length) }
  })
  e2e.kolla('enhetsbyten öppnar inga nya anslutningar eller mediarader',
    rader.antal === 2 && rader.rader.every((n) => n === 2), JSON.stringify(rader))
  await e2e.taSkarmbild(anna.page, 'e2e-meet-enheter')
  await anna.page.keyboard.press('Escape')
  e2e.kolla('Escape stänger enhetsdialogen och fokus går tillbaka till knappen', await anna.page.evaluate(() =>
    !document.querySelector('#enhetsdialog').open && document.activeElement.id === 'kontroll-enheter'))

  // En kamera som dras ur: spåret tar slut och mötet byter till en som finns.
  await anna.page.evaluate(() => {
    const egen = [...document.querySelectorAll('.video-tile')].find((t) => t.textContent.includes('Du ('))
    const spår = egen.querySelector('video').srcObject.getVideoTracks()[0]
    spår.stop()
    spår.dispatchEvent(new Event('ended'))
  })
  e2e.kolla('en urkopplad kamera ersätts av en annan och användaren får besked', await vänta(anna.page, () => {
    const egen = [...document.querySelectorAll('.video-tile')].find((t) => t.textContent.includes('Du ('))
    const spår = egen.querySelector('video').srcObject?.getVideoTracks()[0]
    return spår?.readyState === 'live' && document.querySelector('#besked').textContent.includes('Kameran kopplades från')
  }))
  e2e.kolla('bilden fortsätter hos de andra efter bytet', await rörSigBilden(hugo.page, annaId))

  // --- Vem talar, talarvy och fästa rutor ------------------------------
  // Låtsasmikrofonen piper. Hugos två flikar tystas, så bara Anna hörs.
  await hugo.page.click('#kontroll-mikrofon')
  await flik.page.click('#kontroll-mikrofon')
  e2e.kolla('den som hörs markeras med ram och ordet Talar', await vänta(hugo.page, (id) => {
    const ruta = document.querySelector(`.video-tile[data-klient="${id}"]`)
    return ruta.classList.contains('talar') && ruta.querySelector('.video-medie').textContent.includes('Talar')
  }, annaId, 10_000))
  // Markeringen ligger kvar en knapp sekund efter det sista ljudet.
  e2e.kolla('en tystad deltagare markeras inte som talare', await vänta(hugo.page, (id) => {
    const ruta = document.querySelector(`.video-tile[data-klient="${id}"]`)
    return !ruta.classList.contains('talar') && ruta.querySelector('.video-medie').textContent === 'Mikrofon av'
  }, flikId, 4000) && await hugo.page.evaluate(async (id) => {
    const ruta = document.querySelector(`.video-tile[data-klient="${id}"]`)
    for (let i = 0; i < 10; i++) {
      await new Promise((klar) => setTimeout(klar, 200))
      if (ruta.classList.contains('talar')) return false
    }
    return true
  }, flikId))

  await hugo.page.click('#vy-talare')
  e2e.kolla('talarvyn visar den som talar stort', await vänta(hugo.page, (id) =>
    document.querySelector('#vy-talare').ariaPressed === 'true' &&
    document.querySelector('#videorutnat').classList.contains('layout-fokus') &&
    document.querySelector('.video-tile.fokuserad')?.dataset.klient === id, annaId, 10_000))
  const mått = await hugo.page.evaluate(() => {
    const stor = document.querySelector('.video-tile.fokuserad').getBoundingClientRect()
    const små = [...document.querySelectorAll('.video-tile:not(.fokuserad)')].map((t) => t.getBoundingClientRect())
    return { stor: stor.width * stor.height, störstaLilla: Math.max(...små.map((r) => r.width * r.height)), antal: små.length }
  })
  e2e.kolla('den stora rutan är klart större än de andra',
    mått.antal === 2 && mått.stor > mått.störstaLilla * 4, JSON.stringify(mått))
  await e2e.taSkarmbild(hugo.page, 'e2e-meet-talarvy')

  // Anna tystnar och den andra fliken börjar höras: vyn följer med.
  await anna.page.click('#kontroll-mikrofon')
  await flik.page.click('#kontroll-mikrofon')
  e2e.kolla('talarvyn byter när någon annan tar över', await vänta(hugo.page, (id) =>
    document.querySelector('.video-tile.fokuserad')?.dataset.klient === id, flikId, 12_000))

  // Skärmdelning går före den som talar.
  await anna.page.click('#kontroll-skarm')
  e2e.kolla('den som delar skärm visas stort i talarvyn', await vänta(hugo.page, (id) =>
    document.querySelector('.video-tile.fokuserad')?.dataset.klient === id, annaId, 10_000))
  await anna.page.click('#kontroll-skarm')

  // En fäst ruta går före både delning och talare.
  await hugo.page.locator(`.video-tile[data-klient="${hugoId}"] .video-fast`).focus()
  await hugo.page.keyboard.press('Space')
  e2e.kolla('en fäst ruta ligger kvar oavsett vem som talar', await hugo.page.evaluate(async (id) => {
    await new Promise((klar) => setTimeout(klar, 1500))
    const ruta = document.querySelector('.video-tile.fokuserad')
    return ruta?.dataset.klient === id && ruta.querySelector('.video-fast').textContent === 'Lossa' &&
      document.activeElement === ruta.querySelector('.video-fast')
  }, hugoId))
  await hugo.page.keyboard.press('Space')
  e2e.kolla('talarvyn sparas till nästa möte', await hugo.page.evaluate(() =>
    localStorage.getItem('ting-meet-vy') === 'talare'))
  await hugo.page.click('#vy-talare')
  e2e.kolla('rutnätet kommer tillbaka när talarvyn stängs av', await hugo.page.evaluate(() =>
    !document.querySelector('#videorutnat').classList.contains('layout-fokus') &&
    document.querySelector('#vy-talare').ariaPressed === 'false'))

  // --- Talkö -------------------------------------------------------------
  await anna.page.click('#kontroll-hand')
  await vänta(hugo.page, () => document.querySelector('#deltagarlista').textContent.includes('Handen uppe'))
  await flik.page.click('#kontroll-hand')
  e2e.kolla('talkön visar vem som bad om ordet först', await vänta(hugo.page, ([a, f]) => {
    const rader = [...document.querySelectorAll('#deltagarlista .deltagare-rad')].map((r) => r.textContent)
    return rader[0]?.includes('Anna') && rader[0].includes('plats 1') && rader[1]?.includes('plats 2') &&
      document.querySelector(`.video-tile[data-klient="${a}"] .video-hand`)?.textContent === '✋ 1' &&
      document.querySelector(`.video-tile[data-klient="${f}"] .video-hand`)?.textContent === '✋ 2'
  }, [annaId, flikId]))
  await anna.page.click('#kontroll-hand')
  e2e.kolla('kön flyttar fram när den första sänker handen', await vänta(hugo.page, (f) =>
    document.querySelector(`.video-tile[data-klient="${f}"] .video-hand`)?.textContent === '✋' &&
    !document.querySelector('#deltagarlista').textContent.includes('plats'), flikId))
  await flik.page.click('#kontroll-hand')

  // --- Omröstningar ---------------------------------------------------------
  await hugo.page.click('#kontroll-omrostning')
  await hugo.page.waitForSelector('#omrostningssektion:not([hidden])')
  await hugo.page.click('#ny-omrostning')
  await hugo.page.click('.omrostning-starta')
  e2e.kolla('en omröstning utan fråga stoppas med en förklaring',
    (await hugo.page.textContent('#omrostningsfel')) === 'Skriv en fråga.' &&
    await hugo.page.evaluate(() => document.activeElement.name === 'fraga'))
  const fråga = 'När ses vi nästa gång? <b>Åäö</b> 🌿'
  await hugo.page.fill('#omrostningsform [name=fraga]', fråga)
  await hugo.page.fill('#omrostningsform [aria-label="Alternativ 1"]', 'Tisdag')
  await hugo.page.click('.omrostning-starta')
  e2e.kolla('ett enda alternativ räcker inte',
    (await hugo.page.textContent('#omrostningsfel')) === 'Ange minst två alternativ.')
  await hugo.page.fill('#omrostningsform [aria-label="Alternativ 2"]', 'Onsdag')
  await hugo.page.click('[data-fler]')
  await hugo.page.keyboard.type('Torsdag förmiddag')
  await hugo.page.keyboard.press('Enter')
  e2e.kolla('omröstningen startar och formuläret stängs', await vänta(hugo.page, (text) =>
    document.querySelector('.omrostning-fraga')?.textContent === text &&
    document.querySelector('#omrostningsform').hidden &&
    document.querySelectorAll('.omrostning-rad').length === 3 &&
    document.activeElement.id === 'ny-omrostning', fråga))

  e2e.kolla('övriga får besked och ser att en röst väntar', await vänta(anna.page, () =>
    document.querySelector('#besked').textContent.includes('Ny omröstning') &&
    document.querySelector('#kontroll-omrostning').textContent === 'Omröstning (1)'))
  await anna.page.click('#besked button')
  await anna.page.waitForSelector('#omrostningssektion:not([hidden])')
  // Rösta med tangentbordet.
  await anna.page.locator('.omrostning-rad input').nth(1).focus()
  await anna.page.keyboard.press('Space')
  e2e.kolla('rösten räknas och markeras med text hos den som röstade', await vänta(anna.page, () => {
    const rad = document.querySelectorAll('.omrostning-rad')[1]
    return rad.classList.contains('min') && rad.textContent.includes('1 röst · 100 % · din röst') &&
      document.activeElement === rad.querySelector('input') &&
      document.querySelector('#kontroll-omrostning').textContent === 'Omröstning'
  }))
  e2e.kolla('de andra ser antalet men inte vem som röstade', await vänta(hugo.page, () => {
    const rad = document.querySelectorAll('.omrostning-rad')[1]
    return rad.textContent.includes('1 röst · 100 %') && !rad.textContent.includes('din röst') &&
      document.querySelector('.omrostning-meta').textContent.includes('1 röstande')
  }))

  // Samma konto i två flikar har en röst.
  await flik.page.click('#kontroll-omrostning')
  await flik.page.locator('.omrostning-rad input').first().check()
  await vänta(hugo.page, () => document.querySelectorAll('.omrostning-rad')[0].classList.contains('min'))
  await hugo.page.locator('.omrostning-rad input').nth(2).check()
  e2e.kolla('ett konto i två flikar har en enda röst som följer med', await vänta(flik.page, () => {
    const rader = [...document.querySelectorAll('.omrostning-rad')]
    return rader[2].classList.contains('min') && !rader[0].classList.contains('min') &&
      rader[0].textContent.includes('0 röster') &&
      document.querySelector('.omrostning-meta').textContent.includes('2 röstande')
  }))

  // Ändra och ta tillbaka en röst.
  await anna.page.locator('.omrostning-rad input').nth(2).check()
  e2e.kolla('en röst går att ändra', await vänta(hugo.page, () =>
    document.querySelectorAll('.omrostning-rad')[2].textContent.includes('2 röster · 100 %')))
  await anna.page.click('[data-atgard="tillbaka"]')
  e2e.kolla('en röst går att ta tillbaka', await vänta(hugo.page, () =>
    document.querySelector('.omrostning-meta').textContent.includes('1 röstande')))
  await anna.page.locator('.omrostning-rad input').nth(1).check()
  await vänta(hugo.page, () => document.querySelector('.omrostning-meta').textContent.includes('2 röstande'))

  // En deltagare som laddar om får tillbaka omröstningen med sin röst.
  await gåMed(anna.page, server.bas, rum.id)
  await anna.page.click('#kontroll-omrostning')
  e2e.kolla('omröstningen och den egna rösten finns kvar efter omladdning', await vänta(anna.page, () =>
    document.querySelectorAll('.omrostning-rad')[1]?.classList.contains('min')))
  e2e.kolla('bara den som startade omröstningen eller värden kan avsluta den',
    await anna.page.locator('[data-atgard="avsluta"]').count() === 0 &&
    await hugo.page.locator('[data-atgard="avsluta"]').count() === 1)

  // Temamatris: panelen, rösten och dialogen i alla teman, lägen och bredder.
  const teman = await anna.page.evaluate(() => Object.keys(window.tingTeman))
  for (const width of [1280, 390]) {
    await anna.page.setViewportSize({ width, height: 844 })
    for (const colorScheme of ['light', 'dark']) {
      await anna.page.emulateMedia({ colorScheme })
      for (const tema of teman) {
        await anna.page.evaluate((id) => window.valjTema(id), tema)
        await anna.page.click('#kontroll-enheter')
        await anna.page.waitForFunction(() =>
          document.querySelector('#enhetsdialog').open &&
          document.querySelectorAll('#rum-enhet-mikrofon option').length >= 2)
        const läge = await anna.page.evaluate(() => {
          const panel = document.querySelector('#rum-panel')
          const min = document.querySelector('.omrostning-rad.min')
          const ruta = min.getBoundingClientRect()
          const kontrast = (nod) => {
            const färg = (text) => text.match(/[\d.]+/g).slice(0, 3).map(Number)
            const ljus = ([r, g, b]) => {
              const k = [r, g, b].map((v) => {
                const s = v / 255
                return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
              })
              return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]
            }
            // Kortens yta är panelens mörka ton med en svag ljus slöja.
            const text = ljus(färg(getComputedStyle(nod).color))
            const yta = ljus(färg(getComputedStyle(panel).backgroundColor))
            return (Math.max(text, yta) + 0.05) / (Math.min(text, yta) + 0.05)
          }
          const dialog = document.querySelector('#enhetsdialog')
          const fält = [...dialog.querySelectorAll('select')].map((s) => s.getBoundingClientRect())
          const dialogruta = dialog.getBoundingClientRect()
          return {
            panel: panel.scrollWidth <= panel.clientWidth,
            sidan: document.documentElement.scrollWidth <= innerWidth,
            synlig: ruta.width > 100 && ruta.height > 20,
            ord: min.textContent.includes('din röst'),
            ram: getComputedStyle(min).borderTopWidth === '2px',
            kontrast: Math.min(kontrast(min.querySelector('.omrostning-text')), kontrast(min.querySelector('.omrostning-antal')),
              kontrast(document.querySelector('.omrostning-meta'))),
            dialog: fält.length === 3 &&
              fält.every((r) => r.width >= 120 && r.left >= dialogruta.left && r.right <= dialogruta.right + 0.5),
            tryckyta: innerWidth > 640 || [...document.querySelectorAll('.omrostning-knappar button, #ny-omrostning, #enheter-stang')]
              .every((knapp) => knapp.getBoundingClientRect().height >= 44),
          }
        })
        if (tema === 'svartvit' && colorScheme === 'light') {
          await e2e.taSkarmbild(anna.page, `e2e-meet-enheter-svartvit-${width}`)
        }
        await anna.page.keyboard.press('Escape')
        await anna.page.waitForFunction(() => !document.querySelector('#enhetsdialog').open)
        e2e.kolla(`omröstning och enheter ryms och går att läsa i ${tema} ${width} ${colorScheme}`,
          läge.panel && läge.sidan && läge.synlig && läge.ord && läge.ram && läge.kontrast >= 4.5 &&
          läge.dialog && läge.tryckyta, JSON.stringify(läge))
        if (tema === 'svartvit' && colorScheme === 'light') {
          await e2e.taSkarmbild(anna.page, `e2e-meet-omrostning-svartvit-${width}`)
        }
      }
    }
  }
  await anna.page.evaluate(() => window.valjTema('ting'))
  await anna.page.emulateMedia({ colorScheme: 'light' })

  // Talarvy och fäst knapp på telefonbredd.
  await anna.page.click('#vy-talare')
  e2e.kolla('talarvyn ryms på 390 px och fästknappen går att träffa', await vänta(anna.page, () => {
    const rutnät = document.querySelector('#videorutnat')
    const knapp = document.querySelector('.video-tile.fokuserad .video-fast')
    if (!knapp || !rutnät.classList.contains('layout-fokus')) return false
    const ruta = knapp.getBoundingClientRect()
    const stor = knapp.closest('.video-tile').getBoundingClientRect()
    const små = [...document.querySelectorAll('.video-tile:not(.fokuserad)')].map((t) => t.getBoundingClientRect())
    const ram = rutnät.getBoundingClientRect()
    // Hela raden med små rutor ska synas utan att rulla.
    return rutnät.scrollWidth <= rutnät.clientWidth && ruta.width >= 44 && ruta.height >= 44 &&
      stor.width > 300 && små.length === 2 && små.every((r) => r.bottom <= ram.bottom + 1 && r.top >= stor.bottom)
  }))
  await e2e.taSkarmbild(anna.page, 'e2e-meet-talarvy-390')
  await anna.page.click('#vy-talare')
  await anna.page.setViewportSize({ width: 1280, height: 800 })

  // Avsluta: resultatet hamnar i chatten och följer med i anteckningarna.
  await hugo.page.click('[data-atgard="avsluta"]')
  e2e.kolla('en avslutad omröstning visar resultatet utan röstknappar', await vänta(anna.page, () => {
    const kort = document.querySelector('.omrostning')
    return kort.classList.contains('avslutad') && !kort.querySelector('input') &&
      kort.querySelector('.omrostning-meta').textContent.startsWith('Avslutad') &&
      [...kort.querySelectorAll('.omrostning-rad')].filter((r) => r.textContent.includes('flest röster')).length === 2
  }))
  await anna.page.click('#visa-chatt')
  e2e.kolla('resultatet skrivs i chatten', await vänta(anna.page, (text) =>
    document.querySelector('#chattlista').textContent.includes(
      `Omröstning: ${text} — Tisdag: 0, Onsdag: 1, Torsdag förmiddag: 1 (2 röstande)`), fråga))

  // Flerval.
  await anna.page.click('#ny-omrostning')
  await anna.page.fill('#omrostningsform [name=fraga]', 'Vad tar vi upp?')
  await anna.page.fill('#omrostningsform [aria-label="Alternativ 1"]', 'Budget')
  await anna.page.fill('#omrostningsform [aria-label="Alternativ 2"]', 'Lokaler')
  await anna.page.check('#omrostningsform [name=flerval]')
  await anna.page.click('.omrostning-starta')
  await anna.page.waitForSelector('.omrostning:not(.avslutad) input[type=checkbox]')
  await anna.page.locator('.omrostning:not(.avslutad) input').nth(0).check()
  await anna.page.locator('.omrostning:not(.avslutad) input').nth(1).check()
  e2e.kolla('flerval räknar båda valen från samma person', await vänta(hugo.page, () => {
    const kort = document.querySelector('.omrostning:not(.avslutad)')
    return kort?.querySelector('.omrostning-meta').textContent.includes('1 röstande · flera val') &&
      [...kort.querySelectorAll('.omrostning-rad')].every((r) => r.textContent.includes('1 röst · 100 %'))
  }))
  e2e.kolla('värden kan avsluta en omröstning som någon annan startade',
    await hugo.page.locator('.omrostning:not(.avslutad) [data-atgard="avsluta"]').count() === 1)

  // Lämna: nästa möte börjar utan gamla omröstningar.
  await anna.page.click('#kontroll-lamna')
  await anna.page.click('#bekraftelsedialog button[value="ok"]')
  await anna.page.waitForSelector('#lobby:not([hidden])')
  e2e.kolla('omröstningar följer inte med ut ur mötet', await anna.page.evaluate(() =>
    !document.querySelector('.omrostning') && document.querySelector('#omrostningssektion').hidden &&
    document.querySelector('#kontroll-omrostning').textContent === 'Omröstning'))
}
