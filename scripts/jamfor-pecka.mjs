// Jämför ting-motorns omräkning mot de cachade värden som finns i riktiga
// .xlsx-filer. Filerna läses lokalt och lämnar aldrig maskinen.
//
//   node scripts/jamfor-pecka.mjs                 # 100 slumpade filer
//   node scripts/jamfor-pecka.mjs --antal=300
//   node scripts/jamfor-pecka.mjs --katalog=/home/hugo/pecka-drive
//   node scripts/jamfor-pecka.mjs --max-fel=40
//
// Avvikelser rapporteras per cell och funktion, aldrig som ett enda "fail".

import { readFile, readdir, stat } from 'node:fs/promises'
import { join, extname, basename } from 'node:path'
import { lasXlsx } from '../server/xlsx/las.mjs'
import { skapaBok } from '../web/ark/motor/bok.js'
import { arFel } from '../web/ark/motor/varde.js'

const VOLATILA = new Set([
  'TODAY', 'NOW', 'RAND', 'RANDBETWEEN', 'OFFSET', 'INDIRECT', 'CELL', 'INFO',
  'GOOGLEFINANCE', 'DUMMYFUNCTION', 'WEBSERVICE', 'RTD', 'STOCKHISTORY',
])

function argument(namn, standard) {
  const traff = process.argv.find((a) => a.startsWith(`--${namn}=`))
  return traff ? traff.split('=').slice(1).join('=') : standard
}

const katalog = argument('katalog', '/home/hugo/pecka-drive')
const baraFil = argument('fil', '')
const antal = Number(argument('antal', '100'))
const maxFel = Number(argument('max-fel', '25'))
const maxCeller = Number(argument('max-celler', '200000'))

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

function väljSlumpat(filer, n) {
  // Deterministisk blandning: samma urval varje körning.
  const kopia = [...filer]
  let frö = 20261104
  const slump = () => {
    frö = (frö * 1103515245 + 12345) % 2147483648
    return frö / 2147483648
  }
  for (let i = kopia.length - 1; i > 0; i -= 1) {
    const j = Math.floor(slump() * (i + 1))
    ;[kopia[i], kopia[j]] = [kopia[j], kopia[i]]
  }
  return kopia.slice(0, n)
}

function nästanLika(a, b) {
  const skillnad = Math.abs(a - b)
  if (skillnad === 0) return true
  const skala = Math.max(Math.abs(a), Math.abs(b), 1)
  return skillnad / skala <= 1e-9
}

const FELTEXT = /^#(?:DIV\/0!|VALUE!|REF!|NAME\?|N\/A|NUM!|NULL!|SPILL!|CALC!)$/

function jämförVarden(förväntat, fick) {
  // En del filer lagrar fel som text i stället för t="e".
  if (typeof förväntat === 'string' && FELTEXT.test(förväntat) && arFel(fick)) {
    return förväntat === fick.e
  }
  if (typeof fick === 'string' && FELTEXT.test(fick) && arFel(förväntat)) {
    return fick === förväntat.e
  }
  if (arFel(förväntat) || arFel(fick)) {
    return arFel(förväntat) && arFel(fick) && förväntat.e === fick.e
  }
  if (typeof förväntat === 'number' && typeof fick === 'number') {
    return nästanLika(förväntat, fick)
  }
  if (förväntat === null || förväntat === undefined) {
    return fick === null || fick === undefined || fick === ''
  }
  if (förväntat === '' && (fick === null || fick === undefined)) return true
  if (typeof förväntat === 'string' && typeof fick === 'number') {
    return nästanLika(Number(förväntat), fick)
  }
  return förväntat === fick
}

function kräverVolatil(formel) {
  for (const namn of formel.matchAll(/([A-ZÅÄÖ][A-ZÅÄÖ0-9._]*)\s*\(/gi)) {
    if (VOLATILA.has(namn[1].toUpperCase())) return true
  }
  return false
}

const filer = []
for await (const fil of gå(katalog)) {
  if (baraFil && !fil.includes(baraFil)) continue
  filer.push(fil)
}
const urval = baraFil ? filer : väljSlumpat(filer, antal)

console.log(`Katalog: ${katalog}`)
console.log(`Filer i katalogen: ${filer.length}, valda: ${urval.length}\n`)

let filerOk = 0
let filerFel = 0
let jämförda = 0
let avvikelser = 0
let okända = 0
let utanCache = 0
let volatila = 0
let arrayformler = 0
let externa = 0
let förStora = 0
const funktionsFel = new Map()
const filAvvikelser = new Map()
const avvikelseTyper = new Map()
const funktionAvvikelser = new Map()
const exempel = []
const seddaMönster = new Set()

function mönster(formel) {
  return formel
    .replace(/\$?[A-Z]{1,3}\$?\d+/g, 'R')
    .replace(/"[^"]*"/g, 'T')
    .slice(0, 120)
}

function typAvAvvikelse(förväntat, fick) {
  if (arFel(förväntat) && !arFel(fick)) return 'väntat fel, fick värde'
  if (!arFel(förväntat) && arFel(fick)) return 'väntat värde, fick fel'
  if (arFel(förväntat) && arFel(fick)) return 'olika felvärden'
  if (typeof förväntat === 'number' && typeof fick === 'number') return 'tal skiljer'
  return 'övrigt'
}

for (const fil of urval) {
  let bok
  try {
    const info = await stat(fil)
    if (info.size > 4 * 1024 * 1024) {
      förStora += 1
      continue
    }
    bok = lasXlsx(await readFile(fil))
  } catch (fel) {
    filerFel += 1
    continue
  }

  const antalCeller = bok.blad.reduce((n, b) => n + Object.keys(b.celler).length, 0)
  if (antalCeller > maxCeller) {
    förStora += 1
    continue
  }

  let motor
  try {
    motor = skapaBok(bok.blad, {
      datum1904: bok.datum1904,
      namngivna: bok.namngivna,
    })
    motor.omrakna()
  } catch (fel) {
    filerFel += 1
    continue
  }

  filerOk += 1

  for (const blad of bok.blad) {
    for (const [ref, cell] of Object.entries(blad.celler)) {
      if (typeof cell.f !== 'string') continue
      if (cell.v === undefined) {
        utanCache += 1
        continue
      }
      if (kräverVolatil(cell.f)) {
        volatila += 1
        continue
      }
      // Arrayformler och Googles egna udf-funktioner ligger utanför omfånget.
      if (/[A-Z]{1,3}\d+\s*:\s*[A-Z]{1,3}\d+\s*[*/+\-]/.test(cell.f) || /^\{.*\}$/.test(cell.f.trim())) {
        arrayformler += 1
        continue
      }
      if (/__xludf|DUMMYFUNCTION/i.test(cell.f)) {
        externa += 1
        continue
      }

      const fick = motor.varde(blad.namn, ref)
      if (arFel(fick) && fick.e === '#NAME?') {
        okända += 1
        const namn = [...cell.f.matchAll(/([A-ZÅÄÖ][A-ZÅÄÖ0-9._]*)\s*\(/gi)]
          .map((m) => m[1].toUpperCase())
        for (const n of namn) funktionsFel.set(n, (funktionsFel.get(n) ?? 0) + 1)
        continue
      }

      jämförda += 1
      if (!jämförVarden(cell.v, fick)) {
        avvikelser += 1
        filAvvikelser.set(basename(fil), (filAvvikelser.get(basename(fil)) ?? 0) + 1)
        const typ = typAvAvvikelse(cell.v, fick)
        avvikelseTyper.set(typ, (avvikelseTyper.get(typ) ?? 0) + 1)

        const funktion = /([A-ZÅÄÖ][A-ZÅÄÖ0-9._]*)\s*\(/i.exec(cell.f)?.[1].toUpperCase() ??
          '(operator)'
        funktionAvvikelser.set(funktion, (funktionAvvikelser.get(funktion) ?? 0) + 1)

        const signatur = mönster(cell.f)
        if (!seddaMönster.has(signatur) && exempel.length < maxFel) {
          seddaMönster.add(signatur)
          exempel.push({
            fil: basename(fil),
            blad: blad.namn,
            ref,
            formel: cell.f.length > 180 ? `${cell.f.slice(0, 180)}…` : cell.f,
            förväntat: cell.v,
            fick,
          })
        }
      }
    }
  }
}

console.log(`Lästa arbetsböcker: ${filerOk} ok, ${filerFel} fel, ${förStora} överhoppade (för stora)`)
console.log(`Formelceller jämförda: ${jämförda}`)
console.log(`Avvikelser: ${avvikelser}`)
console.log(`Okända funktioner (hoppade): ${okända}`)
console.log(`Utan cachat värde (hoppade): ${utanCache}`)
console.log(`Volatila formler (hoppade): ${volatila}`)
console.log(`Arrayformler (hoppade): ${arrayformler}`)
console.log(`Google-udf (hoppade): ${externa}`)

if (funktionsFel.size) {
  console.log('\nVanligaste okända funktioner:')
  for (const [namn, antalGånger] of [...funktionsFel].sort((a, b) => b[1] - a[1]).slice(0, 20)) {
    console.log(`  ${namn}: ${antalGånger}`)
  }
}

if (avvikelseTyper.size) {
  console.log('\nAvvikelsetyper:')
  for (const [typ, antalGånger] of [...avvikelseTyper].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${typ}: ${antalGånger}`)
  }
}

if (funktionAvvikelser.size) {
  console.log('\nFormler (första funktionen) med flest avvikelser:')
  for (const [namn, antalGånger] of [...funktionAvvikelser].sort((a, b) => b[1] - a[1]).slice(0, 15)) {
    console.log(`  ${namn}: ${antalGånger}`)
  }
}

if (filAvvikelser.size) {
  console.log('\nFiler med flest avvikelser:')
  for (const [namn, antalGånger] of [...filAvvikelser].sort((a, b) => b[1] - a[1]).slice(0, 10)) {
    console.log(`  ${namn}: ${antalGånger}`)
  }
}

if (exempel.length) {
  console.log('\nFörsta avvikelserna (ett exempel per formelmönster):')
  for (const e of exempel) {
    console.log(
      `  ${e.fil} · ${e.blad}!${e.ref} · ${e.formel} → väntat ${JSON.stringify(e.förväntat)}, fick ${JSON.stringify(e.fick)}`,
    )
  }
}

if (filerOk === 0) process.exitCode = 1
