import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import {
  normaliseraFilnamn,
  skapaDrive,
  bestamMime,
  visasInline,
  giltigtUuid,
} from '../../server/drive.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))

test('filnamn normaliseras till NFC och utan kontrolltecken', () => {
  assert.equal(normaliseraFilnamn('  Rapport.docx  '), 'Rapport.docx')
  assert.equal(normaliseraFilnamn('a\u0000b\u0001c\u202Ed.txt'), 'abcd.txt')
  assert.equal(normaliseraFilnamn(''), 'Namnlös')
  assert.equal(normaliseraFilnamn('.'), 'Namnlös')
  assert.equal(normaliseraFilnamn('..'), 'Namnlös')
  assert.equal(normaliseraFilnamn(null), 'Namnlös')
})

test('filnamn kapas till 200 tecken utan att klippa ett tecken mitt itu', () => {
  const namn = normaliseraFilnamn('😀'.repeat(300))
  assert.equal([...namn].length, 200)
})

test('UUID-kontrollen är strikt', () => {
  assert.equal(giltigtUuid('68053c5d-109d-4737-865c-73ffe9b2c39b'), true)
  assert.equal(giltigtUuid('../etc/passwd'), false)
  assert.equal(giltigtUuid('68053c5d-109d-4737-865c-73ffe9b2c39'), false)
  assert.equal(giltigtUuid(null), false)
})

test('magiska bytes avgör typen, inte filnamnet', () => {
  assert.equal(bestamMime(Buffer.from('%PDF-1.7\n')).mime, 'application/pdf')
  assert.equal(bestamMime(Buffer.from('GIF89a....')).mime, 'image/gif')
  assert.equal(bestamMime(Buffer.from('<svg xmlns="x"><script/></svg>')).mime, 'image/svg+xml')
  assert.equal(bestamMime(Buffer.from('<?xml version="1.0"?><svg></svg>')).mime, 'image/svg+xml')
  assert.equal(bestamMime(Buffer.from('Hej på dig')).mime, 'text/plain; charset=utf-8')
  assert.equal(bestamMime(Buffer.from([0x00, 0x01, 0x02])).mime, 'application/octet-stream')
  assert.equal(
    bestamMime(Buffer.from('<html><script>alert(1)</script></html>')).mime,
    'text/plain; charset=utf-8',
  )
})

test('PNG och JPEG känns igen på sina signaturer', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])
  assert.equal(bestamMime(png).mime, 'image/png')
  assert.equal(bestamMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0])).mime, 'image/jpeg')
  assert.equal(
    bestamMime(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')).mime,
    'image/webp',
  )
})

test('OOXML känns igen utan att arkivet packas upp', async () => {
  const docx = await readFile(join(ROT, 'tests/fixtures/docx/enkel.docx'))
  const pptx = await readFile(join(ROT, 'tests/fixtures/pptx/text.pptx'))
  const xlsx = await readFile(join(ROT, 'tests/fixtures/xlsx/grund.xlsx'))
  assert.equal(bestamMime(docx).filtyp, 'docx')
  assert.equal(bestamMime(pptx).filtyp, 'pptx')
  assert.equal(bestamMime(xlsx).filtyp, 'xlsx')
})

test('endast säkra typer visas inline', () => {
  assert.equal(visasInline('application/pdf'), true)
  assert.equal(visasInline('image/png'), true)
  assert.equal(visasInline('text/plain; charset=utf-8'), true)
  assert.equal(visasInline('image/svg+xml'), false)
  assert.equal(visasInline('application/zip'), false)
  assert.equal(
    visasInline('application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    false,
  )
})

test('samtidigt namnbyte och stjärna bevaras både i vyn och efter omstart', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-drive-samtidigt-'))
  t.after(() => rm(dataDir, { recursive: true, force: true }))
  const drive = skapaDrive({ dataDir })
  const { id, version } = await drive.skapaMapp({ namn: 'Före' })
  const [svar] = await Promise.all([
    drive.ändra(id, { namn: 'Efter', version }),
    drive.växlaStjärna(id),
  ])
  assert.equal(svar.objekt.namn, 'Efter')
  for (const tjänst of [drive, skapaDrive({ dataDir })]) {
    const [post] = (await tjänst.lista()).objekt
    assert.equal(post.namn, 'Efter')
    assert.equal(post.stjarna, true)
    assert.equal(post.version, version + 2)
  }
})

test('sidvis sökning når förbi 200, sorterar numeriskt och begränsar svaret', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'sidor-'))
  t.after(() => rm(dataDir, { recursive: true, force: true }))
  const driv = skapaDrive({ dataDir })
  for (let i = 204; i >= 0; i--) await driv.skapaMapp({ namn: 'Åäö 🐾 ' + i })
  const läs = sida => driv.sok('åäö', new URLSearchParams({ sida, sortering: 'namn' }))
  const första = await läs(0)
  assert.equal(första.objekt.length, 100)
  assert.equal(första.objekt[2].namn, 'Åäö 🐾 2')
  const sista = await läs(99)
  assert.equal(sista.totalt, 205)
  assert.equal(sista.sida, 2)
  assert.equal(sista.objekt.length, 5)
  assert.equal(sista.objekt[4].namn, 'Åäö 🐾 204')
})

test('ett oläsbart ark får inte ta bort länkar i Drive vid omstart', async t => {
  const { skapaArk } = await import('../../server/ark.mjs')
  const { writeFile } = await import('node:fs/promises')
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-drive-lankar-'))
  t.after(() => rm(dataDir, { recursive: true, force: true }))
  const ark = await skapaArk(dataDir, { titel: 'Årsplan' })
  const före = await skapaDrive({ dataDir }).lista()
  assert.equal(före.objekt.length, 1)
  await writeFile(join(dataDir, 'ark', ark.id + '.json'), '{')
  const efter = await skapaDrive({ dataDir }).lista()
  assert.deepEqual(efter.objekt.map(p => p.id), före.objekt.map(p => p.id))
})
