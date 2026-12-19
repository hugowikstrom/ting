// Kort beskedrad längst ner i fönstret. Samma element kan användas av alla
// appar: visa() byter text och startar en ny timer, dölj() städar direkt.

export function skapaBesked(element, { millisekunder = 2600 } = {}) {
  if (!element) throw new Error('Beskedet saknar ett element')
  let timer = null

  function dölj() {
    clearTimeout(timer)
    timer = null
    element.hidden = true
    element.textContent = ''
  }

  function visa(text) {
    if (text === null || text === undefined || text === '') {
      dölj()
      return
    }
    clearTimeout(timer)
    element.textContent = String(text)
    element.hidden = false
    timer = setTimeout(dölj, millisekunder)
  }

  return { visa, dölj }
}
