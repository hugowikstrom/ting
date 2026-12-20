// Laddas före appmodulerna, enbart i den statiska utgåvan.
;(() => {
  const besked = 'Mail, Meet, delning mellan användare och AI finns i webbvarianten av ting.'
  const serverapp = /^\/(?:mail|meet|dela)(?:\.html)?(?:\/|$)/
  if (serverapp.test(location.pathname) || /^\/inloggning\b/.test(location.pathname)) {
    if (serverapp.test(location.pathname)) alert(besked)
    location.replace('/')
    return
  }

  // Även knappar och länkar som apparna skapar efter sidladdning.
  document.addEventListener('click', händelse => {
    const länk = händelse.target.closest('a[href]')
    const kräverServer = länk?.origin === location.origin && serverapp.test(länk.pathname)
    if (!kräverServer && !händelse.target.closest('.ai-orb, [data-atgard="dela"], #handelse-meet')) return
    händelse.preventDefault()
    händelse.stopImmediatePropagation()
    alert(besked)
  }, true)

  const stil = document.createElement('style')
  stil.textContent = `
    #ting-skal .skal-ut { display: none; }
    .lokala-data { display: flex; flex-wrap: wrap; gap: 8px; }
  `
  document.head.append(stil)

  document.addEventListener('DOMContentLoaded', () => {
    const etikett = document.querySelector('.kalender-etikett')
    if (etikett) etikett.textContent = 'Lokal kalender'

    const ingress = document.querySelector('.start #tomt > p')
    if (!ingress) return
    ingress.textContent = 'Dina filer sparas i den här webbläsaren. Exportera en säkerhetskopia innan du rensar webbplatsdata.'
    const rad = document.createElement('div')
    rad.className = 'lokala-data'
    rad.innerHTML = `
      <button type="button" class="knapp-liten" id="exportera-ting">Exportera allt</button>
      <button type="button" class="knapp-liten" id="importera-ting">Importera kopia</button>
      <input type="file" hidden>
    `
    ingress.after(rad)
    const filval = rad.querySelector('input')
    rad.querySelector('#exportera-ting').onclick = async () => {
      try {
        await window.exporteraTing()
      } catch (fel) {
        alert('Exporten misslyckades. ' + fel.message)
      }
    }
    rad.querySelector('#importera-ting').onclick = () => filval.click()
    filval.onchange = async () => {
      const [fil] = filval.files
      filval.value = ''
      if (!fil || !confirm('Importen ersätter alla lokala data i ting. Stäng först andra flikar med ting. Vill du fortsätta?')) return
      try {
        await window.importeraTing(fil)
        location.reload()
      } catch (fel) {
        alert('Importen misslyckades. ' + fel.message)
      }
    }
  })
})()
