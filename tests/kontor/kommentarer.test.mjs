// Saneringen av kommentarer delas av Skrivaren, Kalkylark, Presentationer,
// Rita och Projekt. Den här filen rör bara den gemensamma funktionen.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { saneraKommentarer } from '../../server/dokument.mjs'

test('ett svar behåller vilken kommentar det hör till', () => {
  const rot = randomUUID()
  const ut = saneraKommentarer([
    { id: rot, text: 'Fråga om rubriken' },
    { id: randomUUID(), text: 'Svar på frågan', svarPa: rot },
  ], { författare: 'Anna Ek' })
  assert.equal(ut.length, 2)
  assert.equal(ut[0].svarPa, undefined)
  assert.equal(ut[1].svarPa, rot)
})

test('ett svar på något som inte finns blir en vanlig kommentar', () => {
  const ut = saneraKommentarer([
    { id: randomUUID(), text: 'Hänger löst', svarPa: randomUUID() },
    { id: randomUUID(), text: 'Trasigt id', svarPa: 'inte-ett-id' },
  ])
  assert.equal(ut.length, 2)
  assert.ok(ut.every((post) => post.svarPa === undefined))
})

test('svar på svar flyttas upp till trådens rot', () => {
  const rot = randomUUID()
  const svar = randomUUID()
  const ut = saneraKommentarer([
    { id: rot, text: 'Rot' },
    { id: svar, text: 'Svar', svarPa: rot },
    { id: randomUUID(), text: 'Svar på svar', svarPa: svar },
  ])
  assert.equal(ut[2].svarPa, rot, 'trådar är en nivå djupa')
})

test('en kommentar kan inte svara på sig själv', () => {
  const id = randomUUID()
  const ut = saneraKommentarer([{ id, text: 'Jag själv', svarPa: id }])
  assert.equal(ut[0].svarPa, undefined)
})
