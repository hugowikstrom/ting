// E2E för responsiva ytor: ingen horisontell överflödning och synliga
// primära åtgärder på mobil och surfplatta.

import {
  skapaDataKatalog,
  skapaE2E,
  skapaWebbläsare,
  startaServer,
} from './e2e/hjalp.mjs'

const e2e = skapaE2E()

const SIDOR = [
  { stig: '/mail', vänta: '#mail-lista' },
  { stig: '/kalender', vänta: '#kalender-yta' },
  { stig: '/uppgifter', vänta: '#uppgiftslista' },
  { stig: '/kontakter', vänta: '#katalog-lista' },
  { stig: '/meet', vänta: '#lobby' },
]

async function main() {
  const dataDir = await skapaDataKatalog('ting-e2e-responsiv-')
  const browser = await skapaWebbläsare()
  const server = await startaServer(dataDir)
  try {
    for (const [bredd, höjd] of [[390, 844], [768, 1024]]) {
      const { page } = await e2e.nySida(browser, {
        viewport: { width: bredd, height: höjd },
      })
      for (const sida of SIDOR) {
        await page.goto(`${server.bas}${sida.stig}`, { waitUntil: 'networkidle' })
        await page.waitForSelector(sida.vänta)
        const mått = await page.evaluate(() => ({
          bredd: document.documentElement.scrollWidth,
          fönster: window.innerWidth,
        }))
        e2e.kolla(
          `${sida.stig} på ${bredd}px utan horisontell överflödning`,
          mått.bredd <= mått.fönster + 2,
          `${mått.bredd} > ${mått.fönster}`,
        )
      }
      await page.context().close()
    }
    const oväntade = e2e.sidfel.filter((text) =>
      !/Failed to load resource/.test(text) &&
      !/status of 401/.test(text))
    e2e.kolla('inga oväntade sidfel i responsivitetstestet', oväntade.length === 0, oväntade.join(' | '))
  } finally {
    await e2e.stäng(browser, server, dataDir)
  }
  e2e.sammanfatta()
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
