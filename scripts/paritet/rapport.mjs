// Körningsrapporter för paritetsloopen. En körning får ett tidsstämplat id
// med varv och git-sha, så att varje varv får egna filer och kan jämföras med
// föregående. Fynden fingeravtrycks så att Backlog kan dedupliseras.

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { ROT } from '../e2e/hjalp.mjs'

export function gitSha() {
  const svar = spawnSync('git', ['rev-parse', '--short=7', 'HEAD'], {
    cwd: ROT,
    encoding: 'utf8',
  })
  return svar.status === 0 ? svar.stdout.trim() : 'okand'
}

function tidsstämpel(nu = new Date()) {
  const p = (tal) => String(tal).padStart(2, '0')
  return `${nu.getFullYear()}${p(nu.getMonth() + 1)}${p(nu.getDate())}-` +
    `${p(nu.getHours())}${p(nu.getMinutes())}${p(nu.getSeconds())}`
}

export function skapaKörningsId(varv = 0) {
  return `${tidsstämpel()}-v${varv}-${gitSha()}`
}

export async function skapaKörningskatalog(id, { rot = ROT } = {}) {
  const katalog = join(rot, 'var', 'paritet', id)
  await mkdir(katalog, { recursive: true })
  return katalog
}

// Portnummer, UUID:n, tidsstämplar och radnummer varierar mellan körningar
// och får inte göra att samma fel får olika fingeravtryck.
export function normaliseraFingerprint(text) {
  return String(text ?? '')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')
    .replace(/127\.0\.0\.1:\d+/g, '127.0.0.1:<port>')
    .replace(/:\d{4,5}\b/g, ':<port>')
    .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?/g, '<tid>')
    .replace(/:\d+:\d+/g, ':<rad>')
    .replace(/\s+/g, ' ')
    .trim()
}

export function fingerprint({ app, scenario, steg, namn, fel = '' }) {
  const text = [app, scenario, steg, namn, fel]
    .map(normaliseraFingerprint)
    .join('|')
  return createHash('sha1').update(text).digest('hex').slice(0, 16)
}

export function slug(text) {
  return String(text)
    .toLocaleLowerCase('sv')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'steg'
}

export async function skrivJson(fil, data) {
  await writeFile(fil, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
}

export async function skrivFynd(katalog, fynd) {
  const rader = fynd.map((post) => JSON.stringify(post)).join('\n')
  await writeFile(join(katalog, 'fynd.jsonl'), rader ? `${rader}\n` : '', 'utf8')
}

export function sammanfatta(resultat) {
  const kontroller = resultat.flatMap((s) => s.kontroller)
  const fynd = resultat.flatMap((s) => s.fynd)
  const misslyckade = kontroller.filter((k) => !k.ok)
  return {
    scenarier: resultat.length,
    gröna: resultat.filter((s) => s.status === 'grön').length,
    röda: resultat.filter((s) => s.status !== 'grön').length,
    kontroller: kontroller.length,
    misslyckadeKontroller: misslyckade.length,
    fynd: fynd.length,
    allvar: ['P1', 'P2', 'P3', 'P4'].reduce((ut, nivå) => {
      ut[nivå] = fynd.filter((post) => post.allvar === nivå).length
      return ut
    }, {}),
    sidfel: resultat.flatMap((s) => s.fel).length,
  }
}

export async function skrivRapport(katalog, { id, varv, argv, resultat, fynd }) {
  const summa = sammanfatta(resultat)
  const korning = {
    id,
    skapad: new Date().toISOString(),
    varv,
    argv,
    git: gitSha(),
    node: process.version,
    summa,
    scenarier: resultat.map((s) => ({
      id: s.id,
      app: s.app,
      titel: s.titel,
      status: s.status,
      ms: s.ms,
      steg: s.steg,
      kontroller: s.kontroller,
      fynd: s.fynd.map((f) => f.fingerprint),
      fel: s.fel,
    })),
  }
  await skrivJson(join(katalog, 'korning.json'), korning)
  await skrivFynd(katalog, fynd)

  const rader = [
    `# Paritetskörning ${id}`,
    '',
    `Varv **${varv}** · ${summa.scenarier} scenarier · ` +
      `${summa.gröna} gröna, ${summa.röda} röda · ` +
      `${summa.misslyckadeKontroller}/${summa.kontroller} kontroller röda · ` +
      `${summa.fynd} fynd (P1 ${summa.allvar.P1}, P2 ${summa.allvar.P2}, ` +
      `P3 ${summa.allvar.P3}, P4 ${summa.allvar.P4})`,
    '',
    '| App | Scenario | Status | Kontroller | Fynd |',
    '|---|---|---|---:|---:|',
  ]
  for (const s of resultat) {
    const röda = s.kontroller.filter((k) => !k.ok).length
    rader.push(
      `| ${s.app} | ${s.titel} | ${s.status} | ${röda}/${s.kontroller.length} | ${s.fynd.length} |`,
    )
  }
  if (fynd.length) {
    rader.push('', '## Fynd', '')
    for (const f of fynd) {
      rader.push(`- **${f.allvar}** ${f.titel} — \`${f.fingerprint}\``)
      if (f.fick) rader.push(`  - fick: ${f.fick}`)
      if (f.skarmbild) rader.push(`  - bild: \`${f.skarmbild}\``)
    }
  }
  const bilder = resultat.flatMap((s) =>
    s.steg.filter((steg) => steg.skarmbild).map((steg) =>
      `- ${s.app}/${s.id}: ${steg.namn} → \`${s.id}/${steg.skarmbild}\``),
  )
  if (bilder.length) {
    rader.push('', '## Skärmbilder', '', ...bilder)
  }
  await writeFile(join(katalog, 'rapport.md'), `${rader.join('\n')}\n`, 'utf8')
  return { korning, summa }
}

export async function lasFöregåendeKörning(katalogRot = join(ROT, 'var', 'paritet')) {
  const { readdir } = await import('node:fs/promises')
  let poster = []
  try {
    poster = (await readdir(katalogRot)).sort()
  } catch {
    return null
  }
  for (const post of poster.slice().reverse()) {
    try {
      const data = JSON.parse(await readFile(join(katalogRot, post, 'korning.json'), 'utf8'))
      if (data?.git !== gitSha()) return { katalog: join(katalogRot, post), data }
    } catch {
      // Inte en körning; fortsätt bakåt.
    }
  }
  return null
}
