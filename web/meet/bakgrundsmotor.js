// Bakgrundsmotorn: tar kamerans videospår, skiljer personen från rummet och
// lämnar tillbaka ett nytt spår med suddig eller utbytt bakgrund.
//
// Först frågas webbläsaren om den kan göra arbetet själv. Chrome på Windows,
// ChromeOS och nyare macOS kan ibland sudda bakgrunden direkt i mediaspåret,
// och då är det både snyggare och billigare att låta den göra det. Går det
// inte ritas bilden om här, med masken från urskiljning.js.
//
// Motorn mäter hur lång tid varje bildruta tar och trappar ned av sig själv -
// först maskens upplösning, sedan bildens - om maskinen inte hinner med. Når
// den inte en rimlig bildfrekvens ändå stängs effekten av och kameran fortsätter
// utan den. Bilden ska aldrig bli trasig.

import { skapaKantfilter } from './kantfilter.js'
import { maskTillRGBA, maskstorlek, skapaUrskiljning } from './urskiljning.js'

export const BAKGRUNDER = [
  { id: 'av', namn: 'Ingen' },
  { id: 'oskarp', namn: 'Oskarp' },
  { id: 'kontor', namn: 'Kontor' },
  { id: 'himmel', namn: 'Himmel' },
  { id: 'skog', namn: 'Skog' },
]

export const BILDER = {
  kontor: '/meet/bakgrunder/kontor.svg',
  himmel: '/meet/bakgrunder/himmel.svg',
  skog: '/meet/bakgrunder/skog.svg',
}

// En egen uppladdad bakgrund har läget 'egen:<id>' och hämtas från ägarens
// egen adress. Servern svarar bara den som äger bilden.
export const EGEN_PREFIX = 'egen:'

export function ärEgen(läge) {
  return typeof läge === 'string' && läge.startsWith(EGEN_PREFIX)
}

export function egenAdress(läge) {
  return '/api/meet/bakgrunder/' + encodeURIComponent(läge.slice(EGEN_PREFIX.length))
}

// Lägena som ritar en bild bakom personen, de egna inräknade.
export function ärBildläge(läge) {
  return Boolean(BILDER[läge]) || ärEgen(läge)
}

export const OSKÄRPOR = [
  { id: 'latt', namn: 'Lätt', radie: 8 },
  { id: 'mellan', namn: 'Mellan', radie: 16 },
  { id: 'kraftig', namn: 'Kraftig', radie: 28 },
]

// Trappan motorn går nedför när maskinen inte hinner med. `kantbredd` är
// bredden kantfiltret förfinar masken i; 0 stänger av förfiningen helt och
// låter masken skalas upp rakt, som förut. Nedersta steget har den av, så att
// en svag maskin alltid har något billigare att falla tillbaka på innan
// effekten stängs av.
const TRAPPA = [
  { maskbredd: 160, utbredd: 1280, kantbredd: 320 },
  { maskbredd: 160, utbredd: 960, kantbredd: 320 },
  { maskbredd: 112, utbredd: 640, kantbredd: 224 },
  { maskbredd: 80, utbredd: 480, kantbredd: 0 },
]

const MÅLRUTOR = 24
// Oskärpan ritas i en fjärdedels storlek och skalas upp igen.
const SUDDSKALA = 4

export function plattformenKan(spår) {
  try {
    const stöd = navigator.mediaDevices?.getSupportedConstraints?.() ?? {}
    const förmåga = spår?.getCapabilities?.() ?? {}
    const lista = förmåga.backgroundBlur
    return Boolean(stöd.backgroundBlur) && Array.isArray(lista) && lista.includes(true)
  } catch {
    return false
  }
}

export function skapaBakgrundsmotor({ påAvbrott = () => {}, påBesked = () => {}, påTillstånd = () => {} } = {}) {
  let vakthund
  let kontrollvideo
  let video = null
  let duk = null
  let dukCtx = null
  let liten = null
  let litenCtx = null
  let maskDuk = null
  let maskCtx = null
  let maskBild = null
  let sudd = null
  let suddCtx = null
  // Kantfiltret förfinar masken mot kamerabilden i en egen, mellanstor duk.
  let kantfilter = null
  let kant = null
  let kantCtx = null
  let kantDuk = null
  let kantDukCtx = null
  let kantBild = null
  let urskiljning = null
  let ström = null
  let källspår = null
  let löpande = false
  let begäran = null
  let läge = 'av'
  let oskärpa = 'mellan'
  let steg = 0
  let plattform = false
  let bilder = new Map()
  let sagtOm = ''
  // Kantförfiningen går att stänga av. Trappan gör det själv på en svag
  // maskin, och prestandamätningen gör det för att kunna jämföra med och utan
  // på samma maskin.
  let förfining = true

  const mätning = { rutor: 0, tid: 0, mask: 0, kant: 0, start: 0, fps: 0, maskMs: 0, kantMs: 0, rutMs: 0 }
  let trögaRutor = 0
  let mätperioder = 0
  let letatLänge = 0

  function duga() {
    return typeof document !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' &&
      typeof document.createElement('canvas').captureStream === 'function'
  }

  function hämtaBild(id) {
    const adress = BILDER[id] ?? (ärEgen(id) ? egenAdress(id) : null)
    if (!adress) return null
    const fanns = bilder.get(id)
    if (fanns) return fanns
    const bild = new Image()
    bild.decoding = 'async'
    // Bilden ligger bakom sessionen, så den måste hämtas med kakan.
    bild.crossOrigin = 'use-credentials'
    bild.addEventListener('error', () => {
      // En borttagen eller nekad bild ska inte låsa rutan i enfärgat grått
      // för alltid. Säg till, och låt läget falla tillbaka på oskärpa.
      bilder.delete(id)
      if (läge === id) {
        läge = 'oskarp'
        påBesked('Den egna bakgrunden gick inte att hämta. Bakgrunden suddas i stället.')
        rapportera()
      }
    }, { once: true })
    bild.src = adress
    bilder.set(id, bild)
    return bild
  }

  // En bild som tagits bort ska sluta visas direkt, inte först nästa gång
  // sidan laddas om.
  function glömBild(id) {
    bilder.delete(id)
  }

  function sättStorlek() {
    const inst = källspår?.getSettings?.() ?? {}
    const kallbredd = inst.width || 640
    const kallhöjd = inst.height || 360
    const mål = TRAPPA[Math.min(steg, TRAPPA.length - 1)]
    const skala = Math.min(1, mål.utbredd / Math.max(kallbredd, kallhöjd))
    const bredd = Math.max(2, Math.round(kallbredd * skala))
    const höjd = Math.max(2, Math.round(kallhöjd * skala))
    if (duk.width === bredd && duk.height === höjd && urskiljning) return
    duk.width = bredd
    duk.height = höjd
    // Oskärpan ritas i kvartsstorlek och skalas upp. Resultatet är detsamma
    // för ögat, men en fjärdedels yta att sudda i stället för hela.
    sudd.width = Math.max(2, Math.round(duk.width / SUDDSKALA))
    sudd.height = Math.max(2, Math.round(duk.height / SUDDSKALA))
    const m = maskstorlek(duk.width, duk.height, mål.maskbredd)
    if (!urskiljning || urskiljning.bredd !== m.bredd || urskiljning.höjd !== m.höjd) {
      urskiljning = skapaUrskiljning(m)
      liten.width = m.bredd
      liten.height = m.höjd
      maskDuk.width = m.bredd
      maskDuk.height = m.höjd
      maskBild = maskCtx.createImageData(m.bredd, m.höjd)
    }
    sättKantstorlek(m)
  }

  // Kantfiltret arbetar i en mellanstorlek: större än masken, så att kanten
  // får plats, men mindre än duken, så att den inte kostar för mycket. Är
  // duken redan mindre än kantbredden behövs ingen mellanstorlek alls - då
  // förfinas masken direkt i dukens egen upplösning.
  function sättKantstorlek(m) {
    const mål = TRAPPA[Math.min(steg, TRAPPA.length - 1)]
    if (!mål.kantbredd || !förfining) {
      kantfilter = null
      kantBild = null
      return
    }
    const bredd = Math.max(m.bredd, Math.min(duk.width, mål.kantbredd))
    const höjd = Math.max(2, Math.round(bredd * duk.height / Math.max(1, duk.width)))
    if (kantfilter && kant.width === bredd && kant.height === höjd &&
      kantfilter.bredd === bredd) {
      kantfilter.sättStorlek(m.bredd, m.höjd, bredd, höjd)
      return
    }
    // Går förfiningen inte att förbereda ritas masken rakt upp i stället.
    // En effekt utan skarp kant är alltid bättre än ingen bild alls.
    try {
      kant.width = bredd
      kant.height = höjd
      kantDuk.width = bredd
      kantDuk.height = höjd
      kantBild = kantDukCtx.createImageData(bredd, höjd)
      if (!kantfilter) kantfilter = skapaKantfilter()
      kantfilter.fyllVitt(kantBild.data)
      kantfilter.sättStorlek(m.bredd, m.höjd, bredd, höjd)
      kantfilter.glöm()
    } catch {
      kantfilter = null
      kantBild = null
    }
  }

  function ritaBakgrund() {
    const b = duk.width
    const h = duk.height
    if (läge === 'oskarp') {
      const radie = (OSKÄRPOR.find((o) => o.id === oskärpa) ?? OSKÄRPOR[1]).radie *
        Math.max(0.5, b / 1280) / SUDDSKALA
      suddCtx.save()
      suddCtx.filter = `blur(${radie.toFixed(2)}px)`
      // Rita lite större än duken, annars blir kanterna urblekta av suddningen.
      const marg = radie * 2
      suddCtx.drawImage(video, -marg, -marg, sudd.width + marg * 2, sudd.height + marg * 2)
      suddCtx.restore()
      dukCtx.imageSmoothingEnabled = true
      dukCtx.imageSmoothingQuality = 'high'
      dukCtx.drawImage(sudd, 0, 0, b, h)
      return
    }
    const bild = hämtaBild(läge)
    if (bild?.complete && bild.naturalWidth) {
      const skala = Math.max(b / bild.naturalWidth, h / bild.naturalHeight)
      const bb = bild.naturalWidth * skala
      const bh = bild.naturalHeight * skala
      dukCtx.drawImage(bild, (b - bb) / 2, (h - bh) / 2, bb, bh)
      return
    }
    dukCtx.fillStyle = '#2b3138'
    dukCtx.fillRect(0, 0, b, h)
  }

  // Mät den fångade videon, inte bara lyckade ritanrop. Ett levande
  // canvas-spår kan stå helt stilla även när kameran ger nya rutor.
  function bevaka() {
    kontrollvideo = document.createElement('video')
    kontrollvideo.muted = true
    kontrollvideo.playsInline = true
    kontrollvideo.srcObject = ström
    kontrollvideo.play().catch(() => {})
    let senaste = performance.now()
    let antal = 0
    vakthund = setInterval(() => {
      const nu = performance.now()
      const rutor = kontrollvideo.getVideoPlaybackQuality?.().totalVideoFrames ?? kontrollvideo.currentTime
      if (rutor > antal || !källspår.enabled) senaste = nu
      antal = rutor
      if (nu - senaste >= 4000) avbrytEffekt()
    }, 500)
  }

  function avbrytEffekt() {
    läge = 'av'
    stoppa()
    rapportera()
    påAvbrott('Bakgrunden stängdes av. Kameran visas utan effekt.')
  }

  function trappaNer(orsak) {
    if (steg >= TRAPPA.length - 1) {
      avbrytEffekt()
      return
    }
    steg++
    sättStorlek()
    trögaRutor = 0
    mätperioder = 0
    mätning.rutor = 0
    mätning.tid = 0
    mätning.mask = 0
    mätning.kant = 0
    if (orsak) påBesked(orsak)
  }

  function rapportera() {
    påTillstånd({
      läge,
      oskärpa,
      plattform,
      tillstånd: urskiljning?.tillstånd ?? 'startar',
      rumLäst: Boolean(urskiljning?.rumLäst),
      fps: mätning.fps,
      maskMs: mätning.maskMs,
      kantMs: mätning.kantMs,
      rutMs: mätning.rutMs,
      kantbredd: kantfilter ? kant.width : 0,
      steg,
    })
  }

  function rita() {
    if (!löpande) return
    planera()
    if (!video || video.readyState < 2 || !video.videoWidth) return
    const t0 = performance.now()
    let maskTid = 0
    let kantTid = 0
    let säker = false
    let förfinad = false
    try {
      litenCtx.drawImage(video, 0, 0, liten.width, liten.height)
      const ruta = litenCtx.getImageData(0, 0, liten.width, liten.height)
      const t1 = performance.now()
      const mask = urskiljning.mata(ruta.data)
      maskTid = performance.now() - t1
      säker = urskiljning.tillstånd === 'igång'
      if (säker && kantfilter) {
        // Förfina masken mot kamerabilden i mellanstorlek. Går något fel
        // faller vi tillbaka på den grova masken; bilden ska aldrig bli
        // trasig bara för att förfiningen inte gick.
        const t2 = performance.now()
        kantCtx.drawImage(video, 0, 0, kant.width, kant.height)
        kantfilter.läsLedning(kantCtx.getImageData(0, 0, kant.width, kant.height).data)
        kantfilter.läsMask(ruta.data)
        kantfilter.förfina(mask)
        kantfilter.tillRGBA(kantBild.data)
        kantDukCtx.putImageData(kantBild, 0, 0)
        kantTid = performance.now() - t2
        förfinad = true
      }
      if (säker && !förfinad) {
        maskTillRGBA(mask, maskBild.data)
        maskCtx.putImageData(maskBild, 0, 0)
      }
    } catch {
      säker = false
      förfinad = false
    }

    if (!säker) {
      // Visa bara den valda bakgrunden tills personen går att urskilja.
      dukCtx.globalCompositeOperation = 'source-over'
      ritaBakgrund()
      letatLänge++
      if (letatLänge === MÅLRUTOR * 4) {
        påBesked('Rör dig gärna lite, så hittar bakgrunden dig.')
      }
    } else {
      letatLänge = 0
      // Allt ritas på samma duk, i tre drag: kamerabilden, masken som klipper
      // bort rummet, och bakgrunden som läggs in under. Det är ett drag
      // mindre än att klippa ut personen på en egen duk först.
      dukCtx.globalCompositeOperation = 'source-over'
      dukCtx.clearRect(0, 0, duk.width, duk.height)
      dukCtx.drawImage(video, 0, 0, duk.width, duk.height)
      dukCtx.globalCompositeOperation = 'destination-in'
      dukCtx.imageSmoothingEnabled = true
      dukCtx.imageSmoothingQuality = 'high'
      dukCtx.drawImage(förfinad ? kantDuk : maskDuk, 0, 0, duk.width, duk.height)
      dukCtx.globalCompositeOperation = 'destination-over'
      ritaBakgrund()
      dukCtx.globalCompositeOperation = 'source-over'
    }

    const rutTid = performance.now() - t0
    mätning.rutor++
    mätning.tid += rutTid
    mätning.mask += maskTid
    mätning.kant += kantTid
    if (mätning.rutor >= MÅLRUTOR) {
      const nu = performance.now()
      mätning.fps = mätning.start ? mätning.rutor * 1000 / (nu - mätning.start) : 0
      mätning.maskMs = mätning.mask / mätning.rutor
      mätning.kantMs = mätning.kant / mätning.rutor
      mätning.rutMs = mätning.tid / mätning.rutor
      mätning.start = nu
      mätning.rutor = 0
      mätning.tid = 0
      mätning.mask = 0
      mätning.kant = 0
      mätperioder++
      // Trappa bara ned när bildfrekvensen faktiskt är för låg och det är det
      // egna ritandet som tar tiden. Tar ritandet 15 ms men kameran ändå ger
      // 30 rutor i sekunden är allt som det ska.
      const egenAndel = mätning.rutMs * mätning.fps / 1000
      const försent = mätning.fps < MÅLRUTOR - 2 && egenAndel > 0.6
      // Första mätperioden räknas inte: då ingår uppstart och bilduppslagning.
      if (mätperioder > 1 && försent) trögaRutor++
      else trögaRutor = 0
      if (trögaRutor >= 2) trappaNer('Bakgrunden ritas i lägre upplösning för att hinna med.')
      rapportera()
    }
  }

  function planera() {
    if (!löpande) return
    if (video.requestVideoFrameCallback) {
      begäran = { typ: 'video', id: video.requestVideoFrameCallback(() => rita()) }
    } else {
      begäran = { typ: 'ram', id: requestAnimationFrame(() => rita()) }
    }
  }

  function avbryt() {
    if (!begäran) return
    if (begäran.typ === 'video') video?.cancelVideoFrameCallback?.(begäran.id)
    else cancelAnimationFrame(begäran.id)
    begäran = null
  }

  async function användPlattform(på) {
    try {
      await källspår.applyConstraints({ advanced: [{ backgroundBlur: på }] })
      return källspår.getSettings?.().backgroundBlur === på
    } catch {
      return false
    }
  }

  // Startar motorn på ett kamerasspår och svarar med spåret som ska skickas.
  // Är läget 'av', eller går det inte att rita här, kommer kamerans eget spår
  // tillbaka oförändrat.
  async function starta(spår, val = {}) {
    if (källspår !== spår && plattform) await stoppa()
    källspår = spår
    if (val.läge !== undefined) läge = val.läge
    if (val.oskärpa !== undefined) oskärpa = val.oskärpa
    if (!spår || läge === 'av') {
      await stoppa()
      return spår ?? null
    }
    if (läge === 'oskarp' && plattformenKan(spår) && await användPlattform(true)) {
      await stoppa({ behållSpår: true })
      plattform = true
      rapportera()
      return spår
    }
    if (plattform) await användPlattform(false)
    plattform = false
    if (!duga()) {
      if (sagtOm !== 'kan-inte') {
        sagtOm = 'kan-inte'
        påBesked('Webbläsaren klarar inte bakgrundseffekter. Kameran fungerar ändå.')
      }
      läge = 'av'
      rapportera()
      return spår
    }
    if (!video) {
      video = document.createElement('video')
      video.muted = true
      video.playsInline = true
      duk = document.createElement('canvas')
      dukCtx = duk.getContext('2d')
      liten = document.createElement('canvas')
      litenCtx = liten.getContext('2d', { willReadFrequently: true })
      maskDuk = document.createElement('canvas')
      maskCtx = maskDuk.getContext('2d')
      sudd = document.createElement('canvas')
      suddCtx = sudd.getContext('2d')
      kant = document.createElement('canvas')
      kantCtx = kant.getContext('2d', { willReadFrequently: true })
      kantDuk = document.createElement('canvas')
      kantDukCtx = kantDuk.getContext('2d')
    }
    hämtaBild(läge)
    if (!ström) steg = 0
    const nyKälla = video.srcObject?.getVideoTracks()[0] !== spår
    if (nyKälla) {
      avbryt()
      urskiljning = null
      // En ny kamera betyder en ny bild. Kantfiltrets minne av föregående
      // ruta hör till den gamla och får inte blandas in i den nya.
      kantfilter?.glöm()
      video.srcObject = new MediaStream([spår])
      video.play().catch(() => {})
    }
    sättStorlek()
    if (!ström) {
      löpande = true
      mätperioder = 0
      trögaRutor = 0
      Object.assign(mätning, { rutor: 0, tid: 0, mask: 0, kant: 0, start: performance.now(), fps: 0, maskMs: 0, kantMs: 0, rutMs: 0 })
      ström = duk.captureStream(MÅLRUTOR)
      bevaka()
    }
    if (!begäran) rita()
    rapportera()
    return ström.getVideoTracks()[0] ?? spår
  }

  async function stoppa({ behållSpår = false } = {}) {
    löpande = false
    clearInterval(vakthund)
    if (kontrollvideo) {
      kontrollvideo.srcObject = null
      kontrollvideo = null
    }
    avbryt()
    if (ström) {
      for (const spår of ström.getTracks()) spår.stop()
      ström = null
    }
    if (video) {
      video.pause?.()
      video.srcObject = null
    }
    if (!behållSpår && plattform && källspår) {
      await användPlattform(false)
    }
    plattform = false
    letatLänge = 0
    kantfilter?.glöm()
  }

  function sättLäge(nytt) {
    läge = nytt
    if (nytt !== 'av') hämtaBild(nytt)
    rapportera()
  }

  function sättOskärpa(nytt) {
    oskärpa = nytt
    rapportera()
  }

  // Läser in rummet utan människor i det. Då blir urskiljningen betydligt
  // säkrare, särskilt för den som sitter stilla.
  function lärRum() {
    if (!urskiljning || !video || video.readyState < 2) return false
    try {
      litenCtx.drawImage(video, 0, 0, liten.width, liten.height)
      urskiljning.lärRum(litenCtx.getImageData(0, 0, liten.width, liten.height).data)
      rapportera()
      return true
    } catch {
      return false
    }
  }

  function glömRum() {
    urskiljning?.glömRum()
    rapportera()
  }

  return {
    starta,
    stoppa,
    sättLäge,
    sättOskärpa,
    glömBild,
    // Av och på för kantförfiningen. Används av prestandamätningen.
    sättFörfining(på) {
      if (förfining === Boolean(på)) return
      förfining = Boolean(på)
      if (urskiljning) sättKantstorlek({ bredd: urskiljning.bredd, höjd: urskiljning.höjd })
    },
    get förfining() { return Boolean(kantfilter) },
    lärRum,
    glömRum,
    get läge() { return läge },
    get oskärpa() { return oskärpa },
    get plattform() { return plattform },
    get igång() { return löpande },
    get spår() { return ström?.getVideoTracks()[0] ?? null },
    get mätning() {
      return {
        ...mätning,
        steg,
        tillstånd: urskiljning?.tillstånd ?? 'startar',
        utbredd: duk?.width ?? 0,
        maskbredd: urskiljning?.bredd ?? 0,
        kantbredd: kantfilter ? kant.width : 0,
      }
    },
  }
}
