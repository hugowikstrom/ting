// Inloggningssidan är avsiktligt fristående: den laddar ingen delad appmodul
// och fungerar innan en session finns.
//
// Huvudvägen är inloggningslänken: man anger sin e-post, får ett mejl och
// klickar på länken. Lösenord finns kvar som andrahandsval på samma sida.

const form = document.querySelector('#inloggningsform')
const epost = document.querySelector('#epost')
const losenord = document.querySelector('#losenord')
const knapp = document.querySelector('#inloggningsknapp')
const lankKnapp = document.querySelector('#lankKnapp')
const fel = document.querySelector('#inloggningsfel')
const demokonton = document.querySelector('#demokonton')
const skickad = document.querySelector('#lankSkickad')
const lankAdress = document.querySelector('#lankAdress')
const lankExtra = document.querySelector('#lankExtra')
const rubrik = document.querySelector('.inloggning-topp h1')
const RUBRIK = rubrik.textContent
const LANKTEXT = lankKnapp.innerHTML

function nastaSida() {
  const nasta = new URLSearchParams(window.location.search).get('nasta')
  if (typeof nasta !== 'string' || !nasta.startsWith('/') || nasta.startsWith('//')) {
    return '/'
  }
  return nasta
}

function visaFel(text, fält) {
  döljFel()
  if (fält) {
    fält.after(fel)
    fält.setAttribute('aria-invalid', 'true')
    fält.setAttribute('aria-describedby', fel.id)
  } else {
    lankKnapp.after(fel)
  }
  fel.textContent = text
  fel.hidden = false
  fält?.focus()
}

function döljFel() {
  if (fel.hidden) return
  for (const fält of [epost, losenord]) {
    fält.removeAttribute('aria-invalid')
    fält.removeAttribute('aria-describedby')
  }
  fel.hidden = true
  fel.textContent = ''
}

epost.addEventListener('input', döljFel)
losenord.addEventListener('input', döljFel)

function visaFormulär() {
  skickad.hidden = true
  godkannVantar.hidden = true
  smsSteg.hidden = true
  stoppaPollning()
  form.hidden = false
  rubrik.textContent = RUBRIK
}

// ——— de tre nya vägarna ————————————————————————————————————————
//
// Passkey behöver varken adress eller lösenord: webbläsaren vet själv vilka
// nycklar den har för ting. Frågan till telefonen och sms utgår från
// e-postadressen i fältet ovan, och visas bara när servern säger att de går.

const passkeyKnapp = document.querySelector('#passkeyKnapp')
const passkeyHjalp = document.querySelector('#passkeyhjalp')
const passkeyEller = document.querySelector('#passkeyEller')
const andraVagar = document.querySelector('#andraVagar')
const godkannKnapp = document.querySelector('#godkannKnapp')
const godkannHjalp = document.querySelector('#godkannhjalp')
const smsKnapp = document.querySelector('#smsKnapp')
const smsHjalp = document.querySelector('#smshjalp')
const godkannVantar = document.querySelector('#godkannVantar')
const godkannKod = document.querySelector('#godkannKod')
const godkannTid = document.querySelector('#godkannTid')
const godkannFel = document.querySelector('#godkannFel')
const smsSteg = document.querySelector('#smsSteg')
const smsAdress = document.querySelector('#smsAdress')
const smsKodFält = document.querySelector('#smsKod')
const smsSkicka = document.querySelector('#smsSkicka')
const smsFel = document.querySelector('#smsFel')

let pollning = null
let nedräkning = null
let smsId = null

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

async function hamta(stig, kropp) {
  const svar = await fetch(stig, {
    method: kropp ? 'POST' : 'GET',
    headers: { ...(kropp ? { 'content-type': 'application/json' } : {}), accept: 'application/json' },
    ...(kropp ? { body: JSON.stringify(kropp) } : {}),
  })
  const data = await svar.json().catch(() => null)
  return { svar, data }
}

function stoppaPollning() {
  clearInterval(pollning)
  clearInterval(nedräkning)
  pollning = null
  nedräkning = null
}

function stödjerPasskey() {
  return Boolean(window.PublicKeyCredential && navigator.credentials?.get)
}

async function loggaInMedPasskey() {
  döljFel()
  passkeyKnapp.disabled = true
  const text = passkeyKnapp.innerHTML
  passkeyKnapp.textContent = 'Väntar på enheten…'
  try {
    const start = await hamta('/api/autentisering/passkey/start', {})
    if (!start.svar.ok) {
      visaFel(start.data?.fel ?? 'Passkeys går inte att använda här.')
      return
    }
    const uppgift = await navigator.credentials.get({
      publicKey: {
        challenge: tillBytes(start.data.challenge),
        rpId: start.data.rpId,
        userVerification: 'preferred',
        timeout: 60_000,
      },
    })
    if (!uppgift) {
      visaFel('Ingen passkey valdes.')
      return
    }
    const inne = await hamta('/api/autentisering/passkey/logga-in', {
      id: uppgift.id,
      svar: {
        clientDataJSON: frånBytes(uppgift.response.clientDataJSON),
        authenticatorData: frånBytes(uppgift.response.authenticatorData),
        signature: frånBytes(uppgift.response.signature),
        ...(uppgift.response.userHandle ? { userHandle: frånBytes(uppgift.response.userHandle) } : {}),
      },
    })
    if (!inne.svar.ok) {
      visaFel(inne.data?.fel ?? 'Passkeyn godtogs inte.')
      return
    }
    window.location.replace(nastaSida())
  } catch (fel) {
    // Avbryter man dialogen i webbläsaren är det inget fel att visa.
    if (fel?.name !== 'NotAllowedError' && fel?.name !== 'AbortError') {
      visaFel('Passkeyn kunde inte användas på den här enheten.')
    }
  } finally {
    passkeyKnapp.disabled = false
    passkeyKnapp.innerHTML = text
  }
}

function giltigAdress() {
  const adress = epost.value.trim()
  if (!adress || !epost.checkValidity()) {
    visaFel('Skriv en e-postadress i formatet namn@exempel.se.', epost)
    return null
  }
  return adress
}

function visaKvarTid(utgang) {
  function skriv() {
    const kvar = Math.max(0, Math.round((utgang - Date.now()) / 1000))
    godkannTid.textContent = kvar
      ? `Frågan gäller i ${Math.floor(kvar / 60)}.${String(kvar % 60).padStart(2, '0')} till.`
      : 'Frågan gick ut.'
  }
  skriv()
  nedräkning = setInterval(skriv, 1000)
}

async function begarGodkannande() {
  döljFel()
  const adress = giltigAdress()
  if (!adress) return
  godkannKnapp.disabled = true
  try {
    const { svar, data } = await hamta('/api/autentisering/godkannande/begar', { epost: adress })
    if (!svar.ok) {
      visaFel(data?.fel ?? 'Kunde inte fråga dina enheter.')
      return
    }
    if (!data.finns) {
      visaFel('Den adressen har ingen enhet som kan svara. Lägg till en under Säkerhet när du är inloggad.')
      return
    }
    form.hidden = true
    godkannFel.hidden = true
    godkannVantar.hidden = false
    rubrik.textContent = 'Godkänn inloggningen'
    godkannKod.textContent = data.kontrollkod
    godkannVantar.querySelector('h2').focus()
    visaKvarTid(data.utgang)
    pollning = setInterval(() => kollaGodkannande(data.id), 2000)
    kollaGodkannande(data.id)
  } catch {
    visaFel('Kunde inte nå servern. Försök igen.')
  } finally {
    godkannKnapp.disabled = false
  }
}

async function kollaGodkannande(id) {
  let data
  try {
    ({ data } = await hamta(`/api/autentisering/godkannande/status?id=${encodeURIComponent(id)}`))
  } catch {
    return
  }
  if (!data || data.status === 'vantar') return
  stoppaPollning()
  if (data.status === 'godkand') {
    window.location.replace(nastaSida())
    return
  }
  godkannFel.textContent = data.status === 'nekad'
    ? 'Inloggningen nekades på telefonen. Var det inte du som frågade är kontot orört.'
    : 'Frågan gick ut. Försök igen.'
  godkannFel.hidden = false
}

async function begarSms() {
  döljFel()
  const adress = giltigAdress()
  if (!adress) return
  smsKnapp.disabled = true
  try {
    const { svar, data } = await hamta('/api/autentisering/sms/begar', { epost: adress })
    if (!svar.ok) {
      visaFel(data?.fel ?? 'Kunde inte skicka något sms.')
      return
    }
    if (!data.finns) {
      visaFel('Den adressen har inget kopplat telefonnummer. Lägg till ett under Säkerhet när du är inloggad.')
      return
    }
    smsId = data.id
    smsAdress.textContent = data.maskerat
    smsKodFält.value = ''
    smsFel.hidden = true
    form.hidden = true
    smsSteg.hidden = false
    rubrik.textContent = 'Logga in med sms'
    smsSteg.querySelector('h2').focus()
  } catch {
    visaFel('Kunde inte nå servern. Försök igen.')
  } finally {
    smsKnapp.disabled = false
  }
}

async function loggaInMedSms() {
  smsFel.hidden = true
  const kod = smsKodFält.value.trim()
  if (!/^\d{6}$/.test(kod)) {
    smsFel.textContent = 'Koden är sex siffror.'
    smsFel.hidden = false
    smsKodFält.focus()
    return
  }
  smsSkicka.disabled = true
  smsSkicka.textContent = 'Loggar in…'
  try {
    const { svar, data } = await hamta('/api/autentisering/sms/logga-in', { id: smsId, kod })
    if (!svar.ok) {
      smsFel.textContent = data?.fel ?? 'Koden godtogs inte.'
      smsFel.hidden = false
      smsKodFält.select()
      return
    }
    window.location.replace(nastaSida())
  } catch {
    smsFel.textContent = 'Kunde inte nå servern. Försök igen.'
    smsFel.hidden = false
  } finally {
    smsSkicka.disabled = false
    smsSkicka.textContent = 'Logga in'
  }
}

function visaVagar(vagar) {
  // Passkey kräver både en webbläsare som kan och en adress där den går:
  // https, eller localhost under utveckling. Servern svarar på det senare.
  const passkey = stödjerPasskey() && Boolean(vagar?.passkey)
  passkeyKnapp.hidden = !passkey
  passkeyHjalp.hidden = !passkey
  passkeyEller.hidden = !passkey
  const godkann = Boolean(vagar?.godkannande)
  const sms = Boolean(vagar?.sms)
  godkannKnapp.hidden = !godkann
  godkannHjalp.hidden = !godkann
  smsKnapp.hidden = !sms
  smsHjalp.hidden = !sms
  andraVagar.hidden = !godkann && !sms
}

passkeyKnapp.addEventListener('click', loggaInMedPasskey)
godkannKnapp.addEventListener('click', begarGodkannande)
smsKnapp.addEventListener('click', begarSms)
smsSkicka.addEventListener('click', loggaInMedSms)
smsKodFält.addEventListener('keydown', (händelse) => {
  if (händelse.key === 'Enter') {
    händelse.preventDefault()
    loggaInMedSms()
  }
})
document.querySelector('#godkannAvbryt').addEventListener('click', visaFormulär)
document.querySelector('#smsAvbryt').addEventListener('click', visaFormulär)


async function redanInloggad() {
  try {
    const svar = await fetch('/api/autentisering/status', { headers: { accept: 'application/json' } })
    if (!svar.ok) return
    const data = await svar.json()
    if (data.inloggad) window.location.replace(nastaSida())
    visaVagar(data.vagar)
    if (data.demo) {
      demokonton.hidden = false
      demokonton.textContent = 'Demokonton: hugo@example.org, anna@example.org, erik@example.org, maria@example.org — lösenord demo1234.'
    }
  } catch {
    // Inloggningsformuläret fungerar även om statusanropet misslyckas.
  }
}

async function loggaInMedLösenord() {
  knapp.disabled = true
  knapp.textContent = 'Loggar in…'
  try {
    const svar = await fetch('/api/autentisering/logga-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ epost: epost.value.trim(), losenord: losenord.value }),
    })
    const data = await svar.json().catch(() => null)
    if (!svar.ok) {
      visaFel(data?.fel ?? 'Kunde inte logga in.', svar.status === 401 ? losenord : null)
      losenord.select()
      return
    }
    window.location.replace(nastaSida())
  } catch {
    visaFel('Kunde inte nå servern. Försök igen.')
  } finally {
    knapp.disabled = false
    knapp.textContent = 'Logga in med lösenord'
  }
}

async function skickaLänk() {
  döljFel()
  const adress = epost.value.trim()
  if (!adress || !epost.checkValidity()) {
    visaFel('Skriv en e-postadress i formatet namn@exempel.se.', epost)
    return
  }
  // Adresser utan riktig brevlåda (interna testdomäner) kan inte få någon länk.
  if (/\.(local|localhost|test|invalid)$/i.test(adress)) {
    visaFel('Den adressen har ingen brevlåda. Skriv din riktiga e-postadress, till exempel namn@nattviken.com.', epost)
    epost.select()
    return
  }
  lankKnapp.disabled = true
  lankKnapp.textContent = 'Skickar mejlet…'
  try {
    const svar = await fetch('/api/autentisering/lank/begar', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ epost: adress, nasta: nastaSida() }),
    })
    const data = await svar.json().catch(() => null)
    if (!svar.ok) {
      visaFel(svar.status === 404
        ? 'Inloggningslänkar är inte påslagna på den här servern än. Logga in med lösenord.'
        : data?.fel ?? 'Kunde inte skicka länken.')
      return
    }
    lankAdress.textContent = adress
    lankExtra.replaceChildren()
    const rader = []
    // Adresser utanför de godkända domänerna får bara en länk om kontot redan
    // finns. Säg det tydligt, så att ingen väntar på ett mejl som inte kommer.
    if (data.utanforDoman) {
      rader.push(`Obs: ${adress} ligger utanför de adresser som får skapa konto här. Det kommer bara ett mejl om du redan har ett konto med just den adressen.`)
    } else if (data.begransning) rader.push(data.begransning)
    // Ärligt besked när servern bara har en lokal testbrevlåda: då kommer
    // mejlet aldrig fram, och det ska man inte behöva sitta och vänta på.
    if (data.fangas) rader.push('Obs: den här servern skickar ännu inte mejl ut på internet. Mejlet ligger i serverns lokala brevlåda — be administratören om länken.')
    for (const text of rader) {
      const rad = document.createElement('span')
      rad.textContent = text
      lankExtra.append(rad)
    }
    if (data.demoLank) {
      const länk = document.createElement('a')
      länk.href = data.demoLank
      länk.textContent = 'Demokopia: öppna länken direkt'
      lankExtra.append(länk)
    }
    lankExtra.hidden = !lankExtra.childElementCount
    form.hidden = true
    skickad.hidden = false
    rubrik.textContent = 'Logga in med länk'
    skickad.querySelector('h2').focus()
  } catch {
    visaFel('Kunde inte nå servern. Försök igen.')
  } finally {
    lankKnapp.disabled = false
    lankKnapp.innerHTML = LANKTEXT
  }
}

// Två vägar in. Länken är huvudvägen: formulärets skicka-knapp och Enter i
// e-postfältet mejlar den. Lösenordet används bara när man själv trycker på
// lösenordsknappen eller Enter i lösenordsfältet, så ett lösenord som
// webbläsaren fyllt i av sig självt byter aldrig väg åt en.
function försökMedLösenord() {
  döljFel()
  if (!epost.value.trim() || !epost.checkValidity()) {
    visaFel('Skriv en e-postadress i formatet namn@exempel.se.', epost)
    return
  }
  if (/\.(local|localhost|test|invalid)$/i.test(epost.value.trim())) {
    visaFel(`${epost.value.trim()} är ingen riktig e-postadress. Skriv din riktiga adress och försök igen.`, epost)
    epost.select()
    return
  }
  if (!losenord.value) {
    visaFel('Skriv lösenordet, eller välj att få en länk på mejlen.', losenord)
    return
  }
  loggaInMedLösenord()
}

// Webbläsare som sparat en gammal intern adress fyller gärna i den själva.
// Sådana adresser finns inte längre, så fältet töms direkt.
function rensaInternAdress() {
  if (!/\.(local|localhost|test|invalid)$/i.test(epost.value.trim())) return
  epost.value = ''
  losenord.value = ''
  visaFel('Den adressen finns inte längre. Skriv din riktiga e-postadress.', epost)
}
epost.addEventListener('input', rensaInternAdress)
epost.addEventListener('change', rensaInternAdress)
setTimeout(rensaInternAdress, 1200)

form.addEventListener('submit', (händelse) => {
  händelse.preventDefault()
  if (document.activeElement === losenord) försökMedLösenord()
  else skickaLänk()
})
knapp.addEventListener('click', försökMedLösenord)

document.querySelector('#lankIgen').addEventListener('click', () => {
  visaFormulär()
  skickaLänk()
})
document.querySelector('#lankByt').addEventListener('click', () => {
  visaFormulär()
  epost.select()
})

// Kommer man hit via länken i mejlet löses den in direkt. Det görs med ett
// POST-anrop härifrån (inte av själva sidladdningen) så att en mejlskanner
// som förhandsöppnar länkar inte förbrukar den.
async function lösInLänk() {
  const token = new URLSearchParams(window.location.search).get('lank')
  if (!token) return false
  window.history.replaceState(null, '', '/inloggning')
  form.hidden = true
  rubrik.textContent = 'Loggar in…'
  let text = 'Kunde inte nå servern. Försök igen.'
  try {
    const svar = await fetch('/api/autentisering/lank/bekrafta', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ token }),
    })
    const data = await svar.json().catch(() => null)
    if (svar.ok) {
      const nasta = typeof data?.nasta === 'string' && data.nasta.startsWith('/') && !data.nasta.startsWith('//') ? data.nasta : '/'
      window.location.replace(nasta)
      return true
    }
    text = data?.fel ?? 'Länken fungerade inte.'
  } catch {
    // Texten ovan gäller.
  }
  visaFormulär()
  visaFel(text)
  return false
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/service-worker.js').catch(() => {})
}

lösInLänk().then((inne) => { if (!inne) redanInloggad() })
