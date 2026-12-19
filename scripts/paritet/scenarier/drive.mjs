// Drive: uppladdning och förhandsvisning, samt M10 — nedladdning av inbyggda
// dokument ska exportera DOCX/PPTX i stället för att visa "senare del".

import { writeFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { öppna, sidfelText } from '../atgarder.mjs'

async function laddaUppText(ctx, namn, text) {
  const svar = await fetch(
    `${ctx.bas}/api/drive/filer?namn=${encodeURIComponent(namn)}`,
    { method: 'POST', body: text },
  )
  if (svar.status !== 201) throw new Error(`Uppladdning av ${namn} gav ${svar.status}`)
  return svar.json()
}

export const scenarier = [
  {
    id: 'drive/ladda-upp-och-forhandsvisa',
    app: 'drive',
    titel: 'Ladda upp en textfil och förhandsvisa',
    taggar: ['smoke', 'visuell', 'drive'],
    async kör(ctx) {
      const filDir = await mkdtemp(join(tmpdir(), 'ting-paritet-drive-'))
      const fil = join(filDir, 'anteckning.txt')
      await writeFile(fil, 'Hej från Drive.\nAndra raden.\n')

      try {
        await ctx.steg('ladda upp filen', async () => {
          await öppna(ctx.page, ctx.bas, '/drive')
          await ctx.page.waitForSelector('#tomt:not([hidden])')
          await ctx.page.setInputFiles('#filvaljare', fil)
          await ctx.page.waitForSelector('.objekt-namn:has-text("anteckning.txt")')
          ctx.kolla('filen syns i Drive', true)
        })

        await ctx.steg('förhandsvisa filen', async () => {
          await ctx.page.click('.objekt-namn:has-text("anteckning.txt")')
          await ctx.page.waitForSelector('#forhandsvisning[open]')
          const text = await ctx.page.textContent('.forhands-text')
          ctx.kolla('förhandsvisningen visar innehållet', text.includes('Hej från Drive'))
          await ctx.page.click('#forhandsvisning .dialog-knappar form button')
        })

        await ctx.steg('inga sidfel', async () => {
          ctx.kolla('inga sidfel i Drive', ctx.fel.length === 0, sidfelText(ctx))
        })
      } finally {
        await rm(filDir, { recursive: true, force: true })
      }
    },
  },

  {
    id: 'drive/ladda-ner-inbyggt-dokument',
    app: 'drive',
    titel: 'Inbyggt dokument kan laddas ner som DOCX',
    taggar: ['export'],
    async kör(ctx) {
      await ctx.steg('skapa dokument och ladda ner från Drive', async () => {
        const svar = await fetch(`${ctx.bas}/api/dokument`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ titel: 'Nedladdningsprov' }),
        })
        ctx.kolla('dokumentet skapas', svar.status === 201, `POST ${svar.status}`)

        await öppna(ctx.page, ctx.bas, '/drive')
        const rad = ctx.page.locator('.objekt', { hasText: 'Nedladdningsprov' })
        await rad.waitFor({ timeout: 5000 })
        await rad.locator('.radmeny summary').click()

        let nedladdning = null
        try {
          const löfte = ctx.page.waitForEvent('download', { timeout: 3000 })
          await rad.locator('[data-atgard="ladda-ner"]').click()
          nedladdning = await löfte
        } catch {
          nedladdning = null
        }
        ctx.kolla(
          'nedladdning startar för ett inbyggt dokument',
          Boolean(nedladdning),
          'ingen nedladdning startade',
          { allvar: 'P2', klass: 'beteende' },
        )
      })
    },
  },

  {
    id: 'drive/sidomeny',
    app: 'drive',
    titel: 'Drive-vyer: Start, Senaste och Lagring',
    taggar: ['drive', 'funktion'],
    async kör(ctx) {
      await ctx.steg('växla mellan vyerna', async () => {
        await laddaUppText(ctx, 'senaste-prov.txt', 'innehåll')
        await öppna(ctx.page, ctx.bas, '/drive')
        await ctx.page.waitForSelector('.objekt-namn:has-text("senaste-prov.txt")')

        await ctx.page.click('.nav-val[data-vy="senaste"]')
        await ctx.page.waitForFunction(
          () => document.querySelector('#lage')?.textContent === 'Senaste',
          null,
          { timeout: 5000 },
        )
        ctx.kolla(
          'Senaste-vyn visar senaste filen',
          (await ctx.page.locator('.objekt-namn:has-text("senaste-prov.txt")').count()) === 1,
        )

        await ctx.page.click('.nav-val[data-vy="lagring"]')
        await ctx.page.waitForFunction(
          () => document.querySelector('#lage')?.textContent === 'Lagring',
          null,
          { timeout: 5000 },
        )
        const lagring = await ctx.page.textContent('#tomt-text')
        const lagringLage = await ctx.page.textContent('#lage')
        const aktiv = await ctx.page.locator('.nav-val.aktiv').getAttribute('data-vy')
        ctx.kolla('Lagringsvyn visar kvoten', lagring.includes('används'), `${lagringLage}/${aktiv}: ${lagring}`)

        await ctx.page.click('.nav-val[data-vy="start"]')
        await ctx.page.waitForFunction(
          () => document.querySelector('#lage')?.textContent === 'Start',
          null,
          { timeout: 5000 },
        )
        ctx.kolla('Start-vyn går tillbaka till roten', true)
      })
    },
  },

  {
    id: 'drive/flermarkering',
    app: 'drive',
    titel: 'Flermarkering och bulkradering',
    taggar: ['drive', 'funktion'],
    async kör(ctx) {
      await ctx.steg('markera två filer och ta bort dem', async () => {
        await laddaUppText(ctx, 'forst.txt', 'ett')
        await laddaUppText(ctx, 'andra.txt', 'två')
        await öppna(ctx.page, ctx.bas, '/drive')
        await ctx.page.waitForSelector('.objekt-namn:has-text("forst.txt")')

        const rader = ctx.page.locator('.objekt')
        await rader.filter({ hasText: 'forst.txt' }).locator('.objekt-val').check()
        await rader.filter({ hasText: 'andra.txt' }).locator('.objekt-val').check()
        const antal = await ctx.page.locator('.objekt-val:checked').count()
        ctx.kolla('två objekt är markerade', antal === 2, `${antal} markerade`)

        await ctx.page.click('#bulk-ta-bort')
        await ctx.page.click('#bekraftelsedialog .bekraftelse-ok')
        await ctx.page.waitForFunction(
          () => document.querySelectorAll('.objekt-namn').length === 0,
          null,
          { timeout: 5000 },
        )
        const kvar = await ctx.page.locator('.objekt-namn').allTextContents()
        ctx.kolla(
          'de markerade filerna är borta',
          !kvar.includes('forst.txt') && !kvar.includes('andra.txt'),
          JSON.stringify(kvar),
          { allvar: 'P3', klass: 'funktion' },
        )
      })
    },
  },

  {
    id: 'drive/sortering',
    app: 'drive',
    titel: 'Drive kan sortera på namn och storlek',
    taggar: ['drive', 'funktion'],
    async kör(ctx) {
      await ctx.steg('sortera listan', async () => {
        await laddaUppText(ctx, 'zebra.txt', 'x'.repeat(500))
        await laddaUppText(ctx, 'alfa.txt', 'kort')
        await öppna(ctx.page, ctx.bas, '/drive')
        await ctx.page.waitForSelector('.objekt-namn:has-text("alfa.txt")')

        await ctx.page.selectOption('#sortering', 'namn')
        const namn = await ctx.page.locator('.objekt-namn').allTextContents()
        ctx.kolla(
          'namnsortering är stigande',
          namn.indexOf('alfa.txt') < namn.indexOf('zebra.txt'),
          JSON.stringify(namn),
          { allvar: 'P3', klass: 'funktion' },
        )

        await ctx.page.selectOption('#sortering', 'storlek')
        const storlek = await ctx.page.locator('.objekt-namn').allTextContents()
        ctx.kolla(
          'storlekssortering har störst först',
          storlek.indexOf('zebra.txt') < storlek.indexOf('alfa.txt'),
          JSON.stringify(storlek),
          { allvar: 'P3', klass: 'funktion' },
        )
      })
    },
  },

  {
    id: 'drive/forhandsvisning-race',
    app: 'drive',
    titel: 'Snabb växling visar rätt fils förhandsvisning',
    taggar: ['export'],
    async kör(ctx) {
      await ctx.steg('växla mellan en långsam och en snabb fil', async () => {
        const långsam = await laddaUppText(ctx, 'langsam.txt', 'LÅNGSAM TEXT')
        await laddaUppText(ctx, 'snabb.txt', 'SNABB TEXT')

        await ctx.page.route(
          `**/api/drive/objekt/${långsam.id}/innehall`,
          async (rutt) => {
            await new Promise((klar) => setTimeout(klar, 600))
            await rutt.continue()
          },
        )

        await öppna(ctx.page, ctx.bas, '/drive')
        await ctx.page.click('.objekt-namn:has-text("langsam.txt")')
        await ctx.page.waitForSelector('#forhandsvisning[open]')
        await ctx.page.click('#forhandsvisning .dialog-knappar form button')
        await ctx.page.click('.objekt-namn:has-text("snabb.txt")')
        await ctx.page.waitForSelector('#forhandsvisning[open]')
        await ctx.page.waitForSelector('.forhands-text')
        await ctx.page.waitForTimeout(900)

        const text = await ctx.page.textContent('.forhands-text')
        ctx.kolla(
          'förhandsvisningen visar snabb.txt',
          text.includes('SNABB TEXT') && !text.includes('LÅNGSAM TEXT'),
          text,
          { allvar: 'P2', klass: 'beteende' },
        )
      })
    },
  },
]
