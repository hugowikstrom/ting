// Körs synkront före stilmallarna, även på inloggningssidan.
window.tingTeman = Object.freeze({
  ting: 'ting',
  strikt: 'Strikt',
  candy: 'Candy',
  cartoon: 'Cartoon',
  google: 'Google',
  microsoft: 'Microsoft',
  libreoffice: 'LibreOffice',
})

function visaTema(id) {
  document.documentElement.dataset.tema = Object.hasOwn(window.tingTeman, id) ? id : 'ting'
}

window.valjTema = (id) => {
  visaTema(id)
  try {
    localStorage.setItem('ting-tema', document.documentElement.dataset.tema)
  } catch {
    // Valet gäller fortfarande på den öppna sidan om lagring är spärrad.
  }
}

try {
  visaTema(localStorage.getItem('ting-tema'))
} catch {
  visaTema('ting')
}
