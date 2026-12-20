// Laddas före appmodulerna, enbart i den statiska utgåvan.
;(() => {
  const besked = 'Mail, Meet, delning mellan användare och AI finns i webbvarianten av ting.'
  const serverapp = /^(mail|meet|dela|inloggning)(?:\.html)?(?:\/|$)/
  const app = stig => stig.startsWith(lokalBas) && stig.slice(lokalBas.length).match(serverapp)?.[1]
  const direkt = app(location.pathname)
  if (direkt) history.replaceState(null, '', lokalBas)

  function visaWebblänk(mål) {
    const dialog = document.createElement('dialog')
    dialog.className = 'webbvariant'
    dialog.innerHTML = '<p></p><a>Öppna webbvarianten</a><button class="knapp-liten">Stäng</button>'
    dialog.querySelector('p').textContent = besked + ' Lokala filer följer inte med.'
    dialog.querySelector('a').href = webbAdress + mål
    dialog.querySelector('button').onclick = () => dialog.close()
    dialog.onclose = () => dialog.remove()
    document.body.append(dialog)
    dialog.showModal()
  }

  // Även knappar och länkar som apparna skapar efter sidladdning.
  document.addEventListener('click', händelse => {
    const länk = händelse.target.closest('a[href]')
    const kräverServer = länk?.origin === location.origin && app(länk.pathname)
    if (!kräverServer && !händelse.target.closest('.ai-orb, [data-atgard="dela"], #handelse-meet')) return
    händelse.preventDefault()
    händelse.stopImmediatePropagation()
    visaWebblänk(kräverServer || (händelse.target.closest('#handelse-meet') ? 'meet' : ''))
  }, true)

  document.addEventListener('DOMContentLoaded', () => {
    if (direkt && direkt !== 'inloggning') visaWebblänk(direkt === 'dela' ? '' : direkt)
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
