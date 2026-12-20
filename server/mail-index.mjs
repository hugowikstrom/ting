// Återskapas ur brevfilerna efter omstart. Inga brevtexter eller
// sidresultat från andra sökningar hålls kvar. En server har en postlåda.
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { giltigtId, lasJson } from './lagring.mjs'

let aktivt

export async function iOmgångar(lista, gör) {
  for (let i = 0; i < lista.length; i += 16) {
    await Promise.all(lista.slice(i, i + 16).map(gör))
  }
}

function sätt(index, id, post) {
  index.planerade.delete(id)
  if (post?.typ === 'meddelande' && giltigtId(post.id)) {
    const { text, ...huvud } = post
    index.brev.set(id, huvud)
    if (huvud.mapp === 'utkast' && huvud.skickas) index.planerade.set(id, huvud)
  } else index.brev.delete(id)
  index.urval = null
}

export function registrera(mapp, id, post) {
  if (aktivt?.mapp !== mapp) return
  aktivt.ändrade.delete(id + '.json')
  sätt(aktivt, id, post)
}

// Görs i postlådans skrivkö. Bevakningen fångar även leveranser från
// andra processer. Utan bevakning görs en ny genomgång nästa gång.
export async function hämtaIndex(mapp) {
  let index = aktivt
  const kallstart = index?.mapp !== mapp || !index.bevakare
  if (kallstart) {
    index?.bevakare?.close()
    index = { mapp, brev: new Map(), planerade: new Map(), ändrade: new Set() }
    aktivt = index
    try {
      // Lokala Wasm saknar både Mail och Node:s filbevakning.
      const fs = globalThis.process?.getBuiltinModule?.('node:fs')
      index.bevakare = fs?.watch(mapp, { persistent: false }, (_, namn) => {
        if (!namn || namn === 'mail') index.ogiltigt = true
        else if (namn.endsWith('.json') && !namn.startsWith('.')) index.ändrade.add(namn)
      })
      index.bevakare?.on('error', () => { index.ogiltigt = true })
    } catch { /* En saknad eller oläsbar katalog hanteras av readdir. */ }
    try {
      for (const namn of await readdir(mapp)) {
        if (namn.endsWith('.json') && !namn.startsWith('.')) index.ändrade.add(namn)
      }
    } catch (fel) {
      index.bevakare?.close()
      index.bevakare = null
      if (fel.code === 'ENOENT') return index
      throw Object.assign(new Error('Kunde inte läsa mappen. Kontrollera lagringen.', { cause: fel }), { status: 500 })
    }
  }
  if (index.ogiltigt) {
    index.bevakare?.close()
    index.bevakare = null
    return hämtaIndex(mapp)
  }
  const namn = [...index.ändrade]
  index.ändrade.clear()
  try {
    await iOmgångar(namn, async fil => {
      const id = fil.slice(0, -5)
      const stig = join(mapp, fil)
      // Filbevakningen kan meddela en redan registrerad radering efter
      // skrivkön. En fil med samma namn kan också ha återskapats utifrån.
      if (!kallstart && !index.brev.has(id)) {
        try {
          await stat(stig)
        } catch (fel) {
          if (fel.code === 'ENOENT') return
          throw fel
        }
      }
      sätt(index, id, await lasJson(stig))
    })
  } catch (fel) {
    index.ogiltigt = true
    throw fel
  }
  return index
}
