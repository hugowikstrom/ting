// Presentationer: kärnflödet och H4 — dukens tangentbord får inte kapa
// titel-, antecknings- eller canvas-textfält.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ROT } from '../../e2e/hjalp.mjs'
import { öppna, sidfelText } from '../atgarder.mjs'

async function nyPresentation(ctx, titel = 'Paritet') {
  await öppna(ctx.page, ctx.bas, '/presentation')
  await ctx.page.waitForSelector('#ny-presentation')
  await ctx.page.click('#ny-presentation')
  await ctx.page.waitForSelector('#storleksdialog[open]')
  await ctx.page.click('#storlek-form button[value="ok"]')
  await ctx.page.waitForURL(/\/presentation\?id=/)
  await ctx.page.waitForSelector('#duk')
  await ctx.page.fill('#titel', titel)
  return new URL(ctx.page.url()).searchParams.get('id')
}

export const scenarier = [
  {
    id: 'presentation/skapa-och-text',
    app: 'presentation',
    titel: 'Skapa en bild med text och ladda om',
    taggar: ['smoke', 'visuell', 'presentation'],
    async kör(ctx) {
      await ctx.steg('skapa presentation och text', async () => {
        const id = await nyPresentation(ctx, 'Lägesbild Q4')
        ctx.kolla('ny presentation öppnas', Boolean(id))
        await ctx.page.click('#verktygsrad [data-kommando="text"]')
        await ctx.page.waitForSelector('#duk .p-text')
        await ctx.page.locator('#duk .p-text').dblclick()
        await ctx.page.evaluate(() => {
          const el = document.querySelector('#duk .p-text')
          const intervall = document.createRange()
          intervall.selectNodeContents(el)
          const urval = window.getSelection()
          urval.removeAllRanges()
          urval.addRange(intervall)
        })
        await ctx.page.keyboard.type('Rubrik')
        ctx.kolla(
          'textrutan kan redigeras',
          (await ctx.page.textContent('#duk .p-text')) === 'Rubrik',
        )
      })

      await ctx.steg('spara och ladda om', async () => {
        await ctx.page.waitForFunction(
          () => /Sparat/.test(document.querySelector('#sparat')?.textContent ?? ''),
          null,
          { timeout: 8000 },
        )
        await ctx.page.reload({ waitUntil: 'load' })
        await ctx.page.waitForSelector('#duk .p-text')
        ctx.kolla('titeln finns kvar', (await ctx.page.inputValue('#titel')) === 'Lägesbild Q4')
        ctx.kolla(
          'texten finns kvar',
          (await ctx.page.textContent('#duk .p-text')) === 'Rubrik',
        )
      })

      await ctx.steg('inga sidfel', async () => {
        ctx.kolla('inga sidfel i presentationerna', ctx.fel.length === 0, sidfelText(ctx))
      })
    },
  },

  {
    id: 'presentation/temapanel',
    app: 'presentation',
    titel: 'Temapanelen byter typsnitt och färger',
    taggar: ['presentation', 'funktion'],
    async kör(ctx) {
      await ctx.steg('öppna temapanelen och välj Varm', async () => {
        await nyPresentation(ctx, 'Temaprov')
        await ctx.page.click('#tema-knapp')
        await ctx.page.waitForSelector('#temapanel:not([hidden])')
        const antal = await ctx.page.locator('.tema-kort').count()
        ctx.kolla('panelen visar fyra teman', antal === 4, `${antal} teman`)

        await ctx.page.locator('.tema-kort:has-text("Varm")').click()
        await ctx.page.waitForTimeout(150)
        const stil = await ctx.page.locator('#duk').evaluate((el) => ({
          bakgrund: getComputedStyle(el).backgroundColor,
          typsnitt: el.style.fontFamily,
        }))
        ctx.kolla(
          'Varm-temat byter bakgrund och typsnitt',
          stil.bakgrund === 'rgb(253, 247, 238)' && stil.typsnitt.includes('Georgia'),
          JSON.stringify(stil),
          { allvar: 'P3', klass: 'funktion' },
        )

        await ctx.page.selectOption('#layoutval', 'titel-innehall')
        await ctx.page.click('#verktygsrad [data-kommando="ny-bild"]')
        await ctx.page.waitForTimeout(150)
        const texter = await ctx.page.locator('#duk .p-text').count()
        ctx.kolla('layouten skapar rubrik och brödtext', texter === 2, `${texter} textrutor`)

        await ctx.page.selectOption('#overgang', 'toning')
        const overgang = await ctx.page.inputValue('#overgang')
        ctx.kolla('övergången kan sättas', overgang === 'toning', overgang)
      })
    },
  },

  {
    id: 'presentation/fler-former',
    app: 'presentation',
    titel: 'Pil, triangel och stjärna infogas',
    taggar: ['presentation', 'funktion'],
    async kör(ctx) {
      await ctx.steg('infoga de nya formerna', async () => {
        await nyPresentation(ctx, 'Formprov')
        for (const kommando of ['pil', 'triangel', 'stjarna']) {
          await ctx.page.click(`#verktygsrad [data-kommando="${kommando}"]`)
        }
        ctx.kolla('pil infogas', (await ctx.page.locator('#duk .p-form-pil').count()) === 1)
        ctx.kolla('triangel infogas', (await ctx.page.locator('#duk .p-form-triangel').count()) === 1)
        ctx.kolla('stjärna infogas', (await ctx.page.locator('#duk .p-form-stjärna').count()) === 1)
      })
    },
  },

  {
    id: 'presentation/anteckningar-och-oversikt',
    app: 'presentation',
    titel: 'Anteckningspanel och bildöversikt i visningen',
    taggar: ['presentation', 'funktion'],
    async kör(ctx) {
      await ctx.steg('visa anteckningar och översikt', async () => {
        const svar = await fetch(`${ctx.bas}/api/presentationer`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            titel: 'Visningsprov',
            slides: [
              { anteckningar: 'Kom ihåg inledningen.', element: [] },
              { anteckningar: 'Andra bildens anteckning.', element: [] },
            ],
          }),
        })
        const presentation = await svar.json()
        await öppna(ctx.page, ctx.bas, `/presentation?id=${presentation.id}`)
        await ctx.page.waitForSelector('#duk')
        await ctx.page.click('#verktygsrad [data-kommando="presentera"]')
        await ctx.page.waitForSelector('.presentation-visning')

        await ctx.page.keyboard.press('n')
        const anteckning = await ctx.page.textContent('.visning-anteckningstext')
        ctx.kolla('anteckningspanelen visar talaranteckningen', anteckning.includes('inledningen'), anteckning)

        await ctx.page.keyboard.press('o')
        await ctx.page.waitForSelector('.visning-oversikt:not([hidden])')
        const miniatyrer = await ctx.page.locator('.visning-miniatyr').count()
        ctx.kolla('översikten visar båda bilderna', miniatyrer === 2, `${miniatyrer} miniatyrer`)

        await ctx.page.locator('.visning-miniatyr').nth(1).click()
        const räknare = await ctx.page.textContent('.visning-raknare')
        ctx.kolla('klick i översikten byter bild', räknare.includes('2 / 2'), räknare)
        await ctx.page.keyboard.press('Escape')
      })

      await ctx.steg('anteckningsfält, zoom och bildlista', async () => {
        await ctx.page.fill('#anteckningsbar-falt', 'Skrivet i bottenfältet')
        const textarea = await ctx.page.inputValue('#anteckningar')
        ctx.kolla('bottenfältet synkar med anteckningarna', textarea.includes('bottenfältet'), textarea)

        await ctx.page.selectOption('#slidezoom', '1.25')
        const zoom = await ctx.page.locator('#duk').evaluate((el) => el.style.zoom)
        ctx.kolla('zoomvalet ändrar duken', Boolean(zoom), zoom)

        await ctx.page.click('#slidpanel-knapp')
        const dold = await ctx.page.locator('.slidpanel').evaluate((el) => el.hidden)
        const klass = await ctx.page.locator('#redigerare').evaluate((el) =>
          el.classList.contains('utan-slidpanel'))
        ctx.kolla('bildlistan kan fällas ihop', dold && klass, `${dold}/${klass}`)
      })
    },
  },

  {
    id: 'presentation/markera-och-justera',
    app: 'presentation',
    titel: 'Flermarkering, justering och hjälplinjer',
    taggar: ['presentation', 'funktion'],
    async kör(ctx) {
      await ctx.steg('flermarkera och justera', async () => {
        const svar = await fetch(`${ctx.bas}/api/presentationer`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            titel: 'Justering',
            slides: [{
              element: [
                {
                  typ: 'form', form: 'rektangel', x: 100, y: 100, bredd: 200, hojd: 100,
                  fyllning: '#e8f0fe', linje: { farg: '#1a73e8', bredd: 2 },
                },
                {
                  typ: 'form', form: 'rektangel', x: 400, y: 300, bredd: 200, hojd: 100,
                  fyllning: '#e8f0fe', linje: { farg: '#1a73e8', bredd: 2 },
                },
              ],
            }],
          }),
        })
        const presentation = await svar.json()
        await öppna(ctx.page, ctx.bas, `/presentation?id=${presentation.id}`)
        await ctx.page.waitForSelector('#duk .p-element')

        await ctx.page.locator('#duk .p-element').first().click()
        await ctx.page.locator('#duk .p-element').nth(1).click({ modifiers: ['Shift'] })
        const markerade = await ctx.page.locator('#duk .p-element.vald').count()
        ctx.kolla('två element är markerade', markerade === 2, `${markerade} markerade`)

        await ctx.page.selectOption('#justera', 'vanster')
        await ctx.page.waitForTimeout(100)
        const vänster = await ctx.page.locator('#duk .p-element').evaluateAll(
          (noder) => noder.map((nod) => nod.style.left),
        )
        ctx.kolla(
          'justera vänster samlar elementen',
          new Set(vänster).size === 1,
          JSON.stringify(vänster),
          { allvar: 'P3', klass: 'funktion' },
        )

        await ctx.page.locator('#duk .p-element').first().click()
        const box = await ctx.page.locator('#duk .p-element').first().boundingBox()
        const skala = await ctx.page.locator('#duk').evaluate(
          (el) => el.getBoundingClientRect().width / el.offsetWidth,
        )
        // Dra elementet till bildens mitt; guiden ska snappa mot centrum.
        const dx = (380 - 100) * skala
        await ctx.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
        await ctx.page.mouse.down()
        await ctx.page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2, { steps: 10 })
        const guide = await ctx.page.locator('.p-guide-x').evaluate((el) => el.style.display)
        await ctx.page.mouse.up()
        ctx.kolla('hjälplinjen visas vid snap', guide === 'block', guide)
      })
    },
  },

  {
    id: 'presentation/format-och-visning',
    app: 'presentation',
    titel: 'Textformat, formfärg och presentationsläge',
    taggar: ['presentation', 'funktion'],
    async kör(ctx) {
      await ctx.steg('formatera text', async () => {
        await nyPresentation(ctx, 'Formatprov')
        await ctx.page.click('#verktygsrad [data-kommando="text"]')
        await ctx.page.waitForSelector('#duk .p-text')
        await ctx.page.locator('#duk .p-text').dblclick()
        await ctx.page.evaluate(() => {
          const el = document.querySelector('#duk .p-text')
          const intervall = document.createRange()
          intervall.selectNodeContents(el)
          const urval = window.getSelection()
          urval.removeAllRanges()
          urval.addRange(intervall)
        })
        await ctx.page.keyboard.type('Formatprov')
        await ctx.page.locator('#duk .p-element').first().click()
        await ctx.page.click('[data-textformat="fet"]')
        await ctx.page.selectOption('#slide-teckensnitt', 'Arial')
        await ctx.page.selectOption('#slide-storlek', '40')
        await ctx.page.waitForTimeout(900)
        const valt = await ctx.page.inputValue('#slide-teckensnitt')
        const stil = await ctx.page.locator('#duk .p-text span').first().evaluate((el) => ({
          fet: el.dataset.fet,
          familj: el.style.fontFamily,
          storlek: el.style.fontSize,
        }))
        const id = new URL(ctx.page.url()).searchParams.get('id')
        const data = await (await fetch(`${ctx.bas}/api/presentationer/${id}`)).json()
        const runs = data.slides?.[0]?.element?.find((post) => post.typ === 'text')?.runs ?? []
        ctx.kolla(
          'fet, teckensnitt och storlek tillämpas',
          stil.fet === '1' && stil.familj.includes('Arial') && stil.storlek === '40pt',
          JSON.stringify({ stil, valt, runs }),
          { allvar: 'P3', klass: 'funktion' },
        )
      })

      await ctx.steg('formfyllning', async () => {
        await ctx.page.click('#verktygsrad [data-kommando="rektangel"]')
        await ctx.page.waitForSelector('#duk .p-form')
        await ctx.page.locator('#formfyllning').evaluate((el) => {
          el.value = '#c0504d'
          el.dispatchEvent(new Event('change', { bubbles: true }))
        })
        const bakgrund = await ctx.page.locator('#duk .p-form').last().evaluate((el) => el.style.background)
        ctx.kolla(
          'formens fyllning ändras',
          bakgrund.includes('192, 80, 77') || bakgrund.includes('#c0504d'),
          bakgrund,
          { allvar: 'P3', klass: 'funktion' },
        )
      })

      await ctx.steg('presentationsläge', async () => {
        await ctx.page.click('#verktygsrad [data-kommando="presentera"]')
        await ctx.page.waitForSelector('.presentation-visning')
        await ctx.page.keyboard.press('b')
        const svart = await ctx.page.locator('.presentation-visning').evaluate((el) =>
          el.classList.contains('svart'))
        await ctx.page.keyboard.press('b')
        await ctx.page.click('.presentation-visning')
        await ctx.page.keyboard.press('Escape')
        ctx.kolla('B ger svart skärm', svart)
        ctx.kolla(
          'Escape lämnar presentationsläget',
          (await ctx.page.locator('.presentation-visning').count()) === 0,
        )
      })
    },
  },

  {
    id: 'presentation/pptx-tema',
    app: 'presentation',
    titel: 'PPTX-temafärg, noFill och radbrytning bevaras',
    taggar: ['pptx'],
    async kör(ctx) {
      await ctx.steg('importera tema.pptx', async () => {
        const data = await readFile(join(ROT, 'tests/fixtures/pptx/tema.pptx'))
        const svar = await fetch(
          `${ctx.bas}/api/presentationer/import?namn=tema.pptx`,
          { method: 'POST', body: data },
        )
        ctx.kolla('importen svarar 201', svar.status === 201, `POST ${svar.status}`)
        const presentation = await svar.json()
        const element = presentation.slides?.[0]?.element ?? []
        const former = element.filter((post) => post.typ === 'form')
        const text = element.find((post) => post.typ === 'text')

        ctx.kolla(
          'temafärgen blir accent1',
          former[0]?.fyllning === '#4f81bd',
          JSON.stringify(former[0]?.fyllning ?? null),
          { allvar: 'P2', klass: 'import-export' },
        )
        ctx.kolla(
          'noFill blir transparent',
          former[1]?.fyllning === 'transparent',
          JSON.stringify(former[1]?.fyllning ?? null),
          { allvar: 'P2', klass: 'import-export' },
        )
        ctx.kolla(
          'radbrytning och första justering bevaras',
          text?.justering === 'center' &&
            (text?.runs ?? []).map((r) => r.text).join('') ===
              'Centrerad\nefter radbrytning\nVänster',
          JSON.stringify({ justering: text?.justering, runs: text?.runs }),
          { allvar: 'P2', klass: 'import-export' },
        )
      })
    },
  },

  {
    id: 'presentation/tangentbord-i-falt',
    app: 'presentation',
    titel: 'Tangentbordet kapar inte titel- och anteckningsfält',
    taggar: ['presentation'],
    async kör(ctx) {
      let elementId = null
      await ctx.steg('skapa ett element', async () => {
        await nyPresentation(ctx, 'Tangentprov')
        await ctx.page.click('#verktygsrad [data-kommando="text"]')
        await ctx.page.waitForSelector('#duk .p-element')
        elementId = await ctx.page.locator('#duk .p-element').first().getAttribute('data-id')
        ctx.kolla('textrutan skapas', Boolean(elementId))
      })

      await ctx.steg('Backspace och pilar i titelfältet', async () => {
        const element = ctx.page.locator('#duk .p-element').first()
        const före = await element.evaluate((el) => ({
          left: el.style.left,
          top: el.style.top,
        }))
        await ctx.page.click('#titel')
        await ctx.page.keyboard.type('Titelprov')
        await ctx.page.keyboard.press('Backspace')
        await ctx.page.keyboard.press('Delete')
        await ctx.page.keyboard.press('ArrowRight')

        const antal = await ctx.page.locator('#duk .p-element').count()
        let efter = null
        if (antal === 1) {
          efter = await element.evaluate((el) => ({ left: el.style.left, top: el.style.top }))
        }
        ctx.kolla(
          'Delete i titelfältet tar inte bort elementet',
          antal === 1,
          `${antal} element`,
          { allvar: 'P2', klass: 'beteende' },
        )
        ctx.kolla(
          'piltangenter i titelfältet flyttar inte elementet',
          Boolean(efter) && före.left === efter.left && före.top === efter.top,
          `${före.left},${före.top} → ${efter ? `${efter.left},${efter.top}` : 'elementet borta'}`,
          { allvar: 'P2', klass: 'beteende' },
        )
      })

      await ctx.steg('Ctrl+Z i titelfältet ångrar inte duken', async () => {
        if ((await ctx.page.locator('#duk .p-element').count()) === 0) {
          await ctx.page.click('#verktygsrad [data-kommando="text"]')
          await ctx.page.waitForSelector('#duk .p-element')
        }
        await ctx.page.locator('#duk .p-element').first().click()
        await ctx.page.keyboard.press('ArrowRight')
        await ctx.page.keyboard.press('ArrowRight')
        const flyttad = await ctx.page.locator('#duk .p-element').first().evaluate((el) => el.style.left)

        await ctx.page.click('#titel')
        await ctx.page.keyboard.type('X')
        await ctx.page.keyboard.press('Control+z')
        const antal = await ctx.page.locator('#duk .p-element').count()
        const efter = antal === 1
          ? await ctx.page.locator('#duk .p-element').first().evaluate((el) => el.style.left)
          : null
        ctx.kolla(
          'Ctrl+Z i titelfältet lämnar duken orörd',
          antal === 1 && flyttad === efter,
          antal === 1 ? `${flyttad} → ${efter}` : 'elementet försvann',
          { allvar: 'P2', klass: 'beteende' },
        )
      })

      await ctx.steg('Delete i anteckningsfältet rör inte duken', async () => {
        if ((await ctx.page.locator('#duk .p-element').count()) === 0) {
          await ctx.page.click('#verktygsrad [data-kommando="text"]')
          await ctx.page.waitForSelector('#duk .p-element')
        }
        await ctx.page.locator('#duk .p-element').first().click()
        const före = await ctx.page.locator('#duk .p-element').count()
        await ctx.page.click('#anteckningar')
        await ctx.page.keyboard.type('Anteckning')
        await ctx.page.keyboard.press('Delete')
        await ctx.page.keyboard.press('ArrowRight')
        const efter = await ctx.page.locator('#duk .p-element').count()
        ctx.kolla(
          'anteckningsfältets tangenter lämnar elementet kvar',
          före === 1 && efter === 1,
          `${före} → ${efter} element`,
          { allvar: 'P2', klass: 'beteende' },
        )
      })

      await ctx.steg('Escape avslutar textredigeringen', async () => {
        const text = ctx.page.locator('#duk .p-text').first()
        await text.dblclick()
        const redigerar = await text.evaluate((el) => el.isContentEditable)
        await ctx.page.keyboard.press('Escape')
        const efter = await text.evaluate((el) => el.isContentEditable)
        ctx.kolla(
          'Escape lämnar contenteditable',
          redigerar === true && efter === false,
          `${redigerar} → ${efter}`,
          { allvar: 'P2', klass: 'beteende' },
        )
      })

      await ctx.steg('fönsterändring anpassar zoom', async () => {
        const före = await ctx.page.locator('#duk').evaluate((el) => el.style.zoom)
        await ctx.page.setViewportSize({ width: 1000, height: 700 })
        await ctx.page.waitForTimeout(200)
        const efter = await ctx.page.locator('#duk').evaluate((el) => el.style.zoom)
        ctx.kolla(
          'duken skalar om när fönstret ändras',
          Boolean(före) && Boolean(efter) && före !== efter,
          `${före} → ${efter}`,
          { allvar: 'P3', klass: 'beteende' },
        )
        await ctx.page.setViewportSize({ width: 1440, height: 900 })
        await ctx.page.waitForTimeout(200)
      })
    },
  },

  {
    id: 'presentation/kommentarer',
    app: 'presentation',
    titel: 'Kommentarer knyts till elementet och sparas',
    taggar: ['presentation', 'funktion'],
    async kör(ctx) {
      await ctx.steg('lägg till en kommentar', async () => {
        await nyPresentation(ctx, 'Kommentarsprov')
        await ctx.page.click('#verktygsrad [data-kommando="text"]')
        await ctx.page.waitForSelector('#duk .p-text')
        await ctx.page.locator('#duk .p-text').click()
        await ctx.page.click('#kommentar-knapp')
        await ctx.page.waitForSelector('.kommentarspanel:not([hidden])')
        await ctx.page.fill('.kommentarspanel textarea', 'Byt rubrik')
        await ctx.page.click('.kommentarspanel button[type="submit"]')
        await ctx.page.waitForSelector('.kommentarspanel .kommentar')
        const text = await ctx.page.textContent('.kommentarspanel .kommentar')
        ctx.kolla('kommentaren syns i panelen', text.includes('Byt rubrik'), text)
        const plats = await ctx.page.textContent('.kommentarspanel .kommentar small')
        ctx.kolla(
          'kommentaren pekar på det valda elementet',
          plats.includes('Markerat element'),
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
        await ctx.page.waitForSelector('#duk')
        await ctx.page.click('#kommentar-knapp')
        await ctx.page.waitForSelector('.kommentarspanel .kommentar')
        ctx.kolla(
          'kommentaren finns kvar efter omladdning',
          (await ctx.page.textContent('.kommentarspanel .kommentar')).includes('Byt rubrik'),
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
        ctx.kolla('inga sidfel i presentationerna', ctx.fel.length === 0, sidfelText(ctx))
      })
    },
  },
]
