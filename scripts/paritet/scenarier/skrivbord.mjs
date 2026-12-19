// Skrivbordet är en startplats: dokument öppnas i skrivaren, där blockmodellen
// ägs. H1 var att snabbeditorn skickade PUT utan version och visade tomma
// blockdokument; scenariot vaktar att skrivbordet aldrig redigerar själv.

import { öppna, sidfelText } from '../atgarder.mjs'

async function skapaBlockdokument(ctx, titel, text) {
  const svar = await fetch(`${ctx.bas}/api/dokument`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      titel,
      block: [{ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [{ text }] }],
    }),
  })
  if (!svar.ok) throw new Error(`Kunde inte skapa blockdokument: ${svar.status}`)
  return svar.json()
}

export const scenarier = [
  {
    id: 'skrivbord/oppna-i-appen',
    app: 'skrivbord',
    titel: 'Skrivbordet öppnar dokument i skrivaren',
    taggar: ['dataforlust'],
    async kör(ctx) {
      await ctx.steg('nytt dokument öppnas i skrivaren', async () => {
        await öppna(ctx.page, ctx.bas, '/')
        await ctx.page.click('#nytt')
        await ctx.page.waitForURL(/\/dokument\?id=/)
        await ctx.page.waitForSelector('.dok-stycke')
        ctx.kolla(
          'nytt dokument öppnas i skrivaren',
          /\/dokument\?id=/.test(ctx.page.url()),
          ctx.page.url(),
          { allvar: 'P1', klass: 'beteende' },
        )
        await ctx.page.click('.dok-stycke')
        await ctx.page.keyboard.type('Skrivet från skrivbordet')
        await ctx.page.waitForFunction(
          () => /Sparat/.test(document.querySelector('#sparat')?.textContent ?? ''),
          null,
          { timeout: 8000 },
        )
      })

      await ctx.steg('dokumentet öppnas från listan', async () => {
        await öppna(ctx.page, ctx.bas, '/')
        const rad = ctx.page.locator('.dokument').filter({ hasText: 'Namnlös' }).first()
        await rad.waitFor({ timeout: 5000 })
        await rad.click()
        await ctx.page.waitForURL(/\/dokument\?id=/)
        await ctx.page.waitForSelector('.dok-stycke')
        const text = await ctx.page.textContent('#dok-innehall')
        ctx.kolla(
          'texten syns när dokumentet öppnas',
          text.includes('Skrivet från skrivbordet'),
          JSON.stringify(text),
          { allvar: 'P1', klass: 'beteende' },
        )
      })

      await ctx.steg('befintligt blockdokument öppnas', async () => {
        const dok = await skapaBlockdokument(ctx, 'Blockdokument', 'Blocktext som måste synas')
        await öppna(ctx.page, ctx.bas, '/')
        await ctx.page.locator('.dokument').filter({ hasText: dok.titel }).first().click()
        await ctx.page.waitForURL(/\/dokument\?id=/)
        await ctx.page.waitForSelector('.dok-stycke')
        const text = await ctx.page.textContent('#dok-innehall')
        ctx.kolla(
          'blockdokumentet visas med innehåll',
          text.includes('Blocktext som måste synas'),
          JSON.stringify(text),
          { allvar: 'P1', klass: 'beteende' },
        )
      })

      await ctx.steg('inga sidfel', async () => {
        ctx.kolla('inga sidfel från skrivbordet', ctx.fel.length === 0, sidfelText(ctx))
      })
    },
  },
]
