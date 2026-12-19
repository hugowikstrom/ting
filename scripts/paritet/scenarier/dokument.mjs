// Skrivaren: kärnflödet, export efter senaste ändring och spargränsen.
// H2 kräver att exporten väntar in autosparningen; H3 att PUT tillåter samma
// storlek som importen.

import { join } from 'node:path'
import { ROT } from '../../e2e/hjalp.mjs'
import { lasZip } from '../../../server/ooxml/zip.mjs'
import { laddaNer, menyVal, nedladdningensText, öppna, sidfelText } from '../atgarder.mjs'

async function nyttDokument(ctx, titel = 'Paritet') {
  await öppna(ctx.page, ctx.bas, '/dokument')
  await ctx.page.waitForSelector('#nytt-dokument')
  await ctx.page.click('#nytt-dokument')
  await ctx.page.waitForURL(/\/dokument\?id=/)
  await ctx.page.waitForSelector('.dok-stycke')
  await ctx.page.fill('#titel', titel)
  return new URL(ctx.page.url()).searchParams.get('id')
}

function docxText(data) {
  const xml = lasZip(data).get('word/document.xml')?.toString('utf8') ?? ''
  return xml.replace(/<[^>]+>/g, '')
}

export const scenarier = [
  {
    id: 'dokument/skapa-och-ladda-om',
    app: 'dokument',
    titel: 'Skapa, skriv, spara och ladda om',
    taggar: ['smoke', 'visuell', 'dokument'],
    async kör(ctx) {
      await ctx.steg('skapa dokument', async () => {
        const id = await nyttDokument(ctx, 'Mötesanteckningar')
        ctx.kolla('nytt dokument öppnas', Boolean(id))
        await ctx.page.click('.dok-stycke')
        await ctx.page.keyboard.type('Dagordning')
        await ctx.page.selectOption('#stilval', 'Rubrik1')
        await ctx.page.waitForSelector('.dok-rubrik')
        ctx.kolla(
          'rubriken skapas',
          (await ctx.page.textContent('.dok-rubrik')) === 'Dagordning',
        )
      })

      await ctx.steg('spara och ladda om', async () => {
        await ctx.page.waitForFunction(
          () => /Sparat/.test(document.querySelector('#sparat')?.textContent ?? ''),
          null,
          { timeout: 8000 },
        )
        await ctx.page.reload({ waitUntil: 'load' })
        await ctx.page.waitForSelector('.dok-rubrik')
        ctx.kolla('titeln finns kvar', (await ctx.page.inputValue('#titel')) === 'Mötesanteckningar')
        ctx.kolla(
          'rubriken finns kvar',
          (await ctx.page.textContent('.dok-rubrik')) === 'Dagordning',
        )
      })

      await ctx.steg('inga sidfel', async () => {
        ctx.kolla('inga sidfel i skrivaren', ctx.fel.length === 0, sidfelText(ctx))
      })
    },
  },

  {
    id: 'dokument/export-efter-ändring',
    app: 'dokument',
    titel: 'Export innehåller senaste ändringen',
    taggar: ['export'],
    async kör(ctx) {
      await ctx.steg('skriv och ladda ner direkt', async () => {
        const id = await nyttDokument(ctx, 'Exportprov')
        await ctx.page.click('.dok-stycke')
        await ctx.page.keyboard.type('Unik markör 4711')
        const nedladdning = await laddaNer(ctx.page, async () => {
          await menyVal(ctx.page, 'ladda-ner')
        })
        const { data } = await nedladdningensText(nedladdning)
        ctx.kolla(
          'nedladdad DOCX innehåller senaste texten',
          data.length > 0 && docxText(data).includes('Unik markör 4711'),
          `${data.length} byte, id ${id}`,
          { allvar: 'P2', klass: 'import-export' },
        )
      })
    },
  },

  {
    id: 'dokument/stor-sparning',
    app: 'dokument',
    titel: 'Ett dokument över 2 MiB kan sparas',
    taggar: ['dataforlust'],
    async kör(ctx) {
      await ctx.steg('spara ett stort dokument', async () => {
        const svar = await fetch(`${ctx.bas}/api/dokument`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ titel: 'Stort dokument' }),
        })
        const dok = await svar.json()

        const text = 'x'.repeat(2_200_000)
        const spara = await fetch(`${ctx.bas}/api/dokument/${dok.id}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            version: dok.version,
            titel: dok.titel,
            block: [{ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [{ text }] }],
          }),
        })
        ctx.kolla(
          '2,2 MiB sparas utan 413',
          spara.status === 200,
          `PUT svarade ${spara.status}`,
          { allvar: 'P1', klass: 'beteende' },
        )
      })
    },
  },

  {
    id: 'dokument/formatverktyg',
    app: 'dokument',
    titel: 'Typsnitt, storlek, färg och genvägar',
    taggar: ['dokument', 'funktion'],
    async kör(ctx) {
      await ctx.steg('formatera ett texturval', async () => {
        await nyttDokument(ctx, 'Formatprov')
        await ctx.page.click('.dok-stycke')
        await ctx.page.keyboard.type('Formaterad text')
        await ctx.page.evaluate(() => {
          const el = document.querySelector('.dok-stycke')
          const intervall = document.createRange()
          intervall.selectNodeContents(el)
          const urval = window.getSelection()
          urval.removeAllRanges()
          urval.addRange(intervall)
        })

        await ctx.page.selectOption('#teckensnitt', 'Arial')
        await ctx.page.selectOption('#storlek', '18')
        const stil = await ctx.page.locator('.dok-stycke span').first().evaluate((el) => ({
          familj: el.style.fontFamily,
          storlek: el.style.fontSize,
        }))
        ctx.kolla(
          'teckensnitt och storlek tillämpas',
          stil.familj.includes('Arial') && stil.storlek === '18pt',
          JSON.stringify(stil),
          { allvar: 'P3', klass: 'funktion' },
        )
      })

      await ctx.steg('Ctrl+B och Ctrl+K', async () => {
        await ctx.page.evaluate(() => {
          const el = document.querySelector('.dok-stycke')
          const intervall = document.createRange()
          intervall.selectNodeContents(el)
          const urval = window.getSelection()
          urval.removeAllRanges()
          urval.addRange(intervall)
        })
        await ctx.page.keyboard.press('Control+b')
        await ctx.page.waitForTimeout(80)
        ctx.kolla(
          'Ctrl+B gör texten fet',
          (await ctx.page.locator('.dok-stycke span[data-fet="1"]').count()) > 0,
        )

        await ctx.page.keyboard.press('Control+k')
        await ctx.page.waitForSelector('#textdialog[open]')
        await ctx.page.fill('#textdialog-falt', 'https://example.com')
        await ctx.page.click('#textdialog-form button[value="ok"]')
        await ctx.page.waitForSelector('.dok-stycke a')
        ctx.kolla('Ctrl+K infogar en länk', true)
      })

      await ctx.steg('storlek +/- och rensa formatering', async () => {
        await ctx.page.evaluate(() => {
          const el = document.querySelector('.dok-stycke')
          const intervall = document.createRange()
          intervall.selectNodeContents(el)
          const urval = window.getSelection()
          urval.removeAllRanges()
          urval.addRange(intervall)
        })
        await ctx.page.click('#storlek-storre')
        await ctx.page.click('#storlek-storre')
        const storlek = await ctx.page.locator('.dok-stycke > *').first().evaluate((el) => el.style.fontSize)
        ctx.kolla('A+ ökar teckenstorleken', storlek === '22pt', storlek)

        await ctx.page.evaluate(() => {
          const el = document.querySelector('.dok-stycke')
          const intervall = document.createRange()
          intervall.selectNodeContents(el)
          const urval = window.getSelection()
          urval.removeAllRanges()
          urval.addRange(intervall)
        })
        await ctx.page.click('#rensa-format')
        const rensad = await ctx.page.locator('.dok-stycke > *').first().evaluate((el) => ({
          fet: el.dataset.fet ?? '',
          familj: el.style.fontFamily,
          storlek: el.style.fontSize,
        }))
        ctx.kolla(
          'Rensa format tar bort fet och storlek',
          rensad.fet === '' && rensad.familj === '' && rensad.storlek === '',
          JSON.stringify(rensad),
          { allvar: 'P3', klass: 'funktion' },
        )
      })

      await ctx.steg('checklista och radavstånd', async () => {
        await ctx.page.click('.dok-stycke')
        await ctx.page.click('[data-lista="checklista"]')
        await ctx.page.waitForSelector('.dok-checklista input[type="checkbox"]')
        const bockad = await ctx.page.locator('.dok-checklista input[type="checkbox"]').count()
        ctx.kolla('checklistan får en kryssruta', bockad === 1, `${bockad} rutor`)

        await ctx.page.locator('.dok-checklista input[type="checkbox"]').first().check()
        await ctx.page.waitForTimeout(100)
        const markerad = await ctx.page.locator('.dok-checklista input[type="checkbox"]').first().isChecked()
        ctx.kolla('kryssrutan kan bockas', markerad === true, String(markerad))

        await ctx.page.selectOption('#radavstand', '1.5')
        const rad = await ctx.page.locator('.dok-checklista li').first().evaluate((el) => el.style.lineHeight)
        ctx.kolla('radavståndet tillämpas', rad === '1.5', rad)
      })

      await ctx.steg('Alt+ned flyttar stycket', async () => {
        if ((await ctx.page.locator('.dok-stycke').count()) === 0) {
          await ctx.page.locator('.dok-checklista li').first().click()
          await ctx.page.click('[data-lista="checklista"]')
        }
        await ctx.page.click('.dok-stycke')
        await ctx.page.keyboard.press('End')
        await ctx.page.keyboard.press('Enter')
        await ctx.page.keyboard.type('Andra stycket')
        const före = await ctx.page.locator('.dok-stycke').allInnerTexts()
        await ctx.page.keyboard.press('Alt+ArrowUp')
        const efter = await ctx.page.locator('.dok-stycke').allInnerTexts()
        ctx.kolla(
          'Alt+Up byter ordning på styckena',
          före.length === 2 && efter.length === 2 && före[0] !== efter[0],
          `${JSON.stringify(före)} → ${JSON.stringify(efter)}`,
          { allvar: 'P3', klass: 'beteende' },
        )
      })
    },
  },

  {
    id: 'dokument/utskrift-sidhuvud',
    app: 'dokument',
    titel: 'Sidhuvud och sidfot upprepas per utskriven sida',
    taggar: ['dokument', 'funktion'],
    async kör(ctx) {
      await ctx.steg('skriv ut två sidor', async () => {
        const svar = await fetch(`${ctx.bas}/api/dokument`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            titel: 'Utskriftsprov',
            sidhuvud: [{ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [{ text: 'Sidhuvud' }] }],
            sidfot: [{ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [{ text: 'Sidfot' }] }],
            block: [
              { typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [{ text: 'Första sidan' }] },
              { typ: 'sidbrytning' },
              { typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [{ text: 'Andra sidan' }] },
            ],
          }),
        })
        const dok = await svar.json()
        await öppna(ctx.page, ctx.bas, `/dokument?id=${dok.id}`)
        await ctx.page.waitForSelector('.dok-stycke')
        await ctx.page.click('.meny summary:has-text("Arkiv")')
        await ctx.page.click('[data-kommando="skriv-ut"]')
        await ctx.page.waitForSelector('#dok-utskrift', { state: 'attached', timeout: 5000 })
        const sidor = await ctx.page.locator('.dok-utskrift-sida').count()
        const huvuden = await ctx.page.locator('.dok-utskrift-sidhuvud').count()
        ctx.kolla(
          'båda sidorna har sidhuvud',
          sidor === 2 && huvuden === 2,
          `${sidor} sidor, ${huvuden} sidhuvuden`,
          { allvar: 'P3', klass: 'funktion' },
        )
      })
    },
  },

  {
    id: 'dokument/tabellverktyg',
    app: 'dokument',
    titel: 'Rad-, kolumn- och breddverktyg för tabeller',
    taggar: ['dokument', 'funktion'],
    async kör(ctx) {
      await ctx.steg('infoga tabell och ändra den', async () => {
        await nyttDokument(ctx, 'Tabellprov')
        await ctx.page.click('.dok-stycke')
        await ctx.page.keyboard.type('Före tabellen')
        await ctx.page.keyboard.press('Enter')
        await menyVal(ctx.page, 'tabell')
        await ctx.page.waitForSelector('#tabelldialog[open]')
        await ctx.page.fill('#tabell-rader', '2')
        await ctx.page.fill('#tabell-kolumner', '2')
        await ctx.page.click('#tabell-form button[value="ok"]')
        await ctx.page.waitForSelector('.dok-tabell td')
        await ctx.page.locator('.dok-tabell td').first().click()

        await ctx.page.click('.meny summary:has-text("Tabell")')
        await ctx.page.click('[data-kommando="tabell-rad-under"]')
        await ctx.page.waitForTimeout(100)
        await ctx.page.click('.meny summary:has-text("Tabell")')
        await ctx.page.click('[data-kommando="tabell-kol-hoger"]')
        await ctx.page.waitForTimeout(100)
        const rader = await ctx.page.locator('.dok-tabell tr').count()
        const koll = await ctx.page.locator('.dok-tabell tr').first().locator('td').count()
        ctx.kolla('rad och kolumn infogas', rader === 3 && koll === 3, `${rader}×${koll}`)

        await ctx.page.click('.meny summary:has-text("Tabell")')
        ctx.page.once('dialog', (dialog) => dialog.accept('200'))
        await ctx.page.click('[data-kommando="tabell-kolbredd"]')
        await ctx.page.waitForTimeout(100)
        const bredd = await ctx.page.locator('.dok-tabell col').first().evaluate((el) => el.style.width)
        ctx.kolla('kolumnbredden ändras', bredd === '200px', bredd)

        await ctx.page.click('.meny summary:has-text("Tabell")')
        ctx.page.once('dialog', (dialog) => dialog.accept('#fff2cc'))
        await ctx.page.click('[data-kommando="tabell-cellfarg"]')
        await ctx.page.waitForTimeout(100)
        const farg = await ctx.page.locator('.dok-tabell td').first().evaluate((el) => el.style.backgroundColor)
        ctx.kolla('cellfärgen tillämpas', farg.includes('255, 242, 204') || farg.includes('#fff2cc'), farg)
      })
    },
  },

  {
    id: 'dokument/linjal',
    app: 'dokument',
    titel: 'Linjalen ändrar marginal och indrag',
    taggar: ['dokument', 'funktion'],
    async kör(ctx) {
      await ctx.steg('dra marginal- och indragshandtagen', async () => {
        await nyttDokument(ctx, 'Linjalprov')
        await ctx.page.click('.dok-stycke')
        await ctx.page.keyboard.type('Indragen text')
        const före = await ctx.page.locator('#sida').evaluate((el) =>
          el.style.getPropertyValue('--dok-margin-left'))
        const handtag = ctx.page.locator('.linjal-vanster')
        const box = await handtag.boundingBox()
        await ctx.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
        await ctx.page.mouse.down()
        await ctx.page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2, { steps: 5 })
        await ctx.page.mouse.up()
        const efter = await ctx.page.locator('#sida').evaluate((el) =>
          el.style.getPropertyValue('--dok-margin-left'))
        ctx.kolla('marginalhandtaget flyttar marginalen', före !== efter, `${före} → ${efter}`)

        await ctx.page.click('.dok-stycke')
        const indrag = ctx.page.locator('.linjal-indrag')
        const indragBox = await indrag.boundingBox()
        await ctx.page.mouse.move(indragBox.x + 3, indragBox.y + 3)
        await ctx.page.mouse.down()
        await ctx.page.mouse.move(indragBox.x + 40, indragBox.y + 3, { steps: 5 })
        await ctx.page.mouse.up()
        const padding = await ctx.page.locator('.dok-stycke').first().evaluate((el) => el.style.paddingLeft)
        ctx.kolla('indragshandtaget ger stycket indrag', padding !== '', padding)
      })
    },
  },

  {
    id: 'dokument/zoom-och-sidantal',
    app: 'dokument',
    titel: 'Zoom och sidräknare i statusraden',
    taggar: ['dokument', 'funktion'],
    async kör(ctx) {
      await ctx.steg('ändra zoom', async () => {
        await nyttDokument(ctx, 'Zoomprov')
        await ctx.page.click('.dok-stycke')
        await ctx.page.keyboard.type('Rad ett')
        await ctx.page.waitForFunction(
          () => /sida/.test(document.querySelector('#sidor-räknare')?.textContent ?? ''),
          null,
          { timeout: 5000 },
        )
        await ctx.page.selectOption('#zoom', '125')
        await ctx.page.waitForTimeout(250)
        const zoom = await ctx.page.locator('#sidor').evaluate((el) => el.style.zoom)
        const sidor = await ctx.page.textContent('#sidor-räknare')
        ctx.kolla(
          'zoom och sidräknare uppdateras',
          zoom === '1.25' && /^\d+ sida(r)?$/.test(sidor),
          `${zoom} / ${sidor}`,
          { allvar: 'P3', klass: 'funktion' },
        )
      })
    },
  },

  {
    id: 'dokument/backspace-i-lista',
    app: 'dokument',
    titel: 'Backspace i en listpunkt behåller texten',
    taggar: ['dokument'],
    async kör(ctx) {
      await ctx.steg('skapa en lista med två punkter', async () => {
        await nyttDokument(ctx, 'Listprov')
        await ctx.page.click('.dok-stycke')
        await ctx.page.keyboard.type('Första punkten')
        await ctx.page.click('[data-lista="punkt"]')
        await ctx.page.waitForSelector('.dok-lista-block li')
        await ctx.page.keyboard.press('End')
        await ctx.page.keyboard.press('Enter')
        await ctx.page.keyboard.type('Andra punkten')
        ctx.kolla(
          'listan får två punkter',
          (await ctx.page.locator('.dok-lista-block li').count()) === 2,
        )
      })

      await ctx.steg('Backspace först i andra punkten', async () => {
        const andra = ctx.page.locator('.dok-lista-block li').nth(1)
        await andra.evaluate((el) => {
          el.focus()
          const intervall = document.createRange()
          intervall.setStart(el.firstChild ?? el, 0)
          intervall.collapse(true)
          const urval = window.getSelection()
          urval.removeAllRanges()
          urval.addRange(intervall)
        })
        await ctx.page.keyboard.press('Backspace')
        const punkter = await ctx.page.locator('.dok-lista-block li').allInnerTexts()
        ctx.kolla(
          'texten slås ihop i stället för att försvinna',
          punkter.length === 1 && punkter[0] === 'Första punktenAndra punkten',
          JSON.stringify(punkter),
          { allvar: 'P2', klass: 'beteende' },
        )
      })
    },
  },

  {
    id: 'dokument/radera-over-block',
    app: 'dokument',
    titel: 'Radering över två stycken behåller båda ändarna',
    taggar: ['dokument'],
    async kör(ctx) {
      await ctx.steg('skriv två stycken och markera över dem', async () => {
        await nyttDokument(ctx, 'Urvalsprov')
        await ctx.page.click('.dok-stycke')
        await ctx.page.keyboard.type('Alfa')
        await ctx.page.keyboard.press('Enter')
        await ctx.page.keyboard.type('Beta')
        ctx.kolla(
          'två stycken finns',
          (await ctx.page.locator('.dok-stycke').count()) === 2,
        )

        await ctx.page.evaluate(() => {
          const textNod = (element) => {
            const vandring = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
            return vandring.nextNode()
          }
          const block = document.querySelectorAll('.dok-stycke')
          const intervall = document.createRange()
          intervall.setStart(textNod(block[0]), 2)
          intervall.setEnd(textNod(block[1]), 2)
          const urval = window.getSelection()
          urval.removeAllRanges()
          urval.addRange(intervall)
        })
        await ctx.page.keyboard.press('Backspace')
        const text = await ctx.page.locator('.dok-stycke').allInnerTexts()
        ctx.kolla(
          'båda ändarna finns kvar',
          text.length === 1 && text[0] === 'Alta',
          JSON.stringify(text),
          { allvar: 'P2', klass: 'beteende' },
        )
      })
    },
  },

  {
    id: 'dokument/sidhuvud-flera-stycken',
    app: 'dokument',
    titel: 'Ett sidhuvud med flera stycken bevaras',
    taggar: ['dokument'],
    async kör(ctx) {
      await ctx.steg('öppna dokument med tvåradigt sidhuvud', async () => {
        const svar = await fetch(`${ctx.bas}/api/dokument`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            titel: 'Huvudprov',
            sidhuvud: [
              { typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [{ text: 'Rad ett' }] },
              { typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [{ text: 'Rad två' }] },
            ],
          }),
        })
        const dok = await svar.json()
        await öppna(ctx.page, ctx.bas, `/dokument?id=${dok.id}`)
        await ctx.page.waitForSelector('#sidhuvud')
        const text = await ctx.page.textContent('#sidhuvud')
        ctx.kolla(
          'båda raderna syns',
          text.includes('Rad ett') && text.includes('Rad två'),
          JSON.stringify(text),
          { allvar: 'P2', klass: 'beteende' },
        )
      })

      await ctx.steg('redigera sidhuvudet och ladda om', async () => {
        await ctx.page.click('#sidhuvud')
        await ctx.page.keyboard.press('End')
        await ctx.page.keyboard.type('!')
        await ctx.page.waitForFunction(
          () => /Sparat/.test(document.querySelector('#sparat')?.textContent ?? ''),
          null,
          { timeout: 8000 },
        )
        await ctx.page.reload({ waitUntil: 'load' })
        await ctx.page.waitForSelector('#sidhuvud')
        const text = await ctx.page.textContent('#sidhuvud')
        ctx.kolla(
          'båda raderna finns kvar efter redigering',
          text.includes('Rad ett') && text.includes('Rad två!'),
          JSON.stringify(text),
          { allvar: 'P2', klass: 'beteende' },
        )
      })
    },
  },

  {
    id: 'dokument/tabell-sammanslagen',
    app: 'dokument',
    titel: 'Sammanslagna celler syns efter import',
    taggar: ['fidelity', 'dokument'],
    async kör(ctx) {
      await ctx.steg('importera tabell_sammanslagen.docx', async () => {
        await öppna(ctx.page, ctx.bas, '/dokument')
        await ctx.page.waitForSelector('#nytt-dokument')
        await ctx.page.setInputFiles(
          '#filvaljare',
          join(ROT, 'tests/fixtures/docx/tabell_sammanslagen.docx'),
        )
        await ctx.page.waitForURL(/\/dokument\?id=/)
        await ctx.page.waitForSelector('.dok-tabell')
        const colspan = await ctx.page.locator('.dok-tabell td[colspan="2"]').count()
        const rowspan = await ctx.page.locator('.dok-tabell td[rowspan="2"]').count()
        ctx.kolla(
          'gridSpan och vMerge blir colspan/rowspan',
          colspan === 1 && rowspan === 1,
          `${colspan} colspan, ${rowspan} rowspan`,
          { allvar: 'P2', klass: 'import-export' },
        )
      })
    },
  },

  {
    id: 'dokument/importera-fixture',
    app: 'dokument',
    titel: 'Importera och exportera DOCX-fixturen',
    taggar: ['smoke', 'fidelity', 'dokument'],
    async kör(ctx) {
      await ctx.steg('importera formatering.docx', async () => {
        await öppna(ctx.page, ctx.bas, '/dokument')
        await ctx.page.waitForSelector('#nytt-dokument')
        const fil = join(ROT, 'tests/fixtures/docx/formatering.docx')
        await ctx.page.setInputFiles('#filvaljare', fil)
        await ctx.page.waitForURL(/\/dokument\?id=/)
        await ctx.page.waitForSelector('.dok-rubrik, .dok-stycke')
        ctx.kolla(
          'importerat dokument visar innehåll',
          (await ctx.page.locator('.dok-stycke, .dok-rubrik').count()) > 0,
        )
        ctx.kolla(
          'importerat dokument har titel',
          (await ctx.page.inputValue('#titel')).length > 0,
        )
      })
    },
  },

  {
    id: 'dokument/kommentarer',
    app: 'dokument',
    titel: 'Kommentarer knyts till markeringen och sparas',
    taggar: ['dokument', 'funktion'],
    async kör(ctx) {
      await ctx.steg('lägg till en kommentar', async () => {
        await nyttDokument(ctx, 'Kommentarsprov')
        await ctx.page.click('.dok-stycke')
        await ctx.page.keyboard.type('Kommenterad mening')
        await ctx.page.evaluate(() => {
          const el = document.querySelector('.dok-stycke')
          const intervall = document.createRange()
          intervall.selectNodeContents(el)
          const urval = window.getSelection()
          urval.removeAllRanges()
          urval.addRange(intervall)
        })
        await ctx.page.click('#kommentar-knapp')
        await ctx.page.waitForSelector('.kommentarspanel:not([hidden])')
        await ctx.page.fill('.kommentarspanel textarea', 'Kolla det här')
        await ctx.page.click('.kommentarspanel button[type="submit"]')
        await ctx.page.waitForSelector('.kommentarspanel .kommentar')
        const text = await ctx.page.textContent('.kommentarspanel .kommentar')
        ctx.kolla('kommentaren syns i panelen', text.includes('Kolla det här'), text)
        const plats = await ctx.page.textContent('.kommentarspanel .kommentar small')
        ctx.kolla(
          'kommentaren pekar på det markerade blocket',
          plats.includes('Block 1'),
          JSON.stringify(plats),
          { allvar: 'P3', klass: 'beteende' },
        )
      })

      await ctx.steg('markera löst och ladda om', async () => {
        await ctx.page.click(
          '.kommentarspanel .kommentar-åtgärder button:has-text("Markera löst")',
        )
        await ctx.page.waitForSelector('.kommentarspanel .kommentar.lost')
        ctx.kolla(
          'kommentaren kan markeras löst',
          (await ctx.page.locator('.kommentarspanel .kommentar.lost').count()) === 1,
        )

        await ctx.page.waitForFunction(
          () => /Sparat/.test(document.querySelector('#sparat')?.textContent ?? ''),
          null,
          { timeout: 8000 },
        )
        await ctx.page.reload({ waitUntil: 'load' })
        await ctx.page.waitForSelector('.dok-stycke')
        await ctx.page.click('#kommentar-knapp')
        await ctx.page.waitForSelector('.kommentarspanel .kommentar')
        ctx.kolla(
          'kommentaren finns kvar efter omladdning',
          (await ctx.page.textContent('.kommentarspanel .kommentar')).includes('Kolla det här'),
          { allvar: 'P2', klass: 'beteende' },
        )
        ctx.kolla(
          'löst-läget finns kvar efter omladdning',
          (await ctx.page.locator('.kommentarspanel .kommentar.lost').count()) === 1,
          { allvar: 'P2', klass: 'beteende' },
        )
      })

      await ctx.steg('ta bort kommentaren', async () => {
        await ctx.page.click(
          '.kommentarspanel .kommentar-åtgärder button:has-text("Ta bort")',
        )
        await ctx.page.waitForSelector('.kommentarspanel .kommentarspanel-tom')
        ctx.kolla(
          'kommentaren tas bort',
          (await ctx.page.locator('.kommentarspanel .kommentar').count()) === 0,
        )
      })

      await ctx.steg('inga sidfel', async () => {
        ctx.kolla('inga sidfel i skrivaren', ctx.fel.length === 0, sidfelText(ctx))
      })
    },
  },
]
