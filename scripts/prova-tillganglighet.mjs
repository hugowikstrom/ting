// Kör mot den lokala demokopian. Inga ändringar av demoinnehållet.
// Kontroll av ingångsvyer, inte en fullständig WCAG-bedömning.
import { skapaWebbläsare } from './e2e/hjalp.mjs'

const bas = 'http://127.0.0.1:8297'
const browser = await skapaWebbläsare()
const sida = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' })

function granskaText() {
  const brister = new Set()
  let antal = 0
  function ljus(färg) {
    const [r, g, b] = färg.match(/\d+/g).map(v => {
      const x = v / 255
      return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  for (const el of document.body.querySelectorAll('*')) {
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) ||
        !el.checkVisibility({ checkVisibilityCSS: true }) || el.matches(':disabled,script,style,.logga,.logga *')) continue
    const stil = getComputedStyle(el)
    if (!stil.color.startsWith('rgb(')) continue
    let yta
    for (let p = el; p; p = p.parentElement) {
      const s = getComputedStyle(p)
      if (s.backgroundImage !== 'none' || s.opacity !== '1') break
      if (s.backgroundColor === 'rgba(0, 0, 0, 0)') continue
      if (s.backgroundColor.startsWith('rgb(')) yta = s.backgroundColor
      break
    }
    if (!yta) continue
    antal++
    const a = ljus(stil.color), b = ljus(yta)
    const kvot = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    if (kvot < (parseFloat(stil.fontSize) >= (Number(stil.fontWeight) >= 700 ? 18.66 : 24) ? 3 : 4.5)) {
      brister.add([el.id || el.className || el.tagName, kvot.toFixed(2), stil.color, yta].join(' '))
    }
  }
  return { antal, brister: [...brister], bredd: document.documentElement.scrollWidth > innerWidth }
}

try {
  await sida.goto(bas + '/drive')
  await sida.fill('#epost', 'hugo@example.org')
  await sida.fill('#losenord', process.env.TING_DEMOLOSEN)
  await sida.click('#inloggningsknapp')
  await sida.waitForURL(bas + '/drive')
  const cdp = await sida.context().newCDPSession(sida)
  if (process.argv.includes('--tangenter')) {
    for (const width of [1280, 390]) {
      await sida.setViewportSize({ width, height: 844 })
      for (const [app, mål, öppnat] of [
        ['drive', '#ny-knapp', '#skapa-meny[open]'],
        ['mail', '#skriv-knapp', '#skriv-panel'],
        ['meet', '#lobby-ga-med-kod', '#rum-kod:focus[aria-describedby="lobby-fel"][aria-invalid="true"]'],
        ['kalender', '#ny-handelse', '#handelse-titel'],
        ['uppgifter', '#ny-uppgift'],
        ['kontakter', '#ny-kontakt', '#person-namn'],
      ]) {
        await sida.goto(bas + '/' + app)
        await sida.waitForTimeout(400)
        for (let i = 0; i < 80 && !await sida.isVisible(mål + ':focus'); i++) await sida.keyboard.press('Tab')
        let ok = await sida.isVisible(mål + ':focus')
        if (ok && öppnat) {
          await sida.keyboard.press('Enter')
          await sida.waitForTimeout(200)
          ok = await sida.isVisible(öppnat)
        }
        console.log(width, app, ok)
        if (!ok) process.exitCode = 1
      }
    }
  } else {
    await granskaVyer(cdp)
  }
} finally {
  await browser.close()
}

async function granskaVyer(cdp) {
  const redigera = process.argv.includes('--redigera')
  for (const app of redigera ? ['dokument','ark','presentation','rita','projekt'] : ['drive','dokument','ark','presentation','rita','mail','meet','kalender','uppgifter','projekt','kontakter']) {
    await sida.goto(bas + '/' + app)
    await sida.waitForTimeout(350)
    if (redigera) {
      const knapp = sida.locator('.dokumentrad-namn,.arkrad-namn,.presentationsrad-namn,.projektrad-namn').first()
      if (!await knapp.isVisible()) {
        console.log(JSON.stringify({ app, saknarExempel: true }))
        continue
      }
      for (let i = 0; i < 150 && !await knapp.evaluate(el => el === document.activeElement); i++) {
        await sida.keyboard.press('Tab')
      }
      if (!await knapp.evaluate(el => el === document.activeElement)) throw new Error(app + ' kunde inte nås med Tab')
      await sida.keyboard.press('Enter')
      await sida.waitForURL(/\?id=/)
      await sida.waitForTimeout(600)
    }
    const fel = new Set()
    let antal = 0
    for (const width of [1280, 640, 390]) {
      await sida.setViewportSize({ width, height: width === 640 ? 400 : 800 })
      const { nodes } = await cdp.send('Accessibility.getFullAXTree')
      const utanNamn = nodes.filter(n => !n.ignored && ['button','textbox','combobox','checkbox','link','searchbox','radio'].includes(n.role.value) && !n.name?.value)
      for (const n of utanNamn.slice(0, 5)) {
        const { outerHTML } = await cdp.send('DOM.getOuterHTML', { backendNodeId: n.backendDOMNodeId })
        fel.add('Namn ' + outerHTML.split('>')[0])
      }
      for (const colorScheme of ['light','dark']) {
        await sida.emulateMedia({ colorScheme })
        for (const tema of await sida.evaluate(() => Object.keys(window.tingTeman))) {
          await sida.evaluate(t => {
            window.valjTema(t)
            document.body.getBoundingClientRect()
            for (const rörelse of document.getAnimations()) if (rörelse instanceof CSSTransition) rörelse.finish()
          }, tema)
          await sida.evaluate(() => new Promise(klar => requestAnimationFrame(() => requestAnimationFrame(klar))))
          const prov = await sida.evaluate(granskaText)
          antal += prov.antal
          if (prov.bredd) fel.add('Bredd ' + width)
          for (const f of prov.brister) fel.add(tema + ' ' + colorScheme + ' ' + f)
        }
      }
      await sida.evaluate(() => window.valjTema('ting'))
      for (let i = 0; i < 15; i++) {
        await sida.keyboard.press('Tab')
        const saknas = await sida.evaluate(() => {
          const el = document.activeElement
          const s = getComputedStyle(el)
          if (el !== document.body && s.outlineStyle === 'none' && s.boxShadow === 'none')
            return el.id || el.className || el.tagName
        })
        if (saknas) fel.add('Fokus ' + saknas)
      }
    }
    console.log(JSON.stringify({ app, antal, fel: [...fel] }))
    if (fel.size) process.exitCode = 1
  }
}
