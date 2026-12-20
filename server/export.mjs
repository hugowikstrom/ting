import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { svara, SÄKERHETS_HUVUDEN } from './hjalp.mjs'
import { giltigtUuid, zipNamn } from './drive.mjs'
import { genereraVCardKatalog } from './personer.mjs'
import { genereraICSKatalog } from './kalender.mjs'
import { publiktRum } from './moten.mjs'
import { skrivZip } from './ooxml/zip-skriv.mjs'
import { brev, odf, svg } from './export-format.mjs'

const appar = {
  dokument: 'dokument', ark: 'ark', presentation: 'presentationer', ritning: 'ritningar',
  kontakter: 'kontakter', kalender: 'kalender', mail: 'mail', projekt: 'projekt', meet: 'moten',
  uppgifter: 'uppgifter/uppgifter', drive: 'drive/objekt',
}

export async function hanteraExport(req, res, url, data, aktuell, driv) {
  if (req.method !== 'GET') return svara(res, 405, { fel: 'Metoden stöds inte' })
  const app = url.searchParams.get('app') ?? 'alla'
  if (app !== 'alla' && !Object.hasOwn(appar, app)) return svara(res, 400, { fel: 'Okänd app' })
  await driv.init()
  const paket = await driv.exporteraKontor({ app, kopia: app === 'alla' && aktuell.roll === 'admin' })
  res.writeHead(200, {
    ...SÄKERHETS_HUVUDEN, 'Content-Type': 'application/zip', 'Cache-Control': 'private, no-store',
    'Content-Disposition': 'attachment; filename="ting-' + app + '.zip"', 'Content-Length': paket.data.length,
  })
  res.end(paket.data)
}

const json = objekt => JSON.stringify(objekt, null, 2) + '\n'
function kort(namn) {
  const rent = zipNamn(namn)
  if (Buffer.byteLength(rent) <= 200) return rent
  return [...rent].slice(0, 48).join('') + (/\.[a-z0-9]{1,10}$/i.exec(rent)?.[0] ?? '')
}
async function lista(dir) {
  try { return await readdir(dir, { withFileTypes: true }) }
  catch (fel) { if (fel.code === 'ENOENT') return []; throw fel }
}

// Endast i Drives köade arbetstråd. Tillåtna mappar anges uttryckligen.
// Spara aldrig konton, autentiseringsuppgifter eller delningslänkar.
export async function paketera(driv, { dataDir, zipIndex, zipTak, exportval: { app, kopia } }) {
  const val = a => app === 'alla' || app === a
  const poster = new Map()
  const original = {}
  let storlek = 0
  function räkna(n) {
    storlek += n
    if (storlek > zipTak || poster.size >= 65534) throw Object.assign(
      new Error('Arkivet är för stort. Exportera färre filer åt gången.'), { status: 413 })
  }
  function lägg(namn, data) {
    räkna(Buffer.byteLength(data))
    if (poster.has(namn)) throw new Error('Dubblett i exporten')
    poster.set(namn, data)
  }

  async function läs(mapp) {
    const alla = []
    for (const fil of await lista(join(dataDir, mapp))) {
      if (!fil.isFile() || !/^[a-z0-9-]+\.json$/.test(fil.name)) continue
      const stig = mapp + '/' + fil.name
      const rå = await readFile(join(dataDir, stig))
      räkna(rå.length)
      let post = JSON.parse(rå)
      if (mapp === 'moten') post = { ...publiktRum(post), chatt: [], omrostningar: [] }
      if (kopia) original[stig] = post
      alla.push(post)
    }
    return alla
  }

  const index = new Map(zipIndex.map(p => [p.id, p]))
  function sökväg(p) {
    const delar = []
    const sedda = new Set()
    while (p && !sedda.has(p.id)) {
      sedda.add(p.id)
      delar.unshift(kort(p.namn))
      if (p.kastad) delar.unshift('Papperskorg')
      p = index.get(p.foralder)
    }
    return delar.join('/')
  }

  if (val('drive')) {
    const blobbar = {}
    for (const p of zipIndex) {
      if (kopia) original['drive/objekt/' + p.id + '.json'] = { ...p, delning: null }
      if (p.slag !== 'binar') continue
      for (const v of [p, ...(kopia ? p.versioner ?? [] : [])]) {
        if (!giltigtUuid(v.blob)) throw new Error('Ogiltig filreferens')
        let namn = v === p ? 'Drive/' + sökväg(p) : 'Ting/versioner/' + v.blob
        if (poster.has(namn)) namn = 'Drive/' + p.id + '/' + sökväg(p)
        lägg(namn, await readFile(join(dataDir, 'drive/innehall', v.blob)))
        blobbar[v.blob] = namn
      }
    }
    if (kopia) lägg('Ting/filer.json', json(blobbar))
  }
  for (const [typ, mapp] of Object.entries(appar)) {
    if (typ === 'drive' || !val(typ)) continue
    const alla = await läs(mapp)
    if (typ === 'kontakter') lägg('Kontakter.vcf', genereraVCardKatalog(alla))
    else if (typ === 'kalender') lägg('Kalender.ics', genereraICSKatalog(alla))
    else if (typ === 'mail') {
      const delar = []
      for (const b of alla) {
        const del = await brev(b, driv)
        räkna(Buffer.byteLength(del))
        delar.push(del)
      }
      poster.set('Mail.mbox', delar.join(''))
    } else if (typ === 'uppgifter') lägg('Uppgifter.json', json({ format: 1, listor: await läs('uppgifter/listor'), uppgifter: alla }))
    else if (typ === 'projekt') lägg('Projekt.json', json({ format: 1, projekt: alla }))
    else if (typ === 'meet') lägg('Meet.json', json({ format: 1, rum: alla.map(publiktRum) }))
    else {
      const vägar = new Map(zipIndex.filter(p => p.mal?.typ === typ).map(p => [p.mal.id, sökväg(p)]))
      for (const p of alla) {
        if (!giltigtUuid(p.id)) throw new Error('Ogiltigt id')
        const bas = mapp + '/' + (vägar.get(p.id) || kort(p.titel)) + '-' + p.id
        if (typ === 'ritning') {
          for (const [i, sida] of p.sidor.entries()) lägg(bas + '-' + (i+1) + '.svg', await svg(sida, p.storlek, driv))
        } else {
          const [office, fri] = { ark: ['xlsx','ods'], dokument: ['docx','odt'], presentation: ['pptx','odp'] }[typ]
          lägg(bas + '.' + office, await driv.exporteraNative({ mal: { typ, id: p.id } }))
          lägg(bas + '.' + fri, odf(p))
        }
      }
    }
  }

  if (kopia) {
    for (const katalog of await lista(join(dataDir, 'dokument-versioner'))) {
      if (katalog.isDirectory() && giltigtUuid(katalog.name)) await läs('dokument-versioner/' + katalog.name)
    }
    await läs('mail-forslag')
    for (const fil of ['mail-etikettfarger.json','mail-filterregler.json','mail-mallar.json','mail-larande.json']) {
      try { original[fil] = JSON.parse(await readFile(join(dataDir, fil))) }
      catch (fel) { if (fel.code !== 'ENOENT') throw fel }
    }
    lägg('Ting/kontor.json', json({ format: 1, original }))
  }
  const namn = [...poster.keys()].sort().map(n => '- ' + n.replace(/[\\`*_[\]<>]/g, '\\$&'))
  lägg('Innehåll.md', ['# Mitt kontor', '',
    'OpenDocument innehåller grundinnehåll. Använd även Office-filerna för utökad formatering och bilder.',
    'Konton, delningar, möteschattar, omröstningar och anslutningsinställningar ingår inte.',
    kopia ? 'Mappen Ting innehåller original för återläsning i ett tomt kontor. Se docs/export.md.' : '',
    '', ...namn, ''].join('\n'))
  return { data: skrivZip(poster, { maxPoster: 65534 }) }
}
