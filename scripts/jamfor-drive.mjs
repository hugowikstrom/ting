// Strik jämförelse för Drive. Här är filsystemet och HTTP-specifikationen
// orakel: hashar ska stämma byte för byte, Range ska följa RFC 7233 och
// traversal eller MIME-förfalskning får inte förekomma.
//
//   npm run jamfor:drive

import { readFile, readdir, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { ROT, skapaDataKatalog, startaServer } from './e2e/hjalp.mjs'

const kontroller = []

function kolla(namn, ok, detalj = '') {
  kontroller.push({ namn, ok: Boolean(ok), detalj })
  console.log(`${ok ? '✔' : '✖'} ${namn}${ok ? '' : ` — ${detalj}`}`)
}

function hash(data) {
  return createHash('sha256').update(data).digest('hex')
}

function bytes(n, frö = 12345) {
  const buf = Buffer.alloc(n)
  let x = frö >>> 0
  for (let i = 0; i < n; i += 1) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0
    buf[i] = x >>> 24
  }
  return buf
}

function jsonInit(data, method = 'PUT') {
  return { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }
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

async function hämtaRange(url, range) {
  const svar = await fetch(url, { headers: { Range: range } })
  return { svar, data: Buffer.from(await svar.arrayBuffer()) }
}

async function main() {
  const dataDir = await skapaDataKatalog('ting-jamfor-drive-')
  const server = await startaServer(dataDir)
  const bas = server.bas

  try {
    // --- Uppladdning, hash och HEAD --------------------------------
    const innehåll = bytes(1024 * 1024)
    const upp = await laddaUpp(bas, 'data.bin', innehåll)
    kolla('uppladdning svarar 201', upp.svar.status === 201, String(upp.svar.status))

    const url = `${bas}/api/drive/objekt/${upp.post.id}/innehall`
    const hel = await fetch(url)
    const helData = Buffer.from(await hel.arrayBuffer())
    kolla('nedladdning är byte-för-byte identisk', hash(helData) === hash(innehåll))
    kolla('hela filen svarar 200', hel.status === 200)
    kolla('Content-Length stämmer', hel.headers.get('content-length') === '1048576')
    kolla('Accept-Ranges finns', hel.headers.get('accept-ranges') === 'bytes')
    kolla(
      'okänd binär blir application/octet-stream',
      hel.headers.get('content-type') === 'application/octet-stream',
      hel.headers.get('content-type'),
    )
    kolla(
      'okänd binär laddas ner, inte visas',
      (hel.headers.get('content-disposition') ?? '').startsWith('attachment;'),
    )

    const head = await fetch(url, { method: 'HEAD' })
    kolla('HEAD svarar 200', head.status === 200)
    kolla('HEAD har rätt längd', head.headers.get('content-length') === '1048576')
    kolla('HEAD har ingen kropp', (await head.arrayBuffer()).byteLength === 0)

    // --- Range ------------------------------------------------------
    const fall = [
      ['bytes=0-99', 0, 99],
      ['bytes=524288-524387', 524288, 524387],
      ['bytes=1048476-', 1048476, 1048575],
      ['bytes=-100', 1048476, 1048575],
      ['bytes=0-2000000', 0, 1048575],
    ]
    for (const [range, start, slut] of fall) {
      const { svar, data } = await hämtaRange(url, range)
      kolla(`Range ${range} ger 206`, svar.status === 206, String(svar.status))
      kolla(
        `Range ${range} har rätt Content-Range`,
        svar.headers.get('content-range') === `bytes ${start}-${slut}/1048576`,
        svar.headers.get('content-range'),
      )
      kolla(
        `Range ${range} har rätt bytes`,
        hash(data) === hash(innehåll.subarray(start, slut + 1)),
      )
    }

    for (const range of ['bytes=1048576-', 'bytes=abc', 'bytes=10-5', 'bytes=-0']) {
      const { svar } = await hämtaRange(url, range)
      kolla(`ogiltig Range ${range} ger 416`, svar.status === 416, String(svar.status))
      kolla(
        `ogiltig Range ${range} anger totalen`,
        svar.headers.get('content-range') === 'bytes */1048576',
        svar.headers.get('content-range'),
      )
    }

    const headRange = await fetch(url, { method: 'HEAD', headers: { Range: 'bytes=0-99' } })
    kolla('HEAD med Range ger 206', headRange.status === 206)
    kolla('HEAD med Range har rätt längd', headRange.headers.get('content-length') === '100')

    // --- MIME-förfalskning -----------------------------------------
    const html = Buffer.from('<!doctype html><script>alert(1)</script>')
    const falsk = await laddaUpp(bas, 'sida.png', html)
    kolla('HTML döpt till .png blir text', falsk.post.mime === 'text/plain; charset=utf-8', falsk.post.mime)
    const falskSvar = await fetch(`${bas}/api/drive/objekt/${falsk.post.id}/innehall`)
    kolla(
      'förfalskad HTML serveras som text',
      falskSvar.headers.get('content-type') === 'text/plain; charset=utf-8',
      falskSvar.headers.get('content-type'),
    )
    kolla(
      'förfalskad HTML är byte-identisk',
      hash(Buffer.from(await falskSvar.arrayBuffer())) === hash(html),
    )

    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    const svgPost = await laddaUpp(bas, 'bild.svg', svg)
    const svgSvar = await fetch(`${bas}/api/drive/objekt/${svgPost.post.id}/innehall`)
    kolla(
      'SVG visas aldrig inline',
      (svgSvar.headers.get('content-disposition') ?? '').startsWith('attachment;'),
      svgSvar.headers.get('content-disposition'),
    )
    await svgSvar.arrayBuffer()

    const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n')
    const pdfPost = await laddaUpp(bas, 'dok.pdf', pdf)
    const pdfSvar = await fetch(`${bas}/api/drive/objekt/${pdfPost.post.id}/innehall`)
    kolla('PDF känns igen', pdfSvar.headers.get('content-type') === 'application/pdf')
    kolla(
      'PDF visas inline',
      (pdfSvar.headers.get('content-disposition') ?? '').startsWith('inline;'),
    )
    await pdfSvar.arrayBuffer()

    const docx = await readFile(join(ROT, 'tests/fixtures/docx/enkel.docx'))
    const docxPost = await laddaUpp(bas, 'brev.docx', docx)
    const docxSvar = await fetch(`${bas}/api/drive/objekt/${docxPost.post.id}/innehall`)
    kolla(
      'DOCX känns igen på innehållet',
      docxSvar.headers.get('content-type') ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      docxSvar.headers.get('content-type'),
    )
    kolla(
      'DOCX laddas ner',
      (docxSvar.headers.get('content-disposition') ?? '').startsWith('attachment;'),
    )
    await docxSvar.arrayBuffer()

    // --- Mappar, flytt och cykler ----------------------------------
    const a = await json(bas, '/api/drive/mappar', jsonInit({ namn: 'A' }, 'POST'))
    const b = await json(bas, '/api/drive/mappar', jsonInit({ namn: 'B', foralder: a.data.id }, 'POST'))
    kolla('mappar skapas', a.svar.status === 201 && b.svar.status === 201)

    const iB = await laddaUpp(bas, 'inne.txt', Buffer.from('inne'), b.data.id)
    const listaB = await json(bas, `/api/drive?mapp=${b.data.id}`)
    kolla('undermappen listar sin fil', listaB.data.objekt.length === 1)

    const flytt = await json(bas, `/api/drive/objekt/${iB.post.id}`, jsonInit({
      foralder: a.data.id,
      version: iB.post.version,
    }))
    kolla('filen kan flyttas', flytt.svar.status === 200)
    const listaA = await json(bas, `/api/drive?mapp=${a.data.id}`)
    kolla(
      'filen ligger i mål mappen',
      listaA.data.objekt.some((post) => post.id === iB.post.id),
    )

    const cykel = await json(bas, `/api/drive/objekt/${a.data.id}`, jsonInit({
      foralder: b.data.id,
      version: a.data.version,
    }))
    kolla('en mapp kan inte flyttas in i sitt barn', cykel.svar.status === 400, String(cykel.svar.status))

    // --- Papperskorg ------------------------------------------------
    const bort = await json(bas, `/api/drive/objekt/${iB.post.id}`, { method: 'DELETE' })
    kolla('radering går till papperskorgen', bort.svar.status === 200 && bort.data.objekt.kastad)
    const listaEfter = await json(bas, `/api/drive?mapp=${a.data.id}`)
    kolla('kastade filer listas inte', !listaEfter.data.objekt.some((post) => post.id === iB.post.id))
    const skräp = await json(bas, '/api/drive/papperskorg')
    kolla('papperskorgen listar filen', skräp.data.objekt.some((post) => post.id === iB.post.id))
    const åter = await json(bas, `/api/drive/objekt/${iB.post.id}/aterstall`, { method: 'POST' })
    kolla('filen kan återställas', åter.svar.status === 200 && åter.data.objekt.kastad === null)
    const listaIgen = await json(bas, `/api/drive?mapp=${a.data.id}`)
    kolla('återställd fil syns igen', listaIgen.data.objekt.some((post) => post.id === iB.post.id))

    // --- Traversal --------------------------------------------------
    for (const stig of [
      '/api/drive?mapp=..%2F..%2Fetc',
      '/api/drive/objekt/..%2F..%2Fetc/innehall',
      '/api/drive/objekt/..%2F..%2Fetc',
    ]) {
      const svar = await fetch(bas + stig)
      kolla(`traversal ${stig} nekas`, svar.status === 404, String(svar.status))
      await svar.arrayBuffer()
    }

    const ond = await laddaUpp(bas, '../../etc/passwd', Buffer.from('x'))
    kolla('ett fientligt filnamn sparas som metadata', ond.svar.status === 201 && ond.post.namn === '../../etc/passwd')
    const blobbar = await readdir(join(dataDir, 'drive', 'innehall'))
    kolla(
      'alla blobbar är UUID-filer',
      blobbar.every((namn) => /^[0-9a-f-]{36}$/.test(namn)),
      blobbar.join(', '),
    )

    // --- Samtidighet ------------------------------------------------
    const konkurrentA = bytes(100 * 1024, 111)
    const konkurrentB = bytes(100 * 1024, 222)
    const [uppA, uppB] = await Promise.all([
      laddaUpp(bas, 'a.bin', konkurrentA),
      laddaUpp(bas, 'b.bin', konkurrentB),
    ])
    kolla('två samtidiga uppladdningar lyckas', uppA.svar.status === 201 && uppB.svar.status === 201)
    kolla('de får olika id', uppA.post.id !== uppB.post.id)
    const [hemA, hemB] = await Promise.all([
      fetch(`${bas}/api/drive/objekt/${uppA.post.id}/innehall`).then(async (s) => Buffer.from(await s.arrayBuffer())),
      fetch(`${bas}/api/drive/objekt/${uppB.post.id}/innehall`).then(async (s) => Buffer.from(await s.arrayBuffer())),
    ])
    kolla('båda har rätt bytes', hash(hemA) === hash(konkurrentA) && hash(hemB) === hash(konkurrentB))

    const metadataUrl = `${bas}/api/drive/objekt/${uppA.post.id}`
    const [ändringA, ändringB] = await Promise.all([
      fetch(metadataUrl, jsonInit({ namn: 'a1.bin', version: 1 })),
      fetch(metadataUrl, jsonInit({ namn: 'a2.bin', version: 1 })),
    ])
    const statusar = [ändringA.status, ändringB.status].sort()
    kolla('samtidiga namnbyten ger en 200 och en 409', statusar[0] === 200 && statusar[1] === 409, statusar.join(','))
    await ändringA.arrayBuffer()
    await ändringB.arrayBuffer()

    // --- Kvot -------------------------------------------------------
    const kvotDir = await skapaDataKatalog('ting-jamfor-drive-kvot-')
    const kvotServer = await startaServer(kvotDir, {
      miljö: { TING_DRIVE_FILTAK: '1000', TING_DRIVE_TAK: '1500' },
    })
    try {
      const första = await laddaUpp(kvotServer.bas, 'a.bin', Buffer.alloc(800, 1))
      const andra = await laddaUpp(kvotServer.bas, 'b.bin', Buffer.alloc(800, 2))
      const stor = await laddaUpp(kvotServer.bas, 'stor.bin', Buffer.alloc(1200, 3))
      kolla('första filen ryms', första.svar.status === 201, String(första.svar.status))
      kolla('total kvot ger 507', andra.svar.status === 507, String(andra.svar.status))
      kolla('filens tak ger 413', stor.svar.status === 413, String(stor.svar.status))
      const kvot = await json(kvotServer.bas, '/api/drive/kvot')
      kolla('kvoten räknar bara den godkända filen', kvot.data.använt === 800, String(kvot.data.använt))
    } finally {
      kvotServer.barn.kill('SIGTERM')
      await rm(kvotDir, { recursive: true, force: true })
    }
  } finally {
    server.barn.kill('SIGTERM')
    await rm(dataDir, { recursive: true, force: true })
  }

  const misslyckade = kontroller.filter((kontroll) => !kontroll.ok)
  console.log(`\n${kontroller.length - misslyckade.length}/${kontroller.length} kontroller gröna`)
  if (misslyckade.length) {
    console.log('\nAvvikelser:')
    for (const kontroll of misslyckade) console.log(`  ✖ ${kontroll.namn} — ${kontroll.detalj}`)
    process.exitCode = 1
  }
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
