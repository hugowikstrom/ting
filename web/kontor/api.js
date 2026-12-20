// Gemensam HTTP-klient för ting-apparna. Alla svar går genom samma form:
// { svar, data } där data är JSON eller null. Anroparen avgör själv vad
// statuskoden betyder; 409 hanteras av autosparningen.

export async function api(stig, valjanden = {}) {
  // Även första sparningen måste kunna slutföras utan fliken.
  const redigering = ['POST', 'PUT'].includes(valjanden.method) &&
    /^\/api\/(kalender|uppgifter\/uppgifter)(\/[\w-]+)?$/.test(stig)
  const sparning = typeof valjanden.slutspara === 'boolean' ||
    (redigering && kanKöaSparning() && document.documentElement.hasAttribute('data-lokalt'))
  if (!valjanden.method && typeof window !== 'undefined' && !window.lokalBas) {
    try {
      if (localStorage.getItem('ting-utan-nat')) {
        valjanden = { ...valjanden, headers: { ...valjanden.headers, 'x-ting-lokalt': '1' } }
      }
    } catch { /* Lagring är avstängd. */ }
  }
  const svar = await (sparning ? slutspara : fetch)(stig, valjanden)
  if (svar.status === 204) return { svar, data: null }

  let data = null
  try {
    data = await svar.json()
  } catch {
    data = null
  }
  return { svar, data }
}

export function jsonKropp(data, method = 'PUT') {
  return {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  }
}

export function felmeddelande(svar, data) {
  return data?.fel ?? `Fel ${svar.status}`
}

// Behåll samma API, versionskontroll och svar även om sidan kommer
// tillbaka ur webbläsarens bakåtcache.
const pågår = new Map()

export function kanKöaSparning() {
  return typeof window !== 'undefined' && !window.lokalBas && !!navigator.serviceWorker?.controller
}

function slutspara(stig, val) {
  const arbetare = navigator.serviceWorker?.controller
  if (!arbetare || window.lokalBas) return fetch(stig, { ...val, keepalive: val.slutspara })
  const efter = val.slutspara && pågår.get(stig)
  const id = crypto.randomUUID()
  pågår.set(stig, id)
  return new Promise((klar, fel) => {
    const { port1, port2 } = new MessageChannel()
    // En äldre tjänstearbetare kan styra sidan under uppdatering.
    const timer = setTimeout(() => {
      port1.close()
      fel(new Error('Inget svar på sparningen'))
    }, 15000)
    port1.onmessage = ({ data }) => {
      clearTimeout(timer)
      port1.close()
      if (data) klar(new Response(data.status === 204 ? null : data.text, { status: data.status }))
      else fel(new Error('Sparningen misslyckades'))
    }
    arbetare.postMessage({
      typ: efter ? 'fortsätt-sparning' : 'slutspara',
      stig, method: val.method, body: val.body, id, efter,
    }, [port2])
  }).finally(() => {
    if (pågår.get(stig) === id) pågår.delete(stig)
    arbetare.postMessage({ typ: 'kvittera-sparning', id })
  })
}

// Först när appens vanliga konfliktknapp har sparat en kopia får just den
// köade versionen tas bort. En senare ändring i en annan flik bevaras.
export async function kvitteraKopia(version) {
  if (!version) return
  const konto = await (await caches.open('ting-lokal-anvandare')).match('/api/autentisering/jag')
  if (!konto) return
  const id = (await konto.json()).anvandare.id
  const stig = '/api' + location.pathname + '/' + new URLSearchParams(location.search).get('id')
  navigator.serviceWorker.controller?.postMessage({ typ: 'lokalt-radera', id, stig, version: Number(version) })
}
