// Kontroller från korsgranskningen av Drive: papperskorgens räckvidd,
// delningslänkarnas gränser, zip-paketering och permanent radering.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skapaServer } from '../../server/ting.mjs'
import { listaZipNamn, lasZip } from '../../server/ooxml/zip.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))

async function starta({ drive = {}, dataDir: befintlig = null } = {}) {
  const dataDir = befintlig ?? await mkdtemp(join(tmpdir(), 'ting-drive-granskning-'))
  const server = skapaServer({ webDir: join(ROT, 'web'), dataDir, drive })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  const bas = `http://127.0.0.1:${server.address().port}`
  const stäng = async () => {
    await new Promise((klar) => server.close(klar))
    if (!befintlig) await rm(dataDir, { recursive: true, force: true })
  }
  return { dataDir, server, bas, stäng }
}

async function json(bas, stig, val = {}) {
  const svar = await fetch(bas + stig, val)
  let data = null
  try {
    data = await svar.json()
  } catch {
    data = null
  }
  return { svar, data }
}

function jsonInit(data, method = 'PUT') {
  return { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }
}

async function laddaUpp(bas, namn, data, foralder = null) {
  const parametrar = new URLSearchParams({ namn })
  if (foralder) parametrar.set('foralder', foralder)
  const { data: post } = await json(bas, `/api/drive/filer?${parametrar}`, { method: 'POST', body: data })
  return post
}

async function mapp(bas, namn, foralder = null) {
  return (await json(bas, '/api/drive/mappar', jsonInit({ namn, foralder }, 'POST'))).data
}

async function zip(bas, idn) {
  const svar = await fetch(`${bas}/api/drive/zip`, jsonInit({ idn }, 'POST'))
  return { svar, data: Buffer.from(await svar.arrayBuffer()) }
}

test('innehållet i en kastad mapp försvinner ur alla vyer och delningslänkar', async () => {
  const s = await starta()
  try {
    const m = await mapp(s.bas, 'Hemligt')
    const under = await mapp(s.bas, 'Under', m.id)
    const fil = await laddaUpp(s.bas, 'rapport-hemlig.txt', Buffer.from('innehåll'), under.id)
    await json(s.bas, `/api/drive/objekt/${fil.id}/stjarna`, { method: 'POST' })
    await json(s.bas, `/api/drive/objekt/${fil.id}/oppnad`, { method: 'POST' })
    const delad = await json(s.bas, `/api/drive/objekt/${fil.id}/dela/lank`, jsonInit({}, 'POST'))
    const token = delad.data.objekt.delning.lank.token
    assert.equal((await fetch(`${s.bas}/api/dela/${token}/innehall`)).status, 200)

    await json(s.bas, `/api/drive/objekt/${m.id}`, { method: 'DELETE' })

    for (const stig of [
      '/api/drive/sok?q=rapport',
      '/api/drive/senaste',
      '/api/drive/senast-oppnade',
      '/api/drive/stjarnmarkta',
    ]) {
      const lista = await json(s.bas, stig)
      assert.deepEqual(lista.data.objekt.map((p) => p.namn), [], stig)
    }
    const mappar = await json(s.bas, '/api/drive/mappar')
    assert.deepEqual(mappar.data.mappar, [], 'kastade mappars undermappar är inte flyttmål')
    assert.equal((await fetch(`${s.bas}/api/dela/${token}`)).status, 404)
    assert.equal((await fetch(`${s.bas}/api/dela/${token}/innehall`)).status, 404)
    assert.equal((await fetch(`${s.bas}/api/drive/objekt/${fil.id}/innehall`)).status, 404)
    const nyLank = await json(s.bas, `/api/drive/objekt/${fil.id}/dela/lank`, jsonInit({}, 'POST'))
    assert.equal(nyLank.svar.status, 404, 'det går inte att dela något i papperskorgen')
    const flytt = await json(s.bas, '/api/drive/filer?namn=ny.txt&foralder=' + under.id, { method: 'POST', body: 'x' })
    assert.equal(flytt.svar.status, 400, 'det går inte att ladda upp till en mapp i papperskorgen')

    // Papperskorgen visar bara det som kastades, inte varje barn.
    const korg = await json(s.bas, '/api/drive/papperskorg')
    assert.deepEqual(korg.data.objekt.map((p) => p.namn), ['Hemligt'])

    await json(s.bas, `/api/drive/objekt/${m.id}/aterstall`, { method: 'POST' })
    assert.equal((await fetch(`${s.bas}/api/dela/${token}/innehall`)).status, 200)
    const sok = await json(s.bas, '/api/drive/sok?q=rapport')
    assert.equal(sok.data.objekt.length, 1)
    assert.equal(sok.data.objekt[0].stjarna, true)
  } finally {
    await s.stäng()
  }
})

test('en delningslänk ger bara sitt eget objekt och slutar gälla direkt', async () => {
  const s = await starta()
  try {
    const m = await mapp(s.bas, 'Delad mapp')
    const iMapp = await laddaUpp(s.bas, 'i-mappen.txt', Buffer.from('ska inte läcka'), m.id)
    const fil = await laddaUpp(s.bas, 'delad.txt', Buffer.from('öppet'))
    const dok = (await json(s.bas, '/api/drive/skapa', jsonInit({ typ: 'dokument', titel: 'Internt' }, 'POST'))).data

    const mappLank = (await json(s.bas, `/api/drive/objekt/${m.id}/dela/lank`, jsonInit({}, 'POST'))).data.objekt.delning.lank.token
    const dokLank = (await json(s.bas, `/api/drive/objekt/${dok.objekt.id}/dela/lank`, jsonInit({ rattighet: 'redigera' }, 'POST'))).data.objekt.delning.lank.token
    const filLank = (await json(s.bas, `/api/drive/objekt/${fil.id}/dela/lank`, jsonInit({}, 'POST'))).data.objekt.delning.lank.token

    // Mappar och ting-dokument: bara namn och typ, aldrig innehåll.
    for (const token of [mappLank, dokLank]) {
      const meta = await json(s.bas, `/api/dela/${token}`)
      assert.equal(meta.svar.status, 200)
      assert.deepEqual(Object.keys(meta.data).sort(), ['mime', 'rattighet', 'titel', 'typ'])
      assert.equal((await fetch(`${s.bas}/api/dela/${token}/innehall`)).status, 404)
    }
    // Token:en är ingen nyckel till andra adresser.
    for (const stig of [
      `/api/dela/${mappLank}/innehall?id=${iMapp.id}`,
      `/api/dela/${filLank}/../${iMapp.id}/innehall`,
      `/api/dela/${iMapp.id}`,
      `/api/dela/${fil.id}`,
      `/api/dela/${fil.id}/innehall`,
      '/api/dela/undefined',
      '/api/dela/null/innehall',
      '/api/dela/%00',
    ]) {
      const svar = await fetch(s.bas + stig)
      assert.equal(svar.status, 404, stig)
      await svar.arrayBuffer()
    }
    const öppet = await fetch(`${s.bas}/api/dela/${filLank}/innehall`)
    assert.equal(await öppet.text(), 'öppet')
    assert.equal(öppet.headers.get('x-content-type-options'), 'nosniff')
    for (const metod of ['POST', 'PUT', 'DELETE']) {
      assert.equal((await fetch(`${s.bas}/api/dela/${filLank}/innehall`, { method: metod })).status, 405)
      assert.equal((await fetch(`${s.bas}/api/dela/${filLank}`, { method: metod })).status, 405)
    }

    // Byte av rättighet ger ny token; den gamla dör direkt.
    const ny = (await json(s.bas, `/api/drive/objekt/${fil.id}/dela/lank`, jsonInit({ rattighet: 'redigera' }, 'POST'))).data.objekt.delning.lank.token
    assert.notEqual(ny, filLank)
    assert.equal((await fetch(`${s.bas}/api/dela/${filLank}/innehall`)).status, 404)
    assert.equal((await fetch(`${s.bas}/api/dela/${ny}/innehall`)).status, 200)
    await json(s.bas, `/api/drive/objekt/${fil.id}/dela/lank`, { method: 'DELETE' })
    assert.equal((await fetch(`${s.bas}/api/dela/${ny}`)).status, 404)

    // Inbjudan: återkallad token dör, en annan inbjudan på samma fil lever.
    const a = (await json(s.bas, `/api/drive/objekt/${fil.id}/dela/bjud-in`, jsonInit({ epost: 'A@Example.org' }, 'POST'))).data.objekt
    const b = (await json(s.bas, `/api/drive/objekt/${fil.id}/dela/bjud-in`, jsonInit({ epost: 'b@example.org' }, 'POST'))).data.objekt
    const tokenA = a.delning.inbjudna[0].token
    const tokenB = b.delning.inbjudna.find((i) => i.epost === 'b@example.org').token
    // En inbjudan till en fil kan inte återkallas via en annan fils adress.
    await json(s.bas, `/api/drive/objekt/${iMapp.id}/dela/bjud-in/${tokenA}`, { method: 'DELETE' })
    assert.equal((await fetch(`${s.bas}/api/dela/${tokenA}`)).status, 200)
    await json(s.bas, `/api/drive/objekt/${fil.id}/dela/bjud-in/${tokenA}`, { method: 'DELETE' })
    assert.equal((await fetch(`${s.bas}/api/dela/${tokenA}`)).status, 404)
    assert.equal((await fetch(`${s.bas}/api/dela/${tokenB}/innehall`)).status, 200)

    // Papperskorgen stänger länken; återställning öppnar den igen.
    await json(s.bas, `/api/drive/objekt/${fil.id}`, { method: 'DELETE' })
    assert.equal((await fetch(`${s.bas}/api/dela/${tokenB}/innehall`)).status, 404)
  } finally {
    await s.stäng()
  }
})

test('delat aktivt innehåll körs aldrig: HTML blir text, SVG blir bilaga', async () => {
  const s = await starta()
  try {
    const html = await laddaUpp(s.bas, 'sida.html', Buffer.from('<!doctype html><script>alert(1)</script>'))
    const svg = await laddaUpp(s.bas, 'bild.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))
    for (const [post, typ, disp] of [[html, 'text/plain; charset=utf-8', 'inline'], [svg, 'image/svg+xml', 'attachment']]) {
      const token = (await json(s.bas, `/api/drive/objekt/${post.id}/dela/lank`, jsonInit({}, 'POST'))).data.objekt.delning.lank.token
      for (const stig of [`/api/drive/objekt/${post.id}/innehall`, `/api/dela/${token}/innehall`]) {
        for (const val of [{}, { method: 'HEAD' }, { headers: { range: 'bytes=0-3' } }]) {
          const svar = await fetch(s.bas + stig, val)
          assert.equal(svar.headers.get('content-type'), typ, stig)
          assert.match(svar.headers.get('content-disposition'), new RegExp(`^${disp};`), stig)
          assert.equal(svar.headers.get('x-content-type-options'), 'nosniff')
          assert.match(svar.headers.get('content-security-policy'), /script-src 'self'/)
          await svar.arrayBuffer()
        }
      }
    }
  } finally {
    await s.stäng()
  }
})

test('zip-poster får aldrig sökvägar ur filnamnet', async () => {
  const s = await starta()
  try {
    const a = await laddaUpp(s.bas, '../../etc/passwd', Buffer.from('a'))
    const b = await laddaUpp(s.bas, 'C:\\Windows\\system.ini', Buffer.from('b'))
    const c = await laddaUpp(s.bas, '/absolut.txt', Buffer.from('c'))
    const { svar, data } = await zip(s.bas, [a.id, b.id, c.id])
    assert.equal(svar.status, 200)
    const namn = listaZipNamn(data)
    assert.equal(namn.length, 3)
    for (const n of namn) {
      assert.doesNotMatch(n, /[\\/:]/, n)
      assert.doesNotMatch(n, /^\.+$/, n)
    }
  } finally {
    await s.stäng()
  }
})

test('zip tar med mappar och ting-dokument i stället för att tyst hoppa över dem', async () => {
  const s = await starta()
  try {
    const m = await mapp(s.bas, 'Underlag')
    const under = await mapp(s.bas, 'Bilder', m.id)
    await laddaUpp(s.bas, 'a.txt', Buffer.from('aaa'), m.id)
    await laddaUpp(s.bas, 'b.txt', Buffer.from('bbb'), under.id)
    const kastad = await laddaUpp(s.bas, 'kastad.txt', Buffer.from('nej'), m.id)
    await json(s.bas, `/api/drive/objekt/${kastad.id}`, { method: 'DELETE' })
    const dok = (await json(s.bas, '/api/drive/skapa', jsonInit({ typ: 'dokument', titel: 'Rapport', foralder: m.id }, 'POST'))).data
    const ark = (await json(s.bas, '/api/drive/skapa', jsonInit({ typ: 'ark', titel: 'Budget' }, 'POST'))).data
    const pres = (await json(s.bas, '/api/drive/skapa', jsonInit({ typ: 'presentation', titel: 'Bilder' }, 'POST'))).data
    const lös = await laddaUpp(s.bas, 'lös.txt', Buffer.from('lös'))

    const { svar, data } = await zip(s.bas, [m.id, ark.objekt.id, pres.objekt.id, lös.id])
    assert.equal(svar.status, 200)
    const filer = lasZip(data)
    assert.deepEqual([...filer.keys()].sort(), [
      'Bilder.pptx',
      'Budget.xlsx',
      'Underlag/Bilder/b.txt',
      'Underlag/Rapport.docx',
      'Underlag/a.txt',
      'lös.txt',
    ])
    assert.equal(Buffer.from(filer.get('Underlag/Bilder/b.txt')).toString(), 'bbb')
    assert.equal(Buffer.from(filer.get('Underlag/Rapport.docx')).subarray(0, 2).toString(), 'PK')

    // En mapp och dess eget innehåll valda samtidigt ger inga dubbletter.
    const dubbel = await zip(s.bas, [m.id, under.id])
    assert.deepEqual(listaZipNamn(dubbel.data).sort(), [
      'Underlag/Bilder/b.txt', 'Underlag/Rapport.docx', 'Underlag/a.txt',
    ])

    const tom = await mapp(s.bas, 'Tom')
    const inget = await zip(s.bas, [tom.id])
    assert.equal(inget.svar.status, 400)
    const okänt = await zip(s.bas, ['inte-ett-id'])
    assert.equal(okänt.svar.status, 404)
  } finally {
    await s.stäng()
  }
})

test('zip avvisar urval som är större än taket', async () => {
  const s = await starta({ drive: { zipTak: 10 } })
  try {
    const a = await laddaUpp(s.bas, 'a.txt', Buffer.from('123456'))
    const b = await laddaUpp(s.bas, 'b.txt', Buffer.from('123456'))
    assert.equal((await zip(s.bas, [a.id])).svar.status, 200)
    const förStor = await json(s.bas, '/api/drive/zip', jsonInit({ idn: [a.id, b.id] }, 'POST'))
    assert.equal(förStor.svar.status, 413)
    assert.match(förStor.data.fel, /för stort/i)
  } finally {
    await s.stäng()
  }
})

test('permanent radering av ett ting-dokument tar bort dokumentet, inte bara länken', async () => {
  const s = await starta()
  try {
    for (const [typ, katalog, lista] of [
      ['dokument', 'dokument', '/api/dokument'],
      ['ark', 'ark', '/api/ark'],
      ['presentation', 'presentationer', '/api/presentationer'],
    ]) {
      const skapad = (await json(s.bas, '/api/drive/skapa', jsonInit({ typ, titel: `Bort ${typ}` }, 'POST'))).data
      const url = `/api/drive/objekt/${skapad.objekt.id}`
      await json(s.bas, url, { method: 'DELETE' })
      const bort = await json(s.bas, `${url}/permanent`, { method: 'DELETE' })
      assert.equal(bort.svar.status, 200)
      assert.deepEqual(
        (await readdir(join(s.dataDir, katalog))).filter((f) => f.startsWith(skapad.innehall.id)),
        [],
        `${typ}: filen ska vara borta`,
      )
      // Nästa sparning i en annan fil synkar Drive: länken får inte återuppstå.
      const annat = (await json(s.bas, '/api/dokument', jsonInit({ titel: 'Annat' }, 'POST'))).data
      const rot = await json(s.bas, '/api/drive')
      assert.ok(!rot.data.objekt.some((p) => p.namn === `Bort ${typ}`), `${typ}: länken återuppstod`)
      const kvar = await json(s.bas, lista)
      assert.ok(!JSON.stringify(kvar.data).includes(skapad.innehall.id))
      await json(s.bas, `/api/dokument/${annat.id}`, { method: 'DELETE' })
    }
  } finally {
    await s.stäng()
  }
})

test('två samtidiga öppningar av samma xlsx importerar en gång', async () => {
  const s = await starta()
  try {
    const xlsx = await readFile(join(ROT, 'tests', 'fixtures', 'xlsx', 'grund.xlsx'))
    const fil = await laddaUpp(s.bas, 'grund.xlsx', xlsx)
    const [a, b, c] = await Promise.all([1, 2, 3].map(() =>
      json(s.bas, `/api/drive/objekt/${fil.id}/oppna`, { method: 'POST' })))
    assert.equal(a.svar.status, 200)
    assert.equal(a.data.innehall.id, b.data.innehall.id)
    assert.equal(a.data.innehall.id, c.data.innehall.id)
    assert.equal((await json(s.bas, '/api/ark')).data.ark.length, 1)
    assert.equal((await json(s.bas, '/api/drive')).data.objekt.length, 2)
  } finally {
    await s.stäng()
  }
})

test('en trasig eller orimligt djup docx ger ett begripligt fel vid Öppna i ting, inte ett internt fel', async () => {
  const { skrivZip } = await import('../../server/ooxml/zip-skriv.mjs')
  const { bas, stäng } = await starta()
  try {
    const djup = 20000
    const filer = {
      'trasig.docx': '<w:document><w:body><w:p>',
      'djup.docx': `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${'<w:tbl><w:tr><w:tc>'.repeat(djup)}<w:p/>${'</w:tc></w:tr></w:tbl>'.repeat(djup)}</w:body></w:document>`,
    }
    for (const [namn, xml] of Object.entries(filer)) {
      const zip = skrivZip([
        { namn: '[Content_Types].xml', data: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
        { namn: 'word/document.xml', data: xml },
      ])
      const upp = await json(bas, `/api/drive/filer?namn=${encodeURIComponent(namn)}`, { method: 'POST', body: zip })
      assert.equal(upp.svar.status, 201)
      const öppna = await json(bas, `/api/drive/objekt/${upp.data.id}/oppna`, { method: 'POST' })
      assert.ok(öppna.svar.status === 200 || (öppna.svar.status >= 400 && öppna.svar.status < 500),
        `${namn}: status ${öppna.svar.status}`)
      if (öppna.svar.status !== 200) assert.match(öppna.data.fel, /Kunde inte läsa filen/)
    }
  } finally {
    await stäng()
  }
})

test('Drive kräver ny bekräftelse om fler dokument använder en bild i en kastad mapp', async () => {
  const s = await starta()
  try {
    const katalog = await mapp(s.bas, 'Sommar')
    const fil = await laddaUpp(s.bas, 'ö.png', Buffer.from('bild'), katalog.id)
    const skapa = (titel) => json(s.bas, '/api/dokument', jsonInit({
      titel, block: [{ typ: 'bild', fil: fil.id }],
    }, 'POST'))
    await skapa('Resa')
    const url = '/api/drive/objekt/' + katalog.id
    await json(s.bas, url, { method: 'DELETE' })
    const stig = url + '/permanent'
    const radera = (kod = '') => json(s.bas, stig, { method: 'DELETE', headers: { 'X-Ting-Bekrafta': kod } })
    assert.equal((await radera()).svar.status, 409)
    const första = (await json(s.bas, stig)).data
    assert.deepEqual(första.anvandning, ['Skrivaren – Resa'])
    await skapa('En till')
    assert.equal((await radera(första.kod)).svar.status, 409)
    const andra = (await json(s.bas, stig)).data
    assert.equal(andra.anvandning.length, 2)
    assert.equal((await radera(andra.kod)).data.borttagna, 2)
  } finally {
    await s.stäng()
  }
})

test('zip tillåter ett jobb och två väntande, sedan släpps kön fri igen', async () => {
  const s = await starta()
  try {
    const fil = await laddaUpp(s.bas, 'stor', Buffer.alloc(1024 * 1024))
    const resultat = await Promise.all(Array.from({ length: 4 }, () => zip(s.bas, [fil.id])))
    assert.deepEqual(resultat.map(r => r.svar.status).sort(), [200, 200, 200, 429])
    assert.equal((await zip(s.bas, [fil.id])).svar.status, 200)
  } finally {
    await s.stäng()
  }
})
