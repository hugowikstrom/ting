// Mät beräknade färger i Chrome. Rita bakgrunderna i ordning för att
// även få med halvgenomskinliga ytor, color-mix och webbläsarens platshållare.
function mät(sökare) {
  // Ett lägesbyte kan ha startat en färgövergång precis innan reduce aktiverades.
  for (const rörelse of document.getAnimations()) {
    if (rörelse instanceof CSSTransition) rörelse.finish()
  }
  const bild = document.createElement('canvas')
  bild.width = bild.height = 1
  const duk = bild.getContext('2d', { willReadFrequently: true })
  function ljus(färg) {
    duk.fillStyle = färg
    duk.fillRect(0, 0, 1, 1)
    const [r, g, b] = Array.from(duk.getImageData(0, 0, 1, 1).data, v => {
      v /= 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05
  }
  const fel = []
  const mätta = new Set()
  function mätPar(nod, färg, del, gräns = 4.5) {
    const lager = []
    for (let el = nod; el; el = el.parentElement) lager.unshift(getComputedStyle(el).backgroundColor)
    const par = [gräns, färg, ...lager].join('|')
    if (mätta.has(par)) return
    mätta.add(par)
    let yta = ljus('#fff')
    for (const lagerfärg of lager) yta = ljus(lagerfärg)
    const text = ljus(färg)
    const kvot = Math.max(yta, text) / Math.min(yta, text)
    if (kvot < gräns) fel.push((nod.id || nod.className || nod.nodeName) + del + ' ' + kvot.toFixed(2))
  }
  for (const nod of document.querySelectorAll(sökare)) {
    const stil = getComputedStyle(nod)
    mätPar(nod, stil.color, '')
    if (nod.matches('input, select')) {
      mätPar(nod, stil.borderTopColor, ' ram', 3)
      if (nod.placeholder) mätPar(nod, getComputedStyle(nod, '::placeholder').color, ' platshållare')
    }
    if (stil.transitionDuration.split(',').some(tid => parseFloat(tid) > 0.001)) fel.push(nod.id + ' övergång')
  }
  for (const nod of document.querySelectorAll('html, .kontorssok[open], .nytt-ram, .nytt-typer, .sidopanel, .inloggningsform')) {
    if (nod.scrollWidth > nod.clientWidth + 1) fel.push(nod.className + ' sidspill ' + (nod.scrollWidth - nod.clientWidth))
  }
  const konto = document.querySelector('.skal-avatar')?.getBoundingClientRect()
  const mikrofon = document.querySelector('.ai-orb')?.getBoundingClientRect()
  if (konto && mikrofon && konto.bottom > mikrofon.top && konto.right > mikrofon.left) {
    fel.push('Mikrofonen täcker kontoknappen')
  }
  return [...new Set(fel)]
}

export async function testaTillgänglighet(page, teman, kolla, vy) {
  const skal = '.kontorssok :is(h2,h3,p,a,button,input), .skal-hoppa, .skal-knapp, .skal-temaval, .skal-app-namn, .skal-namn, .skal-epost, .skal-kontolänk, .skal-ut'
  const sökare = {
    inloggning: 'label, input, button, .inloggning-under, .lank-forklaring, .inloggningsfel, .lank-knapp',
    start: skal + ', #filsok, .fast-fil, #genvagar a, .kontor-kort a, .under, .filmknapp, .sidopanel .knapp, .dokument-namn, .dokument-tid',
    nytt: skal + ', #sok, .nytt-genvag, .nytt-val, #app-filter, .nytt-topp p, .nytt-antal, .nytt-dagantal, .nytt-post:first-child :is(h3, p, span)',
  }
  if (vy === 'inloggning') {
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      await page.focus('#epost')
      for (const mål of ['#lankKnapp', '#losenord', '#inloggningsknapp', 'a.lank-knapp']) {
        await page.keyboard.press('Tab')
        const fel = await fokusprov(page, mål, teman)
        kolla('Inloggning med Tab i alla teman ' + colorScheme + ' ' + mål, !fel.length, fel.join(', '))
      }
    }
  }
  if (vy === 'start') {
    await page.click('.skal-sok')
    await page.fill('.kontorssok input', 'Åäö')
    await page.press('.kontorssok input', 'Enter')
    await page.waitForSelector('.kontorssok a')
  }
  // 1280 × 800 vid 200 % ger 640 × 400 CSS-pixlar.
  for (const [width, height] of [[640, 400], [320, 640]]) {
    await page.setViewportSize({ width, height })
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      for (const tema of teman) {
        await page.evaluate(id => valjTema(id), tema)
        const fel = await page.evaluate(mät, sökare[vy])
        kolla(vy + ' kontrast, minskad rörelse och omflöde ' + [width, tema, colorScheme].join(' '), !fel.length, fel.join(', '))
      }
    }
  }
  if (vy === 'start') await page.click('.kontorssok > div button')
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' })
}

// Kontrollera riktig tangentbordsfokus och den beräknade markeringen på
// samma kontroll i samtliga teman. Växla tillbaka före nästa tangent.
async function fokusprov(page, väljare, teman) {
  return page.evaluate(({ väljare, teman }) => {
    const nod = document.activeElement
    if (!nod.matches(väljare) || !nod.matches(':focus-visible') || !nod.getClientRects().length) {
      return ['fokus på ' + nod.tagName + '#' + nod.id + '.' + nod.className]
    }
    const ursprung = document.documentElement.dataset.tema
    const fel = teman.filter(tema => {
      document.documentElement.dataset.tema = tema
      const stil = getComputedStyle(nod)
      return parseFloat(stil.outlineWidth) < 2 || stil.outlineColor === 'rgba(0, 0, 0, 0)'
    })
    document.documentElement.dataset.tema = ursprung
    return fel
  }, { väljare, teman })
}

export async function testaSkal(page, bas, teman, kolla) {
  for (const app of ['', 'drive', 'dokument', 'ark', 'presentation', 'rita', 'mail', 'meet', 'kalender', 'uppgifter', 'projekt', 'kontakter']) {
    await page.goto(bas + '/' + app)
    await page.waitForSelector('.skal-avatar')
    const namnlösa = await page.evaluate(() => [...document.querySelectorAll('dialog')]
      .filter(d => !d.getAttribute('aria-label') && !document.getElementById(d.getAttribute('aria-labelledby')))
      .map(d => d.id || d.className))
    kolla(app + ' dialoger har etikett eller rubrik', !namnlösa.length, namnlösa.join(', '))
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 840 })
      await page.emulateMedia({ colorScheme: width === 390 ? 'dark' : 'light', reducedMotion: 'reduce' })
      const prov = async mål => {
        const fel = await fokusprov(page, mål, teman)
        kolla([app || 'start', width, mål, 'fokus i alla teman'].join(' '), !fel.length, fel.join(', '))
      }
      if (await page.locator('.skal-hoppa').count()) {
        await page.press('.skal-hoppa', 'Enter')
        await prov('main')
      } else kolla(app + ' har genväg till innehållet', false)
      for (const [knapp, mål] of [
        ['#temaknapp', '.skal-temaval'],
        [width === 390 ? '.mobilrad button' : '.skal-appar', '.skal-panel .skal-app'],
        ['.skal-avatar', '.skal-konto a'],
      ]) {
        await page.press(knapp, 'ArrowDown')
        await prov(mål)
        await page.keyboard.press('Escape')
        await prov(knapp)
      }
      await page.press('.skal-sok', 'Enter')
      await prov('.kontorssok input')
      await page.keyboard.press('Escape')
      await page.waitForSelector('.kontorssok', { state: 'hidden' })
      await prov('.skal-sok')
      if (app === 'drive' && width === 1280) {
        await page.press('#skapa-meny summary', 'ArrowDown')
        await page.keyboard.press('Enter')
        await page.waitForSelector('#textdialog[open]')
        await page.keyboard.press('Escape')
        await page.waitForSelector('#textdialog', { state: 'hidden' })
        await prov('#skapa-meny summary')
        await page.keyboard.press('ArrowDown')
        await page.keyboard.press('End')
        await page.keyboard.press('Tab')
        kolla('Tab lämnar och stänger Drive-menyn', !await page.locator('#skapa-meny[open]').count())
      }
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' })
}
