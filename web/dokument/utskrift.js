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

export function paginera({ rot, sida, sidhuvud = null, sidfot = null, zoom = 1 }) {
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
  for (const barn of [...rot.children]) {
    if (barn.classList.contains('dok-sidspacer')) continue
    const blockHöjd = höjdMedMarginal(barn) / z

    if (kursor > 0 && kursor + blockHöjd > tillgänglig && blockHöjd <= tillgänglig) {
      const spacer = document.createElement('div')
      spacer.className = 'dok-sidspacer'
      spacer.setAttribute('aria-hidden', 'true')
      spacer.style.height = `${Math.max(0, tillgänglig - kursor)}px`
      rot.insertBefore(spacer, barn)
      kursor = 0
    }

    kursor += blockHöjd
  }

  return rot.querySelectorAll('.dok-sidspacer').length + 1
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
  const sidor = [[]]
  for (const barn of rot.children) {
    if (barn.classList.contains('dok-sidbrytning')) {
      if (sidor[sidor.length - 1].length) sidor.push([])
      continue
    }
    if (barn.classList.contains('dok-sidspacer')) {
      if (sidor[sidor.length - 1].length) sidor.push([])
      continue
    }
    sidor[sidor.length - 1].push(barn.cloneNode(true))
  }

  const box = document.createElement('div')
  box.id = 'dok-utskrift'
  const huvudText = sidhuvud?.innerText.trim() ?? ''
  const fotText = sidfot?.innerText.trim() ?? ''
  const visaSidnummer = Boolean(sida?.visaSidnummer)
  const vattenstämpel = String(sida?.vattenstampel ?? '').trim()

  sidor.forEach((innehåll, sidIndex) => {
    const sidaEl = document.createElement('section')
    sidaEl.className = 'dok-utskrift-sida'
    if (huvudText) {
      const huvud = document.createElement('div')
      huvud.className = 'dok-utskrift-sidhuvud'
      huvud.textContent = huvudText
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
    for (const nod of innehåll) mitt.append(nod)
    sidaEl.append(mitt)
    const fotDelar = [fotText, visaSidnummer ? `Sida ${sidIndex + 1} av ${sidor.length}` : '']
      .filter(Boolean)
    if (fotDelar.length) {
      const fot = document.createElement('div')
      fot.className = 'dok-utskrift-sidfot'
      fot.textContent = fotDelar.join(' · ')
      sidaEl.append(fot)
    }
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
