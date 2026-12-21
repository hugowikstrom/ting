// Webbträffar via SearXNG:s JSON-protokoll. Adressen till motorn ställs in
// med miljövariabeln TING_SOKMOTOR, till exempel
//
//   TING_SOKMOTOR=http://127.0.0.1:8888/search
//
// Är den inte satt hoppas webbdelen över tyst, och sökningen fungerar precis
// som förut. Protokollet är `GET <adress>?q=…&format=json`, vilket också
// andra motorer kan tala — därför en inställning och inte en inbyggd motor.
//
// Frågan, och bara frågan, lämnar servern. Inga kakor, inget konto-id, ingen
// referer och ingen text ur kontoret följer med. Sökmotorn får alltså veta
// vad någon på den här servern sökte efter, men inte vem.

const TIMEOUT_MS = 6000

export function sökmotorsadress() {
  const rå = String(process.env.TING_SOKMOTOR ?? '').trim()
  if (!rå) return null
  let url
  try {
    url = new URL(rå)
  } catch {
    console.warn('[ting] TING_SOKMOTOR är ingen giltig adress — webbsökningen är av')
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    console.warn('[ting] TING_SOKMOTOR måste vara http eller https — webbsökningen är av')
    return null
  }
  if (url.pathname === '/' || url.pathname === '') url.pathname = '/search'
  return url
}

export function webbenPåslagen() {
  return Boolean(sökmotorsadress())
}

function renText(värde, längd) {
  return String(värde ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim().slice(0, längd)
}

function säkerLänk(rå) {
  try {
    const url = new URL(String(rå))
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

/**
 * @returns {Promise<{träffar: Array, fel: string|null, motor: string|null}>}
 */
export async function sökWebben(fråga, { antal = 8, tid = TIMEOUT_MS } = {}) {
  const adress = sökmotorsadress()
  const text = renText(fråga, 200)
  if (!adress || !text) return { träffar: [], fel: null, motor: null }

  const url = new URL(adress)
  url.searchParams.set('q', text)
  url.searchParams.set('format', 'json')

  let svar
  try {
    svar = await fetch(url, {
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(tid),
    })
  } catch (fel) {
    // Bara felets art loggas: frågan får inte hamna i loggen.
    console.warn('[ting] sökmotorn svarade inte:', fel.name)
    return { träffar: [], fel: 'Sökmotorn svarade inte.', motor: url.host }
  }
  if (!svar.ok) {
    console.warn('[ting] sökmotorns svarskod:', svar.status)
    return { träffar: [], fel: `Sökmotorn svarade ${svar.status}.`, motor: url.host }
  }
  let data
  try {
    data = await svar.json()
  } catch {
    return { träffar: [], fel: 'Sökmotorn svarade inte med JSON.', motor: url.host }
  }

  const träffar = []
  for (const post of Array.isArray(data?.results) ? data.results : []) {
    const väg = säkerLänk(post?.url)
    if (!väg) continue
    const titel = renText(post?.title, 160) || väg
    träffar.push({
      titel,
      väg,
      plats: renText(post?.engine || post?.engines?.[0], 40) || new URL(väg).host,
      före: '',
      träff: '',
      efter: renText(post?.content, 220),
      webb: true,
    })
    if (träffar.length >= antal) break
  }
  return { träffar, fel: null, motor: url.host }
}
