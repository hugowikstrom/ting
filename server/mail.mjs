// Mail: en lokal, gemensam postlåda. Inget skickas ut och inget hämtas in;
// "skickat" är bara en mapp. Meddelandena lagras som JSON-filer och trådar
// räknas fram ur trad-fältet.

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

function fel(status, meddelande) {
  throw Object.assign(new Error(meddelande), { status })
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
  if (!avsändareInnehåller || !etikett) fel(400, 'Regeln behöver både ett avsändarvillkor och en etikett')
  return { id: skapaId(), avsändareInnehåller, etikett }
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

async function tillämpaFilterRegler(dataDir, meddelande) {
  const regler = await filterRegler(dataDir)
  if (!regler.length) return meddelande
  const avsändare = `${meddelande.fran?.namn ?? ''} ${meddelande.fran?.epost ?? ''}`.toLowerCase()
  const nyaEtiketter = new Set(meddelande.etiketter ?? [])
  for (const regel of regler) {
    if (avsändare.includes(regel.avsändareInnehåller)) nyaEtiketter.add(regel.etikett)
  }
  return { ...meddelande, etiketter: [...nyaEtiketter] }
}

function ämneFör(amne, parent, typ) {
  let text = saneraEnkelText(amne, 300) || parent?.amne || '(Inget ämne)'
  if (typ === 'svar' && !/^re:/i.test(text)) text = `Re: ${text}`
  if (typ === 'vidarebefordran' && !/^fwd:/i.test(text)) text = `Fwd: ${text}`
  return text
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
    skapadAv,
    version,
    skapad,
    andrad,
    ...(typeof indata?.tidigareMapp === 'string' && MAPPAR.includes(indata.tidigareMapp)
      ? { tidigareMapp: indata.tidigareMapp }
      : {}),
  }
}

export async function listaMeddelanden(dataDir) {
  return (await listaJson(mailMapp(dataDir)))
    .filter((post) => post.typ === 'meddelande' && giltigtId(post.id))
}

export async function lasMeddelande(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(join(mailMapp(dataDir), `${id}.json`))
  return post?.typ === 'meddelande' ? post : null
}

// En trådåtgärd kan skriva om vilket brev som helst i tråden. Lås samma
// postlåda från läsning till skrivning även vid ändring av enstaka brev.
function ändraPostlåda(dataDir, åtgärd) {
  return serialisera(`mail:${dataDir}`, åtgärd)
}

async function skrivMeddelande(dataDir, meddelande) {
  await skrivJson(join(mailMapp(dataDir), `${meddelande.id}.json`), meddelande)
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
  return ändraPostlåda(dataDir, async () => {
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

export async function sparaMeddelande(dataDir, id, indata, { anvandare = null } = {}) {
  return ändraPostlåda(dataDir, async () => {
    const befintlig = await lasMeddelande(dataDir, id)
    if (!befintlig) fel(404, 'Meddelandet finns inte')
    if (!Number.isInteger(indata?.version) || indata.version !== befintlig.version) {
      const konflikt = Object.assign(new Error('Meddelandet har ändrats'), { status: 409 })
      konflikt.aktuell = befintlig
      throw konflikt
    }
    const till = indata?.till === undefined
      ? befintlig.till
      : await lösMottagare(dataDir, indata.till)
    const kopia = indata?.kopia === undefined
      ? befintlig.kopia
      : await lösMottagare(dataDir, indata.kopia)
    const meddelande = saneraMeddelande(
      { ...befintlig, ...indata },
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

export async function skickaMeddelande(dataDir, id, { version, anvandare = null } = {}) {
  return ändraPostlåda(dataDir, async () => {
    const befintlig = await lasMeddelande(dataDir, id)
    if (!befintlig) fel(404, 'Meddelandet finns inte')
    if (!Number.isInteger(version) || version !== befintlig.version) {
      const konflikt = Object.assign(new Error('Meddelandet har ändrats'), { status: 409 })
      konflikt.aktuell = befintlig
      throw konflikt
    }
    if (!befintlig.till.length && !befintlig.kopia.length) {
      fel(400, 'Meddelandet saknar mottagare')
    }
    const nu = nuIso()
    const meddelande = await tillämpaFilterRegler(dataDir, {
      ...befintlig,
      mapp: 'skickat',
      las: true,
      datum: nu,
      fran: anvandare ? personSnapshot(anvandare) : befintlig.fran,
      version: befintlig.version + 1,
      andrad: nu,
    })
    await skrivMeddelande(dataDir, meddelande)
    return meddelande
  })
}

function sammanfattaTråd(meddelanden) {
  const sorterade = [...meddelanden].sort((a, b) => a.datum.localeCompare(b.datum))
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
    snippet: saneraText(senaste.text.replace(/<[^>]*>/g, ' '), 160).replace(/\s+/g, ' ').trim(),
    etiketter,
    deltagare: deltagare.slice(0, 10),
  }
}

function matcharSök(post, text) {
  if (!text) return true
  const underlag = [
    post.amne,
    post.text,
    post.fran?.namn,
    post.fran?.epost,
    ...(post.till ?? []).flatMap((person) => [person.namn, person.epost]),
    ...(post.kopia ?? []).flatMap((person) => [person.namn, person.epost]),
  ].join(' ').toLowerCase()
  return underlag.includes(text)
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

export async function listaTrådar(dataDir, {
  mapp = 'inkorg',
  q = '',
  etikett = '',
  kanal = '',
  fil = '',
  start = '',
  slut = '',
} = {}) {
  const filnamn = saneraEnkelText(fil, 200).toLowerCase()
  if ((start && !Number.isFinite(Date.parse(start))) || (slut && !Number.isFinite(Date.parse(slut)))) {
    fel(400, 'Ogiltigt datum')
  }
  const från = start ? new Date(start).toISOString() : ''
  const till = slut ? new Date(slut).toISOString() : ''
  if (från && till && från >= till) fel(400, 'Kontrollera datumintervallet')
  const meddelanden = await listaMeddelanden(dataDir)
  const sökfråga = tolkaSökfråga(saneraEnkelText(q, 200).toLowerCase())
  const fritext = sökfråga.fritext.join(' ')
  const grupper = new Map()
  for (const post of meddelanden) {
    if (!grupper.has(post.trad)) grupper.set(post.trad, [])
    grupper.get(post.trad).push(post)
  }

  const trådar = []
  for (const [trad, alla] of grupper) {
    let valda
    if (mapp === 'stjarna') {
      valda = alla.filter((post) => post.stjarna && !['skrap', 'skam'].includes(post.mapp))
    } else if (mapp === 'inkorg') {
      valda = alla.filter((post) => post.mapp === 'inkorg' && !post.arkiverad)
    } else if (MAPPAR.includes(mapp)) {
      valda = alla.filter((post) => post.mapp === mapp)
    } else {
      valda = alla.filter((post) => !['skrap', 'skam'].includes(post.mapp))
    }
    if (!valda.length) continue
    // Bilaga och datum ska höra till samma brev i tråden.
    if ((filnamn || från || till) && !alla.some(post =>
      (!från || post.datum >= från) && (!till || post.datum < till) &&
      (!filnamn || post.bilagor?.some(fil => fil.namn.toLowerCase().includes(filnamn))))) continue
    if (kanal && !alla.some((post) => (post.kanal ?? 'epost') === kanal)) continue
    if (fritext && !alla.some((post) => matcharSök(post, fritext))) continue
    if (sökfråga.från && !alla.some((post) =>
      (post.fran?.epost ?? '').toLowerCase().includes(sökfråga.från) ||
      (post.fran?.namn ?? '').toLowerCase().includes(sökfråga.från))) continue
    if (sökfråga.ämne && !alla.some((post) => (post.amne ?? '').toLowerCase().includes(sökfråga.ämne))) continue
    if (sökfråga.bilaga && !alla.some((post) => post.bilagor?.length)) continue
    if (sökfråga.oläst && !alla.some((post) => !post.las)) continue
    if (sökfråga.stjärna && !alla.some((post) => post.stjarna)) continue
    const behövdEtikett = etikett || sökfråga.etikett
    if (behövdEtikett && !alla.some((post) =>
      (post.etiketter ?? []).some((namn) => namn.toLowerCase() === behövdEtikett.toLowerCase()))) continue
    trådar.push(sammanfattaTråd(valda))
  }
  return trådar.sort((a, b) => b.senaste.localeCompare(a.senaste))
}

export async function lasTråd(dataDir, trad) {
  const meddelanden = (await listaMeddelanden(dataDir))
    .filter((post) => post.trad === trad)
  if (!meddelanden.length) fel(404, 'Tråden finns inte')
  return meddelanden.sort((a, b) => a.datum.localeCompare(b.datum))
}

export async function markeraTrådLäst(dataDir, trad) {
  return ändraPostlåda(dataDir, async () => {
    const meddelanden = await lasTråd(dataDir, trad)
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
  return ändraPostlåda(dataDir, async () => {
    const meddelanden = await lasTråd(dataDir, trad)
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
  return ändraPostlåda(dataDir, async () => {
    const meddelanden = await lasTråd(dataDir, trad)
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
  return ändraPostlåda(dataDir, async () => {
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
  return ändraPostlåda(dataDir, async () => {
    const meddelanden = await lasTråd(dataDir, trad)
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
  return ändraPostlåda(dataDir, async () => {
    const meddelanden = await lasTråd(dataDir, trad)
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
  const meddelanden = await listaMeddelanden(dataDir)
  const etiketter = [...new Set(meddelanden.flatMap((post) => post.etiketter ?? []))]
    .sort((a, b) => a.localeCompare(b, 'sv'))
  const kanaler = {}
  for (const post of meddelanden) {
    if (post.mapp !== 'inkorg' || post.arkiverad) continue
    const namn = post.kanal ?? 'epost'
    kanaler[namn] ??= { totalt: 0, olast: 0 }
    kanaler[namn].totalt += 1
    if (!post.las) kanaler[namn].olast += 1
  }
  return {
    kanaler,
    etikettFarger: await etikettFärger(dataDir),
    antal: {
      inkorg: meddelanden.filter((post) => post.mapp === 'inkorg' && !post.arkiverad && !post.las).length,
      utkast: meddelanden.filter((post) => post.mapp === 'utkast').length,
      stjarna: meddelanden.filter((post) => post.stjarna && !['skrap', 'skam'].includes(post.mapp)).length,
      skickat: meddelanden.filter((post) => post.mapp === 'skickat').length,
      skrap: meddelanden.filter((post) => post.mapp === 'skrap').length,
      skam: meddelanden.filter((post) => post.mapp === 'skam').length,
    },
    etiketter,
  }
}

// Tar emot ett meddelande utifrån (chatt, sociala medier, sms, e-post via en
// brygga). Samma motpart i samma kanal fortsätter i samma tråd, så en
// chattkonversation blir en tråd och inte hundra.
export async function taEmotMeddelande(dataDir, indata) {
  const kanal = KANALER.includes(indata?.kanal) ? indata.kanal : 'annan'
  const fran = externPerson(indata?.fran)
  if (!fran) fel(400, 'Avsändare saknas (fran.namn, fran.handtag eller fran.epost)')
  const text = saneraText(indata?.text, 100_000).trim()
  if (!text) fel(400, 'Meddelandet saknar text')
  const externTrad = saneraEnkelText(indata?.externTrad, 200)
  const externId = saneraEnkelText(indata?.externId, 200)
  return ändraPostlåda(dataDir, async () => {
    const alla = await listaMeddelanden(dataDir)
    // Webhookar skickar ofta om samma händelse — då ska inget dubbleras.
    if (externId) {
      const dubblett = alla.find((post) => post.externId === externId && (post.kanal ?? 'epost') === kanal)
      if (dubblett) return { meddelande: dubblett, dubblett: true }
    }
    const sammaKanal = alla
      .filter((post) => (post.kanal ?? 'epost') === kanal && !['skrap', 'skam'].includes(post.mapp))
      .sort((a, b) => b.datum.localeCompare(a.datum))
    const nyckel = (person) => person?.handtag || person?.epost || ''
    let föregående = null
    if (externTrad) föregående = sammaKanal.find((post) => post.externTrad === externTrad) ?? null
    else if (kanal !== 'epost' && nyckel(fran)) {
      föregående = sammaKanal.find((post) =>
        nyckel(post.fran) === nyckel(fran) ||
        (post.till ?? []).some((person) => nyckel(person) === nyckel(fran))) ?? null
    }
    const nu = nuIso()
    const id = skapaId()
    const meddelande = await tillämpaFilterRegler(dataDir, saneraMeddelande({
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
      svarTill: null,
    }))
    await skrivMeddelande(dataDir, meddelande)
    return { meddelande, dubblett: false }
  })
}

// Snabbsvar direkt i tråden: svaret går till den som senast skrev till oss,
// i samma kanal. Till skillnad från skapa+skicka kräver det ingen
// e-postadress hos motparten — ett chatthandtag räcker.
export async function svaraPåTråd(dataDir, trad, { text, anvandare = null, autosvar = false } = {}) {
  const sanerad = saneraText(text, 100_000).trim()
  if (!sanerad) fel(400, 'Svaret saknar text')
  return ändraPostlåda(dataDir, async () => {
    const meddelanden = (await lasTråd(dataDir, trad))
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
  return ändraPostlåda(dataDir, async () => {
    const befintlig = await lasMeddelande(dataDir, id)
    if (!befintlig || !LEVERANSER.includes(leverans)) return befintlig
    const uppdaterad = { ...befintlig, leverans, version: befintlig.version + 1, andrad: nuIso() }
    await skrivMeddelande(dataDir, uppdaterad)
    return uppdaterad
  })
}

export async function taBortMeddelande(dataDir, id, version) {
  return ändraPostlåda(dataDir, async () => {
    const befintlig = await lasMeddelande(dataDir, id)
    if (!befintlig) return false
    if (version !== befintlig.version) fel(409, 'Meddelandet har ändrats')
    const { rm } = await import('node:fs/promises')
    await rm(join(mailMapp(dataDir), `${id}.json`), { force: true })
    return true
  })
}

export async function publikAnvandareSomAvsändare(dataDir, id) {
  const person = await lasPerson(dataDir, id)
  return person ? publikAnvandare(person) : null
}

export { MAPPAR, KANALER }
