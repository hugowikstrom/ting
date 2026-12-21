import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skapaServer } from '../../server/ting.mjs'
import { skapaFranData } from '../../server/ai.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))

async function starta(ai = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-ai-api-'))
  const server = skapaServer({ webDir: join(ROT, 'web'), dataDir, ai })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  const bas = `http://127.0.0.1:${server.address().port}`
  const stäng = async () => {
    await new Promise((klar) => server.close(klar))
    await rm(dataDir, { recursive: true, force: true })
  }
  return { dataDir, bas, stäng }
}

async function låtsasTolka(dataDir, text) {
  const resultat = await skapaFranData(dataDir, {
    mål: 'ark',
    titel: 'AI-ark',
    ark: { blad: [{ namn: 'AI', rader: [['Svar'], ['från AI']] }] },
  }, text)
  return { ...resultat, modell: 'testmodell' }
}

test('textvägen skapar ett ark och en Drive-länk', async () => {
  const s = await starta({
    tolkaOchSkapa: låtsasTolka,
    transkribera: async () => 'Skapa en budget',
  })
  try {
    const svar = await fetch(`${s.bas}/api/ai/text`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ app: 'dokument', text: 'Skapa en budget för fyra personer' }),
    })
    assert.equal(svar.status, 201)
    const data = await svar.json()
    assert.equal(data.app, 'ark')
    assert.equal(data.transkript, 'Skapa en budget för fyra personer')

    const lista = await (await fetch(`${s.bas}/api/ark`)).json()
    assert.ok(lista.ark.some((ark) => ark.id === data.id))
    const bok = await (await fetch(`${s.bas}/api/ark/${data.id}`)).json()
    assert.equal(bok.blad[0].celler.A1.v, 'Svar')
    assert.equal(bok.blad[0].celler.A2.v, 'från AI')

    const drive = await (await fetch(`${s.bas}/api/drive`)).json()
    assert.ok(drive.objekt.some((post) => post.slag === 'ark' && post.namn === 'AI-ark'))
  } finally {
    await s.stäng()
  }
})

test('ljudvägen transkriberar och skapar', async () => {
  let transkriberad = null
  const s = await starta({
    transkribera: async (buffer) => {
      transkriberad = buffer
      return 'Skapa en budget'
    },
    tolkaOchSkapa: låtsasTolka,
  })
  try {
    const svar = await fetch(`${s.bas}/api/ai/skapa?app=drive`, {
      method: 'POST',
      headers: { 'content-type': 'audio/webm' },
      body: Buffer.from('låtsat ljud'),
    })
    assert.equal(svar.status, 201)
    const data = await svar.json()
    assert.equal(data.app, 'ark')
    assert.equal(data.transkript, 'Skapa en budget')
    assert.equal(transkriberad.toString(), 'låtsat ljud')
  } finally {
    await s.stäng()
  }
})

test('tom text och AI-fel ger tydliga svar', async () => {
  const s = await starta({
    tolkaOchSkapa: async () => {
      throw new Error('gatewayen är nere')
    },
    transkribera: async () => '',
  })
  try {
    const tom = await fetch(`${s.bas}/api/ai/text`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: '   ' }),
    })
    assert.equal(tom.status, 400)

    const fel = await fetch(`${s.bas}/api/ai/text`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Skapa något' }),
    })
    assert.equal(fel.status, 502)
    assert.match((await fel.json()).fel, /AI-tjänsten svarade inte/)

    const tyst = await fetch(`${s.bas}/api/ai/skapa`, {
      method: 'POST',
      headers: { 'content-type': 'audio/webm' },
      body: Buffer.from('tyst'),
    })
    assert.equal(tyst.status, 422)
  } finally {
    await s.stäng()
  }
})

test('AI visar lokala valideringsfel men inte interna detaljer', async t => {
  const s = await starta({
    tolkaOchSkapa: async (_, text) => {
      if (text === 'kontakt') throw Object.assign(new Error('E-post saknas'), { status: 400 })
      throw new Error('Internt testvärde')
    },
  })
  t.after(s.stäng)
  const skicka = body => fetch(s.bas + '/api/ai/text', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  const validering = await skicka({ text: 'kontakt' })
  assert.equal(validering.status, 400)
  assert.equal((await validering.json()).fel, 'E-post saknas')
  const svar = await skicka({ text: 'test' })
  assert.equal(svar.status, 502)
  assert.doesNotMatch((await svar.json()).fel, /Internt testvärde/)
  assert.equal((await skicka(null)).status, 400)
})

test('ett valt mål skickas vidare och ogiltiga mål ignoreras', async t => {
  const sedda = []
  const s = await starta({
    tolkaOchSkapa: async (dataDir, text, val) => {
      sedda.push(val.mål)
      return låtsasTolka(dataDir, text)
    },
    transkribera: async () => 'Boka ett möte',
  })
  t.after(s.stäng)
  const skicka = (kropp) => fetch(`${s.bas}/api/ai/text`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: 'Boka ett möte', ...kropp }),
  })
  assert.equal((await skicka({ mal: 'kalender' })).status, 201)
  assert.equal((await skicka({ mal: 'rubrik-bild' })).status, 201)
  assert.equal((await skicka({})).status, 201)
  assert.deepEqual(sedda, ['kalender', null, null])

  const ljud = await fetch(`${s.bas}/api/ai/skapa?app=mail&mal=uppgifter`, {
    method: 'POST',
    headers: { 'content-type': 'audio/webm' },
    body: Buffer.from('ljud'),
  })
  assert.equal(ljud.status, 201)
  assert.equal(sedda.at(-1), 'uppgifter')
})

test('lokal förhandsgranskning skapar inget och sparar bara det redigerade förslaget', async () => {
  const anrop = []
  const s = await starta({ chatta: async fråga => {
    anrop.push(fråga)
    return { text: 'Ring Åsa\nHitta på fakta' }
  } })
  try {
    const post = (väg, data) => fetch(s.bas + '/api/ai/' + väg, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
    })
    const svar = await post('forslag', { val: 'uppgifter', text: 'Ring Åsa och boka möte' })
    assert.equal(svar.status, 200)
    assert.equal((await svar.json()).text, 'Ring Åsa')
    assert.equal((await post('forslag', { val: 'annat', text: 'abc' })).status, 400)
    assert.equal((await post('godkann', { val: 'uppgifter', text: 'abc\n'.repeat(21) })).status, 400)
    assert.equal((await post('godkann', { val: 'uppgifter', text: 'Boka rum\nRing Eva' })).status, 201)
    const lista = await (await fetch(s.bas + '/api/uppgifter')).json()
    assert.deepEqual(lista.uppgifter.map(u => u.titel).sort(), ['Boka rum', 'Ring Eva'])
    assert.equal(anrop.length, 1)
  } finally {
    await s.stäng()
  }
})

test('presentationsutkast från modellen visas utan Markdown-markeringar', async () => {
  const { föreslå } = await import('../../server/ai-forslag.mjs')
  const svar = await föreslå({ val: 'presentation', text: 'Möte i Åmål' },
    async () => ({ text: '**Möte | Åmål**  \n**Tid** | **Maj**' }))
  assert.equal(svar.text, 'Möte | Åmål\nTid | Maj')
})
