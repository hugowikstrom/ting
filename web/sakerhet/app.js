// Säkerhetssidan: passkeys, enheter som kan godkänna en inloggning och
// koden i sms. Här registreras de nya vägarna, och här svarar man på frågan
// "Logga in på ting nu?" när någon loggar in någon annanstans.

import { bekräfta, fråga } from '/kontor/bekraftelse.js'
import { skapaBesked } from '/kontor/besked.js'

const besked = skapaBesked(document.querySelector('#besked'))

const passkeyLista = document.querySelector('#passkeyLista')
const passkeyTom = document.querySelector('#passkeyTom')
const passkeyVarning = document.querySelector('#passkeyVarning')
const passkeyNy = document.querySelector('#passkeyNy')
const enhetLista = document.querySelector('#enhetLista')
const enhetTom = document.querySelector('#enhetTom')
const enhetVarning = document.querySelector('#enhetVarning')
const enhetNy = document.querySelector('#enhetNy')
const smsDel = document.querySelector('#smsDel')
const smsNu = document.querySelector('#smsNu')
const smsFormular = document.querySelector('#smsFormular')
const smsNummer = document.querySelector('#smsNummer')
const smsKodSteg = document.querySelector('#smsKodSteg')
const smsKod = document.querySelector('#smsKod')
const smsTaBort = document.querySelector('#smsTaBort')
const fragor = document.querySelector('#fragor')
const fragorLista = document.querySelector('#fragorLista')

let smsId = null
let uppdatering = null

function el(tagg, klass, text) {
  const nod = document.createElement(tagg)
  if (klass) nod.className = klass
  if (text !== undefined) nod.textContent = text
  return nod
}

function tidtext(ms) {
  if (!ms) return ''
  return new Date(ms).toLocaleString('sv-SE', {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

function tillBytes(text) {
  const rå = atob(String(text).replace(/-/g, '+').replace(/_/g, '/'))
  const ut = new Uint8Array(rå.length)
  for (let i = 0; i < rå.length; i += 1) ut[i] = rå.charCodeAt(i)
  return ut
}

function frånBytes(buffert) {
  const byten = new Uint8Array(buffert)
  let text = ''
  for (const byte of byten) text += String.fromCharCode(byte)
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function hamta(stig, kropp, metod) {
  const svar = await fetch(stig, {
    method: metod ?? (kropp ? 'POST' : 'GET'),
    headers: { ...(kropp ? { 'content-type': 'application/json' } : {}), accept: 'application/json' },
    ...(kropp ? { body: JSON.stringify(kropp) } : {}),
  })
  const data = svar.status === 204 ? null : await svar.json().catch(() => null)
  // Bara ett verkligt tappat sessionsläge ska skicka en till inloggningen.
  if (svar.status === 401 && data?.fel === 'Inte inloggad') {
    window.location.replace('/inloggning?nasta=' + encodeURIComponent(window.location.pathname + window.location.search))
    return { svar, data: null }
  }
  return { svar, data }
}

// ——— frågan "Logga in på ting nu?" ————————————————————————————

function ritaFragor(lista) {
  fragorLista.replaceChildren()
  fragor.hidden = !lista.length
  for (const post of lista) {
    const kort = el('div', 'sakerhet-fraga')
    kort.append(el('p', 'sakerhet-fraga-rubrik', 'Logga in på ting nu?'))
    const fakta = el('dl', 'sakerhet-fakta')
    for (const [namn, värde] of [
      ['Var ifrån', post.plats === post.ip ? post.ip : `${post.plats} (${post.ip})`],
      ['Webbläsare', post.webblasare],
      ['När', tidtext(post.skapad)],
    ]) {
      fakta.append(el('dt', null, namn), el('dd', null, värde))
    }
    kort.append(fakta)
    kort.append(el('p', 'sakerhet-fraga-kodrubrik', 'Siffrorna ska vara samma som där du loggar in'))
    kort.append(el('p', 'sakerhet-fraga-kod', post.kontrollkod))
    kort.append(el('p', 'sakerhet-fraga-not', 'Känner du inte igen det här ska du neka. Ditt konto är orört så länge.'))

    const knappar = el('div', 'sakerhet-knappar')
    const ja = el('button', 'knapp-liten knapp-primar', 'Godkänn')
    ja.type = 'button'
    ja.dataset.godkann = post.fraga
    const nej = el('button', 'knapp-liten knapp-neka', 'Neka')
    nej.type = 'button'
    nej.dataset.neka = post.fraga
    ja.addEventListener('click', () => svaraPaFraga(post.fraga, 'godkann'))
    nej.addEventListener('click', () => svaraPaFraga(post.fraga, 'neka'))
    knappar.append(nej, ja)
    kort.append(knappar)
    fragorLista.append(kort)
  }
  if (lista.length) fragor.querySelector('h2').scrollIntoView({ block: 'nearest' })
}

async function svaraPaFraga(fraga, svar) {
  const { svar: res, data } = await hamta('/api/autentisering/godkannande/svara', { fraga, svar })
  if (!res.ok) {
    besked.visa(data?.fel ?? 'Frågan gäller inte längre.')
  } else {
    besked.visa(data.fraga.status === 'godkand' ? 'Inloggningen godkänd.' : 'Inloggningen nekad.')
  }
  await ladda()
}

// ——— passkeys ——————————————————————————————————————————————————

function stödjerPasskey() {
  return Boolean(window.PublicKeyCredential && navigator.credentials?.create)
}

function ritaPasskeys(lista) {
  passkeyLista.replaceChildren()
  passkeyTom.hidden = Boolean(lista.length)
  for (const post of lista) {
    const rad = el('li', 'sakerhet-post')
    const text = el('div', 'sakerhet-post-text')
    text.append(el('p', 'sakerhet-post-namn', post.namn))
    const detaljer = [`Tillagd ${tidtext(post.skapad)}`]
    detaljer.push(post.senast ? `senast använd ${tidtext(post.senast)}` : 'aldrig använd än')
    if (post.sakerhetskopierad) detaljer.push('säkerhetskopierad till ditt konto hos enhetens tillverkare')
    text.append(el('p', 'sakerhet-post-detalj', detaljer.join(' · ')))
    rad.append(text)
    const knappar = el('div', 'sakerhet-knappar')
    const byt = el('button', 'knapp-liten', 'Byt namn')
    byt.type = 'button'
    byt.addEventListener('click', () => bytNamn(post))
    const bort = el('button', 'knapp-liten knapp-neka', 'Ta bort')
    bort.type = 'button'
    bort.addEventListener('click', () => taBortPasskey(post))
    knappar.append(byt, bort)
    rad.append(knappar)
    passkeyLista.append(rad)
  }
}

async function laggTillPasskey() {
  if (!stödjerPasskey()) {
    besked.visa('Den här webbläsaren kan inte hantera passkeys.')
    return
  }
  passkeyNy.disabled = true
  try {
    const start = await hamta('/api/autentisering/passkey/registrera/start', {})
    if (!start.svar.ok) {
      besked.visa(start.data?.fel ?? 'Kunde inte börja.')
      return
    }
    if (start.data.fullt) {
      besked.visa('Du har redan så många passkeys som ryms. Ta bort en först.')
      return
    }
    const uppgift = await navigator.credentials.create({
      publicKey: {
        challenge: tillBytes(start.data.challenge),
        rp: { id: start.data.rpId, name: 'ting' },
        user: {
          id: tillBytes(start.data.anvandare.id),
          name: start.data.anvandare.namn,
          displayName: start.data.anvandare.visningsnamn,
        },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
        excludeCredentials: start.data.uteslut.map((post) => ({
          type: 'public-key',
          id: tillBytes(post.id),
          ...(post.transporter.length ? { transports: post.transporter } : {}),
        })),
        attestation: 'none',
        timeout: 60_000,
      },
    })
    if (!uppgift) return
    const namn = await fråga({
      titel: 'Vad ska passkeyn heta?',
      etikett: 'Namn',
      platshållare: 'Till exempel Min telefon',
      standardvärde: gissaNamn(),
      bekräftaText: 'Spara',
    })
    if (namn === null) return
    const sparad = await hamta('/api/autentisering/passkey/registrera', {
      namn,
      transporter: uppgift.response.getTransports?.() ?? [],
      svar: {
        clientDataJSON: frånBytes(uppgift.response.clientDataJSON),
        attestationObject: frånBytes(uppgift.response.attestationObject),
      },
    })
    if (!sparad.svar.ok) {
      besked.visa(sparad.data?.fel ?? 'Passkeyn kunde inte sparas.')
      return
    }
    besked.visa('Passkeyn är tillagd.')
    await ladda()
  } catch (fel) {
    if (fel?.name === 'InvalidStateError') {
      besked.visa('Den här enheten har redan en passkey för ditt konto.')
    } else if (fel?.name !== 'NotAllowedError' && fel?.name !== 'AbortError') {
      besked.visa('Enheten ville inte skapa någon passkey.')
    }
  } finally {
    passkeyNy.disabled = false
  }
}

function gissaNamn() {
  const agent = navigator.userAgent
  if (/iPhone/.test(agent)) return 'iPhone'
  if (/iPad/.test(agent)) return 'iPad'
  if (/Android/.test(agent)) return 'Android-telefon'
  if (/Macintosh/.test(agent)) return 'Mac'
  if (/Windows/.test(agent)) return 'Windows-dator'
  return 'Den här enheten'
}

async function bytNamn(post) {
  const namn = await fråga({
    titel: 'Byt namn',
    etikett: 'Namn',
    standardvärde: post.namn,
    bekräftaText: 'Spara',
  })
  if (namn === null || namn === post.namn) return
  await hamta('/api/autentisering/passkey/byt-namn', { id: post.id, namn })
  await ladda()
}

async function taBortPasskey(post) {
  const säker = await bekräfta({
    titel: 'Ta bort passkeyn?',
    text: `${post.namn} kan då inte längre logga in. Du kan lägga till en ny när som helst.`,
  })
  if (!säker) return
  await hamta('/api/autentisering/passkey/ta-bort', { id: post.id })
  besked.visa('Passkeyn är borttagen.')
  await ladda()
}

// ——— enheter som kan svara ————————————————————————————————————

function ritaEnheter(lista) {
  enhetLista.replaceChildren()
  enhetTom.hidden = Boolean(lista.length)
  for (const post of lista) {
    const rad = el('li', 'sakerhet-post')
    const text = el('div', 'sakerhet-post-text')
    text.append(el('p', 'sakerhet-post-namn', post.namn))
    text.append(el('p', 'sakerhet-post-detalj',
      `${post.webblasare} · tillagd ${tidtext(post.skapad)}`))
    rad.append(text)
    const knappar = el('div', 'sakerhet-knappar')
    const bort = el('button', 'knapp-liten knapp-neka', 'Ta bort')
    bort.type = 'button'
    bort.addEventListener('click', async () => {
      const säker = await bekräfta({
        titel: 'Ta bort enheten?',
        text: `${post.namn} får då inga fler frågor om inloggning.`,
      })
      if (!säker) return
      await hamta('/api/autentisering/push/ta-bort', { id: post.id })
      besked.visa('Enheten är borttagen.')
      await ladda()
    })
    knappar.append(bort)
    rad.append(knappar)
    enhetLista.append(rad)
  }
}

async function laggTillEnhet() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    besked.visa('Den här webbläsaren kan inte ta emot aviseringar.')
    return
  }
  enhetNy.disabled = true
  try {
    const registrering = await navigator.serviceWorker.register('/service-worker.js')
    await navigator.serviceWorker.ready
    const tillstånd = await Notification.requestPermission()
    if (tillstånd !== 'granted') {
      besked.visa('Utan tillåtna aviseringar kan frågan inte komma fram.')
      return
    }
    const nyckel = await hamta('/api/autentisering/push/nyckel')
    if (!nyckel.svar.ok) {
      besked.visa('Kunde inte hämta serverns nyckel.')
      return
    }
    const befintlig = await registrering.pushManager.getSubscription()
    const prenumeration = befintlig ?? await registrering.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: tillBytes(nyckel.data.nyckel),
    })
    const json = prenumeration.toJSON()
    const namn = await fråga({
      titel: 'Vad ska enheten heta?',
      etikett: 'Namn',
      standardvärde: gissaNamn(),
      bekräftaText: 'Spara',
    })
    if (namn === null) return
    const sparad = await hamta('/api/autentisering/push/registrera', {
      endpoint: json.endpoint,
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth,
      namn,
    })
    if (!sparad.svar.ok) {
      besked.visa(sparad.data?.fel ?? 'Enheten kunde inte sparas.')
      return
    }
    besked.visa('Enheten kan nu godkänna inloggningar.')
    await ladda()
  } catch {
    besked.visa('Aviseringarna kunde inte slås på här.')
  } finally {
    enhetNy.disabled = false
  }
}

function visaTillstand() {
  if (!('Notification' in window)) {
    enhetVarning.textContent = 'Den här webbläsaren kan inte ta emot aviseringar.'
    enhetVarning.hidden = false
    enhetNy.disabled = true
    return
  }
  if (Notification.permission === 'denied') {
    enhetVarning.textContent = 'Aviseringar är blockerade för ting i den här webbläsaren. Släpp fram dem i webbläsarens inställningar först.'
    enhetVarning.hidden = false
  }
}

// ——— sms ————————————————————————————————————————————————————————

function ritaSms(sms) {
  smsDel.hidden = !sms.påslaget
  if (!sms.påslaget) return
  const har = Boolean(sms.maskerat)
  smsNu.hidden = !har
  smsTaBort.hidden = !har
  smsFormular.hidden = har
  if (har) {
    smsNu.textContent = `Koder går till ${sms.maskerat}, bekräftat ${tidtext(sms.verifierad)}.`
  }
}

async function begarSmsKod() {
  const nummer = smsNummer.value.trim()
  if (!nummer) {
    besked.visa('Skriv numret med landskod, till exempel +46701234567.')
    smsNummer.focus()
    return
  }
  smsBegarKnapp.disabled = true
  try {
    const { svar, data } = await hamta('/api/autentisering/sms/nummer', { nummer })
    if (!svar.ok) {
      besked.visa(data?.fel ?? 'Kunde inte skicka något sms.')
      return
    }
    smsId = data.id
    smsKod.value = ''
    smsFormular.hidden = true
    smsKodSteg.hidden = false
    besked.visa(`En kod är på väg till ${data.maskerat}.`)
    smsKod.focus()
  } finally {
    smsBegarKnapp.disabled = false
  }
}

async function bekraftaSms() {
  const kod = smsKod.value.trim()
  if (!/^\d{6}$/.test(kod)) {
    besked.visa('Koden är sex siffror.')
    smsKod.focus()
    return
  }
  const { svar, data } = await hamta('/api/autentisering/sms/bekrafta', { id: smsId, kod })
  if (!svar.ok) {
    besked.visa(data?.fel ?? 'Koden godtogs inte.')
    smsKod.select()
    return
  }
  smsKodSteg.hidden = true
  besked.visa('Numret är bekräftat.')
  await ladda()
}

// ——— sidan ——————————————————————————————————————————————————————

async function ladda() {
  const { svar, data } = await hamta('/api/autentisering/sakerhet')
  if (!svar.ok || !data) return
  ritaPasskeys(data.passkeys)
  ritaEnheter(data.enheter)
  ritaSms(data.sms)
  ritaFragor(data.fragor)
  if (!stödjerPasskey()) {
    passkeyVarning.textContent = 'Den här webbläsaren kan inte hantera passkeys. Du kan ändå se och ta bort dem du har.'
    passkeyVarning.hidden = false
    passkeyNy.disabled = true
  } else if (!data.passkeyMöjligt) {
    passkeyVarning.textContent = 'Passkeys kräver https. På den här adressen går det inte att lägga till någon.'
    passkeyVarning.hidden = false
    passkeyNy.disabled = true
  }
}

const smsBegarKnapp = document.querySelector('#smsBegar')
passkeyNy.addEventListener('click', laggTillPasskey)
enhetNy.addEventListener('click', laggTillEnhet)
smsBegarKnapp.addEventListener('click', begarSmsKod)
document.querySelector('#smsBekrafta').addEventListener('click', bekraftaSms)
document.querySelector('#smsAvbryt').addEventListener('click', () => {
  smsKodSteg.hidden = true
  smsFormular.hidden = false
  smsId = null
})
smsKod.addEventListener('keydown', (händelse) => {
  if (händelse.key === 'Enter') {
    händelse.preventDefault()
    bekraftaSms()
  }
})
smsNummer.addEventListener('keydown', (händelse) => {
  if (händelse.key === 'Enter') {
    händelse.preventDefault()
    begarSmsKod()
  }
})
document.querySelector('#smsTaBort').addEventListener('click', async () => {
  const säker = await bekräfta({
    titel: 'Ta bort numret?',
    text: 'Du kan då inte logga in med en kod i sms.',
  })
  if (!säker) return
  await hamta('/api/autentisering/sms/ta-bort', {})
  besked.visa('Numret är borttaget.')
  await ladda()
})

// Trycker man på aviseringen medan sidan redan är öppen säger
// tjänstearbetaren till, och frågan hämtas på nytt.
navigator.serviceWorker?.addEventListener?.('message', (händelse) => {
  if (händelse.data?.typ === 'godkannande') ladda()
})

// Väntar en fråga ska den synas direkt, och sidan hålls färsk medan man är
// kvar — frågan gäller ju bara i två minuter.
visaTillstand()
ladda()
uppdatering = setInterval(() => {
  if (document.visibilityState === 'visible') ladda()
}, 10_000)
window.addEventListener('pagehide', () => clearInterval(uppdatering))
