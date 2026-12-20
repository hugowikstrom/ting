// Mail: en lokal, gemensam postlåda. Inget skickas ut och inget hämtas in;
// "skickat" är bara en mapp. Meddelandena lagras som JSON-filer och trådar
// räknas fram ur trad-fältet.

import { htmlTillText } from './mail-text.mjs'
export { htmlTillText }
import { hämtaIndex, registrera, iOmgångar, sökvillkor } from './mail-index.mjs'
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
import { lasPerson, publikAnvandare } from './personer.mjs'

const MAPPAR = ['inkorg', 'skickat', 'utkast', 'skrap', 'skam']
// Kanalen säger varifrån ett meddelande kom och vart ett svar ska gå. Allt
// landar i samma inkorg; 'epost' är standard och det enda som fanns förut.
const KANALER = [
  'epost', 'webbchatt', 'sms', 'whatsapp', 'messenger',
  'instagram', 'telegram', 'linkedin', 'x', 'annan',
]
const LEVERANSER = ['lokal', 'skickad', 'misslyckad']
const MAX_ETIKETTER = 20
// Så länge efter sändningen kan avsändaren ta tillbaka brevet till utkast.
export const ÅNGRA_SÄNDNING_MS = 30_000
const MAX_SCHEMA_MS = 366 * 24 * 60 * 60 * 1000
const MAX_MALLAR = 100

function fel(status, meddelande) {
  throw Object.assign(new Error(meddelande), { status })
}

// Brevtexten lagras som HTML (se web/kontor/html-sanitering.js). Det som
// kommer in som ren text — från en kanal eller snabbsvarets textruta — kodas
// därför, annars försvinner allt mellan < och > när brevet visas.
export function textTillHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export function mailMapp(dataDir) {
  return join(dataDir, 'mail')
}

function personSnapshot(person) {
  if (!person) return null
  return {
    id: person.id,
    typ: person.typ,
    namn: person.namn,
    epost: person.epost,
    initialer: person.initialer ?? initialer(person.namn),
    farg: person.farg ?? personfarg(person.epost || person.id),
  }
}

export async function lösMottagare(dataDir, lista) {
  if (!Array.isArray(lista)) return []
  const ut = []
  const sedda = new Set()
  for (const post of lista.slice(0, 50)) {
    // En sträng kan vara antingen ett person-id eller en e-postadress.
    const id = typeof post === 'string'
      ? (giltigtId(post) ? post : null)
      : post?.id
    const person = id && giltigtId(id) ? await lasPerson(dataDir, id) : null
    if (person) {
      if (!person.epost) fel(400, 'Kontakten saknar e-postadress')
      if (sedda.has(person.epost)) continue
      sedda.add(person.epost)
      ut.push(personSnapshot(person))
      continue
    }
    const epost = normaliseraEpost(typeof post === 'string' ? post : post?.epost)
    if (!epost || sedda.has(epost)) continue
    sedda.add(epost)
    const namn = saneraEnkelText(typeof post === 'string' ? epost : post?.namn, 120) || epost
    ut.push({
      id: null,
      typ: 'epost',
      namn,
      epost,
      initialer: initialer(namn),
      farg: personfarg(epost),
    })
  }
  return ut
}

// En extern motpart i en chatt- eller social kanal har ofta bara ett namn
// eller ett handtag (@lisa, ett telefonnummer) och ingen e-postadress.
export function externPerson(indata) {
  const namn = saneraEnkelText(indata?.namn, 120)
  const epost = normaliseraEpost(indata?.epost) ?? ''
  const handtag = saneraEnkelText(indata?.handtag, 120)
  const visning = namn || handtag || epost
  if (!visning) return null
  return {
    id: null,
    typ: 'extern',
    namn: visning,
    epost,
    handtag,
    initialer: initialer(visning),
    farg: personfarg(epost || handtag || visning),
  }
}

function saneraEtiketter(lista) {
  if (!Array.isArray(lista)) return []
  return [...new Set(lista
    .map((etikett) => saneraEnkelText(etikett, 40))
    .filter(Boolean))]
    .slice(0, MAX_ETIKETTER)
}

const MAX_BILAGOR = 10

// Bilagor är länkar till Drive-objekt, inte binärdata i meddelandet - klienten
// har redan läst namn/mime/storlek från Drive-listan när filen valdes, så vi
// sparar en sanerad ögonblicksbild snarare än att slå upp objektet igen här.
function saneraBilagor(lista) {
  if (!Array.isArray(lista)) return []
  const sedda = new Set()
  const ut = []
  for (const post of lista) {
    if (!giltigtId(post?.id) || sedda.has(post.id)) continue
    sedda.add(post.id)
    ut.push({
      id: post.id,
      namn: saneraEnkelText(post?.namn, 200) || 'Fil',
      mime: typeof post?.mime === 'string' ? post.mime.slice(0, 100) : '',
      storlek: Number.isFinite(post?.storlek) ? Math.max(0, Math.trunc(post.storlek)) : 0,
    })
    if (ut.length >= MAX_BILAGOR) break
  }
  return ut
}

function etikettFärgerFil(dataDir) {
  return join(dataDir, 'mail-etikettfarger.json')
}

export async function etikettFärger(dataDir) {
  const data = await lasJson(etikettFärgerFil(dataDir), {})
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
}

export async function sättEtikettFärg(dataDir, namn, farg) {
  const etikettNamn = saneraEnkelText(namn, 40)
  if (!etikettNamn) fel(400, 'Ogiltig etikett')
  return serialisera('mail-etikettfarger', async () => {
    const färger = await etikettFärger(dataDir)
    const sanerad = saneraFarg(farg, null)
    const nya = { ...färger }
    if (sanerad) nya[etikettNamn] = sanerad
    else delete nya[etikettNamn]
    await skrivJson(etikettFärgerFil(dataDir), nya)
    return nya
  })
}

function filterReglerFil(dataDir) {
  return join(dataDir, 'mail-filterregler.json')
}

export async function filterRegler(dataDir) {
  const data = await lasJson(filterReglerFil(dataDir), [])
  return Array.isArray(data) ? data : []
}

function saneraFilterRegel(indata) {
  const avsändareInnehåller = saneraEnkelText(indata?.avsändareInnehåller, 120).toLowerCase()
  const etikett = saneraEnkelText(indata?.etikett, 40)
  const ämneInnehåller = saneraEnkelText(indata?.ämneInnehåller, 120).toLowerCase()
  const stjarna = indata?.stjarna === true
  if (!(avsändareInnehåller || ämneInnehåller) || !(etikett || stjarna)) {
    fel(400, 'Ange avsändare eller ämne och välj etikett eller stjärna.')
  }
  return { id: skapaId(), avsändareInnehåller, ämneInnehåller, etikett, stjarna }
}

export async function läggTillFilterRegel(dataDir, indata) {
  const regel = saneraFilterRegel(indata)
  return serialisera('mail-filterregler', async () => {
    const regler = await filterRegler(dataDir)
    const nya = [...regler, regel]
    await skrivJson(filterReglerFil(dataDir), nya)
    return nya
  })
}

export async function taBortFilterRegel(dataDir, id) {
  return serialisera('mail-filterregler', async () => {
    const regler = await filterRegler(dataDir)
    const nya = regler.filter((r) => r.id !== id)
    await skrivJson(filterReglerFil(dataDir), nya)
    return nya
  })
}

// --- Mallar: färdiga brevtexter som hela kontoret delar ----------------

function mallFil(dataDir) {
  return join(dataDir, 'mail-mallar.json')
}

export async function listaMallar(dataDir) {
  const data = await lasJson(mallFil(dataDir), [])
  return (Array.isArray(data) ? data : [])
    .filter((post) => post && typeof post.id === 'string' && typeof post.namn === 'string')
    .sort((a, b) => a.namn.localeCompare(b.namn, 'sv'))
}

function saneraMall(indata) {
  const namn = saneraEnkelText(indata?.namn, 80)
  // Texten är HTML och saneras av läsaren varje gång den visas.
  const text = saneraText(indata?.text, 20_000).trim()
  if (!namn) fel(400, 'Mallen behöver ett namn')
  if (!htmlTillText(text).trim()) fel(400, 'Mallen behöver en text')
  return { namn, amne: saneraEnkelText(indata?.amne, 300), text }
}

function upptagetMallnamn(mallar, namn, utomId = null) {
  return mallar.some((post) => post.id !== utomId && post.namn.toLowerCase() === namn.toLowerCase())
}

export async function sparaMall(dataDir, id, indata) {
  const mall = saneraMall(indata)
  return serialisera('mail-mallar', async () => {
    const mallar = await listaMallar(dataDir)
    if (id && !mallar.some((post) => post.id === id)) fel(404, 'Mallen finns inte')
    if (upptagetMallnamn(mallar, mall.namn, id)) fel(409, 'Det finns redan en mall med det namnet')
    if (!id && mallar.length >= MAX_MALLAR) fel(400, `Högst ${MAX_MALLAR} mallar`)
    const nya = id
      ? mallar.map((post) => (post.id === id ? { ...post, ...mall, andrad: nuIso() } : post))
      : [...mallar, { id: skapaId(), ...mall, andrad: nuIso() }]
    await skrivJson(mallFil(dataDir), nya)
    return listaMallar(dataDir)
  })
}

export async function taBortMall(dataDir, id) {
  return serialisera('mail-mallar', async () => {
    const mallar = (await listaMallar(dataDir)).filter((post) => post.id !== id)
    await skrivJson(mallFil(dataDir), mallar)
    return mallar
  })
}

async function tillämpaFilterRegler(dataDir, meddelande) {
  const regler = await filterRegler(dataDir)
  if (!regler.length) return meddelande
  const avsändare = `${meddelande.fran?.namn ?? ''} ${meddelande.fran?.epost ?? ''}`.toLowerCase()
  const nyaEtiketter = new Set(meddelande.etiketter ?? [])
  const ämne = meddelande.amne.toLowerCase()
  let stjarna = meddelande.stjarna
  for (const regel of regler) {
    if (!avsändare.includes(regel.avsändareInnehåller) || !ämne.includes(regel.ämneInnehåller ?? '')) continue
    if (regel.etikett) nyaEtiketter.add(regel.etikett)
    if (regel.stjarna) stjarna = true
  }
  return { ...meddelande, stjarna, etiketter: [...nyaEtiketter] }
}

function ämneFör(amne, parent, typ) {
  let text = saneraEnkelText(amne, 300) || parent?.amne || '(Inget ämne)'
  if (typ === 'svar' && !/^re:/i.test(text)) text = `Re: ${text}`
  if (typ === 'vidarebefordran' && !/^fwd:/i.test(text)) text = `Fwd: ${text}`
  return text
}

function giltigTid(varde) {
  return typeof varde === 'string' && !Number.isNaN(Date.parse(varde))
}

function saneraMeddelande(indata, {
  id,
  version,
  skapad,
  andrad,
  skapadAv = null,
  fran = null,
  till = [],
  kopia = [],
  trad = null,
  svarTill = null,
}) {
  const amne = saneraEnkelText(indata?.amne, 300) || '(Inget ämne)'
  const mapp = MAPPAR.includes(indata?.mapp) ? indata.mapp : 'utkast'
  const datum = typeof indata?.datum === 'string' && !Number.isNaN(Date.parse(indata.datum))
    ? new Date(indata.datum).toISOString()
    : nuIso()
  return {
    id,
    typ: 'meddelande',
    trad: trad ?? id,
    svarTill: svarTill ?? null,
    amne,
    fran: fran ?? null,
    till,
    kopia,
    text: saneraText(indata?.text, 100_000),
    mapp,
    etiketter: saneraEtiketter(indata?.etiketter),
    bilagor: saneraBilagor(indata?.bilagor),
    las: indata?.las === true,
    stjarna: indata?.stjarna === true,
    arkiverad: indata?.arkiverad === true,
    datum,
    kanal: KANALER.includes(indata?.kanal) ? indata.kanal : 'epost',
    ...(saneraEnkelText(indata?.externTrad, 200) ? { externTrad: saneraEnkelText(indata.externTrad, 200) } : {}),
    ...(saneraEnkelText(indata?.externId, 200) ? { externId: saneraEnkelText(indata.externId, 200) } : {}),
    ...(indata?.autosvar === true ? { autosvar: true } : {}),
    ...(LEVERANSER.includes(indata?.leverans) ? { leverans: indata.leverans } : {}),
    ...(mapp === 'utkast' && giltigTid(indata?.skickas) ? { skickas: new Date(indata.skickas).toISOString() } : {}),
    skapadAv,
    version,
    skapad,
    andrad,
    ...(typeof indata?.tidigareMapp === 'string' && MAPPAR.includes(indata.tidigareMapp)
      ? { tidigareMapp: indata.tidigareMapp }
      : {}),
  }
}

// Läser alla brev utan att skicka de schemalagda. Används inne i låset.
async function läsAlla(dataDir) {
  return (await listaJson(mailMapp(dataDir)))
    .filter((post) => post.typ === 'meddelande' && giltigtId(post.id))
}

function förfallen(post, nu) {
  return post.mapp === 'utkast' && giltigTid(post.skickas) && Date.parse(post.skickas) <= nu.getTime()
}

// Schemalagda brev skickas när någon nästa gång läser postlådan efter att
// tiden har gått. Postlådan är lokal, så ingen märker skillnaden mot en
// klocka på servern, och inget kan gå i väg medan servern står still.
export async function listaMeddelanden(dataDir, { nu = () => new Date() } = {}) {
  return ändraPostlåda(async () => {
    await aktuelltIndex(dataDir, nu())
    return läsAlla(dataDir)
  })
}

async function aktuelltIndex(dataDir, tid = new Date()) {
  const index = await hämtaIndex(mailMapp(dataDir))
  for (const rad of index.prepare('SELECT huvud FROM brev WHERE planerat=1').all()) {
    const huvud = JSON.parse(rad.huvud)
    if (!förfallen(huvud, tid)) continue
    const post = await lasMeddelande(dataDir, huvud.id)
    if (!post || !förfallen(post, tid)) continue
    const skickat = await tillämpaFilterRegler(dataDir, {
      ...post,
      mapp: 'skickat',
      las: true,
      datum: new Date(post.skickas).toISOString(),
      version: post.version + 1,
      andrad: nuIso(),
    })
    delete skickat.skickas
    await skrivMeddelande(dataDir, skickat)
  }
  return index
}

export async function lasMeddelande(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(join(mailMapp(dataDir), `${id}.json`))
  return post?.typ === 'meddelande' ? post : null
}

// En trådåtgärd kan skriva om vilket brev som helst i tråden. Lås samma
// postlåda från läsning till skrivning även vid ändring av enstaka brev.
function ändraPostlåda(åtgärd) {
  // Ett aktivt index per process. Även vid byte av datakatalog måste
  // föregående anrop få läsa färdigt innan databasen stängs.
  return serialisera('mail:index', åtgärd)
}

async function skrivMeddelande(dataDir, meddelande) {
  await skrivJson(join(mailMapp(dataDir), `${meddelande.id}.json`), meddelande)
  await registrera(mailMapp(dataDir), meddelande.id, meddelande)
}

export async function skapaMeddelande(dataDir, indata, { anvandare = null } = {}) {
  const typ = indata?.typ === 'svar' || indata?.typ === 'vidarebefordran'
    ? indata.typ
    : null
  let parent = null
  if (indata?.svarTill) {
    parent = await lasMeddelande(dataDir, indata.svarTill)
    if (!parent) fel(400, 'Svarsmeddelandet finns inte')
  }
  const till = await lösMottagare(dataDir, indata?.till)
  const kopia = await lösMottagare(dataDir, indata?.kopia)
  return ändraPostlåda(async () => {
    const nu = nuIso()
    const id = skapaId()
    const trad = typ === 'svar' && parent ? parent.trad : id
    const meddelande = saneraMeddelande(
      {
        ...indata,
        amne: ämneFör(indata?.amne, parent, typ),
        mapp: indata?.mapp ?? 'utkast',
        las: indata?.las === true,
        datum: indata?.mapp === 'skickat' ? nu : indata?.datum,
      },
      {
        id,
        version: 1,
        skapad: nu,
        andrad: nu,
        skapadAv: anvandare?.id ?? null,
        fran: anvandare ? personSnapshot(anvandare) : null,
        till,
        kopia,
        trad,
        svarTill: parent?.id ?? null,
      },
    )
    await skrivMeddelande(dataDir, meddelande)
    return meddelande
  })
}

const MÄRKNINGSFÄLT = ['las', 'stjarna', 'etiketter', 'arkiverad']
const UTKASTFÄLT = [...MÄRKNINGSFÄLT, 'amne', 'text', 'bilagor']

export async function sparaMeddelande(dataDir, id, indata, { anvandare = null } = {}) {
  return ändraPostlåda(async () => {
    const befintlig = await lasMeddelande(dataDir, id)
    if (!befintlig) fel(404, 'Meddelandet finns inte')
    if (!Number.isInteger(indata?.version) || indata.version !== befintlig.version) {
      const konflikt = Object.assign(new Error('Meddelandet har ändrats'), { status: 409 })
      konflikt.aktuell = befintlig
      throw konflikt
    }
    // Bara ett utkast får skrivas om. På ett skickat eller mottaget brev kan
    // man ändra märkningen, aldrig innehållet, mottagarna eller mappen.
    const ärUtkast = befintlig.mapp === 'utkast'
    const ändringar = {}
    for (const fält of ärUtkast ? UTKASTFÄLT : MÄRKNINGSFÄLT) {
      if (indata?.[fält] !== undefined) ändringar[fält] = indata[fält]
    }
    const till = !ärUtkast || indata?.till === undefined
      ? befintlig.till
      : await lösMottagare(dataDir, indata.till)
    const kopia = !ärUtkast || indata?.kopia === undefined
      ? befintlig.kopia
      : await lösMottagare(dataDir, indata.kopia)
    const meddelande = saneraMeddelande(
      // En ändring av ett schemalagt brev avbryter schemat.
      { ...befintlig, ...ändringar, skickas: undefined },
      {
        id,
        version: befintlig.version + 1,
        skapad: befintlig.skapad,
        andrad: nuIso(),
        skapadAv: befintlig.skapadAv,
        fran: befintlig.fran ?? (anvandare ? personSnapshot(anvandare) : null),
        till,
        kopia,
        trad: befintlig.trad,
        svarTill: befintlig.svarTill,
      },
    )
    await skrivMeddelande(dataDir, meddelande)
    return meddelande
  })
}

export async function skickaMeddelande(dataDir, id, {
  version,
  anvandare = null,
  skickas = undefined,
  nu = () => new Date(),
} = {}) {
  const nuTid = nu()
  if (skickas !== undefined && skickas !== null) {
    if (!giltigTid(skickas)) fel(400, 'Ogiltig tid för sändningen')
    const om = Date.parse(skickas) - nuTid.getTime()
    if (om <= 0) fel(400, 'Välj en tid som ligger framåt')
    if (om > MAX_SCHEMA_MS) fel(400, 'Välj en tid inom ett år')
  }
  return ändraPostlåda(async () => {
    const befintlig = await lasMeddelande(dataDir, id)
    if (!befintlig) fel(404, 'Meddelandet finns inte')
    if (!Number.isInteger(version) || version !== befintlig.version) {
      const konflikt = Object.assign(new Error('Meddelandet har ändrats'), { status: 409 })
      konflikt.aktuell = befintlig
      throw konflikt
    }
    if (befintlig.mapp !== 'utkast') fel(409, 'Bara ett utkast kan skickas')
    if (!befintlig.till.length && !befintlig.kopia.length) {
      fel(400, 'Meddelandet saknar mottagare')
    }
    const fran = anvandare ? personSnapshot(anvandare) : befintlig.fran
    if (skickas) {
      const planerat = {
        ...befintlig,
        fran,
        skickas: new Date(skickas).toISOString(),
        version: befintlig.version + 1,
        andrad: nuIso(),
      }
      await skrivMeddelande(dataDir, planerat)
      return planerat
    }
    const meddelande = await tillämpaFilterRegler(dataDir, {
      ...befintlig,
      mapp: 'skickat',
      las: true,
      datum: nuTid.toISOString(),
      fran,
      version: befintlig.version + 1,
      andrad: nuIso(),
    })
    delete meddelande.skickas
    await skrivMeddelande(dataDir, meddelande)
    return meddelande
  })
}

// Tar tillbaka ett nyss skickat brev till utkast, eller avbryter ett schema.
// Postlådan är lokal, så ett återtaget brev är verkligen borta ur Skickat.
export async function ångraSändning(dataDir, id, { version, anvandare = null, nu = () => new Date() } = {}) {
  return ändraPostlåda(async () => {
    const befintlig = await lasMeddelande(dataDir, id)
    if (!befintlig) fel(404, 'Meddelandet finns inte')
    const schemalagt = befintlig.mapp === 'utkast' && befintlig.skickas
    if (!schemalagt && befintlig.mapp !== 'skickat') fel(409, 'Brevet är inte skickat')
    if (!schemalagt && befintlig.skapadAv !== (anvandare?.id ?? null)) {
      fel(403, 'Bara avsändaren kan ångra sändningen')
    }
    if (!Number.isInteger(version) || version !== befintlig.version) {
      const konflikt = Object.assign(new Error('Meddelandet har ändrats'), { status: 409 })
      konflikt.aktuell = befintlig
      throw konflikt
    }
    if (!schemalagt && (befintlig.leverans || befintlig.autosvar ||
        nu().getTime() - Date.parse(befintlig.datum) > ÅNGRA_SÄNDNING_MS)) {
      fel(409, 'Sändningen kan inte längre ångras')
    }
    const utkast = { ...befintlig, mapp: 'utkast', version: befintlig.version + 1, andrad: nuIso() }
    delete utkast.skickas
    await skrivMeddelande(dataDir, utkast)
    return utkast
  })
}

// Stjärnan i listan gäller tråden: på märker det senaste brevet, av tar bort
// märkningen från alla brev i tråden.
export async function stjärnaTråd(dataDir, trad, på) {
  return ändraPostlåda(async () => {
    const meddelanden = await lasTrådILås(dataDir, trad)
    const nu = nuIso()
    const senaste = meddelanden[meddelanden.length - 1]
    const ut = []
    for (const post of meddelanden) {
      const ska = på ? (post.stjarna || post.id === senaste.id) : false
      if (Boolean(post.stjarna) === ska) {
        ut.push(post)
        continue
      }
      const uppdaterad = { ...post, stjarna: ska, version: post.version + 1, andrad: nu }
      await skrivMeddelande(dataDir, uppdaterad)
      ut.push(uppdaterad)
    }
    return ut
  })
}

function sammanfattaTråd(sorterade, text) {
  const senaste = sorterade[sorterade.length - 1]
  const etiketter = [...new Set(sorterade.flatMap((post) => post.etiketter ?? []))]
  const deltagare = []
  const sedda = new Set()
  for (const post of sorterade) {
    for (const person of [post.fran, ...(post.till ?? []), ...(post.kopia ?? [])].filter(Boolean)) {
      if (!person.epost || sedda.has(person.epost)) continue
      sedda.add(person.epost)
      deltagare.push(person)
    }
  }
  return {
    trad: senaste.trad,
    amne: senaste.amne,
    senaste: senaste.datum,
    senasteId: senaste.id,
    senasteMapp: senaste.mapp,
    fran: senaste.fran,
    antal: sorterade.length,
    oläst: sorterade.filter((post) => !post.las).length,
    kanal: senaste.kanal ?? 'epost',
    väntarSvar: senaste.mapp === 'inkorg',
    autosvar: senaste.autosvar === true,
    stjarna: sorterade.some((post) => post.stjarna),
    arkiverad: senaste.arkiverad === true,
    // text kan innehålla saniterad rik-text-HTML (se web/kontor/html-sanitering.js)
    // sedan rik textformatering lades till i composern — tagg-strippning sker
    // FÖRE avkortning (annars kan en avhuggen tagg lämna kvar en lös "<b").
    // Resultatet visas bara som textContent, aldrig innerHTML.
    snippet: saneraText(htmlTillText(text).replace(/\s+/g, ' ').trim(), 160).trim(),
    ...(senaste.skickas && senaste.mapp === 'utkast' ? { skickas: senaste.skickas } : {}),
    etiketter,
    deltagare: deltagare.slice(0, 10),
  }
}

export async function sökBrev(dataDir, stammar, sedan, gräns) {
  return ändraPostlåda(async () => {
    const db = await aktuelltIndex(dataDir)
    const parametrar = []
    const villkor = sökvillkor(stammar, parametrar)
    return db.prepare(`
      SELECT json_extract(huvud,'$.amne') AS titel, sok.text, trad, id
      FROM sok JOIN brev ON brev.rowid=sok.rowid
      WHERE ${villkor} AND mapp NOT IN ('skrap','skam') AND datum >= ?
      ORDER BY datum DESC, id DESC LIMIT ?
    `).all(...parametrar, sedan, gräns)
  })
}

// Tolkar sökoperatorer (från:/ämne:/är:oläst/har:stjärna/har:bilaga/etikett:) ur en
// fritextfråga, t.ex. "från:anna är:oläst etikett:jobb rapport" → fritext
// "rapport" + strukturerade filter.
function tolkaSökfråga(rå) {
  const fråga = { fritext: [], från: null, ämne: null, oläst: false, stjärna: false, bilaga: false, etikett: null }
  for (const token of rå.split(/\s+/).filter(Boolean)) {
    const matchning = token.match(/^([a-zåäö]+):(.+)$/i)
    const nyckel = matchning?.[1]?.toLowerCase()
    const värde = matchning?.[2]?.toLowerCase()
    if (nyckel === 'från' || nyckel === 'fran') fråga.från = värde
    else if (nyckel === 'ämne' || nyckel === 'amne') fråga.ämne = värde
    else if (nyckel === 'är' || nyckel === 'ar') fråga.oläst ||= värde === 'oläst' || värde === 'olast'
    else if (nyckel === 'har' && värde === 'bilaga') fråga.bilaga = true
    else if (nyckel === 'har') fråga.stjärna ||= värde === 'stjärna' || värde === 'stjarna'
    else if (nyckel === 'etikett' || nyckel === 'label') fråga.etikett = värde
    else fråga.fritext.push(token)
  }
  return fråga
}

export async function listaTrådar(dataDir, val = {}) {
  return ändraPostlåda(async () => {
    const index = await aktuelltIndex(dataDir, val.nu?.())
    const { limit, offset = 0, efter, nu, ...filter } = val
    const { sida, totalt, början } = väljTrådar(index, filter, limit, offset, efter)
    const sammanfattningar = new Map()
    await iOmgångar(sida, async rad => {
      const senaste = await lasMeddelande(dataDir, rad.senaste.id)
      if (!senaste) fel(409, 'Postlådan har ändrats. Läs in igen.')
      sammanfattningar.set(rad, sammanfattaTråd(rad.valda, senaste.text))
    })
    const resultat = sida.map(rad => sammanfattningar.get(rad))
    if (!limit) return resultat
    const harFler = början + sida.length < totalt
    return { tradar: resultat, totalt, harFler, efter: harFler ? sida.at(-1).markör : null }
  })
}

function väljTrådar(db, {
  mapp = 'inkorg',
  q = '',
  etikett = '',
  kanal = '',
  fil = '',
  start = '',
  slut = '',
}, limit, offset, efter) {
  const filnamn = saneraEnkelText(fil, 200).toLowerCase()
  if ((start && !Number.isFinite(Date.parse(start))) || (slut && !Number.isFinite(Date.parse(slut)))) {
    fel(400, 'Ogiltigt datum')
  }
  const från = start ? new Date(start).toISOString() : ''
  const till = slut ? new Date(slut).toISOString() : ''
  if (från && till && från >= till) fel(400, 'Kontrollera datumintervallet')
  const sökfråga = tolkaSökfråga(saneraEnkelText(q, 200).normalize().toLowerCase())
  const fritext = sökfråga.fritext
  // Filtren prövas mot hela tråden. Bara mappens brev ska sedan
  // räknas upp i sammanfattningen, även när ett svar gav träffen.
  const parametrar = []
  const filter = []
  function tråd(villkor, ...värden) {
    filter.push('trad IN (SELECT trad FROM brev WHERE ' + villkor + ')')
    parametrar.push(...värden)
  }
  if (fritext.length) tråd('rowid IN (SELECT rowid FROM sok WHERE ' + sökvillkor(fritext, parametrar) + ')')
  if (filnamn || från || till) {
    tråd(`datum >= ? AND datum < ? AND (? = '' OR EXISTS (
      SELECT 1 FROM json_each(huvud,'$.bilagor') WHERE instr(gemen(json_extract(value,'$.namn')), ?) > 0
    ))`, från, till || 'z', filnamn, filnamn)
  }
  if (kanal) tråd('kanal=?', kanal)
  if (sökfråga.från) tråd(`instr(gemen(json_extract(huvud,'$.fran.epost')), ?) > 0 OR
    instr(gemen(json_extract(huvud,'$.fran.namn')), ?) > 0`, sökfråga.från, sökfråga.från)
  if (sökfråga.ämne) tråd("instr(gemen(json_extract(huvud,'$.amne')), ?) > 0", sökfråga.ämne)
  if (sökfråga.bilaga) tråd("json_array_length(huvud,'$.bilagor') > 0")
  if (sökfråga.oläst) tråd('olast=1')
  if (sökfråga.stjärna) tråd('stjarna=1')
  const behövdEtikett = etikett || sökfråga.etikett
  if (behövdEtikett) tråd('EXISTS (SELECT 1 FROM json_each(etiketter) WHERE gemen(value)=?)', behövdEtikett.toLowerCase())

  const vanliga = "mapp NOT IN ('skrap','skam')"
  let vy = vanliga
  if (mapp === 'stjarna') vy = vanliga + ' AND stjarna=1'
  else if (mapp === 'inkorg') vy = "mapp='inkorg' AND arkiv=0"
  else if (mapp === 'arkiv') {
    // Samma senaste brev som avgör om arkiveraTråd tar ut tråden.
    filter.push(`trad IN (SELECT trad FROM (
      SELECT trad, arkiv, row_number() OVER (PARTITION BY trad ORDER BY datum DESC, id DESC) AS plats FROM brev
    ) WHERE plats=1 AND arkiv=1)`)
  } else if (mapp === 'planerat') vy = 'planerat=1'
  else if (mapp === 'utkast') vy = "mapp='utkast' AND planerat=0"
  else if (mapp === 'skickat') vy = "mapp='skickat'"
  else if (mapp === 'skam') vy = "mapp='skam'"
  else if (mapp === 'skrap') vy = "mapp='skrap'"

  // Sortering och sidgräns sker i indexet. Hämta endast de valda
  // trådarnas huvuden och läs originaltext för ett brev per rad.
  const villkor = [vy, ...filter].join(' AND ')
  const rader = db.prepare(`
    WITH grupper AS MATERIALIZED (
      SELECT trad, max(datum) || '/' || trad AS markor FROM brev WHERE ${villkor} GROUP BY trad
    ), antal AS (
      SELECT count(*) AS totalt, count(*) FILTER (WHERE markor >= ?) AS före FROM grupper
    ), valda AS (
      SELECT * FROM grupper WHERE markor < ? ORDER BY markor DESC LIMIT ? OFFSET ?
    )
    SELECT * FROM antal LEFT JOIN valda ON true ORDER BY markor DESC
  `).all(...parametrar, efter || null, efter || 'z', limit ?? -1, efter ? 0 : offset)
  const { totalt, före } = rader[0]
  const början = efter ? före : offset
  if (!rader[0].trad) return { sida: [], totalt, början }
  const läs = db.prepare('SELECT huvud FROM brev WHERE trad=? AND ' + vy)
  const sida = rader.map(rad => {
    const valda = läs.all(rad.trad).map(brev => JSON.parse(brev.huvud)).sort(jämförBrev)
    return { valda, senaste: valda.at(-1), markör: rad.markor }
  })
  return { sida, totalt, början }
}

function jämförBrev(a, b) {
  return a.datum.localeCompare(b.datum) || a.id.localeCompare(b.id)
}

function sorteraTråd(alla, trad) {
  const meddelanden = alla.filter((post) => post.trad === trad)
  if (!meddelanden.length) fel(404, 'Tråden finns inte')
  return meddelanden.sort(jämförBrev)
}

export async function lasTråd(dataDir, trad) {
  return ändraPostlåda(async () => läsGrupp(dataDir, await aktuelltIndex(dataDir), trad))
}

// Inne i låset: utan att skicka schemalagda brev (det tar samma lås).
async function lasTrådILås(dataDir, trad) {
  return läsGrupp(dataDir, await hämtaIndex(mailMapp(dataDir)), trad)
}

async function läsGrupp(dataDir, index, trad) {
  const brev = []
  for (const { id } of index.prepare('SELECT id FROM brev WHERE trad=?').all(trad)) {
    const post = await lasMeddelande(dataDir, id)
    if (post) brev.push(post)
  }
  return sorteraTråd(brev, trad)
}

export async function markeraTrådLäst(dataDir, trad) {
  return ändraPostlåda(async () => {
    const meddelanden = await lasTrådILås(dataDir, trad)
    const nu = nuIso()
    const ut = []
    for (const post of meddelanden) {
      if (!post.las) {
        const uppdaterad = { ...post, las: true, version: post.version + 1, andrad: nu }
        await skrivMeddelande(dataDir, uppdaterad)
        ut.push(uppdaterad)
      } else {
        ut.push(post)
      }
    }
    return ut
  })
}

// Markerar bara det senaste meddelandet oläst (likt Gmail) - hela tråden ska
// inte bli oläst igen bara för att man vill komma tillbaka till den senare.
export async function markeraTrådOläst(dataDir, trad) {
  return ändraPostlåda(async () => {
    const meddelanden = await lasTrådILås(dataDir, trad)
    const senaste = meddelanden[meddelanden.length - 1]
    if (!senaste || !senaste.las) return meddelanden
    const uppdaterad = { ...senaste, las: false, version: senaste.version + 1, andrad: nuIso() }
    await skrivMeddelande(dataDir, uppdaterad)
    return meddelanden.map((post) => (post.id === senaste.id ? uppdaterad : post))
  })
}

// Växlar arkiverad-status för hela tråden (Gmails arkivbeteende: döljs från
// Inkorg men finns kvar i "Alla mail", till skillnad från papperskorgen).
export async function arkiveraTråd(dataDir, trad) {
  return ändraPostlåda(async () => {
    const meddelanden = await lasTrådILås(dataDir, trad)
    const senaste = meddelanden[meddelanden.length - 1]
    const nyttVärde = !senaste?.arkiverad
    const nu = nuIso()
    const ut = []
    for (const post of meddelanden) {
      if (post.arkiverad === nyttVärde) {
        ut.push(post)
        continue
      }
      const uppdaterad = { ...post, arkiverad: nyttVärde, version: post.version + 1, andrad: nu }
      await skrivMeddelande(dataDir, uppdaterad)
      ut.push(uppdaterad)
    }
    return ut
  })
}

export async function stjärnaMeddelande(dataDir, id) {
  return ändraPostlåda(async () => {
    const befintlig = await lasMeddelande(dataDir, id)
    if (!befintlig) fel(404, 'Meddelandet finns inte')
    const uppdaterad = {
      ...befintlig,
      stjarna: !befintlig.stjarna,
      version: befintlig.version + 1,
      andrad: nuIso(),
    }
    await skrivMeddelande(dataDir, uppdaterad)
    return uppdaterad
  })
}

export async function flyttaTråd(dataDir, trad, mapp) {
  if (!MAPPAR.includes(mapp)) fel(400, 'Ogiltig mapp')
  return ändraPostlåda(async () => {
    const meddelanden = await lasTrådILås(dataDir, trad)
    const nu = nuIso()
    const ut = []
    for (const post of meddelanden) {
      const tillSkräp = mapp === 'skrap' || mapp === 'skam'
      const uppdaterad = {
        ...post,
        mapp,
        ...(tillSkräp && !['skrap', 'skam'].includes(post.mapp)
          ? { tidigareMapp: post.mapp }
          : {}),
        ...(!tillSkräp ? { tidigareMapp: undefined } : {}),
        version: post.version + 1,
        andrad: nu,
      }
      if (uppdaterad.tidigareMapp === undefined) delete uppdaterad.tidigareMapp
      await skrivMeddelande(dataDir, uppdaterad)
      ut.push(uppdaterad)
    }
    return ut
  })
}

export async function återställTråd(dataDir, trad) {
  return ändraPostlåda(async () => {
    const meddelanden = await lasTrådILås(dataDir, trad)
    const nu = nuIso()
    const ut = []
    for (const post of meddelanden) {
      if (!['skrap', 'skam'].includes(post.mapp)) {
        ut.push(post)
        continue
      }
      const uppdaterad = {
        ...post,
        mapp: MAPPAR.includes(post.tidigareMapp) ? post.tidigareMapp : 'inkorg',
        version: post.version + 1,
        andrad: nu,
      }
      delete uppdaterad.tidigareMapp
      await skrivMeddelande(dataDir, uppdaterad)
      ut.push(uppdaterad)
    }
    return ut
  })
}

export async function mailÖversikt(dataDir) {
  return ändraPostlåda(async () => {
    const db = await aktuelltIndex(dataDir)
    const etiketter = db.prepare('SELECT DISTINCT value FROM brev, json_each(etiketter)')
      .all().map(rad => rad.value).sort((a, b) => a.localeCompare(b, 'sv'))
    const kanaler = {}
    for (const { kanal, totalt, olast } of db.prepare(`
      SELECT kanal, count(*) AS totalt, sum(olast) AS olast FROM brev
      WHERE mapp='inkorg' AND arkiv=0 GROUP BY kanal
    `).all()) kanaler[kanal] = { totalt, olast }
    const antal = db.prepare(`
      SELECT count(*) FILTER (WHERE mapp='inkorg' AND arkiv=0 AND olast=1) AS inkorg,
             count(*) FILTER (WHERE mapp='utkast' AND planerat=0) AS utkast,
             count(*) FILTER (WHERE planerat=1) AS planerat,
             count(*) FILTER (WHERE stjarna=1 AND mapp NOT IN ('skrap','skam')) AS stjarna,
             count(*) FILTER (WHERE mapp='skickat') AS skickat,
             count(*) FILTER (WHERE mapp='skrap') AS skrap,
             count(*) FILTER (WHERE mapp='skam') AS skam
      FROM brev
    `).get()
    return { kanaler, etikettFarger: await etikettFärger(dataDir), antal: { ...antal }, etiketter }
  })
}

// Tar emot ett meddelande utifrån (chatt, sociala medier, sms, e-post via en
// brygga). Samma motpart i samma kanal fortsätter i samma tråd, så en
// chattkonversation blir en tråd och inte hundra.
export async function taEmotMeddelande(dataDir, indata, { importdatum, importbrev } = {}) {
  const kanal = KANALER.includes(indata?.kanal) ? indata.kanal : 'annan'
  const fran = externPerson(indata?.fran)
  if (!fran) fel(400, 'Avsändare saknas (fran.namn, fran.handtag eller fran.epost)')
  const text = textTillHtml(saneraText(indata?.text, 100_000).trim())
  if (!text) fel(400, 'Meddelandet saknar text')
  const externTrad = saneraEnkelText(indata?.externTrad, 200)
  const externId = saneraEnkelText(indata?.externId, 200)
  return ändraPostlåda(async () => {
    const db = await hämtaIndex(mailMapp(dataDir))
    // Webhookar skickar ofta om samma händelse — då ska inget dubbleras.
    if (externId) {
      const dubblett = db.prepare("SELECT id FROM brev WHERE kanal=? AND json_extract(huvud,'$.externId')=? LIMIT 1").get(kanal, externId)
      if (dubblett) return { meddelande: await lasMeddelande(dataDir, dubblett.id), dubblett: true }
    }
    const nyckel = (person) => person?.handtag || person?.epost || ''
    let föregående = null
    let svarTill = null
    if (importbrev) {
      // Sök även efter roten bland äldre importer utan externTrad och
      // bland svar som kom före originalet i postfilen.
      const rad = db.prepare(`
        SELECT huvud FROM brev WHERE kanal='epost' AND mapp NOT IN ('skrap','skam')
        AND (json_extract(huvud,'$.externId') IN (?,?) OR json_extract(huvud,'$.externTrad') IN (?,?))
        ORDER BY json_extract(huvud,'$.externId')=? DESC LIMIT 1
      `).get(importbrev.förälderId ?? null, externTrad, externTrad, externId, importbrev.förälderId ?? null)
      if (rad) {
        föregående = JSON.parse(rad.huvud)
        if (importbrev.förälderId && föregående.externId === importbrev.förälderId) svarTill = föregående.id
      }
    } else if (externTrad || (kanal !== 'epost' && nyckel(fran))) {
      const sammaKanal = db.prepare(`
        SELECT huvud FROM brev WHERE kanal=? AND mapp NOT IN ('skrap','skam') ORDER BY datum DESC
      `)
      for (const { huvud } of sammaKanal.iterate(kanal)) {
        const post = JSON.parse(huvud)
        if (externTrad ? post.externTrad === externTrad :
          nyckel(post.fran) === nyckel(fran) || (post.till ?? []).some(person => nyckel(person) === nyckel(fran))) {
          föregående = post
          break
        }
      }
    }
    const nu = nuIso()
    const id = skapaId()
    const meddelande = await tillämpaFilterRegler(dataDir, saneraMeddelande({
      datum: importdatum,
      bilagor: importbrev?.bilagor,
      amne: saneraEnkelText(indata?.amne, 300) || föregående?.amne || (kanal === 'epost' ? '(Inget ämne)' : `Samtal med ${fran.namn}`),
      text,
      mapp: 'inkorg',
      las: false,
      kanal,
      externTrad: externTrad || föregående?.externTrad,
      externId,
      etiketter: indata?.etiketter,
    }, {
      id,
      version: 1,
      skapad: nu,
      andrad: nu,
      fran,
      trad: föregående?.trad ?? id,
      svarTill,
      till: await lösMottagare(dataDir, importbrev?.till),
      kopia: await lösMottagare(dataDir, importbrev?.kopia),
    }))
    await skrivMeddelande(dataDir, meddelande)
    return { meddelande, dubblett: false }
  })
}

// Snabbsvar direkt i tråden: svaret går till den som senast skrev till oss,
// i samma kanal. Till skillnad från skapa+skicka kräver det ingen
// e-postadress hos motparten — ett chatthandtag räcker.
export async function svaraPåTråd(dataDir, trad, { text, anvandare = null, autosvar = false } = {}) {
  const sanerad = textTillHtml(saneraText(text, 100_000).trim())
  if (!sanerad) fel(400, 'Svaret saknar text')
  return ändraPostlåda(async () => {
    const meddelanden = (await lasTrådILås(dataDir, trad))
      .filter((post) => !['utkast', 'skrap', 'skam'].includes(post.mapp))
    if (!meddelanden.length) fel(404, 'Tråden finns inte')
    const senaste = meddelanden[meddelanden.length - 1]
    const inkommet = [...meddelanden].reverse().find((post) => post.mapp === 'inkorg') ?? null
    const till = inkommet?.fran ? [inkommet.fran] : (senaste.till ?? [])
    if (!till.length) fel(400, 'Tråden saknar någon att svara')
    const nu = nuIso()
    const id = skapaId()
    const förälder = inkommet ?? senaste
    const meddelande = saneraMeddelande({
      amne: ämneFör('', förälder, (förälder.kanal ?? 'epost') === 'epost' ? 'svar' : null),
      text: sanerad,
      mapp: 'skickat',
      las: true,
      datum: nu,
      kanal: förälder.kanal ?? 'epost',
      externTrad: förälder.externTrad,
      autosvar,
      leverans: 'lokal',
    }, {
      id,
      version: 1,
      skapad: nu,
      andrad: nu,
      skapadAv: anvandare?.id ?? null,
      fran: anvandare ? personSnapshot(anvandare) : null,
      till,
      trad,
      svarTill: förälder.id,
    })
    await skrivMeddelande(dataDir, meddelande)
    return { meddelande, besvarat: inkommet }
  })
}

export async function sättLeverans(dataDir, id, leverans) {
  return ändraPostlåda(async () => {
    const befintlig = await lasMeddelande(dataDir, id)
    if (!befintlig || !LEVERANSER.includes(leverans)) return befintlig
    const uppdaterad = { ...befintlig, leverans, version: befintlig.version + 1, andrad: nuIso() }
    await skrivMeddelande(dataDir, uppdaterad)
    return uppdaterad
  })
}

export async function taBortMeddelande(dataDir, id, version) {
  return ändraPostlåda(async () => {
    const befintlig = await lasMeddelande(dataDir, id)
    if (!befintlig) return false
    if (version !== befintlig.version) fel(409, 'Meddelandet har ändrats')
    const { rm } = await import('node:fs/promises')
    await rm(join(mailMapp(dataDir), `${id}.json`), { force: true })
    await registrera(mailMapp(dataDir), id, null)
    return true
  })
}

export async function publikAnvandareSomAvsändare(dataDir, id) {
  const person = await lasPerson(dataDir, id)
  return person ? publikAnvandare(person) : null
}

export { MAPPAR, KANALER }
