// Kontakter: gemensam katalog med användare och externa kontakter.

import { öppna, sidfelText } from '../atgarder.mjs'

export const scenarier = [
  {
    id: 'kontakter/katalog',
    app: 'kontakter',
    titel: 'Katalogen visar användare och kontakter',
    taggar: ['smoke', 'kontakter', 'funktion', 'visuell'],
    async kör(ctx) {
      await ctx.steg('öppna katalogen', async () => {
        await öppna(ctx.page, ctx.bas, '/kontakter')
        await ctx.page.waitForSelector('.katalog-rad')
        ctx.kolla(
          'katalogen listar användarna',
          (await ctx.page.locator('.katalog-rad').count()) >= 2,
        )
        await ctx.page.click('.katalog-rad')
        await ctx.page.waitForSelector('.detalj-namn')
        ctx.kolla(
          'detaljpanelen visar en person',
          (await ctx.page.textContent('.detalj-namn')).length > 0,
        )
      })

      await ctx.steg('inga sidfel', async () => {
        ctx.kolla('inga sidfel i katalogen', ctx.fel.length === 0, sidfelText(ctx))
      })
    },
  },
]
