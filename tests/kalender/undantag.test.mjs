import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { skapaHändelse, sparaHändelse, taBortHändelse, listaHändelser } from '../../server/kalender.mjs'

test('En annan fliks ändringar skyddas även vid borttagning', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'kalender-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const post = await skapaHändelse(dir, { titel: 'Möte', startDatum: '2026-03-22' })
  await sparaHändelse(dir, post.id, { version: 1, titel: 'Nytt' })
  await assert.rejects(taBortHändelse(dir, post.id, 1), { status: 409 })
  assert.equal((await listaHändelser(dir))[0].titel, 'Nytt')
  assert.ok(await taBortHändelse(dir, post.id, 2))
})

test('Ett undantag följer serien även efter namnbyte och över sommartidsgränsen', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'kalender-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const post = await skapaHändelse(dir, {
    titel: 'Möte', startDatum: '2026-03-22', upprepning: { typ: 'vecka' },
  })
  await sparaHändelse(dir, post.id, { version: 1, undantag: ['2026-03-29'] })
  await sparaHändelse(dir, post.id, { version: 2, titel: 'Nytt' })
  const lista = await listaHändelser(dir, { fran: '2026-03-22', till: '2026-04-05' })
  assert.deepEqual(lista.map(h => h.startDatum), ['2026-03-22', '2026-04-05'])
  await assert.rejects(sparaHändelse(dir, post.id, { version: 3, undantag: ['fel'] }), { status: 400 })
})
