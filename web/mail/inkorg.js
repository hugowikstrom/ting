// Den samlade inkorgens gränssnitt: kanalmärkning, snabbsvar med AI-förslag
// och dialogen "Kanaler och AI". Allt bygger DOM med textContent — förslag
// och inkommande text är data utifrån och får aldrig tolkas som HTML.

import { api, jsonKropp, felmeddelande } from '../kontor/api.js'

export const KANALER = [
  { id: 'epost', namn: 'E-post', kort: 'E-post' },
  { id: 'webbchatt', namn: 'Webbchatt', kort: 'Chatt' },
  { id: 'sms', namn: 'Sms', kort: 'Sms' },
  { id: 'whatsapp', namn: 'WhatsApp', kort: 'WhatsApp' },
  { id: 'messenger', namn: 'Messenger', kort: 'Messenger' },
  { id: 'instagram', namn: 'Instagram', kort: 'Instagram' },
  { id: 'telegram', namn: 'Telegram', kort: 'Telegram' },
  { id: 'linkedin', namn: 'LinkedIn', kort: 'LinkedIn' },
  { id: 'x', namn: 'X', kort: 'X' },
  { id: 'annan', namn: 'Annat', kort: 'Annat' },
]

const LÄGEN = [
  { id: 'manuellt', namn: 'Jag svarar själv' },
  { id: 'forslag', namn: 'AI föreslår, jag skickar' },
  { id: 'auto', namn: 'AI svarar själv när det är ofarligt' },
]

export function kanalNamn(id, { kort = false } = {}) {
  const post = KANALER.find((kanal) => kanal.id === id)
  return post ? (kort ? post.kort : post.namn) : 'E-post'
}

function el(tagg, klass = '', text = '') {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text) nod.textContent = text
  return nod
}

export function kanalChip(id) {
  const chip = el('span', `kanal-chip kanal-${id}`, kanalNamn(id, { kort: true }))
  chip.title = `Kom in via ${kanalNamn(id)}`
  return chip
}

let lägen = null

export async function hämtaLägen({ tvinga = false } = {}) {
  if (lägen && !tvinga) return lägen
  const { svar, data } = await api('/api/mail/inkorg/installningar')
  lägen = svar.ok ? data : null
  return lägen
}

// Snabbsvaret längst ner i en öppen tråd. Förslagen hämtas direkt när tråden
// väntar på svar; ett klick fyller rutan och Ctrl+Enter (eller Enter i en
// chattkanal) skickar.
export function byggSnabbsvar({ trad, senaste, besked, efterSkickat }) {
  const kanal = senaste.kanal ?? 'epost'
  const ärChatt = kanal !== 'epost'
  const ram = el('section', 'snabbsvar')
  ram.setAttribute('aria-label', 'Snabbsvar')

  const sammanfattning = el('p', 'snabbsvar-sammanfattning')
  sammanfattning.hidden = true
  const förslagRad = el('div', 'snabbsvar-forslag')
  förslagRad.setAttribute('aria-live', 'polite')

  const ruta = document.createElement('textarea')
  ruta.id = 'snabbsvar-text'
  ruta.className = 'snabbsvar-text'
  ruta.rows = ärChatt ? 2 : 4
  ruta.placeholder = ärChatt
    ? `Svara via ${kanalNamn(kanal)}… (Enter skickar)`
    : 'Skriv ett snabbt svar… (Ctrl+Enter skickar)'
  ruta.setAttribute('aria-label', 'Snabbsvar')

  const knappar = el('div', 'snabbsvar-knappar')
  const nya = el('button', 'knapp-liten', 'Föreslå svar')
  nya.type = 'button'
  nya.id = 'snabbsvar-foresla'
  const kortare = el('button', 'knapp-liten', 'Kortare')
  kortare.type = 'button'
  const vänligare = el('button', 'knapp-liten', 'Vänligare')
  vänligare.type = 'button'
  const status = el('span', 'snabbsvar-status')
  const skicka = el('button', 'knapp', 'Skicka')
  skicka.type = 'button'
  skicka.id = 'snabbsvar-skicka'
  knappar.append(nya, kortare, vänligare, status, skicka)
  ram.append(sammanfattning, förslagRad, ruta, knappar)

  // Det förslag som senast fylldes i — skickas med så att ting kan lära sig
  // av skillnaden mellan vad AI föreslog och vad som faktiskt skickades.
  let valtFörslag = ''
  let serie = 0

  function rita(förslag) {
    förslagRad.replaceChildren()
    sammanfattning.hidden = !förslag?.sammanfattning
    sammanfattning.textContent = förslag?.sammanfattning ?? ''
    for (const post of förslag?.forslag ?? []) {
      const knapp = el('button', 'forslag-chip')
      knapp.type = 'button'
      knapp.append(el('strong', '', post.etikett), el('span', '', post.text))
      knapp.title = 'Klicka för att använda förslaget'
      knapp.addEventListener('click', () => {
        ruta.value = post.text
        valtFörslag = post.text
        ruta.focus()
        ruta.setSelectionRange(ruta.value.length, ruta.value.length)
      })
      förslagRad.append(knapp)
    }
    if (förslag?.forslag?.length) {
      nya.textContent = 'Nya förslag'
      status.textContent = förslag.lartAv
        ? `Bygger på ${förslag.lartAv} av dina tidigare svar`
        : ''
    }
  }

  async function hämta({ ny = false, onskan = '' } = {}) {
    const min = ++serie
    förslagRad.replaceChildren(el('span', 'snabbsvar-laddar', 'AI läser tråden och föreslår svar…'))
    status.textContent = ''
    const { svar, data } = await api(
      `/api/mail/tradar/${trad}/forslag`,
      ny || onskan ? jsonKropp({ onskan }, 'POST') : {},
    ).catch(() => ({ svar: { ok: false, status: 0 }, data: { fel: 'AI-tjänsten gick inte att nå' } }))
    if (min !== serie) return
    if (!svar.ok) {
      förslagRad.replaceChildren(el('span', 'snabbsvar-fel', felmeddelande(svar, data)))
      return
    }
    rita(data.forslag)
  }

  nya.addEventListener('click', () => hämta({ ny: true }))
  kortare.addEventListener('click', () => hämta({ onskan: 'Gör svaren kortare.' }))
  vänligare.addEventListener('click', () => hämta({ onskan: 'Gör svaren varmare och vänligare.' }))

  async function skickaSvar() {
    const text = ruta.value.trim()
    if (!text || skicka.disabled) return
    skicka.disabled = true
    status.textContent = 'Skickar…'
    const { svar, data } = await api(
      `/api/mail/tradar/${trad}/svara`,
      jsonKropp({ text, forslag: valtFörslag }, 'POST'),
    ).catch(() => ({ svar: { ok: false, status: 0 }, data: { fel: 'Kunde inte skicka' } }))
    skicka.disabled = false
    if (!svar.ok) {
      status.textContent = felmeddelande(svar, data)
      return
    }
    besked.visa(data.meddelande.leverans === 'misslyckad'
      ? 'Svaret sparades, men gick inte att leverera till kanalen.'
      : `Svar skickat via ${kanalNamn(kanal)}`)
    efterSkickat(data.meddelande)
  }

  skicka.addEventListener('click', skickaSvar)
  ruta.addEventListener('keydown', (händelse) => {
    if (händelse.key !== 'Enter') return
    if (händelse.ctrlKey || händelse.metaKey || (ärChatt && !händelse.shiftKey)) {
      händelse.preventDefault()
      skickaSvar()
    }
  })

  // I manuellt läge hämtas inget förrän man ber om det.
  hämtaLägen().then((data) => {
    const läge = data?.installningar?.kanaler?.[kanal]?.lage ?? 'manuellt'
    if (läge !== 'manuellt') hämta()
  })

  return ram
}

// --- Dialogen "Kanaler och AI" ----------------------------------------

export function kopplaInkorgDialog({ dialog, besked, efterÄndring }) {
  const kanalLista = dialog.querySelector('#inkorg-kanaler')
  const stilFält = dialog.querySelector('#inkorg-stil')
  const lärandeRubrik = dialog.querySelector('#inkorg-larande-rubrik')
  const lärandeLista = dialog.querySelector('#inkorg-larande')
  const glömKnapp = dialog.querySelector('#inkorg-glom')
  const webhook = dialog.querySelector('#inkorg-webhook')
  const provaKanal = dialog.querySelector('#inkorg-prova-kanal')
  const provaNamn = dialog.querySelector('#inkorg-prova-namn')
  const provaText = dialog.querySelector('#inkorg-prova-text')
  const provaKnapp = dialog.querySelector('#inkorg-prova-knapp')
  const sparaKnapp = dialog.querySelector('#inkorg-spara')
  let ärAdmin = false

  for (const kanal of KANALER) {
    const val = document.createElement('option')
    val.value = kanal.id
    val.textContent = kanal.namn
    provaKanal.append(val)
  }
  provaKanal.value = 'webbchatt'

  function rita(data) {
    ärAdmin = data.arAdmin === true
    kanalLista.replaceChildren()
    for (const kanal of KANALER) {
      const inst = data.installningar.kanaler[kanal.id] ?? { lage: 'manuellt', utUrl: '' }
      const rad = el('div', 'inkorg-kanal-rad')
      rad.dataset.kanal = kanal.id
      const namn = el('span', 'inkorg-kanal-namn')
      namn.append(kanalChip(kanal.id))
      const läge = document.createElement('select')
      läge.setAttribute('aria-label', `Svarsläge för ${kanal.namn}`)
      for (const post of LÄGEN) {
        const val = document.createElement('option')
        val.value = post.id
        val.textContent = post.namn
        läge.append(val)
      }
      läge.value = inst.lage
      rad.append(namn, läge)
      if (ärAdmin) {
        const ut = document.createElement('input')
        ut.type = 'url'
        ut.placeholder = 'Adress som svar skickas till (valfritt)'
        ut.setAttribute('aria-label', `Utgående adress för ${kanal.namn}`)
        ut.value = inst.utUrl ?? ''
        rad.append(ut)
      }
      kanalLista.append(rad)
    }
    stilFält.value = data.installningar.stil ?? ''

    lärandeRubrik.textContent = data.larande.antal
      ? `Lärt av ${data.larande.antal} svar`
      : 'Inget inlärt än'
    glömKnapp.hidden = !data.larande.antal
    lärandeLista.replaceChildren()
    for (const post of data.larande.senaste) {
      const rad = document.createElement('li')
      const text = el('div', 'inkorg-larande-text')
      text.append(
        el('span', 'inkorg-larande-fraga', `${post.franNamn || 'Motpart'} (${kanalNamn(post.kanal, { kort: true })}): ${post.inkommande}`),
        el('span', 'inkorg-larande-svar', `→ ${post.svar}`),
      )
      if (post.andrat) text.append(el('span', 'inkorg-larande-not', 'Du skrev om AI:s förslag — skillnaden används som lärdom.'))
      const bort = el('button', 'filterregel-ta-bort', 'Glöm')
      bort.type = 'button'
      bort.addEventListener('click', async () => {
        await api(`/api/mail/inkorg/larande?id=${encodeURIComponent(post.id)}`, { method: 'DELETE' })
        rita(await hämtaLägen({ tvinga: true }))
      })
      rad.append(text, bort)
      lärandeLista.append(rad)
    }

    webhook.hidden = !data.installningar.nyckel
    if (data.installningar.nyckel) {
      webhook.querySelector('#inkorg-webhook-adress').textContent = `${location.origin}/api/kanaler/inkommande`
      webhook.querySelector('#inkorg-webhook-nyckel').textContent = data.installningar.nyckel
    }
  }

  async function öppna() {
    const data = await hämtaLägen({ tvinga: true })
    if (!data) {
      besked.visa('Kunde inte läsa inställningarna.')
      return
    }
    rita(data)
    dialog.showModal()
  }

  sparaKnapp.addEventListener('click', async () => {
    const kanaler = {}
    for (const rad of kanalLista.querySelectorAll('.inkorg-kanal-rad')) {
      const ut = rad.querySelector('input')
      kanaler[rad.dataset.kanal] = {
        lage: rad.querySelector('select').value,
        ...(ut ? { utUrl: ut.value.trim() } : {}),
      }
    }
    const { svar, data } = await api(
      '/api/mail/inkorg/installningar',
      jsonKropp({ kanaler, stil: stilFält.value }),
    )
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    lägen = data
    rita(data)
    besked.visa('Sparat')
  })

  glömKnapp.addEventListener('click', async () => {
    await api('/api/mail/inkorg/larande', { method: 'DELETE' })
    rita(await hämtaLägen({ tvinga: true }))
    besked.visa('Allt inlärt är glömt')
  })

  provaKnapp.addEventListener('click', async () => {
    const text = provaText.value.trim()
    if (!text) {
      provaText.focus()
      return
    }
    const { svar, data } = await api('/api/mail/inkommande', jsonKropp({
      kanal: provaKanal.value,
      fran: { namn: provaNamn.value.trim() || 'Testperson', handtag: (provaNamn.value.trim() || 'testperson').toLowerCase().replace(/\s+/g, '.') },
      text,
    }, 'POST'))
    if (!svar.ok) {
      besked.visa(felmeddelande(svar, data))
      return
    }
    provaText.value = ''
    dialog.close()
    besked.visa(`Ett meddelande kom in via ${kanalNamn(provaKanal.value)}`)
    efterÄndring(data.meddelande)
  })

  return { öppna }
}
