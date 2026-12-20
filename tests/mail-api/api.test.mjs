import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'

async function medKonto(s) {
  const inloggad = await s.loggaIn()
  return { ...inloggad, headers: { cookie: inloggad.cookie } }
}

test('utkast, skicka, trådar, sökning och stjärna', async () => {
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const användare = await s.json('/api/anvandare', { headers: hugo.headers })
    const anna = användare.data.anvandare.find((post) => post.epost === 'test-anna@example.org')

    const utkast = await s.json('/api/mail/meddelanden', {
      ...jsonInit({
        amne: 'Veckans status',
        text: 'Hej! Här är veckans status.',
        till: [anna.id, 'extern@example.com'],
        mapp: 'utkast',
      }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(utkast.svar.status, 201)
    assert.equal(utkast.data.meddelande.mapp, 'utkast')
    assert.equal(utkast.data.meddelande.till.length, 2)
    assert.equal(utkast.data.meddelande.till[0].epost, 'test-anna@example.org')
    assert.equal(utkast.data.meddelande.till[1].epost, 'extern@example.com')
    assert.equal(utkast.data.meddelande.fran.epost, 'test-hugo@example.org')
    const id = utkast.data.meddelande.id

    const utkastlista = await s.json('/api/mail/tradar?mapp=utkast', { headers: hugo.headers })
    assert.equal(utkastlista.data.tradar.length, 1)
    assert.equal(utkastlista.data.tradar[0].amne, 'Veckans status')

    const skickat = await s.json(`/api/mail/meddelanden/${id}/skicka`, {
      ...jsonInit({ version: 1 }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(skickat.svar.status, 200)
    assert.equal(skickat.data.meddelande.mapp, 'skickat')
    assert.equal(skickat.data.meddelande.las, true)

    const skickatlista = await s.json('/api/mail/tradar?mapp=skickat', { headers: hugo.headers })
    assert.equal(skickatlista.data.tradar.length, 1)

    const svar = await s.json('/api/mail/meddelanden', {
      ...jsonInit({
        typ: 'svar',
        svarTill: id,
        amne: 'Veckans status',
        text: 'Tack!',
        till: [anna.id],
      }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(svar.svar.status, 201)
    assert.equal(svar.data.meddelande.trad, utkast.data.meddelande.trad)
    assert.equal(svar.data.meddelande.amne, 'Re: Veckans status')

    const vidare = await s.json('/api/mail/meddelanden', {
      ...jsonInit({
        typ: 'vidarebefordran',
        svarTill: id,
        amne: 'Veckans status',
        text: 'Fwd',
        till: [anna.id],
      }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(vidare.svar.status, 201)
    assert.notEqual(vidare.data.meddelande.trad, utkast.data.meddelande.trad)
    assert.equal(vidare.data.meddelande.amne, 'Fwd: Veckans status')

    const sök = await s.json('/api/mail/tradar?mapp=skickat&q=veckans', {
      headers: hugo.headers,
    })
    assert.equal(sök.data.tradar.length, 1)

    const stjärna = await s.json(`/api/mail/meddelanden/${id}/stjarna`, {
      ...jsonInit({}, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(stjärna.svar.status, 200)
    assert.equal(stjärna.data.meddelande.stjarna, true)
    const stjärnlista = await s.json('/api/mail/tradar?mapp=stjarna', { headers: hugo.headers })
    assert.equal(stjärnlista.data.tradar.length, 1)
  } finally {
    await s.stäng()
  }
})

test('inkorg, oläst, flytt, återställning och översikt', async () => {
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const användare = await s.json('/api/anvandare', { headers: hugo.headers })
    const anna = användare.data.anvandare.find((post) => post.epost === 'test-anna@example.org')

    const inkommet = await s.json('/api/mail/meddelanden', {
      ...jsonInit({
        amne: 'Mötesprotokoll',
        text: 'Bifogat protokoll från mötet.',
        till: [hugo.data.anvandare.id],
        fran: [anna.id],
        mapp: 'inkorg',
        las: false,
      }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(inkommet.svar.status, 201)
    const trad = inkommet.data.meddelande.trad

    const översikt = await s.json('/api/mail/oversikt', { headers: hugo.headers })
    assert.equal(översikt.data.oversikt.antal.inkorg, 1)

    const tråd = await s.json(`/api/mail/tradar/${trad}`, { headers: hugo.headers })
    assert.equal(tråd.svar.status, 200)
    assert.equal(tråd.data.meddelanden.length, 1)

    const läst = await s.json(`/api/mail/tradar/${trad}/las`, {
      ...jsonInit({}, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(läst.svar.status, 200)
    assert.equal(läst.data.meddelanden[0].las, true)

    const skräp = await s.json(`/api/mail/tradar/${trad}/flytta`, {
      ...jsonInit({ mapp: 'skrap' }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(skräp.svar.status, 200)
    assert.equal(skräp.data.meddelanden[0].mapp, 'skrap')
    assert.equal(skräp.data.meddelanden[0].tidigareMapp, 'inkorg')

    const skräplista = await s.json('/api/mail/tradar?mapp=skrap', { headers: hugo.headers })
    assert.equal(skräplista.data.tradar.length, 1)

    const åter = await s.json(`/api/mail/tradar/${trad}/aterstall`, {
      ...jsonInit({}, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(åter.svar.status, 200)
    assert.equal(åter.data.meddelanden[0].mapp, 'inkorg')

    const dåligMapp = await s.json(`/api/mail/tradar/${trad}/flytta`, {
      ...jsonInit({ mapp: 'fel' }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(dåligMapp.svar.status, 400)
  } finally {
    await s.stäng()
  }
})

test('utan mottagare går det inte att skicka', async () => {
  const s = await startaAuth()
  try {
    const hugo = await medKonto(s)
    const utkast = await s.json('/api/mail/meddelanden', {
      ...jsonInit({ amne: 'Tomt', text: 'Ingen mottagare' }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(utkast.svar.status, 201)
    const skicka = await s.json(`/api/mail/meddelanden/${utkast.data.meddelande.id}/skicka`, {
      ...jsonInit({ version: 1 }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    assert.equal(skicka.svar.status, 400)
  } finally {
    await s.stäng()
  }
})

test('Släng kräver aktuell utkastversion även efter en ändring från en annan flik', async t => {
  const s = await startaAuth()
  t.after(s.stäng)
  const { headers } = await medKonto(s)
  const skriv = (stig, kropp, metod) => s.json(stig, {
    ...jsonInit(kropp, metod), headers: { ...headers, 'content-type': 'application/json' },
  })
  const bas = '/api/mail/meddelanden'
  const { data } = await skriv(bas, { text: 'Första' }, 'POST')
  const stig = bas + '/' + data.meddelande.id
  await skriv(stig, { text: 'Andra', version: 1 }, 'PUT')
  assert.equal((await skriv(stig, { version: 1 }, 'DELETE')).svar.status, 409)
  assert.equal((await skriv(stig, {}, 'DELETE')).svar.status, 409)
  assert.equal((await s.json(stig, { headers })).data.meddelande.text, 'Andra')
  assert.equal((await skriv(stig, { version: 2 }, 'DELETE')).svar.status, 204)
  assert.equal((await s.json(stig, { headers })).svar.status, 404)
})

test('kontorets medlemmar delar brev, utkast och Drive-bilagor, utloggade nekas', async t => {
  const s = await startaAuth()
  t.after(s.stäng)
  const hugo = await medKonto(s)
  const anna = await s.loggaIn('test-anna@example.org')
  assert.ok(anna.cookie && anna.cookie !== hugo.cookie)
  const fil = await s.json('/api/drive/filer?namn=Prov.txt', {
    method: 'POST', headers: hugo.headers, body: Buffer.from('Delad fil'),
  })
  assert.ok(fil.data.id)
  for (const mapp of ['inkorg', 'utkast']) {
    const { data } = await s.json('/api/mail/meddelanden', {
      ...jsonInit({ mapp, text: mapp, bilagor: [fil.data] }, 'POST'),
      headers: { 'content-type': 'application/json', ...hugo.headers },
    })
    const stig = '/api/mail/meddelanden/' + data.meddelande.id
    const brev = await s.json(stig, { headers: { cookie: anna.cookie } })
    assert.equal(brev.data.meddelande.text, mapp)
    const länk = '/api/drive/objekt/' + brev.data.meddelande.bilagor[0].id + '/innehall'
    const hämtad = await fetch(s.bas + länk, { headers: { cookie: anna.cookie } })
    assert.equal(await hämtad.text(), 'Delad fil')
    for (const väg of [stig, länk, '/api/mail/tradar/' + data.meddelande.trad]) {
      assert.equal((await s.json(väg)).svar.status, 401)
    }
  }
})

test('läsmarkering av tråd och ändring av utkast behåller båda ändringarna', async t => {
  const { skapaMeddelande, lasMeddelande, markeraTrådLäst, sparaMeddelande } = await import('../../server/mail.mjs')
  const s = await startaAuth()
  t.after(s.stäng)
  const { id, trad } = await skapaMeddelande(s.dataDir, { text: 'Första' })
  await Promise.all([
    sparaMeddelande(s.dataDir, id, { version: 1, text: 'Andra' }),
    markeraTrådLäst(s.dataDir, trad),
  ])
  const post = await lasMeddelande(s.dataDir, id)
  assert.equal(post.text, 'Andra')
  assert.equal(post.las, true)
  assert.equal(post.version, 3)
})
