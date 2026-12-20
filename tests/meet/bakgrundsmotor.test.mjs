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
      createImageData: () => ({}),
      drawImage() {},
      fillRect() {},
      getImageData() { tid += 80; throw new Error('Osäker mask') },
    }),
  }
  globalThis.HTMLCanvasElement = class {}
  globalThis.Image = class {}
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
