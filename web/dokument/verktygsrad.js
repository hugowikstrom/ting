// Verktygsraden: knappar för formatering, justering, rubriker och listor.
// Varje kommando går via modellen och renderar om redigeraren.

function urvalTillÅterställning(delar) {
  if (!delar.length) return null
  return { start: delar[0], slut: delar[delar.length - 1] }
}

export function kopplaVerktyg({ rot, modell, redigerare, påÄndring = () => {}, påBesked = () => {} }) {
  const formatKnappar = [...rot.querySelectorAll('[data-format]')]
  const justeringsKnappar = [...rot.querySelectorAll('[data-justering]')]
  const listKnappar = [...rot.querySelectorAll('[data-lista]')]
  const stilval = rot.querySelector('#stilval')
  const teckensnittVal = rot.querySelector('#teckensnitt')
  const storleksVal = rot.querySelector('#storlek')
  const textfarg = rot.querySelector('#textfarg')
  const markeringsfarg = rot.querySelector('#markeringsfarg')
  const rensaMarkering = rot.querySelector('#rensa-markering')
  const storlekMindre = rot.querySelector('#storlek-mindre')
  const storlekStorre = rot.querySelector('#storlek-storre')
  const rensaFormat = rot.querySelector('#rensa-format')
  const ensamRad = rot.querySelector('#ensam-rad')
  const hållIhop = rot.querySelector('#hall-ihop')
  const radavstand = rot.querySelector('#radavstand')
  const formatMålareKnapp = rot.querySelector('#format-malare')

  function efterStrukturell() {
    påÄndring('struktur', redigerare.urval())
    uppdatera()
  }

  function formatera(flagga) {
    const delar = redigerare.urval()
    if (!delar.length) {
      påBesked('Markera text först.')
      return
    }
    const aktuell = redigerare.formateringVidUrval()
    const nyttVärde = aktuell[flagga] !== true
    // Upphöjd och nedsänkt är ömsesidigt uteslutande, precis som i Word.
    const motsats = flagga === 'upphöjd' ? 'nedsänkt' : flagga === 'nedsänkt' ? 'upphöjd' : null
    modell.formateraUrval(delar, {
      [flagga]: nyttVärde,
      ...(motsats && nyttVärde ? { [motsats]: null } : {}),
    })
    const minne = urvalTillÅterställning(delar)
    redigerare.rita()
    if (minne) redigerare.återställUrval(minne.start, minne.slut)
    efterStrukturell()
  }

  function formateraVarde(nyckel, värde) {
    const delar = redigerare.urval()
    if (!delar.length) {
      påBesked('Markera text först.')
      return
    }
    modell.formateraUrval(delar, { [nyckel]: värde })
    const minne = urvalTillÅterställning(delar)
    redigerare.rita()
    if (minne) redigerare.återställUrval(minne.start, minne.slut)
    efterStrukturell()
  }

  function justera(justering) {
    const nu = redigerare.aktuell()
    if (!nu) return
    if (nu.cell) {
      påBesked('Justering gäller inte inuti en tabellcell.')
      return
    }
    modell.sättJustering(nu.blockIndex, justering)
    redigerare.rita()
    redigerare.fokusera(nu.blockIndex, nu.punktIndex, nu.start)
    efterStrukturell()
  }

  function lista(läge) {
    const nu = redigerare.aktuell()
    if (!nu) return
    if (nu.cell) {
      påBesked('Listor gäller inte inuti en tabellcell.')
      return
    }
    const block = modell.data().block[nu.blockIndex]
    if (!block) return

    let val = läge
    if (block.typ === 'lista') {
      if (läge === 'checklista' && block.checklista) val = null
      else if (läge === 'checklista') val = 'checklista'
      else if (block.checklista) val = läge
      else if (Boolean(block.ordnad) === läge) val = null
    }

    const fokus = modell.sättLista(nu.blockIndex, val)
    redigerare.rita()
    if (fokus) redigerare.fokusera(fokus.blockIndex, fokus.punktIndex, fokus.offset)
    else redigerare.fokusera(nu.blockIndex, null, 0)
    efterStrukturell()
  }

  function bytStil() {
    const nu = redigerare.aktuell()
    if (!stilval) return
    if (!nu) {
      påBesked('Klicka i dokumenttexten först.')
      return
    }
    if (nu.cell) {
      påBesked('Stilbyte gäller inte inuti en tabellcell.')
      stilval.value = 'Normal'
      return
    }
    const fokus = modell.bytStil(nu.blockIndex, stilval.value, nu.punktIndex)
    redigerare.rita()
    if (fokus) redigerare.fokusera(fokus.blockIndex, fokus.punktIndex, fokus.offset)
    else redigerare.fokusera(nu.blockIndex, null, nu.start)
    efterStrukturell()
  }

  function uppdatera() {
    const formatering = redigerare.formateringVidUrval()
    for (const knapp of formatKnappar) {
      knapp.setAttribute('aria-pressed', String(formatering[knapp.dataset.format] === true))
    }

    const nu = redigerare.aktuell()
    const block = nu ? modell.data().block[nu.blockIndex] : null

    for (const knapp of justeringsKnappar) {
      const aktiv = block && (block.typ === 'stycke' || block.typ === 'rubrik')
        ? block.justering === knapp.dataset.justering
        : false
      knapp.setAttribute('aria-pressed', String(aktiv))
    }

    for (const knapp of listKnappar) {
      const läge = knapp.dataset.lista
      let aktiv = false
      if (block?.typ === 'lista') {
        if (läge === 'checklista') aktiv = block.checklista === true
        else if (läge === 'nummer') aktiv = !block.checklista && block.ordnad === true
        else aktiv = !block.checklista && block.ordnad !== true
      }
      knapp.setAttribute('aria-pressed', String(aktiv))
    }
    if (ensamRad) {
      ensamRad.disabled = block?.typ !== 'stycke'
      ensamRad.setAttribute('aria-pressed', String(block?.skyddaEnstakaRader === false))
    }
    if (hållIhop) {
      hållIhop.disabled = !['stycke', 'rubrik'].includes(block?.typ)
      hållIhop.setAttribute('aria-pressed', String(block?.hallIhopMedNasta ?? block?.typ === 'rubrik'))
    }
    if (radavstand) {
      radavstand.value = block?.radavstand ? String(block.radavstand) : ''
    }

    if (stilval) {
      if (block?.typ === 'rubrik') stilval.value = `Rubrik${block.niva}`
      else if (block?.typ === 'stycke' && block.stil !== 'Normal') stilval.value = block.stil
      else stilval.value = 'Normal'
    }

    if (teckensnittVal) teckensnittVal.value = formatering.teckensnitt ?? ''
    if (storleksVal) {
      storleksVal.value = formatering.storlek ? String(Math.round(formatering.storlek)) : ''
    }
    if (textfarg) textfarg.value = formatering.farg ?? '#202124'
    if (markeringsfarg) markeringsfarg.value = formatering.markering ?? '#fff176'
  }

  for (const knapp of rot.querySelectorAll('button')) {
    // Behåll markeringen i texten när en knapp i verktygsraden trycks.
    knapp.addEventListener('mousedown', (händelse) => händelse.preventDefault())
  }

  for (const knapp of formatKnappar) {
    knapp.addEventListener('click', () => formatera(knapp.dataset.format))
  }
  for (const knapp of justeringsKnappar) {
    knapp.addEventListener('click', () => justera(knapp.dataset.justering))
  }
  for (const knapp of listKnappar) {
    knapp.addEventListener('click', () => {
      const läge = knapp.dataset.lista
      lista(läge === 'nummer' ? true : läge === 'checklista' ? 'checklista' : false)
    })
  }
  ensamRad?.addEventListener('click', () => {
    const nu = redigerare.aktuell()
    if (!nu || nu.cell || !modell.växlaEnsamRad(nu.blockIndex)) return
    redigerare.rita()
    redigerare.fokusera(nu.blockIndex, null, nu.start)
    efterStrukturell()
  })
  hållIhop?.addEventListener('click', () => {
    const nu = redigerare.aktuell()
    if (!nu || nu.cell || !modell.växlaHållIhop(nu.blockIndex)) return
    redigerare.rita()
    redigerare.fokusera(nu.blockIndex, null, nu.start)
    efterStrukturell()
  })
  radavstand?.addEventListener('change', () => {
    const nu = redigerare.aktuell()
    if (!nu || nu.cell) return
    const fokus = modell.sättRadavstand(nu.blockIndex, radavstand.value || null)
    if (!fokus) return
    redigerare.rita()
    redigerare.fokusera(fokus.blockIndex, null, 0)
    efterStrukturell()
  })
  stilval?.addEventListener('change', bytStil)
  teckensnittVal?.addEventListener('change', () => {
    formateraVarde('teckensnitt', teckensnittVal.value || null)
  })
  storleksVal?.addEventListener('change', () => {
    formateraVarde('storlek', storleksVal.value ? Number(storleksVal.value) : null)
  })
  textfarg?.addEventListener('change', () => {
    formateraVarde('farg', textfarg.value)
  })
  markeringsfarg?.addEventListener('change', () => {
    formateraVarde('markering', markeringsfarg.value)
  })
  rensaMarkering?.addEventListener('click', () => {
    formateraVarde('markering', null)
  })
  storlekMindre?.addEventListener('click', () => {
    const nu = redigerare.formateringVidUrval().storlek ?? 12
    formateraVarde('storlek', Math.max(6, Number(nu) - 2))
  })
  storlekStorre?.addEventListener('click', () => {
    const nu = redigerare.formateringVidUrval().storlek ?? 12
    formateraVarde('storlek', Math.min(200, Number(nu) + 2))
  })
  rensaFormat?.addEventListener('click', () => {
    const delar = redigerare.urval()
    if (!delar.length) {
      påBesked('Markera text först.')
      return
    }
    modell.formateraUrval(delar, {
      fet: null,
      kursiv: null,
      understruken: null,
      genomstruken: null,
      upphöjd: null,
      nedsänkt: null,
      farg: null,
      markering: null,
      storlek: null,
      teckensnitt: null,
    })
    const minne = urvalTillÅterställning(delar)
    redigerare.rita()
    if (minne) redigerare.återställUrval(minne.start, minne.slut)
    efterStrukturell()
  })

  document.addEventListener('selectionchange', () => {
    // Bara när urvalet ligger i dokumentet, inte i titelfältet.
    if (document.activeElement?.closest?.('#dok-innehall, #sidhuvud, #sidfot')) uppdatera()
  })

  // Formatmålare: kopiera formateringen från den aktuella markeringen och
  // applicera den på nästa markering användaren gör.
  let kopieratFormat = null
  let målareAktiv = false

  formatMålareKnapp?.addEventListener('click', () => {
    if (!redigerare.urval().length) {
      påBesked('Markera text att kopiera formatering från först.')
      return
    }
    const formatering = redigerare.formateringVidUrval()
    kopieratFormat = {
      fet: formatering.fet === true ? true : null,
      kursiv: formatering.kursiv === true ? true : null,
      understruken: formatering.understruken === true ? true : null,
      genomstruken: formatering.genomstruken === true ? true : null,
      upphöjd: formatering.upphöjd === true ? true : null,
      nedsänkt: formatering.nedsänkt === true ? true : null,
      farg: formatering.farg ?? null,
      markering: formatering.markering ?? null,
      teckensnitt: formatering.teckensnitt ?? null,
      storlek: formatering.storlek ?? null,
    }
    målareAktiv = true
    formatMålareKnapp.setAttribute('aria-pressed', 'true')
  })

  function försökMåla() {
    if (!målareAktiv) return
    if (!document.activeElement?.closest?.('#dok-innehall, #sidhuvud, #sidfot')) return
    const delar = redigerare.urval()
    if (!delar.length) return
    modell.formateraUrval(delar, kopieratFormat)
    const minne = urvalTillÅterställning(delar)
    redigerare.rita()
    if (minne) redigerare.återställUrval(minne.start, minne.slut)
    målareAktiv = false
    formatMålareKnapp?.setAttribute('aria-pressed', 'false')
    efterStrukturell()
  }
  document.addEventListener('mouseup', försökMåla)
  document.addEventListener('keyup', försökMåla)

  return { uppdatera }
}
