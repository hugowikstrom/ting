// Teckensnitt i importerade presentationer.
//
// En pptx ber om snitt som sällan finns på den dator som visar bilden
// (Urbanist, Poppins, Calibri, Century Gothic …). ting hämtar aldrig
// typsnitt utifrån, så varje begärt snitt måste bytas mot ett som redan
// finns på maskinen.
//
// Två saker gör det svårare än en vanlig CSS-lista:
//
// 1. Namnet bär ofta vikten: "Urbanist SemiBold", "Lato Light". Sätts det
//    rakt av som font-family hittar webbläsaren ingenting och texten ritas i
//    normal vikt. Vikten plockas därför ur namnet och sätts som font-weight.
// 2. En CSS-lista hjälper inte på Linux: saknas det första namnet låter
//    fontconfig ett eget ersättningssnitt svara, och resten av listan läses
//    aldrig. Därför prövas varje namn här i stället, med en mätning, och
//    bara det första som verkligen finns skrivs ut.

const VIKTER = [
  ['extrablack', 950], ['ultrablack', 950],
  ['extrabold', 800], ['ultrabold', 800], ['extrabld', 800],
  ['semibold', 600], ['demibold', 600], ['semibld', 600], ['demibld', 600],
  ['extralight', 200], ['ultralight', 200],
  ['black', 900], ['heavy', 900],
  ['bold', 700], ['bd', 700],
  ['medium', 500],
  ['light', 300],
  ['thin', 100], ['hairline', 100],
  ['book', 400], ['regular', 400], ['normal', 400],
  // "Roman" står inte med: det är sista ordet i Times New Roman, och den
  // familjen skulle då tappa halva sitt namn.
]

const KURSIV = ['italic', 'oblique', 'kursiv']

// Kedjor av snitt som faktiskt brukar finnas, per formspråk. Ordningen går
// från det som liknar originalet mest till det som finns på flest maskiner.
const KEDJOR = {
  // Geometrisk sans: runda bokstäver, enkelvånings a, låg kontrast.
  geometrisk: [
    'Century Gothic', 'Avenir Next', 'Avenir', 'Futura', 'Poppins',
    'Montserrat', 'URW Gothic', 'Questrial', 'Trebuchet MS',
  ],
  // Grotesk och humanistisk sans.
  grotesk: [
    'Helvetica Neue', 'Helvetica', 'Arial', 'Liberation Sans',
    'Nimbus Sans', 'Segoe UI', 'Roboto', 'Inter',
  ],
  antikva: [
    'Georgia', 'Liberation Serif', 'Times New Roman', 'Nimbus Roman',
    'DejaVu Serif',
  ],
  fastbredd: [
    'Liberation Mono', 'DejaVu Sans Mono', 'Consolas', 'Menlo',
    'Courier New', 'Nimbus Mono PS',
  ],
}

const GENERISK = {
  geometrisk: 'sans-serif',
  grotesk: 'sans-serif',
  antikva: 'serif',
  fastbredd: 'monospace',
}

// Formspråk för de snitt som är vanligast i pptx-filer.
const FORMSPRAK = new Map(Object.entries({
  // Geometriska
  urbanist: 'geometrisk', poppins: 'geometrisk', futura: 'geometrisk',
  'century gothic': 'geometrisk', avenir: 'geometrisk', 'avenir next': 'geometrisk',
  montserrat: 'geometrisk', jost: 'geometrisk', quicksand: 'geometrisk',
  nunito: 'geometrisk', 'nunito sans': 'geometrisk', questrial: 'geometrisk',
  'gill sans': 'geometrisk', raleway: 'geometrisk', 'josefin sans': 'geometrisk',
  comfortaa: 'geometrisk', outfit: 'geometrisk', figtree: 'geometrisk',
  lexend: 'geometrisk', mulish: 'geometrisk', muli: 'geometrisk',
  'dm sans': 'geometrisk', 'museo sans': 'geometrisk', 'proxima nova': 'geometrisk',
  'twentieth century': 'geometrisk', 'itc avant garde gothic': 'geometrisk',
  // Groteska och humanistiska
  arial: 'grotesk', helvetica: 'grotesk', 'helvetica neue': 'grotesk',
  calibri: 'grotesk', verdana: 'grotesk', tahoma: 'grotesk',
  'trebuchet ms': 'grotesk', 'segoe ui': 'grotesk', roboto: 'grotesk',
  'open sans': 'grotesk', lato: 'grotesk', 'source sans pro': 'grotesk',
  'noto sans': 'grotesk', inter: 'grotesk', 'work sans': 'grotesk',
  archivo: 'grotesk', 'liberation sans': 'grotesk', 'pt sans': 'grotesk',
  'fira sans': 'grotesk', ubuntu: 'grotesk', barlow: 'grotesk',
  'ibm plex sans': 'grotesk', manrope: 'grotesk', rubik: 'grotesk',
  // Antikvor
  'times new roman': 'antikva', times: 'antikva', georgia: 'antikva',
  garamond: 'antikva', 'book antiqua': 'antikva', cambria: 'antikva',
  'palatino linotype': 'antikva', palatino: 'antikva', merriweather: 'antikva',
  'playfair display': 'antikva', lora: 'antikva', 'pt serif': 'antikva',
  'source serif pro': 'antikva', 'liberation serif': 'antikva',
  'crimson text': 'antikva', cardo: 'antikva', spectral: 'antikva',
  // Fast bredd
  'courier new': 'fastbredd', courier: 'fastbredd', consolas: 'fastbredd',
  menlo: 'fastbredd', monaco: 'fastbredd', 'roboto mono': 'fastbredd',
  'source code pro': 'fastbredd', 'fira code': 'fastbredd',
  'ibm plex mono': 'fastbredd', 'liberation mono': 'fastbredd',
}))

// Delar upp "Urbanist SemiBold Italic" i familj, vikt och lutning.
export function delaTeckensnitt(namn) {
  const text = String(namn ?? '').trim()
  if (!text) return { familj: '', vikt: null, kursiv: false }

  let kvar = text
  let vikt = null
  let kursiv = false

  for (const ord of KURSIV) {
    const träff = new RegExp(`[\\s-]${ord}$`, 'i').exec(kvar)
    if (träff) {
      kursiv = true
      kvar = kvar.slice(0, träff.index)
    }
  }
  for (const [ord, värde] of VIKTER) {
    const träff = new RegExp(`[\\s-]${ord}$`, 'i').exec(kvar)
    if (träff) {
      vikt = värde
      kvar = kvar.slice(0, träff.index)
      break
    }
  }

  const familj = kvar.trim() || text
  return { familj, vikt, kursiv }
}

function formspråk(familj) {
  const nyckel = familj.toLowerCase()
  const känt = FORMSPRAK.get(nyckel)
  if (känt) return känt
  if (/\bmono\b|\bcode\b|courier|consol/i.test(familj)) return 'fastbredd'
  if (/serif|times|georgia|garamond|roman|antiqua|slab|book/i.test(familj)) return 'antikva'
  if (/gothic|futura|avenir|geometr|round/i.test(familj)) return 'geometrisk'
  return 'grotesk'
}

// Finns snittet på den här maskinen? Mäts genom att jämföra bredden på en
// provtext mot de generiska snitten: hittas inte familjen ritas provet med
// ett generiskt snitt och bredden blir densamma.
// Den vanliga mätmetoden jämför mot de generiska snitten, men duger inte på
// Linux: där svarar fontconfig på ett okänt namn med ett eget ersättningssnitt
// i stället för det generiska, så varje namn skulle se ut att finnas.
// Måttstocken är i stället ett påhittat namn. Det som mäter likadant som det
// påhittade namnet finns inte; det som mäter annorlunda finns, antingen på
// riktigt eller som en avsiktlig systemersättning (Calibri → Carlito,
// Arial → Liberation Sans), vilket är precis vad som ska användas.
const PROV = 'mmmmmmmmmmlliWWW@%0123'
const REFERENSER = ['monospace', 'serif', 'sans-serif']
const SAKNAS = 'tingSaknatSnitt19Qz'
const minne = new Map()
let duk = null

function bredd(familj, referens) {
  if (!duk) duk = document.createElement('canvas').getContext('2d')
  duk.font = `72px "${familj}", ${referens}`
  return duk.measureText(PROV).width
}

export function finnsTeckensnitt(familj) {
  if (!familj) return false
  if (minne.has(familj)) return minne.get(familj)
  let finns = false
  try {
    const rent = familj.replace(/["\\]/g, '')
    for (const referens of REFERENSER) {
      if (bredd(rent, referens) !== bredd(SAKNAS, referens)) {
        finns = true
        break
      }
    }
  } catch {
    finns = false
  }
  minne.set(familj, finns)
  return finns
}

// Hela ersättningen för ett namn ur en pptx: vilken familj som ska ritas,
// vilken vikt namnet bar och om snittet byttes ut.
export function teckensnittStil(namn) {
  const { familj, vikt, kursiv } = delaTeckensnitt(namn)
  if (!familj) return { familj: '', css: '', vikt: null, kursiv: false, ersatt: false }

  const genre = formspråk(familj)
  const generisk = GENERISK[genre]
  if (finnsTeckensnitt(familj)) {
    return { familj, css: `"${familj}", ${generisk}`, vikt, kursiv, ersatt: false }
  }
  for (const kandidat of KEDJOR[genre]) {
    if (kandidat.toLowerCase() === familj.toLowerCase()) continue
    if (finnsTeckensnitt(kandidat)) {
      return { familj: kandidat, css: `"${kandidat}", ${generisk}`, vikt, kursiv, ersatt: true }
    }
  }
  return { familj: generisk, css: generisk, vikt, kursiv, ersatt: true }
}

export function nollställTeckensnittsminne() {
  minne.clear()
  duk = null
}
