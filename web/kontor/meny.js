// Menyraden i ting-apparna byggs med <details class="meny">. Här finns bara
// de beteenden som markup inte ger gratis: klick utanför stänger menyn,
// Escape stänger den, och ett val inne i listan stänger den.

export function stängMenyer(rot = document) {
  for (const meny of rot.querySelectorAll('details.meny[open]')) {
    meny.open = false
  }
}

export function kopplaMeny(rot = document) {
  rot.addEventListener('click', (händelse) => {
    for (const meny of rot.querySelectorAll('details.meny')) {
      if (meny.open && !meny.contains(händelse.target)) meny.open = false
    }
  })

  rot.addEventListener('keydown', (händelse) => {
    if (händelse.key === 'Escape') stängMenyer(rot)
  })

  for (const meny of rot.querySelectorAll('details.meny')) {
    meny.addEventListener('click', (händelse) => {
      if (händelse.target.closest('.meny-lista button')) meny.open = false
    })
  }
}
