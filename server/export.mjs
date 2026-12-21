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
  if (app === 'mail' && url.searchParams.has('brev')) {
    const { lasMeddelande } = await import('./mail.mjs')
    const post = await lasMeddelande(data, url.searchParams.get('brev'))
    if (!post) return svara(res, 404, { fel: 'Brevet hittades inte' })
    const eml = await brev(post, driv, 48 * 1024 ** 2, { eml: true })
    res.writeHead(200, {
      ...SÄKERHETS_HUVUDEN, 'Content-Type': 'message/rfc822', 'Cache-Control': 'private, no-store',
      'Content-Disposition': 'attachment; filename="brev.eml"', 'Content-Length': Buffer.byteLength(eml),
    })
    return res.end(eml)
  }
  const paket = await driv.exporteraKontor({
    app,
    kopia: app === 'alla' && aktuell.roll === 'admin',
    // Egna mötesbakgrunder tillhör den som laddade upp dem, inte kontoret.
    // Exporten ska ta med den egna, aldrig någon annans.
    agare: aktuell.id,
  })
  res.writeHead(200, {
    ...SÄKERHETS_HUVUDEN, 'Content-Type': 'application/zip', 'Cache-Control': 'private, no-store',
    'Content-Disposition': 'attachment; filename="ting-' + app + '.zip"', 'Content-Length': paket.data.length,
  })
  res.end(paket.data)
}

const json = objekt => JSON.stringify(objekt, null, 2) + '\n'
function kort(namn) {
  const rent = zipNamn(namn)
  if (Buffer.byteLength(rent) <= 192) return rent
  return [...rent].slice(0, 45).join('') + (/\.[a-z0-9]{1,10}$/i.exec(rent)?.[0] ?? '')
}
async function lista(dir) {
  try { return await readdir(dir, { withFileTypes: true }) }
  catch (fel) { if (fel.code === 'ENOENT') return []; throw fel }
}

// Endast i Drives köade arbetstråd. Tillåtna mappar anges uttryckligen.
// Spara aldrig konton, autentiseringsuppgifter eller delningslänkar.
export async function paketera(driv, { dataDir, zipIndex, zipTak, exportval: { app, kopia, agare = null } }) {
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
      if (mapp === 'kontakter' && post.borttagen) continue
      if (mapp === 'mail' && post.mapp === 'skrap') continue
      if (!driv.synligtMål(post.typ, post.id)) continue
      alla.push(post)
    }
    return alla
  }

  const index = new Map(zipIndex.map(p => [p.id, p]))
  // Tilldela namn per mapp innan vi bygger sökvägar. En fil och en mapp
  // kan få samma namn när otillåtna tecken byts eller långa namn kortas.
  const upptagna = new Map()
  const komponent = new Map()
  for (const p of zipIndex) {
    const bas = kort(p.namn)
    const suffix = /\.[a-z0-9]{1,10}$/i.exec(bas)?.[0] ?? ''
    let namn = bas
    const nyckel = () => p.foralder + '/' + namn.normalize().toLowerCase()
    let n = upptagna.get(nyckel()) ?? 1
    while (upptagna.has(nyckel())) {
      namn = bas.slice(0, bas.length - suffix.length) + ' (' + ++n + ')' + suffix
    }
    upptagna.set(p.foralder + '/' + bas.normalize().toLowerCase(), n)
    upptagna.set(nyckel(), 1)
    komponent.set(p.id, namn)
  }
  function sökväg(p) {
    const fil = p
    const delar = []
    const sedda = new Set()
    while (p && !sedda.has(p.id)) {
      sedda.add(p.id)
      delar.unshift(komponent.get(p.id))
      p = index.get(p.foralder)
    }
    const stig = delar.join('/')
    return Buffer.byteLength(stig) > 3700 ? fil.id + '/' + delar.at(-1) : stig
  }

  if (val('drive')) {
    const blobbar = {}
    for (const p of zipIndex) {
      if (kopia) original['drive/objekt/' + p.id + '.json'] = { ...p, delning: null }
      if (p.slag !== 'binar') continue
      let synlig = true
      try { driv.hämta(p.id) }
      catch (fel) {
        if (fel.status !== 404) throw fel
        if (!kopia) continue
        synlig = false
      }
      for (const v of [p, ...(kopia ? p.versioner ?? [] : [])]) {
        if (!giltigtUuid(v.blob)) throw new Error('Ogiltig filreferens')
        const namn = synlig && v === p ? 'Drive/' + sökväg(p) : 'Ting/versioner/' + v.blob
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
        const del = await brev(b, driv, zipTak - storlek)
        räkna(Buffer.byteLength(del))
        delar.push(del)
      }
      poster.set('Mail.mbox', delar.join(''))
    } else if (typ === 'uppgifter') lägg('Uppgifter.json', json({ format: 1, listor: await läs('uppgifter/listor'), uppgifter: alla }))
    else if (typ === 'projekt') lägg('Projekt.json', json({ format: 1, projekt: alla }))
    else if (typ === 'meet') {
      lägg('Meet.json', json({ format: 1, rum: alla.map(publiktRum) }))
      // Egna bakgrundsbilder: användarens egen data, som en vanlig fil.
      const { bakgrunderFörExport } = await import('./motesbakgrunder.mjs')
      for (const bild of await bakgrunderFörExport(dataDir, agare)) {
        lägg('Meet/bakgrunder/' + kort(bild.namn) + '-' + bild.id + '.' +
          (bild.mime.split('/')[1] === 'jpeg' ? 'jpg' : bild.mime.split('/')[1]), bild.data)
      }
    }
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
    for (const fil of ['kalender/_kalendrar.json','mail-etikettfarger.json','mail-filterregler.json','mail-mallar.json','mail-larande.json']) {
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
