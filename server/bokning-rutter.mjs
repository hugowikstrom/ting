// Routing för bokningslänkar och arbetsgrupper. Två skilda dispatchers,
// eftersom de två ytorna har helt olika förutsättningar:
//
//   hanteraPublikBokning  — nås UTAN inloggning, anropas från ting.mjs före
//     autentiseringen. Allt här har tak per IP, svarar bara med lediga
//     tider och den egna bokningen, och läser aldrig ut något om ägarens
//     kalender. Ursprungsskyddet i ting.mjs gäller oförändrat: sidan ligger
//     på ting:s egen adress, så dess POST bär rätt Origin.
//
//   hanteraBokning        — ägarens egna vyer, anropas efter inloggningen
//     och kräver alltid ett konto.

import { lasKropp, svara, SÄKERHETS_HUVUDEN, dispositionHuvud } from './hjalp.mjs'
import { giltigtId, arDatum } from './lagring.mjs'
import { listaHändelser } from './kalender.mjs'
import {
  avboka,
  boka,
  bokaOm,
  bokningensIcs,
  hittaTypViaToken,
  klientadress,
  kontrolleraTak,
  lasBokning,
  lasProfil,
  lasTyp,
  ledigaTider,
  listaBokningar,
  listaTyper,
  nyckelStämmer,
  publikBokning,
  publikTyp,
  saneraProfil,
  skapaTyp,
  sparaProfil,
  sparaTyp,
  taBortTyp,
} from './bokning.mjs'
import {
  bokningsbaraFör,
  filtreraFörInsyn,
  insynFör,
  lasArbetsgrupp,
  listaArbetsgrupper,
  skapaArbetsgrupp,
  sparaArbetsgrupp,
  sparaMedlemskap,
  taBortArbetsgrupp,
  ärMedlem,
} from './arbetsgrupper.mjs'
import { lasAnvandare } from './personer.mjs'

const TIO_MINUTER = 10 * 60 * 1000
const EN_TIMME = 60 * 60 * 1000

function tak(res, nyckel, antal, fönster) {
  const vänta = kontrolleraTak(nyckel, antal, fönster)
  if (!vänta) return false
  svara(res, 429, { fel: 'För många försök. Vänta en stund och försök igen.', vanta: vänta })
  return true
}

async function kropp(req) {
  try {
    return JSON.parse(await lasKropp(req) || '{}')
  } catch (fel) {
    if (fel?.status) throw fel
    throw Object.assign(new Error('Ogiltig JSON'), { status: 400 })
  }
}

// Nyckeln kommer alltid i kroppen, aldrig i adressen: adressrader hamnar i
// proxyns logg (fynd 6 i sakerhet-granskning.md). Den publika sidan håller
// nyckeln i länkens fragment, som aldrig lämnar webbläsaren.
function nyckelUr(data) {
  return typeof data?.nyckel === 'string' ? data.nyckel : ''
}

export async function hanteraPublikBokning({ req, res, stig, url, dataDir }) {
  if (!stig.startsWith('/api/boka/')) return false
  // Inget svar på den publika vägen får cachas. 404 och 410 är
  // heuristiskt cachningsbara enligt HTTP, så en besökare som öppnade en
  // avstängd länk skulle annars fortsätta se "avstängd" långt efter att
  // ägaren slagit på den igen. Lediga tider ändras dessutom hela tiden.
  res.setHeader('Cache-Control', 'no-store')
  const ip = klientadress(req)

  const bokningsväg = stig.match(/^\/api\/boka\/bokning\/([^/]+)\/(visa|tider|avboka|boka-om)$/)
  if (bokningsväg) {
    if (req.method !== 'POST') return svara(res, 405, { fel: 'Metoden stöds inte' }), true
    // Taket skyddar både mot gissade nycklar och mot att någon avbokar i
    // mängd. Det räknar alla försök, även de som misslyckas.
    if (tak(res, `boka:nyckel:${ip}`, 40, TIO_MINUTER)) return true
    const [, id, vad] = bokningsväg
    if (!giltigtId(id)) return svara(res, 404, { fel: 'Bokningen finns inte' }), true
    const data = await kropp(req)
    const nyckel = nyckelUr(data)

    if (vad === 'visa') {
      const bokning = await lasBokning(dataDir, id)
      if (!bokning || !nyckelStämmer(nyckel, bokning.nyckelHash)) {
        return svara(res, 404, { fel: 'Bokningen finns inte' }), true
      }
      const typ = await lasTyp(dataDir, bokning.bokningstyp)
      return svara(res, 200, {
        bokning: publikBokning(bokning, typ),
        ics: await bokningensIcs(dataDir, bokning, typ, { metod: bokning.status === 'avbokad' ? 'CANCEL' : 'REQUEST' }),
      }), true
    }

    if (vad === 'tider') {
      // Ombokningens egen tidslista. Den egna bokningen räknas bort, så att
      // tiden man redan står på och tiderna intill den går att välja. Den
      // kräver bokningsnyckeln och går därför som POST, inte som GET med
      // nyckeln i adressen.
      const bokning = await lasBokning(dataDir, id)
      if (!bokning || !nyckelStämmer(nyckel, bokning.nyckelHash)) {
        return svara(res, 404, { fel: 'Bokningen finns inte' }), true
      }
      const typ = await lasTyp(dataDir, bokning.bokningstyp)
      if (!typ || !typ.aktiv) return svara(res, 410, { fel: 'Bokningslänken är avstängd' }), true
      const fran = typeof data?.fran === 'string' ? data.fran : ''
      const till = typeof data?.till === 'string' ? data.till : ''
      if ((fran && !arDatum(fran)) || (till && !arDatum(till))) {
        return svara(res, 400, { fel: 'Ogiltigt datum' }), true
      }
      return svara(res, 200, await ledigaTider(dataDir, typ, { fran, till, utanBokning: id })), true
    }

    if (vad === 'avboka') {
      const { bokning, typ } = await avboka(dataDir, id, nyckel, { orsak: data?.orsak })
      return svara(res, 200, {
        bokning: publikBokning(bokning, typ),
        ics: await bokningensIcs(dataDir, bokning, typ, { metod: 'CANCEL' }),
      }), true
    }

    const { bokning, typ } = await bokaOm(dataDir, id, nyckel, data)
    return svara(res, 200, {
      bokning: publikBokning(bokning, typ),
      ics: await bokningensIcs(dataDir, bokning, typ),
    }), true
  }

  const träff = stig.match(/^\/api\/boka\/([^/]+)(?:\/(tider|boka))?$/)
  if (!träff) return false
  const [, token, vad] = träff

  if (!vad) {
    if (req.method !== 'GET') return svara(res, 405, { fel: 'Metoden stöds inte' }), true
    if (tak(res, `boka:info:${ip}`, 300, TIO_MINUTER)) return true
    const typ = await hittaTypViaToken(dataDir, token)
    if (!typ) return svara(res, 404, { fel: 'Bokningslänken finns inte' }), true
    if (!typ.aktiv) return svara(res, 410, { fel: 'Bokningslänken är avstängd' }), true
    const värdar = []
    for (const resurs of typ.resurser) {
      const person = await lasAnvandare(dataDir, resurs.id)
      if (person?.namn) värdar.push(person.namn)
    }
    return svara(res, 200, { bokning: publikTyp(typ, värdar) }), true
  }

  if (vad === 'tider') {
    if (req.method !== 'GET') return svara(res, 405, { fel: 'Metoden stöds inte' }), true
    if (tak(res, `boka:tider:${ip}`, 240, TIO_MINUTER)) return true
    const typ = await hittaTypViaToken(dataDir, token)
    if (!typ) return svara(res, 404, { fel: 'Bokningslänken finns inte' }), true
    if (!typ.aktiv) return svara(res, 410, { fel: 'Bokningslänken är avstängd' }), true
    if (tak(res, `boka:tider:typ:${typ.id}`, 900, TIO_MINUTER)) return true
    const fran = url.searchParams.get('fran') ?? ''
    const till = url.searchParams.get('till') ?? ''
    if ((fran && !arDatum(fran)) || (till && !arDatum(till))) {
      return svara(res, 400, { fel: 'Ogiltigt datum' }), true
    }
    return svara(res, 200, await ledigaTider(dataDir, typ, { fran, till })), true
  }

  if (req.method !== 'POST') return svara(res, 405, { fel: 'Metoden stöds inte' }), true
  // En bokningssida kan spammas. Taket per IP stoppar den enskilde, taket
  // per bokningstyp stoppar en spridd skur mot samma länk.
  if (tak(res, `boka:ny:${ip}`, 12, TIO_MINUTER)) return true
  const typ = await hittaTypViaToken(dataDir, token)
  if (!typ) return svara(res, 404, { fel: 'Bokningslänken finns inte' }), true
  if (!typ.aktiv) return svara(res, 410, { fel: 'Bokningslänken är avstängd' }), true
  if (tak(res, `boka:ny:typ:${typ.id}`, 60, EN_TIMME)) return true
  const { bokning, nyckel } = await boka(dataDir, token, await kropp(req))
  return svara(res, 201, {
    bokning: publikBokning(bokning, typ),
    // Nyckeln lämnar servern en enda gång, här. På disken finns bara
    // hashen, och den loggas aldrig.
    nyckel,
    ics: await bokningensIcs(dataDir, bokning, typ),
  }), true
}

// --- Ägarens vyer -----------------------------------------------------

export async function hanteraBokning({ req, res, stig, url, dataDir, anvandare }) {
  const jag = anvandare?.id
  if (stig === '/api/bokning/typer') {
    if (req.method === 'GET') {
      return svara(res, 200, { typer: await listaTyper(dataDir, jag) }), true
    }
    if (req.method === 'POST') {
      return svara(res, 201, { bokningstyp: await skapaTyp(dataDir, await kropp(req), jag) }), true
    }
    return svara(res, 405, { fel: 'Metoden stöds inte' }), true
  }

  const typBokningar = stig.match(/^\/api\/bokning\/typer\/([^/]+)\/bokningar$/)
  if (typBokningar) {
    if (req.method !== 'GET') return svara(res, 405, { fel: 'Metoden stöds inte' }), true
    const typ = await lasTyp(dataDir, typBokningar[1])
    if (!typ) return svara(res, 404, { fel: 'Bokningstypen finns inte' }), true
    // Den som bokat har lämnat namn och e-postadress. De är personuppgifter
    // och visas bara för kalenderns ägare.
    if (typ.agare !== jag) return svara(res, 403, { fel: 'Bara ägaren ser bokningarna' }), true
    const bokningar = (await listaBokningar(dataDir, { bokningstyp: typ.id }))
      .map((post) => publikBokning(post))
    return svara(res, 200, { bokningar }), true
  }

  const typväg = stig.match(/^\/api\/bokning\/typer\/([^/]+)$/)
  if (typväg) {
    const id = typväg[1]
    if (!giltigtId(id)) return svara(res, 404, { fel: 'Hittades inte' }), true
    if (req.method === 'GET') {
      const typ = await lasTyp(dataDir, id)
      if (!typ || typ.agare !== jag) return svara(res, 404, { fel: 'Bokningstypen finns inte' }), true
      return svara(res, 200, { bokningstyp: typ }), true
    }
    if (req.method === 'PUT') {
      return svara(res, 200, { bokningstyp: await sparaTyp(dataDir, id, await kropp(req), jag) }), true
    }
    if (req.method === 'DELETE') {
      return svara(res, 200, await taBortTyp(dataDir, id, jag)), true
    }
    return svara(res, 405, { fel: 'Metoden stöds inte' }), true
  }

  const icsVäg = stig.match(/^\/api\/bokning\/bokningar\/([^/]+)\/ics$/)
  if (icsVäg) {
    if (req.method !== 'GET') return svara(res, 405, { fel: 'Metoden stöds inte' }), true
    const bokning = await lasBokning(dataDir, icsVäg[1])
    const typ = bokning ? await lasTyp(dataDir, bokning.bokningstyp) : null
    if (!bokning || typ?.agare !== jag) return svara(res, 404, { fel: 'Bokningen finns inte' }), true
    const text = await bokningensIcs(dataDir, bokning, typ, {
      metod: bokning.status === 'avbokad' ? 'CANCEL' : 'REQUEST',
    })
    res.writeHead(200, {
      ...SÄKERHETS_HUVUDEN,
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': dispositionHuvud('attachment', 'bokning.ics'),
      'Cache-Control': 'no-store',
    })
    res.end(text)
    return true
  }

  if (stig === '/api/bokning/profil') {
    if (req.method === 'GET') {
      return svara(res, 200, { profil: (await lasProfil(dataDir, jag)) ?? saneraProfil({}, jag) }), true
    }
    if (req.method === 'PUT') {
      return svara(res, 200, { profil: await sparaProfil(dataDir, jag, await kropp(req)) }), true
    }
    return svara(res, 405, { fel: 'Metoden stöds inte' }), true
  }

  // Vilka som går att lägga till som resurs: de som själva har gjort sig
  // bokningsbara i en arbetsgrupp vi delar. Inget annat sätt finns.
  if (stig === '/api/bokning/resurser' && req.method === 'GET') {
    const karta = await bokningsbaraFör(dataDir, jag)
    const ut = []
    for (const [id, post] of karta) {
      const profil = await lasProfil(dataDir, id)
      if (!profil?.bokningsbar) continue
      const person = await lasAnvandare(dataDir, id)
      if (!person) continue
      ut.push({ id, namn: person.namn, grupper: post.grupper })
    }
    return svara(res, 200, { resurser: ut }), true
  }

  return hanteraArbetsgrupper({ req, res, stig, url, dataDir, anvandare })
}

async function hanteraArbetsgrupper({ req, res, stig, url, dataDir, anvandare }) {
  const jag = anvandare?.id
  if (stig === '/api/arbetsgrupper') {
    if (req.method === 'GET') {
      const grupper = await listaArbetsgrupper(dataDir, jag)
      return svara(res, 200, { grupper: await medNamn(dataDir, grupper) }), true
    }
    if (req.method === 'POST') {
      const grupp = await skapaArbetsgrupp(dataDir, await kropp(req), jag)
      return svara(res, 201, { grupp: (await medNamn(dataDir, [grupp]))[0] }), true
    }
    return svara(res, 405, { fel: 'Metoden stöds inte' }), true
  }

  const medlemskap = stig.match(/^\/api\/arbetsgrupper\/([^/]+)\/medlemskap$/)
  if (medlemskap) {
    if (req.method !== 'PUT') return svara(res, 405, { fel: 'Metoden stöds inte' }), true
    const grupp = await sparaMedlemskap(dataDir, medlemskap[1], jag, await kropp(req))
    return svara(res, 200, { grupp: (await medNamn(dataDir, [grupp]))[0] }), true
  }

  const gruppkalender = stig.match(/^\/api\/arbetsgrupper\/([^/]+)\/kalender$/)
  if (gruppkalender) {
    if (req.method !== 'GET') return svara(res, 405, { fel: 'Metoden stöds inte' }), true
    const grupp = await lasArbetsgrupp(dataDir, gruppkalender[1])
    // Bara den som själv är medlem ser gruppens kalender. En inbjuden som
    // inte svarat ser ingenting.
    if (!grupp || !ärMedlem(grupp, jag)) return svara(res, 404, { fel: 'Arbetsgruppen finns inte' }), true
    const fran = url.searchParams.get('fran') ?? ''
    const till = url.searchParams.get('till') ?? ''
    if (!arDatum(fran) || !arDatum(till)) return svara(res, 400, { fel: 'Ange från- och till-datum' }), true
    const händelser = await listaHändelser(dataDir, { fran, till })
    const personer = []
    for (const medlem of grupp.medlemmar) {
      if (medlem.medlemskap !== 'medlem') continue
      const person = await lasAnvandare(dataDir, medlem.id)
      if (!person) continue
      // Insynen avgörs av medlemmens eget val, inte av vem som frågar. Den
      // egna raden visas alltid med detaljer.
      const insyn = medlem.id === jag ? 'detaljer' : insynFör(grupp, medlem.id)
      const mina = händelser
        .filter((h) => h.skapadAv === medlem.id || (h.deltagare ?? []).some((d) => d.id === medlem.id))
        .map((h) => filtreraFörInsyn(h, insyn))
      personer.push({ id: medlem.id, namn: person.namn, insyn, handelser: mina })
    }
    return svara(res, 200, { grupp: { id: grupp.id, namn: grupp.namn }, personer }), true
  }

  const gruppväg = stig.match(/^\/api\/arbetsgrupper\/([^/]+)$/)
  if (gruppväg) {
    const id = gruppväg[1]
    if (!giltigtId(id)) return svara(res, 404, { fel: 'Hittades inte' }), true
    if (req.method === 'GET') {
      const grupp = await lasArbetsgrupp(dataDir, id)
      if (!grupp || !(grupp.agare === jag || grupp.medlemmar?.some((m) => m.id === jag))) {
        return svara(res, 404, { fel: 'Arbetsgruppen finns inte' }), true
      }
      return svara(res, 200, { grupp: (await medNamn(dataDir, [grupp]))[0] }), true
    }
    if (req.method === 'PUT') {
      const grupp = await sparaArbetsgrupp(dataDir, id, await kropp(req), jag)
      return svara(res, 200, { grupp: (await medNamn(dataDir, [grupp]))[0] }), true
    }
    if (req.method === 'DELETE') {
      return svara(res, 200, await taBortArbetsgrupp(dataDir, id, jag)), true
    }
    return svara(res, 405, { fel: 'Metoden stöds inte' }), true
  }

  return false
}

// Medlemslistan bär bara id på disk. Namn och e-post slås upp vid läsning,
// precis som kalenderns deltagare, så att en namnändring slår igenom.
async function medNamn(dataDir, grupper) {
  const ut = []
  for (const grupp of grupper) {
    const medlemmar = []
    for (const medlem of grupp.medlemmar ?? []) {
      const person = await lasAnvandare(dataDir, medlem.id)
      medlemmar.push({
        ...medlem,
        namn: person?.namn ?? 'Borttagen',
        epost: person?.epost ?? '',
      })
    }
    ut.push({ ...grupp, medlemmar })
  }
  return ut
}
