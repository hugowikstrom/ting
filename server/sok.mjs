// Endast fält som är gemensamma för inloggade i kontoret. Inga versioner,
// chattar, delningstoken, privata inställningar eller råa användarobjekt.
//
// Fälten räknas upp app för app i `sökpost` nedan. Det är avsiktligt: ett
// nytt fält blir sökbart först när någon skrivit dit det, och då går det att
// se i granskningen vad som lades till. Lägg aldrig till ett helt objekt.
//
// Möteschatten indexeras ALDRIG här. Den lämnar servern bara till den som är
// insläppt i rummet, och sökindexet vet inte vem som frågar. Se fynd 2 i
// docs/utveckling/sakerhet-granskning.md.
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { följSparningar } from './soksignal.mjs'
import { sökBrev } from './mail.mjs'
import { listaListor } from './uppgifter.mjs'
import { listaAllaPersoner } from './personer.mjs'
import { tolkaFråga } from './sokfraga.mjs'
import { sökWebben, webbenPåslagen } from './sokwebb.mjs'
import { förfinaFråga, sammanfatta } from './sokai.mjs'

const källor = {
  dokument: ['dokument'], ark: ['ark'], presentation: ['presentationer'],
  rita: ['ritningar'], projekt: ['projekt'], kalender: ['kalender'],
  uppgifter: ['uppgifter/uppgifter'], kontakter: ['kontakter', 'anvandare'], meet: ['moten'],
}
const typer = {
  presentationer: 'presentation', ritningar: 'ritning', kalender: 'handelse',
  'uppgifter/uppgifter': 'uppgift', kontakter: 'kontakt', anvandare: 'anvandare', moten: 'mote',
}

function brödtext(del) {
  if (Array.isArray(del)) return del.map(brödtext).join(' ')
  if (!del || typeof del !== 'object') return ''
  return [del.text, del.runs?.map(run => run.text).join(''),
    ...['block', 'rader', 'barn', 'element'].map(namn => brödtext(del[namn]))].join(' ')
}

function sökpost(app, p) {
  const id = encodeURIComponent(p.id)
  let väg = '/' + app + '?id=' + id
  let titel = p.titel || 'Namnlös'
  const delar = []
  function lägg(text, plats = '', mål = {}) {
    const ren = String(text ?? '').normalize().replace(/\s+/gu, ' ').trim()
    if (ren) delar.push({ text: ren, plats, ...mål })
  }
  switch (app) {
    case 'dokument':
      lägg(p.block ? brödtext(p.block) : p.text, 'Text')
      lägg(brödtext(p.sidhuvud), 'Sidhuvud')
      lägg(brödtext(p.sidfot), 'Sidfot')
      break
    case 'ark':
      for (const blad of p.blad) {
        for (const [cell, c] of Object.entries(blad.celler ?? {})) {
          lägg([c.v, c.f, c.kommentar?.text].join(' '), blad.namn + ' · ' + cell,
            { suffix: '&blad=' + encodeURIComponent(blad.namn) + '&cell=' + encodeURIComponent(cell) })
        }
      }
      break
    case 'presentation':
      p.slides.forEach((bild, i) => lägg(brödtext(bild) + ' ' + bild.anteckningar,
        'Bild ' + (i + 1), { bild: i }))
      break
    case 'rita':
      p.sidor.forEach((sida, i) => lägg(brödtext(sida), 'Sida ' + (i + 1)))
      break
    case 'projekt':
      lägg(p.beskrivning)
      for (const u of p.uppgifter) {
        lägg(u.titel + ' ' + u.beskrivning, u.titel, { suffix: '&uppgift=' + encodeURIComponent(u.id) })
        // Tilldelade personers namn — samma namn som projektkortet visar.
        lägg((u.tilldelad ?? []).map(d => d?.namn).filter(Boolean).join(' '), u.titel,
          { suffix: '&uppgift=' + encodeURIComponent(u.id) })
      }
      break
    case 'uppgifter':
      väg = '/uppgifter?uppgift=' + id
      lägg([p.anteckning, ...(p.delmoment ?? []).map(d => d.text), ...(p.etiketter ?? [])].join(' '))
      break
    case 'kontakter':
      väg = '/kontakter?person=' + id
      for (const telefon of [p.telefon, p.telefonExtra]) lägg(telefon?.replace(/\D/g, ''), 'Telefon')
      titel = [p.namn, p.epost].filter(Boolean).join(' · ')
      lägg([p.foretag, p.titel, p.avdelning, p.grupp, p.telefon, p.telefonExtra, p.adress,
        ...(p.etiketter ?? []), p.typ === 'kontakt' ? p.anteckning : ''].join(' '))
      break
    case 'kalender':
      titel = p.startDatum + ' · ' + p.titel
      väg = '/kalender?datum=' + encodeURIComponent(p.startDatum) + '&vy=agenda&handelse=' + id
      lägg([p.plats, p.beskrivning].join(' '))
      // Deltagarnas namn, så att "mötet med Anna" går att hitta. Namnen
      // visas redan i Kalender för alla inloggade. Aldrig adresserna.
      lägg((p.deltagare ?? []).map(d => d?.namn).filter(Boolean).join(' '), 'Deltagare')
      break
    case 'meet':
      titel = p.namn
      väg = '/meet?rum=' + id
      break
  }
  if (['dokument', 'ark', 'presentation', 'rita', 'projekt'].includes(app)) {
    for (const kommentar of p.kommentarer ?? []) {
      lägg(kommentar.text, 'Kommentar')
      // Kommentarens författarnamn står redan bredvid kommentaren i appen.
      lägg(kommentar.forfattare, 'Kommentar av')
    }
  }
  if (['dokument', 'ark', 'presentation', 'rita'].includes(app)) {
    // Namnet på den som sparade senast. Visas i apparnas filrad. Ingen
    // versionshistorik följer med — bara det här ena namnet.
    lägg(p.andradAv, 'Ändrad av')
  }
  lägg(titel)
  const text = delar.map(d => d.text).join('\n').toLowerCase()
  return { titel, väg, delar, text, ändrad: p.andrad || p.skapad || '', id: p.id, listaId: p.listaId }
}

// Utdraget visas kring det första sökord som verkligen finns i posten. Med
// rankad sökning behöver inte alla ord finnas, så ordet väljs här.
function utdrag(post, ord) {
  const lista = Array.isArray(ord) ? ord : [ord]
  for (const sökord of lista) {
    const del = post.delar.find(d => d.text.toLowerCase().includes(sökord))
    if (!del) continue
    const { text, plats, bild, suffix = '' } = del
    const i = text.toLowerCase().indexOf(sökord)
    const slut = i + sökord.length
    const före = (i > 55 ? '…' : '') + text.slice(Math.max(0, i - 55), i)
    const efter = text.slice(slut, slut + 85) + (text.length > slut + 85 ? '…' : '')
    return { titel: post.titel, väg: post.väg + suffix, plats, bild, före, träff: text.slice(i, slut), efter }
  }
  // Ordet kan ligga över en gräns mellan två delar. Visa början i stället
  // för att tappa träffen.
  const första = post.delar[0]
  if (!första) return null
  return { titel: post.titel, väg: post.väg, plats: första.plats, bild: första.bild,
    före: '', träff: '', efter: första.text.slice(0, 140) + (första.text.length > 140 ? '…' : '') }
}

// Tre tecken ger också träff mitt i sammansättningar och formler. Kortare
// frågor kontrolleras direkt mot texten i minnet. Ingen indexfil på disk.
function gram(text) {
  const nycklar = new Set()
  for (let i = 0; i + 2 < text.length; i++) nycklar.add(text.slice(i, i + 3))
  return nycklar
}

function skapaDelindex(app, data, bevakade) {
  const poster = new Map()
  const register = new Map()
  const väntar = new Set()
  const mappar = new Map(källor[app].map(namn => [join(data, namn), typer[namn] ?? namn]))
  for (const mapp of mappar.keys()) bevakade.set(mapp, väntar)
  let startat = false
  let pågår

  async function läs(fil) {
    const gammal = poster.get(fil)
    if (gammal) {
      poster.delete(fil)
      for (const nyckel of gram(gammal.text)) {
        const lista = register.get(nyckel)
        lista.delete(gammal)
        if (!lista.size) register.delete(nyckel)
      }
    }
    let p
    try {
      p = JSON.parse(await readFile(fil, 'utf8'))
    } catch (fel) {
      if (fel.code === 'ENOENT') return
      throw fel
    }
    const mapp = dirname(fil)
    const typ = mappar.get(mapp)
    if (!/^[a-z0-9-]{1,64}$/.test(p.id) || fil !== join(mapp, p.id + '.json') || p.borttagen ||
        (p.typ !== typ && !(app === 'dokument' && !p.typ))) return
    const post = sökpost(app, p)
    poster.set(fil, post)
    for (const nyckel of gram(post.text)) {
      if (!register.has(nyckel)) register.set(nyckel, new Set())
      register.get(nyckel).add(post)
    }
  }

  async function uppdatera() {
    if (!startat) {
      for (const mapp of mappar.keys()) {
        try {
          for (const fil of await readdir(mapp)) {
            if (/^[a-z0-9-]{1,64}\.json$/.test(fil)) väntar.add(join(mapp, fil))
          }
        } catch (fel) {
          if (fel.code !== 'ENOENT') throw fel
        }
      }
      startat = true
    }
    // En sparning under inläsningen lägger tillbaka filen i kön.
    while (väntar.size) {
      const filer = [...väntar]
      for (let i = 0; i < filer.length; i += 16) {
        const grupp = filer.slice(i, i + 16)
        for (const fil of grupp) väntar.delete(fil)
        const svar = await Promise.allSettled(grupp.map(läs))
        const fel = svar.find(s => s.status === 'rejected')
        if (fel) {
          for (const fil of grupp) väntar.add(fil)
          throw fel.reason
        }
      }
    }
  }

  // Den minsta gram-hinken för en term är en övermängd av posterna som
  // innehåller den. 'saknas' betyder att ingen post bär termen alls; null
  // betyder att termen är för kort för trigram och måste prövas mot texten.
  function hink(term) {
    let minst = null
    for (const nyckel of gram(term)) {
      const lista = register.get(nyckel)
      if (!lista) return 'saknas'
      if (!minst || lista.size < minst.size) minst = lista
    }
    return minst
  }

  // Returnerar poster med poäng, inte färdiga utdrag: den som ringer väger
  // ihop flera appar och väljer själv hur många som visas.
  return async ({ ord, krav = [], sedan = '', gräns = 11, rankat = false }, synlig) => {
    do {
      pågår ??= uppdatera().finally(() => { pågår = null })
      await pågår
    } while (väntar.size)
    if (!ord.length) return []
    const hinkar = ord.map(hink)
    const godtas = p => p.ändrad >= sedan && krav.every(k => p.text.includes(k)) && synlig(p)

    // Strikt: alla ord måste finnas. Exakt som sökningen alltid fungerat.
    if (!hinkar.includes('saknas')) {
      let urval = null
      for (const h of hinkar) if (h && (!urval || h.size < urval.size)) urval = h
      const strikta = [...(urval ?? poster.values())]
        .filter(p => ord.every(o => p.text.includes(o)) && godtas(p))
        .sort((a, b) => b.ändrad.localeCompare(a.ändrad))
        .slice(0, gräns)
      if (strikta.length || !rankat) return strikta.map(p => ({ post: p, poäng: ord.length, alla: true }))
    }
    // Rankat: när inget bär alla orden vinner den post som bär flest. Bara
    // för flerordsfrågor — ett ensamt ord ska fortfarande ge noll träffar
    // när det inte finns.
    if (!rankat || ord.length < 2) return []
    const kandidater = new Set()
    for (const h of hinkar) {
      if (h === 'saknas') continue
      for (const p of h ?? poster.values()) kandidater.add(p)
    }
    const vägda = []
    for (const p of kandidater) {
      if (!godtas(p)) continue
      const titel = p.titel.toLowerCase()
      let poäng = 0
      for (const o of ord) {
        if (!p.text.includes(o)) continue
        poäng += titel.includes(o) ? 2 : 1
      }
      if (poäng) vägda.push({ post: p, poäng, alla: false })
    }
    return vägda
      .sort((a, b) => b.poäng - a.poäng || b.post.ändrad.localeCompare(a.post.ändrad))
      .slice(0, gräns)
  }
}

// Apparna i den ordning gränssnittet visar dem. Webben är en egen grupp och
// ligger sist, så att kontorets eget material kommer först.
export const APPAR = [
  ['dokument', 'Skrivaren'], ['ark', 'Kalkylark'], ['presentation', 'Presentationer'],
  ['rita', 'Rita'], ['projekt', 'Projekt'], ['drive', 'Drive'], ['kalender', 'Kalender'],
  ['uppgifter', 'Uppgifter'], ['kontakter', 'Kontakter'], ['mail', 'Mail'], ['meet', 'Meet'],
]
const APPNAMN = new Map(APPAR)

// Samma extra avledning som sökrutan behöver för att "lokalhyran" ska hitta
// "Lokalhyra". Den gäller bara den samlade sökningen; sökningen app för app
// har kvar sin ursprungliga, striktare stamning.
const ÄNDELSER = ['arna', 'erna', 'orna', 'ande', 'ens', 'ets', 'en', 'et', 'ar', 'or', 'er', 'an', 'on', 'n', 'a']

function grundform(ord) {
  for (const ändelse of ÄNDELSER) {
    if (ord.length - ändelse.length >= 4 && ord.endsWith(ändelse)) return ord.slice(0, -ändelse.length)
  }
  return ord
}

export function skapaSökindex(data, drive, { ai = {} } = {}) {
  const bevakade = new Map()
  const index = new Map()
  const stäng = följSparningar(fil => {
    const sökväg = resolve(fil)
    bevakade.get(dirname(sökväg))?.add(sökväg)
  })

  function delindex(app) {
    if (!index.has(app)) index.set(app, skapaDelindex(app, resolve(data), bevakade))
    return index.get(app)
  }

  function sedanAv(dagar) {
    return [1, 7, 30, 365].includes(dagar)
      ? new Date(Date.now() - dagar * 86400000).toISOString()
      : ''
  }

  // --- Mail ---------------------------------------------------------------
  // Brevindexet ligger i mail.mjs och kräver att alla ord finns. Hittar det
  // ingenting prövas orden var för sig, och breven rankas efter hur många
  // ord de bär.
  function brevTräff(b, ord) {
    return utdrag({
      titel: b.titel || 'Utan ämne',
      väg: '/mail?trad=' + encodeURIComponent(b.trad) + '&brev=' + encodeURIComponent(b.id),
      delar: [{ text: b.text.normalize() }],
    }, ord)
  }

  async function sökMail({ ord, krav, sedan, gräns, rankat }) {
    const uppfyller = b => krav.every(k => String(b.text ?? '').toLowerCase().includes(k))
    const alla = (await sökBrev(data, ord, sedan, gräns)).filter(uppfyller)
    if (alla.length || !rankat || ord.length < 2) {
      return alla.map(b => ({ träff: brevTräff(b, ord), poäng: ord.length, nyckel: b.id }))
    }
    const poäng = new Map()
    const brev = new Map()
    for (const o of ord) {
      for (const b of (await sökBrev(data, [o], sedan, gräns * 2)).filter(uppfyller)) {
        brev.set(b.id, b)
        poäng.set(b.id, (poäng.get(b.id) ?? 0) + ((b.titel ?? '').toLowerCase().includes(o) ? 2 : 1))
      }
    }
    return [...brev.values()]
      .map(b => ({ träff: brevTräff(b, ord), poäng: poäng.get(b.id), nyckel: b.id }))
      .sort((a, b) => b.poäng - a.poäng)
      .slice(0, gräns)
  }

  // --- Drive --------------------------------------------------------------
  // Drive söker i både filnamn och textfilernas innehåll (drive.sökFiler).
  async function sökDrive({ ord, krav, sedan, gräns, rankat }) {
    const uppfyller = p => krav.every(k =>
      p.namn.toLowerCase().includes(k) || String(p.text ?? '').toLowerCase().includes(k))
    const gör = objekt => objekt.map(p => ({
      träff: utdrag({
        titel: p.namn,
        väg: '/api/drive/objekt/' + p.id + '/innehall',
        delar: [{ text: p.namn.normalize() }, { text: p.text ?? '', plats: 'Textfil' }],
      }, ord),
      poäng: ord.length,
      nyckel: p.id,
    }))
    const alla = (await drive.sökFiler(ord, sedan)).filter(uppfyller)
    if (alla.length || !rankat || ord.length < 2) return gör(alla.slice(0, gräns))
    const funna = new Map()
    const poäng = new Map()
    for (const o of ord) {
      for (const p of (await drive.sökFiler([o], sedan)).filter(uppfyller)) {
        funna.set(p.id, p)
        poäng.set(p.id, (poäng.get(p.id) ?? 0) + 1)
      }
    }
    return [...funna.values()]
      .map(p => ({ ...gör([p])[0], poäng: poäng.get(p.id) }))
      .sort((a, b) => b.poäng - a.poäng)
      .slice(0, gräns)
  }

  // --- En app -------------------------------------------------------------
  async function sökApp(app, { ord, krav = [], sedan = '', gräns = 11, rankat = false }) {
    if (!ord.length) return []
    if (app === 'mail') return sökMail({ ord, krav, sedan, gräns, rankat })
    if (app === 'drive') return sökDrive({ ord, krav, sedan, gräns, rankat })
    const native = ['dokument', 'ark', 'presentation'].includes(app)
    if (native) await drive.init()
    const arkiverade = app === 'uppgifter'
      ? new Set((await listaListor(data)).filter(l => l.arkiverad).map(l => l.id))
      : null
    const vägda = await delindex(app)({ ord, krav, sedan, gräns, rankat }, p =>
      !arkiverade?.has(p.listaId) && (!native || drive.synligtMål(app, p.id)))
    return vägda
      .map(({ post, poäng }) => ({ träff: utdrag(post, ord), poäng, nyckel: post.id, ändrad: post.ändrad }))
      .filter(v => v.träff)
  }

  // --- Sökning app för app (oförändrat gränssnitt) -------------------------
  async function sök(app, fråga, dagar) {
    // En rad per app, precis som förut. Själva arbetet görs i sökAlla, så
    // att det bara finns en samlad sökning att granska behörigheten i.
    if (app === 'alla') return (await sökAlla({ q: fråga, dagar, webb: '0' })).träffar
    if (!Object.hasOwn(källor, app) && !['drive', 'mail'].includes(app)) {
      throw Object.assign(new Error('Okänd app'), { status: 400 })
    }
    const sedan = sedanAv(dagar)
    if (app === 'kontakter' && /^[\d\s()+-]+$/.test(fråga) && fråga.replace(/\D/g, '').length >= 3) {
      fråga = fråga.replace(/\D/g, '')
    }
    const ord = fråga.slice(0, 100).trim().normalize().toLowerCase().split(/\s+/u)
      .map(o => o.replace(/^([a-zåäö]{4,}?)(arna|erna|orna|ande|ens|ets|en|et|ar|or|er)$/u, '$1'))
      .filter(Boolean)
    if (!ord[0]) return []
    return (await sökApp(app, { ord, sedan, gräns: 11, rankat: true })).map(v => v.träff)
  }

  // --- Den samlade sökningen ----------------------------------------------
  // /api/sok/alla?q=…&dagar=…&webb=1&ai=1
  //
  // Behörigheten är densamma som app för app: varje app svarar själv, med
  // samma filter som förut. Webben är en egen grupp. Modellen rörs bara när
  // ai=1, alltså när användaren har tryckt på knappen.
  async function sökAlla(parametrar) {
    const rå = String(parametrar.get?.('q') ?? parametrar.q ?? '')
    const dagar = Number(parametrar.get?.('dagar') ?? parametrar.dagar)
    const villWebb = (parametrar.get?.('webb') ?? parametrar.webb) !== '0'
    const villAi = String(parametrar.get?.('ai') ?? parametrar.ai ?? '') === '1'
    const sedan = sedanAv(dagar)

    let personer = []
    try {
      personer = (await listaAllaPersoner(data)).map(p => ({ id: p.id, namn: p.namn, epost: p.epost }))
    } catch {
      personer = []
    }

    let tolkning = tolkaFråga(rå, { personer })
    let modell = null
    let aiFel = null
    if (villAi) {
      const förfinad = await förfinaFråga(ai.chatta, rå, tolkning)
      tolkning = förfinad.tolkning
      modell = förfinad.modell
      aiFel = förfinad.fel
    }

    // Ett telefonnummer är inte en mening. Siffrorna blir sökordet, precis
    // som i sökningen app för app, så att Kontakter hittar numret.
    const bara = rå.trim()
    const siffror = /^[\d\s()+-]+$/.test(bara) ? bara.replace(/\D/g, '') : ''
    if (siffror.length >= 3) tolkning = { ...tolkning, ord: [siffror], krav: [] }

    // Grundformerna läggs till som egna sökord, så att "budgeten" också
    // hittar "budget" och "lokalhyran" hittar "Lokalhyra".
    const ord = siffror.length >= 3
      ? [siffror]
      : [...new Set(tolkning.ord.flatMap(o => [o, grundform(o)]).filter(o => o.length > 1))].slice(0, 10)
    const namnord = tolkning.personer.flatMap(p => String(p.namn ?? '').toLocaleLowerCase('sv').split(/\s+/u))
      .filter(d => d.length > 2)

    if (!ord.length) {
      return {
        fråga: rå, tolkning: utTolkning(tolkning, modell),
        träffar: APPAR.map(([app, namn]) => ({ app, namn, träffar: [] })),
        webb: { träffar: [], fel: null, påslagen: webbenPåslagen() },
        sammanfattning: null, antal: 0, aiFel,
      }
    }

    // Rullgardinen i sökrutan skickar app=<id>; frågan kan också bära app:<id>.
    const vald = String(parametrar.get?.('app') ?? parametrar.app ?? '')
    const begärda = [...new Set([...tolkning.appar, ...(vald ? [vald] : [])])]
    if (vald && !APPAR.some(([id]) => id === vald)) {
      throw Object.assign(new Error('Okänd app'), { status: 400 })
    }
    const valdaAppar = APPAR.filter(([id]) => !begärda.length || begärda.includes(id))
    const svar = await Promise.allSettled(valdaAppar.map(async ([id, namn]) => {
      const vägda = await sökApp(id, { ord, krav: tolkning.krav, sedan, gräns: 11, rankat: true })
      return { app: id, namn, vägda }
    }))

    // En rad per app, även när appen inte gav något: den som läser svaret
    // ska kunna se skillnad på "inga träffar" och "appen svarade inte".
    const grupper = []
    let antal = 0
    for (let i = 0; i < svar.length; i++) {
      const [id, namn] = valdaAppar[i]
      if (svar[i].status === 'rejected') {
        grupper.push({ app: id, namn, fel: true })
        continue
      }
      const { vägda } = svar[i].value
      // Nämns en person i frågan hamnar de träffar som bär namnet överst.
      const träffar = vägda
        .map(v => ({
          ...v.träff,
          app: id,
          appnamn: namn,
          poäng: v.poäng + (namnord.length && bärNamn(v.träff, namnord) ? 3 : 0),
        }))
        .sort((a, b) => b.poäng - a.poäng)
        .slice(0, 10)
      antal += träffar.length
      grupper.push({ app: id, namn, träffar, begränsat: vägda.length > 10 })
    }

    // Webben frågas inte när användaren valt en enskild app i kontoret.
    const webb = villWebb && !begärda.length
      ? await sökWebben(tolkning.ord.join(' ') || rå)
      : { träffar: [], fel: null, motor: null }
    if (webb.träffar.length) {
      grupper.push({
        app: 'webb',
        namn: 'Webben',
        träffar: webb.träffar.map(t => ({ ...t, app: 'webb', appnamn: 'Webben' })),
        begränsat: false,
      })
      antal += webb.träffar.length
    }

    let sammanfattning = null
    if (villAi) {
      // Underlaget är de översta träffarna, i den ordning användaren ser
      // dem. Numren i svaret pekar tillbaka hit.
      const underlag = []
      for (const grupp of grupper) underlag.push(...(grupp.träffar ?? []).slice(0, 3))
      underlag.sort((a, b) => b.poäng - a.poäng)
      sammanfattning = await sammanfatta(ai.chatta, rå, underlag.slice(0, 10))
      modell ??= sammanfattning.modell
      aiFel ??= sammanfattning.fel
    }

    return {
      fråga: rå,
      tolkning: utTolkning({ ...tolkning, visadeAppar: begärda }, modell),
      träffar: grupper,
      antal,
      webb: { fel: webb.fel, motor: webb.motor, påslagen: webbenPåslagen() },
      sammanfattning,
      aiFel,
    }
  }

  return { sök, sökAlla, stäng }
}

function bärNamn(träff, namnord) {
  const text = [träff.titel, träff.före, träff.träff, träff.efter, träff.plats].join(' ').toLowerCase()
  return namnord.some(namn => text.includes(namn))
}

// Det som visas för användaren om hur frågan tolkades. Inget konto-id, inga
// adresser — bara namn, ord, appar och tidsintervall.
function utTolkning(tolkning, modell) {
  return {
    ord: tolkning.ord,
    krav: tolkning.krav,
    personer: tolkning.personer.map(p => p.namn),
    appar: tolkning.appar.map(a => APPNAMN.get(a) ?? a).filter(Boolean),
    från: tolkning.från,
    till: tolkning.till,
    perioder: tolkning.perioder,
    avModell: Boolean(tolkning.avModell),
    modell: modell ?? null,
  }
}
