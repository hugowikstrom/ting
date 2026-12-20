export async function testaSidlayout(page, e2e) {
  const resultat = await page.evaluate(async () => {
    const { skapaRedigerare } = await import('/dokument/redigerare.js')
    const { paginera, skrivUt } = await import('/dokument/utskrift.js')
    const rot = document.createElement('div')
    rot.style.cssText = 'width:360px;display:flow-root'
    document.body.append(rot)
    const p = text => ({ typ: 'stycke', runs: [{ text }] })
    const ankare = { id: 'a', sida: 'vanster', bredd: 120, hojd: 80, avstand: 10 }
    const block = [
      { ...p('Ett'), ankare }, { ...p('Två'), ankare }, p('Åäö 📝'),
      { typ: 'innehallsforteckning', tabbar: { 1: { position: 180, ledare: 'hyphen' } } },
      { ...p('Rubrik'), typ: 'rubrik', niva: 1 },
    ]
    skapaRedigerare({ rot, modell: { data: () => ({ block }) } }).rita()
    const rad = rot.querySelector('.dok-toc-rad')
    const tabb = rad.style.width === '180pt' && getComputedStyle(rad.querySelector('.dok-toc-utfyllnad')).borderBottomStyle === 'dashed'
    const text = document.createRange()
    text.selectNodeContents(rot.querySelector('[data-block="2"]'))
    const flyt = rot.firstChild.children.length === 2 &&
      text.getBoundingClientRect().left - rot.getBoundingClientRect().left >= 129
    block.splice(0, block.length, p('Början'), { ...p('Titel'), hallIhopMedNasta: true }, p('Nästa'))
    skapaRedigerare({ rot, modell: { data: () => ({ block }) } }).rita()
    const sida = { bredd: 270, hojd: 120, marginal: { topp: 0, botten: 0, vanster: 0, hoger: 0 } }
    rot.firstChild.style.height = '130px'
    const titel = rot.children[1]
    titel.style.height = '25px'
    paginera({ rot, sida })
    const ihop = titel.previousElementSibling.classList.contains('dok-sidspacer')
    // Ett försättsblad med tomma titelstycken och en förankrad ruta.
    const tom = { typ: 'stycke', stil: 'Titel', stycketeckenGrad: 12, runs: [], radavstand: 1.15 }
    const omslag = [tom, tom, tom, { ...p('Åäö'), ankare }, tom, tom, tom, tom]
    skapaRedigerare({ rot, modell: { data: () => ({ block: omslag, stilar: { Titel: { storlek: 28 } } }) } }).rita()
    const enSida = paginera({ rot, sida }) === 1 && getComputedStyle(rot.firstChild).fontSize === '16px'
    const tabell = { typ: 'tabell', rader: [[{ block: [p('Slut')] }]] }
    const slut = [p('Brödtext'), tabell, tom, tom]
    skapaRedigerare({ rot, modell: { data: () => ({ block: slut }) } }).rita()
    rot.firstChild.style.height = '90px'
    const ram = rot.querySelector('.dok-tabell-block')
    ram.style.cssText = 'height:50px;margin:0'
    const sistaSidan = paginera({ rot, sida }) === 2 &&
      ram.previousElementSibling.matches('.dok-sidspacer') && ram.nextElementSibling.matches('.dok-stycke')
    rot.replaceChildren(titel)
    titel.style.cssText = 'font:16px/20px sans-serif'
    titel.textContent = Array(9).fill('Rad').join('\n')
    const delad = paginera({ rot, sida }) === 2 && titel.textContent.split('\n').length === 9
    const prov = document.createElement('div')
    prov.style.zoom = '2'
    prov.style.width = '200px'
    const första = document.createElement('div')
    första.style.height = '100px'
    const andra = document.createElement('div')
    andra.style.cssText = 'height:40px;margin-top:30px'
    prov.append(första, andra)
    document.body.append(prov)
    const zoom = paginera({ rot: prov, sida, zoom: 2 }) === 2
    prov.remove()
    const original = document.querySelector('#dok-innehall')
    if (original) original.id = 'ursprungligt-dokument'
    rot.id = 'dok-innehall'
    const skrivare = window.print
    let rader
    try {
      window.print = () => {
        rader = [...document.querySelectorAll('#dok-utskrift .dok-stycke')].map(el => el.textContent)
        window.dispatchEvent(new Event('afterprint'))
      }
      skrivUt(sida)
    } finally {
      window.print = skrivare
      rot.remove()
      if (original) original.id = 'dok-innehall'
    }
    const utskrift = rader.join('') === titel.textContent && rader[0].trim().split('\n').length === 7 &&
      rader[1].trim().split('\n').length === 2
    return { sistaSidan, enSida, tabb, flyt, ihop, delad, utskrift, zoom }
  })
  e2e.kolla('sluttabellen följer med till en annars tom sista sida', resultat.sistaSidan)
  e2e.kolla('tomma titelstycken och förankrad textruta ryms på försättsbladet', resultat.enSida)
  e2e.kolla('högerställt tabbstopp och vald ledare i förteckningen', resultat.tabb)
  e2e.kolla('brödtext sveper runt en ankrad ruta med två stycken', resultat.flyt)
  e2e.kolla('sidbrytning före stycke med keepNext', resultat.ihop)
  e2e.kolla('utskrift behåller två rader på sista sidan och all text', resultat.utskrift)
  e2e.kolla('styckemarginalen räknas fullt även vid 200 % zoom', resultat.zoom)
  e2e.kolla('nio rader delas över två sidor utan att ändra texten', resultat.delad)
}
