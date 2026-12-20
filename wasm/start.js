// Appmodulerna får göra sitt första anrop först när rätt worker styr fliken.
await window.lokalStart
for (const modul of document.querySelectorAll('script[data-modul]')) {
  await import(modul.dataset.modul)
}
