// Gemensamma scenarier: skrivbordet, navigationen mellan apparna och att
// ingen sida lämnar konsol- eller sidfel efter sig.

import { öppna, sidfelText } from '../atgarder.mjs'

export const scenarier = [
  {
    id: 'gemensam/skrivbord',
    app: 'gemensam',
    titel: 'Skrivbordet och appnavigeringen',
    taggar: ['smoke', 'visuell'],
    async kör(ctx) {
      await ctx.steg('öppna skrivbordet', async () => {
        await öppna(ctx.page, ctx.bas, '/')
        ctx.kolla(
          'skrivbordet visar ting',
          (await ctx.page.textContent('h1')).trim().replace('ı', 'i') === 'ting',
        )
      })

      await ctx.steg('navigera till apparna', async () => {
        for (const [text, väg] of [
          ['Drive', '/drive'],
          ['Skrivaren', '/dokument'],
          ['Kalkylark', '/ark'],
          ['Presentationer', '/presentation'],
          ['Mail', '/mail'],
          ['Meet', '/meet'],
          ['Kalender', '/kalender'],
          ['Uppgifter', '/uppgifter'],
          ['Kontakter', '/kontakter'],
        ]) {
          await ctx.page.click(`.kontor-lankar a:has-text("${text}")`)
          await ctx.page.waitForURL((url) => url.pathname === väg)
          ctx.kolla(`${text} öppnas`, new URL(ctx.page.url()).pathname === väg)
          await ctx.page.goBack({ waitUntil: 'networkidle' })
        }
      })

      await ctx.steg('inga sidfel', async () => {
        ctx.kolla('inga sidfel på skrivbordet', ctx.fel.length === 0, sidfelText(ctx))
      })
    },
  },

  {
    id: 'gemensam/ai-avbryt',
    app: 'gemensam',
    titel: 'AI-panelen går att stänga under generering',
    taggar: ['funktion'],
    async kör(ctx) {
      await ctx.steg('stäng medan svaret väntar', async () => {
        await öppna(ctx.page, ctx.bas, '/')
        await ctx.page.route('**/api/ai/text', async (rutt) => {
          await new Promise((klar) => setTimeout(klar, 600))
          await rutt.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ app: 'dokument', id: '00000000-0000-0000-0000-000000000000', titel: 'X' }),
          }).catch(() => {})
        })

        await ctx.page.click('.ai-orb')
        await ctx.page.fill('.ai-text', 'Skapa ett testdokument')
        await ctx.page.click('.ai-skapa')
        await ctx.page.waitForTimeout(100)
        await ctx.page.keyboard.press('Escape')
        await ctx.page.waitForTimeout(100)
        const stängd = await ctx.page.locator('.ai-panel').evaluate((el) => el.hidden)
        ctx.kolla(
          'panelen stängs medan AI-svaret väntar',
          stängd,
          'panelen är fortfarande öppen',
          { allvar: 'P3', klass: 'beteende' },
        )
      })
    },
  },
]
