// Sidvy och utskrift. Sidorna delas per block: ett block som inte får plats
// flyttas till nästa sida med hjälp av en spacer. Spacern ändrar bara vyn;
// modellen och DOCX-exporten är opåverkade.
//
// Exakt radbrytning och delning av ett stycke över en sidgräns kräver en
// layoutmotor och mäts i stället mot Writer i jämförelsen.

const PT_I_PX = 96 / 72

function px(pt) {
  return Number(pt) * PT_I_PX
}

function höjdMedMarginal(element) {
  const rekt = element.getBoundingClientRect()
  const stil = getComputedStyle(element)
  const marginal =
    (Number.parseFloat(stil.marginTop) || 0) + (Number.parseFloat(stil.marginBottom) || 0)
  return rekt.height + marginal
}

// Fotnoterna hör till den sida där noten står. Listan som redigeraren lägger
// sist i dokumentet delas upp här: varje sida får sina egna noter längst ned,
// och höjden räknas in i sidbrytningen så att texten inte rinner över.
function samlaNoter(rot) {
  const global = rot.querySelector(':scope > .dok-noter')
  if (!global) return null
  // Tidigare utdelade noter tas hem igen så att pagineringen kan räknas om.
  for (const lista of rot.querySelectorAll('.dok-sidspacer .dok-noter')) {
    global.append(...lista.children)
    lista.remove()
  }
  const poster = [...global.children]
  const ankare = [...rot.querySelectorAll('[data-fotnot]')]
  const perBlock = new Map()
  for (const [index, el] of ankare.entries()) {
    if (!poster[index]) continue
    let block = el
    while (block && block.parentElement !== rot) block = block.parentElement
    if (!block) continue
    if (!perBlock.has(block)) perBlock.set(block, [])
    perBlock.get(block).push(poster[index])
  }
  return { global, perBlock }
}

function notHöjd(global, poster, z) {
  if (!poster.length) return 0
  const prov = document.createElement('ol')
  prov.className = global.className
  // Dokumentets egen notstil ligger som inline-stil på listan: utan den
  // mäts höjden i fel grad och sidbrytningen hamnar snett.
  prov.style.cssText = global.style.cssText
  prov.style.visibility = 'hidden'
  prov.append(...poster.map((li) => li.cloneNode(true)))
  global.parentElement.append(prov)
  const höjd = höjdMedMarginal(prov) / z
  prov.remove()
  return höjd
}

export function paginera({ rot, sida, sidhuvud = null, sidfot = null, zoom = 1 }) {
  // Noterna hämtas hem ur föregående omgångs spacers innan de tas bort.
  const noter = samlaNoter(rot)
  for (const gammal of rot.querySelectorAll('.dok-sidspacer')) gammal.remove()

  // CSS-zoom skalar getBoundingClientRect; räkna om till layoutpixlar så att
  // sidbrytningen blir densamma oavsett visningszoom.
  const z = Number(zoom) > 0 ? Number(zoom) : 1
  const sidhöjd = px(sida.hojd)
  const marginal = sida.marginal
  const tillgänglig =
    sidhöjd -
    px(marginal.topp) -
    px(marginal.botten) -
    (sidhuvud?.getBoundingClientRect().height ?? 0) / z -
    (sidfot?.getBoundingClientRect().height ?? 0) / z

  if (!Number.isFinite(tillgänglig) || tillgänglig <= 100) return 1

  let kursor = 0
  let sidnoter = []

  const lägg = (före) => {
    const spacer = document.createElement('div')
    spacer.className = 'dok-sidspacer'
    spacer.setAttribute('aria-hidden', 'true')
    const reserv = noter ? notHöjd(noter.global, sidnoter, z) : 0
    spacer.style.height = `${Math.max(0, tillgänglig - kursor - reserv)}px`
    if (sidnoter.length) {
      const lista = document.createElement('ol')
      lista.className = `${noter.global.className} dok-noter-sida`
      lista.style.cssText = noter.global.style.cssText
      lista.append(...sidnoter)
      spacer.append(lista)
    }
    rot.insertBefore(spacer, före)
    kursor = 0
    sidnoter = []
  }

  for (const barn of [...rot.children]) {
    if (barn.classList.contains('dok-sidspacer')) continue
    if (noter && barn === noter.global) continue
    // En flytande bild ligger bredvid texten och tar ingen egen höjd i
    // flödet; räknas den som ett block blir sidan för tidigt full. Den
    // måste ändå rymmas på sidan, annars sticker den ut under sidfoten.
    if (barn.dataset?.flyt) {
      const flytHöjd = höjdMedMarginal(barn) / z
      if (kursor > 0 && kursor + flytHöjd > tillgänglig) lägg(barn)
      continue
    }
    const blockHöjd = höjdMedMarginal(barn) / z
    const egnaNoter = noter?.perBlock.get(barn) ?? []
    const reserv = noter ? notHöjd(noter.global, [...sidnoter, ...egnaNoter], z) : 0

    // Långa innehållsförteckningar och tabeller delas rad för rad, som i
    // Word. Utan det flyttas hela blocket till nästa sida och lämnar en
    // halvtom sida efter sig — eller rinner ut under sidan om det är längre
    // än en sida.
    const rader = delbarBehållare(barn)
    if (rader && blockHöjd + kursor > tillgänglig) {
      const ram = höjdMedMarginal(barn) / z - rader.getBoundingClientRect().height / z
      kursor += ram
      for (const rad of [...rader.children]) {
        if (rad.tagName === 'COLGROUP' || rad.classList.contains('dok-sidspacer')) continue
        const radHöjd = höjdMedMarginal(rad) / z
        if (kursor > 0 && kursor + radHöjd > tillgänglig) {
          rader.insertBefore(spacerFör(rader, tillgänglig - kursor), rad)
          kursor = ram
        }
        kursor += radHöjd
      }
      sidnoter.push(...egnaNoter)
      continue
    }

    if (kursor > 0 && kursor + blockHöjd + reserv > tillgänglig && blockHöjd <= tillgänglig) {
      lägg(barn)
    }

    kursor += blockHöjd
    sidnoter.push(...egnaNoter)
  }

  return rot.querySelectorAll('.dok-sidspacer').length + 1
}

// Block som får delas mitt itu vid en sidgräns, och behållaren vars barn
// delningen går på.
function delbarBehållare(el) {
  if (!el.classList) return null
  if (el.classList.contains('dok-toc')) return el.querySelector('.dok-toc-lista')
  if (el.classList.contains('dok-tabell-block')) return el.querySelector('.dok-tabell')
  return null
}

// En tabell kan inte bära ett div-mellanrum: där blir spacern en egen rad
// som spänner över alla kolumner.
function spacerFör(behållare, höjd) {
  const plats = Math.max(0, höjd)
  if (behållare.tagName !== 'TABLE') {
    const spacer = document.createElement('div')
    spacer.className = 'dok-sidspacer'
    spacer.setAttribute('aria-hidden', 'true')
    spacer.style.height = `${plats}px`
    return spacer
  }
  const rad = document.createElement('tr')
  rad.className = 'dok-sidspacer'
  rad.setAttribute('aria-hidden', 'true')
  const cell = document.createElement('td')
  const kolumner = Math.max(1, ...[...behållare.rows].map((r) => r.cells.length))
  cell.colSpan = kolumner
  cell.style.height = `${plats}px`
  cell.style.border = '0'
  cell.style.padding = '0'
  rad.append(cell)
  return rad
}

function mm(pt) {
  return (Number(pt) * 25.4) / 72
}

// Sidans storlek och marginaler skiljer sig mellan dokument och måste sättas
// från skript. Sidans säkerhetspolicy (style-src 'self') stoppar ett
// <style>-element, så reglerna läggs i ett stilark som byggs här.
let sidstil = null

function sättSidstil(css) {
  if (!sidstil) {
    if (!css) return
    sidstil = new CSSStyleSheet()
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sidstil]
  }
  sidstil.replaceSync(css)
}

export function skrivUt(sida = null) {
  const rot = document.querySelector('#dok-innehall')
  const sidhuvud = document.querySelector('#sidhuvud')
  const sidfot = document.querySelector('#sidfot')
  if (!rot) {
    window.print()
    return
  }

  // Sidbrytningarna ligger som spacers i skärmvyn. Dela upp dem i egna
  // papperssidor och upprepa sidhuvud/sidfot på varje sida — webbläsarens
  // utskrift kan inte repetera dem själv.
  // En sida är innehållet fram till nästa sidbrytning eller spacer. Noterna
  // som pagineringen lagt i spacern hör till sidan som just tog slut.
  const sidor = [{ innehåll: [], noter: null }]
  const nySida = (spacer) => {
    const sist = sidor[sidor.length - 1]
    const lista = spacer?.querySelector('.dok-noter')
    if (lista) sist.noter = lista.cloneNode(true)
    if (sist.innehåll.length) sidor.push({ innehåll: [], noter: null })
  }
  // Ett block som pagineringen delat inuti sig (en lång innehållsförteckning)
  // blir flera block, ett per sida, med samma ram omkring.
  function* enheter(el) {
    const rader = delbarBehållare(el)
    const inre = rader ? [...rader.querySelectorAll(':scope > .dok-sidspacer')] : []
    if (!inre.length) { yield el.cloneNode(true); return }
    let del = null
    // En tabell behöver sin kolumnuppställning i varje del, annars byter
    // kolumnerna bredd mitt i tabellen.
    const colgroup = rader.querySelector(':scope > colgroup')
    const ny = () => {
      del = el.cloneNode(false)
      const behållare = rader.cloneNode(false)
      if (colgroup) behållare.append(colgroup.cloneNode(true))
      del.append(behållare)
      return behållare
    }
    let behållare = ny()
    for (const rad of rader.children) {
      if (rad.tagName === 'COLGROUP') continue
      if (rad.classList.contains('dok-sidspacer')) {
        yield del
        yield 'sidbrytning'
        behållare = ny()
        continue
      }
      behållare.append(rad.cloneNode(true))
    }
    yield del
  }

  for (const barn of rot.children) {
    if (barn.classList.contains('dok-sidbrytning')) { nySida(null); continue }
    if (barn.classList.contains('dok-sidspacer')) { nySida(barn); continue }
    if (barn.classList.contains('dok-noter')) {
      sidor[sidor.length - 1].noter = barn.cloneNode(true)
      continue
    }
    for (const del of enheter(barn)) {
      if (del === 'sidbrytning') nySida(null)
      else sidor[sidor.length - 1].innehåll.push(del)
    }
  }

  const box = document.createElement('div')
  box.id = 'dok-utskrift'
  const visaSidnummer = Boolean(sida?.visaSidnummer)
  const vattenstämpel = String(sida?.vattenstampel ?? '').trim()

  // Sidhuvud och sidfot klonas med allt: justering, färgband, typsnitt och
  // sidnummerfält. Tidigare togs bara deras råa text med, så ett band eller
  // ett högerställt sidnummer försvann i utskriften.
  const klona = (källa, klass) => {
    if (!källa || !källa.textContent.trim()) return null
    const el = document.createElement('div')
    el.className = klass
    for (const barn of källa.children) el.append(barn.cloneNode(true))
    if (!el.children.length) el.textContent = källa.textContent
    return el
  }

  const fyllSidnummer = (el, sidnr, antal) => {
    for (const fält of el.querySelectorAll('[data-sidnummer]')) {
      fält.textContent = String(fält.dataset.sidnummer === 'antal' ? antal : sidnr)
    }
  }

  const harEgetFält = Boolean(sidfot?.querySelector('[data-sidnummer]'))

  sidor.forEach((post, sidIndex) => {
    const sidaEl = document.createElement('section')
    sidaEl.className = 'dok-utskrift-sida'
    const huvud = klona(sidhuvud, 'dok-utskrift-sidhuvud')
    if (huvud) {
      fyllSidnummer(huvud, sidIndex + 1, sidor.length)
      sidaEl.append(huvud)
    }
    if (vattenstämpel) {
      const vatten = document.createElement('div')
      vatten.className = 'dok-utskrift-vattenstampel'
      vatten.textContent = vattenstämpel
      sidaEl.append(vatten)
    }
    const mitt = document.createElement('div')
    mitt.className = 'dok-utskrift-innehall'
    for (const nod of post.innehåll) mitt.append(nod)
    if (post.noter) mitt.append(post.noter)
    sidaEl.append(mitt)

    const fot = klona(sidfot, 'dok-utskrift-sidfot')
    if (fot) fyllSidnummer(fot, sidIndex + 1, sidor.length)
    // Ett dokument utan eget sidnummerfält får tings egen numrering.
    if (visaSidnummer && !harEgetFält) {
      const rad = document.createElement('div')
      rad.className = 'dok-utskrift-sidnummer'
      rad.textContent = `Sida ${sidIndex + 1} av ${sidor.length}`
      if (fot) fot.append(rad)
      else {
        const egen = document.createElement('div')
        egen.className = 'dok-utskrift-sidfot'
        egen.append(rad)
        sidaEl.append(egen)
      }
    }
    if (fot) sidaEl.append(fot)
    box.append(sidaEl)
  })

  document.querySelector('#dok-utskrift')?.remove()
  sättSidstil('')
  if (sida) {
    const bredd = mm(sida.bredd)
    const höjd = mm(sida.hojd)
    const m = sida.marginal ?? {}
    sättSidstil(`
      @page { size: ${bredd.toFixed(2)}mm ${höjd.toFixed(2)}mm; margin: 0; }
      @media print {
        .dok-utskrift-sida {
          width: ${bredd.toFixed(2)}mm;
          min-height: ${höjd.toFixed(2)}mm;
          padding: ${mm(m.topp ?? 72).toFixed(2)}mm ${mm(m.hoger ?? 72).toFixed(2)}mm
            ${mm(m.botten ?? 72).toFixed(2)}mm ${mm(m.vanster ?? 72).toFixed(2)}mm;
          /* Sidhuvud och sidfot följer dokumentets marginaler, inte ett
             fast mått: annars hamnar de i fel kolumn på brett papper. */
          --dok-utskrift-vanster: ${mm(m.vanster ?? 72).toFixed(2)}mm;
          --dok-utskrift-hoger: ${mm(m.hoger ?? 72).toFixed(2)}mm;
          --dok-utskrift-huvud: ${(mm(m.topp ?? 72) * 0.34).toFixed(2)}mm;
          --dok-utskrift-fot: ${(mm(m.botten ?? 72) * 0.34).toFixed(2)}mm;
          --dok-margin-left: ${mm(m.vanster ?? 72).toFixed(2)}mm;
          --dok-margin-right: ${mm(m.hoger ?? 72).toFixed(2)}mm;
        }
      }
    `)
  }
  document.body.append(box)
  document.body.classList.add('dok-utskrift-aktiv')
  const rensa = () => {
    box.remove()
    sättSidstil('')
    document.body.classList.remove('dok-utskrift-aktiv')
  }
  window.addEventListener('afterprint', rensa, { once: true })
  window.print()
  setTimeout(rensa, 3000)
}
