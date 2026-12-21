// Läs namnen som Chrome faktiskt skickar till hjälpmedlen, även för ikonknappar.
export async function kontrolleraNamn(page, namn, kolla) {
  const cdp = await page.context().newCDPSession(page)
  try {
    const { nodes } = await cdp.send('Accessibility.getFullAXTree')
    const roller = new Set('button link textbox searchbox combobox listbox checkbox radio switch slider spinbutton menuitem tab DisclosureTriangle'.split(' '))
    const saknas = new Set()
    for (const nod of nodes) {
      if (nod.ignored || !roller.has(nod.role.value) || nod.name?.value?.trim()) continue
      const { node } = await cdp.send('DOM.describeNode', { backendNodeId: nod.backendDOMNodeId })
      saknas.add(node.localName + ' ' + node.attributes.join(' ').slice(0, 100))
    }
    kolla(namn + ' har namn på kontroller', !saknas.size, [...saknas].join(', '))
  } finally {
    await cdp.detach()
  }
}

// Prova de statiska dialogernas struktur utan att spara eller ta bort testobjekt.
// Apparnas egna flöden står för att fylla i data och bekräfta.
export async function provaTangentbord(page, namn, kolla) {
  const tryck = tangent => page.keyboard.press(tangent)
  for (const meny of await page.locator('details.meny:visible').all()) {
    const rubrik = meny.locator('summary').first()
    const titel = namn + ' ' + await rubrik.innerText()
    await rubrik.press('ArrowDown')
    const val = meny.locator('.meny-lista :is(button:enabled,a[href]):visible')
    const antal = await val.count()
    let rätt = antal > 0
    for (let i = 0; i < antal; i++) {
      if (i) await tryck('ArrowDown')
      rätt &&= await val.nth(i).evaluate(el => el === document.activeElement)
    }
    await tryck('Escape')
    kolla(titel + ' pilar och Escape', rätt && await rubrik.evaluate(el =>
      el === document.activeElement && !el.parentElement.open))
  }
  for (const dialog of await page.locator('dialog').all()) {
    const id = await dialog.evaluate(el => el.id || el.className)
    await dialog.evaluate(el => { if (!el.open) el.showModal() })
    await kontrolleraNamn(page, namn + ' ' + id, kolla)
    const kontroller = dialog.locator(':is(button,input,textarea,select,a[href],summary):visible:not(:disabled,[tabindex="-1"])')
    const antal = await kontroller.count()
    if (antal) {
      await kontroller.first().focus()
      // Datum kan ha flera tabbstopp. Radiogrupper har ett gemensamt
      // tabbstopp och använder pilar mellan alternativen.
      const besökta = new Set()
      for (let steg = 0; steg < antal * 5; steg++) {
        const { index, radio } = await kontroller.evaluateAll(lista => ({
          index: lista.indexOf(document.activeElement),
          radio: document.activeElement.type === 'radio',
        }))
        const nytt = !besökta.has(index)
        if (index >= 0) besökta.add(index)
        if (besökta.size === antal) break
        await tryck(radio && nytt ? 'ArrowRight' : 'Tab')
      }
      const saknas = await kontroller.evaluateAll((lista, nådda) =>
        lista.filter((el, i) => !nådda.includes(i)).map(el => el.id || el.className || el.tagName), [...besökta])
      kolla(namn + ' ' + id + ' Tab och pilar når kontrollerna', !saknas.length, saknas.join(', '))
      await tryck('Shift+Tab')
    }
    await tryck('Escape')
    kolla(namn + ' ' + id + ' Escape', !await dialog.isVisible())
    if (await dialog.isVisible()) await dialog.evaluate(el => el.close())
  }
}

export async function provaMötesval(page, kolla) {
  for (const id of ['bakgrund', 'reaktion']) {
    const knapp = page.locator('#kontroll-' + id)
    const grupp = page.locator('#' + id + 'val')
    await knapp.press('Enter')
    kolla(id + ' anger öppet val', await knapp.getAttribute('aria-expanded') === 'true' && await grupp.isVisible())
    await page.keyboard.press('End')
    kolla(id + ' tangentbord når sista valet', await grupp.locator('button:enabled:visible').last()
      .evaluate(el => el === document.activeElement))
    await page.keyboard.press('Escape')
    kolla(id + ' stänger med fokus tillbaka', await grupp.isHidden() && await knapp.evaluate(el =>
      el === document.activeElement && el.getAttribute('aria-expanded') === 'false'))
  }
}

export async function provaRadmeny(page, kolla) {
  const meny = page.locator('.radmeny').first()
  await meny.locator('summary').press('Enter')
  await page.keyboard.press('Tab')
  const knappar = meny.locator('button')
  await page.keyboard.press('End')
  kolla('End når sista åtgärden', await knappar.last().evaluate(el => el === document.activeElement))
  await knappar.last().press('Tab')
  kolla('Tab ut ur filens åtgärder stänger menyn', !await meny.evaluate(el => el.open))
  if (!await meny.evaluate(el => el.open)) await meny.locator('summary').press('Enter')
  await meny.locator('[data-atgard="byt-namn"]').press('Enter')
  await page.waitForSelector('#textdialog[open]')
  await page.keyboard.press('Escape')
  await page.waitForSelector('#textdialog', { state: 'hidden' })
  kolla('Escape efter Byt namn återgår till åtgärderna', await meny.locator('summary').evaluate(el => el === document.activeElement))
}
