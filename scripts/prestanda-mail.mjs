// Isolerad mätning med 20 000 brev. Separata processer ger kall server
// med varm diskcache. Läsningarna räknar originalfiler, inte metadata.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import fs from 'node:fs/promises'
import { join } from 'node:path'
import { listaTrådar } from '../server/mail.mjs'
import { iOmgångar } from '../server/mail-index.mjs'

const antal = 20000
const limit = 50
const text = '<p>Förberedelser för höstens sammanträde i Åmål.</p>'.repeat(40)
if (process.argv[2]) {
  const rot = process.argv[2]
  let lästa = 0
  const läs = fs.readFile
  fs.readFile = (fil, ...val) => {
    if (fil.endsWith('.json')) lästa++
    return läs(fil, ...val)
  }
  syncBuiltinESMExports()
  async function mät(namn, val, totalt, läsningar) {
    lästa = 0
    const start = performance.now()
    const svar = await listaTrådar(rot, { limit, ...val })
    const tid = performance.now() - start
    console.log(namn, tid.toFixed(1), 'ms', lästa, 'lästa brev', svar.totalt, 'träffar')
    assert.equal(svar.totalt, totalt)
    assert.equal(lästa, läsningar)
    return svar.efter
  }
  if (process.argv[3] === 'bygg') {
    await mät('Engångsbygge', {}, antal, antal + limit)
  } else {
    const efter = await mät('Kall lista', {}, antal, limit)
    await mät('Andra sidan', { efter }, antal, limit)
    const q = 'höStens Åmål'
    const markör = await mät('Vanlig sökning', { q }, antal, limit)
    await mät('Andra söksidan', { q, efter: markör }, antal, limit)
    await mät('Ovanlig sökning', { q: 'färdplan' }, 20, 20)
    await mät('Tom sökning', { q: 'apelsin' }, 0, 0)
  }
} else {
  await fs.mkdir('var', { recursive: true })
  const rot = await fs.mkdtemp('var/prov-mail-')
  try {
    await fs.mkdir(join(rot, 'mail'))
    await iOmgångar(Array.from({ length: antal }, (_, i) => i), async i => {
      const id = 'brev-' + i
      const brev = {
        typ: 'meddelande', id, trad: id, amne: 'Projekt ' + i,
        mapp: 'inkorg', datum: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
        text: text + (i % 1000 ? '' : 'Färdplan'),
      }
      await fs.writeFile(join(rot, 'mail', id + '.json'), JSON.stringify(brev))
    })
    for (const steg of ['bygg', 'kall']) {
      execFileSync(process.execPath, [process.argv[1], rot, steg], { stdio: 'inherit' })
    }
    console.log('Tecken per brev', text.length, 'index i byte', (await fs.stat(join(rot, 'mail', '.index', 'brev-v1.sqlite'))).size)
  } finally {
    await fs.rm(rot, { recursive: true, force: true })
  }
}
