// Menyrad och verktygsrad. Alla val som syns ska också göra något.

export function kopplaVerktyg({ modell, interaktion, kommandon, efterAndring }) {
  const talformat = document.querySelector('#talformat')
  const knappar = [...document.querySelectorAll('[data-kommando]')]

  function stängMenyer() {
    for (const meny of document.querySelectorAll('.meny[open]')) meny.open = false
  }

  function aktivStil() {
    const cell = modell.hamtaCell(modell.urval().aktiv)
    return cell?.stil ? modell.data.format[cell.stil] ?? {} : {}
  }

  function växla(nyckel) {
    const stil = aktivStil()
    modell.sattStil(
      modell.urval().aktiv,
      { [nyckel]: stil[nyckel] ? null : true },
      { omrade: true },
    )
    interaktion.efterUrval()
  }

  function sättStil(ändringar) {
    modell.sattStil(modell.urval().aktiv, ändringar, { omrade: true })
    interaktion.efterUrval()
  }

  function justeraDecimaler(delta) {
    const format = aktivStil().nummerformat || '0'
    const procent = format.includes('%')
    const valuta = format.match(/\s+[^\s0#.,]+$/)?.[0] ?? ''
    const bas = format
      .replace(/%/g, '')
      .replace(/\s+[^\s0#.,]+$/, '')
    const grupp = bas.includes('#,##') ? '#,##0' : '0'
    const decimaler = bas.match(/\.(0+)/)?.[1]?.length ?? 0
    const nya = Math.max(0, Math.min(6, decimaler + delta))
    const nytt = `${grupp}${nya ? `.${'0'.repeat(nya)}` : ''}${procent ? '%' : valuta}`
    sättStil({ nummerformat: nytt })
  }

  function justera(värde) {
    const stil = aktivStil()
    modell.sattStil(
      modell.urval().aktiv,
      { justering: stil.justering === värde ? null : värde },
      { omrade: true },
    )
    interaktion.efterUrval()
  }

  function kör(kommando) {
    switch (kommando) {
      case 'angra':
        if (modell.angra()) interaktion.efterUrval()
        return
      case 'gor-om':
        if (modell.gorOm()) interaktion.efterUrval()
        return
      case 'fet':
        växla('fet')
        return
      case 'kursiv':
        växla('kursiv')
        return
      case 'understruken':
        växla('understruken')
        return
      case 'genomstruken':
        växla('genomstruken')
        return
      case 'valuta':
        sättStil({ nummerformat: '#,##0.00 kr' })
        return
      case 'procent':
        sättStil({ nummerformat: '0%' })
        return
      case 'decimal-mindre':
        justeraDecimaler(-1)
        return
      case 'decimal-storre':
        justeraDecimaler(1)
        return
      case 'textbrytning':
        växla('radbrytning')
        return
      case 'justera-vanster':
        justera('vanster')
        return
      case 'justera-center':
        justera('center')
        return
      case 'justera-hoger':
        justera('hoger')
        return
      default:
        kommandon?.[kommando]?.()
    }
  }

  document.addEventListener('click', (handelse) => {
    const knapp = handelse.target.closest('[data-kommando]')
    if (!knapp) {
      if (!handelse.target.closest('.meny')) stängMenyer()
      return
    }
    const ärMenyval = Boolean(knapp.closest('.meny-lista'))
    if (ärMenyval) stängMenyer()
    kör(knapp.dataset.kommando)
  })

  talformat.addEventListener('change', () => {
    modell.sattStil(
      modell.urval().aktiv,
      { nummerformat: talformat.value || null },
      { omrade: true },
    )
    interaktion.efterUrval()
  })

  const fyllning = document.querySelector('#fyllningsfarg')
  const textfarg = document.querySelector('#textfarg')
  const ramval = document.querySelector('#ramval')
  const cellTeckensnitt = document.querySelector('#cell-teckensnitt')
  const cellStorlek = document.querySelector('#cell-storlek')
  const sammanfogning = document.querySelector('#sammanfogning')
  const cellLodratt = document.querySelector('#cell-lodratt')
  const cellRotation = document.querySelector('#cell-rotation')

  sammanfogning?.addEventListener('change', () => {
    const val = sammanfogning.value
    sammanfogning.value = ''
    if (val) kommandon?.[val]?.()
  })

  cellTeckensnitt?.addEventListener('change', () => {
    modell.sattStil(
      modell.urval().aktiv,
      { teckensnitt: cellTeckensnitt.value || null },
      { omrade: true },
    )
    interaktion.efterUrval()
  })

  cellLodratt?.addEventListener('change', () => {
    sättStil({ lodratt: cellLodratt.value || null })
  })

  cellRotation?.addEventListener('change', () => {
    sättStil({ rotation: cellRotation.value ? Number(cellRotation.value) : null })
  })

  cellStorlek?.addEventListener('change', () => {
    modell.sattStil(
      modell.urval().aktiv,
      { storlek: cellStorlek.value ? Number(cellStorlek.value) : null },
      { omrade: true },
    )
    interaktion.efterUrval()
  })

  fyllning?.addEventListener('change', () => {
    modell.sattStil(
      modell.urval().aktiv,
      { bakgrund: fyllning.value },
      { omrade: true },
    )
    interaktion.efterUrval()
  })

  textfarg?.addEventListener('change', () => {
    modell.sattStil(
      modell.urval().aktiv,
      { farg: textfarg.value },
      { omrade: true },
    )
    interaktion.efterUrval()
  })

  ramval?.addEventListener('change', () => {
    if (!ramval.value) return
    const u = modell.urval()
    modell.sattRam(u.omrade.start, u.omrade.slut, ramval.value)
    interaktion.efterUrval()
  })

  function uppdatera() {
    const stil = aktivStil()
    const u = modell.urval()

    const markera = (kommando, på) => {
      const knapp = knappar.find((b) => b.dataset.kommando === kommando)
      if (knapp) knapp.classList.toggle('aktiv', Boolean(på))
    }

    markera('fet', stil.fet)
    markera('kursiv', stil.kursiv)
    markera('understruken', stil.understruken)
    markera('genomstruken', stil.genomstruken)
    markera('justera-vanster', (stil.justering ?? 'vanster') === 'vanster')
    markera('justera-center', stil.justering === 'center')
    markera('justera-hoger', stil.justering === 'hoger')

    const format = stil.nummerformat ?? ''
    if ([...talformat.options].some((o) => o.value === format)) {
      talformat.value = format
    } else {
      talformat.value = ''
    }

    if (fyllning && stil.bakgrund) fyllning.value = stil.bakgrund
    if (textfarg && stil.farg) textfarg.value = stil.farg
    if (cellTeckensnitt) cellTeckensnitt.value = stil.teckensnitt ?? ''
    if (cellStorlek) cellStorlek.value = stil.storlek ? String(stil.storlek) : ''
    if (cellLodratt) cellLodratt.value = stil.lodratt ?? ''
    if (cellRotation) cellRotation.value = stil.rotation ? String(stil.rotation) : ''

    void u
  }

  return { uppdatera, kör, stängMenyer }
}
