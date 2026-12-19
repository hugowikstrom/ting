// Rensar den lokala demokopian. Rör aldrig data/ eller andra kataloger.
import { rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'

const rot = fileURLToPath(new URL('..', import.meta.url))
const mål = resolve(join(rot, 'data-demo'))
if (mål !== resolve(join(rot, 'data-demo')) || !mål.startsWith(resolve(rot) + '/')) {
  throw new Error('Vägrar radera utanför repot')
}
await rm(mål, { recursive: true, force: true })
console.log('Demokopian är rensad. Kör npm run demo för att seeda om.')
