#!/usr/bin/env node
// llm-nyckel — installera en API-nyckel på rätt ställe.
//
// Klistra in nyckeln vid prompten (eller pipa den på stdin). Prefixet avgör
// leverantör, och nyckeln installeras i alla lager:
//
//   LLMGW        ~/aiserver/.env            (leverantörens nyckel)
//   Claude Code  ~/.claude/providers/anthropic.token   (endast sk-ant-…)
//   Codex        ~/.codex/config.toml + ~/.local/bin/codex-llmgw
//                (egen gatewaynyckel i ~/.config/llm-gateway/codex.key)
//
// Ingår i startkedjan: efter skrivning startas LiteLLM om så att den nya
// nyckeln börjar gälla, och en hälsokontroll körs. Använd --ingen-omstart för
// att hoppa över det.
//
// Nyckeln skrivs aldrig ut, hamnar aldrig i shell-historiken och aldrig i git.
//
//   llm-nyckel                     klistra in vid prompten
//   printf '%s' "$KEY" | llm-nyckel
//   llm-nyckel --variabel OPENAI_API_KEY   tvinga en variabel
//   llm-nyckel --ingen-omstart

import {
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  mkdirSync,
  chmodSync,
  existsSync,
  copyFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'

const HEM = homedir()
const AISERVER = join(HEM, 'aiserver')
const ENV_FIL = join(AISERVER, '.env')
const CLAUDE_TOKEN = join(HEM, '.claude', 'providers', 'anthropic.token')
const CODEX_CONFIG = join(HEM, '.codex', 'config.toml')
const CODEX_WRAPPER = join(HEM, '.local', 'bin', 'codex-llmgw')
const GATEWAY_DIR = join(HEM, '.config', 'llm-gateway')
const CODEX_KEY = join(GATEWAY_DIR, 'codex.key')
const GATEWAY_URL = process.env.LLM_GATEWAY_URL || 'http://127.0.0.1:4000'

// Prefix → variabel i ~/aiserver/.env. Prefixen pekar ut leverantörsnycklar;
// en nyckel utan känt prefix kräver --variabel.
const PROVIDER = [
  [/^sk-ant-/, 'ANTHROPIC_API_KEY'],
  [/^sk-proj-|^sk-svcacct-/, 'OPENAI_API_KEY'],
  [/^sk-or-v1-/, 'OPENROUTER_API_KEY'],
  [/^gsk_/, 'GROQ_API_KEY'],
  [/^xai-/, 'XAI_API_KEY'],
  [/^AIza/, 'GEMINI_API_KEY'],
]

const KÄNDA_VARIABLER = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'DEEPSEEK_API_KEY',
  'GEMINI_API_KEY', 'GROQ_API_KEY', 'XAI_API_KEY']

function lasNyckel() {
  const fraga = 'Klistra in nyckeln (syns inte på skärmen): '
  return new Promise((klar, fel) => {
    if (!process.stdin.isTTY) {
      let text = ''
      process.stdin.setEncoding('utf8')
      process.stdin.on('data', (bit) => (text += bit))
      process.stdin.on('end', () => klar(text))
      return
    }

    process.stdout.write(fraga)
    const stdin = process.stdin
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')

    let text = ''
    let läge = 'text' // text | esc | csi

    const avsluta = () => {
      stdin.setRawMode(false)
      stdin.pause()
      stdin.removeListener('data', taEmot)
      process.stdout.write('\n')
    }

    const taEmot = (bit) => {
      for (let i = 0; i < bit.length; i++) {
        const t = bit[i]

        // ANSI-sekvenser, bl.a. bracketed paste (\e[200~ … \e[201~), ska bort.
        // Läget hålls mellan delar så att en sekvens som delas över två
        // inläsningar inte läcker in som text.
        if (läge === 'csi') {
          if (/[@-~]/.test(t)) läge = 'text'
          continue
        }
        if (läge === 'esc') {
          if (t === '[') {
            läge = 'csi'
            continue
          }
          läge = 'text'
          // Faller igenom: ett ensamt ESC följt av ett vanligt tecken.
        }

        if (t === '\u001b') {
          läge = 'esc'
          continue
        }
        if (t === '\u0003') {
          avsluta()
          fel(new Error('Avbruten'))
          return
        }
        if (t === '\r' || t === '\n') {
          avsluta()
          klar(text)
          return
        }
        if (t === '\u007f' || t === '\b') {
          text = text.slice(0, -1)
          continue
        }
        text += t
      }
    }

    stdin.on('data', taEmot)
  })
}

function rensa(rå) {
  let text = rå.trim().replace(/^bearer\s+/i, '')
  if (/^(["']).*\1$/.test(text)) text = text.slice(1, -1)
  return text.trim()
}

function skrivAtomiskt(fil, innehåll, läge) {
  mkdirSync(dirname(fil), { recursive: true })
  const tmp = `${fil}.${process.pid}.tmp`
  try {
    writeFileSync(tmp, innehåll, { mode: läge })
    chmodSync(tmp, läge)
    renameSync(tmp, fil)
  } catch (fel) {
    try {
      unlinkSync(tmp)
    } catch {
      // Tempfilen kan redan vara borta.
    }
    throw fel
  }
}

function säkerhetskopiera(fil) {
  if (!existsSync(fil)) return null
  const stämpel = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')
  const kopia = `${fil}.bak-${stämpel}`
  copyFileSync(fil, kopia)
  chmodSync(kopia, 0o600)
  return kopia
}

// Ersätter eller lägger till NAMN=värde och lämnar allt annat orört.
function skrivEnvVariabel(fil, namn, värde) {
  let text = ''
  try {
    text = readFileSync(fil, 'utf8')
  } catch (fel) {
    if (fel.code !== 'ENOENT') throw fel
  }

  const nyrad = text.includes('\r\n') ? '\r\n' : '\n'
  const rader = text === '' ? [] : text.split(/\r?\n/)
  if (text.endsWith('\n')) rader.pop()

  const mönster = new RegExp(`^(\\s*(?:export\\s+)?)${namn}\\s*=`)
  const i = rader.findIndex((rad) => mönster.test(rad))
  if (i >= 0) {
    const täckning = mönster.exec(rader[i])[1]
    rader[i] = `${täckning}${namn}=${värde}`
  } else {
    rader.push(`${namn}=${värde}`)
  }

  const ny = rader.join(nyrad) + nyrad
  if (ny === text) return false
  const kopia = säkerhetskopiera(fil)
  skrivAtomiskt(fil, ny, 0o600)
  if (kopia) console.log(`  backup: ${kopia}`)
  return true
}

function hämtaMaster() {
  for (const namn of ['LITELLM_MASTER_KEY', 'LLM_API_KEY']) {
    if (process.env[namn]) return process.env[namn]
  }
  try {
    for (const rad of readFileSync(ENV_FIL, 'utf8').split('\n')) {
      const i = rad.indexOf('=')
      if (i < 0) continue
      const namn = rad.slice(0, i).trim()
      if (namn !== 'LITELLM_MASTER_KEY' && namn !== 'LLM_API_KEY') continue
      const värde = rad.slice(i + 1).trim().replace(/^["']|["']$/g, '')
      if (värde) return värde
    }
  } catch {
    // Ingen .env, ingen master.
  }
  return null
}

async function skapaGatewayNyckel(app) {
  const master = hämtaMaster()
  if (!master) throw new Error(`LITELLM_MASTER_KEY saknas i ${ENV_FIL}`)

  const alias = `app-${app}`
  const begär = async () => {
    const r = await fetch(`${GATEWAY_URL}/key/generate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${master}` },
      body: JSON.stringify({ key_alias: alias, metadata: { app } }),
      signal: AbortSignal.timeout(15_000),
    })
    return { status: r.status, kropp: await r.json().catch(() => ({})) }
  }

  let { status, kropp } = await begär()
  if (status === 400 && /already exists/i.test(JSON.stringify(kropp))) {
    await fetch(`${GATEWAY_URL}/key/delete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${master}` },
      body: JSON.stringify({ key_aliases: [alias] }),
      signal: AbortSignal.timeout(15_000),
    })
    ;({ status, kropp } = await begär())
  }
  const nyckel = kropp?.key
  if (!nyckel) throw new Error(`gatewayen gav ingen nyckel (HTTP ${status})`)
  return nyckel
}

async function gatewayNåbar() {
  try {
    const r = await fetch(`${GATEWAY_URL}/health/liveliness`, { signal: AbortSignal.timeout(3_000) })
    return r.ok
  } catch {
    return false
  }
}

async function säkerställCodex() {
  const block = `\n# LLMGW — lokal LiteLLM-gateway (skapad av llm-nyckel)\n[model_providers.llmgw]\nname = "LLMGW"\nbase_url = "${GATEWAY_URL}/v1"\nenv_key = "LLMGW_API_KEY"\nwire_api = "responses"\n`

  if (!existsSync(CODEX_KEY)) {
    const nyckel = await skapaGatewayNyckel('codex')
    skrivAtomiskt(CODEX_KEY, nyckel, 0o600)
    console.log(`  gatewaynyckel: ${CODEX_KEY}`)
  } else {
    console.log(`  gatewaynyckel finns: ${CODEX_KEY}`)
  }

  if (existsSync(CODEX_CONFIG) && !readFileSync(CODEX_CONFIG, 'utf8').includes('[model_providers.llmgw]')) {
    const kopia = säkerhetskopiera(CODEX_CONFIG)
    const gammal = readFileSync(CODEX_CONFIG, 'utf8')
    skrivAtomiskt(CODEX_CONFIG, gammal + block, 0o600)
    console.log(`  Codex-provider tillagd: ${CODEX_CONFIG}`)
    if (kopia) console.log(`  backup: ${kopia}`)
  }

  const omslag = `#!/usr/bin/env bash
# codex-llmgw — Codex mot den lokala LLMGW-gatewayen (LiteLLM).
# Skapad av llm-nyckel. Nyckeln ligger i ~/.config/llm-gateway/codex.key.
set -euo pipefail
KEY_FILE="\${LLMGW_KEY_FILE:-$HOME/.config/llm-gateway/codex.key}"
[ -s "$KEY_FILE" ] || { printf 'codex-llmgw: saknar %s\\n' "$KEY_FILE" >&2; exit 2; }
export LLMGW_API_KEY="$(tr -d '[:space:]' < "$KEY_FILE")"
CODEX="\${CODEX_LLMGW_BIN:-$HOME/.codex/packages/standalone/current/bin/codex}"
if [ ! -x "$CODEX" ]; then CODEX="$(command -v codex-direct || command -v codex || true)"; fi
[ -n "$CODEX" ] && [ -x "$CODEX" ] || { printf 'codex-llmgw: hittar ingen codex-binär\\n' >&2; exit 2; }
har_modell=0
for a in "$@"; do case "$a" in --model|--model=*|-m) har_modell=1 ;; esac; done
extra=()
[ "$har_modell" -eq 1 ] || extra=(-m "\${CODEX_LLMGW_MODEL:-kod-claude}")
exec "$CODEX" -c 'model_provider="llmgw"' "\${extra[@]}" "$@"
`
  if (!existsSync(CODEX_WRAPPER) || readFileSync(CODEX_WRAPPER, 'utf8').includes('Skapad av llm-nyckel')) {
    skrivAtomiskt(CODEX_WRAPPER, omslag, 0o755)
    console.log(`  launcher: ${CODEX_WRAPPER}`)
  } else {
    console.warn(`  hoppar över ${CODEX_WRAPPER}: filen finns och är inte skapad av llm-nyckel`)
  }
}

// Compose låter skalets miljö gå före .env. Claude Code sätter t.ex.
// ANTHROPIC_API_KEY till tom sträng, vilket annars nollställer nyckeln i
// containern. Ta bort .env-variablerna ur barnprocessens miljö så att filen
// får sista ordet.
function envFrånFil() {
  const namn = new Set()
  try {
    for (const rad of readFileSync(ENV_FIL, 'utf8').split('\n')) {
      const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(rad)
      if (m) namn.add(m[1])
    }
  } catch {
    // Ingen .env — inget att rensa.
  }
  return namn
}

function startaOmGateway() {
  console.log('Startar om LiteLLM …')
  const env = { ...process.env }
  for (const namn of envFrånFil()) delete env[namn]
  const r = spawnSync('docker', ['compose', 'up', '-d', 'litellm'], {
    cwd: AISERVER,
    env,
    stdio: 'inherit',
  })
  if (r.error || r.status !== 0) {
    console.warn('Kunde inte starta om LiteLLM. Kör själv:')
    console.warn(`  cd ${AISERVER} && docker compose up -d litellm`)
    return false
  }
  return true
}

async function väntaPåGateway(sekunder = 30) {
  for (let i = 0; i < sekunder; i++) {
    if (await gatewayNåbar()) return true
    await new Promise((klar) => setTimeout(klar, 1000))
  }
  return false
}

function tolkaFlaggor(argv) {
  const ut = { variabel: null, omstart: true }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--ingen-omstart') ut.omstart = false
    else if (arg === '--variabel') ut.variabel = argv[++i] ?? null
    else if (arg.startsWith('--variabel=')) ut.variabel = arg.slice('--variabel='.length)
    else if (arg === '--hjälp' || arg === '--help' || arg === '-h') ut.hjälp = true
    else throw new Error(`Okänd flagga: ${arg}`)
  }
  return ut
}

async function main() {
  const flaggor = tolkaFlaggor(process.argv.slice(2))
  if (flaggor.hjälp) {
    console.log(`Användning: llm-nyckel [--variabel NAMN] [--ingen-omstart]

Klistra in nyckeln vid prompten, eller pipa den på stdin.
Kända variabler: ${KÄNDA_VARIABLER.join(', ')}`)
    return
  }

  const nyckel = rensa(await lasNyckel())

  if (!nyckel) throw new Error('Ingen nyckel angavs — inget skrevs.')
  if (nyckel.includes('=')) {
    throw new Error('Klistra in enbart nyckelns värde, inte en rad som NAMN=nyckel.')
  }
  if (!/^[A-Za-z0-9_.:-]+$/.test(nyckel) || nyckel.length < 16) {
    throw new Error('Det ser inte ut som en API-nyckel (för kort eller innehåller mellanslag/tecken).')
  }

  const träff = PROVIDER.find(([mönster]) => mönster.test(nyckel))
  const variabel = flaggor.variabel ?? träff?.[1]
  if (!variabel) {
    throw new Error(`Okänt nyckelformat. Ange variabel med --variabel (t.ex. ${KÄNDA_VARIABLER.join(', ')}).`)
  }
  if (!/^[A-Z][A-Z0-9_]*$/.test(variabel)) throw new Error(`Ogiltigt variabelnamn: ${variabel}`)

  console.log(`\nLeverantör: ${variabel}`)

  const ändrad = skrivEnvVariabel(ENV_FIL, variabel, nyckel)
  console.log(ändrad ? `  LLMGW: ${ENV_FIL} uppdaterad` : `  LLMGW: ${ENV_FIL} var redan uppdaterad`)

  if (variabel === 'ANTHROPIC_API_KEY') {
    skrivAtomiskt(CLAUDE_TOKEN, nyckel, 0o600)
    console.log(`  Claude Code: ${CLAUDE_TOKEN} (claude-an, claude-auto)`)
  }

  if (await gatewayNåbar()) {
    try {
      await säkerställCodex()
      console.log('  Codex: kör "codex-llmgw" för kod-claude via gatewayen')
    } catch (fel) {
      console.warn(`  Codex kunde inte kopplas: ${fel.message}`)
    }
  } else {
    console.warn(`  Gatewayen svarar inte på ${GATEWAY_URL}; Codex-kopplingen hoppas över.`)
  }

  if (flaggor.omstart) {
    if (startaOmGateway()) {
      if (await väntaPåGateway()) console.log('  Gatewayen är uppe igen.')
      else console.warn('  Gatewayen svarar inte än; kontrollera "docker compose ps" i ~/aiserver.')
    }
  } else {
    console.log(`  Starta om själv: cd ${AISERVER} && docker compose up -d litellm`)
  }

  console.log('\nKlart. Nyckeln skrivs aldrig ut och hamnar inte i git.')
}

main().catch((fel) => {
  if (fel.message === 'Avbruten') {
    console.error('Avbruten — inget skrevs.')
    process.exit(130)
  }
  console.error(`Fel: ${fel.message}`)
  process.exit(1)
})
