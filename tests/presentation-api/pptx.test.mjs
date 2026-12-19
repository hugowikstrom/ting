import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skapaServer } from '../../server/ting.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))

async function starta() {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-pptx-api-'))
  const server = skapaServer({ webDir: join(ROT, 'web'), dataDir })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  const bas = `http://127.0.0.1:${server.address().port}`
  const stäng = async () => {
    await new Promise((klar) => server.close(klar))
    await rm(dataDir, { recursive: true, force: true })
  }
  return { dataDir, bas, stäng }
}

test('pptx-import, bild i Drive och export', async () => {
  const s = await starta()
  try {
    const buffer = await readFile(join(ROT, 'tests/fixtures/pptx/bild.pptx'))
    const importerad = await fetch(`${s.bas}/api/presentationer/import?namn=Importerad.pptx`, {
      method: 'POST',
      body: buffer,
    })
    assert.equal(importerad.status, 201)
    const presentation = await importerad.json()
    assert.equal(presentation.slides.length, 1)
    const bild = presentation.slides[0].element.find((element) => element.typ === 'bild')
    assert.ok(bild)
    const bildSvar = await fetch(`${s.bas}/api/drive/objekt/${bild.fil}/innehall`)
    assert.equal(bildSvar.status, 200)
    assert.equal((await bildSvar.arrayBuffer()).byteLength, (await readFile(join(ROT, 'tests/fixtures/bild.png'))).length)

    const exporterad = await fetch(`${s.bas}/api/presentationer/${presentation.id}/pptx`)
    assert.equal(exporterad.status, 200)
    assert.match(exporterad.headers.get('content-type'), /presentationml\.presentation/)
    const ut = Buffer.from(await exporterad.arrayBuffer())
    assert.ok(ut.length > 1000)

    const head = await fetch(`${s.bas}/api/presentationer/${presentation.id}/pptx`, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(head.headers.get('content-length'), String(ut.length))

    const igen = await fetch(`${s.bas}/api/presentationer/import?namn=Igen.pptx`, {
      method: 'POST',
      body: ut,
    })
    assert.equal(igen.status, 201)
    const presentation2 = await igen.json()
    assert.ok(presentation2.slides[0].element.some((element) => element.typ === 'bild'))
  } finally {
    await s.stäng()
  }
})

test('tabell och anteckningar följer med genom import och export', async () => {
  const s = await starta()
  try {
    const buffer = await readFile(join(ROT, 'tests/fixtures/pptx/anteckningar.pptx'))
    const presentation = await (await fetch(`${s.bas}/api/presentationer/import?namn=Anteckningar.pptx`, {
      method: 'POST',
      body: buffer,
    })).json()
    assert.match(presentation.slides[0].anteckningar, /Impress/)

    const tabellBuffer = await readFile(join(ROT, 'tests/fixtures/pptx/tabell.pptx'))
    const tabellPresentation = await (await fetch(`${s.bas}/api/presentationer/import?namn=Tabell.pptx`, {
      method: 'POST',
      body: tabellBuffer,
    })).json()
    const tabell = tabellPresentation.slides[0].element.find((element) => element.typ === 'tabell')
    assert.equal(tabell.rader[0][0].text, 'Namn')
  } finally {
    await s.stäng()
  }
})

test('trasig pptx ger 400 och okänd export 404', async () => {
  const s = await starta()
  try {
    const trasig = await fetch(`${s.bas}/api/presentationer/import?namn=trasig.pptx`, {
      method: 'POST',
      body: Buffer.from('inte en pptx'),
    })
    assert.equal(trasig.status, 400)
    assert.match((await trasig.json()).fel, /Kunde inte läsa filen/)

    const saknas = await fetch(`${s.bas}/api/presentationer/00000000-0000-4000-8000-000000000000/pptx`)
    assert.equal(saknas.status, 404)
  } finally {
    await s.stäng()
  }
})
