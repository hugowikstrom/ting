// Meet: lobby och ett rum med en deltagare.

import { öppna, sidfelText } from '../atgarder.mjs'

export const scenarier = [
  {
    id: 'meet/rum',
    app: 'meet',
    titel: 'Ett mötesrum kan öppnas',
    taggar: ['smoke', 'meet', 'funktion', 'visuell'],
    async kör(ctx) {
      await ctx.steg('öppna lobbyn', async () => {
        await öppna(ctx.page, ctx.bas, '/meet')
        await ctx.page.waitForSelector('#lobby')
        ctx.kolla('lobbyn visas', await ctx.page.locator('#lobby').isVisible())
      })

      await ctx.steg('gå med i rummet', async () => {
        const rum = await ctx.page.evaluate(async () => {
          const svar = await fetch('/api/moten', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ namn: 'Paritetsrum' }),
          })
          return (await svar.json()).rum
        })
        await ctx.page.goto(`${ctx.bas}/meet?rum=${rum.id}`, { waitUntil: 'networkidle' })
        await ctx.page.waitForSelector('#lobby-rum:not([hidden])')
        await ctx.page.click('#lobby-ga-med')
        await ctx.page.waitForSelector('#rum:not([hidden])')
        await ctx.page.waitForFunction(() =>
          document.querySelector('#deltagarantal')?.textContent === '1',
        null, { timeout: 10_000 })
        ctx.kolla('rummet visar en deltagare', true)
      }, { ssim: false })

      await ctx.steg('inga sidfel', async () => {
        ctx.kolla('inga sidfel i Meet', ctx.fel.length === 0, sidfelText(ctx))
      })
    },
  },
]
