// Presentatörsvy: ett andra, synkat fönster (via BroadcastChannel) som
// visar aktuell + nästa bild, talaranteckningar och en förfluten-tid-timer.
// Slides renderas med ritaSlide() i HUVUDdokumentet (samma modul som
// redigeraren/bildsorteraren redan använder) och kopieras sedan in i
// popup-fönstret som HTML — en nod skapad i ett dokument kan inte infogas
// direkt i ett annat dokuments träd, men innerHTML-strängen kan.

import { ritaSlide } from './duk.js'

export function öppnaPresentatörsvy({ modell, index, visaBesked }) {
  const data = modell.data()
  const fönster = window.open('', `presentator-${data.id}`, 'width=940,height=680')
  if (!fönster) {
    visaBesked?.('Tillåt popup-fönster för att använda presentatörsvyn.')
    return null
  }

  const kanal = new BroadcastChannel(`ting-presentator-${data.id}`)

  fönster.document.title = `Presentatörsvy — ${data.titel || 'Namnlös'}`
  fönster.document.head.insertAdjacentHTML('beforeend', `
    <meta charset="utf-8">
    <link rel="stylesheet" href="/stil.css">
    <link rel="stylesheet" href="/granssnitt.css">
    <link rel="stylesheet" href="/presentation/presentation.css">
    <style>
      body { margin: 0; padding: 16px; display: flex; flex-direction: column; gap: 14px; background: var(--ark, #f8f9fa); }
      .pres-topprad { display: flex; justify-content: space-between; align-items: baseline; }
      .pres-tid { font-variant-numeric: tabular-nums; font-size: 1.4rem; font-weight: 600; }
      .pres-rad { display: flex; gap: 16px; align-items: flex-start; }
      .pres-ram-nu, .pres-ram-nasta { border: 1px solid var(--linje, #dadce0); border-radius: 8px; overflow: hidden; background: #fff; position: relative; flex: none; }
      .pres-ram-nu { width: 560px; height: 315px; }
      .pres-ram-nasta { width: 200px; height: 112px; }
      .pres-ram-nasta.pres-tom { display: flex; align-items: center; justify-content: center; color: var(--damp, #5f6368); font-size: 0.8rem; }
      .pres-etikett { margin: 0 0 4px; font-size: 0.8rem; color: var(--damp, #5f6368); text-transform: uppercase; letter-spacing: 0.03em; }
      .pres-anteckningar { white-space: pre-wrap; font-size: 1.1rem; line-height: 1.6; min-height: 4rem; }
    </style>
  `)
  fönster.document.body.innerHTML = `
    <div class="pres-topprad">
      <strong id="pres-rubrik"></strong>
      <span class="pres-tid" id="pres-tid">00:00</span>
    </div>
    <div class="pres-rad">
      <div>
        <p class="pres-etikett">Aktuell bild</p>
        <div class="pres-ram-nu" id="pres-nu"></div>
      </div>
      <div>
        <p class="pres-etikett">Nästa bild</p>
        <div class="pres-ram-nasta" id="pres-nasta"></div>
      </div>
    </div>
    <div>
      <p class="pres-etikett">Talaranteckningar</p>
      <div class="pres-anteckningar" id="pres-anteckningar"></div>
    </div>
  `

  let aktuellIndex = index
  const start = Date.now()
  const tidEl = fönster.document.querySelector('#pres-tid')
  const timer = fönster.setInterval(() => {
    const s = Math.floor((Date.now() - start) / 1000)
    tidEl.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  }, 1000)

  function renderaI(mål, slide, bredd) {
    mål.replaceChildren()
    if (!slide) return
    const temp = document.createElement('div')
    ritaSlide(temp, slide, data.storlek, data.tema, { miniatyr: true })
    const klon = fönster.document.createElement('div')
    klon.innerHTML = temp.outerHTML
    const scen = klon.firstElementChild
    if (scen) {
      const skala = bredd / data.storlek.bredd
      scen.style.transformOrigin = 'top left'
      scen.style.transform = `scale(${skala})`
    }
    mål.append(klon)
  }

  function rita() {
    const d = modell.data()
    const slide = d.slides[aktuellIndex]
    fönster.document.querySelector('#pres-rubrik').textContent =
      `Bild ${aktuellIndex + 1} / ${d.slides.length}`
    renderaI(fönster.document.querySelector('#pres-nu'), slide, 560)
    const nästa = d.slides[aktuellIndex + 1]
    const nastaRam = fönster.document.querySelector('#pres-nasta')
    if (nästa) {
      nastaRam.classList.remove('pres-tom')
      renderaI(nastaRam, nästa, 200)
    } else {
      nastaRam.classList.add('pres-tom')
      nastaRam.textContent = 'Sista bilden'
    }
    fönster.document.querySelector('#pres-anteckningar').textContent =
      slide?.anteckningar || '(Inga anteckningar för den här bilden.)'
  }

  rita()

  kanal.onmessage = (händelse) => {
    if (händelse.data?.typ === 'bild' && typeof händelse.data.index === 'number') {
      aktuellIndex = händelse.data.index
      rita()
    }
  }

  const städa = () => {
    kanal.close()
    fönster.clearInterval(timer)
  }
  fönster.addEventListener('beforeunload', städa)

  return {
    // Anropas av huvudfönstret när bilden byts där.
    byt(nyIndex) {
      if (fönster.closed) return
      aktuellIndex = nyIndex
      rita()
      kanal.postMessage({ typ: 'bild', index: nyIndex })
    },
    stäng() {
      städa()
      if (!fönster.closed) fönster.close()
    },
    fönster,
  }
}
