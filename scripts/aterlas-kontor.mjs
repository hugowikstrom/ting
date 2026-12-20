// Återläs endast en egen, betrodd export till en helt ny katalog.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { lasZip } from '../server/ooxml/zip.mjs'
import { giltigtUuid } from '../server/drive.mjs'

const tillåten = /^(?:kalender\/_kalendrar|(?:ark|dokument|presentationer|ritningar|kontakter|kalender|mail|mail-forslag|projekt|moten|uppgifter\/(?:listor|uppgifter)|drive\/objekt|dokument-versioner\/[a-f0-9-]+)\/[a-z0-9-]+|mail-(?:etikettfarger|filterregler|mallar|larande))\.json$/

export async function återläs(bytes, mål) {
  const zip = lasZip(bytes, {
    maxPoster: 65534, maxKomprimerad: 280 * 1024 ** 2,
    maxUppackad: 256 * 1024 ** 2, maxPerPost: 256 * 1024 ** 2,
  })
  if (!zip.has('Ting/kontor.json') || !zip.has('Ting/filer.json')) throw new Error('Välj en fullständig export från en administratör')
  const { format, original } = JSON.parse(zip.get('Ting/kontor.json'))
  if (format !== 1) throw new Error('Okänt format')
  const filer = new Map()
  for (const [stig, post] of Object.entries(original)) {
    if (!tillåten.test(stig) || (stig.startsWith('drive/objekt/') && post.delning)) throw new Error('Otillåten post')
    filer.set(stig, JSON.stringify(post, null, 2) + '\n')
  }
  for (const [id, namn] of Object.entries(JSON.parse(zip.get('Ting/filer.json')))) {
    if (!giltigtUuid(id) || !zip.has(namn)) throw new Error('Ogiltig Drive-fil')
    filer.set('drive/innehall/' + id, zip.get(namn))
  }
  for (const [stig, post] of Object.entries(original)) {
    if (stig.startsWith('drive/objekt/') && post.slag === 'binar') {
      for (const v of [post, ...(post.versioner ?? [])]) {
        if (!filer.has('drive/innehall/' + v.blob)) throw new Error('Saknad Drive-fil')
      }
    }
  }
  await mkdir(mål, { mode: 0o700 })
  for (const [stig, data] of filer) {
    const fil = join(mål, stig)
    await mkdir(dirname(fil), { recursive: true, mode: 0o700 })
    await writeFile(fil, data, { mode: 0o600, flag: 'wx' })
  }
  return filer.size
}

if (import.meta.main) {
  const [, , arkiv, mål] = process.argv
  if (!arkiv || !mål) throw new Error('Ange zip-fil och en ny målkatalog')
  console.log('Antal återlästa filer', await återläs(await readFile(arkiv), mål))
}
