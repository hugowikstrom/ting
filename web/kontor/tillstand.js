// Gemensamma lägen för listor och paneler: laddning, tomt och fel. All text
// sätts med textContent, aldrig som HTML.

function rensa(rot) {
  if (rot) rot.replaceChildren()
}

export function visaLaddning(rot, text = 'Läser…') {
  if (!rot) return
  rensa(rot)
  const box = document.createElement('div')
  box.className = 'tillstand tillstand-laddning'
  box.setAttribute('role', 'status')
  const snurra = document.createElement('span')
  snurra.className = 'tillstand-snurra'
  snurra.setAttribute('aria-hidden', 'true')
  const etikett = document.createElement('span')
  etikett.textContent = text
  box.append(snurra, etikett)
  rot.append(box)
}

export function visaTomt(rot, rubrik, text = '', åtgärd = null) {
  if (!rot) return
  rensa(rot)
  const box = document.createElement('div')
  box.className = 'tillstand tillstand-tomt'
  const h = document.createElement('p')
  h.className = 'tillstand-rubrik'
  h.textContent = rubrik
  box.append(h)
  if (text) {
    const p = document.createElement('p')
    p.className = 'tillstand-text'
    p.textContent = text
    box.append(p)
  }
  if (åtgärd?.text && typeof åtgärd.fn === 'function') {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.className = 'knapp'
    knapp.textContent = åtgärd.text
    knapp.addEventListener('click', åtgärd.fn)
    box.append(knapp)
  }
  rot.append(box)
}

export function visaFel(rot, fel, { försök = null } = {}) {
  if (!rot) return
  rensa(rot)
  const box = document.createElement('div')
  box.className = 'tillstand tillstand-fel'
  box.setAttribute('role', 'alert')
  const p = document.createElement('p')
  p.textContent = typeof fel === 'string' ? fel : fel?.message ?? 'Något gick fel.'
  box.append(p)
  if (typeof försök === 'function') {
    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.className = 'knapp knapp-liten'
    knapp.textContent = 'Försök igen'
    knapp.addEventListener('click', försök)
    box.append(knapp)
  }
  rot.append(box)
}

// Ett valideringsfel åt gången. Ta bort kopplingen även när dialogen
// stängs utan att användaren rättat värdet.
export function fältfel(form, besked) {
  let aktivt
  function rensa() {
    if (!aktivt) return
    aktivt.removeAttribute('aria-invalid')
    aktivt.removeAttribute('aria-describedby')
    aktivt = null
    besked.hidden = true
  }
  form.addEventListener('input', rensa)
  form.closest('dialog')?.addEventListener('close', rensa)
  return (fält, text) => {
    rensa()
    aktivt = fält
    besked.textContent = text
    besked.hidden = false
    fält.setAttribute('aria-invalid', 'true')
    fält.setAttribute('aria-describedby', besked.id)
    fält.focus()
  }
}
