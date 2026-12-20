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

function visaFel(text) {
  fel.textContent = text
  fel.hidden = false
}

function döljFel() {
  fel.hidden = true
  fel.textContent = ''
}

function visaFormulär() {
  skickad.hidden = true
  form.hidden = false
  rubrik.textContent = RUBRIK
}

const klientdel = document.querySelector('#klientdel')
const klientlosen = document.querySelector('#klientlosen')

function visaKlientlösen() {
  klientdel.hidden = false
  klientlosen.disabled = false
}

async function redanInloggad() {
  try {
    const svar = await fetch('/api/autentisering/status', { headers: { accept: 'application/json' } })
    if (!svar.ok) return
    const data = await svar.json()
    if (data.inloggad) window.location.replace(nastaSida())
    if (data.klientlosen) visaKlientlösen()
    if (data.demo) {
      demokonton.hidden = false
      demokonton.textContent = 'Demokonton: hugo@ting.local, anna@ting.local, erik@ting.local, maria@ting.local — lösenord demo1234.'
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
      visaFel(data?.fel ?? 'Kunde inte logga in.')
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
    visaFel('Skriv din e-postadress först, så mejlar vi länken dit.')
    epost.focus()
    return
  }
  // Adresser utan riktig brevlåda (interna testdomäner) kan inte få någon länk.
  if (/\.(local|localhost|test|invalid)$/i.test(adress)) {
    visaFel('Den adressen har ingen brevlåda. Skriv din riktiga e-postadress, till exempel namn@nattviken.com.')
    epost.select()
    return
  }
  if (!klientdel.hidden && !klientlosen.value) {
    visaFel('Skriv kontorets lösenord, så verifieras den här enheten och länken mejlas.')
    klientlosen.focus()
    return
  }
  lankKnapp.disabled = true
  lankKnapp.textContent = 'Skickar mejlet…'
  try {
    const svar = await fetch('/api/autentisering/lank/begar', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        epost: adress,
        nasta: nastaSida(),
        ...(klientdel.hidden ? {} : { klientlosen: klientlosen.value }),
      }),
    })
    const data = await svar.json().catch(() => null)
    if (!svar.ok) {
      if (data?.klientlosen) {
        visaKlientlösen()
        klientlosen.select()
      }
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
    rubrik.textContent = 'Mejlet är på väg'
  } catch {
    visaFel('Kunde inte nå servern. Försök igen.')
  } finally {
    lankKnapp.disabled = false
    lankKnapp.innerHTML = LANKTEXT
  }
}

// Länken är alltid huvudvägen: Enter i formuläret mejlar länken. Lösenordet
// är avstängt tills man själv väljer det, så att ett lösenord som
// webbläsaren fyller i av sig självt aldrig byter väg åt en.
const losenordsdel = document.querySelector('#losenordsdel')
const visaLosenord = document.querySelector('#visaLosenord')

function öppnaLösenord() {
  losenordsdel.hidden = false
  losenord.disabled = false
  visaLosenord.hidden = true
  losenord.focus()
}

function försökMedLösenord() {
  döljFel()
  if (!epost.value.trim()) {
    visaFel('Skriv din e-postadress.')
    epost.focus()
    return
  }
  if (!losenord.value) {
    visaFel('Skriv ditt lösenord, eller välj att få en länk på mejlen.')
    losenord.focus()
    return
  }
  loggaInMedLösenord()
}

form.addEventListener('submit', (händelse) => {
  händelse.preventDefault()
  if (!losenordsdel.hidden && document.activeElement === losenord) försökMedLösenord()
  else skickaLänk()
})
visaLosenord.addEventListener('click', öppnaLösenord)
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
