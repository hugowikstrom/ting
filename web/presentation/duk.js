// Duken: renderar en bild och kopplar redigering till modellen. Samma
// renderare används av redigeraren, miniatyrerna och presentationsläget.

import { ritaLager } from '../rita/lager.js'
import { normaliseraRuns } from '../dokument/modell.js'
import { stilaStycke } from './stycke.js'
import { teckensnittStil } from './teckensnitt.js'

function stila(el, run, skala) {
  if (run.versaler === 'all') el.style.textTransform = 'uppercase'
  if (run.versaler === 'small') el.style.fontVariantCaps = 'small-caps'
  if (run.versaler) el.dataset.versaler = run.versaler
  if (run.fet) {
    el.style.fontWeight = '700'
    el.dataset.fet = '1'
  }
  if (run.kursiv) {
    el.style.fontStyle = 'italic'
    el.dataset.kursiv = '1'
  }
  if (run.understruken) {
    el.style.textDecoration = 'underline'
    el.dataset.understruken = '1'
  }
  if (run.genomstruken) {
    el.style.textDecoration = 'line-through'
    el.dataset.genomstruken = '1'
  }
  if (run.farg) {
    el.style.color = run.farg
    el.dataset.farg = run.farg
  }
  if (run.storlek) {
    el.style.fontSize = `${run.storlek * skala}pt`
    el.dataset.storlek = String(run.storlek)
  }
  if (run.teckensnitt) {
    // Namnet kan bära vikten ("Urbanist SemiBold") och snittet finns sällan
    // på maskinen; teckensnittStil delar upp namnet och väljer ett snitt som
    // faktiskt går att rita med.
    const snitt = teckensnittStil(run.teckensnitt)
    el.style.fontFamily = snitt.css
    if (snitt.vikt && !run.fet) el.style.fontWeight = String(snitt.vikt)
    if (snitt.kursiv && !run.kursiv) el.style.fontStyle = 'italic'
    // data-teckensnitt bär alltid originalnamnet vidare till modellen, så
    // att en export skriver samma snitt som filen kom med.
    el.dataset.teckensnitt = run.teckensnitt
  }
  if (run.teckenavstand) {
    el.style.letterSpacing = `${run.teckenavstand}pt`
    el.dataset.teckenavstand = String(run.teckenavstand)
  }
  if (run.upphöjd) {
    el.style.verticalAlign = 'super'
    el.style.fontSize = run.storlek ? `${Math.round(run.storlek * skala * 0.62 * 10) / 10}pt` : '0.62em'
    el.dataset.upphöjd = '1'
  } else if (run.nedsänkt) {
    el.style.verticalAlign = 'sub'
    el.style.fontSize = run.storlek ? `${Math.round(run.storlek * skala * 0.62 * 10) / 10}pt` : '0.62em'
    el.dataset.nedsänkt = '1'
  }
  if (run.markering) {
    el.style.background = run.markering
    el.dataset.markering = run.markering
  }
}

// Ett stycke i PPTX (<a:p>) är en egen rad, men alla <a:r> inuti det flyter
// på samma rad. Tidigare lades varje run som ett eget barn i .p-text, som är
// en flex-kolumn — då blev varje run en egen rad, så en mening som byter färg
// mitt i ("… fish farms, co-located with process industry") bröts på fel
// ställe. Nu samlas varje stycke i en egen .p-stycke-ruta och runs ligger
// inline inuti den.
function delaIStycken(runs) {
  const stycken = [[]]
  for (const run of runs ?? []) {
    const delar = String(run.text ?? '').split('\n')
    for (const [index, del] of delar.entries()) {
      if (index) stycken.push([])
      if (del) stycken[stycken.length - 1].push({ ...run, text: del })
    }
  }
  return stycken
}

function läggRuns(element, runs, stycken, krympning) {
  const räknare = []
  const skala = krympning?.skala ?? 1
  if (skala !== 1) element.style.fontSize = `${skala}em`
  for (const [index, styckeRuns] of delaIStycken(runs).entries()) {
    const rad = document.createElement('div')
    rad.className = 'p-stycke'
    const stil = stycken?.[index]
    stilaStycke(rad, stil, räknare, krympning)
    if (styckeRuns[0]?.storlek && (rad.dataset.punkt || stil?.fore || stil?.efter || stil?.radavstand)) {
      rad.style.fontSize = `${styckeRuns[0].storlek * skala}pt`
    }
    for (const run of styckeRuns) {
      const span = document.createElement('span')
      span.textContent = run.text
      stila(span, run, skala)
      rad.append(span)
    }
    // Ett tomt stycke har ingen höjd utan något att rada upp.
    if (!styckeRuns.length) rad.append(document.createElement('br'))
    element.append(rad)
  }
}

export function läsRuns(element) {
  const ut = []

  function läsa(nod, ärvd) {
    if (nod.nodeType === Node.TEXT_NODE) {
      if (nod.data) ut.push({ ...ärvd, text: nod.data })
      return
    }
    if (nod.nodeType !== Node.ELEMENT_NODE) return

    const tag = nod.tagName
    if (tag === 'BR') {
      ut.push({ ...ärvd, text: '\n' })
      return
    }

    const format = { ...ärvd }
    if (tag === 'B' || tag === 'STRONG') format.fet = true
    if (tag === 'I' || tag === 'EM') format.kursiv = true
    if (tag === 'U') format.understruken = true
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') format.genomstruken = true
    if (nod.dataset.fet === '1') format.fet = true
    if (nod.dataset.kursiv === '1') format.kursiv = true
    if (nod.dataset.understruken === '1') format.understruken = true
    if (nod.dataset.genomstruken === '1') format.genomstruken = true
    if (nod.dataset.versaler) format.versaler = nod.dataset.versaler
    if (nod.dataset.farg) format.farg = nod.dataset.farg
    if (nod.dataset.storlek) format.storlek = Number(nod.dataset.storlek)
    if (nod.dataset.teckensnitt) format.teckensnitt = nod.dataset.teckensnitt
    if (nod.dataset.markering) format.markering = nod.dataset.markering
    if (nod.dataset.teckenavstand) format.teckenavstand = Number(nod.dataset.teckenavstand)
    if (nod.dataset.upphöjd === '1') format.upphöjd = true
    if (nod.dataset.nedsänkt === '1') format.nedsänkt = true

    for (const barn of nod.childNodes) läsa(barn, format)
  }

  const stycken = element.querySelectorAll(':scope > .p-stycke')
  if (stycken.length) {
    for (const [index, stycke] of stycken.entries()) {
      if (index) ut.push({ text: '\n' })
      // Ett tomt stycke bär bara sin platshållar-<br>; den är inte en
      // radbrytning i texten och ska inte läsas som en.
      if (stycke.childNodes.length === 1 && stycke.firstChild.tagName === 'BR') continue
      for (const barn of stycke.childNodes) läsa(barn, {})
    }
  } else {
    for (const barn of element.childNodes) läsa(barn, {})
  }
  return ut.some(run => run.versaler) ? ut : normaliseraRuns(ut)
}

function linjeCssStil(stil) {
  if (stil === 'streckad') return 'dashed'
  if (stil === 'punktad') return 'dotted'
  return 'solid'
}

function fyllningCss(fyllning) {
  if (fyllning && typeof fyllning === 'object' && fyllning.typ === 'gradient') {
    return `linear-gradient(${fyllning.vinkel ?? 90}deg, ${fyllning.from}, ${fyllning.to})`
  }
  return fyllning
}

// Frihandslinjen ritas som en SVG-path av punkter lagrade i procent av
// elementets egen ruta (0–1) — samma skalningsmönster som grupp-barnens
// xPct/yPct, så linjen följer med korrekt vid storleksändring.
function frihandPath(punkter) {
  if (!punkter?.length) return ''
  return punkter
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`)
    .join(' ')
}

function ritaFrihand(el, element) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 100 100')
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.classList.add('p-frihand-svg')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', frihandPath(element.punkter))
  path.setAttribute('fill', 'none')
  path.setAttribute('stroke', element.linje?.farg ?? '#202124')
  path.setAttribute('stroke-width', String(element.linje?.bredd ?? 3))
  path.setAttribute('stroke-linecap', 'round')
  path.setAttribute('stroke-linejoin', 'round')
  path.setAttribute('vector-effect', 'non-scaling-stroke')
  if (element.linje?.stil === 'streckad') path.setAttribute('stroke-dasharray', '12 8')
  else if (element.linje?.stil === 'punktad') path.setAttribute('stroke-dasharray', '2 6')
  svg.append(path)
  el.append(svg)
}

// PPTX anger textrutans inre marginal i <a:bodyPr lIns/tIns/rIns/bIns>, med
// 0,1 tum i sidled och 0,05 tum upptill som standard. Utan den hamnar texten
// omkring tio bildpunkter för långt upp och till vänster, och radbrytningarna
// faller på fel ord eftersom rutan ser bredare ut än den är.
function sättInsats(el, insats) {
  if (!insats) return
  el.style.paddingLeft = `${Number(insats.vanster) || 0}px`
  el.style.paddingTop = `${Number(insats.topp) || 0}px`
  el.style.paddingRight = `${Number(insats.hoger) || 0}px`
  el.style.paddingBottom = `${Number(insats.botten) || 0}px`
}

// En kopplingslinje med pilspets, ritad mellan två punkter i formens ruta.
// Ett eget markerId per linje behövs för att pilspetsen ska kunna ärva
// linjens färg; markörer delar annars dokumentets id-rymd.
let markörRäknare = 0

function ritaLutandeLinje(form, element) {
  const ns = 'http://www.w3.org/2000/svg'
  const bredd = Math.max(1, element.linje?.bredd ?? 2)
  const farg = element.linje?.farg ?? '#1a73e8'
  const fran = element.linje.fran
  const till = element.linje.till
  const rutaB = Math.max(1, element.bredd ?? 1)
  const rutaH = Math.max(1, element.hojd ?? 1)

  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', `0 0 ${rutaB} ${rutaH}`)
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.classList.add('p-linje-svg')
  // Måtten sätts inline: duken används av både Presentationer och Rita, och
  // ingen av dem ska behöva samma regel i sin egen stilmall.
  svg.style.width = '100%'
  svg.style.height = '100%'
  svg.style.display = 'block'
  svg.style.overflow = 'visible'

  const spets = Math.max(4, bredd * 3)
  const defs = document.createElementNS(ns, 'defs')
  const märken = {}
  for (const ände of ['start', 'slut']) {
    if (!(ände === 'start' ? element.linje.pilStart : element.linje.pilSlut)) continue
    markörRäknare += 1
    const id = `p-pil-${markörRäknare}`
    märken[ände] = id
    const marker = document.createElementNS(ns, 'marker')
    marker.setAttribute('id', id)
    marker.setAttribute('orient', 'auto')
    marker.setAttribute('markerUnits', 'userSpaceOnUse')
    marker.setAttribute('markerWidth', String(spets))
    marker.setAttribute('markerHeight', String(spets))
    marker.setAttribute('refX', ände === 'start' ? String(spets) : '0')
    marker.setAttribute('refY', String(spets / 2))
    const väg = document.createElementNS(ns, 'path')
    väg.setAttribute('fill', farg)
    väg.setAttribute('d', ände === 'start'
      ? `M${spets},0 L0,${spets / 2} L${spets},${spets} z`
      : `M0,0 L${spets},${spets / 2} L0,${spets} z`)
    marker.append(väg)
    defs.append(marker)
  }
  if (defs.childNodes.length) svg.append(defs)

  const linje = document.createElementNS(ns, 'line')
  linje.setAttribute('x1', String(fran.x * rutaB))
  linje.setAttribute('y1', String(fran.y * rutaH))
  linje.setAttribute('x2', String(till.x * rutaB))
  linje.setAttribute('y2', String(till.y * rutaH))
  linje.setAttribute('stroke', farg)
  linje.setAttribute('stroke-width', String(bredd))
  linje.setAttribute('vector-effect', 'non-scaling-stroke')
  const cssStil = linjeCssStil(element.linje?.stil)
  if (cssStil === 'dashed') linje.setAttribute('stroke-dasharray', '12 8')
  else if (cssStil === 'dotted') linje.setAttribute('stroke-dasharray', '2 6')
  if (märken.start) linje.setAttribute('marker-start', `url(#${märken.start})`)
  if (märken.slut) linje.setAttribute('marker-end', `url(#${märken.slut})`)
  svg.append(linje)
  form.append(svg)
}

function justeringCss(justering) {
  if (justering === 'center') return 'center'
  if (justering === 'hoger') return 'right'
  if (justering === 'justera') return 'justify'
  return 'left'
}

function lodrattCss(lodratt) {
  if (lodratt === 'mitten') return 'center'
  if (lodratt === 'botten') return 'flex-end'
  return 'flex-start'
}

export function läggHandtag(el) {
  for (const handtag of ['nw', 'ne', 'sw', 'se']) {
    const span = document.createElement('span')
    span.className = `p-handtag p-handtag-${handtag}`
    span.dataset.handle = handtag
    el.append(span)
  }
  const rotera = document.createElement('span')
  rotera.className = 'p-handtag p-rotera'
  rotera.dataset.handle = 'rot'
  el.append(rotera)
}

const BILDFORMER = new Map([
  ['ellipse', 'ellipse(50% 50% at center)'],
  ['roundRect', 'inset(0 round 16.67%)'],
  ['diamond', 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)'],
  ['triangle', 'polygon(50% 0, 100% 100%, 0 100%)'],
  ['rtTriangle', 'polygon(0 0, 100% 100%, 0 100%)'],
  ['hexagon', 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)'],
  ['pentagon', 'polygon(50% 0, 100% 38%, 81% 100%, 19% 100%, 0 38%)'],
  ['star5', 'polygon(50% 0, 62% 38%, 100% 38%, 69% 62%, 81% 100%, 50% 76%, 19% 100%, 31% 62%, 0 38%, 38% 38%)'],
  ['parallelogram', 'polygon(25% 0, 100% 0, 75% 100%, 0 100%)'],
  ['trapezoid', 'polygon(25% 0, 75% 0, 100% 100%, 0 100%)'],
])

export function ritaSlide(
  stage,
  slide,
  storlek,
  tema,
  {
    interaktiv = false,
    miniatyr = false,
    valtId = null,
    valda = null,
    påVälj = () => {},
    påÄndra = () => {},
    påRedigera = () => {},
  } = {},
) {
  stage.replaceChildren()
  stage.style.width = `${storlek.bredd}px`
  stage.style.height = `${storlek.hojd}px`
  stage.style.background = slide.bakgrund ?? tema?.farger?.bakgrund ?? '#ffffff'
  stage.style.fontFamily = teckensnittStil(tema?.typsnitt ?? 'Liberation Sans').css || 'sans-serif'
  stage.classList.add('presentation-stage')

  for (const element of slide.element ?? []) {
    const el = document.createElement('div')
    el.className = `p-element p-el-${element.typ}`
    el.dataset.id = element.id
    el.style.left = `${element.x}px`
    el.style.top = `${element.y}px`
    el.style.width = `${element.bredd}px`
    el.style.height = `${element.hojd}px`
    el.style.transform = `rotate(${element.rotation ?? 0}deg)`
    if (element.id === valtId || valda?.has(element.id)) el.classList.add('vald')

    ritaInnehåll(el, element, interaktiv)
    if (interaktiv && element.id === valtId) läggHandtag(el)
    stage.append(el)
  }

  // Samma former, linjer och bilder i grupper som på duken. Enbart
  // objekt på översta nivån kan redigeras direkt.
  function ritaInnehåll(el, element, interaktiv) {
    if (element.typ === 'text') {
      const text = document.createElement('div')
      text.className = 'p-text'
      text.style.justifyContent = lodrattCss(element.lodratt)
      text.style.textAlign = justeringCss(element.justering)
      text.style.color = tema?.farger?.text ?? '#202124'
      sättInsats(text, element.insats)
      läggRuns(text, element.runs, element.stycken, element.krympning)
      el.append(text)

      if (interaktiv) {
        text.addEventListener('dblclick', (händelse) => {
          händelse.stopPropagation()
          påRedigera(element.id, text)
        })
        text.addEventListener('input', () => {
          påÄndra('text', element.id, { runs: läsRuns(text) })
        })
      }
    } else if (element.typ === 'form') {
      const form = document.createElement('div')
      form.className = `p-form p-form-${element.form}`
      if (element.form === 'ellips') {
        form.style.borderRadius = '50%'
      } else if (element.form === 'rundad-rektangel') {
        form.style.borderRadius = '18px'
      }
      form.style.background = fyllningCss(element.fyllning)
      // Shorthand-tilldelningen ovan nollställer implicit background-clip
      // till sitt initial-värde (border-box) som en INLINE-regel, vilket
      // vinner över .p-form:s stilmallsregel oavsett specificitet — måste
      // sättas inline igen här för att en genomskinlig ram (alpha 0) inte
      // ska få bakgrundsfärgen att måla igenom ramens yta.
      form.style.backgroundClip = 'padding-box'
      form.style.border = `${element.linje?.bredd ?? 2}px ${linjeCssStil(element.linje?.stil)} ${element.linje?.farg ?? '#1a73e8'}`
      if (element.skugga) form.style.boxShadow = '0 4px 10px rgb(0 0 0 / 0.25)'

      if (element.form === 'linje' && element.linje?.fran && element.linje?.till) {
        // En importerad kopplingslinje går mellan två hörn i rutan, ofta
        // snett. Den ritas som SVG så att både lutningen och pilspetsens
        // riktning blir rätt.
        form.style.border = '0'
        form.style.background = 'transparent'
        form.style.display = 'block'
        // Pilspetsen sitter i rutans hörn och skulle annars klippas av
        // .p-form:s overflow: hidden.
        form.style.overflow = 'visible'
        ritaLutandeLinje(form, element)
      } else if (element.form === 'linje') {
        const bredd = Math.max(1, element.linje?.bredd ?? 2)
        const cssStil = linjeCssStil(element.linje?.stil)
        const farg = element.linje?.farg ?? '#1a73e8'
        form.style.border = '0'
        form.style.marginTop = 'auto'
        form.style.marginBottom = 'auto'
        form.style.position = 'relative'
        if (cssStil === 'solid') {
          form.style.background = farg
          form.style.height = `${bredd}px`
        } else {
          form.style.background = 'transparent'
          form.style.height = '0px'
          form.style.borderTop = `${bredd}px ${cssStil} ${farg}`
        }

        // Pilspetsar från kopplingslinjer (<p:cxnSp>) — en liten CSS-triangel
        // i respektive ände, samma mönster som resten av filen (rena divar,
        // inget SVG-beroende).
        const läggPilspets = (vidStart) => {
          const storlek = Math.max(6, bredd * 3)
          const pil = document.createElement('div')
          pil.style.position = 'absolute'
          pil.style.top = '50%'
          pil.style.width = '0'
          pil.style.height = '0'
          pil.style.transform = 'translateY(-50%)'
          pil.style.borderTop = `${storlek / 1.6}px solid transparent`
          pil.style.borderBottom = `${storlek / 1.6}px solid transparent`
          if (vidStart) {
            pil.style.left = '0'
            pil.style.borderRight = `${storlek}px solid ${farg}`
          } else {
            pil.style.right = '0'
            pil.style.borderLeft = `${storlek}px solid ${farg}`
          }
          form.append(pil)
        }
        if (element.linje?.pilStart) läggPilspets(true)
        if (element.linje?.pilSlut) läggPilspets(false)
      }

      if ((element.runs ?? []).length) {
        const text = document.createElement('div')
        text.className = 'p-form-text'
        if (element.insats) {
          text.style.padding = '0'
          sättInsats(text, element.insats)
        }
        läggRuns(text, element.runs, element.stycken, element.krympning)
        form.append(text)
      }
      el.append(form)
    } else if (element.typ === 'bild') {
      const bild = document.createElement('img')
      bild.className = 'p-bild'
      bild.src = `/api/drive/objekt/${element.fil}/innehall`
      bild.alt = element.text || ''
      bild.draggable = false
      let ram = el
      if (element.bildform && element.bildform !== 'rect' || element.beskarning) {
        // Klipp själva bilden. Markeringsramen och handtagen ska alltid synas.
        ram = document.createElement('div')
        ram.style.position = 'absolute'
        ram.style.inset = '0'
        ram.style.overflow = 'hidden'
        ram.style.clipPath = BILDFORMER.get(element.bildform) ?? 'none'
        el.append(ram)
      }
      if (element.beskarning) {
        const b = element.beskarning
        const breddKvar = Math.max(0.01, 1 - b.vanster - b.hoger)
        const höjdKvar = Math.max(0.01, 1 - b.topp - b.botten)
        bild.style.position = 'absolute'
        bild.style.width = `${100 / breddKvar}%`
        bild.style.height = `${100 / höjdKvar}%`
        bild.style.left = `${(-b.vanster / breddKvar) * 100}%`
        bild.style.top = `${(-b.topp / höjdKvar) * 100}%`
      }
      ram.append(bild)
    } else if (element.typ === 'tabell') {
      const tabell = document.createElement('table')
      tabell.className = 'p-tabell'
      if (Array.isArray(element.kolumnbredder) && element.kolumnbredder.length) {
        const summa = element.kolumnbredder.reduce((sum, bredd) => sum + bredd, 0) || 1
        const colgroup = document.createElement('colgroup')
        for (const bredd of element.kolumnbredder) {
          const kol = document.createElement('col')
          kol.style.width = `${(bredd / summa) * 100}%`
          colgroup.append(kol)
        }
        tabell.append(colgroup)
      }
      for (const [i, rad] of (element.rader ?? []).entries()) {
        const tr = document.createElement('tr')
        for (const [j, cell] of rad.entries()) {
          const td = document.createElement('td')
          td.textContent = cell.text ?? ''
          if (interaktiv) {
            // Uppdatera bara den redigerade raden. Sparning och sökning ska
            // även få med texten medan cellen fortfarande har fokus.
            td.addEventListener('input', () => {
              const rader = element.rader.slice()
              rader[i] = rader[i].slice()
              rader[i][j] = { text: td.textContent }
              påÄndra('text', element.id, { rader })
            })
            td.addEventListener('dblclick', (händelse) => {
              händelse.stopPropagation()
              td.contentEditable = 'true'
              td.focus()
              const urval = window.getSelection()
              const intervall = document.createRange()
              intervall.selectNodeContents(td)
              intervall.collapse(false)
              urval.removeAllRanges()
              urval.addRange(intervall)
              const påTangent = (händelse) => {
                if (händelse.key !== 'Escape') return
                händelse.preventDefault()
                td.blur()
              }
              td.addEventListener('keydown', påTangent)
              td.addEventListener('blur', () => {
                td.removeEventListener('keydown', påTangent)
                td.contentEditable = 'false'
              }, { once: true })
            })
          }
          tr.append(td)
        }
        tabell.append(tr)
      }
      el.append(tabell)
    } else if (element.typ === 'frihand') {
      ritaFrihand(el, element)
    } else if (element.typ === 'media') {
      if (miniatyr) {
        // Riktiga <video>/<audio>-element är onödiga (och i utskrift trasiga)
        // i små miniatyrer — en platshållare räcker, duken/presentationsläget
        // visar den spelbara versionen.
        const platshållare = document.createElement('div')
        platshållare.className = `p-media-platshallare p-media-${element.media}`
        platshållare.textContent = element.media === 'video' ? '▶ Video' : '♪ Ljud'
        el.append(platshållare)
      } else {
        const media = document.createElement(element.media === 'video' ? 'video' : 'audio')
        media.className = `p-media p-media-${element.media}`
        media.controls = true
        media.src = `/api/drive/objekt/${element.fil}/innehall`
        if (element.media === 'video') media.style.width = '100%'
        el.append(media)
      }
    } else if (element.typ === 'grupp') {
      const grupp = document.createElement('div')
      grupp.className = 'p-grupp'
      for (const barn of element.barn ?? []) {
        const barnEl = document.createElement('div')
        barnEl.className = `p-element p-grupp-barn p-el-${barn.typ}`
        barnEl.style.position = 'absolute'
        barnEl.style.left = `${(barn.xPct ?? 0) * 100}%`
        barnEl.style.top = `${(barn.yPct ?? 0) * 100}%`
        barnEl.style.width = `${(barn.breddPct ?? 1) * 100}%`
        barnEl.style.height = `${(barn.hojdPct ?? 1) * 100}%`
        barnEl.style.transform = `rotate(${barn.rotation ?? 0}deg)`
        ritaInnehåll(barnEl, barn, false)
        grupp.append(barnEl)
      }
      el.append(grupp)
    }
  }

  if (slide.kopplingar?.length || slide.element?.some(el => el.underlag || el.lager)) ritaLager(stage, slide)
  return stage
}

export function skapaDuk({ stage, modell, påVälj, påÄndra }) {
  let valtId = null
  let valda = new Set()
  let redigerarId = null

  function uppdateraValDom() {
    for (const el of stage.querySelectorAll('.p-element[data-id]')) {
      el.classList.toggle('vald', valda.has(el.dataset.id))
    }
    for (const handtag of stage.querySelectorAll('.p-handtag')) handtag.remove()
    if (!valtId) return
    const primär = stage.querySelector(`.p-element[data-id="${CSS.escape(valtId)}"]`)
    if (primär) läggHandtag(primär)
  }

  function rita(index) {
    const data = modell.data()
    const slide = data.slides[index]
    if (!slide) return
    const valt = valtId
    ritaSlide(stage, slide, data.storlek, data.tema, {
      interaktiv: true,
      valtId: valt,
      valda,
      påVälj: (id, händelse) => välj(id, { tillägg: händelse?.shiftKey }),

      påÄndra: (typ, id, ändringar) => {
        modell.uppdateraElement(index, id, ändringar, `text:${id}`)
        påÄndra(typ)
      },
      påRedigera: (id, textElement) => {
        valtId = id
        valda = new Set([id])
        redigerarId = id
        textElement.contentEditable = 'true'
        textElement.focus()
        const urval = window.getSelection()
        const intervall = document.createRange()
        intervall.selectNodeContents(textElement)
        intervall.collapse(false)
        urval.removeAllRanges()
        urval.addRange(intervall)
        const påTangent = (händelse) => {
          if (händelse.key !== 'Escape') return
          händelse.preventDefault()
          textElement.blur()
        }
        textElement.addEventListener('keydown', påTangent)
        textElement.addEventListener('blur', () => {
          textElement.removeEventListener('keydown', påTangent)
          textElement.contentEditable = 'false'
          redigerarId = null
        }, { once: true })
        påVälj(id)
      },
    })
  }

  function välj(id, { tillägg = false } = {}) {
    if (!id) {
      avmarkera()
      return
    }
    if (tillägg) {
      if (valda.has(id)) valda.delete(id)
      else valda.add(id)
      valtId = valda.has(id) ? id : [...valda].at(-1) ?? null
    } else {
      valda = new Set([id])
      valtId = id
    }
    uppdateraValDom()
    påVälj(valtId)
  }

  function väljFlera(ids) {
    valda = new Set(ids)
    valtId = ids.at(-1) ?? null
    uppdateraValDom()
    påVälj(valtId)
  }

  function avmarkera() {
    valtId = null
    valda = new Set()
    uppdateraValDom()
    påVälj(null)
  }

  function flyttaElement(id, x, y) {
    const el = stage.querySelector(`.p-element[data-id="${CSS.escape(id)}"]`)
    if (!el) return
    el.style.left = `${x}px`
    el.style.top = `${y}px`
  }

  function ändraStorlek(id, x, y, bredd, hojd, rotation = null) {
    const el = stage.querySelector(`.p-element[data-id="${CSS.escape(id)}"]`)
    if (!el) return
    el.style.left = `${x}px`
    el.style.top = `${y}px`
    el.style.width = `${bredd}px`
    el.style.height = `${hojd}px`
    if (rotation !== null) el.style.transform = `rotate(${rotation}deg)`
  }

  function börjaRedigera(id) {
    const el = stage.querySelector(`.p-element[data-id="${CSS.escape(id)}"] .p-text`)
    if (!el) return
    el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  }

  function element(id) {
    return stage.querySelector(`.p-element[data-id="${CSS.escape(id)}"]`)
  }

  return {
    rita,
    välj,
    väljFlera,
    avmarkera,
    flyttaElement,
    ändraStorlek,
    börjaRedigera,
    element,
    valtId: () => valtId,
    redigerarId: () => redigerarId,
    valda: () => [...valda],
  }
}
