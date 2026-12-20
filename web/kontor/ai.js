// Röstknappen som finns i alla ting-appar. Tala eller klistra in en uppgift;
// servern transkriberar lokalt och skapar ett färdigt dokument, kalkylark
// eller en presentation. Inget ljud lämnar maskinen.

const ETIKETTER = {
  drive: 'Drive',
  dokument: 'skrivaren',
  ark: 'kalkylarket',
  presentation: 'presentationerna',
  ritning: 'ritningen',
  kalender: 'kalendern',
  uppgifter: 'uppgifterna',
  mail: 'mailen',
  kontakter: 'kontakterna',
  projekt: 'projekten',
  meet: 'mötet',
}

// Vart resultatet öppnas, nycklat på resultatets app-fält (inte
// knapptryckets app-hint — en diktering i Mail kan t.ex. resultera i en
// kalenderhändelse, se MÅL_FRÅN_APPHINT i server/ai.mjs).
const MÅL_ETIKETT = {
  ark: 'kalkylarket',
  presentation: 'presentationerna',
  ritning: 'ritningen',
  kalender: 'kalendern',
  uppgifter: 'uppgifterna',
  mail: 'mailutkastet',
  kontakter: 'kontaktkatalogen',
  projekt: 'projektet',
  dokument: 'skrivaren',
}

// Målet man kan låsa i panelen. Värdena är serverns (se AI_MÅL i
// server/ai.mjs); etiketterna är det användaren ser.
const MÅL = [
  ['dokument', 'Alltid ett dokument'],
  ['ark', 'Alltid ett kalkylark'],
  ['presentation', 'Alltid en presentation'],
  ['ritning', 'Alltid en ritning'],
  ['kalender', 'Alltid en kalenderhändelse'],
  ['uppgifter', 'Alltid uppgifter'],
  ['mail', 'Alltid ett mejlutkast'],
  ['kontakt', 'Alltid en kontakt'],
  ['projekt', 'Alltid ett projekt'],
]

// Frågehistoriken ligger i webbläsaren, inte på servern: den följer inte
// kontot till andra enheter och kräver ingen lagring av vad folk dikterar.
const HISTORIKNYCKEL = 'ting-ai-historik'
const MAX_HISTORIK = 10

function läsHistorik() {
  try {
    const lagrad = JSON.parse(localStorage.getItem(HISTORIKNYCKEL) ?? '[]')
    return Array.isArray(lagrad)
      ? lagrad.filter((post) => post && typeof post.text === 'string').slice(0, MAX_HISTORIK)
      : []
  } catch {
    return []
  }
}

function skrivHistorik(poster) {
  try {
    localStorage.setItem(HISTORIKNYCKEL, JSON.stringify(poster.slice(0, MAX_HISTORIK)))
  } catch {
    // Spärrad lagring: historiken gäller då bara den öppna sidan.
  }
}

const MIKROFON = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/></svg>`
const STOPP = `<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>`
const SPINNER = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 3a9 9 0 1 0 9 9"/></svg>`

function urlFör(resultat) {
  if (resultat.app === 'ark') return `/ark?id=${encodeURIComponent(resultat.id)}`
  if (resultat.app === 'presentation') return `/presentation?id=${encodeURIComponent(resultat.id)}`
  if (resultat.app === 'ritning') return `/rita?id=${encodeURIComponent(resultat.id)}`
  if (resultat.app === 'kalender') {
    return `/kalender?datum=${encodeURIComponent(resultat.datum)}&vy=agenda`
  }
  if (resultat.app === 'uppgifter') return `/uppgifter?uppgift=${encodeURIComponent(resultat.id)}`
  if (resultat.app === 'mail') return '/mail'
  if (resultat.app === 'kontakter') return '/kontakter'
  if (resultat.app === 'projekt') return `/projekt?id=${encodeURIComponent(resultat.id)}`
  return `/dokument?id=${encodeURIComponent(resultat.id)}`
}

export function initieraAI({ app = 'dokument' } = {}) {
  if (document.querySelector('.ai-orb')) return
  const etikett = ETIKETTER[app] ?? 'ting'

  const orb = document.createElement('button')
  orb.type = 'button'
  orb.className = 'ai-orb'
  orb.setAttribute('aria-label', `Skapa i ${etikett} med rösten`)
  orb.innerHTML = `${MIKROFON}<span class="ai-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>`

  const panel = document.createElement('section')
  panel.className = 'ai-panel'
  panel.hidden = true
  panel.setAttribute('aria-label', 'Skapa med röst eller text')
  panel.innerHTML = `
    <header class="ai-topp">
      <div>
        <strong>Skapa med röst</strong>
        <span class="ai-under">till ${etikett}</span>
      </div>
      <button type="button" class="ai-stang" aria-label="Stäng">×</button>
    </header>
    <p class="ai-hjalp">Tala in en uppgift — eller klistra in ett mötestranskript. Resultatet öppnas i rätt app.</p>
    <select class="ai-mall" aria-label="Lägg till textmall">
      <option value="">Lägg till textmall…</option>
      <option value="Skriv ett mötesprotokoll med beslut och nästa steg.">Mötesprotokoll</option>
      <option value="Gör en uppgiftslista med en uppgift per åtgärd.">Uppgiftslista</option>
      <option value="Skapa ett kort och tydligt mejlutkast.">Mejlutkast</option>
    </select>
    <select class="ai-mal" aria-label="Vad som ska skapas">
      <option value="">ting väljer själv vad som skapas</option>
      ${MÅL.map(([värde, namn]) => `<option value="${värde}">${namn}</option>`).join('')}
    </select>
    <select class="ai-historik" aria-label="Tidigare frågor" hidden></select>
    <textarea aria-label="Uppgift till AI" class="ai-text" rows="4" placeholder="T.ex. skapa en hushållsbudget för fyra personer i Härnösand, tre vuxna och en ungdom"></textarea>
    <div class="ai-knappar">
      <button type="button" class="ai-mik">${MIKROFON}<span>Spela in</span></button>
      <button type="button" class="ai-skapa">Skapa</button>
    </div>
    <p class="ai-status" role="status" aria-live="polite"></p>
  `

  document.body.append(orb, panel)

  const textFält = panel.querySelector('.ai-text')
  const mikKnapp = panel.querySelector('.ai-mik')
  const skapaKnapp = panel.querySelector('.ai-skapa')
  const statusFält = panel.querySelector('.ai-status')
  const stängKnapp = panel.querySelector('.ai-stang')

  const mall = panel.querySelector('.ai-mall')
  const målVal = panel.querySelector('.ai-mal')
  const historikVal = panel.querySelector('.ai-historik')
  mall.addEventListener('change', () => {
    if (!mall.value) return
    textFält.value = mall.value + '\n' + textFält.value
    mall.value = ''
    textFält.focus()
  })

  let historik = läsHistorik()

  function ritaHistorik() {
    historikVal.replaceChildren()
    historikVal.hidden = historik.length === 0
    if (!historik.length) return
    historikVal.add(new Option(`Tidigare frågor (${historik.length})…`, ''))
    for (const [i, post] of historik.entries()) {
      const kort = post.text.replace(/\s+/g, ' ').trim().slice(0, 60)
      const när = post.tid ? new Date(post.tid).toLocaleDateString('sv-SE') : ''
      historikVal.add(new Option(`${när ? `${när} · ` : ''}${kort}`, String(i)))
    }
    historikVal.add(new Option('Rensa historiken', 'rensa'))
  }

  function minnsFråga(text) {
    const rensad = text.trim()
    if (!rensad) return
    historik = [{ text: rensad, tid: new Date().toISOString() }]
      .concat(historik.filter((post) => post.text !== rensad))
      .slice(0, MAX_HISTORIK)
    skrivHistorik(historik)
    ritaHistorik()
  }

  historikVal.addEventListener('change', () => {
    const val = historikVal.value
    historikVal.value = ''
    if (val === 'rensa') {
      historik = []
      skrivHistorik(historik)
      ritaHistorik()
      status('Historiken är rensad.')
      return
    }
    const post = historik[Number(val)]
    if (!post) return
    textFält.value = post.text
    textFält.focus()
  })

  ritaHistorik()

  let begäran = null
  let navigering = null
  let rec = null
  let stream = null
  let bitar = []
  let timer = null
  let startTid = 0
  let läge = ''
  let abort = null
  let kastaInspelning = false

  function status(text, typ = '') {
    statusFält.textContent = text
    statusFält.dataset.typ = typ
  }

  function sättLäge(nytt) {
    läge = nytt
    orb.classList.toggle('spelar', nytt === 'spelar')
    orb.classList.toggle('tanker', nytt === 'tanker')
    orb.innerHTML = nytt === 'spelar'
      ? `${STOPP}<span class="ai-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>`
      : nytt === 'tanker'
        ? SPINNER
        : `${MIKROFON}<span class="ai-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>`
    mikKnapp.classList.toggle('spelar', nytt === 'spelar')
    mikKnapp.innerHTML = nytt === 'spelar'
      ? `${STOPP}<span>Stoppa</span>`
      : `${MIKROFON}<span>Spela in</span>`
    mikKnapp.disabled = Boolean(nytt && nytt !== 'spelar')
    skapaKnapp.disabled = mall.disabled = målVal.disabled = historikVal.disabled =
      textFält.readOnly = Boolean(nytt)
  }

  function formateraTid(ms) {
    const sekunder = Math.floor(ms / 1000)
    return `${Math.floor(sekunder / 60)}:${String(sekunder % 60).padStart(2, '0')}`
  }

  async function börjaSpelaIn() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      status('Mikrofonen kräver HTTPS i den här webbläsaren. Klistra in text i stället.', 'fel')
      return
    }
    const försök = {}
    begäran = försök
    sättLäge('väntar')
    status('Väntar på mikrofonen…')
    try {
      const ljud = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (begäran !== försök) {
        ljud.getTracks().forEach(spår => spår.stop())
        return
      }
      stream = ljud
    } catch (fel) {
      if (begäran !== försök) return
      sättLäge('')
      status(`Mikrofonen nekades: ${fel.message}. Klistra in text i stället.`, 'fel')
      return
    }

    const typ = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
        ? 'audio/ogg;codecs=opus'
        : ''
    try {
      rec = typ ? new MediaRecorder(stream, { mimeType: typ }) : new MediaRecorder(stream)
      rec.start(250)
    } catch (fel) {
      frigörInspelning()
      sättLäge('')
      status(`Kunde inte starta inspelningen: ${fel.message}`, 'fel')
      return
    }

    bitar = []
    startTid = Date.now()
    rec.ondataavailable = (händelse) => {
      if (händelse.data?.size) bitar.push(händelse.data)
    }
    rec.onstop = () => {
      const blob = new Blob(bitar, { type: rec.mimeType || 'audio/webm' })
      const kasta = kastaInspelning
      frigörInspelning()
      if (kasta) {
        sättLäge('')
      } else if (blob.size > 0) skickaLjud(blob)
      else {
        sättLäge('')
        status('Inget ljud spelades in.', 'fel')
      }
    }
    sättLäge('spelar')
    status('Spelar in 0:00 — klicka igen för att stoppa')
    timer = setInterval(() => {
      status(`Spelar in ${formateraTid(Date.now() - startTid)} — klicka igen för att stoppa`)
    }, 500)
  }

  function frigörInspelning() {
    clearInterval(timer)
    timer = null
    if (rec) {
      // Ett sent stopp från en avbruten inspelning får inte röra nästa.
      rec.onstop = null
      rec.ondataavailable = null
      rec = null
    }
    stream?.getTracks().forEach((spår) => spår.stop())
    stream = null
    bitar = []
    kastaInspelning = false
  }

  function stoppaInspelning() {
    if (!rec) return
    try {
      sättLäge('stoppar')
      rec.stop()
    } catch {
      frigörInspelning()
      sättLäge('')
      status('Inspelningen avbröts. Försök igen.', 'fel')
    }
  }

  async function tolkaSvar(svar, signal) {
    let data = null
    try {
      data = await svar.json()
    } catch {
      data = null
    }
    if (signal.aborted) return
    if (!svar.ok) {
      sättLäge('')
      status(data?.fel ?? `Kunde inte skapa (${svar.status})`, 'fel')
      return
    }
    if (data?.transkript) {
      textFält.value = data.transkript
      minnsFråga(data.transkript)
    }
    const mål = MÅL_ETIKETT[data?.app] ?? 'skrivaren'
    status(`Klart: ${data.titel || 'Namnlös'} — öppnar ${mål}…`, 'klar')
    sättLäge('klar')
    navigering = setTimeout(() => {
      window.location.href = urlFör(data)
    }, 1100)
  }

  async function skickaLjud(blob) {
    sättLäge('tanker')
    status('Transkriberar lokalt…')
    const kontroll = new AbortController()
    abort = kontroll
    try {
      const mål = målVal.value ? `&mal=${encodeURIComponent(målVal.value)}` : ''
      const svar = await fetch(`/api/ai/skapa?app=${encodeURIComponent(app)}${mål}`, {
        method: 'POST',
        headers: { 'content-type': blob.type || 'audio/webm' },
        body: blob,
        signal: kontroll.signal,
      })
      await tolkaSvar(svar, kontroll.signal)
    } catch (fel) {
      if (kontroll.signal.aborted) return
      sättLäge('')
      status(`Kunde inte nå AI-tjänsten: ${fel.message}`, 'fel')
    } finally {
      if (abort === kontroll) abort = null
    }
  }

  async function skickaText() {
    const text = textFält.value.trim()
    if (!text) {
      status('Skriv eller tala in en uppgift först.', 'fel')
      textFält.focus()
      return
    }
    minnsFråga(text)
    sättLäge('tanker')
    status('Skapar innehåll…')
    const kontroll = new AbortController()
    abort = kontroll
    try {
      const svar = await fetch('/api/ai/text', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, app, ...(målVal.value ? { mal: målVal.value } : {}) }),
        signal: kontroll.signal,
      })
      await tolkaSvar(svar, kontroll.signal)
    } catch (fel) {
      if (kontroll.signal.aborted) return
      sättLäge('')
      status(`Kunde inte nå AI-tjänsten: ${fel.message}`, 'fel')
    } finally {
      if (abort === kontroll) abort = null
    }
  }

  function öppnaPanel() {
    panel.hidden = false
    orb.setAttribute('aria-expanded', 'true')
    textFält.focus()
  }

  function stängPanel() {
    // Panelen ska alltid gå att stänga. Avbryt pågående arbete i stället
    // för att låsa gränssnittet tills ett svar råkar komma.
    begäran = null
    clearTimeout(navigering)
    status('')
    if (läge === 'klar' || läge === 'väntar') sättLäge('')
    if (läge === 'stoppar') kastaInspelning = true
    if (läge === 'spelar') {
      kastaInspelning = true
      stoppaInspelning()
    }
    if (läge === 'tanker') {
      abort?.abort()
      abort = null
      sättLäge('')
    }
    panel.hidden = true
    orb.focus()
    orb.setAttribute('aria-expanded', 'false')
  }

  orb.addEventListener('click', () => {
    if (!panel.hidden) {
      if (läge === 'spelar') stoppaInspelning()
      else stängPanel()
      return
    }
    öppnaPanel()
  })

  mikKnapp.addEventListener('click', () => {
    if (läge === 'spelar') stoppaInspelning()
    else if (läge !== 'tanker') börjaSpelaIn()
  })

  skapaKnapp.addEventListener('click', skickaText)
  stängKnapp.addEventListener('click', stängPanel)
  panel.addEventListener('keydown', (händelse) => {
    if (händelse.key === 'Escape') stängPanel()
  })
  document.addEventListener('keydown', (händelse) => {
    if (händelse.key === 'Escape' && !panel.hidden) stängPanel()
  })
}
