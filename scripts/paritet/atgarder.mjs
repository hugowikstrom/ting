// Återanvändbara användaråtgärder för paritetsscenarierna. Här bor bara
// sådant som är gemensamt för flera appar; appspecifika steg ligger i
// scenariofilerna.

export async function menyVal(page, kommando) {
  const knapp = page.locator(`[data-kommando="${kommando}"]`).first()
  if (!(await knapp.isVisible().catch(() => false))) {
    const detalj = knapp.locator('xpath=ancestor::details[1]')
    if (await detalj.count()) await detalj.locator('summary').first().click()
  }
  await knapp.click()
  return knapp
}

export async function klickaText(page, text) {
  await page.getByText(text, { exact: true }).first().click()
}

export async function fyll(page, selektor, text) {
  await page.locator(selektor).first().fill(text)
}

export async function skriv(page, selektor, text) {
  await page.locator(selektor).first().click()
  await page.locator(selektor).first().type(text)
}

export async function sparaOchVänta(page, åtgärd, { timeout = 8000 } = {}) {
  const svar = page.waitForResponse(
    (r) => ['PUT', 'POST', 'PATCH'].includes(r.request().method()) &&
      r.url().includes('/api/') &&
      [200, 201, 409].includes(r.status()),
    { timeout },
  )
  await åtgärd()
  return svar
}

export async function väntaSparad(page, { timeout = 8000 } = {}) {
  await page.waitForFunction(
    () => {
      const fält = document.querySelector('#sparat, .sparat')
      return fält && /Spar(at|ar)|Sparad/.test(fält.textContent ?? '')
    },
    null,
    { timeout },
  )
}

export async function laddaNer(page, åtgärd, { timeout = 15000 } = {}) {
  const löfte = page.waitForEvent('download', { timeout })
  await åtgärd()
  return löfte
}

export async function nedladdningensText(nedladdning, { max = 5_000_000 } = {}) {
  const stig = await nedladdning.path()
  const { readFile } = await import('node:fs/promises')
  const data = await readFile(stig)
  return { stig, data: data.length > max ? data.subarray(0, max) : data }
}

export async function öppna(page, bas, vag = '/') {
  await page.goto(`${bas}${vag}`, { waitUntil: 'networkidle' })
}

export async function sidfelText(ctx) {
  return ctx.fel.map((post) => `${post.typ}: ${post.text}`).join('\n')
}
