// Samlad dispatch för kontorets nya API:er. ting.mjs anropar den här före
// /api/-404:an, så den linjära routingen kan växa utan att ting.mjs fylls av
// varje app. Varje appmodul sköter sin egen lagring och sanering.

import { lasKropp, lasRakropp, svara, SÄKERHETS_HUVUDEN, dispositionHuvud, MAX_KROPP } from './hjalp.mjs'
import { arDatum, giltigtId } from './lagring.mjs'
import {
  lasLista,
  lasUppgift,
  listaEtiketter,
  listaListor,
  listaUppgifter,
  säkerställStandardLista,
  skapaLista,
  skapaUppgift,
  sparaLista,
  sparaUppgift,
  taBortLista,
  taBortUppgift,
} from './uppgifter.mjs'
import {
  förhandsgranskaICS,
  genereraICSKatalog,
  mötesfil,
  importeraICS,
  listaKalendrar,
  skapaKalender,
  sparaDelAvSerie,
  sparaKalender,
  taBortKalender,
  lasHändelse,
  listaHändelser,
  skapaHändelse,
  sparaHändelse,
  sättSvar,
  taBortHändelse,
} from './kalender.mjs'
import { randomUUID } from 'node:crypto'
import {
  föreslåSvar,
  glömLärande,
  läsInställningar,
  läsLärande,
  lärAvSvar,
  skickaSnabbsvar,
  sparaInställningar,
  säkerställNyckel,
  taEmot,
} from './inkorg.mjs'
import {
  aktivaDeltagare,
  ärInsläppt,
  anslutRum,
  kontrolleraMötesklient,
  kopplaBort,
  lasRum,
  listaRum,
  lämnaRum,
  publiktRum,
  rösta,
  skapaOmröstning,
  avslutaOmröstning,
  signalera,
  skapaRum,
  skickaChatt,
  skickaReaktion,
  skrivHeartbeat,
  tystaAlla,
  släppIn,
  nekaTillträde,
  uppdateraMedia,
} from './moten.mjs'
import {
  arkiveraTråd,
  flyttaTråd,
  lasMeddelande,
  lasTråd,
  listaTrådar,
  mailÖversikt,
  markeraTrådLäst,
  markeraTrådOläst,
  skapaMeddelande,
  skickaMeddelande,
  sparaMeddelande,
  stjärnaMeddelande,
  sättEtikettFärg,
  taBortMeddelande,
  återställTråd,
  listaMeddelanden,
  filterRegler,
  läggTillFilterRegel,
  taBortFilterRegel,
  listaMallar,
  sparaMall,
  taBortMall,
  stjärnaTråd,
  ångraSändning,
  ÅNGRA_SÄNDNING_MS,
} from './mail.mjs'
import {
  genereraVCard,
  genereraVCardKatalog,
  importeraPersoner,
  kommandeFodelsedagar,
  lasPerson,
  listaAllaPersoner,
  listaAnvandare,
  listaForetag,
  listaGrupper,
  listaKontakter,
  publikAnvandare,
  publikKontakt,
  publikPerson,
  sparaAnvandare,
  skapaKontakt,
  sparaKontakt,
  sökPersoner,
  hanteraPapperskorg,
  slåIhopKontakter,
  taBortKontakt,
  tolkaImportfil,
  växlaFavorit,
} from './personer.mjs'

async function läsKropp(req) {
  try {
    return JSON.parse((await lasKropp(req)) || '{}')
  } catch {
    const fel = new Error('Ogiltig JSON')
    fel.status = 400
    throw fel
  }
}

function konfliktSvar(fel) {
  return {
    fel: fel.message,
    ...(fel.aktuell ? { aktuell: fel.aktuell } : {}),
  }
}

function hanterarFel(res, fel) {
  if (fel?.status) {
    svara(res, fel.status, konfliktSvar(fel))
    return true
  }
  throw fel
}

// Även väntande och påbörjade anslutningar upptar en plats. Begränsa
// antalet öppna svar, oberoende av rum, webbläsarsession och klient-id.
const MÖTESSTRÖMTAK = 4
const mötesströmmar = new Map()

function nekaFulltKonto(res, konto) {
  if ((mötesströmmar.get(konto) ?? 0) < MÖTESSTRÖMTAK) return false
  svara(res, 429, {
    fel: `Kontot har redan ${MÖTESSTRÖMTAK} öppna mötesanslutningar. Stäng en mötesflik och försök igen.`,
  })
  return true
}

export async function hanteraKontor({ req, res, stig, url, dataDir, anvandare, ai = {} }) {
  try {
    // --- Personer (användare + kontakter) ---------------------------
    if (stig === '/api/personer' && req.method === 'GET') {
      const resultat = await sökPersoner(dataDir, {
        avdelningar: url.searchParams.get('avdelningar') === '1',
        q: url.searchParams.get('q') ?? '',
        typ: url.searchParams.get('typ') ?? '',
        grupp: url.searchParams.get('grupp') ?? '',
        foretag: url.searchParams.get('foretag') ?? '',
        offset: Number(url.searchParams.get('offset')) || 0,
        limit: Number(url.searchParams.get('limit')) || 50,
      })
      svara(res, 200, resultat)
      return true
    }

    if (stig === '/api/personer/grupper' && req.method === 'GET') {
      svara(res, 200, { grupper: await listaGrupper(dataDir) })
      return true
    }

    if (stig === '/api/personer/foretag' && req.method === 'GET') {
      svara(res, 200, { foretag: await listaForetag(dataDir) })
      return true
    }

    if (stig === '/api/personer/fodelsedagar' && req.method === 'GET') {
      const fodelsedagar = await kommandeFodelsedagar(dataDir, {
        idag: url.searchParams.get('idag') ?? '',
        dagar: Number(url.searchParams.get('dagar')) || 30,
      })
      svara(res, 200, { fodelsedagar })
      return true
    }

    const personAktivitetTräff = stig.match(/^\/api\/personer\/([^/]+)\/aktivitet$/)
    if (personAktivitetTräff && req.method === 'GET') {
      const id = personAktivitetTräff[1]
      if (!giltigtId(id)) {
        svara(res, 404, { fel: 'Personen finns inte' })
        return true
      }
      const [meddelanden, händelser] = await Promise.all([
        listaMeddelanden(dataDir),
        listaHändelser(dataDir),
      ])
      const innehåller = (lista, pid) => Array.isArray(lista) && lista.some((p) => p?.id === pid)

      let senastKontaktad = null
      for (const m of meddelanden) {
        const mellanDem =
          (m.fran?.id === anvandare.id && (innehåller(m.till, id) || innehåller(m.kopia, id))) ||
          (m.fran?.id === id && (innehåller(m.till, anvandare.id) || innehåller(m.kopia, anvandare.id)))
        if (!mellanDem) continue
        if (!senastKontaktad || m.datum > senastKontaktad) senastKontaktad = m.datum
      }
      for (const h of händelser) {
        if (!innehåller(h.deltagare, id) || !innehåller(h.deltagare, anvandare.id)) continue
        const datum = h.andrad ?? h.startDatum
        if (!senastKontaktad || datum > senastKontaktad) senastKontaktad = datum
      }

      const idag = new Date().toISOString().slice(0, 10)
      const gemensammaMöten = händelser
        .filter((h) => h.startDatum >= idag && innehåller(h.deltagare, id) && innehåller(h.deltagare, anvandare.id))
        .sort((a, b) => a.startDatum.localeCompare(b.startDatum) || String(a.startTid ?? '').localeCompare(String(b.startTid ?? '')))
        .slice(0, 10)
        .map((h) => ({ id: h.id, titel: h.titel, startDatum: h.startDatum, startTid: h.startTid, helaDagen: h.helaDagen }))

      // Tidslinje: det som faktiskt hänt mellan oss, senast först. Brev och
      // möten blandas i samma lista så att historiken går att läsa i ett
      // svep i stället för app för app.
      const tidslinje = []
      for (const m of meddelanden) {
        const frånMig = m.fran?.id === anvandare.id &&
          (innehåller(m.till, id) || innehåller(m.kopia, id))
        const tillMig = m.fran?.id === id &&
          (innehåller(m.till, anvandare.id) || innehåller(m.kopia, anvandare.id))
        if (!frånMig && !tillMig) continue
        tidslinje.push({
          // Tråden, inte brevet: det är tråden Mail kan öppna via adressen.
          typ: frånMig ? 'brev-ut' : 'brev-in',
          id: m.trad ?? m.id,
          titel: m.amne || '(utan ämne)',
          datum: m.datum,
        })
      }
      for (const h of händelser) {
        if (!innehåller(h.deltagare, id) || !innehåller(h.deltagare, anvandare.id)) continue
        tidslinje.push({
          typ: 'mote',
          id: h.id,
          startDatum: h.startDatum,
          titel: h.titel,
          datum: h.startTid ? `${h.startDatum}T${h.startTid}` : h.startDatum,
          helaDagen: Boolean(h.helaDagen),
        })
      }
      tidslinje.sort((a, b) => String(b.datum).localeCompare(String(a.datum)))

      svara(res, 200, { senastKontaktad, gemensammaMöten, tidslinje: tidslinje.slice(0, 20) })
      return true
    }

    const förhandsgranska = stig === '/api/personer/forhandsgranska'
    if ((förhandsgranska || stig === '/api/personer/importera') && req.method === 'POST') {
      const buffer = await lasRakropp(req, MAX_KROPP)
      const filnamn = url.searchParams.get('namn') ?? ''
      const poster = tolkaImportfil(buffer.toString('utf8'), filnamn)
      if (!poster.length) {
        svara(res, 400, { fel: 'Hittade inga kontakter att importera i filen.' })
        return true
      }
      // Samma tak som den samlade importen i import.mjs. Ett minimalt vCard
      // är ett par rader, så en fil inom kroppsgränsen rymmer över hundra
      // tusen kort — och varje kort blir en egen fil på disk.
      if (poster.length > 2000) {
        svara(res, 413, { fel: 'Välj högst 2 000 poster i taget' })
        return true
      }
      svara(res, 200, await importeraPersoner(dataDir, poster, { förhandsgranska }))
      return true
    }

    if (stig === '/api/personer/vcard' && req.method === 'GET') {
      // Utan id exporteras hela katalogen. Med id exporteras just de
      // personerna, i katalogens ordning, så att ett urval kan tas med.
      const valda = new Set(url.searchParams.getAll('id').filter(giltigtId))
      const alla = await listaAllaPersoner(dataDir)
      const text = genereraVCardKatalog(
        valda.size ? alla.filter((person) => valda.has(person.id)) : alla,
      )
      res.writeHead(200, {
        ...SÄKERHETS_HUVUDEN,
        'Content-Type': 'text/vcard; charset=utf-8',
        'Content-Disposition': dispositionHuvud('attachment', 'kontakter.vcf'),
        'Cache-Control': 'no-store',
      })
      res.end(text)
      return true
    }

    const personTräff = stig.match(/^\/api\/personer\/([^/]+)$/)
    if (personTräff) {
      if (req.method !== 'GET') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      if (!giltigtId(personTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      const person = await lasPerson(dataDir, personTräff[1])
      if (!person) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      svara(res, 200, { person })
      return true
    }

    // --- Användare ---------------------------------------------------
    if (stig === '/api/anvandare' && req.method === 'GET') {
      const anvandare = (await listaAnvandare(dataDir)).map(publikAnvandare)
      svara(res, 200, { anvandare })
      return true
    }

    const anvandareTräff = stig.match(/^\/api\/anvandare\/([^/]+)$/)
    if (anvandareTräff) {
      if (!giltigtId(anvandareTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      if (req.method === 'GET') {
        const person = await lasPerson(dataDir, anvandareTräff[1])
        if (!person || person.typ !== 'anvandare') {
          svara(res, 404, { fel: 'Hittades inte' })
          return true
        }
        svara(res, 200, { anvandare: person })
        return true
      }
      if (req.method !== 'PUT') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      const indata = await läsKropp(req)
      const sparad = await sparaAnvandare(dataDir, anvandareTräff[1], indata, {
        ärAdmin: anvandare?.roll === 'admin',
        aktuellId: anvandare?.id ?? null,
      })
      svara(res, 200, { anvandare: publikAnvandare(sparad) })
      return true
    }

    // --- Uppgifter (TDL) ---------------------------------------------
    if (stig === '/api/uppgifter/listor' && req.method === 'GET') {
      await säkerställStandardLista(dataDir)
      svara(res, 200, { listor: await listaListor(dataDir) })
      return true
    }

    if (stig === '/api/uppgifter/listor' && req.method === 'POST') {
      const lista = await skapaLista(dataDir, await läsKropp(req))
      svara(res, 201, { lista })
      return true
    }

    const listaTräff = stig.match(/^\/api\/uppgifter\/listor\/([^/]+)$/)
    if (listaTräff) {
      if (!giltigtId(listaTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      if (req.method === 'GET') {
        const lista = await lasLista(dataDir, listaTräff[1])
        if (!lista) {
          svara(res, 404, { fel: 'Hittades inte' })
          return true
        }
        svara(res, 200, { lista })
        return true
      }
      if (req.method === 'PUT') {
        const lista = await sparaLista(dataDir, listaTräff[1], await läsKropp(req))
        svara(res, 200, { lista })
        return true
      }
      if (req.method === 'DELETE') {
        const borttagen = await taBortLista(dataDir, listaTräff[1])
        if (!borttagen) {
          svara(res, 404, { fel: 'Hittades inte' })
          return true
        }
        svara(res, 204, null)
        return true
      }
      svara(res, 405, { fel: 'Metoden stöds inte' })
      return true
    }

    if (stig === '/api/uppgifter' && req.method === 'GET') {
      const fran = url.searchParams.get('fran') ?? ''
      const till = url.searchParams.get('till') ?? ''
      if (fran && !arDatum(fran)) {
        svara(res, 400, { fel: 'Ogiltigt från-datum' })
        return true
      }
      if (till && !arDatum(till)) {
        svara(res, 400, { fel: 'Ogiltigt till-datum' })
        return true
      }
      const uppgifter = await listaUppgifter(dataDir, {
        lista: url.searchParams.get('lista') ?? '',
        status: url.searchParams.get('status') ?? 'alla',
        fran,
        till,
        q: url.searchParams.get('q') ?? '',
        etikett: url.searchParams.get('etikett') ?? '',
      })
      svara(res, 200, { uppgifter })
      return true
    }

    // Alla etiketter i arbetsytan. Filterraden behöver dem även när den
    // aktuella vyn redan är filtrerad till en enda etikett.
    if (stig === '/api/uppgifter/etiketter' && req.method === 'GET') {
      svara(res, 200, { etiketter: await listaEtiketter(dataDir) })
      return true
    }

    if (stig === '/api/uppgifter/uppgifter' && req.method === 'POST') {
      const uppgift = await skapaUppgift(dataDir, await läsKropp(req), {
        skapadAv: anvandare?.id ?? null,
      })
      svara(res, 201, { uppgift })
      return true
    }

    const uppgiftTräff = stig.match(/^\/api\/uppgifter\/uppgifter\/([^/]+)$/)
    if (uppgiftTräff) {
      if (!giltigtId(uppgiftTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      if (req.method === 'GET') {
        const uppgift = await lasUppgift(dataDir, uppgiftTräff[1])
        if (!uppgift) {
          svara(res, 404, { fel: 'Hittades inte' })
          return true
        }
        svara(res, 200, { uppgift })
        return true
      }
      if (req.method === 'PUT') {
        const uppgift = await sparaUppgift(dataDir, uppgiftTräff[1], await läsKropp(req))
        svara(res, 200, { uppgift })
        return true
      }
      if (req.method === 'DELETE') {
        const borttagen = await taBortUppgift(dataDir, uppgiftTräff[1], req.headers['if-match'])
        if (!borttagen) {
          svara(res, 404, { fel: 'Hittades inte' })
          return true
        }
        svara(res, 204, null)
        return true
      }
      svara(res, 405, { fel: 'Metoden stöds inte' })
      return true
    }

    // --- Kalender ----------------------------------------------------
    if (stig === '/api/kalender' && req.method === 'GET') {
      const fran = url.searchParams.get('fran') ?? ''
      const till = url.searchParams.get('till') ?? ''
      if (fran && !arDatum(fran)) {
        svara(res, 400, { fel: 'Ogiltigt från-datum' })
        return true
      }
      if (till && !arDatum(till)) {
        svara(res, 400, { fel: 'Ogiltigt till-datum' })
        return true
      }
      const handelser = await listaHändelser(dataDir, { fran, till })
      svara(res, 200, { handelser })
      return true
    }

    if (stig === '/api/kalender' && req.method === 'POST') {
      const handelse = await skapaHändelse(dataDir, await läsKropp(req), {
        skapadAv: anvandare?.id ?? null,
      })
      svara(res, 201, { handelse })
      return true
    }

    if (stig === '/api/kalender/ics' && req.method === 'GET') {
      // Obunden fråga medvetet: en ics-export ska innehålla seriernas
      // RRULE-definitioner, inte expanderade enskilda förekomster (som skulle
      // ge flera VEVENT med samma UID och en felaktig öppen RRULE var).
      const handelser = await listaHändelser(dataDir, {})
      res.writeHead(200, {
        ...SÄKERHETS_HUVUDEN,
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': dispositionHuvud('attachment', 'kalender.ics'),
        'Cache-Control': 'no-store',
      })
      res.end(genereraICSKatalog(handelser))
      return true
    }

    if (stig === '/api/kalender/importera' && req.method === 'POST') {
      const buffer = await lasRakropp(req, MAX_KROPP)
      const text = buffer.toString('utf8')
      // ?granska=1 visar vad importen skulle göra utan att spara något.
      if (url.searchParams.get('granska')) {
        const poster = await förhandsgranskaICS(dataDir, text, anvandare)
        svara(res, 200, { poster: poster.slice(0, 500), totalt: poster.length })
        return true
      }
      // Den lokala varianten svarar undefined för en parameter som saknas.
      const valda = url.searchParams.get('valj') ?? null
      const resultat = await importeraICS(dataDir, text, {
        jag: anvandare,
        skapadAv: anvandare?.id ?? null,
        välj: valda === null
          ? null
          : new Set(valda.split(',').map(Number).filter((n) => Number.isInteger(n) && n >= 0)),
        kalender: url.searchParams.get('kalender') ?? null,
      })
      svara(res, 200, resultat)
      return true
    }

    if (stig === '/api/kalender/kalendrar') {
      if (req.method === 'GET') {
        svara(res, 200, { kalendrar: await listaKalendrar(dataDir) })
        return true
      }
      if (req.method === 'POST') {
        svara(res, 201, await skapaKalender(dataDir, await läsKropp(req)))
        return true
      }
      svara(res, 405, { fel: 'Metoden stöds inte' })
      return true
    }

    const kalenderlistaTräff = stig.match(/^\/api\/kalender\/kalendrar\/([^/]+)$/)
    if (kalenderlistaTräff) {
      if (!giltigtId(kalenderlistaTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      if (req.method === 'PUT') {
        svara(res, 200, await sparaKalender(dataDir, kalenderlistaTräff[1], await läsKropp(req)))
        return true
      }
      if (req.method === 'DELETE') {
        svara(res, 200, await taBortKalender(dataDir, kalenderlistaTräff[1]))
        return true
      }
      svara(res, 405, { fel: 'Metoden stöds inte' })
      return true
    }

    const kalenderSvarTräff = stig.match(/^\/api\/kalender\/([^/]+)\/svar$/)
    if (kalenderSvarTräff) {
      if (!giltigtId(kalenderSvarTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      if (req.method !== 'POST') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      if (!anvandare?.id) {
        svara(res, 401, { fel: 'Inte inloggad' })
        return true
      }
      const kropp = await läsKropp(req)
      const handelse = await sättSvar(dataDir, kalenderSvarTräff[1], anvandare.id, kropp?.svar ?? null)
      svara(res, 200, { handelse })
      return true
    }

    const kalenderIcsTräff = stig.match(/^\/api\/kalender\/([^/]+)\/ics$/)
    if (kalenderIcsTräff) {
      if (!giltigtId(kalenderIcsTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      const handelse = await lasHändelse(dataDir, kalenderIcsTräff[1])
      if (!handelse) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      const metod = url.searchParams.get('metod')
      const fil = metod ? mötesfil(handelse, metod, anvandare) : genereraICSKatalog([handelse])
      res.writeHead(200, {
        ...SÄKERHETS_HUVUDEN,
        'Content-Type': 'text/calendar; charset=utf-8' + (metod ? '; method=' + metod : ''),
        'Content-Disposition': dispositionHuvud('attachment', `${handelse.titel || 'handelse'}.ics`),
        'Cache-Control': 'no-store',
      })
      res.end(fil)
      return true
    }

    const kalenderTräff = stig.match(/^\/api\/kalender\/([^/]+)$/)
    if (kalenderTräff) {
      if (!giltigtId(kalenderTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      if (req.method === 'GET') {
        const handelse = await lasHändelse(dataDir, kalenderTräff[1])
        if (!handelse) {
          svara(res, 404, { fel: 'Hittades inte' })
          return true
        }
        svara(res, 200, { handelse })
        return true
      }
      if (req.method === 'PUT') {
        const kropp = await läsKropp(req)
        if (kropp?.omfattning) {
          svara(res, 200, await sparaDelAvSerie(dataDir, kalenderTräff[1], kropp, {
            skapadAv: anvandare?.id ?? null,
          }))
          return true
        }
        const handelse = await sparaHändelse(dataDir, kalenderTräff[1], kropp)
        svara(res, 200, { handelse })
        return true
      }
      if (req.method === 'DELETE') {
        const version = url.searchParams.get('version')
        const borttagen = await taBortHändelse(dataDir, kalenderTräff[1], version === null ? null : Number(version))
        if (!borttagen) {
          svara(res, 404, { fel: 'Hittades inte' })
          return true
        }
        svara(res, 204, null)
        return true
      }
      svara(res, 405, { fel: 'Metoden stöds inte' })
      return true
    }

    // EventSource visar inte felkroppen. Ge därför besked även i lobbyn
    // när man skapar eller öppnar ett rum. Kontrollera alltid strömmen igen.
    const konto = anvandare?.id ?? null
    if (stig === '/api/moten' && req.method === 'GET') {
      const moten = (await listaRum(dataDir)).map((rum) => ({
        ...publiktRum(rum),
        aktiva: aktivaDeltagare(rum.id).length,
      }))
      svara(res, 200, { moten })
      return true
    }

    if (stig === '/api/moten' && req.method === 'POST') {
      if (nekaFulltKonto(res, konto)) return true
      const indata = await läsKropp(req)
      const rum = await skapaRum(dataDir, {
        namn: indata?.namn,
        skapadAv: anvandare?.id ?? null,
      })
      svara(res, 201, { rum: publiktRum(rum) })
      return true
    }

    const strömTräff = stig.match(/^\/api\/moten\/([^/]+)\/strom$/)
    if (strömTräff) {
      if (req.method !== 'GET') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      if (!giltigtId(strömTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      const rum = await lasRum(dataDir, strömTräff[1])
      if (!rum) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      const klientId = url.searchParams.get('klient') || randomUUID()
      if (!giltigtId(klientId)) {
        svara(res, 400, { fel: 'Ogiltigt klient-id' })
        return true
      }
      kontrolleraMötesklient(rum.id, klientId, anvandare)
      if (res.destroyed || nekaFulltKonto(res, konto)) return true
      mötesströmmar.set(konto, (mötesströmmar.get(konto) ?? 0) + 1)
      res.once('close', () => {
        const kvar = mötesströmmar.get(konto) - 1
        if (kvar) mötesströmmar.set(konto, kvar)
        else mötesströmmar.delete(konto)
      })
      res.writeHead(200, {
        ...SÄKERHETS_HUVUDEN,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      })
      res.write('retry: 3000\n\n')
      const heartbeat = setInterval(() => skrivHeartbeat(res), 20_000)
      heartbeat.unref?.()
      let stängd = false
      const påStäng = () => {
        if (stängd) return
        stängd = true
        clearInterval(heartbeat)
        kopplaBort(rum.id, klientId, res)
      }
      req.on('close', påStäng)
      res.on('close', påStäng)
      try {
        await anslutRum(dataDir, rum.id, {
          klientId,
          anvandare,
          kamera: url.searchParams.get('kamera') === '1',
          mikrofon: url.searchParams.get('mikrofon') === '1',
          skarm: url.searchParams.get('skarm') === '1',
          svar: res,
        })
      } catch (fel) {
        påStäng()
        try {
          res.end()
        } catch {
          // Redan stängd.
        }
        // Strömmens HTTP-svar har redan börjat. Ett nytt felsvar skulle
        // kasta ERR_HTTP_HEADERS_SENT och kunna stoppa hela tjänsten.
        console.error('Meet kunde inte ansluta strömmen:', fel.status ?? fel.code)
      }
      return true
    }

    const mötesTräff = stig.match(/^\/api\/moten\/([^/]+)$/)
    if (mötesTräff) {
      if (!giltigtId(mötesTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      if (req.method !== 'GET') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      const rum = await lasRum(dataDir, mötesTräff[1])
      if (!rum) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      if (nekaFulltKonto(res, konto)) return true
      // Deltagarlistan hör till mötet: namn, konto, kamera- och
      // mikrofonläge lämnas bara till den som själv är insläppt, samma
      // gräns som för chatten och väntlistan. Övriga får bara antalet,
      // precis som i rumslistan.
      const insläppt = ärInsläppt(rum.id, anvandare?.id ?? null)
      svara(res, 200, {
        rum: insläppt
          ? { ...publiktRum(rum), deltagare: aktivaDeltagare(rum.id) }
          : { ...publiktRum(rum), aktiva: aktivaDeltagare(rum.id).length },
      })
      return true
    }

    const mötesÅtgärd = stig.match(/^\/api\/moten\/([^/]+)\/(signal|chatt|media|lamna|reaktion|tysta-alla|slapp-in|neka|omrostning|rosta|avsluta-omrostning)$/)
    if (mötesÅtgärd) {
      if (req.method !== 'POST') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      if (!giltigtId(mötesÅtgärd[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      const kropp = await läsKropp(req)
      kontrolleraMötesklient(mötesÅtgärd[1], kropp?.fran, anvandare)
      if (mötesÅtgärd[2] === 'signal') {
        signalera(dataDir, mötesÅtgärd[1], kropp)
        svara(res, 202, { ok: true })
        return true
      }
      if (mötesÅtgärd[2] === 'chatt') {
        const meddelande = await skickaChatt(dataDir, mötesÅtgärd[1], {
          fran: kropp?.fran,
          text: kropp?.text,
          bilaga: kropp?.bilaga,
          anvandare,
        })
        svara(res, 201, { meddelande })
        return true
      }
      if (mötesÅtgärd[2] === 'media') {
        const deltagare = uppdateraMedia(mötesÅtgärd[1], kropp)
        svara(res, 200, { deltagare })
        return true
      }
      if (mötesÅtgärd[2] === 'reaktion') {
        skickaReaktion(mötesÅtgärd[1], { fran: kropp?.fran, emoji: kropp?.emoji, anvandare })
        svara(res, 202, { ok: true })
        return true
      }
      if (mötesÅtgärd[2] === 'tysta-alla') {
        await tystaAlla(dataDir, mötesÅtgärd[1], { fran: kropp?.fran })
        svara(res, 202, { ok: true })
        return true
      }
      if (mötesÅtgärd[2] === 'slapp-in') {
        const deltagare = await släppIn(dataDir, mötesÅtgärd[1], { fran: kropp?.fran, till: kropp?.till })
        svara(res, 200, { deltagare })
        return true
      }
      if (mötesÅtgärd[2] === 'neka') {
        await nekaTillträde(dataDir, mötesÅtgärd[1], { fran: kropp?.fran, till: kropp?.till })
        svara(res, 202, { ok: true })
        return true
      }
      if (mötesÅtgärd[2] === 'omrostning') {
        const omrostning = await skapaOmröstning(dataDir, mötesÅtgärd[1], { ...kropp, anvandare })
        svara(res, 201, { omrostning })
        return true
      }
      if (mötesÅtgärd[2] === 'rosta') {
        const omrostning = await rösta(dataDir, mötesÅtgärd[1], { ...kropp, anvandare })
        svara(res, 200, { omrostning })
        return true
      }
      if (mötesÅtgärd[2] === 'avsluta-omrostning') {
        const omrostning = await avslutaOmröstning(dataDir, mötesÅtgärd[1], { ...kropp, anvandare })
        svara(res, 200, { omrostning })
        return true
      }
      lämnaRum(mötesÅtgärd[1], kropp?.fran, { sidbyte: kropp?.sidbyte === true, anvandareId: anvandare?.id })
      svara(res, 204, null)
      return true
    }

    // --- Mail --------------------------------------------------------
    if (stig === '/api/mail/tradar' && req.method === 'GET') {
      const sida = {}
      if (url.searchParams.has('limit')) {
        const limit = Number(url.searchParams.get('limit'))
        const offset = Number(url.searchParams.get('offset') ?? 0)
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200 ||
            !Number.isSafeInteger(offset) || offset < 0) {
          svara(res, 400, { fel: 'Välj 1–200 trådar och en giltig startposition.' })
          return true
        }
        Object.assign(sida, { limit, offset, efter: url.searchParams.get('efter') })
      }
      const tradar = await listaTrådar(dataDir, {
        ...sida,
        mapp: url.searchParams.get('mapp') ?? 'inkorg',
        q: url.searchParams.get('q') ?? '',
        etikett: url.searchParams.get('etikett') ?? '',
        kanal: url.searchParams.get('kanal') ?? '',
        fil: url.searchParams.get('fil') ?? '',
        start: url.searchParams.get('start') ?? '',
        slut: url.searchParams.get('slut') ?? '',
      })
      svara(res, 200, sida.limit ? tradar : { tradar })
      return true
    }

    if (stig === '/api/mail/oversikt' && req.method === 'GET') {
      svara(res, 200, { oversikt: await mailÖversikt(dataDir) })
      return true
    }

    if (stig === '/api/mail/meddelanden' && req.method === 'POST') {
      const meddelande = await skapaMeddelande(dataDir, await läsKropp(req), {
        anvandare,
      })
      svara(res, 201, { meddelande })
      return true
    }

    const meddelandeTräff = stig.match(/^\/api\/mail\/meddelanden\/([^/]+)$/)
    if (meddelandeTräff) {
      if (!giltigtId(meddelandeTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      if (req.method === 'GET') {
        const meddelande = await lasMeddelande(dataDir, meddelandeTräff[1])
        if (!meddelande) {
          svara(res, 404, { fel: 'Hittades inte' })
          return true
        }
        svara(res, 200, { meddelande })
        return true
      }
      if (req.method === 'PUT') {
        const meddelande = await sparaMeddelande(
          dataDir,
          meddelandeTräff[1],
          await läsKropp(req),
          { anvandare },
        )
        svara(res, 200, { meddelande })
        return true
      }
      if (req.method === 'DELETE') {
        const { version } = await läsKropp(req)
        const borttagen = await taBortMeddelande(dataDir, meddelandeTräff[1], version)
        if (!borttagen) {
          svara(res, 404, { fel: 'Hittades inte' })
          return true
        }
        svara(res, 204, null)
        return true
      }
      svara(res, 405, { fel: 'Metoden stöds inte' })
      return true
    }

    const skickaTräff = stig.match(/^\/api\/mail\/meddelanden\/([^/]+)\/skicka$/)
    if (skickaTräff) {
      if (req.method !== 'POST') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      if (!giltigtId(skickaTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      const kropp = await läsKropp(req)
      const meddelande = await skickaMeddelande(dataDir, skickaTräff[1], {
        version: kropp?.version,
        anvandare,
        skickas: kropp?.skickas,
      })
      if (meddelande.mapp !== 'skickat') {
        svara(res, 200, { meddelande })
        return true
      }
      // Ett skickat svar är ett exempel på hur man brukar svara.
      if (meddelande.svarTill) {
        const inkommet = await lasMeddelande(dataDir, meddelande.svarTill)
        if (inkommet?.mapp === 'inkorg') {
          await lärAvSvar(dataDir, { inkommet, svar: meddelande, forslag: kropp?.forslag, anvandare })
            .catch((orsak) => console.error('inkorg: lärandet misslyckades:', orsak.message))
        }
      }
      svara(res, 200, {
        meddelande,
        angraTill: new Date(Date.parse(meddelande.datum) + ÅNGRA_SÄNDNING_MS).toISOString(),
      })
      return true
    }

    const ångraTräff = stig.match(/^\/api\/mail\/meddelanden\/([^/]+)\/angra$/)
    if (ångraTräff) {
      if (req.method !== 'POST') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      if (!giltigtId(ångraTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      const kropp = await läsKropp(req)
      const meddelande = await ångraSändning(dataDir, ångraTräff[1], { version: kropp?.version, anvandare })
      svara(res, 200, { meddelande })
      return true
    }

    if (stig === '/api/mail/mallar') {
      if (req.method === 'GET') {
        svara(res, 200, { mallar: await listaMallar(dataDir) })
        return true
      }
      if (req.method === 'POST') {
        svara(res, 201, { mallar: await sparaMall(dataDir, null, await läsKropp(req)) })
        return true
      }
      svara(res, 405, { fel: 'Metoden stöds inte' })
      return true
    }

    const mallTräff = stig.match(/^\/api\/mail\/mallar\/([^/]+)$/)
    if (mallTräff) {
      const mallId = decodeURIComponent(mallTräff[1])
      if (req.method === 'PUT') {
        svara(res, 200, { mallar: await sparaMall(dataDir, mallId, await läsKropp(req)) })
        return true
      }
      if (req.method === 'DELETE') {
        svara(res, 200, { mallar: await taBortMall(dataDir, mallId) })
        return true
      }
      svara(res, 405, { fel: 'Metoden stöds inte' })
      return true
    }

    const stjärnaTräff = stig.match(/^\/api\/mail\/meddelanden\/([^/]+)\/stjarna$/)
    if (stjärnaTräff) {
      if (req.method !== 'POST') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      if (!giltigtId(stjärnaTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      const meddelande = await stjärnaMeddelande(dataDir, stjärnaTräff[1])
      svara(res, 200, { meddelande })
      return true
    }

    // --- Samlad inkorg: kanaler, AI-förslag, lärande ------------------
    if (stig === '/api/mail/inkorg/installningar') {
      if (req.method === 'PUT') {
        await sparaInställningar(dataDir, await läsKropp(req), { anvandare })
      } else if (req.method !== 'GET') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      const ärAdmin = anvandare?.roll === 'admin'
      const inställningar = await läsInställningar(dataDir)
      const exempel = await läsLärande(dataDir)
      svara(res, 200, {
        installningar: {
          stil: inställningar.stil,
          kanaler: inställningar.kanaler,
          // Nyckeln släpper in meddelanden utifrån — den visas bara för admin.
          ...(ärAdmin ? { nyckel: await säkerställNyckel(dataDir) } : {}),
        },
        arAdmin: ärAdmin,
        larande: { antal: exempel.length, senaste: exempel.slice(-20).reverse() },
      })
      return true
    }

    if (stig === '/api/mail/inkorg/larande' && req.method === 'DELETE') {
      await glömLärande(dataDir, url.searchParams.get('id'))
      svara(res, 204, null)
      return true
    }

    // Inloggad väg in för att prova en kanal utan extern koppling.
    if (stig === '/api/mail/inkommande' && req.method === 'POST') {
      const { meddelande } = await taEmot(dataDir, await läsKropp(req), { chatta: ai.chatta })
      svara(res, 201, { meddelande })
      return true
    }

    const förslagTräff = stig.match(/^\/api\/mail\/tradar\/([^/]+)\/forslag$/)
    if (förslagTräff) {
      if (!giltigtId(förslagTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      if (req.method !== 'GET' && req.method !== 'POST') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      const kropp = req.method === 'POST' ? await läsKropp(req) : {}
      try {
        const forslag = await föreslåSvar(dataDir, förslagTräff[1], {
          anvandare,
          chatta: ai.chatta,
          ny: req.method === 'POST',
          onskan: kropp?.onskan,
        })
        svara(res, 200, { forslag })
      } catch (orsak) {
        if (orsak?.status) throw orsak
        console.error('inkorg:', orsak)
        svara(res, 502, { fel: `AI-tjänsten svarade inte: ${orsak.message}` })
      }
      return true
    }

    const svaraTräff = stig.match(/^\/api\/mail\/tradar\/([^/]+)\/svara$/)
    if (svaraTräff) {
      if (req.method !== 'POST') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      const kropp = await läsKropp(req)
      const meddelande = await skickaSnabbsvar(dataDir, svaraTräff[1], {
        text: kropp?.text,
        forslag: kropp?.forslag,
        anvandare,
      })
      svara(res, 201, { meddelande })
      return true
    }

    const trådTräff = stig.match(/^\/api\/mail\/tradar\/([^/]+)$/)
    if (trådTräff) {
      if (!giltigtId(trådTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      if (req.method !== 'GET') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      const meddelanden = await lasTråd(dataDir, trådTräff[1])
      svara(res, 200, { meddelanden })
      return true
    }

    const trådÅtgärd = stig.match(/^\/api\/mail\/tradar\/([^/]+)\/(las|olast|flytta|aterstall|arkivera|stjarna)$/)
    if (trådÅtgärd) {
      if (req.method !== 'POST') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      if (!giltigtId(trådÅtgärd[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      if (trådÅtgärd[2] === 'las') {
        const meddelanden = await markeraTrådLäst(dataDir, trådÅtgärd[1])
        svara(res, 200, { meddelanden })
        return true
      }
      if (trådÅtgärd[2] === 'olast') {
        const meddelanden = await markeraTrådOläst(dataDir, trådÅtgärd[1])
        svara(res, 200, { meddelanden })
        return true
      }
      if (trådÅtgärd[2] === 'flytta') {
        const kropp = await läsKropp(req)
        const meddelanden = await flyttaTråd(dataDir, trådÅtgärd[1], kropp?.mapp)
        svara(res, 200, { meddelanden })
        return true
      }
      if (trådÅtgärd[2] === 'stjarna') {
        const kropp = await läsKropp(req)
        const meddelanden = await stjärnaTråd(dataDir, trådÅtgärd[1], kropp?.stjarna === true)
        svara(res, 200, { meddelanden })
        return true
      }
      if (trådÅtgärd[2] === 'arkivera') {
        const meddelanden = await arkiveraTråd(dataDir, trådÅtgärd[1])
        svara(res, 200, { meddelanden })
        return true
      }
      const meddelanden = await återställTråd(dataDir, trådÅtgärd[1])
      svara(res, 200, { meddelanden })
      return true
    }

    const etikettFärgTräff = stig.match(/^\/api\/mail\/etiketter\/([^/]+)\/farg$/)
    if (etikettFärgTräff) {
      if (req.method !== 'PUT') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      const kropp = await läsKropp(req)
      const etikettFarger = await sättEtikettFärg(
        dataDir,
        decodeURIComponent(etikettFärgTräff[1]),
        kropp?.farg,
      )
      svara(res, 200, { etikettFarger })
      return true
    }

    if (stig === '/api/mail/filterregler') {
      if (req.method === 'GET') {
        svara(res, 200, { regler: await filterRegler(dataDir) })
        return true
      }
      if (req.method === 'POST') {
        const kropp = await läsKropp(req)
        const regler = await läggTillFilterRegel(dataDir, kropp)
        svara(res, 201, { regler })
        return true
      }
      svara(res, 405, { fel: 'Metoden stöds inte' })
      return true
    }

    const filterRegelTräff = stig.match(/^\/api\/mail\/filterregler\/([^/]+)$/)
    if (filterRegelTräff) {
      if (req.method !== 'DELETE') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      const regler = await taBortFilterRegel(dataDir, decodeURIComponent(filterRegelTräff[1]))
      svara(res, 200, { regler })
      return true
    }

    // --- Kontakter ---------------------------------------------------
    if (stig === '/api/kontakter' && req.method === 'GET') {
      const poster = await listaKontakter(dataDir)
      const kontakter = url.searchParams.get('organisation') === '1'
        ? poster.map(({ id, namn, foretag, avdelning, chefId, titel, epost }) =>
          ({ id, namn, foretag, avdelning, chefId, titel, epost }))
        : poster.map(publikKontakt)
      svara(res, 200, { kontakter })
      return true
    }

    if (stig === '/api/kontakter' && req.method === 'POST') {
      const indata = await läsKropp(req)
      const kontakt = await skapaKontakt(dataDir, indata)
      svara(res, 201, { kontakt: publikKontakt(kontakt) })
      return true
    }

    const kontaktVCard = stig.match(/^\/api\/kontakter\/([^/]+)\/vcard$/)
    if (kontaktVCard) {
      if (req.method !== 'GET') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      if (!giltigtId(kontaktVCard[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      const person = await lasPerson(dataDir, kontaktVCard[1])
      if (!person) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      const text = genereraVCard(person)
      res.writeHead(200, {
        ...SÄKERHETS_HUVUDEN,
        'Content-Type': 'text/vcard; charset=utf-8',
        'Content-Disposition': dispositionHuvud('attachment', `${person.namn || 'kontakt'}.vcf`),
        'Cache-Control': 'no-store',
      })
      res.end(text)
      return true
    }

    const kontaktVal = stig.match(/^\/api\/kontakter\/([^/]+)\/(aterstall|radera|sammanfoga)$/)
    if (kontaktVal && req.method === 'POST') {
      const [, id, val] = kontaktVal
      const indata = await läsKropp(req)
      if (val === 'sammanfoga') {
        const kontakt = await slåIhopKontakter(dataDir, id, indata ?? {})
        svara(res, 200, { kontakt: publikKontakt(kontakt) })
      } else {
        await hanteraPapperskorg(dataDir, id, indata?.version, val === 'radera')
        svara(res, 204, null)
      }
      return true
    }

    const kontaktFavorit = stig.match(/^\/api\/kontakter\/([^/]+)\/favorit$/)
    if (kontaktFavorit) {
      if (req.method !== 'POST') {
        svara(res, 405, { fel: 'Metoden stöds inte' })
        return true
      }
      if (!giltigtId(kontaktFavorit[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      const kontakt = await växlaFavorit(dataDir, kontaktFavorit[1])
      svara(res, 200, { kontakt: publikKontakt(kontakt) })
      return true
    }

    const kontaktTräff = stig.match(/^\/api\/kontakter\/([^/]+)$/)
    if (kontaktTräff) {
      if (!giltigtId(kontaktTräff[1])) {
        svara(res, 404, { fel: 'Hittades inte' })
        return true
      }
      if (req.method === 'GET') {
        const person = await lasPerson(dataDir, kontaktTräff[1])
        if (!person || person.typ !== 'kontakt') {
          svara(res, 404, { fel: 'Hittades inte' })
          return true
        }
        svara(res, 200, { kontakt: person })
        return true
      }
      if (req.method === 'PUT') {
        const indata = await läsKropp(req)
        const sparad = await sparaKontakt(dataDir, kontaktTräff[1], indata)
        svara(res, 200, { kontakt: publikKontakt(sparad) })
        return true
      }
      if (req.method === 'DELETE') {
        const borttagen = await taBortKontakt(dataDir, kontaktTräff[1], url.searchParams.get('version'))
        if (!borttagen) {
          svara(res, 404, { fel: 'Hittades inte' })
          return true
        }
        svara(res, 204, null)
        return true
      }
      svara(res, 405, { fel: 'Metoden stöds inte' })
      return true
    }

    return false
  } catch (fel) {
    return hanterarFel(res, fel)
  }
}
