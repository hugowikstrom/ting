// Markören är visuell och ingår inte i den redigerbara texten.
function bokstäver(n) {
  let text = ''
  while (n > 0) {
    n--
    text = String.fromCharCode(65 + n % 26) + text
    n = Math.floor(n / 26)
  }
  return text
}

function romerskt(n) {
  let text = ''
  for (const [tal, tecken] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
    [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) {
    text += tecken.repeat(Math.floor(n / tal))
    n %= tal
  }
  return text
}

function listmarkör(stil, räknare) {
  if (stil.fortsättning) return ''
  const nivå = stil.niva ?? 0
  const typ = stil.numrering
  const förra = räknare[nivå]
  räknare.length = nivå
  if (!typ) return stil.punkt || ''
  const n = stil.start ?? (förra?.typ === typ ? förra.n + 1 : 1)
  räknare[nivå] = { typ, n }
  let text = typ.startsWith('alpha') ? bokstäver(n)
    : typ.startsWith('roman') ? romerskt(n) : String(n)
  if (typ.includes('Lc')) text = text.toLowerCase()
  if (typ.endsWith('ParenBoth')) return '(' + text + ')'
  if (typ.endsWith('ParenR')) return text + ')'
  if (typ.endsWith('Plain')) return text
  return text + '.'
}

function måttCss(mått) {
  return mått.pt !== undefined ? `${mått.pt}pt` : `${mått.andel}em`
}

export function stilaStycke(el, stil = {}, räknare = [], krympning = {}) {
  const justering = { center: 'center', hoger: 'right', justera: 'justify', vanster: 'left' }
  if (stil.justering) el.style.textAlign = justering[stil.justering]
  const rad = stil.radavstand
  if (rad?.pt !== undefined) el.style.lineHeight = måttCss(rad)
  else if (rad || krympning.minskning) {
    el.style.lineHeight = String(Math.max(0, (rad?.andel ?? 1) - (krympning.minskning ?? 0)))
  }
  if (stil.fore) el.style.marginTop = måttCss(stil.fore)
  if (stil.efter) el.style.marginBottom = måttCss(stil.efter)
  if (stil.marL) el.style.paddingLeft = `${stil.marL}px`
  if (stil.indent) el.style.textIndent = `${stil.indent}px`
  const punkt = listmarkör(stil, räknare)
  if (punkt) {
    el.dataset.punkt = punkt
    if (stil.indent < 0) el.style.setProperty('--punktbredd', `${-stil.indent}px`)
  }
}
