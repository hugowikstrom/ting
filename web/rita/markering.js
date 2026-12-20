// Pennan har företräde. Vanliga klick, handtag och textredigering går
// vidare till samma interaktion som i Presentationer.
export function kopplaMarkering(yta, duk, flyttaValda) {
  yta.addEventListener('pointerdown', start => {
    if (!start.isPrimary || start.button !== 0 || start.target.closest('[data-handle], [contenteditable="true"]')) return
    const objekt = start.target.closest('.p-element')
    const valda = [...yta.querySelectorAll(':scope > .p-element.vald')]
    if (objekt && (start.shiftKey || !valda.includes(objekt) || valda.length < 2)) return
    start.stopImmediatePropagation()
    start.preventDefault()
    yta.focus({ preventScroll: true })
    yta.setPointerCapture(start.pointerId)
    const ruta = yta.getBoundingClientRect()
    const skala = ruta.width / yta.offsetWidth
    const ram = document.createElement('div')
    ram.className = 'rita-ram'
    if (!objekt) yta.append(ram)

    const lyssnare = new AbortController()
    const alternativ = { signal: lyssnare.signal }
    yta.addEventListener('pointermove', visa, alternativ)
    yta.addEventListener('pointerup', avsluta, alternativ)
    yta.addEventListener('lostpointercapture', avsluta, alternativ)
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') avbryt()
    }, alternativ)

    function visa(e) {
      if (e.pointerId !== start.pointerId) return
      const dx = (e.clientX - start.clientX) / skala
      const dy = (e.clientY - start.clientY) / skala
      if (objekt) {
        for (const el of valda) el.style.translate = `${dx}px ${dy}px`
      } else {
        ram.style.left = `${(Math.min(start.clientX, e.clientX) - ruta.left) / skala}px`
        ram.style.top = `${(Math.min(start.clientY, e.clientY) - ruta.top) / skala}px`
        ram.style.width = `${Math.abs(dx)}px`
        ram.style.height = `${Math.abs(dy)}px`
      }
    }

    function avbryt() {
      lyssnare.abort()
      ram.remove()
      for (const el of valda) el.style.removeProperty('translate')
    }

    function avsluta(e) {
      if (e.pointerId !== start.pointerId) return
      avbryt()
      if (e.type !== 'pointerup') return
      const dx = e.clientX - start.clientX
      const dy = e.clientY - start.clientY
      if (objekt) {
        if (!objekt.isConnected) return
        if (Math.hypot(dx, dy) < 3) duk.välj(objekt.dataset.id)
        else flyttaValda(Math.round(dx / skala), Math.round(dy / skala), Symbol())
        return
      }
      const ids = start.shiftKey ? duk.valda() : []
      for (const el of yta.querySelectorAll(':scope > .p-element:not([inert])')) {
        const r = el.getBoundingClientRect()
        if (r.left >= Math.min(start.clientX, e.clientX) && r.right <= Math.max(start.clientX, e.clientX) &&
            r.top >= Math.min(start.clientY, e.clientY) && r.bottom <= Math.max(start.clientY, e.clientY)) {
          ids.push(el.dataset.id)
        }
      }
      duk.väljFlera(ids)
    }
  })
}
