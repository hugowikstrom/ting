import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skapaServer } from '../../server/ting.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))

async function starta() {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-docx-api-'))
  const server = skapaServer({ webDir: join(ROT, 'web'), dataDir })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  const bas = `http://127.0.0.1:${server.address().port}`
  const stäng = async () => {
    await new Promise((klar) => server.close(klar))
    await rm(dataDir, { recursive: true, force: true })
  }
  return { dataDir, bas, stäng }
}

test('docx-import skapar dokument, bild i Drive och export', async () => {
  const s = await starta()
  try {
    const buffer = await readFile(join(ROT, 'tests/fixtures/docx/lista_tabell_bild.docx'))
    const importerad = await fetch(`${s.bas}/api/dokument/import?namn=Importerad.docx`, {
      method: 'POST',
      body: buffer,
    })
    assert.equal(importerad.status, 201)
    const dok = await importerad.json()
    assert.equal(dok.titel, 'Importerad.docx')
    assert.ok(dok.block.some((block) => block.typ === 'tabell'))
    assert.ok(dok.block.some((block) => block.typ === 'bild'))
    assert.ok(dok.block.some((block) => block.typ === 'lista'))

    const bild = dok.block.find((block) => block.typ === 'bild')
    const bildSvar = await fetch(`${s.bas}/api/drive/objekt/${bild.fil}/innehall`)
    assert.equal(bildSvar.status, 200)
    assert.equal(bildSvar.headers.get('content-type'), 'image/png')
    assert.equal((await bildSvar.arrayBuffer()).byteLength, 316)

    const exporterad = await fetch(`${s.bas}/api/dokument/${dok.id}/docx`)
    assert.equal(exporterad.status, 200)
    assert.match(
      exporterad.headers.get('content-type'),
      /wordprocessingml\.document/,
    )
    const ut = Buffer.from(await exporterad.arrayBuffer())
    assert.ok(ut.length > 1000)

    const head = await fetch(`${s.bas}/api/dokument/${dok.id}/docx`, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(head.headers.get('content-length'), String(ut.length))

    const igen = await fetch(`${s.bas}/api/dokument/import?namn=Igen.docx`, {
      method: 'POST',
      body: ut,
    })
    assert.equal(igen.status, 201)
    const dok2 = await igen.json()
    assert.ok(dok2.block.some((block) => block.typ === 'bild'))
    assert.ok(dok2.block.some((block) => block.typ === 'tabell'))
    const bild2 = dok2.block.find((block) => block.typ === 'bild')
    assert.notEqual(bild2.fil, bild.fil, 'bilden får en ny Drive-referens')
    const svar2 = await fetch(`${s.bas}/api/drive/objekt/${bild2.fil}/innehall`)
    assert.equal(svar2.status, 200)
    await svar2.arrayBuffer()
  } finally {
    await s.stäng()
  }
})

test('trasig docx och okänt dokument ger tydliga fel', async () => {
  const s = await starta()
  try {
    const trasig = await fetch(`${s.bas}/api/dokument/import?namn=trasig.docx`, {
      method: 'POST',
      body: Buffer.from('inte en docx'),
    })
    assert.equal(trasig.status, 400)
    assert.match((await trasig.json()).fel, /Kunde inte läsa filen/)

    const saknas = await fetch(`${s.bas}/api/dokument/00000000-0000-4000-8000-000000000000/docx`)
    assert.equal(saknas.status, 404)
  } finally {
    await s.stäng()
  }
})
