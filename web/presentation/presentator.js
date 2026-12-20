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
  // Samma tema som huvudfönstret, och samma språk för skärmläsaren.
  fönster.document.documentElement.lang = 'sv'
  const tema = document.documentElement.dataset.tema
  if (tema) fönster.document.documentElement.dataset.tema = tema
  fönster.document.head.insertAdjacentHTML('beforeend', `
    <meta charset="utf-8">
    <link rel="stylesheet" href="${location.origin}/teman.css">
    <link rel="stylesheet" href="${location.origin}/stil.css">
    <link rel="stylesheet" href="${location.origin}/granssnitt.css">
    <link rel="stylesheet" href="${location.origin}/presentation/presentation.css">
    <link rel="stylesheet" href="${location.origin}/presentation/presentator.css">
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
