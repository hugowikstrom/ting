// Ett litet men realistiskt kontor att mäta sökningen och personvyn mot.
// Samma fixtur används av mätningen (scripts/sok-matning.mjs) och av
// proven, så att siffran före och efter mäts på exakt samma material.

import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { skapaServer } from '../../server/ting.mjs'
import { skapaAuth } from '../../server/auth.mjs'
import { skapaAnvandare, hittaAnvandareViaEpost, skapaKontakt } from '../../server/personer.mjs'
import { hashLosenord } from '../../server/auth.mjs'
import { skapaDokument, sparaDokument } from '../../server/dokument.mjs'
import { skapaArk, sparaArk } from '../../server/ark.mjs'
import { skapaPresentation, sparaPresentation } from '../../server/presentation.mjs'
import { skapaRitning, sparaRitning } from '../../server/rita.mjs'
import { skapaMeddelande, skickaMeddelande } from '../../server/mail.mjs'
import { skapaHändelse } from '../../server/kalender.mjs'
import { skapaLista, skapaUppgift } from '../../server/uppgifter.mjs'
import { skapaProjekt } from '../../server/projekt.mjs'
import { skapaRum, mötesMapp } from '../../server/moten.mjs'
import { skapaDrive } from '../../server/drive.mjs'

const ROT = fileURLToPath(new URL('../..', import.meta.url))

const FOLK = [
  { namn: 'Hugo Lind', epost: 'hugo@example.org', titel: 'Kontorsledare', avdelning: 'Kontoret', roll: 'admin', farg: '#1a73e8' },
  { namn: 'Anna Berg', epost: 'anna@example.org', titel: 'Projektledare', avdelning: 'Produkt', telefon: '070-000 00 02', roll: 'medlem', farg: '#188038' },
  { namn: 'Erik Sjöberg', epost: 'erik@example.org', titel: 'Ekonomi', avdelning: 'Ekonomi', roll: 'medlem', farg: '#d93025' },
  { namn: 'Maja Holm', epost: 'maja@example.org', titel: 'Juridik', avdelning: 'Juridik', roll: 'medlem', farg: '#9334e6' },
]

// Fasta datum gör frågorna om "i november" och "i höstas" mätbara.
const I_AR = new Date().getFullYear()
const NOV = `${I_AR}-11`
const DEC = `${I_AR}-12`

function iso(datum, tid = '09:00') {
  return `${datum}T${tid}:00.000Z`
}

async function läggChatt(dataDir, rumId, rader) {
  const fil = join(mötesMapp(dataDir), `${rumId}.json`)
  const rum = JSON.parse(await readFile(fil, 'utf8'))
  rum.chatt = rader.map((rad, i) => ({
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    av: { id: rad.av.id, namn: rad.av.namn },
    text: rad.text,
    bilaga: null,
    tid: iso(rad.datum ?? `${NOV}-18`, rad.tid ?? '10:0' + (i % 10)),
  }))
  await writeFile(fil, `${JSON.stringify(rum, null, 2)}\n`, 'utf8')
}

export async function byggKontor(dataDir) {
  for (const post of FOLK) {
    if (await hittaAnvandareViaEpost(dataDir, post.epost)) continue
    await skapaAnvandare(dataDir, { ...post, losenordHash: await hashLosenord('test1234') })
  }
  const jag = await hittaAnvandareViaEpost(dataDir, 'hugo@example.org')
  const anna = await hittaAnvandareViaEpost(dataDir, 'anna@example.org')
  const erik = await hittaAnvandareViaEpost(dataDir, 'erik@example.org')
  const maja = await hittaAnvandareViaEpost(dataDir, 'maja@example.org')
  const sara = await skapaKontakt(dataDir, {
    namn: 'Sara Lindqvist', epost: 'sara.lindqvist@example.com', foretag: 'Lindqvist & Co',
  })

  const fasit = { jag, anna, erik, maja, sara }

  // --- Skrivaren -----------------------------------------------------
  // Budgeten: Anna skrev den, Hugo kommenterade. Det gör den till ett
  // dokument "vi båda jobbat på".
  const budget = await skapaDokument(dataDir, {
    titel: 'Budget ' + (I_AR + 1),
    block: [{ typ: 'stycke', runs: [{ text: 'Budgetramen för nästa år landar på 4,2 miljoner. Beslut togs i november.' }] }],
  }, { författare: anna.namn })
  // Kommentaren stämplas av servern med den som sparar, så Hugo måste spara
  // för att bli dess författare. Anna sparar sedan en gång till, precis som
  // det går till i Skrivaren.
  const { dokument: budget2 } = await sparaDokument(dataDir, budget.id, {
    version: budget.version,
    titel: budget.titel,
    block: budget.block,
    kommentarer: [{ text: 'Behöver en rad om lokalhyran.' }],
  }, { författare: jag.namn })
  await sparaDokument(dataDir, budget.id, {
    version: budget2.version,
    titel: budget.titel,
    block: budget.block,
    kommentarer: budget2.kommentarer,
  }, { författare: anna.namn })
  fasit.budgetDokument = budget.id

  const vinter = await skapaDokument(dataDir, {
    titel: 'Vinterplan',
    block: [{ typ: 'stycke', runs: [{ text: 'Snöröjning och öppettider under jul.' }] }],
  }, { författare: jag.namn })
  fasit.vinterDokument = vinter.id

  // Ett dokument som bara Maja rört — ska aldrig dyka upp i Annas personvy.
  const juridik = await skapaDokument(dataDir, {
    titel: 'Avtalsgenomgång',
    block: [{ typ: 'stycke', runs: [{ text: 'Granskning av leverantörsavtalen.' }] }],
  }, { författare: maja.namn })
  fasit.juridikDokument = juridik.id

  // --- Kalkylark -----------------------------------------------------
  const underlag = await skapaArk(dataDir, {
    titel: 'Budgetunderlag november',
    blad: [{ namn: 'Poster', celler: { A1: { v: 'Lokalhyra' }, B1: { v: '420000' } } }],
  }, { författare: anna.namn })
  // Bara dokument sparar `andradAv`. I Kalkylark, Presentationer och Rita är
  // kommentarens författare det enda spår ting lämnar av vem som varit i
  // boken, så fixturen använder det — precis som appen gör.
  await sparaArk(dataDir, underlag.id, {
    version: underlag.version,
    titel: underlag.titel,
    blad: underlag.blad,
    kommentarer: [{ text: 'Hyran är uppdaterad.' }],
  }, { författare: anna.namn })
  fasit.budgetArk = underlag.id

  // --- Presentationer -------------------------------------------------
  const styrelse = await skapaPresentation(dataDir, {
    titel: 'Styrelsemöte december',
    slides: [{ element: [{ typ: 'text', runs: [{ text: 'Läget inför styrelsen' }] }], anteckningar: 'Visades för styrelsen den 3 december.' }],
  }, { författare: jag.namn })
  const { presentation: styrelse2 } = await sparaPresentation(dataDir, styrelse.id, {
    version: styrelse.version,
    titel: styrelse.titel,
    slides: styrelse.slides,
    kommentarer: [{ text: 'Bra siffror.' }],
  }, { författare: anna.namn })
  await sparaPresentation(dataDir, styrelse.id, {
    version: styrelse2.version,
    titel: styrelse.titel,
    slides: styrelse.slides,
    kommentarer: styrelse2.kommentarer,
  }, { författare: jag.namn })
  fasit.styrelsePresentation = styrelse.id

  // --- Rita ------------------------------------------------------------
  const skiss = await skapaRitning(dataDir, {
    titel: 'Kontorsskiss',
    sidor: [{ element: [{ typ: 'text', runs: [{ text: 'Nya platser vid fönstret' }] }] }],
  }, { författare: anna.namn })
  await sparaRitning(dataDir, skiss.id, {
    version: skiss.version,
    titel: skiss.titel,
    sidor: skiss.sidor,
    kommentarer: [{ text: 'Platserna vid fönstret är bokade.' }],
  }, { författare: anna.namn })
  fasit.skissRitning = skiss.id

  // --- Mail --------------------------------------------------------------
  const frånAnna = await skapaMeddelande(dataDir, {
    amne: 'Budgeten i november',
    text: 'Hej Hugo. Vi måste skjuta budgeten till december, ekonomin hinner inte klart i november.',
    till: [jag.id],
    mapp: 'inkorg',
  }, { anvandare: anna })
  fasit.budgetBrev = frånAnna.id
  fasit.budgetTrad = frånAnna.trad

  const svar = await skapaMeddelande(dataDir, {
    typ: 'svar', svarTill: frånAnna.id,
    text: 'Tack Anna. Jag tar upp det på styrelsemötet i december.',
    till: [anna.id], mapp: 'utkast',
  }, { anvandare: jag })
  await skickaMeddelande(dataDir, svar.id, { version: svar.version, anvandare: jag })

  // Några vardagsbrev till, så att tidslinjen blir längre än en sida och
  // bläddringen går att pröva.
  for (let i = 1; i <= 10; i++) {
    const från = i % 2 ? anna : jag
    await skapaMeddelande(dataDir, {
      amne: `Veckoavstämning ${i}`,
      text: `Kort avstämning nummer ${i}.`,
      till: [(från === jag ? anna : jag).id],
      mapp: från === jag ? 'skickat' : 'inkorg',
    }, { anvandare: från })
  }

  const frånErik = await skapaMeddelande(dataDir, {
    amne: 'Lokalhyran',
    text: 'Hyresvärden höjer med fyra procent från mars.',
    till: [jag.id], mapp: 'inkorg',
  }, { anvandare: erik })
  fasit.hyresBrev = frånErik.id

  // Brev som varken berör mig eller Anna.
  await skapaMeddelande(dataDir, {
    amne: 'Internt juridik',
    text: 'Maja och Erik stämmer av avtalen.',
    till: [erik.id], mapp: 'inkorg',
  }, { anvandare: maja })

  // --- Kalender -----------------------------------------------------------
  const genomgang = await skapaHändelse(dataDir, {
    titel: 'Budgetgenomgång',
    startDatum: `${NOV}-18`, startTid: '13:00', slutTid: '14:00',
    deltagare: [jag.id, anna.id],
    beskrivning: 'Gå igenom budgetramen inför styrelsen.',
  }, { skapadAv: jag.id })
  fasit.budgetMote = genomgang.id

  const styrelsemote = await skapaHändelse(dataDir, {
    titel: 'Styrelsemöte',
    startDatum: `${DEC}-03`, startTid: '09:00', slutTid: '11:00',
    deltagare: [jag.id, anna.id, erik.id],
  }, { skapadAv: jag.id })
  fasit.styrelseMote = styrelsemote.id

  await skapaHändelse(dataDir, {
    titel: 'Juridikavstämning',
    startDatum: `${NOV}-20`, startTid: '15:00', slutTid: '16:00',
    deltagare: [maja.id, erik.id],
  }, { skapadAv: maja.id })

  // --- Meet ---------------------------------------------------------------
  const budgetrum = await skapaRum(dataDir, { namn: 'Budgetrummet', skapadAv: jag.id })
  await läggChatt(dataDir, budgetrum.id, [
    { av: anna, text: 'Jag lägger in lokalhyran i underlaget.' },
    { av: jag, text: 'Bra, då tar vi beslutet på torsdag.' },
    { av: anna, text: 'Siffran blir 420 000 för hyran.' },
  ])
  fasit.budgetRum = budgetrum.id

  // Ett rum som Hugo aldrig varit i: varken rummets chatt eller Annas rader
  // där får läcka in i personvyn.
  const hrRum = await skapaRum(dataDir, { namn: 'HR-rummet', skapadAv: maja.id })
  await läggChatt(dataDir, hrRum.id, [
    { av: maja, text: 'Lönesamtalen med Anna är inbokade.' },
    { av: anna, text: 'Jag vill höja mitt arvode till 65 000.' },
  ])
  fasit.hrRum = hrRum.id
  fasit.hrHemlighet = 'arvode till 65 000'

  // --- Uppgifter -----------------------------------------------------------
  const lista = await skapaLista(dataDir, { namn: 'Kontoret' })
  const uppgift = await skapaUppgift(dataDir, {
    titel: 'Skicka budgetsiffror',
    listaId: lista.id,
    anteckning: 'Underlaget till styrelsen.',
    ansvarigId: anna.id,
    forfaller: `${NOV}-25`,
  }, { skapadAv: jag.id })
  fasit.budgetUppgift = uppgift.id

  const egen = await skapaUppgift(dataDir, {
    titel: 'Boka lokal',
    listaId: lista.id,
    ansvarigId: maja.id,
  }, { skapadAv: maja.id })
  fasit.majaUppgift = egen.id

  // --- Projekt --------------------------------------------------------------
  const projekt = await skapaProjekt(dataDir, {
    titel: 'Höstbudget',
    beskrivning: 'Budgetarbetet inför nästa år.',
    uppgifter: [
      { titel: 'Samla in underlag', start: `${NOV}-01`, slut: `${NOV}-15`, tilldelad: [{ id: anna.id }, { id: jag.id }] },
      { titel: 'Juridisk kontroll', start: `${NOV}-01`, slut: `${NOV}-10`, tilldelad: [{ id: maja.id }] },
    ],
  }, { författare: jag.namn })
  fasit.budgetProjekt = projekt.id

  // --- Drive ----------------------------------------------------------------
  const driv = skapaDrive({ dataDir })
  await driv.init()
  const pdf = await driv.laddaUpp({
    namn: 'Styrelseunderlag.pdf',
    data: Buffer.from('%PDF-1.4\n% budgetunderlag till styrelsen\n'),
  })
  await driv.bjudInExtern(pdf.id, { epost: anna.epost, rattighet: 'las' })
  fasit.delDriveFil = pdf.id

  const internt = await driv.laddaUpp({
    namn: 'Loneoversyn.pdf',
    data: Buffer.from('%PDF-1.4\n% internt\n'),
  })
  await driv.bjudInExtern(internt.id, { epost: maja.epost, rattighet: 'las' })
  fasit.majaDriveFil = internt.id

  return fasit
}

export async function startaKontor({ ai = {}, sökmotor = null } = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'ting-sok-fixtur-'))
  const tidigare = process.env.TING_SOKMOTOR
  if (sökmotor) process.env.TING_SOKMOTOR = sökmotor
  else delete process.env.TING_SOKMOTOR
  const fasit = await byggKontor(dataDir)
  const auth = skapaAuth({ dataDir })
  await auth.init()
  const server = skapaServer({ webDir: join(ROT, 'web'), dataDir, auth, ai })
  await new Promise(klar => server.listen(0, '127.0.0.1', klar))
  const bas = `http://127.0.0.1:${server.address().port}`

  async function loggaIn(epost = 'hugo@example.org') {
    const svar = await fetch(`${bas}/api/autentisering/logga-in`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ epost, losenord: 'test1234' }),
    })
    if (!svar.ok) throw new Error('Inloggningen misslyckades: ' + svar.status)
    return svar.headers.get('set-cookie')?.split(';')[0] ?? ''
  }

  async function json(stig, val = {}) {
    const svar = await fetch(`${bas}${stig}`, val)
    let data = null
    try { data = svar.status === 204 ? null : await svar.json() } catch { data = null }
    return { svar, data }
  }

  async function stäng() {
    server.closeAllConnections()
    await new Promise(klar => server.close(klar))
    if (tidigare === undefined) delete process.env.TING_SOKMOTOR
    else process.env.TING_SOKMOTOR = tidigare
  }

  return { dataDir, bas, fasit, json, loggaIn, stäng, server }
}

export { FOLK, NOV, DEC, I_AR }
