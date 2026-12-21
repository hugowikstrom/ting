import { api, jsonKropp, felmeddelande } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { skapaBesked } from '../kontor/besked.js'
import { bekräfta } from '../kontor/bekraftelse.js'
import { skapaPeerNät } from './peer.js'
import {
  kanVäljaHögtalare, läsEnhetsval, skapaEnhetsval, sparaEnhetsval, öppnaMedValdaEnheter,
} from './enheter.js'
import { skapaOmröstningar } from './omrostning.js'
import { BAKGRUNDER, EGEN_PREFIX, OSKÄRPOR, skapaBakgrundsmotor, ärEgen } from './bakgrundsmotor.js'
import { skapaEgnaBakgrunder } from './egnabakgrunder.js'

const lobby = document.querySelector('#lobby')
const rumVy = document.querySelector('#rum')
const lobbyRum = document.querySelector('#lobby-rum')
const lobbyRumNamn = document.querySelector('#lobby-rum-namn')
const lobbyNy = document.querySelector('#lobby-ny')
const lobbyFel = document.querySelector('#lobby-fel')
const lobbySenaste = document.querySelector('#lobby-senaste')
const rumKod = document.querySelector('#rum-kod')
const rumNamn = document.querySelector('#rum-namn')
const rumTitel = document.querySelector('#rum-titel')
const rumStatus = document.querySelector('#rum-status')
const rumTid = document.querySelector('#rum-tid')
const rumFel = document.querySelector('#rum-fel')
const videorutnat = document.querySelector('#videorutnat')
const deltagarlista = document.querySelector('#deltagarlista')
const deltagarantal = document.querySelector('#deltagarantal')
const chattlista = document.querySelector('#chattlista')
const chattform = document.querySelector('#chattform')
const chattfält = document.querySelector('#chattfalt')
const chattsektion = document.querySelector('#chattsektion')
const kopieraLank = document.querySelector('#kopiera-lank')
const visaChatt = document.querySelector('#visa-chatt')
const visaDeltagare = document.querySelector('#visa-deltagare')
const kontrollMikrofon = document.querySelector('#kontroll-mikrofon')
const kontrollKamera = document.querySelector('#kontroll-kamera')
const kontrollBakgrund = document.querySelector('#kontroll-bakgrund')
const kontrollSkarm = document.querySelector('#kontroll-skarm')
const kontrollHand = document.querySelector('#kontroll-hand')
const kontrollLamna = document.querySelector('#kontroll-lamna')
const rumPanel = document.querySelector('#rum-panel')
const medieVarning = document.querySelector('#medie-varning')
const medieForsok = document.querySelector('#medie-forsok')
const lobbyForhandsgranskning = document.querySelector('#lobby-forhandsgranskning')
const lobbyVideo = document.querySelector('#lobby-video')
const lobbyLjudnivaFyll = document.querySelector('#lobby-ljudniva-fyll')
const vantrumOverlay = document.querySelector('#vantrum-overlay')
const vantandeSektion = document.querySelector('#vantandesektion')
const vantandeAntal = document.querySelector('#vantandeantal')
const vantandeLista = document.querySelector('#vantandelista')
const chattBifogaKnapp = document.querySelector('#chatt-bifoga')
const bilagaDialog = document.querySelector('#chattbilagadialog')
const bilagaSokFält = document.querySelector('#chattbilagasok')
const bilagaLista = document.querySelector('#chattbilagalista')
const bakgrundval = document.querySelector('#bakgrundval')
const bakgrundStyrka = document.querySelector('#bakgrund-styrka')
const bakgrundLasRum = document.querySelector('#bakgrund-las-rum')
const bakgrundStatus = document.querySelector('#bakgrund-status')
const lobbyBakgrund = document.querySelector('#lobby-bakgrund')
const lobbyBakgrundStatus = document.querySelector('#lobby-bakgrund-status')
const bakgrundEgna = document.querySelector('#bakgrund-egna')
const bakgrundFil = document.querySelector('#bakgrund-fil')
const lobbyBakgrundEgna = document.querySelector('#lobby-bakgrund-egna')
const besked = skapaBesked(document.querySelector('#besked'))

function sättAktiv(el, på) {
  el?.classList.toggle('aktiv', Boolean(på))
  el?.setAttribute('aria-pressed', String(Boolean(på)))
}

// Ett unikt id per flik. sessionStorage kopieras när en flik dupliceras, och
// då skulle två deltagare få samma id och den ena kastas ut av servern.
const KLIENT = globalThis.crypto?.randomUUID?.() ??
  `${Date.now()}-${Math.random().toString(16).slice(2)}`

let anvandare = null
let rum = null
let es = null
let peerNät = null
let lokalStröm = null
let skarmStröm = null
let bakgrundStröm = null
let bakgrundPå = false
let kameraPå = true
let mikrofonPå = true
let skarmPå = false
let handUppe = false
let anslutenVid = null
let tidIntervall = null
const lokaltTystade = new Set()
let deltagare = []
let chatt = []
let lobbyStröm = null
let lobbyLjudCtx = null
let lobbyLjudAnalyser = null
let lobbyLjudRaf = null
let fokuseradId = null
let kvalitetIntervall = null
// Sant medan webbläsaren ännu inte svarat på frågan om kamera och mikrofon.
let medieVäntar = false
let strömFörsök = 0
let strömTimer = null
let talarvy = false
let talareId = null
let talarIntervall = null
const talarTider = new Map()
let egenLjudCtx = null
let egenLjudAnalyser = null
const enhetsval = läsEnhetsval()

try {
  talarvy = localStorage.getItem('ting-meet-vy') === 'talare'
} catch {
  talarvy = false
}

function harSpår(typ) {
  return Boolean(lokalStröm?.getTracks().some((spår) => spår.kind === typ && spår.readyState === 'live'))
}

// Det de andra ska få veta: en mikrofon eller kamera som inte finns är av.
function sänderMikrofon() {
  return mikrofonPå && (medieVäntar || harSpår('audio'))
}

function sänderKamera() {
  return kameraPå && (medieVäntar || harSpår('video'))
}

function egenStatus() {
  return { kamera: sänderKamera(), mikrofon: sänderMikrofon(), skarm: skarmPå, handUppe }
}

function uppdateraMedieknappar() {
  for (const [knapp, typ, på, namn] of [
    [kontrollMikrofon, 'audio', mikrofonPå, 'Mikrofon'],
    [kontrollKamera, 'video', kameraPå, 'Kamera'],
  ]) {
    const saknas = !rumVy.hidden && !medieVäntar && !harSpår(typ)
    sättAktiv(knapp, på && !saknas)
    knapp.classList.toggle('saknas', saknas)
    knapp.textContent = saknas ? `${namn} saknas` : namn
  }
}

function el(tagg, klass = '', text = '') {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text) nod.textContent = text
  return nod
}

function visaFel(rot, text) {
  rot.textContent = text
  rot.hidden = !text
}

function klockslag(iso) {
  return new Intl.DateTimeFormat('sv-SE', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

function uppdateraTid() {
  if (!anslutenVid) return
  const sek = Math.floor((Date.now() - anslutenVid) / 1000)
  const tim = Math.floor(sek / 3600)
  const min = String(Math.floor((sek % 3600) / 60)).padStart(2, '0')
  const rest = String(sek % 60).padStart(2, '0')
  rumTid.textContent = tim > 0 ? `${tim}:${min}:${rest}` : `${min}:${rest}`
  rumTid.hidden = false
}

function startaTid() {
  anslutenVid = Date.now()
  uppdateraTid()
  tidIntervall = setInterval(uppdateraTid, 1000)
}

function stoppaTid() {
  if (tidIntervall) clearInterval(tidIntervall)
  tidIntervall = null
  anslutenVid = null
  rumTid.hidden = true
  rumTid.textContent = ''
}

function säkerställTile(id, person = {}) {
  let tile = videorutnat.querySelector(`[data-klient="${CSS.escape(id)}"]`)
  if (tile) return tile
  tile = el('div', 'video-tile')
  tile.dataset.klient = id
  const video = document.createElement('video')
  video.autoplay = true
  video.dataset.dynamisk = '1'
  video.playsInline = true
  if (id === KLIENT) video.muted = true
  const initialer = el('span', 'video-initialer', person.initialer ?? '?')
  initialer.style.setProperty('--avatar-farg', person.farg ?? '#1a73e8')
  const namn = el('span', 'video-namn', id === KLIENT
    ? `Du (${anvandare?.namn ?? 'gäst'})`
    : person.namn ?? 'Deltagare')
  const medie = el('span', 'video-medie', id === KLIENT ? '' : 'Ansluter video…')
  const fäst = el('button', 'video-fast', 'Fäst')
  fäst.type = 'button'
  fäst.setAttribute('aria-pressed', 'false')
  tile.append(video, initialer, namn, medie, fäst)
  videorutnat.append(tile)
  if (id !== KLIENT) sättHögtalare(video)
  uppdateraFokusLayout()
  return tile
}

function sättVideo(id, ström) {
  const tile = säkerställTile(id)
  const video = tile.querySelector('video')
  video.srcObject = ström
  video.play().catch(() => {})
  const harVideo = Boolean(ström?.getVideoTracks().length)
  tile.classList.toggle('har-video', harVideo)
  if (id !== KLIENT) {
    const medie = tile.querySelector('.video-medie')
    if (!harVideo && !medie.textContent) medie.textContent = 'Ingen video'
  }
}

function uppdateraTile(id, person = {}) {
  const tile = säkerställTile(id, person)
  const video = tile.querySelector('video')
  if (id === KLIENT) person = { ...person, ...egenStatus() }
  const kameraAv = !person.skarm && person.kamera === false
  tile.classList.toggle('delar-skarm', Boolean(person.skarm))
  tile.classList.toggle('kamera-av', kameraAv)
  if (id === KLIENT) {
    tile.querySelector('.video-namn').textContent = `Du (${anvandare?.namn ?? 'gäst'})`
  } else if (person.namn) {
    tile.querySelector('.video-namn').textContent = person.namn
  }
  const initialer = tile.querySelector('.video-initialer')
  if (person.initialer) initialer.textContent = person.initialer
  if (person.farg) initialer.style.setProperty('--avatar-farg', person.farg)
  const medie = tile.querySelector('.video-medie')
  tile.dataset.medie = [
    person.mikrofon === false ? 'Mikrofon av' : '',
    person.skarm ? 'Delar skärm' : '',
  ].filter(Boolean).join(' · ')
  tile.dataset.delar = person.skarm ? '1' : ''
  tile.querySelector('.video-fast').setAttribute('aria-label',
    `Fäst ${id === KLIENT ? 'din egen bild' : person.namn ?? 'deltagaren'} som stor bild`)
  skrivMedierad(tile)
  if (kameraAv && video) video.classList.add('dold')
  else video?.classList.remove('dold')
  let handEl = tile.querySelector('.video-hand')
  if (person.handUppe) {
    if (!handEl) {
      handEl = el('span', 'video-hand')
      tile.append(handEl)
    }
    const plats = köplats(id)
    handEl.textContent = plats ? `✋ ${plats}` : '✋'
    handEl.title = plats ? `Handen uppe, plats ${plats} i talkön` : 'Handen uppe'
  } else {
    handEl?.remove()
  }
  if (id !== KLIENT && video) video.muted = lokaltTystade.has(id)
}

function taBortTile(id) {
  videorutnat.querySelector(`[data-klient="${CSS.escape(id)}"]`)?.remove()
  talarTider.delete(id)
  if (talareId === id) talareId = null
  if (fokuseradId === id) fokuseradId = null
  uppdateraFokusLayout()
}

// Texten nere till höger i rutan. "Talar" står i ord, så att ringen runt
// rutan inte är det enda som visar vem som pratar.
function skrivMedierad(tile) {
  const medie = tile.querySelector('.video-medie')
  const delar = [tile.classList.contains('talar') ? 'Talar' : '', tile.dataset.medie ?? ''].filter(Boolean)
  if (delar.length || tile.dataset.medie !== undefined) medie.textContent = delar.join(' · ')
}

// Plats i talkön: den som räckte upp handen först står först.
function talkö() {
  return deltagare
    .filter((post) => post.handUppe)
    .sort((a, b) => (a.handSedan ?? Infinity) - (b.handSedan ?? Infinity))
}

function köplats(id) {
  const kö = talkö()
  if (kö.length < 2) return 0
  return kö.findIndex((post) => post.id === id) + 1
}

// Stor bild: den fästa rutan om någon är fäst. I talarvyn annars den som
// delar skärm, därefter den som talade senast.
function storRuta() {
  if (fokuseradId) return fokuseradId
  if (!talarvy) return null
  const andra = deltagare.filter((post) => post.id !== KLIENT)
  const delar = deltagare.find((post) => post.skarm && post.id !== KLIENT) ?? (skarmPå ? { id: KLIENT } : null)
  if (delar) return delar.id
  if (talareId && deltagare.some((post) => post.id === talareId)) return talareId
  return andra[0]?.id ?? null
}

function uppdateraFokusLayout() {
  const stor = storRuta()
  const finns = Boolean(stor) && Boolean(videorutnat.querySelector(`[data-klient="${CSS.escape(stor)}"]`))
  videorutnat.classList.toggle('layout-fokus', finns)
  for (const tile of videorutnat.querySelectorAll('.video-tile')) {
    const id = tile.dataset.klient
    tile.classList.toggle('fokuserad', finns && id === stor)
    const knapp = tile.querySelector('.video-fast')
    if (!knapp) continue
    const fäst = id === fokuseradId
    knapp.setAttribute('aria-pressed', String(fäst))
    knapp.textContent = fäst ? 'Lossa' : 'Fäst'
  }
}

function fästRuta(id) {
  fokuseradId = fokuseradId === id ? null : id
  uppdateraFokusLayout()
}

videorutnat.addEventListener('click', (händelse) => {
  const tile = händelse.target.closest('.video-tile')
  if (!tile) return
  fästRuta(tile.dataset.klient)
  // Rutan flyttas i layouten; behåll fokus på dess knapp.
  if (händelse.target.closest('.video-fast')) tile.querySelector('.video-fast')?.focus()
})

const vyTalare = document.querySelector('#vy-talare')

function sättTalarvy(på) {
  talarvy = Boolean(på)
  sättAktiv(vyTalare, talarvy)
  try {
    localStorage.setItem('ting-meet-vy', talarvy ? 'talare' : 'rutnat')
  } catch {
    // Valet gäller ändå tills sidan stängs.
  }
  uppdateraFokusLayout()
}

vyTalare.addEventListener('click', () => {
  // En fäst ruta går före talarvyn. Att byta vy lossar den, annars ser
  // knappen ut att inte göra något.
  fokuseradId = null
  sättTalarvy(!talarvy)
})

// Vem talar: ljudnivån läses några gånger i sekunden. Den som hörs får en
// markering direkt; talarvyn byter först när någon annan talat en stund.
const TALTRÖSKEL = 0.02

function egenLjudnivå() {
  if (!egenLjudAnalyser || !sänderMikrofon()) return 0
  const data = new Uint8Array(egenLjudAnalyser.fftSize)
  egenLjudAnalyser.getByteTimeDomainData(data)
  let summa = 0
  for (const värde of data) summa += (värde - 128) ** 2
  return Math.sqrt(summa / data.length) / 128
}

function kopplaEgetLjud() {
  egenLjudCtx?.close().catch(() => {})
  egenLjudCtx = null
  egenLjudAnalyser = null
  const spår = lokalStröm?.getAudioTracks()[0]
  if (!spår) return
  try {
    egenLjudCtx = new (window.AudioContext ?? window.webkitAudioContext)()
    egenLjudAnalyser = egenLjudCtx.createAnalyser()
    egenLjudAnalyser.fftSize = 512
    egenLjudCtx.createMediaStreamSource(new MediaStream([spår])).connect(egenLjudAnalyser)
  } catch {
    egenLjudAnalyser = null
  }
}

let mäterTalare = false

async function mätTalare() {
  if (mäterTalare || !peerNät) return
  mäterTalare = true
  const nät = peerNät
  try {
    const nivåer = await Promise.all(deltagare.map(async (post) => {
      if (post.id === KLIENT) return [post.id, egenLjudnivå()]
      if (post.mikrofon === false) return [post.id, 0]
      return [post.id, await nät.ljudnivå(post.id) ?? 0]
    }))
    if (nät !== peerNät) return
    const nu = Date.now()
    let starkast = null
    let nivå = TALTRÖSKEL
    for (const [id, värde] of nivåer) {
      if (värde > TALTRÖSKEL) talarTider.set(id, nu)
      // En avstängd mikrofon ska inte se ut att tala medan markeringen klingar av.
      else if (deltagare.find((post) => post.id === id)?.mikrofon === false) talarTider.delete(id)
      // Den egna rösten ska inte flytta den stora bilden till en själv.
      if (id !== KLIENT && värde > nivå) {
        nivå = värde
        starkast = id
      }
    }
    for (const tile of videorutnat.querySelectorAll('.video-tile')) {
      const talar = nu - (talarTider.get(tile.dataset.klient) ?? 0) < 900
      if (tile.classList.contains('talar') !== talar) {
        tile.classList.toggle('talar', talar)
        skrivMedierad(tile)
      }
    }
    if (starkast && starkast !== talareId) {
      const tidigareTyst = nu - (talarTider.get(talareId) ?? 0) > 1200
      if (!talareId || tidigareTyst) {
        talareId = starkast
        if (talarvy && !fokuseradId) uppdateraFokusLayout()
      }
    }
  } finally {
    mäterTalare = false
  }
}

function startaTalarmätning() {
  stoppaTalarmätning()
  talarIntervall = setInterval(mätTalare, 300)
}

function stoppaTalarmätning() {
  if (talarIntervall) clearInterval(talarIntervall)
  talarIntervall = null
  talarTider.clear()
  talareId = null
  egenLjudCtx?.close().catch(() => {})
  egenLjudCtx = null
  egenLjudAnalyser = null
}

function ritaDeltagare() {
  deltagarantal.textContent = String(deltagare.length)
  deltagarlista.replaceChildren()
  // De som räckt upp handen står överst, i den ordning de bad om ordet.
  const kö = talkö()
  const ordnade = [...kö, ...deltagare.filter((post) => !post.handUppe)]
  for (const post of ordnade) {
    const rad = el('div', 'deltagare-rad')
    const avatar = el('span', 'deltagare-avatar', post.initialer ?? '?')
    avatar.style.setProperty('--avatar-farg', post.farg ?? '#1a73e8')
    const text = el('span', 'deltagare-text')
    const status = el('span', 'deltagare-status', [
      post.handUppe ? `✋ Handen uppe${kö.length > 1 ? `, plats ${kö.indexOf(post) + 1}` : ''}` : '',
      post.mikrofon === false ? 'Mikrofon av' : '',
      post.kamera === false ? 'Kamera av' : '',
      post.skarm ? 'Delar skärm' : '',
    ].filter(Boolean).join(' · ') || 'Ansluten')
    status.dataset.dynamisk = '1'
    text.append(
      el('span', 'deltagare-namn', post.id === KLIENT ? `${post.namn} (du)` : post.namn),
      status,
    )
    rad.append(avatar, text)
    if (post.id !== KLIENT) {
      const tyst = lokaltTystade.has(post.id)
      const tystaKnapp = el('button', 'deltagare-tysta', tyst ? 'Avtysta' : 'Tysta')
      tystaKnapp.type = 'button'
      tystaKnapp.classList.toggle('aktiv', tyst)
      tystaKnapp.title = tyst
        ? 'Sluta tysta den här deltagaren lokalt'
        : 'Tysta den här deltagaren bara för mig'
      tystaKnapp.addEventListener('click', () => {
        if (lokaltTystade.has(post.id)) lokaltTystade.delete(post.id)
        else lokaltTystade.add(post.id)
        ritaDeltagare()
      })
      rad.append(tystaKnapp)
    }
    deltagarlista.append(rad)
    uppdateraTile(post.id, post)
  }
  for (const tile of [...videorutnat.querySelectorAll('.video-tile')]) {
    const id = tile.dataset.klient
    if (id !== KLIENT && !deltagare.some((post) => post.id === id)) {
      peerNät?.stäng(id)
      taBortTile(id)
    }
  }
  uppdateraFokusLayout()
}

function ritaVäntande(lista) {
  if (!anvandare?.id || anvandare.id !== rum?.skapadAv) lista = []
  vantandeSektion.hidden = lista.length === 0
  vantandeAntal.textContent = String(lista.length)
  vantandeLista.replaceChildren()
  for (const post of lista) {
    const rad = el('div', 'deltagare-rad')
    const avatar = el('span', 'deltagare-avatar', post.initialer ?? '?')
    avatar.style.setProperty('--avatar-farg', post.farg ?? '#1a73e8')
    rad.append(avatar, el('span', 'deltagare-namn', post.namn))
    const släppInKnapp = el('button', 'knapp-liten', 'Släpp in')
    släppInKnapp.type = 'button'
    släppInKnapp.addEventListener('click', () => svaraVäntande(post.id, 'slapp-in'))
    const nekaKnapp = el('button', 'knapp-liten', 'Neka')
    nekaKnapp.type = 'button'
    nekaKnapp.addEventListener('click', () => svaraVäntande(post.id, 'neka'))
    rad.append(släppInKnapp, nekaKnapp)
    vantandeLista.append(rad)
  }
}

async function svaraVäntande(till, åtgärd) {
  if (!rum) return
  try {
    const { svar, data } = await api(`/api/moten/${rum.id}/${åtgärd}`, jsonKropp({ fran: KLIENT, till }, 'POST'))
    if (!svar.ok) besked.visa(felmeddelande(svar, data))
  } catch {
    besked.visa('Kunde inte svara. Kontrollera anslutningen.')
  }
}

const chattsök = document.querySelector('#chattsok')
const sparaChatt = document.querySelector('#spara-chatt')
let spararChatt = false

function synligaMeddelanden() {
  const fråga = chattsök.value.trim().toLocaleLowerCase('sv')
  return chatt.filter(post => [post.av?.namn, post.text, post.bilaga?.namn]
    .join(' ').toLocaleLowerCase('sv').includes(fråga))
}

function ritaChatt({ tillSlutet = false } = {}) {
  // Den som läser äldre meddelanden ska inte kastas längst ner av ett nytt.
  const vidSlutet = tillSlutet ||
    chattlista.scrollHeight - chattlista.scrollTop - chattlista.clientHeight < 40
  const läge = chattlista.scrollTop
  chattlista.replaceChildren()
  const poster = synligaMeddelanden()
  sparaChatt.disabled = spararChatt || !poster.length
  sparaChatt.textContent = `Spara som dokument (${poster.length})`
  if (!poster.length) chattlista.append(el('p', 'chatt-info',
    chatt.length ? 'Inga träffar' : 'Inga meddelanden ännu'))
  for (const post of poster) {
    const rad = el('div', 'chatt-meddelande')
    rad.append(
      el('span', 'chatt-namn', post.av?.namn ?? 'Deltagare'),
      el('span', 'chatt-tid', klockslag(post.tid)),
    )
    if (post.text) rad.append(el('p', 'chatt-text', post.text))
    if (post.bilaga) {
      const länk = document.createElement('a')
      länk.className = 'chatt-bilaga'
      länk.href = `/api/drive/objekt/${post.bilaga.id}/innehall`
      länk.target = '_blank'
      länk.rel = 'noopener'
      länk.textContent = `📎 ${post.bilaga.namn}`
      rad.append(länk)
    }
    chattlista.append(rad)
  }
  chattlista.scrollTop = vidSlutet ? chattlista.scrollHeight : läge
}

chattsök.addEventListener('input', () => ritaChatt({ tillSlutet: true }))

sparaChatt.addEventListener('click', async () => {
  const poster = synligaMeddelanden()
  if (!rum || !poster.length || spararChatt) return
  spararChatt = true
  sparaChatt.disabled = true
  const titel = `Mötesanteckningar ${new Date().toLocaleDateString('sv-SE')} · ${rum.namn}`
  const stycke = (text, stil = 'Normal') => ({ typ: 'stycke', stil, runs: [{ text }] })
  const block = [stycke(rum.namn, 'Rubrik1'), ...poster.map(post => {
    const tid = new Date(post.tid).toLocaleString('sv-SE')
    const av = post.av?.namn ?? 'Deltagare'
    const bilaga = post.bilaga ? `[Bilaga: ${post.bilaga.namn}]` : ''
    return stycke([`${tid} · ${av}`, post.text, bilaga].filter(Boolean).join(' – '))
  })]
  try {
    const { svar, data } = await api('/api/dokument', jsonKropp({ titel, block }, 'POST'))
    if (!svar.ok) besked.visa(felmeddelande(svar, data))
    else besked.visa('Mötesanteckningar sparade', {
      text: 'Öppna', kör: () => window.open('/dokument?id=' + encodeURIComponent(data.id), '_blank', 'noopener'),
    })
  } catch {
    besked.visa('Kunde inte bekräfta sparningen. Kontrollera Drive.')
  } finally {
    spararChatt = false
    sparaChatt.disabled = !synligaMeddelanden().length
  }
})

async function laddaSenaste() {
  const { svar, data } = await api('/api/moten')
  lobbySenaste.replaceChildren()
  if (!svar.ok) return
  const rum = data.moten ?? []
  if (!rum.length) return
  lobbySenaste.append(el('p', 'lobby-etikett', 'Senaste rum'))
  const sök = el('input', 'sokfalt')
  sök.type = 'search'
  sök.placeholder = 'Sök bland de 20 senaste rummen'
  sök.setAttribute('aria-label', sök.placeholder)
  const tomt = el('p', 'lobby-under', 'Inga rum matchar sökningen.')
  tomt.setAttribute('role', 'status')
  lobbySenaste.append(sök, tomt)
  const knappar = rum.map(post => {
    const knapp = el('button', 'senaste-rad')
    knapp.type = 'button'
    knapp.append(
      el('span', 'senaste-namn', post.namn),
      el('span', 'senaste-meta', `${post.aktiva ?? 0} anslutna`),
    )
    knapp.addEventListener('click', lobbyVal(() => laddaRum(post.id)))
    return knapp
  })
  const lista = el('div')
  lobbySenaste.append(lista)
  function filtrera() {
    const ord = sök.value.trim().normalize().toLowerCase()
    const valda = ord ? knappar.filter((_, i) => rum[i].namn.normalize().toLowerCase().includes(ord))
      : knappar.slice(0, 5)
    tomt.hidden = valda.length > 0
    lista.replaceChildren(...valda)
  }
  sök.addEventListener('input', filtrera)
  filtrera()
}

async function laddaRum(id) {
  visaFel(lobbyFel, '')
  const { svar, data } = await api(`/api/moten/${id}`)
  if (!svar.ok) {
    visaFel(lobbyFel, felmeddelande(svar, data))
    return null
  }
  rum = data.rum
  lobbyRum.hidden = false
  lobbyNy.hidden = true
  lobbyRumNamn.textContent = rum.namn
  rumKod.value = id
  const url = new URL(window.location.href)
  url.searchParams.set('rum', id)
  window.history.replaceState(null, '', url)
  return rum
}

async function gåMed() {
  if (!rum || !rumVy.hidden) return
  visaFel(lobbyFel, '')
  lobby.hidden = true
  medieVäntar = !lobbyStröm
  if (lobbyStröm) {
    // Förhandsgranskningen i lobbyn lyckades redan - återanvänd strömmen
    // istället för att be om kamera/mikrofon en gång till.
    lokalStröm = lobbyStröm
    lobbyStröm = null
    stoppaLobbyMätare()
    for (const spår of lokalStröm.getAudioTracks()) spår.enabled = mikrofonPå
    for (const spår of lokalStröm.getVideoTracks()) {
      spår.enabled = kameraPå
      // Förhandsvisningen är liten; mötet får kamerans bättre upplösning.
      spår.applyConstraints({ width: { ideal: 1280 }, height: { ideal: 720 } }).catch(() => {})
    }
    bevakaSpår(lokalStröm)
  }
  rumVy.hidden = false
  uppdateraMedieknappar()
  sättTalarvy(talarvy)
  rumTitel.textContent = rum.namn
  rumStatus.textContent = 'Ansluter…'
  visaFel(rumFel, '')
  kontrollTystaAlla.hidden = !anvandare?.id || anvandare.id !== rum.skapadAv

  // Kamera-/mikrofonbehörigheten kan vänta obesvarad länge (eller nekas) -
  // peer-anslutningen, chatten och deltagarlistan ska fungera oavsett, så
  // startaMedia() körs INTE i vägen för resten av anslutningsflödet.
  peerNät = skapaPeerNät({
    egenId: KLIENT,
    påSignal: (till, typ, data) => {
      fetch(`/api/moten/${rum.id}/signal`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fran: KLIENT, till, typ, data }),
      }).catch(() => {})
    },
    påFjärrström: (id, ström) => sättVideo(id, ström),
    påFjärrBort: (id) => taBortTile(id),
    påStatus: (id, status) => {
      const tile = videorutnat.querySelector(`[data-klient="${CSS.escape(id)}"]`)
      if (status === 'failed') {
        rumStatus.textContent = 'Videoanslutningen misslyckades'
        if (tile) tile.querySelector('.video-medie').textContent = 'Video når inte fram'
        visaFel(rumFel, 'Video når inte fram mellan nätverken. Prova samma nätverk eller en TURN-server; chatt och deltagarlista fungerar ändå.')
      } else if (status === 'connected') {
        if (rumFel.textContent.includes('TURN-server')) visaFel(rumFel, '')
        if (tile && !tile.classList.contains('har-video')) {
          tile.querySelector('.video-medie').textContent = 'Ansluter video…'
        }
      }
    },
  })

  säkerställTile(KLIENT, {
    namn: anvandare?.namn,
    initialer: anvandare?.initialer,
    farg: anvandare?.farg,
    kamera: kameraPå,
    mikrofon: mikrofonPå,
  })
  uppdateraTile(KLIENT)

  strömFörsök = 0
  öppnaStröm()
  startaTid()
  startaKvalitetspolling()
  startaTalarmätning()

  if (medieVäntar) {
    const nät = peerNät
    await startaMedia()
    if (peerNät !== nät) return
    medieVäntar = false
    // Nu är det känt om kameran och mikrofonen finns.
    skickaMedia()
  } else {
    medieVarning.hidden = true
    visaFel(rumFel, '')
  }
  await anslutLokalVideo()
  if (rumVy.hidden) return
  kopplaEgetLjud()
  uppdateraMedieknappar()
  uppdateraTile(KLIENT)
  uppdateraRumsenheter()
}

function öppnaStröm() {
  es?.close()
  clearTimeout(strömTimer)
  const ström = new EventSource(`/api/moten/${rum.id}/strom?klient=${KLIENT}` +
    `&kamera=${sänderKamera() ? 1 : 0}&mikrofon=${sänderMikrofon() ? 1 : 0}`)
  es = ström
  es.onopen = () => {
    strömFörsök = 0
    rumStatus.textContent = 'Uppkopplad'
    if (rumFel.textContent.includes('Anslutningen till mötet')) visaFel(rumFel, '')
  }
  es.onerror = () => {
    if (es !== ström) return
    peerNät?.stängAlla()
    rumStatus.textContent = 'Återansluter…'
    // Vid ett nätavbrott försöker webbläsaren själv igen. Svarar servern
    // med ett fel (omstart, utloggning, mellanhand) ger den upp för gott,
    // och då måste sidan öppna en ny ström.
    if (ström.readyState !== EventSource.CLOSED) return
    clearTimeout(strömTimer)
    const väntan = Math.min(15_000, 1000 * 2 ** strömFörsök)
    strömFörsök++
    strömTimer = setTimeout(() => återöppnaStröm(ström), väntan)
  }
  es.addEventListener('valkommen', (händelse) => {
    const data = JSON.parse(händelse.data)
    deltagare = data.deltagare ?? []
    chatt = data.chatt ?? []
    vantrumOverlay.hidden = true
    rumVy.classList.remove('vantar')
    if (handUppe || skarmPå || deltagare.some(p => p.id === KLIENT &&
        (p.mikrofon !== sänderMikrofon() || p.kamera !== sänderKamera()))) skickaMedia()
    ritaDeltagare()
    ritaChatt({ tillSlutet: true })
    omröstningar.ersätt(data.omrostningar ?? [])
    ritaVäntande(data.vantande ?? [])
    for (const post of deltagare) {
      if (post.id !== KLIENT) peerNät.anslut(post.id)
    }
  })
  es.addEventListener('vantar', () => {
    rumStatus.textContent = 'Väntar på att bli insläppt…'
    vantrumOverlay.hidden = false
    // Det som kräver att man är med i mötet döljs tills man släppts in.
    rumVy.classList.add('vantar')
  })
  es.addEventListener('insläppt', (händelse) => {
    vantrumOverlay.hidden = true
    rumVy.classList.remove('vantar')
    rumStatus.textContent = 'Uppkopplad'
    // Valen kan ha ändrats under väntan innan servern tog emot mediestatus.
    skickaMedia()
    const data = JSON.parse(händelse.data)
    deltagare = data.deltagare ?? []
    // Den som väntat har inte fått något av det som hänt i rummet.
    if (Array.isArray(data.chatt)) {
      chatt = data.chatt
      ritaChatt({ tillSlutet: true })
    }
    omröstningar.ersätt(data.omrostningar ?? [])
    ritaDeltagare()
    for (const post of deltagare) {
      if (post.id !== KLIENT) peerNät.anslut(post.id)
    }
  })
  es.addEventListener('omrostning', (händelse) => {
    const { omrostning } = JSON.parse(händelse.data)
    const ny = omröstningar.uppdatera(omrostning)
    if (ny && !omrostning.avslutad && omrostningssektion.hidden) {
      besked.visa(`Ny omröstning: ${omrostning.fraga}`, { text: 'Visa', kör: () => visaOmröstningar(true) })
    }
  })
  es.addEventListener('nekad', async () => {
    vantrumOverlay.hidden = true
    besked.visa('Mötesvärden nekade dig tillträde.')
    await lämna()
  })
  es.addEventListener('vantande', (händelse) => {
    const data = JSON.parse(händelse.data)
    ritaVäntande(data.vantande ?? [])
  })
  es.addEventListener('deltagare', (händelse) => {
    const data = JSON.parse(händelse.data)
    deltagare = data.deltagare ?? []
    ritaDeltagare()
    // Vid samtidig anslutning kan båda ha fått en välkomst utan den andra.
    // Det lägre klient-id:t tar initiativet; det högre väntar på erbjudandet.
    for (const post of deltagare) {
      if (post.id !== KLIENT && KLIENT < post.id) peerNät.anslut(post.id)
    }
  })
  es.addEventListener('signal', (händelse) => {
    const data = JSON.parse(händelse.data)
    peerNät.hanteraSignal(data.fran, data.typ, data.data)
  })
  es.addEventListener('chatt', (händelse) => {
    const data = JSON.parse(händelse.data)
    chatt.push(data.meddelande)
    if (chatt.length > 200) chatt.shift()
    ritaChatt({ tillSlutet: data.meddelande.av?.id === anvandare?.id })
  })
  es.addEventListener('reaktion', (händelse) => {
    const data = JSON.parse(händelse.data)
    if (data.fran !== KLIENT) visaReaktion(data.fran, data.emoji)
  })
  es.addEventListener('tystaAlla', async () => {
    if (!mikrofonPå) return
    mikrofonPå = false
    for (const spår of lokalStröm?.getAudioTracks() ?? []) spår.enabled = false
    uppdateraMedieknappar()
    uppdateraTile(KLIENT)
    besked.visa('Mötesvärden stängde av din mikrofon')
    await skickaMedia()
  })
}

async function återöppnaStröm(gammal) {
  if (es !== gammal || !rum) return
  try {
    const { svar } = await api('/api/autentisering/jag')
    if (es !== gammal || !rum) return
    if (svar.status === 401) {
      rumStatus.textContent = 'Utloggad'
      visaFel(rumFel, 'Du har loggats ut. Logga in igen i en ny flik och välj sedan Försök igen här, eller ladda om sidan.')
      visaÅteranslut()
      return
    }
  } catch {
    // Nätet är nere: försök öppna strömmen ändå, den provar igen själv.
  }
  if (strömFörsök > 3) {
    visaFel(rumFel, 'Anslutningen till mötet är bruten. Nya försök görs automatiskt.')
  }
  öppnaStröm()
}

// Efter en utloggning görs inga fler automatiska försök. Knappen låter
// användaren prova igen när hen har loggat in.
function visaÅteranslut() {
  if (rumFel.querySelector('button')) return
  const knapp = el('button', 'knapp-liten', 'Försök igen')
  knapp.type = 'button'
  knapp.id = 'strom-forsok'
  knapp.addEventListener('click', () => {
    visaFel(rumFel, '')
    strömFörsök = 0
    if (rum) öppnaStröm()
  })
  rumFel.append(' ', knapp)
}

const LJUDBEGRÄNSNINGAR = {
  echoCancellation: { ideal: true },
  noiseSuppression: { ideal: true },
  autoGainControl: { ideal: true },
  voiceIsolation: { ideal: true },
  channelCount: { ideal: 1 },
  sampleRate: { ideal: 48000 },
}

async function startaMedia() {
  const nät = peerNät
  let ström
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('mediaDevices saknas')
    }
    try {
      ström = await öppnaMedValdaEnheter(enhetsval, {
        audio: LJUDBEGRÄNSNINGAR,
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      })
    } catch (fel) {
      if (peerNät !== nät) return false
      // En del webbläsare avvisar voiceIsolation eller sampleRate. Faller
      // tillbaka till enkla men fortfarande ekodämpade/ljudreducerade spår.
      if (fel?.name !== 'OverconstrainedError' && fel?.name !== 'TypeError') throw fel
      ström = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: true,
      })
    }
    if (peerNät !== nät) {
      ström.getTracks().forEach((spår) => spår.stop())
      return false
    }
    lokalStröm = ström
    for (const spår of lokalStröm.getAudioTracks()) spår.enabled = mikrofonPå
    for (const spår of lokalStröm.getVideoTracks()) spår.enabled = kameraPå
    bevakaSpår(lokalStröm)
    medieVarning.hidden = true
    visaFel(rumFel, '')
    return true
  } catch (fel) {
    if (peerNät !== nät) return false
    lokalStröm = new MediaStream()
    medieVarning.hidden = false
    visaFel(rumFel, `Kameran och mikrofonen kunde inte öppnas (${fel?.name ?? 'fel'}). Du kan delta med chatt och skärmdelning.`)
    return false
  }
}

// Förhandsgranskning i lobbyn: kamera/ljud testas INNAN man går med, så att
// en nekad/obesvarad behörighetsprompt upptäcks tidigt. Strömmen återanvänds
// vid faktisk anslutning (ingen ny getUserMedia-prompt) om den lyckades.
async function startaLobbyFörhandsgranskning() {
  if (lobbyStröm || !navigator.mediaDevices?.getUserMedia) return
  try {
    const ström = await öppnaMedValdaEnheter(enhetsval, {
      audio: LJUDBEGRÄNSNINGAR,
      video: { width: { ideal: 640 }, height: { ideal: 360 } },
    })
    if (lobby.hidden || lobbyStröm) {
      ström.getTracks().forEach((spår) => spår.stop())
      return
    }
    lobbyStröm = ström
    uppdateraFörhandsvisning()
    lobbyEnheter.uppdatera(aktivaEnheter(lobbyStröm))
  } catch {
    return // Tyst - det riktiga felet visas först när man faktiskt går med.
  }
  lobbyForhandsgranskning.hidden = false
  lobbyVideo.srcObject = lobbyStröm
  lobbyVideo.play().catch(() => {})
  lobbyBakgrund.hidden = false
  uppdateraLobbyBakgrund()
  try {
    lobbyLjudCtx = new (window.AudioContext ?? window.webkitAudioContext)()
    const källa = lobbyLjudCtx.createMediaStreamSource(lobbyStröm)
    lobbyLjudAnalyser = lobbyLjudCtx.createAnalyser()
    lobbyLjudAnalyser.fftSize = 512
    källa.connect(lobbyLjudAnalyser)
    const data = new Uint8Array(lobbyLjudAnalyser.frequencyBinCount)
    const rita = () => {
      lobbyLjudAnalyser.getByteTimeDomainData(data)
      let summa = 0
      for (const värde of data) {
        const avvikelse = värde - 128
        summa += avvikelse * avvikelse
      }
      const rms = Math.sqrt(summa / data.length) / 128
      lobbyLjudnivaFyll.style.width = `${Math.min(100, rms * 220)}%`
      lobbyLjudRaf = requestAnimationFrame(rita)
    }
    rita()
  } catch {
    // Ljudnivåmätaren är bara kosmetisk - förhandsgranskningen funkar utan den.
  }
}

function stoppaLobbyMätare() {
  lobbyBakgrund.hidden = true
  if (lobbyLjudRaf) cancelAnimationFrame(lobbyLjudRaf)
  lobbyLjudRaf = null
  lobbyLjudCtx?.close().catch(() => {})
  lobbyLjudCtx = null
  lobbyLjudAnalyser = null
  lobbyVideo.srcObject = null
  lobbyForhandsgranskning.hidden = true
}

// Nätverkskvalitet per deltagare (RTT + paketförlust), uppdaterad var 3:e
// sekund medan man är ansluten.
function startaKvalitetspolling() {
  stoppaKvalitetspolling()
  kvalitetIntervall = setInterval(async () => {
    if (!peerNät) return
    for (const post of deltagare) {
      if (post.id === KLIENT) continue
      const stat = await peerNät.statistikFör(post.id)
      uppdateraKvalitetsbadge(post.id, stat)
    }
  }, 3000)
}

function stoppaKvalitetspolling() {
  if (kvalitetIntervall) clearInterval(kvalitetIntervall)
  kvalitetIntervall = null
}

function uppdateraKvalitetsbadge(id, stat) {
  const tile = videorutnat.querySelector(`[data-klient="${CSS.escape(id)}"]`)
  if (!tile) return
  let badge = tile.querySelector('.video-kvalitet')
  if (!badge) {
    badge = el('span', 'video-kvalitet')
    tile.append(badge)
  }
  if (!stat) {
    badge.className = 'video-kvalitet'
    badge.title = ''
    return
  }
  const { rtt, förlust } = stat
  let nivå = 'bra'
  if ((rtt != null && rtt > 400) || (förlust != null && förlust > 0.08)) nivå = 'dalig'
  else if ((rtt != null && rtt > 150) || (förlust != null && förlust > 0.02)) nivå = 'ok'
  badge.className = `video-kvalitet kvalitet-${nivå}`
  badge.title = [
    rtt != null ? `Fördröjning ${Math.round(rtt)} ms` : '',
    förlust != null ? `Paketförlust ${(förlust * 100).toFixed(1)} %` : '',
  ].filter(Boolean).join(' · ')
}

medieForsok.addEventListener('click', async () => {
  medieForsok.disabled = true
  try {
    const ok = await startaMedia()
    if (ok && rum && peerNät) {
      await anslutLokalVideo()
      if (!peerNät) return
      kopplaEgetLjud()
      uppdateraMedieknappar()
      uppdateraTile(KLIENT)
      uppdateraRumsenheter()
      await skickaMedia()
    }
  } finally {
    medieForsok.disabled = false
  }
})

async function skickaMedia() {
  if (!rum) return
  fetch(`/api/moten/${rum.id}/media`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      fran: KLIENT,
      ...egenStatus(),
    }),
  }).catch(() => {})
}

const lobbyMikrofon = document.querySelector('#lobby-mikrofon')
const lobbyKamera = document.querySelector('#lobby-kamera')

function uppdateraFörhandsvisning() {
  for (const spår of lobbyStröm?.getAudioTracks() ?? []) spår.enabled = mikrofonPå
  for (const spår of lobbyStröm?.getVideoTracks() ?? []) spår.enabled = kameraPå
  if (bakgrundsmotor.spår) bakgrundsmotor.spår.enabled = kameraPå
}

lobbyMikrofon.addEventListener('change', () => {
  mikrofonPå = lobbyMikrofon.checked
  uppdateraFörhandsvisning()
})
lobbyKamera.addEventListener('change', () => {
  kameraPå = lobbyKamera.checked
  uppdateraFörhandsvisning()
})

document.addEventListener('keydown', (event) => {
  if (rumVy.hidden || event.defaultPrevented || event.isComposing ||
      !(event.ctrlKey || event.metaKey) || event.altKey ||
      document.querySelector('dialog[open]')) return
  const knappar = event.shiftKey ? { KeyH: kontrollHand } : { KeyD: kontrollMikrofon, KeyE: kontrollKamera }
  const knapp = knappar[event.code]
  if (!knapp) return
  event.preventDefault()
  if (!event.repeat) knapp.click()
})

kontrollMikrofon.addEventListener('click', async () => {
  if (kontrollMikrofon.classList.contains('saknas')) {
    medieForsok.click()
    return
  }
  mikrofonPå = !mikrofonPå
  for (const spår of lokalStröm?.getAudioTracks() ?? []) spår.enabled = mikrofonPå
  uppdateraMedieknappar()
  uppdateraTile(KLIENT)
  await skickaMedia()
})

kontrollKamera.addEventListener('click', async () => {
  if (kontrollKamera.classList.contains('saknas')) {
    medieForsok.click()
    return
  }
  kameraPå = !kameraPå
  for (const spår of lokalStröm?.getVideoTracks() ?? []) spår.enabled = kameraPå
  for (const spår of bakgrundStröm?.getVideoTracks() ?? []) spår.enabled = kameraPå
  uppdateraMedieknappar()
  uppdateraTile(KLIENT)
  await skickaMedia()
})

// Bakgrundseffekter. Urskiljningen och ritandet bor i bakgrundsmotorn; här
// finns valen, minnet av dem och kopplingen till mötets videospår.
const BAKGRUNDSNYCKEL = 'ting-meet-bakgrund'
let bakgrundLäge = 'av'
let bakgrundOskärpa = 'mellan'
let bakgrundsläget = null

function läsBakgrundsval() {
  try {
    const sparat = JSON.parse(localStorage.getItem(BAKGRUNDSNYCKEL) ?? '{}')
    if (BAKGRUNDER.some((b) => b.id === sparat.läge) || ärEgen(sparat.läge)) {
      bakgrundLäge = sparat.läge
    }
    if (OSKÄRPOR.some((o) => o.id === sparat.oskärpa)) bakgrundOskärpa = sparat.oskärpa
  } catch {
    // Lagringen kan vara spärrad. Då gäller standardvalet den här gången.
  }
}

function sparaBakgrundsval() {
  try {
    localStorage.setItem(BAKGRUNDSNYCKEL,
      JSON.stringify({ läge: bakgrundLäge, oskärpa: bakgrundOskärpa }))
  } catch {
    // Går inte att spara - valet gäller ändå i det här mötet.
  }
}

const glömRumKnapp = document.querySelector('#bakgrund-glom-rum')
glömRumKnapp.addEventListener('click', () => {
  bakgrundsmotor.glömRum()
  bakgrundLasRum.focus()
  besked.visa('Rumsbilden är borttagen.')
})

const bakgrundsmotor = skapaBakgrundsmotor({
  påAvbrott: (text) => {
    bakgrundLäge = 'av'
    ritaBakgrundsval()
    if (lobbyStröm) {
      lobbyVideo.srcObject = lobbyStröm
      lobbyBakgrundStatus.textContent = text
    } else {
      rumStatus.textContent = text
      stoppaBakgrund()
    }
    besked.visa(text)
  },
  påBesked: (text) => besked.visa(text),
  påTillstånd: (info) => {
    bakgrundsläget = info
    ritaBakgrundsval()
  },
})

const BAKGRUNDSBESKED = {
  startar: 'Läser in rummet…',
  osäker: 'Hittar dig inte - rör dig gärna lite.',
  igång: 'Bakgrunden är urskild.',
}

function bakgrundstext() {
  if (bakgrundLäge === 'av') return ''
  if (bakgrundsläget?.plattform) return 'Webbläsaren suddar bakgrunden själv.'
  if (!bakgrundsläget) return BAKGRUNDSBESKED.startar
  const grund = BAKGRUNDSBESKED[bakgrundsläget.tillstånd] ?? ''
  if (bakgrundsläget.tillstånd === 'igång' && bakgrundsläget.rumLäst) {
    return 'Rummet är inläst.'
  }
  return grund
}

// Egna bakgrunder. Bilderna ligger hos servern i användarens eget utrymme;
// här finns bara listan över dem, så att knapparna går att rita.
const egnaBakgrunder = skapaEgnaBakgrunder()

// En knapp per egen bakgrund, med en liten förhandsbild och ett kryss för att
// ta bort. Samma uppsättning ritas i mötet och i lobbyn, men med olika
// data-attribut, eftersom de två lyssnarna skiljer på dem.
// ritaBakgrundsval kallas varje mätperiod, så knapparna får bara byggas om
// när listan faktiskt har ändrat sig. Annars skulle miniatyrerna hämtas om
// gång på gång och tangentbordsfokus hoppa ur panelen.
const ritadeEgna = new WeakMap()

function ritaEgnaKnappar(behållare, attribut) {
  if (!behållare) return
  const lista = egnaBakgrunder.lista
  const avtryck = lista.map((b) => b.id + ':' + b.namn).join('|')
  behållare.hidden = lista.length === 0
  if (ritadeEgna.get(behållare) === avtryck) return
  ritadeEgna.set(behållare, avtryck)
  if (!lista.length) {
    behållare.replaceChildren()
    return
  }
  const nya = []
  for (const bild of lista) {
    const läge = EGEN_PREFIX + bild.id
    const grupp = document.createElement('span')
    grupp.className = 'bakgrund-egen'

    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.dataset[attribut] = läge
    knapp.setAttribute('aria-pressed', 'false')
    const miniatyr = document.createElement('img')
    miniatyr.src = '/api/meet/bakgrunder/' + encodeURIComponent(bild.id)
    miniatyr.alt = ''
    miniatyr.loading = 'lazy'
    knapp.append(miniatyr, document.createTextNode(bild.namn))
    grupp.append(knapp)

    const bort = document.createElement('button')
    bort.type = 'button'
    bort.className = 'bakgrund-egen-bort'
    bort.dataset.taBort = bild.id
    bort.title = `Ta bort ${bild.namn}`
    bort.setAttribute('aria-label', `Ta bort ${bild.namn}`)
    bort.textContent = '\u00d7'
    grupp.append(bort)

    nya.push(grupp)
  }
  behållare.replaceChildren(...nya)
}

async function laddaEgnaBakgrunder({ tvinga = false } = {}) {
  await egnaBakgrunder.hämta({ tvinga })
  ritaBakgrundsval()
}

// Tar bort en egen bakgrund. Används den just nu faller läget tillbaka på
// ingen bakgrund, så att rutan inte blir stående tom.
async function taBortEgen(id) {
  const läge = EGEN_PREFIX + id
  try {
    await egnaBakgrunder.taBort(id)
  } catch (orsak) {
    besked.visa(orsak.message)
    return
  }
  bakgrundsmotor.glömBild(läge)
  besked.visa('Bakgrunden är borttagen.')
  if (bakgrundLäge === läge) await väljBakgrund('av')
  else ritaBakgrundsval()
}

async function laddaUppEgen(fil) {
  if (!fil) return
  let post
  try {
    post = await egnaBakgrunder.laddaUpp(fil)
  } catch (orsak) {
    besked.visa(orsak.message)
    return
  }
  besked.visa(`${post.namn} är sparad som egen bakgrund.`)
  await väljBakgrund(EGEN_PREFIX + post.id)
}

function ritaBakgrundsval() {
  const text = bakgrundstext()
  if (bakgrundStatus) bakgrundStatus.textContent = text
  if (lobbyBakgrundStatus) lobbyBakgrundStatus.textContent = text
  // Knapparna först, markeringen sedan: looparna nedan ska träffa även de
  // egna bakgrundernas knappar.
  ritaEgnaKnappar(bakgrundEgna, 'bakgrund')
  ritaEgnaKnappar(lobbyBakgrundEgna, 'lobbybakgrund')
  for (const knapp of bakgrundval.querySelectorAll('[data-bakgrund]')) {
    knapp.setAttribute('aria-pressed', String(knapp.dataset.bakgrund === bakgrundLäge))
  }
  for (const knapp of lobbyBakgrund.querySelectorAll('[data-lobbybakgrund]')) {
    knapp.setAttribute('aria-pressed', String(knapp.dataset.lobbybakgrund === bakgrundLäge))
  }
  for (const knapp of bakgrundval.querySelectorAll('[data-oskarpa]')) {
    knapp.setAttribute('aria-pressed', String(knapp.dataset.oskarpa === bakgrundOskärpa))
  }
  bakgrundStyrka.hidden = bakgrundLäge !== 'oskarp' || Boolean(bakgrundsläget?.plattform)
  bakgrundLasRum.hidden = bakgrundLäge === 'av' || Boolean(bakgrundsläget?.plattform)
  glömRumKnapp.hidden = bakgrundLasRum.hidden || !bakgrundsläget?.rumLäst || Boolean(rumNedräkning)
  if (!rumNedräkning) {
    bakgrundLasRum.textContent = bakgrundsläget?.rumLäst ? 'Läs in rummet igen' : 'Läs in rummet'
  }
  kontrollBakgrund.classList.toggle('aktiv', bakgrundLäge !== 'av')
}

// Inläsning av rummet: användaren får några sekunder på sig att kliva ur
// bild, sedan sparas bilden av det tomma rummet. Därefter blir urskiljningen
// betydligt säkrare, även för den som sitter blick stilla.
let rumNedräkning = null

function läsInRummet() {
  if (rumNedräkning) return
  glömRumKnapp.hidden = true
  let kvar = 3
  bakgrundLasRum.textContent = `Kliv ur bild… ${kvar}`
  rumNedräkning = setInterval(() => {
    kvar--
    if (kvar > 0) {
      bakgrundLasRum.textContent = `Kliv ur bild… ${kvar}`
      return
    }
    clearInterval(rumNedräkning)
    rumNedräkning = null
    besked.visa(bakgrundsmotor.lärRum()
      ? 'Rummet lästes in. Kliv tillbaka i bild.'
      : 'Rummet kunde inte läsas in just nu.')
    ritaBakgrundsval()
  }, 1000)
}

async function anslutLokalVideo() {
  // Lägg aldrig till den råa kameran först när en effekt redan valts i lobbyn.
  if (bakgrundLäge !== 'av' && lokalStröm.getVideoTracks().length) {
    peerNät.sättLokalStröm(new MediaStream(lokalStröm.getAudioTracks()))
    await startaBakgrund(bakgrundLäge)
  } else {
    peerNät.sättLokalStröm(lokalStröm)
    sättVideo(KLIENT, lokalStröm)
  }
}

async function startaBakgrund(läge = 'oskarp') {
  const kameraSpår = lokalStröm?.getVideoTracks()[0]
  if (!kameraSpår) {
    visaFel(rumFel, 'Bakgrundseffekter kräver en kamera som fungerar.')
    return
  }
  if (skarmPå) return stoppaSkarm()
  const nät = peerNät
  const utspår = await bakgrundsmotor.starta(kameraSpår, { läge, oskärpa: bakgrundOskärpa })
  if (nät !== peerNät) return
  bakgrundLäge = bakgrundsmotor.läge
  bakgrundPå = bakgrundLäge !== 'av'
  if (utspår && utspår !== kameraSpår) {
    if (bakgrundStröm?.getVideoTracks()[0] === utspår) return
    bakgrundStröm = new MediaStream([utspår])
    utspår.enabled = kameraPå
    await peerNät?.bytVideosspår(utspår)
    sättVideo(KLIENT, bakgrundStröm)
  } else {
    bakgrundStröm = null
    await peerNät?.bytVideosspår(kameraSpår)
    if (lokalStröm) sättVideo(KLIENT, lokalStröm)
  }
  ritaBakgrundsval()
  uppdateraTile(KLIENT)
}

// Stänger av ritandet utan att glömma vad användaren har valt: valet ska
// gälla nästa gång hen går med i ett möte.
async function stoppaBakgrund({ återställ = true } = {}) {
  clearInterval(rumNedräkning)
  rumNedräkning = null
  if (!bakgrundPå) return
  bakgrundPå = false
  await bakgrundsmotor.stoppa()
  bakgrundStröm = null
  if (!återställ) return
  const kameraSpår = lokalStröm?.getVideoTracks()[0] ?? null
  await peerNät?.bytVideosspår(kameraSpår)
  if (lokalStröm && kameraSpår) sättVideo(KLIENT, lokalStröm)
  uppdateraTile(KLIENT)
}

// Användarens eget val, från lobbyn eller från mötet.
async function väljBakgrund(läge) {
  if (rumStatus.textContent.includes('utan effekt')) rumStatus.textContent = 'Uppkopplad'
  bakgrundLäge = läge
  sparaBakgrundsval()
  kontrollBakgrund.disabled = true
  try {
    if (!rumVy.hidden) {
      if (läge === 'av') await stoppaBakgrund()
      else await startaBakgrund(läge)
    } else {
      await uppdateraLobbyBakgrund()
    }
  } finally {
    kontrollBakgrund.disabled = false
  }
  ritaBakgrundsval()
}

// Förhandsvisningen i lobbyn ska visa samma bakgrund som mötet kommer att
// skicka, så att valet går att se innan man ansluter.
async function uppdateraLobbyBakgrund() {
  const kameraSpår = lobbyStröm?.getVideoTracks()[0]
  lobbyBakgrund.hidden = !lobbyStröm
  if (!kameraSpår) return
  if (bakgrundLäge === 'av') {
    await bakgrundsmotor.stoppa()
    lobbyVideo.srcObject = lobbyStröm
    ritaBakgrundsval()
    return
  }
  const utspår = await bakgrundsmotor.starta(kameraSpår, {
    läge: bakgrundLäge,
    oskärpa: bakgrundOskärpa,
  })
  if (lobby.hidden) return
  if (utspår) utspår.enabled = kameraPå
  if (lobbyVideo.srcObject?.getVideoTracks()[0] === utspår) return
  lobbyVideo.srcObject = utspår && utspår !== kameraSpår
    ? new MediaStream([utspår])
    : lobbyStröm
  lobbyVideo.play().catch(() => {})
  ritaBakgrundsval()
}

function stängVal(panel, återgå = false) {
  panel.hidden = true
  const knapp = panel.previousElementSibling
  knapp.setAttribute('aria-expanded', 'false')
  if (återgå) knapp.focus()
}

for (const panel of document.querySelectorAll('.kontroll-popover')) {
  const knapp = panel.previousElementSibling
  const val = () => [...panel.querySelectorAll('button:enabled')].filter(el => el.getClientRects().length)
  knapp.addEventListener('click', () => {
    if (!panel.hidden) return stängVal(panel, true)
    for (const annan of document.querySelectorAll('.kontroll-popover:not([hidden])')) stängVal(annan)
    panel.hidden = false
    knapp.setAttribute('aria-expanded', 'true')
    val()[0]?.focus()
  })
  panel.parentElement.addEventListener('focusout', e => {
    if (e.relatedTarget && !panel.parentElement.contains(e.relatedTarget)) stängVal(panel)
  })
  panel.parentElement.addEventListener('keydown', e => {
    if (panel.hidden || e.altKey || e.ctrlKey || e.metaKey) return
    const lista = val()
    const i = lista.indexOf(e.target)
    if (e.key === 'Escape') stängVal(panel, true)
    else if (e.key === 'Home') lista[0]?.focus()
    else if (e.key === 'End') lista.at(-1)?.focus()
    else if (['ArrowDown', 'ArrowRight'].includes(e.key)) lista[(i + 1) % lista.length]?.focus()
    else if (['ArrowUp', 'ArrowLeft'].includes(e.key)) lista[i <= 0 ? lista.length - 1 : i - 1]?.focus()
    else return
    e.preventDefault()
  })
}

document.addEventListener('click', e => {
  if (e.target.closest('.kontroll-popover-grupp')) return
  for (const panel of document.querySelectorAll('.kontroll-popover:not([hidden])')) stängVal(panel)
})

bakgrundval.addEventListener('click', async (händelse) => {
  // Krysset ligger bredvid bakgrundsknappen, inte i den, men fånga det ändå
  // först: en felklickad borttagning ska inte också byta bakgrund.
  const bort = händelse.target.closest('[data-ta-bort]')
  if (bort) {
    await taBortEgen(bort.dataset.taBort)
    return
  }
  const val = händelse.target.closest('[data-bakgrund]')
  if (val) {
    stängVal(bakgrundval, true)
    await väljBakgrund(val.dataset.bakgrund)
    return
  }
  const styrka = händelse.target.closest('[data-oskarpa]')
  if (styrka) {
    bakgrundOskärpa = styrka.dataset.oskarpa
    sparaBakgrundsval()
    bakgrundsmotor.sättOskärpa(bakgrundOskärpa)
    ritaBakgrundsval()
    return
  }
  if (händelse.target.closest('#bakgrund-las-rum')) läsInRummet()
})

lobbyBakgrund.addEventListener('click', async (händelse) => {
  const bort = händelse.target.closest('[data-ta-bort]')
  if (bort) {
    await taBortEgen(bort.dataset.taBort)
    return
  }
  const knapp = händelse.target.closest('[data-lobbybakgrund]')
  if (knapp) await väljBakgrund(knapp.dataset.lobbybakgrund)
})

// Uppladdning av egen bild. Fältet nollställs efteråt, annars går det inte
// att välja samma fil igen efter att den tagits bort.
bakgrundFil?.addEventListener('change', async () => {
  const fil = bakgrundFil.files?.[0]
  bakgrundFil.value = ''
  await laddaUppEgen(fil)
})

kontrollSkarm.addEventListener('click', async () => {
  if (skarmPå) {
    await stoppaSkarm()
    return
  }
  if (!navigator.mediaDevices?.getDisplayMedia) {
    visaFel(rumFel, 'Skärmdelning stöds inte i den här webbläsaren.')
    return
  }
  const nät = peerNät
  kontrollSkarm.disabled = true
  try {
    const delning = await navigator.mediaDevices.getDisplayMedia({ video: true })
    if (!nät || peerNät !== nät) {
      delning.getTracks().forEach(spår => spår.stop())
      return
    }
    if (bakgrundPå) await stoppaBakgrund({ återställ: false })
    skarmStröm = delning
    skarmPå = true
    sättAktiv(kontrollSkarm, true)
    kontrollSkarm.textContent = 'Stoppa delning'
    await peerNät.bytVideosspår(skarmStröm.getVideoTracks()[0])
    sättVideo(KLIENT, skarmStröm)
    const egenTile = videorutnat.querySelector(`[data-klient="${CSS.escape(KLIENT)}"]`)
    egenTile?.classList.remove('kamera-av')
    const medie = egenTile?.querySelector('.video-medie')
    if (medie) medie.textContent = 'Delar skärm'
    skarmStröm.getVideoTracks()[0].onended = stoppaSkarm
    uppdateraFokusLayout()
    await skickaMedia()
  } catch {
    if (peerNät === nät) visaFel(rumFel, 'Skärmdelningen avbröts.')
  } finally {
    kontrollSkarm.disabled = false
  }
})

kontrollHand.addEventListener('click', async () => {
  handUppe = !handUppe
  sättAktiv(kontrollHand, handUppe)
  kontrollHand.textContent = handUppe ? 'Sänk handen' : 'Räck upp handen'
  uppdateraTile(KLIENT)
  await skickaMedia()
})

function visaReaktion(id, emoji) {
  const tile = videorutnat.querySelector(`[data-klient="${CSS.escape(id)}"]`)
  if (!tile) return
  const bubbla = el('span', 'video-reaktion', emoji)
  tile.append(bubbla)
  setTimeout(() => bubbla.remove(), 1800)
}

const reaktionval = document.querySelector('#reaktionval')
reaktionval.addEventListener('click', async (händelse) => {
  const knapp = händelse.target.closest('[data-emoji]')
  if (!knapp || !rum) return
  stängVal(reaktionval, true)
  visaReaktion(KLIENT, knapp.dataset.emoji)
  await api(`/api/moten/${rum.id}/reaktion`, jsonKropp({
    fran: KLIENT,
    emoji: knapp.dataset.emoji,
  }, 'POST')).catch(() => {})
})

const kontrollTystaAlla = document.querySelector('#kontroll-tysta-alla')
kontrollTystaAlla.addEventListener('click', async () => {
  if (!rum) return
  const ok = await bekräfta({
    titel: 'Tysta alla',
    text: 'Stäng av mikrofonen för alla andra deltagare?',
    bekräftaText: 'Tysta alla',
  })
  if (!ok) return
  await api(`/api/moten/${rum.id}/tysta-alla`, jsonKropp({ fran: KLIENT }, 'POST')).catch(() => {})
})

async function stoppaSkarm() {
  skarmStröm?.getTracks().forEach((spår) => spår.stop())
  skarmStröm = null
  skarmPå = false
  sättAktiv(kontrollSkarm, false)
  kontrollSkarm.textContent = 'Dela skärm'
  const kameraSpår = lokalStröm?.getVideoTracks()[0] ?? null
  if (kameraSpår && bakgrundLäge !== 'av') {
    await startaBakgrund(bakgrundLäge)
  } else {
    await peerNät?.bytVideosspår(kameraSpår)
    if (lokalStröm && kameraSpår) sättVideo(KLIENT, lokalStröm)
  }
  uppdateraTile(KLIENT)
  uppdateraFokusLayout()
  await skickaMedia()
}

chattform.addEventListener('submit', async (händelse) => {
  händelse.preventDefault()
  const text = chattfält.value.trim()
  if (!text || !rum) return
  const nät = peerNät
  const skicka = chattform.querySelector('[type=submit]')
  if (skicka.disabled) return
  skicka.disabled = true
  try {
    const { svar, data } = await api(`/api/moten/${rum.id}/chatt`, jsonKropp({
      fran: KLIENT, text,
    }, 'POST'))
    if (peerNät !== nät) return
    if (!svar.ok) besked.visa(felmeddelande(svar, data))
    else if (chattfält.value.trim() === text) chattfält.value = ''
  } catch {
    if (peerNät === nät) besked.visa('Meddelandet kunde inte skickas. Försök igen.')
  } finally {
    skicka.disabled = false
  }
})

const bilagafel = document.querySelector('#bilagafel')
let bilagasokTimer = null
let sökning = 0

async function fyllChattbilagor(text = '') {
  bilagaLista.replaceChildren(el('p', 'tom-lista', 'Läser filer…'))
  visaFel(bilagafel, '')
  const nummer = ++sökning
  const resultat = await api(
    text ? `/api/drive/sok?q=${encodeURIComponent(text)}` : '/api/drive',
  ).catch(() => null)
  if (nummer !== sökning || !bilagaDialog.open) return
  if (!resultat?.svar.ok) {
    bilagaLista.replaceChildren(el('p', 'tom-lista', 'Kunde inte läsa Drive.'))
    return
  }
  const { data } = resultat
  const poster = (data.objekt ?? []).filter((post) => post.slag === 'binar')
  bilagaLista.replaceChildren()
  if (!poster.length) {
    bilagaLista.append(el('p', 'tom-lista', 'Inga filer i Drive.'))
    return
  }
  for (const post of poster) {
    const knapp = el('button', 'bilaga-val', post.namn)
    knapp.type = 'button'
    knapp.addEventListener('click', async () => {
      if (!rum || bilagaLista.inert) return
      bilagaLista.inert = true
      try {
        const { svar, data } = await api(`/api/moten/${rum.id}/chatt`, jsonKropp({
          fran: KLIENT,
          text: '',
          bilaga: { id: post.id, namn: post.namn, mime: post.mime ?? '' },
        }, 'POST'))
        if (svar.ok) bilagaDialog.close()
        else visaFel(bilagafel, felmeddelande(svar, data))
      } catch {
        visaFel(bilagafel, 'Bilagan kunde inte skickas. Försök igen.')
      } finally {
        bilagaLista.inert = false
      }
    })
    bilagaLista.append(knapp)
  }
}

chattBifogaKnapp?.addEventListener('click', () => {
  if (!rum) return
  bilagaSokFält.value = ''
  if (!bilagaDialog.open) {
    bilagaDialog.returnValue = ''
    bilagaDialog.showModal()
  }
  fyllChattbilagor()
})
bilagaSokFält?.addEventListener('input', () => {
  sökning++
  clearTimeout(bilagasokTimer)
  bilagasokTimer = setTimeout(() => fyllChattbilagor(bilagaSokFält.value.trim()), 250)
})
document.querySelector('#chattbilaga-stang')?.addEventListener('click', () => bilagaDialog.close())

kopieraLank.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(window.location.href)
    besked.visa('Länken kopierades')
  } catch {
    besked.visa('Kunde inte kopiera länken')
  }
})

function växlaChatt(synlig) {
  chattsektion.hidden = !synlig
  sättAktiv(visaChatt, synlig)
  if (synlig) {
    rumPanel.classList.remove('dold')
    chattfält.focus()
  }
}

visaChatt.addEventListener('click', () => växlaChatt(chattsektion.hidden))
visaDeltagare.addEventListener('click', () => {
  rumPanel.classList.toggle('dold')
})

async function lämna() {
  if (rum) {
    fetch(`/api/moten/${rum.id}/lamna`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fran: KLIENT }),
      keepalive: true,
    }).catch(() => {})
  }
  es?.close()
  es = null
  clearTimeout(strömTimer)
  medieVäntar = false
  stoppaTid()
  stoppaKvalitetspolling()
  stoppaTalarmätning()
  if (enhetsdialog.open) enhetsdialog.close()
  fokuseradId = null
  uppdateraFokusLayout()
  peerNät?.stängAlla()
  peerNät = null
  await stoppaBakgrund()
  skarmStröm?.getTracks().forEach((spår) => spår.stop())
  lokalStröm?.getTracks().forEach((spår) => spår.stop())
  lokalStröm = null
  skarmStröm = null
  deltagare = []
  chatt = []
  videorutnat.replaceChildren()
  rum = null
  vantrumOverlay.hidden = true
  rumVy.classList.remove('vantar')
  ritaVäntande([])
  ritaDeltagare()
  rumVy.hidden = true
  lobby.hidden = false
  lobbyRum.hidden = true
  lobbyNy.hidden = false
  rumNamn.value = ''
  rumKod.value = ''
  chattfält.value = ''
  chattsök.value = ''
  ritaChatt()
  omröstningar.töm()
  visaOmröstningar(false)
  visaFel(omrostningsfel, '')
  lobbyMikrofon.checked = mikrofonPå
  lobbyKamera.checked = kameraPå
  skarmPå = false
  sättAktiv(kontrollSkarm, false)
  kontrollSkarm.textContent = 'Dela skärm'
  kontrollBakgrund.classList.remove('aktiv')
  handUppe = false
  sättAktiv(kontrollHand, false)
  kontrollHand.textContent = 'Räck upp handen'
  lokaltTystade.clear()
  växlaChatt(false)
  const url = new URL(window.location.href)
  url.searchParams.delete('rum')
  window.history.replaceState(null, '', url)
  await laddaSenaste()
  startaLobbyFörhandsgranskning()
}

kontrollLamna.addEventListener('click', async () => {
  const ok = await bekräfta({
    titel: 'Lämna mötet',
    text: 'Lämna mötet?',
    bekräftaText: 'Lämna',
  })
  if (ok) await lämna()
})
window.addEventListener('pagehide', () => {
  if (rum) {
    // sidbyte: en värd som laddar om ska inte öppna väntrummet för alla.
    fetch(`/api/moten/${rum.id}/lamna`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fran: KLIENT, sidbyte: true }),
      keepalive: true,
    }).catch(() => {})
  }
  // Förhandsgranskningsströmmen i lobbyn äger inte rum-sessionen - stoppa
  // den explicit om man aldrig gick med, annars lämnas kameran/mikrofonen på.
  lobbyStröm?.getTracks().forEach((spår) => spår.stop())
})

// --- Enheter ---------------------------------------------------------

const enhetsdialog = document.querySelector('#enhetsdialog')
const enhetsfel = document.querySelector('#enhetsfel')
const enheterSaknas = document.querySelector('#enheter-saknas')
const kontrollEnheter = document.querySelector('#kontroll-enheter')

function aktivaEnheter(ström) {
  return {
    mikrofon: ström?.getAudioTracks()[0]?.getSettings?.().deviceId ?? enhetsval.mikrofon,
    kamera: ström?.getVideoTracks()[0]?.getSettings?.().deviceId ?? enhetsval.kamera,
    hogtalare: enhetsval.hogtalare,
  }
}

function sättHögtalare(video) {
  if (!enhetsval.hogtalare || !kanVäljaHögtalare()) return
  video.setSinkId(enhetsval.hogtalare).catch(() => {})
}

function kommIhåg(slag, deviceId) {
  enhetsval[slag] = deviceId
  sparaEnhetsval(enhetsval)
}

async function nyttSpår(slag, deviceId) {
  const ström = await navigator.mediaDevices.getUserMedia(slag === 'mikrofon'
    ? { audio: { ...LJUDBEGRÄNSNINGAR, deviceId: { exact: deviceId } } }
    : { video: { width: { ideal: 1280 }, height: { ideal: 720 }, deviceId: { exact: deviceId } } })
  return ström.getTracks()[0]
}

// Byter mikrofon eller kamera mitt i mötet. Det nya spåret öppnas först, så
// att ett misslyckat byte lämnar den gamla enheten i drift.
async function bytEnhetIMötet(slag, deviceId) {
  if (slag === 'hogtalare') {
    kommIhåg(slag, deviceId)
    for (const video of videorutnat.querySelectorAll('.video-tile video')) {
      if (video.closest('.video-tile').dataset.klient !== KLIENT) {
        await video.setSinkId(deviceId).catch(() => {
          visaFel(enhetsfel, 'Högtalaren kunde inte väljas.')
        })
      }
    }
    return
  }
  const typ = slag === 'mikrofon' ? 'audio' : 'video'
  const nät = peerNät
  let spår
  try {
    spår = await nyttSpår(slag, deviceId)
  } catch (fel) {
    visaFel(enhetsfel, `Enheten kunde inte öppnas (${fel?.name ?? 'fel'}). Den tidigare används fortfarande.`)
    return
  }
  if (!nät || peerNät !== nät || !lokalStröm) {
    spår.stop()
    return
  }
  kommIhåg(slag, deviceId)
  spår.enabled = typ === 'audio' ? mikrofonPå : kameraPå
  for (const gammalt of lokalStröm.getTracks().filter((kandidat) => kandidat.kind === typ)) {
    gammalt.onended = null
    lokalStröm.removeTrack(gammalt)
    gammalt.stop()
  }
  lokalStröm.addTrack(spår)
  bevakaSpår(lokalStröm)
  if (typ === 'audio') {
    await peerNät.bytSpår('audio', spår)
    kopplaEgetLjud()
  } else if (bakgrundPå) {
    await startaBakgrund(bakgrundLäge)
  } else if (!skarmPå) {
    // Under skärmdelning sänds skärmen; kameran kommer tillbaka efteråt.
    await peerNät.bytSpår('video', spår)
    sättVideo(KLIENT, lokalStröm)
  }
  uppdateraMedieknappar()
  uppdateraTile(KLIENT)
  skickaMedia()
}

// En enhet som dras ur avslutar sitt spår. Byt då till en som finns kvar.
function bevakaSpår(ström) {
  for (const spår of ström.getTracks()) {
    spår.onended = () => enhetFörsvann(spår)
  }
}

async function enhetFörsvann(spår) {
  if (!rum || !lokalStröm?.getTracks().includes(spår)) return
  const slag = spår.kind === 'audio' ? 'mikrofon' : 'kamera'
  const namn = slag === 'mikrofon' ? 'Mikrofonen' : 'Kameran'
  lokalStröm.removeTrack(spår)
  const nät = peerNät
  let nytt = null
  try {
    const ström = await navigator.mediaDevices.getUserMedia(slag === 'mikrofon'
      ? { audio: LJUDBEGRÄNSNINGAR }
      : { video: { width: { ideal: 1280 }, height: { ideal: 720 } } })
    nytt = ström.getTracks()[0]
  } catch {
    nytt = null
  }
  if (!nät || peerNät !== nät || !lokalStröm) {
    nytt?.stop()
    return
  }
  if (nytt) {
    nytt.enabled = slag === 'mikrofon' ? mikrofonPå : kameraPå
    lokalStröm.addTrack(nytt)
    bevakaSpår(lokalStröm)
    besked.visa(`${namn} kopplades från. Bytte till ${nytt.label || 'en annan enhet'}.`)
  } else {
    besked.visa(`${namn} kopplades från och ingen annan hittades.`)
  }
  if (slag === 'mikrofon') {
    await peerNät.bytSpår('audio', nytt)
    kopplaEgetLjud()
  } else if (bakgrundPå) {
    if (nytt) await startaBakgrund(bakgrundLäge)
    else await stoppaBakgrund()
  } else if (!skarmPå) {
    await peerNät.bytSpår('video', nytt)
    sättVideo(KLIENT, lokalStröm)
  }
  uppdateraMedieknappar()
  uppdateraTile(KLIENT)
  uppdateraRumsenheter()
  skickaMedia()
}

const rumEnheter = skapaEnhetsval(document.querySelector('#rum-enheter'), {
  prefix: 'rum-enhet',
  påVal: async (slag, deviceId) => {
    visaFel(enhetsfel, '')
    const rot = document.querySelector('#rum-enheter')
    rot.inert = true
    try {
      await bytEnhetIMötet(slag, deviceId)
    } finally {
      rot.inert = false
      await uppdateraRumsenheter()
    }
  },
})

async function uppdateraRumsenheter() {
  const enheter = await rumEnheter.uppdatera(aktivaEnheter(lokalStröm))
  enheterSaknas.hidden = enheter.some((enhet) => enhet.label)
}

const lobbyEnheter = skapaEnhetsval(document.querySelector('#lobby-enheter'), {
  prefix: 'lobby-enhet',
  påVal: async (slag, deviceId) => {
    kommIhåg(slag, deviceId)
    if (slag === 'hogtalare' || lobby.hidden) return
    // Förhandsvisningen startas om med den valda enheten.
    lobbyStröm?.getTracks().forEach((spår) => spår.stop())
    lobbyStröm = null
    stoppaLobbyMätare()
    await startaLobbyFörhandsgranskning()
  },
})

kontrollEnheter.addEventListener('click', async () => {
  visaFel(enhetsfel, '')
  if (!enhetsdialog.open) enhetsdialog.showModal()
  await uppdateraRumsenheter()
})
document.querySelector('#enheter-stang').addEventListener('click', () => enhetsdialog.close())
enhetsdialog.addEventListener('close', () => kontrollEnheter.focus())

navigator.mediaDevices?.addEventListener?.('devicechange', () => {
  if (!lobby.hidden) lobbyEnheter.uppdatera(aktivaEnheter(lobbyStröm))
  else uppdateraRumsenheter()
})

// --- Omröstningar ----------------------------------------------------

const omrostningssektion = document.querySelector('#omrostningssektion')
const omrostningsfel = document.querySelector('#omrostningsfel')
const omrostningsform = document.querySelector('#omrostningsform')
const omrostningsantal = document.querySelector('#omrostningsantal')
const nyOmröstning = document.querySelector('#ny-omrostning')
const kontrollOmröstning = document.querySelector('#kontroll-omrostning')

const omröstningar = skapaOmröstningar({
  lista: document.querySelector('#omrostningslista'),
  form: omrostningsform,
  konto: () => anvandare?.id ?? null,
  ärVärd: () => Boolean(anvandare?.id) && anvandare.id === rum?.skapadAv,
  visaFel: (text) => visaFel(omrostningsfel, text),
  skicka: async (väg, kropp) => {
    if (!rum) return 'Mötet är inte anslutet.'
    try {
      const { svar, data } = await api(`/api/moten/${rum.id}/${väg}`, jsonKropp({ fran: KLIENT, ...kropp }, 'POST'))
      return svar.ok ? null : felmeddelande(svar, data)
    } catch {
      return 'Det gick inte att nå servern. Försök igen.'
    }
  },
  påÄndring: () => {
    const väntar = omröstningar?.obesvarade() ?? 0
    omrostningsantal.textContent = String(omröstningar?.pågående() ?? 0)
    omrostningsantal.hidden = !(omröstningar?.pågående() ?? 0)
    kontrollOmröstning.textContent = väntar ? `Omröstning (${väntar})` : 'Omröstning'
    kontrollOmröstning.title = väntar
      ? `${väntar} omröstning${väntar === 1 ? '' : 'ar'} väntar på din röst`
      : 'Omröstningar'
  },
})
omröstningar.återställFormulär()

function visaOmröstningar(synlig) {
  omrostningssektion.hidden = !synlig
  sättAktiv(kontrollOmröstning, synlig)
  if (synlig) {
    rumPanel.classList.remove('dold')
    omrostningssektion.scrollIntoView({ block: 'start' })
  }
}

kontrollOmröstning.addEventListener('click', () => {
  visaOmröstningar(omrostningssektion.hidden)
  if (!omrostningssektion.hidden) (omrostningssektion.querySelector('.omrostning input') ?? nyOmröstning).focus()
})

function visaOmröstningsformulär(synlig) {
  omrostningsform.hidden = !synlig
  nyOmröstning.setAttribute('aria-expanded', String(synlig))
  nyOmröstning.textContent = synlig ? 'Avbryt' : 'Ny omröstning'
  if (synlig) omrostningsform.querySelector('[name=fraga]').focus()
  else visaFel(omrostningsfel, '')
}

nyOmröstning.addEventListener('click', () => visaOmröstningsformulär(omrostningsform.hidden))
omrostningsform.addEventListener('skapad', () => {
  visaOmröstningsformulär(false)
  nyOmröstning.focus()
})

// Bara ett rumsval åt gången. Annars kan ett sent svar byta rum mitt i samtalet.
function lobbyVal(åtgärd) {
  return async () => {
    if (lobby.inert || lobby.hidden) return
    rensaKodfel()
    lobby.inert = true
    try {
      await åtgärd()
    } catch {
      visaFel(lobbyFel, 'Kunde inte öppna mötet. Kontrollera anslutningen.')
    } finally {
      lobby.inert = false
    }
  }
}

document.querySelector('#lobby-skapa').addEventListener('click', lobbyVal(async () => {
  const namn = rumNamn.value.trim() || `Möte ${new Date().toLocaleDateString('sv-SE')}`
  const { svar, data } = await api('/api/moten', jsonKropp({ namn }, 'POST'))
  if (!svar.ok) {
    visaFel(lobbyFel, felmeddelande(svar, data))
    return
  }
  rum = data.rum
  lobbyRum.hidden = false
  lobbyRumNamn.textContent = rum.namn
  const url = new URL(window.location.href)
  url.searchParams.set('rum', rum.id)
  window.history.replaceState(null, '', url)
  gåMed()
}))

document.querySelector('#lobby-ga-med').addEventListener('click', gåMed)

function rensaKodfel() {
  if (!rumKod.hasAttribute('aria-invalid')) return
  rumKod.removeAttribute('aria-invalid')
  rumKod.removeAttribute('aria-describedby')
  visaFel(lobbyFel, '')
}

function visaKodfel(text) {
  visaFel(lobbyFel, text)
  rumKod.setAttribute('aria-invalid', 'true')
  rumKod.setAttribute('aria-describedby', lobbyFel.id)
  // Lobbyn är inert tills lobbyVal har slutfört anropet.
  requestAnimationFrame(() => {
    if (rumKod.hasAttribute('aria-invalid')) rumKod.focus()
  })
}

rumKod.addEventListener('input', rensaKodfel)
document.querySelector('#lobby-ga-med-kod').addEventListener('click', lobbyVal(async () => {
  const text = rumKod.value.trim()
  if (!text) return visaKodfel('Ange en möteslänk eller ett rum-id.')
  let id = text
  try {
    const url = new URL(text, window.location.origin)
    id = url.searchParams.get('rum') ?? url.pathname.split('/').pop()
  } catch {
    // Använd texten som id.
  }
  if (!id) {
    visaKodfel('Kunde inte läsa möteslänken.')
    return
  }
  const hittat = await laddaRum(id)
  if (hittat) gåMed()
  else visaKodfel(lobbyFel.textContent)
}))

async function start() {
  try {
    const { svar, data } = await api('/api/autentisering/jag')
    if (svar.ok) anvandare = data.anvandare
  } catch {
    anvandare = null
  }
  startaLobbyFörhandsgranskning()
  await laddaSenaste()
  const id = new URLSearchParams(window.location.search).get('rum')
  if (id) {
    const hittat = await laddaRum(id)
    if (!hittat) {
      lobbyRum.hidden = true
      lobbyNy.hidden = false
    }
  }
}

läsBakgrundsval()
ritaBakgrundsval()
// Hämta de egna bakgrunderna i bakgrunden. Går det inte - ingen session, en
// äldre server - fungerar allt annat precis som förut.
laddaEgnaBakgrunder().catch(() => {})
// Webbläsartesterna läser motorns mätvärden härifrån.
window.tingBakgrundsmotor = bakgrundsmotor
lobbyVal(start)()
const öppnaAI = initieraAI({
  app: 'meet',
  hämtaAnteckningar: () => rum ? {
    id: rum.id,
    text: synligaMeddelanden()
      .map(post => `${post.av?.namn ?? 'Deltagare'} · ${post.text ?? ''}`).join('\n'),
  } : null,
})
const uppgifterFrånChatt = el('button', 'knapp-liten', 'Uppgifter med lokal AI')
uppgifterFrånChatt.type = 'button'
uppgifterFrånChatt.addEventListener('click', öppnaAI)
sparaChatt.after(uppgifterFrånChatt)
