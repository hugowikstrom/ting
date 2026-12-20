// Körs synkront före stilmallarna, även på inloggningssidan.
window.tingTeman = Object.freeze({
  ting: 'ting',
  strikt: 'Strikt',
  candy: 'Candy',
  cartoon: 'Cartoon',
  google: 'Google',
  microsoft: 'Microsoft',
  libreoffice: 'LibreOffice',
  'flower-power': 'Flower Power',
  '8-bit': '8-bit',
  svartvit: 'Svartvit',
})

// Manifestet ger grundfärgen innan sidan laddat. Därefter följer
// webbläsarens ram den aktiva temaytan, även vid systemets lägesbyte.
function uppdateraTemafärg() {
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--ark').trim()
}

document.addEventListener('DOMContentLoaded', uppdateraTemafärg)
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', uppdateraTemafärg)

function visaTema(id) {
  document.documentElement.dataset.tema = Object.hasOwn(window.tingTeman, id) ? id : 'ting'
}

window.valjTema = (id) => {
  visaTema(id)
  uppdateraTemafärg()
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
