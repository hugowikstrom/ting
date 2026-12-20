import {
  normaliseraOmrade,
  referensText,
  talTillKol,
  tolkaReferens,
} from './motor/referens.js'
import { arFel } from './motor/varde.js'
import { formateraVarde } from './motor/formatering.js'
import { ritaDiagram } from './diagram.js'

const RAD_HOJD = 24
const KOL_BREDD = 100
const MAX_RADER = 1_048_576

export function skapaRutnat(rot, { modell, oppnaDiagram }) {
  // Färgskalornas gränser per blad och område, tömd vid varje ändring.
  const skalcache = new Map()
  let diagramversion = 0
  modell.paAndring?.(handelse => {
    skalcache.clear()
    if (handelse !== 'urval') diagramversion++
  })
  rot.innerHTML = ''

  const horn = document.createElement('div')
  horn.className = 'horn'

  const kolHuvuden = document.createElement('div')
  kolHuvuden.className = 'kolhuvuden'
  const kolYta = document.createElement('div')
  kolYta.className = 'huvuden-yta'
  kolHuvuden.append(kolYta)

  const radHuvuden = document.createElement('div')
  radHuvuden.className = 'radhuvuden'
  const radYta = document.createElement('div')
  radYta.className = 'huvuden-yta'
  radHuvuden.append(radYta)

  const kropp = document.createElement('div')
  kropp.className = 'kropp'
  const yta = document.createElement('div')
  yta.className = 'yta'
  const cellLager = document.createElement('div')
  cellLager.className = 'lager cell-lager'
  const diagramLager = document.createElement('div')
  diagramLager.className = 'lager diagram-lager'
  const redigeringsLager = document.createElement('div')
  redigeringsLager.className = 'lager redigeringslager'
  yta.append(cellLager, diagramLager, redigeringsLager)
  kropp.append(yta)

  rot.append(horn, kolHuvuden, radHuvuden, kropp)

  const celler = new Map()
  const kolhuvuden = new Map()
  const radhuvuden = new Map()
  const diagramElement = new Map()

  const fyllhandtag = document.createElement('span')
  fyllhandtag.className = 'fyllhandtag'
  fyllhandtag.hidden = true
  cellLager.append(fyllhandtag)
  let ritning = 0
  let måttCache = null
  let senasteVy = null

  function blad() {
    return modell.aktuelltBlad()
  }

  function mått() {
    const ettBlad = blad()
    if (!ettBlad) {
      return { kolBredder: [0], radHöjder: [0], kolOffset: [0], radOffset: [0] }
    }

    if (måttCache && måttCache.blad === ettBlad) {
      return måttCache
    }

    const doldaKol = new Set(ettBlad.doldaKolumner ?? [])
    const doldaRad = new Set(ettBlad.doldaRader ?? [])

    const kolBredder = []
    const kolOffset = [0]
    for (let kol = 1; kol <= ettBlad.kolumner; kol += 1) {
      const bredd = doldaKol.has(kol) ? 0 : ettBlad.kolumnbredder[talTillKol(kol)] ?? KOL_BREDD
      kolBredder.push(bredd)
      kolOffset.push(kolOffset[kol - 1] + bredd)
    }

    const antalRader = Math.min(ettBlad.rader, MAX_RADER)
    const radHöjder = []
    const radOffset = [0]
    for (let rad = 1; rad <= antalRader; rad += 1) {
      const höjd = doldaRad.has(rad) ? 0 : ettBlad.radhojder[rad] ?? RAD_HOJD
      radHöjder.push(höjd)
      radOffset.push(radOffset[rad - 1] + höjd)
    }

    måttCache = {
      blad: ettBlad,
      kolBredder,
      kolOffset,
      radHöjder,
      radOffset,
    }
    return måttCache
  }

  function giltigVersion() {
    // Modellen byter inte ut bladobjektet vid vanliga ändringar, så vi
    // ogiltigförklarar måtten när antalet rader/kolumner eller bredder ändras.
    måttCache = null
  }

  function indexVidY(lista, y) {
    let låg = 0
    let hög = lista.length - 1
    while (låg < hög) {
      const mitten = Math.floor((låg + hög) / 2)
      if (lista[mitten] <= y) låg = mitten + 1
      else hög = mitten
    }
    return Math.max(1, låg)
  }

  function synligtOmråde() {
    const m = mått()
    const vänster = kropp.scrollLeft
    const topp = kropp.scrollTop
    const bredd = kropp.clientWidth
    const höjd = kropp.clientHeight

    const förstaKol = indexVidY(m.kolOffset, vänster)
    const sistaKol = Math.min(
      m.kolBredder.length,
      indexVidY(m.kolOffset, vänster + bredd),
    )
    const förstaRad = indexVidY(m.radOffset, topp)
    const sistaRad = Math.min(
      m.radHöjder.length,
      indexVidY(m.radOffset, topp + höjd),
    )
    return { förstaKol, sistaKol, förstaRad, sistaRad }
  }

  function cellText(cell, stil) {
    if (!cell) return ''
    // En formel som refererar en tom cell visar 0, precis som Excel. En tom
    // sträng från en formel är däremot en verklig tom sträng och visas tom.
    const varde = cell.f && (cell.v === null || cell.v === undefined) ? 0 : cell.v ?? null
    return formateraVarde(varde, stil?.nummerformat, {
      datum1904: modell.data.datum1904,
    })
  }

  function klassFör(cell, stil) {
    const klasser = ['cell']
    if (cell?.kommentar) klasser.push('har-kommentar')
    if (cell?.f && arFel(cell.v)) klasser.push('fel')
    if (stil?.fet) klasser.push('fet')
    if (stil?.kursiv) klasser.push('kursiv')
    if (stil?.understruken) klasser.push('understruken')
    if (stil?.justering) klasser.push(stil.justering)
    else if (typeof cell?.v === 'number' && !cell?.f) klasser.push('tal')
    else if (typeof cell?.v === 'number' && cell?.f) klasser.push('tal')
    return klasser.join(' ')
  }

  function rita() {
    const ettBlad = blad()
    if (!ettBlad) return
    ritning += 1
    const m = mått()
    const { förstaKol, sistaKol, förstaRad, sistaRad } = synligtOmråde()
    senasteVy = { förstaKol, sistaKol, förstaRad, sistaRad }

    yta.style.width = `${m.kolOffset[m.kolOffset.length - 1]}px`
    yta.style.height = `${m.radOffset[m.radOffset.length - 1]}px`

    const urval = modell.urval()
    const valtOmrade = normaliseraOmrade(
      { ...urval.omrade.start, blad: ettBlad.namn },
      { ...urval.omrade.slut, blad: ettBlad.namn },
    )
    const cirklar = new Set(
      (modell.senasteFel()?.cirklar ?? []).map((c) => `${c.namn}!${c.a1}`),
    )

    const fruset = ettBlad.fruset ?? { rader: 0, kolumner: 0 }
    const samman = (ettBlad.sammanfogade ?? [])
      .map((omrade) => {
        const delar = String(omrade.fran).split(':')
        const franRef = delar[0]
        const tillRef = omrade.till
        const s = tolkaReferens(franRef)
        const t = tolkaReferens(tillRef)
        if (!s || !t) return null
        return {
          start: { rad: Math.min(s.rad, t.rad), kol: Math.min(s.kol, t.kol) },
          slut: { rad: Math.max(s.rad, t.rad), kol: Math.max(s.kol, t.kol) },
        }
      })
      .filter(Boolean)

    const villkor = (ettBlad.villkor ?? [])
      .map((regel) => {
        const delar = String(regel.omrade).split(':')
        const s = tolkaReferens(delar[0] ?? '')
        const t = tolkaReferens(delar[1] ?? '')
        if (!s || !t) return null
        return {
          ...regel,
          start: { rad: Math.min(s.rad, t.rad), kol: Math.min(s.kol, t.kol) },
          slut: { rad: Math.max(s.rad, t.rad), kol: Math.max(s.kol, t.kol) },
        }
      })
      .filter(Boolean)

    for (const regel of villkor) {
      if (regel.typ !== 'fargskala') continue
      // Lägsta och högsta värdet räknas en gång per ändring, inte vid varje
      // omritning, och över bladets celler i stället för över området: en
      // regel för en hel kolumn är en miljon rader men kanske tjugo celler.
      const nyckel = `${ettBlad.namn}|${regel.omrade}`
      let granser = skalcache.get(nyckel)
      if (!granser) {
        let min = Infinity
        let max = -Infinity
        const notera = (cell) => {
          const v = cell?.v
          if (typeof v !== 'number' || !Number.isFinite(v)) return
          if (v < min) min = v
          if (v > max) max = v
        }
        const yta = (regel.slut.rad - regel.start.rad + 1) * (regel.slut.kol - regel.start.kol + 1)
        if (yta <= 2000) {
          for (let r = regel.start.rad; r <= regel.slut.rad; r += 1) {
            for (let k = regel.start.kol; k <= regel.slut.kol; k += 1) {
              notera(ettBlad.celler[referensText({ kol: k, rad: r, absKol: false, absRad: false })])
            }
          }
        } else {
          for (const [ref, cell] of Object.entries(ettBlad.celler)) {
            if (typeof cell?.v !== 'number') continue
            const p = tolkaReferens(ref)
            if (!p || p.rad < regel.start.rad || p.rad > regel.slut.rad ||
                p.kol < regel.start.kol || p.kol > regel.slut.kol) continue
            notera(cell)
          }
        }
        granser = { min, max }
        skalcache.set(nyckel, granser)
      }
      regel._min = granser.min
      regel._max = granser.max
    }

    function lasbarTextfarg(rgb) {
      const kanaler = rgb.match(/\d+/g).slice(0, 3).map((v) => {
        const x = Number(v) / 255
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
      })
      const ljushet = 0.2126 * kanaler[0] + 0.7152 * kanaler[1] + 0.0722 * kanaler[2]
      // Vit text ger bäst kontrast under ljusheten 0,179, mörk text över.
      return ljushet < 0.179 ? '#ffffff' : '#202124'
    }

    function blandaFärger(hex1, hex2, t) {
      const parsa = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
      const [r1, g1, b1] = parsa(hex1)
      const [r2, g2, b2] = parsa(hex2)
      const blanda = (a, b) => Math.round(a + (b - a) * t)
      return `rgb(${blanda(r1, r2)}, ${blanda(g1, g2)}, ${blanda(b1, b2)})`
    }

    function mergeVid(rad, kol) {
      for (const omrade of samman) {
        if (
          rad >= omrade.start.rad && rad <= omrade.slut.rad &&
          kol >= omrade.start.kol && kol <= omrade.slut.kol
        ) {
          return omrade
        }
      }
      return null
    }

    const raderAttRita = new Set()
    for (let rad = förstaRad; rad <= sistaRad; rad += 1) raderAttRita.add(rad)
    for (let rad = 1; rad <= Math.min(fruset.rader, ettBlad.rader); rad += 1) raderAttRita.add(rad)
    const kolAttRita = new Set()
    for (let kol = förstaKol; kol <= sistaKol; kol += 1) kolAttRita.add(kol)
    for (let kol = 1; kol <= Math.min(fruset.kolumner, ettBlad.kolumner); kol += 1) kolAttRita.add(kol)

    fyllhandtag.hidden = true
    const nyaCeller = new Set()

    for (const rad of raderAttRita) {
      for (const kol of kolAttRita) {
        const nyckel = `${rad}:${kol}`
        const merge = mergeVid(rad, kol)
        const ärMergestart = merge && merge.start.rad === rad && merge.start.kol === kol

        if (merge && !ärMergestart) {
          const gammal = celler.get(nyckel)
          if (gammal) {
            gammal.remove()
            celler.delete(nyckel)
          }
          continue
        }

        const ref = referensText({ kol, rad, absKol: false, absRad: false })
        nyaCeller.add(nyckel)
        let element = celler.get(nyckel)
        if (!element) {
          element = document.createElement('div')
          element.dataset.rad = String(rad)
          element.dataset.kol = String(kol)
          celler.set(nyckel, element)
          cellLager.append(element)
        }

        const cell = ettBlad.celler[ref]
        const stil = cell?.stil ? modell.data.format[cell.stil] : null

        const frusenRad = rad <= fruset.rader
        const frusenKol = kol <= fruset.kolumner
        const vänster = m.kolOffset[kol - 1] + (frusenKol ? kropp.scrollLeft : 0)
        const topp = m.radOffset[rad - 1] + (frusenRad ? kropp.scrollTop : 0)
        let bredd = m.kolBredder[kol - 1]
        let höjd = m.radHöjder[rad - 1]
        if (merge) {
          bredd = m.kolOffset[merge.slut.kol] - m.kolOffset[merge.start.kol - 1]
          höjd = m.radOffset[merge.slut.rad] - m.radOffset[merge.start.rad - 1]
        }

        element.className = klassFör(cell, stil)
        element.style.left = `${vänster}px`
        element.style.top = `${topp}px`
        element.style.width = `${bredd}px`
        element.style.height = `${höjd}px`
        element.style.lineHeight = stil?.radbrytning ? '1.25' : `${höjd}px`
        element.style.whiteSpace = stil?.radbrytning ? 'pre-wrap' : ''
        element.style.fontSize = stil?.storlek ? `${stil.storlek}pt` : ''
        element.style.fontFamily = stil?.teckensnitt ? `${stil.teckensnitt}, sans-serif` : ''
        element.style.textDecoration = stil?.genomstruken ? 'line-through' : ''
        element.style.display = stil?.lodratt ? 'flex' : ''
        element.style.alignItems = stil?.lodratt === 'mitten'
          ? 'center'
          : stil?.lodratt === 'botten'
            ? 'flex-end'
            : stil?.lodratt === 'topp'
              ? 'flex-start'
              : ''
        element.style.transform = stil?.rotation ? `rotate(${stil.rotation}deg)` : ''
        element.style.zIndex = frusenRad && frusenKol ? '4' : frusenRad || frusenKol ? '3' : ''
        element.textContent = cellText(cell, stil)
        if (cell?.kommentar?.text) element.title = cell.kommentar.text
        else element.removeAttribute('title')

        element.style.backgroundColor = stil?.bakgrund ?? ''
        element.style.color = stil?.farg ?? ''
        const ram = stil?.ram
        const ramfarg = stil?.ramfarg ?? '#5f6368'
        element.style.borderTop = ram?.topp ? `1px solid ${ramfarg}` : ''
        element.style.borderRight = ram?.hoger ? `1px solid ${ramfarg}` : ''
        element.style.borderBottom = ram?.botten ? `1px solid ${ramfarg}` : ''
        element.style.borderLeft = ram?.vanster ? `1px solid ${ramfarg}` : ''

        if (rad === fruset.rader && fruset.rader > 0) {
          element.style.borderBottom = '2px solid #9aa0a6'
        }
        if (kol === fruset.kolumner && fruset.kolumner > 0) {
          element.style.borderRight = '2px solid #9aa0a6'
        }

        const regel = villkor.find((v) =>
          rad >= v.start.rad && rad <= v.slut.rad &&
          kol >= v.start.kol && kol <= v.slut.kol &&
          (v.typ === 'formel' ? modell.provaRegel(v, rad, kol) : matcharVillkor(cell?.v, v)),
        )
        if (regel?.typ === 'fargskala') {
          const v = typeof cell?.v === 'number' ? cell.v : Number.NaN
          if (Number.isFinite(v) && regel._max > regel._min) {
            const t = (v - regel._min) / (regel._max - regel._min)
            const skalfarg = blandaFärger(
              regel.fargMin || '#f8696b',
              regel.fargMax || '#63be7b',
              t,
            )
            element.style.backgroundColor = skalfarg
            // Skalan väljer bakgrunden; då väljer den också en textfärg som
            // går att läsa mot den, om användaren inte har valt en egen.
            if (!stil?.farg) element.style.color = lasbarTextfarg(skalfarg)
          }
        } else {
          if (regel?.bakgrund) element.style.backgroundColor = regel.bakgrund
          if (regel?.farg) element.style.color = regel.farg
        }

        const iUrval =
          rad >= valtOmrade.start.rad &&
          rad <= valtOmrade.slut.rad &&
          kol >= valtOmrade.start.kol &&
          kol <= valtOmrade.slut.kol
        const ärAnkare = urval.aktiv.rad === rad && urval.aktiv.kol === kol

        element.classList.toggle('vald', iUrval && !ärAnkare)
        element.classList.toggle('ankare', ärAnkare)
        element.classList.toggle('cirkel', cirklar.has(`${ettBlad.namn}!${ref}`))

        if (ärAnkare && urval.enskild) {
          fyllhandtag.hidden = false
          fyllhandtag.style.left = `${vänster + bredd - 4}px`
          fyllhandtag.style.top = `${topp + höjd - 4}px`
        }
      }
    }

    for (const [nyckel, element] of celler) {
      if (!nyaCeller.has(nyckel)) {
        element.remove()
        celler.delete(nyckel)
      }
    }

    if (!urval.enskild) fyllhandtag.hidden = true

    ritaDiagramlager(m, ettBlad)

    // Frysta rader och kolumner måste ritas även när de ligger utanför det
    // synliga intervallet; annars försvinner deras rubriker vid scroll.
    const frusetNu = ettBlad.fruset ?? { rader: 0, kolumner: 0 }
    ritaHuvuden(
      m,
      frusetNu.kolumner > 0 ? Math.min(1, förstaKol) : förstaKol,
      sistaKol,
      frusetNu.rader > 0 ? Math.min(1, förstaRad) : förstaRad,
      sistaRad,
      valtOmrade,
    )
    synkaHuvuden()
  }

  function matcharVillkor(varde, regel) {
    const text = String(varde ?? '').toLocaleLowerCase('sv')
    const jämför = String(regel.varde ?? '').toLocaleLowerCase('sv')
    switch (regel.typ) {
      case 'storre': {
        const v = Number(varde)
        return Number.isFinite(v) && v > Number(regel.varde)
      }
      case 'mindre': {
        const v = Number(varde)
        return Number.isFinite(v) && v < Number(regel.varde)
      }
      case 'storreLika': {
        const v = Number(varde)
        return varde !== '' && varde !== null && Number.isFinite(v) && v >= Number(regel.varde)
      }
      case 'mindreLika': {
        const v = Number(varde)
        return varde !== '' && varde !== null && Number.isFinite(v) && v <= Number(regel.varde)
      }
      case 'lika':
        return text === jämför
      case 'inteLika':
        return text !== jämför
      case 'mellan': {
        const v = Number(varde)
        return Number.isFinite(v) && v >= Number(regel.varde) && v <= Number(regel.varde2)
      }
      case 'textInnehaller':
        return jämför !== '' && text.includes(jämför)
      case 'tom':
        return varde === null || varde === undefined || varde === ''
      case 'inteTom':
        return !(varde === null || varde === undefined || varde === '')
      case 'fargskala':
        return true
      default:
        return false
    }
  }

  function diagramdata(ettBlad, spec) {
    const etiketter = []
    const s = spec.omrade.start
    const t = spec.omrade.slut
    const fran = Math.min(s.rad, t.rad)
    const till = Math.max(s.rad, t.rad)
    if (till - fran >= 5000) return { fel: 'Markera högst 5 000 rader' }
    // Äldre diagram har bara en värdekolumn.
    const valda = spec.serier ?? [{ kol: t.kol > s.kol ? s.kol + 1 : s.kol }]
    const serier = valda.map(({ kol, namn }) => {
      const bokstav = talTillKol(kol)
      const rubrik = ettBlad.celler[bokstav + fran]?.v
      return {
        bokstav, varden: [],
        namn: namn || (typeof rubrik === 'string' && rubrik) || 'Kolumn ' + bokstav,
      }
    })
    const harRubrik = till > fran && serier.every(serie =>
      typeof ettBlad.celler[serie.bokstav + fran]?.v !== 'number')
    for (let rad = fran + Number(harRubrik); rad <= till; rad++) {
      const etikettCell = ettBlad.celler[talTillKol(s.kol) + rad]
      etiketter.push(etikettCell ? cellText(etikettCell, null) : String(rad))
      for (const serie of serier) {
        const varde = ettBlad.celler[serie.bokstav + rad]?.v
        serie.varden.push(Number.isFinite(varde) ? varde : null)
      }
    }
    return { etiketter, serier }
  }

  function ritaDiagramlager(m, ettBlad) {
    const sedda = new Set()
    for (const spec of ettBlad.diagram ?? []) {
      let element = diagramElement.get(spec.id)
      if (!element) {
        element = document.createElement('div')
        element.className = 'diagram'
        element.dataset.diagram = spec.id
        diagramLager.append(element)
        diagramElement.set(spec.id, element)
      }

      const start = spec.omrade.start
      const slut = spec.omrade.slut
      const kol = Math.min(ettBlad.kolumner, Math.max(start.kol, slut.kol) + 1)
      const vänster = m.kolOffset[Math.min(kol, m.kolOffset.length - 1) - 1] ?? 0
      const topp = m.radOffset[Math.min(Math.max(start.rad, slut.rad), m.radOffset.length - 1)] ?? 0
      element.style.left = `${vänster + 8}px`
      element.style.top = `${topp}px`

      sedda.add(spec.id)
      // Skrollning och ändrat urval behöver bara positionera diagrammet.
      if (element.__diagramversion === diagramversion) continue
      element.__diagramversion = diagramversion
      const data = diagramdata(ettBlad, spec)
      const signatur = JSON.stringify({ spec, data, skyddat: ettBlad.skyddat })
      if (element.__signatur !== signatur) {
        element.__signatur = signatur
        ritaDiagram(element, spec, data, {
          skyddat: ettBlad.skyddat,
          paRedigera: () => oppnaDiagram(spec),
          paTaBort: (id) => modell.taBortDiagram(id),
        })
      }
    }

    for (const [id, element] of diagramElement) {
      if (!sedda.has(id)) {
        element.remove()
        diagramElement.delete(id)
      }
    }
  }

  function ritaHuvuden(m, förstaKol, sistaKol, förstaRad, sistaRad, valtOmrade) {
    const nyaKol = new Set()
    for (let kol = förstaKol; kol <= sistaKol; kol += 1) {
      nyaKol.add(kol)
      let element = kolhuvuden.get(kol)
      if (!element) {
        element = document.createElement('div')
        element.className = 'kolhuvud'
        element.dataset.kol = String(kol)
        const etikett = document.createElement('span')
        etikett.className = 'huvud-etikett'
        const reglage = document.createElement('span')
        reglage.className = 'reglage'
        reglage.dataset.kol = String(kol)
        element.append(etikett, reglage)
        kolhuvuden.set(kol, element)
        kolYta.append(element)
      }
      element.querySelector('.huvud-etikett').textContent = talTillKol(kol)
      element.querySelector('.reglage').dataset.kol = String(kol)
      element.style.left = `${m.kolOffset[kol - 1]}px`
      element.style.width = `${m.kolBredder[kol - 1]}px`
      element.classList.toggle(
        'valt',
        kol >= valtOmrade.start.kol && kol <= valtOmrade.slut.kol,
      )
      element.classList.toggle(
        'fryst',
        kol <= (modell.aktuelltBlad()?.fruset?.kolumner ?? 0),
      )
    }
    for (const [kol, element] of kolhuvuden) {
      if (!nyaKol.has(kol)) {
        element.remove()
        kolhuvuden.delete(kol)
      }
    }

    const nyaRad = new Set()
    for (let rad = förstaRad; rad <= sistaRad; rad += 1) {
      nyaRad.add(rad)
      let element = radhuvuden.get(rad)
      if (!element) {
        element = document.createElement('div')
        element.className = 'radhuvud'
        element.dataset.rad = String(rad)
        radhuvuden.set(rad, element)
        radYta.append(element)
      }
      element.textContent = String(rad)
      element.style.top = `${m.radOffset[rad - 1]}px`
      element.style.height = `${m.radHöjder[rad - 1]}px`
      element.classList.toggle(
        'valt',
        rad >= valtOmrade.start.rad && rad <= valtOmrade.slut.rad,
      )
      element.classList.toggle(
        'fryst',
        rad <= (modell.aktuelltBlad()?.fruset?.rader ?? 0),
      )
    }
    for (const [rad, element] of radhuvuden) {
      if (!nyaRad.has(rad)) {
        element.remove()
        radhuvuden.delete(rad)
      }
    }
  }

  function synkaHuvuden() {
    kolYta.style.transform = `translateX(${-kropp.scrollLeft}px)`
    radYta.style.transform = `translateY(${-kropp.scrollTop}px)`
    // Frysta rubriker ska ligga kvar i den frysta zonen när resten scrollar.
    const fruset = modell.aktuelltBlad()?.fruset ?? { rader: 0, kolumner: 0 }
    for (const [kol, element] of kolhuvuden) {
      element.style.transform =
        kol <= fruset.kolumner ? `translateX(${kropp.scrollLeft}px)` : ''
    }
    for (const [rad, element] of radhuvuden) {
      element.style.transform =
        rad <= fruset.rader ? `translateY(${kropp.scrollTop}px)` : ''
    }
  }

  let väntar = 0
  kropp.addEventListener('scroll', () => {
    synkaHuvuden()
    if (väntar) return
    väntar = requestAnimationFrame(() => {
      väntar = 0
      rita()
    })
  }, { passive: true })

  const storleksvakt = new ResizeObserver(() => rita())
  storleksvakt.observe(kropp)

  function scrollTill(punkt, { centrera = false } = {}) {
    const m = mått()
    const vänster = m.kolOffset[punkt.kol - 1]
    const bredd = m.kolBredder[punkt.kol - 1] ?? KOL_BREDD
    const topp = m.radOffset[punkt.rad - 1]
    const höjd = m.radHöjder[punkt.rad - 1] ?? RAD_HOJD

    if (vänster < kropp.scrollLeft) kropp.scrollLeft = vänster
    else if (vänster + bredd > kropp.scrollLeft + kropp.clientWidth) {
      kropp.scrollLeft = centrera
        ? vänster - (kropp.clientWidth - bredd) / 2
        : vänster + bredd - kropp.clientWidth
    }

    if (topp < kropp.scrollTop) kropp.scrollTop = topp
    else if (topp + höjd > kropp.scrollTop + kropp.clientHeight) {
      kropp.scrollTop = centrera
        ? topp - (kropp.clientHeight - höjd) / 2
        : topp + höjd - kropp.clientHeight
    }
    rita()
  }

  function positionFör(punkt) {
    const m = mått()
    const ettBlad = blad()
    const fruset = ettBlad?.fruset ?? { rader: 0, kolumner: 0 }
    let left = m.kolOffset[punkt.kol - 1] ?? 0
    let top = m.radOffset[punkt.rad - 1] ?? 0
    let bredd = m.kolBredder[punkt.kol - 1] ?? KOL_BREDD
    let höjd = m.radHöjder[punkt.rad - 1] ?? RAD_HOJD

    if (punkt.kol <= fruset.kolumner) left += kropp.scrollLeft
    if (punkt.rad <= fruset.rader) top += kropp.scrollTop

    if (ettBlad) {
      for (const omrade of ettBlad.sammanfogade ?? []) {
        const s = tolkaReferens(String(omrade.fran).split(':')[0])
        const t = tolkaReferens(omrade.till)
        if (!s || !t) continue
        const start = { rad: Math.min(s.rad, t.rad), kol: Math.min(s.kol, t.kol) }
        const slut = { rad: Math.max(s.rad, t.rad), kol: Math.max(s.kol, t.kol) }
        if (
          punkt.rad >= start.rad && punkt.rad <= slut.rad &&
          punkt.kol >= start.kol && punkt.kol <= slut.kol
        ) {
          bredd = m.kolOffset[slut.kol] - m.kolOffset[start.kol - 1]
          höjd = m.radOffset[slut.rad] - m.radOffset[start.rad - 1]
          break
        }
      }
    }

    return { left, top, width: bredd, height: höjd }
  }

  function punktVid(rad, kol) {
    return { blad: blad()?.namn, rad, kol, absKol: false, absRad: false }
  }

  function cellVid(rad, kol) {
    return celler.get(`${rad}:${kol}`) ?? null
  }

  function sättOmMått() {
    giltigVersion()
  }

  let mätCanvas = null

  // Autoanpassar kolumnbredden efter det bredaste cellinnehållet i kolumnen.
  function autobreddKolumn(kol) {
    const ettBlad = blad()
    if (!ettBlad) return
    mätCanvas ??= document.createElement('canvas')
    const ctx = mätCanvas.getContext('2d')
    const datorstil = getComputedStyle(cellLager)
    let bredd = 0
    for (const [ref, cell] of Object.entries(ettBlad.celler)) {
      const punkt = tolkaReferens(ref)
      if (!punkt || punkt.kol !== kol) continue
      const stil = cell.stil ? modell.data.format[cell.stil] : null
      const text = cellText(cell, stil)
      if (!text) continue
      const vikt = stil?.fet ? '600 ' : ''
      const stilmärke = stil?.kursiv ? 'italic ' : ''
      ctx.font = `${stilmärke}${vikt}${datorstil.fontSize} ${datorstil.fontFamily}`
      bredd = Math.max(bredd, ctx.measureText(text).width)
    }
    if (!bredd) return
    modell.sattKolumBredd(kol, Math.max(24, Math.ceil(bredd) + 16))
  }

  return {
    autobreddKolumn,
    rita,
    scrollTill,
    positionFör,
    punktVid,
    cellVid,
    sättOmMått,
    kropp,
    yta,
    redigeringsLager,
    kolHuvuden,
    radHuvuden,
    cellLager,
    synligtOmråde: () => senasteVy,
    ritaOm: () => {
      måttCache = null
      rita()
    },
  }
}
