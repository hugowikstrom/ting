import assert from 'node:assert/strict'

export async function testaSamredigering(browser, bas, { antal = 60_000, konton = [], serviceWorkers = 'block' } = {}) {
  const sidor = []
  const fel = []
  const storlekar = []
  const start = Date.now()
  async function öppna(width, colorScheme, tema) {
    const sida = await browser.newPage({ viewport: { width, height: 844 }, colorScheme, serviceWorkers })
    if (konton.length) await sida.context().addCookies([konton[sidor.length]])
    sidor.push(sida)
    sida.setDefaultTimeout(15000)
    sida.on('pageerror', e => fel.push(e.message))
    sida.context().on('request', r => {
      if (r.method() === 'PUT') storlekar.push(r.postDataBuffer().length)
    })
    await sida.addInitScript(t => localStorage.setItem('ting-tema', t), tema)
    return sida
  }
  const cell = (s, kol) => s.locator('.cell[data-rad="1"][data-kol="' + kol + '"]')
  async function skriv(s, kol, text) {
    await cell(s, kol).click()
    await s.keyboard.type(text)
    await s.keyboard.press('Enter')
  }
  const läs = (s, kol, text) => cell(s, kol).filter({ hasText: new RegExp('^' + text + '$') }).waitFor()
  const sparat = s => s.locator('#sparat').filter({ hasText: /^Sparat / }).waitFor({ state: 'attached' })
  try {
    const a = await öppna(1280, 'light', 'ting')
    const b = await öppna(390, 'dark', 'svartvit')
    const celler = {}
    for (let i = 0; i < antal; i++) celler[String.fromCharCode(65 + i % 20) + (2 + Math.floor(i / 20))] = { v: i }
    const svar = await a.request.post(bas + '/api/ark', { data: {
      titel: 'Samredigering åäö 🌿', blad: [{ namn: 'Blad1', celler, rader: 4000 }],
    } })
    assert.equal(svar.status(), 201)
    const { id } = await svar.json()
    const url = bas + '/ark?id=' + id
    await Promise.all([a, b].map(s => s.goto(url)))
    await b.locator('.ark-markering span').first().waitFor()
    await cell(a, 2).click()
    await a.keyboard.press('Shift+ArrowRight')
    await b.waitForFunction(() => document.querySelector('.ark-markering')?.offsetWidth >= 190)
    assert.ok(await b.locator('.ark-markering span').first().textContent())
    assert.ok(await b.evaluate(() => {
      const höger = document.querySelector('#ark-visare').getBoundingClientRect().right
      const vänster = document.querySelector('#ting-skal').getBoundingClientRect().left
      return höger <= vänster
    }), 'Närvaron ska rymmas bredvid skalet')
    const t1 = Date.now()
    await Promise.all([skriv(a, 1, '11'), skriv(b, 2, '22')])
    await Promise.all([läs(a, 2, '22'), läs(b, 1, '11')])
    const t2 = Date.now()
    const c = await öppna(1280, 'dark', 'candy')
    await c.goto(url)
    await läs(c, 1, '11')
    await läs(c, 2, '22')
    await c.locator('.ark-markering').nth(1).waitFor()
    if (konton.length) {
      const personer = await c.locator('.ark-markering').evaluateAll(ramar =>
        ramar.map(r => [r.textContent, r.style.borderColor]))
      assert.equal(new Set(personer.map(p => p[0])).size, 2)
      console.log('Markeringar', personer)
    }
    await a.keyboard.press('Control+z')
    await läs(c, 1, '')
    await läs(c, 2, '22')
    await a.keyboard.press('Control+y')
    await läs(c, 1, '11')
    const t3 = Date.now()
    await c.context().setOffline(true)
    await skriv(c, 3, '33')
    await c.locator('#forsok-spara').waitFor()
    await Promise.all([skriv(a, 1, '44'), skriv(b, 2, '55')])
    await läs(b, 1, '44')
    await läs(a, 2, '55')
    const t4 = Date.now()
    await c.context().setOffline(false)
    await Promise.all([läs(a, 3, '33'), läs(b, 3, '33'), läs(c, 1, '44'), läs(c, 2, '55'), sparat(c)])
    const t5 = Date.now()
    const lagrat = await (await a.request.get(bas + '/api/ark/' + id)).json()
    assert.equal(Object.keys(lagrat.blad[0].celler).length, antal + 3)
    assert.deepEqual(['A1','B1','C1'].map(k => lagrat.blad[0].celler[k].v), [44,55,33])
    assert.ok(storlekar.length >= 7 && Math.max(...storlekar) < 1024, JSON.stringify(storlekar))
    assert.deepEqual(fel, [])
    console.log('✔ Tre flikar', { antal, startMs: t1-start, samtidigtMs: t2-t1, senFlikOchÅngraMs: t3-t2,
      avbrottMs: t4-t3, återMs: t5-t4, bytePerPut: storlekar })
    // Att bara öppna en cell får aldrig göra gammal text till en ny ändring.
    await cell(a, 1).dblclick()
    await skriv(b, 1, '77')
    await läs(c, 1, '77')
    await a.keyboard.press('Enter')
    await läs(a, 1, '77')
    await sparat(a)
    await cell(a, 2).dblclick()
    await a.keyboard.press('Control+a')
    await a.keyboard.type('88')
    await skriv(b, 1, '99')
    await läs(c, 1, '99')
    await läs(a, 1, '99')
    await a.keyboard.press('Enter')
    await läs(c, 2, '88')
    // Tre oberoende grenar från samma bas, två med ändrade koordinater.
    const ny = await (await a.request.post(bas + '/api/ark', { data: { titel: 'Samtidiga flyttar' } })).json()
    await Promise.all(sidor.map(s => s.goto(bas + '/ark?id=' + ny.id)))
    await Promise.all(sidor.map(s => cell(s, 1).waitFor()))
    await Promise.all([b, c].map(s => s.context().setOffline(true)))
    await skriv(c, 1, '333')
    await b.locator('[data-kommando="infoga-kolumn-fore"]').first().evaluate(k => k.click())
    await Promise.all([b, c].map(s => s.locator('#forsok-spara').waitFor()))
    await a.locator('[data-kommando="infoga-rad-over"]').first().evaluate(k => k.click())
    await a.waitForFunction(() => document.querySelector('#sparat').textContent.startsWith('Sparat '))
    await b.context().setOffline(false)
    await sparat(b)
    await c.context().setOffline(false)
    await Promise.all(sidor.map(s => s.locator('.cell[data-rad="2"][data-kol="2"]').filter({ hasText: '333' }).waitFor()))
    const bok = await (await a.request.get(bas + '/api/ark/' + ny.id)).json()
    assert.equal(bok.blad[0].celler.B2.v, 333)
    assert.equal(bok.blad[0].skift.length, 2)
    // En bekräftelse avser bladet som visades när frågan ställdes.
    await a.click('.flik-nytt')
    await b.locator('.flik[role=tab]').nth(1).waitFor()
    await a.locator('[data-kommando="ta-bort-blad"]').first().evaluate(k => k.click())
    await a.waitForSelector('#bekraftelsedialog[open]')
    await b.locator('.flik[role=tab]').nth(1).click()
    await skriv(b, 1, '779')
    await läs(a, 1, '779')
    await a.click('.bekraftelse-ok')
    await a.waitForSelector('#bekraftelsedialog', { state: 'hidden' })
    assert.equal(await a.locator('.flik[role=tab]').count(), 2, 'ändrat blad får inte raderas med gammal bekräftelse')
    assert.deepEqual(fel, [])
    await a.request.delete(bas + '/api/ark/' + ny.id)
    await a.request.delete(bas + '/api/ark/' + id)
  } finally { await Promise.all(sidor.map(s => s.close())) }
}
