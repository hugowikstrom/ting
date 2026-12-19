// Kalkylarket: kärnflödet och samtidiga flikar. H5 kräver att sparandet
// serialiseras per id så att den andra fliken får 409 i stället för att tyst
// skriva över den första.

import { öppna, sidfelText } from '../atgarder.mjs'

async function cell(page, rad, kol) {
  return page.locator(`.cell[data-rad="${rad}"][data-kol="${kol}"]`)
}

async function skriv(page, rad, kol, text) {
  await (await cell(page, rad, kol)).click()
  await page.keyboard.type(text)
  await page.keyboard.press('Enter')
}

export const scenarier = [
  {
    id: 'ark/skapa-och-formel',
    app: 'ark',
    titel: 'Skapa ett ark och räkna en formel',
    taggar: ['smoke', 'visuell', 'ark'],
    async kör(ctx) {
      await ctx.steg('skapa ark och skriv', async () => {
        await öppna(ctx.page, ctx.bas, '/ark')
        await ctx.page.waitForSelector('#startvy:not([hidden])')
        await ctx.page.click('#startvy [data-kommando="nytt-ark"]')
        await ctx.page.waitForURL(/\/ark\?id=/)
        await ctx.page.waitForSelector('.cell')
        ctx.kolla('nytt kalkylark öppnas', Boolean(new URL(ctx.page.url()).searchParams.get('id')))
        await skriv(ctx.page, 1, 1, 'Artikel')
        await skriv(ctx.page, 1, 2, 'Pris')
        await skriv(ctx.page, 2, 1, 'Pärm')
        await skriv(ctx.page, 2, 2, '10')
        await skriv(ctx.page, 1, 3, '=B2*2')
        ctx.kolla('formeln räknar', (await (await cell(ctx.page, 1, 3)).textContent()) === '20')
      })

      await ctx.steg('ladda om', async () => {
        await ctx.page.waitForFunction(
          () => /Sparat/.test(document.querySelector('#sparat')?.textContent ?? ''),
          null,
          { timeout: 8000 },
        )
        await ctx.page.reload({ waitUntil: 'load' })
        await ctx.page.waitForSelector('.cell')
        await ctx.page.waitForFunction(
          () => document.querySelector('.cell[data-rad="1"][data-kol="3"]')?.textContent === '20',
          null,
          { timeout: 5000 },
        )
        ctx.kolla(
          'formeln finns kvar efter omladdning',
          (await (await cell(ctx.page, 1, 3)).textContent()) === '20',
        )
      })

      await ctx.steg('inga sidfel', async () => {
        ctx.kolla('inga sidfel i kalkylarket', ctx.fel.length === 0, sidfelText(ctx))
      })
    },
  },

  {
    id: 'ark/tangentbord-och-inmatning',
    app: 'ark',
    titel: 'Navigering, fyllning och typad inmatning',
    taggar: ['ark', 'funktion'],
    async kör(ctx) {
      await ctx.page.goto(`${ctx.bas}/ark`, { waitUntil: 'networkidle' })
      await ctx.page.waitForSelector('#startvy:not([hidden])')
      await ctx.page.click('#startvy [data-kommando="nytt-ark"]')
      await ctx.page.waitForURL(/\/ark\?id=/)
      await ctx.page.waitForSelector('.cell')

      await ctx.steg('procent, datum och vetenskaplig notation', async () => {
        await skriv(ctx.page, 1, 1, '50%')
        await skriv(ctx.page, 2, 1, '2026-11-04')
        await skriv(ctx.page, 3, 1, '1e3')
        await skriv(ctx.page, 1, 2, '1')
        await skriv(ctx.page, 2, 2, '2')
        await skriv(ctx.page, 3, 2, '3')
        const procent = await (await cell(ctx.page, 1, 1)).textContent()
        const tal = await (await cell(ctx.page, 3, 1)).textContent()
        ctx.kolla('50% blir ett tal med procentformat', procent.includes('50'), procent)
        ctx.kolla('1e3 blir 1000', tal === '1000', tal)
      })

      await ctx.steg('Home, End, Ctrl+pilar och Ctrl+A', async () => {
        await (await cell(ctx.page, 2, 3)).click()
        await ctx.page.keyboard.press('Home')
        const hem = await ctx.page.inputValue('#namnruta')
        await ctx.page.keyboard.press('End')
        const slut = await ctx.page.inputValue('#namnruta')
        await (await cell(ctx.page, 1, 1)).click()
        await ctx.page.keyboard.press('Control+ArrowDown')
        const kant = await ctx.page.inputValue('#namnruta')
        await ctx.page.keyboard.press('Control+a')
        const allt = await ctx.page.inputValue('#namnruta')
        ctx.kolla('Home går till kolumn A', hem === 'A2', hem)
        ctx.kolla('End går till sista använda kolumnen', slut === 'B2', slut)
        ctx.kolla('Ctrl+Down går till sista raden i data', kant === 'A3', kant)
        ctx.kolla('Ctrl+A markerar använda området', allt === 'A1:B3', allt)
      })

      await ctx.steg('Ctrl+D fyller nedåt', async () => {
        await skriv(ctx.page, 1, 4, '5')
        await (await cell(ctx.page, 2, 4)).click()
        await ctx.page.keyboard.press('Control+d')
        const text = await (await cell(ctx.page, 2, 4)).textContent()
        ctx.kolla('Ctrl+D kopierar cellen ovanför', text === '5', text)
      })

      await ctx.steg('Ctrl+PageUp/Down byter blad', async () => {
        await ctx.page.click('.flik-nytt')
        await ctx.page.waitForTimeout(100)
        await (await cell(ctx.page, 1, 1)).click()
        await ctx.page.keyboard.press('Control+PageUp')
        const aktiv = await ctx.page.locator('.flik.aktiv').textContent()
        ctx.kolla('Ctrl+PageUp går tillbaka till första bladet', aktiv.trim() === 'Blad1', aktiv)
      })
    },
  },

  {
    id: 'ark/snabbformat',
    app: 'ark',
    titel: 'Snabbknappar för valuta, procent, decimaler och textbrytning',
    taggar: ['ark', 'funktion'],
    async kör(ctx) {
      await ctx.steg('formatera snabbt', async () => {
        await öppna(ctx.page, ctx.bas, '/ark')
        await ctx.page.waitForSelector('#startvy:not([hidden])')
        await ctx.page.click('#startvy [data-kommando="nytt-ark"]')
        await ctx.page.waitForURL(/\/ark\?id=/)
        await ctx.page.waitForSelector('.cell')
        await skriv(ctx.page, 1, 1, '0.25')
        await (await cell(ctx.page, 1, 1)).click()

        await ctx.page.click('[data-kommando="procent"]')
        const procent = await (await cell(ctx.page, 1, 1)).textContent()
        ctx.kolla('procentknappen ger procentformat', procent.includes('25'), procent)

        await ctx.page.click('[data-kommando="decimal-storre"]')
        const decimal = await (await cell(ctx.page, 1, 1)).textContent()
        ctx.kolla('decimal+ ökar decimalerna', decimal.includes('25,0'), decimal)

        await ctx.page.click('[data-kommando="textbrytning"]')
        const brytning = await (await cell(ctx.page, 1, 1)).evaluate((el) => el.style.whiteSpace)
        ctx.kolla('Bryt slår på textbrytning', brytning === 'pre-wrap', brytning)

        await ctx.page.selectOption('#cell-lodratt', 'mitten')
        const lodratt = await (await cell(ctx.page, 1, 1)).evaluate((el) => el.style.alignItems)
        ctx.kolla('lodrät justering tillämpas', lodratt === 'center', lodratt)

        await ctx.page.selectOption('#cell-rotation', '45')
        const rotation = await (await cell(ctx.page, 1, 1)).evaluate((el) => el.style.transform)
        ctx.kolla('textrotation tillämpas', rotation.includes('45deg'), rotation)

        await ctx.page.selectOption('#arkzoom', '125')
        const zoom = await ctx.page.locator('#rutnat').evaluate((el) => el.style.zoom)
        ctx.kolla('zoom ändrar rutnätet', zoom === '1.25', zoom)
      })
    },
  },

  {
    id: 'ark/sidopanel',
    app: 'ark',
    titel: 'Sidopanelen visar namngivna områden',
    taggar: ['ark', 'funktion'],
    async kör(ctx) {
      await ctx.steg('öppna panelen och välj område', async () => {
        const skapad = await (await fetch(`${ctx.bas}/api/ark`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ titel: 'Panelprov' }),
        })).json()
        const bok = structuredClone(skapad)
        bok.namngivna = { Budget: 'Blad1!$A$1:$B$2' }
        await fetch(`${ctx.bas}/api/ark/${skapad.id}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(bok),
        })
        await öppna(ctx.page, ctx.bas, `/ark?id=${skapad.id}`)
        await ctx.page.waitForSelector('.cell')

        await ctx.page.click('#panel-knapp')
        await ctx.page.waitForSelector('#arkpanel:not([hidden])')
        const namn = await ctx.page.locator('#namnlista button').allTextContents()
        ctx.kolla('panelen listar namngivna områden', namn.includes('Budget'), JSON.stringify(namn))

        await ctx.page.click('#namnlista button:has-text("Budget")')
        const valt = await ctx.page.inputValue('#namnruta')
        ctx.kolla('klick markerar området', valt === 'A1:B2', valt)
      })
    },
  },

  {
    id: 'ark/frysta-rubriker',
    app: 'ark',
    titel: 'Frysta rubriker ligger kvar vid scroll',
    taggar: ['layout', 'ark'],
    async kör(ctx) {
      await ctx.steg('frys rad 1 och kolumn A och scrolla', async () => {
        const skapad = await (await fetch(`${ctx.bas}/api/ark`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ titel: 'Fryst prov' }),
        })).json()
        const bok = structuredClone(skapad)
        bok.blad[0].fruset = { rader: 1, kolumner: 1 }
        for (let rad = 1; rad <= 80; rad += 1) {
          bok.blad[0].celler[`A${rad}`] = { v: rad }
          bok.blad[0].celler[`B${rad}`] = { v: rad * 2 }
        }
        await fetch(`${ctx.bas}/api/ark/${skapad.id}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(bok),
        })

        await öppna(ctx.page, ctx.bas, `/ark?id=${skapad.id}`)
        await ctx.page.waitForSelector('.cell')
        await ctx.page.evaluate(() => {
          const kropp = document.querySelector('.kropp')
          kropp.scrollTop = 400
          kropp.scrollLeft = 300
        })
        await ctx.page.waitForTimeout(150)
        const transform = await ctx.page.locator('.radhuvud[data-rad="1"]').evaluate((el) =>
          el.style.transform)
        const klass = await ctx.page.locator('.kolhuvud[data-kol="1"]').getAttribute('class')
        ctx.kolla(
          'frysta rubriker får en motrörelse',
          transform.includes('translateY') && klass.includes('fryst'),
          `${transform} / ${klass}`,
          { allvar: 'P3', klass: 'beteende' },
        )
      })
    },
  },

  {
    id: 'ark/hoga-rader-nas',
    app: 'ark',
    titel: 'Rader över 100 000 går att nå',
    taggar: ['layout', 'ark'],
    async kör(ctx) {
      await ctx.steg('hoppa till rad 150 000', async () => {
        const skapad = await (await fetch(`${ctx.bas}/api/ark`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ titel: 'Hög rad' }),
        })).json()
        const bok = structuredClone(skapad)
        bok.blad[0].rader = 1_048_576
        bok.blad[0].celler.A150000 = { v: 'högt' }
        await fetch(`${ctx.bas}/api/ark/${skapad.id}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(bok),
        })

        await öppna(ctx.page, ctx.bas, `/ark?id=${skapad.id}`)
        await ctx.page.waitForSelector('.cell')
        await ctx.page.fill('#namnruta', 'A150000')
        await ctx.page.press('#namnruta', 'Enter')
        await ctx.page.waitForTimeout(250)
        const namn = await ctx.page.inputValue('#namnruta')
        const text = await ctx.page.locator('.cell[data-rad="150000"][data-kol="1"]').textContent()
        ctx.kolla(
          'rad 150 000 går att hoppa till',
          namn === 'A150000' && text === 'högt',
          `${namn} / ${text}`,
          { allvar: 'P3', klass: 'beteende' },
        )
      })
    },
  },

  {
    id: 'ark/index-fel-kraschar-inte',
    app: 'ark',
    titel: 'Ett felaktigt INDEX-argument ger ett felvärde',
    taggar: ['ark'],
    async kör(ctx) {
      await ctx.steg('skriv INDEX med felargument', async () => {
        await öppna(ctx.page, ctx.bas, '/ark')
        await ctx.page.waitForSelector('#startvy:not([hidden])')
        await ctx.page.click('#startvy [data-kommando="nytt-ark"]')
        await ctx.page.waitForURL(/\/ark\?id=/)
        await ctx.page.waitForSelector('.cell')
        await skriv(ctx.page, 1, 4, '=INDEX(A1:B2,MATCH("z",C1:C2,0),2)')
        await ctx.page.waitForTimeout(150)
        const text = await (await cell(ctx.page, 1, 4)).textContent()
        ctx.kolla(
          'INDEX-fel blir ett felvärde, inte en krasch',
          text.startsWith('#') && ctx.fel.length === 0,
          `${JSON.stringify(text)}, ${ctx.fel.length} sidfel`,
          { allvar: 'P2', klass: 'beteende' },
        )
      })
    },
  },

  {
    id: 'ark/hela-kolumnreferenser-flyttas',
    app: 'ark',
    titel: 'Hela kolumnreferenser flyttas vid kolumninfogning',
    taggar: ['ark'],
    async kör(ctx) {
      await ctx.steg('infoga kolumn före B', async () => {
        await öppna(ctx.page, ctx.bas, '/ark')
        await ctx.page.waitForSelector('#startvy:not([hidden])')
        await ctx.page.click('#startvy [data-kommando="nytt-ark"]')
        await ctx.page.waitForURL(/\/ark\?id=/)
        await ctx.page.waitForSelector('.cell')
        await skriv(ctx.page, 1, 1, '1')
        await skriv(ctx.page, 1, 2, '2')
        await skriv(ctx.page, 1, 3, '3')
        await skriv(ctx.page, 1, 4, '=SUM($B:$C)')

        await ctx.page.click('.kolhuvud[data-kol="2"]')
        await ctx.page.click('.meny summary:has-text("Infoga")')
        await ctx.page.click('[data-kommando="infoga-kolumn-fore"]')
        await ctx.page.waitForTimeout(150)

        // Formeln flyttar från D1 till E1 när kolumnen infogas.
        await (await cell(ctx.page, 1, 5)).click()
        const formel = await ctx.page.inputValue('#formelfalt')
        ctx.kolla(
          'formeln pekar på C:D efter infogningen',
          formel.replace(/\s/g, '') === '=SUM($C:$D)',
          formel,
          { allvar: 'P2', klass: 'beteende' },
        )
      })
    },
  },

  {
    id: 'ark/utskrift',
    app: 'ark',
    titel: 'Kalkylarket kan skrivas ut som en tabell',
    taggar: ['ark', 'funktion'],
    async kör(ctx) {
      await ctx.steg('skriv ut använt område', async () => {
        await öppna(ctx.page, ctx.bas, '/ark')
        await ctx.page.waitForSelector('#startvy:not([hidden])')
        await ctx.page.click('#startvy [data-kommando="nytt-ark"]')
        await ctx.page.waitForURL(/\/ark\?id=/)
        await ctx.page.waitForSelector('.cell')
        await skriv(ctx.page, 1, 1, 'Artikel')
        await skriv(ctx.page, 1, 2, '10')
        await ctx.page.click('.meny summary:has-text("Ark")')
        await ctx.page.click('[data-kommando="skriv-ut"]')
        await ctx.page.waitForSelector('#utskrift', { state: 'attached', timeout: 5000 })
        const text = await ctx.page.textContent('.utskrift-tabell')
        ctx.kolla(
          'utskriftstabellen innehåller använda celler',
          text.includes('Artikel') && text.includes('10'),
          text.slice(0, 120),
          { allvar: 'P3', klass: 'funktion' },
        )
      })
    },
  },

  {
    id: 'ark/xlsx-fidelity',
    app: 'ark',
    titel: 'Radhöjd och procentformat överlever XLSX',
    taggar: ['fidelity', 'ark'],
    async kör(ctx) {
      await ctx.steg('importera, exportera och importera igen', async () => {
        const { readFile } = await import('node:fs/promises')
        const { join } = await import('node:path')
        const { ROT } = await import('../../e2e/hjalp.mjs')
        const fil = await readFile(join(ROT, 'tests/fixtures/xlsx/grund.xlsx'))

        const importerad = await fetch(`${ctx.bas}/api/ark/import?namn=grund.xlsx`, {
          method: 'POST',
          body: fil,
        })
        ctx.kolla('importen svarar 201', importerad.status === 201, `POST ${importerad.status}`)
        const bok = await importerad.json()
        ctx.kolla(
          'radhöjden blir 40 px',
          bok.blad?.[0]?.radhojder?.['1'] === 40,
          JSON.stringify(bok.blad?.[0]?.radhojder ?? null),
          { allvar: 'P2', klass: 'import-export' },
        )

        const exporterad = await fetch(`${ctx.bas}/api/ark/${bok.id}/xlsx`)
        const data = Buffer.from(await exporterad.arrayBuffer())
        const igen = await fetch(`${ctx.bas}/api/ark/import?namn=igen.xlsx`, {
          method: 'POST',
          body: data,
        })
        const bok2 = await igen.json()
        ctx.kolla(
          'radhöjden är 40 px även efter en exportrunda',
          bok2.blad?.[0]?.radhojder?.['1'] === 40,
          JSON.stringify(bok2.blad?.[0]?.radhojder ?? null),
          { allvar: 'P2', klass: 'import-export' },
        )
      })
    },
  },

  {
    id: 'ark/tva-flikar-409',
    app: 'ark',
    titel: 'Två flikar får en 200 och en 409',
    taggar: ['dataforlust'],
    async kör(ctx) {
      await ctx.steg('samtidiga sparningar', async () => {
        let konflikter = 0
        let oväntade = 0
        for (let försök = 0; försök < 5; försök += 1) {
          const skapad = await (await fetch(`${ctx.bas}/api/ark`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ titel: `Kapplöpning ${försök}` }),
          })).json()
          const kropp = (titel) => ({
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ ...skapad, titel }),
          })
          const svar = await Promise.all([
            fetch(`${ctx.bas}/api/ark/${skapad.id}`, kropp(`A ${försök}`)),
            fetch(`${ctx.bas}/api/ark/${skapad.id}`, kropp(`B ${försök}`)),
          ])
          const koder = svar.map((s) => s.status).sort()
          if (koder[0] === 200 && koder[1] === 409) konflikter += 1
          else oväntade += 1

          const påDisk = await (await fetch(`${ctx.bas}/api/ark/${skapad.id}`)).json()
          if (!påDisk?.blad?.length) oväntade += 1
        }
        ctx.kolla(
          'fem samtidiga par ger alltid en 409',
          konflikter === 5 && oväntade === 0,
          `${konflikter}/5 konflikter, ${oväntade} oväntade svar`,
          { allvar: 'P1', klass: 'beteende' },
        )
      })
    },
  },

  {
    id: 'ark/kommentarer',
    app: 'ark',
    titel: 'Kommentarer knyts till cellen och sparas',
    taggar: ['ark', 'funktion'],
    async kör(ctx) {
      await ctx.steg('lägg till en kommentar', async () => {
        await öppna(ctx.page, ctx.bas, '/ark')
        await ctx.page.waitForSelector('#startvy:not([hidden])')
        await ctx.page.click('#startvy [data-kommando="nytt-ark"]')
        await ctx.page.waitForURL(/\/ark\?id=/)
        await ctx.page.waitForSelector('.cell')
        await skriv(ctx.page, 1, 1, 'Pärm')
        await (await cell(ctx.page, 1, 1)).click()
        await ctx.page.click('#kommentar-knapp')
        await ctx.page.waitForSelector('.kommentarspanel:not([hidden])')
        await ctx.page.fill('.kommentarspanel textarea', 'Stäm av priset')
        await ctx.page.click('.kommentarspanel button[type="submit"]')
        await ctx.page.waitForSelector('.kommentarspanel .kommentar')
        const text = await ctx.page.textContent('.kommentarspanel .kommentar')
        ctx.kolla('kommentaren syns i panelen', text.includes('Stäm av priset'), text)
        const plats = await ctx.page.textContent('.kommentarspanel .kommentar small')
        ctx.kolla(
          'kommentaren pekar på den valda cellen',
          plats.includes('A1'),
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
        await ctx.page.waitForSelector('.cell')
        await ctx.page.click('#kommentar-knapp')
        await ctx.page.waitForSelector('.kommentarspanel .kommentar')
        ctx.kolla(
          'kommentaren finns kvar efter omladdning',
          (await ctx.page.textContent('.kommentarspanel .kommentar')).includes('Stäm av priset'),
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
        ctx.kolla('inga sidfel i kalkylarket', ctx.fel.length === 0, sidfelText(ctx))
      })
    },
  },
]
