// Kalender: månadsvy och en händelse med Meet-länk.

import { öppna, sidfelText } from '../atgarder.mjs'

function idag() {
  const nu = new Date()
  const två = (tal) => String(tal).padStart(2, '0')
  return `${nu.getFullYear()}-${två(nu.getMonth() + 1)}-${två(nu.getDate())}`
}

export const scenarier = [
  {
    id: 'kalender/manad',
    app: 'kalender',
    titel: 'Månadsvyn visar händelser och uppgifter',
    taggar: ['smoke', 'kalender', 'funktion', 'visuell'],
    async kör(ctx) {
      await ctx.steg('skapa en händelse', async () => {
        await öppna(ctx.page, ctx.bas, '/kalender')
        await ctx.page.waitForSelector('.dag-cell')
        await ctx.page.evaluate(async (datum) => {
          await fetch('/api/kalender', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              titel: 'Paritetsmöte',
              startDatum: datum,
              startTid: '10:00',
              slutDatum: datum,
              slutTid: '11:00',
              skapaMeet: true,
            }),
          })
        }, idag())
        await ctx.page.reload({ waitUntil: 'networkidle' })
        await ctx.page.waitForSelector(`.dag-cell[data-datum="${idag()}"] .kalender-chip`)
        ctx.kolla(
          'händelsen syns i månaden',
          (await ctx.page.textContent('.dag-cell .kalender-chip')).includes('Paritetsmöte'),
        )
      })

      await ctx.steg('vecka och agenda', async () => {
        await ctx.page.selectOption('#vyval', 'vecka')
        await ctx.page.waitForSelector('.vecka-kolumn')
        ctx.kolla(
          'veckovyn visar sju dagar',
          (await ctx.page.locator('.vecka-kolumn').count()) === 7,
        )
        await ctx.page.selectOption('#vyval', 'agenda')
        await ctx.page.waitForSelector('.agenda')
        ctx.kolla('agendan kan visas', true)
      })

      await ctx.steg('inga sidfel', async () => {
        ctx.kolla('inga sidfel i kalendern', ctx.fel.length === 0, sidfelText(ctx))
      })
    },
  },
]
