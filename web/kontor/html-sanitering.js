// Strikt allowlist-sanering av rik text (används av Mail:s meddelandetext).
// Säkerhetsmodellen: körs VARJE gång text ska visas, oavsett varifrån den
// kom (ny komponerad text, gammal ren text i databasen, eller ett direkt
// API-anrop som kringgått klientens editor) — så att inget beroende på var
// datan skrevs någonsin kan göra att en attack exekverar i en läsares
// webbläsare. DOMParser.parseFromString skapar ett frikopplat dokument där
// inbäddade <script>-taggar aldrig körs och resurser (bilder m.m.) aldrig
// laddas, vilket gör det säkert att trädvandra även okänd/attackerande HTML.

const TILLÅTNA_TAGGAR = new Set(['B', 'I', 'U', 'A', 'UL', 'OL', 'LI', 'BR', 'P'])
const DOLDA_INNEHÅLL_TAGGAR = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'TITLE', 'NOSCRIPT'])
// Tillåtna taggar som själva börjar på ny rad.
const EGNA_BLOCK = new Set(['UL', 'OL', 'LI', 'P'])
// Blockelement som inte släpps igenom men som skiljer rader åt. Chrome
// lägger varje ny rad i skrivfältet i en <div>; utan radbrytning i stället
// för taggen flyter raderna ihop till en.
const RADBLOCK = new Set([
  'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'TR', 'TABLE', 'HR',
  'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'ADDRESS', 'DL', 'DT', 'DD', 'CENTER',
  'FIGURE', 'FIGCAPTION', 'FORM', 'MAIN', 'NAV', 'ASIDE', 'FIELDSET', 'DETAILS', 'SUMMARY',
])
const CELLER = new Set(['TD', 'TH'])

function säkerUrl(href) {
  if (!href.trim()) return null
  try {
    const url = new URL(href, document.baseURI)
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

function brytRad(mål, läge, { slut = false } = {}) {
  läge.block = true
  if (läge.radStart) return
  const br = document.createElement('br')
  mål.append(br)
  läge.radStart = true
  läge.slutBr = slut ? br : null
}

function saneraNod(nod, mål, läge) {
  if (nod.nodeType === Node.TEXT_NODE) {
    // Blanktecken mellan två block (radbrytningar i källan) är inte innehåll.
    if (!nod.textContent || (läge.radStart && läge.block && !nod.textContent.trim())) return
    mål.append(document.createTextNode(nod.textContent))
    if (nod.textContent.trim()) {
      läge.block = false
      läge.radStart = false
      läge.slutBr = null
    }
    return
  }
  if (nod.nodeType !== Node.ELEMENT_NODE) return

  // Element i svg och mathml har namn med små bokstäver.
  const tagg = nod.tagName.toUpperCase()
  if (DOLDA_INNEHÅLL_TAGGAR.has(tagg)) return

  if (TILLÅTNA_TAGGAR.has(tagg)) {
    const ny = document.createElement(tagg.toLowerCase())
    if (tagg === 'A') {
      const href = säkerUrl(nod.getAttribute('href') ?? '')
      if (href) {
        ny.setAttribute('href', href)
        ny.setAttribute('rel', 'noopener noreferrer')
        ny.setAttribute('target', '_blank')
      }
    }
    const block = EGNA_BLOCK.has(tagg)
    if (block) läge.radStart = true
    for (const barn of nod.childNodes) saneraNod(barn, ny, läge)
    mål.append(ny)
    if (block || tagg === 'BR') läge.radStart = true
    läge.slutBr = null
    return
  }

  // Okänd/ej tillåten tagg: behåll barnens innehåll (t.ex. text), men inte
  // själva taggen eller dess attribut.
  const radblock = RADBLOCK.has(tagg)
  if (radblock) brytRad(mål, läge)
  if (CELLER.has(tagg) && !läge.radStart) mål.append(document.createTextNode(' '))
  for (const barn of nod.childNodes) saneraNod(barn, mål, läge)
  if (radblock) brytRad(mål, läge, { slut: true })
}

export function saneraHtml(html) {
  const parser = new DOMParser()
  const doc = parser.parseFromString(String(html ?? ''), 'text/html')
  const ut = document.createElement('div')
  const läge = { radStart: true, slutBr: null }
  for (const barn of doc.body.childNodes) saneraNod(barn, ut, läge)
  // Radbrytningen efter det sista blocket behövs inte.
  if (läge.slutBr && läge.slutBr === ut.lastChild) läge.slutBr.remove()
  return ut.innerHTML
}

// Sätter saniterad HTML på ett element. Använd ALLTID denna istället för
// att sätta innerHTML direkt när texten kan innehålla rik formatering.
export function renderaSaneratHtml(element, html) {
  element.innerHTML = saneraHtml(html)
}
