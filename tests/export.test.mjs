import { skapaMeddelande } from '../server/mail.mjs'
import { skapaKalender, listaKalendrar } from '../server/kalender.mjs'
import { skapaKontakt, taBortKontakt } from '../server/personer.mjs'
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

test('Kalenderlistans namn och färger följer med till det nya kontoret', async t => {
  const rot = await mkdtemp('var/export-')
  t.after(() => rm(rot, { recursive:true, force:true }))
  const dataDir = join(rot, 'demo')
  await skapaKalender(dataDir, { namn:'Resor', farg:'#dd0000' })
  const { data } = await skapaDrive({ dataDir }).exporteraKontor({ app:'alla', kopia:true })
  const mål = join(rot, 'tomt')
  await återläs(data, mål)
  assert.deepEqual(await listaKalendrar(mål), await listaKalendrar(dataDir))
})

test('Papperskorg och barn hålls utanför öppna format och finns kvar i originalkopian', async t => {
  const rot = await mkdtemp('var/export-')
  t.after(() => rm(rot, { recursive:true, force:true }))
  const dataDir = join(rot, 'demo')
  const driv = skapaDrive({ dataDir })
  const mapp = await driv.skapaMapp({ namn:'Kastat' })
  const fil = await driv.laddaUpp({ foralder:mapp.id, namn:'borta.txt', data:Buffer.from('Kastat') })
  await driv.skapaNative({ typ:'dokument', titel:'Kastat dokument', foralder:mapp.id })
  await driv.tillPapperskorg(mapp.id)
  const kontakt = await skapaKontakt(dataDir, { namn:'Kastat kort', epost:'kort@example.org' })
  await taBortKontakt(dataDir, kontakt.id)
  const brev = await skapaMeddelande(dataDir, { mapp:'skrap', amne:'Kastat brev' })
  for (const kopia of [false,true]) {
    const { data } = await driv.exporteraKontor({ app:'alla', kopia })
    const zip = lasZip(data)
    assert.equal(zip.get('Mail.mbox').length, 0)
    for (const [namn, fil] of zip) {
      if (kopia && namn.startsWith('Ting/')) continue
      assert.doesNotMatch(namn, /Kastat|borta|\.docx|\.odt/)
      assert.ok(!fil.includes('Kastat'), namn)
    }
    if (!kopia) continue
    const mål = join(rot, 'tomt')
    await återläs(data, mål)
    assert.equal(await readFile(join(mål, 'drive/innehall', fil.blob), 'utf8'), 'Kastat')
    assert.equal(JSON.parse(await readFile(join(mål, 'mail', brev.id + '.json'))).mapp, 'skrap')
    assert.ok(JSON.parse(await readFile(join(mål, 'kontakter', kontakt.id + '.json'))).borttagen)
  }
})

test('Förkortade filnamn som krockar i flera led återläses med rätt innehåll', async t => {
  const rot = await mkdtemp('var/export-')
  t.after(() => rm(rot, { recursive:true, force:true }))
  const dataDir = join(rot, 'demo')
  const driv = skapaDrive({ dataDir })
  const början = '🐦'.repeat(90)
  const a = await driv.laddaUpp({ namn:början+'a.txt', data:Buffer.from('A') })
  const b = await driv.laddaUpp({ namn:början+'b.txt', data:Buffer.from('B') })
  const mapp = await driv.skapaMapp({ namn:b.id })
  const c = await driv.laddaUpp({ namn:början+'c.txt', foralder:mapp.id, data:Buffer.from('C') })
  await driv.laddaUpp({ namn:'not?er.txt', data:Buffer.from('D') })
  await driv.laddaUpp({ namn:'NOT*ER.txt', data:Buffer.from('E') })
  const { data } = await driv.exporteraKontor({ app:'alla', kopia:true })
  const namn = [...lasZip(data).keys()].filter(n => n.startsWith('Drive/'))
  assert.equal(new Set(namn.map(n => n.toLowerCase())).size,5)
  assert.ok(namn.every(n => n.endsWith('.txt') && Buffer.byteLength(n.split('/').at(-1)) <= 255))
  const mål = join(rot,'tomt')
  await återläs(data, mål)
  for (const f of [a,b,c]) {
    const stig = join('drive/innehall',f.blob)
    assert.deepEqual(await readFile(join(mål,stig)),await readFile(join(dataDir,stig)))
  }
})
