// Endast för den isolerade barnprocessen i prova-omstart.mjs.
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'

const bytNamn = fs.rename
const rot = process.env.TING_DATA
if (process.env.TING_TEST_LAGE !== '1' || !rot) throw new Error('Kräver testserver')
fs.rename = async (från, till) => {
  if (till.startsWith(join(rot, process.env.TEST_MAPP) + '/') && till.endsWith('.json')) {
    const signal = join(rot, 'avbryt')
    if (await fs.stat(signal).catch(() => null)) {
      await fs.unlink(signal)
      process.exit(77)
    }
  }
  return bytNamn(från, till)
}
syncBuiltinESMExports()
