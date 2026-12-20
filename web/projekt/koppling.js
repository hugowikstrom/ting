import { api } from '../kontor/api.js'

export function uppgiftsadress(id) {
  return '/uppgifter?uppgift=' + encodeURIComponent(id)
}

// Kortet refererar en uppgift med id. Även vid läsfel eller arkivering
// ska länken överleva när någon redigerar andra fält på kortet.
export function kopplaUppgifter(dialog) {
  const val = dialog.querySelector('#uppgift-koppling')
  const knapp = dialog.querySelector('#hamta-koppling')
  const länk = dialog.querySelector('#koppling-lank')
  const besked = dialog.querySelector('#koppling-besked')
  let begäran

  function visaLänk() {
    länk.hidden = !val.value
    länk.href = uppgiftsadress(val.value)
  }

  async function läs() {
    if (knapp.hasAttribute('aria-disabled')) return
    const id = val.value
    const anrop = begäran = new AbortController()
    knapp.setAttribute('aria-disabled', 'true')
    val.disabled = true
    besked.textContent = 'Hämtar uppgifter…'
    try {
      const { svar, data } = await api('/api/uppgifter', { signal: anrop.signal })
      if (anrop.signal.aborted) return
      if (!svar.ok || !Array.isArray(data?.uppgifter)) throw new Error()
      const valbara = data.uppgifter.map(u =>
        new Option([u.titel, u.forfaller, u.klar ? 'Klar' : 'Öppen'].filter(Boolean).join(' · '), u.id))
      if (id && !data.uppgifter.some(u => u.id === id)) valbara.push(new Option('Saknas eller är arkiverad', id))
      val.replaceChildren(new Option('Ingen koppling', ''), ...valbara)
      val.value = id
      val.hidden = false
      val.disabled = false
      besked.textContent = data.uppgifter.length ? 'Kortet och uppgiften har egna statusar.' : 'Inga valbara uppgifter.'
      if (document.activeElement === knapp) val.focus()
      knapp.hidden = true
    } catch {
      if (!anrop.signal.aborted) besked.textContent = 'Kunde inte läsa Uppgifter. Försök igen.'
    } finally {
      if (!anrop.signal.aborted) {
        knapp.removeAttribute('aria-disabled')
        val.disabled = false
      }
    }
  }

  knapp.onclick = läs
  val.onchange = visaLänk
  dialog.addEventListener('close', () => { if (!dialog.open) begäran?.abort() })
  return {
    visa(id) {
      begäran?.abort()
      knapp.removeAttribute('aria-disabled')
      knapp.hidden = val.disabled = false
      val.hidden = true
      val.replaceChildren(new Option('', id || ''))
      besked.textContent = ''
      visaLänk()
      if (id) läs()
    },
    värde: () => val.value || null,
  }
}
