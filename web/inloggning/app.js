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
  form.hidden = false
  rubrik.textContent = RUBRIK
}


async function redanInloggad() {
  try {
    const svar = await fetch('/api/autentisering/status', { headers: { accept: 'application/json' } })
    if (!svar.ok) return
    const data = await svar.json()
    if (data.inloggad) window.location.replace(nastaSida())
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
