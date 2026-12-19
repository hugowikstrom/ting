import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skapaServer } from '../../server/ting.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))

async function starta(dataDir = null) {
  const katalog = dataDir ?? await mkdtemp(join(tmpdir(), 'ting-dok-api-'))
  const server = skapaServer({ webDir: join(ROT, 'web'), dataDir: katalog })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  const bas = `http://127.0.0.1:${server.address().port}`
  const stäng = async () => {
    await new Promise((klar) => server.close(klar))
    if (!dataDir) await rm(katalog, { recursive: true, force: true })
  }
  return { dataDir: katalog, bas, stäng }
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

test('skapa, lista, läs och spara dokument', async () => {
  const s = await starta()
  try {
    const skapat = await json(s.bas, '/api/dokument', jsonInit({ titel: 'Möte' }, 'POST'))
    assert.equal(skapat.svar.status, 201)
    assert.equal(skapat.data.version, 1)
    assert.equal(skapat.data.block.length, 1)

    const lista = await json(s.bas, '/api/dokument')
    assert.equal(lista.data.dokument.length, 1)
    assert.equal(lista.data.dokument[0].titel, 'Möte')

    const läst = await json(s.bas, `/api/dokument/${skapat.data.id}`)
    assert.equal(läst.svar.status, 200)
    assert.equal(läst.data.typ, 'dokument')

    const sparat = await json(s.bas, `/api/dokument/${skapat.data.id}`, jsonInit({
      version: 1,
      titel: 'Möte 2',
      block: [
        { typ: 'rubrik', niva: 1, runs: [{ text: 'Rubrik' }] },
        { typ: 'stycke', runs: [{ text: 'Brödtext', fet: true }] },
      ],
    }))
    assert.equal(sparat.svar.status, 200)
    assert.equal(sparat.data.version, 2)
    assert.equal(sparat.data.block.length, 2)
    assert.equal(sparat.data.block[1].runs[0].fet, true)

    const konflikt = await json(s.bas, `/api/dokument/${skapat.data.id}`, jsonInit({
      version: 1,
      titel: 'Gammal',
    }))
    assert.equal(konflikt.svar.status, 409)
    assert.equal(konflikt.data.aktuell.version, 2)
  } finally {
    await s.stäng()
  }
})

test('servern sanerar farliga länkar och okända block', async () => {
  const s = await starta()
  try {
    const skapat = await json(s.bas, '/api/dokument', jsonInit({ titel: 'Sanering' }, 'POST'))
    const sparat = await json(s.bas, `/api/dokument/${skapat.data.id}`, jsonInit({
      version: 1,
      block: [
        { typ: 'stycke', runs: [
          { text: 'ond', lank: { href: 'javascript:alert(1)' } },
          { text: 'god', lank: { href: 'https://example.com' } },
        ] },
        { typ: 'script', runs: [{ text: 'bort' }] },
      ],
    }))
    assert.equal(sparat.svar.status, 200)
    assert.equal(sparat.data.block.length, 1)
    assert.equal(sparat.data.block[0].runs[0].lank, undefined)
    assert.equal(sparat.data.block[0].runs[1].lank.href, 'https://example.com')
  } finally {
    await s.stäng()
  }
})

test('legacy-dokument läses som stycken och skrivs i nya formen', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-dok-api-legacy-'))
  const id = '68053c5d-109d-4737-865c-73ffe9b2c39b'
  await mkdir(join(dataDir, 'dokument'), { recursive: true })
  await writeFile(join(dataDir, 'dokument', `${id}.json`), JSON.stringify({
    id,
    titel: 'Gammalt',
    text: 'Rad ett\nRad två',
    skapad: '2026-01-01T00:00:00.000Z',
    andrad: '2026-01-01T00:00:00.000Z',
  }))

  const s = await starta(dataDir)
  try {
    const läst = await json(s.bas, `/api/dokument/${id}`)
    assert.equal(läst.data.block.length, 2)
    assert.equal(läst.data.text, undefined)

    const sparat = await json(s.bas, `/api/dokument/${id}`, jsonInit({
      version: 1,
      block: läst.data.block,
    }))
    assert.equal(sparat.svar.status, 200)
    assert.equal(sparat.data.version, 2)
  } finally {
    await s.stäng()
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('samtidiga sparningar ger en 200 och en 409', async () => {
  const s = await starta()
  try {
    const skapat = await json(s.bas, '/api/dokument', jsonInit({ titel: 'K' }, 'POST'))
    const url = `/api/dokument/${skapat.data.id}`
    const [a, b] = await Promise.all([
      json(s.bas, url, jsonInit({ version: 1, titel: 'A' })),
      json(s.bas, url, jsonInit({ version: 1, titel: 'B' })),
    ])
    assert.deepEqual([a.svar.status, b.svar.status].sort(), [200, 409])
  } finally {
    await s.stäng()
  }
})

test('ett dokument över 2 MiB kan sparas', async () => {
  const s = await starta()
  try {
    const skapat = await json(s.bas, '/api/dokument', jsonInit({ titel: 'Stort' }, 'POST'))
    const runs = Array.from({ length: 23 }, () => ({ text: 'x'.repeat(100_000) }))
    const sparat = await json(s.bas, `/api/dokument/${skapat.data.id}`, jsonInit({
      version: 1,
      titel: 'Stort',
      block: [{ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs }],
    }))
    assert.equal(sparat.svar.status, 200)
    assert.equal(
      sparat.data.block[0].runs.reduce((summa, run) => summa + run.text.length, 0),
      2_300_000,
    )
  } finally {
    await s.stäng()
  }
})

test('ett dokument över 32 MiB avvisas med 413', async () => {
  const s = await starta()
  try {
    const skapat = await json(s.bas, '/api/dokument', jsonInit({ titel: 'För stort' }, 'POST'))
    const text = 'x'.repeat(32 * 1024 * 1024 + 1)
    const sparat = await json(s.bas, `/api/dokument/${skapat.data.id}`, jsonInit({
      version: 1,
      titel: 'För stort',
      block: [{ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [{ text }] }],
    }))
    assert.equal(sparat.svar.status, 413)
  } finally {
    await s.stäng()
  }
})

test('kommentarer saneras och sparas med dokumentet', async () => {
  const s = await starta()
  try {
    const skapat = await json(s.bas, '/api/dokument', jsonInit({ titel: 'K' }, 'POST'))
    const sparat = await json(s.bas, `/api/dokument/${skapat.data.id}`, jsonInit({
      version: 1,
      titel: 'K',
      kommentarer: [
        {
          id: 'inte-ett-uuid',
          text: '  Granska det här  ',
          skapad: 'inte-ett-datum',
          forfattare: 'hugo',
          lost: true,
          mal: {
            blockIndex: 0,
            start: 0,
            slut: 7,
            'on-click': 'alert(1)',
            djup: { x: 1 },
            lang: 'x'.repeat(600),
          },
        },
        { text: '   ' },
        null,
      ],
    }))
    assert.equal(sparat.svar.status, 200)
    assert.equal(sparat.data.kommentarer.length, 1)
    const post = sparat.data.kommentarer[0]
    assert.equal(post.text, 'Granska det här')
    assert.notEqual(post.id, 'inte-ett-uuid')
    assert.match(post.id, /^[0-9a-f-]{36}$/)
    assert.equal(post.lost, true)
    assert.deepEqual(post.mal, { blockIndex: 0, start: 0, slut: 7 })

    const läst = await json(s.bas, `/api/dokument/${skapat.data.id}`)
    assert.equal(läst.data.kommentarer.length, 1)
    assert.equal(läst.data.kommentarer[0].text, 'Granska det här')
  } finally {
    await s.stäng()
  }
})
