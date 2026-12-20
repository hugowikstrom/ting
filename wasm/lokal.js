window.lokalBas = new URL('.', document.currentScript.src).pathname
window.webbAdress = lokalBas === '/' ? 'https://ting.nattviken.com/' : location.origin + '/'
window.lokalStart = (async () => {
  try {
    const sw = navigator.serviceWorker
    const adress = new URL('service-worker.js', location.origin + lokalBas).href
    const registrering = await sw.register(adress, { scope: lokalBas })
    if (sw.controller?.scriptURL !== adress) {
      await new Promise((klar, fel) => {
        function kontrollera() {
          if (sw.controller?.scriptURL !== adress) return
          sw.removeEventListener('controllerchange', kontrollera)
          klar()
        }
        sw.addEventListener('controllerchange', kontrollera)
        registrering.installing?.addEventListener('statechange', h => {
          if (h.target.state === 'redundant') fel(Error('Installationen misslyckades'))
        })
        kontrollera()
      })
    }
  } catch (fel) {
    if (!document.body) await new Promise(klar => document.addEventListener('DOMContentLoaded', klar))
    document.body.textContent = 'Lokal lagring kräver en webbläsare med Service Worker på HTTPS eller localhost.'
    throw fel
  }
})()

const val = ['ting-tema', 'ting-sprak', 'ting-drive-lage', 'ting-drive-sortering',
  'ting-visa-linjal', 'ting-visa-rubriknumrering', 'ting-visa-radnumrering']

const nyckel = namn => lokalBas === '/' ? namn : lokalBas + namn

window.exporteraTing = async () => {
  await lokalStart
  const svar = await fetch('/api/lokal')
  if (!svar.ok) throw Error('Kunde inte läsa säkerhetskopian')
  const länk = document.createElement('a')
  länk.download = 'ting-' + new Date().toISOString().slice(0,10) + '.json'
  const data = await svar.json()
  data.val = Object.fromEntries(val.map(namn => [namn, localStorage.getItem(nyckel(namn))]))
  länk.href = URL.createObjectURL(new Blob([JSON.stringify(data)], {type:'application/json'}))
  länk.click()
  setTimeout(() => URL.revokeObjectURL(länk.href), 60000)
}

window.importeraTing = async fil => {
  await lokalStart
  const data = JSON.parse(await fil.text())
  const svar = await fetch('/api/lokal', { method:'PUT', body:JSON.stringify(data) })
  if (!svar.ok) throw Error('Kunde inte läsa in säkerhetskopian')
  for (const namn of val) {
    if (typeof data.val?.[namn] === 'string') localStorage.setItem(nyckel(namn), data.val[namn])
    else localStorage.removeItem(nyckel(namn))
  }
}
