// Endast fält som är gemensamma för inloggade i kontoret. Inga versioner,
// chattar, delningstoken, privata inställningar eller råa användarobjekt.
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { följSparningar } from './soksignal.mjs'
import { sökBrev } from './mail.mjs'
import { listaListor } from './uppgifter.mjs'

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
      for (const u of p.uppgifter) lägg(u.titel + ' ' + u.beskrivning, u.titel, { suffix: '&uppgift=' + encodeURIComponent(u.id) })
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
      break
    case 'meet':
      titel = p.namn
      väg = '/meet?rum=' + id
      break
  }
  if (['dokument', 'ark', 'presentation', 'rita', 'projekt'].includes(app)) {
    for (const kommentar of p.kommentarer ?? []) lägg(kommentar.text, 'Kommentar')
  }
  lägg(titel)
  const text = delar.map(d => d.text).join('\n').toLowerCase()
  return { titel, väg, delar, text, ändrad: p.andrad || p.skapad || '', id: p.id, listaId: p.listaId }
}

function utdrag(post, ord) {
  const del = post.delar.find(d => d.text.toLowerCase().includes(ord))
  if (!del) return null
  const { text, plats, bild, suffix = '' } = del
  const i = text.toLowerCase().indexOf(ord)
  const slut = i + ord.length
  const före = (i > 55 ? '…' : '') + text.slice(Math.max(0, i - 55), i)
  const efter = text.slice(slut, slut + 85) + (text.length > slut + 85 ? '…' : '')
  return { titel: post.titel, väg: post.väg + suffix, plats, bild, före, träff: text.slice(i, slut), efter }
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

  return async (ord, sedan, synlig) => {
    do {
      pågår ??= uppdatera().finally(() => { pågår = null })
      await pågår
    } while (väntar.size)
    let urval
    for (const term of ord) {
      for (const nyckel of gram(term)) {
        const lista = register.get(nyckel)
        if (!lista) return []
        if (!urval || lista.size < urval.size) urval = lista
      }
    }
    return [...(urval ?? poster.values())]
      .filter(p => p.ändrad >= sedan && ord.every(o => p.text.includes(o)) && synlig(p))
      .sort((a, b) => b.ändrad.localeCompare(a.ändrad))
      .slice(0, 11).map(p => utdrag(p, ord[0]))
  }
}

export function skapaSökindex(data, drive) {
  const bevakade = new Map()
  const index = new Map()
  const stäng = följSparningar(fil => {
    const sökväg = resolve(fil)
    bevakade.get(dirname(sökväg))?.add(sökväg)
  })
  async function sök(app, fråga, dagar) {
    if (app === 'alla') {
      // Återanvänd samma behörighetsfilter som vid en enskild sökning.
      const appar = [...Object.keys(källor), 'drive', 'mail']
      const svar = await Promise.allSettled(appar.map(id => sök(id, fråga, dagar)))
      return svar.map((del, i) => del.status === 'fulfilled'
        ? { app: appar[i], träffar: del.value }
        : { app: appar[i], fel: true })
    }
    if (!Object.hasOwn(källor, app) && !['drive', 'mail'].includes(app)) {
      throw Object.assign(new Error('Okänd app'), { status: 400 })
    }
    const sedan = [1, 7, 30, 365].includes(dagar) ? new Date(Date.now() - dagar * 86400000).toISOString() : ''
    if (app === 'kontakter' && /^[\d\s()+-]+$/.test(fråga) && fråga.replace(/\D/g, '').length >= 3) {
      fråga = fråga.replace(/\D/g, '')
    }
    const ord = fråga.slice(0, 100).trim().normalize().toLowerCase().split(/\s+/u)
      .map(o => o.replace(/^([a-zåäö]{4,}?)(arna|erna|orna|ande|ens|ets|en|et|ar|or|er)$/u, '$1'))
    if (!ord[0]) return []
    if (app === 'mail') {
      const brev = await sökBrev(data, ord, sedan, 11)
      return brev.map(b => utdrag({ titel: b.titel || 'Utan ämne', väg: '/mail?trad=' + encodeURIComponent(b.trad) + '&brev=' + encodeURIComponent(b.id),
        delar: [{ text: b.text.normalize() }] }, ord[0])).filter(Boolean)
    }
    if (app === 'drive') {
      const objekt = await drive.sökFiler(ord, sedan)
      return objekt.slice(0, 11).map(p => utdrag({ titel: p.namn,
        väg: '/api/drive/objekt/' + p.id + '/innehall', delar: [{ text: p.namn.normalize() }, { text: p.text, plats: 'Textfil' }] }, ord[0]))
    }
    const native = ['dokument', 'ark', 'presentation'].includes(app)
    if (native) await drive.init()
    if (!index.has(app)) index.set(app, skapaDelindex(app, resolve(data), bevakade))
    const arkiverade = app === 'uppgifter'
      ? new Set((await listaListor(data)).filter(l => l.arkiverad).map(l => l.id)) : null
    return index.get(app)(ord, sedan, p =>
      !arkiverade?.has(p.listaId) && (!native || drive.synligtMål(app, p.id)))
  }
  return { sök, stäng }
}
