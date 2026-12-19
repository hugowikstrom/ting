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
    fodelsedag: saneraEnkelText(indata?.fodelsedag, 10),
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
    fodelsedag: saneraEnkelText(indata?.fodelsedag, 10),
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

async function epostUpptagen(dataDir, epost, { utomId = null } = {}) {
  const anvandare = await listaAnvandare(dataDir)
  const kontakter = await listaKontakter(dataDir)
  return [...anvandare, ...kontakter].some(
    (post) => post.epost === epost && post.id !== utomId,
  )
}

export async function skapaAnvandare(dataDir, indata) {
  return serialisera('personer-skapande', async () => {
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
  return serialisera(`anvandare:${id}`, async () => {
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
        ...befintlig,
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
  return serialisera(`anvandare:${id}`, async () => {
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
  return serialisera('personer-skapande', async () => {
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
  return serialisera(`kontakt:${id}`, async () => {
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
      { ...befintlig, ...indata, epost },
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
  return serialisera(`kontakt:${id}`, async () => {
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
  return serialisera(`kontakt:${id}`, async () => {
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
  const anvandare = typ === 'kontakt' ? [] : await listaAnvandare(dataDir)
  const kontakter = typ === 'anvandare' ? [] : await listaKontakter(dataDir)
  const alla = [
    ...anvandare.map(publikAnvandare),
    ...kontakter.map(publikKontakt),
  ]
  const träffar = alla.filter((post) => {
    if (grupp && (post.grupp ?? '') !== grupp) return false
    if (!text) return true
    return [post.namn, post.epost, post.foretag, post.titel]
      .some((varde) => String(varde ?? '').toLowerCase().includes(text))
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
  return String(värde).replace(/\\([\\;,n])/g, (_, c) => (c === 'n' ? '\n' : c))
}

// Delar ett strukturerat vCard-värde (N/ORG) på semikolon som INTE är
// bakstrecksescapade, och avkodar varje del för sig.
function delaVCardStruktur(värde) {
  const delar = []
  let aktuell = ''
  for (let i = 0; i < värde.length; i += 1) {
    if (värde[i] === '\\' && i + 1 < värde.length) {
      aktuell += värde[i] + värde[i + 1]
      i += 1
      continue
    }
    if (värde[i] === ';') {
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
      const nyckel = rad.slice(0, skilje).split(';')[0].toUpperCase().trim()
      const rå = rad.slice(skilje + 1).trim()
      if (nyckel === 'FN' && !post.namn) post.namn = vCardUnescape(rå)
      else if (nyckel === 'N' && !post.namn) {
        const [efter, för] = delaVCardStruktur(rå)
        post.namn = [för, efter].filter(Boolean).join(' ').trim()
      } else if (nyckel === 'EMAIL' && !post.epost) post.epost = vCardUnescape(rå)
      else if (nyckel === 'TEL' && !post.telefon) post.telefon = vCardUnescape(rå)
      else if (nyckel === 'ORG' && !post.foretag) post.foretag = delaVCardStruktur(rå)[0] ?? ''
      else if (nyckel === 'TITLE' && !post.titel) post.titel = vCardUnescape(rå)
    }
    return post
  }).filter((post) => post.namn || post.epost)
}

function tolkaCSVRad(rad) {
  const fält = []
  let aktuellt = ''
  let inomCitat = false
  for (let i = 0; i < rad.length; i++) {
    const tecken = rad[i]
    if (tecken === '"') {
      if (inomCitat && rad[i + 1] === '"') { aktuellt += '"'; i++ }
      else inomCitat = !inomCitat
    } else if (tecken === ',' && !inomCitat) {
      fält.push(aktuellt)
      aktuellt = ''
    } else {
      aktuellt += tecken
    }
  }
  fält.push(aktuellt)
  return fält.map((v) => v.trim())
}

function tolkaCSVText(text) {
  const rader = String(text ?? '').split(/\r?\n/).filter((rad) => rad.trim())
  if (!rader.length) return []
  const rubriker = tolkaCSVRad(rader[0]).map((r) => r.toLowerCase())
  const index = (namn) => rubriker.findIndex((r) => namn.includes(r))
  const iNamn = index(['namn', 'name'])
  const iEpost = index(['epost', 'e-post', 'email', 'mail'])
  const iTelefon = index(['telefon', 'phone', 'tel'])
  const iForetag = index(['företag', 'foretag', 'company', 'org'])
  return rader.slice(1).map((rad) => {
    const kol = tolkaCSVRad(rad)
    return {
      namn: iNamn >= 0 ? kol[iNamn] : '',
      epost: iEpost >= 0 ? kol[iEpost] : '',
      telefon: iTelefon >= 0 ? kol[iTelefon] : '',
      foretag: iForetag >= 0 ? kol[iForetag] : '',
    }
  }).filter((post) => post.namn || post.epost)
}

export function tolkaImportfil(text, filnamn = '') {
  return /\.vcf$/i.test(filnamn) || /BEGIN:VCARD/i.test(text)
    ? tolkaVCardText(text)
    : tolkaCSVText(text)
}

export async function importeraPersoner(dataDir, poster) {
  let skapade = 0
  const hoppade = []
  for (const rad of poster) {
    const namn = saneraEnkelText(rad.namn, 120)
    const epost = normaliseraEpost(rad.epost)
    if (!namn || !epost) {
      hoppade.push({ namn: rad.namn || '(utan namn)', orsak: 'saknar namn eller giltig e-post' })
      continue
    }
    if (await epostUpptagen(dataDir, epost)) {
      hoppade.push({ namn, orsak: 'e-postadressen finns redan' })
      continue
    }
    await skapaKontakt(dataDir, {
      namn,
      epost,
      telefon: rad.telefon ?? '',
      foretag: rad.foretag ?? '',
      titel: rad.titel ?? '',
    })
    skapade++
  }
  return { skapade, hoppade }
}
