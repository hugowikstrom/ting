// Gemensam HTTP-klient för ting-apparna. Alla svar går genom samma form:
// { svar, data } där data är JSON eller null. Anroparen avgör själv vad
// statuskoden betyder; 409 hanteras av autosparningen.

export async function api(stig, valjanden = {}) {
  // Även första sparningen måste kunna slutföras utan fliken.
  const sparning = valjanden.slutspara === true ||
    (valjanden.slutspara === false && !stig.startsWith('/api/ark/'))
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
