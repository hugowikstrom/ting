import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skapaServer } from '../../server/ting.mjs'

const webDir = fileURLToPath(new URL('../../web', import.meta.url))

let server
let bas
let dataDir

before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'ting-ark-'))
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

function skriv(bok, blad, ref, cell) {
  const kopia = structuredClone(bok)
  kopia.blad.find((b) => b.namn === blad).celler[ref] = cell
  return kopia
}

test('skapar, listar, hämtar, sparar och tar bort ett kalkylark', async () => {
  const skapad = await json('/api/ark', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ titel: 'Budget 2027' }),
  })
  assert.equal(skapad.svar.status, 201)
  assert.equal(skapad.data.titel, 'Budget 2027')
  assert.equal(skapad.data.version, 1)
  assert.equal(skapad.data.blad[0].namn, 'Blad1')
  assert.ok(skapad.data.id)

  const lista = await json('/api/ark')
  assert.equal(lista.data.ark.length, 1)
  assert.equal(lista.data.ark[0].id, skapad.data.id)
  assert.equal(lista.data.ark[0].antalBlad, 1)

  const hamtad = await json(`/api/ark/${skapad.data.id}`)
  assert.equal(hamtad.svar.status, 200)
  assert.deepEqual(hamtad.data.blad[0].celler, {})

  const andra = skriv(skapad.data, 'Blad1', 'A1', { v: 'Intäkter', stil: 's1' })
  andra.format = {
    s1: { fet: true, bakgrund: '#fff2cc', farg: '#202124', ram: { topp: true, vanster: true }, ramfarg: '#5f6368' },
  }
  andra.blad[0].villkor = [{
    id: 'v1',
    omrade: 'A1:A1',
    typ: 'storre',
    varde: 0,
    bakgrund: '#fce8e6',
  }]
  andra.blad[0].diagram = [{
    id: 'd1',
    typ: 'stapel',
    titel: 'Test',
    omrade: { start: { rad: 1, kol: 1 }, slut: { rad: 2, kol: 2 } },
  }]
  const sparad = await json(`/api/ark/${skapad.data.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(andra),
  })
  assert.equal(sparad.svar.status, 200)
  assert.equal(sparad.data.version, 2)
  assert.equal(sparad.data.blad[0].celler.A1.v, 'Intäkter')
  assert.deepEqual(sparad.data.format.s1, {
    fet: true,
    bakgrund: '#fff2cc',
    farg: '#202124',
    ram: { topp: true, vanster: true },
    ramfarg: '#5f6368',
  })
  assert.equal(sparad.data.blad[0].villkor.length, 1)
  assert.equal(sparad.data.blad[0].diagram[0].titel, 'Test')

  const paDisk = JSON.parse(
    await readFile(join(dataDir, 'ark', `${skapad.data.id}.json`), 'utf8'),
  )
  assert.equal(paDisk.blad[0].celler.A1.v, 'Intäkter')
  assert.equal(paDisk.version, 2)

  const bort = await fetch(`${bas}/api/ark/${skapad.data.id}`, { method: 'DELETE' })
  assert.equal(bort.status, 204)

  const efter = await json(`/api/ark/${skapad.data.id}`)
  assert.equal(efter.svar.status, 404)
})

test('föråldrad version ger 409 med serverns nyare dokument', async () => {
  const { data: bok } = await json('/api/ark', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ titel: 'Krock' }),
  })

  const forsta = await json(`/api/ark/${bok.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(skriv(bok, 'Blad1', 'A1', { v: 1 })),
  })
  assert.equal(forsta.data.version, 2)

  const andra = await json(`/api/ark/${bok.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(skriv(bok, 'Blad1', 'A1', { v: 2 })),
  })
  assert.equal(andra.svar.status, 409)
  assert.equal(andra.data.aktuell.version, 2)
  assert.equal(andra.data.aktuell.blad[0].celler.A1.v, 1)

  const utanVersion = await json(`/api/ark/${bok.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ blad: bok.blad }),
  })
  assert.equal(utanVersion.svar.status, 400)
})

test('servern äger id, version och okända fält', async () => {
  const { data: bok } = await json('/api/ark', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ titel: 'Sanering', id: 'kapad', version: 99 }),
  })
  assert.notEqual(bok.id, 'kapad')
  assert.equal(bok.version, 1)

  const indata = skriv(bok, 'Blad1', 'a1', {
    v: 5,
    f: '=1+1',
    stil: 's1',
    hemligt: 'x',
  })
  indata.id = 'kapad-igen'
  indata.blad[0].celler['__proto__'] = { v: 1 }
  const sparad = await json(`/api/ark/${bok.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(indata),
  })
  assert.equal(sparad.svar.status, 200)
  assert.equal(sparad.data.id, bok.id)
  assert.deepEqual(sparad.data.blad[0].celler.A1, { v: 5, f: '=1+1', stil: 's1' })
  assert.equal(sparad.data.blad[0].celler.hemligt, undefined)
})

test('ogiltiga id, okända ark och dubbletter avvisas', async () => {
  const okant = await json('/api/ark/finns-inte')
  assert.equal(okant.svar.status, 404)

  const traversal = await json('/api/ark/..%2F..%2Fetc%2Fpasswd')
  assert.equal(traversal.svar.status, 404)

  const { data: bok } = await json('/api/ark', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({}),
  })

  const dubblett = structuredClone(bok)
  dubblett.blad.push(structuredClone(dubblett.blad[0]))
  const svar = await json(`/api/ark/${bok.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(dubblett),
  })
  assert.equal(svar.svar.status, 400)

  const utanBlad = await json(`/api/ark/${bok.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ version: 1, blad: [] }),
  })
  assert.equal(utanBlad.svar.status, 400)
})

test('kalkylark kan laddas ner som xlsx', async () => {
  const { data: bok } = await json('/api/ark', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ titel: 'Export' }),
  })

  const svar = await fetch(`${bas}/api/ark/${bok.id}/xlsx`)
  assert.equal(svar.status, 200)
  assert.match(svar.headers.get('content-type'), /spreadsheetml/)
  const data = Buffer.from(await svar.arrayBuffer())
  assert.equal(data.subarray(0, 2).toString(), 'PK')
  assert.ok(data.length > 1000)
})

test('/ark serverar kalkylarkets skal', async () => {
  const svar = await fetch(`${bas}/ark`)
  assert.equal(svar.status, 200)
  assert.match(svar.headers.get('content-type'), /text\/html/)
  assert.match(await svar.text(), /Kalkylark/)
})

test('för stor arbetsbok avvisas med 413', async () => {
  const stor = 'x'.repeat(8 * 1024 * 1024 + 1)
  const svar = await fetch(`${bas}/api/ark`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: stor,
  })
  assert.equal(svar.status, 413)
})

test('bladnamn över 31 tecken avvisas', async () => {
  const skapad = await json('/api/ark', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ titel: 'Långt namn' }),
  })
  const bok = structuredClone(skapad.data)
  bok.blad[0].namn = 'Ett namn som är alldeles för långt för Excel'
  const svar = await json(`/api/ark/${skapad.data.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(bok),
  })
  assert.equal(svar.svar.status, 400)
  assert.match(svar.data.fel, /31 tecken/)
})

test('samtidiga sparningar ger en 200 och en 409', async () => {
  const skapad = await json('/api/ark', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ titel: 'Kapplöpning' }),
  })
  const a = { ...structuredClone(skapad.data), titel: 'A' }
  const b = { ...structuredClone(skapad.data), titel: 'B' }
  const [svarA, svarB] = await Promise.all([
    fetch(`${bas}/api/ark/${skapad.data.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(a),
    }),
    fetch(`${bas}/api/ark/${skapad.data.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(b),
    }),
  ])
  assert.deepEqual([svarA.status, svarB.status].sort(), [200, 409])

  const påDisk = await json(`/api/ark/${skapad.data.id}`)
  assert.equal(påDisk.svar.status, 200)
  assert.ok(['A', 'B'].includes(påDisk.data.titel))
  assert.equal(påDisk.data.version, 2)
})
