// Egna uppladdade bakgrunder: listan, uppladdningen och borttagningen.
//
// Bilden skickas som råa byte till /api/meet/bakgrunder och sparas där som en
// vanlig fil i användarens eget utrymme. Ingenting av bilden lagras här i
// webbläsaren - bara id, namn och storlek, så att knapparna går att rita.

export const EGEN_TAK = 12
export const EGEN_TAK_BYTE = 8 * 1024 * 1024
export const EGNA_TYPER = ['image/png', 'image/jpeg', 'image/webp']

async function svarsfel(svar, standard) {
  try {
    const data = await svar.json()
    return data?.fel || standard
  } catch {
    return standard
  }
}

export function skapaEgnaBakgrunder() {
  let lista = []
  let hämtad = false

  async function hämta({ tvinga = false } = {}) {
    if (hämtad && !tvinga) return lista
    try {
      const svar = await fetch('/api/meet/bakgrunder', { headers: { accept: 'application/json' } })
      if (!svar.ok) {
        // Utan session eller utan stöd: inga egna bakgrunder, men appen i
        // övrigt ska fungera precis som vanligt.
        lista = []
        hämtad = true
        return lista
      }
      const data = await svar.json()
      lista = Array.isArray(data?.bakgrunder) ? data.bakgrunder : []
      hämtad = true
    } catch {
      lista = []
      hämtad = true
    }
    return lista
  }

  // Laddar upp en fil. Kastar ett fel med ett läsbart meddelande på svenska.
  async function laddaUpp(fil) {
    if (!fil) throw new Error('Ingen fil vald.')
    if (!EGNA_TYPER.includes(fil.type)) {
      throw new Error('Bakgrunden måste vara en PNG-, JPEG- eller WebP-bild.')
    }
    if (fil.size > EGEN_TAK_BYTE) {
      throw new Error(`Bilden är för stor. Högst ${Math.round(EGEN_TAK_BYTE / 1024 / 1024)} MB.`)
    }
    if (lista.length >= EGEN_TAK) {
      throw new Error(`Du har redan ${EGEN_TAK} egna bakgrunder. Ta bort en först.`)
    }
    const namn = (fil.name || 'Egen bakgrund').replace(/\.[a-z0-9]{1,10}$/i, '')
    const svar = await fetch(`/api/meet/bakgrunder?namn=${encodeURIComponent(namn)}`, {
      method: 'POST',
      headers: { 'content-type': fil.type },
      body: fil,
    })
    if (!svar.ok) throw new Error(await svarsfel(svar, 'Bilden gick inte att spara.'))
    const post = await svar.json()
    lista = [...lista, post]
    return post
  }

  async function taBort(id) {
    const svar = await fetch(`/api/meet/bakgrunder/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!svar.ok && svar.status !== 404) {
      throw new Error(await svarsfel(svar, 'Bilden gick inte att ta bort.'))
    }
    lista = lista.filter((b) => b.id !== id)
    return true
  }

  return {
    hämta,
    laddaUpp,
    taBort,
    get lista() { return lista },
    get antal() { return lista.length },
    har: (id) => lista.some((b) => b.id === id),
  }
}
