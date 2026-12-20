import test from 'node:test'
import assert from 'node:assert/strict'
import { brev } from '../../server/export-format.mjs'
import { tolkaBrev } from '../../server/import-brev.mjs'

const post = {
  id: 'abc-123', datum: '2026-12-03T08:25:00.000Z',
  fran: { namn: 'Bo Åström', epost: 'bo@example.org' },
  till: [{ namn: 'Lo', epost: 'lo@example.org' }], kopia: [],
  amne: 'Välkommen till mötet 🐦',
  text: '<p>Hej <b>Lo</b> &amp; Bo<br>Från ön</p><p>From Sundet</p>',
  bilagor: [{ id: 'f', namn: 'Höst.txt' }],
}

test('mbox ger läsbar text med radbrytningar, svenskt ämne och binär bilaga', async () => {
  const data = Buffer.alloc(513, 255)
  const fil = { slag: 'binar', namn: 'Höst.txt', storlek: data.length }
  const driv = { hämta: () => fil, läsInnehåll: async () => ({ post: fil, data }) }
  const ut = await brev(post, driv)
  const [a, b] = tolkaBrev(Buffer.from(ut + ut), true)
  assert.equal(a.text.replaceAll('\r\n', '\n'), 'Hej Lo & Bo\nFrån ön\nFrom Sundet')
  assert.equal(b.amne, post.amne)
  assert.doesNotMatch(ut, /^Cc:/m)
  assert.match(ut, /filename\*=UTF-8''H%C3%B6st.txt/)
  const bilaga = ut.split('Content-Transfer-Encoding: base64\r\n\r\n')[2].split('\r\n--')[0]
  assert.deepEqual(Buffer.from(bilaga, 'base64'), data)
  assert.ok(bilaga.split('\r\n').every(rad => rad.length <= 76))
  await assert.rejects(brev(post, driv, Buffer.byteLength(ut) - 1), { status: 413 })
  assert.equal(await brev(post, driv, Buffer.byteLength(ut)), ut)
})

test('mbox kontrollerar verklig bilagestorlek inklusive Base64 före läsning', async () => {
  let läsningar = 0
  const driv = {
    hämta: () => ({ slag: 'binar', namn: 'stor.pdf', storlek: 10000 }),
    läsInnehåll: async () => { läsningar++ },
  }
  await assert.rejects(brev(post, driv, 12000), { status: 413 })
  assert.equal(läsningar, 0)
})

test('mbox redovisar borttagna bilagor och låter läsfel avbryta exporten', async () => {
  const saknas = Object.assign(new Error('Borttagen'), { status: 404 })
  const ut = await brev(post, { hämta() { throw saknas }, läsInnehåll: async () => { throw saknas } })
  const [brevtext] = tolkaBrev(Buffer.from(ut), true)
  assert.match(brevtext.text, /Bilaga saknas: Höst.txt/)
  const läsfel = Object.assign(new Error('Läsfel'), { code: 'EIO' })
  await assert.rejects(brev(post, {
    hämta: () => ({ slag: 'binar', namn: 'Höst.txt', storlek: 123 }),
    läsInnehåll: async () => { throw läsfel },
  }), { code: 'EIO' })
})

import { mkdtemp, rm } from 'node:fs/promises'
import { importera } from '../../server/import.mjs'
import { skapaDrive } from '../../server/drive.mjs'
import { listaMeddelanden, läggTillFilterRegel } from '../../server/mail.mjs'

test('ändrat ämne, kopia och bilaga överlever mbox och separat eml', async t => {
  const data = await mkdtemp('var/mail-byte-')
  t.after(() => rm(data, { recursive: true, force: true }))
  const driv = skapaDrive({ dataDir: data })
  const bytes = Buffer.from([255, 0, 130])
  const fil = { slag: 'binar', namn: 'Höst.txt', storlek: bytes.length }
  const rot = await brev({ ...post, bilagor: [] }, driv)
  const svar = await brev({ ...post, id: 'xyz', svarTill: post.id, trad: post.id, amne: 'Ändrat',
    kopia: [{ namn: 'Åsa, Ö', epost: 'asa@example.org' }] }, {
    hämta: () => fil, läsInnehåll: async () => ({ data: bytes }),
  }, Infinity, { eml: true })
  assert.match(svar, /^From: /)
  assert.match(svar, /In-Reply-To: <abc-123@ting.invalid>/)
  for (const [stig, text] of [['svar.eml', svar], ['rot.mbox', rot]]) {
    const filer = [{ stig, base64: Buffer.from(text).toString('base64') }]
    const { bekräfta } = await importera(data, driv, { filer })
    const { poster } = await importera(data, driv, { filer, bekräfta })
    assert.ok(poster.every(p => p.status === 'Importerad'))
  }
  const alla = await listaMeddelanden(data)
  assert.equal(alla.length, 2)
  assert.equal(alla[0].trad, alla[1].trad)
  const ändrat = alla.find(p => p.amne === 'Ändrat')
  assert.equal(ändrat.till[0].epost, 'lo@example.org')
  assert.equal(ändrat.kopia[0].namn, 'Åsa, Ö')
  assert.equal(ändrat.bilagor[0].namn, 'Höst.txt')
  assert.deepEqual((await driv.läsInnehåll(ändrat.bilagor[0].id)).data, bytes)
})

test('kombinerade regler kräver båda villkoren, gamla avsändarregler fortsätter gälla', async t => {
  const data = await mkdtemp('var/mail-filter-')
  t.after(() => rm(data, { recursive: true, force: true }))
  const driv = skapaDrive({ dataDir: data })
  await läggTillFilterRegel(data, { avsändareInnehåller: 'Bo', etikett: 'Bo' })
  await läggTillFilterRegel(data, { avsändareInnehåller: 'Bo', ämneInnehåller: 'ÄPPLE', etikett: 'Frukt', stjarna: true })
  const filer = ['Päron', 'Äpple'].map(namn => ({ stig: namn + '.eml',
    base64: Buffer.from('From: Bo <bo@example.org>\nSubject: ' + namn + '\n\nHej').toString('base64') }))
  const { bekräfta } = await importera(data, driv, { filer })
  await importera(data, driv, { filer, bekräfta })
  const alla = await listaMeddelanden(data)
  assert.deepEqual(alla.find(p => p.amne === 'Päron').etiketter, ['Bo'])
  assert.equal(alla.find(p => p.amne === 'Äpple').stjarna, true)
})

test('avbruten import tar undan bilagor som inte fick något brev', async t => {
  const data = await mkdtemp('var/mail-avbrott-')
  t.after(() => rm(data, { recursive: true, force: true }))
  const driv = skapaDrive({ dataDir: data })
  const rå = 'From: Bo <bo@example.org>\nContent-Type: multipart/mixed; boundary="b"\n\n' +
    '--b\nContent-Disposition: attachment; filename="ett.txt"\n\n1\n' +
    '--b\nContent-Disposition: attachment; filename="tva.txt"\n\n2\n--b--'
  const filer = [{ stig: 'två.eml', base64: Buffer.from(rå).toString('base64') }]
  const { bekräfta } = await importera(data, driv, { filer })
  const { poster } = await importera(data, { ...driv, async laddaUpp(fil) {
    if (fil.namn === 'tva.txt') throw new Error('Simulerat fel')
    return driv.laddaUpp(fil)
  } }, { filer, bekräfta })
  assert.equal(poster[0].status, 'Misslyckades')
  assert.deepEqual((await driv.lista()).objekt.map(fil => fil.namn), ['två.eml'])
  assert.deepEqual((await driv.papperskorg()).objekt.map(fil => fil.namn), ['ett.txt'])
  assert.equal((await listaMeddelanden(data)).length, 0)
})

test('förhandsgranskningen varnar om fler än tio bilagor i samma brev', async t => {
  const data = await mkdtemp('var/mail-bilagor-')
  t.after(() => rm(data, { recursive: true, force: true }))
  const driv = skapaDrive({ dataDir: data })
  const rå = 'From: Bo <bo@example.org>\nContent-Type: multipart/mixed; boundary="b"\n\n' +
    '--b\nContent-Disposition: attachment; filename="prov.txt"\n\n1\n'.repeat(11) + '--b--'
  const filer = [{ stig: 'elva.eml', base64: Buffer.from(rå).toString('base64') }]
  const { poster } = await importera(data, driv, { filer })
  assert.match(poster[0].varning, /10.*Drive/)
  assert.equal((await driv.lista()).objekt.length, 0)
})
