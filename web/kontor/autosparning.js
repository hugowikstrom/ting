import { kanKöaSparning } from './api.js'

// Debounced autosparning med serialisering och versionskonflikt.
//
// Mönstret kommer från web/ark/app.js: ändringar skjuts upp 700 ms, sparningar
// körs en i taget, och ett 409 låser sparningen tills sidan laddas om. Här bor
// logiken en gång så att dokument, presentationer och ritningar delar den.
//
//   const autosparning = skapaAutosparning({
//     data: () => modell.tillJson(),
//     spara: (data) => api(`/api/dokument/${id}`, jsonKropp(data)),
//     påStatus: (status) => { ... },
//     påKonflikt: () => { ... },
//   })
//
//   autosparning.schemalägg()  // vid varje ändring
//   await autosparning.vänta() // före omladdning eller export

export function skapaAutosparning({
  data,
  spara,
  påStatus = () => {},
  påKonflikt = () => {},
  fördröjning = 700,
  varnaVidOmladdning = false,
}) {
  let timer = null
  let kö = Promise.resolve()
  let konflikt = false
  let väntande = false
  let antalIKö = 0
  const ejSkickade = new Set()
  const lyssnare = new AbortController()

  function varna(event) {
    event.preventDefault()
    event.returnValue = true
  }

  function status(uppdatering) {
    try {
      påStatus(uppdatering)
    } catch {
      // En trasig statusvy får aldrig stoppa sparningen.
    }
  }

  function schemalägg() {
    if (konflikt) return kö
    clearTimeout(timer)
    väntande = true
    if (varnaVidOmladdning) window.addEventListener('beforeunload', varna)
    status({ typ: 'sparar' })
    timer = setTimeout(() => {
      timer = null
      sparaNu()
    }, fördröjning)
    return kö
  }

  function sparaNu(slutspara = false) {
    if (konflikt) return kö
    // Vid sidbyte kan fliken försvinna innan kön körs. Lämna då över
    // alla ännu oskickade jobb i ordning. Kön tar emot svaren som vanligt
    // om fliken bara gömdes eller återkommer ur bakåtcachen.
    const överlämna = slutspara === true && kanKöaSparning()
    if (överlämna) for (const skicka of ejSkickade) skicka()
    if (!väntande) return kö
    clearTimeout(timer)
    timer = null

    // Ögonblicksbilden tas här, utanför kön, så att senare ändringar inte
    // smyger sig in i en sparning som redan är på väg.
    let ögonblick
    try {
      ögonblick = data()
    } catch (fel) {
      status({ typ: 'fel', fel })
      return kö
    }

    väntande = false
    let överlämnat
    function skicka() {
      ejSkickade.delete(skicka)
      överlämnat = spara(ögonblick, true)
      överlämnat.catch(() => {}) // fångas i kön nedan
    }
    if (överlämna) skicka()
    else ejSkickade.add(skicka)
    antalIKö++
    kö = kö.then(async () => {
      ejSkickade.delete(skicka)
      if (konflikt) {
        antalIKö--
        return null
      }
      try {
        let resultat
        try {
          resultat = await (överlämnat ?? spara(ögonblick, slutspara === true))
        } finally {
          antalIKö--
        }
        if (resultat?.svar?.status === 409) {
          konflikt = true
          status({ typ: 'konflikt', data: resultat.data })
          påKonflikt(resultat)
          return null
        }
        if (!resultat?.svar?.ok) {
          throw new Error(resultat?.data?.fel ?? `Fel ${resultat?.svar?.status ?? '?'}`)
        }
        if (varnaVidOmladdning && !väntande && !antalIKö) {
          window.removeEventListener('beforeunload', varna)
        }
        status({ typ: 'sparat', data: resultat.data })
        return resultat.data
      } catch (fel) {
        // Ett nätverksfel får inte tyst tappa ändringen: behåll den som
        // väntande och försök igen när webbläsaren är online igen.
        // En senare köad ögonblicksbild innehåller redan ändringen.
        if (!antalIKö) väntande = true
        status({ typ: 'fel', fel })
        return null
      }
    })

    return kö
  }

  function vänta() {
    clearTimeout(timer)
    timer = null
    if (väntande && !konflikt) return sparaNu()
    return kö
  }

  function stäng() {
    lyssnare.abort()
    if (varnaVidOmladdning) window.removeEventListener('beforeunload', varna)
    clearTimeout(timer)
    timer = null
  }

  function återställ() {
    konflikt = false
    väntande = false
  }

  // Sidan kan stängas, döljas eller tappa nätet mitt i debouncefönstret.
  // Då måste den väntande ändringen sparas innan webbläsaren släpper den.
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const signal = lyssnare.signal
    window.addEventListener('pagehide', () => sparaNu(true), { signal })
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') sparaNu(true)
    }, { signal })
    window.addEventListener('online', sparaNu, { signal })
  }

  return {
    schemalägg,
    sparaNu,
    vänta,
    stäng,
    återställ,
    ärKonflikt: () => konflikt,
    harVäntande: () => väntande || antalIKö > 0,
    inväntaKö: () => kö,
  }
}
