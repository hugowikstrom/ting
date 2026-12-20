// Kör från reporoten efter npm run demo. Endast kopian ändras.
import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { lasUppgift, sparaUppgift, uppgiftMapp } from '../server/uppgifter.mjs'

await mkdir('var', { recursive: true })
const kopia = await mkdtemp('var/uppgifter-prov-')
try {
  await cp('data-demo/uppgifter', join(kopia, 'uppgifter'), { recursive: true })
  const filer = (await readdir(uppgiftMapp(kopia))).filter(f => f.endsWith('.json'))
  assert.ok(filer.length)
  for (const namn of filer) {
    const fil = join(uppgiftMapp(kopia), namn)
    const före = JSON.parse(await readFile(fil))
    // Grunddemot kan ha enbart tomma listor. Lägg också till ett äldre fall.
    const fall = [före, { ...före, delmoment: [
      { id: 'ett', text: 'Åäö 🚄', klar: true },
      { id: 'tva', text: 'Vänta', klar: false },
    ] }]
    for (const gammal of fall) {
      await writeFile(fil, JSON.stringify(gammal))
      const läst = await lasUppgift(kopia, gammal.id)
      assert.ok(läst.delmoment.every(d => d.foralderId === null))
      await sparaUppgift(kopia, läst.id, { version: läst.version })
      const efter = JSON.parse(await readFile(fil))
      assert.ok(efter.delmoment.every(d => d.foralderId === null))
      // Omvänd migrering för gamla platta uppgifter. Versionsfält ändras vid sparning.
      efter.delmoment = efter.delmoment.map(({ foralderId, ...del }) => del)
      assert.deepEqual({ ...efter, version: gammal.version, andrad: gammal.andrad }, { etiketter: [], forfallerTid: null, ...gammal })
    }
  }
  console.log(filer.length, 'kopierade uppgifter, två prov per uppgift, inga fält förlorade')
} finally {
  await rm(kopia, { recursive: true, force: true })
}
