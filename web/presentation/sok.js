// Läs texten en gång per öppning. Sammanfoga formaterade textdelar
// inom ett objekt, men sök aldrig tvärs över två tabellceller.
function* texter(element) {
  if (element.barn) {
    for (const barn of element.barn) yield* texter(barn)
  } else if (element.rader) {
    for (const rad of element.rader) {
      for (const cell of rad) yield cell.text
    }
  } else if (element.runs) {
    yield element.runs.map(del => del.text).join('')
  }
}

export function sökBilder(bilder, gåTill) {
  const dialog = document.querySelector('#sokdialog')
  const fält = dialog.querySelector('input')
  const status = dialog.querySelector('[role="status"]')
  const lista = dialog.querySelector('.soktraffar')
  const innehåll = bilder.map(bild => {
    const delar = []
    for (const element of bild.element) {
      for (const text of texter(element)) {
        if (text) delar.push({ id: element.id, text })
      }
    }
    if (bild.anteckningar) delar.push({ text: bild.anteckningar })
    return delar.map(del => ({ ...del, gemener: del.text.toLowerCase() }))
  })

  function visa() {
    lista.replaceChildren()
    const ord = fält.value.trim().toLowerCase()
    status.textContent = ''
    if (!ord) return
    // En knapp per bild, med den första träffen i sitt sammanhang.
    innehåll.forEach((delar, i) => {
      for (const { id, text, gemener } of delar) {
        const start = gemener.indexOf(ord)
        if (start < 0) continue
        const knapp = document.createElement('button')
        knapp.type = 'button'
        const slut = start + Math.min(ord.length, 60) + 35
        const utdrag = (start > 35 ? '…' : '') + text.slice(Math.max(0, start - 35), slut)
          + (slut < text.length ? '…' : '')
        knapp.textContent = `Bild ${i + 1}${id ? '' : ' · Talaranteckningar'} — ${utdrag}`
        knapp.onclick = () => {
          dialog.close()
          gåTill(i, id)
        }
        lista.append(knapp)
        break
      }
    })
    status.textContent = lista.childElementCount ? `Bilder med träffar: ${lista.childElementCount}` : 'Inga träffar'
  }

  fält.oninput = visa
  fält.onkeydown = händelse => {
    if (händelse.key === 'Enter' && !händelse.isComposing) {
      händelse.preventDefault()
      lista.firstElementChild?.click()
    }
  }
  dialog.onclose = () => {
    if (dialog.open) return
    fält.oninput = fält.onkeydown = dialog.onclose = null
    lista.replaceChildren()
  }
  visa()
  dialog.showModal()
  fält.select()
}
