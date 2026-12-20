export async function testaSidlayout(page, e2e) {
  const resultat = await page.evaluate(async () => {
    const { skapaRedigerare } = await import('/dokument/redigerare.js')
    const { paginera, skrivUt } = await import('/dokument/utskrift.js')
    const rot = document.createElement('div')
    rot.style.cssText = 'width:360px;display:flow-root'
    document.body.append(rot)
    const p = text => ({ typ: 'stycke', runs: [{ text }] })
    const bild = { typ: 'bild', fil: 'test', bredd: 90, hojd: 60, alt: 'Porträtt', luftFore: 6, luftEfter: 1.5 }
    const liten = { typ: 'stycke', runs: [{ text: 'Bildtext', storlek: 9 }] }
    const bildtabell = { typ: 'tabell', rader: [[{ block: [bild, liten] }]] }
    skapaRedigerare({ rot, modell: { data: () => ({ block: [bildtabell] }) } }).rita()
    const cell = rot.querySelector('td')
    const cellbild = cell.querySelector('img')?.alt === 'Porträtt' && cell.textContent === 'Bildtext'
    const bildluft = cell.querySelector('img')?.style.marginTop === '6pt' &&
      cell.querySelector('img')?.style.marginBottom === '1.5pt'
    const cellgrad = getComputedStyle(cell).fontSize === '12px'
    const brödtext = { ...p('Första raden\nAndra raden'), radavstand: 1.15 }
    const provdata = { sida: { docxLayout: true }, block: [brödtext],
      stilar: { Normal: { teckensnitt: 'Arial', storlek: 11 } } }
    skapaRedigerare({ rot, modell: { data: () => provdata } }).rita()
    const höjd = rot.firstChild.getBoundingClientRect().height
    const radmått = höjd > 37 && höjd < 40
    provdata.block = [{ ...brödtext, runs: [
      { text: 'Första raden\n', teckensnitt: 'Tahoma' },
      { text: 'Andra raden', teckensnitt: 'Tahoma', fet: true },
    ] }]
    skapaRedigerare({ rot, modell: { data: () => provdata } }).rita()
    const tahoma = rot.firstChild.getBoundingClientRect().height
    provdata.block = [
      { ...brödtext, runs: [{ text: 'm' }, { text: '2', upphöjd: true }] },
      { typ: 'lista', punkter: [{ runs: [{ text: 'En punkt' }] }] },
    ]
    skapaRedigerare({ rot, modell: { data: () => provdata } }).rita()
    const exponent = Math.abs(rot.firstChild.getBoundingClientRect().height - höjd / 2) < 0.1
    const lista = getComputedStyle(rot.lastChild).marginTop === '0px' &&
      getComputedStyle(rot.querySelector('li')).fontSize === getComputedStyle(rot.firstChild).fontSize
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
    const notblock = ['Första', 'Andra'].map(fotnot => ({ typ: 'stycke', runs: [{ text: '*', fotnot }] }))
    skapaRedigerare({ rot, modell: { data: () => ({ block: notblock }) } }).rita()
    for (const rad of rot.querySelectorAll('.dok-stycke')) rad.style.height = '90px'
    paginera({ rot, sida })
    paginera({ rot, sida })
    const notordning = rot.querySelector('.dok-sidspacer li')?.textContent === 'Första' &&
      rot.querySelector(':scope > .dok-noter li')?.textContent === 'Andra'
    const kedja = [notblock[0], { ...p('Titel'), hallIhopMedNasta: true }, p('A\nB\nC\nD')]
    skapaRedigerare({ rot, modell: { data: () => ({ block: kedja }) } }).rita()
    rot.children[0].style.height = '70px'
    rot.children[1].style.height = '20px'
    rot.children[2].style.cssText = 'font:16px/20px sans-serif'
    rot.lastChild.style.cssText = 'height:20px;margin:0;padding:0;border:0'
    paginera({ rot, sida })
    const deladNot = rot.querySelector('.dok-sidspacer[data-radstart="4"] li')?.textContent === 'Första'
    const avslut = [p('Före'), kedja[1], { typ: 'stycke', runs: [
      { text: 'A\nB\nC\nD' }, { text: '*', fotnot: 'Sist' },
    ] }]
    skapaRedigerare({ rot, modell: { data: () => ({ block: avslut }) } }).rita()
    rot.firstChild.style.height = '90px'
    rot.children[1].style.height = '20px'
    rot.children[2].style.cssText = 'font:16px/20px sans-serif'
    paginera({ rot, sida })
    paginera({ rot, sida })
    const slutnot = rot.querySelector('.dok-sidspacer')?.dataset.radstart === '4' &&
      rot.querySelector(':scope > .dok-noter li')?.textContent === 'Sist'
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
    return { slutnot, exponent, lista, tahoma, bildluft, radmått, deladNot, notordning, cellbild, cellgrad, sistaSidan, enSida, tabb, flyt, ihop, delad, utskrift, zoom }
  })
  e2e.kolla('stycke med fotnot sist delas efter rubriken och noten följer sista raden', resultat.slutnot)
  e2e.kolla('upphöjd siffra gör inte den importerade raden högre', resultat.exponent)
  e2e.kolla('importerad lista får normalgrad utan extra marginal', resultat.lista)
  e2e.kolla('två rader Tahoma 11 pt med 115 % radavstånd mäter cirka 30,5 pt', resultat.tahoma > 40 && resultat.tahoma < 41.5)
  e2e.kolla('luft före och efter bild i cell bevaras', resultat.bildluft)
  e2e.kolla('proportionellt radavstånd i importerad Arial räknar med radens luft', resultat.radmått)
  e2e.kolla('rubrik med två rader ryms efter en fotnot', resultat.deladNot)
  e2e.kolla('fotnoter behåller sin sida vid andra pagineringen', resultat.notordning)
  e2e.kolla('bild och bildtext visas tillsammans i tabellcell', resultat.cellbild)
  e2e.kolla('cellens radbox följer textens egen grad', resultat.cellgrad)
  e2e.kolla('sluttabellen följer med till en annars tom sista sida', resultat.sistaSidan)
  e2e.kolla('tomma titelstycken och förankrad textruta ryms på försättsbladet', resultat.enSida)
  e2e.kolla('högerställt tabbstopp och vald ledare i förteckningen', resultat.tabb)
  e2e.kolla('brödtext sveper runt en ankrad ruta med två stycken', resultat.flyt)
  e2e.kolla('sidbrytning före stycke med keepNext', resultat.ihop)
  e2e.kolla('utskrift behåller två rader på sista sidan och all text', resultat.utskrift)
  e2e.kolla('styckemarginalen räknas fullt även vid 200 % zoom', resultat.zoom)
  e2e.kolla('nio rader delas över två sidor utan att ändra texten', resultat.delad)
}
