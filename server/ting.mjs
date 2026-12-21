import { skrivOdg, ODG_MIME } from './rita-odg.mjs'
import { skapaSökindex } from './sok.mjs'
import { kontrolleraOrigin } from './origin.mjs'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  svara,
  lasKropp,
  lasRakropp,
  giltigtId,
  tjanaStatisk,
  tjanaFilström,
  MAX_KROPP_ARK,
  MAX_KROPP_DOCX,
  SÄKERHETS_HUVUDEN,
  dispositionHuvud,
} from './hjalp.mjs'
import { skapaDrive, visasInline } from './drive.mjs'
import { initialer, personfarg } from './lagring.mjs'
import { lasDocx } from './docx/las.mjs'
import { skrivDocx } from './docx/skriv.mjs'
import {
  listaArk,
  lasArk,
  skapaArk,
  sparaArk,
  taBortArk,
  importeraArk,
  anslutArkStrom,
  markeraArk,
  läsFörArkström,
  kopplaBortArkStrom,
  aviseraArkSparat,
  skrivArkHeartbeat,
  MAX_KROPP_ARK_SPARA,
} from './ark.mjs'
import {
  listaDokument,
  lasDokument,
  skapaDokument,
  sparaDokument,
  taBortDokument,
  listaVersioner,
  lasVersion,
  sparaVersion,
  aterstallVersion,
  anslutDokumentStrom,
  kopplaBortDokumentStrom,
  aviseraDokumentSparat,
  skrivDokumentHeartbeat,
} from './dokument.mjs'
import { skrivXlsx } from './xlsx/skriv.mjs'
import {
  listaPresentationer,
  lasPresentation,
  skapaPresentation,
  sparaPresentation,
  taBortPresentation,
  anslutPresentationStrom,
  kopplaBortPresentationStrom,
  aviseraPresentationSparat,
  skrivPresentationHeartbeat,
} from './presentation.mjs'
import {
  listaRitningar,
  lasRitning,
  skapaRitning,
  sparaRitning,
  taBortRitning,
  anslutRitningStrom,
  kopplaBortRitningStrom,
  aviseraRitningSparat,
  skrivRitningHeartbeat,
} from './rita.mjs'
import {
  listaProjekt,
  projektArbetsbok,
  lasProjekt,
  skapaProjekt,
  sparaProjekt,
  taBortProjekt,
  anslutProjektStrom,
  markeraProjekt,
  kopplaBortProjektStrom,
  aviseraProjektSparat,
  skrivProjektHeartbeat,
} from './projekt.mjs'
import { skrivPptx } from './pptx/skriv.mjs'
import { föreslå, sparaFörslag } from './ai-forslag.mjs'
import { AI_MÅL, tolkaOchSkapa, transkribera } from './ai.mjs'
import { hanteraKontor } from './kontor.mjs'
import { nyckelStämmer, taEmot } from './inkorg.mjs'

function tolkaJson(kropp) {
  try {
    return kropp ? JSON.parse(kropp) : {}
  } catch {
    throw Object.assign(new Error('Ogiltig JSON'), { status: 400 })
  }
}

// Appar AI-panelen (web/kontor/ai.js) kan sätta igång ifrån. Styr bara vilket
// "app"-tips modellen får — själva målet (ark/kalender/mail/...) väljer
// modellen fritt oavsett app, se normaliseraMål i ai.mjs.
const AI_APPAR = [
  'ark', 'dokument', 'presentation', 'drive', 'ritning',
  'kalender', 'uppgifter', 'mail', 'kontakter', 'projekt', 'meet',
]

// Ett fel från ai.mjs kan antingen vara en legitim valideringsmiss (t.ex.
// "kontakten behöver en e-postadress" — fel.status redan satt av den
// anropade appens egen fel()) eller ett genuint avbrott mot LLM-/STT-tjänsten
// (ingen status, ett nätverks-/tidsgränsfel). De förra ska visas som de är;
// de senare får "AI-tjänsten svarade inte"-inramningen så användaren förstår
// att det inte var deras diktat som var fel.
function lagringsfel(res, fel) {
  if (fel.code === 'ENOSPC' || fel.code === 'EDQUOT') {
    svara(res, 507, { fel: 'Servern saknar ledigt utrymme. Behåll ändringarna och försök igen när utrymme frigjorts.' })
    return true
  }
  return false
}

function svaraAiFel(res, fel) {
  if (lagringsfel(res, fel)) return
  if (fel.code === 'LASNING') return svara(res, fel.status, { fel: fel.message })
  if (Number.isInteger(fel?.status) && fel.status >= 400 && fel.status < 500) {
    return svara(res, fel.status, { fel: fel.message })
  }
  return svara(res, 502, { fel: 'AI-tjänsten svarade inte som väntat. Försök igen senare.' })
}

export function skapaServer({ webDir, dataDir, drive = {}, ai = {}, auth = null }) {
  const webb = resolve(webDir)
  const data = resolve(dataDir)
  const driv = skapaDrive({ dataDir: data, ...drive })
  const aiTolka = ai.tolkaOchSkapa ?? tolkaOchSkapa
  const aiTranskribera = ai.transkribera ?? transkribera
  const webhookTider = []

  async function synkaDrive() {
    await driv.init()
    await driv.synkaNative()
  }

  const tillåtetUrsprung = auth?.kontrolleraOrigin ?? kontrolleraOrigin
  const sökindex = skapaSökindex(data, driv, { ai })
  const server = createServer(async (req, res) => {
    try {
      if (!tillåtetUrsprung(req)) return svara(res, 403, { fel: 'Ogiltig origin' })
      const url = new URL(req.url, 'http://ting.invalid')
      let stig
      try {
        stig = decodeURIComponent(url.pathname)
        // URL normaliserar bort även procentkodade punktsegment. En rå
        // lokal sökväg får aldrig växla till ett vanligt API-anrop.
        if (req.url.startsWith('/lokalt/') && !stig.startsWith('/lokalt/')) {
          return svara(res, 404, { fel: 'Hittades inte' })
        }
      } catch {
        return svara(res, 400, { fel: 'Ogiltig adress' })
      }

      // Egen statisk rot före autentisering. Fall aldrig vidare till serverns API.
      if (stig === '/lokalt' || stig.startsWith('/lokalt/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return svara(res, 405, { fel: 'Metoden stöds inte' })
        if (stig === '/lokalt') return res.writeHead(308, { ...SÄKERHETS_HUVUDEN, Location: '/lokalt/' + url.search }).end()
        const lokal = stig.slice('/lokalt'.length).replace(/\/$/, '') || '/'
        if (/^\/+(api|data)(\/|$)/.test(lokal) || lokal.includes('\0')) return svara(res, 404, { fel: 'Hittades inte' })
        return await tjanaStatisk(res, req, resolve(webb, '../dist/lokalt'), lokal, true)
      }

      // Webhook för chattflöden och sociala medier. Ingen session: en brygga
      // utanför ting lämnar meddelanden med kanalnyckeln (se Mail →
      // Kanaler och AI). Bara i huvudet eftersom adresser kan loggas.
      if (stig === '/api/kanaler/inkommande') {
        if (req.method !== 'POST') return svara(res, 405, { fel: 'Metoden stöds inte' })
        const given = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '')?.[1] ??
          req.headers['x-ting-nyckel']
        if (url.searchParams.has('nyckel') || !(await nyckelStämmer(data, given))) return svara(res, 401, { fel: 'Fel eller saknad kanalnyckel' })
        // Taket räknar bara anrop med rätt nyckel. Annars kan vem som helst
        // stänga ute bryggan genom att skicka skräp utan nyckel.
        const nu = Date.now()
        while (webhookTider.length && webhookTider[0] < nu - 60_000) webhookTider.shift()
        if (webhookTider.length >= 120) return svara(res, 429, { fel: 'För många meddelanden — försök igen strax' })
        webhookTider.push(nu)
        try {
          const { meddelande, dubblett } = await taEmot(data, tolkaJson(await lasKropp(req)), { chatta: ai.chatta })
          return svara(res, dubblett ? 200 : 201, { id: meddelande.id, trad: meddelande.trad, dubblett })
        } catch (fel) {
          if (fel instanceof SyntaxError) return svara(res, 400, { fel: 'Ogiltig JSON' })
          if (fel?.status) return svara(res, fel.status, { fel: fel.message })
          throw fel
        }
      }

      // Bokningslänkar. Den publika bokningssidan nås utan inloggning —
      // den enda ytan utöver Drives delningslänkar som gör det, och därför
      // hanterad här, före autentiseringen. Ursprungsskyddet ovan gäller
      // oförändrat: sidan ligger på ting:s egen adress, så dess egna
      // skrivningar bär rätt Origin medan ett formulär på en främmande
      // sajt fortfarande avvisas. Se server/bokning.mjs.
      if (stig === '/boka' || stig.startsWith('/boka/') || stig.startsWith('/api/boka/')) {
        const { hanteraPublikBokning } = await import('./bokning-rutter.mjs')
        if (await hanteraPublikBokning({ req, res, stig, url, dataDir: data })) return
        if (stig.startsWith('/api/')) return svara(res, 404, { fel: 'Hittades inte' })
        if (req.method !== 'GET' && req.method !== 'HEAD') return svara(res, 405, { fel: 'Metoden stöds inte' })
        // /boka/<token> är en klientsida; tillgångarna under /boka/ har en
        // filändelse i sista sökvägsdelen och serveras som de är.
        const sista = stig.split('/').pop() ?? ''
        return await tjanaStatisk(res, req, webb, sista.includes('.') ? stig : '/boka.html')
      }

      let aktuell = { id: 'system', namn: 'ting', roll: 'admin' }
      if (auth) {
        const offentlig = await auth.hanteraOffentlig(req, res, url, stig)
        if (offentlig?.hanterad) return
        const inloggning = await auth.krävInloggning(req, res, url, stig)
        if (!inloggning) return
        if (inloggning.anvandare) aktuell = inloggning.anvandare
      }
      // Det råa användarobjektet saknar beräknade fält - de delade
      // live-strömmarna (dokument/ark/presentation) visar namninitialer
      // och en färg per person, så säkra att de alltid finns här.
      if (!aktuell.initialer) aktuell = { ...aktuell, initialer: initialer(aktuell.namn) }
      if (!aktuell.farg) aktuell = { ...aktuell, farg: personfarg(aktuell.epost || aktuell.id) }

      if (stig === '/api/export') {
        const { hanteraExport } = await import('./export.mjs')
        return await hanteraExport(req, res, url, data, aktuell, driv)
      }
      if (stig === '/api/importera') {
        if (req.method !== 'POST') return svara(res, 405, { fel: 'Metoden stöds inte' })
        const { hanteraImport } = await import('./import.mjs')
        return await hanteraImport(req, res, data, driv, aktuell)
      }

      if (stig.startsWith('/api/sok/') && req.method === 'GET') {
        const app = stig.slice('/api/sok/'.length)
        // Den samlade sökningen väger ihop apparna och webben, och frågar
        // modellen bara när ai=1. Se server/sok.mjs.
        if (app === 'alla') return svara(res, 200, await sökindex.sökAlla(url.searchParams))
        const träffar = await sökindex.sök(app, url.searchParams.get('q') ?? '', Number(url.searchParams.get('dagar')))
        return svara(res, 200, { träffar })
      }

      // Dokument — det första steget i ting.
      if (stig === '/api/dokument' && req.method === 'GET') {
        return svara(res, 200, { dokument: await listaDokument(data) })
      }

      if (stig === '/api/dokument' && req.method === 'POST') {
        const dok = await skapaDokument(
          data,
          tolkaJson(await lasKropp(req, MAX_KROPP_DOCX)),
          { författare: aktuell.namn },
        )
        await synkaDrive()
        return svara(res, 201, dok)
      }

      if (stig === '/api/dokument/import' && req.method === 'POST') {
        const buffer = await lasRakropp(req, MAX_KROPP_DOCX)
        if (buffer.length === 0) return svara(res, 400, { fel: 'Tom fil' })
        // Titeln är filnamnet utan ändelse; annars heter nästa nedladdning
        // "Rapport.docx.docx".
        const namn = (url.searchParams.get('namn') ?? '').replace(/\.docx$/i, '')

        let importerad
        try {
          importerad = lasDocx(buffer, { titel: namn })
        } catch (fel) {
          return svara(res, 400, { fel: `Kunde inte läsa filen: ${fel.message}` })
        }

        await driv.init()
        const karta = new Map()
        for (const bild of importerad.bilder) {
          try {
            const post = await driv.laddaUpp({
              namn: bild.namn,
              foralder: null,
              data: bild.data,
            })
            karta.set(bild.id, post.id)
          } catch (felBild) {
            console.error('docx: kunde inte spara bilden:', felBild.message)
          }
        }

        const bytBild = (block) => {
          if (!block || typeof block !== 'object') return
          if (block.typ === 'bild' && karta.has(block.fil)) block.fil = karta.get(block.fil)
          if (block.typ === 'tabell') {
            for (const rad of block.rader ?? []) {
              for (const cell of rad) {
                for (const del of cell.block ?? []) bytBild(del)
              }
            }
          }
        }
        for (const block of importerad.block) bytBild(block)
        for (const block of importerad.sidhuvud ?? []) bytBild(block)
        for (const block of importerad.sidfot ?? []) bytBild(block)

        const dok = await skapaDokument(data, {
          titel: importerad.titel,
          sida: importerad.sida,
          stilar: importerad.stilar,
          block: importerad.block,
          sidhuvud: importerad.sidhuvud,
          sidfot: importerad.sidfot,
        }, { författare: aktuell.namn })
        await synkaDrive()
        return svara(res, 201, dok)
      }

      const dokxTraff = stig.match(/^\/api\/dokument\/([^/]+)\/docx$/)
      if (dokxTraff) {
        if (!giltigtId(dokxTraff[1])) {
          return svara(res, 404, { fel: 'Dokumentet finns inte' })
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return svara(res, 405, { fel: 'Metoden stöds inte' })
        }
        const dok = await lasDokument(data, dokxTraff[1])
        if (!dok) return svara(res, 404, { fel: 'Dokumentet finns inte' })

        const bilder = new Map()
        const samlaBilder = async (block) => {
          if (!block || typeof block !== 'object') return
          if (block.typ === 'bild' && block.fil && !bilder.has(block.fil)) {
            try {
              const { post, data: bytes } = await driv.läsInnehåll(block.fil)
              bilder.set(block.fil, { data: bytes, mime: post.mime, namn: post.namn })
            } catch (felBild) {
              // En saknad bild ska inte stoppa exporten.
              console.error('docx: kunde inte läsa bilden:', felBild.message)
            }
          }
          if (block.typ === 'tabell') {
            for (const rad of block.rader ?? []) {
              for (const cell of rad) {
                for (const del of cell.block ?? []) await samlaBilder(del)
              }
            }
          }
        }
        for (const block of dok.block ?? []) await samlaBilder(block)
        for (const block of dok.sidhuvud ?? []) await samlaBilder(block)
        for (const block of dok.sidfot ?? []) await samlaBilder(block)

        let buffer
        try {
          buffer = skrivDocx(dok, bilder)
        } catch (fel) {
          return svara(res, 400, { fel: `Kunde inte exportera: ${fel.message}` })
        }

        // dispositionHuvud behåller å, ä och ö i filename* och ger äldre
        // klienter en ASCII-variant. Tecken som bryter huvudet eller sökvägar tas bort.
        const fil = `${(dok.titel || '').trim() || 'dokument'}.docx`
        res.writeHead(200, {
          ...SÄKERHETS_HUVUDEN,
          'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Length': buffer.length,
          'Content-Disposition': dispositionHuvud('attachment', fil),
          'Cache-Control': 'no-store',
        })
        return res.end(req.method === 'HEAD' ? undefined : buffer)
      }

      const dokStrömTräff = stig.match(/^\/api\/dokument\/([^/]+)\/strom$/)
      if (dokStrömTräff) {
        const id = dokStrömTräff[1]
        if (req.method !== 'GET') {
          return svara(res, 405, { fel: 'Metoden stöds inte' })
        }
        if (!giltigtId(id)) {
          return svara(res, 404, { fel: 'Dokumentet finns inte' })
        }
        const dok = await lasDokument(data, id)
        if (!dok) return svara(res, 404, { fel: 'Dokumentet finns inte' })

        const klientId = url.searchParams.get('klient') || randomUUID()
        res.writeHead(200, {
          ...SÄKERHETS_HUVUDEN,
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        })
        res.write('retry: 3000\n\n')
        const heartbeat = setInterval(() => skrivDokumentHeartbeat(res), 20_000)
        heartbeat.unref?.()
        let stängd = false
        const påStäng = () => {
          if (stängd) return
          stängd = true
          clearInterval(heartbeat)
          kopplaBortDokumentStrom(id, klientId, res)
        }
        req.on('close', påStäng)
        res.on('close', påStäng)
        anslutDokumentStrom(id, { klientId, anvandare: aktuell, svar: res })
        return
      }

      // Versionshistorik: lista, läsa, spara nuvarande läge och återställa.
      const dokVersionTräff = stig.match(/^\/api\/dokument\/([^/]+)\/versioner(?:\/([^/]+)(\/aterstall)?)?$/)
      if (dokVersionTräff) {
        const [, id, versionId, återställ] = dokVersionTräff
        const saknas = () => svara(res, 404, { fel: 'Versionen finns inte' })
        if (!giltigtId(id) || !(await lasDokument(data, id))) {
          return svara(res, 404, { fel: 'Dokumentet finns inte' })
        }

        if (!versionId) {
          if (req.method === 'GET') {
            return svara(res, 200, { versioner: await listaVersioner(data, id) })
          }
          if (req.method === 'POST') {
            const kropp = tolkaJson(await lasKropp(req, 4096))
            const version = await sparaVersion(data, id, {
              namn: typeof kropp?.namn === 'string' ? kropp.namn : null,
              författare: aktuell.namn,
            })
            return version ? svara(res, 201, version) : svara(res, 404, { fel: 'Dokumentet finns inte' })
          }
          return svara(res, 405, { fel: 'Metoden stöds inte' })
        }

        if (!återställ) {
          if (req.method !== 'GET') return svara(res, 405, { fel: 'Metoden stöds inte' })
          const version = await lasVersion(data, id, versionId)
          return version ? svara(res, 200, version) : saknas()
        }

        if (req.method !== 'POST') return svara(res, 405, { fel: 'Metoden stöds inte' })
        await lasKropp(req, 4096)
        const resultat = await aterstallVersion(data, id, versionId, { författare: aktuell.namn })
        if (resultat.saknas) return saknas()
        await synkaDrive()
        aviseraDokumentSparat(id, {
          version: resultat.dokument.version,
          ändratAv: aktuell.namn,
          klientId: url.searchParams.get('klient'),
        })
        return svara(res, 200, resultat.dokument)
      }

      const dokTraff = stig.match(/^\/api\/dokument\/([^/]+)$/)
      if (dokTraff) {
        const id = dokTraff[1]
        if (!giltigtId(id)) {
          return svara(res, 404, { fel: 'Dokumentet finns inte' })
        }

        if (req.method === 'GET') {
          const dok = await lasDokument(data, id)
          return dok
            ? svara(res, 200, dok)
            : svara(res, 404, { fel: 'Dokumentet finns inte' })
        }

        if (req.method === 'PUT') {
          const resultat = await sparaDokument(
            data,
            id,
            tolkaJson(await lasKropp(req, MAX_KROPP_DOCX)),
            { författare: aktuell.namn },
          )
          if (resultat.saknas) return svara(res, 404, { fel: 'Dokumentet finns inte' })
          if (resultat.konflikt) {
            return svara(res, 409, {
              fel: 'Dokumentet har ändrats i en annan flik',
              aktuell: resultat.aktuell,
            })
          }
          await synkaDrive()
          aviseraDokumentSparat(id, {
            version: resultat.dokument.version,
            ändratAv: aktuell.namn,
            klientId: url.searchParams.get('klient'),
          })
          return svara(res, 200, resultat.dokument)
        }

        if (req.method === 'DELETE') {
          const borttagen = await taBortDokument(data, id)
          if (borttagen) await synkaDrive()
          return borttagen
            ? svara(res, 204, '')
            : svara(res, 404, { fel: 'Dokumentet finns inte' })
        }

        return svara(res, 405, { fel: 'Metoden stöds inte' })
      }

      // Kalkylark.
      if (stig === '/api/ark' && req.method === 'GET') {
        return svara(res, 200, { ark: await listaArk(data) })
      }

      if (stig === '/api/ark' && req.method === 'POST') {
        // En räddningskopia kan vara lika stor som ett redan sparat ark.
        const kopia = url.searchParams.get('format') === 'tingark'
        const innehåll = tolkaJson(await lasKropp(req, kopia ? MAX_KROPP_ARK_SPARA : MAX_KROPP_ARK))
        if (kopia && (innehåll?.typ !== 'ark' || !Array.isArray(innehåll.blad))) {
          return svara(res, 400, { fel: 'Ogiltig kalkylarkskopia.' })
        }
        const bok = await skapaArk(data, innehåll, { författare: aktuell.namn })
        await synkaDrive()
        return svara(res, 201, bok)
      }

      if (stig === '/api/ark/import' && req.method === 'POST') {
        const buffer = await lasRakropp(req, MAX_KROPP_ARK)
        if (buffer.length === 0) {
          return svara(res, 400, { fel: 'Tom fil' })
        }
        const namn = url.searchParams.get('namn') ?? ''
        try {
          const bok = await importeraArk(data, buffer, { titel: namn })
          await synkaDrive()
          return svara(res, 201, bok)
        } catch (fel) {
          if (lagringsfel(res, fel)) return
          if (fel.status) throw fel
          return svara(res, 400, { fel: `Kunde inte läsa filen: ${fel.message}` })
        }
      }

      const xlsxTraff = stig.match(/^\/api\/ark\/([^/]+)\/xlsx$/)
      if (xlsxTraff) {
        if (!giltigtId(xlsxTraff[1])) {
          return svara(res, 404, { fel: 'Kalkylarket finns inte' })
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return svara(res, 405, { fel: 'Metoden stöds inte' })
        }
        const bok = await lasArk(data, xlsxTraff[1])
        if (!bok) return svara(res, 404, { fel: 'Kalkylarket finns inte' })

        let buffer
        try {
          buffer = skrivXlsx(bok)
        } catch (fel) {
          return svara(res, 400, { fel: `Kunde inte exportera: ${fel.message}` })
        }

        const slug = (bok.titel || 'kalkylark')
          .replace(/[^A-Za-z0-9._-]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'kalkylark'
        const fil = `${slug}.xlsx`
        res.writeHead(200, {
          ...SÄKERHETS_HUVUDEN,
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Length': buffer.length,
          'Content-Disposition':
            `attachment; filename="${fil}"; filename*=UTF-8''${encodeURIComponent(fil)}`,
          'Cache-Control': 'no-store',
        })
        return res.end(req.method === 'HEAD' ? undefined : buffer)
      }

      const arkMarkering = stig.match(/^\/api\/ark\/([^/]+)\/markering$/)
      if (arkMarkering && req.method === 'POST') {
        const ok = markeraArk(arkMarkering[1], url.searchParams.get('klient'), aktuell.id,
          tolkaJson(await lasKropp(req, 2048)))
        return ok ? svara(res, 204, '') : svara(res, 400, { fel: 'Markeringen kunde inte visas' })
      }

      const arkStrömTräff = stig.match(/^\/api\/ark\/([^/]+)\/strom$/)
      if (arkStrömTräff) {
        const id = arkStrömTräff[1]
        if (req.method !== 'GET') {
          return svara(res, 405, { fel: 'Metoden stöds inte' })
        }
        if (!giltigtId(id)) {
          return svara(res, 404, { fel: 'Kalkylarket finns inte' })
        }
        const bok = await läsFörArkström(data, id)
        if (res.destroyed) return
        if (!bok) return svara(res, 404, { fel: 'Kalkylarket finns inte' })

        const klientId = url.searchParams.get('klient') || randomUUID()
        res.writeHead(200, {
          ...SÄKERHETS_HUVUDEN,
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        })
        res.write('retry: 3000\n\n')
        const heartbeat = setInterval(() => skrivArkHeartbeat(res), 20_000)
        heartbeat.unref?.()
        let stängd = false
        const påStäng = () => {
          if (stängd) return
          stängd = true
          clearInterval(heartbeat)
          kopplaBortArkStrom(id, klientId, res)
        }
        req.on('close', påStäng)
        res.on('close', påStäng)
        anslutArkStrom(id, { version: bok.version, klientId, anvandare: aktuell, svar: res })
        return
      }

      const arkTraff = stig.match(/^\/api\/ark\/([^/]+)$/)
      if (arkTraff) {
        const id = arkTraff[1]
        if (!giltigtId(id)) {
          return svara(res, 404, { fel: 'Kalkylarket finns inte' })
        }

        if (req.method === 'GET') {
          const bok = await lasArk(data, id)
          return bok
            ? svara(res, 200, bok)
            : svara(res, 404, { fel: 'Kalkylarket finns inte' })
        }

        if (req.method === 'PUT') {
          const resultat = await sparaArk(
            data,
            id,
            tolkaJson(await lasKropp(req, MAX_KROPP_ARK_SPARA)),
            { författare: aktuell.namn },
          )
          if (resultat.saknas) return svara(res, 404, { fel: 'Kalkylarket finns inte' })
          if (resultat.konflikt) {
            return svara(res, 409, {
              fel: 'Kalkylarket har ändrats i en annan flik',
              aktuell: resultat.aktuell,
            })
          }
          const { version, andrad } = resultat.bok
          const { cellbyten } = resultat
          aviseraArkSparat(
            id,
            { version, andrad, ändratAv: aktuell.namn,
              cellbyten: cellbyten && JSON.stringify(cellbyten).length <= 128000 ? cellbyten : undefined },
            { utom: url.searchParams.get('klient') },
          )
          return svara(res, 200, cellbyten ? { id, version, andrad, cellbyten } : resultat.bok)
        }

        if (req.method === 'DELETE') {
          const borttagen = await taBortArk(data, id)
          if (borttagen) await synkaDrive()
          return borttagen
            ? svara(res, 204, '')
            : svara(res, 404, { fel: 'Kalkylarket finns inte' })
        }

        return svara(res, 405, { fel: 'Metoden stöds inte' })
      }

      if (req.method === 'POST' && ['/api/ai/forslag', '/api/ai/godkann'].includes(stig)) {
        const kropp = tolkaJson(await lasKropp(req))
        try {
          if (stig === '/api/ai/forslag') return svara(res, 200, await föreslå(kropp, ai.chatta))
          const resultat = await sparaFörslag(data, kropp, aktuell)
          await synkaDrive()
          return svara(res, 201, resultat)
        } catch (fel) {
          return svaraAiFel(res, fel)
        }
      }

      // AI: tala eller klistra in, få ett nytt ting-objekt i rätt app.
      if (stig === '/api/ai/text' && req.method === 'POST') {
        const kropp = tolkaJson(await lasKropp(req))
        const text = typeof kropp?.text === 'string' ? kropp.text.trim() : ''
        const app = AI_APPAR.includes(kropp?.app) ? kropp.app : 'dokument'
        const mål = AI_MÅL.includes(kropp?.mal) ? kropp.mal : null
        if (!text) return svara(res, 400, { fel: 'Ingen text att tolka' })
        if (text.length > 50_000) return svara(res, 413, { fel: 'Texten är för lång (högst 50 000 tecken)' })
        try {
          const resultat = await aiTolka(data, text, { app, användare: aktuell, mål })
          await synkaDrive()
          return svara(res, 201, resultat)
        } catch (fel) {
          console.error('ai:', fel.code ?? fel.status ?? fel.name)
          return svaraAiFel(res, fel)
        }
      }

      if (stig === '/api/ai/skapa' && req.method === 'POST') {
        const app = AI_APPAR.includes(url.searchParams.get('app'))
          ? url.searchParams.get('app')
          : 'dokument'
        const mål = AI_MÅL.includes(url.searchParams.get('mal'))
          ? url.searchParams.get('mal')
          : null
        const ljud = await lasRakropp(req, MAX_KROPP_DOCX)
        if (ljud.length === 0) return svara(res, 400, { fel: 'Tomt ljud' })
        try {
          const text = await aiTranskribera(ljud, {
            mime: req.headers['content-type'] || 'audio/webm',
            namn: 'tal.webm',
          })
          if (!text) return svara(res, 422, { fel: 'Inget tal uppfattades' })
          const resultat = await aiTolka(data, text, { app, användare: aktuell, mål })
          await synkaDrive()
          return svara(res, 201, resultat)
        } catch (fel) {
          console.error('ai:', fel.code ?? fel.status ?? fel.name)
          return svaraAiFel(res, fel)
        }
      }

      // Presentationer.
      if (stig === '/api/presentationer' && req.method === 'GET') {
        return svara(res, 200, { presentationer: await listaPresentationer(data) })
      }

      if (stig === '/api/presentationer' && req.method === 'POST') {
        const presentation = await skapaPresentation(
          data,
          tolkaJson(await lasKropp(req, MAX_KROPP_DOCX)),
          { författare: aktuell.namn },
        )
        await synkaDrive()
        return svara(res, 201, presentation)
      }

      if (['/api/presentationer/import', '/api/ritningar/import'].includes(stig) && req.method === 'POST') {
        const buffer = await lasRakropp(req, MAX_KROPP_DOCX)
        if (!buffer.length) return svara(res, 400, { fel: 'Tom fil' })
        const typ = stig === '/api/ritningar/import' ? 'ritning' : 'presentation'
        const fil = await driv.importeraGrafik(buffer, url.searchParams.get('namn') ?? '', typ, { författare: aktuell.namn })
        await synkaDrive()
        return svara(res, 201, fil)
      }

      const presStrömTräff = stig.match(/^\/api\/presentationer\/([^/]+)\/strom$/)
      if (presStrömTräff) {
        const id = presStrömTräff[1]
        if (req.method !== 'GET') {
          return svara(res, 405, { fel: 'Metoden stöds inte' })
        }
        if (!giltigtId(id)) {
          return svara(res, 404, { fel: 'Presentationen finns inte' })
        }
        const presentation = await lasPresentation(data, id)
        if (!presentation) return svara(res, 404, { fel: 'Presentationen finns inte' })

        const klientId = url.searchParams.get('klient') || randomUUID()
        res.writeHead(200, {
          ...SÄKERHETS_HUVUDEN,
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        })
        res.write('retry: 3000\n\n')
        const heartbeat = setInterval(() => skrivPresentationHeartbeat(res), 20_000)
        heartbeat.unref?.()
        let stängd = false
        const påStäng = () => {
          if (stängd) return
          stängd = true
          clearInterval(heartbeat)
          kopplaBortPresentationStrom(id, klientId, res)
        }
        req.on('close', påStäng)
        res.on('close', påStäng)
        anslutPresentationStrom(id, { klientId, anvandare: aktuell, svar: res })
        return
      }

      const pptxTraff = stig.match(/^\/api\/presentationer\/([^/]+)\/pptx$/)
      if (pptxTraff) {
        if (!giltigtId(pptxTraff[1])) {
          return svara(res, 404, { fel: 'Presentationen finns inte' })
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return svara(res, 405, { fel: 'Metoden stöds inte' })
        }
        const presentation = await lasPresentation(data, pptxTraff[1])
        if (!presentation) return svara(res, 404, { fel: 'Presentationen finns inte' })

        const bilder = new Map()
        for (const slide of presentation.slides ?? []) {
          for (const element of slide.element ?? []) {
            if (element.typ !== 'bild' || !element.fil || bilder.has(element.fil)) continue
            try {
              const { post, data: bytes } = await driv.läsInnehåll(element.fil)
              bilder.set(element.fil, { data: bytes, mime: post.mime, namn: post.namn })
            } catch (felBild) {
              console.error('pptx: kunde inte läsa bilden:', felBild.message)
            }
          }
        }

        let buffer
        try {
          buffer = skrivPptx(presentation, bilder)
        } catch (fel) {
          return svara(res, 400, { fel: `Kunde inte exportera: ${fel.message}` })
        }

        const slug = (presentation.titel || 'presentation')
          .replace(/[^A-Za-z0-9._-]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'presentation'
        const fil = `${slug}.pptx`
        res.writeHead(200, {
          ...SÄKERHETS_HUVUDEN,
          'Content-Type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          'Content-Length': buffer.length,
          'Content-Disposition':
            `attachment; filename="${fil}"; filename*=UTF-8''${encodeURIComponent(fil)}`,
          'Cache-Control': 'no-store',
        })
        return res.end(req.method === 'HEAD' ? undefined : buffer)
      }

      const presTraff = stig.match(/^\/api\/presentationer\/([^/]+)$/)
      if (presTraff) {
        const id = presTraff[1]
        if (!giltigtId(id)) {
          return svara(res, 404, { fel: 'Presentationen finns inte' })
        }

        if (req.method === 'GET') {
          const presentation = await lasPresentation(data, id)
          return presentation
            ? svara(res, 200, presentation)
            : svara(res, 404, { fel: 'Presentationen finns inte' })
        }

        if (req.method === 'PUT') {
          const resultat = await sparaPresentation(
            data,
            id,
            tolkaJson(await lasKropp(req, MAX_KROPP_DOCX)),
            { författare: aktuell.namn },
          )
          if (resultat.saknas) return svara(res, 404, { fel: 'Presentationen finns inte' })
          if (resultat.konflikt) {
            return svara(res, 409, {
              fel: 'Presentationen har ändrats i en annan flik',
              aktuell: resultat.aktuell,
            })
          }
          await synkaDrive()
          aviseraPresentationSparat(id, { version: resultat.presentation.version, ändratAv: aktuell.namn })
          return svara(res, 200, resultat.presentation)
        }

        if (req.method === 'DELETE') {
          const borttagen = await taBortPresentation(data, id)
          if (borttagen) await synkaDrive()
          return borttagen
            ? svara(res, 204, '')
            : svara(res, 404, { fel: 'Presentationen finns inte' })
        }

        return svara(res, 405, { fel: 'Metoden stöds inte' })
      }

      // Ritningar.
      if (stig === '/api/ritningar' && req.method === 'GET') {
        return svara(res, 200, { ritningar: await listaRitningar(data) })
      }

      if (stig === '/api/ritningar' && req.method === 'POST') {
        const ritning = await skapaRitning(
          data,
          tolkaJson(await lasKropp(req, MAX_KROPP_DOCX)),
          { författare: aktuell.namn },
        )
        await synkaDrive()
        return svara(res, 201, ritning)
      }

      const ritStrömTräff = stig.match(/^\/api\/ritningar\/([^/]+)\/strom$/)
      if (ritStrömTräff) {
        const id = ritStrömTräff[1]
        if (req.method !== 'GET') {
          return svara(res, 405, { fel: 'Metoden stöds inte' })
        }
        if (!giltigtId(id)) {
          return svara(res, 404, { fel: 'Ritningen finns inte' })
        }
        const ritning = await lasRitning(data, id)
        if (!ritning) return svara(res, 404, { fel: 'Ritningen finns inte' })

        const klientId = url.searchParams.get('klient') || randomUUID()
        res.writeHead(200, {
          ...SÄKERHETS_HUVUDEN,
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        })
        res.write('retry: 3000\n\n')
        const heartbeat = setInterval(() => skrivRitningHeartbeat(res), 20_000)
        heartbeat.unref?.()
        let stängd = false
        const påStäng = () => {
          if (stängd) return
          stängd = true
          clearInterval(heartbeat)
          kopplaBortRitningStrom(id, klientId, res)
        }
        req.on('close', påStäng)
        res.on('close', påStäng)
        anslutRitningStrom(id, { klientId, anvandare: aktuell, svar: res })
        return
      }

      const odg = stig.match(/^\/api\/ritningar\/([^/]+)\/odg$/)
      if (odg && req.method === 'GET') {
        const ritning = giltigtId(odg[1]) && await lasRitning(data, odg[1])
        if (!ritning) return svara(res, 404, { fel:'Ritningen finns inte' })
        let bytes
        try {
          bytes = await skrivOdg(ritning, id => driv.läsInnehåll(id))
        } catch {
          return svara(res, 422, { fel:'Kunde inte skapa ODG. Kontrollera ritningens bilder och storlek.' })
        }
        res.writeHead(200, {
          ...SÄKERHETS_HUVUDEN, 'Content-Type':ODG_MIME, 'Cache-Control':'no-store',
          'Content-Disposition':dispositionHuvud('attachment', (ritning.titel || 'ritning')+'.odg'),
        })
        return res.end(bytes)
      }

      const ritTraff = stig.match(/^\/api\/ritningar\/([^/]+)$/)
      if (ritTraff) {
        const id = ritTraff[1]
        if (!giltigtId(id)) {
          return svara(res, 404, { fel: 'Ritningen finns inte' })
        }

        if (req.method === 'GET') {
          const ritning = await lasRitning(data, id)
          return ritning
            ? svara(res, 200, ritning)
            : svara(res, 404, { fel: 'Ritningen finns inte' })
        }

        if (req.method === 'PUT') {
          const resultat = await sparaRitning(
            data,
            id,
            tolkaJson(await lasKropp(req, MAX_KROPP_DOCX)),
            { författare: aktuell.namn },
          )
          if (resultat.saknas) return svara(res, 404, { fel: 'Ritningen finns inte' })
          if (resultat.konflikt) {
            return svara(res, 409, {
              fel: 'Ritningen har ändrats i en annan flik',
              aktuell: resultat.aktuell,
            })
          }
          await synkaDrive()
          aviseraRitningSparat(id, { version: resultat.ritning.version, ändratAv: aktuell.namn })
          return svara(res, 200, resultat.ritning)
        }

        if (req.method === 'DELETE') {
          const borttagen = await taBortRitning(data, id)
          if (borttagen) await synkaDrive()
          return borttagen
            ? svara(res, 204, '')
            : svara(res, 404, { fel: 'Ritningen finns inte' })
        }

        return svara(res, 405, { fel: 'Metoden stöds inte' })
      }

      // Projekt — projektplanering med gnattschema.
      if (stig === '/api/projekt' && req.method === 'GET') {
        return svara(res, 200, { projekt: await listaProjekt(data, { bokningar: url.searchParams.get('bokningar') === '1' }) })
      }

      if (stig === '/api/projekt' && req.method === 'POST') {
        const projekt = await skapaProjekt(
          data,
          tolkaJson(await lasKropp(req, MAX_KROPP_ARK)),
          { författare: aktuell.namn },
        )
        return svara(res, 201, projekt)
      }

      const projektXlsx = stig.match(/^\/api\/projekt\/([^/]+)\/xlsx$/)
      if (projektXlsx && req.method === 'GET') {
        const id = projektXlsx[1]
        const projekt = giltigtId(id) && await lasProjekt(data, id)
        if (!projekt) return svara(res, 404, { fel: 'Projektet finns inte' })
        if (url.searchParams.get('version') !== String(projekt.version)) {
          return svara(res, 409, { fel: 'Projektet har ändrats. Ladda om och försök igen.' })
        }
        const fil = skrivXlsx(projektArbetsbok(projekt))
        res.writeHead(200, {
          ...SÄKERHETS_HUVUDEN,
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="projekt.xlsx"',
          'Cache-Control': 'no-store',
        })
        return res.end(fil)
      }

      const projektMarkering = stig.match(/^\/api\/projekt\/([^/]+)\/markering$/)
      if (projektMarkering && req.method === 'POST') {
        const val = tolkaJson(await lasKropp(req, 1024))
        if (!val || !markeraProjekt(projektMarkering[1], aktuell.id, val)) {
          return svara(res, 403, { fel: 'Anslut till projektet först' })
        }
        return svara(res, 204, '')
      }

      const projektStrömTräff = stig.match(/^\/api\/projekt\/([^/]+)\/strom$/)
      if (projektStrömTräff) {
        const id = projektStrömTräff[1]
        if (req.method !== 'GET') {
          return svara(res, 405, { fel: 'Metoden stöds inte' })
        }
        if (!giltigtId(id)) {
          return svara(res, 404, { fel: 'Projektet finns inte' })
        }
        const projekt = await lasProjekt(data, id)
        if (!projekt) return svara(res, 404, { fel: 'Projektet finns inte' })

        const klientId = url.searchParams.get('klient') || randomUUID()
        res.writeHead(200, {
          ...SÄKERHETS_HUVUDEN,
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        })
        res.write('retry: 3000\n\n')
        const heartbeat = setInterval(() => skrivProjektHeartbeat(res), 20_000)
        heartbeat.unref?.()
        let stängd = false
        const påStäng = () => {
          if (stängd) return
          stängd = true
          clearInterval(heartbeat)
          kopplaBortProjektStrom(id, klientId, res)
        }
        req.on('close', påStäng)
        res.on('close', påStäng)
        anslutProjektStrom(id, { klientId, anvandare: aktuell, svar: res })
        // En sparning kan ha blivit klar mellan sidans GET och anslutningen.
        // Rapportera versionen bara till den nya lyssnaren.
        res.write(`event: sparat\ndata: ${JSON.stringify({ version: projekt.version })}\n\n`)
        return
      }

      const projektTraff = stig.match(/^\/api\/projekt\/([^/]+)$/)
      if (projektTraff) {
        const id = projektTraff[1]
        if (!giltigtId(id)) {
          return svara(res, 404, { fel: 'Projektet finns inte' })
        }

        if (req.method === 'GET') {
          const projekt = await lasProjekt(data, id)
          return projekt
            ? svara(res, 200, projekt)
            : svara(res, 404, { fel: 'Projektet finns inte' })
        }

        // POST sparar på samma sätt som PUT. Webbläsarens sendBeacon, som
        // används när sidan lämnas mitt i en ändring, kan bara skicka POST.
        if (req.method === 'PUT' || req.method === 'POST') {
          const resultat = await sparaProjekt(
            data,
            id,
            tolkaJson(await lasKropp(req, MAX_KROPP_ARK)),
            { författare: aktuell.namn },
          )
          if (resultat.saknas) return svara(res, 404, { fel: 'Projektet finns inte' })
          if (resultat.konflikt) {
            return svara(res, 409, {
              fel: 'Projektet har ändrats i en annan flik',
              aktuell: resultat.aktuell,
            })
          }
          aviseraProjektSparat(id, { version: resultat.projekt.version, ändratAv: aktuell.namn })
          return svara(res, 200, resultat.projekt)
        }

        if (req.method === 'DELETE') {
          const borttagen = await taBortProjekt(data, id)
          return borttagen
            ? svara(res, 204, '')
            : svara(res, 404, { fel: 'Projektet finns inte' })
        }

        return svara(res, 405, { fel: 'Metoden stöds inte' })
      }

      // Drive — mappar, binärfiler och länkar till ting-apparna.
      if (stig === '/api/drive' && req.method === 'GET') {
        const mapp = url.searchParams.get('mapp') || null
        return svara(res, 200, await driv.lista(mapp, url.searchParams))
      }

      if (stig === '/api/drive/kvot' && req.method === 'GET') {
        await driv.init()
        return svara(res, 200, driv.kvot())
      }

      if (stig === '/api/drive/senaste' && req.method === 'GET') {
        const antal = Number(url.searchParams.get('antal') ?? 100)
        return svara(res, 200, await driv.senaste(antal, url.searchParams))
      }

      if (stig === '/api/drive/senast-oppnade' && req.method === 'GET') {
        const antal = Number(url.searchParams.get('antal') ?? 100)
        return svara(res, 200, await driv.senastOppnade(antal, url.searchParams))
      }

      if (stig === '/api/drive/papperskorg' && req.method === 'GET') {
        return svara(res, 200, await driv.papperskorg())
      }

      if (stig === '/api/drive/stjarnmarkta' && req.method === 'GET') {
        return svara(res, 200, await driv.stjärnmärkta(url.searchParams))
      }

      if (stig === '/api/drive/sok' && req.method === 'GET') {
        return svara(res, 200, await driv.sok(url.searchParams.get('q') ?? '', url.searchParams))
      }

      if (stig === '/api/drive/mappar' && req.method === 'GET') {
        return svara(res, 200, { mappar: await driv.mappar() })
      }

      if (stig === '/api/drive/mappar' && req.method === 'POST') {
        return svara(res, 201, await driv.skapaMapp(tolkaJson(await lasKropp(req))))
      }

      if (stig === '/api/drive/filer' && req.method === 'POST') {
        const bytes = await lasRakropp(req, driv.filTak)
        if (bytes.length === 0) return svara(res, 400, { fel: 'Tom fil' })
        return svara(res, 201, await driv.laddaUpp({
          namn: url.searchParams.get('namn') ?? '',
          foralder: url.searchParams.get('foralder') || null,
          data: bytes,
        }))
      }

      if (stig === '/api/drive/skapa' && req.method === 'POST') {
        return svara(res, 201, await driv.skapaNative(tolkaJson(await lasKropp(req))))
      }

      const driveInnehall = stig.match(/^\/api\/drive\/objekt\/([^/]+)\/innehall$/)
      if (driveInnehall) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return svara(res, 405, { fel: 'Metoden stöds inte' })
        }
        await driv.init()
        const { post, fil } = driv.innehall(driveInnehall[1])
        return tjanaFilström(res, req, fil, {
          typ: post.mime || 'application/octet-stream',
          filnamn: post.namn,
          disposition: visasInline(post.mime) ? 'inline' : 'attachment',
        })
      }

      const driveOppna = stig.match(/^\/api\/drive\/objekt\/([^/]+)\/oppna$/)
      if (driveOppna) {
        if (req.method !== 'POST') return svara(res, 405, { fel: 'Metoden stöds inte' })
        return svara(res, 200, await driv.oppna(driveOppna[1]))
      }

      const driveStjarna = stig.match(/^\/api\/drive\/objekt\/([^/]+)\/stjarna$/)
      if (driveStjarna) {
        if (req.method !== 'POST') return svara(res, 405, { fel: 'Metoden stöds inte' })
        return svara(res, 200, { objekt: await driv.växlaStjärna(driveStjarna[1]) })
      }

      const driveOppnad = stig.match(/^\/api\/drive\/objekt\/([^/]+)\/oppnad$/)
      if (driveOppnad) {
        if (req.method !== 'POST') return svara(res, 405, { fel: 'Metoden stöds inte' })
        return svara(res, 200, { objekt: await driv.markeraOppnad(driveOppnad[1]) })
      }

      const driveKopiera = stig.match(/^\/api\/drive\/objekt\/([^/]+)\/kopiera$/)
      if (driveKopiera) {
        if (req.method !== 'POST') return svara(res, 405, { fel: 'Metoden stöds inte' })
        return svara(res, 201, { objekt: await driv.kopieraObjekt(driveKopiera[1]) })
      }

      // Delning: hantering (kräver inloggning, samma pipeline som övriga
      // Drive-routes) och den publika gäst-resolvern (se auth.mjs:
      // ärPublikSida, som släpper igenom /api/dela/* utan session).
      const driveDelaLank = stig.match(/^\/api\/drive\/objekt\/([^/]+)\/dela\/lank$/)
      if (driveDelaLank) {
        if (req.method === 'POST') {
          const kropp = tolkaJson(await lasKropp(req))
          return svara(res, 200, await driv.skapaDelningslänk(driveDelaLank[1], { rattighet: kropp?.rattighet }))
        }
        if (req.method === 'DELETE') {
          return svara(res, 200, await driv.inaktiveraDelningslänk(driveDelaLank[1]))
        }
        return svara(res, 405, { fel: 'Metoden stöds inte' })
      }

      const driveDelaBjudIn = stig.match(/^\/api\/drive\/objekt\/([^/]+)\/dela\/bjud-in$/)
      if (driveDelaBjudIn && req.method === 'POST') {
        const kropp = tolkaJson(await lasKropp(req))
        return svara(res, 200, await driv.bjudInExtern(driveDelaBjudIn[1], {
          epost: kropp?.epost,
          rattighet: kropp?.rattighet,
        }))
      }

      const driveDelaÅterkalla = stig.match(/^\/api\/drive\/objekt\/([^/]+)\/dela\/bjud-in\/([^/]+)$/)
      if (driveDelaÅterkalla && req.method === 'DELETE') {
        return svara(res, 200, await driv.återkallaInbjudan(driveDelaÅterkalla[1], decodeURIComponent(driveDelaÅterkalla[2])))
      }

      const delaInnehall = stig.match(/^\/api\/dela\/([^/]+)\/innehall$/)
      if (delaInnehall) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return svara(res, 405, { fel: 'Metoden stöds inte' })
        }
        await driv.init()
        const löst = driv.lösDelningstoken(delaInnehall[1])
        if (!löst || löst.post.slag !== 'binar') return svara(res, 404, { fel: 'Länken fungerar inte' })
        const { fil } = driv.innehall(löst.post.id)
        return tjanaFilström(res, req, fil, {
          typ: löst.post.mime || 'application/octet-stream',
          filnamn: löst.post.namn,
          disposition: visasInline(löst.post.mime) ? 'inline' : 'attachment',
        })
      }

      const delaMetadata = stig.match(/^\/api\/dela\/([^/]+)$/)
      if (delaMetadata) {
        if (req.method !== 'GET') return svara(res, 405, { fel: 'Metoden stöds inte' })
        await driv.init()
        const löst = driv.lösDelningstoken(delaMetadata[1])
        if (!löst) return svara(res, 404, { fel: 'Länken fungerar inte' })
        return svara(res, 200, {
          typ: löst.post.slag,
          titel: löst.post.namn,
          rattighet: löst.rattighet,
          mime: löst.post.mime,
        })
      }

      if (stig === '/api/drive/zip' && req.method === 'POST') {
        const kropp = tolkaJson(await lasKropp(req))
        const idn = Array.isArray(kropp?.idn) ? kropp.idn.filter((id) => typeof id === 'string') : []
        const paket = await driv.batchZip(idn)
        res.writeHead(200, {
          ...SÄKERHETS_HUVUDEN,
          'Content-Type': 'application/zip',
          'Content-Length': paket.data.length,
          'Content-Disposition': dispositionHuvud('attachment', 'drive.zip'),
          'Cache-Control': 'no-store',
          // Klienten berättar för användaren om något inte kom med.
          'X-Ting-Zip-Antal': String(paket.antal),
          'X-Ting-Zip-Utelamnade': String(paket.utelamnade.length),
        })
        return res.end(paket.data)
      }

      // Versioner av uppladdade filer: lista, ny version, äldre innehåll
      // och återställning.
      const driveVersioner = stig.match(/^\/api\/drive\/objekt\/([^/]+)\/versioner$/)
      if (driveVersioner) {
        if (req.method === 'GET') return svara(res, 200, await driv.versioner(driveVersioner[1]))
        if (req.method === 'POST') {
          const bytes = await lasRakropp(req, driv.filTak)
          if (bytes.length === 0) return svara(res, 400, { fel: 'Tom fil' })
          return svara(res, 201, await driv.nyVersion(driveVersioner[1], bytes))
        }
        return svara(res, 405, { fel: 'Metoden stöds inte' })
      }

      const driveVersionInnehall = stig.match(/^\/api\/drive\/objekt\/([^/]+)\/versioner\/(\d{1,9})\/innehall$/)
      if (driveVersionInnehall) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return svara(res, 405, { fel: 'Metoden stöds inte' })
        }
        await driv.init()
        const { post, version, fil } = driv.versionInnehall(driveVersionInnehall[1], driveVersionInnehall[2])
        const punkt = post.namn.lastIndexOf('.')
        const filnamn = version
          ? `${punkt > 0 ? post.namn.slice(0, punkt) : post.namn} (version ${version.nr})${punkt > 0 ? post.namn.slice(punkt) : ''}`
          : post.namn
        // Äldre versioner hämtas alltid som bilaga, aldrig för visning.
        return tjanaFilström(res, req, fil, {
          typ: (version ? version.mime : post.mime) || 'application/octet-stream',
          filnamn,
          disposition: 'attachment',
        })
      }

      const driveVersionAterstall = stig.match(/^\/api\/drive\/objekt\/([^/]+)\/versioner\/(\d{1,9})\/aterstall$/)
      if (driveVersionAterstall) {
        if (req.method !== 'POST') return svara(res, 405, { fel: 'Metoden stöds inte' })
        return svara(res, 200, await driv.återställVersion(driveVersionAterstall[1], driveVersionAterstall[2]))
      }

      const driveAterstall = stig.match(/^\/api\/drive\/objekt\/([^/]+)\/aterstall$/)
      if (driveAterstall) {
        if (req.method !== 'POST') return svara(res, 405, { fel: 'Metoden stöds inte' })
        return svara(res, 200, { objekt: await driv.återställ(driveAterstall[1]) })
      }

      const drivePermanent = stig.match(/^\/api\/drive\/objekt\/([^/]+)\/permanent$/)
      if (drivePermanent) {
        if (req.method === 'GET') {
          const { kod, anvandning } = await driv.kontrolleraRadering(drivePermanent[1])
          return svara(res, 200, { kod, anvandning })
        }
        if (req.method !== 'DELETE') return svara(res, 405, { fel: 'Metoden stöds inte' })
        return svara(res, 200, await driv.raderaPermanent(drivePermanent[1], req.headers['x-ting-bekrafta']))
      }

      const driveObjekt = stig.match(/^\/api\/drive\/objekt\/([^/]+)$/)
      if (driveObjekt) {
        const id = driveObjekt[1]

        if (req.method === 'GET') {
          await driv.init()
          return svara(res, 200, driv.hämta(id))
        }

        if (req.method === 'PUT') {
          const resultat = await driv.ändra(id, tolkaJson(await lasKropp(req)))
          if (resultat.konflikt) {
            return svara(res, 409, {
              fel: 'Objektet har ändrats i en annan flik',
              aktuell: resultat.aktuell,
            })
          }
          return svara(res, 200, { objekt: resultat.objekt })
        }

        if (req.method === 'DELETE') {
          return svara(res, 200, { objekt: await driv.tillPapperskorg(id) })
        }

        return svara(res, 405, { fel: 'Metoden stöds inte' })
      }

      if (stig.startsWith('/api/bokning/') || stig.startsWith('/api/arbetsgrupper')) {
        const { hanteraBokning } = await import('./bokning-rutter.mjs')
        if (await hanteraBokning({ req, res, stig, url, dataDir: data, anvandare: aktuell })) return
      }

      // Meets egna bakgrundsbilder. Varje bild ligger under sin ägares egen
      // katalog och hämtas alltid med aktuell.id som ägare, aldrig med ett id
      // ur adressen: en deltagare kan därför inte be om någon annans bild.
      if (stig === '/api/meet/bakgrunder' || stig.startsWith('/api/meet/bakgrunder/')) {
        const { lasBakgrund, listaBakgrunder, sparaBakgrund, taBortBakgrund, TAK_BYTE } =
          await import('./motesbakgrunder.mjs')
        const svans = stig.slice('/api/meet/bakgrunder'.length).replace(/^\//, '')
        if (!svans) {
          if (req.method === 'GET') {
            return svara(res, 200, { bakgrunder: await listaBakgrunder(data, aktuell.id) })
          }
          if (req.method === 'POST') {
            const bytes = await lasRakropp(req, TAK_BYTE)
            return svara(res, 201, await sparaBakgrund(data, aktuell.id, {
              namn: url.searchParams.get('namn') ?? '',
              data: bytes,
            }))
          }
          return svara(res, 405, { fel: 'Metoden stöds inte' })
        }
        if (svans.includes('/')) return svara(res, 404, { fel: 'Hittades inte' })
        if (req.method === 'GET' || req.method === 'HEAD') {
          const läst = await lasBakgrund(data, aktuell.id, svans)
          if (!läst) return svara(res, 404, { fel: 'Bakgrunden hittades inte' })
          res.writeHead(200, {
            ...SÄKERHETS_HUVUDEN,
            'Content-Type': läst.mime,
            'Content-Length': läst.data.length,
            'Cache-Control': 'private, max-age=300',
            'Content-Disposition': dispositionHuvud('inline', läst.post.namn),
          })
          return res.end(req.method === 'HEAD' ? undefined : läst.data)
        }
        if (req.method === 'DELETE') {
          const borta = await taBortBakgrund(data, aktuell.id, svans)
          if (!borta) return svara(res, 404, { fel: 'Bakgrunden hittades inte' })
          return svara(res, 200, { borttagen: svans })
        }
        return svara(res, 405, { fel: 'Metoden stöds inte' })
      }

      if (await hanteraKontor({
        req,
        res,
        stig,
        url,
        dataDir: data,
        anvandare: aktuell,
        ai,
        drive: driv,
      })) {
        return
      }

      if (stig.startsWith('/api/')) {
        return svara(res, 404, { fel: 'Hittades inte' })
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return svara(res, 405, { fel: 'Metoden stöds inte' })
      }

      // /dela/<token> är en ren klientsida — token:en tolkas av web/dela/app.js.
      // Riktiga tillgångar under /dela/ (app.js, dela.css) har en filändelse
      // i sista sökvägsdelen och ska INTE skrivas om, bara själva token-sidan.
      if (stig === '/dela' || (stig.startsWith('/dela/') && !stig.split('/').pop().includes('.'))) {
        return await tjanaStatisk(res, req, webb, '/dela.html')
      }

      return await tjanaStatisk(res, req, webb, stig)
    } catch (fel) {
      if (!res.headersSent && lagringsfel(res, fel)) return
      if (fel instanceof SyntaxError) {
        return svara(res, 500, { fel: 'En datafil är skadad. Be administratören kontrollera filen och säkerhetskopian.' })
      }
      if (fel.status) {
        return svara(res, fel.status, { fel: fel.message })
      }
      console.error('ting:', fel)
      if (!res.headersSent) {
        svara(res, 500, { fel: 'Internt fel' })
      }
    }
  })
  server.once?.('close', sökindex.stäng)
  return server
}
