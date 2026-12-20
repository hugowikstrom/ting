import { bekräfta } from '../kontor/bekraftelse.js'

// Läs vid varje ändring så att andra flikars vyer finns med.
export function kopplaVyer({ nyckel, läsFilter, använd }) {
  const dialog = document.querySelector('#vyer')
  const lista = document.querySelector('#vy-lista')
  const namn = document.querySelector('#vy-namn')
  const fel = document.querySelector('#vy-fel')
  const öppna = document.querySelector('#egna-vyer')

  function varna(text) {
    fel.hidden = !text
    fel.textContent = text
  }

  function läs() {
    try {
      const vyer = JSON.parse(localStorage.getItem(nyckel()) ?? '[]')
      if (Array.isArray(vyer) && vyer.every(v => typeof v?.namn === 'string')) return vyer
    } catch { /* Lagringen kan vara avstängd. */ }
    varna('Kunde inte läsa egna vyer i webbläsaren.')
    return null
  }

  function skriv(vyer) {
    try {
      localStorage.setItem(nyckel(), JSON.stringify(vyer))
      return true
    } catch {
      varna('Kunde inte spara egna vyer i webbläsaren.')
      return false
    }
  }

  function visa() {
    lista.replaceChildren()
    varna('')
    for (const vy of läs() ?? []) {
      const rad = document.createElement('div')
      const välj = document.createElement('button')
      const taBort = document.createElement('button')
      välj.type = taBort.type = 'button'
      välj.className = taBort.className = 'knapp-liten'
      välj.textContent = vy.namn
      välj.onclick = () => {
        dialog.close()
        använd(vy)
      }
      taBort.textContent = 'Ta bort'
      taBort.setAttribute('aria-label', 'Ta bort ' + vy.namn)
      taBort.onclick = async () => {
        if (!await bekräfta({ titel: 'Ta bort vy', text: vy.namn })) return
        const aktuella = läs()
        if (aktuella && skriv(aktuella.filter(v => v.id !== vy.id))) visa()
      }
      rad.append(välj, taBort)
      lista.append(rad)
    }
  }

  öppna.addEventListener('click', () => {
    namn.value = ''
    visa()
    dialog.showModal()
  })
  document.querySelector('#vy-stang').onclick = () => dialog.close()
  document.querySelector('#vy-form').onsubmit = h => {
    h.preventDefault()
    const vyer = läs()
    if (!vyer) return
    const text = namn.value.trim()
    if (!text) return varna('Skriv ett namn.')
    if (vyer.some(v => v.namn === text)) return varna('Namnet används redan. Välj ett annat.')
    if (skriv([...vyer, { ...läsFilter(), namn: text, id: crypto.randomUUID() }])) dialog.close()
  }
}
