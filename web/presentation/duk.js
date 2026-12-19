// Duken: renderar en bild och kopplar redigering till modellen. Samma
// renderare används av redigeraren, miniatyrerna och presentationsläget.

import { normaliseraRuns } from '../dokument/modell.js'

function stila(el, run) {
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
    el.style.fontSize = `${run.storlek}pt`
    el.dataset.storlek = String(run.storlek)
  }
  if (run.teckensnitt) {
    el.style.fontFamily = `${run.teckensnitt}, sans-serif`
    el.dataset.teckensnitt = run.teckensnitt
  }
}

function läggRuns(element, runs) {
  for (const run of runs ?? []) {
    const span = document.createElement('span')
    span.textContent = run.text
    stila(span, run)
    element.append(span)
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
    if (nod.dataset.farg) format.farg = nod.dataset.farg
    if (nod.dataset.storlek) format.storlek = Number(nod.dataset.storlek)
    if (nod.dataset.teckensnitt) format.teckensnitt = nod.dataset.teckensnitt
    if (nod.dataset.markering) format.markering = nod.dataset.markering

    for (const barn of nod.childNodes) läsa(barn, format)
  }

  for (const barn of element.childNodes) läsa(barn, {})
  return normaliseraRuns(ut)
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

// Icke-interaktiv rendering av ett barn-element inuti en grupp. Grupper
// redigeras genom att avgrupperas — barnen är bara synliga, inte
// klickbara/redigerbara var för sig, så detta är avsiktligt en enklare
// variant av huvudslingan i ritaSlide.
function ritaGruppBarn(el, barn) {
  if (barn.typ === 'text') {
    const text = document.createElement('div')
    text.className = 'p-text'
    text.style.justifyContent = lodrattCss(barn.lodratt)
    text.style.textAlign = justeringCss(barn.justering)
    läggRuns(text, barn.runs)
    el.append(text)
  } else if (barn.typ === 'form') {
    const form = document.createElement('div')
    form.className = `p-form p-form-${barn.form}`
    if (barn.form === 'ellips') form.style.borderRadius = '50%'
    else if (barn.form === 'rundad-rektangel') form.style.borderRadius = '18px'
    form.style.background = fyllningCss(barn.fyllning)
    form.style.border = `${barn.linje?.bredd ?? 2}px ${linjeCssStil(barn.linje?.stil)} ${barn.linje?.farg ?? '#1a73e8'}`
    if (barn.skugga) form.style.boxShadow = '0 4px 10px rgb(0 0 0 / 0.25)'
    if ((barn.runs ?? []).length) {
      const text = document.createElement('div')
      text.className = 'p-form-text'
      läggRuns(text, barn.runs)
      form.append(text)
    }
    el.append(form)
  } else if (barn.typ === 'bild') {
    const bild = document.createElement('img')
    bild.className = 'p-bild'
    bild.src = `/api/drive/objekt/${barn.fil}/innehall`
    bild.alt = barn.text || ''
    bild.draggable = false
    el.append(bild)
  } else if (barn.typ === 'tabell') {
    const tabell = document.createElement('table')
    tabell.className = 'p-tabell'
    for (const rad of barn.rader ?? []) {
      const tr = document.createElement('tr')
      for (const cell of rad) {
        const td = document.createElement('td')
        td.textContent = cell.text ?? ''
        tr.append(td)
      }
      tabell.append(tr)
    }
    el.append(tabell)
  }
}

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
  stage.style.fontFamily = `${tema?.typsnitt ?? 'Liberation Sans'}, sans-serif`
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

    if (element.typ === 'text') {
      const text = document.createElement('div')
      text.className = 'p-text'
      text.style.justifyContent = lodrattCss(element.lodratt)
      text.style.textAlign = justeringCss(element.justering)
      text.style.color = tema?.farger?.text ?? '#202124'
      läggRuns(text, element.runs)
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

      if (element.form === 'linje') {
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
        läggRuns(text, element.runs)
        form.append(text)
      }
      el.append(form)
    } else if (element.typ === 'bild') {
      const bild = document.createElement('img')
      bild.className = 'p-bild'
      bild.src = `/api/drive/objekt/${element.fil}/innehall`
      bild.alt = element.text || ''
      bild.draggable = false
      if (element.beskarning) {
        const b = element.beskarning
        const breddKvar = Math.max(0.01, 1 - b.vanster - b.hoger)
        const höjdKvar = Math.max(0.01, 1 - b.topp - b.botten)
        el.style.overflow = 'hidden'
        bild.style.position = 'absolute'
        bild.style.width = `${100 / breddKvar}%`
        bild.style.height = `${100 / höjdKvar}%`
        bild.style.left = `${(-b.vanster / breddKvar) * 100}%`
        bild.style.top = `${(-b.topp / höjdKvar) * 100}%`
      }
      el.append(bild)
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
      for (const rad of element.rader ?? []) {
        const tr = document.createElement('tr')
        for (const cell of rad) {
          const td = document.createElement('td')
          td.textContent = cell.text ?? ''
          if (interaktiv) {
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
                const rader = [...tabell.querySelectorAll('tr')].map((radNod) =>
                  [...radNod.querySelectorAll('td')].map((cellNod) => ({ text: cellNod.textContent })),
                )
                påÄndra('tabell', element.id, { rader })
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
        ritaGruppBarn(barnEl, barn)
        grupp.append(barnEl)
      }
      el.append(grupp)
    }

    if (interaktiv) {
      if (element.id === valtId) läggHandtag(el)
    }

    stage.append(el)
  }

  return stage
}

export function skapaDuk({ stage, modell, påVälj, påÄndra }) {
  let valtId = null
  let valda = new Set()
  let redigerarId = null

  function uppdateraValDom() {
    for (const el of stage.querySelectorAll('.p-element')) el.classList.remove('vald')
    for (const handtag of stage.querySelectorAll('.p-handtag')) handtag.remove()
    for (const id of valda) {
      const el = stage.querySelector(`.p-element[data-id="${CSS.escape(id)}"]`)
      if (el) el.classList.add('vald')
    }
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
