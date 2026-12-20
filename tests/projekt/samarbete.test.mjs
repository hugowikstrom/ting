import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skillnad, tillämpa } from '../../web/projekt/samarbete.js'

const uppgifter = ['a', 'b'].map(id => ({
  id, titel: id, start: '2026-12-20', slut: '2026-12-22', beroenden: [],
}))
const plan = { uppgifter, kommentarer: [], faser: [] }
const min = structuredClone(plan)
min.uppgifter[0].start = '2026-12-21'

test('egna ändringar kan spelas fram och tillbaka mot en nyare plan', () => {
  const annan = structuredClone(plan)
  annan.uppgifter[1].titel = 'Åsa'
  const steg = skillnad(plan, min)
  const ny = tillämpa(annan, steg).plan
  assert.deepEqual(ny.uppgifter, [min.uppgifter[0], annan.uppgifter[1]])
  assert.deepEqual(tillämpa(ny, steg, true).plan, annan)
  assert.deepEqual(tillämpa(ny, steg).plan, ny)
  ny.uppgifter[0].titel = 'Östen'
  assert.match(tillämpa(ny, steg, true).fel, /Båda/)
  assert.match(tillämpa(ny, steg).fel, /Båda/)
})

test('borttagning och korsande beroenden ger begriplig konflikt', () => {
  const annan = structuredClone(plan)
  annan.uppgifter[0].beroenden = ['b']
  const lokal = structuredClone(plan)
  lokal.uppgifter[1].beroenden = ['a']
  assert.match(tillämpa(annan, skillnad(plan, lokal)).fel, /cirkel/)
  lokal.uppgifter.pop()
  assert.match(tillämpa(annan, skillnad(plan, lokal)).fel, /tagits bort/)
  assert.deepEqual(tillämpa(lokal, skillnad(plan, lokal), true).plan, plan)
})

test('den egna nya uppgiften kan ångras efter serverns normalisering', async () => {
  const { skapaModell } = await import('../../web/projekt/modell.js')
  const { saneraProjekt } = await import('../../server/projekt.mjs')
  const modell = skapaModell({ titel: 'Nytt' })
  const före = structuredClone(modell.data())
  modell.läggTillUppgift({ titel: 'Å', start: '2026-12-20', slut: '2026-12-20' })
  const steg = skillnad(före, modell.data(), true)
  const sparat = await saneraProjekt(null, modell.data())
  assert.deepEqual(tillämpa(sparat, steg, true).plan?.uppgifter, [])
})

test('två samtidiga kommentarer över gränsen ger konflikt före trunkering', () => {
  const bas = { ...plan, kommentarer: Array.from({ length: 199 }, (_, i) => ({ id: String(i) })) }
  const ny = id => ({ ...bas, kommentarer: [...bas.kommentarer, { id }] })
  assert.match(tillämpa(ny('b'), skillnad(bas, ny('a'))).fel, /200/)
})

test('markering kräver egen anslutning och försvinner med fliken', async () => {
  const { anslutProjektStrom, kopplaBortProjektStrom, markeraProjekt } = await import('../../server/projekt.mjs')
  const id = 'test'
  const anslut = klientId => {
    const svar = { rader: [], write(rad) { this.rader.push(rad) }, end() {} }
    anslutProjektStrom(id, { klientId, anvandare: { id: klientId }, svar })
    return svar
  }
  const gammal = anslut('a')
  const ny = anslut('a')
  kopplaBortProjektStrom(id, 'a', gammal)
  const val = { klientId: 'a', uppgift: 'u' }
  assert.equal(markeraProjekt(id, 'b', val), false)
  assert.equal(markeraProjekt(id, 'a', val), true)
  const sen = anslut('b')
  assert.match(sen.rader.at(-1), /"uppgift":"u"/)
  kopplaBortProjektStrom(id, 'a', ny)
  assert.equal(markeraProjekt(id, 'a', val), false)
  kopplaBortProjektStrom(id, 'b', sen)
})

test('fasbyte följer med vid annan redigering och egen ångra', () => {
  const bas = { ...plan, faser: ['a','b','c'].map(id => ({ id, namn: id.toUpperCase() })) }
  const flytt = (fas) => ({ ...bas, uppgifter: [{ ...uppgifter[0], fas }, uppgifter[1]] })
  const steg = skillnad(bas, flytt('b'))
  const annan = { ...min, faser: bas.faser }
  const ny = tillämpa(annan, steg).plan
  assert.deepEqual(ny.uppgifter[0], { ...min.uppgifter[0], fas: 'b' })
  assert.deepEqual(tillämpa(ny, steg, true).plan, annan)
  assert.deepEqual(tillämpa(flytt('b'), skillnad(bas, annan)).plan, ny)
  assert.match(tillämpa(flytt('c'), steg).fel, /fas.*B.*C/i)
  assert.match(tillämpa(plan, steg).fel, /fas.*tagits bort/i)
})
