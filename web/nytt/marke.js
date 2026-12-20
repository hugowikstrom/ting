// Nyhetsmärket för Nytt i ting: räknar hur många poster i /nytt/nytt.json som
// har tillkommit sedan användarens senaste besök på sidan. Besöket sparas i
// localStorage och gäller därför per webbläsare och enhet. Regeln för första
// besöket och lagringen beskrivs i docs/utveckling/nytt.md.

const DATUM = /^\d{4}-\d{2}-\d{2}$/
const TAK = 99

// Dagens datum i samma format som posterna, efter webbläsarens tidszon.
function idag() {
  const nu = new Date()
  const två = (tal) => String(tal).padStart(2, '0')
  return `${nu.getFullYear()}-${två(nu.getMonth() + 1)}-${två(nu.getDate())}`
}

// Posterna bär bara ett datum, inte en tidpunkt. Besöket sparas därför som
// den dag som var nyast vid besöket plus hur många poster den dagen hade då.
// Så räknas även poster som läggs till senare samma dag som nya, utan att
// dagens redan lästa poster räknas om.
export function läsBesök() {
  let rå = null
  try {
    rå = localStorage.getItem('ting-nytt-besok')
  } catch {
    return null // Spärrad lagring: visa hellre inget märke än ett falskt.
  }
  if (!rå) return null
  try {
    const data = JSON.parse(rå)
    if (!DATUM.test(data?.dag ?? '')) return null
    return {
      dag: data.dag,
      antal: Number.isInteger(data.antal) && data.antal >= 0 ? data.antal : 0,
      tid: typeof data.tid === 'string' ? data.tid : '',
    }
  } catch {
    return null
  }
}

export function sparaBesök(poster = []) {
  const dag = poster.reduce((nyast, post) => (post.datum > nyast ? post.datum : nyast), idag())
  const besök = {
    tid: new Date().toISOString(),
    dag,
    antal: poster.filter((post) => post.datum === dag).length,
  }
  try {
    localStorage.setItem('ting-nytt-besok', JSON.stringify(besök))
  } catch {
    /* Utan lagring gäller besöket bara den öppna sidan. */
  }
  return besök
}

export function räknaNya(poster, besök = läsBesök()) {
  if (!besök) return 0
  let nyare = 0
  let sammaDag = 0
  for (const post of poster) {
    if (post.datum > besök.dag) nyare += 1
    else if (post.datum === besök.dag) sammaDag += 1
  }
  return nyare + Math.max(0, sammaDag - besök.antal)
}

export async function hämtaPoster() {
  const svar = await fetch('/nytt/nytt.json', { headers: { accept: 'application/json' } })
  if (!svar.ok) throw new Error(`Det gick inte att läsa nyheterna (fel ${svar.status}).`)
  const rå = await svar.json()
  if (!Array.isArray(rå)) throw new Error('Nyhetslistan har fel format.')
  return rå.filter((post) => DATUM.test(post?.datum ?? ''))
}

// Första laddningen efter att märket infördes räknas som läst: då finns ingen
// sparad tidpunkt, och hela listan vore missvisande som olästa nyheter.
export async function nyaSedanBesök() {
  const poster = await hämtaPoster()
  if (!läsBesök()) {
    sparaBesök(poster)
    return 0
  }
  return räknaNya(poster)
}

export function märkText(antal) {
  return antal > TAK ? `${TAK}+` : String(antal)
}

export function märkEtikett(antal) {
  if (antal === 1) return '1 nyhet'
  return antal > TAK ? `fler än ${TAK} nyheter` : `${antal} nyheter`
}

// Lägger eller tar bort märket i behållaren. Siffran döljs för skärmläsare;
// antalet står i stället i etiketten på länken eller knappen som märket sitter
// på, så att det inte läses som en lös siffra.
export function visaMärke(behållare, antal) {
  if (!behållare) return
  const fanns = behållare.querySelector(':scope > .nytt-marke')
  if (!antal) {
    fanns?.remove()
    return
  }
  const märke = fanns ?? document.createElement('span')
  märke.className = 'nytt-marke'
  märke.setAttribute('aria-hidden', 'true')
  märke.textContent = märkText(antal)
  if (!fanns) behållare.append(märke)
}
