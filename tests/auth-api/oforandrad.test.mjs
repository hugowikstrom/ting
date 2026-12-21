// Den befintliga inloggningen ska vara exakt som förut sedan de tre nya
// vägarna lades till: mejllänk i första hand, kontorets lösenord som
// alternativ, enheten ihågkommen i 180 dagar och högst tre länkar per
// IP-adress och timme. Provet står för sig självt, så att en ändring i de
// nya vägarna inte kan rubba den gamla utan att något går rött.

import { strict as assert } from 'node:assert'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, test } from 'node:test'
import { skapaServer } from '../../server/ting.mjs'
import { skapaAuth, hashLosenord } from '../../server/auth.mjs'
import { seedaTest } from '../../server/seed.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))
const ETT_HALVT_ÅR = 180 * 24 * 60 * 60

// Samma datakatalog kan bäras över till en ny server, precis som vid en
// omstart i drift — sessionerna ligger ju bara i minnet.
async function starta(dataDir, val = {}) {
  const brev = []
  const auth = skapaAuth({
    dataDir,
    skicka: async (post) => {
      brev.push(post)
    },
    ...val,
  })
  await auth.init()
  const server = skapaServer({ webDir: join(ROT, 'web'), dataDir, auth, ai: {} })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  const bas = `http://127.0.0.1:${server.address().port}`
  return {
    brev,
    bas,
    async anrop(stig, { metod = 'POST', kropp, cookie } = {}) {
      const svar = await fetch(`${bas}${stig}`, {
        method: metod,
        headers: {
          ...(kropp ? { 'content-type': 'application/json' } : {}),
          ...(metod === 'POST' ? { origin: bas } : {}),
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
    },
    async stäng() {
      server.closeAllConnections()
      await new Promise((klar) => server.close(klar))
    },
  }
}

function kaka(svar, namn) {
  return svar.headers.getSetCookie().find((rad) => rad.startsWith(`${namn}=`)) ?? ''
}

describe('den gamla inloggningen står kvar', () => {
  test('mejllänken är förstahandsvägen och kommer ihåg enheten i 180 dagar', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'ting-oforandrad-'))
    let miljö = await starta(dataDir, { länkarPerIp: 3 })
    try {
      const begär = await miljö.anrop('/api/autentisering/lank/begar', {
        kropp: { epost: 'ny@nattviken.com' },
      })
      assert.equal(begär.svar.status, 200)
      assert.match(begär.data.meddelande, /inloggningslänk/)
      assert.equal(miljö.brev.length, 1, 'ett mejl gick ut')
      const token = /lank=([\w-]+)/.exec(miljö.brev[0].text)?.[1]
      assert.ok(token, 'länken bär en token')
      // Ingen hemlighet i svaret: länken finns bara i mejlet.
      assert.equal(JSON.stringify(begär.data).includes(token), false)

      const inne = await miljö.anrop('/api/autentisering/lank/bekrafta', { kropp: { token } })
      assert.equal(inne.svar.status, 200)
      assert.equal(inne.data.ny, true)
      const sessionKaka = kaka(inne.svar, 'ting_session')
      const enhetKaka = kaka(inne.svar, 'ting_enhet')
      assert.match(sessionKaka, /HttpOnly/)
      assert.match(sessionKaka, /SameSite=Lax/)
      assert.equal(Number(/Max-Age=(\d+)/.exec(enhetKaka)[1]), ETT_HALVT_ÅR)

      // Länken fungerar en gång.
      const igen = await miljö.anrop('/api/autentisering/lank/bekrafta', { kropp: { token } })
      assert.equal(igen.svar.status, 401)

      // Enheten är ihågkommen även efter en omstart, trots att sessionerna
      // bara ligger i minnet.
      const enhet = enhetKaka.split(';')[0]
      await miljö.stäng()
      miljö = await starta(dataDir)
      const efter = await miljö.anrop('/api/autentisering/status', { metod: 'GET', cookie: enhet })
      assert.equal(efter.data.inloggad, true)
      assert.equal(efter.data.anvandare.epost, 'ny@nattviken.com')
    } finally {
      await miljö.stäng()
      await rm(dataDir, { recursive: true, force: true })
    }
  })

  test('kontorets lösenord loggar in och kommer ihåg enheten', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'ting-oforandrad-'))
    const miljö = await starta(dataDir, {
      klientLösenHash: await hashLosenord('kontorets-prov-losen'),
    })
    try {
      const status = await miljö.anrop('/api/autentisering/status', { metod: 'GET' })
      assert.equal(status.data.klientlosen, true)

      const fel = await miljö.anrop('/api/autentisering/logga-in', {
        kropp: { epost: 'nagon@nattviken.com', losenord: 'fel-losenord' },
      })
      assert.equal(fel.svar.status, 401)
      assert.equal(fel.data.fel, 'Fel e-post eller lösenord')

      const rätt = await miljö.anrop('/api/autentisering/logga-in', {
        kropp: { epost: 'nagon@nattviken.com', losenord: 'kontorets-prov-losen' },
      })
      assert.equal(rätt.svar.status, 200)
      assert.equal(rätt.data.anvandare.epost, 'nagon@nattviken.com')
      assert.equal(Number(/Max-Age=(\d+)/.exec(kaka(rätt.svar, 'ting_enhet'))[1]), ETT_HALVT_ÅR)
      // Inget mejl behövs för den vägen.
      assert.equal(miljö.brev.length, 0)
    } finally {
      await miljö.stäng()
      await rm(dataDir, { recursive: true, force: true })
    }
  })

  test('taket på tre länkar per IP och timme hålls', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'ting-oforandrad-'))
    await seedaTest(dataDir)
    const miljö = await starta(dataDir, { länkarPerIp: 3 })
    try {
      const statusar = []
      for (let i = 0; i < 4; i += 1) {
        const svar = await miljö.anrop('/api/autentisering/lank/begar', {
          kropp: { epost: `prov${i}@nattviken.com` },
        })
        statusar.push(svar.svar.status)
      }
      assert.deepEqual(statusar, [200, 200, 200, 429])
      assert.equal(miljö.brev.length, 3)
    } finally {
      await miljö.stäng()
      await rm(dataDir, { recursive: true, force: true })
    }
  })

  test('utloggning glömmer både sessionen och enheten', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'ting-oforandrad-'))
    await seedaTest(dataDir)
    const miljö = await starta(dataDir, {
      klientLösenHash: await hashLosenord('kontorets-prov-losen'),
    })
    try {
      const inne = await miljö.anrop('/api/autentisering/logga-in', {
        kropp: { epost: 'test-hugo@example.org', losenord: 'kontorets-prov-losen' },
      })
      const kakor = inne.svar.headers.getSetCookie().map((rad) => rad.split(';')[0]).join('; ')
      const ut = await miljö.anrop('/api/autentisering/logga-ut', { cookie: kakor })
      assert.equal(ut.svar.status, 204)
      const efter = await miljö.anrop('/api/autentisering/status', { metod: 'GET', cookie: kakor })
      assert.equal(efter.data.inloggad, false)
    } finally {
      await miljö.stäng()
      await rm(dataDir, { recursive: true, force: true })
    }
  })

  test('de nya vägarna läggs till utan att något gammalt fält försvinner', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'ting-oforandrad-'))
    await seedaTest(dataDir)
    const miljö = await starta(dataDir)
    try {
      const status = await miljö.anrop('/api/autentisering/status', { metod: 'GET' })
      assert.deepEqual(Object.keys(status.data).sort(), ['demo', 'inloggad', 'vagar'])
      assert.equal(status.data.vagar.godkannande, false)
      assert.equal(status.data.vagar.sms, false)
    } finally {
      await miljö.stäng()
      await rm(dataDir, { recursive: true, force: true })
    }
  })
})
