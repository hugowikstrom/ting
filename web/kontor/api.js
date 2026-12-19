// Gemensam HTTP-klient för ting-apparna. Alla svar går genom samma form:
// { svar, data } där data är JSON eller null. Anroparen avgör själv vad
// statuskoden betyder; 409 hanteras av autosparningen.

export async function api(stig, valjanden = {}) {
  const svar = await fetch(stig, valjanden)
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
