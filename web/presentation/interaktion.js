// Musinteraktion på duken: markera, flytta, ändra storlek och rotera.
// Modellen uppdateras under dragningen med en gruppnyckel, så en dragning
// blir ett enda ångra-steg.

function klipp(värde, min, max) {
  return Math.min(max, Math.max(min, värde))
}

// rutnät() ger rutans storlek i dukens pixlar, eller 0 när inget rutnät är
// på. Rita använder det; Presentationer skickar inget och fäster bara mot
// bildens kanter, mitten och de andra objekten som förut.
export function kopplaInteraktion({ stage, modell, duk, index, påÄndra, rutnät = () => 0 }) {
  let aktiv = null
  let senasteKlick = null

  function skala() {
    const data = modell.data()
    const rekt = stage.getBoundingClientRect()
    return {
      x: rekt.width / Math.max(1, data.storlek.bredd),
      y: rekt.height / Math.max(1, data.storlek.hojd),
      rekt,
    }
  }

  function elementModell(id) {
    return modell.data().slides[index()]?.element.find((element) => element.id === id) ?? null
  }

  const SNAP = 6

  function guider() {
    let x = stage.querySelector('.p-guide-x')
    let y = stage.querySelector('.p-guide-y')
    if (!x) {
      x = document.createElement('div')
      x.className = 'p-guide p-guide-x'
      stage.append(x)
    }
    if (!y) {
      y = document.createElement('div')
      y.className = 'p-guide p-guide-y'
      stage.append(y)
    }
    return { x, y }
  }

  function snappa(x, y, bredd, hojd, egna) {
    const data = modell.data()
    const W = data.storlek.bredd
    const H = data.storlek.hojd
    const xs = [0, (W - bredd) / 2, W - bredd]
    const ys = [0, (H - hojd) / 2, H - hojd]
    // Ett påslaget rutnät fäster alltid, inte bara inom SNAP: annars
    // hamnar objekten mellan rutorna och rutnätet blir meningslöst.
    // Stödlinjer och de andra objekten får fortfarande ta över när de
    // ligger närmare.
    const steg = rutnät()
    if (steg > 0) {
      x = Math.round(x / steg) * steg
      y = Math.round(y / steg) * steg
    }
    for (const element of data.slides[index()]?.element ?? []) {
      if (egna.includes(element.id)) continue
      xs.push(element.x, element.x + element.bredd / 2 - bredd / 2, element.x + element.bredd - bredd)
      ys.push(element.y, element.y + element.hojd / 2 - hojd / 2, element.y + element.hojd - hojd)
    }
    const närmast = (värde, kandidater) => {
      let bäst = null
      for (const kandidat of kandidater) {
        const avstånd = Math.abs(kandidat - värde)
        if (avstånd <= SNAP && (!bäst || avstånd < bäst.avstånd)) {
          bäst = { värde: kandidat, avstånd }
        }
      }
      return bäst
    }
    const xTräff = närmast(x, xs)
    const yTräff = närmast(y, ys)
    return {
      x: Math.round(xTräff ? xTräff.värde : x),
      y: Math.round(yTräff ? yTräff.värde : y),
      guider: {
        x: xTräff ? xTräff.värde + bredd / 2 : null,
        y: yTräff ? yTräff.värde + hojd / 2 : null,
        vy: yTräff ? yTräff.värde : null,
        hx: xTräff ? xTräff.värde : null,
      },
    }
  }

  function visaGuider(g) {
    const { x, y } = guider()
    if (g.guider.x !== null) {
      x.style.display = 'block'
      x.style.left = `${g.guider.x}px`
    } else {
      x.style.display = 'none'
    }
    if (g.guider.y !== null) {
      y.style.display = 'block'
      y.style.top = `${g.guider.y}px`
    } else {
      y.style.display = 'none'
    }
  }

  function döljGuider() {
    const { x, y } = guider()
    x.style.display = 'none'
    y.style.display = 'none'
  }


  function påPointerDown(händelse) {
    const handtag = händelse.target.closest?.('[data-handle]')
    const elementNode = händelse.target.closest?.('.p-element')

    if (!elementNode) {
      duk.avmarkera()
      return
    }

    if (händelse.target.closest?.('[contenteditable="true"]')) return

    const id = elementNode.dataset.id
    const element = elementModell(id)
    if (!element) return

    // Dubbelklick på en textruta går in i textläge. Vi känner igen det själva
    // eftersom dragningen fångar pekaren och kan störa webbläsarens dblclick.
    const nu = performance.now()
    if (
      (element.typ === 'text' || element.typ === 'tabell') &&
      senasteKlick &&
      senasteKlick.id === id &&
      nu - senasteKlick.tid < 450
    ) {
      senasteKlick = null
      duk.välj(id)
      if (element.typ === 'text') {
        duk.börjaRedigera(id)
      } else {
        händelse.target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      }
      return
    }
    senasteKlick = { id, tid: nu }

    if (handtag) {
      duk.välj(id)
      aktiv = {
        typ: handtag.dataset.handle,
        id,
        start: {
          x: element.x,
          y: element.y,
          bredd: element.bredd,
          hojd: element.hojd,
          rotation: element.rotation ?? 0,
          px: händelse.clientX,
          py: händelse.clientY,
        },
        skala: skala(),
      }
      händelse.preventDefault()
      händelse.stopPropagation()
      stage.setPointerCapture?.(händelse.pointerId)
      return
    }

    duk.välj(id, { tillägg: händelse.shiftKey })
    const valda = duk.valda?.() ?? []
    if (!valda.includes(id)) return
    const starter = (valda.length ? valda : [id])
      .map((id2) => elementModell(id2))
      .filter(Boolean)
      .map((element2) => ({
        id: element2.id,
        x: element2.x,
        y: element2.y,
        bredd: element2.bredd,
        hojd: element2.hojd,
      }))
    aktiv = {
      typ: 'flytta',
      id,
      starter,
      start: {
        x: element.x,
        y: element.y,
        bredd: element.bredd,
        hojd: element.hojd,
        rotation: element.rotation ?? 0,
        px: händelse.clientX,
        py: händelse.clientY,
      },
      skala: skala(),
    }
    händelse.preventDefault()
    stage.setPointerCapture?.(händelse.pointerId)
  }

  function påPointerMove(händelse) {
    if (!aktiv) return
    const { start, typ, id } = aktiv
    const skalaNu = aktiv.skala
    const dx = (händelse.clientX - start.px) / skalaNu.x
    const dy = (händelse.clientY - start.py) / skalaNu.y
    const indexNu = index()

    if (typ === 'flytta') {
      const g = snappa(
        start.x + dx,
        start.y + dy,
        start.bredd,
        start.hojd,
        (aktiv.starter ?? [{ id }]).map((post) => post.id),
      )
      const ddx = g.x - start.x
      const ddy = g.y - start.y
      for (const post of aktiv.starter ?? [{ id, x: start.x, y: start.y }]) {
        const x = Math.round(post.x + ddx)
        const y = Math.round(post.y + ddy)
        modell.uppdateraElement(indexNu, post.id, { x, y }, `drag:${post.id}`)
        duk.flyttaElement(post.id, x, y)
      }
      visaGuider(g)
      påÄndra('drag')
      return
    }

    if (typ === 'rot') {
      const centerX = skalaNu.rekt.left + (start.x + start.bredd / 2) * skalaNu.x
      const centerY = skalaNu.rekt.top + (start.y + start.hojd / 2) * skalaNu.y
      const vinkel = Math.atan2(händelse.clientY - centerY, händelse.clientX - centerX) * 180 / Math.PI
      let rotation = Math.round(vinkel + 90)
      if (händelse.shiftKey) rotation = Math.round(rotation / 15) * 15
      rotation = klipp(((rotation + 180) % 360 + 360) % 360 - 180, -360, 360)
      modell.uppdateraElement(indexNu, id, { rotation }, `drag:${id}`)
      duk.ändraStorlek(id, start.x, start.y, start.bredd, start.hojd, rotation)
      påÄndra('drag')
      return
    }

    let x = start.x
    let y = start.y
    let bredd = start.bredd
    let hojd = start.hojd

    if (start.rotation) {
      // Roterade element ändras i sin egen axel; mitten hålls fast så att
      // ankarpunkten inte hoppar när handtaget dras.
      const vinkel = start.rotation * Math.PI / 180
      const lokalDx = dx * Math.cos(vinkel) + dy * Math.sin(vinkel)
      const lokalDy = -dx * Math.sin(vinkel) + dy * Math.cos(vinkel)
      if (typ.includes('e')) bredd = Math.max(20, start.bredd + lokalDx)
      if (typ.includes('w')) bredd = Math.max(20, start.bredd - lokalDx)
      if (typ.includes('s')) hojd = Math.max(20, start.hojd + lokalDy)
      if (typ.includes('n')) hojd = Math.max(20, start.hojd - lokalDy)
      x = start.x + (start.bredd - bredd) / 2
      y = start.y + (start.hojd - hojd) / 2
    } else {
      if (typ.includes('e')) bredd = Math.max(20, start.bredd + dx)
      if (typ.includes('s')) hojd = Math.max(20, start.hojd + dy)
      if (typ.includes('w')) {
        bredd = Math.max(20, start.bredd - dx)
        x = start.x + (start.bredd - bredd)
      }
      if (typ.includes('n')) {
        hojd = Math.max(20, start.hojd - dy)
        y = start.y + (start.hojd - hojd)
      }
    }

    const steg = rutnät()
    const till = (värde, minsta = 0) => (steg > 0
      ? Math.max(minsta, Math.round(värde / steg) * steg)
      : Math.round(värde))
    x = till(x, -Infinity)
    y = till(y, -Infinity)
    bredd = till(bredd, steg || 20)
    hojd = till(hojd, steg || 20)

    modell.uppdateraElement(indexNu, id, { x, y, bredd, hojd }, `drag:${id}`)
    duk.ändraStorlek(id, x, y, bredd, hojd)
    påÄndra('drag')
  }

  function påPointerUp() {
    if (!aktiv) return
    aktiv = null
    döljGuider()
    påÄndra('drag-slut')
  }

  stage.addEventListener('pointerdown', påPointerDown)
  stage.addEventListener('pointermove', påPointerMove)
  stage.addEventListener('pointerup', påPointerUp)
  stage.addEventListener('pointercancel', påPointerUp)

  return {
    stäng: () => {
      stage.removeEventListener('pointerdown', påPointerDown)
      stage.removeEventListener('pointermove', påPointerMove)
      stage.removeEventListener('pointerup', påPointerUp)
      stage.removeEventListener('pointercancel', påPointerUp)
    },
  }
}
