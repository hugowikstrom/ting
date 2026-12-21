// E2E för bokningslänkar: ägaren skapar en bokningstyp i Kalender, en
// besökare utan konto öppnar den publika länken i en EGEN webbläsarkontext,
// bokar en tid, ser att den hamnar i ägarens kalender, bokar om och avbokar.
//
// Servern startas med riktig inloggning (inte testläget), annars skulle den
// oinloggade kontexten ändå bli inloggad på loopback och provet vore
// meningslöst.

import {
  loggaInKonto,
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

function två(tal) {
  return String(tal).padStart(2, '0')
}

function omDagar(antal) {
  const datum = new Date()
  datum.setDate(datum.getDate() + antal)
  return `${datum.getFullYear()}-${två(datum.getMonth() + 1)}-${två(datum.getDate())}`
}

async function somÄgare(bas, kaka, stig, valjanden = {}) {
  const svar = await fetch(`${bas}${stig}`, {
    ...valjanden,
    headers: { 'content-type': 'application/json', cookie: `${kaka.name}=${kaka.value}`, ...valjanden.headers },
  })
  let data = null
  try {
    data = svar.status === 204 ? null : await svar.json()
  } catch {
    data = null
  }
  return { svar, data }
}

// En stängd <dialog> är inte synlig, så waitForSelector duger inte: vänta
// på att open-flaggan försvinner.
async function stängDialog(page, väljare) {
  await page.waitForFunction((v) => !document.querySelector(v)?.open, väljare)
}

// Bläddra gruppvyn till ett visst datum. Varje klick ritar om asynkront,
// så vänta på att den ritade dagen stämmer innan nästa klick.
async function bläddraTill(page, datum) {
  for (let steg = 0; steg < 15; steg += 1) {
    const nu = await page.getAttribute('#gruppvy', 'data-datum')
    if (nu === datum) return
    if (nu === null) {
      await page.waitForTimeout(200)
      continue
    }
    await page.click('#gruppvy-nasta')
    await page.waitForFunction(
      (d) => document.querySelector('#gruppvy')?.dataset.datum !== d, nu, { timeout: 5000 })
  }
  throw new Error(`Gruppvyn nådde aldrig ${datum}`)
}

// Öppna alla veckodagar 08:00–17:00 i tidsrutnätet i dialogen.
async function öppnaAllaDagar(page, prefix) {
  for (let dag = 1; dag <= 7; dag += 1) {
    const kryss = page.locator(`#${prefix}-dag-${dag}`)
    if (!(await kryss.isChecked())) await kryss.check()
    await page.fill(`#${prefix}-fran-${dag}-1`, '08:00')
    await page.fill(`#${prefix}-till-${dag}-1`, '17:00')
    await page.fill(`#${prefix}-fran-${dag}-2`, '')
    await page.fill(`#${prefix}-till-${dag}-2`, '')
  }
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-bokning-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir, { inloggning: 'konto' })
  const inloggning = await loggaInKonto(server.bas)
  if (!inloggning.konto) throw new Error('Kunde inte logga in testkontot')
  const { page } = await e2e.nySida(browser, { konto: inloggning.konto })

  // En egen kontext utan kaka: det är besökaren utanför ting.
  const { page: publik } = await e2e.nySida(browser)

  const dag = omDagar(3)
  try {
    // Ett möte som absolut inte får synas på den publika sidan.
    const hemlig = await somÄgare(server.bas, inloggning.konto, '/api/kalender', {
      method: 'POST',
      body: JSON.stringify({
        titel: 'Hemlig läkartid',
        startDatum: dag,
        startTid: '09:00',
        slutDatum: dag,
        slutTid: '10:00',
        plats: 'Onkologen',
        beskrivning: 'Känslig anteckning',
      }),
    })
    e2e.kolla('förberedelse: ett privat möte finns i kalendern', hemlig.svar.status === 201)

    // --- Ägaren skapar en bokningstyp i Kalender ------------------------
    await page.goto(`${server.bas}/kalender`, { waitUntil: 'networkidle' })
    await page.click('#bokningslankar-knapp')
    await page.waitForSelector('#bokningar-dialog[open]')
    // Listan fylls efter ett anrop; vänta på att den är ritad.
    await page.waitForFunction(
      () => document.querySelector('#bokningslista')?.textContent.trim().length > 0)
    e2e.kolla('bokningsdialogen har ett tomt läge',
      (await page.textContent('#bokningslista')).includes('ingen bokningslänk'))

    await page.click('#ny-bokningstyp')
    await page.waitForSelector('#bokningstyp-dialog[open]')
    await page.fill('#bokningstyp-namn', 'Samtal 30')
    await page.fill('#bokningstyp-beskrivning', 'Ett kort samtal.')
    await page.selectOption('#bokningstyp-langd', '30')
    await page.fill('#bokningstyp-framforhallning', '0')
    await page.fill('#bokningstyp-horisont', '30')
    await page.fill('#bokningstyp-paus', '0')
    await öppnaAllaDagar(page, 'bokningstyp')
    await page.click('#bokningstyp-spara')
    await page.waitForSelector('.bokningsrad-lank')
    const länk = (await page.textContent('.bokningsrad-lank')).trim()
    e2e.kolla('bokningstypen fick en delbar länk', /\/boka\/[0-9a-f-]{36}$/.test(länk), länk)
    e2e.kolla('listan visar längden', (await page.textContent('.bokningsrad-fakta')).includes('30 min'))

    // --- Besökaren utan konto ------------------------------------------
    // Först: den kontexten är verkligen utloggad.
    await publik.goto(`${server.bas}/kalender`, { waitUntil: 'networkidle' })
    e2e.kolla('den andra kontexten är inte inloggad',
      new URL(publik.url()).pathname.startsWith('/inloggning'), publik.url())

    await publik.goto(länk, { waitUntil: 'networkidle' })
    await publik.waitForSelector('#valj:not([hidden])')
    e2e.kolla('den publika sidan visar bokningstypen',
      (await publik.textContent('#titel')) === 'Samtal 30')
    e2e.kolla('den publika sidan namnger värden',
      (await publik.textContent('#vardar')).includes('Test Hugo'))

    const sidtext = await publik.content()
    for (const hemlighet of ['Hemlig läkartid', 'Onkologen', 'Känslig anteckning', 'skapadAv', 'upptagen']) {
      e2e.kolla(`den publika sidan läcker inte "${hemlighet}"`, !sidtext.includes(hemlighet))
    }

    // Välj den dag vi lagt det hemliga mötet på och kontrollera att 09:00
    // saknas men 10:00 finns — ledigheten syns, aldrig orsaken.
    await publik.click(`.boka-dag[data-datum="${dag}"]`)
    await publik.waitForSelector('#tider-ram:not([hidden])')
    const tider = await publik.locator('.boka-tid').allTextContents()
    e2e.kolla('den upptagna tiden erbjuds inte', !tider.includes('09:00'), tider.join(','))
    e2e.kolla('tiden efter mötet erbjuds', tider.includes('10:00'), tider.join(','))

    await publik.click('.boka-tid[data-tid="10:00"]')
    await publik.waitForSelector('#uppgifter-ram:not([hidden])')
    await publik.fill('#namn', 'Kim Extern')
    await publik.fill('#epost', 'kim@example.net')
    await publik.fill('#meddelande', 'Vill prata om offerten.')
    await publik.click('#bekrafta')
    await publik.waitForSelector('#klart:not([hidden])')
    e2e.kolla('besökaren får en bekräftelse',
      (await publik.textContent('#klart-rubrik')) === 'Tiden är bokad')
    e2e.kolla('bekräftelsen erbjuder en ics-fil',
      await publik.locator('#ics:not([hidden])').count() === 1)
    const bokningsLänk = publik.url()
    e2e.kolla('bekräftelsens länk bär nyckeln i fragmentet',
      /\/boka\/bokning\/[0-9a-f-]{36}#[\w-]{20,}$/.test(bokningsLänk))

    // --- Mötet ligger i ägarens kalender -------------------------------
    await page.goto(`${server.bas}/kalender?vy=dag&datum=${dag}`, { waitUntil: 'networkidle' })
    const kalender = await somÄgare(server.bas, inloggning.konto, `/api/kalender?fran=${dag}&till=${dag}`)
    const bokat = kalender.data.handelser.find((h) => h.startTid === '10:00')
    e2e.kolla('bokningen ligger i ägarens kalender', Boolean(bokat))
    e2e.kolla('mötet bär den som bokat', bokat?.titel === 'Samtal 30 — Kim Extern', bokat?.titel)
    e2e.kolla('mötet slutar efter 30 minuter', bokat?.slutTid === '10:30', bokat?.slutTid)

    await page.click('#bokningslankar-knapp')
    await page.waitForSelector('#bokningar-dialog[open]')
    await page.locator('.bokningsrad', { hasText: 'Samtal 30' })
      .getByRole('button', { name: 'Bokningar' }).click()
    await page.waitForSelector('#bokningar-lista-dialog[open]')
    await page.waitForSelector('#bokningar-lista .bokningsrad')
    const bokningstext = await page.textContent('#bokningar-lista')
    e2e.kolla('ägaren ser vem som bokat', bokningstext.includes('Kim Extern'))
    e2e.kolla('ägaren ser e-postadressen', bokningstext.includes('kim@example.net'))

    // --- Boka om -------------------------------------------------------
    await publik.click('#boka-om')
    await publik.waitForSelector('#valj:not([hidden])')
    await publik.click(`.boka-dag[data-datum="${dag}"]`)
    await publik.waitForSelector('.boka-tid[data-tid="13:00"]')
    await publik.click('.boka-tid[data-tid="13:00"]')
    await publik.waitForSelector('#uppgifter-ram:not([hidden])')
    await publik.click('#bekrafta')
    await publik.waitForSelector('#klart:not([hidden])')
    e2e.kolla('besökaren får besked om ombokningen',
      (await publik.textContent('#klart-rubrik')) === 'Tiden är ombokad')

    const efterOmbokning = await somÄgare(server.bas, inloggning.konto, `/api/kalender?fran=${dag}&till=${dag}`)
    const flyttat = efterOmbokning.data.handelser.filter((h) => h.titel.includes('Kim Extern'))
    e2e.kolla('mötet finns bara en gång efter ombokningen', flyttat.length === 1, String(flyttat.length))
    e2e.kolla('mötet har flyttats till den nya tiden', flyttat[0]?.startTid === '13:00', flyttat[0]?.startTid)

    // --- Avboka --------------------------------------------------------
    await publik.click('#avboka')
    await publik.waitForSelector('#klart-rubrik')
    await publik.waitForFunction(
      () => document.querySelector('#klart-rubrik').textContent === 'Bokningen är avbokad')
    e2e.kolla('besökaren får besked om avbokningen',
      (await publik.textContent('#klart-text')).includes('borttaget ur kalendern'))
    e2e.kolla('avbokningen döljer knapparna',
      await publik.locator('#avboka:not([hidden])').count() === 0)

    const efterAvbokning = await somÄgare(server.bas, inloggning.konto, `/api/kalender?fran=${dag}&till=${dag}`)
    e2e.kolla('mötet är borta ur kalendern',
      !efterAvbokning.data.handelser.some((h) => h.titel.includes('Kim Extern')))

    // Länken går att öppna igen och visar att bokningen är avbokad.
    await publik.goto(bokningsLänk, { waitUntil: 'networkidle' })
    await publik.waitForSelector('#klart:not([hidden])')
    e2e.kolla('den sparade länken visar att bokningen är avbokad',
      (await publik.textContent('#klart-rubrik')) === 'Bokningen är avbokad')

    // Fel nyckel ger ingenting. Bara fragmentet ändras, och det laddar inte
    // om sidan av sig självt — därför en uttrycklig omladdning.
    await publik.goto(bokningsLänk.replace(/#.*$/, '#' + 'x'.repeat(43)))
    await publik.reload({ waitUntil: 'networkidle' })
    await publik.waitForSelector('#fel:not([hidden])')
    e2e.kolla('fel nyckel öppnar inte bokningen',
      (await publik.textContent('#fel-rubrik')).includes('hittades inte'))

    // --- Arbetsgrupper och flera resurser --------------------------------
    await provaArbetsgrupper(page, publik, server, inloggning, browser)

    // --- Avstängd länk ---------------------------------------------------
    await page.goto(`${server.bas}/kalender`, { waitUntil: 'networkidle' })
    await page.click('#bokningslankar-knapp')
    await page.waitForSelector('#bokningar-dialog[open]')
    const samtalsrad = page.locator('.bokningsrad', { hasText: 'Samtal 30' })
    await samtalsrad.getByRole('button', { name: 'Stäng av' }).click()
    await samtalsrad.getByRole('button', { name: 'Slå på' }).waitFor()
    await publik.goto(länk, { waitUntil: 'networkidle' })
    await publik.waitForSelector('#fel:not([hidden])')
    e2e.kolla('en avstängd länk går inte att boka',
      (await publik.textContent('#fel-rubrik')).includes('avstängd'))

    // --- Mobil och mörkt läge --------------------------------------------
    await page.goto(`${server.bas}/kalender`, { waitUntil: 'networkidle' })
    await page.click('#bokningslankar-knapp')
    await page.waitForSelector('#bokningar-dialog[open]')
    const samtalsradIgen = page.locator('.bokningsrad', { hasText: 'Samtal 30' })
    await samtalsradIgen.getByRole('button', { name: 'Slå på' }).click()
    await samtalsradIgen.getByRole('button', { name: 'Stäng av' }).waitFor()

    for (const [bredd, colorScheme, tema] of [[390, 'dark', 'svartvit'], [1280, 'light', 'candy']]) {
      await publik.setViewportSize({ width: bredd, height: 844 })
      await publik.emulateMedia({ colorScheme })
      await publik.goto(länk, { waitUntil: 'networkidle' })
      await publik.evaluate((id) => window.valjTema?.(id), tema)
      await publik.waitForSelector('#valj:not([hidden]), #fel:not([hidden])')
      await publik.waitForSelector('.boka-tid')
      const bredder = await publik.evaluate(() => ({
        kort: document.querySelector('.boka-kort').getBoundingClientRect().width,
        fönster: document.documentElement.clientWidth,
      }))
      e2e.kolla(`bokningssidan ryms vid ${bredd} px i ${tema}`,
        bredder.kort <= bredder.fönster + 1, JSON.stringify(bredder))
      await e2e.taSkarmbild(publik, `e2e-bokning-${bredd}-${colorScheme}`)
    }

    // De två negativa stegen — fel bokningsnyckel och en avstängd länk —
    // ger med flit 404 och 410, och webbläsaren loggar dem som resursfel.
    const oväntade = e2e.sidfel.filter(
      (rad) => !/status of (404|410)/.test(rad))
    e2e.kolla('inga oväntade sidfel', oväntade.length === 0, oväntade.join(' | '))
  } finally {
    e2e.sammanfatta()
    await e2e.stäng(browser, server, dataDir)
  }
}

async function provaArbetsgrupper(page, publik, server, inloggning, browser) {
  // Anna loggar in i en egen kontext och svarar själv på inbjudan.
  const annaKonto = await loggaInKonto(server.bas, 'test-anna@example.org')
  const { page: anna } = await e2e.nySida(browser, { konto: annaKonto.konto })

  await page.goto(`${server.bas}/kalender`, { waitUntil: 'networkidle' })
  await page.click('#arbetsgrupper-knapp')
  await page.waitForSelector('#arbetsgrupper-dialog[open]')
  await page.click('#ny-arbetsgrupp')
  await page.waitForSelector('#arbetsgrupp-dialog[open]')
  await page.fill('#arbetsgrupp-namn', 'Kontoret')
  const annaId = await page.evaluate(async () => {
    const svar = await fetch('/api/anvandare')
    const data = await svar.json()
    return data.anvandare.find((p) => p.epost === 'test-anna@example.org').id
  })
  await page.check(`[data-medlem="${annaId}"]`)
  await page.click('#arbetsgrupp-spara')
  await page.waitForSelector('.gruppkort')
  const grupptext = await page.textContent('.gruppkort')
  e2e.kolla('arbetsgruppen visar den inbjudna som inbjuden', grupptext.includes('inbjuden'))

  // Innan Anna svarat går hon inte att lägga som resurs.
  await page.click('#arbetsgrupper-dialog [data-stang-dialog]')
  await stängDialog(page, '#arbetsgrupper-dialog')
  await page.click('#bokningslankar-knapp')
  await page.waitForSelector('#bokningar-dialog[open]')
  await page.click('#ny-bokningstyp')
  await page.waitForSelector('#bokningstyp-dialog[open]')
  e2e.kolla('en inbjuden som inte svarat går inte att välja som resurs',
    (await page.textContent('#bokningstyp-resurser')).includes('Ingen har gjort sig bokningsbar'))
  await page.click('#bokningstyp-dialog [data-stang-dialog]')
  await stängDialog(page, '#bokningstyp-dialog')
  await page.click('#bokningar-dialog [data-stang-dialog]')
  await stängDialog(page, '#bokningar-dialog')

  // Anna går med, delar inte detaljer, men gör sig bokningsbar.
  const annaDag = omDagar(4)
  await anna.goto(`${server.bas}/kalender`, { waitUntil: 'networkidle' })
  await anna.evaluate(async (datum) => {
    await fetch('/api/kalender', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        titel: 'Annas hemliga möte',
        startDatum: datum,
        startTid: '09:00',
        slutDatum: datum,
        slutTid: '10:00',
      }),
    })
  }, annaDag)
  await anna.click('#arbetsgrupper-knapp')
  await anna.waitForSelector('#arbetsgrupper-dialog[open]')
  await anna.click('[data-ga-med]')
  await anna.waitForSelector('[data-bokningsbar]')
  await anna.check('[data-bokningsbar]')
  await anna.waitForTimeout(400)
  await anna.check('#profil-bokningsbar')
  await anna.fill('#profil-framforhallning', '0')
  for (let dag = 1; dag <= 7; dag += 1) {
    const kryss = anna.locator(`#profil-dag-${dag}`)
    if (!(await kryss.isChecked())) await kryss.check()
    await anna.fill(`#profil-fran-${dag}-1`, '08:00')
    await anna.fill(`#profil-till-${dag}-1`, '17:00')
  }
  await anna.click('#profil-spara')
  await anna.waitForTimeout(500)

  // Ägarens gruppvy visar Annas tid som upptagen, utan titel.
  await page.goto(`${server.bas}/kalender`, { waitUntil: 'networkidle' })
  await page.click('#arbetsgrupper-knapp')
  await page.waitForSelector('.gruppkort')
  await page.click('[data-gruppvy]')
  await page.waitForSelector('#gruppvy-dialog[open]')
  await bläddraTill(page, annaDag)
  const annasKolumn = page.locator('.gruppvy-kolumn', { hasText: 'Test Anna' })
  e2e.kolla('gruppvyn visar en kolumn för varje medlem',
    (await page.locator('.gruppvy-kolumn').count()) === 2)
  const annasBlock = annasKolumn.locator('.gruppvy-block')
  e2e.kolla('Annas upptagna tid syns i gruppvyn', (await annasBlock.count()) >= 1)
  e2e.kolla('Annas mötestitel syns inte för andra',
    !(await page.textContent('#gruppvy')).includes('Annas hemliga möte'))
  e2e.kolla('den upptagna tiden är markerad som upptagen',
    (await annasKolumn.locator('.gruppvy-block-upptagen').count()) >= 1)
  await page.click('#gruppvy-dialog [data-stang-dialog]')

  // Anna väljer själv att dela detaljer.
  await anna.goto(`${server.bas}/kalender`, { waitUntil: 'networkidle' })
  await anna.click('#arbetsgrupper-knapp')
  await anna.waitForSelector('[data-insyn]')
  await anna.check('[data-insyn]')
  await anna.waitForTimeout(500)

  await page.goto(`${server.bas}/kalender`, { waitUntil: 'networkidle' })
  await page.click('#arbetsgrupper-knapp')
  await page.waitForSelector('.gruppkort')
  await page.click('[data-gruppvy]')
  await page.waitForSelector('#gruppvy-dialog[open]')
  await bläddraTill(page, annaDag)
  e2e.kolla('efter Annas eget val syns titeln',
    (await page.textContent('#gruppvy')).includes('Annas hemliga möte'))
  await page.click('#gruppvy-dialog [data-stang-dialog]')

  // En bokningslänk med båda som resurs erbjuder bara gemensamma tider.
  await page.click('#arbetsgrupper-dialog [data-stang-dialog]')
  await stängDialog(page, '#arbetsgrupper-dialog')
  await page.click('#bokningslankar-knapp')
  await page.waitForSelector('#bokningar-dialog[open]')
  await page.click('#ny-bokningstyp')
  await page.waitForSelector('#bokningstyp-dialog[open]')
  await page.fill('#bokningstyp-namn', 'Tillsammans')
  await page.fill('#bokningstyp-framforhallning', '0')
  await page.fill('#bokningstyp-paus', '0')
  await öppnaAllaDagar(page, 'bokningstyp')
  await page.waitForSelector(`[data-resurs="${annaId}"]`)
  await page.check(`[data-resurs="${annaId}"]`)
  await page.click('#bokningstyp-spara')
  await page.waitForFunction(() => document.querySelectorAll('.bokningsrad').length === 2)
  const flerlänk = (await page.locator('.bokningsrad', { hasText: 'Tillsammans' })
    .locator('.bokningsrad-lank').textContent()).trim()
  e2e.kolla('en bokningslänk kan ha flera resurser', /\/boka\//.test(flerlänk), flerlänk)

  await publik.setViewportSize({ width: 1280, height: 800 })
  await publik.goto(flerlänk, { waitUntil: 'networkidle' })
  await publik.waitForSelector('#valj:not([hidden])')
  e2e.kolla('den publika sidan namnger båda värdarna',
    (await publik.textContent('#vardar')).includes('Test Anna'))
  await publik.click(`.boka-dag[data-datum="${annaDag}"]`)
  await publik.waitForSelector('#tider-ram:not([hidden])')
  const gemensamma = await publik.locator('.boka-tid').allTextContents()
  e2e.kolla('en tid där en av dem är upptagen erbjuds inte',
    !gemensamma.includes('09:00'), gemensamma.join(','))
  e2e.kolla('en tid där båda är lediga erbjuds',
    gemensamma.includes('10:00'), gemensamma.join(','))
  e2e.kolla('den publika sidan avslöjar inte vems kalender som stängde tiden',
    !(await publik.content()).includes('Annas hemliga möte'))

  await publik.click('.boka-tid[data-tid="10:00"]')
  await publik.waitForSelector('#uppgifter-ram:not([hidden])')
  await publik.fill('#namn', 'Robin Annan')
  await publik.fill('#epost', 'robin@example.net')
  await publik.click('#bekrafta')
  await publik.waitForSelector('#klart:not([hidden])')
  const gemensamBokning = await somÄgare(server.bas, inloggning.konto,
    `/api/kalender?fran=${annaDag}&till=${annaDag}`)
  const möte = gemensamBokning.data.handelser.find((h) => h.titel.includes('Robin Annan'))
  e2e.kolla('mötet hamnar hos båda', (möte?.deltagare ?? []).length === 2,
    JSON.stringify(möte?.deltagare?.map((d) => d.namn)))

  await publik.click('#avboka')
  await publik.waitForFunction(
    () => document.querySelector('#klart-rubrik').textContent === 'Bokningen är avbokad')
  const efter = await somÄgare(server.bas, inloggning.konto,
    `/api/kalender?fran=${annaDag}&till=${annaDag}`)
  e2e.kolla('avbokningen tar bort mötet hos alla',
    !efter.data.handelser.some((h) => h.titel.includes('Robin Annan')))
}

await main()
