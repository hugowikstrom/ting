// Kontroller från varv claude-3: fel som hittades vid korsgranskningen och de
// nya funktionerna (serier med veckodagar, ändra ett tillfälle, flera
// kalendrar, förhandsgranskad import, sökning, utskrift).

import { readFile } from 'node:fs/promises'

const TEMAN = ['ting', 'strikt', 'candy', 'cartoon', 'google', 'microsoft', 'libreoffice', 'flower-power', '8-bit', 'svartvit']

async function skapa(page, händelse) {
  return page.evaluate(async (kropp) => {
    const svar = await fetch('/api/kalender', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(kropp),
    })
    return (await svar.json()).handelse
  }, { startTid: '09:00', slutTid: '10:00', ...händelse })
}

async function lista(page, från, till) {
  return page.evaluate(async ([a, b]) => (await (await fetch(`/api/kalender?fran=${a}&till=${b}`)).json()).handelser, [från, till])
}

function två(tal) {
  return String(tal).padStart(2, '0')
}

// --- Fel som fanns före varvet -------------------------------------------

export async function provaFel(page, bas, kolla) {
  await page.setViewportSize({ width: 1280, height: 800 })
  // Krockande händelser i veckovyn låg ovanpå varandra.
  for (const [titel, start, slut] of [['Krock A', '13:00', '15:00'], ['Krock B', '13:30', '14:30'], ['Krock C', '14:00', '16:00']]) {
    await skapa(page, { titel, startDatum: '2026-08-12', startTid: start, slutTid: slut })
  }
  await skapa(page, { titel: 'Nattskift', startDatum: '2026-08-11', startTid: '22:00', slutDatum: '2026-08-12', slutTid: '06:00' })
  await skapa(page, { titel: 'Lunch', startDatum: '2026-08-12', startTid: '12:00', slutTid: '12:30' })
  await page.goto(`${bas}/kalender?datum=2026-08-12&vy=vecka`, { waitUntil: 'networkidle' })
  await page.locator('.vecka-handelse').filter({ hasText: 'Krock C' }).waitFor()
  const rutor = await page.evaluate(() => [...document.querySelectorAll('.vecka-handelse')]
    .filter((b) => b.textContent.includes('Krock'))
    .map((b) => { const r = b.getBoundingClientRect(); return { v: r.left, h: r.right, ö: r.top, n: r.bottom } }))
  const överlapp = rutor.some((a, i) => rutor.some((b, j) => i < j && a.v < b.h - 1 && b.v < a.h - 1 && a.ö < b.n - 1 && b.ö < a.n - 1))
  kolla('krockande händelser i veckan ligger bredvid varandra, inte ovanpå', rutor.length === 3 && !överlapp, JSON.stringify(rutor))
  const träffad = await page.evaluate(() => {
    const block = [...document.querySelectorAll('.vecka-handelse')].find((b) => b.textContent.includes('Krock A'))
    const r = block.getBoundingClientRect()
    return document.elementFromPoint(r.left + r.width / 2, r.bottom - 12)?.closest('.vecka-handelse')?.textContent ?? ''
  })
  kolla('den första av tre krockande händelser går att klicka på hela vägen ner', träffad.includes('Krock A'), träffad)

  // Månaden: en händelse som fortsätter från gårdagen ska stå först och utan starttid.
  await page.goto(`${bas}/kalender?datum=2026-08-12&vy=manad`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.dag-cell[data-datum="2026-08-12"] .kalender-chip')
  const chips = await page.locator('.dag-cell[data-datum="2026-08-12"] .kalender-chip').allTextContents()
  kolla('en händelse som fortsätter över midnatt står först dagen efter, utan starttid',
    chips[0]?.includes('Nattskift') && !chips[0].includes('22:00'), chips.join(' | '))

  // "+N fler": Escape stänger och fokus hamnar i listan.
  await page.click('.dag-cell[data-datum="2026-08-12"] .dag-fler')
  await page.waitForSelector('.dag-popover')
  const fokusIListan = await page.evaluate(() => document.querySelector('.dag-popover').contains(document.activeElement))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)
  kolla('listan med fler händelser får fokus och stängs med Escape',
    fokusIListan && await page.locator('.dag-popover').count() === 0 &&
    await page.evaluate(() => document.activeElement?.classList.contains('dag-fler')))

  // Ny händelse: slutet följer med när starten ändras.
  await page.click('.dag-cell[data-datum="2026-08-20"]')
  await page.waitForSelector('#handelse-dialog[open]')
  await page.fill('#handelse-startdatum', '2026-08-18')
  const slutEfterBakåt = await page.inputValue('#handelse-slutdatum')
  await page.fill('#handelse-startdatum', '2026-08-25')
  kolla('slutdatumet följer med när startdatumet ändras',
    slutEfterBakåt === '2026-08-18' && await page.inputValue('#handelse-slutdatum') === '2026-08-25',
    slutEfterBakåt + ' / ' + await page.inputValue('#handelse-slutdatum'))
  await page.fill('#handelse-starttid', '23:30')
  kolla('sluttiden följer med och längden behålls över midnatt',
    await page.inputValue('#handelse-sluttid') === '00:30' && await page.inputValue('#handelse-slutdatum') === '2026-08-26',
    await page.inputValue('#handelse-sluttid') + ' ' + await page.inputValue('#handelse-slutdatum'))
  await page.keyboard.press('Escape')

  // Påminnelsen ska komma även när en annan månad visas.
  const start = await page.evaluate(() => {
    const d = new Date(Date.now() + 4 * 60000)
    const t = (n) => String(n).padStart(2, '0')
    return { datum: `${d.getFullYear()}-${t(d.getMonth() + 1)}-${t(d.getDate())}`, tid: `${t(d.getHours())}:${t(d.getMinutes())}` }
  })
  const slutMin = Number(start.tid.slice(0, 2)) * 60 + Number(start.tid.slice(3)) + 1
  await skapa(page, {
    titel: 'Snart dags', startDatum: start.datum, startTid: start.tid,
    slutDatum: slutMin >= 1440 ? null : start.datum, slutTid: slutMin >= 1440 ? '23:59' : `${två(Math.floor(slutMin / 60))}:${två(slutMin % 60)}`,
    paminnelseMinuter: 10,
  }).catch(() => null)
  await page.goto(`${bas}/kalender?datum=2031-02-10&vy=manad`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.dag-cell')
  const påmind = await page.locator('#besked').filter({ hasText: 'Snart dags' }).waitFor({ timeout: 4000 }).then(() => true, () => false)
  kolla('påminnelsen visas även när en annan månad är framme', påmind || start.tid >= '23:55', await page.textContent('#besked'))
}

// --- Nya funktioner -------------------------------------------------------

async function öppnaTillfälle(page, bas, titel, datum) {
  await page.goto(`${bas}/kalender?datum=${datum}&vy=dag`, { waitUntil: 'networkidle' })
  await page.locator('.vecka-handelse').filter({ hasText: titel }).first().click()
  await page.waitForSelector('#handelse-dialog[open]')
}

export async function provaSerier(page, bas, kolla) {
  // Skapa en serie måndag, onsdag och fredag, åtta gånger, helt i dialogen.
  await page.goto(`${bas}/kalender?datum=2026-09-07&vy=manad`, { waitUntil: 'networkidle' })
  await page.click('.dag-cell[data-datum="2026-09-07"]')
  await page.waitForSelector('#handelse-dialog[open]')
  await page.fill('#handelse-titel', 'Morgonpass')
  await page.selectOption('#handelse-upprepning', 'vecka')
  kolla('startdagen är förvald bland veckodagarna och kan inte väljas bort',
    await page.getAttribute('.veckodag-val[data-dag="1"]', 'aria-pressed') === 'true' &&
    await page.click('.veckodag-val[data-dag="1"]').then(() => page.getAttribute('.veckodag-val[data-dag="1"]', 'aria-pressed')) === 'true')
  await page.click('.veckodag-val[data-dag="3"]')
  await page.locator('.veckodag-val[data-dag="5"]').press('Space')
  await page.fill('#handelse-antal', '8')
  kolla('serien beskrivs i klartext medan den ställs in',
    (await page.textContent('#serie-text')) === 'Varje vecka på måndagar, onsdagar och fredagar, 8 gånger.', await page.textContent('#serie-text'))
  await page.click('#handelse-spara')
  await page.waitForSelector('#handelse-dialog', { state: 'hidden' })
  await page.waitForSelector('.dag-cell[data-datum="2026-09-07"] .kalender-chip')
  const dagar = (await lista(page, '2026-09-01', '2026-10-31')).filter((h) => h.titel === 'Morgonpass').map((h) => h.startDatum)
  kolla('veckodagar och antal ger åtta tillfällen på rätt dagar',
    dagar.join() === '2026-09-07,2026-09-09,2026-09-11,2026-09-14,2026-09-16,2026-09-18,2026-09-21,2026-09-23', dagar.join())

  // Ändra bara ett tillfälle.
  await öppnaTillfälle(page, bas, 'Morgonpass', '2026-09-11')
  kolla('ett tillfälle i en serie frågar vad ändringen gäller',
    await page.isVisible('#handelse-omfattning') && await page.inputValue('#handelse-startdatum') === '2026-09-07')
  await page.selectOption('#handelse-omfattning', 'tillfalle')
  kolla('bara det här tillfället: formuläret visar tillfällets dag och döljer upprepningen',
    await page.inputValue('#handelse-startdatum') === '2026-09-11' && await page.isHidden('#handelse-upprepning') &&
    await page.isHidden('#handelse-veckodagar') && (await page.textContent('#handelse-spara')) === 'Spara tillfället')
  await page.fill('#handelse-titel', 'Morgonpass (kortare)')
  await page.fill('#handelse-sluttid', '09:30')
  await page.click('#handelse-spara')
  await page.locator('#besked').filter({ hasText: 'Resten av serien är orörd' }).waitFor()
  let poster = (await lista(page, '2026-09-01', '2026-10-31')).filter((h) => h.titel.startsWith('Morgonpass'))
  kolla('det ändrade tillfället är en egen händelse och serien har sju kvar',
    poster.filter((h) => h.titel === 'Morgonpass').length === 7 &&
    poster.filter((h) => h.titel === 'Morgonpass (kortare)').map((h) => `${h.startDatum} ${h.slutTid} ${h.upprepning}`).join() === '2026-09-11 09:30 null',
    JSON.stringify(poster.map((h) => [h.titel, h.startDatum])))

  // Det här och alla följande.
  await öppnaTillfälle(page, bas, 'Morgonpass', '2026-09-16')
  await page.selectOption('#handelse-omfattning', 'foljande')
  kolla('det här och följande: de tillfällen som återstår är förifyllda',
    await page.inputValue('#handelse-startdatum') === '2026-09-16' && await page.inputValue('#handelse-antal') === '4',
    await page.inputValue('#handelse-antal'))
  await page.fill('#handelse-titel', 'Morgonpass i nya lokalen')
  await page.fill('#handelse-plats', 'Hus B')
  await page.click('#handelse-spara')
  await page.locator('#besked').filter({ hasText: 'följande tillfällen ändrades' }).waitFor()
  poster = (await lista(page, '2026-09-01', '2026-10-31')).filter((h) => h.titel.startsWith('Morgonpass'))
  kolla('serien delas: tidigare tillfällen är orörda och de senare har ny titel och plats',
    poster.filter((h) => h.titel === 'Morgonpass').map((h) => h.startDatum).join() === '2026-09-07,2026-09-09,2026-09-14' &&
    poster.filter((h) => h.titel === 'Morgonpass i nya lokalen').map((h) => h.startDatum + h.plats).join() ===
      '2026-09-16Hus B,2026-09-18Hus B,2026-09-21Hus B,2026-09-23Hus B',
    JSON.stringify(poster.map((h) => [h.titel, h.startDatum])))
  await öppnaTillfälle(page, bas, 'Morgonpass', '2026-09-07')
  kolla('för seriens första tillfälle går "alla följande" inte att välja',
    await page.locator('#handelse-omfattning option[value="foljande"]').isDisabled())
  await page.keyboard.press('Escape')

  // Månadsserie: den sista fredagen.
  await page.goto(`${bas}/kalender?datum=2026-10-30&vy=manad`, { waitUntil: 'networkidle' })
  await page.click('.dag-cell[data-datum="2026-10-30"]')
  await page.fill('#handelse-titel', 'Fredagsfika')
  await page.selectOption('#handelse-upprepning', 'manad')
  const val = await page.locator('#handelse-manadsregel option').allTextContents()
  kolla('månadsserien erbjuder samma datum eller den sista fredagen',
    val.join('|') === 'Samma datum (den 30:e)|Den sista fredagen i månaden', val.join('|'))
  await page.selectOption('#handelse-manadsregel', { label: 'Den sista fredagen i månaden' })
  await page.click('#handelse-spara')
  await page.waitForSelector('#handelse-dialog', { state: 'hidden' })
  await page.waitForSelector('.dag-cell[data-datum="2026-10-30"] .kalender-chip')
  const fika = (await lista(page, '2026-10-01', '2027-01-31')).filter((h) => h.titel === 'Fredagsfika').map((h) => h.startDatum)
  kolla('den sista fredagen i månaden hamnar rätt i fyra månader',
    fika.join() === '2026-10-30,2026-11-27,2026-12-25,2027-01-29', fika.join())
}

export async function provaKalendrar(page, bas, kolla) {
  await page.goto(`${bas}/kalender?datum=2026-11-11&vy=manad`, { waitUntil: 'networkidle' })
  await page.waitForSelector('#kalenderlista .kalenderval')
  await page.click('#ny-kalender')
  await page.fill('#kalender-namn', 'Semester')
  await page.click('#kalender-farger [data-farg="#188038"]')
  kolla('den valda färgen har ett namn och är markerad',
    await page.getAttribute('#kalender-farger [aria-pressed="true"]', 'aria-label') === 'Grön')
  await page.click('#kalender-spara')
  await page.locator('#kalenderlista .kalenderval').filter({ hasText: 'Semester' }).waitFor()
  await page.click('#ny-kalender')
  await page.fill('#kalender-namn', 'semester')
  await page.click('#kalender-spara')
  await page.waitForSelector('#kalender-fel:not([hidden])')
  kolla('två kalendrar kan inte heta likadant', (await page.textContent('#kalender-fel')).includes('redan'))
  await page.keyboard.press('Escape')

  await page.click('.dag-cell[data-datum="2026-11-11"]')
  await page.fill('#handelse-titel', 'Ledig dag')
  await page.check('#handelse-heldag')
  await page.selectOption('#handelse-kalender', { label: 'Semester' })
  await page.click('#handelse-spara')
  const chip = page.locator('.kalender-chip').filter({ hasText: 'Ledig dag' })
  await chip.waitFor()
  await skapa(page, { titel: 'Vanligt möte', startDatum: '2026-11-11' })
  await page.reload({ waitUntil: 'networkidle' })
  await chip.waitFor()
  const vanlig = page.locator('.kalender-chip').filter({ hasText: 'Vanligt möte' })
  const kännetecken = await page.evaluate(() => {
    const läs = (text) => {
      const nod = [...document.querySelectorAll('.kalender-chip')].find((c) => c.textContent.includes(text))
      const stil = getComputedStyle(nod)
      return { mönster: nod.dataset.monster, kant: stil.borderLeftStyle, färg: stil.borderLeftColor, titel: nod.title }
    }
    return [läs('Ledig dag'), läs('Vanligt möte')]
  })
  kolla('kalendrarna skiljs åt med både färg och kantmönster, och namnet står i hjälptexten',
    kännetecken[0].kant !== kännetecken[1].kant && kännetecken[0].färg !== kännetecken[1].färg &&
    kännetecken[0].titel === 'Ledig dag · Semester', JSON.stringify(kännetecken))

  await page.locator('#kalenderlista .kalenderval').filter({ hasText: 'Semester' }).locator('input').uncheck()
  kolla('en avbockad kalender döljs medan de andra visas', await chip.count() === 0 && await vanlig.count() === 1)
  await page.reload({ waitUntil: 'networkidle' })
  await vanlig.waitFor()
  kolla('valet av visade kalendrar finns kvar efter omladdning',
    await chip.count() === 0 && !await page.locator('#kalenderlista .kalenderval').filter({ hasText: 'Semester' }).locator('input').isChecked())
  await page.selectOption('#vyval', 'agenda')
  await page.locator('.agenda-rad').filter({ hasText: 'Vanligt möte' }).waitFor()
  kolla('agendan säger vilken kalender en händelse hör till',
    (await page.locator('.agenda-rad').filter({ hasText: 'Vanligt möte' }).textContent()).includes('Arbetsytan'))
  await page.locator('#kalenderlista .kalenderval').filter({ hasText: 'Semester' }).locator('input').check()
  await page.locator('.agenda-rad').filter({ hasText: 'Ledig dag' }).waitFor()

  // Lediga tider räknar bara kalendrar som visas.
  await skapa(page, { titel: 'Semesterresa', startDatum: '2026-11-12', startTid: '08:00', slutTid: '12:00', kalender: (await page.evaluate(async () => (await (await fetch('/api/kalender/kalendrar')).json()).kalendrar.find((k) => k.namn === 'Semester').id)) })
  const ledigaTider = async () => {
    await page.goto(`${bas}/kalender?datum=2026-11-12&vy=agenda`, { waitUntil: 'networkidle' })
    await page.click('#ny-handelse')
    await page.click('#hitta-tid summary')
    await page.fill('#arbetsslut', '10:00')
    await page.click('#sok-tid')
    await page.waitForFunction(() => !document.querySelector('#lediga-tider').textContent.includes('Söker'))
    const text = await page.textContent('#lediga-tider')
    await page.keyboard.press('Escape')
    return text
  }
  const medSemester = await ledigaTider()
  await page.locator('#kalenderlista .kalenderval').filter({ hasText: 'Semester' }).locator('input').uncheck()
  const utanSemester = await ledigaTider()
  kolla('lediga tider räknar bara med kalendrar som visas',
    medSemester.includes('Inga lediga tider') && utanSemester.includes('08:00'), medSemester + ' / ' + utanSemester)
  await page.locator('#kalenderlista .kalenderval').filter({ hasText: 'Semester' }).locator('input').check()

  // Ta bort kalendern: händelsen finns kvar i Arbetsytan.
  await page.locator('#kalenderlista .kalenderval').filter({ hasText: 'Semester' }).locator('.kalender-andra').click()
  await page.click('#kalender-ta-bort')
  await page.click('#bekraftelsedialog button[value="ok"]')
  await page.locator('#besked').filter({ hasText: 'togs bort' }).waitFor()
  await page.goto(`${bas}/kalender?datum=2026-11-11&vy=agenda`, { waitUntil: 'networkidle' })
  await page.locator('.agenda-rad').filter({ hasText: 'Ledig dag' }).waitFor()
  kolla('en borttagen kalenders händelser finns kvar',
    await page.locator('#kalenderlista .kalenderval').filter({ hasText: 'Semester' }).count() === 0)
}

export async function provaImport(page, bas, kolla) {
  const mapp = new URL('../../tests/fixtures/kalender/', import.meta.url)
  const fil = async (namn) => ({ name: `${namn}.ics`, mimeType: 'text/calendar', buffer: await readFile(new URL(`${namn}.ics`, mapp)) })
  await page.goto(`${bas}/kalender?datum=2026-03-18&vy=agenda`, { waitUntil: 'networkidle' })
  await page.locator('#importera-ics-falt').setInputFiles(await fil('google'))
  await page.waitForSelector('#import-dialog[open]')
  const lägen = await page.locator('#import-lista .import-rad').evaluateAll((rader) => rader.map((r) =>
    `${r.querySelector('.import-titel').textContent}=${r.dataset.lage}${r.querySelector('input').checked ? '✓' : ''}`))
  kolla('Google-filen: sex nya förkryssade och den inställda hoppas över',
    lägen.filter((l) => l.endsWith('=ny✓')).length === 6 && lägen.includes('Inställd lunch=hoppas') &&
    await page.locator('.import-rad[data-lage="hoppas"] input').isDisabled(), lägen.join(' | '))
  kolla('serien beskrivs i förhandsgranskningen',
    (await page.locator('.import-rad').filter({ hasText: 'Morgonmöte' }).first().textContent())
      .includes('Varje vecka på måndagar, onsdagar och fredagar'))
  kolla('ingenting sparas förrän importen bekräftas',
    (await lista(page, '2026-03-01', '2026-03-31')).every((h) => !h.titel.startsWith('Morgonmöte')))
  await page.click('#import-inga')
  kolla('utan valda händelser går det inte att importera', await page.isDisabled('#import-bekrafta'))
  await page.click('#import-alla')
  await page.click('#import-bekrafta')
  await page.locator('#besked').filter({ hasText: '6 av 6' }).waitFor()
  const mars = (await lista(page, '2026-03-16', '2026-03-22')).filter((h) => /^(Morgon|Styrelse)möte/.test(h.titel))
    .map((h) => `${h.titel} ${h.startDatum} ${h.startTid}`)
  kolla('veckoserien från Google har rätt dagar och det flyttade tillfället finns en gång',
    mars.join('|') === 'Morgonmöte 2026-03-16 08:30|Morgonmöte (senare i dag) 2026-03-18 10:00|Styrelsemöte 2026-03-19 15:00|Morgonmöte 2026-03-20 08:30',
    mars.join('|'))

  await page.locator('#importera-ics-falt').setInputFiles(await fil('google'))
  await page.waitForSelector('#import-dialog[open]')
  kolla('samma fil en gång till: allt finns redan och inget är förkryssat',
    await page.locator('.import-rad[data-lage="dubblett"]').count() === 6 &&
    await page.locator('#import-lista input:checked').count() === 0 && await page.isDisabled('#import-bekrafta'))
  await page.keyboard.press('Escape')

  await page.locator('#importera-ics-falt').setInputFiles(await fil('outlook'))
  await page.waitForSelector('#import-dialog[open]')
  await page.click('#import-bekrafta')
  await page.locator('#besked').filter({ hasText: '5 av 5' }).waitFor()
  const outlook = (await lista(page, '2026-03-23', '2026-03-29')).map((h) => `${h.titel} ${h.startDatum} ${h.startTid}`)
  kolla('Outlook-filen med Windows-tidszoner hamnar på rätt svensk tid',
    outlook.includes('Samtal med New York 2026-03-23 14:00') && outlook.includes('Avstämning ekonomi 2026-03-24 09:00') &&
    !outlook.some((rad) => rad.startsWith('Avstämning ekonomi 2026-03-26')), outlook.join('|'))

  await page.locator('#importera-ics-falt').setInputFiles(await fil('skadlig'))
  await page.waitForSelector('#import-dialog[open]')
  kolla('en fientlig fil visas som text och kör ingenting',
    await page.evaluate(() => !window.hackad && !document.querySelector('#import-lista img, #import-lista script')) &&
    (await page.textContent('#import-lista')).includes('<img src=x onerror=alert(1)>Skript'))
  await page.keyboard.press('Escape')
}

export async function provaSökOchVyer(page, bas, kolla) {
  await skapa(page, { titel: 'Tandläkare Åsa', startDatum: '2027-02-03', plats: 'Folktandvården' })
  await page.goto(`${bas}/kalender?datum=2026-06-15&vy=manad`, { waitUntil: 'networkidle' })
  await page.fill('#sok', 'folktand')
  const träff = page.locator('.sokresultat .agenda-rad').filter({ hasText: 'Tandläkare Åsa' })
  await träff.waitFor()
  kolla('sökningen hittar en händelse i en annan månad än den som visas', (await träff.textContent()).includes('3 feb. 2027'), await träff.textContent())
  await page.fill('#sok', 'finnsintealls')
  await page.locator('.sokresultat').filter({ hasText: 'Inga träffar' }).waitFor()
  await page.press('#sok', 'Escape')
  await page.waitForSelector('.dag-cell')
  kolla('Escape tömmer sökningen och visar månaden igen', await page.inputValue('#sok') === '')

  kolla('helgdagen har sitt namn utskrivet, inte bara röd färg',
    (await page.textContent('.dag-cell[data-datum="2026-06-06"] .helgdagsnamn')) === 'Nationaldagen' &&
    (await page.textContent('.dag-cell[data-datum="2026-06-19"] .helgdagsnamn')) === 'Midsommarafton' &&
    !await page.isVisible('[data-datum="2026-06-19"].helgdag'))

  await page.focus('.dag-cell[data-datum="2026-06-15"]')
  await page.keyboard.press('d')
  await page.waitForSelector('.vecka.endag .vecka-kolumn')
  kolla('D visar en dag i taget', await page.locator('.vecka-kolumn').count() === 1 && await page.inputValue('#vyval') === 'dag' &&
    (await page.textContent('#period')).toLowerCase().includes('15 juni 2026'))
  await page.click('#nasta')
  await page.waitForSelector('.vecka-kolumn[data-datum="2026-06-16"]')
  kolla('pilen går en dag framåt i dagvyn', true)
  await page.selectOption('#vyval', 'vecka')
  await page.click('.vecka-dagrubrik >> nth=4')
  await page.waitForSelector('.vecka.endag .vecka-kolumn[data-datum="2026-06-19"]')
  kolla('dagens rubrik i veckan öppnar dagen', (await page.textContent('.vecka-dagrubrik .helgdagsnamn')) === 'Midsommarafton')

  // Utskrift: bara kalendern, utan verktyg och sidopanel.
  await skapa(page, { titel: 'Sent möte', startDatum: '2029-01-10', startTid: '21:00', slutTid: '22:30' })
  await page.goto(`${bas}/kalender?datum=2029-01-10&vy=vecka`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.vecka-handelse')
  await page.emulateMedia({ media: 'print' })
  const utskrift = await page.evaluate(() => {
    const syns = (v) => { const n = document.querySelector(v); return Boolean(n && n.getClientRects().length) }
    const skroll = document.querySelector('.vecka-skroll')
    return {
      verktyg: syns('#ny-handelse') || syns('#sok') || syns('.kalender-sidopanel') || syns('#ting-skal button'),
      period: syns('#period'), händelse: syns('.vecka-handelse'),
      helaDygnet: skroll.scrollHeight <= skroll.clientHeight + 1,
    }
  })
  await page.emulateMedia({ media: null })
  kolla('utskriften visar perioden och hela dygnet utan verktyg och sidopanel',
    !utskrift.verktyg && utskrift.period && utskrift.händelse && utskrift.helaDygnet, JSON.stringify(utskrift))
  let utskrivet = false
  await page.exposeFunction('noteraUtskrift', () => { utskrivet = true })
  await page.evaluate(() => { window.print = () => window.noteraUtskrift() })
  await page.click('#skriv-ut')
  await page.waitForTimeout(100)
  kolla('Skriv ut anropar webbläsarens utskrift', utskrivet)
}

// Samma funktioner på en telefon: 390 px, pekskärm, agendan som startvy.
export async function provaMobil(page, bas, kolla, { browser, e2e }) {
  const kakor = await page.context().cookies()
  const kontext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await kontext.addCookies(kakor)
  const mobil = await kontext.newPage()
  e2e.sidor.push({ kontext, page: mobil })
  mobil.on('pageerror', (fel) => e2e.sidfel.push(fel.message))
  mobil.on('console', (m) => { if (m.type() === 'error') e2e.sidfel.push(m.text()) })
  const mapp = new URL('../../tests/fixtures/kalender/', import.meta.url)

  await mobil.goto(`${bas}/kalender?datum=2030-03-04`, { waitUntil: 'networkidle' })
  kolla('telefonen startar i agendan', await mobil.inputValue('#vyval') === 'agenda')
  // Serie med veckodagar, skapad med fingret.
  await mobil.tap('#ny-handelse')
  await mobil.fill('#handelse-titel', 'Mobilserie')
  await mobil.selectOption('#handelse-upprepning', 'vecka')
  await mobil.tap('.veckodag-val[data-dag="4"]')
  await mobil.fill('#handelse-antal', '4')
  const ryms = await mobil.evaluate(() => {
    const ruta = document.querySelector('#handelse-dialog')
    const knappar = [...document.querySelectorAll('.veckodag-val')].map((k) => k.getBoundingClientRect())
    return ruta.scrollWidth <= ruta.clientWidth + 1 && knappar.every((r) => r.height >= 44 && r.right <= innerWidth)
  })
  await mobil.tap('#handelse-spara')
  const rader = mobil.locator('.agenda-rad').filter({ hasText: 'Mobilserie' })
  await rader.nth(3).waitFor()
  kolla('på telefonen: veckodagarna ryms, är 44 px höga och ger en serie på måndagar och torsdagar',
    ryms && await rader.count() === 4, `ryms ${ryms}, rader ${await rader.count()}`)

  // Ändra ett tillfälle.
  await rader.nth(1).tap()
  await mobil.selectOption('#handelse-omfattning', 'tillfalle')
  await mobil.fill('#handelse-titel', 'Mobilserie flyttad')
  await mobil.tap('#handelse-spara')
  await mobil.locator('.agenda-rad').filter({ hasText: 'Mobilserie flyttad' }).waitFor()
  kolla('på telefonen: ett tillfälle kan ändras för sig', await mobil.locator('.agenda-rad').filter({ hasText: /^(?!.*flyttad).*Mobilserie/ }).count() === 3)

  // Kalendrar nås från verktygsraden när sidopanelen är dold.
  kolla('på telefonen är sidopanelen dold och Kalendrar finns i verktygsraden',
    await mobil.isHidden('#kalenderlista') && await mobil.isVisible('#kalendrar-knapp'))
  await mobil.tap('#kalendrar-knapp')
  await mobil.tap('#ny-kalender-dialog')
  await mobil.fill('#kalender-namn', 'Mobilkalender')
  await mobil.tap('#kalender-spara')
  await mobil.locator('#kalenderlista-dialog .kalenderval').filter({ hasText: 'Mobilkalender' }).waitFor()
  await mobil.locator('#kalenderlista-dialog .kalenderval').filter({ hasText: 'Arbetsytan' }).locator('input').uncheck()
  await mobil.tap('#kalendrar-dialog [data-stang-dialog]')
  await mobil.waitForFunction(() => !document.querySelector('.agenda-rad'))
  kolla('på telefonen: en kalender kan skapas och Arbetsytan döljas', await mobil.locator('.agenda-rad').count() === 0)
  await mobil.tap('#kalendrar-knapp')
  await mobil.locator('#kalenderlista-dialog .kalenderval').filter({ hasText: 'Arbetsytan' }).locator('input').check()
  await mobil.tap('#kalendrar-dialog [data-stang-dialog]')

  // Import med förhandsgranskning till den nya kalendern.
  await mobil.locator('#importera-ics-falt').setInputFiles({
    name: 'apple.ics', mimeType: 'text/calendar', buffer: await readFile(new URL('apple.ics', mapp)),
  })
  await mobil.waitForSelector('#import-dialog[open]')
  const import_ = await mobil.evaluate(() => {
    const ruta = document.querySelector('#import-dialog')
    const knapp = document.querySelector('#import-bekrafta').getBoundingClientRect()
    return { spill: ruta.scrollWidth - ruta.clientWidth, knappSyns: knapp.bottom <= innerHeight && knapp.right <= innerWidth, rader: document.querySelectorAll('.import-rad').length }
  })
  await mobil.selectOption('#import-kalender', { label: 'Mobilkalender' })
  await mobil.tap('#import-bekrafta')
  await mobil.locator('#besked').filter({ hasText: '5 av 5' }).waitFor()
  await mobil.goto(`${bas}/kalender?datum=2026-06-15`, { waitUntil: 'networkidle' })
  const träning = mobil.locator('.agenda-rad').filter({ hasText: 'Träning' })
  await träning.first().waitFor()
  kolla('på telefonen: förhandsgranskningen ryms och importen hamnar i vald kalender',
    import_.spill <= 1 && import_.knappSyns && import_.rader === 5 && (await träning.first().textContent()).includes('Mobilkalender') &&
    (await träning.first().textContent()).includes('18:00–19:30'), JSON.stringify(import_) + await träning.first().textContent())

  // Sök och månad.
  await mobil.fill('#sok', 'midsommar')
  await mobil.locator('.sokresultat .agenda-rad').filter({ hasText: 'Midsommar' }).waitFor()
  kolla('på telefonen: sökresultatet ryms på bredden',
    await mobil.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1))
  await mobil.fill('#sok', '')
  await mobil.selectOption('#vyval', 'manad')
  await mobil.waitForSelector('.dag-cell .kalender-chip')
  const chip = await mobil.evaluate(() => {
    const nod = [...document.querySelectorAll('.dag-cell .kalender-chip')].find((c) => c.textContent.includes('Träning'))
    return { tid: nod.querySelector('.chip-tid')?.getClientRects().length ?? 0, text: nod.querySelector('.chip-text').getBoundingClientRect().width }
  })
  kolla('på telefonen visar månaden titeln i stället för bara klockslaget', chip.tid === 0 && chip.text > 20, JSON.stringify(chip))
  await kontext.close()
}

// Kontrast mot den yta texten faktiskt står på, som i tillganglighet.mjs.
function mätKontrast(väljare) {
  for (const rörelse of document.getAnimations()) {
    if (rörelse instanceof CSSTransition) rörelse.finish()
  }
  const bild = document.createElement('canvas')
  bild.width = bild.height = 1
  const duk = bild.getContext('2d', { willReadFrequently: true })
  duk.fillStyle = '#fff'
  const ljus = (r, g, b) => {
    const [x, y, z] = [r, g, b].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * x + 0.7152 * y + 0.0722 * z + 0.05
  }
  const svaga = []
  for (const nod of document.querySelectorAll(väljare)) {
    if (!nod.getClientRects().length) continue
    duk.globalAlpha = 1
    duk.fillStyle = '#fff'
    duk.fillRect(0, 0, 1, 1)
    const lager = []
    for (let el = nod; el; el = el.parentElement) lager.unshift(getComputedStyle(el).backgroundColor)
    for (const färg of lager) { duk.fillStyle = färg; duk.fillRect(0, 0, 1, 1) }
    const yta = ljus(...duk.getImageData(0, 0, 1, 1).data)
    duk.fillStyle = getComputedStyle(nod).color
    duk.fillRect(0, 0, 1, 1)
    const text = ljus(...duk.getImageData(0, 0, 1, 1).data)
    const kvot = Math.max(yta, text) / Math.min(yta, text)
    if (kvot < 4.5) svaga.push(`${nod.className || nod.id || nod.nodeName} ${kvot.toFixed(2)}`)
  }
  const spill = document.documentElement.scrollWidth - document.documentElement.clientWidth
  if (spill > 1) svaga.push(`sidspill ${spill}`)
  for (const ruta of document.querySelectorAll('dialog[open]')) {
    if (ruta.scrollWidth > ruta.clientWidth + 1) svaga.push(`${ruta.id} sidspill ${ruta.scrollWidth - ruta.clientWidth}`)
  }
  return [...new Set(svaga)]
}

// De nya delarna i tio teman, ljust och mörkt, på telefon och skrivbord.
export async function provaTeman(page, bas, kolla) {
  const mapp = new URL('../../tests/fixtures/kalender/', import.meta.url)
  const thunderbird = { name: 't.ics', mimeType: 'text/calendar', buffer: await readFile(new URL('thunderbird.ics', mapp)) }
  await page.evaluate(async () => {
    const lista = (await (await fetch('/api/kalender/kalendrar')).json()).kalendrar
    for (const namn of ['Kunder', 'Lokaler', 'Ledigt'].filter((n) => !lista.some((k) => k.namn === n))) {
      await fetch('/api/kalender/kalendrar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ namn }) })
    }
  })
  const kalendrar = await page.evaluate(async () => (await (await fetch('/api/kalender/kalendrar')).json()).kalendrar)
  for (const [i, k] of kalendrar.entries()) {
    await skapa(page, { titel: `Tema ${k.namn}`, startDatum: '2028-05-10', startTid: `${två(9 + i)}:00`, slutTid: `${två(10 + i)}:00`, kalender: k.id })
  }
  await skapa(page, { titel: 'Temaserie', startDatum: '2028-05-08', startTid: '15:00', slutTid: '16:00', upprepning: { typ: 'vecka', veckodagar: [1, 3], antal: 6 } })
  const mönster = new Set(kalendrar.map((k) => k.monster))
  kolla('fyra kalendrar har fyra olika kantmönster', kalendrar.length >= 4 && mönster.size === 4, [...mönster].join())

  const problem = []
  for (const [bredd, höjd] of [[390, 844], [1280, 800]]) {
    await page.setViewportSize({ width: bredd, height: höjd })
    await page.goto(`${bas}/kalender?datum=2028-05-10&vy=${bredd < 500 ? 'agenda' : 'vecka'}`, { waitUntil: 'networkidle' })
    for (const läge of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: läge, reducedMotion: 'reduce' })
      for (const tema of TEMAN) {
        await page.evaluate((id) => window.valjTema(id), tema)
        const märke = `${tema}/${läge}/${bredd}`
        // Vyn med fyra kalendrar.
        const vy = await page.evaluate(mätKontrast, '.agenda-titel, .agenda-meta, .vecka-handelse-titel, .kalendernamn, .kalender-andra, .helgdagsnamn')
        const kanter = await page.evaluate(() => new Set([...document.querySelectorAll('.agenda-rad[data-monster], .vecka-handelse[data-monster]')]
          .map((n) => getComputedStyle(n).borderLeftStyle + getComputedStyle(n).borderLeftWidth)).size)
        if (kanter < 4) vy.push(`bara ${kanter} kantmönster`)
        // Kalenderlistan (dialog på telefon, sidopanel på skrivbord).
        if (bredd < 500) {
          await page.click('#kalendrar-knapp')
          vy.push(...await page.evaluate(mätKontrast, '#kalendrar-dialog :is(.kalendernamn, .kalender-andra, h2, p, button)'))
          const tryck = await page.evaluate(() => Math.min(...[...document.querySelectorAll('#kalendrar-dialog .kalenderval label, #kalendrar-dialog button')].map((n) => n.getBoundingClientRect().height)))
          if (tryck < 44) vy.push(`tryckyta ${tryck}`)
          await page.keyboard.press('Escape')
        }
        // Seriefälten i dialogen.
        await page.locator(':is(.agenda-rad, .vecka-handelse)').filter({ hasText: 'Temaserie' }).first().click()
        await page.waitForSelector('#handelse-dialog[open]')
        vy.push(...await page.evaluate(mätKontrast, '.veckodag-val, #serie-text, #handelse-omfattning, #handelse-kalender, #handelse-antal, label[for="handelse-antal"]'))
        const vald = await page.evaluate(() => {
          const på = getComputedStyle(document.querySelector('.veckodag-val[aria-pressed="true"]'))
          const av = getComputedStyle(document.querySelector('.veckodag-val[aria-pressed="false"]'))
          return {
            bock: getComputedStyle(document.querySelector('.veckodag-val[aria-pressed="true"]'), '::before').content.includes('✓'),
            vikt: Number(på.fontWeight) > Number(av.fontWeight),
            höjd: document.querySelector('.veckodag-val').getBoundingClientRect().height,
          }
        })
        if (!vald.bock || !vald.vikt) vy.push('vald veckodag saknar bock eller fet text')
        if (bredd < 500 && vald.höjd < 44) vy.push(`veckodag ${vald.höjd} px`)
        await page.keyboard.press('Escape')
        // Förhandsgranskningen av import.
        await page.locator('#importera-ics-falt').setInputFiles(thunderbird)
        await page.waitForSelector('#import-dialog[open]')
        vy.push(...await page.evaluate(mätKontrast, '.import-titel, .import-nar, .import-lage, #import-sammanfattning, #import-form button, #import-kalender'))
        await page.keyboard.press('Escape')
        if (vy.length) problem.push(`${märke}: ${[...new Set(vy)].join(', ')}`)
      }
    }
  }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' })
  await page.evaluate(() => window.valjTema('ting'))
  await page.setViewportSize({ width: 1280, height: 800 })
  kolla('kalendrar, seriefält och import: kontrast, tryckytor, mönster och inget sidspill i 40 kombinationer',
    problem.length === 0, problem.slice(0, 8).join(' || '))
}

export { TEMAN, skapa, lista, readFile }
