// Debounced autosparning med serialisering och versionskonflikt.
//
// Mönstret kommer från web/ark/app.js: ändringar skjuts upp 700 ms, sparningar
// körs en i taget, och ett 409 låser sparningen tills sidan laddas om. Här bor
// logiken en gång så att dokument, presentationer och Drive delar den.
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
}) {
  let timer = null
  let kö = Promise.resolve()
  let konflikt = false
  let väntande = false
  let nätverksfel = false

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
    status({ typ: 'sparar' })
    timer = setTimeout(() => {
      timer = null
      sparaNu()
    }, fördröjning)
    return kö
  }

  function sparaNu() {
    if (konflikt || !väntande) return kö
    clearTimeout(timer)
    timer = null
    väntande = false

    // Ögonblicksbilden tas här, utanför kön, så att senare ändringar inte
    // smyger sig in i en sparning som redan är på väg.
    let ögonblick
    try {
      ögonblick = data()
    } catch (fel) {
      status({ typ: 'fel', fel })
      return kö
    }

    kö = kö.then(async () => {
      if (konflikt) return null
      try {
        const resultat = await spara(ögonblick)
        if (resultat?.svar?.status === 409) {
          konflikt = true
          status({ typ: 'konflikt', data: resultat.data })
          påKonflikt(resultat)
          return null
        }
        if (!resultat?.svar?.ok) {
          throw new Error(resultat?.data?.fel ?? `Fel ${resultat?.svar?.status ?? '?'}`)
        }
        nätverksfel = false
        status({ typ: 'sparat', data: resultat.data })
        return resultat.data
      } catch (fel) {
        // Ett nätverksfel får inte tyst tappa ändringen: behåll den som
        // väntande och försök igen när webbläsaren är online igen.
        nätverksfel = true
        väntande = true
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
    window.addEventListener('pagehide', () => {
      sparaNu()
    })
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') sparaNu()
    })
    window.addEventListener('online', () => {
      if (väntande || nätverksfel) sparaNu()
    })
  }

  return {
    schemalägg,
    sparaNu,
    vänta,
    stäng,
    återställ,
    ärKonflikt: () => konflikt,
    harVäntande: () => väntande,
  }
}
