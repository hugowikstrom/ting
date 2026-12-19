// Paritetsloopen: kör användarscenarier i en riktig webbläsare mot en riktig
// server, samlar kontroller, sidfel och visuella avvikelser, skriver en
// körningsrapport och kan synka fynden till Backlog.
//
//   node scripts/paritet/kor.mjs --varv=1 --krav
//   node scripts/paritet/kor.mjs --varv=3 --bara=dokument
//   node scripts/paritet/kor.mjs --all --bara-fel --backlog-torrt

import { join } from 'node:path'
import { ROT, skapaWebbläsare } from '../e2e/hjalp.mjs'
import { skapaScenarioKontext } from './hjalp.mjs'
import {
  skapaKörningsId,
  skapaKörningskatalog,
  sammanfatta,
  skrivRapport,
} from './rapport.mjs'
import { skapaBaslinjeJämförare } from './baslinjer.mjs'
import { skapaBacklogSynk } from './backlog.mjs'
import { VARVPLAN, valjScenarier } from './varvplan.mjs'
import { scenarier } from './scenarier/index.mjs'

function argument(namn, standard = null) {
  const prefix = `--${namn}=`
  const träff = process.argv.find((post) => post.startsWith(prefix))
  return träff ? träff.slice(prefix.length) : standard
}

function flagg(namn) {
  return process.argv.includes(`--${namn}`)
}

const varv = Number(argument('varv', '0'))
const app = argument('app')
const scenarioFilter = argument('scenario')
const smoke = flagg('smoke')
const all = flagg('all')
const baraFel = flagg('bara-fel')
const krav = flagg('krav')
const backlog = flagg('backlog')
const backlogTorrt = flagg('backlog-torrt')
const uppdateraBaslinje = flagg('uppdatera-baslinje')
const json = flagg('json')

const valda = valjScenarier(scenarier, {
  varv,
  app,
  scenario: scenarioFilter,
  smoke,
  all,
})

if (!valda.length) {
  console.error(`Inga scenarier matchar varv ${varv}${app ? `, app ${app}` : ''}.`)
  process.exit(2)
}

const plan = VARVPLAN[varv] ?? VARVPLAN[0]
const id = skapaKörningsId(varv)
const katalog = await skapaKörningskatalog(id)
const jämförBaslinje = skapaBaslinjeJämförare({ katalog, uppdatera: uppdateraBaslinje })
const browser = await skapaWebbläsare({
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-features=WebRtcHideLocalIpsWithMdns',
  ],
})
const resultat = []

console.log(`Paritet ${id} — varv ${varv}: ${plan.titel}`)
console.log(`${valda.length} scenarier, baslinje ${uppdateraBaslinje ? 'uppdateras' : 'jämförs'}\n`)

try {
  for (const ettScenario of valda) {
    const ctx = await skapaScenarioKontext({
      scenario: ettScenario,
      browser,
      katalog,
      varv,
      jämförBaslinje,
    })
    const start = performance.now()
    let status = 'grön'
    let avbrott = null

    try {
      await ettScenario.kör(ctx)
    } catch (fel) {
      status = 'röd'
      avbrott = fel.message
    }

    for (const sidfel of ctx.fel) {
      await ctx.fynd({
        titel: `Sidfel: ${sidfel.text}`,
        förväntat: 'inga sidfel',
        fick: sidfel.text,
        allvar: 'P2',
        klass: 'beteende',
        steg: sidfel.steg,
      })
    }

    const post = ctx.resultat()
    if (post.kontroller.some((kontroll) => !kontroll.ok)) status = 'röd'
    post.status = status
    post.ms = Math.round(performance.now() - start)
    post.avbrott = avbrott
    await ctx.stäng()
    resultat.push(post)

    const röda = post.kontroller.filter((k) => !k.ok).length
    if (!baraFel || status !== 'grön' || röda) {
      console.log(
        `${status === 'grön' ? '✔' : '✖'} ${ettScenario.id} — ` +
          `${post.kontroller.length - röda}/${post.kontroller.length} kontroller, ` +
          `${post.fynd.length} fynd, ${post.ms} ms` +
          `${avbrott ? ` — ${avbrott}` : ''}`,
      )
      for (const kontroll of post.kontroller.filter((k) => !k.ok)) {
        console.log(`    ✖ ${kontroll.namn}${kontroll.detalj ? ` — ${kontroll.detalj}` : ''}`)
      }
    }
  }
} finally {
  await browser.close().catch(() => {})
}

const allaFynd = resultat.flatMap((s) => s.fynd)
const { summa } = await skrivRapport(katalog, {
  id,
  varv,
  argv: process.argv.slice(2),
  resultat,
  fynd: allaFynd,
})

if (backlog || backlogTorrt) {
  const synk = skapaBacklogSynk({ torrt: backlogTorrt })
  try {
    const svar = await synk(allaFynd, { varv, körningsId: id })
    console.log(
      `\nBacklog: ${svar.skapade.length} skapade, ${svar.kända.length} kända` +
        `${backlogTorrt ? ' (torrkörning)' : ''}.`,
    )
  } catch (fel) {
    console.error(`Backlog-synken misslyckades: ${fel.message}`)
    process.exitCode = 1
  }
}

const allvarliga = allaFynd.filter((f) => ['P1', 'P2'].includes(f.allvar))
const rödaKontroller = summa.misslyckadeKontroller

if (json) {
  console.log(JSON.stringify({ id, katalog, summa, allvarliga: allvarliga.map((f) => f.fingerprint) }, null, 2))
} else {
  console.log(
    `\n${summa.gröna}/${summa.scenarier} scenarier gröna · ` +
      `${summa.kontroller - summa.misslyckadeKontroller}/${summa.kontroller} kontroller · ` +
      `${summa.fynd} fynd (P1 ${summa.allvar.P1}, P2 ${summa.allvar.P2}, ` +
      `P3 ${summa.allvar.P3}, P4 ${summa.allvar.P4}) · ${summa.sidfel} sidfel`,
  )
  console.log(`Rapport: ${join(katalog, 'rapport.md')}`)
}

if (krav && (rödaKontroller > 0 || allvarliga.length > 0 || summa.sidfel > 0)) {
  console.error('\nGrinden är inte grön: röda kontroller eller P1/P2-fynd kvarstår.')
  process.exitCode = 1
}
