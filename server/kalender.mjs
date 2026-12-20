// Kalender: händelser i lokal tid utan tidszoner. Deltagare
// löses mot den gemensamma katalogen och sparas som en läsbar ögonblicksbild.

import { join } from 'node:path'
import {
  arDatum,
  arTid,
  giltigtId,
  lasJson,
  listaJson,
  nuIso,
  saneraEnkelText,
  saneraText,
  saneraUpprepning,
  serialisera,
  skapaId,
  skrivJson,
} from './lagring.mjs'
import { lasPerson } from './personer.mjs'
import { lasRum, skapaRum } from './moten.mjs'
import { läggTillDagar, minuterFrånMidnatt, skillnadDagar, tidFrånMinuter, upprepningsinstanser } from '../web/kontor/tid.js'

function fel(status, meddelande) {
  throw Object.assign(new Error(meddelande), { status })
}

const SVAR_VARDEN = new Set(['ja', 'nej', 'kanske'])
const SVAR_PAMINNELSEVAL = new Set([5, 10, 15, 30, 60, 1440])

function saneraSvar(indata) {
  const ut = {}
  if (!indata || typeof indata !== 'object') return ut
  for (const [personId, svar] of Object.entries(indata)) {
    if (giltigtId(personId) && SVAR_VARDEN.has(svar)) ut[personId] = svar
  }
  return ut
}

export function kalenderMapp(dataDir) {
  return join(dataDir, 'kalender')
}

export async function lösDeltagare(dataDir, lista) {
  if (!Array.isArray(lista)) return []
  const ut = []
  const sedda = new Set()
  for (const post of lista.slice(0, 50)) {
    const id = typeof post === 'string' ? post : post?.id
    if (!giltigtId(id) || sedda.has(id)) continue
    const person = await lasPerson(dataDir, id)
    if (!person) continue
    sedda.add(id)
    ut.push({
      id: person.id,
      typ: person.typ,
      namn: person.namn,
      epost: person.epost,
    })
  }
  return ut
}

// Kalenderspecifik gräns ovanpå den delade saneraUpprepning: ett
// upprepningsslutdatum som ligger före seriens (nya) startdatum gör att
// upprepningsinstanser() inte hittar några förekomster alls - hela serien
// skulle tyst försvinna ur alla vyer utan felmeddelande. Hellre avvisa.
function saneraUpprepningMedGräns(indata, startDatum) {
  const upprepning = saneraUpprepning(indata)
  if (upprepning?.slutDatum && upprepning.slutDatum < startDatum) {
    fel(400, 'Upprepningens slutdatum ligger före startdatumet')
  }
  return upprepning
}

function saneraHändelse(indata, {
  id,
  version,
  skapad,
  andrad,
  skapadAv = null,
  deltagare = [],
  svar = {},
}) {
  const titel = saneraEnkelText(indata?.titel, 300)
  if (!titel) fel(400, 'Händelsen behöver en titel')
  if (!arDatum(indata?.startDatum)) fel(400, 'Ogiltigt startdatum')
  const heldag = indata?.helaDagen === true
  const slutDatum = arDatum(indata?.slutDatum) ? indata.slutDatum : indata.startDatum
  if (slutDatum < indata.startDatum) fel(400, 'Slutdatum ligger före startdatum')

  let startTid = null
  let slutTid = null
  if (!heldag) {
    startTid = arTid(indata?.startTid) ? indata.startTid : '09:00'
    slutTid = arTid(indata?.slutTid) ? indata.slutTid : '10:00'
    if (slutDatum === indata.startDatum && slutTid <= startTid) {
      fel(400, 'Sluttiden måste ligga efter starttiden')
    }
  }

  const upprepning = saneraUpprepningMedGräns(indata?.upprepning, indata.startDatum)
  const undantag = upprepning ? indata.undantag ?? [] : []
  if (!Array.isArray(undantag) || undantag.length > 365 || !undantag.every(arDatum)) {
    fel(400, 'Ange högst 365 giltiga undantagsdatum')
  }

  return {
    id,
    typ: 'handelse',
    titel,
    helaDagen: heldag,
    startDatum: indata.startDatum,
    startTid,
    slutDatum,
    slutTid,
    plats: saneraEnkelText(indata?.plats, 200),
    beskrivning: saneraText(indata?.beskrivning, 5000).trim(),
    deltagare,
    moteRum: giltigtId(indata?.moteRum) ? indata.moteRum : null,
    farg: typeof indata?.farg === 'string' && /^#[0-9a-f]{6}$/i.test(indata.farg)
      ? indata.farg.toLowerCase()
      : null,
    upprepning,
    undantag: [...new Set(undantag)].sort(),
    paminnelseMinuter: SVAR_PAMINNELSEVAL.has(Number(indata?.paminnelseMinuter))
      ? Number(indata.paminnelseMinuter)
      : null,
    svar: saneraSvar(svar),
    skapadAv: skapadAv ?? null,
    version,
    skapad,
    andrad,
  }
}

function medMöteslänk(post) {
  return post.moteRum
    ? { ...post, moteLank: `/meet?rum=${encodeURIComponent(post.moteRum)}` }
    : { ...post, moteLank: null }
}

export async function listaHändelser(dataDir, {
  fran = '',
  till = '',
} = {}) {
  const poster = (await listaJson(kalenderMapp(dataDir)))
    .filter((post) => post.typ === 'handelse' && giltigtId(post.id))

  // Expandera bara till konkreta förekomster när perioden är avgränsad
  // (kalendervyerna). En obegränsad fråga (t.ex. full ICS-export) behåller
  // seriens enda post - där uttrycks upprepningen som RRULE istället.
  const bunden = Boolean(fran && till)
  const expanderade = poster.flatMap((post) => {
    if (!post.upprepning || !bunden) {
      if (fran && post.slutDatum < fran) return []
      if (till && post.startDatum > till) return []
      return [post]
    }
    const spannDagar = skillnadDagar(post.startDatum, post.slutDatum) ?? 0
    // Ta med förekomster som redan pågår när vyn börjar.
    const frånStart = läggTillDagar(fran, -spannDagar)
    const undantag = new Set(post.undantag)
    const tillfällen = upprepningsinstanser(post.startDatum, post.upprepning, frånStart, till)
    return tillfällen.filter(start => !undantag.has(start)).map((start) => ({
      ...post,
      startDatum: start,
      slutDatum: spannDagar > 0 ? läggTillDagar(start, spannDagar) : start,
      serieStart: post.startDatum,
      serieSlut: post.slutDatum,
      virtuellInstans: start !== post.startDatum,
    }))
  })

  expanderade.sort((a, b) =>
    a.startDatum.localeCompare(b.startDatum) ||
    String(a.startTid ?? '').localeCompare(String(b.startTid ?? '')) ||
    a.titel.localeCompare(b.titel, 'sv'))
  return expanderade.map(medMöteslänk)
}

export async function lasHändelse(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(join(kalenderMapp(dataDir), `${id}.json`))
  return post?.typ === 'handelse' ? medMöteslänk(post) : null
}

async function rumFörHändelse(dataDir, indata, befintlig, skapadAv) {
  if (indata?.moteRum) {
    const rum = await lasRum(dataDir, indata.moteRum)
    if (!rum) fel(400, 'Mötesrummet finns inte')
    return rum.id
  }
  if (indata?.skapaMeet === true) {
    if (befintlig?.moteRum) return befintlig.moteRum
    const rum = await skapaRum(dataDir, {
      namn: saneraEnkelText(indata?.titel, 160) || befintlig?.titel || 'Möte',
      skapadAv,
    })
    return rum.id
  }
  if (indata?.skapaMeet === false) return null
  return befintlig?.moteRum ?? null
}

export async function skapaHändelse(dataDir, indata, { skapadAv = null } = {}) {
  const deltagare = await lösDeltagare(dataDir, indata?.deltagare)
  const rum = await rumFörHändelse(dataDir, indata, null, skapadAv)
  return serialisera('kalender-skapande', async () => {
    const nu = nuIso()
    const händelse = saneraHändelse(
      { ...indata, moteRum: rum },
      {
        id: skapaId(),
        version: 1,
        skapad: nu,
        andrad: nu,
        skapadAv,
        deltagare,
      },
    )
    await skrivJson(join(kalenderMapp(dataDir), `${händelse.id}.json`), händelse)
    return medMöteslänk(händelse)
  })
}

export async function sparaHändelse(dataDir, id, indata) {
  return serialisera(`kalender:${id}`, async () => {
    const befintlig = await lasJson(join(kalenderMapp(dataDir), `${id}.json`))
    if (befintlig?.typ !== 'handelse') fel(404, 'Händelsen finns inte')
    if (!Number.isInteger(indata?.version) || indata.version !== befintlig.version) {
      const konflikt = Object.assign(new Error('Händelsen har ändrats'), { status: 409 })
      konflikt.aktuell = medMöteslänk(befintlig)
      throw konflikt
    }
    const deltagare = indata?.deltagare === undefined
      ? befintlig.deltagare ?? []
      : await lösDeltagare(dataDir, indata.deltagare)
    const rum = await rumFörHändelse(dataDir, indata, befintlig, befintlig.skapadAv)
    const händelse = saneraHändelse(
      { ...befintlig, ...indata, moteRum: rum },
      {
        id,
        version: befintlig.version + 1,
        skapad: befintlig.skapad,
        svar: befintlig.svar,
        andrad: nuIso(),
        skapadAv: befintlig.skapadAv,
        deltagare,
      },
    )
    await skrivJson(join(kalenderMapp(dataDir), `${id}.json`), händelse)
    return medMöteslänk(händelse)
  })
}

export async function taBortHändelse(dataDir, id, version = null) {
  return serialisera(`kalender:${id}`, async () => {
    const befintlig = await lasJson(join(kalenderMapp(dataDir), `${id}.json`))
    if (befintlig?.typ !== 'handelse') return false
    if (version !== null && version !== befintlig.version) fel(409, 'Händelsen har ändrats. Läs in kalendern igen.')
    const { rm } = await import('node:fs/promises')
    await rm(join(kalenderMapp(dataDir), `${id}.json`), { force: true })
    return true
  })
}

export async function sättSvar(dataDir, id, personId, svar) {
  if (!giltigtId(personId)) fel(400, 'Ogiltig person')
  if (!SVAR_VARDEN.has(svar) && svar !== null) fel(400, 'Ogiltigt svar')
  return serialisera(`kalender:${id}`, async () => {
    const befintlig = await lasJson(join(kalenderMapp(dataDir), `${id}.json`))
    if (befintlig?.typ !== 'handelse') fel(404, 'Händelsen finns inte')
    const ärDeltagare = (befintlig.deltagare ?? []).some((d) => d.id === personId)
    if (!ärDeltagare) fel(403, 'Du är inte inbjuden till händelsen')
    const svarKarta = { ...(befintlig.svar ?? {}) }
    if (svar === null) delete svarKarta[personId]
    else svarKarta[personId] = svar
    const uppdaterad = {
      ...befintlig,
      svar: svarKarta,
      version: befintlig.version + 1,
      andrad: nuIso(),
    }
    await skrivJson(join(kalenderMapp(dataDir), `${id}.json`), uppdaterad)
    return medMöteslänk(uppdaterad)
  })
}

// --- ICS-import -------------------------------------------------------

function icsAvveckla(text) {
  // Rader som fortsätter med ett inledande mellanslag/tab hör ihop med
  // föregående rad (RFC 5545 "line folding").
  return String(text ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .reduce((rader, rad) => {
      if ((rad.startsWith(' ') || rad.startsWith('\t')) && rader.length) {
        rader[rader.length - 1] += rad.slice(1)
      } else if (rad.trim()) {
        rader.push(rad)
      }
      return rader
    }, [])
}

function icsUnescape(text) {
  // Måste ske i ett enda vänster-till-höger-pass: separata sekventiella
  // replace-anrop kan läsa om en redan avkodad bakstreck på nytt (t.ex. ett
  // textfält som slutar på en bokstavlig bakstreck följt av "n" avkodas fel
  // till en bakstreck + radbrytning istället för bakstreck + "n").
  return String(text ?? '').replace(/\\(.)/g, (_, tecken) => {
    if (tecken === 'n' || tecken === 'N') return '\n'
    if (tecken === ',' || tecken === ';' || tecken === '\\') return tecken
    return `\\${tecken}`
  })
}

// Kalendern har ett gemensamt lokalt klockslag. Flytande tider behålls.
// UTC och namngivna zoner översätts till svensk väggtid vid import.
function klocka(zon) {
  // Den lokala QuickJS-kärnan lånar tidszonerna från webbläsaren.
  if (typeof Intl === 'undefined') return { format: ms => globalThis.zontid(zon, ms) }
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: zon, dateStyle: 'short', timeStyle: 'medium',
  })
}

const svenskTid = klocka('Europe/Stockholm')

function tolkaIcsDatumTid(värde, fält = '') {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(värde)
  if (!m) return null
  const [, år, månad, dag, h, min, sek, utc] = m
  const datum = `${år}-${månad}-${dag}`
  if (!arDatum(datum)) return null
  if (h === undefined) return { datum, tid: null, helDag: true }
  const tid = h + ':' + min
  if (!arTid(tid) || Number(sek) > 59) return null
  const zon = /;TZID="?([^";]+)/i.exec(fält)?.[1]
  if (!utc && !zon) return { datum, tid, helDag: false }
  const lokal = datum + ' ' + tid + ':' + sek
  const mål = Date.parse(lokal.replace(' ', 'T') + 'Z')
  if (!Number.isFinite(mål)) return null
  let stämpel = mål
  if (!utc) {
    // Utgå från föregående dags offset så att den första förekomsten
    // väljs när ett klockslag upprepas på hösten.
    let format
    try { format = klocka(zon) } catch { return null }
    stämpel -= 86400000
    for (let i = 0; i < 3; i++) {
      const visad = format.format(stämpel)
      if (!visad) return null
      if (visad === lokal) break
      stämpel += mål - Date.parse(visad.replace(' ', 'T') + 'Z')
    }
    if (format.format(stämpel) !== lokal) return null
  }
  const svensk = svenskTid.format(stämpel)
  return { datum: svensk.slice(0, 10), tid: svensk.slice(11, 16), helDag: false }
}

// Acceptera bara det delmängdsformat som ting kan återge utan att
// t.ex. tappa COUNT eller BYDAY och skapa en obegränsad serie.
function tolkaSerie(regel) {
  const delar = regel.split(';')
  if (!delar.every(del => /^(FREQ|INTERVAL|UNTIL)=\w+$/.test(del))) return null
  const fält = Object.fromEntries(delar.map(del => del.split('=')))
  const typ = Object.keys(ICS_FREKVENS).find(t => ICS_FREKVENS[t] === fält.FREQ)
  const intervall = Number(fält.INTERVAL ?? 1)
  if (!typ || !Number.isInteger(intervall) || intervall < 1 || intervall > 365) return null
  const slutDatum = tolkaIcsDatumTid(fält.UNTIL)?.datum ?? null
  if (fält.UNTIL && !arDatum(slutDatum)) return null
  return { typ, intervall, slutDatum }
}

export function tolkaICS(text) {
  const rader = icsAvveckla(text)
  const händelser = []
  let aktuell = null
  let regel, förenkla, felTid, djup

  for (const rad of rader) {
    if (rad === 'BEGIN:VEVENT') {
      aktuell = {}
      regel = null
      förenkla = false
      felTid = false
      djup = 0
      continue
    }
    if (rad === 'END:VEVENT') {
      if (aktuell?.titel && (aktuell.startDatum || felTid)) {
        // Utan sluttid får mötet kalenderns vanliga timme, även över midnatt.
        if (aktuell.startTid && !aktuell.slutDatum) {
          const slut = minuterFrånMidnatt(aktuell.startTid) + 60
          aktuell.slutDatum = slut >= 1440 ? läggTillDagar(aktuell.startDatum, 1) : aktuell.startDatum
          aktuell.slutTid = tidFrånMinuter(slut)
        }
        const serie = regel && !förenkla ? tolkaSerie(regel) : null
        if (serie) aktuell.upprepning = serie
        händelser.push({ ...aktuell, felTid, förenklad: Boolean(regel && !serie) })
      }
      aktuell = null
      continue
    }
    if (!aktuell) continue
    if (rad.startsWith('BEGIN:')) djup++
    if (rad.startsWith('END:')) djup--
    if (djup || rad.startsWith('END:')) continue

    const delad = rad.indexOf(':')
    if (delad < 0) continue
    const nyckelDel = rad.slice(0, delad)
    const värde = rad.slice(delad + 1)
    const nyckel = nyckelDel.split(';')[0].toUpperCase()

    if (nyckel === 'SUMMARY') aktuell.titel = icsUnescape(värde).slice(0, 300)
    else if (nyckel === 'LOCATION') aktuell.plats = icsUnescape(värde).slice(0, 200)
    else if (nyckel === 'DESCRIPTION') aktuell.beskrivning = icsUnescape(värde).slice(0, 5000)
    else if (nyckel === 'RRULE') regel = värde
    else if (nyckel === 'EXDATE') {
      aktuell.undantag ??= []
      for (const del of värde.split(',')) {
        const t = tolkaIcsDatumTid(del, nyckelDel)
        if (t) aktuell.undantag.push(t.datum)
        else förenkla = true
      }
    } else if (nyckel === 'DTSTART') {
      if (värde.endsWith('Z') || (/;TZID=/i.test(nyckelDel) && !/;TZID="?Europe\/Stockholm"?$/i.test(nyckelDel))) förenkla = true
      const t = tolkaIcsDatumTid(värde, nyckelDel)
      if (!t) felTid = true
      if (t) { aktuell.startDatum = t.datum; aktuell.startTid = t.tid; aktuell.helaDagen = t.helDag }
    } else if (nyckel === 'DTEND') {
      const t = tolkaIcsDatumTid(värde, nyckelDel)
      if (!t) felTid = true
      if (t) {
        // Heldagshändelsers DTEND är exklusivt i iCalendar (dagen efter).
        aktuell.slutDatum = t.helDag ? icsDatumMinusEnDag(t.datum) : t.datum
        aktuell.slutTid = t.tid
      }
    }
  }
  return händelser
}

function icsDatumMinusEnDag(datumStr) {
  const [år, månad, dag] = datumStr.split('-').map(Number)
  const dt = new Date(Date.UTC(år, månad - 1, dag - 1))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

export async function importeraICS(dataDir, text, { skapadAv = null } = {}) {
  const tolkade = tolkaICS(text)
  let skapade = 0
  let förenklade = 0
  for (const h of tolkade.slice(0, 200)) {
    if (h.felTid) continue
    try {
      await skapaHändelse(dataDir, {
        titel: h.titel,
        upprepning: h.upprepning,
        undantag: h.undantag,
        helaDagen: Boolean(h.helaDagen),
        startDatum: h.startDatum,
        startTid: h.startTid,
        slutDatum: h.slutDatum || h.startDatum,
        slutTid: h.slutTid,
        plats: h.plats,
        beskrivning: h.beskrivning,
      }, { skapadAv })
      skapade += 1
      if (h.förenklad) förenklade += 1
    } catch (fel) {
      if (fel.status !== 400) throw fel
    }
  }
  return { skapade, förenklade, totalt: tolkade.length }
}

function icsEscape(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

function icsRad(etikett, värde) {
  if (!värde) return ''
  return `${etikett}:${icsEscape(värde)}\r\n`
}

function icsDatumPlusEnDag(datumStr) {
  const [år, månad, dag] = datumStr.split('-').map(Number)
  const dt = new Date(Date.UTC(år, månad - 1, dag + 1))
  return `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(dt.getUTCDate()).padStart(2, '0')}`
}

function icsStämpel() {
  return `${nuIso().replace(/[-:]/g, '').replace(/\.\d+/, '')}`
}

export function genereraICS(handelse) {
  if (!handelse) return ''
  let kort = 'BEGIN:VEVENT\r\n'
  kort += `UID:${handelse.id}@ting\r\n`
  kort += `DTSTAMP:${icsStämpel()}\r\n`
  if (handelse.helaDagen) {
    kort += `DTSTART;VALUE=DATE:${handelse.startDatum.replace(/-/g, '')}\r\n`
    kort += `DTEND;VALUE=DATE:${icsDatumPlusEnDag(handelse.slutDatum)}\r\n`
  } else {
    kort += `DTSTART:${handelse.startDatum.replace(/-/g, '')}T${(handelse.startTid ?? '09:00').replace(':', '')}00\r\n`
    kort += `DTEND:${handelse.slutDatum.replace(/-/g, '')}T${(handelse.slutTid ?? '10:00').replace(':', '')}00\r\n`
  }
  kort += icsRad('SUMMARY', handelse.titel)
  kort += icsRad('LOCATION', handelse.plats)
  kort += icsRad('DESCRIPTION', handelse.beskrivning)
  const rrule = icsRRule(handelse.upprepning, handelse.helaDagen)
  if (rrule) {
    kort += `RRULE:${rrule}\r\n`
    for (const datum of handelse.undantag ?? []) {
      const dag = datum.replace(/-/g, '')
      kort += handelse.helaDagen
        ? `EXDATE;VALUE=DATE:${dag}\r\n`
        : `EXDATE:${dag}T${handelse.startTid.replace(':', '')}00\r\n`
    }
  }
  kort += 'END:VEVENT\r\n'
  return kort.split('\r\n').map(vikRad).join('\r\n')
}

function vikRad(rad) {
  let ut = ''
  let längd = 0
  for (const tecken of rad) {
    const byte = Buffer.byteLength(tecken)
    if (längd + byte > 75) {
      ut += '\r\n '
      längd = 1
    }
    ut += tecken
    längd += byte
  }
  return ut
}

const ICS_FREKVENS = { dag: 'DAILY', vecka: 'WEEKLY', manad: 'MONTHLY', ar: 'YEARLY' }

function icsRRule(upprepning, heldag) {
  const frekvens = ICS_FREKVENS[upprepning?.typ]
  if (!frekvens) return ''
  let rad = `FREQ=${frekvens}`
  if (upprepning.intervall > 1) rad += `;INTERVAL=${upprepning.intervall}`
  if (upprepning.slutDatum) rad += `;UNTIL=${upprepning.slutDatum.replace(/-/g, '')}${heldag ? '' : 'T235959'}`
  return rad
}

export function genereraICSKatalog(handelser) {
  return 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//ting//kalender//SV\r\nCALSCALE:GREGORIAN\r\n' +
    handelser.map(genereraICS).join('') +
    'END:VCALENDAR\r\n'
}
