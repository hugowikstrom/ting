// Markeringarna lever bara så länge strömmen är öppen. Samla snabba
// musrörelser och låt högst en begäran i taget vara på väg.
export function skapaNärvaro(modell, rutnat, adress, klient, visaAvatarer) {
  let personer = []
  let timer, senaste, skickar = false, ansluten = false
  const lager = document.createElement('div')
  lager.className = 'ark-narvaro'
  rutnat.yta.append(lager)

  function rita() {
    lager.replaceChildren()
    const blad = modell.aktuelltBlad()
    for (const { namn, farg, markering: m } of personer) {
      if (!m || m.blad !== blad.namn || m.slut.kol > blad.kolumner || m.slut.rad > blad.rader) continue
      const a = rutnat.positionFör(m.start)
      const b = rutnat.positionFör(m.slut)
      const ram = document.createElement('div')
      ram.className = 'ark-markering'
      Object.assign(ram.style, {
        left: a.left + 'px', top: a.top + 'px',
        width: b.left + b.width - a.left + 'px', height: b.top + b.height - a.top + 'px',
        borderColor: farg,
      })
      const skylt = document.createElement('span')
      skylt.textContent = namn
      skylt.style.borderLeftColor = farg
      if (a.top - rutnat.kropp.scrollTop < 24) skylt.style.top = '100%'
      ram.append(skylt)
      lager.append(ram)
    }
  }

  function skicka() {
    if (!ansluten || timer || skickar) return
    timer = setTimeout(async () => {
      timer = null
      const { start, slut } = modell.urval().omrade
      const body = JSON.stringify({ blad: modell.data.aktivaBlad, start, slut })
      if (senaste === body || !ansluten) return
      senaste = body
      skickar = true
      try {
        await fetch(adress, { method: 'POST', headers: { 'content-type': 'application/json' }, body })
      } catch {
        // Nästa anslutning skickar alltid aktuell markering.
      } finally {
        skickar = false
        skicka()
      }
    }, 90)
  }

  modell.paAndring(() => { skicka(); rita() })
  rutnat.kropp.addEventListener('scroll', rita, { passive: true })
  return {
    lista(lista, ny = false) {
      personer = lista.filter(p => p.klientId !== klient)
      visaAvatarer(personer)
      rita()
      if (ny) {
        senaste = null
        ansluten = true
        skicka()
      }
    },
    markera({ klientId, markering }) {
      const person = personer.find(p => p.klientId === klientId)
      if (person) person.markering = markering
      rita()
    },
    kopplaFrån() {
      ansluten = false
      personer = []
      visaAvatarer([])
      rita()
    },
  }
}
