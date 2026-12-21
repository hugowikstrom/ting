// Personvyns innehåll: alla slag i samma tidslinje, med filter och
// bläddring. Fixturen är samma kontor som mätningen använder.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startaKontor } from '../../scripts/sok/fixtur.mjs'

async function öppna() {
  const kontor = await startaKontor()
  const cookie = await kontor.loggaIn()
  async function vy(personId, fråga = '') {
    const { svar, data } = await kontor.json(
      `/api/personer/${personId}/aktivitet?${fråga}`,
      { headers: { cookie } },
    )
    assert.equal(svar.status, 200)
    return data
  }
  return { kontor, cookie, vy }
}

test('tidslinjen bär brev, möten, dokument, filer, chatt och uppgifter', async () => {
  const { kontor, vy } = await öppna()
  try {
    const data = await vy(kontor.fasit.anna.id, 'limit=200')
    const slag = new Set(data.tidslinje.map((p) => p.slag))
    assert.deepEqual([...slag].sort(), ['brev', 'chatt', 'dokument', 'fil', 'mote', 'uppgift'])

    const titlar = data.tidslinje.map((p) => p.titel)
    assert.ok(titlar.includes('Budgeten i november'), 'brevet saknas')
    assert.ok(titlar.includes('Budgetgenomgång'), 'mötet saknas')
    assert.ok(titlar.includes('Styrelseunderlag.pdf'), 'den delade filen saknas')
    assert.ok(titlar.includes('Skicka budgetsiffror'), 'uppgiften saknas')
    assert.ok(titlar.includes('Samla in underlag'), 'projektkortet saknas')
    assert.ok(titlar.includes('Budgetrummet'), 'chatten saknas')
    assert.ok(titlar.includes('Kontorsskiss'), 'ritningen saknas')

    // Det som bara andra rört hör inte hemma här.
    assert.ok(!titlar.includes('Avtalsgenomgång'), 'Majas dokument syns i Annas vy')
    assert.ok(!titlar.includes('Vinterplan'), 'ett dokument bara Hugo rört syns')
    assert.ok(!titlar.includes('Boka lokal'), 'Majas uppgift syns')
    assert.ok(!titlar.includes('Loneoversyn.pdf'), 'en fil delad med Maja syns')
    assert.ok(!titlar.includes('Juridikavstämning'), 'ett möte utan oss syns')
  } finally {
    await kontor.stäng()
  }
})

test('varje post har en adress att öppna och ett slag att filtrera på', async () => {
  const { kontor, vy } = await öppna()
  try {
    const data = await vy(kontor.fasit.anna.id, 'limit=200')
    for (const post of data.tidslinje) {
      assert.match(post.väg, /^\/(mail|kalender|dokument|ark|presentation|rita|meet|uppgifter|projekt|api\/drive)/,
        `ogiltig adress: ${post.väg}`)
      assert.ok(['brev', 'mote', 'dokument', 'fil', 'chatt', 'uppgift'].includes(post.slag))
      assert.equal(typeof post.titel, 'string')
    }
  } finally {
    await kontor.stäng()
  }
})

test('filter per slag och antal per slag', async () => {
  const { kontor, vy } = await öppna()
  try {
    const alla = await vy(kontor.fasit.anna.id, 'limit=200')
    for (const slag of alla.slag) {
      const del = await vy(kontor.fasit.anna.id, `slag=${slag}&limit=200`)
      assert.equal(del.totalt, alla.antal[slag], `antalet stämmer inte för ${slag}`)
      assert.ok(del.tidslinje.every((p) => p.slag === slag), `fel slag följde med i ${slag}`)
      // Antalen räknas alltid på hela tidslinjen, inte på det valda slaget.
      assert.deepEqual(del.antal, alla.antal)
    }
    const summa = Object.values(alla.antal).reduce((a, b) => a + b, 0)
    assert.equal(summa, alla.totalt)
  } finally {
    await kontor.stäng()
  }
})

test('tidslinjen bläddras i stället för att kapas', async () => {
  const { kontor, vy } = await öppna()
  try {
    const alla = await vy(kontor.fasit.anna.id, 'limit=200')
    assert.ok(alla.totalt > 3, 'fixturen behöver fler poster än så')
    const första = await vy(kontor.fasit.anna.id, 'limit=2')
    assert.equal(första.tidslinje.length, 2)
    assert.equal(första.harFler, true)
    const andra = await vy(kontor.fasit.anna.id, 'limit=2&offset=2')
    assert.deepEqual(
      andra.tidslinje.map((p) => p.titel),
      alla.tidslinje.slice(2, 4).map((p) => p.titel),
    )
    const sista = await vy(kontor.fasit.anna.id, `limit=200&offset=${alla.totalt}`)
    assert.equal(sista.harFler, false)
    assert.deepEqual(sista.tidslinje, [])
  } finally {
    await kontor.stäng()
  }
})

test('tidslinjen är sorterad med det senaste först', async () => {
  const { kontor, vy } = await öppna()
  try {
    const { tidslinje } = await vy(kontor.fasit.anna.id, 'limit=200')
    for (let i = 1; i < tidslinje.length; i++) {
      assert.ok(String(tidslinje[i - 1].datum) >= String(tidslinje[i].datum),
        `fel ordning vid post ${i}`)
    }
  } finally {
    await kontor.stäng()
  }
})

test('dokument som vi båda rört är märkta, och senast kontaktad finns kvar', async () => {
  const { kontor, vy } = await öppna()
  try {
    const data = await vy(kontor.fasit.anna.id, 'limit=200')
    const budget = data.tidslinje.find((p) => p.titel.startsWith('Budget 2'))
    assert.equal(budget.bada, true)
    const skiss = data.tidslinje.find((p) => p.titel === 'Kontorsskiss')
    assert.equal(skiss.bada, false)
    assert.ok(data.senastKontaktad, 'senastKontaktad försvann')
    assert.ok(Array.isArray(data.gemensammaMöten), 'gemensammaMöten försvann')
  } finally {
    await kontor.stäng()
  }
})

test('det egna kortet och en okänd person ger en tom tidslinje', async () => {
  const { kontor, vy } = await öppna()
  try {
    const eget = await vy(kontor.fasit.jag.id, 'limit=200')
    assert.deepEqual(eget.tidslinje, [])
    const okänd = await vy('00000000-0000-4000-8000-000000000000', 'limit=200')
    assert.deepEqual(okänd.tidslinje, [])
  } finally {
    await kontor.stäng()
  }
})
