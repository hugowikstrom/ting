import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skapaServer } from '../../server/ting.mjs'
import { skapaAuth } from '../../server/auth.mjs'
import { seedaTest } from '../../server/seed.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))

export async function startaAuth({ demo = false, ai = {}, skicka = undefined, auth: authVal = {} } = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-auth-api-'))
  await seedaTest(dataDir)
  const auth = skapaAuth({ dataDir, demo, ...(skicka ? { skicka } : {}), ...authVal })
  await auth.init()

  const server = skapaServer({
    webDir: join(ROT, 'web'),
    dataDir,
    auth,
    ai,
  })
  await new Promise((klar) => server.listen(0, '127.0.0.1', klar))
  const bas = `http://127.0.0.1:${server.address().port}`

  async function json(stig, valjanden = {}) {
    const svar = await fetch(`${bas}${stig}`, valjanden)
    let data = null
    try {
      data = svar.status === 204 ? null : await svar.json()
    } catch {
      data = null
    }
    return { svar, data }
  }

  async function loggaIn(epost = 'test-hugo@example.org', losenord = 'test1234') {
    const svar = await fetch(`${bas}/api/autentisering/logga-in`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ epost, losenord }),
    })
    let data = null
    try {
      data = await svar.json()
    } catch {
      data = null
    }
    return {
      svar,
      data,
      cookie: svar.headers.get('set-cookie')?.split(';')[0] ?? '',
    }
  }

  async function stäng() {
    server.closeAllConnections()
    await new Promise((klar) => server.close(klar))
    await rm(dataDir, { recursive: true, force: true })
  }

  return { dataDir, auth, server, bas, json, loggaIn, stäng }
}

export function jsonInit(data, method = 'PUT') {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  }
}
