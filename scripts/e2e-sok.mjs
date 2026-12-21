// E2E för den samlade sökningen och personkortets tidslinje, mot samma
// kontor som mätningen använder. Sökmotorn är en egen låtsasserver i den här
// processen; inget anrop går ut på riktigt.

import { createServer } from 'node:http'
import { skapaE2E, skapaWebbläsare } from './e2e/hjalp.mjs'
import { startaKontor } from './sok/fixtur.mjs'

const e2e = skapaE2E()
const TEMAN = ['ting', 'strikt', 'candy', 'cartoon', 'google', 'microsoft',
  'libreoffice', 'flower-power', '8-bit', 'svartvit']

async function prova(namn, fn) {
  try {
    const resultat = await fn()
    e2e.kolla(namn, resultat !== false, resultat === false ? 'villkoret höll inte' : '')
  } catch (fel) {
    e2e.kolla(namn, false, String(fel.message).split('\n')[0])
  }
}

async function startaLåtsasmotor() {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    if (url.pathname !== '/search' || url.searchParams.get('format') !== 'json') {
      res.writeHead(404).end('{}')
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({
      results: [{
        title: 'Kontorssvit – uppslagsverket',
        url: 'https://example.org/kontorssvit',
        content: 'En kontorssvit samlar ordbehandling, kalkyl och presentationer.',
        engine: 'prov',
      }],
    }))
  })
  await new Promise(klar => server.listen(0, '127.0.0.1', klar))
  return {
    adress: `http://127.0.0.1:${server.address().port}/search`,
    stäng: () => new Promise(klar => server.close(klar)),
  }
}

const motor = await startaLåtsasmotor()
const kontor = await startaKontor({
  sökmotor: motor.adress,
  // Modellen svarar här i processen: provet ska inte vara beroende av att
  // gatewayen är igång, och ingen text får lämna maskinen.
  ai: {
    chatta: async ({ format }) => ({
      text: format
        ? '{"ord":["budget","november"],"personer":["Anna Berg"],"appar":[],"fran":"","till":""}'
        : 'Budgeten sköts till december [1]. Underlaget är klart [2].',
      modell: 'provmodell',
    }),
  },
})

const webbläsare = await skapaWebbläsare()
// Inloggningen sker mot API:et; kakan läggs in i webbläsarens kontext.
const kaka = await kontor.loggaIn()
const [namn, värde] = kaka.split('=')
const { page: sida } = await e2e.nySida(webbläsare, {
  konto: { name: namn, value: värde, domain: '127.0.0.1', path: '/', httpOnly: true, secure: false, sameSite: 'Lax' },
})

try {
  for (const bredd of [390, 1280]) {
    await sida.setViewportSize({ width: bredd, height: 900 })

    await prova(`sökningen grupperar kontoret och webben vid ${bredd} px`, async () => {
      await sida.goto(kontor.bas + '/')
      await sida.click('.skal-sok')
      await sida.fill('.kontorssok input', 'vad hände med budgeten i november')
      await sida.press('.kontorssok input', 'Enter')
      await sida.waitForSelector('.kontorssok p[role="status"]:text("Visar")', { timeout: 10000 })
      const rubriker = await sida.locator('.kontorssok h3').allTextContents()
      e2e.kolla('webben är en egen grupp sist', rubriker.at(-1) === 'Webben', JSON.stringify(rubriker))
      e2e.kolla('kontorets appar kommer före webben', rubriker.length > 1 && rubriker[0] !== 'Webben')
      e2e.kolla('webbträffen öppnas i en egen flik utan referer',
        await sida.locator('.kontorssok a[href^="https://example.org"][rel="noreferrer noopener"]').count() === 1)
      const tolkning = await sida.textContent('.kontorssok .soktolkning')
      e2e.kolla('tolkningsraden visar sökorden och tiden',
        tolkning.includes('budget') && tolkning.includes('Tid:'), tolkning)
      e2e.kolla('dialogen ryms i bredd',
        await sida.locator('.kontorssok').evaluate(el => el.scrollWidth <= el.clientWidth))
      return true
    })

    await prova(`piltangenterna vandrar genom träffarna vid ${bredd} px`, async () => {
      await sida.press('.kontorssok input', 'ArrowDown')
      const första = await sida.evaluate(() => document.activeElement?.textContent?.slice(0, 40))
      await sida.keyboard.press('ArrowDown')
      const andra = await sida.evaluate(() => document.activeElement?.textContent?.slice(0, 40))
      e2e.kolla('pil ner byter träff', Boolean(första) && första !== andra, `${första} → ${andra}`)
      await sida.keyboard.press('ArrowUp')
      await sida.keyboard.press('ArrowUp')
      return await sida.locator('.kontorssok input:focus').count() === 1
    })
  }

  await prova('modellen rörs först när knappen trycks', async () => {
    await sida.setViewportSize({ width: 1280, height: 900 })
    await sida.goto(kontor.bas + '/')
    await sida.click('.skal-sok')
    await sida.fill('.kontorssok input', 'vad sa anna om budgeten')
    await sida.press('.kontorssok input', 'Enter')
    await sida.waitForSelector('.kontorssok p[role="status"]:text("Visar")', { timeout: 10000 })
    e2e.kolla('ingen sammanfattning utan knapptryck', await sida.isHidden('.kontorssok .soksvar'))
    await sida.click('.kontorssok .sok-ai')
    await sida.waitForSelector('.kontorssok .soksvar:not([hidden])', { timeout: 10000 })
    const svar = await sida.textContent('.kontorssok .soksvar p')
    e2e.kolla('sammanfattningen visas', svar.includes('sköts till december'), svar)
    const källor = await sida.locator('.kontorssok .soksvar ol li a').count()
    e2e.kolla('källorna är länkar till träffarna', källor === 2, String(källor))
    e2e.kolla('tolkningen säger att modellen läste frågan',
      (await sida.textContent('.kontorssok .soktolkning')).includes('provmodell'))
    return true
  })

  await e2e.taSkarmbild(sida, 'e2e-sok-samlad')

  // --- Personvyn ---------------------------------------------------------
  for (const bredd of [390, 1280]) {
    await sida.setViewportSize({ width: bredd, height: 900 })
    await prova(`tidslinjen visar alla slag och går att filtrera vid ${bredd} px`, async () => {
      await sida.goto(kontor.bas + '/kontakter?person=' + kontor.fasit.anna.id)
      await sida.waitForSelector('.detalj-tidslinje .tidslinje-post', { timeout: 15000 })
      const knappar = await sida.locator('.tidslinje-filterknapp').allTextContents()
      e2e.kolla('filterraden räknar upp slagen med antal',
        knappar[0].startsWith('Allt') && knappar.length >= 5, JSON.stringify(knappar))

      const slagFöre = await sida.locator('.tidslinje-post').evaluateAll(
        noder => [...new Set(noder.map(n => n.dataset.slag))])
      e2e.kolla('första sidan bär flera slag', slagFöre.length >= 3, JSON.stringify(slagFöre))

      await sida.click('.tidslinje-filterknapp:has-text("Chatt")')
      await sida.waitForFunction(() => [...document.querySelectorAll('.tidslinje-post')]
        .every(n => n.dataset.slag === 'chatt'))
      const chattText = await sida.textContent('.detalj-tidslinje')
      e2e.kolla('chatten ur det egna rummet syns', chattText.includes('420 000'), chattText.slice(0, 120))
      e2e.kolla('chatten ur HR-rummet syns aldrig', !chattText.includes('arvode'))
      e2e.kolla('det valda filtret är markerat',
        await sida.getAttribute('.tidslinje-filterknapp:has-text("Chatt")', 'aria-pressed') === 'true')

      await sida.click('.tidslinje-filterknapp:has-text("Allt")')
      await sida.waitForFunction(() => [...document.querySelectorAll('.tidslinje-post')]
        .some(n => n.dataset.slag !== 'chatt'))
      e2e.kolla('aktivitetssektionen finns kvar i ett exemplar',
        await sida.locator('.detalj-sektion:has-text("Aktivitet")').count() === 1)
      e2e.kolla('panelen ryms i bredd',
        await sida.locator('#katalog-detalj').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      return true
    })
  }

  await prova('fler poster hämtas utan att de första försvinner', async () => {
    await sida.setViewportSize({ width: 1280, height: 900 })
    await sida.goto(kontor.bas + '/kontakter?person=' + kontor.fasit.anna.id)
    await sida.waitForSelector('.tidslinje-mer', { timeout: 15000, state: 'attached' })
    if (await sida.isHidden('.tidslinje-mer')) {
      // Fixturen rymmer färre än en sida: då ska knappen vara dold och
      // beskedet säga att allt visas.
      const besked = await sida.textContent('.tidslinje-besked')
      return /^Visar (\d+) av \1\.$/.test(besked.trim())
    }
    const före = await sida.locator('.tidslinje-post').count()
    await sida.click('.tidslinje-mer')
    await sida.waitForFunction(n => document.querySelectorAll('.tidslinje-post').length > n, före)
    return true
  })

  await prova('tidslinjen har kontrast i tio teman, ljust och mörkt', async () => {
    await sida.goto(kontor.bas + '/kontakter?person=' + kontor.fasit.anna.id)
    await sida.waitForSelector('.tidslinje-filterknapp', { timeout: 15000 })
    await sida.click('.tidslinje-filterknapp:has-text("Chatt")')
    for (const läge of ['light', 'dark']) {
      await sida.emulateMedia({ colorScheme: läge })
      for (const tema of TEMAN) {
        await sida.evaluate(id => window.valjTema(id), tema)
        // Färgerna tonas över vid temabyte; mät slutvärdet, inte mitt i tonen.
        await sida.waitForTimeout(350)
        const kontraster = await sida.evaluate(() => {
          const duk = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
          const rgb = färg => {
            duk.clearRect(0, 0, 1, 1)
            duk.fillStyle = färg
            duk.fillRect(0, 0, 1, 1)
            return [...duk.getImageData(0, 0, 1, 1).data]
          }
          const ljus = ([r, g, b]) => [r, g, b]
            .map(v => v / 255)
            .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
            .reduce((summa, v, i) => summa + v * [0.2126, 0.7152, 0.0722][i], 0)
          const bakgrund = nod => {
            for (let n = nod; n; n = n.parentElement) {
              const färg = rgb(getComputedStyle(n).backgroundColor)
              if (färg[3] > 250) return färg
            }
            return [255, 255, 255, 255]
          }
          return ['.tidslinje-filterknapp[aria-pressed="true"]', '.tidslinje-filterknapp[aria-pressed="false"]',
            '.tidslinje-utdrag', '.tidslinje-slag', '.tidslinje-besked'].map(väljare => {
            const nod = document.querySelector(väljare)
            if (!nod) return [väljare, 0]
            const a = ljus(rgb(getComputedStyle(nod).color))
            const b = ljus(bakgrund(nod))
            return [väljare, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)]
          })
        })
        for (const [väljare, kontrast] of kontraster) {
          e2e.kolla(`kontrast ${väljare} i ${tema} ${läge}`, kontrast >= 3,
            `${tema} ${läge}: ${kontrast.toFixed(2)}`)
        }
      }
    }
    await sida.emulateMedia({ colorScheme: 'light' })
    await sida.evaluate(() => window.valjTema('ting'))
    return true
  })

  await e2e.taSkarmbild(sida, 'e2e-sok-personvy')
  e2e.kolla('inga sidfel', e2e.sidfel.length === 0, e2e.sidfel.join(' | '))
} finally {
  await webbläsare.close()
  await kontor.stäng()
  await motor.stäng()
}

e2e.sammanfatta()
