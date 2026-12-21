// Återanvänd raderna och deras lyssnare medan användaren filtrerar och sorterar.
export function skapaTitellista(lista, skapaRad, tomText) {
  const rad = document.createElement('div')
  const filter = document.createElement('input')
  filter.type = 'search'
  filter.className = 'knapp-liten'
  filter.placeholder = 'Filtrera på titel'
  filter.setAttribute('aria-label', filter.placeholder)
  const sortering = document.createElement('select')
  sortering.className = 'knapp-liten'
  sortering.setAttribute('aria-label', 'Sortera efter')
  sortering.add(new Option('Senast ändrad', 'senast'))
  sortering.add(new Option('Namn A–Ö', 'namn'))
  sortering.add(new Option('Namn Ö–A', 'omvant'))
  const status = document.createElement('div')
  status.setAttribute('role', 'status')
  rad.append(filter, ' ', sortering, status)
  rad.hidden = true
  lista.before(rad)

  const jämför = new Intl.Collator('sv', { numeric: true, sensitivity: 'base' }).compare
  let poster = []

  function uppdatera() {
    const fråga = filter.value.trim().normalize().toLowerCase()
    const träffar = poster.filter(post => post.titel.includes(fråga))
    if (sortering.value !== 'senast') {
      const riktning = sortering.value === 'namn' ? 1 : -1
      träffar.sort((a, b) => riktning * jämför(a.titel, b.titel))
    }
    status.textContent = !fråga ? '' : träffar.length ? `${träffar.length} av ${poster.length}` : 'Ingen titel matchar.'
    lista.replaceChildren(...träffar.map(post => post.rad))
  }

  filter.addEventListener('input', uppdatera)
  sortering.addEventListener('change', uppdatera)
  return nya => {
    rad.hidden = !nya?.length
    poster = []
    if (!nya) return
    if (!nya.length) {
      lista.replaceChildren(Object.assign(document.createElement('p'), { className: 'tom-lista', textContent: tomText }))
      return
    }
    poster = nya.map(post => ({
      titel: (post.titel || 'Namnlös').normalize().toLowerCase(),
      rad: skapaRad(post),
    }))
    uppdatera()
  }
}
