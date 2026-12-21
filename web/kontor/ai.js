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

export function initieraAI({ app = 'dokument', hämtaTråd = null, hämtaAnteckningar = null } = {}) {
  if (document.querySelector('.ai-orb')) return
  const etikett = ETIKETTER[app] ?? 'ting'

  const orb = document.createElement('button')
  orb.type = 'button'
  orb.className = 'ai-orb'
  orb.setAttribute('aria-label', `Lokal AI i ${etikett}, förslag och röst`)
  orb.innerHTML = `${MIKROFON}<span class="ai-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>`

  const panel = document.createElement('section')
  panel.className = 'ai-panel'
  panel.hidden = true
  panel.setAttribute('aria-label', 'Lokal AI')
  panel.innerHTML = `
    <header class="ai-topp">
      <div>
        <strong>Lokal AI</strong>
        <span class="ai-under">till ${etikett}</span>
      </div>
      <button type="button" class="ai-stang" aria-label="Stäng">×</button>
    </header>
    <select class="ai-val" aria-label="AI-åtgärd">
      <option value="">Skapa direkt med röst eller text</option>
      <option value="sammanfatta">Sammanfatta</option>
      ${hämtaTråd ? '<option value="svar">Föreslå svar</option>' : ''}
      <option value="uppgifter">Plocka ut uppgifter</option>
      <option value="presentation">Gör ett presentationsutkast</option>
    </select>
    <div class="ai-direkt">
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
    </div>
    <div class="ai-granska" hidden>
      <p class="ai-hjalp">Granska eller klistra in underlaget. Bara texten i rutan går till den lokala modellen när du ber om ett förslag.</p>
      <textarea class="ai-underlag" rows="6" aria-label="Underlag för förslag"></textarea>
      <div class="ai-utkast" hidden>
        <p class="ai-hjalp"></p>
        <textarea class="ai-forslag" rows="7" aria-label="Redigera förslag"></textarea>
      </div>
    </div>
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

  const val = panel.querySelector('.ai-val')
  const underlag = panel.querySelector('.ai-underlag')
  const utkast = panel.querySelector('.ai-utkast')
  const förslag = panel.querySelector('.ai-forslag')
  const åtgärder = {
    sammanfatta: ['Spara nytt dokument', 'Granska sammanfattningen. Originalet lämnas kvar.'],
    svar: ['Öppna i Svara', 'Granska svaret. Du skickar det själv i Mail.'],
    uppgifter: ['Lägg i Uppgifter', 'En uppgift per rad. Ta bort rader du inte vill ha.'],
    presentation: ['Spara presentation', 'En bild per rad. Skriv rubrik och text med | emellan.'],
  }
  const hämtaKälla = hämtaTråd ?? hämtaAnteckningar
  let källa
  val.addEventListener('change', () => {
    const granskar = Boolean(val.value)
    panel.querySelector('.ai-direkt').hidden = granskar
    panel.querySelector('.ai-granska').hidden = !granskar
    mikKnapp.hidden = granskar
    utkast.hidden = true
    underlag.readOnly = false
    skapaKnapp.textContent = granskar ? 'Föreslå lokalt' : 'Skapa'
    status('')
    if (!granskar) return
    källa = hämtaKälla?.()
    const dokument = app === 'dokument' && document.querySelector('#redigerare:not([hidden])')
    underlag.value = dokument ? dokument.querySelector('#dok-innehall').innerText
      : källa?.text ?? textFält.value
    underlag.focus()
  })

  async function granska() {
    const sparar = !utkast.hidden
    const text = (sparar ? förslag : underlag).value.trim()
    if (!text || text.length > 50000) return status('Ange mellan 1 och 50 000 tecken.', 'fel')
    if (val.value === 'svar') {
      if (!källa) return status('Öppna en brevtråd och välj Föreslå svar igen.', 'fel')
      if (sparar) {
        if (!källa.svara(text)) return status('Kontrollera att rätt tråd är öppen och stäng andra utkast.', 'fel')
        val.value = ''
        val.dispatchEvent(new Event('change'))
        stängPanel()
        return
      }
    }
    const kontroll = new AbortController()
    abort = kontroll
    sättLäge('tanker')
    status(sparar ? 'Sparar…' : 'Läser underlaget lokalt…')
    try {
      const svar = await fetch(sparar ? '/api/ai/godkann' : '/api/ai/forslag', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ val: val.value, text }),
        signal: kontroll.signal,
      })
      if (sparar) return await tolkaSvar(svar, kontroll.signal)
      const data = await svar.json()
      if (kontroll.signal.aborted) return
      sättLäge('')
      if (!svar.ok) return status(data.fel || 'Kunde inte skapa förslaget.', 'fel')
      const [knapp, råd] = åtgärder[val.value]
      utkast.querySelector('p').textContent = råd
      skapaKnapp.textContent = knapp
      utkast.hidden = false
      underlag.readOnly = true
      förslag.value = data.text
      förslag.focus()
      status('Förslag. Inget har sparats.')
    } catch {
      if (kontroll.signal.aborted) return
      sättLäge('')
      status(sparar ? 'Kontrollera om innehållet sparades innan du försöker igen.' : 'Kunde inte nå modellen.', 'fel')
    } finally {
      if (abort === kontroll) abort = null
    }
  }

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
    val.disabled = förslag.readOnly = Boolean(nytt)
    underlag.readOnly = Boolean(nytt) || !utkast.hidden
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
    // Ett förslag kan komma från ett pågående möte eller osparad text.
    if (val.value) {
      status('Sparat. ', 'klar')
      const länk = document.createElement('a')
      länk.textContent = `Öppna i ${mål} i en ny flik`
      länk.href = urlFör(data)
      länk.target = '_blank'
      länk.rel = 'noopener'
      statusFält.append(länk)
      sättLäge('klar')
      länk.focus()
      return
    }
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
    // Byt alltid underlag vid nytt möte eller ny tråd. Inom samma
    // samtal bevaras egna ändringar och påbörjade förslag.
    if (!läge && val.value && hämtaKälla) {
      const aktuell = hämtaKälla()
      if (aktuell?.id !== källa?.id ||
          (utkast.hidden && underlag.value === källa?.text && aktuell?.text !== källa.text)) {
        val.dispatchEvent(new Event('change'))
      }
    }
    panel.hidden = false
    orb.setAttribute('aria-expanded', 'true')
    if (val.value) (utkast.hidden ? underlag : förslag).focus()
    else textFält.focus()
  }

  function stängPanel() {
    // Panelen ska alltid gå att stänga. Avbryt pågående arbete i stället
    // för att låsa gränssnittet tills ett svar råkar komma.
    begäran = null
    clearTimeout(navigering)
    status('')
    if (läge === 'klar' && val.value) {
      val.value = ''
      val.dispatchEvent(new Event('change'))
    }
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

  skapaKnapp.addEventListener('click', () => val.value ? granska() : skickaText())
  stängKnapp.addEventListener('click', stängPanel)
  panel.addEventListener('keydown', (händelse) => {
    if (händelse.key === 'Escape') stängPanel()
  })
  document.addEventListener('keydown', (händelse) => {
    if (händelse.key === 'Escape' && !panel.hidden) stängPanel()
  })

  // Mobilvyn döljer mikrofonen när en tråd eller ett möte är öppet.
  return () => {
    öppnaPanel()
    if (!läge && !val.value) {
      val.value = hämtaTråd ? 'sammanfatta' : 'uppgifter'
      val.dispatchEvent(new Event('change'))
    }
  }
}
