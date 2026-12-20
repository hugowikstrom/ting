import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { jsonInit, startaAuth } from './hjalp.mjs'
import { hashLosenord, skapaAuth } from '../../server/auth.mjs'
import { skapaServer } from '../../server/ting.mjs'

function brevlåda() {
  const brev = []
  return { brev, skicka: async (post) => { brev.push(post) } }
}

function tokenUr(brev) {
  return /\/inloggning\?lank=([\w-]+)/.exec(brev.text)[1]
}

function kakor(svar) {
  return svar.headers.getSetCookie().map((rad) => rad.split(';')[0])
}

test('en ny adress på känd domän får en länk, ett konto och en ihågkommen enhet', async () => {
  const låda = brevlåda()
  const s = await startaAuth({ skicka: låda.skicka })
  try {
    const begär = await s.json('/api/autentisering/lank/begar', jsonInit({ epost: 'Ny.Person@nattviken.com' }, 'POST'))
    assert.equal(begär.svar.status, 200)
    assert.equal(begär.data.demoLank, undefined, 'länken får aldrig stå i svaret utanför demo')
    assert.equal(låda.brev.length, 1)
    assert.equal(låda.brev[0].till, 'ny.person@nattviken.com')
    const token = tokenUr(låda.brev[0])

    const in1 = await s.json('/api/autentisering/lank/bekrafta', jsonInit({ token }, 'POST'))
    assert.equal(in1.svar.status, 200)
    assert.equal(in1.data.ny, true)
    assert.equal(in1.data.anvandare.epost, 'ny.person@nattviken.com')
    const [session, enhet] = kakor(in1.svar)
    assert.match(session, /^ting_session=/)
    assert.match(enhet, /^ting_enhet=/)

    // Länken fungerar bara en gång.
    const igen = await s.json('/api/autentisering/lank/bekrafta', jsonInit({ token }, 'POST'))
    assert.equal(igen.svar.status, 401)

    // På disk ligger bara en hash, aldrig enhetens hemlighet.
    const enheter = await readFile(join(s.dataDir, 'enheter.json'), 'utf8')
    assert.ok(!enheter.includes(decodeURIComponent(enhet.split('=')[1])))

    // Samma data, ny serverprocess: sessionen är borta men enheten är känd.
    const auth2 = skapaAuth({ dataDir: s.dataDir })
    await auth2.init()
    const server2 = skapaServer({ webDir: join(s.dataDir, 'ingen-webb'), dataDir: s.dataDir, auth: auth2 })
    await new Promise((klar) => server2.listen(0, '127.0.0.1', klar))
    try {
      const bas2 = `http://127.0.0.1:${server2.address().port}`
      const utan = await fetch(`${bas2}/api/mail/oversikt`)
      assert.equal(utan.status, 401)
      const med = await fetch(`${bas2}/api/mail/oversikt`, { headers: { cookie: enhet } })
      assert.equal(med.status, 200)
      assert.match(kakor(med)[0], /^ting_session=/)

      // Utloggning glömmer enheten.
      const ut = await fetch(`${bas2}/api/autentisering/logga-ut`, { method: 'POST', headers: { cookie: enhet } })
      assert.equal(ut.status, 204)
      const efter = await fetch(`${bas2}/api/mail/oversikt`, { headers: { cookie: enhet } })
      assert.equal(efter.status, 401)
    } finally {
      server2.closeAllConnections()
      await new Promise((klar) => server2.close(klar))
    }
  } finally {
    await s.stäng()
  }
})

test('okänd domän får samma svar men inget mejl och inget konto', async () => {
  const låda = brevlåda()
  const s = await startaAuth({ skicka: låda.skicka })
  try {
    const begär = await s.json('/api/autentisering/lank/begar', jsonInit({ epost: 'vem@example.com' }, 'POST'))
    assert.equal(begär.svar.status, 200)
    assert.equal(låda.brev.length, 0)

    // Ett befintligt konto får alltid en länk, oavsett domän.
    const känd = await s.json('/api/autentisering/lank/begar', jsonInit({ epost: 'test-anna@example.org' }, 'POST'))
    assert.equal(känd.svar.status, 200)
    assert.equal(känd.data.meddelande, begär.data.meddelande.replace('vem@example.com', 'test-anna@example.org'))
    assert.equal(låda.brev.length, 1)
    const inne = await s.json('/api/autentisering/lank/bekrafta', jsonInit({ token: tokenUr(låda.brev[0]) }, 'POST'))
    assert.equal(inne.data.ny, false)

    const skräp = await s.json('/api/autentisering/lank/bekrafta', jsonInit({ token: 'påhittad' }, 'POST'))
    assert.equal(skräp.svar.status, 401)
  } finally {
    await s.stäng()
  }
})

test('går mejlet inte att skicka lämnas länken aldrig ut', async () => {
  const s = await startaAuth({ skicka: async () => { throw new Error('relät är nere') } })
  try {
    const begär = await s.json('/api/autentisering/lank/begar', jsonInit({ epost: 'ny@nattviken.com' }, 'POST'))
    assert.equal(begär.svar.status, 502)
    assert.ok(!JSON.stringify(begär.data).includes('lank='))
  } finally {
    await s.stäng()
  }
})

test('interna adresser får inget nytt konto och andra domäner får ett tydligt besked', async () => {
  const låda = brevlåda()
  const s = await startaAuth({ skicka: låda.skicka })
  try {
    const intern = await s.json('/api/autentisering/lank/begar', jsonInit({ epost: 'ny@intern.invalid' }, 'POST'))
    assert.equal(intern.svar.status, 400)
    assert.match(intern.data.fel, /intern adress/)
    const annan = await s.json('/api/autentisering/lank/begar', jsonInit({ epost: 'nagon@example.com' }, 'POST'))
    assert.equal(annan.svar.status, 200)
    assert.equal(annan.data.utanforDoman, true)
    const egen = await s.json('/api/autentisering/lank/begar', jsonInit({ epost: 'en@nattviken.com' }, 'POST'))
    assert.equal(egen.data.utanforDoman, undefined)
    assert.equal(låda.brev.length, 1)
  } finally {
    await s.stäng()
  }
})

test('det första kontot på en tom arbetsyta blir admin', async () => {
  const { mkdtemp, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-tom-'))
  const låda = brevlåda()
  const auth = skapaAuth({ dataDir, skicka: låda.skicka })
  await auth.init()
  const server = skapaServer({ webDir: join(import.meta.dirname, '../../web'), dataDir, auth })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  const bas = `http://127.0.0.1:${server.address().port}`
  const posta = async (stig, kropp) => {
    const svar = await fetch(bas + stig, { method: 'POST', headers: { 'content-type': 'application/json', origin: bas }, body: JSON.stringify(kropp) })
    return { svar, data: await svar.json() }
  }
  try {
    for (const [adress, roll] of [['forst@nattviken.com', 'admin'], ['sedan@nattviken.com', 'medlem']]) {
      await posta('/api/autentisering/lank/begar', { epost: adress })
      const in1 = await posta('/api/autentisering/lank/bekrafta', { token: tokenUr(låda.brev.at(-1)) })
      assert.equal(in1.svar.status, 200)
      assert.equal(in1.data.anvandare.roll, roll)
    }
  } finally {
    await new Promise((klar) => server.close(klar))
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('bakom en proxy som byter Host godkänns ursprunget via X-Forwarded-Host', async () => {
  const låda = brevlåda()
  const s = await startaAuth({ skicka: låda.skicka })
  try {
    const bakomProxy = (extra) => fetch(`${s.bas}/api/autentisering/lank/begar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://ting.exempel.se', 'x-forwarded-proto': 'https', ...extra },
      body: JSON.stringify({ epost: 'proxy@nattviken.com' }),
    })
    assert.equal((await bakomProxy({ 'x-forwarded-host': 'ting.exempel.se' })).status, 200)
    assert.equal((await bakomProxy({ 'x-forwarded-host': 'annan.exempel.se' })).status, 403)
    assert.equal((await bakomProxy({})).status, 403)
  } finally {
    await s.stäng()
  }
})

test('samma IP-adress får högst tre länkar i timmen', async () => {
  const låda = brevlåda()
  const s = await startaAuth({ skicka: låda.skicka })
  const begär = (epost, ip) => s.json('/api/autentisering/lank/begar', {
    ...jsonInit({ epost }, 'POST'),
    headers: { ...jsonInit({}, 'POST').headers, 'x-forwarded-for': ip },
  })
  try {
    for (const namn of ['a', 'b', 'c']) {
      assert.equal((await begär(`${namn}@nattviken.com`, '203.0.113.7')).svar.status, 200)
    }
    const fjärde = await begär('d@nattviken.com', '203.0.113.7')
    assert.equal(fjärde.svar.status, 429)
    assert.match(fjärde.data.fel, /3 länkar/)
    assert.ok(Number(fjärde.svar.headers.get('retry-after')) > 0)
    assert.equal(låda.brev.length, 3)

    // En annan adress berörs inte.
    assert.equal((await begär('d@nattviken.com', '203.0.113.8')).svar.status, 200)
    assert.equal(låda.brev.length, 4)
  } finally {
    await s.stäng()
  }
})

// Inloggningslänken bär en token som loggar in. Pekar den på en adress som
// anroparen själv valt via Host-huvudet kan den som begär en länk till någon
// annans adress fånga upp token:en.
test('ett förfalskat Host blir aldrig adressen i inloggningslänken', async () => {
  const { request } = await import('node:http')
  const låda = brevlåda()
  const s = await startaAuth({ skicka: låda.skicka })
  try {
    const { port } = new URL(s.bas)
    const svar = await new Promise((klar, fel) => {
      const anrop = request({
        host: '127.0.0.1',
        port,
        path: '/api/autentisering/lank/begar',
        method: 'POST',
        headers: { 'content-type': 'application/json', host: 'angripare.example' },
      }, (r) => {
        let kropp = ''
        r.on('data', (bit) => { kropp += bit })
        r.on('end', () => klar({ status: r.statusCode, kropp }))
      })
      anrop.on('error', fel)
      anrop.end(JSON.stringify({ epost: 'host@nattviken.com' }))
    })
    assert.equal(svar.status, 500)
    assert.match(svar.kropp, /TING_PUBLIK_URL/)
    assert.equal(låda.brev.length, 0, 'inget mejl får skickas med en opålitlig adress')
  } finally {
    await s.stäng()
  }
})

// Den omvända proxyn lägger till klientens adress sist i X-Forwarded-For.
// Allt före den kommer från anroparen själv, så ett påhittat första led får
// inte ge en egen spärrhink — då vore spärren meningslös.
test('påhittade led i X-Forwarded-For ger ingen ny spärrhink', async () => {
  const låda = brevlåda()
  const s = await startaAuth({ skicka: låda.skicka })
  const begär = (epost, vidare) => s.json('/api/autentisering/lank/begar', {
    ...jsonInit({ epost }, 'POST'),
    headers: { ...jsonInit({}, 'POST').headers, 'x-forwarded-for': vidare },
  })
  try {
    for (const namn of ['a', 'b', 'c']) {
      const påhittat = `203.0.113.${namn.charCodeAt(0)}, 198.51.100.5`
      assert.equal((await begär(`${namn}@nattviken.com`, påhittat)).svar.status, 200)
    }
    const fjärde = await begär('d@nattviken.com', '203.0.113.99, 198.51.100.5')
    assert.equal(fjärde.svar.status, 429, 'samma klientadress sist ska räknas i samma hink')
    assert.equal(låda.brev.length, 3)

    // Och en verkligt annan klient hos proxyn får fortfarande sina länkar.
    assert.equal((await begär('d@nattviken.com', '203.0.113.99, 198.51.100.6')).svar.status, 200)
    assert.equal(låda.brev.length, 4)
  } finally {
    await s.stäng()
  }
})

test('det gemensamma lösenordet loggar in direkt, och länken kräver inget lösenord', async () => {
  const låda = brevlåda()
  const s = await startaAuth({
    skicka: låda.skicka,
    auth: { klientLösenHash: await hashLosenord('kontorets-test') },
  })
  const posta = (stig, kropp) => s.json(stig, jsonInit(kropp, 'POST'))
  try {
    // Länkvägen fungerar som vanligt, utan lösenord.
    const länk = await posta('/api/autentisering/lank/begar', { epost: 'lank@nattviken.com' })
    assert.equal(länk.svar.status, 200)
    assert.equal(låda.brev.length, 1)

    const fel = await posta('/api/autentisering/logga-in', { epost: 'ny@nattviken.com', losenord: 'gissning' })
    assert.equal(fel.svar.status, 401)

    // Rätt gemensamt lösenord: kontot skapas, session och ihågkommen enhet sätts.
    const in1 = await posta('/api/autentisering/logga-in', { epost: 'Ny@nattviken.com', losenord: 'kontorets-test' })
    assert.equal(in1.svar.status, 200)
    assert.equal(in1.data.anvandare.epost, 'ny@nattviken.com')
    const satta = kakor(in1.svar)
    assert.ok(satta.some((kaka) => kaka.startsWith('ting_enhet=')), 'enheten ska bli ihågkommen')
    assert.equal(låda.brev.length, 1, 'inget mejl behövs för lösenordsvägen')

    // Enhetskakan ensam räcker för att vara inloggad.
    const enhet = satta.find((kaka) => kaka.startsWith('ting_enhet='))
    const status = await s.json('/api/autentisering/status', { headers: { cookie: enhet } })
    assert.equal(status.data.inloggad, true)

    // Ett befintligt konto kommer också in med det gemensamma lösenordet.
    const in2 = await posta('/api/autentisering/logga-in', { epost: 'test-anna@example.org', losenord: 'kontorets-test' })
    assert.equal(in2.svar.status, 200)
    // Men en intern adress får inget nytt konto.
    const intern = await posta('/api/autentisering/logga-in', { epost: 'pahitt@intern.invalid', losenord: 'kontorets-test' })
    assert.equal(intern.svar.status, 400)
  } finally {
    await s.stäng()
  }
})

test('öppen registrering mejlar en länk till vilken adress som helst', async () => {
  const låda = brevlåda()
  process.env.TING_REGISTRERING = 'oppen'
  let s
  try {
    s = await startaAuth({ skicka: låda.skicka })
    const begär = await s.json('/api/autentisering/lank/begar', jsonInit({ epost: 'vem@example.com' }, 'POST'))
    assert.equal(begär.svar.status, 200)
    assert.equal(begär.data.utanforDoman, undefined)
    assert.equal(låda.brev.length, 1)
  } finally {
    delete process.env.TING_REGISTRERING
    await s?.stäng()
  }
})
