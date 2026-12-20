import { translatera } from './motor/oversatt.js'
import { talTillKol, tolkaReferens } from './motor/referens.js'
import { arFel } from './motor/varde.js'
import { formateraVarde } from './motor/formatering.js'
import { tolkaTsv } from './modell.js'

function klamp(tal, min, max) {
  return Math.max(min, Math.min(max, tal))
}

function råText(cell) {
  if (!cell) return ''
  if (cell.f) return cell.f
  if (cell.v === null || cell.v === undefined) return ''
  if (arFel(cell.v)) return cell.v.e
  if (typeof cell.v === 'boolean') return cell.v ? 'SANT' : 'FALSKT'
  return String(cell.v)
}

export function skapaInteraktion({
  rot,
  rutnat,
  modell,
  formelfalt,
  namnruta,
  paStatus,
  visaBesked,
}) {
  const overlay = document.createElement('div')
  overlay.className = 'redigerare'
  const inmatning = document.createElement('input')
  inmatning.type = 'text'
  inmatning.autocomplete = 'off'
  inmatning.spellcheck = false
  inmatning.setAttribute('aria-label', 'Cellinnehåll')
  const valideringslista = document.createElement('datalist')
  valideringslista.id = 'ark-valideringslista'
  inmatning.setAttribute('list', valideringslista.id)
  overlay.append(inmatning, valideringslista)
  rutnat.redigeringsLager.append(overlay)

  let redigering = null
  let drar = false
  let dragStart = null
  let fyller = false
  let fyllStart = null
  let storleksändring = null
  let interntKlipp = null

  function aktiv() {
    return modell.urval().aktiv
  }

  function efterUrval({ scroll = true } = {}) {
    const punkt = aktiv()
    if (scroll) rutnat.scrollTill(punkt)
    rutnat.rita()
    synkaFalt()
  }

  function synkaFalt() {
    if (redigering) return
    const u = modell.urval()
    const cell = modell.hamtaCell(u.aktiv)
    formelfalt.value = råText(cell)

    if (u.enskild) {
      namnruta.value = `${talTillKol(u.aktiv.kol)}${u.aktiv.rad}`
    } else {
      const start = `${talTillKol(u.omrade.start.kol)}${u.omrade.start.rad}`
      const slut = `${talTillKol(u.omrade.slut.kol)}${u.omrade.slut.rad}`
      namnruta.value = `${start}:${slut}`
    }
    paStatus?.()
  }

  function mergeOmråde(punkt) {
    const ettBlad = modell.aktuelltBlad()
    for (const omrade of ettBlad?.sammanfogade ?? []) {
      const s = tolkaReferens(String(omrade.fran).split(':')[0])
      const t = tolkaReferens(omrade.till)
      if (!s || !t) continue
      const start = { rad: Math.min(s.rad, t.rad), kol: Math.min(s.kol, t.kol) }
      const slut = { rad: Math.max(s.rad, t.rad), kol: Math.max(s.kol, t.kol) }
      if (
        punkt.rad >= start.rad && punkt.rad <= slut.rad &&
        punkt.kol >= start.kol && punkt.kol <= slut.kol
      ) {
        return { start, slut }
      }
    }
    return null
  }

  function växlaStil(nyckel) {
    const u = modell.urval()
    const cell = modell.hamtaCell(u.aktiv)
    const stil = cell?.stil ? modell.data.format[cell.stil] ?? {} : {}
    modell.sattStil(aktiv(), { [nyckel]: stil[nyckel] ? null : true }, { omrade: true })
    efterUrval()
  }

  function flytta(dRad, dKol, { utvidga = false } = {}) {
    if (utvidga) {
      modell.utvidga(dRad, dKol)
    } else {
      const ettBlad = modell.aktuelltBlad()
      const nu = aktiv()
      const rad = klamp(nu.rad + dRad, 1, ettBlad.rader)
      const kol = klamp(nu.kol + dKol, 1, ettBlad.kolumner)
      modell.angeUrval({ ...nu, rad, kol })
    }
    efterUrval()
  }

  function hoppaKant(dRad, dKol) {
    const u = modell.urval()
    const ettBlad = modell.aktuelltBlad()
    let { rad, kol } = u.aktiv
    const har = (r, k) =>
      r >= 1 && k >= 1 && r <= ettBlad.rader && k <= ettBlad.kolumner &&
      Boolean(modell.hamtaCell({ blad: ettBlad.namn, rad: r, kol: k }))
    if (har(rad, kol)) {
      while (har(rad + dRad, kol + dKol)) {
        rad += dRad
        kol += dKol
      }
    } else {
      while (har(rad + dRad, kol + dKol) === false) {
        const nästaRad = rad + dRad
        const nästaKol = kol + dKol
        if (nästaRad < 1 || nästaKol < 1 ||
            nästaRad > ettBlad.rader || nästaKol > ettBlad.kolumner) break
        rad = nästaRad
        kol = nästaKol
      }
      if (har(rad + dRad, kol + dKol)) {
        rad += dRad
        kol += dKol
      }
    }
    hoppaTill({ blad: ettBlad.namn, rad, kol })
  }

  function fyllRiktning(riktning) {
    const u = modell.urval()
    const o = u.omrade
    let källaStart
    let källaSlut
    if (u.enskild) {
      källaStart = riktning === 'ned'
        ? { ...o.start, rad: o.start.rad - 1 }
        : { ...o.start, kol: o.start.kol - 1 }
      källaSlut = källaStart
      if (källaStart.rad < 1 || källaStart.kol < 1) return
      if (!modell.hamtaCell(källaStart)) return
      modell.angeUrval(källaStart, källaStart)
    } else {
      källaStart = { ...o.start }
      källaSlut = riktning === 'ned'
        ? { ...o.start, kol: o.slut.kol }
        : { ...o.start, rad: o.slut.rad }
      modell.angeUrval(källaStart, källaSlut)
    }
    try { modell.fyll(o.start, o.slut) } catch (fel) { besked(fel.message) }
    modell.angeUrval(o.start, o.slut)
    efterUrval()
  }

  function hoppaTill(ref) {
    try {
      modell.angeUrval(ref)
      efterUrval()
    } catch {
      // Ogiltig adress i namnrutan lämnas orörd.
    }
  }

  function sistaAnvändaCell() {
    const ettBlad = modell.aktuelltBlad()
    let rad = 1
    let kol = 1
    for (const ref of Object.keys(ettBlad.celler)) {
      const traff = /^([A-Z]{1,3})([0-9]+)$/.exec(ref)
      if (!traff) continue
      let k = 0
      for (const tecken of traff[1]) k = k * 26 + (tecken.charCodeAt(0) - 64)
      rad = Math.max(rad, Number(traff[2]))
      kol = Math.max(kol, k)
    }
    return { blad: ettBlad.namn, rad, kol, absKol: false, absRad: false }
  }

  // --- Redigering ---------------------------------------------------

  function visaRedigerare() {
    if (!redigering) {
      overlay.style.display = 'none'
      return
    }
    if (redigering.källa === 'formel') {
      overlay.style.display = 'none'
      return
    }
    const pos = rutnat.positionFör(redigering.punkt)
    overlay.style.display = 'block'
    overlay.style.left = `${pos.left}px`
    overlay.style.top = `${pos.top}px`
    overlay.style.width = `${Math.max(pos.width, 140)}px`
    overlay.style.height = `${pos.height}px`
    inmatning.style.height = `${pos.height}px`
  }

  function startaRedigering({ ersatt = false, text = null, källa = 'cell' } = {}) {
    if (redigering) return
    if (modell.aktuelltBlad()?.skyddat) {
      visaBesked?.('Bladet är skyddat. Ta bort skyddet för att redigera.')
      return
    }
    const punkt = aktiv()
    const cell = modell.hamtaCell(punkt)
    const ursprunglig = råText(cell)
    const utgång = text ?? ursprunglig
    redigering = { punkt: { ...punkt }, källa, ursprunglig }

    if (källa === 'formel') {
      formelfalt.value = ersatt ? text ?? '' : utgång
      formelfalt.focus()
      if (!ersatt) formelfalt.select()
    } else {
      inmatning.value = ersatt ? text ?? '' : utgång
      valideringslista.replaceChildren()
      for (const värde of cell?.validering?.varden ?? []) {
        valideringslista.append(Object.assign(document.createElement('option'), { value: värde }))
      }
      visaRedigerare()
      inmatning.focus()
      inmatning.setSelectionRange(inmatning.value.length, inmatning.value.length)
    }
  }

  function avbrytRedigering() {
    if (!redigering) return
    redigering = null
    overlay.style.display = 'none'
    synkaFalt()
    rot.focus()
  }

  function avslutaRedigering(commit = true) {
    if (!redigering) return false
    const pågående = redigering
    const värde = pågående.källa === 'formel' ? formelfalt.value : inmatning.value

    if (commit && värde !== pågående.ursprunglig) {
      try {
        modell.skriv(pågående.punkt, värde)
      } catch (fel) {
        formelfalt.classList.add('fel')
        besked(fel instanceof RangeError ? fel.message : `Formeln kunde inte tolkas: ${fel.message}`)
        return false
      }
    }

    redigering = null
    overlay.style.display = 'none'
    formelfalt.classList.remove('fel')
    synkaFalt()
    rot.focus()
    return true
  }

  function efterInmatning() {
    if (!redigering) return
    if (redigering.källa === 'cell') formelfalt.value = inmatning.value
    else inmatning.value = formelfalt.value
  }

  inmatning.addEventListener('input', efterInmatning)
  formelfalt.addEventListener('input', efterInmatning)

  inmatning.addEventListener('blur', () => {
    if (redigering?.källa === 'cell') avslutaRedigering(true)
  })

  inmatning.addEventListener('keydown', (handelse) => {
    if (handelse.key === 'Enter') {
      handelse.preventDefault()
      if (avslutaRedigering(true)) flytta(1, 0)
    } else if (handelse.key === 'Tab') {
      handelse.preventDefault()
      const riktning = handelse.shiftKey ? -1 : 1
      if (avslutaRedigering(true)) flytta(0, riktning)
    } else if (handelse.key === 'Escape') {
      handelse.preventDefault()
      avbrytRedigering()
    }
  })

  formelfalt.addEventListener('keydown', (handelse) => {
    if (handelse.key === 'Enter') {
      handelse.preventDefault()
      if (avslutaRedigering(true)) flytta(1, 0)
    } else if (handelse.key === 'Tab') {
      handelse.preventDefault()
      const riktning = handelse.shiftKey ? -1 : 1
      if (avslutaRedigering(true)) flytta(0, riktning)
    } else if (handelse.key === 'Escape') {
      handelse.preventDefault()
      if (redigering) avbrytRedigering()
      else {
        formelfalt.value = råText(modell.hamtaCell(aktiv()))
        rot.focus()
      }
    }
  })

  formelfalt.addEventListener('focus', () => {
    if (!redigering) startaRedigering({ källa: 'formel' })
  })

  formelfalt.addEventListener('blur', () => {
    if (redigering?.källa === 'formel') avslutaRedigering(true)
  })

  namnruta.addEventListener('keydown', (handelse) => {
    if (handelse.key !== 'Enter') return
    handelse.preventDefault()
    const inmatning = namnruta.value.trim().toUpperCase()
    const mal = modell.namnomrade(inmatning)
    const text = mal?.adress ?? inmatning
    if (!text || text.split(':').length > 2 || !text.split(':').every(tolkaReferens)) return
    if (mal && mal.blad !== modell.data.aktivaBlad) modell.bytBlad(mal.blad)
    if (text.includes(':')) {
      const [start, slut] = text.split(':')
      modell.angeUrval(start, slut)
      efterUrval()
    } else {
      hoppaTill(text)
    }
    rot.focus()
  })

  namnruta.addEventListener('blur', () => synkaFalt())

  // --- Tangentbord på rutnätet -------------------------------------

  rot.addEventListener('keydown', (handelse) => {
    // Tangenter från redigeringsfältet får aldrig nå rutnätets genvägar.
    if (handelse.target !== rot) return
    if (redigering) return
    const ctrl = handelse.ctrlKey || handelse.metaKey
    const ettBlad = modell.aktuelltBlad()

    if (ctrl && handelse.key.toLowerCase() === 'z') {
      handelse.preventDefault()
      if (modell.angra()) efterUrval()
      return
    }
    if (ctrl && (handelse.key.toLowerCase() === 'y' ||
        (handelse.shiftKey && handelse.key.toLowerCase() === 'z'))) {
      handelse.preventDefault()
      if (modell.gorOm()) efterUrval()
      return
    }
    if (ctrl && ['b', 'i', 'u'].includes(handelse.key.toLowerCase())) {
      handelse.preventDefault()
      växlaStil(
        { b: 'fet', i: 'kursiv', u: 'understruken' }[handelse.key.toLowerCase()],
      )
      return
    }

    if (ctrl && (handelse.key === 'PageDown' || handelse.key === 'PageUp')) {
      handelse.preventDefault()
      const flikar = [...document.querySelectorAll('#flikar .flik:not(.flik-nytt)')]
      const index = flikar.findIndex((flik) => flik.classList.contains('aktiv'))
      const nästa = flikar[index + (handelse.key === 'PageDown' ? 1 : -1)]
      if (nästa) nästa.click()
      return
    }

    if (ctrl && handelse.key.toLowerCase() === 'a') {
      handelse.preventDefault()
      modell.angeUrval({ blad: ettBlad.namn, rad: 1, kol: 1 }, sistaAnvändaCell())
      efterUrval()
      return
    }

    if (ctrl && handelse.key.toLowerCase() === 'd') {
      handelse.preventDefault()
      fyllRiktning('ned')
      return
    }

    if (ctrl && handelse.key.toLowerCase() === 'r') {
      handelse.preventDefault()
      fyllRiktning('höger')
      return
    }

    if (ctrl && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(handelse.key)) {
      handelse.preventDefault()
      const riktning = {
        ArrowUp: [-1, 0],
        ArrowDown: [1, 0],
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1],
      }[handelse.key]
      hoppaKant(riktning[0], riktning[1])
      return
    }

    switch (handelse.key) {
      case 'ArrowUp':
        handelse.preventDefault()
        flytta(-1, 0, { utvidga: handelse.shiftKey })
        return
      case 'ArrowDown':
        handelse.preventDefault()
        flytta(1, 0, { utvidga: handelse.shiftKey })
        return
      case 'ArrowLeft':
        handelse.preventDefault()
        flytta(0, -1, { utvidga: handelse.shiftKey })
        return
      case 'ArrowRight':
        handelse.preventDefault()
        flytta(0, 1, { utvidga: handelse.shiftKey })
        return
      case 'Enter':
        handelse.preventDefault()
        flytta(handelse.shiftKey ? -1 : 1, 0)
        return
      case 'Tab':
        handelse.preventDefault()
        flytta(0, handelse.shiftKey ? -1 : 1)
        return
      case 'F2':
        handelse.preventDefault()
        startaRedigering()
        return
      case 'Delete':
        handelse.preventDefault()
        modell.taBortOmrade(aktiv(), modell.urval().fokus)
        efterUrval()
        return
      case 'Backspace':
        handelse.preventDefault()
        startaRedigering({ ersatt: true })
        return
      case 'Home':
        handelse.preventDefault()
        if (ctrl) hoppaTill({ blad: ettBlad.namn, rad: 1, kol: 1 })
        else hoppaTill({ blad: ettBlad.namn, rad: aktiv().rad, kol: 1 })
        return
      case 'End': {
        handelse.preventDefault()
        if (ctrl) {
          hoppaTill(sistaAnvändaCell())
          return
        }
        const rad = aktiv().rad
        let sista = aktiv().kol
        for (const ref of Object.keys(ettBlad.celler)) {
          const traff = /^([A-Z]{1,3})([0-9]+)$/.exec(ref)
          if (!traff || Number(traff[2]) !== rad) continue
          let kol = 0
          for (const tecken of traff[1]) kol = kol * 26 + (tecken.charCodeAt(0) - 64)
          sista = Math.max(sista, kol)
        }
        hoppaTill({ blad: ettBlad.namn, rad, kol: sista })
        return
      }
      case 'PageDown': {
        handelse.preventDefault()
        const synligt = rutnat.synligtOmråde()
        const antal = Math.max(1, (synligt?.sistaRad ?? 20) - (synligt?.förstaRad ?? 1))
        flytta(antal, 0, { utvidga: handelse.shiftKey })
        return
      }
      case 'PageUp': {
        handelse.preventDefault()
        const synligt = rutnat.synligtOmråde()
        const antal = Math.max(1, (synligt?.sistaRad ?? 20) - (synligt?.förstaRad ?? 1))
        flytta(-antal, 0, { utvidga: handelse.shiftKey })
        return
      }
      case 'Escape':
        return
      default:
        break
    }

    if (ctrl) return

    if (handelse.key.length === 1 && !handelse.altKey) {
      handelse.preventDefault()
      startaRedigering({ ersatt: true, text: handelse.key })
    }
  })

  // --- Mus ----------------------------------------------------------

  rutnat.cellLager.addEventListener('mousedown', (handelse) => {
    const handtag = handelse.target.closest('.fyllhandtag')
    if (handtag) {
      handelse.preventDefault()
      fyller = true
      fyllStart = aktiv()
      interntKlipp = null
      return
    }

    const cell = handelse.target.closest('.cell')
    if (!cell) return
    const rad = Number(cell.dataset.rad)
    const kol = Number(cell.dataset.kol)
    const punkt = rutnat.punktVid(rad, kol)

    if (redigering) {
      const samma = redigering.punkt.rad === rad && redigering.punkt.kol === kol
      if (!samma && !avslutaRedigering(true)) return
    }

    handelse.preventDefault()
    rot.focus()

    const merge = mergeOmråde(punkt)
    const bladNamn = modell.data.aktivaBlad
    if (merge) {
      modell.angeUrval(
        { blad: bladNamn, ...merge.start },
        { blad: bladNamn, ...merge.slut },
      )
    } else if (handelse.shiftKey) {
      modell.angeUrval(modell.urval().ankare, punkt)
    } else {
      modell.angeUrval(punkt)
      dragStart = punkt
      drar = true
    }
    efterUrval()
  })

  rutnat.cellLager.addEventListener('dblclick', (handelse) => {
    const cell = handelse.target.closest('.cell')
    if (!cell) return
    modell.angeUrval(rutnat.punktVid(Number(cell.dataset.rad), Number(cell.dataset.kol)))
    startaRedigering()
  })

  document.addEventListener('mousemove', (handelse) => {
    if (!drar) return
    const element = document.elementFromPoint(handelse.clientX, handelse.clientY)
    const cell = element?.closest?.('.cell')
    if (!cell) return
    modell.angeUrval(dragStart, rutnat.punktVid(Number(cell.dataset.rad), Number(cell.dataset.kol)))
    rutnat.rita()
    synkaFalt()
  })

  document.addEventListener('mouseup', (handelse) => {
    if (drar) {
      drar = false
      dragStart = null
      return
    }
    if (fyller) {
      fyller = false
      const element = document.elementFromPoint(handelse.clientX, handelse.clientY)
      const cell = element?.closest?.('.cell')
      if (cell) {
        const mål = rutnat.punktVid(Number(cell.dataset.rad), Number(cell.dataset.kol))
        try {
          modell.fyll(fyllStart, mål)
          modell.angeUrval(fyllStart, mål)
        } catch (fel) {
          besked(fel.message)
        }
      }
      fyllStart = null
      efterUrval()
      return
    }
    if (storleksändring) {
      const { kol, startX, startBredd } = storleksändring
      const bredd = Math.max(24, startBredd + (handelse.clientX - startX))
      modell.sattKolumBredd(kol, bredd)
      storleksändring = null
      rutnat.ritaOm()
    }
  })

  rutnat.kolHuvuden.addEventListener('dblclick', (handelse) => {
    const reglage = handelse.target.closest('.reglage')
    if (!reglage) return
    handelse.preventDefault()
    rutnat.autobreddKolumn(Number(reglage.dataset.kol))
    rutnat.ritaOm()
  })

  rutnat.kolHuvuden.addEventListener('mousedown', (handelse) => {
    const reglage = handelse.target.closest('.reglage')
    if (reglage) {
      handelse.preventDefault()
      const kol = Number(reglage.dataset.kol)
      const ettBlad = modell.aktuelltBlad()
      storleksändring = {
        kol,
        startX: handelse.clientX,
        startBredd: ettBlad.kolumnbredder[talTillKol(kol)] ?? 100,
      }
      return
    }

    const huvud = handelse.target.closest('.kolhuvud')
    if (!huvud) return
    const kol = Number(huvud.dataset.kol)
    const ettBlad = modell.aktuelltBlad()
    const punkt = { blad: ettBlad.namn, rad: 1, kol, absKol: false, absRad: false }
    const slut = { blad: ettBlad.namn, rad: ettBlad.rader, kol, absKol: false, absRad: false }
    if (redigering && !avslutaRedigering(true)) return
    if (handelse.shiftKey) modell.angeUrval(modell.urval().ankare, slut)
    else modell.angeUrval(punkt, slut)
    efterUrval({ scroll: false })
    rot.focus()
  })

  rutnat.radHuvuden.addEventListener('mousedown', (handelse) => {
    const huvud = handelse.target.closest('.radhuvud')
    if (!huvud) return
    const rad = Number(huvud.dataset.rad)
    const ettBlad = modell.aktuelltBlad()
    const punkt = { blad: ettBlad.namn, rad, kol: 1, absKol: false, absRad: false }
    const slut = { blad: ettBlad.namn, rad, kol: ettBlad.kolumner, absKol: false, absRad: false }
    if (redigering && !avslutaRedigering(true)) return
    if (handelse.shiftKey) modell.angeUrval(modell.urval().ankare, slut)
    else modell.angeUrval(punkt, slut)
    efterUrval({ scroll: false })
    rot.focus()
  })

  // Rulla inte bort från en pågående redigering.
  rutnat.kropp.addEventListener('scroll', () => {
    if (redigering?.källa === 'cell') visaRedigerare()
  }, { passive: true })

  // --- Klipp och klistra -------------------------------------------

  // Texten som andra program får: det som syns i cellerna, inte formlerna.
  function visadText(cell) {
    if (!cell || cell.v === null || cell.v === undefined) return ''
    if (arFel(cell.v)) return cell.v.e
    if (typeof cell.v === 'boolean') return cell.v ? 'SANT' : 'FALSKT'
    const stil = cell.stil ? modell.data.format[cell.stil] : null
    return String(formateraVarde(cell.v, stil?.nummerformat, { datum1904: modell.data.datum1904 }) ?? '')
  }

  function tsvCell(text) {
    return /[\t\n\r"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }

  function urvalTillTsv({ visat = false } = {}) {
    const u = modell.urval()
    const rader = []
    for (let rad = u.omrade.start.rad; rad <= u.omrade.slut.rad; rad += 1) {
      const kolumner = []
      for (let kol = u.omrade.start.kol; kol <= u.omrade.slut.kol; kol += 1) {
        const cell = modell.hamtaCell({ blad: u.aktiv.blad, rad, kol })
        kolumner.push(visat ? tsvCell(visadText(cell)) : råText(cell))
      }
      rader.push(kolumner.join('\t'))
    }
    return rader.join('\n')
  }

  const URKLIPP_MAX_CELLER = 20_000

  function htmlText(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  }

  // En tabell för ordbehandlare och e-post. Samma tabell bär cellernas
  // formler och format i ett attribut, så att ting i en annan flik kan
  // klistra in dem oförändrade.
  function urvalTillHtml(urklipp) {
    const antal = urklipp.rader.length * (urklipp.rader[0]?.length ?? 0)
    if (antal > URKLIPP_MAX_CELLER) return null
    const rader = urklipp.rader
      .map((rad) => `<tr>${rad.map((cell) => {
        const stil = cell?.stil ? urklipp.stilar[cell.stil] : null
        const css = []
        if (stil?.fet) css.push('font-weight:bold')
        if (stil?.kursiv) css.push('font-style:italic')
        if (stil?.farg) css.push(`color:${stil.farg}`)
        if (stil?.bakgrund) css.push(`background:${stil.bakgrund}`)
        if (typeof cell?.v === 'number') css.push('text-align:right')
        const attribut = css.length ? ` style="${css.join(';')}"` : ''
        return `<td${attribut}>${htmlText(visadText(cell)).replace(/\n/g, '<br>')}</td>`
      }).join('')}</tr>`)
      .join('')
    return `<table data-ting-ark="${htmlText(JSON.stringify(urklipp))}"><tbody>${rader}</tbody></table>`
  }

  function urklippUrHtml(html) {
    if (!html || !html.includes('data-ting-ark')) return null
    try {
      const tabell = new DOMParser().parseFromString(html, 'text/html').querySelector('table[data-ting-ark]')
      const urklipp = JSON.parse(tabell?.getAttribute('data-ting-ark') ?? 'null')
      return Array.isArray(urklipp?.rader) ? urklipp : null
    } catch {
      return null
    }
  }

  function inomRutnat(handelse) {
    const mål = handelse.target
    return rot.contains(mål) || mål === inmatning || mål === formelfalt
  }

  function laggPaUrklipp(handelse) {
    const u = modell.urval()
    const text = urvalTillTsv({ visat: true })
    const urklipp = modell.kopieraUrklipp(u.omrade.start, u.omrade.slut)
    interntKlipp = { text, urklipp }
    handelse.clipboardData.setData('text/plain', text)
    const html = urvalTillHtml(urklipp)
    if (html) handelse.clipboardData.setData('text/html', html)
    handelse.preventDefault()
  }

  document.addEventListener('copy', (handelse) => {
    if (!inomRutnat(handelse) || redigering) return
    laggPaUrklipp(handelse)
  })

  document.addEventListener('cut', (handelse) => {
    if (!inomRutnat(handelse) || redigering) return
    if (modell.aktuelltBlad()?.skyddat) {
      besked('Bladet är skyddat. Ta bort skyddet för att klippa ut.')
      handelse.preventDefault()
      return
    }
    laggPaUrklipp(handelse)
    const u = modell.urval()
    modell.taBortOmrade(u.aktiv, u.fokus)
    efterUrval()
  })

  document.addEventListener('paste', (handelse) => {
    if (!inomRutnat(handelse) || redigering) return
    const text = handelse.clipboardData?.getData('text/plain') ?? ''
    const html = handelse.clipboardData?.getData('text/html') ?? ''
    handelse.preventDefault()
    if (!text && !html) return
    if (modell.aktuelltBlad()?.skyddat) {
      besked('Bladet är skyddat. Ta bort skyddet för att klistra in.')
      return
    }

    const mål = aktiv()
    let matt = null
    try {
      // Kopierat i ting, här eller i en annan flik: formler och format följer med.
      const urklipp = interntKlipp && interntKlipp.text === text
        ? interntKlipp.urklipp
        : urklippUrHtml(html)
      if (urklipp) {
        matt = modell.klistraUrklipp(mål, urklipp)
      } else {
        // Text från ett annat program saknar källposition; anta A1 och flytta
        // relativa formelreferenser med samma förskjutning som cellerna.
        const rader = tolkaTsv(text).map((rad, radIndex) =>
          rad.map((cell, kolIndex) => {
            if (!cell.startsWith('=')) return cell
            try {
              return `=${translatera(
                cell,
                { blad: mål.blad, rad: 1 + radIndex, kol: 1 + kolIndex },
                { blad: mål.blad, rad: mål.rad + radIndex, kol: mål.kol + kolIndex },
              )}`
            } catch {
              return cell
            }
          }))
        matt = modell.klistraIn(mål, rader)
      }
    } catch (fel) {
      besked(fel.message)
      return
    }
    if (!matt) return
    const u = modell.urval()
    modell.angeUrval(u.aktiv, {
      blad: u.aktiv.blad,
      rad: Math.min(u.aktiv.rad + matt.rader - 1, modell.aktuelltBlad().rader),
      kol: Math.min(u.aktiv.kol + matt.kolumner - 1, modell.aktuelltBlad().kolumner),
    })
    efterUrval()
    if (matt.rader * matt.kolumner >= 1000) besked(`Klistrade in ${matt.rader} rader och ${matt.kolumner} kolumner.`)
  })

  function besked(text) {
    const element = document.querySelector('#besked')
    if (!element) return
    element.textContent = text
    element.hidden = false
    clearTimeout(besked.timer)
    besked.timer = setTimeout(() => {
      element.hidden = true
    }, 3200)
  }

  return {
    fokusera: () => rot.focus(),
    efterUrval,
    synkaFalt,
    startaRedigering,
    avslutaRedigering,
    avbrytRedigering,
    redigerar(byten) {
      if (!redigering) return false
      if (!byten) return true
      const { blad, rad, kol } = redigering.punkt
      const ref = talTillKol(kol) + rad
      return byten.some(b => b.blad === blad && b.ref === ref)
    },
    harUtkast: () => Boolean(redigering &&
      (redigering.källa === 'formel' ? formelfalt.value : inmatning.value) !== redigering.ursprunglig),
    besked,
    urvalTillTsv,
  }
}
