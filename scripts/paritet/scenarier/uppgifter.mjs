// Uppgifter: snabbtillägg och vyerna I dag och Alla.

import { öppna, sidfelText } from '../atgarder.mjs'

export const scenarier = [
  {
    id: 'uppgifter/skapa',
    app: 'uppgifter',
    titel: 'En uppgift kan läggas till och bockas av',
    taggar: ['smoke', 'uppgifter', 'funktion', 'visuell'],
    async kör(ctx) {
      await ctx.steg('lägg till en uppgift', async () => {
        await öppna(ctx.page, ctx.bas, '/uppgifter')
        await ctx.page.waitForSelector('#listor .nav-val')
        await ctx.page.fill('#ny-uppgift', 'Paritetsuppgift')
        await ctx.page.press('#ny-uppgift', 'Enter')
        await ctx.page.waitForSelector('.uppgift-rad')
        ctx.kolla(
          'uppgiften syns i I dag',
          (await ctx.page.textContent('.uppgift-titel')) === 'Paritetsuppgift',
        )
      })

      await ctx.steg('bocka av', async () => {
        await ctx.page.click('.uppgift-kryss')
        await ctx.page.waitForSelector('#uppgiftslista .tillstand-tomt')
        ctx.kolla('avbockad uppgift lämnar I dag', true)
        await ctx.page.click('.uppgifter-nav [data-vy="alla"]')
        await ctx.page.waitForSelector('.slutforda')
        ctx.kolla('uppgiften finns under Slutförda', true)
      })

      await ctx.steg('inga sidfel', async () => {
        ctx.kolla('inga sidfel i uppgifterna', ctx.fel.length === 0, sidfelText(ctx))
      })
    },
  },
]
