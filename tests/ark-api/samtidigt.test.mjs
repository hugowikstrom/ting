import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as ark from '../../server/ark.mjs'
import { skapaModell } from '../../web/ark/modell.js'

test('cellbyten bevarar övriga celler, kontrollerar version och avvisar hela felaktiga paket', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ting-samtidigt-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const bok = await ark.skapaArk(dir)
  const byt = (version, ...cellbyten) => ark.sparaArk(dir, bok.id, { version, cellbyten })
  const a = { blad: 'Blad1', ref: 'A1', cell: { v: 4 } }
  const b = { ...a, ref: 'B1', cell: { v: 5 } }
  await byt(1, a)
  assert.ok((await byt(1, b)).konflikt)
  assert.deepEqual({ ...(await byt(2, b)).bok.blad[0].celler }, { A1: a.cell, B1: b.cell })
  await assert.rejects(byt(3, { ...a, cell: null }, { ...b, ref: '__proto__' }), { status: 400 })
  assert.equal((await ark.lasArk(dir, bok.id)).blad[0].celler.A1.v, 4)
  assert.deepEqual({ ...(await byt(3, { ...a, cell: null })).bok.blad[0].celler }, { B1: b.cell })
})

test('egna ångra och gör om skyddar även andras ändringar i en äldre inklistring', () => {
  const m = skapaModell(ark.tomArbetsbok())
  m.klistraIn('A1', '1\t2')
  m.skriv('C1', '3')
  m.angra()
  m.taEmotCeller([{ blad: 'Blad1', ref: 'B1', cell: { v: 7 } }])
  m.gorOm()
  assert.equal(m.data.blad[0].celler.C1.v, 3)
  m.angra()
  m.angra()
  assert.deepEqual(m.data.blad[0].celler, { B1: { v: 7 } })
  m.gorOm()
  assert.equal(m.data.blad[0].celler.A1.v, 1)
  m.taEmotCeller([{ blad: 'Blad1', ref: 'C1', cell: { v: 9 } }])
  m.gorOm()
  assert.equal(m.data.blad[0].celler.C1.v, 9)
})

test('markering ägs av ansluten person och gammal stängning påverkar inte ny ström', () => {
  const svar = { write() {}, end() {} }
  const id = 'ark-test'
  const anslut = svar => ark.anslutArkStrom(id, { klientId: 'flik', anvandare: { id: 'a' }, svar })
  anslut(svar)
  anslut({ ...svar })
  ark.kopplaBortArkStrom(id, 'flik', svar)
  const punkt = { rad: 1, kol: 2 }
  const markera = (person, slut) => ark.markeraArk(id, 'flik', person, { blad: 'Blad1', start: punkt, slut })
  assert.equal(markera('b', punkt), false)
  assert.equal(markera('a', {}), false)
  assert.equal(markera('a', punkt), true)
  ark.kopplaBortArkStrom(id, 'flik')
})

test('omräknat formelvärde är ingen ny redigering och nyckelordning saknar betydelse', async () => {
  const { cellskillnader, jämförCeller } = await import('../../web/ark/sammanfoga.js')
  const bas = ark.tomArbetsbok()
  bas.blad[0].celler.B1 = { f: '=A1*3', v: 0 }
  const ny = structuredClone(bas)
  ny.blad[0].celler.B1 = { v: 0, f: '=A1*3' }
  assert.deepEqual(cellskillnader(bas, ny), [])
  ny.blad[0].celler.B1.v = 6
  assert.deepEqual(jämförCeller(bas, bas, cellskillnader(bas, ny)).ändringar, [])
})

test('ångra egen formatering behåller stil som används av en annan cell', () => {
  const m = skapaModell(ark.tomArbetsbok())
  m.sattStil('A1', { fet: true })
  m.taEmotCeller([{ blad: 'Blad1', ref: 'B1', cell: { v: 2, stil: 's1' } }])
  m.angra()
  assert.equal(m.data.format[m.data.blad[0].celler.B1.stil]?.fet, true)
})

test('ändrad fältordning på trådsvar ska inte hindra samredigering', async () => {
  const { cellskillnader } = await import('../../web/ark/sammanfoga.js')
  const bok = ark.tomArbetsbok()
  bok.kommentarer = [{ svarPa: '1', lost: false }]
  assert.deepEqual(cellskillnader(bok, { ...bok, kommentarer: [{ lost: false, svarPa: '1' }] }), [])
})
