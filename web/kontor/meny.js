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

  rot.addEventListener('focusin', händelse => {
    for (const meny of rot.querySelectorAll('details.meny[open]')) {
      if (!meny.contains(händelse.target)) meny.open = false
    }
  })

  // Före redigeringsytans egna kortkommandon.
  rot.addEventListener('keydown', (händelse) => {
    const { key, target } = händelse
    if (händelse.altKey || händelse.ctrlKey || händelse.metaKey || händelse.isComposing) return
    const meny = target.closest?.('details.meny')
    if (händelse.shiftKey && key.startsWith('Arrow')) return
    if (key === 'Escape') {
      const öppen = rot.querySelector('details.meny[open]')
      if (!öppen) return
      stängMenyer(rot)
      öppen.querySelector('summary').focus()
    } else {
      if (!meny || target.closest('input, textarea, select')) return
      const sidled = key === 'ArrowLeft' || key === 'ArrowRight'
      const bokstav = /^\p{L}$/u.test(key)
      if (!sidled && !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key) && !(bokstav && meny.open)) return
      let vald = meny
      if (sidled) {
        const rad = [...meny.parentElement.querySelectorAll(':scope > details.meny')]
          .filter(m => m.getClientRects().length)
        const steg = key === 'ArrowRight' ? 1 : -1
        vald = rad[(rad.indexOf(meny) + steg + rad.length) % rad.length]
      }
      if (!vald.open) {
        stängMenyer(rot)
        vald.open = true
      }
      const val = [...vald.querySelectorAll('.meny-lista :is(button:enabled, a[href])')]
        .filter(el => el.getClientRects().length)
      const i = val.indexOf(target)
      let nästa
      if (bokstav) {
        nästa = [...val.slice(i + 1), ...val.slice(0, i + 1)].find(el =>
          el.innerText.trim().toLowerCase().startsWith(key.toLowerCase()))
      } else if (key === 'End' || (key === 'ArrowUp' && i <= 0)) nästa = val.at(-1)
      else if (key === 'ArrowUp') nästa = val[i - 1]
      else if (key === 'ArrowDown') nästa = val[i + 1] ?? val[0]
      else nästa = val[0]
      nästa?.focus()
    }
    händelse.preventDefault()
    händelse.stopImmediatePropagation()
  }, true)

  for (const meny of rot.querySelectorAll('details.meny')) {
    meny.addEventListener('click', (händelse) => {
      if (!händelse.target.closest('.meny-lista button')) return
      // En dialog behöver en synlig öppnare att lämna tillbaka fokus till.
      // Efter ett pekval ska piltangenterna fortfarande styra ritade objekt.
      if (händelse.detail === 0 && meny.contains(document.activeElement)) meny.querySelector('summary').focus()
      meny.open = false
    }, true)
  }
}
