window.lokalStart = (async () => {
  try {
    const sw = navigator.serviceWorker
    await sw.register('/service-worker.js')
    await sw.ready
    if (!sw.controller) await new Promise(klar => sw.addEventListener('controllerchange', klar, { once:true }))
  } catch (fel) {
    if (!document.body) await new Promise(klar => document.addEventListener('DOMContentLoaded', klar))
    document.body.textContent = 'Lokal lagring kräver en webbläsare med Service Worker på HTTPS eller localhost.'
    throw fel
  }
})()

const val = ['ting-tema', 'ting-sprak', 'ting-drive-lage', 'ting-drive-sortering',
  'ting-visa-linjal', 'ting-visa-rubriknumrering', 'ting-visa-radnumrering']

window.exporteraTing = async () => {
  await lokalStart
  const svar = await fetch('/api/lokal')
  if (!svar.ok) throw Error('Kunde inte läsa säkerhetskopian')
  const länk = document.createElement('a')
  länk.download = 'ting-' + new Date().toISOString().slice(0,10) + '.json'
  const data = await svar.json()
  data.val = Object.fromEntries(val.map(namn => [namn, localStorage.getItem(namn)]))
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
    if (typeof data.val?.[namn] === 'string') localStorage.setItem(namn, data.val[namn])
    else localStorage.removeItem(namn)
  }
}
