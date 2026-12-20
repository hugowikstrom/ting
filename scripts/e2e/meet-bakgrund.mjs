// En helt stilla röd kamera avslöjar om originalbilden släpps igenom.
// Ge sedan motorn en fungerande kamera men en duk som aldrig skickar bild.
export async function provaBakgrund(sida, e2e) {
  const skyddad = await sida.evaluate(async () => {
    const { skapaBakgrundsmotor } = await import('/meet/bakgrundsmotor.js')
    const kamera = document.createElement('canvas')
    const ctx = kamera.getContext('2d')
    ctx.fillStyle = 'red'
    const mata = () => ctx.fillRect(0, 0, 300, 150)
    const timer = setInterval(mata, 40)
    const [spår] = kamera.captureStream(25).getTracks()
    let glömd = false
    const motor = skapaBakgrundsmotor({ påTillstånd: info => { glömd = !info.rumLäst } })
    const ut = await motor.starta(spår, { läge: 'kontor' })
    const läsare = new MediaStreamTrackProcessor({ track: ut }).readable.getReader()
    const { value: ruta } = await läsare.read()
    const prov = document.createElement('canvas').getContext('2d')
    prov.drawImage(ruta, 0, 0)
    ruta.close()
    await läsare.cancel()
    const inläst = motor.lärRum()
    const annan = spår.clone()
    await motor.starta(annan, { läge: 'himmel' })
    annan.stop()
    clearInterval(timer)
    await motor.stoppa()
    spår.stop()
    return { dold: prov.getImageData(10, 10, 1, 1).data[0] < 245, inläst, glömd }
  })
  e2e.kolla('osäker mask visar bakgrunden utan den röda kameran', skyddad.dold)
  e2e.kolla('kamerabyte glömmer rumsbilden', skyddad.inläst && skyddad.glömd)
}

export async function provaStopp(sida, e2e) {
  await sida.evaluate(() => {
    const prototyp = HTMLCanvasElement.prototype
    const fånga = prototyp.captureStream
    prototyp.captureStream = function () {
      prototyp.captureStream = fånga
      return fånga.call(document.createElement('canvas'), 0)
    }
  })
  await sida.click('#kontroll-bakgrund')
  await sida.click('[data-bakgrund="himmel"]')
  await sida.waitForFunction(() => window.tingBakgrundsmotor.igång)
  const återställd = await sida.waitForFunction(() => {
    const video = document.querySelector('.video-tile video')
    return !window.tingBakgrundsmotor.igång && video.videoWidth > 0 &&
      video.srcObject.getVideoTracks()[0] === window.kameraspår &&
      !document.querySelector('#kontroll-bakgrund').classList.contains('aktiv') &&
      document.querySelector('#rum-status').textContent.includes('utan effekt') &&
      window.samtal.some(pc => pc.getSenders().some(s => s.track === video.srcObject.getVideoTracks()[0]))
  }, null, { timeout: 8000 }).catch(() => false)
  e2e.kolla('stannat utspår återställer kameran hos sändare och förhandsvisning', Boolean(återställd))
}
