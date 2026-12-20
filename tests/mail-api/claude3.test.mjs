// Varv claude-3: fel som den oberoende läsningen av Mail hittade, och de nya
// funktionerna (ångra sändning, schemalagd sändning, mallar).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonInit, startaAuth } from '../auth-api/hjalp.mjs'
import { listaTrådar, skapaMeddelande, skickaMeddelande } from '../../server/mail.mjs'

async function inloggad(s, epost) {
  const svar = await s.loggaIn(epost)
  return { 'content-type': 'application/json', cookie: svar.cookie }
}

function post(headers, kropp, metod = 'POST') {
  return { method: metod, headers, body: JSON.stringify(kropp) }
}

test('inkommande text med vinkelparenteser och & bevaras ordagrant', async () => {
  const s = await startaAuth()
  try {
    const headers = await inloggad(s)
    // Manuellt läge: annars ber efterarbetet språkmodellen om ett förslag i
    // bakgrunden och skriver det till datakatalogen medan testet städar.
    await s.json('/api/mail/inkorg/installningar', {
      ...jsonInit({ kanaler: { epost: { lage: 'manuellt' } } }),
      headers,
    })
    const text = 'Skriv till Lisa <lisa@example.com> om x<y och a & b.\n<script>alert(1)</script>'
    const in1 = await s.json('/api/mail/inkommande', post(headers, {
      kanal: 'epost', fran: { namn: 'Kund', epost: 'kund@example.com' }, amne: 'Vinklar', text,
    }))
    assert.equal(in1.svar.status, 201)
    // Lagrad text är HTML: det som kom in som ren text ska vara kodat.
    assert.equal(in1.data.meddelande.text.includes('<script>'), false)
    assert.match(in1.data.meddelande.text, /&lt;lisa@example\.com&gt;/)
    assert.match(in1.data.meddelande.text, /a &amp; b/)

    const lista = await s.json('/api/mail/tradar?mapp=inkorg', { headers })
    const rad = lista.data.tradar.find((tråd) => tråd.amne === 'Vinklar')
    assert.equal(rad.snippet, 'Skriv till Lisa <lisa@example.com> om x<y och a & b. <script>alert(1)</script>')

    // Snabbsvaret skrivs i en vanlig textruta och är också ren text.
    const svar = await s.json(`/api/mail/tradar/${rad.trad}/svara`, post(headers, { text: 'Pris < 100 kr & moms' }))
    assert.equal(svar.svar.status, 201)
    assert.equal(svar.data.meddelande.text, 'Pris &lt; 100 kr &amp; moms')
  } finally {
    await s.stäng()
  }
})

test('utdraget i listan visar tecken, inte HTML-koder', async () => {
  const s = await startaAuth()
  try {
    const headers = await inloggad(s)
    await s.json('/api/mail/meddelanden', post(headers, {
      amne: 'Koder', text: 'Kaffe &amp; bulle<br>kl&nbsp;10 &lt;i dag&gt; &quot;ja&quot; &#229;&#x4E;', till: ['a@example.com'], mapp: 'inkorg',
    }))
    const lista = await s.json('/api/mail/tradar?mapp=inkorg', { headers })
    assert.equal(lista.data.tradar[0].snippet, 'Kaffe & bulle kl 10 <i dag> "ja" åN')
  } finally {
    await s.stäng()
  }
})

test('sökning letar i texten, inte i HTML-taggar, och kräver alla ord', async () => {
  const s = await startaAuth()
  try {
    const headers = await inloggad(s)
    await s.json('/api/mail/meddelanden', post(headers, {
      amne: 'Rapport', text: '<p>Budgeten &amp; &quot;prognosen&quot;</p><ul><li>första</li></ul><a href="https://example.com/strong">länk</a>', till: ['a@example.com'], mapp: 'inkorg',
    }))
    const sök = async (q) => (await s.json(`/api/mail/tradar?mapp=alla&q=${encodeURIComponent(q)}`, { headers })).data.tradar.length
    assert.equal(await sök('href'), 0, 'attributnamn ska inte ge träff')
    assert.equal(await sök('quot'), 0, 'HTML-koder ska inte ge träff')
    assert.equal(await sök('li'), 0, 'taggnamn ska inte ge träff')
    assert.equal(await sök('budgeten & "prognosen"'), 1, 'tecken söks som de visas')
    assert.equal(await sök('prognosen rapport'), 1, 'ord i ämne och text i valfri ordning')
    assert.equal(await sök('prognosen saknas'), 0, 'alla ord måste finnas')
  } finally {
    await s.stäng()
  }
})

test('stjärnan på en tråd går att ta bort även när ett äldre brev bär den', async () => {
  const s = await startaAuth()
  try {
    const headers = await inloggad(s)
    const första = await s.json('/api/mail/meddelanden', post(headers, {
      amne: 'Stjärna', text: 'ett', till: ['a@example.com'], mapp: 'inkorg',
    }))
    await s.json(`/api/mail/meddelanden/${första.data.meddelande.id}/stjarna`, post(headers, {}))
    await s.json('/api/mail/meddelanden', post(headers, {
      typ: 'svar', svarTill: första.data.meddelande.id, text: 'två', till: ['a@example.com'], mapp: 'inkorg',
    }))
    const trad = första.data.meddelande.trad
    const före = await s.json('/api/mail/tradar?mapp=inkorg', { headers })
    assert.equal(före.data.tradar[0].stjarna, true)

    const av = await s.json(`/api/mail/tradar/${trad}/stjarna`, post(headers, { stjarna: false }))
    assert.equal(av.svar.status, 200)
    const efter = await s.json('/api/mail/tradar?mapp=inkorg', { headers })
    assert.equal(efter.data.tradar[0].stjarna, false)
    assert.equal((await s.json('/api/mail/tradar?mapp=stjarna', { headers })).data.tradar.length, 0)

    const på = await s.json(`/api/mail/tradar/${trad}/stjarna`, post(headers, { stjarna: true }))
    assert.equal(på.data.meddelanden.filter((brev) => brev.stjarna).length, 1)
    assert.equal(på.data.meddelanden.at(-1).stjarna, true)
  } finally {
    await s.stäng()
  }
})

test('ett skickat eller mottaget brev kan inte skrivas om i efterhand', async () => {
  const s = await startaAuth()
  try {
    const headers = await inloggad(s)
    const utkast = await s.json('/api/mail/meddelanden', post(headers, {
      amne: 'Avtal', text: 'Vi betalar 100 kr.', till: ['a@example.com'],
    }))
    const id = utkast.data.meddelande.id
    const skickat = await s.json(`/api/mail/meddelanden/${id}/skicka`, post(headers, { version: 1 }))
    assert.equal(skickat.data.meddelande.mapp, 'skickat')

    const ändrat = await s.json(`/api/mail/meddelanden/${id}`, post(headers, {
      version: skickat.data.meddelande.version,
      amne: 'Annat', text: 'Vi betalar 1 kr.', till: ['b@example.com'], datum: '2001-01-01T00:00:00.000Z',
      mapp: 'inkorg', etiketter: ['Jobb'], las: false,
    }, 'PUT'))
    assert.equal(ändrat.svar.status, 200)
    const brev = ändrat.data.meddelande
    assert.equal(brev.text, 'Vi betalar 100 kr.')
    assert.equal(brev.amne, 'Avtal')
    assert.equal(brev.till[0].epost, 'a@example.com')
    assert.equal(brev.mapp, 'skickat')
    assert.equal(brev.datum, skickat.data.meddelande.datum)
    // Märkning får fortfarande ändras.
    assert.deepEqual(brev.etiketter, ['Jobb'])
    assert.equal(brev.las, false)

    // Ett utkast blir inte skickat genom en vanlig sparning.
    const nytt = await s.json('/api/mail/meddelanden', post(headers, { amne: 'Utkast', text: 'x' }))
    const flyttat = await s.json(`/api/mail/meddelanden/${nytt.data.meddelande.id}`, post(headers, {
      version: 1, mapp: 'skickat',
    }, 'PUT'))
    assert.equal(flyttat.data.meddelande.mapp, 'utkast')
  } finally {
    await s.stäng()
  }
})

test('felaktiga nycklar stänger inte ute bryggan som har rätt nyckel', async () => {
  const s = await startaAuth()
  try {
    const headers = await inloggad(s)
    // Manuellt läge: annars ber efterarbetet språkmodellen om ett förslag i
    // bakgrunden och skriver det till datakatalogen medan testet städar.
    await s.json('/api/mail/inkorg/installningar', {
      ...jsonInit({ kanaler: { sms: { lage: 'manuellt' } } }),
      headers,
    })
    const nyckel = (await s.json('/api/mail/inkorg/installningar', { headers })).data.installningar.nyckel
    const kropp = JSON.stringify({ kanal: 'sms', fran: { namn: 'Lisa', handtag: '+4670' }, text: 'Hej' })
    const fel = await Promise.all(Array.from({ length: 130 }, () => fetch(`${s.bas}/api/kanaler/inkommande`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer fel' }, body: kropp,
    }).then((svar) => svar.status)))
    assert.ok(fel.every((status) => status === 401 || status === 429))
    const rätt = await s.json('/api/kanaler/inkommande', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${nyckel}` }, body: kropp,
    })
    assert.equal(rätt.svar.status, 201)
    // Nyckeln visas inte för den som inte är administratör.
    const anna = await inloggad(s, 'test-anna@example.org')
    const annas = await s.json('/api/mail/inkorg/installningar', { headers: anna })
    assert.equal(annas.data.installningar.nyckel, undefined)
    assert.equal(JSON.stringify(annas.data).includes(nyckel), false)
  } finally {
    await s.stäng()
  }
})

test('ångra sändning tar tillbaka brevet till utkast, men bara en kort stund och bara för avsändaren', async () => {
  const s = await startaAuth()
  try {
    const headers = await inloggad(s)
    const utkast = await s.json('/api/mail/meddelanden', post(headers, {
      amne: 'Ångra', text: 'Hoppsan', till: ['a@example.com'],
    }))
    const id = utkast.data.meddelande.id
    const skickat = await s.json(`/api/mail/meddelanden/${id}/skicka`, post(headers, { version: 1 }))
    assert.ok(skickat.data.angraTill, 'svaret säger hur länge sändningen kan ångras')

    const anna = await inloggad(s, 'test-anna@example.org')
    const annan = await s.json(`/api/mail/meddelanden/${id}/angra`, post(anna, { version: skickat.data.meddelande.version }))
    assert.equal(annan.svar.status, 403)

    const gammal = await s.json(`/api/mail/meddelanden/${id}/angra`, post(headers, { version: 1 }))
    assert.equal(gammal.svar.status, 409)

    const ångrat = await s.json(`/api/mail/meddelanden/${id}/angra`, post(headers, { version: skickat.data.meddelande.version }))
    assert.equal(ångrat.svar.status, 200)
    assert.equal(ångrat.data.meddelande.mapp, 'utkast')
    assert.equal((await s.json('/api/mail/tradar?mapp=skickat', { headers })).data.tradar.length, 0)
    assert.equal((await s.json('/api/mail/tradar?mapp=utkast', { headers })).data.tradar.length, 1)

    // Ett brev som skickades för länge sedan går inte att ta tillbaka.
    const hugo = { id: skickat.data.meddelande.skapadAv, namn: 'Hugo', epost: 'test-hugo@example.org' }
    const gammalt = await skapaMeddelande(s.dataDir, { amne: 'Gammalt', text: 'x', till: ['a@example.com'] }, { anvandare: hugo })
    const sänt = await skickaMeddelande(s.dataDir, gammalt.id, {
      version: 1, anvandare: hugo, nu: () => new Date(Date.now() - 5 * 60_000),
    })
    const förSent = await s.json(`/api/mail/meddelanden/${gammalt.id}/angra`, post(headers, { version: sänt.version }))
    assert.equal(förSent.svar.status, 409)
    assert.match(förSent.data.fel, /kan inte längre ångras/)
  } finally {
    await s.stäng()
  }
})

test('schemalagd sändning: brevet väntar i Schemalagt och skickas när tiden är inne', async () => {
  const s = await startaAuth()
  try {
    const headers = await inloggad(s)
    const utkast = await s.json('/api/mail/meddelanden', post(headers, {
      amne: 'Senare', text: 'God morgon', till: ['a@example.com'],
    }))
    const id = utkast.data.meddelande.id
    const dåtid = await s.json(`/api/mail/meddelanden/${id}/skicka`, post(headers, {
      version: 1, skickas: new Date(Date.now() - 60_000).toISOString(),
    }))
    assert.equal(dåtid.svar.status, 400)
    const skräp = await s.json(`/api/mail/meddelanden/${id}/skicka`, post(headers, { version: 1, skickas: 'i morgon' }))
    assert.equal(skräp.svar.status, 400)

    const tid = new Date(Date.now() + 3 * 3600_000).toISOString()
    const planerat = await s.json(`/api/mail/meddelanden/${id}/skicka`, post(headers, { version: 1, skickas: tid }))
    assert.equal(planerat.svar.status, 200)
    assert.equal(planerat.data.meddelande.mapp, 'utkast')
    assert.equal(planerat.data.meddelande.skickas, tid)

    const lista = async (mapp, nu) => (await listaTrådar(s.dataDir, { mapp, nu })).map((tråd) => tråd.amne)
    assert.deepEqual((await s.json('/api/mail/tradar?mapp=planerat', { headers })).data.tradar.map((t) => t.amne), ['Senare'])
    assert.equal((await s.json('/api/mail/tradar?mapp=planerat', { headers })).data.tradar[0].skickas, tid)
    assert.deepEqual(await lista('utkast'), [], 'ett schemalagt brev ligger inte bland utkasten')
    assert.deepEqual(await lista('skickat'), [])
    const översikt = await s.json('/api/mail/oversikt', { headers })
    assert.equal(översikt.data.oversikt.antal.planerat, 1)
    assert.equal(översikt.data.oversikt.antal.utkast, 0)

    // En ändring av brevet avbryter schemat: det ska inte gå i väg av sig självt.
    const ändrat = await s.json(`/api/mail/meddelanden/${id}`, post(headers, {
      version: planerat.data.meddelande.version, text: 'God morgon, ändrat',
    }, 'PUT'))
    assert.equal(ändrat.data.meddelande.skickas, undefined)
    const igen = await s.json(`/api/mail/meddelanden/${id}/skicka`, post(headers, {
      version: ändrat.data.meddelande.version, skickas: tid,
    }))
    assert.equal(igen.svar.status, 200)

    // Avbryt går när som helst före sändningen.
    const avbrutet = await s.json(`/api/mail/meddelanden/${id}/angra`, post(headers, { version: igen.data.meddelande.version }))
    assert.equal(avbrutet.svar.status, 200)
    assert.equal(avbrutet.data.meddelande.skickas, undefined)
    assert.deepEqual(await lista('utkast'), ['Senare'])

    const tredje = await s.json(`/api/mail/meddelanden/${id}/skicka`, post(headers, {
      version: avbrutet.data.meddelande.version, skickas: tid,
    }))
    assert.equal(tredje.svar.status, 200)
    // När tiden har gått ligger brevet i Skickat, daterat till den valda tiden.
    const efter = new Date(Date.parse(tid) + 1000)
    assert.deepEqual(await lista('skickat', () => efter), ['Senare'])
    assert.deepEqual(await lista('planerat', () => efter), [])
    const brev = await s.json(`/api/mail/meddelanden/${id}`, { headers })
    assert.equal(brev.data.meddelande.mapp, 'skickat')
    assert.equal(brev.data.meddelande.datum, tid)
    assert.equal(brev.data.meddelande.skickas, undefined)
    assert.equal(brev.data.meddelande.las, true)
  } finally {
    await s.stäng()
  }
})

test('mallar: skapa, lista, ändra och ta bort, med gränser', async () => {
  const s = await startaAuth()
  try {
    const headers = await inloggad(s)
    assert.deepEqual((await s.json('/api/mail/mallar', { headers })).data.mallar, [])
    const tom = await s.json('/api/mail/mallar', post(headers, { namn: '', text: 'x' }))
    assert.equal(tom.svar.status, 400)
    const utanText = await s.json('/api/mail/mallar', post(headers, { namn: 'Tom' }))
    assert.equal(utanText.svar.status, 400)

    const ny = await s.json('/api/mail/mallar', post(headers, {
      namn: 'Tack för beställningen', amne: 'Tack', text: 'Hej {förnamn},<br>tack!<script>x</script>',
    }))
    assert.equal(ny.svar.status, 201)
    const mall = ny.data.mallar[0]
    assert.equal(mall.namn, 'Tack för beställningen')
    const dubblett = await s.json('/api/mail/mallar', post(headers, { namn: 'tack för beställningen', text: 'y' }))
    assert.equal(dubblett.svar.status, 409)

    const ändrad = await s.json(`/api/mail/mallar/${mall.id}`, post(headers, { namn: 'Tack', amne: '', text: 'Kort tack' }, 'PUT'))
    assert.equal(ändrad.svar.status, 200)
    assert.deepEqual(ändrad.data.mallar.map((post) => [post.namn, post.amne, post.text]), [['Tack', '', 'Kort tack']])
    assert.equal((await s.json('/api/mail/mallar/finns-inte', post(headers, { namn: 'x', text: 'y' }, 'PUT'))).svar.status, 404)

    const borta = await s.json(`/api/mail/mallar/${mall.id}`, { method: 'DELETE', headers })
    assert.equal(borta.svar.status, 200)
    assert.deepEqual(borta.data.mallar, [])

    const utloggad = await s.json('/api/mail/mallar')
    assert.equal(utloggad.svar.status, 401)
  } finally {
    await s.stäng()
  }
})
