// Strikt allowlist-sanering av rik text (används av Mail:s meddelandetext).
// Säkerhetsmodellen: körs VARJE gång text ska visas, oavsett varifrån den
// kom (ny komponerad text, gammal ren text i databasen, eller ett direkt
// API-anrop som kringgått klientens editor) — så att inget beroende på var
// datan skrevs någonsin kan göra att en attack exekverar i en läsares
// webbläsare. DOMParser.parseFromString skapar ett frikopplat dokument där
// inbäddade <script>-taggar aldrig körs och resurser (bilder m.m.) aldrig
// laddas, vilket gör det säkert att trädvandra även okänd/attackerande HTML.

const TILLÅTNA_TAGGAR = new Set(['B', 'I', 'U', 'A', 'UL', 'LI', 'BR', 'P'])
const DOLDA_INNEHÅLL_TAGGAR = new Set(['SCRIPT', 'STYLE'])

function säkerUrl(href) {
  try {
    const url = new URL(href, 'http://ting.invalid')
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? href : null
  } catch {
    return null
  }
}

function saneraNod(nod, mål) {
  if (nod.nodeType === Node.TEXT_NODE) {
    mål.append(document.createTextNode(nod.textContent))
    return
  }
  if (nod.nodeType !== Node.ELEMENT_NODE) return

  if (DOLDA_INNEHÅLL_TAGGAR.has(nod.tagName)) return

  if (TILLÅTNA_TAGGAR.has(nod.tagName)) {
    const ny = document.createElement(nod.tagName.toLowerCase())
    if (nod.tagName === 'A') {
      const href = säkerUrl(nod.getAttribute('href') ?? '')
      if (href) {
        ny.setAttribute('href', href)
        ny.setAttribute('rel', 'noopener noreferrer')
        ny.setAttribute('target', '_blank')
      }
    }
    for (const barn of nod.childNodes) saneraNod(barn, ny)
    mål.append(ny)
    return
  }

  // Okänd/ej tillåten tagg: behåll barnens innehåll (t.ex. text), men inte
  // själva taggen eller dess attribut.
  for (const barn of nod.childNodes) saneraNod(barn, mål)
}

export function saneraHtml(html) {
  const parser = new DOMParser()
  const doc = parser.parseFromString(String(html ?? ''), 'text/html')
  const ut = document.createElement('div')
  for (const barn of doc.body.childNodes) saneraNod(barn, ut)
  return ut.innerHTML
}

// Sätter saniterad HTML på ett element. Använd ALLTID denna istället för
// att sätta innerHTML direkt när texten kan innehålla rik formatering.
export function renderaSaneratHtml(element, html) {
  element.innerHTML = saneraHtml(html)
}
