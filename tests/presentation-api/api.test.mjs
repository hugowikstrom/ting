import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skapaServer } from '../../server/ting.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))

async function starta() {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-pres-api-'))
  const server = skapaServer({ webDir: join(ROT, 'web'), dataDir })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  const bas = `http://127.0.0.1:${server.address().port}`
  const stäng = async () => {
    await new Promise((klar) => server.close(klar))
    await rm(dataDir, { recursive: true, force: true })
  }
  return { dataDir, bas, stäng }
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

test('skapa, lista, spara och läs presentation', async () => {
  const s = await starta()
  try {
    const skapad = await json(s.bas, '/api/presentationer', jsonInit({ titel: 'Lägesbild' }, 'POST'))
    assert.equal(skapad.svar.status, 201)
    assert.equal(skapad.data.slides.length, 1)
    assert.equal(skapad.data.storlek.bredd, 960)

    const lista = await json(s.bas, '/api/presentationer')
    assert.equal(lista.data.presentationer.length, 1)

    const sparad = await json(s.bas, `/api/presentationer/${skapad.data.id}`, jsonInit({
      version: 1,
      titel: 'Lägesbild Q4',
      storlek: skapad.data.storlek,
      tema: skapad.data.tema,
      slides: [{
        bakgrund: '#ffffff',
        anteckningar: 'Kom ihåg',
        element: [
          { typ: 'text', x: 80, y: 60, bredd: 800, hojd: 120, runs: [{ text: 'Rubrik', storlek: 40, fet: true }] },
          { typ: 'form', form: 'rundad-rektangel', x: 80, y: 220, bredd: 300, hojd: 160 },
        ],
      }],
    }))
    assert.equal(sparad.svar.status, 200)
    assert.equal(sparad.data.version, 2)
    assert.equal(sparad.data.slides[0].element.length, 2)
    assert.equal(sparad.data.slides[0].anteckningar, 'Kom ihåg')

    const läst = await json(s.bas, `/api/presentationer/${skapad.data.id}`)
    assert.equal(läst.data.titel, 'Lägesbild Q4')
    assert.equal(läst.data.slides[0].element[0].typ, 'text')

    const gammal = await json(s.bas, `/api/presentationer/${skapad.data.id}`, jsonInit({
      version: 1,
      titel: 'Gammal',
    }))
    assert.equal(gammal.svar.status, 409)
    assert.equal(gammal.data.aktuell.version, 2)
  } finally {
    await s.stäng()
  }
})

test('presentationen syns i Drive och skapas därifrån', async () => {
  const s = await starta()
  try {
    const skapad = await json(s.bas, '/api/presentationer', jsonInit({ titel: 'Möte' }, 'POST'))
    assert.equal(skapad.svar.status, 201)

    const drive = await json(s.bas, '/api/drive')
    assert.ok(drive.data.objekt.some((post) => post.slag === 'presentation' && post.namn === 'Möte'))

    const frånDrive = await json(s.bas, '/api/drive/skapa', jsonInit({
      typ: 'presentation',
      titel: 'Från Drive',
    }, 'POST'))
    assert.equal(frånDrive.svar.status, 201)
    assert.equal(frånDrive.data.objekt.slag, 'presentation')
    assert.ok(frånDrive.data.innehall.slides.length === 1)

    const bort = await json(s.bas, `/api/presentationer/${skapad.data.id}`, { method: 'DELETE' })
    assert.equal(bort.svar.status, 204)
    const efter = await json(s.bas, '/api/drive')
    assert.ok(!efter.data.objekt.some((post) => post.namn === 'Möte'))
  } finally {
    await s.stäng()
  }
})

test('servern sanerar element och kräver version', async () => {
  const s = await starta()
  try {
    const skapad = await json(s.bas, '/api/presentationer', jsonInit({ titel: 'Sanering' }, 'POST'))
    const utanVersion = await json(s.bas, `/api/presentationer/${skapad.data.id}`, jsonInit({
      slides: [{ element: [{ typ: 'text', runs: [{ text: 'Hej' }] }] }],
    }))
    assert.equal(utanVersion.svar.status, 400)

    const sparad = await json(s.bas, `/api/presentationer/${skapad.data.id}`, jsonInit({
      version: 1,
      slides: [{
        element: [
          { typ: 'text', x: 0, y: 0, bredd: 200, hojd: 100, runs: [{ text: 'ond', lank: { href: 'javascript:alert(1)' } }] },
          { typ: 'script', x: 0, y: 0 },
        ],
      }],
    }))
    assert.equal(sparad.svar.status, 200)
    assert.equal(sparad.data.slides[0].element.length, 1)
    assert.equal(sparad.data.slides[0].element[0].runs[0].lank, undefined)
  } finally {
    await s.stäng()
  }
})

test('en presentation över 2 MiB kan sparas', async () => {
  const s = await starta()
  try {
    const skapad = await json(s.bas, '/api/presentationer', jsonInit({ titel: 'Stor' }, 'POST'))
    const sparat = await json(s.bas, `/api/presentationer/${skapad.data.id}`, jsonInit({
      version: 1,
      titel: 'Stor',
      fyllning: 'x'.repeat(2_200_000),
    }))
    assert.equal(sparat.svar.status, 200)
  } finally {
    await s.stäng()
  }
})
