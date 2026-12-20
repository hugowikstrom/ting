// node --expose-gc scripts/prestanda-last.mjs [sekunder]
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { setTimeout as pausa } from 'node:timers/promises'
import { seeda } from '../server/seed.mjs'
import { skapaServer } from '../server/ting.mjs'
import { skapaAuth } from '../server/auth.mjs'

const sekunder = Number(process.argv[2] ?? 3600)
await mkdir('var/prestanda', { recursive: true })
const dataDir = await mkdtemp('var/prestanda/last-')
await seeda(dataDir, 'demo')
const auth = skapaAuth({ dataDir, demo: true })
await auth.init()
const server = skapaServer({ dataDir, auth, webDir: process.cwd() + '/web' })
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = 'http://127.0.0.1:' + server.address().port
try {
  const svar = await fetch(origin + '/api/autentisering/logga-in', {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ epost: 'hugo@example.org', losenord: 'demo1234' }),
  })
  const cookie = svar.headers.get('set-cookie').split(';')[0]
  let antal = 0
  async function anropa(stig, method = 'GET', data) {
    const svar = await fetch(origin + stig, {
      method, redirect: 'manual', headers: { origin, cookie, 'content-type': 'application/json' },
      body: JSON.stringify(data),
    })
    if (!svar.ok) throw Error(stig + ' ' + svar.status)
    antal++
    return svar
  }
  const { rum } = await (await anropa('/api/moten', 'POST', { namn: 'Lastprov' })).json()
  const kontakt = { namn: 'Åsa Test', epost: 'lastprov@example.org' }
  const skapad = await (await anropa('/api/kontakter', 'POST', kontakt)).json()
  const start = performance.now()
  let nästa = 0
  let varv = 0
  let sek
  console.log('sekunder anrop rss heap lyssnare resurser')
  do {
    for (const stig of ['/', '/api/drive', '/api/mail/tradar?limit=50', '/api/uppgifter', '/api/kontakter', '/api/kalender']) {
      await (await anropa(stig)).arrayBuffer()
    }
    const uppdatera = await anropa('/api/kontakter/' + skapad.kontakt.id, 'PUT', {
      ...kontakt, version: ++varv, titel: 'Prov ' + varv,
    })
    await uppdatera.arrayBuffer()
    const ström = await anropa('/api/moten/' + rum.id + '/strom')
    const läsare = ström.body.getReader()
    await läsare.read()
    await pausa(50)
    await läsare.cancel()
    await pausa(450)
    sek = (performance.now() - start) / 1000
    if (sek >= nästa || sek >= sekunder) {
      global.gc?.()
      const { rss, heapUsed } = process.memoryUsage()
      console.log(Math.round(sek), antal, rss, heapUsed, server.listenerCount('request'), process.getActiveResourcesInfo().length)
      nästa += 60
    }
  } while (sek < sekunder)
} finally {
  server.close()
  auth.stäng()
  await rm(dataDir, { recursive: true })
}
