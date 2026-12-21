// Arbetsgrupper: en ägare, ett antal medlemmar och ett uttryckligt val per
// medlem om vad gruppen får se i kalendern.
//
// Varför inte `anvandare.grupper`? Det fältet finns redan, men det är
// domängrupper (`theoffice`) som delas ut när en adress på en känd domän har
// bekräftats, och säkerhetsgranskningens fynd 6 handlar om just att fältet
// bara får ändras av admin. Att låta en gruppägare skriva i det vore att
// öppna samma hål igen, och domängrupperna har varken ägare eller insynsval.
// Arbetsgrupper är därför egna objekt bredvid — inte ett andra system för
// samma sak, utan ett begrepp för något annat: vem som delar kalender med
// vem. Kontakternas `grupp`/`etiketter` är rena etiketter och har inte
// heller någon medlemsförteckning att bygga på.
//
// Två saker hålls isär, som i Google Kalender och Outlook:
//   insyn: 'upptagen'  — gruppen ser att tiden är tagen, ingenting annat.
//   insyn: 'detaljer'  — gruppen ser titel, plats och deltagare.
// 'upptagen' är standard, och bara medlemmen själv kan höja sin egen insyn.
// Samma sak med `bokningsbar`: ingen kan göra någon annan bokningsbar.

import { join } from 'node:path'
import {
  giltigtId,
  lasJson,
  listaJson,
  nuIso,
  saneraEnkelText,
  serialisera,
  skapaId,
  skrivJson,
} from './lagring.mjs'
import { lasAnvandare } from './personer.mjs'

const MAX_GRUPPER = 50
const MAX_MEDLEMMAR = 50
export const INSYN = ['upptagen', 'detaljer']
export const MEDLEMSKAP = ['inbjuden', 'medlem', 'nekad']

function fel(status, meddelande) {
  throw Object.assign(new Error(meddelande), { status })
}

export function arbetsgruppMapp(dataDir) {
  return join(dataDir, 'arbetsgrupper')
}

function gruppfil(dataDir, id) {
  return join(arbetsgruppMapp(dataDir), `${id}.json`)
}

function saneraMedlem(indata, { ägare = false } = {}) {
  return {
    id: indata.id,
    // Ägaren är med från start; andra bjuds in och svarar själva.
    medlemskap: ägare ? 'medlem' : 'inbjuden',
    insyn: 'upptagen',
    bokningsbar: ägare ? Boolean(indata.bokningsbar) : false,
    svarad: ägare ? nuIso() : null,
  }
}

export async function lasArbetsgrupp(dataDir, id) {
  if (!giltigtId(id)) return null
  const post = await lasJson(gruppfil(dataDir, id))
  return post?.typ === 'arbetsgrupp' ? post : null
}

export async function listaArbetsgrupper(dataDir, personId = null) {
  const alla = (await listaJson(arbetsgruppMapp(dataDir)))
    .filter((post) => post?.typ === 'arbetsgrupp' && giltigtId(post.id))
  const mina = personId
    ? alla.filter((post) => post.agare === personId || post.medlemmar?.some((m) => m.id === personId))
    : alla
  return mina.sort((a, b) => String(a.namn).localeCompare(String(b.namn), 'sv'))
}

export function ärMedlem(grupp, personId) {
  if (!grupp || !personId) return false
  return grupp.medlemmar?.some((m) => m.id === personId && m.medlemskap === 'medlem') === true
}

// Insynen gäller vad gruppen får se om personen. Ägaren har ingen gräddfil:
// också ägaren ser bara upptagen-tid tills medlemmen själv väljer detaljer.
export function insynFör(grupp, personId) {
  const medlem = grupp?.medlemmar?.find((m) => m.id === personId)
  return medlem?.medlemskap === 'medlem' && medlem.insyn === 'detaljer' ? 'detaljer' : 'upptagen'
}

async function kontrolleraPersoner(dataDir, idn) {
  const ut = []
  for (const id of idn) {
    if (!giltigtId(id) || ut.includes(id)) continue
    if (!(await lasAnvandare(dataDir, id))) fel(400, 'En av personerna finns inte')
    ut.push(id)
  }
  return ut
}

export async function skapaArbetsgrupp(dataDir, indata, agare) {
  if (!giltigtId(agare)) fel(403, 'Bara inloggade kan skapa arbetsgrupper')
  const namn = saneraEnkelText(indata?.namn, 60)
  if (!namn) fel(400, 'Arbetsgruppen behöver ett namn')
  const inbjudna = (await kontrolleraPersoner(dataDir, Array.isArray(indata?.medlemmar) ? indata.medlemmar.slice(0, MAX_MEDLEMMAR) : []))
    .filter((id) => id !== agare)
  return serialisera('arbetsgrupper', async () => {
    const antal = (await listaArbetsgrupper(dataDir)).length
    if (antal >= MAX_GRUPPER) fel(400, 'Det finns redan för många arbetsgrupper')
    const nu = nuIso()
    const grupp = {
      id: skapaId(),
      typ: 'arbetsgrupp',
      namn,
      beskrivning: saneraEnkelText(indata?.beskrivning, 300),
      agare,
      medlemmar: [
        saneraMedlem({ id: agare, bokningsbar: true }, { ägare: true }),
        ...inbjudna.map((id) => saneraMedlem({ id })),
      ],
      version: 1,
      skapad: nu,
      andrad: nu,
    }
    await skrivJson(gruppfil(dataDir, grupp.id), grupp)
    return grupp
  })
}

export async function sparaArbetsgrupp(dataDir, id, indata, personId) {
  const nya = Array.isArray(indata?.medlemmar)
    ? await kontrolleraPersoner(dataDir, indata.medlemmar.slice(0, MAX_MEDLEMMAR))
    : null
  return serialisera('arbetsgrupper', async () => {
    const grupp = await lasArbetsgrupp(dataDir, id)
    if (!grupp) fel(404, 'Arbetsgruppen finns inte')
    if (grupp.agare !== personId) fel(403, 'Bara ägaren ändrar arbetsgruppen')
    if (indata?.namn !== undefined) {
      const namn = saneraEnkelText(indata.namn, 60)
      if (!namn) fel(400, 'Arbetsgruppen behöver ett namn')
      grupp.namn = namn
    }
    if (indata?.beskrivning !== undefined) grupp.beskrivning = saneraEnkelText(indata.beskrivning, 300)
    if (nya) {
      const kvar = [grupp.agare, ...nya.filter((p) => p !== grupp.agare)]
      // Den som redan svarat behåller sitt svar, sin insyn och sitt
      // samtycke till bokning. Ägaren kan bjuda in och plocka bort, men
      // aldrig skriva någon annans val.
      grupp.medlemmar = kvar.map((medlemsId) =>
        grupp.medlemmar.find((m) => m.id === medlemsId) ??
        saneraMedlem({ id: medlemsId }, { ägare: medlemsId === grupp.agare }))
    }
    grupp.version += 1
    grupp.andrad = nuIso()
    await skrivJson(gruppfil(dataDir, grupp.id), grupp)
    return grupp
  })
}

// Medlemmens eget svar: gå med eller tacka nej, och vad gruppen får se.
export async function sparaMedlemskap(dataDir, id, personId, indata) {
  return serialisera('arbetsgrupper', async () => {
    const grupp = await lasArbetsgrupp(dataDir, id)
    if (!grupp) fel(404, 'Arbetsgruppen finns inte')
    const medlem = grupp.medlemmar?.find((m) => m.id === personId)
    if (!medlem) fel(404, 'Arbetsgruppen finns inte')
    if (indata?.medlemskap !== undefined) {
      if (!MEDLEMSKAP.includes(indata.medlemskap)) fel(400, 'Ogiltigt svar')
      if (personId === grupp.agare && indata.medlemskap !== 'medlem') fel(400, 'Ägaren är alltid medlem')
      medlem.medlemskap = indata.medlemskap
      medlem.svarad = nuIso()
    }
    if (indata?.insyn !== undefined) {
      if (!INSYN.includes(indata.insyn)) fel(400, 'Ogiltig insyn')
      medlem.insyn = indata.insyn
    }
    if (indata?.bokningsbar !== undefined) medlem.bokningsbar = indata.bokningsbar === true
    grupp.version += 1
    grupp.andrad = nuIso()
    await skrivJson(gruppfil(dataDir, grupp.id), grupp)
    return grupp
  })
}

export async function taBortArbetsgrupp(dataDir, id, personId) {
  return serialisera('arbetsgrupper', async () => {
    const grupp = await lasArbetsgrupp(dataDir, id)
    if (!grupp) fel(404, 'Arbetsgruppen finns inte')
    if (grupp.agare !== personId) fel(403, 'Bara ägaren tar bort arbetsgruppen')
    const { rm } = await import('node:fs/promises')
    await rm(gruppfil(dataDir, id), { force: true })
    return { borttagen: id }
  })
}

// De personer som gått med på att vara bokningsbara i någon grupp där
// `personId` själv är medlem. Det är den enda vägen in i en bokningslänk:
// att känna till ett person-id räcker inte.
export async function bokningsbaraFör(dataDir, personId) {
  const grupper = await listaArbetsgrupper(dataDir, personId)
  const ut = new Map()
  for (const grupp of grupper) {
    if (!ärMedlem(grupp, personId)) continue
    for (const medlem of grupp.medlemmar ?? []) {
      if (medlem.medlemskap !== 'medlem' || !medlem.bokningsbar) continue
      if (!ut.has(medlem.id)) ut.set(medlem.id, { id: medlem.id, grupper: [] })
      ut.get(medlem.id).grupper.push({ id: grupp.id, namn: grupp.namn })
    }
  }
  return ut
}

export async function fårBokaFör(dataDir, agare, personId) {
  if (personId === agare) return true
  return (await bokningsbaraFör(dataDir, agare)).has(personId)
}

// Vad en medlem får se om de andra i gruppen. Händelserna kommer utifrån;
// här avgörs bara hur mycket av varje händelse som får följa med.
export function filtreraFörInsyn(händelse, insyn) {
  if (insyn === 'detaljer') {
    return {
      id: händelse.id,
      titel: händelse.titel,
      plats: händelse.plats,
      helaDagen: händelse.helaDagen,
      startDatum: händelse.startDatum,
      startTid: händelse.startTid,
      slutDatum: händelse.slutDatum,
      slutTid: händelse.slutTid,
      deltagare: (händelse.deltagare ?? []).map((d) => ({ id: d.id, namn: d.namn })),
      insyn: 'detaljer',
    }
  }
  // Upptagen-tid: ingen titel, ingen plats, inga deltagare, inget id som
  // går att slå upp. Bara att tiden är tagen.
  return {
    helaDagen: händelse.helaDagen,
    startDatum: händelse.startDatum,
    startTid: händelse.startTid,
    slutDatum: händelse.slutDatum,
    slutTid: händelse.slutTid,
    insyn: 'upptagen',
  }
}
