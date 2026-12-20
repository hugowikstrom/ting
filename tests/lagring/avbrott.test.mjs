import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { lasJson, listaJson, skrivJson } from '../../server/lagring.mjs'
import { startaAuth } from '../auth-api/hjalp.mjs'

test('halvskriven kontakt rapporteras och ligger kvar', async t => {
  const s = await startaAuth()
  t.after(s.stäng)
  const { cookie } = await s.loggaIn()
  const fil = join(s.dataDir, 'kontakter', 'avbrott.json')
  await fs.mkdir(join(s.dataDir, 'kontakter'), { recursive: true })
  await fs.writeFile(fil, '{"namn":')
  const { svar, data } = await s.json('/api/kontakter', { headers: { cookie } })
  assert.equal(svar.status, 500)
  assert.match(data.fel, /skadad/)
  assert.equal(await fs.readFile(fil, 'utf8'), '{"namn":')
  assert.equal(await lasJson(fil + '.saknas'), null)
})

test('full disk vid skrivning bevarar tidigare version och rensar tempfilen', async t => {
  const s = await startaAuth()
  t.after(s.stäng)
  const fil = join(s.dataDir, 'post.json')
  await skrivJson(fil, { version: 1 })
  const skriv = fs.writeFile
  fs.writeFile = async (stig, ...args) => {
    if (!stig.startsWith(fil + '.')) return skriv(stig, ...args)
    await skriv(stig, '{')
    throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' })
  }
  syncBuiltinESMExports()
  try {
    await assert.rejects(skrivJson(fil, { version: 2 }), { code: 'ENOSPC' })
  } finally {
    fs.writeFile = skriv
    syncBuiltinESMExports()
  }
  assert.deepEqual(await lasJson(fil), { version: 1 })
  assert.equal((await fs.readdir(s.dataDir)).some(n => n.endsWith('.tmp')), false)
})

test('avslutad process före namnbytet lämnar den bekräftade versionen läsbar', async t => {
  const s = await startaAuth()
  t.after(s.stäng)
  const mapp = join(s.dataDir, 'avbrott')
  const fil = join(mapp, 'post.json')
  await skrivJson(fil, { version: 1 })
  const barn = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import fs from 'node:fs/promises'
    import { syncBuiltinESMExports } from 'node:module'
    fs.rename = () => process.exit(77)
    syncBuiltinESMExports()
    const { skrivJson } = await import('./server/lagring.mjs')
    await skrivJson(process.argv[1], { version: 2 })
  `, fil])
  assert.equal(barn.status, 77)
  assert.deepEqual(await listaJson(mapp), [{ version: 1 }])
  await skrivJson(fil, { version: 3 })
  assert.deepEqual(await listaJson(mapp), [{ version: 3 }])
})

test('full disk ger begripligt besked även via AI', async t => {
  const s = await startaAuth({ ai: {
    tolkaOchSkapa() { throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }) },
  } })
  t.after(s.stäng)
  const { cookie } = await s.loggaIn()
  const { svar, data } = await s.json('/api/ai/text', {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ text: 'Skapa ett dokument' }),
  })
  assert.equal(svar.status, 507)
  assert.match(data.fel, /utrymme/)
})

test('skadad kontorsfil skiljs från trasig begäran och skrivs inte över', async t => {
  const s = await startaAuth()
  t.after(s.stäng)
  const { cookie } = await s.loggaIn()
  const headers = { cookie, 'content-type': 'application/json' }
  const id = 'daf2a8b4-bc51-46d3-83a8-a034f734bff4'
  for (const app of ['dokument', 'ark', 'presentationer', 'ritningar', 'projekt']) {
    await t.test(app, async () => {
      await fs.mkdir(join(s.dataDir, app), { recursive: true })
      const fil = join(s.dataDir, app, id + '.json')
      await fs.writeFile(fil, '{"titel":"Ö')
      const url = '/api/' + app
      const felaktig = await s.json(url, { headers, method: 'POST', body: '{' })
      assert.equal(felaktig.svar.status, 400)
      for (const method of ['GET', 'PUT']) {
        const body = method === 'PUT' ? '{"version":1,"titel":"Test"}' : undefined
        const { svar, data } = await s.json(url + '/' + id, { headers, method, body })
        assert.equal(svar.status, 500)
        assert.match(data.fel, /skadad/)
        assert.equal(await fs.readFile(fil, 'utf8'), '{"titel":"Ö')
      }
    })
  }
})

test('full disk ger besked vid skapande i varje app', async t => {
  const s = await startaAuth()
  t.after(s.stäng)
  const { cookie } = await s.loggaIn()
  const headers = { cookie, 'content-type': 'application/json' }
  const skriv = fs.writeFile
  fs.writeFile = async (stig, ...args) => {
    if (!stig.startsWith(s.dataDir + '/')) return skriv(stig, ...args)
    throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' })
  }
  syncBuiltinESMExports()
  try {
    for (const app of ['dokument', 'ark', 'presentationer', 'ritningar', 'projekt', 'drive/mappar',
      'uppgifter/listor', 'mail/meddelanden', 'moten', 'kalender', 'kontakter']) {
      await t.test(app, async () => {
        const body = JSON.stringify({
          namn: 'Åsa', epost: 'asa@example.org', titel: 'Möte', amne: 'Brev', text: 'Hej', mapp: 'utkast',
          startDatum: '2026-12-20', slutDatum: '2026-12-20', heldag: true,
        })
        const { svar, data } = await s.json('/api/' + app, { headers, method: 'POST', body })
        assert.equal(svar.status, 507, data?.fel)
        assert.match(data.fel, /utrymme/)
      })
    }
  } finally {
    fs.writeFile = skriv
    syncBuiltinESMExports()
  }
})

test('listor visar läsfel för skadade appdata', async t => {
  const s = await startaAuth()
  t.after(s.stäng)
  const { cookie } = await s.loggaIn()
  for (const [mapp, resurs] of [
    ['mail', 'mail/tradar'],
    ['uppgifter/uppgifter', 'uppgifter'],
    ['kalender', 'kalender'],
    ['moten', 'moten'],
  ]) {
    await t.test(mapp, async () => {
      await fs.mkdir(join(s.dataDir, mapp), { recursive: true })
      const fil = join(s.dataDir, mapp, 'avbrott.json')
      await fs.writeFile(fil, '{')
      const { svar, data } = await s.json('/api/' + resurs, { headers: { cookie } })
      assert.equal(svar.status, 500)
      assert.match(data.fel, /skadad/)
      assert.equal(await fs.readFile(fil, 'utf8'), '{')
    })
  }
})
