// Rubriknavigator, i LibreOffice Writers anda: en sidopanel som listar alla
// rubriker i dokumentet och hoppar dit vid klick. Byggd enligt samma mönster
// som web/dokument/stilpanel.js (knapp i verktygsraden, flytande <aside>).

export function initieraRubriknavigator({ hämtaBlock, hoppaTill }) {
  const knapp = document.createElement('button')
  knapp.type = 'button'
  knapp.className = 'verktyg rubriknavigator-knapp'
  knapp.id = 'rubriknavigator-knapp'
  knapp.setAttribute('aria-label', 'Rubriker')
  knapp.title = 'Rubriker'
  knapp.textContent = 'Rubriker'
  const verktygsrad =
    document.querySelector('#verktygsrad') ?? document.querySelector('.verktygsrad')
  if (verktygsrad) verktygsrad.append(knapp)

  const panel = document.createElement('aside')
  panel.className = 'rubriknavigator'
  panel.hidden = true
  panel.setAttribute('aria-label', 'Rubriker')
  panel.innerHTML = `
    <header class="rubriknavigator-topp">
      <h2>Rubriker</h2>
      <button type="button" class="rubriknavigator-stang" aria-label="Stäng rubriker">×</button>
    </header>
    <div class="rubriknavigator-lista"></div>
  `
  document.body.append(panel)

  const lista = panel.querySelector('.rubriknavigator-lista')
  const stäng = panel.querySelector('.rubriknavigator-stang')

  function uppdatera() {
    const block = hämtaBlock() ?? []
    lista.replaceChildren()
    const rubriker = []
    block.forEach((b, index) => {
      if (b.typ === 'rubrik') rubriker.push({ index, niva: b.niva, text: textAv(b) })
    })
    if (!rubriker.length) {
      lista.append(Object.assign(document.createElement('p'), {
        className: 'rubriknavigator-tom',
        textContent: 'Inga rubriker än.',
      }))
      return
    }
    for (const { index, niva, text } of rubriker) {
      const post = document.createElement('button')
      post.type = 'button'
      post.className = `rubriknavigator-post rubriknavigator-niva-${niva}`
      post.textContent = text || '(tom rubrik)'
      post.addEventListener('click', () => hoppaTill(index))
      lista.append(post)
    }
  }

  function textAv(block) {
    return (block.runs ?? []).map((run) => run.text).join('')
  }

  function öppna() {
    uppdatera()
    panel.hidden = false
  }

  function växla() {
    if (panel.hidden) öppna()
    else panel.hidden = true
  }

  knapp.addEventListener('click', växla)
  stäng.addEventListener('click', () => {
    panel.hidden = true
  })

  return { öppna, växla, uppdatera }
}
