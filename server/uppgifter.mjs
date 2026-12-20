import { filÄndrad } from './soksignal.mjs'
// Uppgifter (TDL): listor och uppgifter i en gemensam arbetsyta. Servern äger
// id, version, klar-datum och ansvarigvalidering.

import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import {
  arDatum,
  giltigtId,
  lasJson,
  listaJson,
  nuIso,
  personfarg,
  saneraEnkelText,
  saneraEnum,
  saneraFarg,
  saneraText,
  saneraUpprepning,
  saneraPåminnelse,
  serialisera,
  skapaId,
  skrivJson,
} from './lagring.mjs'
import { lasAnvandare, publikAnvandare } from './personer.mjs'
import { nastaUpprepning } from '../web/kontor/tid.js'

const PRIORITETER = ['lag', 'normal', 'hog']

function fel(status, meddelande) {
  throw Object.assign(new Error(meddelande), { status })
}

export function listMapp(dataDir) {
  return join(dataDir, 'uppgifter', 'listor')
}

export function uppgiftMapp(dataDir) {
  return join(dataDir, 'uppgifter', 'uppgifter')
}

function dagensDatum() {
  const nu = new Date()
  const två = (tal) => String(tal).padStart(2, '0')
  return `${nu.getFullYear()}-${två(nu.getMonth() + 1)}-${två(nu.getDate())}`
}

function saneraLista(indata, { id, version, skapad, andrad }) {
  const namn = saneraEnkelText(indata?.namn, 100)
  if (!namn) fel(400, 'Listan behöver ett namn')
  return {
    id,
    typ: 'uppgiftslista',
    namn,
    farg: saneraFarg(indata?.farg, personfarg(namn)),
    ordning: Number.isFinite(Number(indata?.ordning)) ? Number(indata.ordning) : 0,
    arkiverad: indata?.arkiverad === true,
    version,
    skapad,
    andrad,
  }
}

// Trädet ligger i uppgiftens egen versionshanterade fil. Gamla rader
// utan förälder är barn direkt under uppgiften. Ingen omskrivning vid läsning.
function läsDelmoment(lista = []) {
  return lista.map(del => ({ foralderId: null, ...del }))
}

function saneraDelmoment(lista) {
  if (!Array.isArray(lista) || lista.length > 50) fel(400, 'Högst 50 underuppgifter per uppgift')
  const barn = new Map()
  const idn = new Set()
  const delar = lista.map(del => {
    const id = giltigtId(del?.id) ? del.id : skapaId()
    if (idn.has(id)) fel(400, 'Underuppgifter måste ha olika id')
    idn.add(id)
    const text = saneraEnkelText(del?.text, 200)
    if (!text) fel(400, 'Underuppgiften behöver en titel')
    const foralderId = del.foralderId ?? null
    const rad = { id, text, foralderId, klar: del.klar === true }
    if (!barn.has(foralderId)) barn.set(foralderId, [])
    barn.get(foralderId).push(rad)
    return rad
  })
  // Med en unik förälder per rad kan en cirkel aldrig nås från roten.
  let sedda = 0
  function besök(rad) {
    sedda++
    const egna = barn.get(rad.id)
    if (egna) {
      egna.forEach(besök)
      rad.klar = egna.every(del => del.klar)
    }
  }
  barn.get(null)?.forEach(besök)
  if (sedda !== delar.length) fel(400, 'Underuppgifterna bildar en cirkel eller saknar förälder')
  return delar
}

function upprepaDelmoment(lista) {
  const nyaId = new Map(lista.map(del => [del.id, skapaId()]))
  return lista.map(del => ({
    ...del, id: nyaId.get(del.id), foralderId: nyaId.get(del.foralderId) ?? null, klar: false,
  }))
}

const TID = /^([01]\d|2[0-3]):[0-5]\d$/

// Fria etiketter: korta, utan dubbletter, högst tio per uppgift. En inledande
// fyrkant skrivs ofta med av vana och hör inte till namnet.
export function saneraEtiketter(indata) {
  const källa = Array.isArray(indata)
    ? indata
    : typeof indata === 'string' ? indata.split(/[\n,]/) : []
  const ut = []
  for (const rå of källa) {
    const namn = saneraEnkelText(String(rå ?? '').replace(/^#+/, ''), 40)
    if (!namn) continue
    if (!ut.some((annan) => annan.toLowerCase() === namn.toLowerCase())) ut.push(namn)
    if (ut.length === 10) break
  }
  return ut
}

// En månads- eller årsserie räknas från sin ursprungsdag, inte från förra
// förekomsten: annars sjunker "den 31:a varje månad" till den 28:e för gott
// efter en februari. Ankaret ligger kvar så länge serien och förfallodagen är
// oförändrade; byter användaren datum eller intervall flyttas det med.
function seriensAnkare(upprepning, förfaller, befintlig, indata) {
  const tidigare = befintlig?.upprepning
  const sammaSerie = tidigare &&
    tidigare.typ === upprepning.typ &&
    tidigare.intervall === upprepning.intervall &&
    (befintlig.forfaller ?? null) === förfaller
  if (sammaSerie && arDatum(tidigare.ankare)) return tidigare.ankare
  // En nyskapad förekomst i en pågående serie bär med sig ankaret.
  if (!befintlig && arDatum(indata?.upprepning?.ankare)) return indata.upprepning.ankare
  return förfaller ?? dagensDatum()
}

function saneraUppgift(indata, {
  id,
  version,
  skapad,
  andrad,
  skapadAv,
  befintlig = null,
}) {
  const titel = saneraEnkelText(indata?.titel, 300)
  if (!titel) fel(400, 'Uppgiften behöver en titel')
  if (!giltigtId(indata?.listaId)) fel(400, 'Ogiltig lista')
  const förfaller = indata?.forfaller === '' || indata?.forfaller == null
    ? null
    : indata.forfaller
  if (förfaller !== null && !arDatum(förfaller)) fel(400, 'Ogiltigt förfallodatum')
  // Ett klockslag hör ihop med en dag: utan förfallodatum finns ingen tid.
  const förfallerTid = förfaller && TID.test(indata?.forfallerTid ?? '')
    ? indata.forfallerTid
    : null
  const upprepning = saneraUpprepning(indata?.upprepning)
  if (upprepning) upprepning.ankare = seriensAnkare(upprepning, förfaller, befintlig, indata)
  const delmoment = saneraDelmoment(indata.delmoment ?? [])
  let klar = indata.klar === true
  if (delmoment.length) {
    if (!befintlig || indata.delmoment !== befintlig.delmoment) {
      klar = delmoment.every(del => del.klar)
    } else if (klar !== befintlig.klar) {
      // Manuell avbockning eller återöppning gäller hela grenen.
      for (const del of delmoment) del.klar = klar
    }
  }
  let klarDatum = null
  if (klar) {
    if (befintlig?.klar && befintlig.klarDatum) klarDatum = befintlig.klarDatum
    else if (typeof indata?.klarDatum === 'string' && !Number.isNaN(Date.parse(indata.klarDatum))) {
      klarDatum = indata.klarDatum
    } else klarDatum = dagensDatum()
  }
  return {
    id,
    typ: 'uppgift',
    listaId: indata.listaId,
    titel,
    anteckning: saneraText(indata?.anteckning, 5000).trim(),
    klar,
    klarDatum,
    forfaller: förfaller,
    forfallerTid: förfallerTid,
    etiketter: saneraEtiketter(indata?.etiketter),
    prioritet: saneraEnum(indata?.prioritet, PRIORITETER, 'normal'),
    ansvarigId: giltigtId(indata?.ansvarigId) ? indata.ansvarigId : null,
    upprepning,
    paminnelse: saneraPåminnelse(indata?.paminnelse),
    delmoment,
    beroenden: indata.beroenden ?? [],
    ordning: Number.isFinite(Number(indata?.ordning)) ? Number(indata.ordning) : 0,
    skapadAv: skapadAv ?? befintlig?.skapadAv ?? null,
    // Servern äger kopplingen till nästa förekomst av en återkommande
    // uppgift; den följer bara med från den sparade posten.
    ...(giltigtId(befintlig?.nastaId) ? { nastaId: befintlig.nastaId } : {}),
    version,
    skapad,
    andrad,
  }
}

export async function listaListor(dataDir) {
  const poster = await listaJson(listMapp(dataDir))
  return poster
    .filter((post) => post.typ === 'uppgiftslista' && giltigtId(post.id))
    .sort((a, b) => Number(a.ordning) - Number(b.ordning) ||
      String(a.namn).localeCompare(String(b.namn), 'sv'))
}

export async function lasLista(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(join(listMapp(dataDir), `${id}.json`))
  return post?.typ === 'uppgiftslista' ? post : null
}

// En lista får inte försvinna mellan kontroll och skrivning av en uppgift.
// Två borttagningar får inte heller båda räkna den andras lista som kvar.
export async function säkerställStandardLista(dataDir) {
  return serialisera(listMapp(dataDir), () => hittaEllerSkapaStandard(dataDir))
}

async function hittaEllerSkapaStandard(dataDir) {
  const listor = await listaListor(dataDir)
  if (listor.length) return listor[0]
  return skrivNyLista(dataDir, { namn: 'Mina uppgifter', farg: '#1a73e8' })
}

export async function skapaLista(dataDir, indata) {
  return serialisera(listMapp(dataDir), () => skrivNyLista(dataDir, indata))
}

async function skrivNyLista(dataDir, indata) {
  const nu = nuIso()
  const lista = saneraLista(indata, {
    id: skapaId(),
    version: 1,
    skapad: nu,
    andrad: nu,
  })
  await skrivJson(join(listMapp(dataDir), `${lista.id}.json`), lista)
  return lista
}

export async function sparaLista(dataDir, id, indata) {
  return serialisera(listMapp(dataDir), async () => {
    const befintlig = await lasLista(dataDir, id)
    if (!befintlig) fel(404, 'Listan finns inte')
    if (!Number.isInteger(indata?.version) || indata.version !== befintlig.version) {
      const konflikt = Object.assign(new Error('Listan har ändrats'), { status: 409 })
      konflikt.aktuell = befintlig
      throw konflikt
    }
    const uppdaterad = saneraLista({ ...befintlig, ...indata }, {
      id,
      version: befintlig.version + 1,
      skapad: befintlig.skapad,
      andrad: nuIso(),
    })
    if (!befintlig.arkiverad && uppdaterad.arkiverad) {
      kontrolleraAktivLista(await listaListor(dataDir), id)
    }
    await skrivJson(join(listMapp(dataDir), `${id}.json`), uppdaterad)
    return uppdaterad
  })
}

function kontrolleraAktivLista(listor, id) {
  if (!listor.some(lista => lista.id !== id && !lista.arkiverad)) {
    fel(409, 'Minst en lista måste vara aktiv')
  }
}

export async function taBortLista(dataDir, id) {
  return serialisera(listMapp(dataDir), async () => {
    const befintlig = await lasLista(dataDir, id)
    if (!befintlig) return false
    const listor = await listaListor(dataDir)
    if (listor.length <= 1) fel(409, 'Den sista listan kan inte tas bort')
    if (!befintlig.arkiverad) kontrolleraAktivLista(listor, id)
    const uppgifter = await listaJson(uppgiftMapp(dataDir))
    if (uppgifter.some((post) => post.listaId === id)) {
      fel(409, 'Listan innehåller uppgifter')
    }
    await rm(join(listMapp(dataDir), `${id}.json`), { force: true })
    return true
  })
}

// Kör under samma skrivlås som ändringen. Två samtidiga flikar kan
// annars godkänna varsin halva av en cirkel. Följ bara berörda grenar.
async function kontrolleraBeroenden(dataDir, post, tidigare = null) {
  const idn = post.beroenden ?? []
  if (!Array.isArray(idn) || idn.length > 50 || !idn.every(id => giltigtId(id)) ||
      new Set(idn).size !== idn.length) fel(400, 'Välj högst 50 olika uppgifter')
  const ändrat = JSON.stringify(idn) !== JSON.stringify(tidigare?.beroenden ?? [])
  if (!ändrat && (!post.klar || tidigare?.klar)) return
  const kö = [...idn]
  const besökta = new Set()
  for (const id of kö) {
    if (id === post.id) fel(400, 'Uppgifterna kan inte vänta på varandra')
    if (besökta.has(id)) continue
    besökta.add(id)
    const före = await lasJson(join(uppgiftMapp(dataDir), `${id}.json`))
    if (före?.typ !== 'uppgift') fel(400, 'Uppgiften som måste bli klar först saknas')
    if (post.klar && !före.klar && idn.includes(id) &&
        (!tidigare?.klar || !tidigare.beroenden?.includes(id))) {
      fel(400, `Gör klart ”${före.titel}” först`)
    }
    if (ändrat) kö.push(...(före.beroenden ?? []))
  }
}

async function kontrolleraBorttagning(dataDir, id) {
  const efter = (await listaJson(uppgiftMapp(dataDir))).find(u => u.beroenden?.includes(id))
  if (efter) fel(409, `Ta först bort beroendet i ”${efter.titel}”`)
}

async function hydrera(dataDir, uppgift, minne = null, index = null) {
  const föregångare = await Promise.all((uppgift.beroenden ?? []).map(async id => {
    const före = index ? index.get(id) : await lasJson(join(uppgiftMapp(dataDir), `${id}.json`))
    return { id, titel: före?.titel ?? 'Saknad uppgift', klar: före?.klar === true }
  }))
  let ansvarig = null
  if (uppgift.ansvarigId) {
    // En lista har ofta samma ansvarig på många rader: läs varje person en gång.
    if (minne && !minne.has(uppgift.ansvarigId)) {
      minne.set(uppgift.ansvarigId, lasAnvandare(dataDir, uppgift.ansvarigId))
    }
    ansvarig = await (minne?.get(uppgift.ansvarigId) ?? lasAnvandare(dataDir, uppgift.ansvarigId))
  }
  return {
    ...uppgift,
    foregangare: föregångare,
    delmoment: läsDelmoment(uppgift.delmoment),
    ansvarig: ansvarig ? publikAnvandare(ansvarig) : null,
  }
}

export async function listaUppgifter(dataDir, {
  lista = '',
  status = 'alla',
  fran = '',
  till = '',
  q = '',
  etikett = '',
} = {}) {
  const poster = (await listaJson(uppgiftMapp(dataDir)))
    .filter((post) => post.typ === 'uppgift' && giltigtId(post.id))
  const text = saneraEnkelText(q, 100).normalize().toLowerCase()
  const sökEtikett = saneraEnkelText(etikett, 40).toLowerCase()
  // En arkiverad lista är avsiktligt gömd ur navigeringen - dess uppgifter
  // ska då inte heller dyka upp i I dag/Kommande/Alla (annars "läcker" de
  // in i de vyerna för alltid, även nya instanser av en återkommande
  // uppgift). Öppnas listan explicit (t.ex. via "Visa arkiverade listor")
  // ska dess uppgifter däremot fortfarande synas.
  const arkiveradeListor = new Set(
    (await listaListor(dataDir)).filter((l) => l.arkiverad).map((l) => l.id),
  )
  const filtrerade = poster.filter((post) => {
    if (lista && post.listaId !== lista) return false
    if (!lista && arkiveradeListor.has(post.listaId)) return false
    if (status === 'oppna' && post.klar) return false
    if (status === 'klara' && !post.klar) return false
    if (fran || till) {
      if (!post.forfaller) return false
      if (fran && post.forfaller < fran) return false
      if (till && post.forfaller > till) return false
    }
    const etiketter = Array.isArray(post.etiketter) ? post.etiketter : []
    if (sökEtikett && !etiketter.some((namn) => namn.toLowerCase() === sökEtikett)) return false
    if (text && !`${post.titel} ${post.anteckning} ${etiketter.join(' ')} ${(post.delmoment ?? []).map(d => d.text).join(' ')}`.normalize().toLowerCase().includes(text)) return false
    return true
  })
  filtrerade.sort((a, b) => {
    if (a.ordning !== b.ordning) return Number(a.ordning) - Number(b.ordning)
    if (a.forfaller !== b.forfaller) {
      if (!a.forfaller) return 1
      if (!b.forfaller) return -1
      return a.forfaller.localeCompare(b.forfaller)
    }
    // Samma dag: tidigare klockslag först, tomma tider sist.
    if ((a.forfallerTid ?? '') !== (b.forfallerTid ?? '')) {
      if (!a.forfallerTid) return 1
      if (!b.forfallerTid) return -1
      return a.forfallerTid.localeCompare(b.forfallerTid)
    }
    const prio = { hog: 0, normal: 1, lag: 2 }
    return (prio[a.prioritet] ?? 1) - (prio[b.prioritet] ?? 1) ||
      String(a.titel).localeCompare(String(b.titel), 'sv')
  })
  const minne = new Map()
  const index = new Map(poster.map(post => [post.id, post]))
  return Promise.all(filtrerade.map((post) => hydrera(dataDir, post, minne, index)))
}

// Alla etiketter som används av öppna uppgifter i aktiva listor, i
// bokstavsordning. Filterraden i Uppgifter bygger på den här listan.
export async function listaEtiketter(dataDir) {
  const arkiverade = new Set(
    (await listaListor(dataDir)).filter((l) => l.arkiverad).map((l) => l.id),
  )
  const namn = new Map()
  for (const post of await listaJson(uppgiftMapp(dataDir))) {
    if (post.typ !== 'uppgift' || post.klar || arkiverade.has(post.listaId)) continue
    for (const etikett of post.etiketter ?? []) {
      if (!namn.has(etikett.toLowerCase())) namn.set(etikett.toLowerCase(), etikett)
    }
  }
  return [...namn.values()].sort((a, b) => a.localeCompare(b, 'sv'))
}

export async function lasUppgift(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(join(uppgiftMapp(dataDir), `${id}.json`))
  if (post?.typ !== 'uppgift') return null
  return hydrera(dataDir, post)
}

// Kort ångerfrist i serverminnet. Bara serverns egen kopia får återanvända
// ursprungs-id och seriekoppling. Utgång, omstart eller borttagen lista avbryter.
const borttagna = new Map()

// Även den lokala Wasm-servern utan timers ska kunna ångra.
function städaBorttagna() {
  const nu = Date.now()
  for (const [fil, kopia] of borttagna) {
    if (kopia.utgår <= nu) borttagna.delete(fil)
  }
}

async function återställUppgift(dataDir, id, version) {
  if (!giltigtId(id)) fel(400, 'Ogiltig uppgift')
  const fil = join(uppgiftMapp(dataDir), `${id}.json`)
  städaBorttagna()
  const post = borttagna.get(fil)?.uppgift
  if (!post || post.version !== version) fel(409, 'Det går inte längre att ångra')
  if (!(await lasLista(dataDir, post.listaId))) fel(409, 'Listan finns inte längre')
  const återställd = { ...post, version: version + 1, andrad: nuIso() }
  await kontrolleraBeroenden(dataDir, återställd)
  await skrivJson(fil, återställd)
  borttagna.delete(fil)
  return hydrera(dataDir, återställd)
}

export async function skapaUppgift(dataDir, indata, { skapadAv = null } = {}) {
  return serialisera(listMapp(dataDir), async () => {
    if (indata?.aterstallId) return återställUppgift(dataDir, indata.aterstallId, indata.version)
    await hittaEllerSkapaStandard(dataDir)
    const lista = await lasLista(dataDir, indata?.listaId)
    if (!lista) fel(400, 'Listan finns inte')
    if (indata?.ansvarigId && !giltigtId(indata.ansvarigId)) {
      fel(400, 'Ogiltig ansvarig')
    }
    if (indata?.ansvarigId && !(await lasAnvandare(dataDir, indata.ansvarigId))) {
      fel(400, 'Ansvarig finns inte')
    }
    const nu = nuIso()
    const uppgift = saneraUppgift(indata, {
      id: skapaId(),
      version: 1,
      skapad: nu,
      andrad: nu,
      skapadAv,
    })
    await kontrolleraBeroenden(dataDir, uppgift)
    await skrivJson(join(uppgiftMapp(dataDir), `${uppgift.id}.json`), uppgift)
    return hydrera(dataDir, uppgift)
  })
}

export async function sparaUppgift(dataDir, id, indata) {
  return serialisera(listMapp(dataDir), async () => {
    const befintlig = await lasJson(join(uppgiftMapp(dataDir), `${id}.json`))
    if (befintlig?.typ !== 'uppgift') fel(404, 'Uppgiften finns inte')
    if (!Number.isInteger(indata?.version) || indata.version !== befintlig.version) {
      const konflikt = Object.assign(new Error('Uppgiften har ändrats'), { status: 409 })
      konflikt.aktuell = await hydrera(dataDir, befintlig)
      throw konflikt
    }
    const lista = await lasLista(dataDir, indata?.listaId ?? befintlig.listaId)
    if (!lista) fel(400, 'Listan finns inte')
    if (indata?.ansvarigId && !(await lasAnvandare(dataDir, indata.ansvarigId))) {
      fel(400, 'Ansvarig finns inte')
    }
    const uppgift = saneraUppgift(
      { ...befintlig, ...indata, listaId: lista.id },
      {
        id,
        version: befintlig.version + 1,
        skapad: befintlig.skapad,
        andrad: nuIso(),
        skapadAv: befintlig.skapadAv,
        befintlig,
      },
    )
    await kontrolleraBeroenden(dataDir, uppgift, befintlig)
    // Bockas en återkommande uppgift av skapas nästa förekomst automatiskt
    // med nytt förfallodatum, istället för att serien bara tar slut. Öppnas
    // uppgiften igen och bockas av på nytt (ett felklick) finns förekomsten
    // redan; då skapas ingen dubblett.
    if (uppgift.klar && !befintlig.klar && uppgift.upprepning) {
      const redan = uppgift.nastaId
        ? await lasJson(join(uppgiftMapp(dataDir), `${uppgift.nastaId}.json`))
        : null
      const nästaFörfaller = nastaUpprepning(
        uppgift.forfaller ?? nuIso().slice(0, 10),
        uppgift.upprepning,
      )
      if (
        redan?.typ !== 'uppgift' &&
        nästaFörfaller &&
        (!uppgift.upprepning.slutDatum || nästaFörfaller <= uppgift.upprepning.slutDatum)
      ) {
        const nu = nuIso()
        const nästa = saneraUppgift(
          {
            ...uppgift,
            beroenden: [], // Kopplingen gäller just denna förekomst.
            forfaller: nästaFörfaller,
            klar: false,
            delmoment: upprepaDelmoment(uppgift.delmoment),
          },
          { id: skapaId(), version: 1, skapad: nu, andrad: nu, skapadAv: uppgift.skapadAv },
        )
        await skrivJson(join(uppgiftMapp(dataDir), `${nästa.id}.json`), nästa)
        uppgift.nastaId = nästa.id
      }
    }
    // Ångra får bara dra tillbaka den nya, fortfarande orörda förekomsten.
    if (!uppgift.klar && befintlig.klar && uppgift.nastaId && indata.angraNastaId === uppgift.nastaId) {
      const fil = join(uppgiftMapp(dataDir), `${uppgift.nastaId}.json`)
      const nästa = await lasJson(fil)
      if (nästa && nästa.version !== 1) fel(409, 'Nästa förekomst har ändrats')
      await kontrolleraBorttagning(dataDir, uppgift.nastaId)
      await rm(fil, { force: true })
      filÄndrad(fil)
      delete uppgift.nastaId
    }
    await skrivJson(join(uppgiftMapp(dataDir), `${id}.json`), uppgift)

    // När nästa förekomst ersätts eller dras tillbaka måste också en
    // eventuell ångrakopia i en annan flik upphöra att gälla.
    if (befintlig.nastaId && befintlig.nastaId !== uppgift.nastaId) {
      borttagna.delete(join(uppgiftMapp(dataDir), `${befintlig.nastaId}.json`))
    }
    return hydrera(dataDir, uppgift)
  })
}

export async function taBortUppgift(dataDir, id, villkor) {
  return serialisera(listMapp(dataDir), async () => {
    const befintlig = await lasJson(join(uppgiftMapp(dataDir), `${id}.json`))
    if (befintlig?.typ !== 'uppgift') return false
    if (villkor !== undefined && villkor !== `"${befintlig.version}"`) {
      fel(409, 'Uppgiften har ändrats i en annan flik')
    }
    await kontrolleraBorttagning(dataDir, id)
    const fil = join(uppgiftMapp(dataDir), `${id}.json`)
    await rm(fil, { force: true })
    filÄndrad(fil)
    if (villkor) {
      städaBorttagna()
      if (borttagna.size >= 100) borttagna.delete(borttagna.keys().next().value)
      borttagna.set(fil, { uppgift: befintlig, utgår: Date.now() + 60_000 })
      if (typeof setTimeout === 'function') setTimeout(städaBorttagna, 60_000)?.unref?.()
    }
    return true
  })
}
