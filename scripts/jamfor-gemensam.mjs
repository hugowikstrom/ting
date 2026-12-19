// Gemensam grund för korpusjämförelserna. Samma urval, storleksfilter och
// rapportformat i alla jämförelser, så att dokument, presentationer och Drive
// går att läsa och jämföra på samma sätt.
//
// Rapporten hamnar under var/jamfor/<app>/<datum>/:
//
//   per-fil.jsonl      en rad per fil med mått och status
//   sammanfattning.json  aggregat, inställningar och kända begränsningar
//   avvikelser.md      avvikelser grupperade per klass
//   exempel/           utvalda exempel att titta på

import { mkdir, readdir, stat, writeFile } from 'node:fs/promises'
import { join, extname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROT = fileURLToPath(new URL('..', import.meta.url))

export function argument(namn, standard) {
  const traff = process.argv.find((a) => a.startsWith(`--${namn}=`))
  return traff ? traff.split('=').slice(1).join('=') : standard
}

export function ärSatt(namn) {
  return process.argv.includes(`--${namn}`)
}

export function dagensDatum(nu = new Date()) {
  const ar = nu.getFullYear()
  const manad = String(nu.getMonth() + 1).padStart(2, '0')
  const dag = String(nu.getDate()).padStart(2, '0')
  return `${ar}-${manad}-${dag}`
}

export async function* gå(mapp, { ändelser = ['.docx'] } = {}) {
  let poster
  try {
    poster = await readdir(mapp, { withFileTypes: true })
  } catch {
    return
  }
  for (const post of poster) {
    if (post.name.startsWith('.')) continue
    const hel = join(mapp, post.name)
    if (post.isDirectory()) {
      yield* gå(hel, { ändelser })
    } else if (ändelser.includes(extname(post.name).toLowerCase())) {
      yield hel
    }
  }
}

// Deterministisk blandning: samma urval varje körning, oavsett filsystemets
// ordning. Fröet är fast om inget annat anges.
export function väljSlumpat(filer, antal, frö = 20261104) {
  const kopia = [...filer].sort()
  let tillstånd = frö >>> 0
  const slump = () => {
    tillstånd = (Math.imul(tillstånd, 1103515245) + 12345) >>> 0
    return tillstånd / 4294967296
  }
  for (let i = kopia.length - 1; i > 0; i -= 1) {
    const j = Math.floor(slump() * (i + 1))
    ;[kopia[i], kopia[j]] = [kopia[j], kopia[i]]
  }
  return kopia.slice(0, antal)
}

// Väljer filer ur en korpus med hård storleksgräns. Filerna läses bara
// lokalt; de kopieras aldrig och committas aldrig.
export async function samlaFiler({
  katalog,
  ändelser = ['.docx'],
  antal = 100,
  baraFil = '',
  maxByte = 4 * 1024 * 1024,
  frö = 20261104,
} = {}) {
  const funna = []
  for await (const fil of gå(katalog, { ändelser })) {
    if (baraFil && !fil.includes(baraFil)) continue
    funna.push(fil)
  }

  const valda = []
  const överhoppade = []
  const kandidater = baraFil ? funna : väljSlumpat(funna, funna.length, frö)

  for (const fil of kandidater) {
    if (!baraFil && valda.length >= antal) break
    let info
    try {
      info = await stat(fil)
    } catch {
      överhoppade.push({ fil: basename(fil), orsak: 'kunde inte läsas' })
      continue
    }
    if (info.size > maxByte) {
      överhoppade.push({ fil: basename(fil), orsak: `större än ${maxByte} byte`, storlek: info.size })
      continue
    }
    valda.push({ fil, storlek: info.size })
  }

  return { funna: funna.length, valda, överhoppade }
}

// Normalisering som både vår import och orakelet kan enas om: NFC, enhetliga
// radbrytningar, inga dubbla mellanslag, inga tomma rader och ingen ytterkant.
export function normaliseraText(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

function längstaBlock(a, aStart, aSlut, b, bStart, bSlut) {
  const n = aSlut - aStart
  const m = bSlut - bStart
  if (n <= 0 || m <= 0) return { a: aStart, b: bStart, storlek: 0 }

  let föregående = new Int32Array(m + 1)
  let nuvarande = new Int32Array(m + 1)
  let bästa = { a: aStart, b: bStart, storlek: 0 }

  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      if (a[aStart + i - 1] === b[bStart + j - 1]) {
        const langd = föregående[j - 1] + 1
        nuvarande[j] = langd
        if (langd > bästa.storlek) {
          bästa = { a: aStart + i - langd, b: bStart + j - langd, storlek: langd }
        }
      } else {
        nuvarande[j] = 0
      }
    }
    const byte = föregående
    föregående = nuvarande
    nuvarande = byte
    nuvarande.fill(0)
  }
  return bästa
}

// Ratcliff/Obershelp-likhet, samma idé som difflib.SequenceMatcher. Arbetar
// på en sekvens (tecken eller ord). 0 = ingen likhet, 1 = identisk.
export function sekvensLikhet(a, b) {
  if (a === b) return 1
  if (!a.length && !b.length) return 1
  if (!a.length || !b.length) return 0

  let träffar = 0
  const stack = [[0, a.length, 0, b.length]]
  while (stack.length) {
    const [aStart, aSlut, bStart, bSlut] = stack.pop()
    const block = längstaBlock(a, aStart, aSlut, b, bStart, bSlut)
    if (block.storlek === 0) continue
    träffar += block.storlek
    if (block.a > aStart && block.b > bStart) {
      stack.push([aStart, block.a, bStart, block.b])
    }
    const aEfter = block.a + block.storlek
    const bEfter = block.b + block.storlek
    if (aEfter < aSlut && bEfter < bSlut) {
      stack.push([aEfter, aSlut, bEfter, bSlut])
    }
  }
  return (2 * träffar) / (a.length + b.length)
}

// Texttäckning på ordnivå. Kort text jämförs tecken för tecken; längre text
// jämförs som ordsekvenser så att en stor korpus går att köra på rimlig tid.
export function textLikhet(a, b) {
  const normaliseradA = normaliseraText(a)
  const normaliseradB = normaliseraText(b)
  if (normaliseradA.length + normaliseradB.length <= 4000) {
    return sekvensLikhet(normaliseradA, [...normaliseradB])
  }
  return sekvensLikhet(
    normaliseradA.split(/\s+/),
    normaliseradB.split(/\s+/),
  )
}

export function medTidsgräns(löfte, millisekunder, beskrivning = 'filen') {
  let timer
  const gräns = new Promise((_, fel) => {
    timer = setTimeout(() => {
      const felObjekt = new Error(`Tidsgränsen nåddes för ${beskrivning}`)
      felObjekt.kod = 'TIMEOUT'
      fel(felObjekt)
    }, millisekunder)
  })
  return Promise.race([löfte, gräns]).finally(() => clearTimeout(timer))
}

export function rapportKatalog(app, datum = dagensDatum(), rot = ROT) {
  return join(rot, 'var', 'jamfor', app, datum)
}

function markdownVarde(varde) {
  if (varde === undefined) return ''
  if (typeof varde === 'string') return varde.replace(/\s+/g, ' ').slice(0, 300)
  return JSON.stringify(varde).slice(0, 300)
}

function byggAvvikelserMarkdown(avvikelser) {
  if (!avvikelser.length) return '# Avvikelser\n\nInga avvikelser.\n'

  const klasser = new Map()
  for (const avvikelse of avvikelser) {
    const klass = avvikelse.klass ?? 'övrigt'
    if (!klasser.has(klass)) klasser.set(klass, [])
    klasser.get(klass).push(avvikelse)
  }

  const rader = ['# Avvikelser', '']
  for (const [klass, poster] of [...klasser].sort((a, b) => b[1].length - a[1].length)) {
    rader.push(`## ${klass} (${poster.length})`, '')
    for (const post of poster.slice(0, 100)) {
      const var_ = [post.fil, post.plats].filter(Boolean).join(' · ')
      const detalj = post.beskrivning ?? `förväntat ${markdownVarde(post.förväntat)}, fick ${markdownVarde(post.fick)}`
      rader.push(`- ${var_} — ${detalj}`)
    }
    if (poster.length > 100) rader.push(`- … och ${poster.length - 100} till`)
    rader.push('')
  }
  return `${rader.join('\n')}\n`
}

export async function skrivRapport({
  app,
  datum = dagensDatum(),
  perFil = [],
  sammanfattning = {},
  avvikelser = [],
  exempel = [],
  rot = ROT,
}) {
  const katalog = rapportKatalog(app, datum, rot)
  await mkdir(join(katalog, 'exempel'), { recursive: true })

  await writeFile(
    join(katalog, 'per-fil.jsonl'),
    perFil.map((post) => JSON.stringify(post)).join('\n') + (perFil.length ? '\n' : ''),
    'utf8',
  )
  await writeFile(
    join(katalog, 'sammanfattning.json'),
    `${JSON.stringify({ app, datum, ...sammanfattning }, null, 2)}\n`,
    'utf8',
  )
  await writeFile(join(katalog, 'avvikelser.md'), byggAvvikelserMarkdown(avvikelser), 'utf8')

  for (const [index, exempelpost] of exempel.entries()) {
    const namn = (exempelpost.namn ?? `exempel-${index + 1}`)
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .slice(0, 120)
    await writeFile(
      join(katalog, 'exempel', `${namn}.json`),
      `${JSON.stringify(exempelpost, null, 2)}\n`,
      'utf8',
    )
  }

  return katalog
}
