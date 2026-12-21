import { filÄndrad } from './soksignal.mjs'
// Gemensam katalog för användare och externa kontakter. Användare är konton
// med lösenordshash; kontakter är personer utanför arbetsytan. Båda används av
// mail, kalender, uppgifter och Meet, och alla inloggade ser samma katalog.

import { rm } from 'node:fs/promises'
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
  const { vcard, ...fält } = kontakt
  const publik = {
    ...fält,
    initialer: initialer(kontakt.namn),
    farg: kontakt.farg || personfarg(kontakt.epost || kontakt.id),
  }
  // Exporten läser originalet, men låt inte foton följa varje söksvar.
  if (vcard) {
    Object.defineProperty(publik, 'vcard', { value: vcard })
    publik.harFoto = vcard.rader.some(rad => fältnamn(rad) === 'PHOTO')
  }
  return publik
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

function gruppnamn(post) {
  return [...new Set([post.grupp, ...(Array.isArray(post.etiketter) ? post.etiketter : [])]
    .map((namn) => saneraEnkelText(namn, 60)).filter(Boolean))]
}

// Tom sträng är en kontakt utan adress. Null anger en ogiltig adress.
function kontaktadress(värde) {
  if (värde == null || (typeof värde === 'string' && !värde.trim())) return ''
  return normaliseraEpost(värde)
}

function saneraKontakt(indata, { id, version, skapad, andrad, favorit }) {
  const grupp = saneraEnkelText(indata?.grupp, 60)
  const namn = saneraEnkelText(indata?.namn, 120)
  const epost = kontaktadress(indata?.epost)
  if (!namn) fel(400, 'Namn saknas')
  if (epost === null) fel(400, 'Ogiltig e-postadress')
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
    avdelning: saneraEnkelText(indata?.avdelning, 120),
    chefId: indata?.chefId || '',
    titel: saneraEnkelText(indata?.titel, 120),
    grupp,
    etiketter: gruppnamn(indata).filter(namn => namn !== grupp),
    projekt: saneraEnkelText(indata?.projekt, 60),
    agent: Boolean(indata?.agent),
    anteckning: saneraText(indata?.anteckning, 2000).trim(),
    farg: saneraFarg(indata?.farg, personfarg(epost || id)),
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

export async function listaKontakter(dataDir, { papperskorg = false } = {}) {
  const poster = await listaJson(kontaktMapp(dataDir))
  return poster
    .filter((post) => post.typ === 'kontakt' && giltigtId(post.id) && Boolean(post.borttagen) === papperskorg)
    .sort((a, b) => String(a.namn).localeCompare(String(b.namn), 'sv'))
}

export async function lasAnvandare(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(join(anvandarMapp(dataDir), `${id}.json`))
  return post?.typ === 'anvandare' ? post : null
}

export async function lasKontakt(dataDir, id, { papperskorg = false } = {}) {
  if (!giltigtId(id)) return null
  const post = await lasJson(join(kontaktMapp(dataDir), `${id}.json`))
  return post?.typ === 'kontakt' && Boolean(post.borttagen) === papperskorg ? post : null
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
  if (!epost) return false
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
        // Gruppen theoffice delas ut av inloggningen när adressen på en känd
        // domän har verifierats med en kod. Den får man därför inte sätta på
        // sig själv — bara admin ändrar grupper.
        grupper: ärAdmin ? indata?.grupper ?? befintlig.grupper : befintlig.grupper,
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

// Anropas inuti kontaktkön. Två samtidiga redigeringar får inte
// tillsammans skapa en cirkel. Även vilande länkar i papperskorgen räknas.
async function kontrolleraChef(dataDir, kontakt) {
  const sedda = new Set([kontakt.id])
  let id = kontakt.chefId
  while (id) {
    if (sedda.has(id)) fel(400, 'En person kan inte vara sin egen chef, direkt eller indirekt.')
    sedda.add(id)
    let chef = await lasKontakt(dataDir, id)
    if (id === kontakt.chefId) {
      if (!chef || !kontakt.foretag || chef.foretag?.toLowerCase() !== kontakt.foretag.toLowerCase()) {
        fel(400, 'Välj en chef på samma företag eller ta bort chefskopplingen.')
      }
    } else if (!chef) chef = await lasKontakt(dataDir, id, { papperskorg: true })
    id = chef?.chefId
  }
}

export async function skapaKontakt(dataDir, indata) {
  return serialisera(kontaktMapp(dataDir), async () => {
    const epost = kontaktadress(indata?.epost)
    if (epost === null) fel(400, 'Ogiltig e-postadress')
    if (await epostUpptagen(dataDir, epost)) fel(409, 'E-postadressen används redan')
    const nu = nuIso()
    const kontakt = saneraKontakt(indata, {
      id: skapaId(),
      version: 1,
      skapad: nu,
      andrad: nu,
      favorit: false,
    })
    await kontrolleraChef(dataDir, kontakt)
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
    const epost = kontaktadress(indata?.epost ?? befintlig.epost)
    if (epost === null) fel(400, 'Ogiltig e-postadress')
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
    // Låt en oförändrad koppling vila om chefen ligger i papperskorgen.
    if (uppdaterad.chefId !== befintlig.chefId || uppdaterad.foretag !== befintlig.foretag) {
      await kontrolleraChef(dataDir, uppdaterad)
    }
    if (befintlig.vcard) uppdaterad.vcard = befintlig.vcard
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

function kontrolleraVersion(post, version) {
  if (!post) fel(404, 'Kontakten finns inte')
  if (post.version !== version) fel(409, 'Kontakten har ändrats. Ladda om sidan och kontrollera uppgifterna.')
}

function iPapperskorg(post) {
  const nu = nuIso()
  return { ...post, borttagen: nu, andrad: nu, version: post.version + 1 }
}

export async function taBortKontakt(dataDir, id, version = null) {
  return serialisera(kontaktMapp(dataDir), async () => {
    const post = await lasKontakt(dataDir, id)
    if (!post) return false
    // Äldre klienter skickar inget versionsnummer.
    if (version !== null) kontrolleraVersion(post, Number(version))
    await skrivJson(join(kontaktMapp(dataDir), `${id}.json`), iPapperskorg(post))
    return true
  })
}

export async function hanteraPapperskorg(dataDir, id, version, radera) {
  return serialisera(kontaktMapp(dataDir), async () => {
    const post = await lasKontakt(dataDir, id, { papperskorg: true })
    kontrolleraVersion(post, version)
    const fil = join(kontaktMapp(dataDir), `${id}.json`)
    if (radera) {
      await rm(fil)
      filÄndrad(fil)
      return
    }
    if (await epostUpptagen(dataDir, post.epost)) fel(409, 'En annan person har samma e-postadress. Ändra den först.')
    delete post.borttagen
    await skrivJson(fil, { ...post, version: version + 1, andrad: nuIso() })
  })
}

// Behåll första kortets id och adress. Skriv avvikande värden i anteckningen
// så att också ett tredje nummer eller en äldre adress går att hitta.
function kombinera(a, b) {
  if (a.agent || b.agent) fel(400, 'Agentkontakter kan inte slås ihop.')
  const resultat = { ...a, favorit: a.favorit || b.favorit }
  const extra = []
  const fält = { namn: 'Namn', epost: 'E-post', adress: 'Adress', foretag: 'Företag', avdelning: 'Avdelning',
    titel: 'Titel', fodelsedag: 'Födelsedag', projekt: 'Projekt' }
  for (const [nyckel, etikett] of Object.entries(fält)) {
    if (!a[nyckel]) resultat[nyckel] = b[nyckel] || ''
    else if (b[nyckel] && a[nyckel] !== b[nyckel]) extra.push(`${etikett}: ${b[nyckel]}`)
  }
  const nummer = [...new Set([a.telefon, a.telefonExtra, b.telefon, b.telefonExtra].filter(Boolean))]
  resultat.telefon = nummer[0] ?? ''
  resultat.telefonExtra = nummer[1] ?? ''
  for (const tel of nummer.slice(2)) extra.push(`Telefon: ${tel}`)
  const grupper = [...new Set([...gruppnamn(a), ...gruppnamn(b)])]
  resultat.grupp = grupper.shift() || ''
  resultat.etiketter = grupper
  resultat.anteckning = [a.anteckning, b.anteckning, extra.join('\n')].filter(Boolean).join('\n\n')
  if (resultat.anteckning.length > 2000) fel(400, 'Anteckningen blir längre än 2 000 tecken. Korta den före sammanslagning.')
  return resultat
}

export async function slåIhopKontakter(dataDir, id, { andraId, version, andraVersion, bekräfta }) {
  return serialisera(kontaktMapp(dataDir), async () => {
    if (id === andraId) fel(400, 'Välj två olika kontakter.')
    const a = await lasKontakt(dataDir, id)
    const b = await lasKontakt(dataDir, andraId)
    kontrolleraVersion(a, version)
    kontrolleraVersion(b, andraVersion)
    const resultat = kombinera(a, b)
    if (bekräfta === true) {
      resultat.version++
      resultat.andrad = nuIso()
      // Skriv det sammanslagna kortet först. Vid avbrott finns båda kvar.
      const fil = join(kontaktMapp(dataDir), `${id}.json`)
      await skrivJson(fil, resultat)
      try {
        await skrivJson(join(kontaktMapp(dataDir), `${andraId}.json`), iPapperskorg(b))
      } catch (fel) {
        await skrivJson(fil, a)
        throw fel
      }
    }
    return resultat
  })
}

export async function lasPerson(dataDir, id) {
  const anvandare = await lasAnvandare(dataDir, id)
  if (anvandare) return publikAnvandare(anvandare)
  const kontakt = await lasKontakt(dataDir, id)
  return kontakt ? publikKontakt(kontakt) : null
}

// Samma villkor som jämförelsedialogen. Indexera före sidindelning och
// räkna inte ett kort som sin egen dubblett när numret finns två gånger.
function möjligaDubbletter(kontakter) {
  const första = new Map()
  const träffar = new Set()
  for (const p of kontakter) {
    if (p.agent) continue
    const nummer = [p.telefon, p.telefonExtra].map(t => String(t ?? '').replace(/\D/g, ''))
    for (const nyckel of ['namn:' + p.namn.toLowerCase(), ...nummer.filter(t => t.length >= 5)]) {
      const annan = första.get(nyckel)
      if (annan && annan !== p.id) {
        träffar.add(annan)
        träffar.add(p.id)
      }
      första.set(nyckel, p.id)
    }
  }
  return träffar
}

function avdelningsförslag(personer, text) {
  const grupper = new Map()
  for (const { id, typ, namn, epost, foretag = '', avdelning } of personer) {
    if (!avdelning?.toLowerCase().includes(text) || (!foretag && typ === 'kontakt')) continue
    const nyckel = JSON.stringify([typ, foretag.toLowerCase(), avdelning.toLowerCase()])
    if (!grupper.has(nyckel)) grupper.set(nyckel, { foretag, avdelning, medlemmar: [] })
    grupper.get(nyckel).medlemmar.push({ id, typ, namn, epost })
  }
  return [...grupper.values()].filter(g => g.medlemmar.length > 1).slice(0, 8)
}

export async function sökPersoner(dataDir, {
  q = '', typ = '', grupp = '', foretag = '', avdelningar = false, offset = 0, limit = 50,
} = {}) {
  const text = saneraEnkelText(q, 100).toLowerCase()
  const siffror = /^[\d\s()+-]+$/.test(text) ? text.replace(/\D/g, '') : ''
  const papperskorg = typ === 'papperskorg'
  const anvandare = typ === 'kontakt' || papperskorg ? [] : await listaAnvandare(dataDir)
  const kontakter = typ === 'anvandare' ? [] : await listaKontakter(dataDir, { papperskorg })
  const alla = [
    ...anvandare.map(publikAnvandare),
    ...kontakter.map(publikKontakt),
  ]
  // Företagsnamn jämförs utan hänsyn till versaler: "Nattviken AB" och
  // "nattviken ab" är samma arbetsplats i en importerad katalog.
  const söktFöretag = saneraEnkelText(foretag, 120).toLowerCase()
  const dubbletter = typ === 'dubbletter' ? möjligaDubbletter(kontakter) : null
  const träffar = alla.filter((post) => {
    if (dubbletter && !dubbletter.has(post.id)) return false
    if (söktFöretag && String(post.foretag ?? '').toLowerCase() !== söktFöretag) return false
    if (grupp && !gruppnamn(post).includes(grupp)) return false
    if (!text) return true
    if ([post.namn, post.epost, post.foretag, post.titel, post.avdelning, ...gruppnamn(post),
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
    ...(avdelningar && text && !papperskorg ? { avdelningar: avdelningsförslag(träffar, text) } : {}),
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

// Företagen i katalogen med antal personer på vart och ett, störst först.
// Stavningen som används av flest får representera företaget, så att en
// importerad katalog med "ACME ab" och "Acme AB" ändå visar ett namn.
export async function listaForetag(dataDir) {
  const personer = await listaAllaPersoner(dataDir)
  const samlade = new Map()
  for (const person of personer) {
    const namn = String(person.foretag ?? '').trim()
    if (!namn) continue
    const nyckel = namn.toLowerCase()
    const post = samlade.get(nyckel) ?? { namn, antal: 0, stavningar: new Map() }
    post.antal += 1
    post.stavningar.set(namn, (post.stavningar.get(namn) ?? 0) + 1)
    samlade.set(nyckel, post)
  }
  return [...samlade.values()]
    .map((post) => ({
      // Flest förekomster vinner. Står det lika väljs den stavning som
      // inleds med versal: "Nattviken AB" läser sig bättre än "nattviken ab".
      namn: [...post.stavningar.entries()].sort((a, b) => b[1] - a[1] ||
        Number(/^\p{Lu}/u.test(b[0])) - Number(/^\p{Lu}/u.test(a[0])) ||
        a[0].localeCompare(b[0], 'sv'))[0][0],
      antal: post.antal,
    }))
    .sort((a, b) => b.antal - a.antal || a.namn.localeCompare(b.namn, 'sv'))
}

export async function listaGrupper(dataDir) {
  const kontakter = await listaKontakter(dataDir)
  return [...new Set(kontakter.flatMap(gruppnamn))]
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

function fältnamn(rad) {
  return rad.split(/[;:]/, 1)[0].split('.').pop().toUpperCase()
}

// Vik vid 75 oktetter utan att dela ett UTF-8-tecken.
function vikRad(rad) {
  if (Buffer.byteLength(rad) <= 75) return rad
  let text = '', antal = 0
  for (const tecken of rad) {
    const längd = Buffer.byteLength(tecken)
    if (antal + längd > 75) {
      text += '\r\n '
      antal = 1
    }
    text += tecken
    antal += längd
  }
  return text
}

export function genereraVCard(person) {
  if (!person) return ''
  const nya = standardkort(person)
  let rader = nya
  if (person.vcard) {
    // Oredigerade fält behåller parametrar, ordning och eventuella extra
    // värden från avsändaren. Ersätt bara de fält ting faktiskt har ändrat.
    const { rader: original, standard } = person.vcard
    const ändrade = new Set([...nya, ...standard].filter(rad => !nya.includes(rad) || !standard.includes(rad)).map(fältnamn))
    if (ändrade.has('FN')) ändrade.add('N')
    const antal = new Map()
    rader = original.filter(rad => {
      const namn = fältnamn(rad)
      if (!ändrade.has(namn)) return true
      antal.set(namn, (antal.get(namn) ?? 0) + 1)
      if (namn === 'CATEGORIES' || namn === 'N') return false
      return antal.get(namn) > (namn === 'TEL' ? 2 : 1)
    })
    if (!rader.some(rad => fältnamn(rad) === 'VERSION')) rader.unshift('VERSION:3.0')
    // Primär adress och telefon ska fortsatt ligga före eventuella extra.
    rader.splice(1, 0, ...nya.filter(rad => ändrade.has(fältnamn(rad))))
  }
  return ['BEGIN:VCARD', ...rader.map(vikRad), 'END:VCARD', ''].join('\r\n')
}

function standardkort(person) {
  if (!person) return ''
  const namndelar = String(person.namn ?? '').trim().split(/\s+/)
  const efternamn = namndelar.length > 1 ? namndelar.pop() : ''
  const förnamn = namndelar.join(' ')
  let kort = 'VERSION:3.0\r\n'
  kort += vCardRad('FN', person.namn)
  kort += `N:${vCardEscape(efternamn)};${vCardEscape(förnamn)};;;\r\n`
  kort += vCardRad('EMAIL;TYPE=INTERNET', person.epost)
  kort += vCardRad('TEL', person.telefon)
  kort += vCardRad('TEL', person.telefonExtra)
  // ADR har sju delar; hela adressen ligger i gatudelen eftersom ting har
  // ett enda adressfält.
  if (person.adress) kort += `ADR:;;${vCardEscape(person.adress)};;;;\r\n`
  if (giltigFodelsedag(person.fodelsedag ?? '')) kort += `BDAY:${person.fodelsedag}\r\n`
  const kategorier = gruppnamn(person)
  if (kategorier.length) kort += `CATEGORIES:${kategorier.map(vCardEscape).join(',')}\r\n`
  kort += vCardRad('TITLE', person.titel)
  if (person.typ === 'kontakt' && person.avdelning) {
    kort += `ORG:${vCardEscape(person.foretag || '')};${vCardEscape(person.avdelning)}\r\n`
  } else kort += vCardRad('ORG', person.typ === 'kontakt' ? person.foretag : person.avdelning)
  kort += vCardRad('NOTE', person.anteckning)
  return kort.trimEnd().split('\r\n')
}

export function genereraVCardKatalog(personer) {
  return personer.map(genereraVCard).join('')
}

// Avfoldar fortsättningsrader (RFC 6350: en rad som börjar med blanksteg/tab
// hör ihop med föregående rad) innan korten tolkas till enkla fält-rader.
function tolkaVCardText(text) {
  const avfoldad = String(text ?? '').replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '')
  const kort = avfoldad.replace(/^\uFEFF/, '').split(/^BEGIN:VCARD[ \t]*\r?$/im).slice(1)
  return kort.map((block) => {
    const rader = block.split(/^END:VCARD[ \t]*\r?$/im, 1)[0].split(/\r?\n/)
      .filter(rad => /^[\w.-]+[;:]/.test(rad) && !/[\r\0]/.test(rad) && !['BEGIN', 'END'].includes(fältnamn(rad)))
    const post = { rader }
    let reservnamn
    for (const rad of rader) {
      const skilje = rad.indexOf(':')
      if (skilje < 0) continue
      // "item1.EMAIL" (Apple) och "EMAIL;TYPE=work" är båda EMAIL.
      const nyckel = rad.slice(0, skilje).split(';')[0].split('.').pop().toUpperCase().trim()
      const rå = rad.slice(skilje + 1).trim()
      if (nyckel === 'FN' && !post.namn) post.namn = vCardUnescape(rå)
      else if (nyckel === 'N' && !post.namn) {
        const [efter, för] = delaVCardStruktur(rå)
        reservnamn = [för, efter].filter(Boolean).join(' ').trim()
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
      } else if (nyckel === 'CATEGORIES') {
        const grupper = delaVCardStruktur(rå, ',')
        if (!post.grupp) post.grupp = grupper.shift()
        post.etiketter ??= []
        for (const grupp of grupper) post.etiketter.push(grupp)
      } else if (nyckel === 'NOTE' && !post.anteckning) post.anteckning = vCardUnescape(rå)
      else if (nyckel === 'ORG' && !post.foretag) {
        const [företag, avdelning] = delaVCardStruktur(rå)
        post.foretag = företag
        post.avdelning = avdelning ?? ''
      } else if (nyckel === 'TITLE' && !post.titel) post.titel = vCardUnescape(rå)
    }
    post.namn ||= reservnamn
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
    avdelning: index(['avdelning', 'department']),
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
export async function importeraPersoner(dataDir, poster, { förhandsgranska = false, påRad } = {}) {
  return serialisera(kontaktMapp(dataDir), async () => {
    const upptagna = new Set(
      [...await listaAnvandare(dataDir), ...await listaKontakter(dataDir)].map((post) => post.epost),
    )
    const nya = []
    let skapade = 0
    const hoppade = []
    for (const [index, rad] of poster.entries()) {
      const namn = saneraEnkelText(rad.namn, 120)
      const epost = kontaktadress(rad.epost)
      if (!namn || epost === null) {
        påRad?.(index, 'Ogiltig')
        hoppade.push({ namn: namn || '(utan namn)', orsak: !namn ? 'saknar namn' : 'ogiltig e-postadress' })
        continue
      }
      if (epost && upptagna.has(epost)) {
        påRad?.(index, 'Dubblett')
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
        avdelning: rad.avdelning,
        foretag: rad.foretag ?? '',
        titel: rad.titel ?? '',
        grupp: rad.grupp ?? '',
        etiketter: rad.etiketter,
        anteckning: rad.anteckning ?? '',
      }, { id: skapaId(), version: 1, skapad: nu, andrad: nu, favorit: false })
      if (rad.rader) kontakt.vcard = { rader: rad.rader, standard: standardkort(kontakt) }
      await skrivJson(join(kontaktMapp(dataDir), `${kontakt.id}.json`), kontakt)
      upptagna.add(epost)
      påRad?.(index, 'Importerad')
      skapade++
    }
    return förhandsgranska ? { nya, hoppade } : { skapade, hoppade }
  })
}
