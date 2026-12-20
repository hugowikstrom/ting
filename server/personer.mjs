// Gemensam katalog för användare och externa kontakter. Användare är konton
// med lösenordshash; kontakter är personer utanför arbetsytan. Båda används av
// mail, kalender, uppgifter och Meet, och alla inloggade ser samma katalog.

import { join } from 'node:path'
import {
  giltigtId,
  initialer,
  lasJson,
  listaJson,
  normaliseraEpost,
  nuIso,
  personfarg,
  saneraEnkelText,
  saneraFarg,
  saneraText,
  serialisera,
  skapaId,
  skrivJson,
} from './lagring.mjs'

const ROLLER = ['admin', 'medlem']

function fel(status, meddelande) {
  throw Object.assign(new Error(meddelande), { status })
}

// En födelsedag är tom eller ett verkligt datum som ÅÅÅÅ-MM-DD.
export function giltigFodelsedag(varde) {
  const träff = /^(\d{4})-(\d{2})-(\d{2})$/.exec(varde)
  if (!träff) return false
  const [år, månad, dag] = träff.slice(1).map(Number)
  const datum = new Date(Date.UTC(år, månad - 1, dag))
  return år >= 1000 && datum.getUTCFullYear() === år &&
    datum.getUTCMonth() === månad - 1 && datum.getUTCDate() === dag
}

function saneraFodelsedag(varde) {
  const text = saneraEnkelText(varde, 40)
  if (!text) return ''
  if (!giltigFodelsedag(text)) fel(400, 'Ogiltig födelsedag. Ange datumet som ÅÅÅÅ-MM-DD.')
  return text
}

// Äldre poster kan ha ett ogiltigt värde sparat. Det ska inte hindra att
// andra fält ändras, så det töms i stället för att ge fel.
function medGiltigFodelsedag(post) {
  return giltigFodelsedag(post?.fodelsedag ?? '') ? post : { ...post, fodelsedag: '' }
}

export function anvandarMapp(dataDir) {
  return join(dataDir, 'anvandare')
}

export function kontaktMapp(dataDir) {
  return join(dataDir, 'kontakter')
}

export function publikAnvandare(anvandare) {
  if (!anvandare) return null
  const { losenordHash, ...rest } = anvandare
  return {
    ...rest,
    initialer: initialer(rest.namn),
    farg: rest.farg || personfarg(rest.epost || rest.id),
  }
}

export function publikKontakt(kontakt) {
  if (!kontakt) return null
  return {
    ...kontakt,
    initialer: initialer(kontakt.namn),
    farg: kontakt.farg || personfarg(kontakt.epost || kontakt.id),
  }
}

export function publikPerson(person) {
  return person?.typ === 'kontakt' ? publikKontakt(person) : publikAnvandare(person)
}

function saneraAnvandare(indata, { id, version, skapad, andrad, losenordHash }) {
  const namn = saneraEnkelText(indata?.namn, 120)
  const epost = normaliseraEpost(indata?.epost)
  if (!namn) fel(400, 'Namn saknas')
  if (!epost) fel(400, 'Ogiltig e-postadress')
  if (typeof losenordHash !== 'string' || !losenordHash.startsWith('scrypt$')) {
    fel(400, 'Lösenordshash saknas')
  }
  return {
    id,
    typ: 'anvandare',
    namn,
    epost,
    titel: saneraEnkelText(indata?.titel, 120),
    avdelning: saneraEnkelText(indata?.avdelning, 120),
    telefon: saneraEnkelText(indata?.telefon, 40),
    telefonExtra: saneraEnkelText(indata?.telefonExtra, 40),
    adress: saneraEnkelText(indata?.adress, 200),
    fodelsedag: saneraFodelsedag(indata?.fodelsedag),
    farg: saneraFarg(indata?.farg, personfarg(epost)),
    roll: ROLLER.includes(indata?.roll) ? indata.roll : 'medlem',
    grupper: Array.isArray(indata?.grupper)
      ? [...new Set(indata.grupper.filter((g) => typeof g === 'string' && g))].slice(0, 20)
      : [],
    losenordHash,
    version,
    skapad,
    andrad,
  }
}

function saneraKontakt(indata, { id, version, skapad, andrad, favorit }) {
  const namn = saneraEnkelText(indata?.namn, 120)
  const epost = normaliseraEpost(indata?.epost)
  if (!namn) fel(400, 'Namn saknas')
  if (!epost) fel(400, 'Ogiltig e-postadress')
  return {
    id,
    typ: 'kontakt',
    namn,
    epost,
    telefon: saneraEnkelText(indata?.telefon, 40),
    telefonExtra: saneraEnkelText(indata?.telefonExtra, 40),
    adress: saneraEnkelText(indata?.adress, 200),
    fodelsedag: saneraFodelsedag(indata?.fodelsedag),
    foretag: saneraEnkelText(indata?.foretag, 120),
    titel: saneraEnkelText(indata?.titel, 120),
    grupp: saneraEnkelText(indata?.grupp, 60),
    projekt: saneraEnkelText(indata?.projekt, 60),
    agent: Boolean(indata?.agent),
    anteckning: saneraText(indata?.anteckning, 2000).trim(),
    farg: saneraFarg(indata?.farg, personfarg(epost)),
    favorit: Boolean(favorit),
    version,
    skapad,
    andrad,
  }
}

export async function listaAnvandare(dataDir) {
  const poster = await listaJson(anvandarMapp(dataDir))
  return poster
    .filter((post) => post.typ === 'anvandare' && giltigtId(post.id))
    .sort((a, b) => String(a.namn).localeCompare(String(b.namn), 'sv'))
}

export async function listaKontakter(dataDir) {
  const poster = await listaJson(kontaktMapp(dataDir))
  return poster
    .filter((post) => post.typ === 'kontakt' && giltigtId(post.id))
    .sort((a, b) => String(a.namn).localeCompare(String(b.namn), 'sv'))
}

export async function lasAnvandare(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(join(anvandarMapp(dataDir), `${id}.json`))
  return post?.typ === 'anvandare' ? post : null
}

export async function lasKontakt(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(join(kontaktMapp(dataDir), `${id}.json`))
  return post?.typ === 'kontakt' ? post : null
}

export async function hittaAnvandareViaEpost(dataDir, epost) {
  const normaliserad = normaliseraEpost(epost)
  if (!normaliserad) return null
  const alla = await listaAnvandare(dataDir)
  return alla.find((post) => post.epost === normaliserad) ?? null
}

// E-postadressen är unik i hela katalogen. Kontroll och skrivning måste
// därför gå i samma kö vid import, skapande och ändring av olika personer.
async function epostUpptagen(dataDir, epost, { utomId = null } = {}) {
  const anvandare = await listaAnvandare(dataDir)
  const kontakter = await listaKontakter(dataDir)
  return [...anvandare, ...kontakter].some(
    (post) => post.epost === epost && post.id !== utomId,
  )
}

export async function skapaAnvandare(dataDir, indata) {
  return serialisera(kontaktMapp(dataDir), async () => {
    const epost = normaliseraEpost(indata?.epost)
    if (!epost) fel(400, 'Ogiltig e-postadress')
    if (await epostUpptagen(dataDir, epost)) fel(409, 'E-postadressen används redan')
    const nu = nuIso()
    const anvandare = saneraAnvandare(indata, {
      id: skapaId(),
      version: 1,
      skapad: nu,
      andrad: nu,
      losenordHash: indata?.losenordHash,
    })
    await skrivJson(join(anvandarMapp(dataDir), `${anvandare.id}.json`), anvandare)
    return anvandare
  })
}

export async function sparaAnvandare(dataDir, id, indata, {
  ärAdmin = false,
  aktuellId = null,
} = {}) {
  if (!ärAdmin && aktuellId !== id) fel(403, 'Du får bara ändra dig själv')
  return serialisera(kontaktMapp(dataDir), async () => {
    const befintlig = await lasAnvandare(dataDir, id)
    if (!befintlig) fel(404, 'Användaren finns inte')
    if (!Number.isInteger(indata?.version) || indata.version !== befintlig.version) {
      const konflikt = Object.assign(new Error('Användaren har ändrats'), { status: 409 })
      konflikt.aktuell = publikAnvandare(befintlig)
      throw konflikt
    }
    const epost = normaliseraEpost(indata?.epost ?? befintlig.epost)
    if (!epost) fel(400, 'Ogiltig e-postadress')
    if (await epostUpptagen(dataDir, epost, { utomId: id })) {
      fel(409, 'E-postadressen används redan')
    }
    const uppdaterad = saneraAnvandare(
      {
        ...medGiltigFodelsedag(befintlig),
        ...indata,
        epost,
        roll: ärAdmin ? indata?.roll ?? befintlig.roll : befintlig.roll,
      },
      {
        id,
        version: befintlig.version + 1,
        skapad: befintlig.skapad,
        andrad: nuIso(),
        losenordHash: befintlig.losenordHash,
      },
    )
    await skrivJson(join(anvandarMapp(dataDir), `${id}.json`), uppdaterad)
    return uppdaterad
  })
}

export async function sättLosenordHash(dataDir, id, losenordHash) {
  if (typeof losenordHash !== 'string' || !losenordHash.startsWith('scrypt$')) {
    fel(400, 'Ogiltig lösenordshash')
  }
  return serialisera(kontaktMapp(dataDir), async () => {
    const befintlig = await lasAnvandare(dataDir, id)
    if (!befintlig) fel(404, 'Användaren finns inte')
    const uppdaterad = {
      ...befintlig,
      losenordHash,
      version: befintlig.version + 1,
      andrad: nuIso(),
    }
    await skrivJson(join(anvandarMapp(dataDir), `${id}.json`), uppdaterad)
    return uppdaterad
  })
}

export async function skapaKontakt(dataDir, indata) {
  return serialisera(kontaktMapp(dataDir), async () => {
    const epost = normaliseraEpost(indata?.epost)
    if (!epost) fel(400, 'Ogiltig e-postadress')
    if (await epostUpptagen(dataDir, epost)) fel(409, 'E-postadressen används redan')
    const nu = nuIso()
    const kontakt = saneraKontakt(indata, {
      id: skapaId(),
      version: 1,
      skapad: nu,
      andrad: nu,
      favorit: false,
    })
    await skrivJson(join(kontaktMapp(dataDir), `${kontakt.id}.json`), kontakt)
    return kontakt
  })
}

export async function sparaKontakt(dataDir, id, indata) {
  return serialisera(kontaktMapp(dataDir), async () => {
    const befintlig = await lasKontakt(dataDir, id)
    if (!befintlig) fel(404, 'Kontakten finns inte')
    if (!Number.isInteger(indata?.version) || indata.version !== befintlig.version) {
      const konflikt = Object.assign(new Error('Kontakten har ändrats'), { status: 409 })
      konflikt.aktuell = publikKontakt(befintlig)
      throw konflikt
    }
    const epost = normaliseraEpost(indata?.epost ?? befintlig.epost)
    if (!epost) fel(400, 'Ogiltig e-postadress')
    if (await epostUpptagen(dataDir, epost, { utomId: id })) {
      fel(409, 'E-postadressen används redan')
    }
    const uppdaterad = saneraKontakt(
      { ...medGiltigFodelsedag(befintlig), ...indata, epost },
      {
        id,
        version: befintlig.version + 1,
        skapad: befintlig.skapad,
        andrad: nuIso(),
        favorit: befintlig.favorit,
      },
    )
    await skrivJson(join(kontaktMapp(dataDir), `${id}.json`), uppdaterad)
    return uppdaterad
  })
}

export async function växlaFavorit(dataDir, id) {
  return serialisera(kontaktMapp(dataDir), async () => {
    const befintlig = await lasKontakt(dataDir, id)
    if (!befintlig) fel(404, 'Kontakten finns inte')
    const uppdaterad = {
      ...befintlig,
      favorit: !befintlig.favorit,
      version: befintlig.version + 1,
      andrad: nuIso(),
    }
    await skrivJson(join(kontaktMapp(dataDir), `${id}.json`), uppdaterad)
    return uppdaterad
  })
}

export async function taBortKontakt(dataDir, id) {
  return serialisera(kontaktMapp(dataDir), async () => {
    const befintlig = await lasKontakt(dataDir, id)
    if (!befintlig) return false
    const { rm } = await import('node:fs/promises')
    await rm(join(kontaktMapp(dataDir), `${id}.json`), { force: true })
    return true
  })
}

export async function lasPerson(dataDir, id) {
  const anvandare = await lasAnvandare(dataDir, id)
  if (anvandare) return publikAnvandare(anvandare)
  const kontakt = await lasKontakt(dataDir, id)
  return kontakt ? publikKontakt(kontakt) : null
}

export async function sökPersoner(dataDir, { q = '', typ = '', grupp = '', offset = 0, limit = 50 } = {}) {
  const text = saneraEnkelText(q, 100).toLowerCase()
  const siffror = /^[\d\s()+-]+$/.test(text) ? text.replace(/\D/g, '') : ''
  const anvandare = typ === 'kontakt' ? [] : await listaAnvandare(dataDir)
  const kontakter = typ === 'anvandare' ? [] : await listaKontakter(dataDir)
  const alla = [
    ...anvandare.map(publikAnvandare),
    ...kontakter.map(publikKontakt),
  ]
  const träffar = alla.filter((post) => {
    if (grupp && (post.grupp ?? '') !== grupp) return false
    if (!text) return true
    if ([post.namn, post.epost, post.foretag, post.titel, post.avdelning, post.grupp,
      post.telefon, post.telefonExtra, post.adress, post.anteckning]
      .some((varde) => String(varde ?? '').toLowerCase().includes(text))) return true
    // Telefonnummer hittas oavsett mellanslag och bindestreck.
    return siffror.length >= 3 && [post.telefon, post.telefonExtra]
      .some((varde) => String(varde ?? '').replace(/\D/g, '').includes(siffror))
  })
  träffar.sort((a, b) => {
    const favoritSkillnad = Number(Boolean(b.favorit)) - Number(Boolean(a.favorit))
    if (favoritSkillnad !== 0) return favoritSkillnad
    return String(a.namn ?? '').localeCompare(String(b.namn ?? ''), 'sv')
  })
  const säkerOffset = Math.max(0, Number(offset) || 0)
  const säkerLimit = Math.min(200, Math.max(1, Number(limit) || 50))
  const sida = träffar.slice(säkerOffset, säkerOffset + säkerLimit)
  return {
    personer: sida,
    totalt: träffar.length,
    harFler: säkerOffset + säkerLimit < träffar.length,
  }
}

// Hela katalogen utan sidindelning, för export.
export async function listaAllaPersoner(dataDir) {
  const [anvandare, kontakter] = await Promise.all([listaAnvandare(dataDir), listaKontakter(dataDir)])
  return [...anvandare.map(publikAnvandare), ...kontakter.map(publikKontakt)]
    .sort((a, b) => String(a.namn ?? '').localeCompare(String(b.namn ?? ''), 'sv'))
}

const DYGN = 24 * 60 * 60 * 1000

// Födelsedagar de närmaste dagarna, räknat från `idag` (ÅÅÅÅ-MM-DD, annars
// serverns datum). Den som är född 29 februari firas 28 februari när året
// inte är skottår.
export async function kommandeFodelsedagar(dataDir, { idag = '', dagar = 30 } = {}) {
  const start = giltigFodelsedag(idag) ? idag : new Date().toLocaleDateString('sv-SE')
  const [år, månad, dag] = start.split('-').map(Number)
  const nu = Date.UTC(år, månad - 1, dag)
  const fönster = Math.min(366, Math.max(1, Math.floor(Number(dagar)) || 30))
  const poster = []
  for (const person of await listaAllaPersoner(dataDir)) {
    if (!giltigFodelsedag(person.fodelsedag ?? '')) continue
    const [fött, m, d] = person.fodelsedag.split('-').map(Number)
    for (const firas of [år, år + 1]) {
      const skott = new Date(Date.UTC(firas, 1, 29)).getUTCMonth() === 1
      const tid = Date.UTC(firas, m - 1, m === 2 && d === 29 && !skott ? 28 : d)
      const dagarKvar = Math.round((tid - nu) / DYGN)
      if (dagarKvar < 0) continue
      if (dagarKvar <= fönster && firas >= fött) {
        poster.push({
          person,
          datum: new Date(tid).toISOString().slice(0, 10),
          dagarKvar,
          fyller: firas - fött,
        })
      }
      break
    }
  }
  return poster.sort((a, b) => a.dagarKvar - b.dagarKvar ||
    String(a.person.namn).localeCompare(String(b.person.namn), 'sv'))
}

export async function listaGrupper(dataDir) {
  const kontakter = await listaKontakter(dataDir)
  return [...new Set(kontakter.map((post) => post.grupp).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'sv'))
}

// vCard TEXT-värden kräver enligt RFC 6350 att bakstreck, semikolon,
// kommatecken och radbrytning bakstrecksescapas — annars kan ett fält som
// själv innehåller ett semikolon (t.ex. ett företagsnamn) feltolkas som
// flera strukturerade komponenter vid återimport.
function vCardEscape(värde) {
  return String(värde)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

function vCardUnescape(värde) {
  return String(värde).replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c))
}

// Delar ett strukturerat vCard-värde (N/ORG) på semikolon som INTE är
// bakstrecksescapade, och avkodar varje del för sig.
function delaVCardStruktur(värde, skilje = ';') {
  const delar = []
  let aktuell = ''
  for (let i = 0; i < värde.length; i += 1) {
    if (värde[i] === '\\' && i + 1 < värde.length) {
      aktuell += värde[i] + värde[i + 1]
      i += 1
      continue
    }
    if (värde[i] === skilje) {
      delar.push(vCardUnescape(aktuell))
      aktuell = ''
      continue
    }
    aktuell += värde[i]
  }
  delar.push(vCardUnescape(aktuell))
  return delar
}

function vCardRad(etikett, värde) {
  if (!värde) return ''
  return `${etikett}:${vCardEscape(värde)}\r\n`
}

export function genereraVCard(person) {
  if (!person) return ''
  const namndelar = String(person.namn ?? '').trim().split(/\s+/)
  const efternamn = namndelar.length > 1 ? namndelar.pop() : ''
  const förnamn = namndelar.join(' ')
  let kort = 'BEGIN:VCARD\r\nVERSION:3.0\r\n'
  kort += vCardRad('FN', person.namn)
  kort += `N:${vCardEscape(efternamn)};${vCardEscape(förnamn)};;;\r\n`
  kort += vCardRad('EMAIL;TYPE=INTERNET', person.epost)
  kort += vCardRad('TEL', person.telefon)
  kort += vCardRad('TEL', person.telefonExtra)
  // ADR har sju delar; hela adressen ligger i gatudelen eftersom ting har
  // ett enda adressfält.
  if (person.adress) kort += `ADR:;;${vCardEscape(person.adress)};;;;\r\n`
  if (giltigFodelsedag(person.fodelsedag ?? '')) kort += `BDAY:${person.fodelsedag}\r\n`
  kort += vCardRad('CATEGORIES', person.grupp)
  kort += vCardRad('TITLE', person.titel)
  kort += vCardRad('ORG', person.typ === 'kontakt' ? person.foretag : person.avdelning)
  kort += vCardRad('NOTE', person.anteckning)
  kort += 'END:VCARD\r\n'
  return kort
}

export function genereraVCardKatalog(personer) {
  return personer.map(genereraVCard).join('')
}

// Avfoldar fortsättningsrader (RFC 6350: en rad som börjar med blanksteg/tab
// hör ihop med föregående rad) innan korten tolkas till enkla fält-rader.
function tolkaVCardText(text) {
  const avfoldad = String(text ?? '').replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '')
  const kort = avfoldad.split(/BEGIN:VCARD/i).slice(1)
  return kort.map((block) => {
    const rader = block.split(/\r?\n/)
    const post = {}
    for (const rad of rader) {
      const skilje = rad.indexOf(':')
      if (skilje < 0) continue
      // "item1.EMAIL" (Apple) och "EMAIL;TYPE=work" är båda EMAIL.
      const nyckel = rad.slice(0, skilje).split(';')[0].split('.').pop().toUpperCase().trim()
      const rå = rad.slice(skilje + 1).trim()
      if (nyckel === 'FN' && !post.namn) post.namn = vCardUnescape(rå)
      else if (nyckel === 'N' && !post.namn) {
        const [efter, för] = delaVCardStruktur(rå)
        post.namn = [för, efter].filter(Boolean).join(' ').trim()
      } else if (nyckel === 'EMAIL' && !post.epost) post.epost = vCardUnescape(rå)
      else if (nyckel === 'TEL' && !post.telefon) post.telefon = vCardUnescape(rå)
      else if (nyckel === 'TEL' && !post.telefonExtra) post.telefonExtra = vCardUnescape(rå)
      else if (nyckel === 'ADR' && !post.adress) {
        const [box, extra, gata, ort, region, postnummer, land] = delaVCardStruktur(rå)
        post.adress = [box, extra, gata, [postnummer, ort].filter(Boolean).join(' '), region, land]
          .map((del) => String(del ?? '').trim()).filter(Boolean).join(', ')
      } else if (nyckel === 'BDAY' && !post.fodelsedag) {
        const träff = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(rå)
        if (träff) post.fodelsedag = `${träff[1]}-${träff[2]}-${träff[3]}`
      } else if (nyckel === 'CATEGORIES' && !post.grupp) post.grupp = delaVCardStruktur(rå, ',')[0] ?? ''
      else if (nyckel === 'NOTE' && !post.anteckning) post.anteckning = vCardUnescape(rå)
      else if (nyckel === 'ORG' && !post.foretag) post.foretag = delaVCardStruktur(rå)[0] ?? ''
      else if (nyckel === 'TITLE' && !post.titel) post.titel = vCardUnescape(rå)
    }
    return post
  }).filter((post) => post.namn || post.epost)
}

function tolkaCSVRad(rad, skilje = ',') {
  const fält = []
  let aktuellt = ''
  let inomCitat = false
  for (let i = 0; i < rad.length; i++) {
    const tecken = rad[i]
    if (tecken === '"') {
      if (inomCitat && rad[i + 1] === '"') { aktuellt += '"'; i++ }
      else inomCitat = !inomCitat
    } else if (tecken === skilje && !inomCitat) {
      fält.push(aktuellt)
      aktuellt = ''
    } else {
      aktuellt += tecken
    }
  }
  fält.push(aktuellt)
  return fält.map((v) => v.trim())
}

// Kalkylprogram med svenska inställningar sparar ofta med semikolon, andra
// med tabb. Det tecken som förekommer oftast i rubrikraden gäller.
function csvSkilje(rubrikrad) {
  const utanCitat = rubrikrad.replace(/"[^"]*"/g, '')
  const antal = (tecken) => utanCitat.split(tecken).length - 1
  return [',', ';', '\t'].reduce((bäst, tecken) => (antal(tecken) > antal(bäst) ? tecken : bäst))
}

// En radbrytning i t.ex. en citerad anteckning hör till samma kontakt.
// Dubbla citattecken växlar läge två gånger och påverkar inte gränsen.
function csvPoster(text) {
  const källa = String(text ?? '').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')
  const poster = []
  let citerat = false
  let start = 0
  for (let i = 0; i < källa.length; i++) {
    if (källa[i] === '"') citerat = !citerat
    if (källa[i] === '\n' && !citerat) {
      poster.push(källa.slice(start, i))
      start = i + 1
    }
  }
  if (citerat) fel(400, 'CSV-filen har ett oavslutat citat.')
  poster.push(källa.slice(start))
  return poster.filter((rad) => rad.trim())
}

function tolkaCSVText(text) {
  const rader = csvPoster(text)
  if (!rader.length) return []
  const skilje = csvSkilje(rader[0])
  const rubriker = tolkaCSVRad(rader[0], skilje).map((r) => r.toLowerCase())
  const index = (namn) => rubriker.findIndex((r) => namn.includes(r))
  const kolumner = {
    namn: index(['namn', 'name', 'full name', 'display name', 'visningsnamn']),
    fornamn: index(['förnamn', 'fornamn', 'first name', 'given name']),
    efternamn: index(['efternamn', 'last name', 'family name']),
    epost: index(['epost', 'e-post', 'email', 'e-mail', 'mail', 'e-postadress', 'e-mail address', 'e-mail 1 - value']),
    telefon: index(['telefon', 'phone', 'tel', 'mobil', 'mobile phone', 'phone 1 - value']),
    telefonExtra: index(['telefon (extra)', 'telefon extra', 'telefonextra', 'phone 2 - value']),
    foretag: index(['företag', 'foretag', 'company', 'org', 'organization', 'organization name']),
    titel: index(['titel', 'title', 'job title', 'organization title']),
    grupp: index(['grupp', 'group', 'kategori', 'categories', 'labels']),
    adress: index(['adress', 'address']),
    fodelsedag: index(['födelsedag', 'fodelsedag', 'birthday']),
    anteckning: index(['anteckning', 'anteckningar', 'notes', 'note']),
  }
  return rader.slice(1).map((rad) => {
    const kol = tolkaCSVRad(rad, skilje)
    const post = {}
    for (const [fält, i] of Object.entries(kolumner)) post[fält] = i >= 0 ? kol[i] ?? '' : ''
    if (!post.namn) post.namn = [post.fornamn, post.efternamn].filter(Boolean).join(' ')
    return post
  }).filter((post) => post.namn || post.epost)
}

export function tolkaImportfil(text, filnamn = '') {
  return /\.vcf$/i.test(filnamn) || /BEGIN:VCARD/i.test(text)
    ? tolkaVCardText(text)
    : tolkaCSVText(text)
}

// Hela importen körs i samma kö som övrigt skapande. Upptagna adresser läses
// en gång i stället för en gång per rad, så att stora filer går fort.
export async function importeraPersoner(dataDir, poster, { förhandsgranska = false } = {}) {
  return serialisera(kontaktMapp(dataDir), async () => {
    const upptagna = new Set(
      [...await listaAnvandare(dataDir), ...await listaKontakter(dataDir)].map((post) => post.epost),
    )
    const nya = []
    let skapade = 0
    const hoppade = []
    for (const rad of poster) {
      const namn = saneraEnkelText(rad.namn, 120)
      const epost = normaliseraEpost(rad.epost)
      if (!namn || !epost) {
        hoppade.push({ namn: namn || '(utan namn)', orsak: 'saknar namn eller giltig e-post' })
        continue
      }
      if (upptagna.has(epost)) {
        hoppade.push({ namn, orsak: 'e-postadressen finns redan' })
        continue
      }
      if (förhandsgranska) {
        nya.push({ namn, epost })
        upptagna.add(epost)
        continue
      }
      const nu = nuIso()
      const kontakt = saneraKontakt({
        namn,
        epost,
        telefon: rad.telefon ?? '',
        telefonExtra: rad.telefonExtra ?? '',
        adress: rad.adress ?? '',
        // En födelsedag som inte går att tolka ska inte stoppa hela raden.
        fodelsedag: giltigFodelsedag(rad.fodelsedag ?? '') ? rad.fodelsedag : '',
        foretag: rad.foretag ?? '',
        titel: rad.titel ?? '',
        grupp: rad.grupp ?? '',
        anteckning: rad.anteckning ?? '',
      }, { id: skapaId(), version: 1, skapad: nu, andrad: nu, favorit: false })
      await skrivJson(join(kontaktMapp(dataDir), `${kontakt.id}.json`), kontakt)
      upptagna.add(epost)
      skapade++
    }
    return förhandsgranska ? { nya, hoppade } : { skapade, hoppade }
  })
}
