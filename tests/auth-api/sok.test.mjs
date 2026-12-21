import test from 'node:test'
import assert from 'node:assert/strict'
import { startaAuth } from './hjalp.mjs'
import { skapaDokument, sparaDokument, taBortDokument } from '../../server/dokument.mjs'
import { skapaPresentation } from '../../server/presentation.mjs'
import { skapaArk } from '../../server/ark.mjs'
import { skapaKontakt, taBortKontakt } from '../../server/personer.mjs'
import { skapaLista, skapaUppgift, sparaLista } from '../../server/uppgifter.mjs'
import { skapaProjekt } from '../../server/projekt.mjs'
import { skapaMeddelande } from '../../server/mail.mjs'

async function starta(t) {
  const { dataDir, loggaIn, json, stäng } = await startaAuth()
  t.after(stäng)
  const { cookie } = await loggaIn()
  const headers = { cookie }
  async function sök(app, q, dagar = '') {
    const { svar, data } = await json('/api/sok/' + app + '?' + new URLSearchParams({ q, dagar }), { headers })
    assert.equal(svar.status, 200)
    return data.träffar
  }
  return { dataDir, sök, json, headers }
}

test('sökning kräver inloggning och visar bara aktuell text, utan historik eller kastade filer', async t => {
  const { dataDir, sök, json, headers } = await starta(t)
  assert.equal((await json('/api/sok/dokument?q=prov')).svar.status, 401)
  assert.equal((await json('/api/sok/anvandare?q=a', { headers })).svar.status, 400)
  const d = await skapaDokument(dataDir, { block: [{ typ: 'stycke', runs: [{ text: 'SJÖ' }, { text: 'BODAR 🛶' }] }] })
  assert.equal((await sök('dokument', 'sjöboden 🛶'))[0].träff, 'SJÖBOD')
  assert.deepEqual(await sök('dokument', 'sjobod'), [])
  await sparaDokument(dataDir, d.id, { version: 1, block: [], kommentarer: [{ text: 'Månskäran' }] },
    { nu: () => 1 })
  assert.deepEqual(await sök('dokument', 'sjöbod'), [])
  assert.deepEqual(await sök('dokument', 'månskära', '7'), [])
  assert.equal((await sök('dokument', 'månskära'))[0].plats, 'Kommentar')
  const { data } = await json('/api/drive', { headers })
  const post = data.objekt.find(p => p.mal?.id === d.id)
  assert.equal((await json('/api/drive/objekt/' + post.id, { headers, method: 'DELETE' })).svar.status, 200)
  assert.deepEqual(await sök('dokument', 'månskära'), [])
  const nytt = await skapaDokument(dataDir, { text: 'Skarpsill' })
  assert.equal((await sök('dokument', 'skarpsill')).length, 1)
  await taBortDokument(dataDir, nytt.id)
  assert.deepEqual(await sök('dokument', 'skarpsill'), [])
})

test('filtrera bort arkiverade listor och borttagna kontakter även med varmt index', async t => {
  const { dataDir, sök } = await starta(t)
  await skapaLista(dataDir, { namn: 'Hem' })
  const lista = await skapaLista(dataDir, { namn: 'Skärgård' })
  await skapaUppgift(dataDir, { titel: 'Resa', listaId: lista.id, anteckning: 'Ångbåtar' })
  assert.equal((await sök('uppgifter', 'ångbåt')).length, 1)
  await sparaLista(dataDir, lista.id, { ...lista, arkiverad: true })
  assert.deepEqual(await sök('uppgifter', 'ångbåt'), [])
})

test('telefonnummer, kontaktanteckningar och enbart offentliga användarfält', async t => {
  const { dataDir, sök } = await starta(t)
  const p = await skapaKontakt(dataDir, { namn: 'Ägir', anteckning: 'Öringen', telefon: '+46 75 13 92' })
  assert.equal((await sök('kontakter', '46751392')).length, 1)
  assert.equal((await sök('kontakter', 'Öring')).length, 1)
  await taBortKontakt(dataDir, p.id)
  assert.deepEqual(await sök('kontakter', 'Öring'), [])
  assert.deepEqual(await sök('kontakter', 'scrypt'), [])
})

test('formler, cellkommentarer, bilder, brev och projektuppgifter ger träff på innehållet', async t => {
  const { dataDir, sök } = await starta(t)
  await skapaArk(dataDir, { blad: [{ namn: 'Å & Ä', celler: { C3: { f: 'SUM(A1:A5)', kommentar: { text: 'Trädkrona' } } } }] })
  assert.match((await sök('ark', 'sum(a1'))[0].väg, /blad=%C3%85%20%26%20%C3%84&cell=C3/)
  assert.equal((await sök('ark', 'trädkrona'))[0].plats, 'Å & Ä · C3')
  await skapaPresentation(dataDir, { slides: [{}, { element: [{ typ: 'text', runs: [{ text: 'Fältstudier' }] }] }] })
  assert.equal((await sök('presentation', 'fältstudie'))[0].bild, 1)
  await skapaMeddelande(dataDir, { amne: 'Vatten', text: 'Strömmar vid Vänern' })
  assert.match((await sök('mail', 'STRÖM Vänern'))[0].väg, /trad=.+&brev=./)
  await skapaProjekt(dataDir, { beskrivning: 'Flygbilder', uppgifter: [{ titel: 'Start', beskrivning: 'Luftballong' }] })
  assert.equal((await sök('projekt', 'flygbild luftballong')).length, 1)
})

test('gemensam sökning kräver inloggning och visar bara synliga, aktuella textfiler', async t => {
  const { dataDir, sök, json, headers } = await starta(t)
  assert.equal((await json('/api/sok/alla?q=prov')).svar.status, 401)
  const { data } = await json('/api/drive/filer?namn=protokoll.txt', { headers, method: 'POST', body: 'Vårstämma 🐝' })
  const väg = '/api/drive/objekt/' + data.id
  await skapaDokument(dataDir, { text: 'Vårstämma 🐝' })
  const grupper = await sök('alla', 'vårstämma')
  assert.equal(grupper.length, 11)
  assert.equal(grupper.find(g => g.app === 'dokument').träffar[0].plats, 'Text')
  assert.equal(grupper.find(g => g.app === 'drive').träffar[0].väg, väg + '/innehall')
  assert.equal((await json(väg + '/versioner', { headers, method: 'POST', body: 'Höstmöte' })).svar.ok, true)
  assert.deepEqual(await sök('drive', 'vårstämma'), [])
  assert.equal((await sök('drive', 'höstmöte')).length, 1)
  assert.equal((await json(väg, { headers, method: 'DELETE' })).svar.ok, true)
  assert.deepEqual((await sök('alla', 'höstmöte')).find(g => g.app === 'drive').träffar, [])
})
