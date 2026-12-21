// Behörigheten i personvyn. Tidslinjen får aldrig visa något som den
// inloggade inte redan kunde se genom att öppna respektive app själv.
//
// Det känsligaste är Meets chatt: den lämnar servern bara till den som är
// insläppt i rummet (se fynd 2 i docs/utveckling/sakerhet-granskning.md).
// Proven här faller om tidslinjen börjar visa chatt ur ett rum som den
// inloggade aldrig varit i, eller motpartens rader ur ett främmande rum.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { startaAuth } from '../auth-api/hjalp.mjs'
import { hashLosenord } from '../../server/auth.mjs'
import { skapaAnvandare, hittaAnvandareViaEpost } from '../../server/personer.mjs'
import { skapaRum, mötesMapp } from '../../server/moten.mjs'

async function läggChatt(dataDir, rumId, rader) {
  const fil = join(mötesMapp(dataDir), `${rumId}.json`)
  const rum = JSON.parse(await readFile(fil, 'utf8'))
  rum.chatt = rader.map((rad, i) => ({
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    av: { id: rad.av.id, namn: rad.av.namn },
    text: rad.text,
    bilaga: null,
    tid: `2026-11-18T10:0${i}:00.000Z`,
  }))
  await writeFile(fil, `${JSON.stringify(rum, null, 2)}\n`, 'utf8')
}

async function kontor() {
  const s = await startaAuth()
  const hugo = await hittaAnvandareViaEpost(s.dataDir, 'test-hugo@example.org')
  const anna = await hittaAnvandareViaEpost(s.dataDir, 'test-anna@example.org')
  const maja = await skapaAnvandare(s.dataDir, {
    namn: 'Test Maja',
    epost: 'test-maja@example.org',
    roll: 'medlem',
    losenordHash: await hashLosenord('test1234'),
  })
  const { cookie } = await s.loggaIn()
  async function tidslinje(personId, fråga = '') {
    const { svar, data } = await s.json(
      `/api/personer/${personId}/aktivitet?limit=200${fråga}`,
      { headers: { cookie } },
    )
    assert.equal(svar.status, 200)
    return data
  }
  return { s, hugo, anna, maja, cookie, tidslinje }
}

test('chatt ur ett rum den inloggade aldrig varit i läcker inte genom personvyn', async () => {
  const { s, hugo, anna, maja, tidslinje } = await kontor()
  try {
    // Ett rum som Maja äger och där bara Maja och Anna har skrivit. Hugo har
    // aldrig varit insläppt, så ingenting därifrån får nå hans personvy.
    const främmande = await skapaRum(s.dataDir, { namn: 'HR-rummet', skapadAv: maja.id })
    await läggChatt(s.dataDir, främmande.id, [
      { av: maja, text: 'Lönesamtalen är inbokade.' },
      { av: anna, text: 'Jag vill höja mitt arvode till 65 000.' },
    ])

    const data = await tidslinje(anna.id)
    const text = JSON.stringify(data)
    assert.ok(!text.includes('arvode till 65 000'), 'Annas rad ur ett främmande rum syns')
    assert.ok(!text.includes('Lönesamtalen'), 'Majas rad ur ett främmande rum syns')
    assert.ok(!text.includes('HR-rummet'), 'rummets namn röjer att det finns')
    assert.equal(data.antal.chatt, 0, 'chatträknaren ska vara noll')
  } finally {
    await s.stäng()
  }
})

test('chatt ur ett eget rum visas, men bara motpartens rader', async () => {
  const { s, hugo, anna, maja, tidslinje } = await kontor()
  try {
    const vårt = await skapaRum(s.dataDir, { namn: 'Budgetrummet', skapadAv: hugo.id })
    await läggChatt(s.dataDir, vårt.id, [
      { av: anna, text: 'Jag lägger in lokalhyran.' },
      { av: hugo, text: 'Bra, vi tar beslutet på torsdag.' },
      { av: maja, text: 'Juridiken är klar.' },
    ])

    const data = await tidslinje(anna.id, '&slag=chatt')
    const texter = data.tidslinje.map((p) => p.utdrag)
    assert.deepEqual(texter, ['Jag lägger in lokalhyran.'])
    assert.ok(!JSON.stringify(data).includes('Juridiken är klar.'), 'tredje parts rad följde med')
    assert.ok(!JSON.stringify(data).includes('beslutet på torsdag'), 'egna rader ska inte dubbleras hit')
  } finally {
    await s.stäng()
  }
})

test('ett rum räknas som eget även när den inloggade bara skrivit i det', async () => {
  const { s, hugo, anna, maja, tidslinje } = await kontor()
  try {
    // Maja äger rummet, men Hugo har skrivit där — alltså var han insläppt.
    const rum = await skapaRum(s.dataDir, { namn: 'Veckomötet', skapadAv: maja.id })
    await läggChatt(s.dataDir, rum.id, [
      { av: anna, text: 'Siffran blir 420 000.' },
      { av: hugo, text: 'Noterat.' },
    ])
    const data = await tidslinje(anna.id, '&slag=chatt')
    assert.deepEqual(data.tidslinje.map((p) => p.utdrag), ['Siffran blir 420 000.'])
  } finally {
    await s.stäng()
  }
})

test('sökindexet indexerar aldrig möteschatten', async () => {
  const { s, hugo, anna, cookie } = await kontor()
  try {
    const rum = await skapaRum(s.dataDir, { namn: 'Budgetrummet', skapadAv: hugo.id })
    await läggChatt(s.dataDir, rum.id, [
      { av: anna, text: 'Hemlig siffra 987654.' },
    ])
    for (const stig of ['/api/sok/meet?q=987654', '/api/sok/alla?q=hemlig+siffra+987654&webb=0']) {
      const { svar, data } = await s.json(stig, { headers: { cookie } })
      assert.equal(svar.status, 200)
      // Bara träffarna granskas: frågan själv ekar förstås tillbaka.
      const träffar = JSON.stringify(data.träffar ?? (data.grupper ?? []).flatMap(g => g.träffar))
      assert.ok(!träffar.includes('987654'), `chatten gick att söka fram via ${stig}`)
      assert.ok(!träffar.includes('Hemlig siffra'), `chatten gick att söka fram via ${stig}`)
    }
    // Rummets namn är däremot offentligt, precis som i rumslistan.
    const { data: namn } = await s.json('/api/sok/meet?q=budgetrummet', { headers: { cookie } })
    assert.equal(namn.träffar.length, 1)
  } finally {
    await s.stäng()
  }
})

test('tidslinjen för en annan persons kort bär inga token, hashar eller råa poster', async () => {
  const { s, anna, tidslinje } = await kontor()
  try {
    const data = await tidslinje(anna.id)
    const text = JSON.stringify(data)
    for (const förbjudet of ['losenordHash', 'scrypt', 'token', 'delning', 'versioner', 'blob']) {
      assert.ok(!text.includes(förbjudet), `fältet ${förbjudet} följde med`)
    }
  } finally {
    await s.stäng()
  }
})

test('personvyn kräver inloggning', async () => {
  const { s, anna } = await kontor()
  try {
    const { svar } = await s.json(`/api/personer/${anna.id}/aktivitet`)
    assert.equal(svar.status, 401)
  } finally {
    await s.stäng()
  }
})
