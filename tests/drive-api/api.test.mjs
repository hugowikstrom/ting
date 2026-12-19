import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skapaServer } from '../../server/ting.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))

async function starta({ drive = {}, dataDir: befintlig = null } = {}) {
  const dataDir = befintlig ?? await mkdtemp(join(tmpdir(), 'ting-drive-api-'))
  const server = skapaServer({ webDir: join(ROT, 'web'), dataDir, drive })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  const bas = `http://127.0.0.1:${server.address().port}`
  const stäng = async () => {
    await new Promise((klar) => server.close(klar))
    if (!befintlig) await rm(dataDir, { recursive: true, force: true })
  }
  return { dataDir, server, bas, stäng }
}

async function json(bas, stig, valjanden = {}) {
  const svar = await fetch(bas + stig, valjanden)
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
  const svar = await fetch(`${bas}/api/drive/filer?${parametrar}`, { method: 'POST', body: data })
  let post = null
  try {
    post = await svar.json()
  } catch {
    post = null
  }
  return { svar, post }
}

function hash(data) {
  return createHash('sha256').update(data).digest('hex')
}

test('index byggs innan första metadatafrågan efter omstart', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-drive-index-'))
  let s = await starta({ dataDir })
  let post
  try {
    const upp = await laddaUpp(s.bas, 'efter-omstart.txt', Buffer.from('index-test'))
    post = upp.post
  } finally {
    await s.stäng()
  }

  s = await starta({ dataDir })
  try {
    // Första frågan är metadata, inte listning. Indexet måste redan finnas.
    const metadata = await json(s.bas, `/api/drive/objekt/${post.id}`)
    assert.equal(metadata.svar.status, 200)
    assert.equal(metadata.data.namn, 'efter-omstart.txt')
    const innehall = await fetch(`${s.bas}/api/drive/objekt/${post.id}/innehall`)
    assert.equal(innehall.status, 200)
    assert.equal(await innehall.text(), 'index-test')
  } finally {
    await s.stäng()
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('mappar, uppladdning och listning', async () => {
  const s = await starta()
  try {
    const mapp = await json(s.bas, '/api/drive/mappar', jsonInit({ namn: 'Projekt' }, 'POST'))
    assert.equal(mapp.svar.status, 201)
    assert.equal(mapp.data.slag, 'mapp')
    assert.equal(mapp.data.foralder, null)

    const upp = await laddaUpp(s.bas, 'anteckning.txt', Buffer.from('Hej på dig'))
    assert.equal(upp.svar.status, 201)
    assert.equal(upp.post.mime, 'text/plain; charset=utf-8')
    assert.equal(upp.post.storlek, 11)

    const lista = await json(s.bas, '/api/drive')
    assert.equal(lista.svar.status, 200)
    assert.equal(lista.data.objekt.length, 2)
    assert.equal(lista.data.objekt[0].slag, 'mapp')

    const iMapp = await json(s.bas, `/api/drive?mapp=${mapp.data.id}`)
    assert.equal(iMapp.data.objekt.length, 0)
    assert.deepEqual(iMapp.data.vagen.map((del) => del.namn), ['Projekt'])

    const inuti = await laddaUpp(s.bas, 'inne.txt', Buffer.from('x'), mapp.data.id)
    assert.equal(inuti.svar.status, 201)
    assert.equal(inuti.post.foralder, mapp.data.id)

    const metadata = await json(s.bas, `/api/drive/objekt/${upp.post.id}`)
    assert.equal(metadata.svar.status, 200)
    assert.equal(metadata.data.namn, 'anteckning.txt')

    const kvot = await json(s.bas, '/api/drive/kvot')
    assert.equal(kvot.data.använt, 12)
    assert.equal(kvot.data.antal, 2)
  } finally {
    await s.stäng()
  }
})

test('hash, HEAD och alla Range-varianter', async () => {
  const s = await starta()
  try {
    const bytes = Buffer.alloc(1000)
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = i % 251
    const upp = await laddaUpp(s.bas, 'data.bin', bytes)
    const url = `${s.bas}/api/drive/objekt/${upp.post.id}/innehall`

    const hel = await fetch(url)
    assert.equal(hel.status, 200)
    const helBody = Buffer.from(await hel.arrayBuffer())
    assert.equal(hash(helBody), hash(bytes))
    assert.equal(hel.headers.get('accept-ranges'), 'bytes')
    assert.equal(hel.headers.get('content-length'), '1000')

    const head = await fetch(url, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(head.headers.get('content-length'), '1000')
    assert.equal(head.headers.get('accept-ranges'), 'bytes')
    assert.equal((await head.arrayBuffer()).byteLength, 0)

    const fall = [
      ['bytes=0-9', 0, 9],
      ['bytes=500-509', 500, 509],
      ['bytes=990-', 990, 999],
      ['bytes=-10', 990, 999],
      ['bytes=0-5000', 0, 999],
    ]
    for (const [range, start, slut] of fall) {
      const svar = await fetch(url, { headers: { Range: range } })
      assert.equal(svar.status, 206, range)
      assert.equal(svar.headers.get('content-range'), `bytes ${start}-${slut}/1000`, range)
      assert.equal(svar.headers.get('content-length'), String(slut - start + 1), range)
      const kropp = Buffer.from(await svar.arrayBuffer())
      assert.equal(hash(kropp), hash(bytes.subarray(start, slut + 1)), range)
    }

    const headRange = await fetch(url, { method: 'HEAD', headers: { Range: 'bytes=0-9' } })
    assert.equal(headRange.status, 206)
    assert.equal(headRange.headers.get('content-length'), '10')

    for (const range of ['bytes=1000-', 'bytes=abc', 'bytes=10-5', 'bytes=-0']) {
      const svar = await fetch(url, { headers: { Range: range } })
      assert.equal(svar.status, 416, range)
      assert.equal(svar.headers.get('content-range'), 'bytes */1000', range)
      await svar.arrayBuffer()
    }
  } finally {
    await s.stäng()
  }
})

test('MIME avgörs av innehållet och SVG visas aldrig inline', async () => {
  const s = await starta()
  try {
    const html = Buffer.from('<!doctype html><script>alert(1)</script>')
    const falsk = await laddaUpp(s.bas, 'bild.png', html)
    assert.equal(falsk.post.mime, 'text/plain; charset=utf-8')
    const falskSvar = await fetch(`${s.bas}/api/drive/objekt/${falsk.post.id}/innehall`)
    assert.equal(falskSvar.headers.get('content-type'), 'text/plain; charset=utf-8')
    assert.equal(hash(Buffer.from(await falskSvar.arrayBuffer())), hash(html))

    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    const svgPost = await laddaUpp(s.bas, 'bild.svg', svg)
    assert.equal(svgPost.post.mime, 'image/svg+xml')
    const svgSvar = await fetch(`${s.bas}/api/drive/objekt/${svgPost.post.id}/innehall`)
    assert.equal(svgSvar.headers.get('content-type'), 'image/svg+xml')
    assert.match(svgSvar.headers.get('content-disposition'), /^attachment;/)

    const docx = await readFile(join(ROT, 'tests/fixtures/docx/enkel.docx'))
    const docxPost = await laddaUpp(s.bas, 'brev.docx', docx)
    assert.equal(docxPost.post.mime, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    const docxSvar = await fetch(`${s.bas}/api/drive/objekt/${docxPost.post.id}/innehall`)
    assert.match(docxSvar.headers.get('content-disposition'), /^attachment;/)
    await docxSvar.arrayBuffer()

    const okänd = Buffer.from([0x00, 0x01, 0x02, 0xff])
    const okändPost = await laddaUpp(s.bas, 'okand.bin', okänd)
    assert.equal(okändPost.post.mime, 'application/octet-stream')
    const okändSvar = await fetch(`${s.bas}/api/drive/objekt/${okändPost.post.id}/innehall`)
    assert.match(okändSvar.headers.get('content-disposition'), /^attachment;/)
    await okändSvar.arrayBuffer()

    const text = await laddaUpp(s.bas, 'läs.txt', Buffer.from('Hej'))
    const textSvar = await fetch(`${s.bas}/api/drive/objekt/${text.post.id}/innehall`)
    assert.match(textSvar.headers.get('content-disposition'), /^inline;/)
    await textSvar.arrayBuffer()
  } finally {
    await s.stäng()
  }
})

test('traversal påverkar aldrig sökvägen', async () => {
  const s = await starta()
  try {
    const namn = '../../etc/passwd'
    const upp = await laddaUpp(s.bas, namn, Buffer.from('inte en lösenordsfil'))
    assert.equal(upp.svar.status, 201)
    assert.equal(upp.post.namn, namn)

    const blobbar = await readdir(join(s.dataDir, 'drive', 'innehall'))
    assert.deepEqual(blobbar, [upp.post.blob])
    assert.match(upp.post.blob, /^[0-9a-f-]{36}$/)

    const objekt = JSON.parse(
      await readFile(join(s.dataDir, 'drive', 'objekt', `${upp.post.id}.json`), 'utf8'),
    )
    assert.equal(objekt.blob, upp.post.blob)

    const attacker = [
      '/api/drive/objekt/..%2F..%2Fetc/innehall',
      '/api/drive/objekt/..%2F..%2Fetc',
      '/api/drive?mapp=..%2F..%2Fetc',
      '/api/drive/objekt/../../etc/innehall',
    ]
    for (const stig of attacker) {
      const svar = await fetch(s.bas + stig)
      assert.equal(svar.status, 404, stig)
      await svar.arrayBuffer()
    }
  } finally {
    await s.stäng()
  }
})

test('kvoten svarar 413 för filen och 507 för totalen', async () => {
  const s = await starta({ drive: { filTak: 10, tak: 15 } })
  try {
    const första = await laddaUpp(s.bas, 'a.bin', Buffer.alloc(8, 1))
    assert.equal(första.svar.status, 201)

    const andra = await laddaUpp(s.bas, 'b.bin', Buffer.alloc(8, 2))
    assert.equal(andra.svar.status, 507)

    const stor = await laddaUpp(s.bas, 'stor.bin', Buffer.alloc(11, 3))
    assert.equal(stor.svar.status, 413)

    const kvot = await json(s.bas, '/api/drive/kvot')
    assert.equal(kvot.data.använt, 8)
    assert.equal(kvot.data.tak, 15)
    assert.equal(kvot.data.filtak, 10)
  } finally {
    await s.stäng()
  }
})

test('version krävs och samtidiga ändringar ger en 409', async () => {
  const s = await starta()
  try {
    const upp = await laddaUpp(s.bas, 'a.txt', Buffer.from('a'))
    const url = `/api/drive/objekt/${upp.post.id}`

    const utan = await json(s.bas, url, jsonInit({ namn: 'b.txt' }))
    assert.equal(utan.svar.status, 400)

    const första = await json(s.bas, url, jsonInit({ namn: 'b.txt', version: 1 }))
    assert.equal(första.svar.status, 200)
    assert.equal(första.data.objekt.version, 2)
    assert.equal(första.data.objekt.namn, 'b.txt')

    const gammal = await json(s.bas, url, jsonInit({ namn: 'c.txt', version: 1 }))
    assert.equal(gammal.svar.status, 409)
    assert.equal(gammal.data.aktuell.version, 2)

    const [x, y] = await Promise.all([
      json(s.bas, url, jsonInit({ namn: 'd.txt', version: 2 })),
      json(s.bas, url, jsonInit({ namn: 'e.txt', version: 2 })),
    ])
    assert.deepEqual([x.svar.status, y.svar.status].sort(), [200, 409])
  } finally {
    await s.stäng()
  }
})

test('papperskorg, återställning och permanent radering', async () => {
  const s = await starta()
  try {
    const upp = await laddaUpp(s.bas, 'släng.txt', Buffer.from('bort'))
    const url = `/api/drive/objekt/${upp.post.id}`

    const bort = await json(s.bas, url, { method: 'DELETE' })
    assert.equal(bort.svar.status, 200)
    assert.ok(bort.data.objekt.kastad)

    const lista = await json(s.bas, '/api/drive')
    assert.equal(lista.data.objekt.length, 0)

    const metadata = await json(s.bas, url)
    assert.equal(metadata.svar.status, 404)

    const skräp = await json(s.bas, '/api/drive/papperskorg')
    assert.equal(skräp.data.objekt.length, 1)

    const åter = await json(s.bas, `${url}/aterstall`, { method: 'POST' })
    assert.equal(åter.svar.status, 200)
    assert.equal(åter.data.objekt.kastad, null)

    const lista2 = await json(s.bas, '/api/drive')
    assert.equal(lista2.data.objekt.length, 1)

    await json(s.bas, url, { method: 'DELETE' })
    const permanent = await json(s.bas, `${url}/permanent`, { method: 'DELETE' })
    assert.equal(permanent.svar.status, 200)
    assert.equal(permanent.data.borttagna, 1)

    assert.deepEqual(await readdir(join(s.dataDir, 'drive', 'innehall')), [])
    const tom = await json(s.bas, '/api/drive/papperskorg')
    assert.equal(tom.data.objekt.length, 0)

    const igen = await json(s.bas, url, { method: 'DELETE' })
    assert.equal(igen.svar.status, 404)
  } finally {
    await s.stäng()
  }
})

test('mappar kan inte flyttas in i sig själva eller sina barn', async () => {
  const s = await starta()
  try {
    const a = await json(s.bas, '/api/drive/mappar', jsonInit({ namn: 'A' }, 'POST'))
    const b = await json(s.bas, '/api/drive/mappar', jsonInit({ namn: 'B', foralder: a.data.id }, 'POST'))

    const inI = await json(s.bas, `/api/drive/objekt/${a.data.id}`, jsonInit({
      foralder: a.data.id,
      version: a.data.version,
    }))
    assert.equal(inI.svar.status, 400)

    const inIBarn = await json(s.bas, `/api/drive/objekt/${a.data.id}`, jsonInit({
      foralder: b.data.id,
      version: a.data.version,
    }))
    assert.equal(inIBarn.svar.status, 400)

    const upp = await laddaUpp(s.bas, 'samma.txt', Buffer.from('1'))
    const upp2 = await laddaUpp(s.bas, 'samma.txt', Buffer.from('2'))
    assert.equal(upp2.post.namn, 'samma (2).txt')

    const flytt = await json(s.bas, `/api/drive/objekt/${upp.post.id}`, jsonInit({
      foralder: a.data.id,
      version: upp.post.version,
    }))
    assert.equal(flytt.svar.status, 200)
    assert.equal(flytt.data.objekt.foralder, a.data.id)

    const fillista = await json(s.bas, `/api/drive?mapp=${a.data.id}`)
    assert.equal(fillista.data.objekt.length, 2)
    assert.ok(fillista.data.objekt.some((post) => post.namn === 'samma.txt'))
    assert.ok(fillista.data.objekt.some((post) => post.id === b.data.id))

    const filSomMapp = await json(s.bas, '/api/drive/mappar', jsonInit({
      namn: 'Fel',
      foralder: upp.post.id,
    }, 'POST'))
    assert.equal(filSomMapp.svar.status, 400)
  } finally {
    await s.stäng()
  }
})

test('synkaNative skapar inte dubbletter och städar föräldralösa länkar', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-drive-native-'))
  const dokId = randomUUID()
  const arkId = randomUUID()
  const presId = randomUUID()
  await mkdir(join(dataDir, 'dokument'), { recursive: true })
  await mkdir(join(dataDir, 'ark'), { recursive: true })
  await mkdir(join(dataDir, 'presentationer'), { recursive: true })
  const nu = new Date().toISOString()

  await writeFile(join(dataDir, 'dokument', `${dokId}.json`), JSON.stringify({
    id: dokId, titel: 'Mötesanteckningar', text: 'x', skapad: nu, andrad: nu,
  }))
  await writeFile(join(dataDir, 'ark', `${arkId}.json`), JSON.stringify({
    id: arkId, titel: 'Budget', version: 1, skapad: nu, andrad: nu, blad: [],
  }))
  await writeFile(join(dataDir, 'presentationer', `${presId}.json`), JSON.stringify({
    id: presId, titel: 'Lägesbild', version: 1, skapad: nu, andrad: nu, slides: [],
  }))

  let s = await starta({ dataDir })
  try {
    const lista = await json(s.bas, '/api/drive')
    assert.equal(lista.data.objekt.length, 3)
    const slag = lista.data.objekt.map((post) => post.slag).sort()
    assert.deepEqual(slag, ['ark', 'dokument', 'presentation'])
  } finally {
    await s.stäng()
  }

  s = await starta({ dataDir })
  try {
    const lista = await json(s.bas, '/api/drive')
    assert.equal(lista.data.objekt.length, 3, 'ingen dubblett vid omstart')
  } finally {
    await s.stäng()
  }

  await rm(join(dataDir, 'dokument', `${dokId}.json`))
  s = await starta({ dataDir })
  try {
    const lista = await json(s.bas, '/api/drive')
    assert.equal(lista.data.objekt.length, 2)
    assert.ok(!lista.data.objekt.some((post) => post.slag === 'dokument'))
  } finally {
    await s.stäng()
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('skapaNative och oppna importerar xlsx men inte docx', async () => {
  const s = await starta()
  try {
    const dok = await json(s.bas, '/api/drive/skapa', jsonInit({
      typ: 'dokument',
      titel: 'Möte',
    }, 'POST'))
    assert.equal(dok.svar.status, 201)
    assert.equal(dok.data.objekt.slag, 'dokument')
    assert.equal(dok.data.innehall.titel, 'Möte')

    const ark = await json(s.bas, '/api/drive/skapa', jsonInit({
      typ: 'ark',
      titel: 'Budget',
    }, 'POST'))
    assert.equal(ark.svar.status, 201)
    assert.equal(ark.data.objekt.slag, 'ark')

    const presentation = await json(s.bas, '/api/drive/skapa', jsonInit({
      typ: 'presentation',
      titel: 'Från Drive',
    }, 'POST'))
    assert.equal(presentation.svar.status, 201)
    assert.equal(presentation.data.objekt.slag, 'presentation')

    const xlsx = await readFile(join(ROT, 'tests/fixtures/xlsx/grund.xlsx'))
    const upp = await laddaUpp(s.bas, 'Importerad.xlsx', xlsx)
    const öppnad = await json(s.bas, `/api/drive/objekt/${upp.post.id}/oppna`, { method: 'POST' })
    assert.equal(öppnad.svar.status, 200)
    assert.equal(öppnad.data.objekt.slag, 'ark')
    assert.equal(öppnad.data.objekt.mal.id, öppnad.data.innehall.id)

    const igen = await json(s.bas, `/api/drive/objekt/${upp.post.id}/oppna`, { method: 'POST' })
    assert.equal(igen.data.objekt.id, öppnad.data.objekt.id)

    const docx = await readFile(join(ROT, 'tests/fixtures/docx/enkel.docx'))
    const docxUpp = await laddaUpp(s.bas, 'Brev.docx', docx)
    const docxÖppnad = await json(s.bas, `/api/drive/objekt/${docxUpp.post.id}/oppna`, { method: 'POST' })
    assert.equal(docxÖppnad.svar.status, 200)
    assert.equal(docxÖppnad.data.objekt.slag, 'dokument')

    const pptx = await readFile(join(ROT, 'tests/fixtures/pptx/former.pptx'))
    const pptxUpp = await laddaUpp(s.bas, 'Former.pptx', pptx)
    const pptxÖppnad = await json(s.bas, `/api/drive/objekt/${pptxUpp.post.id}/oppna`, { method: 'POST' })
    assert.equal(pptxÖppnad.svar.status, 200)
    assert.equal(pptxÖppnad.data.objekt.slag, 'presentation')
    assert.ok(pptxÖppnad.data.innehall.slides.length === 1)

    const textUpp = await laddaUpp(s.bas, 'text.txt', Buffer.from('x'))
    const textÖppnad = await json(s.bas, `/api/drive/objekt/${textUpp.post.id}/oppna`, { method: 'POST' })
    assert.equal(textÖppnad.svar.status, 415)
  } finally {
    await s.stäng()
  }
})

test('senaste listar nyaste först och hoppar över papperskorgen', async () => {
  const s = await starta()
  try {
    await laddaUpp(s.bas, 'först.txt', Buffer.from('a'))
    // Tidsstämpeln har millisekundsupplösning; se till att uppladdningarna
    // får olika tider så att "senaste" är deterministiskt.
    await new Promise((klar) => setTimeout(klar, 5))
    await laddaUpp(s.bas, 'andra.txt', Buffer.from('b'))
    await new Promise((klar) => setTimeout(klar, 5))
    await laddaUpp(s.bas, 'tredje.txt', Buffer.from('c'))

    const senaste = await json(s.bas, '/api/drive/senaste')
    assert.equal(senaste.svar.status, 200)
    assert.deepEqual(
      senaste.data.objekt.map((post) => post.namn),
      ['tredje.txt', 'andra.txt', 'först.txt'],
    )

    const andra = senaste.data.objekt.find((post) => post.namn === 'andra.txt')
    await json(s.bas, `/api/drive/objekt/${andra.id}`, { method: 'DELETE' })
    const igen = await json(s.bas, '/api/drive/senaste')
    assert.deepEqual(
      igen.data.objekt.map((post) => post.namn),
      ['tredje.txt', 'först.txt'],
    )
  } finally {
    await s.stäng()
  }
})

test('sökningen är skiftlägesoberoende och hoppar över papperskorgen', async () => {
  const s = await starta()
  try {
    await laddaUpp(s.bas, 'Rapport 2026.txt', Buffer.from('a'))
    await laddaUpp(s.bas, 'rapport-utkast.txt', Buffer.from('b'))
    await laddaUpp(s.bas, 'Möte.txt', Buffer.from('c'))

    const alla = await json(s.bas, '/api/drive/sok?q=rapport')
    assert.equal(alla.data.objekt.length, 2)

    const versaler = await json(s.bas, '/api/drive/sok?q=RAPPORT')
    assert.equal(versaler.data.objekt.length, 2)

    const en = versaler.data.objekt[0]
    await json(s.bas, `/api/drive/objekt/${en.id}`, { method: 'DELETE' })
    const efter = await json(s.bas, '/api/drive/sok?q=rapport')
    assert.equal(efter.data.objekt.length, 1)

    const tom = await json(s.bas, '/api/drive/sok?q=')
    assert.equal(tom.data.objekt.length, 0)
  } finally {
    await s.stäng()
  }
})
