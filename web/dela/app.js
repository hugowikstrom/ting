// Gästvy för externt delade filer. Ingen inloggning krävs — token:en i
// webbadressen ÄR behörigheten (se server/drive.mjs: lösDelningstoken).
// Binärfiler (bilder, PDF, ljud, video, text) visas/laddas ner i sin helhet.
// Dokument/ark/presentationer visas bara som en sammanfattning med en
// inloggningslänk — gästredigering/full gästvisning av de redigerarna är
// inte byggt i den här omgången.

const TYPNAMN = {
  dokument: 'dokument',
  ark: 'kalkylark',
  presentation: 'presentation',
  binar: 'fil',
  mapp: 'mapp',
}

const BESTAMD = {
  dokument: 'det här dokumentet',
  ark: 'det här kalkylarket',
  presentation: 'den här presentationen',
  binar: 'den här filen',
  mapp: 'den här mappen',
}

const token = window.location.pathname.split('/dela/')[1]?.split('/')[0] ?? ''

const laddarEl = document.querySelector('#laddar')
const innehallEl = document.querySelector('#innehall')
const felEl = document.querySelector('#fel')
const felTextEl = document.querySelector('#fel-text')
const titelEl = document.querySelector('#titel')
const metaEl = document.querySelector('#meta')
const förhandsvisningEl = document.querySelector('#forhandsvisning')
const begränsningEl = document.querySelector('#begransning')
const laddaNerEl = document.querySelector('#ladda-ner')

function visaFel(text) {
  laddarEl.hidden = true
  innehallEl.hidden = true
  felEl.hidden = false
  if (text) felTextEl.textContent = text
}

function bildtyp(mime) {
  return typeof mime === 'string' && mime.startsWith('image/')
}

async function start() {
  if (!token) {
    visaFel('Ingen delningslänk angavs.')
    return
  }

  let svar, data
  try {
    ;({ svar, data } = await fetch(`/api/dela/${encodeURIComponent(token)}`)
      .then(async (r) => ({ svar: r, data: await r.json().catch(() => null) })))
  } catch {
    visaFel('Kunde inte nå ting just nu.')
    return
  }

  if (!svar.ok || !data) {
    visaFel(data?.fel ?? 'Länken fungerar inte.')
    return
  }

  laddarEl.hidden = true
  innehallEl.hidden = false

  titelEl.textContent = data.titel || 'Namnlös'
  const typ = TYPNAMN[data.typ] ?? 'fil'
  const neutrum = data.typ === 'dokument' || data.typ === 'ark'
  metaEl.textContent = `${neutrum ? 'Delat' : 'Delad'} ${typ} · ${
    data.rattighet === 'redigera' ? 'kan redigeras' : neutrum ? 'skrivskyddat' : 'skrivskyddad'}`
  document.title = `${data.titel || 'Namnlös'} · Delat i ting`

  if (data.typ === 'binar') {
    const url = `/api/dela/${encodeURIComponent(token)}/innehall`
    if (bildtyp(data.mime)) {
      förhandsvisningEl.hidden = false
      const bild = document.createElement('img')
      bild.src = url
      bild.alt = data.titel || 'Delad bild'
      förhandsvisningEl.append(bild)
    } else if (data.mime === 'application/pdf') {
      förhandsvisningEl.hidden = false
      const ram = document.createElement('iframe')
      ram.src = url
      ram.title = data.titel || 'Delat dokument'
      förhandsvisningEl.append(ram)
    }
    laddaNerEl.hidden = false
    laddaNerEl.href = url
  } else {
    begränsningEl.hidden = false
    // Bestämd form och pronomen skiljer sig mellan orden: "den här mappen"
    // men "det här kalkylarket".
    const bestämd = BESTAMD[data.typ] ?? BESTAMD.binar
    begränsningEl.textContent = data.rattighet === 'redigera'
      ? `Den som delade gav redigeringsrättigheter, men gäster kan inte redigera ännu. Logga in på ting för att öppna ${bestämd}.`
      : `Logga in på ting för att se innehållet i ${bestämd}.`
  }
}

start()
