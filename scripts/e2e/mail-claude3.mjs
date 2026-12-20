// Varv claude-3: kontroller för fel som den oberoende läsningen av Mail
// hittade, och för de nya funktionerna. Anropas sist i scripts/e2e-mail.mjs.

const TEMAN = ['ting', 'strikt', 'candy', 'cartoon', 'google', 'microsoft', 'libreoffice', 'flower-power', '8-bit', 'svartvit']

// Proven ska inte bero på om en språkmodell råkar svara på den här datorn:
// förslagen i läsaren ersätts med ett tomt svar, och inkommande e-post
// ställs på manuellt så att servern inte ber om förslag i bakgrunden.
export async function stubbaAI(kontext) {
  await kontext.route('**/api/mail/tradar/*/forslag', (route) => route.fulfill({
    json: { forslag: { forId: null, sammanfattning: '', forslag: [], auto: { svara: false, text: '', skal: '' } } },
  }))
}

export async function manuellEpost(page) {
  await page.evaluate(async () => fetch('/api/mail/inkorg/installningar', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kanaler: { epost: { lage: 'manuellt' } } }),
  }))
}

async function skapa(page, kropp) {
  return page.evaluate(async (data) => {
    const svar = await fetch('/api/mail/meddelanden', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    })
    return (await svar.json()).meddelande
  }, kropp)
}

async function trådar(page, mapp) {
  return page.evaluate(async (namn) =>
    (await (await fetch(`/api/mail/tradar?mapp=${namn}`)).json()).tradar, mapp)
}

async function tråd(page, id) {
  return page.evaluate(async (trad) =>
    (await (await fetch(`/api/mail/tradar/${trad}`)).json()).meddelanden, id)
}

async function öppnaMapp(page, mapp) {
  await page.click(`.mapp-rad[data-mapp="${mapp}"]`)
  await page.waitForFunction((namn) =>
    document.querySelector(`.mapp-rad[data-mapp="${namn}"]`)?.classList.contains('aktiv') &&
    !document.querySelector('#mail-lista-rader .tillstand-laddar'), mapp)
}

async function öppnaRad(page, text) {
  await page.click(`.mail-rad:has-text("${text}") .mail-rad-knapp`)
  await page.waitForSelector('.lasare-amne')
}

async function stängSkriv(page) {
  if (await page.isVisible('#skriv-panel')) {
    await page.click('#skriv-stang')
    await page.waitForSelector('#skriv-panel', { state: 'hidden' })
  }
}

// --- Fel -------------------------------------------------------------------

async function fel({ e2e, page, bas }) {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${bas}/mail`, { waitUntil: 'networkidle' })
  await page.evaluate(() => window.valjTema('ting'))
  await manuellEpost(page)
  await page.fill('#mail-sok', '')

  // Radbrytningar som skrivs med Enter ska finnas kvar i det skickade brevet.
  await page.click('#skriv-knapp')
  await page.waitForSelector('#skriv-panel:not([hidden])')
  await page.fill('#skriv-till input', 'rader@example.com')
  await page.press('#skriv-till input', 'Enter')
  await page.fill('#skriv-amne', 'Flera rader')
  await page.click('#skriv-text')
  await page.keyboard.type('Rad ett')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Rad två & <tre>')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Rad fyra')
  await page.click('#skriv-skicka')
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })
  await öppnaMapp(page, 'skickat')
  await öppnaRad(page, 'Flera rader')
  const visat = await page.evaluate(() => document.querySelector('.meddelande-text').innerText.trim())
  e2e.kolla('radbrytningar med Enter finns kvar i det skickade brevet',
    visat === 'Rad ett\nRad två & <tre>\n\nRad fyra', JSON.stringify(visat))
  const utdrag = (await trådar(page, 'skickat')).find((rad) => rad.amne === 'Flera rader')?.snippet
  e2e.kolla('utdraget håller isär raderna och visar tecknen',
    utdrag === 'Rad ett Rad två & <tre> Rad fyra', JSON.stringify(utdrag))

  // Text utifrån med vinkelparenteser visas ordagrant och körs aldrig.
  await page.evaluate(async () => {
    await fetch('/api/mail/inkommande', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kanal: 'epost',
        fran: { namn: 'Kund Vinkel', epost: 'kund@example.com' },
        amne: 'Vinklar',
        text: 'Skriv till Lisa <lisa@example.com> om x<y.\n<img src=x onerror="window.kördes=1">Slut',
      }),
    })
  })
  await öppnaMapp(page, 'inkorg')
  await öppnaRad(page, 'Vinklar')
  const vinklar = await page.textContent('.meddelande-text')
  e2e.kolla('inkommande text mellan < och > visas ordagrant',
    vinklar.includes('<lisa@example.com>') && vinklar.includes('x<y') && vinklar.includes('<img src=x'), vinklar)
  e2e.kolla('inkommande text blir aldrig element eller skript',
    await page.evaluate(() => !document.querySelector('.meddelande-text img') && window.kördes === undefined))

  // Svara på en tråd där det senaste brevet är mitt eget går till motparten.
  const jag = await page.evaluate(async () => (await (await fetch('/api/autentisering/jag')).json()).anvandare)
  const eget = await skapa(page, { amne: 'Eget sist', text: 'Från mig', till: ['motpart@example.com'], kopia: ['kopia@example.com'] })
  await page.evaluate(async (brev) => fetch(`/api/mail/meddelanden/${brev.id}/skicka`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version: brev.version }),
  }), eget)
  await öppnaMapp(page, 'skickat')
  await öppnaRad(page, 'Eget sist')
  await page.click('#mail-svara-knapp')
  await page.waitForSelector('#skriv-panel:not([hidden])')
  const till = await page.locator('#skriv-till .personchip').allTextContents()
  e2e.kolla('svar på mitt eget brev går till mottagaren, inte till mig',
    till.length === 1 && till[0].includes('motpart@example.com') && !till[0].includes(jag.namn), till.join(', '))
  await page.click('#skriv-släng')
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })
  await öppnaRad(page, 'Eget sist')
  await page.click('.lasare-atgarder button:has-text("Svara alla")')
  await page.waitForSelector('#skriv-panel:not([hidden])')
  const allaTill = (await page.locator('#skriv-till .personchip').allTextContents()).join(' ')
  const allaKopia = (await page.locator('#skriv-kopia .personchip').allTextContents()).join(' ')
  e2e.kolla('Svara alla på mitt eget brev behåller mottagare och kopia',
    allaTill.includes('motpart@example.com') && allaKopia.includes('kopia@example.com') && !allaTill.includes(jag.epost),
    `${allaTill} | ${allaKopia}`)
  await page.click('#skriv-släng')
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })

  // Stjärnan i listan ska gå att ta bort även när ett äldre brev bär den.
  const första = await skapa(page, { amne: 'Stjärntråd', text: 'ett', till: ['a@example.com'], mapp: 'inkorg', las: true })
  await page.evaluate(async (id) => fetch(`/api/mail/meddelanden/${id}/stjarna`, { method: 'POST' }), första.id)
  await skapa(page, { typ: 'svar', svarTill: första.id, text: 'två', till: ['a@example.com'], mapp: 'inkorg', las: true })
  await öppnaMapp(page, 'inkorg')
  const stjärna = page.locator('.mail-rad:has-text("Stjärntråd") .mail-stjarna')
  e2e.kolla('tråden visar stjärnan från det äldre brevet', (await stjärna.textContent()) === '★')
  await stjärna.click()
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.mail-rad')].find((rad) => rad.textContent.includes('Stjärntråd'))
      ?.querySelector('.mail-stjarna')?.getAttribute('aria-pressed') === 'false', null, { timeout: 5000 }).catch(() => {})
  e2e.kolla('ett klick på stjärnan i listan tar bort den',
    (await page.locator('.mail-rad:has-text("Stjärntråd") .mail-stjarna').textContent()) === '☆' &&
    !(await trådar(page, 'stjarna')).some((rad) => rad.amne.includes('Stjärntråd')))

  // Många trådar: listan ska stå kvar där man var och inte ritas om i onödan.
  await page.evaluate(async () => {
    for (let i = 0; i < 150; i++) {
      await fetch('/api/mail/inkommande', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kanal: 'epost', fran: { namn: `Avsändare ${i}`, epost: `p${i}@example.com` }, amne: `Massbrev ${i}`, text: `Brev nummer ${i}` }),
      })
    }
  })
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('.mail-rad')
  for (const antal of [100, 150]) {
    await page.click('.mail-fler')
    await page.waitForFunction(n => document.querySelectorAll('.mail-rad').length === n, antal)
  }
  const rad = page.locator('.mail-rad:has-text("Massbrev 20")').first()
  await rad.scrollIntoViewIfNeeded()
  const före = await page.evaluate(() => document.querySelector('#mail-lista').scrollTop)
  await page.evaluate(() => {
    window.listanTömdes = 0
    new MutationObserver(() => {
      if (!document.querySelector('.mail-rad')) window.listanTömdes += 1
    }).observe(document.querySelector('#mail-lista-rader'), { childList: true })
  })
  await rad.locator('.mail-rad-knapp').click()
  await page.waitForSelector('.lasare-amne')
  await page.waitForFunction(() => !document.querySelector('.mail-rad.vald')?.classList.contains('olast'))
  const efter = await page.evaluate(() => ({
    rullning: document.querySelector('#mail-lista').scrollTop,
    tömd: window.listanTömdes,
    synlig: (() => {
      const ruta = document.querySelector('.mail-rad.vald')?.getBoundingClientRect()
      return Boolean(ruta) && ruta.top >= 0 && ruta.bottom <= innerHeight
    })(),
  }))
  e2e.kolla('listan står kvar där man var när en tråd öppnas',
    före > 500 && Math.abs(efter.rullning - före) < 5 && efter.synlig && efter.tömd === 0,
    `före ${före}, efter ${JSON.stringify(efter)}`)

  await page.evaluate(() => {
    document.activeElement?.blur()
    window.förstaRaden = document.querySelector('.mail-rad')
  })
  await page.keyboard.press('j')
  await page.keyboard.press('j')
  await page.keyboard.press('k')
  e2e.kolla('j och k flyttar markeringen utan att rita om listan', await page.evaluate(() =>
    window.förstaRaden === document.querySelector('.mail-rad') &&
    [...document.querySelectorAll('.mail-rad')].findIndex((rad) => rad.classList.contains('fokus')) === 0))

  // Lång tråd: lästa brev fälls ihop och läsaren står vid det första olästa.
  const start = await skapa(page, { amne: 'Lång tråd', text: 'Brev 0', till: ['a@example.com'], mapp: 'inkorg', las: true })
  let förra = start
  for (let i = 1; i <= 30; i++) {
    förra = await skapa(page, {
      typ: 'svar', svarTill: förra.id, text: `Brev ${i}<br>${'Lorem ipsum dolor sit amet. '.repeat(15)}`,
      till: ['a@example.com'], mapp: 'inkorg', las: i < 29,
    })
  }
  await page.fill('#mail-sok', 'Lång tråd')
  await page.waitForFunction(() => document.querySelectorAll('.mail-rad').length === 1)
  await öppnaRad(page, 'Lång tråd')
  await page.waitForFunction(() => document.querySelectorAll('.meddelande').length === 31)
  const lång = await page.evaluate(() => {
    const läsare = document.querySelector('#mail-lasare').getBoundingClientRect()
    const alla = [...document.querySelectorAll('.meddelande')]
    const ruta = alla[29].getBoundingClientRect()
    return {
      hopfällda: alla.filter((brev) => brev.classList.contains('hopfalld')).length,
      öppna: alla.map((brev, index) => (brev.classList.contains('hopfalld') ? null : index)).filter((index) => index !== null),
      förstaOlästaSynlig: ruta.top >= läsare.top - 2 && ruta.top < läsare.bottom - 40,
    }
  })
  e2e.kolla('i en lång tråd fälls lästa brev ihop och olästa står öppna',
    lång.hopfällda === 28 && lång.öppna.join() === '0,29,30', JSON.stringify(lång))
  e2e.kolla('en lång tråd öppnas vid det första olästa brevet', lång.förstaOlästaSynlig, JSON.stringify(lång))
  await page.click('.meddelande.hopfalld >> nth=3')
  e2e.kolla('ett hopfällt brev öppnas med ett klick och med tangentbordet',
    await page.evaluate(() => !document.querySelectorAll('.meddelande')[4].classList.contains('hopfalld')))
  await page.focus('.meddelande.hopfalld .meddelande-huvud')
  await page.keyboard.press('Enter')
  e2e.kolla('Enter öppnar ett hopfällt brev',
    await page.evaluate(() => !document.querySelectorAll('.meddelande')[1].classList.contains('hopfalld')))
  await page.fill('#mail-sok', '')
  await page.click('.mail-fler')
  await page.waitForFunction(() => document.querySelectorAll('.mail-rad').length > 50)
}

// Saneringen provas i en egen flik: Chrome skriver en CSP-varning i konsolen
// för varje händelseattribut den läser, också när inget körs, och den
// varningen ska inte räknas som ett sidfel i resten av provet.
async function sanering({ e2e, browser, bas }) {
  const kontext = await browser.newContext()
  await stubbaAI(kontext)
  const page = await kontext.newPage()
  page.on('pageerror', (orsak) => e2e.sidfel.push(orsak.message))
  try {
    await page.goto(`${bas}/mail`, { waitUntil: 'networkidle' })
  // Saneringen: blockelement blir rader, skript och stil i svg läcker inte.
    const sanerat = await page.evaluate(async () => {
      const { saneraHtml } = await import('/kontor/html-sanitering.js')
      return {
        relativa: saneraHtml('<a href="../kalender/../drive">Drive</a><a>Utan</a><a href="">Tom</a>'),
        block: saneraHtml('<div>ett</div><div>två</div><h2>Rubrik</h2><table><tr><td>a</td><td>b</td></tr><tr><td>c</td></tr></table><blockquote>citat</blockquote>slut'),
        svg: saneraHtml('före<svg><script>alert(1)</script><style>p{color:red}</style></svg><STYLE>x{}</STYLE>efter'),
        kördes: (saneraHtml('<img src=x onerror="window.kördes=1"><svg onload="window.kördes=1"></svg><details open ontoggle="window.kördes=1">x</details>'), await new Promise((klar) => setTimeout(klar, 200)), window.kördes),
        länkar: saneraHtml('<a href="javascript:alert(1)">a</a><a href=" JaVaScRiPt:alert(1)">b</a><a href="data:text/html,x">c</a><a href="https://example.com/" onclick="x()" style="x">d</a><form action="/x"><input name="a"><button>Skicka</button></form><iframe src="https://example.com"></iframe>'),
      }
    })
    e2e.kolla('relativa länkar får den kontrollerade adressen och tomma länkar förblir tomma',
      sanerat.relativa === `<a href="${bas}/drive" rel="noopener noreferrer" target="_blank">Drive</a><a>Utan</a><a>Tom</a>`, sanerat.relativa)
    e2e.kolla('blockelement i ett brev blir egna rader',
      sanerat.block === 'ett<br>två<br>Rubrik<br>a b<br>c<br>citat<br>slut', sanerat.block)
    e2e.kolla('skript och stil inuti svg visas inte som text', sanerat.svg === 'föreefter', sanerat.svg)
    e2e.kolla('farliga länkar, formulär och ramar tas bort',
      sanerat.länkar === '<a>a</a><a>b</a><a>c</a><a href="https://example.com/" rel="noopener noreferrer" target="_blank">d</a><br>Skicka' &&
      sanerat.kördes === undefined,
      sanerat.länkar)
  } finally {
    await kontext.close()
  }
}

// Datum och klockslag i läsaren ska följa läsarens tidszon, inte UTC.
async function tidszon({ e2e, browser, bas }) {
  const kontext = await browser.newContext({ viewport: { width: 1280, height: 800 }, timezoneId: 'Europe/Stockholm', locale: 'sv-SE' })
  await stubbaAI(kontext)
  const page = await kontext.newPage()
  page.on('pageerror', (orsak) => e2e.sidfel.push(orsak.message))
  try {
    await page.goto(`${bas}/mail`, { waitUntil: 'networkidle' })
    await skapa(page, { amne: 'Midnattsbrev', text: 'Sent', till: ['a@example.com'], mapp: 'inkorg', datum: '2026-06-10T22:30:00.000Z' })
    await page.fill('#mail-sok', 'Midnattsbrev')
    await page.waitForFunction(() => document.querySelectorAll('.mail-rad').length === 1)
    e2e.kolla('listan visar lokalt datum', (await page.textContent('.mail-tid')).includes('11 juni'),
      await page.textContent('.mail-tid'))
    await öppnaRad(page, 'Midnattsbrev')
    const meta = await page.textContent('.meddelande-meta')
    e2e.kolla('läsaren visar lokalt datum och klockslag för ett brev strax efter midnatt',
      meta.includes('11 juni') && meta.includes('00:30'), meta)
    await page.click('#mail-svara-knapp')
    await page.waitForSelector('#skriv-panel:not([hidden])')
    const citat = await page.evaluate(() => document.querySelector('#skriv-text').innerText)
    e2e.kolla('citatet i svaret anger lokalt datum', citat.includes('11 juni') && citat.includes('00:30'), citat)
    await page.click('#skriv-släng')
  } finally {
    await kontext.close()
  }
}

// --- Nya funktioner --------------------------------------------------------

async function ångra({ e2e, page }) {
  await page.fill('#mail-sok', '')
  await öppnaMapp(page, 'inkorg')
  await page.click('#skriv-knapp')
  await page.waitForSelector('#skriv-panel:not([hidden])')
  await page.fill('#skriv-till input', 'angra@example.com')
  await page.press('#skriv-till input', 'Enter')
  await page.fill('#skriv-amne', 'Ångra mig')
  await page.click('#skriv-text')
  await page.keyboard.type('För tidigt skickat')
  await page.click('#skriv-skicka')
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })
  await page.waitForSelector('#besked button')
  e2e.kolla('beskedet efter sändning erbjuder Ångra',
    (await page.textContent('#besked')).includes('skickades') && (await page.textContent('#besked button')) === 'Ångra')
  e2e.kolla('efter sändning står man kvar i mappen man var i',
    await page.evaluate(() => document.querySelector('.mapp-rad[data-mapp="inkorg"]').classList.contains('aktiv')))
  e2e.kolla('brevet ligger i Skickat direkt', (await trådar(page, 'skickat')).some((rad) => rad.amne === 'Ångra mig'))
  await page.click('#besked button')
  await page.waitForSelector('#skriv-panel:not([hidden])')
  e2e.kolla('Ångra öppnar brevet igen med mottagare, ämne och text',
    (await page.inputValue('#skriv-amne')) === 'Ångra mig' &&
    (await page.textContent('#skriv-text')).includes('För tidigt skickat') &&
    (await page.locator('#skriv-till .personchip').allTextContents()).join().includes('angra@example.com'))
  e2e.kolla('det ångrade brevet är borta ur Skickat och ligger som utkast',
    !(await trådar(page, 'skickat')).some((rad) => rad.amne === 'Ångra mig') &&
    (await trådar(page, 'utkast')).some((rad) => rad.amne === 'Ångra mig'))
  await page.fill('#skriv-amne', 'Ångrat och rättat')
  await page.click('#skriv-skicka')
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })
  await page.waitForFunction(() => document.querySelector('#besked')?.textContent.includes('skickades'))
  e2e.kolla('det rättade brevet går att skicka igen',
    (await trådar(page, 'skickat')).some((rad) => rad.amne === 'Ångrat och rättat'))
}

async function schema({ e2e, page }) {
  await page.click('#skriv-knapp')
  await page.waitForSelector('#skriv-panel:not([hidden])')
  await page.fill('#skriv-amne', 'Skickas senare')
  await page.click('#skriv-senare')
  e2e.kolla('Skicka senare kräver mottagare', (await page.textContent('#skriv-fel')).includes('mottagare') &&
    !await page.isVisible('#senaredialog'))
  await page.fill('#skriv-till input', 'senare@example.com')
  await page.press('#skriv-till input', 'Enter')
  await page.click('#skriv-text')
  await page.keyboard.type('God morgon')
  await page.click('#skriv-senare')
  await page.waitForSelector('#senaredialog[open]')
  e2e.kolla('dialogen föreslår färdiga tider', await page.locator('#senare-forslag button').count() >= 3)
  await page.fill('#senare-tid', '2020-01-01T08:00')
  await page.click('#senare-ok')
  e2e.kolla('en tid som har passerat avvisas med en förklaring',
    await page.isVisible('#senaredialog') && (await page.textContent('#senare-fel')).includes('framåt'))
  await page.click('#senare-forslag button >> nth=1')
  await page.waitForSelector('#senaredialog', { state: 'hidden' })
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })
  e2e.kolla('beskedet säger när brevet skickas', /Skickas .*\d{2}:\d{2}/.test(await page.textContent('#besked')),
    await page.textContent('#besked'))
  await page.waitForFunction(() => document.querySelector('.mapp-rad[data-mapp="planerat"] .mapp-antal')?.textContent === '1')
  e2e.kolla('Schemalagt visar antalet väntande brev', true)
  e2e.kolla('ett schemalagt brev ligger varken bland utkast eller i Skickat',
    !(await trådar(page, 'utkast')).some((rad) => rad.amne === 'Skickas senare') &&
    !(await trådar(page, 'skickat')).some((rad) => rad.amne === 'Skickas senare'))
  await öppnaMapp(page, 'planerat')
  const chip = await page.textContent('.mail-rad:has-text("Skickas senare") .mail-schema')
  e2e.kolla('raden säger i text när brevet skickas', /^Skickas .*\d{2}:\d{2}$/.test(chip.trim()), chip)
  await öppnaRad(page, 'Skickas senare')
  e2e.kolla('läsaren visar tiden och åtgärderna för ett schemalagt brev',
    /Skickas .*\d{2}:\d{2}/.test(await page.textContent('.lasare-schema')) &&
    await page.isVisible('#schema-avbryt') && await page.isVisible('#schema-nu'))
  await page.click('#schema-avbryt')
  await page.waitForFunction(() => document.querySelector('#besked')?.textContent.includes('utkast'))
  e2e.kolla('Avbryt sändning lägger brevet bland utkasten',
    (await trådar(page, 'utkast')).some((rad) => rad.amne === 'Skickas senare') &&
    (await trådar(page, 'planerat')).length === 0)

  // Schemalägg igen och skicka nu.
  await öppnaMapp(page, 'utkast')
  await öppnaRad(page, 'Skickas senare')
  await page.click('button:has-text("Fortsätt utkast")')
  await page.waitForSelector('#skriv-panel:not([hidden])')
  await page.click('#skriv-senare')
  await page.waitForSelector('#senaredialog[open]')
  const tid = await page.evaluate(() => {
    const d = new Date(Date.now() + 26 * 3600_000)
    const två = (n) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${två(d.getMonth() + 1)}-${två(d.getDate())}T${två(d.getHours())}:${två(d.getMinutes())}`
  })
  await page.fill('#senare-tid', tid)
  await page.click('#senare-ok')
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })
  const planerat = (await trådar(page, 'planerat'))[0]
  e2e.kolla('en egen tid sparas som vald lokal tid',
    Boolean(planerat) && Math.abs(Date.parse(planerat.skickas) - new Date(tid).getTime()) < 60_000, planerat?.skickas)
  await öppnaMapp(page, 'planerat')
  await öppnaRad(page, 'Skickas senare')
  await page.click('#schema-nu')
  await page.waitForFunction(() => document.querySelector('#besked')?.textContent.includes('skickades'))
  e2e.kolla('Skicka nu skickar det schemalagda brevet direkt',
    (await trådar(page, 'skickat')).some((rad) => rad.amne === 'Skickas senare') &&
    (await trådar(page, 'planerat')).length === 0)
}

async function mallar({ e2e, page }) {
  await öppnaMapp(page, 'inkorg')
  await page.click('#skriv-knapp')
  await page.waitForSelector('#skriv-panel:not([hidden])')
  await page.fill('#skriv-amne', 'Tack för din beställning')
  await page.click('#skriv-text')
  await page.keyboard.type('Hej!')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Tack, vi skickar varorna i dag.')
  await page.click('#skriv-mallar')
  await page.waitForSelector('#malldialog[open]')
  e2e.kolla('utan mallar förklarar dialogen vad man kan göra',
    (await page.textContent('#mall-lista')).includes('Inga mallar'))
  await page.click('#mall-spara')
  e2e.kolla('en mall utan namn sparas inte', (await page.textContent('#mall-fel')).includes('namn'))
  await page.fill('#mall-namn', 'Tack för beställningen')
  await page.click('#mall-spara')
  await page.waitForSelector('.mall-rad')
  e2e.kolla('brevet sparas som mall', (await page.textContent('.mall-rad')).includes('Tack för beställningen'))
  await page.fill('#mall-namn', 'tack för beställningen')
  await page.click('#mall-spara')
  await page.waitForFunction(() => document.querySelector('#mall-fel').textContent.length > 0)
  e2e.kolla('två mallar kan inte ha samma namn', (await page.textContent('#mall-fel')).includes('redan'))
  await page.keyboard.press('Escape')
  await page.waitForSelector('#malldialog', { state: 'hidden' })
  await page.click('#skriv-släng')
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })

  // Använd mallen i ett svar: texten läggs före citatet och ämnet rörs inte.
  await page.fill('#mail-sok', 'Vinklar')
  await öppnaRad(page, 'Vinklar')
  await page.click('#mail-svara-knapp')
  await page.waitForSelector('#skriv-panel:not([hidden])')
  await page.click('#skriv-mallar')
  await page.waitForSelector('.mall-rad')
  await page.click('.mall-anvand')
  await page.waitForSelector('#malldialog', { state: 'hidden' })
  const svar = await page.evaluate(() => document.querySelector('#skriv-text').innerText)
  e2e.kolla('mallen läggs in i svaret före citatet, med sina rader',
    svar.indexOf('Hej!\nTack, vi skickar varorna i dag.') === 0 && svar.indexOf('skrev Kund Vinkel') > 20, JSON.stringify(svar))
  e2e.kolla('ämnet i ett svar ersätts inte av mallens ämne', (await page.inputValue('#skriv-amne')) === 'Re: Vinklar')
  await page.click('#skriv-släng')
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })

  // I ett nytt brev fyller mallen även ämnet.
  await page.click('#skriv-knapp')
  await page.waitForSelector('#skriv-panel:not([hidden])')
  await page.click('#skriv-mallar')
  await page.waitForSelector('.mall-rad')
  await page.focus('.mall-anvand')
  await page.keyboard.press('Enter')
  await page.waitForSelector('#malldialog', { state: 'hidden' })
  e2e.kolla('mallen fyller ämne och text i ett nytt brev, även med tangentbordet',
    (await page.inputValue('#skriv-amne')) === 'Tack för din beställning' &&
    (await page.textContent('#skriv-text')).includes('Tack, vi skickar varorna i dag.'))
  await page.waitForFunction(() => /Osparat|Sparar|sparat/.test(document.querySelector('#skriv-status').textContent))
  e2e.kolla('en infogad mall räknas som en ändring som sparas', true)
  await page.click('#skriv-mallar')
  await page.waitForSelector('.mall-rad')
  await page.click('.mall-ta-bort')
  await page.waitForFunction(() => !document.querySelector('.mall-rad'))
  e2e.kolla('en mall kan tas bort', (await page.textContent('#mall-lista')).includes('Inga mallar'))
  await page.keyboard.press('Escape')
  await page.click('#skriv-släng')
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })
}

async function signatur({ e2e, page }) {
  await öppnaMapp(page, 'inkorg')
  await page.click('#skriv-knapp')
  await page.waitForSelector('#skriv-panel:not([hidden])')
  await page.click('#skriv-signatur')
  await page.waitForSelector('#signaturdialog[open]')
  await page.fill('#signatur-text', 'Vänliga hälsningar\nTest Hugo\n070-123 45 67 <växel>')
  await page.click('#signatur-spara')
  await page.waitForSelector('#signaturdialog', { state: 'hidden' })
  await page.click('#skriv-släng')
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })
  await page.click('#skriv-knapp')
  await page.waitForSelector('#skriv-panel:not([hidden])')
  const nytt = await page.evaluate(() => document.querySelector('#skriv-text').innerText)
  e2e.kolla('en signatur med flera rader läggs i ett nytt brev med raderna kvar',
    nytt.endsWith('Vänliga hälsningar\nTest Hugo\n070-123 45 67 <växel>'), JSON.stringify(nytt))
  await page.click('#skriv-släng')
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })
  await page.fill('#mail-sok', 'Vinklar')
  await öppnaRad(page, 'Vinklar')
  await page.click('#mail-svara-knapp')
  await page.waitForSelector('#skriv-panel:not([hidden])')
  const svar = await page.evaluate(() => document.querySelector('#skriv-text').innerText)
  e2e.kolla('i ett svar står signaturen före citatet',
    svar.indexOf('Test Hugo') > 0 && svar.indexOf('Test Hugo') < svar.indexOf('skrev Kund Vinkel'), JSON.stringify(svar))
  await page.click('#skriv-signatur')
  await page.waitForSelector('#signaturdialog[open]')
  e2e.kolla('dialogen visar den sparade signaturen', (await page.inputValue('#signatur-text')).includes('070-123 45 67 <växel>'))
  await page.fill('#signatur-text', '')
  await page.click('#signatur-spara')
  await page.waitForSelector('#signaturdialog', { state: 'hidden' })
  await page.click('#skriv-släng')
  await page.waitForSelector('#skriv-panel', { state: 'hidden' })
}

async function träffOchUtskrift({ e2e, page }) {
  // Sökträffen pekas ut i tråden.
  await page.fill('#mail-sok', 'Brev 23 Lorem')
  await page.waitForFunction(() => document.querySelectorAll('.mail-rad').length === 1)
  await öppnaRad(page, 'Lång tråd')
  await page.waitForFunction(() => document.querySelectorAll('.meddelande').length === 31)
  const träff = await page.evaluate(() => {
    const alla = [...document.querySelectorAll('.meddelande')]
    const läsare = document.querySelector('#mail-lasare').getBoundingClientRect()
    const träffar = alla.map((brev, index) => (brev.classList.contains('traff') ? index : null)).filter((index) => index !== null)
    const ruta = alla[23].getBoundingClientRect()
    return {
      träffar,
      öppen: !alla[23].classList.contains('hopfalld'),
      märke: alla[23].querySelector('.traff-marke')?.textContent,
      synlig: ruta.top >= läsare.top - 2 && ruta.top < läsare.bottom - 40,
    }
  })
  e2e.kolla('brevet som gav sökträffen är öppet, märkt i text och synligt',
    träff.träffar.join() === '23' && träff.öppen && träff.märke === 'Sökträff' && träff.synlig, JSON.stringify(träff))

  // Utskrift: alla brev fälls ut och bara tråden skrivs ut.
  await page.evaluate(() => { window.utskrifter = 0; window.print = () => { window.utskrifter += 1 } })
  await page.click('#mail-skriv-ut')
  await page.waitForFunction(() => window.utskrifter === 1)
  e2e.kolla('Skriv ut fäller ut alla brev i tråden',
    await page.evaluate(() => document.querySelectorAll('.meddelande.hopfalld').length === 0))
  await page.emulateMedia({ media: 'print' })
  const papper = await page.evaluate(() => {
    const syns = (sökare) => [...document.querySelectorAll(sökare)].some((nod) => nod.getClientRects().length > 0)
    return {
      nav: syns('.mail-nav'), lista: syns('#mail-lista'), åtgärder: syns('.lasare-atgarder'), skal: syns('.topprad'),
      snabbsvar: syns('.snabbsvar'), ai: syns('.ai-orb'),
      brev: document.querySelectorAll('.meddelande-text').length,
      sista: document.querySelectorAll('.meddelande-text')[30].getClientRects().length > 0,
      rubrik: syns('.lasare-amne'),
      klipps: getComputedStyle(document.querySelector('#mail-lasare')).overflowY,
    }
  })
  await page.emulateMedia({ media: null })
  e2e.kolla('utskriften innehåller hela tråden och inget av gränssnittet',
    !papper.nav && !papper.lista && !papper.åtgärder && !papper.skal && !papper.snabbsvar && !papper.ai &&
    papper.brev === 31 && papper.sista && papper.rubrik && papper.klipps === 'visible', JSON.stringify(papper))
  await page.fill('#mail-sok', '')
  await page.click('.mail-fler')
  await page.waitForFunction(() => document.querySelectorAll('.mail-rad').length > 50)
}

// De nya kontrollerna på telefon och i alla tio teman, ljust och mörkt.
async function mobilOchTeman({ e2e, page }) {
  const mät = () => {
    const bild = document.createElement('canvas')
    bild.width = bild.height = 1
    const duk = bild.getContext('2d', { willReadFrequently: true })
    const ljus = (färg) => {
      duk.fillStyle = färg
      duk.fillRect(0, 0, 1, 1)
      const [r, g, b] = Array.from(duk.getImageData(0, 0, 1, 1).data, (v) => {
        v /= 255
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05
    }
    const fel = []
    for (const nod of document.querySelectorAll('[data-kontrast]')) {
      if (!nod.getClientRects().length) continue
      for (const rörelse of nod.getAnimations?.() ?? []) rörelse.finish?.()
      let yta = ljus('#fff')
      const lager = []
      for (let el = nod; el; el = el.parentElement) lager.unshift(getComputedStyle(el).backgroundColor)
      for (const färg of lager) yta = ljus(färg)
      const text = ljus(getComputedStyle(nod).color)
      const kvot = Math.max(yta, text) / Math.min(yta, text)
      if (kvot < 4.5) fel.push(`${nod.id || nod.className} ${kvot.toFixed(2)}`)
      const ruta = nod.getBoundingClientRect()
      if (ruta.left < -1 || ruta.right > innerWidth + 1) fel.push(`${nod.id || nod.className} utanför skärmen`)
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) fel.push(`sidspill ${document.documentElement.scrollWidth - innerWidth}`)
    return fel
  }

  await page.setViewportSize({ width: 390, height: 844 })
  // Utan rörelse glider läsaren inte in, så måtten kan tas direkt.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // Ett schemalagt brev att titta på.
  const brev = await skapa(page, { amne: 'Temaprov', text: 'Schemalagt', till: ['tema@example.com'] })
  await page.evaluate(async (post) => fetch(`/api/mail/meddelanden/${post.id}/skicka`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ version: post.version, skickas: new Date(Date.now() + 48 * 3600_000).toISOString() }),
  }), brev)
  await page.reload({ waitUntil: 'networkidle' })
  await öppnaMapp(page, 'planerat')
  e2e.kolla('Schemalagt går att nå på telefon', await page.isVisible('.mail-rad:has-text("Temaprov") .mail-schema'))

  // En lång tråd med hopfällda brev får inte bli bredare än skärmen.
  await öppnaMapp(page, 'inkorg')
  await page.fill('#mail-sok', 'Lång tråd')
  await page.waitForFunction(() => document.querySelectorAll('.mail-rad').length === 1)
  await öppnaRad(page, 'Lång tråd')
  await page.waitForFunction(() => document.querySelectorAll('.meddelande').length === 31)
  const bredd = await page.evaluate(() => {
    const läsare = document.querySelector('#mail-lasare')
    const text = [...document.querySelectorAll('.meddelande:not(.hopfalld) .meddelande-text')].at(-1).getBoundingClientRect()
    return { läsare: läsare.scrollWidth - läsare.clientWidth, höger: Math.round(text.right), skärm: innerWidth }
  })
  e2e.kolla('en lång tråd ryms på bredden på telefon', bredd.läsare <= 1 && bredd.höger <= bredd.skärm, JSON.stringify(bredd))
  await page.click('#mobil-bak')
  await page.fill('#mail-sok', '')
  await öppnaMapp(page, 'planerat')

  const lägen = []
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    for (const tema of TEMAN) {
      await page.evaluate((id) => window.valjTema(id), tema)
      // Mapparna rullar i sidled på telefon.
      const arkiv = await page.evaluate(() => {
        const knapp = document.querySelector('[data-mapp=arkiv]')
        knapp.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' })
        return knapp.getBoundingClientRect().toJSON()
      })
      if (!arkiv || arkiv.x < 0 || arkiv.x + arkiv.width > 390) lägen.push(tema + ' Arkiv ryms inte')
      // Listan med schemamärket.
      let funna = await page.evaluate(mät)
      // Läsaren med schemaraden.
      await page.click('.mail-rad:has-text("Temaprov") .mail-rad-knapp')
      await page.waitForSelector('.lasare-schema')
      // Åtgärdsraden rullar i sidled på telefon; knappen ska gå att nå där.
      await page.evaluate(() => document.querySelector('#mail-skriv-ut').scrollIntoView({ block: 'nearest', inline: 'nearest' }))
      funna = funna.concat(await page.evaluate(mät))
      const tryck = await page.evaluate(() => ['#schema-avbryt', '#schema-nu', '#mail-skriv-ut']
        .map((sökare) => document.querySelector(sökare).getBoundingClientRect())
        .every((ruta) => ruta.height >= 40 && ruta.width >= 40))
      if (!tryck) funna.push('för små tryckytor i läsaren')
      await page.click('#mobil-bak')
      // Skrivfönstret med Skicka senare och Mallar, och de två dialogerna.
      await page.click('#skriv-knapp')
      await page.waitForSelector('#skriv-panel:not([hidden])')
      funna = funna.concat(await page.evaluate(mät))
      const knappar = await page.evaluate(() => {
        const panel = document.querySelector('#skriv-panel').getBoundingClientRect()
        return ['#skriv-skicka', '#skriv-senare', '#skriv-mallar'].every((sökare) => {
          const ruta = document.querySelector(sökare).getBoundingClientRect()
          return ruta.width > 0 && ruta.left >= panel.left - 1 && ruta.right <= panel.right + 1 && ruta.bottom <= innerHeight + 1
        })
      })
      if (!knappar) funna.push('Skicka, Skicka senare eller Mallar ryms inte')
      await page.fill('#skriv-till input', 'tema@example.com')
      await page.press('#skriv-till input', 'Enter')
      await page.click('#skriv-senare')
      await page.waitForSelector('#senaredialog[open]')
      funna = funna.concat(await page.evaluate(mät))
      const dialog = await page.evaluate(() => {
        const ruta = document.querySelector('#senaredialog').getBoundingClientRect()
        return ruta.left >= 0 && ruta.right <= innerWidth && ruta.bottom <= innerHeight
      })
      if (!dialog) funna.push('dialogen Skicka senare ryms inte')
      await page.keyboard.press('Escape')
      await page.click('#skriv-mallar')
      await page.waitForSelector('#malldialog[open]')
      funna = funna.concat(await page.evaluate(mät))
      await page.keyboard.press('Escape')
      await page.click('#skriv-släng')
      await page.waitForSelector('#skriv-panel', { state: 'hidden' })
      if (funna.length) lägen.push(`${tema} ${colorScheme}: ${[...new Set(funna)].join(', ')}`)
    }
  }
  e2e.kolla('nya kontroller ryms och har kontrast på 390 px i tio teman, ljust och mörkt',
    lägen.length === 0, lägen.join(' | '))

  // Svartvit: betydelsen bärs av text och form, inte av färg.
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.evaluate(() => window.valjTema('svartvit'))
  await page.setViewportSize({ width: 1280, height: 800 })
  await öppnaMapp(page, 'inkorg')
  await page.fill('#mail-sok', 'Brev 23 Lorem')
  await page.waitForFunction(() => document.querySelectorAll('.mail-rad').length === 1)
  await öppnaRad(page, 'Lång tråd')
  await page.waitForSelector('.meddelande.traff')
  const svartvit = await page.evaluate(() => {
    const träff = document.querySelector('.meddelande.traff')
    const vanligt = document.querySelector('.meddelande:not(.traff):not(.hopfalld)')
    const hopfälld = document.querySelector('.meddelande.hopfalld .meddelande-huvud')
    return {
      märke: träff.querySelector('.traff-marke')?.textContent,
      ram: getComputedStyle(träff).borderLeftWidth !== getComputedStyle(vanligt).borderLeftWidth ||
        getComputedStyle(träff).borderLeftStyle !== getComputedStyle(vanligt).borderLeftStyle,
      hopfälld: hopfälld.getAttribute('aria-expanded') === 'false' && /Visa brevet/.test(hopfälld.getAttribute('aria-label') ?? ''),
    }
  })
  e2e.kolla('i Svartvit bärs sökträff och hopfällt brev av text och ram, inte av färg',
    svartvit.märke === 'Sökträff' && svartvit.ram && svartvit.hopfälld, JSON.stringify(svartvit))
  await page.fill('#mail-sok', '')
  await page.evaluate(() => window.valjTema('ting'))
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' })
}

export async function körClaude3({ e2e, browser, page, bas, del = 'allt' }) {
  await fel({ e2e, page, bas })
  await sanering({ e2e, browser, bas })
  await tidszon({ e2e, browser, bas })
  if (del === 'fel') return
  await ångra({ e2e, page })
  await schema({ e2e, page })
  await mallar({ e2e, page })
  await signatur({ e2e, page })
  await träffOchUtskrift({ e2e, page })
  await mobilOchTeman({ e2e, page })
}
