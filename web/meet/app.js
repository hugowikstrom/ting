import { api, jsonKropp, felmeddelande } from '../kontor/api.js'
import { initieraAI } from '../kontor/ai.js'
import { skapaBesked } from '../kontor/besked.js'
import { bekräfta } from '../kontor/bekraftelse.js'
import { skapaPeerNät } from './peer.js'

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
let bakgrundVideo = null
let bakgrundRaf = null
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
  tile.append(video, initialer, namn, medie)
  videorutnat.append(tile)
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
  if (id === KLIENT) person = { ...person, skarm: skarmPå, handUppe }
  const kameraAv = !person.skarm && (id === KLIENT ? !kameraPå : person.kamera === false)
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
  medie.textContent = [
    person.mikrofon === false ? 'Mikrofon av' : '',
    person.skarm ? 'Delar skärm' : '',
  ].filter(Boolean).join(' · ')
  if (kameraAv && video) video.classList.add('dold')
  else video?.classList.remove('dold')
  let handEl = tile.querySelector('.video-hand')
  if (person.handUppe) {
    if (!handEl) {
      handEl = el('span', 'video-hand', '✋')
      tile.append(handEl)
    }
  } else {
    handEl?.remove()
  }
  if (id !== KLIENT && video) video.muted = lokaltTystade.has(id)
}

function taBortTile(id) {
  videorutnat.querySelector(`[data-klient="${CSS.escape(id)}"]`)?.remove()
  if (fokuseradId === id) {
    fokuseradId = null
    uppdateraFokusLayout()
  }
}

// Talare-i-fokus-läge: klick på en platta förstorar den och lägger
// resten i en rad undertill. Klick på samma platta igen återgår till rutnät.
function uppdateraFokusLayout() {
  videorutnat.classList.toggle('layout-fokus', Boolean(fokuseradId))
  for (const tile of videorutnat.querySelectorAll('.video-tile')) {
    tile.classList.toggle('fokuserad', tile.dataset.klient === fokuseradId)
  }
}

videorutnat.addEventListener('click', (händelse) => {
  const tile = händelse.target.closest('.video-tile')
  if (!tile) return
  const id = tile.dataset.klient
  fokuseradId = fokuseradId === id ? null : id
  uppdateraFokusLayout()
})

function ritaDeltagare() {
  deltagarantal.textContent = String(deltagare.length)
  deltagarlista.replaceChildren()
  for (const post of deltagare) {
    const rad = el('div', 'deltagare-rad')
    const avatar = el('span', 'deltagare-avatar', post.initialer ?? '?')
    avatar.style.setProperty('--avatar-farg', post.farg ?? '#1a73e8')
    const text = el('span', 'deltagare-text')
    const status = el('span', 'deltagare-status', [
      post.handUppe ? '✋ Handen uppe' : '',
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

function ritaChatt() {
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
  chattlista.scrollTop = chattlista.scrollHeight
}

chattsök.addEventListener('input', ritaChatt)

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
  for (const post of rum.slice(0, 5)) {
    const knapp = el('button', 'senaste-rad')
    knapp.type = 'button'
    knapp.append(
      el('span', 'senaste-namn', post.namn),
      el('span', 'senaste-meta', `${post.aktiva ?? 0} anslutna`),
    )
    knapp.addEventListener('click', lobbyVal(() => laddaRum(post.id)))
    lobbySenaste.append(knapp)
  }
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
  sättAktiv(kontrollMikrofon, mikrofonPå)
  sättAktiv(kontrollKamera, kameraPå)
  rumVy.hidden = false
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
  uppdateraTile(KLIENT, { kamera: kameraPå, mikrofon: mikrofonPå })

  öppnaStröm()
  startaTid()
  startaKvalitetspolling()

  if (lobbyStröm) {
    // Förhandsgranskningen i lobbyn lyckades redan - återanvänd strömmen
    // istället för att be om kamera/mikrofon en gång till.
    lokalStröm = lobbyStröm
    lobbyStröm = null
    stoppaLobbyMätare()
    for (const spår of lokalStröm.getAudioTracks()) spår.enabled = mikrofonPå
    for (const spår of lokalStröm.getVideoTracks()) spår.enabled = kameraPå
    medieVarning.hidden = true
    visaFel(rumFel, '')
  } else {
    const nät = peerNät
    await startaMedia()
    if (peerNät !== nät) return
  }
  peerNät.sättLokalStröm(lokalStröm)
  sättVideo(KLIENT, lokalStröm)
  uppdateraTile(KLIENT, { kamera: kameraPå, mikrofon: mikrofonPå })
}

function öppnaStröm() {
  es?.close()
  es = new EventSource(`/api/moten/${rum.id}/strom?klient=${KLIENT}` +
    `&kamera=${kameraPå ? 1 : 0}&mikrofon=${mikrofonPå ? 1 : 0}`)
  es.onopen = () => {
    rumStatus.textContent = 'Uppkopplad'
  }
  es.onerror = () => {
    peerNät?.stängAlla()
    rumStatus.textContent = 'Återansluter…'
  }
  es.addEventListener('valkommen', (händelse) => {
    const data = JSON.parse(händelse.data)
    deltagare = data.deltagare ?? []
    chatt = data.chatt ?? []
    vantrumOverlay.hidden = true
    if (handUppe || skarmPå || deltagare.some(p => p.id === KLIENT &&
        (p.mikrofon !== mikrofonPå || p.kamera !== kameraPå))) skickaMedia()
    ritaDeltagare()
    ritaChatt()
    if (data.vantande) ritaVäntande(data.vantande)
    for (const post of deltagare) {
      if (post.id !== KLIENT) peerNät.anslut(post.id)
    }
  })
  es.addEventListener('vantar', () => {
    rumStatus.textContent = 'Väntar på att bli insläppt…'
    vantrumOverlay.hidden = false
  })
  es.addEventListener('insläppt', (händelse) => {
    vantrumOverlay.hidden = true
    rumStatus.textContent = 'Uppkopplad'
    // Valen kan ha ändrats under väntan innan servern tog emot mediestatus.
    skickaMedia()
    const data = JSON.parse(händelse.data)
    deltagare = data.deltagare ?? []
    ritaDeltagare()
    for (const post of deltagare) {
      if (post.id !== KLIENT) peerNät.anslut(post.id)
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
    ritaChatt()
  })
  es.addEventListener('reaktion', (händelse) => {
    const data = JSON.parse(händelse.data)
    if (data.fran !== KLIENT) visaReaktion(data.fran, data.emoji)
  })
  es.addEventListener('tystaAlla', async () => {
    if (!mikrofonPå) return
    mikrofonPå = false
    for (const spår of lokalStröm?.getAudioTracks() ?? []) spår.enabled = false
    sättAktiv(kontrollMikrofon, false)
    uppdateraTile(KLIENT, { kamera: kameraPå, mikrofon: mikrofonPå })
    besked.visa('Mötesvärden stängde av din mikrofon')
    await skickaMedia()
  })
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
      ström = await navigator.mediaDevices.getUserMedia({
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
    const ström = await navigator.mediaDevices.getUserMedia({
      audio: LJUDBEGRÄNSNINGAR,
      video: { width: { ideal: 640 }, height: { ideal: 360 } },
    })
    if (lobby.hidden || lobbyStröm) {
      ström.getTracks().forEach((spår) => spår.stop())
      return
    }
    lobbyStröm = ström
    uppdateraFörhandsvisning()
  } catch {
    return // Tyst - det riktiga felet visas först när man faktiskt går med.
  }
  lobbyForhandsgranskning.hidden = false
  lobbyVideo.srcObject = lobbyStröm
  lobbyVideo.play().catch(() => {})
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
      peerNät.sättLokalStröm(lokalStröm)
      sättVideo(KLIENT, lokalStröm)
      uppdateraTile(KLIENT, { kamera: kameraPå, mikrofon: mikrofonPå })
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
      kamera: kameraPå,
      mikrofon: mikrofonPå,
      skarm: skarmPå,
      handUppe,
    }),
  }).catch(() => {})
}

const lobbyMikrofon = document.querySelector('#lobby-mikrofon')
const lobbyKamera = document.querySelector('#lobby-kamera')

function uppdateraFörhandsvisning() {
  for (const spår of lobbyStröm?.getAudioTracks() ?? []) spår.enabled = mikrofonPå
  for (const spår of lobbyStröm?.getVideoTracks() ?? []) spår.enabled = kameraPå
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
  mikrofonPå = !mikrofonPå
  for (const spår of lokalStröm?.getAudioTracks() ?? []) spår.enabled = mikrofonPå
  sättAktiv(kontrollMikrofon, mikrofonPå)
  uppdateraTile(KLIENT, { kamera: kameraPå, mikrofon: mikrofonPå })
  await skickaMedia()
})

kontrollKamera.addEventListener('click', async () => {
  kameraPå = !kameraPå
  for (const spår of lokalStröm?.getVideoTracks() ?? []) spår.enabled = kameraPå
  for (const spår of bakgrundStröm?.getVideoTracks() ?? []) spår.enabled = kameraPå
  sättAktiv(kontrollKamera, kameraPå)
  uppdateraTile(KLIENT, { kamera: kameraPå, mikrofon: mikrofonPå })
  await skickaMedia()
})

const BAKGRUNDSFÄRGER = {
  kontor: ['#e8eaed', '#c7ccd1'],
  himmel: ['#aee1f9', '#e3f6ff'],
  skog: ['#1f4a33', '#4f8f63'],
}

let bakgrundLäge = 'av'

async function startaBakgrund(läge = 'oskarp') {
  const kameraSpår = lokalStröm?.getVideoTracks()[0]
  if (!kameraSpår) {
    visaFel(rumFel, 'Bakgrundseffekter kräver en kamera som fungerar.')
    return
  }
  if (skarmPå) await stoppaSkarm()
  if (bakgrundPå) {
    cancelAnimationFrame(bakgrundRaf)
    bakgrundStröm?.getTracks().forEach(spår => spår.stop())
  }
  bakgrundVideo?.pause?.()
  bakgrundVideo?.remove?.()
  bakgrundVideo = document.createElement('video')
  bakgrundVideo.muted = true
  bakgrundVideo.playsInline = true
  bakgrundVideo.srcObject = new MediaStream([kameraSpår])
  const nät = peerNät
  await bakgrundVideo.play().catch(() => {})
  if (!nät || nät !== peerNät) return

  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 360
  const ctx = canvas.getContext('2d')
  const rita = () => {
    if (!bakgrundPå) return
    if (bakgrundVideo.readyState >= 2) {
      ctx.save()
      if (bakgrundLäge === 'oskarp') {
        ctx.filter = 'blur(16px)'
        ctx.drawImage(bakgrundVideo, 0, 0, canvas.width, canvas.height)
      } else {
        const [från, till] = BAKGRUNDSFÄRGER[bakgrundLäge] ?? BAKGRUNDSFÄRGER.kontor
        const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height)
        gradient.addColorStop(0, från)
        gradient.addColorStop(1, till)
        ctx.fillStyle = gradient
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      }
      ctx.restore()
      ctx.save()
      ctx.beginPath()
      ctx.ellipse(canvas.width / 2, canvas.height * 0.56,
        canvas.width * 0.30, canvas.height * 0.46, 0, 0, Math.PI * 2)
      ctx.clip()
      ctx.drawImage(bakgrundVideo, 0, 0, canvas.width, canvas.height)
      ctx.restore()
    }
    bakgrundRaf = requestAnimationFrame(rita)
  }
  bakgrundPå = true
  bakgrundLäge = läge
  rita()
  bakgrundStröm = canvas.captureStream(24)
  const utspår = bakgrundStröm.getVideoTracks()[0]
  if (utspår) utspår.enabled = kameraPå
  await peerNät?.bytVideosspår(utspår)
  sättVideo(KLIENT, bakgrundStröm)
  kontrollBakgrund.classList.add('aktiv')
  uppdateraTile(KLIENT, { kamera: kameraPå, mikrofon: mikrofonPå })
}

async function stoppaBakgrund() {
  if (!bakgrundPå) return
  bakgrundPå = false
  bakgrundLäge = 'av'
  if (bakgrundRaf) cancelAnimationFrame(bakgrundRaf)
  bakgrundRaf = null
  bakgrundStröm?.getTracks().forEach((spår) => spår.stop())
  bakgrundStröm = null
  bakgrundVideo?.pause?.()
  if (bakgrundVideo) bakgrundVideo.srcObject = null
  bakgrundVideo = null
  kontrollBakgrund.classList.remove('aktiv')
  const kameraSpår = lokalStröm?.getVideoTracks()[0] ?? null
  await peerNät?.bytVideosspår(kameraSpår)
  if (lokalStröm && kameraSpår) sättVideo(KLIENT, lokalStröm)
  uppdateraTile(KLIENT, { kamera: kameraPå, mikrofon: mikrofonPå })
}

function växlaPopover(popover, knapp) {
  const visas = popover.hidden
  for (const annan of document.querySelectorAll('.kontroll-popover')) {
    annan.hidden = true
    annan.previousElementSibling?.setAttribute?.('aria-expanded', 'false')
  }
  popover.hidden = !visas
  knapp.setAttribute('aria-expanded', String(!visas))
}

document.addEventListener('click', (händelse) => {
  if (händelse.target.closest('.kontroll-popover-grupp')) return
  for (const popover of document.querySelectorAll('.kontroll-popover')) {
    popover.hidden = true
    popover.previousElementSibling?.setAttribute?.('aria-expanded', 'false')
  }
})

const bakgrundval = document.querySelector('#bakgrundval')
kontrollBakgrund.addEventListener('click', () => växlaPopover(bakgrundval, kontrollBakgrund))
bakgrundval.addEventListener('click', async (händelse) => {
  const knapp = händelse.target.closest('[data-bakgrund]')
  if (!knapp) return
  bakgrundval.hidden = true
  kontrollBakgrund.setAttribute('aria-expanded', 'false')
  kontrollBakgrund.disabled = true
  try {
    if (knapp.dataset.bakgrund === 'av') await stoppaBakgrund()
    else await startaBakgrund(knapp.dataset.bakgrund)
  } finally {
    kontrollBakgrund.disabled = false
  }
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
    if (bakgrundPå) await stoppaBakgrund()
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
  uppdateraTile(KLIENT, { kamera: kameraPå, mikrofon: mikrofonPå, handUppe })
  await skickaMedia()
})

function visaReaktion(id, emoji) {
  const tile = videorutnat.querySelector(`[data-klient="${CSS.escape(id)}"]`)
  if (!tile) return
  const bubbla = el('span', 'video-reaktion', emoji)
  tile.append(bubbla)
  setTimeout(() => bubbla.remove(), 1800)
}

const kontrollReaktion = document.querySelector('#kontroll-reaktion')
const reaktionval = document.querySelector('#reaktionval')
kontrollReaktion.addEventListener('click', () => växlaPopover(reaktionval, kontrollReaktion))
reaktionval.addEventListener('click', async (händelse) => {
  const knapp = händelse.target.closest('[data-emoji]')
  if (!knapp || !rum) return
  reaktionval.hidden = true
  kontrollReaktion.setAttribute('aria-expanded', 'false')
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
  await peerNät?.bytVideosspår(kameraSpår)
  if (lokalStröm && kameraSpår) sättVideo(KLIENT, lokalStröm)
  uppdateraTile(KLIENT, { kamera: kameraPå, mikrofon: mikrofonPå })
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
  stoppaTid()
  stoppaKvalitetspolling()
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
    fetch(`/api/moten/${rum.id}/lamna`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fran: KLIENT }),
      keepalive: true,
    }).catch(() => {})
  }
  // Förhandsgranskningsströmmen i lobbyn äger inte rum-sessionen - stoppa
  // den explicit om man aldrig gick med, annars lämnas kameran/mikrofonen på.
  lobbyStröm?.getTracks().forEach((spår) => spår.stop())
})

// Bara ett rumsval åt gången. Annars kan ett sent svar byta rum mitt i samtalet.
function lobbyVal(åtgärd) {
  return async () => {
    if (lobby.inert || lobby.hidden) return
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

document.querySelector('#lobby-ga-med-kod').addEventListener('click', lobbyVal(async () => {
  const text = rumKod.value.trim()
  if (!text) return
  let id = text
  try {
    const url = new URL(text, window.location.origin)
    id = url.searchParams.get('rum') ?? url.pathname.split('/').pop()
  } catch {
    // Använd texten som id.
  }
  if (!id) {
    visaFel(lobbyFel, 'Kunde inte läsa möteslänken.')
    return
  }
  const hittat = await laddaRum(id)
  if (hittat) gåMed()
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

lobbyVal(start)()
initieraAI({ app: 'meet' })
