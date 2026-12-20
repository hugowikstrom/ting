// Ordmärket ska stå på exakt samma ställe, i samma typsnitt, storlek, vikt
// och färg på varje sida i ting — i alla tio teman, i ljust och mörkt läge
// och i varje bredd. Startsidans logga är facit. Testet jämför varje sida
// mot den och faller vid minsta skillnad.
import { loggaInSida, skapaDataKatalog, skapaE2E, skapaWebbläsare, startaServer } from './e2e/hjalp.mjs'

const teman = ['ting', 'strikt', 'candy', 'cartoon', 'google', 'microsoft', 'libreoffice', 'flower-power', '8-bit', 'svartvit']
const bredder = [1440, 1024, 768, 390]
const lägen = ['light', 'dark']

// Mäts i sidan: loggans ruta, dess stil och de två pseudoelementen som
// bygger det punktlösa i:et och pricken.
const MÄT = () => {
  const el = document.querySelector('.logga')
  if (!el) return { saknas: true }
  const r = el.getBoundingClientRect()
  const s = getComputedStyle(el)
  const i = el.querySelector('.logga-i')
  const ri = i.getBoundingClientRect()
  const före = getComputedStyle(i, '::before')
  const efter = getComputedStyle(i, '::after')
  const område = document.createRange()
  område.selectNodeContents(el)
  const rt = område.getBoundingClientRect()
  const dolt = []
  for (let n = el; n; n = n.parentElement) {
    const ns = getComputedStyle(n)
    if (ns.filter !== 'none') dolt.push('filter ' + ns.filter)
    if (ns.opacity !== '1') dolt.push('opacity ' + ns.opacity)
  }
  const tal = v => Math.round(v * 100) / 100
  return {
    synlig: el.checkVisibility({ checkVisibilityCSS: true }),
    namn: el.getAttribute('aria-label'),
    text: el.textContent,
    plats: { x: tal(r.x), y: tal(r.y), bredd: tal(r.width), höjd: tal(r.height) },
    glyfer: { x: tal(rt.x), y: tal(rt.y), bredd: tal(rt.width), höjd: tal(rt.height) },
    i: { x: tal(ri.x - r.x), y: tal(ri.y - r.y), bredd: tal(ri.width), höjd: tal(ri.height) },
    stil: {
      familj: s.fontFamily, storlek: s.fontSize, vikt: s.fontWeight, lutning: s.fontStyle,
      spärr: s.letterSpacing, radhöjd: s.lineHeight, versaler: s.textTransform,
      färg: s.color, skugga: s.textShadow, stapel: s.webkitTextStrokeWidth,
      kant: s.borderRadius, utfyllnad: s.padding,
    },
    stam: { innehåll: före.content, färg: före.color },
    prick: {
      innehåll: efter.content, bredd: efter.width, höjd: efter.height, färg: efter.color,
      läge: efter.verticalAlign, vänster: efter.left, marginal: efter.marginLeft,
      rund: efter.borderRadius, toning: efter.backgroundImage,
    },
    dolt,
  }
}

const e2e = skapaE2E()
const dataDir = await skapaDataKatalog('ting-e2e-logga-')
const browser = await skapaWebbläsare()
const server = await startaServer(dataDir, { inloggning: 'riktig' })

try {
  const { page } = await e2e.nySida(browser, { viewport: { width: 1440, height: 900 } })
  await page.goto(server.bas + '/inloggning', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.logga')
  const inloggning = await mätAlla(page)
  await loggaInSida(page, server.bas)

  const skapat = {}
  for (const typ of ['dokument', 'ark', 'presentationer']) {
    const svar = await page.request.post(server.bas + '/api/' + typ, { data: { titel: 'Ordmärke ' + typ } })
    const data = await svar.json()
    skapat[typ] = data?.dokument?.id ?? data?.ark?.id ?? data?.presentation?.id ?? data?.id ?? null
  }
  const träff = await (await page.request.get(server.bas + '/api/drive/sok?q=Ordmärke dokument')).json()
  const objekt = träff?.objekt?.[0]
  const delning = objekt
    ? (await (await page.request.post(server.bas + `/api/drive/objekt/${objekt.id}/dela/lank`, { data: {} })).json())
      ?.objekt?.delning?.lank?.token
    : null
  e2e.kolla('delningslänk att mäta mot', Boolean(delning))

  const sidor = [
    ['startsidan', '/'],
    ['Drive', '/drive'],
    ['Skrivaren', '/dokument'],
    ['Kalkylark', '/ark'],
    ['Presentationer', '/presentation'],
    ['Rita', '/rita'],
    ['Mail', '/mail'],
    ['Meet', '/meet'],
    ['Kalender', '/kalender'],
    ['Uppgifter', '/uppgifter'],
    ['Projekt', '/projekt'],
    ['Kontakter', '/kontakter'],
    ['Nytt i ting', '/nytt'],
    ['delningssidan', '/dela/' + delning],
    ['öppet dokument', '/dokument?id=' + skapat.dokument],
    ['öppet ark', '/ark?id=' + skapat.ark],
    ['öppen presentation', '/presentation?id=' + skapat.presentationer],
  ]

  let facit = null
  for (const [namn, stig] of sidor) {
    // Öppna filer håller en strömmande uppkoppling: vänta på sidan, inte nätet.
    await page.goto(server.bas + stig, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.logga')
    await page.waitForTimeout(600)
    const mätt = await mätAlla(page)
    if (!facit) {
      facit = mätt
      granskaFacit(facit)
      continue
    }
    jämför(namn, mätt, facit)
  }

  // Inloggningssidans ordmärke är sidans mittpunkt och är därför större.
  // Allt annat — typsnitt, vikt, färg, prick — ska vara startsidans.
  jämför('inloggningen', inloggning, facit, { storlek: true, plats: true })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(server.bas + '/drive', { waitUntil: 'networkidle' })
  e2e.kolla('loggan länkar till skrivbordet', await page.getAttribute('.logga', 'href') === '/')
  await e2e.taSkarmbild(page, 'e2e-logga')
  e2e.kolla('inga sidfel', !e2e.sidfel.length, e2e.sidfel.join(' | '))
} finally {
  await e2e.stäng(browser, server, dataDir)
}
e2e.sammanfatta()

async function mätAlla(page) {
  const ut = new Map()
  for (const bredd of bredder) {
    await page.setViewportSize({ width: bredd, height: 900 })
    for (const läge of lägen) {
      await page.emulateMedia({ colorScheme: läge })
      for (const tema of teman) {
        await page.evaluate(id => valjTema(id), tema)
        await page.waitForTimeout(10)
        ut.set(`${tema} (${läge}, ${bredd} px)`, await page.evaluate(MÄT))
      }
    }
  }
  return ut
}

// Startsidans egen logga ska hålla måttet innan den får vara facit.
function granskaFacit(facit) {
  const fel = []
  for (const [vy, m] of facit) {
    if (!m.synlig || m.saknas) fel.push(vy + ': syns inte')
    if (m.namn !== 'ting' || m.text !== 'ting') fel.push(vy + ': saknar sökbart ordmärke')
    if (m.stil.familj.split(',')[0] !== 'Georgia') fel.push(vy + ': ' + m.stil.familj)
    if (m.stil.vikt !== '600') fel.push(vy + ': vikt ' + m.stil.vikt)
    if (m.dolt.length) fel.push(vy + ': ' + m.dolt.join(' '))
    const mörkt = vy.includes('dark')
    const blå = mörkt ? 'rgb(138, 180, 248)' : 'rgb(26, 115, 232)'
    const röd = mörkt ? 'rgb(255, 137, 127)' : 'rgb(217, 48, 37)'
    if (m.stil.färg !== blå || m.stam.färg !== blå) fel.push(vy + ': färg ' + m.stil.färg)
    if (m.prick.färg !== röd || !m.prick.toning.includes(m.prick.färg)) fel.push(vy + ': prick ' + m.prick.färg)
    if (parseFloat(m.prick.bredd) <= 0) fel.push(vy + ': prick utan bredd')
  }
  e2e.kolla('startsidan har Georgia 600 i blått med röd prick i alla teman', !fel.length, fel.slice(0, 3).join(' | '))

  // Samma typsnitt, storlek och färg oavsett tema och bredd.
  const stilar = new Set()
  for (const [vy, m] of facit) if (!vy.includes('dark')) stilar.add(JSON.stringify(m.stil))
  e2e.kolla('startsidans logga har samma stil i alla tio teman och bredder', stilar.size === 1,
    [...stilar].slice(0, 2).join(' ≠ '))

  // Samma plats i varje bredd inom ett och samma tema. Rutan får växa på
  // smal skärm — där är den också tumgrepp — men glyferna står still.
  const platser = new Set()
  for (const [vy, m] of facit) {
    if (!vy.startsWith('ting (light')) continue
    platser.add(JSON.stringify({ x: m.plats.x, y: m.plats.y, glyfer: m.glyfer }))
  }
  e2e.kolla('startsidans logga står på samma plats i alla bredder', platser.size === 1,
    [...platser].join(' ≠ '))
}

function jämför(namn, mätt, facit, undantag = {}) {
  const avvikelser = { plats: [], stil: [], prick: [], syns: [] }
  for (const [vy, f] of facit) {
    const m = mätt.get(vy)
    if (!m || m.saknas) { avvikelser.syns.push(vy + ': ingen logga'); continue }
    if (!m.synlig) { avvikelser.syns.push(vy + ': dold'); continue }
    if (m.namn !== 'ting' || m.text !== 'ting') avvikelser.syns.push(vy + ': ' + m.text)
    if (m.dolt.length) avvikelser.syns.push(vy + ': ' + m.dolt.join(' '))
    if (!undantag.plats) {
      for (const fält of ['x', 'y', 'bredd', 'höjd']) {
        if (m.plats[fält] !== f.plats[fält]) {
          avvikelser.plats.push(`${vy}: ${fält} ${m.plats[fält]} ≠ ${f.plats[fält]}`)
        }
      }
      for (const fält of ['x', 'y', 'bredd']) {
        if (m.glyfer[fält] !== f.glyfer[fält]) {
          avvikelser.plats.push(`${vy}: glyf-${fält} ${m.glyfer[fält]} ≠ ${f.glyfer[fält]}`)
        }
      }
    }
    for (const [fält, värde] of Object.entries(f.stil)) {
      if (undantag.storlek && ['storlek', 'radhöjd'].includes(fält)) continue
      if (m.stil[fält] !== värde) avvikelser.stil.push(`${vy}: ${fält} ${m.stil[fält]} ≠ ${värde}`)
    }
    for (const [fält, värde] of Object.entries(f.prick)) {
      if (undantag.storlek && ['bredd', 'höjd', 'läge', 'vänster', 'marginal'].includes(fält)) continue
      if (m.prick[fält] !== värde) avvikelser.prick.push(`${vy}: prick-${fält} ${m.prick[fält]} ≠ ${värde}`)
    }
    if (m.stam.färg !== f.stam.färg) avvikelser.prick.push(`${vy}: stamfärg ${m.stam.färg} ≠ ${f.stam.färg}`)
    if (!undantag.plats && JSON.stringify(m.i) !== JSON.stringify(f.i)) {
      avvikelser.prick.push(`${vy}: i-rutan ${JSON.stringify(m.i)} ≠ ${JSON.stringify(f.i)}`)
    }
  }
  const visa = lista => `${lista.length} avvikelser i ${facit.size} vyer: ` + lista.slice(0, 2).join(' | ')
  e2e.kolla(namn + ' visar loggan i alla teman, lägen och bredder', !avvikelser.syns.length, visa(avvikelser.syns))
  if (!undantag.plats) {
    e2e.kolla(namn + ' har loggan på startsidans plats', !avvikelser.plats.length, visa(avvikelser.plats))
  }
  e2e.kolla(namn + ' har startsidans typsnitt, storlek, vikt och färg', !avvikelser.stil.length, visa(avvikelser.stil))
  e2e.kolla(namn + ' har startsidans prick över i:et', !avvikelser.prick.length, visa(avvikelser.prick))
}
