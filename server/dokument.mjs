import { filÄndrad } from './soksignal.mjs'
// Dokument: blockbaserad ordbehandling. En fil per dokument, versionerade
// sparningar och en server som äger saneringen.
//
// Modellen är avsiktligt läsbar JSON på disk. Gamla dokument med ett enda
// textfält läses som stycken (en rad = ett stycke) och skrivs i nya formen
// första gången de sparas.

import { readFile, writeFile, readdir, mkdir, rm, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const MAX_TITEL = 200
const MAX_BLOCK = 100_000
const MAX_RUNS = 10_000
const MAX_TEXT = 10_000_000
const MAX_CELLER = 10_000

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const STANDARD_SIDA = Object.freeze({
  bredd: 595,
  hojd: 842,
  marginal: { topp: 72, botten: 72, vanster: 72, hoger: 72 },
  visaSidnummer: false,
  vattenstampel: '',
})

const RUBRIKER = {
  Rubrik1: { teckensnitt: 'Liberation Serif', storlek: 20, fet: true },
  Rubrik2: { teckensnitt: 'Liberation Serif', storlek: 18, fet: true },
  Rubrik3: { teckensnitt: 'Liberation Serif', storlek: 16, fet: true },
  Rubrik4: { teckensnitt: 'Liberation Serif', storlek: 14, fet: true },
  Rubrik5: { teckensnitt: 'Liberation Serif', storlek: 13, fet: true },
  Rubrik6: { teckensnitt: 'Liberation Serif', storlek: 12, fet: true },
}

export const STANDARD_STILAR = Object.freeze({
  Normal: { teckensnitt: 'Liberation Serif', storlek: 12 },
  ...RUBRIKER,
})

function fel(status, meddelande) {
  return Object.assign(new Error(meddelande), { status })
}

// Spara och radera samma dokument serialiseras per id. Utan kön kan två
// samtidiga PUT läsa samma version och båda svara 200, vilket tyst skriver
// över den andra flikens arbete.
const köer = new Map()

function serialisera(id, fn) {
  const föregående = köer.get(id) ?? Promise.resolve()
  const resultat = föregående.then(fn, fn)
  const säkrad = resultat.catch(() => {})
  köer.set(id, säkrad)
  säkrad.finally(() => {
    if (köer.get(id) === säkrad) köer.delete(id)
  })
  return resultat
}

function dokMapp(dataDir) {
  return join(dataDir, 'dokument')
}

function dokVag(dataDir, id) {
  return join(dokMapp(dataDir), `${id}.json`)
}

function kopia(varde) {
  return structuredClone(varde)
}

function tal(varde, min, max, standard) {
  const n = Number(varde)
  if (!Number.isFinite(n)) return standard
  return Math.min(max, Math.max(min, n))
}

function heltal(varde, min, max, standard) {
  return Math.round(tal(varde, min, max, standard))
}

function normaliseraTitel(varde) {
  return typeof varde === 'string' ? varde.trim().slice(0, MAX_TITEL) : ''
}

function saneraText(varde, max = 100_000) {
  const text = (typeof varde === 'string' ? varde : String(varde ?? ''))
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  const tecken = [...text]
  return tecken.length > max ? tecken.slice(0, max).join('') : text
}

// Accepterar antingen vanlig hex (#rrggbb) eller rgba(r, g, b, a) — det
// senare skrivs av PPTX-importen när en OOXML-färg har en <a:alpha>,
// t.ex. en avsiktligt osynlig ram (alpha 0) som annars skulle målas upp
// som en solid, för tjock kant.
function saneraFärg(varde) {
  if (typeof varde !== 'string') return null
  if (/^#[0-9a-f]{6}$/i.test(varde)) return varde.toLowerCase()
  const rgba = /^rgba\((\d{1,3}), (\d{1,3}), (\d{1,3}), (0|1|0?\.\d{1,3})\)$/.exec(varde)
  if (rgba && [1, 2, 3].every((i) => Number(rgba[i]) <= 255)) return varde
  return null
}

function saneraTeckensnitt(varde) {
  if (typeof varde !== 'string') return null
  const text = varde.trim().slice(0, 80)
  return /^[A-Za-zÅÄÖåäö0-9 ,._-]{1,80}$/.test(text) ? text : null
}

function saneraLänk(varde) {
  const href = typeof varde === 'string' ? varde : varde?.href
  if (typeof href !== 'string') return null
  const text = href.trim().slice(0, 2048)
  try {
    const url = new URL(text)
    if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:') {
      return { href: text }
    }
  } catch {
    return null
  }
  return null
}

function saneraJustering(varde) {
  return ['vanster', 'center', 'hoger', 'justera'].includes(varde) ? varde : 'vanster'
}

function saneraStilnamn(varde, standard = 'Normal') {
  return typeof varde === 'string' && /^[A-Za-zÅÄÖåäö0-9 _-]{1,40}$/.test(varde)
    ? varde
    : standard
}

export function saneraKommentarer(lista, {
  författare = null,
  befintliga = null,
} = {}) {
  if (!Array.isArray(lista)) return []
  const gamla = new Map(
    (Array.isArray(befintliga) ? befintliga : [])
      .filter((post) => post && typeof post.id === 'string')
      .map((post) => [post.id, post.forfattare]),
  )
  const ut = []
  for (const post of lista.slice(0, 200)) {
    if (!post || typeof post !== 'object') continue
    const text = saneraText(post.text, 2000).trim()
    if (!text) continue
    const id = typeof post.id === 'string' && UUID.test(post.id) ? post.id : randomUUID()
    const mal = post.mal && typeof post.mal === 'object' && !Array.isArray(post.mal)
      ? Object.fromEntries(
        Object.entries(post.mal)
          .filter(([nyckel, varde]) =>
            /^[A-Za-z]{1,20}$/.test(nyckel) &&
            (typeof varde === 'string' || typeof varde === 'number' || typeof varde === 'boolean') &&
            String(varde).length <= 500)
          .slice(0, 20),
      )
      : null
    // Sparade kommentarer behåller sin författare. Nya kommentarer stämplas
    // med sessionens användare; utan session (t.ex. direkta API-test) bevaras
    // klientens författare.
    const namn = (
      gamla.get(id) ??
      författare ??
      saneraText(post.forfattare, 80).trim()
    ) || 'ting'
    ut.push({
      id,
      text,
      skapad: typeof post.skapad === 'string' && !Number.isNaN(Date.parse(post.skapad))
        ? new Date(post.skapad).toISOString()
        : new Date().toISOString(),
      forfattare: saneraText(namn, 80).trim() || 'ting',
      lost: post.lost === true,
      ...(typeof post.svarPa === 'string' && UUID.test(post.svarPa) && post.svarPa !== id
        ? { svarPa: post.svarPa }
        : {}),
      ...(mal && Object.keys(mal).length ? { mal } : {}),
    })
  }

  // Trådar är en nivå djupa: ett svar pekar alltid på trådens rot, och ett
  // svar på något som inte finns kvar blir en vanlig kommentar igen.
  const rotFrånId = new Map()
  for (const post of ut) if (!post.svarPa) rotFrånId.set(post.id, post.id)
  for (const post of ut) {
    if (!post.svarPa) continue
    if (rotFrånId.has(post.svarPa)) {
      post.svarPa = rotFrånId.get(post.svarPa)
      rotFrånId.set(post.id, post.svarPa)
      continue
    }
    const svarPåSvar = ut.find((annan) => annan.id === post.svarPa)
    if (svarPåSvar?.svarPa && rotFrånId.has(svarPåSvar.svarPa)) post.svarPa = svarPåSvar.svarPa
    else delete post.svarPa
  }
  return ut
}

function saneraRun(run) {
  if (!run || typeof run !== 'object') return null
  const text = saneraText(run.text)
  if (text === '') return null

  if (text === '*' && typeof run.fotnot === 'string') {
    const fotnot = saneraText(run.fotnot).trim()
    if (fotnot) return { text, fotnot, ...(run.slutnot === true ? { slutnot: true } : {}) }
  }
  const ut = { text }
  // Sidnummerfält ur Word: texten är en platshållare som utskriften byter
  // mot sidans eget nummer.
  if (run.sidnummer === 'sida' || run.sidnummer === 'antal') ut.sidnummer = run.sidnummer
  for (const flagga of ['fet', 'kursiv', 'understruken', 'genomstruken', 'upphöjd', 'nedsänkt']) {
    if (run[flagga] === true) ut[flagga] = true
  }
  const färg = saneraFärg(run.farg)
  if (färg) ut.farg = färg
  const markering = saneraFärg(run.markering)
  if (markering) ut.markering = markering
  if (run.storlek !== undefined) {
    const storlek = Number(run.storlek)
    if (Number.isFinite(storlek)) ut.storlek = Math.round(tal(storlek, 6, 200, 12) * 10) / 10
  }
  const teckensnitt = saneraTeckensnitt(run.teckensnitt)
  if (teckensnitt) ut.teckensnitt = teckensnitt
  // Utökat teckenavstånd i punkter (PPTX <a:rPr spc>), det som ger de små
  // versala etiketterna i en presentation deras luft.
  if (run.teckenavstand !== undefined) {
    const avstånd = Number(run.teckenavstand)
    if (Number.isFinite(avstånd) && avstånd !== 0) {
      ut.teckenavstand = Math.round(tal(avstånd, -20, 100, 0) * 100) / 100
    }
  }
  const länk = saneraLänk(run.lank)
  if (länk) ut.lank = länk
  return ut
}

function runNyckel(run) {
  return JSON.stringify([
    run.fet === true,
    run.kursiv === true,
    run.understruken === true,
    run.genomstruken === true,
    run.upphöjd === true,
    run.nedsänkt === true,
    run.farg ?? '',
    run.markering ?? '',
    run.storlek ?? '',
    run.teckensnitt ?? '',
    run.teckenavstand ?? '',
    run.lank?.href ?? '',
    run.sidnummer ?? '',
  ])
}

function saneraRuns(lista) {
  if (!Array.isArray(lista)) return []
  if (lista.length > MAX_RUNS) {
    throw fel(413, `För många textstycken i ett block (högst ${MAX_RUNS})`)
  }

  const ut = []
  for (const del of lista) {
    const run = saneraRun(del)
    if (!run) continue
    const förra = ut[ut.length - 1]
    if (förra && !förra.fotnot && !run.fotnot && !förra.sidnummer && !run.sidnummer &&
      runNyckel(förra) === runNyckel(run)) {
      förra.text += run.text
    } else {
      ut.push(run)
    }
  }
  return ut
}

function saneraBlock(block, djup = 0) {
  if (!block || typeof block !== 'object') return null

  const indrag = Math.round(Number(block.indrag))
  const indragEgenskap = Number.isFinite(indrag) && indrag > 0 && indrag <= 500
    ? { indrag }
    : {}
  const radavstand = Number(block.radavstand)
  const rad = Number.isFinite(radavstand) && radavstand >= 1 && radavstand <= 3
    ? { radavstand: Math.round(radavstand * 100) / 100 }
    : {}

  // Styckeluft i punkter (w:spacing before/after i Word).
  const luft = {}
  for (const [fält, nyckel] of [['luftFore', 'luftFore'], ['luftEfter', 'luftEfter']]) {
    const värde = Number(block[fält])
    if (Number.isFinite(värde) && värde > 0 && värde <= 200) {
      luft[nyckel] = Math.round(värde * 10) / 10
    }
  }
  const bakgrund = saneraFärg(block.bakgrund)
  const yta = bakgrund
    ? { bakgrund, ...(block.helbredd === true ? { helbredd: true } : {}) }
    : {}

  for (const namn of ['hallIhopMedNasta', 'skyddaEnstakaRader']) {
    if (typeof block[namn] === 'boolean') yta[namn] = block[namn]
  }
  const grad = block.stycketeckenGrad
  if (Number.isFinite(grad) && grad >= 1 && grad <= 200) yta.stycketeckenGrad = Math.round(grad * 2) / 2
  const ruta = block.ankare
  if (typeof ruta?.id === 'string' && UUID.test(ruta.id) && ['vanster', 'hoger'].includes(ruta.sida)) {
    yta.ankare = {
      id: ruta.id, sida: ruta.sida, bredd: heltal(ruta.bredd, 1, 2000, 100),
      hojd: heltal(ruta.hojd, 0, 2000, 0), avstand: heltal(ruta.avstand, 0, 200, 12),
      ...(ruta.utanSvep === true ? { utanSvep: true } : {}),
    }
  }
  if (block.typ === 'stycke') {
    return {
      typ: 'stycke',
      stil: saneraStilnamn(block.stil),
      justering: saneraJustering(block.justering),
      ...indragEgenskap,
      ...rad,
      ...luft,
      ...yta,
      runs: saneraRuns(block.runs),
    }
  }

  if (block.typ === 'rubrik') {
    const nummer = typeof block.nummer === 'string' ? block.nummer.trim().slice(0, 20) : ''
    return {
      typ: 'rubrik',
      niva: heltal(block.niva, 1, 6, 1),
      justering: saneraJustering(block.justering),
      ...(nummer ? { nummer } : {}),
      ...indragEgenskap,
      ...rad,
      ...luft,
      ...yta,
      runs: saneraRuns(block.runs),
    }
  }

  if (block.typ === 'lista') {
    const punkter = Array.isArray(block.punkter) ? block.punkter : []
    if (punkter.length > MAX_RUNS) throw fel(413, 'Listan har för många punkter')
    return {
      typ: 'lista',
      ordnad: block.ordnad === true,
      ...(block.checklista === true ? { checklista: true } : {}),
      ...indragEgenskap,
      ...rad,
      ...luft,
      punkter: punkter.map((punkt) => ({
        niva: heltal(punkt?.niva, 0, 8, 0),
        ...(punkt?.bockad === true ? { bockad: true } : {}),
        runs: saneraRuns(punkt?.runs),
      })),
    }
  }

  if (block.typ === 'tabell' && djup < 2) {
    const rader = Array.isArray(block.rader) ? block.rader : []
    let celler = 0
    const renaRader = []
    // Antalet celler begränsas av MAX_CELLER nedan. En tyst kapning vid 500
    // rader tog tidigare bort slutet av långa tabeller utan besked.
    for (const rad of rader) {
      if (!Array.isArray(rad)) continue
      const renaCeller = []
      for (const cell of rad.slice(0, 100)) {
        celler += 1
        if (celler > MAX_CELLER) throw fel(413, `Tabellen har för många celler (högst ${MAX_CELLER})`)
        const innehåll = Array.isArray(cell?.block) ? cell.block : []
        const rensadCell = {
          block: innehåll
            .slice(0, 50)
            .map((del) => saneraBlock(del, djup + 1))
            .filter(Boolean),
        }
        const spridning = Math.round(Number(cell?.spridning))
        if (Number.isInteger(spridning) && spridning > 1) {
          rensadCell.spridning = Math.min(100, spridning)
        }
        if (cell?.vmerge === 'restart' || cell?.vmerge === 'continue') {
          rensadCell.vmerge = cell.vmerge
        }
        if (cell?.lodratt === 'mitt' || cell?.lodratt === 'botten') {
          rensadCell.lodratt = cell.lodratt
        }
        const bakgrund = saneraFärg(cell?.bakgrund)
        if (bakgrund) rensadCell.bakgrund = bakgrund
        if (cell?.ram && typeof cell.ram === 'object' && !Array.isArray(cell.ram)) {
          const sidor = {}
          for (const sida of ['topp', 'hoger', 'botten', 'vanster']) {
            if (cell.ram[sida] === true) sidor[sida] = true
          }
          if (Object.keys(sidor).length) rensadCell.ram = sidor
        }
        const ramfarg = saneraFärg(cell?.ramfarg)
        if (ramfarg) rensadCell.ramfarg = ramfarg
        renaCeller.push(rensadCell)
      }
      renaRader.push(renaCeller)
    }
    const tabell = { typ: 'tabell', rader: renaRader }
    if (block.zebra === true) tabell.zebra = true
    if (block.rubrikrad === true) tabell.rubrikrad = true
    if (Array.isArray(block.kolumnbredder)) {
      const bredder = block.kolumnbredder
        .slice(0, 100)
        .map((varde) => Math.round(Number(varde)))
        .filter((varde) => Number.isInteger(varde) && varde >= 20 && varde <= 2000)
      if (bredder.length) tabell.kolumnbredder = bredder
    }
    return tabell
  }

  if (block.typ === 'bild') {
    if (typeof block.fil !== 'string' || !UUID.test(block.fil)) return null
    const alt = saneraText(block.alt, 500)
    return {
      typ: 'bild',
      fil: block.fil,
      bredd: heltal(block.bredd, 1, 2000, 320),
      hojd: heltal(block.hojd, 1, 2000, 180),
      text: saneraText(block.text, 500),
      ...(alt ? { alt } : {}),
      ...(block.flyt === 'vanster' || block.flyt === 'hoger' ? { flyt: block.flyt } : {}),
      ...(Number.isFinite(block.kant) ? { kant: heltal(block.kant, 0, 2000, 0) } : {}),
      ...(Number.isFinite(block.lucka) ? { lucka: heltal(block.lucka, 0, 200, 0) } : {}),
      ...(block.justering ? { justering: saneraJustering(block.justering) } : {}),
      ...luft,
    }
  }

  if (block.typ === 'sidbrytning') return { typ: 'sidbrytning' }

  // Words egen förteckning har ingen inbyggd rubrik: dokumentet skriver sin
  // egen ("Contents") strax före fältet. Då ska ting inte lägga till en till.
  if (block.typ === 'innehallsforteckning') {
    const tabbar = {}
    // Raderna bär sitt eget radavstånd och sin egen luft per nivå; det
    // avgör hur många rader som ryms på en sida.
    const nivaer = {}
    for (let nivå = 1; nivå <= 6; nivå++) {
      const tabb = block.tabbar?.[nivå]
      if (Number.isFinite(tabb?.position) && tabb.position > 0 && tabb.position <= 3000) {
        const ledare = ['none', 'dot', 'hyphen', 'underscore', 'heavy', 'middleDot'].includes(tabb.ledare)
          ? tabb.ledare : 'none'
        tabbar[nivå] = { position: tabb.position, ledare }
      }
      const post = block.nivaer?.[nivå]
      const mått = {}
      if (Number.isFinite(post?.luftEfter) && post.luftEfter >= 0 && post.luftEfter <= 200) {
        mått.luftEfter = post.luftEfter
      }
      if (Number.isFinite(post?.radavstand) && post.radavstand >= 1 && post.radavstand <= 3) {
        mått.radavstand = post.radavstand
      }
      if (Object.keys(mått).length) nivaer[nivå] = mått
    }
    return {
      typ: 'innehallsforteckning',
      ...(Object.keys(tabbar).length ? { tabbar } : {}),
      ...(Object.keys(nivaer).length ? { nivaer } : {}),
      ...(block.utanRubrik === true ? { utanRubrik: true } : {}),
    }
  }

  return null
}

function saneraSida(varde) {
  const sida = varde && typeof varde === 'object' ? varde : {}
  const marginal = sida.marginal && typeof sida.marginal === 'object' ? sida.marginal : {}
  return {
    bredd: Math.round(tal(sida.bredd, 100, 3000, STANDARD_SIDA.bredd) * 10) / 10,
    hojd: Math.round(tal(sida.hojd, 100, 5000, STANDARD_SIDA.hojd) * 10) / 10,
    marginal: {
      topp: Math.round(tal(marginal.topp, 0, 500, 72) * 10) / 10,
      botten: Math.round(tal(marginal.botten, 0, 500, 72) * 10) / 10,
      vanster: Math.round(tal(marginal.vanster, 0, 500, 72) * 10) / 10,
      hoger: Math.round(tal(marginal.hoger, 0, 500, 72) * 10) / 10,
    },
    ...(sida.docxLayout === true ? { docxLayout: true } : {}),
    visaSidnummer: Boolean(sida.visaSidnummer),
    vattenstampel: saneraText(sida.vattenstampel, 80).trim(),
  }
}

function saneraStilar(varde) {
  const ut = kopia(STANDARD_STILAR)
  if (!varde || typeof varde !== 'object') return ut

  let antal = 0
  for (const [namn, stil] of Object.entries(varde)) {
    if (antal >= 50) break
    antal += 1
    if (!/^[A-Za-zÅÄÖåäö0-9 _-]{1,40}$/.test(namn)) continue
    if (!stil || typeof stil !== 'object') continue

    const ren = {}
    const teckensnitt = saneraTeckensnitt(stil.teckensnitt)
    if (teckensnitt) ren.teckensnitt = teckensnitt
    if (stil.storlek !== undefined) {
      const storlek = Number(stil.storlek)
      if (Number.isFinite(storlek)) ren.storlek = Math.round(tal(storlek, 6, 200, 12) * 10) / 10
    }
    for (const flagga of ['fet', 'kursiv', 'understruken']) {
      if (stil[flagga] === true) ren[flagga] = true
    }
    const färg = saneraFärg(stil.farg)
    if (färg) ren.farg = färg
    ut[namn] = { ...(ut[namn] ?? {}), ...ren }
  }
  return ut
}

function saneraHuvud(lista) {
  if (!Array.isArray(lista)) return []
  return lista
    .slice(0, 20)
    .map((block) => saneraBlock(block))
    .filter((block) => block && (block.typ === 'stycke' || block.typ === 'rubrik'))
}

function textTillBlock(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((rad) => ({
      typ: 'stycke',
      stil: 'Normal',
      justering: 'vanster',
      runs: rad ? [{ text: rad }] : [],
    }))
}

function runsText(runs) {
  return (runs ?? []).map((run) => run.fotnot || run.text).join('')
}

function blockText(block) {
  if (!block) return ''
  if (block.typ === 'stycke' || block.typ === 'rubrik') return runsText(block.runs)
  if (block.typ === 'lista') return block.punkter.map((punkt) => runsText(punkt.runs)).join('\n')
  if (block.typ === 'tabell') {
    return block.rader
      .map((rad) => rad.map((cell) => cell.block.map(blockText).join('\n')).join('\t'))
      .join('\n')
  }
  if (block.typ === 'bild') return block.text ?? ''
  return ''
}

function textLängd(block) {
  return block.reduce((summa, del) => summa + blockText(del).length, 0)
}

export function saneraDokument(indata = {}, kommentarAlternativ = {}) {
  const källa = indata && typeof indata === 'object' ? indata : {}
  let block = källa.block
  if (!Array.isArray(block)) {
    block = typeof källa.text === 'string' ? textTillBlock(källa.text) : []
  }
  if (block.length > MAX_BLOCK) {
    throw fel(413, `Dokumentet har för många block (högst ${MAX_BLOCK})`)
  }

  const rena = block.map((del) => saneraBlock(del)).filter(Boolean)
  if (textLängd(rena) > MAX_TEXT) {
    throw fel(413, 'Dokumentet är för stort')
  }

  return {
    titel: normaliseraTitel(källa.titel),
    sida: saneraSida(källa.sida),
    stilar: saneraStilar(källa.stilar),
    block: rena,
    sidhuvud: saneraHuvud(källa.sidhuvud),
    sidfot: saneraHuvud(källa.sidfot),
    kommentarer: saneraKommentarer(källa.kommentarer, kommentarAlternativ),
  }
}

// Läser ett dokument i den nya formen. Legacy-dokument med `text` migreras i
// minnet; disken skrivs först vid nästa sparning.
function migrera(dok) {
  const ut = { ...dok }
  ut.typ = 'dokument'
  ut.version = Number.isInteger(dok.version) ? dok.version : 1

  const ren = saneraDokument(dok)
  ut.titel = ren.titel
  ut.sida = ren.sida
  ut.stilar = ren.stilar
  ut.block = ren.block
  ut.sidhuvud = ren.sidhuvud
  ut.sidfot = ren.sidfot
  ut.kommentarer = ren.kommentarer
  delete ut.text
  return ut
}

async function skrivDokument(dataDir, dok) {
  await mkdir(dokMapp(dataDir), { recursive: true })
  const fil = dokVag(dataDir, dok.id)
  const tmp = `${fil}.${randomUUID()}.tmp`
  await writeFile(tmp, `${JSON.stringify(dok, null, 2)}\n`, 'utf8')
  await rename(tmp, fil)
  filÄndrad(fil)
}

export async function lasDokument(dataDir, id) {
  try {
    const data = JSON.parse(await readFile(dokVag(dataDir, id), 'utf8'))
    return migrera(data)
  } catch (felLäs) {
    if (felLäs.code === 'ENOENT') return null
    throw felLäs
  }
}

export async function listaDokument(dataDir) {
  let filer = []
  try {
    filer = await readdir(dokMapp(dataDir))
  } catch (felLäs) {
    if (felLäs.code !== 'ENOENT') throw felLäs
  }

  const dokument = []
  for (const fil of filer) {
    if (!fil.endsWith('.json')) continue
    try {
      const dok = await lasDokument(dataDir, fil.slice(0, -5))
      if (!dok) continue
      dokument.push({
        id: dok.id,
        titel: dok.titel,
        version: dok.version,
        skapad: dok.skapad,
        andrad: dok.andrad,
        antalBlock: dok.block.length,
      })
    } catch {
      // En trasig fil ska inte stoppa listan.
    }
  }
  return dokument.sort((a, b) => String(b.andrad).localeCompare(String(a.andrad)))
}

export async function skapaDokument(dataDir, indata = {}, { författare = null } = {}) {
  const ren = saneraDokument(indata, { författare })
  const nu = new Date().toISOString()
  const dok = {
    id: randomUUID(),
    typ: 'dokument',
    titel: ren.titel,
    version: 1,
    skapad: nu,
    andrad: nu,
    sida: ren.sida,
    stilar: ren.stilar,
    block: ren.block.length
      ? ren.block
      : [{ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [] }],
    sidhuvud: ren.sidhuvud,
    sidfot: ren.sidfot,
  }
  await skrivDokument(dataDir, dok)
  return dok
}

// Sparar en ny version. Klientens version måste matcha den på disk; annars
// returneras { konflikt: true, aktuell } så anroparen kan svara 409.
export function sparaDokument(dataDir, id, indata = {}, { författare = null, nu = Date.now } = {}) {
  return serialisera(id, async () => {
    const befintlig = await lasDokument(dataDir, id)
    if (!befintlig) return { saknas: true }

    if (!Number.isInteger(indata.version)) {
      throw fel(400, 'Fältet version krävs')
    }
    if (indata.version !== befintlig.version) {
      return { konflikt: true, aktuell: befintlig }
    }

    const ren = saneraDokument(
      { ...befintlig, ...indata },
      { författare, befintliga: befintlig.kommentarer },
    )
    const dok = {
      ...befintlig,
      ...ren,
      version: befintlig.version + 1,
      andrad: new Date(nu()).toISOString(),
    }
    if (författare) dok.andradAv = String(författare).slice(0, 120)
    else delete dok.andradAv
    // Läget som skrivs över sparas som version, högst en gång per tio
    // minuter. Historiken får aldrig stoppa själva sparningen.
    try {
      await sparaAutomatiskVersion(dataDir, befintlig, nu())
    } catch (felVersion) {
      console.error('dokument: kunde inte spara versionen:', felVersion.message)
    }
    await skrivDokument(dataDir, dok)
    return { dokument: dok }
  })
}

// --- Versionshistorik -------------------------------------------------
//
// Ögonblicksbilder av dokumentet ligger i dokument-versioner/<dokument-id>/
// som en fil per version. Filnamnet är tidpunkten då bilden togs följt av
// dokumentets versionsnummer, vilket ger både ordning och ett id som går att
// kontrollera innan det blir en sökväg.

// Samma form som rutterna godtar för dokument-id: inga punkter eller snedstreck.
const DOK_ID = /^[a-z0-9-]{1,64}$/
const VERSION_ID = /^\d{13}-\d{1,9}$/
const VERSION_INTERVALL = 10 * 60_000
const MAX_VERSIONER = 50
const MAX_AUTOMATISK_STORLEK = 4 * 1024 * 1024
const INNEHÅLLSFÄLT = ['titel', 'sida', 'stilar', 'block', 'sidhuvud', 'sidfot', 'kommentarer']

function versionsMapp(dataDir, id) {
  return join(dataDir, 'dokument-versioner', id)
}

async function versionsfiler(dataDir, id) {
  if (!DOK_ID.test(id)) return []
  try {
    return (await readdir(versionsMapp(dataDir, id)))
      .filter((fil) => fil.endsWith('.json') && VERSION_ID.test(fil.slice(0, -5)))
      .map((fil) => fil.slice(0, -5))
      .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
  } catch (felLäs) {
    if (felLäs.code === 'ENOENT') return []
    throw felLäs
  }
}

async function läsVersionsfil(dataDir, id, versionId) {
  if (!DOK_ID.test(id) || !VERSION_ID.test(String(versionId))) return null
  try {
    return JSON.parse(await readFile(join(versionsMapp(dataDir, id), `${versionId}.json`), 'utf8'))
  } catch (felLäs) {
    if (felLäs.code === 'ENOENT' || felLäs instanceof SyntaxError) return null
    throw felLäs
  }
}

function versionsrad(post) {
  return {
    id: post.id,
    tid: post.tid,
    tagen: post.tagen,
    version: post.version,
    titel: post.titel,
    av: post.av ?? null,
    namn: post.namn ?? null,
    ord: post.ord ?? 0,
  }
}

function räknaOrd(dok) {
  return (dok.block ?? []).reduce(
    (summa, block) => summa + (blockText(block).match(/\S+/g) ?? []).length, 0)
}

async function skrivVersion(dataDir, dok, { tidpunkt, namn = null, av = null }) {
  const mapp = versionsMapp(dataDir, dok.id)
  await mkdir(mapp, { recursive: true })
  const befintliga = await versionsfiler(dataDir, dok.id)
  // Två bilder samma millisekund av samma version får inte skriva över varandra.
  let ms = Math.trunc(tidpunkt)
  let versionId = `${String(ms).padStart(13, '0')}-${dok.version}`
  while (befintliga.includes(versionId)) versionId = `${String(++ms).padStart(13, '0')}-${dok.version}`

  const innehall = {}
  for (const fält of INNEHÅLLSFÄLT) if (dok[fält] !== undefined) innehall[fält] = dok[fält]
  const post = {
    id: versionId,
    tid: dok.andrad ?? new Date(tidpunkt).toISOString(),
    tagen: new Date(tidpunkt).toISOString(),
    version: dok.version,
    titel: dok.titel ?? '',
    av,
    namn,
    ord: räknaOrd(dok),
    innehall,
  }
  const fil = join(mapp, `${versionId}.json`)
  const tmp = `${fil}.${randomUUID()}.tmp`
  await writeFile(tmp, `${JSON.stringify(post)}\n`, 'utf8')
  await rename(tmp, fil)
  await gallraVersioner(dataDir, dok.id)
  return versionsrad(post)
}

// Äldsta automatiska versionerna tas bort först; namngivna sparas längst.
async function gallraVersioner(dataDir, id) {
  const alla = await versionsfiler(dataDir, id)
  let över = alla.length - MAX_VERSIONER
  if (över <= 0) return
  const äldstFörst = [...alla].reverse()
  const namngivna = new Set()
  for (const versionId of äldstFörst) {
    if ((await läsVersionsfil(dataDir, id, versionId))?.namn) namngivna.add(versionId)
  }
  const ordning = [
    ...äldstFörst.filter((versionId) => !namngivna.has(versionId)),
    ...äldstFörst.filter((versionId) => namngivna.has(versionId)),
  ]
  for (const versionId of ordning) {
    if (över <= 0) break
    await rm(join(versionsMapp(dataDir, id), `${versionId}.json`), { force: true })
    över -= 1
  }
}

async function sparaAutomatiskVersion(dataDir, befintlig, tidpunkt) {
  const [senaste] = await versionsfiler(dataDir, befintlig.id)
  if (senaste) {
    const tagen = Number(senaste.split('-')[0])
    if (tidpunkt - tagen < VERSION_INTERVALL && tidpunkt >= tagen) return
  }
  if (JSON.stringify(befintlig).length > MAX_AUTOMATISK_STORLEK) return
  await skrivVersion(dataDir, befintlig, { tidpunkt, av: befintlig.andradAv ?? null })
}

export async function listaVersioner(dataDir, id) {
  const ut = []
  for (const versionId of await versionsfiler(dataDir, id)) {
    const post = await läsVersionsfil(dataDir, id, versionId)
    if (post) ut.push(versionsrad({ ...post, id: versionId }))
  }
  return ut
}

// Ger versionens innehåll sanerat, så att en gammal eller skadad fil aldrig
// når klienten eller dokumentet i annan form än ett vanligt dokument.
export async function lasVersion(dataDir, id, versionId) {
  const post = await läsVersionsfil(dataDir, id, versionId)
  if (!post || typeof post.innehall !== 'object' || !post.innehall) return null
  const ren = saneraDokument(post.innehall, { befintliga: post.innehall.kommentarer })
  return { ...versionsrad({ ...post, id: String(versionId) }), ...ren }
}

// Sparar dokumentets nuvarande läge som en version, med valfritt namn.
export function sparaVersion(dataDir, id, { namn = null, författare = null, nu = Date.now } = {}) {
  return serialisera(id, async () => {
    const dok = DOK_ID.test(id) ? await lasDokument(dataDir, id) : null
    if (!dok) return null
    const rentNamn = saneraText(namn ?? '', 80).replace(/\s+/g, ' ').trim()
    return skrivVersion(dataDir, dok, {
      tidpunkt: nu(),
      namn: rentNamn || null,
      av: författare ? String(författare).slice(0, 120) : null,
    })
  })
}

// Gör en äldre version till dokumentets nya läge. Läget som ersätts sparas
// först, så att en återställning alltid går att ta tillbaka.
export function aterstallVersion(dataDir, id, versionId, { författare = null, nu = Date.now } = {}) {
  return serialisera(id, async () => {
    const befintlig = DOK_ID.test(id) ? await lasDokument(dataDir, id) : null
    const version = befintlig ? await lasVersion(dataDir, id, versionId) : null
    if (!befintlig || !version) return { saknas: true }

    await skrivVersion(dataDir, befintlig, {
      tidpunkt: nu(),
      namn: 'Före återställning',
      av: författare ? String(författare).slice(0, 120) : null,
    })
    const dok = { ...befintlig, version: befintlig.version + 1, andrad: new Date(nu()).toISOString() }
    for (const fält of INNEHÅLLSFÄLT) dok[fält] = version[fält]
    if (författare) dok.andradAv = String(författare).slice(0, 120)
    else delete dok.andradAv
    await skrivDokument(dataDir, dok)
    return { dokument: dok }
  })
}

export function taBortDokument(dataDir, id) {
  return serialisera(id, async () => {
    try {
      await rm(dokVag(dataDir, id))
      filÄndrad(dokVag(dataDir, id))
      if (DOK_ID.test(id)) await rm(versionsMapp(dataDir, id), { recursive: true, force: true })
      return true
    } catch (felBort) {
      if (felBort.code === 'ENOENT') return false
      throw felBort
    }
  })
}

// Live-närvaro och sparnings-aviseringar via SSE. Håller bara reda på vilka
// flikar som har ett dokument öppet just nu — ingen data sparas här, det är
// redan versionsfältet i sparaDokument() som äger konflikthanteringen.
const strömmar = new Map()

function sseSkriv(res, händelse, data) {
  try {
    res.write(`event: ${händelse}\ndata: ${JSON.stringify(data)}\n\n`)
  } catch {
    // Städas via close-händelsen.
  }
}

function visarLista(dok) {
  return [...dok.values()].map((post) => ({
    klientId: post.klientId,
    namn: post.namn,
    initialer: post.initialer,
    farg: post.farg,
  }))
}

function dokumentRuntime(id) {
  let dok = strömmar.get(id)
  if (!dok) {
    dok = new Map()
    strömmar.set(id, dok)
  }
  return dok
}

function broadcastaDokument(id, händelse, data, { utom = null } = {}) {
  const dok = strömmar.get(id)
  if (!dok) return
  for (const post of dok.values()) {
    if (post.klientId === utom) continue
    sseSkriv(post.svar, händelse, data)
  }
}

// Klient-id:t väljer fliken själv och det skickas ut till alla som tittar på
// samma dokument. Bara samma användare får därför ta över ett id som redan
// används — annars kunde vem som helst koppla bort någon annans live-ström
// genom att ansluta med ett id ur visare-listan.
export function anslutDokumentStrom(id, { klientId, anvandare, svar }) {
  const dok = dokumentRuntime(id)
  const befintlig = dok.get(klientId)
  const person = anvandare?.id ?? null
  if (befintlig && befintlig.person !== person) {
    sseSkriv(svar, 'upptaget', { klientId })
    try {
      svar.end()
    } catch {
      // Redan stängd.
    }
    return null
  }
  if (befintlig) {
    try {
      befintlig.svar.end()
    } catch {
      // Redan stängd.
    }
  }
  const post = {
    klientId,
    person,
    namn: anvandare?.namn ?? 'Gäst',
    initialer: anvandare?.initialer ?? '?',
    farg: anvandare?.farg ?? '#1a73e8',
    svar,
  }
  dok.set(klientId, post)
  sseSkriv(svar, 'valkommen', { klientId, visare: visarLista(dok) })
  broadcastaDokument(id, 'visare', { visare: visarLista(dok) }, { utom: klientId })
  return post
}

// Med `svar` kopplas bara den anslutning bort som posten faktiskt hör till.
// En gammal anslutnings stängning får inte ta bort en nyare (samma regel som
// i ark.mjs).
export function kopplaBortDokumentStrom(id, klientId, svar = null) {
  const dok = strömmar.get(id)
  if (!dok) return
  if (svar && dok.get(klientId)?.svar !== svar) return
  dok.delete(klientId)
  broadcastaDokument(id, 'visare', { visare: visarLista(dok) })
  if (!dok.size) strömmar.delete(id)
}

export function aviseraDokumentSparat(id, { version, ändratAv, klientId = null }) {
  // Den sparande fliken känner redan sin egen nya version via PUT-svaret —
  // uteslut den ur broadcasten så den inte laddar om sig själv.
  broadcastaDokument(id, 'sparat', { version, ändratAv }, { utom: klientId })
}

export function skrivDokumentHeartbeat(res) {
  try {
    res.write(': ping\n\n')
  } catch {
    // Stängs av close-hanteraren.
  }
}

// Delas med presentationerna.
export {
  saneraRuns,
  saneraText,
  saneraFärg,
  saneraTeckensnitt,
  saneraJustering,
  normaliseraTitel,
}
