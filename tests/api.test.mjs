import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { get } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skapaServer } from '../server/ting.mjs'

const webDir = fileURLToPath(new URL('../web', import.meta.url))

let server
let bas
let dataDir

before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'ting-'))
  server = skapaServer({ webDir, dataDir })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  bas = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  server.closeAllConnections()
  await new Promise((klar) => server.close(klar))
  await rm(dataDir, { recursive: true, force: true })
})

async function json(stig, valjanden) {
  const svar = await fetch(`${bas}${stig}`, valjanden)
  return { svar, data: svar.status === 204 ? null : await svar.json() }
}

test('skapar, listar, sparar och tar bort ett dokument', async () => {
  const skapad = await json('/api/dokument', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ titel: 'Första' }),
  })
  assert.equal(skapad.svar.status, 201)
  assert.ok(skapad.data.id)
  assert.equal(skapad.data.titel, 'Första')
  assert.equal(skapad.data.text, undefined)
  assert.equal(skapad.data.block.length, 1)

  const lista = await json('/api/dokument')
  assert.equal(lista.data.dokument.length, 1)
  assert.equal(lista.data.dokument[0].id, skapad.data.id)

  const sparad = await json(`/api/dokument/${skapad.data.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      version: 1,
      titel: 'Första',
      block: [{ typ: 'stycke', runs: [{ text: 'Hej, ting.' }] }],
    }),
  })
  assert.equal(sparad.svar.status, 200)
  assert.equal(sparad.data.block[0].runs[0].text, 'Hej, ting.')

  const last = await json(`/api/dokument/${skapad.data.id}`)
  assert.equal(last.data.block[0].runs[0].text, 'Hej, ting.')
  assert.equal(last.data.version, 2)

  const bort = await fetch(`${bas}/api/dokument/${skapad.data.id}`, {
    method: 'DELETE',
  })
  assert.equal(bort.status, 204)

  const efter = await json(`/api/dokument/${skapad.data.id}`)
  assert.equal(efter.svar.status, 404)
})

test('ohämtat dokument ger 404 och ogiltiga id avvisas', async () => {
  const okant = await json('/api/dokument/finns-inte')
  assert.equal(okant.svar.status, 404)

  const traversal = await json('/api/dokument/..%2F..%2Fetc%2Fpasswd')
  assert.equal(traversal.svar.status, 404)
})

test('statiska filer serveras med säkerhetshuvuden', async () => {
  const svar = await fetch(`${bas}/`)
  assert.equal(svar.status, 200)
  assert.match(svar.headers.get('content-security-policy'), /default-src 'self'/)
  assert.equal(svar.headers.get('x-content-type-options'), 'nosniff')
  assert.match(await svar.text(), /ting/)
})

for (const stig of ['/', '/lokalt']) {
  test(`samma skydd för sida och omdirigering ${stig}`, async () => {
    const svar = await fetch(bas + stig, { redirect: 'manual' })
    assert.equal(svar.headers.get('referrer-policy'), 'same-origin')
    assert.equal(svar.headers.get('cross-origin-opener-policy'), 'same-origin')
    assert.equal(svar.headers.get('cross-origin-resource-policy'), 'same-origin')
    assert.equal(svar.headers.get('content-security-policy-report-only'), "require-trusted-types-for 'script'")
  })
}

test('statiska filer utanför web/ nås inte', async () => {
  const svar = await fetch(`${bas}/..%2Fserver%2Findex.mjs`)
  assert.equal(svar.status, 404)
})

test('filmen serveras med video/mp4 och byte-intervall', async () => {
  const del = await fetch(`${bas}/filmer/ting-sheets-calc.mp4`, {
    headers: { range: 'bytes=0-99' },
  })
  assert.equal(del.status, 206)
  assert.match(del.headers.get('content-type'), /video\/mp4/)
  assert.match(del.headers.get('content-range'), /^bytes 0-99\/\d+$/)
  const bitar = Buffer.from(await del.arrayBuffer())
  assert.equal(bitar.length, 100)

  const hel = await fetch(`${bas}/filmer/ting-sheets-calc.mp4`, { method: 'HEAD' })
  assert.equal(hel.status, 200)
  assert.equal(hel.headers.get('accept-ranges'), 'bytes')
})

test('ogiltig JSON ger 400', async () => {
  const svar = await fetch(`${bas}/api/dokument`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{ inte json',
  })
  assert.equal(svar.status, 400)
})

test('för stor förfrågan avvisas med 413', async () => {
  const svar = await fetch(`${bas}/api/dokument`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: 'x'.repeat(32 * 1024 * 1024 + 1),
  })
  assert.equal(svar.status, 413)
})

test('lokala sökvägar når aldrig serverns dokument, även utan inloggningskrav', async () => {
  // Skicka den råa sökvägen så att klienten inte normaliserar den först.
  for (const path of ['/lokalt/api/dokument', '/lokalt/../api/dokument',
    '/lokalt/%2e%2e/api/dokument', '/lokalt/..%2fapi/dokument', '/lokalt/data/dokument']) {
    const status = await new Promise((klar, fel) => {
      get(bas, { path }, svar => {
        svar.resume()
        klar(svar.statusCode)
      }).on('error', fel)
    })
    assert.equal(status, 404, path)
  }
  assert.equal((await fetch(bas + '/lokalt/api/dokument', { method:'POST' })).status, 405)
})
