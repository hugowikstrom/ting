// E2E för uppgiftslistan: snabbtillägg, vyer, listor, detaljredigering,
// ansvarig och borttagning, samt kantfall: långa namn, snabba klick,
// omladdning, bakåtknappen, två flikar, tangentbord, mobil och teman.

import { provaSerie } from './e2e-uppgifter-serie.mjs'
import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

function titlar(page) {
  return page.locator('.uppgift-titel').allTextContents()
}

async function väntaPåTitel(page, text) {
  await page.waitForFunction((sökt) =>
    [...document.querySelectorAll('.uppgift-titel')].some((nod) => nod.textContent === sökt), text)
}

async function läggTill(page, text) {
  await page.fill('#ny-uppgift', text)
  await page.press('#ny-uppgift', 'Enter')
  await page.waitForFunction(() => document.querySelector('#ny-uppgift').value === '')
  await page.waitForSelector('#snabbtillagg:not([data-sparar])')
  await page.waitForSelector('.uppgift-rad.vald')
}

function datum(dagar) {
  const d = new Date()
  d.setDate(d.getDate() + dagar)
  const två = (tal) => String(tal).padStart(2, '0')
  return `${d.getFullYear()}-${två(d.getMonth() + 1)}-${två(d.getDate())}`
}

async function provaTräd(page, namn) {
  await läggTill(page, 'Förarbete ' + namn)
  const id = await page.locator('.uppgift-rad.vald').getAttribute('data-id')
  await läggTill(page, 'Träd ' + namn)
  await page.press('#beroende-nytt', 'Enter')
  await page.selectOption('#beroende-val', id)
  await page.waitForSelector('.beroende-rad')
  await page.reload()
  await page.waitForSelector('.beroende-rad')
  e2e.kolla(namn + ' visar beroendet efter omladdning',
    (await page.textContent('.beroende-rad')).includes('Öppen · Förarbete ' + namn) &&
    (await page.textContent('.uppgift-rad.vald')).includes('Väntar'))
  const följd = await page.context().newPage()
  try {
    await följd.goto(new URL('/uppgifter?uppgift=' + id, page.url()).href)
    await följd.press('#visa-efter', 'Enter')
    await följd.waitForSelector('#efterfoljare a')
    e2e.kolla(namn + ' visar vilket arbete som kan börja sedan',
      (await följd.textContent('#efterfoljare')).includes('Träd ' + namn + ' · Kan börja'))
  } finally {
    await följd.close()
  }
  await page.selectOption('#uppgift-beroendefilter', 'vantar')
  const väntande = await titlar(page)
  await page.selectOption('#uppgift-beroendefilter', 'redo')
  const redo = await titlar(page)
  e2e.kolla(namn + ' skiljer mellan väntande och startklara uppgifter',
    väntande.includes('Träd ' + namn) && !väntande.includes('Förarbete ' + namn) &&
    redo.includes('Förarbete ' + namn) && !redo.includes('Träd ' + namn))
  await page.selectOption('#uppgift-beroendefilter', '')
  await page.press('.beroende-ta-bort', 'Enter')
  await page.waitForSelector('.beroende-rad', { state: 'detached' })
  e2e.kolla(namn + ' tar bort beroendet', !(await page.textContent('.uppgift-rad.vald')).includes('Väntar'))
  for (const [nr, text] of ['Resa', 'Boka', 'Tåg 🚄'].entries()) {
    if (nr) await page.selectOption('#delmoment-under', { index: nr })
    await page.fill('#delmoment-nytt', text)
    await page.press('#delmoment-nytt', 'Enter')
    await page.locator('.delmoment-rad').nth(nr).waitFor()
  }
  await page.fill('#uppgift-sok', 'TÅG 🚄')
  e2e.kolla(namn + ' söker även i barnbarn', (await titlar(page)).includes('Träd ' + namn))
  await page.fill('#uppgift-sok', '')
  const vik = page.locator('.delmoment-vik').first()
  await vik.press('Enter')
  e2e.kolla(namn + ' viker hela grenen', await page.locator('.delmoment-rad').count() === 1)
  await vik.press('Enter')
  await page.locator('.delmoment-rad input').nth(2).press('Space')
  await page.waitForFunction(() => document.querySelector('#uppgift-meta').textContent.startsWith('Klar'))
  await page.reload()
  await page.waitForSelector('.delmoment-rad')
  e2e.kolla(namn + ' alla nivåer klara efter omladdning',
    await page.locator('.delmoment-rad input:checked').count() === 3)
  await page.locator('.delmoment-ta-bort').nth(1).click()
  await page.waitForFunction(() => document.querySelectorAll('.delmoment-rad').length === 2)
  e2e.kolla(namn + ' borttagning flyttar upp barnen',
    await page.locator('.delmoment-rad input').last().getAttribute('aria-label') === 'Tåg 🚄, nivå 2')
}

async function kantfall(page, server, browser) {
  const api = `${server.bas}/api/uppgifter`
  const anrop = page.request

  // --- Långa namn, å/ä/ö och emoji ---------------------------------
  await page.click('.uppgifter-nav [data-vy="alla"]')
  await page.waitForSelector('.uppgifter-nav [data-vy="alla"].aktiv')
  const långt = `Åäö 🎉 ${'Superlångtnamnutanmellanslag'.repeat(8)}`
  await läggTill(page, långt)
  await väntaPåTitel(page, långt)
  const spill = await page.evaluate(() => {
    const huvud = document.querySelector('.uppgifter-huvud')
    return huvud.scrollWidth - huvud.clientWidth
  })
  e2e.kolla('ett långt namn utan mellanslag spränger inte listan', spill <= 0, `${spill}px`)
  await läggTill(page, '<img src=x onerror=alert(1)> & "citat"')
  e2e.kolla(
    'specialtecken visas som text',
    (await titlar(page)).includes('<img src=x onerror=alert(1)> & "citat"') &&
      (await page.locator('.uppgiftslista img').count()) === 0,
  )

  // --- Snabbt byte av uppgift mitt i en redigering ------------------
  await läggTill(page, 'Första')
  await läggTill(page, 'Andra')
  await page.click('.uppgift-rad:has-text("Första") .uppgift-kropp')
  await page.fill('#uppgift-titel', 'Första, ändrad')
  await page.click('.uppgift-rad:has-text("Andra") .uppgift-kropp')
  await page.waitForTimeout(900)
  const efterByte = await titlar(page)
  e2e.kolla(
    'en ändring sparas även om man genast väljer en annan uppgift',
    efterByte.includes('Första, ändrad') && efterByte.includes('Andra'),
    efterByte.join(' | '),
  )
  e2e.kolla(
    'detaljpanelen visar den nyvalda uppgiften',
    (await page.inputValue('#uppgift-titel')) === 'Andra',
  )

  await page.click('#valjflera-knapp')
  await page.check('.uppgift-rad:has-text("Andra") .uppgift-val')
  await page.fill('#uppgift-sok', 'Första')
  e2e.kolla('sökning lämnar inga dolda val för massändring', await page.isHidden('#bulk'))
  await page.fill('#uppgift-sok', '')
  await page.click('#valjflera-knapp')
  // --- Dubbelklick på kryssrutan -----------------------------------
  await page.dblclick('.uppgift-rad:has-text("Andra") .uppgift-kryss')
  await page.waitForTimeout(700)
  const beskedText = await page.textContent('#besked')
  e2e.kolla(
    'dubbelklick på kryssrutan ger inget falskt konfliktbesked',
    !beskedText.includes('annan flik') && !e2e.sidfel.some((text) => text.includes('409')),
    beskedText,
  )

  // --- Tangentbord: fokus stannar i listan --------------------------
  await page.focus('.uppgift-rad:has-text("Första, ändrad") .uppgift-kryss')
  await page.keyboard.press('Space')
  await page.waitForFunction(() =>
    document.querySelector('.slutforda')?.textContent.includes('Första, ändrad'))
  e2e.kolla(
    'fokus stannar i listan när en uppgift bockas av med tangentbordet',
    await page.evaluate(() => Boolean(document.activeElement?.closest('.uppgiftslista'))),
  )
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  e2e.kolla(
    'Enter på en rad öppnar uppgiften',
    await page.evaluate(() => Boolean(document.querySelector('.uppgift-rad.vald'))),
  )

  // --- Slutförda förblir utfälld -----------------------------------
  await page.click('.slutforda summary')
  await page.click('.slutforda .uppgift-rad:has-text("Första, ändrad") .uppgift-kropp')
  await page.fill('#uppgift-titel', 'Första, klar')
  await väntaPåTitel(page, 'Första, klar')
  e2e.kolla(
    'Slutförda förblir utfälld när en klar uppgift ändras',
    await page.evaluate(() => document.querySelector('.slutforda')?.open === true),
  )

  // --- Snabbdatum --------------------------------------------------
  const fall = [
    ['Fira den 6 juni 2031', 'Fira', '2031-06-06'],
    ['Årsmöte 2028-02-29', 'Årsmöte', '2028-02-29'],
    ['Arkivera 1/5/2032', 'Arkivera', '2032-05-01'],
    ['Ring banken i dag', 'Ring banken', datum(0)],
    ['Skicka brev i morgon', 'Skicka brev', datum(1)],
    ['Boka resa om 2 veckor', 'Boka resa', datum(14)],
  ]
  for (const [text, titel, väntat] of fall) {
    await läggTill(page, text)
    await väntaPåTitel(page, titel)
    const fick = await page.inputValue('#uppgift-forfaller')
    e2e.kolla(`snabbdatum: "${text}" ger ${väntat}`, fick === väntat, fick)
  }
  await läggTill(page, 'Julklappar 24/12')
  await väntaPåTitel(page, 'Julklappar')
  e2e.kolla(
    'snabbdatum: dag/månad tolkas som nästa sådant datum',
    /^\d{4}-12-24$/.test(await page.inputValue('#uppgift-forfaller')) &&
      (await page.inputValue('#uppgift-forfaller')) >= datum(0),
    await page.inputValue('#uppgift-forfaller'),
  )

  // --- Upprepning med intervall överlever en redigering --------------
  const { listor } = await (await anrop.get(`${api}/listor`)).json()
  const arbete = listor.find((lista) => lista.namn === 'Arbete')
  const varannan = await (await anrop.post(`${api}/uppgifter`, {
    data: {
      listaId: arbete.id,
      titel: 'Varannan vecka',
      forfaller: datum(3),
      upprepning: { typ: 'vecka', intervall: 2, slutDatum: datum(300) },
    },
  })).json()
  // Omläsningen vid fokus hålls igen en sekund efter den senaste läsningen.
  await page.waitForTimeout(1100)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await väntaPåTitel(page, 'Varannan vecka')
  e2e.kolla('listan uppdateras när fönstret får fokus igen', true)
  await page.click('.uppgift-rad:has-text("Varannan vecka") .uppgift-kropp')
  await page.fill('#uppgift-anteckning', 'Ta med nycklar')
  await page.waitForTimeout(900)
  const sparadVarannan = (await (await anrop.get(`${api}/uppgifter/${varannan.uppgift.id}`)).json()).uppgift
  e2e.kolla(
    'upprepningens intervall och slutdatum behålls när uppgiften redigeras',
    sparadVarannan.anteckning === 'Ta med nycklar' &&
      sparadVarannan.upprepning?.intervall === 2 &&
      sparadVarannan.upprepning?.slutDatum === datum(300),
    JSON.stringify(sparadVarannan.upprepning),
  )

  // --- Omladdning --------------------------------------------------
  await page.fill('#uppgift-titel', 'Varannan vecka, omladdad')
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('.uppgift-rad.vald')
  await page.waitForFunction(() => document.querySelector('#uppgift-titel').value.includes('omladdad'), null, { timeout: 5000 })
    .catch(() => {})
  e2e.kolla(
    'omladdning behåller vyn och den valda uppgiften',
    (await page.textContent('#vy-titel')) === 'Alla' &&
      (await page.locator('.uppgift-rad.vald').count()) === 1,
    await page.textContent('#vy-titel'),
  )
  const omladdad = (await (await anrop.get(`${api}/uppgifter/${varannan.uppgift.id}`)).json()).uppgift
  e2e.kolla(
    'en ändring mitt i en redigering sparas vid omladdning',
    (await page.inputValue('#uppgift-titel')) === 'Varannan vecka, omladdad' &&
      omladdad.titel === 'Varannan vecka, omladdad' &&
      (await titlar(page)).includes('Varannan vecka, omladdad'),
    `${await page.inputValue('#uppgift-titel')} / ${omladdad.titel}`,
  )

  // --- Ny funktion: Tilldelade mig ----------------------------------
  await page.click('.uppgifter-nav [data-vy="mina"]')
  await page.waitForSelector('.uppgifter-nav [data-vy="mina"].aktiv')
  await page.waitForSelector('#uppgiftslista .tillstand-tomt')
  e2e.kolla('Tilldelade mig är tom från början', (await page.textContent('#vy-titel')) === 'Tilldelade mig')
  await läggTill(page, 'Min egen sak')
  await väntaPåTitel(page, 'Min egen sak')
  e2e.kolla(
    'en uppgift som läggs till i Tilldelade mig får mig som ansvarig',
    (await page.locator('#uppgift-ansvarig .personchip').count()) === 1 &&
      (await titlar(page)).length === 1,
  )
  const { anvandare } = await (await anrop.get(`${server.bas}/api/anvandare`)).json()
  const anna = anvandare.find((post) => post.epost === 'test-anna@example.org')
  await anrop.post(`${api}/uppgifter`, { data: { listaId: arbete.id, titel: 'Annas sak', ansvarigId: anna.id } })
  await page.waitForTimeout(1100)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.waitForTimeout(500)
  e2e.kolla(
    'andras uppgifter visas inte i Tilldelade mig',
    !(await titlar(page)).includes('Annas sak'),
  )

  // --- Ny funktion: byt namn på och ta bort en lista ---------------
  e2e.kolla('liståtgärderna är dolda utanför en lista', await page.isHidden('#lista-atgarder'))
  await page.click('#ny-lista')
  await page.waitForSelector('#fragadialog[open]')
  await page.fill('#fraga-falt', 'Tillfällig')
  await page.click('#fragadialog button[value="ok"]')
  await page.waitForSelector('#lista-atgarder:not([hidden])')
  await page.click('#lista-byt-namn')
  await page.waitForSelector('#fragadialog[open]')
  e2e.kolla('namndialogen är förifylld', (await page.inputValue('#fraga-falt')) === 'Tillfällig')
  await page.fill('#fraga-falt', 'Resor 🧳 åäö')
  await page.click('#fragadialog button[value="ok"]')
  await page.waitForFunction(() => document.querySelector('#vy-titel').textContent === 'Resor 🧳 åäö')
  e2e.kolla(
    'listan kan byta namn',
    (await page.locator('#listor .listnamn').allTextContents()).includes('Resor 🧳 åäö'),
  )
  await läggTill(page, 'Packa')
  await page.click('#lista-ta-bort')
  await page.waitForSelector('#bekraftelsedialog[open]')
  await page.click('#bekraftelsedialog button[value="ok"]')
  await page.waitForFunction(() => !document.querySelector('#besked').hidden)
  e2e.kolla(
    'en lista med uppgifter tas inte bort utan besked',
    (await page.textContent('#besked')).includes('innehåller uppgifter') &&
      (await page.textContent('#vy-titel')) === 'Resor 🧳 åäö',
    await page.textContent('#besked'),
  )
  await page.click('#uppgift-ta-bort')
  await page.waitForSelector('#bekraftelsedialog[open]')
  await page.click('#bekraftelsedialog button[value="ok"]')
  await page.waitForSelector('#uppgiftslista .tillstand-tomt')
  await page.click('#lista-ta-bort')
  await page.waitForSelector('#bekraftelsedialog[open]')
  await page.click('#bekraftelsedialog button[value="ok"]')
  await page.waitForFunction(() =>
    ![...document.querySelectorAll('#listor .listnamn')].some((nod) => nod.textContent.startsWith('Resor')))
  e2e.kolla(
    'en tom lista kan tas bort och vyn går till I dag',
    (await page.textContent('#vy-titel')) === 'I dag',
    await page.textContent('#vy-titel'),
  )

  // --- Arkiverad första lista --------------------------------------
  // Snabbtillägget i I dag får inte lägga uppgiften i en arkiverad lista.
  const första = (await (await anrop.get(`${api}/listor`)).json()).listor[0]
  await page.click(`#listor [data-lista="${första.id}"]`)
  await page.waitForSelector('#lista-atgarder:not([hidden])')
  await page.click('#lista-arkivera')
  await page.waitForFunction((id) => !document.querySelector(`#listor [data-lista="${id}"]`), första.id)
  e2e.kolla(
    'listan kan arkiveras från listhuvudet och vyn går till I dag',
    (await page.textContent('#vy-titel')) === 'I dag' && await page.isHidden('#lista-atgarder'),
  )
  await läggTill(page, 'Syns efter arkivering')
  await väntaPåTitel(page, 'Syns efter arkivering')
  e2e.kolla('snabbtillägget hoppar över arkiverade listor', true)
  await page.click('.uppgifter-nav [data-vy="alla"]')
  await page.waitForSelector('.uppgift-rad:has-text("Syns efter arkivering")')
  const valdLista = await page.inputValue('#uppgift-lista')
  await page.click('#visa-arkiverade')
  e2e.kolla('visning av arkiverade listor ändrar inte valt listfält',
    await page.inputValue('#uppgift-lista') === valdLista)
  await page.hover(`#listor [data-lista="${första.id}"]`)
  await page.click(`#listor [data-lista="${första.id}"] + .lista-arkiv`)
  await page.waitForFunction(() => document.querySelector('#visa-arkiverade').hidden)
  e2e.kolla('en arkiverad lista kan återställas', true)
  await page.waitForFunction(() => document.querySelector('#uppgift-lista').value !== '', null, { timeout: 1000 })
  e2e.kolla('återställning behåller uppgiftens lista', await page.inputValue('#uppgift-lista') === valdLista)

  await page.click('.uppgifter-nav [data-vy="idag"]')
  // --- Två flikar ---------------------------------------------------
  const { page: flik2 } = await e2e.nySida(browser)
  await flik2.goto(`${server.bas}/uppgifter`, { waitUntil: 'networkidle' })
  await flik2.click('.uppgift-rad:has-text("Syns efter arkivering") .uppgift-kropp')
  await flik2.fill('#uppgift-titel', 'Ändrad i flik två')
  await väntaPåTitel(flik2, 'Ändrad i flik två')
  await page.click('.uppgift-rad:has-text("Syns efter arkivering") .uppgift-kropp')
  await page.fill('#uppgift-anteckning', 'Gammal version')
  await page.waitForFunction(
    // Konfliktbeskedet visas innan den nya listan har hämtats.
    () => document.querySelector('#besked').textContent.includes('annan flik') &&
      [...document.querySelectorAll('.uppgift-titel')].some(nod => nod.textContent === 'Ändrad i flik två'),
    null,
    { timeout: 5000 },
  ).catch(() => {})
  e2e.kolla(
    'en krock mellan två flikar ger besked och den senaste versionen',
    (await page.textContent('#besked')).includes('annan flik') &&
      (await titlar(page)).includes('Ändrad i flik två'),
    await page.textContent('#besked'),
  )
  e2e.sidfel.splice(0, e2e.sidfel.length, ...e2e.sidfel.filter((text) => !text.includes('409')))
  await flik2.context().close()

  // En krock vid sista sparningen får inte ge DELETE en nyare version.
  await läggTill(page, 'Delad uppgift')
  const stig = api + '/uppgifter/' + await page.getAttribute('.uppgift-rad.vald', 'data-id')
  await anrop.put(stig, { data: { version: 1, titel: 'Ändrad före borttagning' } })
  await page.fill('#uppgift-anteckning', 'Osparad')
  await page.click('#uppgift-ta-bort')
  await page.click('#bekraftelsedialog button[value="ok"]')
  await page.waitForFunction(() => /annan flik|togs bort/.test(document.querySelector('#besked').textContent))
  await page.waitForTimeout(300)
  const kvar = await anrop.get(stig)
  e2e.kolla('en krock vid sista sparningen stoppar borttagning',
    kvar.ok() && (await kvar.json()).uppgift.titel === 'Ändrad före borttagning')
  e2e.sidfel.splice(0, e2e.sidfel.length, ...e2e.sidfel.filter((text) => !text.includes('409')))

  await page.goto(server.bas + '/uppgifter?vy=alla')
  await page.waitForSelector('.uppgift-rad')
  await provaTräd(page, 'skrivbord')
  // --- Mobil: bakåtknappen, nya funktioner, teman -------------------
  const TEMAN = [
    'ting', 'strikt', 'candy', 'cartoon', 'google', 'microsoft', 'libreoffice',
    'flower-power', '8-bit', 'svartvit',
  ]
  for (const [nr, tema] of TEMAN.entries()) {
    const läge = nr % 2 ? 'dark' : 'light'
    const { page: mobil, kontext } = await e2e.nySida(browser, { viewport: { width: 390, height: 844 } })
    await kontext.addCookies((await page.context().cookies()))
    await mobil.emulateMedia({ colorScheme: läge })
    await mobil.goto(`${server.bas}/uppgifter`, { waitUntil: 'domcontentloaded' })
    await mobil.evaluate((id) => window.valjTema(id), tema)
    await mobil.click('.uppgifter-nav [data-vy="mina"]')
    await mobil.waitForSelector('.uppgift-rad')
    const namn = `mobil ${tema} ${läge === 'dark' ? 'mörkt' : 'ljust'}`
    e2e.kolla(`${namn}: Tilldelade mig visar min uppgift`, (await titlar(mobil)).includes('Min egen sak'))
    await mobil.click(`#listor [data-lista="${arbete.id}"]`)
    await mobil.waitForSelector('#lista-atgarder:not([hidden])')
    const mått = await mobil.evaluate(() => {
      const rot = document.documentElement
      const små = [...document.querySelectorAll('#lista-atgarder button, .uppgifter-nav [data-vy]')]
        .map((knapp) => knapp.getBoundingClientRect())
        .filter((yta) => yta.width < 44 || yta.height < 44).length
      const knapp = document.querySelector('#lista-byt-namn')
      const stil = getComputedStyle(knapp)
      return { spill: rot.scrollWidth - rot.clientWidth, små, färg: stil.color, bakgrund: stil.backgroundColor }
    })
    e2e.kolla(`${namn}: liståtgärderna ryms utan sidspill`, mått.spill === 0, `${mått.spill}px`)
    e2e.kolla(`${namn}: nya knappar är minst 44 × 44 px`, mått.små === 0, `${mått.små} för små`)
    e2e.kolla(`${namn}: knapptexten syns mot bakgrunden`, mått.färg !== mått.bakgrund, mått.färg)
    if (tema === 'ting') {
      await mobil.click('.uppgift-rad .uppgift-kropp')
      await mobil.waitForSelector('.uppgift-detalj.öppen')
      await mobil.goBack()
      await mobil.waitForFunction(() => !document.querySelector('.uppgift-detalj.öppen'))
      e2e.kolla(
        'bakåtknappen stänger detaljpanelen och stannar i Uppgifter',
        new URL(mobil.url()).pathname === '/uppgifter' &&
          (await mobil.textContent('#vy-titel')) === 'Arbete',
        mobil.url(),
      )
      await e2e.taSkarmbild(mobil, 'e2e-uppgifter-mobil')
    }
    if (tema === 'svartvit') await provaSerie(mobil, server.bas, e2e.kolla, datum)
    await mobil.goto(server.bas + '/uppgifter?vy=alla')
    await mobil.waitForSelector('.uppgift-rad')
    await provaTräd(mobil, namn)
    for (const width of [390, 1280]) {
      await mobil.setViewportSize({ width, height: 844 })
      for (const colorScheme of ['light', 'dark']) {
        await mobil.emulateMedia({ colorScheme })
        const vik = mobil.locator('.delmoment-vik').first()
        await vik.press('Enter')
        const dold = await mobil.locator('.delmoment-rad').count() === 1
        await vik.press('Enter')
        const synlig = await mobil.locator('.delmoment-rad').count() === 2
        e2e.kolla(`${tema} ${width} ${colorScheme} viker och öppnar med bibehållet fokus`,
          dold && synlig && await vik.evaluate(el => document.activeElement === el && el.getBoundingClientRect().right <= innerWidth))
      }
    }
    await kontext.close()
  }
}

// Etiketter, klockslag och egna vyer: nya funktioner i varv claude-4.
async function nyheter(page, server, browser) {
  await page.goto(`${server.bas}/uppgifter?vy=alla`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.uppgift-rad')

  await läggTill(page, 'Tandläkaren på fredag kl 14')
  await väntaPåTitel(page, 'Tandläkaren')
  e2e.kolla('snabbtillägget tolkar klockslag', (await page.inputValue('#uppgift-forfaller-tid')) === '14:00',
    await page.inputValue('#uppgift-forfaller-tid'))
  e2e.kolla('klockslaget syns i listraden',
    (await page.textContent('.uppgift-rad.vald .uppgift-datum')).includes('14:00'))

  await page.fill('#uppgift-etiketter', 'hälsa, väntar på svar, hälsa')
  await page.dispatchEvent('#uppgift-etiketter', 'change')
  await page.waitForFunction(() =>
    document.querySelectorAll('.uppgift-rad.vald .uppgift-etikett').length === 2)
  e2e.kolla('en etikett läggs bara till en gång', true)
  await page.waitForFunction(() => document.querySelectorAll('.etikettval').length === 2)
  e2e.kolla('etiketterna hamnar i filterraden', true)

  // En andra uppgift utan etiketter, så att filtret har något att välja bort.
  await läggTill(page, 'Beställ papper i morgon')
  await väntaPåTitel(page, 'Beställ papper')
  const rader = page.locator('.uppgift-rad[draggable=true]')
  const förstaId = await rader.first().getAttribute('data-id')
  const flyttad = page.locator(`.uppgift-rad[data-id="${förstaId}"] .uppgift-kropp`)
  await flyttad.press('Alt+ArrowDown')
  e2e.kolla('Alt + ned flyttar uppgiften med fokus kvar',
    await rader.nth(1).getAttribute('data-id') === förstaId && await flyttad.evaluate(el => el === document.activeElement))
  await page.keyboard.press('Alt+ArrowUp')
  e2e.kolla('Alt + upp flyttar tillbaka', await rader.first().getAttribute('data-id') === förstaId)

  const före = Number((await page.textContent('#uppgift-antal')).split(' ')[0])
  await page.click('.etikettval:has-text("hälsa")')
  await page.waitForFunction((tidigare) =>
    Number(document.querySelector('#uppgift-antal').textContent.split(' ')[0]) < tidigare, före)
  const efter = await page.locator('.uppgift-rad:not(.klar)').count()
  e2e.kolla('etikettfiltret smalnar av listan', efter >= 1 && efter < före, `${efter} av ${före}`)

  e2e.kolla("etikettfilter skyddar dolda uppgifters ordning",
    await page.locator('.uppgift-rad[draggable=true]').count() === 0)

  // Etiketten bärs av form och text även i Svartvit, inte bara av färg.
  await page.evaluate(() => window.valjTema('svartvit'))
  await page.waitForTimeout(350)
  const svartvit = await page.evaluate(() => {
    const vald = document.querySelector('.etikettval.aktiv')
    const stil = getComputedStyle(vald)
    const ofylld = getComputedStyle(document.querySelector('.etikettval:not(.aktiv)'))
    return {
      fyrkant: getComputedStyle(vald, '::before').content,
      ram: parseFloat(stil.borderTopWidth),
      ramOfylld: parseFloat(ofylld.borderTopWidth),
      vikt: stil.fontWeight,
      viktOfylld: ofylld.fontWeight,
    }
  })
  // Valet får inte bero på färg: ramen är tjockare och texten fetare, och
  // fyrkanten märker ut att det är en etikett.
  e2e.kolla('vald etikett märks med form i Svartvit',
    svartvit.ram > svartvit.ramOfylld &&
      Number(svartvit.vikt) > Number(svartvit.viktOfylld) &&
      svartvit.fyrkant.includes('#'),
    JSON.stringify(svartvit))
  await page.evaluate(() => window.valjTema('ting'))

  await page.selectOption('#uppgift-beroendefilter', 'redo')
  await page.click('#spara-vy')
  await page.waitForSelector('#fragadialog[open]')
  await page.fill('#fraga-falt', 'Hälsa')
  await page.click('#fragadialog button[value="ok"]')
  await page.waitForSelector('#egna-vyer .nav-val')
  e2e.kolla('urvalet kan sparas som en egen vy',
    (await page.textContent('#egna-vyer .listnamn')) === 'Hälsa')

  await page.selectOption('#uppgift-sortering', 'datum')
  e2e.kolla('en ändrad sortering avmarkerar den sparade vyn',
    await page.getAttribute('#egna-vyer .nav-val', 'aria-pressed') === 'false')

  await page.selectOption('#uppgift-beroendefilter', '')
  // Byt bort filtret och plocka tillbaka det med den sparade vyn.
  await page.click('.etikettval.aktiv')
  await page.waitForFunction(() => document.querySelectorAll('.etikettval.aktiv').length === 0)
  await page.click('.uppgifter-nav [data-vy="idag"]')
  await page.waitForFunction(() => document.querySelector('#vy-titel').textContent === 'I dag')
  await page.click('#egna-vyer .nav-val')
  await page.waitForFunction(() => document.querySelector('#vy-titel').textContent === 'Alla')
  e2e.kolla('en egen vy återställer beroendefilter och sortering',
    await page.inputValue('#uppgift-beroendefilter') === 'redo' && await page.inputValue('#uppgift-sortering') === 'manuell')
  e2e.kolla('en egen vy återställer vy och etiketter',
    (await page.locator('.etikettval.aktiv').count()) === 1 &&
      (await page.textContent('.etikettval.aktiv')) === 'hälsa')

  // Vyn ligger i webbläsaren: den ska överleva en omladdning.
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#egna-vyer .nav-val')
  e2e.kolla('egna vyer överlever en omladdning',
    (await page.textContent('#egna-vyer .listnamn')) === 'Hälsa')

  await page.click('#egna-vyer .lista-arkiv')
  await page.waitForFunction(() => document.querySelectorAll('#egna-vyer .nav-val').length === 0)
  e2e.kolla('en egen vy kan tas bort', await page.isVisible('#egna-vyer-tom'))

  // Mobil: filterraden ska gå att svepa utan att spränga sidan.
  const { page: mobil, kontext } = await e2e.nySida(browser, { viewport: { width: 390, height: 844 } })
  await kontext.addCookies(await page.context().cookies())
  await mobil.goto(`${server.bas}/uppgifter?vy=alla`, { waitUntil: 'domcontentloaded' })
  await mobil.waitForSelector('.etikettval')
  const mått = await mobil.evaluate(() => {
    const rot = document.documentElement
    const knapp = document.querySelector('.etikettval')
    return { spill: rot.scrollWidth - rot.clientWidth, höjd: knapp.getBoundingClientRect().height }
  })
  e2e.kolla('mobil: etikettraden spränger inte sidan', mått.spill === 0, `${mått.spill}px`)
  e2e.kolla('mobil: etikettknappen går att träffa', mått.höjd >= 28, `${mått.höjd}px`)
  await e2e.taSkarmbild(mobil, 'e2e-uppgifter-etiketter-mobil')
  await kontext.close()
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-uppgifter-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  const { page } = await e2e.nySida(browser)
  try {
    await page.goto(`${server.bas}/uppgifter`, { waitUntil: 'networkidle' })
    await page.waitForSelector('#listor .nav-val')
    e2e.kolla(
      'standardslistan finns',
      (await page.textContent('#listor')).includes('Mina uppgifter'),
    )
    e2e.kolla('arkivknappen är fristående', (await page.locator('#listor button button').count()) === 0)
    await e2e.taSkarmbild(page, 'e2e-uppgifter')

    await page.fill('#ny-uppgift', 'Skicka veckorapport')
    await page.press('#ny-uppgift', 'Enter')
    await page.waitForSelector('.uppgift-rad')
    e2e.kolla(
      'uppgiften skapas i I dag',
      (await page.textContent('.uppgift-titel')) === 'Skicka veckorapport',
    )
    const idag = await page.evaluate(() => {
      const nu = new Date()
      const två = (tal) => String(tal).padStart(2, '0')
      return `${nu.getFullYear()}-${två(nu.getMonth() + 1)}-${två(nu.getDate())}`
    })
    e2e.kolla(
      'I dag sätter dagens datum',
      (await page.inputValue('#uppgift-forfaller')) === idag,
    )

    await page.click('.uppgift-kryss')
    await page.waitForSelector('#uppgiftslista .tillstand-tomt')
    e2e.kolla('avbockad uppgift lämnar I dag', true)

    await page.click('.uppgifter-nav [data-vy="kommande"]')
    await page.waitForTimeout(250)
    await page.fill('#ny-uppgift', 'Planera nästa vecka')
    await page.press('#ny-uppgift', 'Enter')
    await page.waitForSelector('.uppgift-rad')
    e2e.kolla(
      'kommande uppgift hamnar i Kommande',
      (await page.textContent('.uppgift-titel')) === 'Planera nästa vecka',
    )

    await page.click('#ny-lista')
    await page.waitForSelector('#fragadialog[open]')
    await page.fill('#fraga-falt', 'Arbete')
    await page.click('#fragadialog button[value="ok"]')
    await page.waitForFunction(() =>
      [...document.querySelectorAll('#listor .listnamn')]
        .some((nod) => nod.textContent === 'Arbete'))
    e2e.kolla('en egen lista kan skapas', true)

    await page.fill('#ny-uppgift', 'Skriv offert')
    await page.press('#ny-uppgift', 'Enter')
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.uppgift-titel')]
        .some((nod) => nod.textContent === 'Skriv offert'))

    await page.fill('#uppgift-titel', 'Skriv offert till Lars')
    await page.waitForTimeout(800)
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.uppgift-titel')]
        .some((nod) => nod.textContent === 'Skriv offert till Lars'))
    e2e.kolla('titeln kan redigeras i detaljpanelen', true)

    await page.click('#uppgift-ansvarig input')
    await page.type('#uppgift-ansvarig input', 'anna')
    await page.waitForSelector('.personvaljare-rad')
    e2e.kolla('förslagslistan har ett namn', await page.getByRole('listbox', { name: 'Sök ansvarig' }).count() === 1)
    await page.press('#uppgift-ansvarig input', 'Enter')
    e2e.kolla('fokus följer valet av ansvarig', await page.locator('#uppgift-ansvarig .personchip-bort:focus').count() === 1)
    await page.press('#uppgift-ansvarig .personchip-bort', 'Enter')
    await page.fill('#uppgift-ansvarig input', 'anna')
    await page.click('.personvaljare-rad')
    await page.waitForSelector('.uppgift-rad .uppgift-avatar')
    e2e.kolla('ansvarig kan väljas', true)

    await page.click('#uppgift-ta-bort')
    await page.waitForSelector('#bekraftelsedialog[open]')
    await page.click('#bekraftelsedialog button[value="ok"]')
    await page.waitForFunction(() =>
      ![...document.querySelectorAll('.uppgift-titel')]
        .some((nod) => nod.textContent === 'Skriv offert till Lars'))
    e2e.kolla('uppgiften kan tas bort', true)

    await nyheter(page, server, browser)
    await kantfall(page, server, browser)
    await provaSerie(page, server.bas, e2e.kolla, datum)

    e2e.kolla(
      'inga sidfel i uppgifterna',
      e2e.sidfel.length === 0,
      e2e.sidfel.join(' | '),
    )
  } finally {
    await e2e.stäng(browser, server, dataDir)
  }
  e2e.sammanfatta()
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
