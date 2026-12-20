// Skrivaren, varv claude-2: kontroller för fel som hittades i genomgången
// och för de nya funktionerna. Anropas sist i scripts/e2e-dokument.mjs.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ROT } from './hjalp.mjs'

export const TEMAN = [
  'ting', 'strikt', 'candy', 'cartoon', 'google', 'microsoft', 'libreoffice',
  'flower-power', '8-bit', 'svartvit',
]

async function skapa(bas, kropp) {
  const svar = await fetch(`${bas}/api/dokument`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(kropp),
  })
  return svar.json()
}

async function läs(bas, id) {
  return (await fetch(`${bas}/api/dokument/${id}`)).json()
}

const stycke = (...runs) => ({ typ: 'stycke', runs: runs.map((run) => typeof run === 'string' ? { text: run } : run) })
const rubrik = (niva, text) => ({ typ: 'rubrik', niva, runs: [{ text }] })

async function öppna(page, bas, id) {
  await page.goto(`${bas}/dokument?id=${id}`)
  await page.waitForSelector('#dok-innehall [data-block="0"]')
}

async function sparat(page) {
  await page.waitForFunction(() => /Sparat/.test(document.querySelector('#sparat').textContent), null, { timeout: 8000 })
}

// Markerar tecknen [start, slut) i ett block, räknat i blockets löpande text.
async function markera(page, väljare, start, slut) {
  await page.evaluate(([selektor, a, b]) => {
    const el = document.querySelector(selektor)
    const punkt = (offset) => {
      const vandrare = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let kvar = offset
      let nod
      while ((nod = vandrare.nextNode())) {
        if (kvar <= nod.data.length) return [nod, kvar]
        kvar -= nod.data.length
      }
      return [el, 0]
    }
    const intervall = document.createRange()
    intervall.setStart(...punkt(a))
    intervall.setEnd(...punkt(b))
    el.focus()
    const urval = window.getSelection()
    urval.removeAllRanges()
    urval.addRange(intervall)
  }, [väljare, start, slut])
}

async function klistra(page, väljare, data) {
  await page.evaluate(([selektor, typer]) => {
    const el = document.querySelector(selektor)
    const dt = new DataTransfer()
    for (const [typ, värde] of Object.entries(typer)) dt.setData(typ, värde)
    const mål = document.activeElement?.closest?.('[contenteditable="true"]') ?? el
    mål.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  }, [väljare, data])
  await page.waitForTimeout(120)
}

async function meny(page, namn, kommando) {
  await page.click(`.meny summary:has-text("${namn}")`)
  await page.click(`.meny[open] [data-kommando="${kommando}"]`)
}

export async function testaClaude2({ e2e, browser, server }) {
  const bas = server.bas
  const { page } = await e2e.nySida(browser)
  page.setDefaultTimeout(6000)

  // Ett avsnitt som fastnar ska fälla sin egen kontroll, inte hela körningen.
  async function avsnitt(namn, fn) {
    try {
      await fn()
    } catch (fel) {
      e2e.kolla(`${namn}: avsnittet gick igenom`, false, String(fel.message).split('\n')[0])
    }
  }

  await avsnitt('Formaterad inklistring och fotnot', async () => {
    const dok = await skapa(bas, { titel: 'Källor', block: [stycke('Hej')] })
    await öppna(page, bas, dok.id)
    await markera(page, '.dok-stycke', 0, 3)
    await klistra(page, '.dok-stycke', {
      'text/plain': 'A\tB',
      'text/html': '<table><tr><td>A</td><td>B</td></tr></table>',
    })
    e2e.kolla('tabellens celler skiljs åt vid inklistring', await page.textContent('.dok-stycke') === 'A\tB')
    await markera(page, '.dok-stycke', 0, 3)
    await klistra(page, '.dok-stycke', {
      'text/plain': 'Måne🌙\nÖ',
      'text/html': '<p><strong>Måne🌙</strong></p><p><a href="javascript:void(0)" style="font-style:italic">Ö</a><script>fel</script></p>',
    })
    e2e.kolla('HTML bevarar stycken, fetstil och kursiv utan aktivt innehåll',
      await page.locator('.dok-stycke [data-fet]').count() === 1 &&
      await page.locator('.dok-stycke [data-kursiv]').count() === 1 &&
      (await page.locator('.dok-stycke').allTextContents()).join('|') === 'Måne🌙|Ö' &&
      await page.locator('.dok-stycke a').count() === 0)
    await meny(page, 'Infoga', 'fotnot')
    await page.fill('#textdialog-falt', 'Källa 1')
    await page.click('#textdialog button[value="ok"]')
    await sparat(page)
    await öppna(page, bas, dok.id)
    e2e.kolla('fotnoten följer med vid sparning och omladdning',
      await page.textContent('.dok-noter li') === 'Källa 1')
  })

  await avsnitt('Tomt svar vid öppning', async () => {
    const dok = await skapa(bas, { titel: 'Avbruten hämtning' })
    await page.route(bas + '/api/dokument/' + dok.id, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '' }), { times: 1 })
    await page.goto(bas + '/dokument?id=' + dok.id)
    await page.waitForSelector('#nytt-dokument')
    e2e.kolla('avbruten hämtning ger begripligt besked',
      await page.getByText('Kunde inte läsa dokumentet. Försök igen.', { exact: true }).isVisible())
  })

  // --- Fel ----------------------------------------------------------

  // Ctrl+Z i ett vanligt textfält ångrade dokumentet bakom dialogen.
  await avsnitt('Ctrl+Z i ett vanligt textfält ångrade dokumentet bakom dialo', async () => {
    const dok = await skapa(bas, { titel: 'Ångra i fält', block: [stycke('Orörd text')] })
    await öppna(page, bas, dok.id)
    await page.click('.dok-stycke')
    await page.keyboard.press('End')
    await page.keyboard.type(' med tillägg')
    await page.waitForTimeout(1000)
    await meny(page, 'Redigera', 'ersatt')
    await page.fill('#ersatt-sok', 'abc')
    await page.keyboard.press('Control+z')
    await page.click('#ersattdialog button[value="stang"]')
    e2e.kolla('Ctrl+Z i sökfältet ångrar inte dokumentet',
      (await page.textContent('.dok-stycke')) === 'Orörd text med tillägg',
      await page.textContent('.dok-stycke'))
    await page.click('.dok-stycke')
    await page.keyboard.press('Control+z')
    e2e.kolla('Ctrl+Z i texten ångrar fortfarande',
      (await page.textContent('.dok-stycke')) === 'Orörd text')
  })

  // Innehållsförteckningen följde inte rubriken medan man skrev.
  await avsnitt('Innehållsförteckningen följde inte rubriken medan man skrev', async () => {
    const dok = await skapa(bas, {
      titel: 'Förteckning',
      block: [{ typ: 'innehallsforteckning' }, rubrik(1, 'Inledning'), stycke('Text'), rubrik(2, 'Bakgrund'), stycke('Mer text')],
    })
    await öppna(page, bas, dok.id)
    await page.click('.dok-rubrik-1')
    await page.keyboard.press('End')
    await page.keyboard.type(' och syfte')
    await page.waitForFunction(() =>
      document.querySelector('.dok-toc-text')?.textContent === 'Inledning och syfte', null, { timeout: 3000 })
      .then(() => e2e.kolla('innehållsförteckningen följer rubriken medan man skriver', true))
      .catch(async () => e2e.kolla('innehållsförteckningen följer rubriken medan man skriver', false,
        await page.textContent('.dok-toc-text')))
    await page.click('.dok-toc-rad >> nth=1')
    await page.waitForTimeout(150)
    e2e.kolla('en rad i förteckningen går till rubriken',
      await page.evaluate(() => document.activeElement?.classList.contains('dok-rubrik-2')))
    await page.keyboard.press('Shift+Tab')
    const radÄrKnapp = await page.evaluate(() => {
      const rad = document.querySelector('.dok-toc-rad')
      return rad.tagName === 'BUTTON' || rad.getAttribute('role') === 'link' || rad.tabIndex === 0
    })
    e2e.kolla('förteckningens rader nås med tangentbordet', radÄrKnapp)
  })

  // Inklistring över en markering tog bort formatering och länkar i hela stycket.
  await avsnitt('Inklistring över en markering tog bort formatering och länka', async () => {
    const dok = await skapa(bas, {
      titel: 'Klistra',
      block: [stycke('Hej ', { text: 'fet text', fet: true }, ' och ', { text: 'länk', lank: { href: 'https://example.org/' } }, ' slut.')],
    })
    await öppna(page, bas, dok.id)
    await markera(page, '.dok-stycke', 0, 3)
    await klistra(page, '.dok-stycke', { 'text/plain': 'Tjena' })
    e2e.kolla('inklistring över en markering behåller övrig formatering',
      (await page.textContent('.dok-stycke')) === 'Tjena fet text och länk slut.' &&
      (await page.textContent('.dok-stycke [data-fet="1"]')) === 'fet text' &&
      (await page.locator('.dok-stycke a').getAttribute('href')) === 'https://example.org/',
      await page.locator('.dok-stycke').innerHTML())
    await page.keyboard.press('Control+z')
    await page.waitForTimeout(100)
    e2e.kolla('inklistringen ångras i ett steg',
      (await page.textContent('.dok-stycke')) === 'Hej fet text och länk slut.',
      await page.textContent('.dok-stycke'))
  })

  // Import via menyn gav titeln "Rapport.docx" och nedladdningen "Rapport.docx.docx".
  await avsnitt('Import via menyn gav titeln "Rapport.docx" och nedladdningen', async () => {
    await page.goto(`${bas}/dokument`)
    await page.waitForSelector('#nytt-dokument')
    await page.setInputFiles('#filvaljare', {
      name: 'Årsmöte Östersund.DOCX',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: await readFile(join(ROT, 'tests/fixtures/docx/libreoffice.docx')),
    })
    await page.waitForURL(/\/dokument\?id=/)
    await page.waitForSelector('.dok-rubrik')
    e2e.kolla('importerad fil får titel utan filändelse',
      (await page.inputValue('#titel')) === 'Årsmöte Östersund', await page.inputValue('#titel'))
    e2e.kolla('rubriknivåer från LibreOffice behålls i vyn',
      (await page.locator('.dok-rubrik-1').count()) === 1 && (await page.locator('.dok-rubrik-2').count()) >= 2)
    e2e.kolla('LibreOffice-rubriker får inga påhittade nummer',
      (await page.locator('.dok-rubrik-nummer').count()) === 0)
    const [nedladdning] = await Promise.all([
      page.waitForEvent('download'),
      meny(page, 'Arkiv', 'ladda-ner'),
    ])
    e2e.kolla('nedladdningen heter som dokumentet, med å, ä och ö',
      nedladdning.suggestedFilename() === 'Årsmöte Östersund.docx', nedladdning.suggestedFilename())
  })

  // Markerad text var oläslig i mörkt läge: ljus text på ljus överstrykning.
  await avsnitt('Markerad text var oläslig i mörkt läge: ljus text på ljus öv', async () => {
    const dok = await skapa(bas, {
      titel: 'Mörkt',
      block: [
        stycke('Vanlig ', { text: 'överstruken', markering: '#fff176' }, ' ', { text: 'röd på gult', markering: '#fff176', farg: '#cc0000' }),
        { typ: 'tabell', rader: [[{ bakgrund: '#fff2cc', block: [stycke('Färgad cell')] }, { block: [stycke('Vanlig cell')] }]] },
      ],
    })
    const { page: mörk } = await e2e.nySida(browser)
    await mörk.emulateMedia({ colorScheme: 'dark' })
    await öppna(mörk, bas, dok.id)
    const kontrast = await mörk.evaluate(() => {
      // Chrome skriver färger som rgb(0–255) eller color(srgb 0–1).
      const lum = (färg) => {
        const skala = färg.startsWith('color(') ? 1 : 255
        const [r, g, b] = färg.replace(/^color\(srgb/, '').match(/[\d.]+/g).slice(0, 3).map((v) => {
          const c = Number(v) / skala
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const förhållande = (el) => {
        const stil = getComputedStyle(el)
        let yta = el
        while (yta && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(yta).backgroundColor)) yta = yta.parentElement
        const a = lum(stil.color)
        const b = lum(getComputedStyle(yta).backgroundColor)
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      }
      const span = document.querySelector('[data-markering]:not([data-farg])')
      const egen = document.querySelector('[data-markering][data-farg]')
      const td = document.querySelector('.dok-tabell td')
      const cell = td.querySelector('[contenteditable="true"]') ?? td
      return { span: förhållande(span), cell: förhållande(cell), egenFärg: getComputedStyle(egen).color }
    })
    e2e.kolla('överstruken text går att läsa i mörkt läge', kontrast.span >= 4.5, JSON.stringify(kontrast))
    e2e.kolla('text i färgad tabellcell går att läsa i mörkt läge', kontrast.cell >= 4.5, JSON.stringify(kontrast))
    e2e.kolla('användarens egen textfärg ändras inte', kontrast.egenFärg === 'rgb(204, 0, 0)', kontrast.egenFärg)
    await mörk.close()
  })

  // Ett snabbt sidbyte efter en ändring tappade texten när tjänstearbetaren styr sidan.
  await avsnitt('Ett snabbt sidbyte efter en ändring tappade texten när tjäns', async () => {
    const dok = await skapa(bas, { titel: 'Lämna sidan', block: [stycke('')] })
    await öppna(page, bas, dok.id)
    await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 5000 }).catch(() => {})
    await page.reload()
    await page.waitForSelector('.dok-stycke')
    const styrd = await page.evaluate(() => Boolean(navigator.serviceWorker?.controller))
    await page.click('.dok-stycke')
    await page.keyboard.type('Skrivet precis före sidbytet')
    page.once('dialog', (dialog) => dialog.accept())
    await page.goto(`${bas}/drive`)
    await page.waitForTimeout(1200)
    const efter = await läs(bas, dok.id)
    e2e.kolla('en ändring strax före sidbyte sparas',
      efter.block[0].runs?.[0]?.text === 'Skrivet precis före sidbytet',
      `tjänstearbetare: ${styrd}, text: ${JSON.stringify(efter.block[0].runs)}`)
    await öppna(page, bas, dok.id)
    await page.click('.dok-stycke')
    await page.keyboard.press('End')
    await page.keyboard.type(' och mer')
    await sparat(page)
    e2e.kolla('dokumentet går att spara vidare efter sidbytet',
      (await läs(bas, dok.id)).block[0].runs[0].text === 'Skrivet precis före sidbytet och mer' &&
      !(await page.locator('#konflikt').isVisible()))
  })

  // Vid konflikt fanns bara Ladda om, som kastar den egna texten.
  await avsnitt('Vid konflikt fanns bara Ladda om, som kastar den egna texten', async () => {
    const dok = await skapa(bas, { titel: 'Konflikt', block: [stycke('Gemensam start')] })
    const { page: a } = await e2e.nySida(browser)
    const { page: b } = await e2e.nySida(browser)
    await öppna(a, bas, dok.id)
    await öppna(b, bas, dok.id)
    await a.click('.dok-stycke')
    await a.keyboard.press('End')
    await b.click('.dok-stycke')
    await b.keyboard.press('End')
    await a.keyboard.type(' A')
    await b.keyboard.type(' B')
    await b.waitForSelector('#konflikt:not([hidden])', { timeout: 6000 })
    await b.keyboard.type(' fortsätter')
    const knapp = b.locator('#spara-kopia')
    e2e.kolla('konfliktraden erbjuder att spara en kopia', await knapp.isVisible().catch(() => false))
    if (await knapp.isVisible().catch(() => false)) {
      await Promise.all([b.waitForURL((url) => !url.search.includes(dok.id), { timeout: 6000 }), knapp.click()])
      await b.waitForSelector('.dok-stycke')
      const kopiaId = new URL(b.url()).searchParams.get('id')
      const kopia = await läs(bas, kopiaId)
      e2e.kolla('kopian innehåller den egna texten',
        kopia.block[0].runs[0].text === 'Gemensam start B fortsätter' && /min version/.test(kopia.titel),
        JSON.stringify([kopia.titel, kopia.block[0].runs]))
      e2e.kolla('originalet behåller den andras text',
        (await läs(bas, dok.id)).block[0].runs[0].text === 'Gemensam start A')
    }
    await a.close()
    await b.close()
  })
  // Tab i tabellens sista cell gjorde ingenting, eller hoppade in i nästa tabell.
  await avsnitt('Tab i sista cellen', async () => {
    const cell = (text) => ({ block: [stycke(text)] })
    const dok = await skapa(bas, {
      titel: 'Tabb',
      block: [
        { typ: 'tabell', rader: [[cell('A1'), cell('B1')]] },
        stycke('Mellan'),
        { typ: 'tabell', rader: [[cell('Annan tabell')]] },
      ],
    })
    await öppna(page, bas, dok.id)
    await page.locator('.dok-tabell >> nth=0').locator('td').last().click()
    await page.keyboard.press('Tab')
    await page.keyboard.type('A2')
    await page.keyboard.press('Tab')
    await page.keyboard.type('B2')
    const första = page.locator('.dok-tabell >> nth=0')
    e2e.kolla('Tab i sista cellen lägger till en rad och fortsätter där',
      (await första.locator('tr').count()) === 2 &&
      (await första.locator('td').allInnerTexts()).join('|') === 'A1|B1|A2|B2' &&
      (await page.locator('.dok-tabell >> nth=1').locator('td').innerText()) === 'Annan tabell',
      (await page.locator('.dok-tabell td').allInnerTexts()).join('|'))
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.type('!')
    e2e.kolla('Skift+Tab går till föregående cell',
      (await första.locator('td').nth(2).innerText()).includes('!'), (await första.locator('td').allInnerTexts()).join('|'))
    await sparat(page)
    e2e.kolla('den nya raden sparas', (await läs(bas, dok.id)).block[0].rader.length === 2)
  })

  // Utskrift från mörkt läge: förteckningen blev mörk text på mörk platta,
  // och sidbrytningens markering skrevs ut som en streckad linje med text.
  await avsnitt('Utskrift från mörkt läge', async () => {
    const dok = await skapa(bas, {
      titel: 'Utskrift',
      // Letter med smala marginaler: 612 × 792 punkter, 36 punkter upptill.
      sida: { bredd: 612, hojd: 792, marginal: { topp: 36, botten: 36, vanster: 54, hoger: 54 } },
      block: [{ typ: 'innehallsforteckning' }, rubrik(1, 'Första'), stycke('Text'), { typ: 'sidbrytning' }, rubrik(1, 'Andra')],
    })
    const { page: mörk } = await e2e.nySida(browser)
    await mörk.emulateMedia({ colorScheme: 'dark' })
    await öppna(mörk, bas, dok.id)
    // Skriv ut via menyn, som bygger utskriftens egna sidor. Själva
    // utskriftsdialogen ersätts, så att sidorna står kvar att mäta på.
    await mörk.evaluate(() => { window.print = () => {} })
    await meny(mörk, 'Arkiv', 'skriv-ut')
    await mörk.waitForSelector('#dok-utskrift .dok-toc', { state: 'attached' })
    await mörk.emulateMedia({ colorScheme: 'dark', media: 'print' })
    const utskrift = await mörk.evaluate(() => {
      const rot = document.querySelector('#dok-utskrift')
      const tal = (färg) => {
        const skala = färg.startsWith('color(') ? 1 : 255
        return färg.replace(/^color\(srgb/, '').match(/[\d.]+/g).slice(0, 3).map((v) => Number(v) / skala)
      }
      const lum = (färg) => {
        const [r, g, b] = tal(färg).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const platta = getComputedStyle(rot.querySelector('.dok-toc')).backgroundColor
      const text = getComputedStyle(rot.querySelector('.dok-toc-text')).color
      const a = lum(platta)
      const b = lum(text)
      const brytning = rot.querySelector('.dok-sidbrytning')
      const stil = brytning ? getComputedStyle(brytning) : null
      const sidstil = getComputedStyle(rot.querySelector('.dok-utskrift-sida'))
      return {
        bredd: Math.round(parseFloat(sidstil.width)),
        topp: Math.round(parseFloat(sidstil.paddingTop)),
        vänster: Math.round(parseFloat(sidstil.paddingLeft)),
        sidor: rot.querySelectorAll('.dok-utskrift-sida').length,
        plattaLjus: a > 0.7,
        kontrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
        brytningSyns: Boolean(stil) && stil.visibility !== 'hidden' &&
          (parseFloat(stil.borderTopWidth) > 0 || brytning.getBoundingClientRect().height > 1),
      }
    })
    e2e.kolla('förteckningen skrivs ut med mörk text på ljus botten', utskrift.plattaLjus && utskrift.kontrast >= 4.5, JSON.stringify(utskrift))
    e2e.kolla('utskriften får dokumentets sidstorlek och marginaler',
      utskrift.bredd === 816 && utskrift.topp === 48 && utskrift.vänster === 72, JSON.stringify(utskrift))
    e2e.kolla('sidbrytningens markering skrivs inte ut men bryter sidan',
      !utskrift.brytningSyns && utskrift.sidor === 2, JSON.stringify(utskrift))
    await mörk.close()
  })

  // --- Nya funktioner -----------------------------------------------

  await avsnitt('Ersätt en träff i taget', async () => {
    const dok = await skapa(bas, {
      titel: 'Ersätt en',
      block: [
        stycke('katt och ', { text: 'katt', fet: true }, ' igen'),
        { typ: 'lista', punkter: [{ niva: 0, runs: [{ text: 'en katt till' }] }] },
      ],
    })
    await öppna(page, bas, dok.id)
    await page.click('.dok-stycke')
    await page.keyboard.press('Control+h')
    e2e.kolla('Ctrl+H öppnar Sök och ersätt', await page.locator('#ersattdialog').evaluate((el) => el.open))
    await page.fill('#ersatt-sok', 'katt')
    await page.fill('#ersatt-med', 'kattunge')
    await page.click('#ersatt-en')
    e2e.kolla('första trycket på Ersätt visar träffen utan att ändra något',
      (await page.textContent('#ersatt-resultat')).startsWith('Träff 1 av 3') &&
      (await page.textContent('.dok-stycke')) === 'katt och katt igen',
      await page.textContent('#ersatt-resultat'))
    await page.click('#ersatt-nasta')
    e2e.kolla('Sök nästa räknar upp träffen',
      (await page.textContent('#ersatt-resultat')).startsWith('Träff 2 av 3'), await page.textContent('#ersatt-resultat'))
    await page.click('#ersatt-en')
    e2e.kolla('Ersätt byter bara den visade träffen och behåller formatet',
      (await page.textContent('.dok-stycke')) === 'katt och kattunge igen' &&
      (await page.textContent('.dok-stycke [data-fet="1"]')) === 'kattunge' &&
      (await page.textContent('.dok-lista-block li')) === 'en katt till',
      await page.locator('.dok-stycke').innerHTML())
    // "kattunge" innehåller själv sökordet: tre träffar finns kvar, och den
    // som visas ska vara listans, inte den nyss insatta.
    e2e.kolla('efter ersättningen visas nästa träff, inte den nyss insatta texten',
      /^Ersatt\. Träff 3 av 3/.test(await page.textContent('#ersatt-resultat')) &&
      (await page.textContent('#ersatt-resultat')).includes('en katt till'),
      await page.textContent('#ersatt-resultat'))
    await page.click('#ersatt-en')
    await page.click('#ersatt-en')
    e2e.kolla('sökningen börjar om från början och tar slut när allt är ersatt',
      (await page.textContent('.dok-stycke')) === 'kattunge och kattunge igen' &&
      (await page.textContent('.dok-lista-block li')) === 'en kattunge till',
      `${await page.textContent('.dok-stycke')} | ${await page.textContent('.dok-lista-block li')} | ${await page.textContent('#ersatt-resultat')}`)
    await page.click('#ersattdialog button[value="stang"]')
    await page.click('.dok-stycke')
    await page.keyboard.press('Control+z')
    await page.waitForTimeout(100)
    e2e.kolla('varje ersättning ångras för sig',
      (await page.textContent('.dok-stycke')) === 'katt och kattunge igen', await page.textContent('.dok-stycke'))
  })

  await avsnitt('Ordräkning', async () => {
    const dok = await skapa(bas, {
      titel: 'Ordräkning',
      block: [rubrik(1, 'En rubrik'), stycke('Fem ord står det här.'), stycke(''), stycke('Två till 🎉')],
    })
    await öppna(page, bas, dok.id)
    e2e.kolla('statusraden räknar hela dokumentet', (await page.textContent('#ord')) === '10 ord', await page.textContent('#ord'))
    await page.click('#ord')
    await page.waitForSelector('#ordrakningdialog[open]')
    const rad = async (fält) => (await page.locator(`#ordrakning-rader tr[data-falt="${fält}"] td`).allTextContents()).join('|')
    e2e.kolla('dialogen visar ord, tecken, stycken och lästid',
      (await rad('ord')) === '10|–' && (await rad('tecken')) === '40|–' &&
      (await rad('teckenUtanBlanksteg')) === '33|–' && (await rad('stycken')) === '3|–' &&
      (await rad('lästidMinuter')) === '1 min|–',
      [await rad('ord'), await rad('tecken'), await rad('teckenUtanBlanksteg'), await rad('stycken'), await rad('lästidMinuter')].join(' / '))
    await page.keyboard.press('Escape')
    await markera(page, '[data-block="1"]', 0, 7)
    await page.waitForFunction(() => document.querySelector('#ord').textContent === '2 av 10 ord', null, { timeout: 3000 })
      .then(() => e2e.kolla('statusraden visar markeringens ord', true))
      .catch(async () => e2e.kolla('statusraden visar markeringens ord', false, await page.textContent('#ord')))
    await page.keyboard.press('Control+Shift+C')
    await page.waitForSelector('#ordrakningdialog[open]')
    e2e.kolla('Ctrl+Shift+C räknar markeringen',
      (await rad('ord')) === '10|2' && (await rad('tecken')) === '40|7', `${await rad('ord')} / ${await rad('tecken')}`)
    e2e.kolla('dialogen har rubrik och kolumnrubriker för skärmläsare',
      (await page.locator('#ordrakningdialog').getAttribute('aria-labelledby')) === 'ordrakning-rubrik' &&
      (await page.locator('#ordrakningdialog th[scope="col"]').count()) === 2 &&
      (await page.locator('#ordrakningdialog th[scope="row"]').count()) === 5)
    await page.keyboard.press('Escape')
    await meny(page, 'Verktyg', 'ordrakning').catch(() => {})
    e2e.kolla('Ordräkning finns i menyn', await page.locator('#ordrakningdialog').evaluate((el) => el.open))
    await page.keyboard.press('Escape')
  })

  await avsnitt('Versionshistorik', async () => {
    const dok = await skapa(bas, { titel: 'Versioner', block: [rubrik(1, 'Ursprunglig rubrik'), stycke('Ursprunglig text.')] })
    await öppna(page, bas, dok.id)
    await meny(page, 'Arkiv', 'versioner')
    await page.waitForSelector('#versionsdialog[open]')
    await page.waitForFunction(() => /Inga äldre versioner/.test(document.querySelector('#versioner-besked').textContent))
    e2e.kolla('ett nytt dokument har inga äldre versioner',
      (await page.locator('.versioner-rad').count()) === 0 && await page.locator('#versioner-aterstall').isDisabled())
    await page.click('#versionsdialog form button')
    await page.click('[data-block="1"]')
    await page.keyboard.press('End')
    await page.keyboard.type(' Tillagd mening.')
    await sparat(page)
    await meny(page, 'Arkiv', 'versioner')
    await page.waitForSelector('.versioner-rad')
    e2e.kolla('första sparningen lämnar läget före ändringen som version',
      (await page.locator('.versioner-rad').count()) === 1 &&
      /2 ord|4 ord/.test(await page.textContent('.versioner-rad .versioner-detalj')),
      await page.textContent('.versioner-rad'))
    await page.click('.versioner-rad')
    await page.waitForSelector('#versioner-visning .versioner-rubrik')
    e2e.kolla('förhandsvisningen visar den äldre texten',
      (await page.textContent('#versioner-visning')).includes('Ursprunglig text.') &&
      !(await page.textContent('#versioner-visning')).includes('Tillagd mening'),
      await page.textContent('#versioner-visning'))
    e2e.kolla('vald version är markerad för skärmläsare',
      (await page.locator('.versioner-rad').getAttribute('aria-pressed')) === 'true')

    await page.click('#versioner-spara')
    await page.fill('#fraga-falt', 'Skickad till styrelsen')
    await page.click('.fraga-ok')
    await page.waitForSelector('.versioner-rad:has-text("Skickad till styrelsen")')
    e2e.kolla('en version kan sparas med namn', (await page.locator('.versioner-rad').count()) === 2)

    await page.click('.versioner-rad >> nth=1')
    await page.waitForFunction(() => !document.querySelector('#versioner-aterstall').disabled)
    await page.click('#versioner-aterstall')
    await Promise.all([
      page.waitForEvent('load'),
      page.click('.bekrafta-ok, dialog[open] button[value="ok"]'),
    ])
    await page.waitForSelector('[data-block="1"]')
    e2e.kolla('återställningen ger dokumentet den äldre texten',
      (await page.textContent('[data-block="1"]')) === 'Ursprunglig text.', await page.textContent('[data-block="1"]'))
    const påServern = await läs(bas, dok.id)
    e2e.kolla('servern har den återställda texten som ny version',
      påServern.block[1].runs[0].text === 'Ursprunglig text.' && påServern.version >= 3, `version ${påServern.version}`)
    const versioner = (await (await fetch(`${bas}/api/dokument/${dok.id}/versioner`)).json()).versioner
    e2e.kolla('läget före återställningen finns kvar som version',
      versioner[0].namn === 'Före återställning' && versioner.length === 3, JSON.stringify(versioner.map((v) => v.namn)))
    await page.click('[data-block="1"]')
    await page.keyboard.press('End')
    await page.keyboard.type(' Fortsätter.')
    await sparat(page)
    e2e.kolla('dokumentet går att skriva vidare i efter återställningen',
      (await läs(bas, dok.id)).block[1].runs[0].text === 'Ursprunglig text. Fortsätter.' &&
      !(await page.locator('#konflikt').isVisible()))
  })

  // --- Alla teman, skrivbord och mobil, ljust och mörkt -------------

  await avsnitt('Nya funktioner i alla teman', async () => {
    const dok = await skapa(bas, {
      titel: 'Temakontroll',
      block: [
        { typ: 'innehallsforteckning' },
        rubrik(1, 'Första rubriken'),
        stycke('Vanlig text, ', { text: 'överstruken', markering: '#fff176' }, ' och ', { text: 'mörk yta', markering: '#1a237e' }, '.'),
        rubrik(2, 'Andra rubriken'),
        { typ: 'tabell', rader: [[{ bakgrund: '#fff2cc', block: [stycke('Färgad cell')] }, { block: [stycke('Vanlig cell')] }]] },
      ],
    })
    await fetch(`${bas}/api/dokument/${dok.id}/versioner`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ namn: 'Första utkastet' }),
    })

    // Mäter kontrast mellan text och närmaste målade yta bakom den.
    const mät = () => {
      // Chrome skriver färger som rgb(0–255) eller color(srgb 0–1).
      const lum = (färg) => {
        const skala = färg.startsWith('color(') ? 1 : 255
        const [r, g, b] = färg.replace(/^color\(srgb/, '').match(/[\d.]+/g).slice(0, 3).map((v) => {
          const c = Number(v) / skala
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const kontrast = (el) => {
        let yta = el
        while (yta && /rgba\(.*, 0\)|transparent/.test(getComputedStyle(yta).backgroundColor)) yta = yta.parentElement
        const a = lum(getComputedStyle(el).color)
        const b = lum(yta ? getComputedStyle(yta).backgroundColor : 'rgb(255,255,255)')
        return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 10) / 10
      }
      const dialog = document.querySelector('dialog[open]')
      const ruta = dialog?.getBoundingClientRect()
      const utanför = dialog
        ? [...dialog.querySelectorAll('button, input, td, th')].filter((el) => {
          const r = el.getBoundingClientRect()
          return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1)
        }).length
        : 0
      return {
        kontrast: Object.fromEntries([...document.querySelectorAll('[data-mat]')].map((el) => [el.dataset.mat, kontrast(el)])),
        sidbredd: document.documentElement.scrollWidth - innerWidth,
        dialogInom: ruta ? ruta.left >= -1 && ruta.right <= innerWidth + 1 && ruta.top >= -1 && ruta.bottom <= innerHeight + 1 : true,
        utanför,
      }
    }
    // En mätpunkt som inte finns är en brist, inte en tyst lucka.
    const saknade = []
    const märk = async (page, par) => saknade.push(...await page.evaluate((lista) => {
      for (const el of document.querySelectorAll('[data-mat]')) delete el.dataset.mat
      const saknas = []
      for (const [namn, selektor] of lista) {
        const el = document.querySelector(selektor)
        if (el) el.dataset.mat = namn
        else saknas.push(namn)
      }
      return saknas
    }, par))

    const brister = []
    for (const bredd of [1280, 390]) {
      for (const schema of ['light', 'dark']) {
        const { page: sida, kontext } = await e2e.nySida(browser, { viewport: { width: bredd, height: bredd === 390 ? 780 : 800 } })
        sida.setDefaultTimeout(6000)
        await sida.emulateMedia({ colorScheme: schema })
        await sida.addInitScript(() => {
          const tema = sessionStorage.getItem('prov-tema')
          if (tema) localStorage.setItem('ting-tema', tema)
        })
        await sida.goto(`${bas}/dokument`)
        for (const tema of TEMAN) {
          const var_ = `${tema} ${bredd} ${schema}`
          await sida.evaluate((namn) => sessionStorage.setItem('prov-tema', namn), tema)
          await öppna(sida, bas, dok.id)
          if ((await sida.evaluate(() => document.documentElement.dataset.tema)) !== tema) brister.push(`${var_}: temat valdes inte`)

          // Dokumentytan: förteckning och bläck på användarens ytor.
          await märk(sida, [
            ['förteckning', '.dok-toc-rad .dok-toc-text'],
            ['överstruket', '[data-markering="#fff176"]'],
            ['mörk yta', '[data-markering="#1a237e"]'],
            ['färgad cell', '.dok-tabell td.dok-ljus-yta'],
            ['ordräknare', '#ord'],
          ])
          let m = await sida.evaluate(mät)
          for (const [namn, värde] of Object.entries(m.kontrast)) if (värde < 4.5) brister.push(`${var_}: ${namn} kontrast ${värde}`)
          if (m.sidbredd > 1) brister.push(`${var_}: sidan rullar i sidled ${m.sidbredd}px`)
          const ytfärg = await sida.evaluate(() => getComputedStyle(document.querySelector('[data-markering="#fff176"]')).backgroundColor)
          if (ytfärg !== 'rgb(255, 241, 118)') brister.push(`${var_}: överstrykningens färg ändrad till ${ytfärg}`)

          if (tema === 'cartoon' || tema === 'libreoffice') await sida.screenshot({ path: join(ROT, 'var/design-skarmbilder/claude-2/dokument', `sida-${tema}-${bredd}-${schema}.png`) })

          // Ordräkning.
          await sida.click('#ord')
          await sida.waitForSelector('#ordrakningdialog[open]')
          await märk(sida, [['ordräkning tal', '#ordrakning-rader td'], ['ordräkning rad', '#ordrakning-rader th'], ['ordräkning not', '#ordrakning-not']])
          m = await sida.evaluate(mät)
          for (const [namn, värde] of Object.entries(m.kontrast)) if (värde < 4.5) brister.push(`${var_}: ${namn} kontrast ${värde}`)
          if (!m.dialogInom || m.utanför) brister.push(`${var_}: ordräkningen ryms inte (${m.utanför} utanför)`)
          if (tema === 'svartvit' || tema === 'candy') await sida.screenshot({ path: join(ROT, 'var/design-skarmbilder/claude-2/dokument', `ordrakning-${tema}-${bredd}-${schema}.png`) })
          await sida.keyboard.press('Escape')

          // Sök och ersätt med träffräknare.
          await sida.keyboard.press('Control+h')
          await sida.waitForSelector('#ersattdialog[open]')
          await sida.fill('#ersatt-sok', 'rubriken')
          await sida.click('#ersatt-en')
          await märk(sida, [['träfftext', '#ersatt-resultat'], ['träff', '#ersatt-resultat mark'], ['ersätt-knapp', '#ersatt-en']])
          m = await sida.evaluate(mät)
          for (const [namn, värde] of Object.entries(m.kontrast)) if (värde < 4.5) brister.push(`${var_}: ${namn} kontrast ${värde}`)
          if (!m.dialogInom || m.utanför) brister.push(`${var_}: sök och ersätt ryms inte (${m.utanför} utanför)`)
          if (!(await sida.textContent('#ersatt-resultat')).startsWith('Träff 1 av 2')) brister.push(`${var_}: träffräknaren visar ${await sida.textContent('#ersatt-resultat')}`)
          if (tema === '8-bit' || tema === 'ting') await sida.screenshot({ path: join(ROT, 'var/design-skarmbilder/claude-2/dokument', `ersatt-${tema}-${bredd}-${schema}.png`) })
          await sida.keyboard.press('Escape')

          // Versionshistorik.
          await sida.evaluate(() => document.querySelector('[data-kommando="versioner"]').click())
          await sida.waitForSelector('.versioner-rad')
          await sida.click('.versioner-rad')
          await sida.waitForSelector('#versioner-visning .versioner-rubrik')
          await märk(sida, [
            ['versionsrad', '.versioner-rad .versioner-tid'], ['versionsdetalj', '.versioner-rad .versioner-detalj'],
            ['version text', '#versioner-visning .versioner-rubrik'], ['version överstruket', '#versioner-visning .dok-ljus-yta'],
            ['version mörk yta', '#versioner-visning .dok-mork-yta'], ['version färgad cell', '#versioner-visning td.dok-ljus-yta p'],
            ['versionsbesked', '#versioner-besked'], ['återställ-knapp', '#versioner-aterstall'],
          ])
          m = await sida.evaluate(mät)
          for (const [namn, värde] of Object.entries(m.kontrast)) if (värde < 4.5) brister.push(`${var_}: ${namn} kontrast ${värde}`)
          if (!m.dialogInom || m.utanför) brister.push(`${var_}: versionshistoriken ryms inte (${m.utanför} utanför)`)
          const synliga = await sida.evaluate(() => ['#versioner-spara', '#versioner-aterstall', '.versioner-rad', '#versioner-visning']
            .every((selektor) => {
              const r = document.querySelector(selektor).getBoundingClientRect()
              return r.width > 40 && r.height > 20 && r.bottom <= innerHeight + 1
            }))
          if (!synliga) brister.push(`${var_}: versionshistorikens delar syns inte`)
          if (['svartvit', 'flower-power', 'microsoft'].includes(tema)) await sida.screenshot({ path: join(ROT, 'var/design-skarmbilder/claude-2/dokument', `versioner-${tema}-${bredd}-${schema}.png`) })
          await sida.keyboard.press('Escape')
        }
        await kontext.close()
      }
    }
    e2e.kolla('nya funktioner håller i tio teman, skrivbord och 390 px, ljust och mörkt (40 varianter)',
      brister.length === 0 && saknade.length === 0, [...new Set(saknade)].map((namn) => `saknas: ${namn}`).concat(brister).slice(0, 12).join(' | ') + (brister.length > 12 ? ` … ${brister.length} brister` : ''))
  })

  // --- Trohet mot Word-förlagor ---------------------------------------

  await avsnitt('Word-trohet: band, bildjustering, fotnoter per sida och förteckning', async () => {
    const band = {
      typ: 'stycke', justering: 'center', bakgrund: '#156d77', helbredd: true,
      runs: [{ text: 'BIG AKWA BUSINESS PLAN', fet: true, storlek: 10, farg: '#000000', teckensnitt: 'Arial' }],
    }
    const långt = (nr) => stycke(`Stycke ${nr}. ` + 'Marginaljusterad brödtext som fyller en rad. '.repeat(6))
    const block = []
    for (let i = 1; i <= 26; i += 1) {
      block.push({ ...långt(i), justering: 'justera', luftEfter: 6, radavstand: 1.15 })
      if (i === 2) block[block.length - 1].runs.push({ text: '*', fotnot: `Not till stycke ${i}` })
      if (i === 24) block[block.length - 1].runs.push({ text: '*', fotnot: `Not till stycke ${i}` })
    }
    block.unshift(rubrik(1, 'Rubrik ett'))
    block.splice(1, 0, { typ: 'innehallsforteckning', utanRubrik: true })
    block.push(rubrik(2, 'Rubrik två'))
    const dok = await skapa(bas, {
      titel: 'Word-trohet',
      sida: { bredd: 612, hojd: 792, marginal: { topp: 72, botten: 72, vanster: 90, hoger: 42.5 }, visaSidnummer: true },
      stilar: { Normal: { teckensnitt: 'Arial', storlek: 11 }, 'footnote text': { storlek: 7.5, kursiv: true, farg: '#595959' } },
      block,
      sidhuvud: [band],
      sidfot: [{ typ: 'stycke', justering: 'hoger', runs: [{ text: '1', sidnummer: 'sida' }] }],
    })
    await öppna(page, bas, dok.id)
    await page.waitForTimeout(400)

    const skärm = await page.evaluate(() => {
      const rad = document.querySelector('#sidhuvud [data-huvudrad]')
      const fot = document.querySelector('#sidfot [data-sidnummer]')
      const toc = document.querySelector('.dok-toc')
      const utfyllnad = document.querySelector('.dok-toc-utfyllnad')
      const sidnr = document.querySelector('.dok-toc-sida')
      const stycke = document.querySelector('.dok-stycke')
      return {
        bandFärg: rad && getComputedStyle(rad).backgroundColor,
        bandCentrerat: rad && getComputedStyle(rad).textAlign === 'center',
        bandBreddare: rad ? rad.getBoundingClientRect().width >
          document.querySelector('#dok-innehall').getBoundingClientRect().width : false,
        fotHöger: fot && getComputedStyle(fot.parentElement).textAlign === 'right',
        tocRam: toc && getComputedStyle(toc).borderBottomWidth,
        utfyllnad: utfyllnad && getComputedStyle(utfyllnad).borderBottomStyle,
        sidnrText: sidnr?.textContent ?? '',
        justerat: stycke && getComputedStyle(stycke).textAlign === 'justify',
        luft: stycke && getComputedStyle(stycke).marginBottom,
        notlistor: document.querySelectorAll('.dok-noter').length,
        notPåEgenSida: [...document.querySelectorAll('.dok-sidspacer .dok-noter')].length,
        notGrad: (() => {
          const n = document.querySelector('.dok-noter')
          return n ? getComputedStyle(n).fontSize : ''
        })(),
      }
    })
    e2e.kolla('sidhuvudets band får sin färg och går utanför textytan',
      skärm.bandFärg === 'rgb(21, 109, 119)' && skärm.bandCentrerat && skärm.bandBreddare, JSON.stringify(skärm))
    e2e.kolla('sidfotens sidnummerfält behåller sin högerställning', Boolean(skärm.fotHöger), JSON.stringify(skärm))
    e2e.kolla('förteckningen har punktutfyllnad och bara talet som sidnummer',
      skärm.utfyllnad === 'dotted' && /^\d+$/.test(skärm.sidnrText) && skärm.tocRam === '0px', JSON.stringify(skärm))
    e2e.kolla('marginaljustering och styckeluft följer med från modellen',
      skärm.justerat && skärm.luft === '8px', JSON.stringify(skärm))
    e2e.kolla('fotnoterna delas upp per sida i dokumentets notstil',
      skärm.notlistor >= 2 && skärm.notPåEgenSida >= 1 && skärm.notGrad === '10px', JSON.stringify(skärm))

    await page.evaluate(() => { window.print = () => {} })
    await meny(page, 'Arkiv', 'skriv-ut')
    await page.waitForSelector('#dok-utskrift .dok-utskrift-sida', { state: 'attached' })
    const utskrift = await page.evaluate(() => {
      const sidor = [...document.querySelectorAll('.dok-utskrift-sida')]
      return {
        sidor: sidor.length,
        bandPåAlla: sidor.every((s) => s.querySelector('.dok-utskrift-sidhuvud [data-bakgrund]')),
        nummer: sidor.map((s) => s.querySelector('.dok-utskrift-sidfot [data-sidnummer]')?.textContent ?? ''),
        noter: sidor.filter((s) => s.querySelector('.dok-noter')).length,
      }
    })
    e2e.kolla('utskriften upprepar sidhuvudets band på varje sida',
      utskrift.sidor >= 2 && utskrift.bandPåAlla, JSON.stringify(utskrift))
    e2e.kolla('varje utskriven sida får sitt eget sidnummer ur fältet',
      utskrift.nummer.join(',') === utskrift.nummer.map((_, i) => String(i + 1)).join(','), JSON.stringify(utskrift))
    e2e.kolla('fotnoterna står på de sidor där noterna finns',
      utskrift.noter >= 2, JSON.stringify(utskrift))
    await page.evaluate(() => document.querySelector('#dok-utskrift')?.remove())
  })

  await avsnitt('Word-trohet: ankrad bild flyter vid sidan av texten', async () => {
    const fil = await (await fetch(`${bas}/api/drive/filer?namn=punkt.png`, {
      method: 'POST',
      headers: { 'content-type': 'image/png' },
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64'),
    })).json()
    const dok = await skapa(bas, {
      titel: 'Flytande bild',
      block: [
        stycke('Inledning.'),
        { typ: 'bild', fil: fil.id, bredd: 120, hojd: 120, flyt: 'hoger' },
        { ...stycke('Texten ska löpa bredvid bilden. '.repeat(14)), justering: 'justera' },
      ],
    })
    await öppna(page, bas, dok.id)
    await page.waitForTimeout(300)
    const mått = await page.evaluate(() => {
      const bild = document.querySelector('.dok-bild')
      const text = document.querySelectorAll('.dok-stycke')[1]
      return {
        flyt: bild && getComputedStyle(bild).float,
        bildHöger: bild && text
          ? bild.getBoundingClientRect().right > text.getBoundingClientRect().right - 2 : false,
        delarRad: bild && text
          ? bild.getBoundingClientRect().top < text.getBoundingClientRect().bottom : false,
      }
    })
    e2e.kolla('en ankrad bild flyter till höger och texten löper bredvid',
      mått.flyt === 'right' && mått.bildHöger && mått.delarRad, JSON.stringify(mått))
  })

  await avsnitt('Word-trohet: tabellens bredd och cellernas justering', async () => {
    const cell = (text, justering, lodratt) => ({
      block: [{ typ: 'stycke', runs: [{ text }], ...(justering ? { justering } : {}) }],
      ...(lodratt ? { lodratt } : {}),
    })
    const dok = await skapa(bas, {
      titel: 'Smal tabell',
      block: [{
        typ: 'tabell',
        kolumnbredder: [90, 70, 60],
        rader: [
          [cell('Post', 'center', 'mitt'), cell('Antal', 'center'), cell('Summa', 'hoger')],
          [cell('Foder'), cell('12', 'center'), cell('6585', 'hoger')],
        ],
      }],
    })
    await öppna(page, bas, dok.id)
    await page.waitForTimeout(200)
    const mått = await page.evaluate(() => {
      const tabell = document.querySelector('.dok-tabell')
      const rader = [...tabell.querySelectorAll('tr')]
      const celler = [...rader[0].children, ...rader[1].children]
      return {
        bredd: Math.round(tabell.getBoundingClientRect().width),
        yta: Math.round(tabell.parentElement.getBoundingClientRect().width),
        justering: celler.map((td) => getComputedStyle(td).textAlign),
        lodratt: getComputedStyle(rader[0].children[0]).verticalAlign,
      }
    })
    e2e.kolla('en smal Word-tabell stretchas inte ut till hela textytan',
      Math.abs(mått.bredd - 220) <= 4 && mått.yta > mått.bredd + 100, JSON.stringify(mått))
    e2e.kolla('cellernas justering följer med från Word',
      JSON.stringify(mått.justering) === JSON.stringify(
        ['center', 'center', 'right', 'start', 'center', 'right']),
      JSON.stringify(mått.justering))
    e2e.kolla('cellens lodräta läge följer med från Word',
      mått.lodratt === 'middle', mått.lodratt)
  })

  await avsnitt('Word-trohet: hård sidbrytning avslutar sidan', async () => {
    const dok = await skapa(bas, {
      titel: 'Hård brytning',
      block: [
        stycke('Första sidan.'),
        { typ: 'sidbrytning' },
        ...Array.from({ length: 30 }, (_, i) => stycke(`Rad ${i + 1} på andra sidan.`)),
      ],
    })
    await öppna(page, bas, dok.id)
    await page.waitForTimeout(400)
    const mått = await page.evaluate(() => {
      const rot = document.querySelector('#dok-innehall')
      const brytning = rot.querySelector('.dok-sidbrytning')
      const före = brytning.previousElementSibling
      return {
        spacerFöre: före?.classList.contains('dok-sidspacer') ?? false,
        spacerHöjd: Math.round(före?.getBoundingClientRect().height ?? 0),
      }
    })
    e2e.kolla('en hård sidbrytning fyller ut sidan före den',
      mått.spacerFöre && mått.spacerHöjd > 200, JSON.stringify(mått))
    await page.evaluate(() => { window.print = () => {} })
    await page.evaluate(() => {
      document.querySelector('.meny summary').parentElement.open = true
      document.querySelector('[data-kommando="skriv-ut"]').click()
    })
    await page.waitForSelector('#dok-utskrift .dok-utskrift-sida', { state: 'attached' })
    const utskrift = await page.evaluate(() => {
      const sidor = [...document.querySelectorAll('.dok-utskrift-sida')]
      return {
        antal: sidor.length,
        första: sidor[0].querySelector('.dok-utskrift-innehall').textContent.trim(),
        svämmar: sidor.some((s) => {
          const st = getComputedStyle(s)
          const plats = parseFloat(st.height) - parseFloat(st.paddingTop) - parseFloat(st.paddingBottom)
          return s.querySelector('.dok-utskrift-innehall').scrollHeight > plats + 2
        }),
      }
    })
    e2e.kolla('brytningen ger en egen sida och ingen sida svämmar över',
      utskrift.antal >= 2 && utskrift.första === 'Första sidan.' && !utskrift.svämmar,
      JSON.stringify(utskrift))
    await page.evaluate(() => document.querySelector('#dok-utskrift')?.remove())
  })

}
