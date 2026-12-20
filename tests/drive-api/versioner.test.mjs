// Versionshistorik för uppladdade filer: ny version, lista, äldre innehåll,
// återställning, gallring, kvot och läsbarhet för objekt från före funktionen.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skapaServer } from '../../server/ting.mjs'
import { MAX_VERSIONER } from '../../server/drive.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))

async function starta({ drive = {}, dataDir: befintlig = null } = {}) {
  const dataDir = befintlig ?? await mkdtemp(join(tmpdir(), 'ting-drive-versioner-'))
  const server = skapaServer({ webDir: join(ROT, 'web'), dataDir, drive })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  const bas = `http://127.0.0.1:${server.address().port}`
  const stäng = async () => {
    await new Promise((klar) => server.close(klar))
    if (!befintlig) await rm(dataDir, { recursive: true, force: true })
  }
  return { dataDir, bas, stäng }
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

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])

test('ny version, lista, äldre innehåll och återställning', async () => {
  const s = await starta()
  try {
    const fil = (await json(s.bas, '/api/drive/filer?namn=avtal.txt', { method: 'POST', body: 'första' })).data
    const url = `/api/drive/objekt/${fil.id}`

    const start = await json(s.bas, `${url}/versioner`)
    assert.equal(start.svar.status, 200)
    assert.deepEqual(start.data.versioner.map((v) => [v.nr, v.aktuell]), [[1, true]])

    const andra = await json(s.bas, `${url}/versioner`, { method: 'POST', body: 'andra utkastet' })
    assert.equal(andra.svar.status, 201)
    assert.equal(andra.data.objekt.namn, 'avtal.txt')
    assert.equal(andra.data.objekt.storlek, 14)
    assert.equal(andra.data.objekt.version, fil.version + 1)
    await json(s.bas, `${url}/versioner`, { method: 'POST', body: PNG })

    const lista = await json(s.bas, `${url}/versioner`)
    assert.deepEqual(lista.data.versioner.map((v) => [v.nr, v.aktuell, v.storlek]), [
      [3, true, 12], [2, false, 14], [1, false, 7],
    ])
    assert.equal(lista.data.versioner[0].mime, 'image/png')

    // Aktuellt innehåll är det senaste; äldre hämtas som bilaga med eget namn.
    const nu = await fetch(`${s.bas}${url}/innehall`)
    assert.equal(nu.headers.get('content-type'), 'image/png')
    const gammal = await fetch(`${s.bas}${url}/versioner/1/innehall`)
    assert.equal(await gammal.text(), 'första')
    assert.match(gammal.headers.get('content-disposition'), /^attachment; filename="avtal \(version 1\)\.txt"/)
    assert.equal((await fetch(`${s.bas}${url}/versioner/3/innehall`)).status, 200)
    for (const nr of ['4', '0', '999999999']) {
      assert.equal((await fetch(`${s.bas}${url}/versioner/${nr}/innehall`)).status, 404, nr)
    }
    for (const nr of ['1e0', '-1', '..%2F1', 'abc']) {
      assert.equal((await fetch(`${s.bas}${url}/versioner/${nr}/innehall`)).status, 404, nr)
    }

    // Kvoten räknar alla versioner.
    assert.equal((await json(s.bas, '/api/drive/kvot')).data.använt, 7 + 14 + 12)

    const åter = await json(s.bas, `${url}/versioner/1/aterstall`, { method: 'POST' })
    assert.equal(åter.svar.status, 200)
    assert.deepEqual(åter.data.versioner.map((v) => [v.nr, v.aktuell, v.storlek]), [
      [4, true, 7], [3, false, 12], [2, false, 14],
    ])
    assert.equal(await (await fetch(`${s.bas}${url}/innehall`)).text(), 'första')
    assert.equal((await json(s.bas, url)).data.mime, 'text/plain; charset=utf-8')
    assert.equal((await json(s.bas, '/api/drive/kvot')).data.använt, 7 + 14 + 12)
    assert.equal((await json(s.bas, `${url}/versioner/1/aterstall`, { method: 'POST' })).svar.status, 404)
    assert.equal((await json(s.bas, `${url}/versioner/4/aterstall`, { method: 'POST' })).svar.status, 404)

    // Delningslänken följer alltid aktuell version.
    const token = (await json(s.bas, `${url}/dela/lank`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
    })).data.objekt.delning.lank.token
    assert.equal(await (await fetch(`${s.bas}/api/dela/${token}/innehall`)).text(), 'första')
    assert.equal((await fetch(`${s.bas}/api/dela/${token}/versioner`)).status, 404)

    // Permanent radering tar alla versioners innehåll.
    await json(s.bas, url, { method: 'DELETE' })
    assert.equal((await json(s.bas, `${url}/versioner`)).svar.status, 404)
    await json(s.bas, `${url}/permanent`, { method: 'DELETE' })
    assert.deepEqual(await readdir(join(s.dataDir, 'drive', 'innehall')), [])
    assert.equal((await json(s.bas, '/api/drive/kvot')).data.använt, 0)
  } finally {
    await s.stäng()
  }
})

test('bara uppladdade filer har versioner, och gränserna gäller', async () => {
  const s = await starta({ drive: { filTak: 20, tak: 30 } })
  try {
    const mapp = (await json(s.bas, '/api/drive/mappar', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"namn":"M"}',
    })).data
    assert.equal((await json(s.bas, `/api/drive/objekt/${mapp.id}/versioner`)).svar.status, 409)
    assert.equal((await json(s.bas, `/api/drive/objekt/${mapp.id}/versioner`, { method: 'POST', body: 'x' })).svar.status, 409)

    const fil = (await json(s.bas, '/api/drive/filer?namn=a.txt', { method: 'POST', body: '1234567890' })).data
    const url = `/api/drive/objekt/${fil.id}/versioner`
    assert.equal((await json(s.bas, url, { method: 'POST', body: '' })).svar.status, 400)
    assert.equal((await json(s.bas, url, { method: 'POST', body: 'x'.repeat(21) })).svar.status, 413)
    assert.equal((await json(s.bas, url, { method: 'POST', body: 'x'.repeat(15) })).svar.status, 201)
    assert.equal((await json(s.bas, url, { method: 'POST', body: 'x'.repeat(10) })).svar.status, 507)
    assert.equal((await json(s.bas, url, { method: 'PUT', body: 'x' })).svar.status, 405)
    assert.equal((await readdir(join(s.dataDir, 'drive', 'innehall'))).length, 2, 'avvisade versioner lämnar inget kvar')
  } finally {
    await s.stäng()
  }
})

test('äldsta versionen gallras och historiken överlever omstart', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-drive-versioner-omstart-'))
  let s = await starta({ dataDir })
  let fil
  try {
    fil = (await json(s.bas, '/api/drive/filer?namn=logg.txt', { method: 'POST', body: 'v1' })).data
    for (let n = 2; n <= MAX_VERSIONER + 3; n += 1) {
      await json(s.bas, `/api/drive/objekt/${fil.id}/versioner`, { method: 'POST', body: `v${n}` })
    }
    const lista = (await json(s.bas, `/api/drive/objekt/${fil.id}/versioner`)).data.versioner
    assert.equal(lista.length, MAX_VERSIONER + 1)
    assert.equal(lista[0].nr, MAX_VERSIONER + 3)
    assert.equal(lista.at(-1).nr, 3)
    assert.equal((await readdir(join(dataDir, 'drive', 'innehall'))).length, MAX_VERSIONER + 1)
  } finally {
    await s.stäng()
  }

  s = await starta({ dataDir })
  try {
    const lista = (await json(s.bas, `/api/drive/objekt/${fil.id}/versioner`)).data.versioner
    assert.equal(lista.length, MAX_VERSIONER + 1)
    assert.equal(await (await fetch(`${s.bas}/api/drive/objekt/${fil.id}/versioner/3/innehall`)).text(), 'v3')
    const kvot = (await json(s.bas, '/api/drive/kvot')).data
    assert.equal(kvot.använt, lista.reduce((summa, v) => summa + v.storlek, 0))
  } finally {
    await s.stäng()
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('ett objekt sparat före versionshistoriken läses som version 1', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-drive-versioner-gammal-'))
  let s = await starta({ dataDir })
  let fil
  try {
    fil = (await json(s.bas, '/api/drive/filer?namn=gammal.txt', { method: 'POST', body: 'äldre data' })).data
  } finally {
    await s.stäng()
  }
  // Så såg objektfilen ut före funktionen: inga versionsfält alls.
  const väg = join(dataDir, 'drive', 'objekt', `${fil.id}.json`)
  const rå = JSON.parse(await readFile(väg, 'utf8'))
  for (const fält of ['versioner', 'versionsnr', 'innehallSparat']) assert.ok(!(fält in rå), fält)
  await writeFile(väg, JSON.stringify(rå))

  s = await starta({ dataDir })
  try {
    const lista = await json(s.bas, `/api/drive/objekt/${fil.id}/versioner`)
    assert.deepEqual(lista.data.versioner.map((v) => [v.nr, v.aktuell, v.sparad]), [[1, true, fil.skapad]])
    const ny = await json(s.bas, `/api/drive/objekt/${fil.id}/versioner`, { method: 'POST', body: 'ny' })
    assert.deepEqual(ny.data.versioner.map((v) => v.nr), [2, 1])
    assert.equal(await (await fetch(`${s.bas}/api/drive/objekt/${fil.id}/versioner/1/innehall`)).text(), 'äldre data')
  } finally {
    await s.stäng()
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('en ny version av en importerad fil öppnas som ett nytt ting-dokument', async () => {
  const s = await starta()
  try {
    const xlsx = await readFile(join(ROT, 'tests', 'fixtures', 'xlsx', 'grund.xlsx'))
    const annan = await readFile(join(ROT, 'tests', 'fixtures', 'xlsx', 'två_blad.xlsx'))
    const fil = (await json(s.bas, '/api/drive/filer?namn=bok.xlsx', { method: 'POST', body: xlsx })).data
    const första = (await json(s.bas, `/api/drive/objekt/${fil.id}/oppna`, { method: 'POST' })).data
    await json(s.bas, `/api/drive/objekt/${fil.id}/versioner`, { method: 'POST', body: annan })
    const andra = (await json(s.bas, `/api/drive/objekt/${fil.id}/oppna`, { method: 'POST' })).data
    assert.notEqual(andra.innehall.id, första.innehall.id)
    assert.equal(andra.innehall.blad.length, 2)
  } finally {
    await s.stäng()
  }
})
