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
