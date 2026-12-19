#!/usr/bin/env node
// Provisionera användare utanför webbgränssnittet. Används för första
// uppstarten och för lösenordsbyte. Lösenord kan anges med --losenord eller
// TING_LOSENORD; annars frågar skriptet i terminalen.

import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { hashLosenord } from '../server/auth.mjs'
import {
  hittaAnvandareViaEpost,
  listaAnvandare,
  skapaAnvandare,
  sättLosenordHash,
} from '../server/personer.mjs'

const ROT = fileURLToPath(new URL('..', import.meta.url))
const dataDir = process.env.TING_DATA ?? join(ROT, 'data')

function argument(namn, standard = null) {
  const prefix = `--${namn}=`
  const träff = process.argv.find((post) => post.startsWith(prefix))
  if (träff) return träff.slice(prefix.length)
  const index = process.argv.indexOf(`--${namn}`)
  return index >= 0 ? process.argv[index + 1] ?? standard : standard
}

async function frågaLosenord() {
  if (process.env.TING_LOSENORD) return process.env.TING_LOSENORD
  const angivet = argument('losenord')
  if (angivet) return angivet
  if (!stdin.isTTY) {
    throw new Error('Ange --losenord eller TING_LOSENORD när terminalen inte är interaktiv.')
  }
  const rl = createInterface({ input: stdin, output: stdout })
  try {
    return await rl.question('Lösenord: ')
  } finally {
    rl.close()
  }
}

async function lista() {
  const anvandare = await listaAnvandare(dataDir)
  if (!anvandare.length) {
    console.log('Inga användare finns.')
    return
  }
  for (const post of anvandare) {
    console.log(`${post.epost}\t${post.namn}\t${post.roll}`)
  }
}

async function skapa() {
  const epost = argument('epost')
  const namn = argument('namn')
  if (!epost || !namn) throw new Error('Ange --epost och --namn.')
  if (await hittaAnvandareViaEpost(dataDir, epost)) {
    throw new Error('E-postadressen används redan.')
  }
  const befintliga = await listaAnvandare(dataDir)
  const roll = argument('roll') ?? (befintliga.length ? 'medlem' : 'admin')
  const losenord = await frågaLosenord()
  if (losenord.length < 8) throw new Error('Lösenordet måste vara minst 8 tecken.')
  const anvandare = await skapaAnvandare(dataDir, {
    namn,
    epost,
    roll,
    losenordHash: await hashLosenord(losenord),
  })
  console.log(`Skapade ${anvandare.epost} (${anvandare.roll}).`)
}

async function losenord() {
  const epost = argument('epost')
  if (!epost) throw new Error('Ange --epost.')
  const befintlig = await hittaAnvandareViaEpost(dataDir, epost)
  if (!befintlig) throw new Error('Användaren finns inte.')
  const nytt = await frågaLosenord()
  if (nytt.length < 8) throw new Error('Lösenordet måste vara minst 8 tecken.')
  await sättLosenordHash(dataDir, befintlig.id, await hashLosenord(nytt))
  console.log(`Bytte lösenord för ${befintlig.epost}.`)
}

async function main() {
  const kommando = process.argv[2] ?? 'lista'
  if (kommando === 'lista') return lista()
  if (kommando === 'skapa') return skapa()
  if (kommando === 'losenord') return losenord()
  console.error('Användning: node scripts/anvandare.mjs [lista|skapa|losenord] [flaggor]')
  process.exitCode = 2
}

main().catch((fel) => {
  console.error(`ting: ${fel.message}`)
  process.exitCode = 1
})
