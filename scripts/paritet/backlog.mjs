// Synk mellan paritetskörningens fynd och Backlog-verktyget. Nya fynd får en
// task, kända fynd kommenteras bara när de återkommer. Kartan ligger utanför
// git så att körningar kan dedupliseras utan att skräpa i repot.

import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { ROT } from '../e2e/hjalp.mjs'

const BACKLOG = process.env.BACKLOG ?? '/home/hugo/.local/bin/backlog'
const AKTÖR = process.env.BACKLOG_ACTOR ?? 'ai:claude-code'
const KARTA = join(ROT, 'var', 'paritet', 'backlog-karta.json')

function kör(args) {
  const svar = spawnSync(BACKLOG, args, { encoding: 'utf8' })
  if (svar.status !== 0) {
    throw new Error(`backlog ${args.join(' ')}: ${svar.stderr || svar.stdout}`)
  }
  const text = (svar.stdout ?? '').trim()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

async function lasKarta() {
  if (!existsSync(KARTA)) return {}
  try {
    return JSON.parse(await readFile(KARTA, 'utf8'))
  } catch {
    return {}
  }
}

async function skrivKarta(karta) {
  await mkdir(dirname(KARTA), { recursive: true })
  await writeFile(KARTA, `${JSON.stringify(karta, null, 2)}\n`, 'utf8')
}

function beskrivning(fynd, { varv, körningsId }) {
  return [
    `## Reproduktion`,
    '',
    `Paritetskörning \`${körningsId}\` (varv ${varv}), app **${fynd.app}**, ` +
      `scenario \`${fynd.scenario}\`, steg "${fynd.steg}".`,
    '',
    `**Förväntat:** ${fynd.förväntat || fynd.titel}`,
    '',
    `**Fick:** ${fynd.fick || '—'}`,
    '',
    `**Fingeravtryck:** \`${fynd.fingerprint}\``,
    fynd.skarmbild ? `\n**Skärmbild:** \`${fynd.skarmbild}\`` : '',
  ].join('\n')
}

export function skapaBacklogSynk({ torrt = false, tvinga = false } = {}) {
  let karta = null

  return async function synka(fynd, { varv = 0, körningsId = '' } = {}) {
    if (!karta) karta = await lasKarta()
    const skapade = []
    const kända = []

    for (const post of fynd) {
      const befintlig = karta[post.fingerprint]
      if (befintlig) {
        kända.push({ fingeravtryck: post.fingerprint, task: befintlig })
        if (!torrt) {
          kör([
            'comment', 'add',
            `Återkom i paritetskörning \`${körningsId}\` (varv ${varv}).`,
            '--task', String(befintlig),
            '--as', AKTÖR,
            '--json',
          ])
        }
        continue
      }
      if (!tvinga && !['P1', 'P2'].includes(post.allvar)) continue

      const args = [
        'task', 'add',
        '--project', 'ting',
        '--title', `[paritet] ${post.titel}`,
        '--description', beskrivning(post, { varv, körningsId }),
        '--type', post.klass === 'funktion' ? 'feature' : 'bug',
        '--priority', post.allvar,
        '--source', 'paritet',
        '--project-path', `${fyndPath(post)}`,
        '--label', `app:${post.app}`,
        '--label', `klass:${post.klass ?? 'beteende'}`,
        '--label', 'kalla:paritet',
        '--as', AKTÖR,
        '--json',
      ]

      if (torrt) {
        skapade.push({ fingeravtryck: post.fingerprint, titel: post.titel, torrt: true })
        continue
      }

      const svar = kör(args)
      const task = svar?.seq ?? svar?.task?.seq ?? svar?.id ?? svar?.task?.id
      if (task) {
        karta[post.fingerprint] = task
        skapade.push({ fingeravtryck: post.fingerprint, task })
      }
    }

    if (!torrt) await skrivKarta(karta)
    return { skapade, kända }
  }
}

function fyndPath(post) {
  // Scenarierna anger ofta sitt eget spår i skärmbilden; annars appens rot.
  return post.skarmbild ?? `web/${post.app}`
}
