import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

async function medKonto(s, epost = 'test-hugo@example.org') {
  const inloggad = await s.loggaIn(epost)
  return { ...inloggad, headers: { cookie: inloggad.cookie } }
}

test('listor och uppgifter kan skapas, läsas och filtreras', async () => {
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const listor = await s.json('/api/uppgifter/listor', { headers: hugo.headers })
    assert.equal(listor.svar.status, 200)
    assert.equal(listor.data.listor.length, 1)
    const standard = listor.data.listor[0]

    const arbete = await s.json('/api/uppgifter/listor', {
      ...jsonInit({ namn: 'Arbete', farg: '#188038' }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(arbete.svar.status, 201)
    assert.equal(arbete.data.lista.namn, 'Arbete')

    const användare = await s.json('/api/anvandare', { headers: hugo.headers })
    const anna = användare.data.anvandare.find((post) => post.epost === 'test-anna@example.org')

    const skapad = await s.json('/api/uppgifter/uppgifter', {
      ...jsonInit({
        listaId: arbete.data.lista.id,
        titel: 'Skicka veckorapport',
        forfaller: '2026-11-05',
        prioritet: 'hog',
        ansvarigId: anna.id,
      }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(skapad.svar.status, 201)
    assert.equal(skapad.data.uppgift.klar, false)
    assert.equal(skapad.data.uppgift.klarDatum, null)
    assert.equal(skapad.data.uppgift.ansvarig.epost, 'test-anna@example.org')
    assert.equal(skapad.data.uppgift.skapadAv, hugo.data.anvandare.id)

    const andra = await s.json('/api/uppgifter/uppgifter', {
      ...jsonInit({
        listaId: standard.id,
        titel: 'Boka möte',
        forfaller: '2026-11-06',
        prioritet: 'lag',
      }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(andra.svar.status, 201)

    const alla = await s.json('/api/uppgifter', { headers: hugo.headers })
    assert.equal(alla.data.uppgifter.length, 2)

    const dag = await s.json('/api/uppgifter?fran=2026-11-05&till=2026-11-05', {
      headers: hugo.headers,
    })
    assert.equal(dag.data.uppgifter.length, 1)
    assert.equal(dag.data.uppgifter[0].titel, 'Skicka veckorapport')

    const lista = await s.json(`/api/uppgifter?lista=${arbete.data.lista.id}`, {
      headers: hugo.headers,
    })
    assert.equal(lista.data.uppgifter.length, 1)

    const sök = await s.json('/api/uppgifter?q=möte', { headers: hugo.headers })
    assert.equal(sök.data.uppgifter.length, 1)
    assert.equal(sök.data.uppgifter[0].titel, 'Boka möte')

    const klar = await s.json(`/api/uppgifter/uppgifter/${skapad.data.uppgift.id}`, {
      ...jsonInit({
        version: 1,
        listaId: arbete.data.lista.id,
        titel: 'Skicka veckorapport',
        forfaller: '2026-11-05',
        klar: true,
      }),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(klar.svar.status, 200)
    assert.equal(klar.data.uppgift.klar, true)
    assert.match(klar.data.uppgift.klarDatum, /^\d{4}-\d{2}-\d{2}$/)

    const öppna = await s.json('/api/uppgifter?status=oppna', { headers: hugo.headers })
    assert.equal(öppna.data.uppgifter.length, 1)
    const klara = await s.json('/api/uppgifter?status=klara', { headers: hugo.headers })
    assert.equal(klara.data.uppgifter.length, 1)
  } finally {
    await s.stäng()
  }
})

test('validering, version och borttagning', async () => {
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const listor = await s.json('/api/uppgifter/listor', { headers: hugo.headers })
    const lista = listor.data.listor[0]

    const utanTitel = await s.json('/api/uppgifter/uppgifter', {
      ...jsonInit({ listaId: lista.id, titel: ' ' }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(utanTitel.svar.status, 400)

    const felLista = await s.json('/api/uppgifter/uppgifter', {
      ...jsonInit({ listaId: 'finns-inte', titel: 'X' }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(felLista.svar.status, 400)

    const felDatum = await s.json('/api/uppgifter/uppgifter', {
      ...jsonInit({ listaId: lista.id, titel: 'X', forfaller: '2026-02-30' }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(felDatum.svar.status, 400)

    const felAnsvarig = await s.json('/api/uppgifter/uppgifter', {
      ...jsonInit({ listaId: lista.id, titel: 'X', ansvarigId: 'finns-inte' }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(felAnsvarig.svar.status, 400)

    const skapad = await s.json('/api/uppgifter/uppgifter', {
      ...jsonInit({ listaId: lista.id, titel: 'Uppgift' }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    const uppgift = skapad.data.uppgift

    const gammal = await s.json(`/api/uppgifter/uppgifter/${uppgift.id}`, {
      ...jsonInit({ version: 0, listaId: lista.id, titel: 'Gammal' }),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(gammal.svar.status, 409)
    assert.equal(gammal.data.aktuell.id, uppgift.id)

    const listanMedUppgift = await s.json(`/api/uppgifter/listor/${lista.id}`, {
      method: 'DELETE',
      headers: hugo.headers,
    })
    assert.equal(listanMedUppgift.svar.status, 409)

    const bort = await s.json(`/api/uppgifter/uppgifter/${uppgift.id}`, {
      method: 'DELETE',
      headers: hugo.headers,
    })
    assert.equal(bort.svar.status, 204)

    const saknas = await s.json(`/api/uppgifter/uppgifter/${uppgift.id}`, {
      headers: hugo.headers,
    })
    assert.equal(saknas.svar.status, 404)

    const sista = await s.json(`/api/uppgifter/listor/${lista.id}`, {
      method: 'DELETE',
      headers: hugo.headers,
    })
    assert.equal(sista.svar.status, 409)
  } finally {
    await s.stäng()
  }
})
