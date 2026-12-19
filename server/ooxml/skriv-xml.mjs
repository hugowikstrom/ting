// Säker XML-serialisering för Office Open XML-exporter. DOCX och PPTX delar
// den här modulen i stället för att bygga XML med strängmallar på var sitt
// håll: allt textinnehåll escapas, attributvärden kan aldrig bryta ut ur
// citattecknen och elementnamn valideras innan de hamnar i filen.
//
// Modulen skriver inga deklarationer eller namnrymder själv; anroparen äger
// paketets struktur. Den garanterar bara att det som skickas in blir giltig,
// escapad XML.

// Tecken som XML 1.0 inte tillåter, ens escapade. \t, \n och \r är tillåtna
// och lämnas kvar; de hanteras separat i attribut.
const OGILTIGA_TECKEN =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g

// Enstaka surrogattecken kan inte kodas som UTF-8 och gör dokumentet ogiltigt.
const ENSAMMA_SURROGAT =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

// Ett elementnamn är ett NCName med högst ett namnrymdsprefix, t.ex. w:p,
// r:id eller mc:AlternateContent.
const NAMN_MÖNSTER = /^[A-Za-z_][A-Za-z0-9_.-]*(?::[A-Za-z_][A-Za-z0-9_.-]*)?$/

function rensa(varde) {
  return String(varde).replace(OGILTIGA_TECKEN, '').replace(ENSAMMA_SURROGAT, '')
}

export function kontrolleraNamn(namn) {
  if (typeof namn !== 'string' || !NAMN_MÖNSTER.test(namn)) {
    throw new TypeError(`Ogiltigt XML-namn: ${JSON.stringify(namn)}`)
  }
  return namn
}

export function escapaText(varde) {
  return rensa(varde)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

// I attribut måste också citattecknen escapas. Flik, radbrytning och
// vagnretur skrivs som teckenreferenser: annars normaliserar XML-parsern
// dem till mellanslag.
export function escapaAttribut(varde) {
  return rensa(varde)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\t/g, '&#9;')
    .replace(/\n/g, '&#10;')
    .replace(/\r/g, '&#13;')
}

function attributDel(attribut) {
  if (attribut === null || attribut === undefined) return ''
  if (typeof attribut !== 'object' || Array.isArray(attribut)) {
    throw new TypeError('XML-attribut måste vara ett objekt')
  }

  const delar = []
  for (const [namn, varde] of Object.entries(attribut)) {
    if (varde === null || varde === undefined) continue
    kontrolleraNamn(namn)
    if (typeof varde !== 'string' && typeof varde !== 'number') {
      throw new TypeError(
        `Attributet ${namn} måste vara en sträng eller ett tal, inte ${typeof varde}`,
      )
    }
    delar.push(`${namn}="${escapaAttribut(varde)}"`)
  }
  return delar.length ? ` ${delar.join(' ')}` : ''
}

function innehållDel(innehåll) {
  if (innehåll === null || innehåll === undefined) return ''
  if (Array.isArray(innehåll)) return innehåll.join('')
  if (typeof innehåll === 'string' || typeof innehåll === 'number') return String(innehåll)
  throw new TypeError('XML-innehåll måste vara en sträng eller en lista')
}

export function element(namn, attribut = null, innehåll = '') {
  kontrolleraNamn(namn)
  return `<${namn}${attributDel(attribut)}>${innehållDel(innehåll)}</${namn}>`
}

export function sjalvstangande(namn, attribut = null) {
  kontrolleraNamn(namn)
  return `<${namn}${attributDel(attribut)}/>`
}

export function deklaration() {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
}

// Ett komplett XML-dokument: deklaration, radbrytning och rotnoden.
export function dokument(rot) {
  if (typeof rot !== 'string' || rot === '') {
    throw new TypeError('XML-dokumentet saknar rotnod')
  }
  return `${deklaration()}\r\n${rot}`
}
