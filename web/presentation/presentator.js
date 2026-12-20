// Presentatörsvy: ett andra, synkat fönster (via BroadcastChannel) som
// visar aktuell + nästa bild, talaranteckningar och en klocka med paus,
// nollställning och måltid.
//
// Slides renderas med ritaSlide() i HUVUDdokumentet (samma modul som
// redigeraren och bildsorteraren använder) och förs sedan över med
// importNode. Vägen via en HTML-sträng duger inte: sidans
// Content-Security-Policy har style-src 'self', och då blockeras varje
// style-attribut som kommer in via inklistrad markup. Objekten tappade
// då läge, storlek och färg i presentatörsvyn. importNode flyttar
// attributen som attribut och träffas inte av spärren.

import { ritaSlide } from './duk.js'
import { formateraTid, skapaTidtagning } from './tidtagning.js'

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
      .pres-klocka { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; justify-content: flex-end; }
      .pres-klocka button { font: inherit; padding: 2px 10px; border: 1px solid var(--linje-stark, #80868b); border-radius: 6px; background: var(--papper, #fff); color: var(--bleck, #202124); cursor: pointer; }
      .pres-klocka input { font: inherit; width: 4.5rem; padding: 2px 6px; border: 1px solid var(--linje-stark, #80868b); border-radius: 6px; background: var(--papper, #fff); color: var(--bleck, #202124); }
      .pres-smatid { font-variant-numeric: tabular-nums; font-size: 0.9rem; color: var(--damp, #5f6368); }
      /* Övertid markeras med både text och ram, inte bara färg: i temat
         Svartvit finns ingen färg att gå efter. */
      .pres-tid.pres-over { outline: 2px solid currentColor; outline-offset: 2px; padding: 0 4px; }
      .pres-tid.pres-pausad::after { content: " (pausad)"; font-size: 0.8rem; font-weight: 400; }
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
      <div class="pres-klocka">
        <span class="pres-smatid" id="pres-bildtid">På bilden 00:00</span>
        <span class="pres-smatid" id="pres-kvar" hidden></span>
        <span class="pres-tid" id="pres-tid">00:00</span>
        <button type="button" id="pres-paus" aria-pressed="false">Pausa</button>
        <button type="button" id="pres-nollstall">Nollställ</button>
        <label class="pres-smatid">Måltid
          <input type="number" id="pres-mal" min="1" max="600" step="1" placeholder="min"
            aria-label="Måltid i minuter">
        </label>
      </div>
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
  const tidEl = fönster.document.querySelector('#pres-tid')
  const bildtidEl = fönster.document.querySelector('#pres-bildtid')
  const kvarEl = fönster.document.querySelector('#pres-kvar')
  const pausKnapp = fönster.document.querySelector('#pres-paus')
  const nollställKnapp = fönster.document.querySelector('#pres-nollstall')
  const målFält = fönster.document.querySelector('#pres-mal')
  const tidtagning = skapaTidtagning()

  function ritaTid() {
    const läge = tidtagning.läs()
    tidEl.textContent = formateraTid(läge.gång)
    tidEl.classList.toggle('pres-pausad', läge.pausad)
    tidEl.classList.toggle('pres-over', läge.över)
    bildtidEl.textContent = `På bilden ${formateraTid(läge.bild)}`
    kvarEl.hidden = läge.mål === null
    if (läge.mål !== null) {
      kvarEl.textContent = läge.över
        ? `Över tiden ${formateraTid(-läge.kvar)}`
        : `Kvar ${formateraTid(läge.kvar)}`
    }
    pausKnapp.textContent = läge.pausad ? 'Fortsätt' : 'Pausa'
    pausKnapp.setAttribute('aria-pressed', läge.pausad ? 'true' : 'false')
  }

  pausKnapp.addEventListener('click', () => {
    tidtagning.växla()
    ritaTid()
  })
  nollställKnapp.addEventListener('click', () => {
    tidtagning.nollställ()
    ritaTid()
  })
  målFält.addEventListener('input', () => {
    tidtagning.sättMål(målFält.value)
    ritaTid()
  })

  const timer = fönster.setInterval(ritaTid, 1000)
  ritaTid()

  function renderaI(mål, slide, bredd) {
    mål.replaceChildren()
    if (!slide) return
    const temp = document.createElement('div')
    ritaSlide(temp, slide, data.storlek, data.tema, { miniatyr: true })
    const klon = fönster.document.importNode(temp, true)
    const scen = klon.classList.contains('presentation-stage') ? klon : klon.firstElementChild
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
      tidtagning.nyBild()
      rita()
      ritaTid()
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
      tidtagning.nyBild()
      rita()
      ritaTid()
      kanal.postMessage({ typ: 'bild', index: nyIndex })
    },
    stäng() {
      städa()
      if (!fönster.closed) fönster.close()
    },
    fönster,
  }
}
