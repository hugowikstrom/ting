// Oberoende facit: LibreOffice räknar om formlerna och ting jämför sig mot
// resultatet. Cachade värden tas bort med openpyxl först, så att båda
// sidorna måste räkna själva.
//
//   node scripts/jamfor-libreoffice.mjs --fil=grund.xlsx
//   node scripts/jamfor-libreoffice.mjs --antal=5
//
// Kräver soffice och openpyxl (aiservers venv används om den finns).

import { readFile, mkdtemp, rm, readdir, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, basename, extname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { lasXlsx } from '../server/xlsx/las.mjs'
import { skapaBok } from '../web/ark/motor/bok.js'
import { arFel } from '../web/ark/motor/varde.js'

const VOLATILA = new Set([
  'TODAY', 'NOW', 'RAND', 'RANDBETWEEN', 'OFFSET', 'INDIRECT', 'CELL', 'INFO',
  'GOOGLEFINANCE', 'DUMMYFUNCTION', 'WEBSERVICE', 'RTD',
])
const FELTEXT = /^#(?:DIV\/0!|VALUE!|REF!|NAME\?|N\/A|NUM!|NULL!|SPILL!|CALC!)$/

const python = process.env.PYTHON ?? '/home/hugo/aiserver/.venv/bin/python'

function argument(namn, standard) {
  const traff = process.argv.find((a) => a.startsWith(`--${namn}=`))
  return traff ? traff.split('=').slice(1).join('=') : standard
}

const baraFil = argument('fil', '')
const antal = Number(argument('antal', '5'))
const katalog = argument('katalog', '/home/hugo/pecka-drive')
const maxFel = Number(argument('max-fel', '15'))

async function* gå(mapp) {
  let poster
  try {
    poster = await readdir(mapp, { withFileTypes: true })
  } catch {
    return
  }
  for (const post of poster) {
    if (post.name.startsWith('.')) continue
    const hel = join(mapp, post.name)
    if (post.isDirectory()) yield* gå(hel)
    else if (extname(post.name).toLowerCase() === '.xlsx') yield hel
  }
}

function nästanLika(a, b) {
  const skillnad = Math.abs(a - b)
  if (skillnad === 0) return true
  return skillnad / Math.max(Math.abs(a), Math.abs(b), 1) <= 1e-9
}

function jämför(förväntat, fick) {
  if (typeof förväntat === 'string' && FELTEXT.test(förväntat) && arFel(fick)) {
    return förväntat === fick.e
  }
  if (arFel(förväntat) || arFel(fick)) {
    return arFel(förväntat) && arFel(fick) && förväntat.e === fick.e
  }
  if (typeof förväntat === 'number' && typeof fick === 'number') return nästanLika(förväntat, fick)
  // ting håller tomma referenser som null; Excel och LibreOffice visar 0.
  if (fick === null && förväntat === 0) return true
  if (förväntat === null || förväntat === undefined) {
    return fick === null || fick === undefined || fick === ''
  }
  if (förväntat === '' && (fick === null || fick === undefined)) return true
  return förväntat === fick
}

function hoppaÖver(formel) {
  for (const namn of formel.matchAll(/([A-ZÅÄÖ][A-ZÅÄÖ0-9._]*)\s*\(/gi)) {
    if (VOLATILA.has(namn[1].toUpperCase())) return 'volatil'
  }
  if (/__xludf|DUMMYFUNCTION/i.test(formel)) return 'udf'
  if (/[A-Z]{1,3}\d+\s*:\s*[A-Z]{1,3}\d+\s*[*/+\-]/.test(formel) || /^\{.*\}$/.test(formel.trim())) {
    return 'array'
  }
  return null
}

async function räknaMedLibreOffice(fil, arbetsmapp) {
  const utanCache = join(arbetsmapp, `utan-cache-${basename(fil)}`)
  const skript = 'import sys, openpyxl; w = openpyxl.load_workbook(sys.argv[1]); w.save(sys.argv[2])'
  const rensning = spawnSync(python, ['-c', skript, fil, utanCache], { encoding: 'utf8' })
  if (rensning.status !== 0) {
    throw new Error(`openpyxl misslyckades: ${rensning.stderr || rensning.stdout}`)
  }

  const utmapp = join(arbetsmapp, 'lo')
  const profil = join(arbetsmapp, 'lo-profil')
  const konvertering = spawnSync(
    'soffice',
    [
      '--headless',
      `-env:UserInstallation=file://${profil}`,
      '--convert-to',
      'xlsx',
      '--outdir',
      utmapp,
      utanCache,
    ],
    { encoding: 'utf8', timeout: 120_000 },
  )
  if (konvertering.status !== 0) {
    throw new Error(`soffice misslyckades: ${konvertering.stderr || konvertering.stdout}`)
  }

  const utfil = join(utmapp, basename(utanCache))
  return lasXlsx(await readFile(utfil))
}

async function main() {
  let filer = []
  for await (const fil of gå(katalog)) {
    if (baraFil && !fil.includes(baraFil)) continue
    filer.push(fil)
  }
  if (!baraFil) {
    filer.sort()
    filer = filer.slice(0, antal)
  }

  console.log(`Jämför ${filer.length} fil(er) mot LibreOffice\n`)

  let jämförda = 0
  let avvikelser = 0
  let hoppade = 0
  let utanVarde = 0
  const exempel = []
  const perFil = []

  for (const fil of filer) {
    const arbetsmapp = await mkdtemp(join(tmpdir(), 'ting-lo-'))
    try {
      const info = await stat(fil)
      if (info.size > 4 * 1024 * 1024) {
        console.log(`Hoppar över ${basename(fil)} (större än 4 MiB)`)
        continue
      }

      const original = lasXlsx(await readFile(fil))
      const beräknad = await räknaMedLibreOffice(fil, arbetsmapp)

      const motor = skapaBok(original.blad, {
        datum1904: original.datum1904,
        namngivna: original.namngivna,
      })
      motor.omrakna()

      let filJämförda = 0
      let filAvvikelser = 0

      for (const blad of beräknad.blad) {
        const originalBlad = original.blad.find((b) => b.namn === blad.namn)
        if (!originalBlad) continue

        for (const [ref, cell] of Object.entries(originalBlad.celler)) {
          if (typeof cell.f !== 'string') continue
          const orsak = hoppaÖver(cell.f)
          if (orsak) {
            hoppade += 1
            continue
          }

          const loCell = blad.celler[ref]
          if (!loCell || loCell.v === undefined) {
            utanVarde += 1
            continue
          }

          const fick = motor.varde(blad.namn, ref)
          filJämförda += 1
          jämförda += 1
          if (!jämför(loCell.v, fick)) {
            avvikelser += 1
            filAvvikelser += 1
            if (exempel.length < maxFel) {
              exempel.push({
                fil: basename(fil),
                blad: blad.namn,
                ref,
                formel: cell.f.length > 160 ? `${cell.f.slice(0, 160)}…` : cell.f,
                libreoffice: loCell.v,
                ting: fick,
              })
            }
          }
        }
      }

      perFil.push({ fil: basename(fil), jämförda: filJämförda, avvikelser: filAvvikelser })
      console.log(
        `${filAvvikelser === 0 ? '✔' : '✖'} ${basename(fil)}: ${filJämförda - filAvvikelser}/${filJämförda}`,
      )
    } catch (fel) {
      console.log(`✖ ${basename(fil)}: ${fel.message}`)
    } finally {
      await rm(arbetsmapp, { recursive: true, force: true })
    }
  }

  console.log(`\nJämförda celler: ${jämförda}`)
  console.log(`Avvikelser: ${avvikelser}`)
  console.log(`Hoppade (volatila/udf/array): ${hoppade}`)
  console.log(`Utan värde från LibreOffice: ${utanVarde}`)

  if (exempel.length) {
    console.log('\nFörsta avvikelserna:')
    for (const e of exempel) {
      console.log(
        `  ${e.fil} · ${e.blad}!${e.ref} · ${e.formel} → LO ${JSON.stringify(e.libreoffice)}, ting ${JSON.stringify(e.ting)}`,
      )
    }
  }

  if (jämförda === 0) process.exitCode = 1
}

main().catch((fel) => {
  console.error(fel)
  process.exitCode = 1
})
