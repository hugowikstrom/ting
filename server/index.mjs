import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { skapaServer } from './ting.mjs'
import { skapaAuth } from './auth.mjs'
import { listaAnvandare } from './personer.mjs'
import { seeda } from './seed.mjs'

const rot = fileURLToPath(new URL('..', import.meta.url))
const webDir = join(rot, 'web')
const dataDir = process.env.TING_DATA ?? join(rot, 'data')
const port = Number(process.env.TING_PORT ?? 8195)
const vard = process.env.TING_VARD ?? '127.0.0.1'

for (const del of [
  'dokument',
  'ark',
  'presentationer',
  'drive/objekt',
  'drive/innehall',
  'anvandare',
  'kontakter',
  'mail',
  'kalender',
  'uppgifter/listor',
  'uppgifter/uppgifter',
  'moten',
]) {
  await mkdir(join(dataDir, del), { recursive: true })
}

const seedProfil = process.env.TING_SEEDA ?? (process.env.TING_DEMO === '1' ? 'demo' : '')
if (seedProfil) await seeda(dataDir, seedProfil)

const auth = skapaAuth({
  dataDir,
  demo: seedProfil === 'demo',
  testAnvandare: process.env.TING_TEST_ANVANDARE ?? null,
})
await auth.init()

// En tom arbetsyta är inget fel: det första kontot skapas med en
// inloggningslänk och blir admin.
if (!seedProfil && (await listaAnvandare(dataDir)).length === 0) {
  console.log('ting: inga användare finns än. Det första kontot som skapas via inloggningslänk blir admin.')
}

const server = skapaServer({
  webDir,
  dataDir,
  auth,
  drive: {
    filTak: Number(process.env.TING_DRIVE_FILTAK ?? 64 * 1024 * 1024),
    zipTak: Number(process.env.TING_DRIVE_ZIPTAK ?? 256 * 1024 * 1024),
    tak: Number(process.env.TING_DRIVE_TAK ?? 10 * 1024 * 1024 * 1024),
  },
})

server.listen(port, vard, () => {
  const faktisk = server.address().port
  console.log(`ting lyssnar på http://${vard}:${faktisk}`)
})

// Omstart utan root: tjänsten körs med Restart=on-failure, så när processen
// avslutar sig med felkod startar systemd en ny med den senaste koden.
// `npm run omstart` skickar signalen.
process.on('SIGUSR2', () => {
  console.log('ting: omstart begärd (SIGUSR2), avslutar för att startas om')
  server.close(() => process.exit(75))
  server.closeAllConnections?.()
  setTimeout(() => process.exit(75), 2000).unref()
})
