// Mail: trepanelsvy och läsning av ett inkommande meddelande.

import { öppna, sidfelText } from '../atgarder.mjs'

export const scenarier = [
  {
    id: 'mail/las',
    app: 'mail',
    titel: 'Ett mail kan läsas i trepanelsvyn',
    taggar: ['smoke', 'mail', 'funktion', 'visuell'],
    async kör(ctx) {
      await ctx.steg('öppna ett mail', async () => {
        await öppna(ctx.page, ctx.bas, '/mail')
        await ctx.page.evaluate(async () => {
          const användare = await (await fetch('/api/anvandare')).json()
          const hugo = användare.anvandare.find((post) => post.epost === 'test-hugo@example.org')
          await fetch('/api/mail/meddelanden', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              amne: 'Paritetsmail',
              text: 'Det här är ett testmail i den lokala postlådan.',
              till: [hugo.id],
              mapp: 'inkorg',
            }),
          })
        })
        await ctx.page.reload({ waitUntil: 'networkidle' })
        await ctx.page.waitForSelector('.mail-rad')
        await ctx.page.click('.mail-rad')
        await ctx.page.waitForSelector('.lasare-amne')
        ctx.kolla(
          'tråden kan läsas',
          (await ctx.page.textContent('.lasare-amne')).includes('Paritetsmail'),
        )
      })

      await ctx.steg('skriv och chatta', async () => {
        await ctx.page.click('#skriv-knapp')
        await ctx.page.waitForSelector('#skriv-panel:not([hidden])')
        ctx.kolla('skrivpanelen öppnas', await ctx.page.locator('#skriv-panel').isVisible())
      })

      await ctx.steg('inga sidfel', async () => {
        ctx.kolla('inga sidfel i mailen', ctx.fel.length === 0, sidfelText(ctx))
      })
    },
  },
]
