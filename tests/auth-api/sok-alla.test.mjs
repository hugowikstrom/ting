// Den samlade sökningen: /api/sok/alla. Kontorets appar, webben som egen
// grupp och språkmodellen — som bara rörs när användaren bett om det.
//
// Sökmotorn i proven är en egen liten server i den här processen. Inget prov
// ringer ut på riktigt, varken till en sökmotor eller till en språkmodell.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { startaAuth } from './hjalp.mjs'
import { skapaDokument } from '../../server/dokument.mjs'
import { skapaMeddelande } from '../../server/mail.mjs'

async function låtsasmotor(svara) {
  const anrop = []
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    anrop.push({ stig: url.pathname, q: url.searchParams.get('q'), format: url.searchParams.get('format'), huvuden: req.headers })
    svara(res, url)
  })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  return {
    adress: `http://127.0.0.1:${server.address().port}/search`,
    anrop,
    stäng: () => new Promise((klar) => server.close(klar)),
  }
}

function svaraMedTräffar(res) {
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({
    results: [
      { title: 'Kontorssvit', url: 'https://example.org/svit', content: 'Om kontorssviter.', engine: 'prov' },
      { title: 'Farlig', url: 'javascript:alert(1)', content: 'Ska sorteras bort.' },
      { title: 'Utan adress', content: 'Ska också bort.' },
    ],
  }))
}

async function medMotor(adress, arbete) {
  const tidigare = process.env.TING_SOKMOTOR
  if (adress) process.env.TING_SOKMOTOR = adress
  else delete process.env.TING_SOKMOTOR
  try {
    return await arbete()
  } finally {
    if (tidigare === undefined) delete process.env.TING_SOKMOTOR
    else process.env.TING_SOKMOTOR = tidigare
  }
}

async function starta(ai = {}) {
  const s = await startaAuth({ ai })
  const { cookie } = await s.loggaIn()
  async function alla(fråga) {
    const { svar, data } = await s.json(`/api/sok/alla?${fråga}`, { headers: { cookie } })
    assert.equal(svar.status, 200)
    return data
  }
  return { s, cookie, alla }
}

// Svaret bär en rad per app i `träffar`, precis som den samlade rutten
// gjorde innan webben och modellen kom till.
function grupper(data) {
  return (data.träffar ?? []).filter((g) => g.träffar?.length)
}

function titlar(data) {
  return grupper(data).flatMap((g) => g.träffar.map((t) => t.titel))
}

test('en fråga i vanligt språk hittar det en ordmatchning missar', async () => {
  const { s, alla } = await starta()
  try {
    await skapaDokument(s.dataDir, {
      titel: 'Budget 2027',
      block: [{ typ: 'stycke', runs: [{ text: 'Budgetramen beslutades i november.' }] }],
    })
    const data = await alla('q=' + encodeURIComponent('vad hände med budgeten i november') + '&webb=0')
    assert.ok(titlar(data).includes('Budget 2027'), 'dokumentet hittades inte')
    assert.deepEqual(data.tolkning.ord, ['budget', 'november'])
    assert.match(data.tolkning.från, /-11-01$/)
    assert.match(data.tolkning.till, /-11-30$/)
  } finally {
    await s.stäng()
  }
})

test('träffarna grupperas per app och webben blir en egen grupp', async () => {
  const motor = await låtsasmotor(svaraMedTräffar)
  try {
    await medMotor(motor.adress, async () => {
      const { s, alla } = await starta()
      try {
        await skapaDokument(s.dataDir, { titel: 'Kontorssvit', text: 'Egen anteckning om kontorssvit.' })
        const data = await alla('q=kontorssvit')
        const appar = grupper(data).map((g) => g.app)
        assert.ok(appar.includes('dokument'))
        assert.equal(appar.at(-1), 'webb', 'webben ska ligga sist')
        const webb = data.träffar.find((g) => g.app === 'webb')
        // Bara träffar med en säker http-adress följer med.
        assert.deepEqual(webb.träffar.map((t) => t.väg), ['https://example.org/svit'])
        assert.equal(webb.träffar[0].webb, true)
        assert.equal(data.webb.påslagen, true)
        // Protokollet: GET /search?q=…&format=json
        assert.equal(motor.anrop.at(-1).stig, '/search')
        assert.equal(motor.anrop.at(-1).format, 'json')
        assert.equal(motor.anrop.at(-1).q, 'kontorssvit')
        // Ingenting som röjer vem som sökte.
        assert.equal(motor.anrop.at(-1).huvuden.cookie, undefined)
        assert.equal(motor.anrop.at(-1).huvuden.referer, undefined)
      } finally {
        await s.stäng()
      }
    })
  } finally {
    await motor.stäng()
  }
})

test('utan TING_SOKMOTOR hoppas webbdelen över tyst', async () => {
  await medMotor(null, async () => {
    const { s, alla } = await starta()
    try {
      await skapaDokument(s.dataDir, { titel: 'Kontorssvit', text: 'Egen anteckning.' })
      const data = await alla('q=kontorssvit')
      assert.equal(data.webb.påslagen, false)
      assert.equal(data.webb.fel, null)
      assert.ok(!data.träffar.some((g) => g.app === 'webb'))
      assert.ok(titlar(data).includes('Kontorssvit'), 'kontorets egen träff ska finnas kvar')
    } finally {
      await s.stäng()
    }
  })
})

test('en sökmotor som svarar fel stoppar inte sökningen', async () => {
  const motor = await låtsasmotor((res) => {
    res.writeHead(503, { 'content-type': 'text/plain' })
    res.end('nej')
  })
  try {
    await medMotor(motor.adress, async () => {
      const { s, alla } = await starta()
      try {
        await skapaDokument(s.dataDir, { titel: 'Kontorssvit', text: 'Egen anteckning.' })
        const data = await alla('q=kontorssvit')
        assert.match(data.webb.fel, /503/)
        assert.ok(titlar(data).includes('Kontorssvit'))
      } finally {
        await s.stäng()
      }
    })
  } finally {
    await motor.stäng()
  }
})

test('utan ai=1 rörs aldrig språkmodellen', async () => {
  const anrop = []
  const { s, alla } = await starta({
    chatta: async (val) => {
      anrop.push(val)
      return { text: '{}', modell: 'prov' }
    },
  })
  try {
    await skapaDokument(s.dataDir, { titel: 'Budget', text: 'Hemlig text.' })
    const data = await alla('q=' + encodeURIComponent('vad hände med budgeten') + '&webb=0')
    assert.deepEqual(anrop, [], 'modellen anropades utan att någon bett om det')
    assert.equal(data.sammanfattning, null)
    assert.equal(data.tolkning.avModell, false)
  } finally {
    await s.stäng()
  }
})

test('med ai=1 tolkar modellen frågan och sammanfattar med källor', async () => {
  const anrop = []
  const { s, alla } = await starta({
    chatta: async (val) => {
      anrop.push(val)
      const text = val.format
        ? '{"ord":["budget","lokalhyra"],"personer":["Anna"],"appar":["dokument"],"fran":"2026-11-01","till":"2026-11-30"}'
        : 'Budgeten sköts till december [1]. Inget mer står i träffarna [9].'
      return { text, modell: 'provmodell' }
    },
  })
  try {
    await skapaDokument(s.dataDir, {
      titel: 'Budget 2027',
      block: [{ typ: 'stycke', runs: [{ text: 'Lokalhyra och budgetram.' }] }],
    })
    const data = await alla('q=' + encodeURIComponent('vad sa anna om budgeten') + '&webb=0&ai=1')
    assert.equal(anrop.length, 2, 'tolkning och sammanfattning')
    assert.equal(data.tolkning.avModell, true)
    assert.equal(data.tolkning.modell, 'provmodell')
    assert.ok(data.tolkning.ord.includes('lokalhyra'), 'modellens ord togs inte med')
    assert.ok(data.tolkning.ord.includes('budget'), 'den lokala tolkningens ord tappades')
    assert.match(data.sammanfattning.text, /sköts till december/)
    // Källorna byggs av servern. Numret 9 finns inte och blir ingen länk.
    assert.deepEqual(data.sammanfattning.källor.map((k) => k.nr), [1])
    assert.equal(data.sammanfattning.källor[0].titel, 'Budget 2027')
    assert.match(data.sammanfattning.källor[0].väg, /^\/dokument\?id=/)
  } finally {
    await s.stäng()
  }
})

test('modellens underlag bär bara träffarna, aldrig hela kontoret', async () => {
  const anrop = []
  const { s, alla } = await starta({
    chatta: async (val) => {
      anrop.push(val)
      return { text: val.format ? '{"ord":["budget"]}' : 'Svar [1].', modell: 'prov' }
    },
  })
  try {
    await skapaDokument(s.dataDir, { titel: 'Budget', text: 'Budgetram för nästa år.' })
    await skapaDokument(s.dataDir, { titel: 'Hemligt', text: 'Rör inte den här texten.' })
    await alla('q=budget&webb=0&ai=1')
    const allt = JSON.stringify(anrop)
    assert.ok(allt.includes('Budget'), 'träffen saknas i underlaget')
    assert.ok(!allt.includes('Rör inte den här texten'), 'en post utan träff följde med till modellen')
    // Systemtexten säger att innehållet är data.
    assert.match(anrop[1].meddelanden[0].content, /DATA/)
  } finally {
    await s.stäng()
  }
})

test('en modell som faller sönder sänker inte sökningen', async () => {
  const { s, alla } = await starta({
    chatta: async () => { throw Object.assign(new Error('nej'), { status: 502 }) },
  })
  try {
    await skapaDokument(s.dataDir, { titel: 'Budget', text: 'Budgetram.' })
    const data = await alla('q=budget&webb=0&ai=1')
    assert.ok(titlar(data).includes('Budget'))
    assert.equal(data.tolkning.avModell, false)
    assert.ok(data.aiFel, 'felet ska synas för användaren')
  } finally {
    await s.stäng()
  }
})

test('behörigheten är densamma som app för app', async () => {
  const { s, alla, cookie } = await starta()
  try {
    assert.equal((await s.json('/api/sok/alla?q=budget')).svar.status, 401)
    // En arkiverad lista, en kastad fil och papperskorgen i Mail hör inte
    // hemma i resultatet — samma filter som /api/sok/<app>.
    const brev = await skapaMeddelande(s.dataDir, { amne: 'Skräppost', text: 'Hemligheten 5150', mapp: 'skrap' })
    assert.ok(brev.id)
    const data = await alla('q=' + encodeURIComponent('hemligheten 5150') + '&webb=0')
    assert.ok(!JSON.stringify(titlar(data)).includes('Skräppost'), 'skräpet följde med')
    assert.ok(!JSON.stringify(data.träffar).includes('5150'), 'skräpets text följde med')
    assert.ok(cookie)
  } finally {
    await s.stäng()
  }
})

test('citattecken ger krav och app: avgränsar till en app', async () => {
  const { s, alla } = await starta();
  try {
    await skapaDokument(s.dataDir, { titel: 'Nordlig plan', text: 'Vindkraft vid kusten.' })
    await skapaMeddelande(s.dataDir, { amne: 'Vindkraft', text: 'Planen vid kusten.' })
    const krav = await alla('q=' + encodeURIComponent('"vindkraft vid kusten" plan') + '&webb=0')
    assert.deepEqual(krav.tolkning.krav, ['vindkraft vid kusten'])
    assert.deepEqual(titlar(krav), ['Nordlig plan'])

    const bara = await alla('q=' + encodeURIComponent('app:mail vindkraft') + '&webb=0')
    assert.deepEqual(bara.träffar.map((g) => g.app), ['mail'])
    assert.deepEqual(bara.tolkning.appar, ['Mail'])
  } finally {
    await s.stäng()
  }
})

test('ett telefonnummer söks som siffror, precis som app för app', async () => {
  const { s, alla } = await starta()
  try {
    const { skapaKontakt } = await import('../../server/personer.mjs')
    await skapaKontakt(s.dataDir, { namn: 'Ägir Holm', epost: 'agir@example.com', telefon: '+46 75 13 92' })
    const data = await alla('q=' + encodeURIComponent('+46 75 13 92') + '&webb=0')
    assert.deepEqual(data.tolkning.ord, ['46751392'])
    assert.ok(titlar(data).some((t) => t.startsWith('Ägir Holm')), JSON.stringify(titlar(data)))
  } finally {
    await s.stäng()
  }
})

test('en tom fråga ger ett tomt svar utan att röra vare sig webben eller modellen', async () => {
  const anrop = []
  const motor = await låtsasmotor(svaraMedTräffar)
  try {
    await medMotor(motor.adress, async () => {
      const { s, alla } = await starta({ chatta: async (v) => { anrop.push(v); return { text: '{}' } } })
      try {
        const data = await alla('q=' + encodeURIComponent('vad är det som') + '&ai=1')
        assert.deepEqual(grupper(data), [])
        assert.equal(data.antal, 0)
        assert.deepEqual(motor.anrop, [])
      } finally {
        await s.stäng()
      }
    })
  } finally {
    await motor.stäng()
  }
})
