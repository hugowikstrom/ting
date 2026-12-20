import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skapaServer } from '../../server/ting.mjs'
import {
  skapaDokument, sparaDokument, taBortDokument, lasDokument,
  listaVersioner, lasVersion, sparaVersion, aterstallVersion,
} from '../../server/dokument.mjs'

const ROT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const MINUT = 60_000

const stycke = (text) => ({ typ: 'stycke', runs: [{ text }] })
const textAv = (dok) => dok.block.map((block) => (block.runs ?? []).map((run) => run.text).join('')).join('|')

async function medMapp(fn) {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-versioner-'))
  try {
    await fn(dataDir)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('sparningar lämnar ögonblicksbilder med minst tio minuters mellanrum', () => medMapp(async (dataDir) => {
  let nu = Date.parse('2026-12-20T08:00:00Z')
  const klocka = { nu: () => nu }
  const dok = await skapaDokument(dataDir, { titel: 'Rapport', block: [stycke('ett')] })
  assert.deepEqual(await listaVersioner(dataDir, dok.id), [])

  await sparaDokument(dataDir, dok.id, { version: 1, block: [stycke('två')] }, { författare: 'Hugo', ...klocka })
  let lista = await listaVersioner(dataDir, dok.id)
  assert.equal(lista.length, 1, 'läget före första ändringen sparas')
  assert.equal(textAv(await lasVersion(dataDir, dok.id, lista[0].id)), 'ett')

  nu += 3 * MINUT
  await sparaDokument(dataDir, dok.id, { version: 2, block: [stycke('tre')] }, klocka)
  assert.equal((await listaVersioner(dataDir, dok.id)).length, 1, 'ingen ny bild inom tio minuter')

  nu += 11 * MINUT
  await sparaDokument(dataDir, dok.id, { version: 3, block: [stycke('fyra')] }, klocka)
  lista = await listaVersioner(dataDir, dok.id)
  assert.equal(lista.length, 2)
  assert.equal(textAv(await lasVersion(dataDir, dok.id, lista[0].id)), 'tre', 'nyast först')
  assert.equal(lista[0].version, 3)
  assert.equal(lista[0].ord, 1)
  assert.equal(lista[0].titel, 'Rapport')
  assert.match(lista[0].tid, /^2026-12-20T08:03/, 'tiden är när innehållet senast sparades')
  assert.match(lista[0].tagen, /^2026-12-20T08:14/)
  assert.equal('block' in lista[0], false, 'listan bär inte innehållet')
}))

test('en version kan återställas, och läget före återställningen finns kvar', () => medMapp(async (dataDir) => {
  let nu = Date.parse('2026-12-20T08:00:00Z')
  const klocka = { nu: () => nu }
  const dok = await skapaDokument(dataDir, { titel: 'Avtal', block: [stycke('ursprung')] })
  await sparaDokument(dataDir, dok.id, { version: 1, titel: 'Avtal v2', block: [stycke('ändrat'), stycke('mer')] }, klocka)
  const [första] = await listaVersioner(dataDir, dok.id)

  nu += MINUT
  const resultat = await aterstallVersion(dataDir, dok.id, första.id, { författare: 'Hugo', ...klocka })
  assert.equal(resultat.dokument.version, 3)
  assert.equal(textAv(resultat.dokument), 'ursprung')
  assert.equal(resultat.dokument.titel, 'Avtal')
  assert.equal(textAv(await lasDokument(dataDir, dok.id)), 'ursprung')

  const lista = await listaVersioner(dataDir, dok.id)
  assert.equal(lista.length, 2)
  assert.equal(lista[0].namn, 'Före återställning')
  assert.equal(textAv(await lasVersion(dataDir, dok.id, lista[0].id)), 'ändrat|mer')

  assert.deepEqual(await aterstallVersion(dataDir, dok.id, '1700000000000-9', klocka), { saknas: true })
  assert.deepEqual(await aterstallVersion(dataDir, '00000000-0000-4000-8000-000000000000', första.id, klocka), { saknas: true })
}))

test('namngivna versioner sparas direkt och gallras sist', () => medMapp(async (dataDir) => {
  let nu = Date.parse('2026-12-20T08:00:00Z')
  const klocka = { nu: () => nu }
  const dok = await skapaDokument(dataDir, { titel: 'Lång', block: [stycke('0')] })
  const namngiven = await sparaVersion(dataDir, dok.id, { namn: '  Skickad till\nstyrelsen  ', författare: 'Hugo', ...klocka })
  assert.equal(namngiven.namn, 'Skickad till styrelsen')
  assert.equal(namngiven.av, 'Hugo')

  for (let varv = 1; varv <= 70; varv++) {
    nu += 11 * MINUT
    await sparaDokument(dataDir, dok.id, { version: varv, block: [stycke(String(varv))] }, klocka)
  }
  const lista = await listaVersioner(dataDir, dok.id)
  assert.equal(lista.length, 50, 'högst femtio versioner per dokument')
  assert.equal(lista.some((v) => v.namn === 'Skickad till styrelsen'), true, 'den namngivna finns kvar')
  assert.equal(textAv(await lasVersion(dataDir, dok.id, lista[0].id)), '69')
  assert.equal((await readdir(join(dataDir, 'dokument-versioner', dok.id))).length, 50)

  assert.equal(await sparaVersion(dataDir, '00000000-0000-4000-8000-000000000000', klocka), null)
}))

test('versionerna försvinner med dokumentet och ogiltiga id:n läser ingenting', () => medMapp(async (dataDir) => {
  const dok = await skapaDokument(dataDir, { titel: 'Bort', block: [stycke('x')] })
  await sparaVersion(dataDir, dok.id, {})
  assert.equal((await listaVersioner(dataDir, dok.id)).length, 1)
  for (const id of ['../../anvandare', '..', 'a/b', '', '1-1', '1700000000000-1.json', '1700000000000-1/..']) {
    assert.equal(await lasVersion(dataDir, dok.id, id), null, id)
  }
  await taBortDokument(dataDir, dok.id)
  assert.deepEqual(await listaVersioner(dataDir, dok.id), [])
  await assert.rejects(readdir(join(dataDir, 'dokument-versioner', dok.id)), { code: 'ENOENT' })
}))

async function starta() {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-versioner-api-'))
  const server = skapaServer({ webDir: join(ROT, 'web'), dataDir })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const bas = `http://127.0.0.1:${server.address().port}`
  const json = async (stig, metod = 'GET', kropp) => {
    const svar = await fetch(`${bas}${stig}`, {
      method: metod,
      headers: kropp === undefined ? {} : { 'content-type': 'application/json' },
      body: kropp === undefined ? undefined : JSON.stringify(kropp),
    })
    const text = await svar.text()
    return { status: svar.status, data: text ? JSON.parse(text) : null }
  }
  return {
    json,
    stäng: async () => {
      server.closeAllConnections?.()
      await new Promise((resolve) => server.close(resolve))
      await rm(dataDir, { recursive: true, force: true })
    },
  }
}

test('versionshistoriken över HTTP: lista, läsa, spara och återställa', async () => {
  const s = await starta()
  try {
    const { data: dok } = await s.json('/api/dokument', 'POST', { titel: 'Protokoll', block: [stycke('första')] })
    assert.deepEqual((await s.json(`/api/dokument/${dok.id}/versioner`)).data, { versioner: [] })

    const sparad = await s.json(`/api/dokument/${dok.id}`, 'PUT', { version: 1, block: [stycke('andra')] })
    assert.equal(sparad.status, 200)
    const lista = await s.json(`/api/dokument/${dok.id}/versioner`)
    assert.equal(lista.data.versioner.length, 1)
    const vid = lista.data.versioner[0].id

    const läst = await s.json(`/api/dokument/${dok.id}/versioner/${vid}`)
    assert.equal(läst.status, 200)
    assert.equal(textAv(läst.data), 'första')

    const manuell = await s.json(`/api/dokument/${dok.id}/versioner`, 'POST', { namn: 'Justerat' })
    assert.equal(manuell.status, 201)
    assert.equal(manuell.data.namn, 'Justerat')

    const åter = await s.json(`/api/dokument/${dok.id}/versioner/${vid}/aterstall`, 'POST', {})
    assert.equal(åter.status, 200)
    assert.equal(textAv(åter.data), 'första')
    assert.equal(åter.data.version, 3)
    assert.equal(textAv((await s.json(`/api/dokument/${dok.id}`)).data), 'första')

    assert.equal((await s.json(`/api/dokument/${dok.id}/versioner/1700000000000-1`)).status, 404)
    assert.equal((await s.json(`/api/dokument/${dok.id}/versioner/..%2F..%2Fanvandare`)).status, 404)
    assert.equal((await s.json(`/api/dokument/${dok.id}/versioner/${vid}/aterstall`)).status, 405)
    assert.equal((await s.json('/api/dokument/inte-ett-id/versioner')).status, 404)
    assert.equal((await s.json('/api/dokument/00000000-0000-4000-8000-000000000000/versioner')).status, 404)
  } finally {
    await s.stäng()
  }
})

test('Endast PUT sparar dokument och kontrollerar versionen', async () => {
  const s = await starta()
  try {
    const { data: dok } = await s.json('/api/dokument', 'POST', { titel: 'Beacon', block: [stycke('a')] })
    assert.equal((await s.json(`/api/dokument/${dok.id}`, 'POST', { version: 1 })).status, 405)
    const sparad = await s.json(`/api/dokument/${dok.id}`, 'PUT', { version: 1, block: [stycke('b')] })
    assert.equal(sparad.status, 200)
    assert.equal(sparad.data.version, 2)
    const konflikt = await s.json(`/api/dokument/${dok.id}`, 'PUT', { version: 1, block: [stycke('c')] })
    assert.equal(konflikt.status, 409)
    assert.equal(textAv((await s.json(`/api/dokument/${dok.id}`)).data), 'b')
  } finally {
    await s.stäng()
  }
})
