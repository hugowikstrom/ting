import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hashLosenord, verifieraLosenord } from '../../server/auth.mjs'

test('lösenord hashas med scrypt och verifieras timing-säkert', async () => {
  const hash = await hashLosenord('demo1234')
  assert.match(hash, /^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/)
  assert.equal(await verifieraLosenord('demo1234', hash), true)
  assert.equal(await verifieraLosenord('demo12345', hash), false)
  assert.equal(await verifieraLosenord('', hash), false)
})

test('två hashningar av samma lösenord får olika salt', async () => {
  const a = await hashLosenord('samma-lösenord')
  const b = await hashLosenord('samma-lösenord')
  assert.notEqual(a, b)
  assert.equal(await verifieraLosenord('samma-lösenord', a), true)
  assert.equal(await verifieraLosenord('samma-lösenord', b), true)
})

test('trasig hash avvisas utan kast', async () => {
  assert.equal(await verifieraLosenord('x', 'inte-en-hash'), false)
  assert.equal(await verifieraLosenord('x', null), false)
})
