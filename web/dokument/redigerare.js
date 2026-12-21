// Redigeraren: en contenteditable per stycke, rubrik eller listpunkt. Modellen
// är sanningen; DOM:en byggs bara av egna noder och läses tillbaka efter varje
// ändring. Strukturella ändringar (Enter, klistra in, backspace) renderar om.

import { normaliseraRuns } from './modell.js'
import { teckensnittskedja } from './typsnitt.js'

const BLOCK_TAGGAR = new Set(['DIV', 'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE'])

// Word mäter raden ur typsnittets egna mått, CSS ur teckengraden. Faktorn är
// typsnittets radhöjd delad med graden: ett radavstånd på 115 % blir alltså
// 1,15 × faktorn i CSS. Utan den blir ett importerat dokument några rader
// för långt per sida.
const RADFAKTOR = { Arial: 1.145, Tahoma: 1.206, Calibri: 1.2207 }

function kopia(varde) {
  return structuredClone(varde)
}

function textLängd(element) {
  return element.textContent.length
}

function punktVidOffset(element, offset) {
  const vandrare = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let kvar = Math.max(0, offset)
  let nod
  while ((nod = vandrare.nextNode())) {
    if (nod.parentElement.dataset.fotnot !== undefined && kvar <= nod.data.length) {
      const el = nod.parentElement
      return { nod: el.parentNode, offset: [...el.parentNode.childNodes].indexOf(el) + kvar }
    }
    if (kvar <= nod.data.length) return { nod, offset: kvar }
    kvar -= nod.data.length
  }
  return { nod: element, offset: 0 }
}

function sättCaret(element, offset) {
  const punkt = punktVidOffset(element, offset)
  const urval = window.getSelection()
  const intervall = document.createRange()
  try {
    intervall.setStart(punkt.nod, punkt.offset)
    intervall.collapse(true)
    urval.removeAllRanges()
    urval.addRange(intervall)
  } catch {
    // Tomt block eller en nod som inte längre finns.
  }
  element.focus()
}

function offsetInom(element, container, offset) {
  if (!element.contains(container)) return 0
  const intervall = document.createRange()
  intervall.selectNodeContents(element)
  try {
    intervall.setEnd(container, offset)
  } catch {
    return 0
  }
  return intervall.toString().length
}

function stila(el, run) {
  if (run.fet) {
    el.style.fontWeight = '700'
    el.dataset.fet = '1'
  }
  if (run.kursiv) {
    el.style.fontStyle = 'italic'
    el.dataset.kursiv = '1'
  }
  const dekor = []
  if (run.understruken) dekor.push('underline')
  if (run.genomstruken) dekor.push('line-through')
  if (dekor.length) el.style.textDecoration = dekor.join(' ')
  if (run.understruken) el.dataset.understruken = '1'
  if (run.genomstruken) el.dataset.genomstruken = '1'
  if (run.upphöjd) {
    el.style.verticalAlign = 'super'
    el.style.fontSize = 'smaller'
    el.dataset.upphöjd = '1'
  } else if (run.nedsänkt) {
    el.style.verticalAlign = 'sub'
    el.style.fontSize = 'smaller'
    el.dataset.nedsänkt = '1'
  }
  if (run.farg) {
    el.style.color = run.farg
    el.dataset.farg = run.farg
  }
  if (run.markering) {
    el.style.backgroundColor = run.markering
    el.dataset.markering = run.markering
    el.classList.add(ytklass(run.markering))
  }
  if (run.storlek) {
    el.style.fontSize = `${run.storlek}pt`
    el.dataset.storlek = String(run.storlek)
  }
  if (run.teckensnitt) {
    el.style.fontFamily = teckensnittskedja(run.teckensnitt)
    el.dataset.teckensnitt = run.teckensnitt
  }
}

// Styckeluft ur Word (w:spacing before/after). Värdena är punkter och
// sätts som marginaler, så sidbrytningen räknar in dem.
function sättLuft(element, block) {
  if (Number(block.luftFore) > 0) element.style.marginTop = `${block.luftFore}pt`
  if (Number(block.luftEfter) > 0) element.style.marginBottom = `${block.luftEfter}pt`
  if (block.bakgrund) {
    element.style.backgroundColor = block.bakgrund
    element.dataset.bakgrund = block.bakgrund
    element.classList.add(ytklass(block.bakgrund))
    if (block.helbredd) element.classList.add('dok-helbredd')
  }
}

function läggRuns(element, runs) {
  for (const run of runs ?? []) {
    const el = run.lank ? document.createElement('a') : document.createElement('span')
    if (run.lank) {
      el.href = run.lank.href
      el.target = '_blank'
      el.rel = 'noopener noreferrer'
    }
    el.textContent = run.text
    if (run.fotnot) {
      el.dataset.fotnot = run.fotnot
      if (run.slutnot) el.dataset.slutnot = '1'
      el.contentEditable = 'false'
      el.title = run.fotnot
    }
    if (run.sidnummer) {
      // Platshållare för Words PAGE/NUMPAGES. Utskriften byter texten mot
      // sidans eget nummer; på skärmen står dokumentets första sida.
      el.dataset.sidnummer = run.sidnummer
      el.contentEditable = 'false'
      el.title = run.sidnummer === 'antal' ? 'Antal sidor' : 'Sidnummer'
    }
    stila(el, run)
    element.append(el)
  }
}

// En mall laddar inga bilder eller andra resurser från urklippet.
// Bara text, godkända länkar och utvalda format förs över till modellen.
function läsUrklipp(html) {
  if (!html || html.length > 1_000_000) return null
  const mall = document.createElement('template')
  // Lägg format i ett dataattribut så webbläsaren aldrig tillämpar
  // urklippets CSS. Läs bara ut textformat nedan.
  mall.innerHTML = html.replace(/<[a-z][^>]*>/gi, (tagg) =>
    tagg.replace(/(\s)style\s*=/gi, '$1data-urklippsstil='))
  mall.content.querySelectorAll('script,style,noscript,svg,iframe,object,template,[hidden]').forEach((el) => el.remove())
  const rader = [[]]
  let längd = 0
  for (const run of läsRuns(mall.content, true)) {
    längd += run.text.length
    if (längd > 200_000) return null
    const delar = run.text.split('\n')
    for (const [i, text] of delar.entries()) {
      if (i) rader.push([])
      if (text) rader.at(-1).push({ ...run, text })
      if (rader.at(-1).length > 10000) return null
    }
  }
  return längd ? rader : null
}

function läsRuns(element, externt = false) {
  const ut = []

  function läsa(nod, ärvd) {
    if (nod.nodeType === Node.TEXT_NODE) {
      const text = externt ? nod.data.replace(/[\t\r\n ]+/g, ' ') : nod.data
      if (externt && text === ' ' && /[\r\n]/.test(nod.data)) return
      if (text) ut.push({ ...ärvd, text })
      return
    }
    if (nod.nodeType !== Node.ELEMENT_NODE) return

    // Det icke-redigerbara rubriknummer-prefixet (från DOCX-importens
    // flernivånumrering) är bara en visuell markering — det ska aldrig
    // läsas tillbaka som del av rubrikens egen text.
    if (!externt && nod.classList?.contains('dok-rubrik-nummer')) return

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
    if (tag === 'SUP') format.upphöjd = true
    if (tag === 'SUB') format.nedsänkt = true
    if (tag === 'A') {
      const href = nod.getAttribute('href')
      if (href && href.length <= 2048 && /^(https?:\/\/|mailto:)/i.test(href) && URL.canParse(href)) {
        format.lank = { href }
      }
    }

    if (externt) {
      const stil = document.createElement('span').style
      stil.cssText = nod.dataset.urklippsstil ?? ''
      if (stil.fontWeight) format.fet = stil.fontWeight === 'bold' || Number(stil.fontWeight) >= 600
      if (stil.fontStyle) format.kursiv = stil.fontStyle === 'italic'
      if (stil.textDecorationLine?.includes('underline')) format.understruken = true
      if (stil.textDecorationLine?.includes('line-through')) format.genomstruken = true
    } else {
      if (nod.dataset.fotnot) {
        ut.push({ text: '*', fotnot: nod.dataset.fotnot, ...(nod.dataset.slutnot ? { slutnot: true } : {}) })
        return
      }
      if (nod.dataset.sidnummer) {
        ut.push({ text: '1', sidnummer: nod.dataset.sidnummer })
        return
      }
      if (nod.dataset.fet === '1') format.fet = true
      if (nod.dataset.kursiv === '1') format.kursiv = true
      if (nod.dataset.understruken === '1') format.understruken = true
      if (nod.dataset.genomstruken === '1') format.genomstruken = true
      if (nod.dataset.upphöjd === '1') format.upphöjd = true
      if (nod.dataset.nedsänkt === '1') format.nedsänkt = true
      if (nod.dataset.farg) format.farg = nod.dataset.farg
      if (nod.dataset.markering) format.markering = nod.dataset.markering
      if (nod.dataset.storlek) format.storlek = Number(nod.dataset.storlek)
      if (nod.dataset.teckensnitt) format.teckensnitt = nod.dataset.teckensnitt
    }

    for (const barn of nod.childNodes) läsa(barn, format)
    if (externt && nod.nextElementSibling) {
      if (tag === 'TH' || tag === 'TD') ut.push({ text: '\t' })
      if (tag === 'TR' || tag === 'THEAD' || tag === 'TBODY') ut.push({ text: '\n' })
    }
    if (BLOCK_TAGGAR.has(tag) && nod.nextSibling) ut.push({ ...format, text: '\n' })
  }

  for (const barn of element.childNodes) läsa(barn, {})
  return normaliseraRuns(ut)
}

// Varje rad i sidhuvudet/sidfoten är ett eget block med egen justering och
// egen bakgrund (Words färgade band). Raderna läses tillbaka per rad så att
// de egenskaperna överlever en redigering.
function läsHuvudRader(element) {
  const rader = []
  const noder = [...element.querySelectorAll(':scope > [data-huvudrad]')]
  for (const nod of noder.length ? noder : [element]) {
    const delar = [[]]
    for (const run of läsRuns(nod)) {
      for (const [index, text] of String(run.text ?? '').split('\n').entries()) {
        if (index) delar.push([])
        if (text) delar[delar.length - 1].push({ ...run, text })
      }
    }
    for (const runs of delar) {
      rader.push({
        typ: 'stycke',
        stil: 'Normal',
        justering: nod.dataset.justering ?? 'vanster',
        ...(nod.dataset.bakgrund ? { bakgrund: nod.dataset.bakgrund } : {}),
        ...(nod.classList.contains('dok-helbredd') ? { helbredd: true } : {}),
        runs: normaliseraRuns(runs),
      })
    }
  }
  return rader.length ? rader : [{ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [] }]
}

function cssJustering(justering) {
  if (justering === 'center') return 'center'
  if (justering === 'hoger') return 'right'
  if (justering === 'justera') return 'justify'
  return 'left'
}

// Text utan egen färg på en överstrykning eller färgad cell får bläck som
// syns mot just den ytan. Annars blir ljus text på gul överstrykning oläslig
// i mörkt läge, och mörk text på mörk yta oläslig i ljust.
export function ytklass(färg) {
  const tal = String(färg).match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i)
    ?.slice(1).map((hex) => parseInt(hex, 16)) ??
    String(färg).match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [255, 255, 255]
  const [r, g, b] = tal.map((värde) => {
    const c = värde / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const ljushet = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return ljushet > 0.18 ? 'dok-ljus-yta' : 'dok-mork-yta'
}

export function skapaRedigerare({ rot, sidhuvud, sidfot, modell, påÄndring = () => {} }) {
  const redigerbara = []
  let komponerar = false
  let senasteFokus = null
  let senasteUrval = []
  let senasteCaret = null

  function hitta(blockIndex, punktIndex = null, cell = null) {
    return redigerbara.find(
      (post) =>
        post.blockIndex === blockIndex &&
        (post.punktIndex ?? null) === (punktIndex ?? null) &&
        (post.cell?.rad ?? null) === (cell?.rad ?? null) &&
        (post.cell?.kol ?? null) === (cell?.kol ?? null),
    )
  }

  function närmasteRedigerbar(nod) {
    const el = nod?.nodeType === 1 ? nod : nod?.parentElement
    const funnen = el?.closest?.('[contenteditable="true"]')
    if (!funnen) return null
    return redigerbara.find((post) => post.el === funnen) ?? null
  }

  function registrera(el, blockIndex, punktIndex, cell = null) {
    const post = { el, blockIndex, punktIndex, cell }
    redigerbara.push(post)
    el.addEventListener('focus', () => {
      senasteFokus = post
    })
    el.addEventListener('input', påInput)
    el.addEventListener('keydown', påKeydown)
    el.addEventListener('paste', påPaste)
    el.addEventListener('compositionstart', () => {
      komponerar = true
    })
    el.addEventListener('compositionend', () => {
      komponerar = false
      synkaElement(el)
    })
  }

  function läsBlock(info) {
    const data = modell.data()
    const block = data.block[info.blockIndex]
    if (!block) return null

    if (info.cell) {
      const ny = kopia(block)
      const cell = ny.rader?.[info.cell.rad]?.[info.cell.kol]
      if (!cell) return null
      // Textredigering får inte ersätta cellens inbäddade bilder.
      const bilder = cell.block.filter(del => del.typ === 'bild')
      cell.block = [...bilder, {
        typ: 'stycke',
        stil: 'Normal',
        justering: 'vanster',
        runs: läsRuns(info.el),
      }]
      return ny
    }

    if (block.typ === 'lista') {
      const wrapper = info.el.closest('.dok-lista-block')
      if (!wrapper) return null
      const punkter = [...wrapper.querySelectorAll('li[contenteditable="true"]')].map((li, punktIndex) => ({
        niva: Number(li.dataset.niva ?? 0),
        ...(block.punkter?.[punktIndex]?.bockad ? { bockad: true } : {}),
        runs: läsRuns(li),
      }))
      return { ...kopia(block), punkter }
    }

    return { ...kopia(block), runs: läsRuns(info.el) }
  }

  function synkaElement(el) {
    const info = närmasteRedigerbar(el)
    if (!info) return
    const block = läsBlock(info)
    if (!block) return
    const cellNyckel = info.cell ? `:${info.cell.rad}:${info.cell.kol}` : ''
    modell.sättBlock(
      info.blockIndex,
      block,
      `text:${info.blockIndex}:${info.punktIndex ?? ''}${cellNyckel}`,
    )
    if (notankare.some((el) => !el.isConnected)) ritaNoter()
    const delar = urval()
    senasteUrval = delar.length ? delar : []
    påÄndring('text', delar)
  }

  function påInput(händelse) {
    if (komponerar) return
    const el = händelse.currentTarget
    // Chrome lägger in en platshållare när sista tecknet raderas.
    // Den får inte sparas som en extra rad eller dölja tomradens grad.
    if (händelse.inputType?.startsWith('delete') && el.childNodes.length === 1 && el.firstChild.nodeName === 'BR') {
      el.replaceChildren()
    }
    synkaElement(el)
  }

  function påPaste(händelse) {
    händelse.preventDefault()
    const data = händelse.clipboardData ?? window.clipboardData
    const info = närmasteRedigerbar(händelse.target)
    if (!info) return
    const rader = läsUrklipp(data?.getData('text/html'))
    const text = (data?.getData('text/plain') || rader?.flat().map((run) => run.text).join('') || '')
      .replace(/\r\n?/g, '\n')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .slice(0, 200_000)
    if (!text && !rader) return

    if (info.cell) {
      document.execCommand('insertText', false, text.replace(/\n/g, ' '))
      return
    }

    const sel = window.getSelection()
    const intervall = sel?.rangeCount ? sel.getRangeAt(0) : null
    if (!intervall) return

    // En markering över flera stycken tas bort först; texten hamnar där
    // markeringen började.
    const delar = urval()
    const flera = new Set(delar.map((del) => `${del.blockIndex}:${del.punktIndex ?? ''}`)).size > 1
    if (flera) {
      const plats = modell.raderaUrval(delar)
      if (!plats) return
      const fokus = modell.infogaText(plats.blockIndex, plats.punktIndex, plats.offset, rader ?? text)
      rita()
      if (fokus) fokusera(fokus.blockIndex, fokus.punktIndex, fokus.offset)
      påÄndring('struktur', urval())
      return
    }

    const start = offsetInom(info.el, intervall.startContainer, intervall.startOffset)
    const slut = Math.max(start, offsetInom(info.el, intervall.endContainer, intervall.endOffset))

    // Modellen ersätter bara de markerade tecknen. Formatering och länkar i
    // resten av stycket ligger kvar, och inklistringen blir ett ångra-steg.
    const fokus = modell.infogaText(info.blockIndex, info.punktIndex, start, rader ?? text, slut)
    rita()
    if (fokus) fokusera(fokus.blockIndex, fokus.punktIndex, fokus.offset)
    påÄndring('struktur', urval())
  }

  function påKeydown(händelse) {
    const info = närmasteRedigerbar(händelse.target)
    if (!info) return
    const urvalNu = window.getSelection()
    if (!urvalNu || urvalNu.rangeCount === 0) return
    const intervall = urvalNu.getRangeAt(0)
    const start = offsetInom(info.el, intervall.startContainer, intervall.startOffset)

    if (info.cell) {
      if (händelse.key === 'Enter') {
        händelse.preventDefault()
        document.execCommand('insertLineBreak')
        return
      }
      if (händelse.key === 'Tab') {
        händelse.preventDefault()
        const index = redigerbara.indexOf(info)
        const steg = händelse.shiftKey ? -1 : 1
        // Tab håller sig inom tabellen. I sista cellen läggs en ny rad
        // till, så att en tabell kan fyllas i utan att lämna tangentbordet.
        const granne = redigerbara[index + steg]
        if (granne?.cell && granne.blockIndex === info.blockIndex) {
          fokusera(granne.blockIndex, granne.punktIndex, 0, granne.cell)
        } else if (steg === 1) {
          modell.infogaTabellRad(info.blockIndex, info.cell.rad, false)
          rita()
          fokusera(info.blockIndex, null, 0, { rad: info.cell.rad + 1, kol: 0 })
          påÄndring('struktur', urval())
        }
        return
      }
      if (händelse.key === 'Backspace' && urvalNu.isCollapsed && start === 0) {
        händelse.preventDefault()
      }
      return
    }

    if (händelse.key === 'Enter' && !händelse.shiftKey && !händelse.altKey) {
      händelse.preventDefault()
      const fokus = modell.delaVid(info.blockIndex, info.punktIndex, start)
      rita()
      if (fokus) fokusera(fokus.blockIndex, fokus.punktIndex, fokus.offset)
      påÄndring('struktur', urval())
      return
    }

    if (händelse.key === 'Tab' && info.punktIndex !== null) {
      händelse.preventDefault()
      modell.ändraPunktNivå(info.blockIndex, info.punktIndex, händelse.shiftKey ? -1 : 1)
      rita()
      fokusera(info.blockIndex, info.punktIndex, start)
      påÄndring('struktur', urval())
      return
    }

    if (!urvalNu.isCollapsed && (händelse.key === 'Backspace' || händelse.key === 'Delete')) {
      const delar = urval()
      const unika = new Set(delar.map((del) =>
        `${del.blockIndex}:${del.punktIndex ?? ''}:` +
        `${del.cell ? `${del.cell.rad}:${del.cell.kol}` : ''}`))
      if (unika.size > 1) {
        const fokus = modell.raderaUrval(delar)
        if (fokus) {
          händelse.preventDefault()
          rita()
          fokusera(fokus.blockIndex, fokus.punktIndex, fokus.offset)
          påÄndring('struktur', [])
        }
        return
      }
    }

    if (händelse.key === 'Backspace' && urvalNu.isCollapsed && start === 0) {
      const fokus = modell.slåIHopFöregående(info.blockIndex, info.punktIndex, 0)
      if (fokus) {
        händelse.preventDefault()
        rita()
        fokusera(fokus.blockIndex, fokus.punktIndex, fokus.offset)
        påÄndring('struktur', urval())
      }
      return
    }

    const index = redigerbara.indexOf(info)
    if (händelse.key === 'ArrowUp' && start === 0 && index > 0) {
      händelse.preventDefault()
      const förra = redigerbara[index - 1]
      fokusera(förra.blockIndex, förra.punktIndex, textLängd(förra.el))
      return
    }
    if (händelse.key === 'ArrowDown' && start === textLängd(info.el) && index < redigerbara.length - 1) {
      händelse.preventDefault()
      const nästa = redigerbara[index + 1]
      fokusera(nästa.blockIndex, nästa.punktIndex, 0)
    }
  }

  function urval() {
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return []
    const intervall = sel.getRangeAt(0)
    const start = närmasteRedigerbar(intervall.startContainer)
    const slut = närmasteRedigerbar(intervall.endContainer)
    if (!start || !slut) return []

    const startIndex = redigerbara.indexOf(start)
    const slutIndex = redigerbara.indexOf(slut)
    if (startIndex < 0 || slutIndex < 0) return []

    const från = Math.min(startIndex, slutIndex)
    const till = Math.max(startIndex, slutIndex)
    const ut = []

    for (let i = från; i <= till; i += 1) {
      const post = redigerbara[i]
      const frånOffset = i === startIndex
        ? offsetInom(post.el, intervall.startContainer, intervall.startOffset)
        : 0
      const tillOffset = i === slutIndex
        ? offsetInom(post.el, intervall.endContainer, intervall.endOffset)
        : textLängd(post.el)
      if (tillOffset > frånOffset) {
        ut.push({
          blockIndex: post.blockIndex,
          punktIndex: post.punktIndex,
          cell: post.cell ?? null,
          start: frånOffset,
          slut: tillOffset,
        })
      }
    }
    return ut
  }

  function formateringVidUrval() {
    const delar = urval()
    if (!delar.length) return {}
    const del = delar[0]
    const runs = modell.hämtaRuns(del.blockIndex, del.punktIndex, del.cell) ?? []
    let position = 0
    for (const run of runs) {
      const slut = position + run.text.length
      if (del.start < slut) {
        return {
          fet: run.fet === true,
          kursiv: run.kursiv === true,
          understruken: run.understruken === true,
          genomstruken: run.genomstruken === true,
          farg: run.farg ?? null,
          markering: run.markering ?? null,
          storlek: run.storlek ?? null,
          teckensnitt: run.teckensnitt ?? null,
        }
      }
      position = slut
    }
    return {}
  }

  function aktuell() {
    const delar = urval()
    if (delar.length) return delar[0]
    const el = document.activeElement?.closest?.('[contenteditable="true"]')
    const post = redigerbara.find((kandidat) => kandidat.el === el) ?? senasteFokus
    if (!post) return null
    // Hamnar menykommandon (t.ex. specialtecken, datum) på samma block som
    // den senast kända markörpositionen, används den - annars sist i blocket
    // (ett rimligare standardval än alltid först).
    const offset = senasteCaret?.post === post ? senasteCaret.offset : textLängd(post.el)
    return {
      blockIndex: post.blockIndex,
      punktIndex: post.punktIndex,
      cell: post.cell ?? null,
      start: offset,
      slut: offset,
    }
  }

  function fokusera(blockIndex, punktIndex = null, offset = 0, cell = null) {
    const post = hitta(blockIndex, punktIndex, cell)
    if (!post) return false
    post.el.focus()
    sättCaret(post.el, offset)
    return true
  }

  function återställUrval(start, slut = start) {
    const startPost = hitta(start.blockIndex, start.punktIndex, start.cell)
    const slutPost = hitta(slut.blockIndex, slut.punktIndex, slut.cell)
    if (!startPost || !slutPost) return
    const startPunkt = punktVidOffset(startPost.el, start.start ?? start.slut)
    const slutPunkt = punktVidOffset(slutPost.el, slut.slut ?? slut.start)
    const intervall = document.createRange()
    try {
      intervall.setStart(startPunkt.nod, startPunkt.offset)
      intervall.setEnd(slutPunkt.nod, slutPunkt.offset)
      const sel = window.getSelection()
      sel.removeAllRanges()
      sel.addRange(intervall)
    } catch {
      // Urvalet kan ha fallit bort vid en strukturell ändring.
    }
  }

  function ritaHuvud(element, fält, blocks) {
    if (!element) return
    element.replaceChildren()
    element.contentEditable = 'true'
    const lista = Array.isArray(blocks) && blocks.length
      ? blocks
      : [{ typ: 'stycke', stil: 'Normal', justering: 'vanster', runs: [] }]
    for (const block of lista) {
      const rad = document.createElement('div')
      rad.dataset.huvudrad = ''
      rad.dataset.justering = block.justering ?? 'vanster'
      rad.style.textAlign = cssJustering(block.justering)
      sättLuft(rad, block)
      läggRuns(rad, block.runs ?? [])
      element.append(rad)
    }
    element.classList.toggle('tom', !element.textContent)
    element.dataset.fält = fält
  }

  function kopplaHuvud(element, fält) {
    if (!element) return
    element.addEventListener('input', () => {
      modell.sättHuvudBlock(fält, läsHuvudRader(element))
      element.classList.toggle('tom', !element.textContent)
      påÄndring('text', [])
    })
    element.addEventListener('paste', (händelse) => {
      händelse.preventDefault()
      const text = String(händelse.clipboardData?.getData('text/plain') ?? '')
        .replace(/\r\n?/g, ' ')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      document.execCommand('insertText', false, text)
    })
  }

  function ritaBlock(block, index, data) {
    if (block.typ === 'stycke' || block.typ === 'rubrik') {
      const el = document.createElement('div')
      el.contentEditable = 'true'
      el.spellcheck = true
      el.dataset.block = String(index)
      if (block.hallIhopMedNasta ?? block.typ === 'rubrik') el.dataset.hallIhop = '1'
      if (block.skyddaEnstakaRader === false) el.dataset.ensamRad = '1'
      el.className = block.typ === 'rubrik' ? `dok-rubrik dok-rubrik-${block.niva}` : 'dok-stycke'
      el.style.textAlign = cssJustering(block.justering)
      if (block.radavstand) el.style.lineHeight = String(block.radavstand)
      if (block.indrag) el.style.paddingLeft = `${block.indrag}px`
      sättLuft(el, block)

      const stil = block.typ === 'rubrik'
        ? data.stilar?.[`Rubrik${block.niva}`] ?? data.stilar?.Normal
        : data.stilar?.[block.stil] ?? data.stilar?.Normal
      if (stil) {
        if (stil.teckensnitt) el.style.fontFamily = teckensnittskedja(stil.teckensnitt)
        if (stil.storlek) el.style.fontSize = `${stil.storlek}pt`
        if (stil.fet) el.style.fontWeight = '700'
        if (stil.kursiv) el.style.fontStyle = 'italic'
        if (stil.understruken) el.style.textDecoration = 'underline'
        if (stil.farg) el.style.color = stil.farg
      }

      // Word utgår från en enkel rad i typsnittet, CSS från graden.
      // Vid 11 pt och 115 % motsvarar Tahoma ungefär 15,25 pt per rad.
      // Arial ligger nära 14,5 pt. Omräkningen gäller när hela stycket
      // delar snitt och styckets egen grad inte står kvar i radboxen:
      // antingen för att ingen rad bär egen grad, eller för att raderna
      // bär både eget snitt och egen gemensam grad. Mätt mot förlagan:
      // med omräkning också vid avvikande grad i samma snitt blev
      // sidbrytningen sämre.
      // Också enkelt radavstånd kommer ur snittets radhöjd: Words "single"
      // är en rad hög i snittet, inte en teckengrad hög.
      if (data.sida?.docxLayout && block.radavstand >= 1) {
        const text = block.runs?.filter(run => run.text?.trim() && !run.upphöjd && !run.nedsänkt)
        const snitt = text?.[0]?.teckensnitt || stil?.teckensnitt
        const grad = text?.[0]?.storlek
        const egetSnitt = Boolean(text?.[0]?.teckensnitt) && snitt !== stil?.teckensnitt
        const faktor = RADFAKTOR[snitt] ?? 0
        // En rubrik och en tom rad mäts likadant som ett stycke: raden
        // kommer ur snittets egen radhöjd, inte ur teckengraden.
        if (faktor && (!text?.length || text.every(run =>
          (run.teckensnitt || stil?.teckensnitt) === snitt &&
          (egetSnitt ? run.storlek === grad : !run.storlek)))) {
          el.style.lineHeight = String(block.radavstand * faktor)
          // Den lokala ersättaren för Tahoma är något bredare.
          if (snitt === 'Tahoma') el.style.letterSpacing = '-0.01em'
        }
      }
      if (block.stycketeckenGrad) {
        el.classList.add('dok-egen-grad')
        el.style.setProperty('--stycketecken-grad', `${block.stycketeckenGrad}pt`)
      }
      if (block.typ === 'rubrik' && block.nummer) {
        const nummer = document.createElement('span')
        nummer.className = 'dok-rubrik-nummer'
        nummer.contentEditable = 'false'
        nummer.textContent = `${block.nummer} `
        el.append(nummer)
      }
      läggRuns(el, block.runs)
      if (data.sida?.docxLayout) {
        // Exponenter flyttas inom raden utan att öka radavståndet.
        for (const tecken of el.querySelectorAll('[data-upphöjd], [data-nedsänkt]')) {
          tecken.style.lineHeight = '0'
        }
      }
      registrera(el, index, null)
      return el
    }

    if (block.typ === 'lista') {
      const wrapper = document.createElement('div')
      wrapper.className = block.checklista ? 'dok-lista-block dok-checklista' : 'dok-lista-block'
      wrapper.dataset.block = String(index)
      if (block.indrag) wrapper.style.marginLeft = `${block.indrag}px`
      if (data.sida?.docxLayout) {
        wrapper.style.marginBlock = '0'
        if (data.stilar?.Normal?.storlek) wrapper.style.fontSize = `${data.stilar.Normal.storlek}pt`
      }
      sättLuft(wrapper, block)
      const lista = document.createElement(block.ordnad ? 'ol' : 'ul')
      for (const [punktIndex, punkt] of block.punkter.entries()) {
        const li = document.createElement('li')
        li.contentEditable = 'true'
        li.spellcheck = true
        li.dataset.block = String(index)
        li.dataset.punkt = String(punktIndex)
        li.dataset.niva = String(punkt.niva ?? 0)
        li.style.marginLeft = `${(punkt.niva ?? 0) * 1.6}em`
        if (block.radavstand) li.style.lineHeight = String(block.radavstand)
        if (block.checklista) {
          const bocka = document.createElement('input')
          bocka.type = 'checkbox'
          bocka.checked = punkt.bockad === true
          bocka.contentEditable = 'false'
          bocka.setAttribute('aria-label', 'Klar')
          bocka.addEventListener('click', (händelse) => {
            händelse.preventDefault()
            händelse.stopPropagation()
            modell.växlaBockad(index, punktIndex)
            rita()
            påÄndring('struktur', [])
          })
          li.append(bocka)
        }
        läggRuns(li, punkt.runs)
        registrera(li, index, punktIndex)
        lista.append(li)
      }
      wrapper.append(lista)
      return wrapper
    }

    if (block.typ === 'tabell') {
      const tabell = document.createElement('table')
      tabell.className = 'dok-tabell'
      tabell.classList.toggle('dok-tabell-zebra', Boolean(block.zebra))
      tabell.classList.toggle('dok-tabell-rubrikrad', Boolean(block.rubrikrad))
      if (Array.isArray(block.kolumnbredder) && block.kolumnbredder.length) {
        const colgroup = document.createElement('colgroup')
        let summa = 0
        for (const bredd of block.kolumnbredder) {
          const kol = document.createElement('col')
          const px = Math.max(20, Number(bredd) || 120)
          summa += px
          kol.style.width = `${px}px`
          colgroup.append(kol)
        }
        tabell.append(colgroup)
        tabell.style.tableLayout = 'fixed'
        // En tabell som i Word är smalare än textytan ska förbli smalare.
        tabell.style.width = `${summa}px`
        tabell.style.maxWidth = '100%'
      }
      for (const [radIndex, rad] of (block.rader ?? []).entries()) {
        const tr = document.createElement('tr')
        for (const [kolIndex, cell] of rad.entries()) {
          // Fortsättningsceller ritas av den sammanslagna startcellens
          // rowspan; annars skulle tabellen få dubbelt så många rader.
          if (cell.vmerge === 'continue') continue
          let rowSpan = 1
          if (cell.vmerge === 'restart') {
            for (let ned = radIndex + 1; ned < (block.rader ?? []).length; ned += 1) {
              if (block.rader[ned]?.[kolIndex]?.vmerge === 'continue') rowSpan += 1
              else break
            }
          }
          const td = document.createElement('td')
          if (rowSpan > 1) td.rowSpan = rowSpan
          if (Number(cell.spridning) > 1) td.colSpan = Math.round(cell.spridning)
          if (cell.bakgrund) {
            td.style.backgroundColor = cell.bakgrund
            td.classList.add(ytklass(cell.bakgrund))
          }
          if (cell.ram) {
            const färg = cell.ramfarg ?? '#5f6368'
            if (cell.ram.topp) td.style.borderTop = `1px solid ${färg}`
            if (cell.ram.hoger) td.style.borderRight = `1px solid ${färg}`
            if (cell.ram.botten) td.style.borderBottom = `1px solid ${färg}`
            if (cell.ram.vanster) td.style.borderLeft = `1px solid ${färg}`
          }
          td.contentEditable = 'true'
          td.spellcheck = true
          td.dataset.block = String(index)
          td.dataset.rad = String(radIndex)
          td.dataset.kol = String(kolIndex)
          td.dataset.cell = `${radIndex},${kolIndex}`

          const runs = []
          for (const del of cell.block ?? []) {
            if (del.typ === 'bild') {
              const bild = document.createElement('img')
              bild.src = `/api/drive/objekt/${del.fil}/innehall`
              bild.alt = del.alt || del.text || ''
              bild.width = del.bredd
              bild.height = del.hojd
              bild.contentEditable = 'false'
              sättLuft(bild, del)
              td.append(bild)
              continue
            }
            if (runs.length) runs.push({ text: '\n' })
            runs.push(...(del.runs ?? []))
          }
          // Cellens egen justering ur Word: sifferkolumner är ofta
          // högerställda eller centrerade.
          const cellJust = cell.block?.find((del) => (del.runs ?? []).length)?.justering
          if (cellJust && cellJust !== 'vanster') td.style.textAlign = cssJustering(cellJust)
          if (cell.lodratt === 'mitt') td.style.verticalAlign = 'middle'
          else if (cell.lodratt === 'botten') td.style.verticalAlign = 'bottom'
          // Annars ger cellens ärvda grad även små bildtexter en stor radbox.
          if (runs.length && runs.every(run => run.storlek)) {
            td.style.fontSize = runs.reduce((grad, run) => Math.max(grad, run.storlek), 0) + 'pt'
          }
          läggRuns(td, runs)
          registrera(td, index, null, { rad: radIndex, kol: kolIndex })
          tr.append(td)
        }
        tabell.append(tr)
      }
      const wrapper = document.createElement('div')
      wrapper.className = 'dok-tabell-block'
      // Ingen extra hel styckemarginal på båda sidor om en Word-tabell.
      if (data.sida?.docxLayout) wrapper.style.marginBlock = '0.35rem'
      sättLuft(wrapper, block)
      wrapper.append(tabell)
      return wrapper
    }

    if (block.typ === 'bild') {
      const figur = document.createElement('figure')
      figur.className = 'dok-bild'
      // Ordets egen justering följer med bilden: en centrerad bild i Word
      // ska stå centrerad här. Figuren är inline-block, så det är
      // omslagets textAlign som styr.
      if (block.justering && block.justering !== 'vanster') {
        figur.dataset.justering = block.justering
      }
      // Ett ankrat objekt i Word med textomflöde flyter vid sidan av texten.
      if (block.flyt === 'vanster' || block.flyt === 'hoger') {
        figur.dataset.flyt = block.flyt
      }
      if (data.sida?.docxLayout) {
        figur.style.marginBlock = '0'
        // En infogad bild står i en radruta: Word lägger till radens halva
        // radmellanrum över bilden och brödtextens nedhäng under den.
        if (!block.flyt) {
          figur.style.paddingTop = '2.7px'
          figur.style.paddingBottom = '4.8px'
        }
        // Den flytande bilden står där Word förankrar den i spalten, med
        // distL/distR fritt mot texten. Utan måtten flyter den ut mot
        // marginalen och textspalten bredvid blir för bred.
        if (block.flyt) {
          const ut = block.flyt === 'hoger' ? 'marginRight' : 'marginLeft'
          const in_ = block.flyt === 'hoger' ? 'marginLeft' : 'marginRight'
          figur.style[ut] = `${block.kant ?? 0}px`
          figur.style[in_] = `${block.lucka ?? 0}px`
        }
      }
      sättLuft(figur, block)
      const bild = document.createElement('img')
      bild.src = `/api/drive/objekt/${block.fil}/innehall`
      // alt är skärmläsartext (Words beskrivning), text är en synlig
      // bildtext som skribenten har skrivit.
      bild.alt = block.alt || block.text || ''
      bild.style.width = `${block.bredd}px`
      bild.style.height = `${block.hojd}px`
      figur.append(bild)

      const handtag = document.createElement('span')
      handtag.className = 'dok-bild-handtag'
      handtag.setAttribute('aria-hidden', 'true')
      handtag.title = 'Dra för att ändra storlek'
      handtag.addEventListener('pointerdown', (händelse) => {
        händelse.preventDefault()
        händelse.stopPropagation()
        handtag.setPointerCapture?.(händelse.pointerId)
        const startX = händelse.clientX
        const startY = händelse.clientY
        const startBredd = block.bredd
        const startHojd = block.hojd
        const kvot = startBredd / startHojd || 1
        const beräkna = (rörelse) => {
          const dx = rörelse.clientX - startX
          const dy = rörelse.clientY - startY
          let nyBredd = Math.max(20, startBredd + dx)
          let nyHojd = Math.max(20, startHojd + dy)
          if (Math.abs(dx) > Math.abs(dy)) nyHojd = nyBredd / kvot
          else nyBredd = nyHojd * kvot
          return { nyBredd, nyHojd }
        }
        const rör = (rörelse) => {
          const { nyBredd, nyHojd } = beräkna(rörelse)
          bild.style.width = `${nyBredd}px`
          bild.style.height = `${nyHojd}px`
        }
        const släpp = (slutHändelse) => {
          window.removeEventListener('pointermove', rör)
          const { nyBredd, nyHojd } = beräkna(slutHändelse)
          modell.sättBildstorlek(index, nyBredd, nyHojd)
          rita()
          påÄndring('struktur')
        }
        window.addEventListener('pointermove', rör)
        window.addEventListener('pointerup', släpp, { once: true })
        window.addEventListener('pointercancel', släpp, { once: true })
      })
      figur.append(handtag)

      if (block.text) {
        const text = document.createElement('figcaption')
        text.textContent = block.text
        figur.append(text)
      }
      return figur
    }

    if (block.typ === 'innehallsforteckning') {
      const box = document.createElement('div')
      box.className = 'dok-toc'
      box.dataset.block = String(index)
      box.contentEditable = 'false'
      // En förteckning ur Word har ingen egen rubrik: dokumentet skriver
      // sin egen rubrik strax före fältet.
      if (!block.utanRubrik) {
        const rubrik = document.createElement('h2')
        rubrik.className = 'dok-toc-rubrik'
        rubrik.textContent = 'Innehållsförteckning'
        box.append(rubrik)
      }
      const lista = document.createElement('div')
      lista.className = 'dok-toc-lista'
      // Ur Word bär varje rad sin egen luft; ytan runt listan hör till
      // raderna, inte till blocket.
      if (data.sida?.docxLayout && block.nivaer) {
        box.style.margin = '0'
        lista.style.gap = '0'
        // Raderna sätts i dokumentets brödtext, inte i sidans grundsnitt:
        // radavståndet räknas mot den graden.
        if (data.stilar?.Normal?.teckensnitt) {
          lista.style.fontFamily = teckensnittskedja(data.stilar.Normal.teckensnitt)
        }
        if (data.stilar?.Normal?.storlek) lista.style.fontSize = `${data.stilar.Normal.storlek}pt`
      }
      fyllFörteckning(lista, data, block)
      box.append(lista)
      return box
    }

    const brytning = document.createElement('div')
    brytning.className = 'dok-sidbrytning'
    brytning.textContent = '— sidbrytning —'
    return brytning
  }

  // Raderna är knappar: de går att nå med Tab och leder till rubriken.
  function fyllFörteckning(lista, data, block = data.block[lista.parentElement?.dataset.block]) {
    const tabbar = block?.tabbar
    const nivåer = data.sida?.docxLayout ? block?.nivaer : null
    const radsnitt = data.stilar?.Normal?.teckensnitt
    // En rubrik utan text ger ingen rad, som i Word.
    const rubriker = data.block
      .map((b, i) => ({ b, i }))
      .filter(({ b }) => b.typ === 'rubrik' && (b.runs ?? []).some((r) => r.text?.trim()))
    const nycklar = rubriker.map(({ b, i }) =>
      `${i}:${b.niva}:${(b.runs ?? []).map((r) => r.text).join('')}`).join('\n')
    if (lista.dataset.nycklar === nycklar) return false
    lista.dataset.nycklar = nycklar
    lista.replaceChildren()
    if (!rubriker.length) {
      const tom = document.createElement('p')
      tom.className = 'dok-toc-tom'
      tom.textContent = 'Inga rubriker än.'
      lista.append(tom)
    }
    for (const { b, i } of rubriker) {
      const rad = document.createElement('button')
      rad.type = 'button'
      rad.className = `dok-toc-rad dok-toc-niva-${b.niva}`
      rad.dataset.tocMal = String(i)
      const text = document.createElement('span')
      text.className = 'dok-toc-text'
      text.textContent = (b.runs ?? []).map((r) => r.text).join('')
      const nivå = nivåer?.[b.niva]
      if (nivå) {
        rad.style.paddingBlock = '0'
        if (nivå.radavstand) {
          rad.style.lineHeight = String(nivå.radavstand * (RADFAKTOR[radsnitt] ?? 1))
        }
        rad.style.marginBottom = `${((nivå.luftEfter ?? 0) * 96) / 72}px`
      }
      const utfyllnad = document.createElement('span')
      utfyllnad.className = 'dok-toc-utfyllnad'
      utfyllnad.setAttribute('aria-hidden', 'true')
      const tabb = tabbar?.[b.niva]
      if (tabb) {
        rad.style.width = `${tabb.position}pt`
        rad.style.maxWidth = '100%'
        const stilar = { none: 'none', underscore: 'solid', heavy: 'solid', hyphen: 'dashed' }
        utfyllnad.style.borderBottomStyle = stilar[tabb.ledare] ?? 'dotted'
        if (tabb.ledare === 'heavy') utfyllnad.style.borderBottomWidth = '2px'
      }
      const sidnr = document.createElement('span')
      sidnr.className = 'dok-toc-sida'
      sidnr.textContent = '…'
      rad.append(text, utfyllnad, sidnr)
      rad.addEventListener('click', () => {
        rot.querySelector(`[data-block="${i}"]`)?.scrollIntoView({ block: 'center' })
        fokusera(i, null, 0)
      })
      lista.append(rad)
    }
    return true
  }

  // Håller förteckningarna i takt med rubrikerna medan man skriver, utan att
  // rita om dokumentet. Returnerar true om något ändrades.
  function uppdateraFörteckningar() {
    let ändrad = false
    for (const lista of rot.querySelectorAll('.dok-toc-lista')) {
      if (fyllFörteckning(lista, modell.data())) ändrad = true
    }
    return ändrad
  }

  document.addEventListener('selectionchange', () => {
    const delar = urval()
    if (delar.length) senasteUrval = delar

    // Spara även en kollapsad markörs position, så t.ex. menykommandon som
    // infogar text (specialtecken, datum) hamnar där skribenten faktiskt
    // stod - inte alltid längst fram i stycket.
    const sel = window.getSelection()
    if (sel && sel.rangeCount && sel.isCollapsed) {
      const post = närmasteRedigerbar(sel.anchorNode)
      if (post) senasteCaret = { post, offset: offsetInom(post.el, sel.anchorNode, sel.anchorOffset) }
    }
  })

  let notankare = []
  function ritaNoter() {
    for (const lista of rot.querySelectorAll('.dok-noter')) lista.remove()
    const lista = document.createElement('ol')
    lista.className = 'dok-noter'
    lista.setAttribute('aria-label', 'Fotnoter och slutnoter')
    notankare = [...rot.querySelectorAll('[data-fotnot]')]
    // Noterna sätts i dokumentets egen notstil när filen har en.
    const notstil = modell.data().stilar?.['footnote text']
    if (notstil?.storlek) lista.style.fontSize = `${notstil.storlek}pt`
    if (notstil?.kursiv) lista.style.fontStyle = 'italic'
    if (notstil?.farg) lista.style.color = notstil.farg
    if (notstil?.teckensnitt) lista.style.fontFamily = teckensnittskedja(notstil.teckensnitt)
    // Noternas rad mäts ur notstilens snitt, som brödtextens. Stilen anger
    // enkelt radavstånd, så raden blir snittets egen radhöjd.
    if (modell.data().sida?.docxLayout && RADFAKTOR[notstil?.teckensnitt]) {
      lista.style.lineHeight = String(RADFAKTOR[notstil.teckensnitt])
    }
    for (const el of notankare) {
      const rad = document.createElement('li')
      // Numret ritas ur data-nummer i CSS, så notens text står ensam i
      // textContent och går att läsa och jämföra som den är.
      rad.textContent = el.dataset.fotnot
      lista.append(rad)
      rad.dataset.nummer = String(lista.childElementCount)
      el.dataset.nummer = String(lista.childElementCount)
    }
    if (lista.childElementCount) rot.append(lista)
  }

  function rita() {
    redigerbara.length = 0
    senasteUrval = []
    senasteCaret = null
    const data = modell.data()
    rot.replaceChildren()
    // Alla sammanhängande stycken ur samma Word-form delar ankare. De
    // redigeras fortfarande var för sig med sina ursprungliga blockindex.
    let ruta = null
    for (const [index, block] of data.block.entries()) {
      const a = block.ankare
      if (!a) ruta = null
      else if (ruta?.dataset.ankare !== a.id) {
        ruta = document.createElement('div')
        ruta.dataset.ankare = a.id
        ruta.dataset.flyt = a.sida
        ruta.className = 'dok-textruta'
        ruta.style.cssFloat = a.sida === 'hoger' ? 'right' : 'left'
        if (a.utanSvep) ruta.dataset.flyt = 'form'
        ruta.style.width = `${a.bredd}px`
        ruta.style.minHeight = `${a.hojd}px`
        ruta.style[a.sida === 'hoger' ? 'marginLeft' : 'marginRight'] = `${a.avstand}px`
        rot.append(ruta)
      }
      ;(ruta ?? rot).append(ritaBlock(block, index, data))
    }
    ritaNoter()
    ritaHuvud(sidhuvud, 'sidhuvud', data.sidhuvud)
    ritaHuvud(sidfot, 'sidfot', data.sidfot)
  }

  kopplaHuvud(sidhuvud, 'sidhuvud')
  kopplaHuvud(sidfot, 'sidfot')

  return {
    rita,
    urval,
    senasteUrval: () => senasteUrval,
    aktuell,
    formateringVidUrval,
    uppdateraFörteckningar,
    fokusera,
    återställUrval,
    textLängd,
  }
}
