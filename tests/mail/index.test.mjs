import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { join } from 'node:path'
import { syncBuiltinESMExports } from 'node:module'
import { skapaMeddelande, listaTrådar, sparaMeddelande, taBortMeddelande } from '../../server/mail.mjs'
import * as mail from '../../server/mail.mjs'

async function provkatalog(t) {
  await fs.mkdir('var', { recursive: true })
  const rot = await fs.mkdtemp(join(process.cwd(), 'var/mail-prov-'))
  t.after(() => fs.rm(rot, { recursive: true, force: true }))
  return rot
}

test('kall och ny sökning hämtar bara sidans brev även efter en omstart', async t => {
  const rot = await provkatalog(t)
  for (let i = 0; i < 10; i++) await skapaMeddelande(rot, {
    mapp: 'inkorg', amne: 'Fika', text: 'Hallon <b>ÅÄÖ</b> &amp; glasstrut ' + i,
  })
  // En annan postlåda stänger bevakaren och släpper indexet i minnet.
  await listaTrådar(join(rot, 'annan'))
  const läs = fs.readFile
  let antal = 0
  fs.readFile = (fil, ...val) => {
    if (fil.includes('/mail/')) antal++
    return läs(fil, ...val)
  }
  syncBuiltinESMExports()
  try {
    for (const q of ['', 'åäö fika trut', 'ÅÄ', '&', 'sstr']) {
      antal = 0
      const sida = await listaTrådar(rot, { q, limit: 2 })
      assert.equal(sida.totalt, 10)
      assert.equal(antal, 2, q || 'Kallstart')
    }
    assert.equal((await listaTrådar(rot, { q: 'amp', limit: 2 })).totalt, 0)
  } finally {
    fs.readFile = läs
    syncBuiltinESMExports()
  }
})

test('global brevsökning följer skrivning, redigering, datum, radering och externa brev', async t => {
  const rot = await provkatalog(t)
  const sök = (ord, sedan = '') => mail.sökBrev(rot, [ord], sedan, 11)
  const b = await skapaMeddelande(rot, { mapp: 'utkast', amne: 'Hej', text: 'Räksmörgås' })
  assert.equal((await sök('räksm'))[0].id, b.id)
  assert.equal((await sök('räksm', '2100-01-01')).length, 0)
  const c = await sparaMeddelande(rot, b.id, { ...b, text: 'Glass' })
  assert.equal((await sök('räksm')).length, 0)
  assert.equal((await sök('glas')).length, 1)
  await taBortMeddelande(rot, c.id, c.version)
  assert.equal((await sök('glas')).length, 0)
  await listaTrådar(join(rot, 'annan'))
  await fs.writeFile(join(rot, 'mail', b.id + '.json'), JSON.stringify(b))
  assert.equal((await sök('räksm')).length, 1)
})

test('extern leverans under första indexbygget hittas på nästa sida', async t => {
  const rot = await provkatalog(t)
  const mapp = join(rot, 'mail')
  await fs.mkdir(mapp)
  const mall = { typ: 'meddelande', datum: '2026-03-04', amne: 'Fika', mapp: 'inkorg' }
  const skriv = (id, text) => fs.writeFile(join(mapp, id + '.json'), JSON.stringify({ ...mall, id, trad: id, text }))
  await skriv('z', 'Tidig')
  const läs = fs.readFile
  let levererat = false
  fs.readFile = async (fil, ...val) => {
    if (!levererat && fil.endsWith('/z.json')) {
      levererat = true
      await skriv('a', 'Sen leverans med bla\u030aba\u0308r')
    }
    return läs(fil, ...val)
  }
  syncBuiltinESMExports()
  let första
  try {
    första = await listaTrådar(rot, { limit: 1 })
  } finally {
    fs.readFile = läs
    syncBuiltinESMExports()
  }
  assert.ok(levererat)
  assert.equal(första.tradar[0].trad, 'z')
  const andra = await listaTrådar(rot, { limit: 1, efter: '2026-03-04/z', q: 'blåbär' })
  assert.equal(andra.tradar[0].trad, 'a')
})

test('två samtidiga kontor i samma process håller sina brev åtskilda', async t => {
  const rot = await provkatalog(t)
  const annan = join(rot, 'annan')
  await fs.mkdir(join(rot, 'mail'))
  const brev = { id: 'a', trad: 'a', typ: 'meddelande', datum: '2026-03-04', amne: 'Fika', mapp: 'inkorg' }
  const fil = join(rot, 'mail', 'a.json')
  await fs.writeFile(fil, JSON.stringify(brev))
  const läs = fs.readFile
  let samtidig
  fs.readFile = async (stig, ...val) => {
    if (stig === fil && !samtidig) {
      samtidig = listaTrådar(annan)
      await new Promise(klar => setTimeout(klar, 10))
    }
    return läs(stig, ...val)
  }
  syncBuiltinESMExports()
  try {
    assert.equal((await listaTrådar(rot))[0].trad, 'a')
    assert.deepEqual(await samtidig, [])
  } finally {
    fs.readFile = läs
    syncBuiltinESMExports()
  }
})
