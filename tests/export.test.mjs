import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { seedaDemo } from '../server/seed.mjs'
import { skapaDrive } from '../server/drive.mjs'
import { skapaDokument } from '../server/dokument.mjs'
import { skapaPresentation } from '../server/presentation.mjs'
import { skapaRitning } from '../server/rita.mjs'
import { skapaArk } from '../server/ark.mjs'
import { skapaProjekt } from '../server/projekt.mjs'
import { lasZip } from '../server/ooxml/zip.mjs'
import { skrivZip } from '../server/ooxml/zip-skriv.mjs'
import { återläs } from '../scripts/aterlas-kontor.mjs'

test('Köad kontorsexport kan återläsas med alla demoposter och Drive-filer', async t => {
  const rot = await mkdtemp('var/export-')
  t.after(() => rm(rot, { recursive: true, force: true }))
  const dataDir = join(rot, 'demo')
  await seedaDemo(dataDir)
  await skapaDokument(dataDir, { titel: 'Möte Å 🐦', block: [{ typ:'stycke', runs:[{ text:'År & dag' }] }] })
  await skapaProjekt(dataDir)
  await skapaPresentation(dataDir)
  await skapaRitning(dataDir)
  await skapaArk(dataDir, { blad: [{ namn:'Ark', celler:{ A1:{ v:12 }, A3:{ f:'=A1*2', v:24 } } }] })
  const driv = skapaDrive({ dataDir })
  await driv.init()
  await driv.synkaNative()
  const binär = await driv.laddaUpp({ namn:'protokoll.txt', data:Buffer.from('Mötet') })
  const { data } = await driv.exporteraKontor({ app:'alla', kopia:true })
  const zip = lasZip(data)
  for (const ändelse of ['odt','docx','xlsx','ods','pptx','odp','svg','vcf','ics','mbox','md']) {
    const fil = [...zip.keys()].find(n => n.endsWith('.' + ändelse))
    assert.ok(fil, ändelse)
    if (['odt','ods','odp'].includes(ändelse)) {
      assert.equal(zip.get(fil).readUInt16LE(8), 0)
      const xml = lasZip(zip.get(fil)).get('content.xml').toString()
      if (ändelse === 'ods') {
        assert.match(xml, /xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2"/)
        assert.match(xml, /table:formula="of:=\[\.A1\]\*2"/)
      }
      if (ändelse === 'odt') assert.match(xml, /År &amp; dag/)
    }
  }
  const mål = join(rot, 'tomt')
  await återläs(data, mål)
  await assert.rejects(återläs(data, mål), { code:'EEXIST' })
  for (const fil of await readdir(dataDir, { recursive:true, withFileTypes:true })) {
    if (!fil.isFile()) continue
    const stig = join(fil.parentPath, fil.name).slice(dataDir.length+1)
    if (/^(anvandare\/|\.ting-seed|mail\/\.|mail-inkorg)/.test(stig)) continue
    const före = await readFile(join(dataDir, stig))
    const efter = await readFile(join(mål, stig))
    if (stig.endsWith('.json')) assert.deepEqual(JSON.parse(efter), JSON.parse(före), stig)
    else assert.deepEqual(efter, före, stig)
  }
  await writeFile(join(dataDir, 'mail-inkorg.json'), '{"nyckel":"hemlig"}')
  const { objekt } = await driv.skapaDelningslänk(binär.id)
  const admin = lasZip((await driv.exporteraKontor({ app:'alla', kopia:true })).data)
  assert.ok(![...admin.values()].some(d => d.includes('hemlig') || d.includes(objekt.delning.lank.token)))
  const medlem = lasZip((await driv.exporteraKontor({ app:'alla', kopia:false })).data)
  assert.ok(![...medlem.keys()].some(n => n.startsWith('Ting/')))
  assert.ok(![...medlem.values()].some(d => d.includes('hemlig')))
  assert.deepEqual([...lasZip((await driv.exporteraKontor({ app:'kontakter' })).data).keys()], ['Kontakter.vcf','Innehåll.md'])
  zip.set('Ting/kontor.json', JSON.stringify({ format:1, original:{ '../fil.json':{} } }))
  await assert.rejects(återläs(skrivZip(zip), join(rot,'nytt')), /Otillåten/)
})
