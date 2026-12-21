import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'
import { taEmot, väljExempel } from '../../server/inkorg.mjs'

// En AI-stubbe som minns vad den fick, så testerna kan se att tidigare svar
// faktiskt skickas med som förebild.
function stubbe({ auto = false } = {}) {
  const anrop = []
  const chatta = async ({ meddelanden }) => {
    anrop.push(meddelanden)
    return {
      modell: 'stubbe',
      text: JSON.stringify({
        sammanfattning: 'Vill veta öppettider.',
        forslag: [
          { etikett: 'Ja', text: 'Ja, det går bra!' },
          { etikett: 'Nej', text: 'Tyvärr inte den här veckan.' },
          { etikett: 'Fråga', text: 'Vilken dag tänkte du?' },
        ],
        auto: { svara: auto, text: 'Tack, vi har tagit emot ditt meddelande.', skal: 'kvittens' },
      }),
    }
  }
  return { anrop, chatta }
}

async function inloggad(s) {
  const svar = await s.loggaIn()
  return { 'content-type': 'application/json', cookie: svar.cookie }
}

test('webhooken kräver nyckel och samlar en chatt i en tråd', async () => {
  const ai = stubbe()
  const s = await startaAuth({ ai })
  try {
    const headers = await inloggad(s)
    const utan = await s.json('/api/kanaler/inkommande', jsonInit({ kanal: 'whatsapp', fran: { namn: 'Lisa' }, text: 'Hej' }, 'POST'))
    assert.equal(utan.svar.status, 401)

    const inst = await s.json('/api/mail/inkorg/installningar', { headers })
    const nyckel = inst.data.installningar.nyckel
    assert.ok(nyckel.length >= 32)
    const frågesträng = await s.json('/api/kanaler/inkommande?nyckel=' + encodeURIComponent(nyckel),
      jsonInit({ kanal: 'whatsapp', fran: { namn: 'Lisa' }, text: 'Hej' }, 'POST'))
    assert.equal(frågesträng.svar.status, 401)
    const medNyckel = { 'content-type': 'application/json', authorization: `Bearer ${nyckel}` }

    const första = await s.json('/api/kanaler/inkommande', {
      method: 'POST',
      headers: medNyckel,
      body: JSON.stringify({ kanal: 'whatsapp', fran: { namn: 'Lisa', handtag: '+46701234567' }, text: 'Har ni öppet på lördag?', externId: 'm1' }),
    })
    assert.equal(första.svar.status, 201)
    const om = await s.json('/api/kanaler/inkommande', {
      method: 'POST',
      headers: medNyckel,
      body: JSON.stringify({ kanal: 'whatsapp', fran: { namn: 'Lisa', handtag: '+46701234567' }, text: 'Har ni öppet på lördag?', externId: 'm1' }),
    })
    assert.equal(om.svar.status, 200)
    assert.equal(om.data.dubblett, true)
    const andra = await s.json('/api/kanaler/inkommande', {
      method: 'POST',
      headers: medNyckel,
      body: JSON.stringify({ kanal: 'whatsapp', fran: { namn: 'Lisa', handtag: '+46701234567' }, text: 'Och på söndag?', externId: 'm2' }),
    })
    assert.equal(andra.data.trad, första.data.trad)

    const lista = await s.json('/api/mail/tradar?mapp=inkorg&kanal=whatsapp', { headers })
    assert.equal(lista.data.tradar.length, 1)
    assert.equal(lista.data.tradar[0].kanal, 'whatsapp')
    assert.equal(lista.data.tradar[0].antal, 2)
    assert.equal(lista.data.tradar[0].väntarSvar, true)
    const epost = await s.json('/api/mail/tradar?mapp=inkorg&kanal=epost', { headers })
    assert.equal(epost.data.tradar.length, 0)
    const översikt = await s.json('/api/mail/oversikt', { headers })
    assert.equal(översikt.data.oversikt.kanaler.whatsapp.olast, 2)
  } finally {
    await s.stäng()
  }
})

test('förslag cachas, snabbsvar skickas och nästa förslag lär av svaret', async () => {
  const ai = stubbe()
  const s = await startaAuth({ ai })
  try {
    const headers = await inloggad(s)
    await s.json('/api/mail/inkorg/installningar', {
      ...jsonInit({ kanaler: { messenger: { lage: 'manuellt' } }, stil: 'Skriv alltid du, aldrig ni.' }),
      headers,
    })
    const in1 = await s.json('/api/mail/inkommande', {
      ...jsonInit({ kanal: 'messenger', fran: { namn: 'Olle', handtag: 'olle.b' }, text: 'Kan jag hämta paketet imorgon?' }, 'POST'),
      headers,
    })
    assert.equal(in1.svar.status, 201)
    const trad = in1.data.meddelande.trad
    assert.equal(ai.anrop.length, 0, 'manuellt läge ska inte anropa AI i förväg')

    const f1 = await s.json(`/api/mail/tradar/${trad}/forslag`, { headers })
    assert.equal(f1.svar.status, 200)
    assert.equal(f1.data.forslag.forslag.length, 3)
    assert.match(ai.anrop[0][0].content, /aldrig ni/)
    const f2 = await s.json(`/api/mail/tradar/${trad}/forslag`, { headers })
    assert.equal(f2.data.forslag.cachad, true)
    assert.equal(ai.anrop.length, 1)

    const svar = await s.json(`/api/mail/tradar/${trad}/svara`, {
      ...jsonInit({ text: 'Japp, kom förbi efter tio!', forslag: 'Ja, det går bra!' }, 'POST'),
      headers,
    })
    assert.equal(svar.svar.status, 201)
    assert.equal(svar.data.meddelande.mapp, 'skickat')
    assert.equal(svar.data.meddelande.kanal, 'messenger')
    assert.equal(svar.data.meddelande.till[0].handtag, 'olle.b')
    assert.equal(svar.data.meddelande.leverans, 'lokal')

    const besvarad = await s.json(`/api/mail/tradar/${trad}/forslag`, { headers })
    assert.equal(besvarad.data.forslag.besvarad, true)

    const inst = await s.json('/api/mail/inkorg/installningar', { headers })
    assert.equal(inst.data.larande.antal, 1)
    assert.equal(inst.data.larande.senaste[0].andrat, true)

    // Nästa meddelande från samma person: det egna svaret ska vara förebild.
    await s.json('/api/mail/inkommande', {
      ...jsonInit({ kanal: 'messenger', fran: { namn: 'Olle', handtag: 'olle.b' }, text: 'Tack! Går det bra på fredag också?' }, 'POST'),
      headers,
    })
    await s.json(`/api/mail/tradar/${trad}/forslag`, { headers })
    assert.match(ai.anrop.at(-1)[0].content, /Japp, kom förbi efter tio!/)
    assert.match(ai.anrop.at(-1)[0].content, /AI föreslog först: Ja, det går bra!/)

    await s.json('/api/mail/inkorg/larande', { method: 'DELETE', headers })
    const tomt = await s.json('/api/mail/inkorg/installningar', { headers })
    assert.equal(tomt.data.larande.antal, 0)
  } finally {
    await s.stäng()
  }
})

test('autosvar skickas bara när läget är auto och modellen bedömer det ofarligt', async () => {
  const s = await startaAuth()
  const mottaget = []
  const mottagare = createServer((req, res) => {
    let kropp = ''
    req.on('data', (bit) => { kropp += bit })
    req.on('end', () => {
      mottaget.push(JSON.parse(kropp))
      res.end('ok')
    })
  })
  await new Promise((klar) => mottagare.listen(0, '127.0.0.1', klar))
  try {
    const headers = await inloggad(s)
    await s.json('/api/mail/inkorg/installningar', {
      ...jsonInit({ kanaler: { webbchatt: { lage: 'auto', utUrl: `http://127.0.0.1:${mottagare.address().port}/ut` } } }),
      headers,
    })

    const osäker = await taEmot(s.dataDir, { kanal: 'webbchatt', fran: { namn: 'Besökare 1' }, text: 'Jag vill ha pengarna tillbaka.' }, { chatta: stubbe({ auto: false }).chatta })
    assert.equal((await osäker.efterarbete).autosvar, null)

    const säker = await taEmot(s.dataDir, { kanal: 'webbchatt', fran: { namn: 'Besökare 2', handtag: 'b2' }, text: 'Hej, har ni fått mitt formulär?', externTrad: 'session-2' }, { chatta: stubbe({ auto: true }).chatta })
    const resultat = await säker.efterarbete
    assert.equal(resultat.autosvar.autosvar, true)
    assert.equal(resultat.autosvar.leverans, 'skickad')
    assert.equal(resultat.autosvar.fran.namn, 'Test Hugo')
    assert.equal(mottaget.length, 1)
    assert.equal(mottaget[0].externTrad, 'session-2')
    assert.equal(mottaget[0].autosvar, true)

    // Spärren: högst tre autosvar per tråd och timme.
    for (let i = 0; i < 4; i += 1) {
      const fler = await taEmot(s.dataDir, { kanal: 'webbchatt', fran: { namn: 'Besökare 2', handtag: 'b2' }, text: `Hallå ${i}?`, externTrad: 'session-2' }, { chatta: stubbe({ auto: true }).chatta })
      await fler.efterarbete
    }
    assert.equal(mottaget.length, 3)

    // Autosvar ska inte läras in som användarens egen stil.
    const inst = await s.json('/api/mail/inkorg/installningar', { headers })
    assert.equal(inst.data.larande.antal, 0)
  } finally {
    await new Promise((klar) => mottagare.close(klar))
    await s.stäng()
  }
})

test('bara admin får sätta utgående adress, och exempel rankas efter likhet', async () => {
  const s = await startaAuth()
  try {
    const anna = await s.loggaIn('test-anna@example.org')
    const headers = { 'content-type': 'application/json', cookie: anna.cookie }
    const svar = await s.json('/api/mail/inkorg/installningar', {
      ...jsonInit({ kanaler: { sms: { lage: 'manuellt', utUrl: 'http://example.com/ut' } } }),
      headers,
    })
    assert.equal(svar.data.installningar.kanaler.sms.lage, 'manuellt')
    assert.equal(svar.data.installningar.kanaler.sms.utUrl, '')
    assert.equal(svar.data.installningar.nyckel, undefined)
  } finally {
    await s.stäng()
  }

  const valda = väljExempel([
    { anvandare: 'a', kanal: 'epost', fran: 'x@y.se', inkommande: 'faktura betalning', svar: '1' },
    { anvandare: 'a', kanal: 'sms', fran: '+4670', inkommande: 'lunch torsdag', svar: '2' },
    { anvandare: 'b', kanal: 'epost', fran: 'z@y.se', inkommande: 'något helt annat', svar: '3' },
  ], { anvandare: 'a', kanal: 'sms', fran: '+4670', text: 'lunch igen på torsdag?' }, 1)
  assert.equal(valda[0].svar, '2')
})

test('inkommande brev utan vald AI-inställning anropar inte modellen', async () => {
  const ai = stubbe()
  const s = await startaAuth({ ai })
  try {
    const headers = await inloggad(s)
    const svar = await s.json('/api/mail/inkommande', {
      ...jsonInit({ kanal: 'messenger', fran: { namn: 'Lisa', handtag: 'abc' }, text: 'Hej' }, 'POST'),
      headers,
    })
    assert.equal(svar.svar.status, 201)
    await s.json('/api/mail/tradar?mapp=inkorg', { headers })
    assert.equal(ai.anrop.length, 0)
  } finally {
    await s.stäng()
  }
})
