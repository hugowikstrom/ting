import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  arDatum,
  arTid,
  giltigtId,
  initialer,
  lasJson,
  listaJson,
  normaliseraEpost,
  personfarg,
  saneraText,
  serialisera,
  skrivJson,
} from '../../server/lagring.mjs'

async function katalog() {
  return mkdtemp(join(tmpdir(), 'ting-lagring-'))
}

test('skrivJson och lasJson bevarar objekt och ger 0600', async () => {
  const rot = await katalog()
  try {
    const fil = join(rot, 'a', 'b', 'post.json')
    await skrivJson(fil, { id: 'a1', namn: 'Pärm' })
    assert.deepEqual(await lasJson(fil), { id: 'a1', namn: 'Pärm' })
    assert.equal((await stat(fil)).mode & 0o777, 0o600)

    await skrivJson(fil, { id: 'a1', namn: 'Pärm 2' })
    assert.equal((await lasJson(fil)).namn, 'Pärm 2')
    const kvar = (await readdir(join(rot, 'a', 'b'))).filter((namn) => namn.endsWith('.tmp'))
    assert.deepEqual(kvar, [])
  } finally {
    await rm(rot, { recursive: true, force: true })
  }
})

test('lasJson ger standardvärde för saknad och trasig fil', async () => {
  const rot = await katalog()
  try {
    assert.equal(await lasJson(join(rot, 'saknas.json'), 'tom'), 'tom')
    await writeFile(join(rot, 'trasig.json'), '{')
    assert.equal(await lasJson(join(rot, 'trasig.json'), null), null)
  } finally {
    await rm(rot, { recursive: true, force: true })
  }
})

test('listaJson hoppar över trasiga filer och annat än objekt', async () => {
  const rot = await katalog()
  try {
    await skrivJson(join(rot, 'a.json'), { id: 'a' })
    await skrivJson(join(rot, 'b.json'), { id: 'b' })
    await writeFile(join(rot, 'trasig.json'), '{')
    await writeFile(join(rot, 'anteckning.txt'), 'x')
    await writeFile(join(rot, '.dold.json'), '{"id":"dold"}')
    const poster = await listaJson(rot)
    assert.deepEqual(poster.map((post) => post.id).sort(), ['a', 'b'])
  } finally {
    await rm(rot, { recursive: true, force: true })
  }
})

test('listaJson ger tom lista för saknad katalog', async () => {
  assert.deepEqual(await listaJson('/tmp/ting-saknar-helt-xyz'), [])
})

test('serialisera kör operationer per nyckel i ordning', async () => {
  const ordning = []
  await Promise.all([
    serialisera('a', async () => {
      ordning.push('a1-start')
      await new Promise((klar) => setTimeout(klar, 10))
      ordning.push('a1-slut')
    }),
    serialisera('a', async () => {
      ordning.push('a2')
    }),
    serialisera('b', async () => {
      ordning.push('b1')
    }),
  ])
  assert.ok(ordning.indexOf('a1-slut') < ordning.indexOf('a2'))
})

test('serialisera fortsätter efter ett fel', async () => {
  let körd = false
  await assert.rejects(serialisera('x', async () => {
    throw new Error('fel')
  }), /fel/)
  await serialisera('x', async () => {
    körd = true
  })
  assert.equal(körd, true)
})

test('saneraText tar bort kontrolltecken och begränsar längden', () => {
  assert.equal(saneraText('a\u0000b\u0007c'), 'abc')
  assert.equal(saneraText('abcdef', 3), 'abc')
  assert.equal(saneraText('a\r\nb'), 'a\nb')
})

test('validering av e-post, datum, tid och id', () => {
  assert.equal(normaliseraEpost(' Anna@Example.Org '), 'anna@example.org')
  assert.equal(normaliseraEpost('inte-en-adress'), null)
  assert.equal(normaliseraEpost('a@b'), null)

  assert.equal(arDatum('2026-11-05'), true)
  assert.equal(arDatum('2024-02-29'), true)
  assert.equal(arDatum('2023-02-29'), false)
  assert.equal(arDatum('2026-13-01'), false)
  assert.equal(arDatum('5 nov'), false)

  assert.equal(arTid('00:00'), true)
  assert.equal(arTid('23:59'), true)
  assert.equal(arTid('24:00'), false)
  assert.equal(arTid('9:05'), false)

  assert.equal(giltigtId('abc-123'), true)
  assert.equal(giltigtId('../hemlig'), false)
})

test('initialer och personfärg är stabila', () => {
  assert.equal(initialer('Anna Berg'), 'AB')
  assert.equal(initialer('hugo'), 'HU')
  assert.equal(initialer(''), '?')
  assert.equal(personfarg('anna@example.org'), personfarg('anna@example.org'))
  assert.match(personfarg('anna@example.org'), /^#[0-9a-f]{6}$/)
})

test('initialer hoppar över symboler och fristående emoji', () => {
  assert.equal(initialer('🌿 Åsa 🧑‍🎨Öberg'), 'ÅÖ')
  assert.equal(initialer('🐟A\u030asa'), 'ÅS')
  assert.equal(initialer('🎉 123'), '?')
  assert.equal(initialer('李 小龍'), '李小')
})
