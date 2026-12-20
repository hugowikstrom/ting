import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startaAuth } from './hjalp.mjs'

// Skrivvägar i ting, kontor och auth. Kontrollen ska ske före routing,
// kroppsläsning och behörighetsbeslut, även för publika anrop.
const objekt = ['dokument', 'ark', 'presentationer', 'ritningar', 'projekt',
  'uppgifter/listor', 'uppgifter/uppgifter', 'kalender', 'mail/meddelanden', 'kontakter']
const enskilda = [...objekt, 'drive/objekt'].map(namn => namn + '/id')
const vägar = {
  POST: [
    ...objekt, 'projekt/id', 'kanaler/inkommande', 'ai/text', 'ai/skapa',
    'dokument/import', 'ark/import', 'presentationer/import',
    'dokument/id/versioner', 'dokument/id/versioner/1/aterstall',
    'drive/mappar', 'drive/filer', 'drive/skapa', 'drive/zip',
    ...['oppna', 'stjarna', 'oppnad', 'kopiera', 'dela/lank', 'dela/bjud-in',
      'versioner', 'versioner/1/aterstall', 'aterstall'].map(val => 'drive/objekt/id/' + val),
    'personer/forhandsgranska', 'personer/importera', 'kalender/importera', 'kalender/id/svar',
    'moten', ...['signal', 'chatt', 'media', 'lamna', 'reaktion', 'tysta-alla',
      'slapp-in', 'neka'].map(val => 'moten/id/' + val),
    'mail/meddelanden/id/skicka', 'mail/meddelanden/id/stjarna', 'mail/inkommande',
    'mail/filterregler', ...['forslag', 'svara', 'las', 'olast', 'flytta',
      'aterstall', 'arkivera'].map(val => 'mail/tradar/id/' + val),
    ...['aterstall', 'radera', 'sammanfoga', 'favorit'].map(val => 'kontakter/id/' + val),
    ...['logga-in', 'logga-ut', 'verifiera/begar', 'verifiera/bekrafta',
      'lank/begar', 'lank/bekrafta'].map(val => 'autentisering/' + val),
  ],
  PUT: [...enskilda, 'anvandare/id', 'mail/inkorg/installningar', 'mail/etiketter/id/farg'],
  DELETE: [...enskilda, 'drive/objekt/id/dela/lank', 'drive/objekt/id/dela/bjud-in/person',
    'drive/objekt/id/permanent', 'mail/inkorg/larande', 'mail/filterregler/id'],
  PATCH: ['framtida-vag'],
}

test('främmande Origin avvisas före alla skrivvägar även med giltig session', async () => {
  const s = await startaAuth()
  try {
    const { cookie } = await s.loggaIn()
    for (const [method, stigar] of Object.entries(vägar)) {
      for (const stig of stigar) {
        const { svar, data } = await s.json('/api/' + stig, {
          method, headers: { cookie, origin: 'https://annan.example' },
        })
        assert.equal(svar.status, 403, method + ' ' + stig)
        assert.equal(data.fel, 'Ogiltig origin')
      }
    }
  } finally {
    await s.stäng()
  }
})
