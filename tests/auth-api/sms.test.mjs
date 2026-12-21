// SMS som andra faktor. Provet har en egen låtsasleverantör — ingenting
// ringer ut, och koden finns bara i provets eget minne.

import { strict as assert } from 'node:assert'
import { describe, test } from 'node:test'
import { startaAuth } from './hjalp.mjs'

function låtsasleverantör() {
  const utskick = []
  return {
    utskick,
    skicka: async ({ nummer, text }) => {
      utskick.push({ nummer, text })
      return { status: 200 }
    },
    kod() {
      return /\b(\d{6})\b/.exec(utskick.at(-1)?.text ?? '')?.[1] ?? null
    },
  }
}

async function miljöMedSms(extra = {}) {
  const leverantör = låtsasleverantör()
  const miljö = await startaAuth({ auth: { skickaSms: leverantör.skicka, ...extra } })
  const origin = miljö.bas
  async function anrop(stig, { metod = 'POST', kropp, cookie } = {}) {
    const svar = await fetch(`${miljö.bas}${stig}`, {
      method: metod,
      headers: {
        ...(kropp ? { 'content-type': 'application/json' } : {}),
        ...(metod === 'POST' ? { origin } : {}),
        ...(cookie ? { cookie } : {}),
      },
      ...(kropp ? { body: JSON.stringify(kropp) } : {}),
    })
    let data = null
    try {
      data = svar.status === 204 ? null : await svar.json()
    } catch {
      data = null
    }
    return { svar, data }
  }
  return { ...miljö, leverantör, anrop }
}

describe('sms som andra faktor', () => {
  test('vägen erbjuds inte utan inställd leverantör', async () => {
    const miljö = await startaAuth()
    try {
      const status = await miljö.json('/api/autentisering/status')
      assert.equal(status.data.vagar.sms, false)
      const { cookie } = await miljö.loggaIn()
      const svar = await fetch(`${miljö.bas}/api/autentisering/sms/nummer`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: miljö.bas, cookie },
        body: JSON.stringify({ nummer: '+46701234567' }),
      })
      assert.equal(svar.status, 503)
      const begär = await fetch(`${miljö.bas}/api/autentisering/sms/begar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: miljö.bas },
        body: JSON.stringify({ epost: 'test-hugo@example.org' }),
      })
      assert.equal((await begär.json()).finns, false)
    } finally {
      await miljö.stäng()
    }
  })

  test('numret bekräftas, används och visas bara maskerat', async () => {
    const miljö = await miljöMedSms()
    try {
      const status = await miljö.anrop('/api/autentisering/status', { metod: 'GET' })
      assert.equal(status.data.vagar.sms, true)

      const { cookie } = await miljö.loggaIn()
      const dåligt = await miljö.anrop('/api/autentisering/sms/nummer', {
        cookie,
        kropp: { nummer: '0701234567' },
      })
      assert.equal(dåligt.svar.status, 400)
      assert.match(dåligt.data.fel, /landskod/)

      const begärt = await miljö.anrop('/api/autentisering/sms/nummer', {
        cookie,
        kropp: { nummer: '+46 70 123 45 67' },
      })
      assert.equal(begärt.svar.status, 200)
      assert.equal(begärt.data.maskerat, '••• 4567')
      // Koden står aldrig i svaret.
      assert.equal(JSON.stringify(begärt.data).includes(miljö.leverantör.kod()), false)
      assert.equal(miljö.leverantör.utskick.length, 1)
      assert.equal(miljö.leverantör.utskick[0].nummer, '+46701234567')

      const fel = await miljö.anrop('/api/autentisering/sms/bekrafta', {
        cookie,
        kropp: { id: begärt.data.id, kod: '000000' },
      })
      assert.equal(fel.svar.status, 400)

      const rätt = await miljö.anrop('/api/autentisering/sms/bekrafta', {
        cookie,
        kropp: { id: begärt.data.id, kod: miljö.leverantör.kod() },
      })
      assert.equal(rätt.svar.status, 200)
      assert.equal(rätt.data.maskerat, '••• 4567')

      // Säkerhetssidan ser bara de fyra sista siffrorna.
      const översikt = await miljö.anrop('/api/autentisering/sakerhet', { metod: 'GET', cookie })
      assert.equal(översikt.data.sms.maskerat, '••• 4567')
      assert.equal(JSON.stringify(översikt.data).includes('+46701234567'), false)

      // Inloggning med kod, utan session.
      const inlogg = await miljö.anrop('/api/autentisering/sms/begar', {
        kropp: { epost: 'test-hugo@example.org' },
      })
      assert.equal(inlogg.data.finns, true)
      assert.equal(inlogg.data.maskerat, '••• 4567')
      const inne = await miljö.anrop('/api/autentisering/sms/logga-in', {
        kropp: { id: inlogg.data.id, kod: miljö.leverantör.kod() },
      })
      assert.equal(inne.svar.status, 200)
      assert.equal(inne.data.anvandare.epost, 'test-hugo@example.org')
      assert.ok(inne.svar.headers.getSetCookie().some((k) => k.startsWith('ting_session=')))

      // Samma kod går inte att använda igen.
      const igen = await miljö.anrop('/api/autentisering/sms/logga-in', {
        kropp: { id: inlogg.data.id, kod: miljö.leverantör.kod() },
      })
      assert.equal(igen.svar.status, 401)

      // Kontots egen export tar med numret, men arbetsytans export gör det inte.
      const export_ = await fetch(`${miljö.bas}/api/autentisering/sakerhet/export`, { headers: { cookie } })
      const uttaget = await export_.json()
      assert.equal(uttaget.sms.nummer, '+46701234567')
      assert.match(export_.headers.get('content-disposition'), /ting-inloggning\.json/)
    } finally {
      await miljö.stäng()
    }
  })

  test('fem fel koder bränner koden', async () => {
    const miljö = await miljöMedSms()
    try {
      const { cookie } = await miljö.loggaIn()
      const begärt = await miljö.anrop('/api/autentisering/sms/nummer', {
        cookie,
        kropp: { nummer: '+46709999999' },
      })
      const rätt = miljö.leverantör.kod()
      const statusar = []
      for (let i = 0; i < 5; i += 1) {
        const svar = await miljö.anrop('/api/autentisering/sms/bekrafta', {
          cookie,
          kropp: { id: begärt.data.id, kod: '111111' },
        })
        statusar.push(svar.data.fel)
      }
      assert.match(statusar.at(-1), /För många/)
      const efter = await miljö.anrop('/api/autentisering/sms/bekrafta', {
        cookie,
        kropp: { id: begärt.data.id, kod: rätt },
      })
      assert.equal(efter.svar.status, 400)
    } finally {
      await miljö.stäng()
    }
  })

  test('koden upphör att gälla', async () => {
    const miljö = await miljöMedSms({ smsMs: 40 })
    try {
      const { cookie } = await miljö.loggaIn()
      const begärt = await miljö.anrop('/api/autentisering/sms/nummer', {
        cookie,
        kropp: { nummer: '+46708888888' },
      })
      await new Promise((klar) => setTimeout(klar, 80))
      const svar = await miljö.anrop('/api/autentisering/sms/bekrafta', {
        cookie,
        kropp: { id: begärt.data.id, kod: miljö.leverantör.kod() },
      })
      assert.equal(svar.svar.status, 400)
      assert.match(svar.data.fel, /gäller inte längre/)
    } finally {
      await miljö.stäng()
    }
  })

  test('högst tre sms i timmen per adress', async () => {
    const miljö = await miljöMedSms()
    try {
      const { cookie } = await miljö.loggaIn()
      const statusar = []
      for (let i = 0; i < 4; i += 1) {
        const svar = await miljö.anrop('/api/autentisering/sms/nummer', {
          cookie,
          kropp: { nummer: '+4670111111' + i },
        })
        statusar.push(svar.svar.status)
      }
      assert.deepEqual(statusar, [200, 200, 200, 429])
      assert.equal(miljö.leverantör.utskick.length, 3)
    } finally {
      await miljö.stäng()
    }
  })
})

describe('frågan till telefonen upphör att gälla', () => {
  test('efter två minuter går den inte att godkänna', async () => {
    const mottagna = []
    const miljö = await startaAuth({
      auth: {
        godkannandeMs: 200,
        push: async () => {
          mottagna.push(1)
          return { status: 201, borttagen: false }
        },
      },
    })
    try {
      const origin = miljö.bas
      const { cookie } = await miljö.loggaIn()
      await fetch(`${miljö.bas}/api/autentisering/push/registrera`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin, cookie },
        body: JSON.stringify({
          endpoint: 'https://push.example/abc',
          p256dh: Buffer.alloc(65, 4).toString('base64url'),
          auth: Buffer.alloc(16, 7).toString('base64url'),
        }),
      })
      const begär = await (await fetch(`${miljö.bas}/api/autentisering/godkannande/begar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin },
        body: JSON.stringify({ epost: 'test-hugo@example.org' }),
      })).json()
      assert.equal(begär.finns, true)
      assert.equal(mottagna.length, 1)

      await new Promise((klar) => setTimeout(klar, 260))
      const status = await (await fetch(`${miljö.bas}/api/autentisering/godkannande/status?id=${encodeURIComponent(begär.id)}`)).json()
      assert.equal(status.status, 'utgangen')

      const öppna = await (await fetch(`${miljö.bas}/api/autentisering/godkannande/oppna`, { headers: { cookie } })).json()
      assert.equal(öppna.fragor.length, 0, 'utgången fråga visas inte på telefonen')
    } finally {
      await miljö.stäng()
    }
  })
})
