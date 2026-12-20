// Typsnittskedjor för importerade dokument.
//
// Ett Word-dokument ber om snitt som Microsoft och Apple levererar men som
// inte finns överallt: Arial, Tahoma, Calibri, Cambria, Aptos. ting hämtar
// inga typsnitt utifrån, så varje begärt snitt får i stället en kedja som
// börjar med snittet självt (finns det på läsarens maskin används det) och
// fortsätter med fritt licensierade snitt med samma mått. Carlito har
// Calibris mått, Caladea har Cambrias, Liberation Sans har Arials och
// Liberation Serif har Times New Romans. Då hamnar radbrytningarna nära
// originalet i stället för att tappas till ett godtyckligt serifsnitt.

const SANS = '"Liberation Sans", Arimo, "Nimbus Sans", "DejaVu Sans", Helvetica, sans-serif'
const SERIF = '"Liberation Serif", Tinos, "Nimbus Roman", "DejaVu Serif", Times, serif'
const MONO = '"Liberation Mono", Cousine, "Nimbus Mono PS", "DejaVu Sans Mono", monospace'

const KEDJOR = new Map(Object.entries({
  'arial': SANS,
  'arial unicode ms': SANS,
  'arial narrow': `"Liberation Sans Narrow", "Nimbus Sans Narrow", ${SANS}`,
  'helvetica': SANS,
  'helvetica neue': SANS,
  'liberation sans': SANS,
  'calibri': `Carlito, ${SANS}`,
  'aptos': `"Aptos Display", Carlito, ${SANS}`,
  'cambria': `Caladea, ${SERIF}`,
  'cambria math': `Caladea, ${SERIF}`,
  'times new roman': SERIF,
  'times': SERIF,
  'liberation serif': SERIF,
  'georgia': `Gelasio, "Noto Serif", ${SERIF}`,
  'book antiqua': `"P052", "URW Palladio L", ${SERIF}`,
  'palatino linotype': `"P052", "URW Palladio L", ${SERIF}`,
  'garamond': `"EB Garamond", "Noto Serif", ${SERIF}`,
  'constantia': `Caladea, ${SERIF}`,
  'courier new': MONO,
  'consolas': MONO,
  'tahoma': `"DejaVu Sans Condensed", Verdana, "DejaVu Sans", ${SANS}`,
  'verdana': `"DejaVu Sans", "Bitstream Vera Sans", ${SANS}`,
  'segoe ui': `"Noto Sans", Carlito, ${SANS}`,
  'open sans': `"Noto Sans", ${SANS}`,
  'roboto': `"Noto Sans", ${SANS}`,
  'lato': `"Noto Sans", ${SANS}`,
  'trebuchet ms': `"Noto Sans", ${SANS}`,
  'candara': `"Noto Sans", ${SANS}`,
  'noto sans symbols': `"Noto Sans Symbols", "Noto Sans Symbols 2", "DejaVu Sans", sans-serif`,
  'wingdings': `"OpenSymbol", "DejaVu Sans", sans-serif`,
  'symbol': `"OpenSymbol", "DejaVu Sans", sans-serif`,
}))

// Okända snitt gissas efter namnet. Grundvalet är sans: de flesta snitt som
// Word-dokument ber om och som saknas här är kontorssnitt utan serifer, och
// ett serifgrundval gjorde tidigare varje rubrik till Liberation Serif.
function generisk(namn) {
  const n = namn.toLowerCase()
  if (/mono|courier|console|code|typewriter/.test(n)) return MONO
  if (/serif|times|roman|garamond|georgia|book|minion|caslon|baskerville|palatino|cambria/.test(n) &&
    !/sans[- ]?serif/.test(n)) return SERIF
  return SANS
}

// Namn med mellanslag citeras så att CSS tar dem som ett enda familjenamn.
function citera(namn) {
  return /^[A-Za-z0-9-]+$/.test(namn) ? namn : `"${namn.replace(/["\\]/g, '')}"`
}

export function teckensnittskedja(namn) {
  const rent = String(namn ?? '').trim()
  if (!rent) return ''
  const kedja = KEDJOR.get(rent.toLowerCase()) ?? generisk(rent)
  // Snittet självt först: finns det installerat ska det användas.
  return kedja.startsWith(citera(rent)) ? kedja : `${citera(rent)}, ${kedja}`
}
