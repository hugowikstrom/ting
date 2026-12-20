import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { skapaRum, anslutRum, kopplaBort, aktivaDeltagare } from '../../server/moten.mjs'

test('väntrummet gäller tills värdens sista flik lämnar', async (t) => {
  const mapp = await mkdtemp(join(tmpdir(), 'ting-vantrum-'))
  t.after(() => rm(mapp, { recursive: true, force: true }))
  const { id } = await skapaRum(mapp, { skapadAv: 'hugo' })
  for (const [klientId, konto] of [['ett', 'hugo'], ['tva', 'hugo'], ['tre', 'anna']]) {
    await anslutRum(mapp, id, { klientId, anvandare: { id: konto }, svar: { write() {} } })
    t.after(() => kopplaBort(id, klientId))
  }
  const närvarande = () => aktivaDeltagare(id).map(post => post.id)
  assert.deepEqual(närvarande(), ['ett', 'tva'])
  kopplaBort(id, 'ett')
  assert.deepEqual(närvarande(), ['tva'])
  kopplaBort(id, 'tva')
  assert.deepEqual(närvarande(), ['tre'])
})
