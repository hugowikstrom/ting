// Ändringshistorik, en lätt läsbar tidslinje byggd på modellens ångra-logg
// (inte full spårning av vem som gjorde vad - bara VAD som ändrades och när).
// Byggd enligt samma mönster som web/dokument/navigator.js.

const GRUPPNAMN = {
  dela: 'Delade stycke',
  sammanfoga: 'Slog ihop stycken',
  flytta: 'Flyttade block',
  tabell: 'Ändrade tabell',
  radera: 'Tog bort text',
  klistra: 'Klistrade in',
  format: 'Ändrade formatering',
  stil: 'Bytte stil',
  justering: 'Ändrade justering',
  lista: 'Ändrade lista',
  checklista: 'Bockade av',
  indrag: 'Ändrade indrag',
  bildstorlek: 'Ändrade bildstorlek',
  ensamRad: 'Ändrade skydd för ensamma rader',
  hallIhop: 'Ändrade sidbrytning mellan stycken',
  radavstand: 'Ändrade radavstånd',
  niva: 'Ändrade rubriknivå',
  sida: 'Ändrade sidinställningar',
  ersatt: 'Sökte och ersatte',
  huvud: 'Ändrade sidhuvud/sidfot',
  kommentar: 'Kommentar',
}

function etikettFör(grupp) {
  return GRUPPNAMN[grupp] ?? 'Textredigering'
}

function klockslag(tid) {
  return new Intl.DateTimeFormat('sv-SE', { hour: '2-digit', minute: '2-digit' }).format(
    new Date(tid),
  )
}

export function initieraÄndringshistorik({ hämtaLogg }) {
  const knapp = document.createElement('button')
  knapp.type = 'button'
  knapp.className = 'verktyg andringshistorik-knapp'
  knapp.id = 'andringshistorik-knapp'
  knapp.setAttribute('aria-label', 'Ändringshistorik')
  knapp.title = 'Ändringshistorik'
  knapp.textContent = 'Historik'
  const verktygsrad =
    document.querySelector('#verktygsrad') ?? document.querySelector('.verktygsrad')
  if (verktygsrad) verktygsrad.append(knapp)

  const panel = document.createElement('aside')
  panel.className = 'andringshistorik'
  panel.hidden = true
  panel.setAttribute('aria-label', 'Ändringshistorik')
  panel.innerHTML = `
    <header class="andringshistorik-topp">
      <h2>Ändringshistorik</h2>
      <button type="button" class="andringshistorik-stang" aria-label="Stäng ändringshistorik">×</button>
    </header>
    <div class="andringshistorik-lista"></div>
  `
  document.body.append(panel)

  const lista = panel.querySelector('.andringshistorik-lista')
  const stäng = panel.querySelector('.andringshistorik-stang')

  function uppdatera() {
    const logg = hämtaLogg() ?? []
    lista.replaceChildren()
    if (!logg.length) {
      lista.append(Object.assign(document.createElement('p'), {
        className: 'andringshistorik-tom',
        textContent: 'Inga ändringar än i den här sessionen.',
      }))
      return
    }
    for (const { grupp, tid } of [...logg].reverse()) {
      const rad = document.createElement('div')
      rad.className = 'andringshistorik-rad'
      const etikett = document.createElement('span')
      etikett.className = 'andringshistorik-etikett'
      etikett.textContent = etikettFör(grupp)
      const klocka = document.createElement('span')
      klocka.className = 'andringshistorik-tid'
      klocka.textContent = klockslag(tid)
      rad.append(etikett, klocka)
      lista.append(rad)
    }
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
