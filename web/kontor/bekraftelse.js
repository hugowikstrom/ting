// Delad bekräftelse-/inmatningsdialog, i samma stil som appens egna
// <dialog class="dialog">. Ersätter window.confirm()/window.prompt(), som
// varken går att temasätta eller fungerar väl med automatisering och vissa
// tillgänglighetsverktyg (fryser hela fliken tills de besvaras).
//
// Dialogen skapas en gång per sida (singleton) och återanvänds.

let bekräftaDialog = null
let frågaDialog = null

function byggBekräftaDialog() {
  const dialog = document.createElement('dialog')
  dialog.id = 'bekraftelsedialog'
  dialog.className = 'dialog'
  dialog.setAttribute('aria-labelledby', dialog.id + '-titel')
  dialog.innerHTML = `
    <form method="dialog" class="dialog-innehall">
      <h2 id="${dialog.id}-titel" class="bekraftelse-titel"></h2>
      <p class="bekraftelse-text"></p>
      <div class="dialog-knappar">
        <button type="button" class="knapp-liten bekraftelse-avbryt"></button>
        <button type="submit" value="ok" class="knapp-liten knapp-fara bekraftelse-ok"></button>
      </div>
    </form>
  `
  document.body.append(dialog)
  dialog.querySelector('.bekraftelse-avbryt').addEventListener('click', () => dialog.close('avbryt'))
  return dialog
}

export function bekräfta({
  titel = 'Bekräfta',
  text = '',
  bekräftaText = 'Ta bort',
  avbrytText = 'Avbryt',
} = {}) {
  bekräftaDialog ??= byggBekräftaDialog()
  const dialog = bekräftaDialog
  dialog.querySelector('.bekraftelse-titel').textContent = titel
  dialog.querySelector('.bekraftelse-text').textContent = text
  dialog.querySelector('.bekraftelse-ok').textContent = bekräftaText
  dialog.querySelector('.bekraftelse-avbryt').textContent = avbrytText

  return new Promise((resolve) => {
    function påStäng() {
      dialog.removeEventListener('close', påStäng)
      resolve(dialog.returnValue === 'ok')
    }
    dialog.addEventListener('close', påStäng)
    dialog.returnValue = ''
    dialog.showModal()
  })
}

function byggFrågaDialog() {
  const dialog = document.createElement('dialog')
  dialog.id = 'fragadialog'
  dialog.className = 'dialog'
  dialog.setAttribute('aria-labelledby', dialog.id + '-titel')
  dialog.innerHTML = `
    <form method="dialog" class="dialog-innehall">
      <h2 id="${dialog.id}-titel" class="fraga-titel"></h2>
      <div class="faltrad">
        <label class="fraga-etikett" for="fraga-falt">Namn</label>
        <input id="fraga-falt" class="fraga-falt" type="text" maxlength="120" required autocomplete="off" />
      </div>
      <div class="dialog-knappar">
        <button type="button" class="knapp-liten fraga-avbryt"></button>
        <button type="submit" value="ok" class="knapp-liten fraga-ok"></button>
      </div>
    </form>
  `
  document.body.append(dialog)
  dialog.querySelector('.fraga-avbryt').addEventListener('click', () => dialog.close('avbryt'))
  return dialog
}

export function fråga({
  titel = 'Nytt namn',
  etikett = 'Namn',
  platshållare = '',
  standardvärde = '',
  bekräftaText = 'Skapa',
  avbrytText = 'Avbryt',
} = {}) {
  frågaDialog ??= byggFrågaDialog()
  const dialog = frågaDialog
  const fält = dialog.querySelector('.fraga-falt')
  dialog.querySelector('.fraga-titel').textContent = titel
  dialog.querySelector('.fraga-etikett').textContent = etikett
  dialog.querySelector('.fraga-ok').textContent = bekräftaText
  dialog.querySelector('.fraga-avbryt').textContent = avbrytText
  fält.placeholder = platshållare
  fält.value = standardvärde

  return new Promise((resolve) => {
    function påStäng() {
      dialog.removeEventListener('close', påStäng)
      resolve(dialog.returnValue === 'ok' ? fält.value.trim() : null)
    }
    dialog.addEventListener('close', påStäng)
    dialog.returnValue = ''
    dialog.showModal()
    fält.focus()
    fält.select()
  })
}
