import { test } from 'node:test'
import assert from 'node:assert/strict'
import { skapaBakgrundsmotor } from '../../web/meet/bakgrundsmotor.js'

test('sista nedtrappningen stoppar ritning och utspår en gång', async () => {
  let tid = 0
  let nästa
  let avbrott = 0
  let stopp = 0
  const ut = { stop() { stopp++ } }
  const duk = {
    captureStream: () => ({ getTracks: () => [ut], getVideoTracks: () => [ut] }),
    getContext: () => ({
      createImageData: (b, h) => ({ data: new Uint8ClampedArray(b * h * 4) }),
      drawImage() {},
      fillRect() {},
      getImageData() { tid += 80; throw new Error('Osäker mask') },
    }),
  }
  globalThis.HTMLCanvasElement = class {}
  // Bilderna lyssnar efter fel, så att en borttagen egen bakgrund kan falla
  // tillbaka på oskärpa. Attrappen måste kunna ta emot lyssnaren.
  globalThis.Image = class { addEventListener() {} }
  globalThis.MediaStream = class {}
  globalThis.performance = { now: () => tid }
  globalThis.document = {
    createElement: typ => typ === 'canvas' ? { ...duk } : {
      readyState: 2, videoWidth: 640, async play() {},
      requestVideoFrameCallback(fn) { nästa = fn; return 1 },
      cancelVideoFrameCallback() { nästa = null },
    },
  }
  const motor = skapaBakgrundsmotor({ påAvbrott: () => avbrott++ })
  try {
    await motor.starta({ enabled: true }, { läge: 'skog' })
    for (let i = 0; i < 300 && nästa; i++) nästa()
    assert.equal(motor.mätning.steg, 3)
    assert.equal(motor.igång, false)
    assert.equal(motor.läge, 'av')
    assert.equal(nästa, null)
    assert.equal(stopp, 1)
    assert.equal(avbrott, 1)
  } finally {
    await motor.stoppa()
  }
})

// En gemensam attrapp för de övriga proven. Duken räknar storlekarna som
// sätts, så att trappans kantbredder går att läsa av.
function skapaAttrapp({ getImageData } = {}) {
  let tid = 0
  const ut = { stop() {} }
  const dukar = []
  function nyDuk() {
    const d = {
      width: 0,
      height: 0,
      captureStream: () => ({ getTracks: () => [ut], getVideoTracks: () => [ut] }),
      getContext: () => ({
        createImageData: (b, h) => ({ data: new Uint8ClampedArray(b * h * 4) }),
        drawImage() {},
        fillRect() {},
        clearRect() {},
        save() {},
        restore() {},
        putImageData() {},
        getImageData: getImageData ?? ((x, y, b, h) => ({ data: new Uint8ClampedArray(b * h * 4) })),
      }),
    }
    dukar.push(d)
    return d
  }
  let nästa = null
  globalThis.HTMLCanvasElement = class {}
  globalThis.Image = class { addEventListener() {} }
  globalThis.MediaStream = class {
    constructor(spår = []) { this.spår = spår }
    getVideoTracks() { return this.spår }
  }
  globalThis.performance = { now: () => (tid += 1) }
  globalThis.document = {
    createElement: (typ) => typ === 'canvas' ? nyDuk() : {
      readyState: 2, videoWidth: 1280, videoHeight: 720, async play() {}, pause() {},
      requestVideoFrameCallback(fn) { nästa = fn; return 1 },
      cancelVideoFrameCallback() { nästa = null },
    },
  }
  return { dukar, rita: () => nästa?.(), get nästa() { return nästa } }
}

const SPÅR = { enabled: true, getSettings: () => ({ width: 1280, height: 720 }) }

test('kantfiltret sätts upp i trappans bredd och mäts för sig', async () => {
  skapaAttrapp()
  const motor = skapaBakgrundsmotor()
  try {
    await motor.starta(SPÅR, { läge: 'skog' })
    assert.equal(motor.mätning.maskbredd, 160, 'masken räknas i 160 bildpunkter')
    assert.equal(motor.mätning.kantbredd, 320, 'förfiningen görs i 320')
    assert.equal(motor.förfining, true)
  } finally {
    await motor.stoppa()
  }
})

test('förfiningen går att stänga av, och masken ritas då rakt upp', async () => {
  skapaAttrapp()
  const motor = skapaBakgrundsmotor()
  try {
    await motor.starta(SPÅR, { läge: 'skog' })
    assert.equal(motor.mätning.kantbredd, 320)
    motor.sättFörfining(false)
    assert.equal(motor.förfining, false)
    assert.equal(motor.mätning.kantbredd, 0, 'ingen kantduk kvar')
    assert.equal(motor.mätning.maskbredd, 160, 'masken räknas som förut')
    motor.sättFörfining(true)
    assert.equal(motor.mätning.kantbredd, 320)
  } finally {
    await motor.stoppa()
  }
})

test('en trasig kantduk stänger av förfiningen i stället för att kasta', async () => {
  skapaAttrapp()
  const motor = skapaBakgrundsmotor()
  // Låt uppsättningen av kantduken gå sönder efter att motorn skapats.
  // Dukarna skapas i ordning: duga()s prov, duk, liten, maskDuk, sudd,
  // kant och sist kantDuk - den sjunde.
  const skapa = globalThis.document.createElement
  let antal = 0
  globalThis.document.createElement = (typ) => {
    const el = skapa(typ)
    if (typ === 'canvas' && ++antal === 7) {
      el.getContext = () => ({
        createImageData() { throw new Error('Slut på minne') },
        drawImage() {}, fillRect() {}, clearRect() {}, putImageData() {},
        getImageData: (x, y, b, h) => ({ data: new Uint8ClampedArray(b * h * 4) }),
      })
    }
    return el
  }
  try {
    // Ska inte kasta: bilden är viktigare än den skarpa kanten.
    const spår = await motor.starta(SPÅR, { läge: 'skog' })
    assert.ok(spår, 'ett utspår ska komma tillbaka ändå')
    assert.equal(motor.förfining, false, 'förfiningen ska ha stängts av')
  } finally {
    globalThis.document.createElement = skapa
    await motor.stoppa()
  }
})

test('ett kamerabyte glömmer kantfiltrets minne av föregående ruta', async () => {
  skapaAttrapp()
  const motor = skapaBakgrundsmotor()
  try {
    await motor.starta(SPÅR, { läge: 'skog' })
    const annat = { enabled: true, getSettings: () => ({ width: 1280, height: 720 }) }
    await motor.starta(annat, { läge: 'skog' })
    // Ingen krasch, och förfiningen är igång igen på den nya kameran.
    assert.equal(motor.förfining, true)
    assert.equal(motor.mätning.kantbredd, 320)
  } finally {
    await motor.stoppa()
  }
})

test('egna bakgrunder känns igen och hämtas från ägarens egen adress', async () => {
  const { ärEgen, egenAdress, ärBildläge } = await import('../../web/meet/bakgrundsmotor.js')
  assert.equal(ärEgen('egen:abc'), true)
  assert.equal(ärEgen('skog'), false)
  assert.equal(ärEgen('av'), false)
  assert.equal(egenAdress('egen:abc-123'), '/api/meet/bakgrunder/abc-123')
  // Ett id med tecken som behöver kodas ska kodas, inte skickas rått.
  assert.equal(egenAdress('egen:a/b'), '/api/meet/bakgrunder/a%2Fb')
  assert.equal(ärBildläge('skog'), true)
  assert.equal(ärBildläge('egen:abc'), true)
  assert.equal(ärBildläge('oskarp'), false)
  assert.equal(ärBildläge('av'), false)
})
