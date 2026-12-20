// Kort beskedrad längst ner i fönstret. Samma element kan användas av alla
// appar: visa() byter text och startar en ny timer, dölj() städar direkt.

export function skapaBesked(element, { millisekunder = 2600 } = {}) {
  if (!element) throw new Error('Beskedet saknar ett element')
  let timer = null
  element.setAttribute('role', 'status')

  function förläng() {
    clearTimeout(timer)
    timer = setTimeout(dölj, Math.max(10000, millisekunder))
  }

  function dölj() {
    clearTimeout(timer)
    timer = null
    element.hidden = true
    element.textContent = ''
  }

  function visa(text, åtgärd) {
    if (text === null || text === undefined || text === '') {
      dölj()
      return
    }
    clearTimeout(timer)
    element.textContent = String(text)
    element.hidden = false
    if (!åtgärd) {
      timer = setTimeout(dölj, millisekunder)
      return
    }

    const knapp = document.createElement('button')
    knapp.type = 'button'
    knapp.textContent = åtgärd.text
    knapp.addEventListener('focus', () => clearTimeout(timer))
    knapp.addEventListener('blur', förläng)
    knapp.addEventListener('click', async () => {
      if (!element.contains(knapp)) return
      dölj()
      try {
        await åtgärd.kör()
      } catch {
        visa('Det gick inte att utföra åtgärden.')
      }
    }, { once: true })
    element.append(' ', knapp)
    förläng()
  }

  return { visa, dölj }
}
