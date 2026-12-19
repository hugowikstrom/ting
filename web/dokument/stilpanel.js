// Stilar-panel för Skrivaren, i LibreOffice Writers anda: snabbval för
// styckeformat och textfärg som proxar till de befintliga kontrollerna i
// huvudverktygsraden (#stilval, #textfarg) istället för att duplicera deras
// logik. Byggd enligt samma mönster som web/kontor/kommentarer.js.

const STILAR = [
  { värde: 'Normal', etikett: 'Normal', stil: '' },
  { värde: 'Rubrik1', etikett: 'Rubrik 1', stil: 'font-size:1.5em;font-weight:700' },
  { värde: 'Rubrik2', etikett: 'Rubrik 2', stil: 'font-size:1.3em;font-weight:700' },
  { värde: 'Rubrik3', etikett: 'Rubrik 3', stil: 'font-size:1.15em;font-weight:600' },
  { värde: 'Rubrik4', etikett: 'Rubrik 4', stil: 'font-size:1.05em;font-weight:600' },
  { värde: 'Rubrik5', etikett: 'Rubrik 5', stil: 'font-size:1em;font-weight:600' },
  { värde: 'Rubrik6', etikett: 'Rubrik 6', stil: 'font-size:0.9em;font-weight:600' },
]

const TEXTFÄRGER = ['#202124', '#d93025', '#188038', '#1967d2', '#f9ab00', '#9334e6']

export function initieraStilpanel({ stilval, textfarg }) {
  const knapp = document.createElement('button')
  knapp.type = 'button'
  knapp.className = 'verktyg stilpanel-knapp'
  knapp.id = 'stilpanel-knapp'
  knapp.setAttribute('aria-label', 'Stilar')
  knapp.title = 'Stilar'
  knapp.textContent = 'Stilar'
  const verktygsrad =
    document.querySelector('#verktygsrad') ?? document.querySelector('.verktygsrad')
  if (verktygsrad) verktygsrad.append(knapp)

  const panel = document.createElement('aside')
  panel.className = 'stilpanel'
  panel.hidden = true
  panel.setAttribute('aria-label', 'Stilar')
  panel.innerHTML = `
    <header class="stilpanel-topp">
      <h2>Stilar</h2>
      <button type="button" class="stilpanel-stang" aria-label="Stäng stilar">×</button>
    </header>
    <div class="stilpanel-lista"></div>
    <div class="stilpanel-farger" aria-label="Textfärg"></div>
  `
  document.body.append(panel)

  const lista = panel.querySelector('.stilpanel-lista')
  const fargrad = panel.querySelector('.stilpanel-farger')
  const stäng = panel.querySelector('.stilpanel-stang')

  for (const { värde, etikett, stil } of STILAR) {
    const stilknapp = document.createElement('button')
    stilknapp.type = 'button'
    stilknapp.className = 'stilpanel-stil'
    stilknapp.style.cssText = stil
    stilknapp.textContent = etikett
    stilknapp.addEventListener('click', () => {
      if (!stilval) return
      stilval.value = värde
      stilval.dispatchEvent(new Event('change'))
    })
    lista.append(stilknapp)
  }

  for (const färg of TEXTFÄRGER) {
    const svatch = document.createElement('button')
    svatch.type = 'button'
    svatch.className = 'stilpanel-farg'
    svatch.style.background = färg
    svatch.setAttribute('aria-label', `Textfärg ${färg}`)
    svatch.addEventListener('click', () => {
      if (!textfarg) return
      textfarg.value = färg
      textfarg.dispatchEvent(new Event('change'))
    })
    fargrad.append(svatch)
  }

  function öppna() {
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

  return { öppna, växla }
}
