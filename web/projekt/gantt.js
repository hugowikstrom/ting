// Gnattschema: ett handbyggt tidslinjediagram utan externa bibliotek (ting
// har inga npm-beroenden). Fyra lager staplas i DOM:n — faskolumn saknas
// här, den ritas i tasklistan (app.js); detta är bara tidsaxel + staplar +
// beroendepilar + dagens datum.

export const RADHOJD = 36

const DAG_MS = 24 * 60 * 60 * 1000
// Längsta tidslinje som ritas. Ett felskrivet årtal (2206 i stället för 2026)
// skulle annars ge hundratusentals dagrutor och låsa sidan.
export const MAX_DAGAR = 3 * 366

const ZOOMER = {
  vecka: { dagbredd: 32 },
  manad: { dagbredd: 10 },
}

function tillDatum(iso) {
  const [år, månad, dag] = iso.split('-').map(Number)
  return new Date(år, månad - 1, dag)
}

function diffDagar(a, b) {
  return Math.round((tillDatum(b) - tillDatum(a)) / DAG_MS)
}

function iDag() {
  const nu = new Date()
  return `${nu.getFullYear()}-${String(nu.getMonth() + 1).padStart(2, '0')}-${String(nu.getDate()).padStart(2, '0')}`
}

function läggTillDagar(iso, antal) {
  const d = tillDatum(iso)
  d.setDate(d.getDate() + antal)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const MÅNADSNAMN = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

// Rätvinklad beroendepil mellan två staplar. Normalfallet går rakt ut till
// höger, ner/upp till målraden och in i stapeln. När målet börjar innan
// källan slutar (ett "bakåt"-beroende som annars skulle rita linjen rakt
// genom staplarna) loopas pilen i stället utanför radbandet och kommer in
// i målstapeln från vänster — samma princip som etablerade gnattbibliotek
// använder, fast med räta linjer i stället för kurvor.
function beräknaPilväg(från, till, radhöjd = RADHOJD) {
  const x1 = från.vänster + från.bredd
  const y1 = från.mittY
  const x2 = till.vänster
  const y2 = till.mittY

  if (x2 - x1 >= 16) {
    const midX = x1 + Math.max(10, (x2 - x1) / 2)
    return `M ${x1} ${y1} H ${midX} V ${y2} H ${x2 - 6}`
  }

  // Den LÅNGA vertikala sträckan läggs vid runtX (väster om både källa och
  // mål), inte nära x1 — annars skär den rakt igenom staplar på
  // mellanliggande rader när målet ligger flera rader längre ner (t.ex. en
  // milstolpe som beror på en uppgift några rader ovanför). Bara ett kort
  // steg tas vid stubX innan den svänger vänster, så källans egen kant
  // rensas utan att dra linjen genom något annat.
  const marginal = 14
  const stubX = x1 + marginal
  const runtX = Math.min(x1, x2) - marginal
  const kortSteg = radhöjd / 2 - 4
  const mellanY = y2 >= y1 ? y1 + kortSteg : y1 - kortSteg
  return `M ${x1} ${y1} H ${stubX} V ${mellanY} H ${runtX} V ${y2} H ${x2 - 6}`
}

function beräknaIntervall(rader) {
  const alla = rader.filter((r) => r.typ === 'uppgift')
  if (!alla.length) {
    const start = iDag()
    return { start: läggTillDagar(start, -3), slut: läggTillDagar(start, 28) }
  }
  let min = alla[0].uppgift.start
  let max = alla[0].uppgift.slut
  for (const r of alla) {
    if (r.uppgift.start < min) min = r.uppgift.start
    if (r.uppgift.slut > max) max = r.uppgift.slut
  }
  const start = läggTillDagar(min, -2)
  const slut = läggTillDagar(max, 5)
  if (diffDagar(start, slut) + 1 > MAX_DAGAR) {
    return { start, slut: läggTillDagar(start, MAX_DAGAR - 1), avkortad: true }
  }
  return { start, slut }
}

export function skapaGantt({ element, påKlicka = () => {}, påÄndraDatum = () => {} }) {
  let zoom = 'vecka'

  function sättZoom(nyZoom) {
    zoom = ZOOMER[nyZoom] ? nyZoom : 'vecka'
  }

  let idagVänster = null

  // Rullar schemat så att dagens datum hamnar en tredjedel in från vänster.
  // Ger false när idag ligger utanför den ritade tidslinjen.
  function gåTillIdag() {
    if (idagVänster === null) return false
    element.scrollLeft = Math.max(0, idagVänster - element.clientWidth / 3)
    return true
  }

  function rita(rader, kritiska = new Set(), försenade = new Set(), baslinje = null) {
    // Schemat ritas om från grunden vid varje ändring. Den stapel som hade
    // fokus får tillbaka det, annars tappar tangentbordsanvändaren sin plats.
    const fokusId = element.contains(document.activeElement)
      ? document.activeElement.dataset.id
      : null
    document.body.classList.remove('gantt-drar')
    element.replaceChildren()
    const plan = new Map(baslinje?.rader.map(r => [r.id, r]))
    // På telefon är staplarna 44 px höga för att gå att träffa med ett finger.
    const radhöjd = window.matchMedia('(max-width: 640px)').matches ? 48 : RADHOJD
    const { dagbredd } = ZOOMER[zoom]
    const intervall = beräknaIntervall(rader)
    const medPlan = baslinje ? beräknaIntervall([...rader, ...baslinje.rader.map(uppgift => ({ typ: 'uppgift', uppgift }))]) : intervall
    const { start, slut, avkortad = false } = medPlan.avkortad ? intervall : medPlan
    const antalDagar = Math.max(1, diffDagar(start, slut) + 1)
    const totalBredd = antalDagar * dagbredd

    const yta = document.createElement('div')
    yta.className = 'gantt-yta'
    yta.style.width = `${totalBredd}px`

    // --- Huvud: månadsrad + dag/veckorad ---------------------------
    const huvud = document.createElement('div')
    huvud.className = 'gantt-huvud'
    huvud.style.width = `${totalBredd}px`

    const månadsrad = document.createElement('div')
    månadsrad.className = 'gantt-manadsrad'
    let i = 0
    while (i < antalDagar) {
      const datum = tillDatum(läggTillDagar(start, i))
      const år = datum.getFullYear()
      const månad = datum.getMonth()
      let j = i
      while (j < antalDagar) {
        const d2 = tillDatum(läggTillDagar(start, j))
        if (d2.getFullYear() !== år || d2.getMonth() !== månad) break
        j += 1
      }
      const cell = document.createElement('span')
      cell.className = 'gantt-manad'
      cell.style.width = `${(j - i) * dagbredd}px`
      // Texten följer med när man rullar i sidled, så att månaden syns
      // också när dess första dag har rullat ur bild.
      const månadstext = document.createElement('span')
      månadstext.className = 'gantt-manadtext'
      månadstext.textContent = `${MÅNADSNAMN[månad]} ${år}`
      cell.append(månadstext)
      månadsrad.append(cell)
      i = j
    }

    const dagrad = document.createElement('div')
    dagrad.className = 'gantt-dagrad'
    for (let d = 0; d < antalDagar; d += 1) {
      const datum = tillDatum(läggTillDagar(start, d))
      const cell = document.createElement('span')
      cell.className = 'gantt-dag'
      cell.style.width = `${dagbredd}px`
      if (datum.getDay() === 0 || datum.getDay() === 6) cell.classList.add('helg')
      if (zoom === 'vecka' || datum.getDate() === 1 || datum.getDay() === 1) {
        cell.textContent = String(datum.getDate())
      }
      dagrad.append(cell)
    }

    huvud.append(månadsrad, dagrad)

    // --- Kropp: rader med staplar -----------------------------------
    const kropp = document.createElement('div')
    kropp.className = 'gantt-kropp'
    kropp.style.width = `${totalBredd}px`
    kropp.style.height = `${rader.length * radhöjd}px`

    // Rutnät (ett vertikalt streck per dag) som bakgrund.
    const rutnat = document.createElement('div')
    rutnat.className = 'gantt-rutnat'
    for (let d = 0; d < antalDagar; d += 1) {
      const datum = tillDatum(läggTillDagar(start, d))
      const linje = document.createElement('div')
      linje.className = `gantt-rutlinje${datum.getDay() === 0 || datum.getDay() === 6 ? ' helg' : ''}`
      linje.style.left = `${d * dagbredd}px`
      linje.style.width = `${dagbredd}px`
      rutnat.append(linje)
    }
    kropp.append(rutnat)

    const barPositioner = new Map()

    // Drag för att flytta hela stapeln (båda datumen) eller ändra bara
    // start/slut via handtagen i kanterna. Visuellt flyttas/ändras stapeln
    // direkt under draget (bara CSS); det slutgiltiga datumet räknas fram
    // som ett dagdelta först när man släpper, så inga avrundningsfel
    // ackumuleras under själva draget.
    function kopplaDrag(stapel, u) {
      if (kritiska.has(u.id)) {
        stapel.setAttribute('aria-label', stapel.getAttribute('aria-label') + ', kritisk linje')
        stapel.title += ' · Kritisk linje'
      }
      let dragTyp = null
      let startX = 0
      let flyttad = false
      let ursprungligVänster = 0
      let ursprungligBredd = 0

      function börja(typ) {
        return (händelse) => {
          if (händelse.button !== 0 || !händelse.isPrimary) return
          händelse.preventDefault()
          händelse.stopPropagation()
          dragTyp = typ
          startX = händelse.clientX
          flyttad = false
          ursprungligVänster = stapel.offsetLeft
          ursprungligBredd = stapel.offsetWidth
          stapel.setPointerCapture?.(händelse.pointerId)
          stapel.classList.add('dras')
          document.body.classList.add('gantt-drar')
        }
      }

      function pågår(händelse) {
        if (!dragTyp || !händelse.isPrimary) return
        const dx = händelse.clientX - startX
        if (Math.abs(dx) > 3) flyttad = true
        if (dragTyp === 'flytta') {
          stapel.style.left = `${ursprungligVänster + dx}px`
        } else if (dragTyp === 'start') {
          const nyBredd = Math.max(dagbredd * 0.5, ursprungligBredd - dx)
          stapel.style.left = `${ursprungligVänster + (ursprungligBredd - nyBredd)}px`
          stapel.style.width = `${nyBredd}px`
        } else if (dragTyp === 'slut') {
          stapel.style.width = `${Math.max(dagbredd * 0.5, ursprungligBredd + dx)}px`
        }
      }

      function släpp(händelse) {
        if (!dragTyp || !händelse.isPrimary) return
        const typ = dragTyp
        const dx = händelse.clientX - startX
        dragTyp = null
        stapel.classList.remove('dras')
        document.body.classList.remove('gantt-drar')

        const dagDelta = Math.round(dx / dagbredd)
        if (!flyttad || dagDelta === 0) {
          stapel.style.left = `${ursprungligVänster}px`
          if (u.typ !== 'milstolpe') stapel.style.width = `${ursprungligBredd}px`
          if (!flyttad) påKlicka(u.id)
          return
        }

        let nyStart = u.start
        let nySlut = u.slut
        if (typ === 'flytta') {
          nyStart = läggTillDagar(u.start, dagDelta)
          nySlut = läggTillDagar(u.slut, dagDelta)
        } else if (typ === 'start') {
          nyStart = läggTillDagar(u.start, dagDelta)
          if (nyStart > u.slut) nyStart = u.slut
        } else if (typ === 'slut') {
          nySlut = läggTillDagar(u.slut, dagDelta)
          if (nySlut < u.start) nySlut = u.start
        }
        påÄndraDatum(u.id, { start: nyStart, slut: nySlut })
      }

      // Tangentbord: Enter/mellanslag öppnar uppgiften (ett klick utan
      // pekare har detail 0), pilarna flyttar den en dag och med skift
      // ändras bara slutdatumet.
      stapel.addEventListener('click', (händelse) => {
        if (händelse.detail === 0) påKlicka(u.id)
      })
      stapel.addEventListener('keydown', (händelse) => {
        if (händelse.key !== 'ArrowLeft' && händelse.key !== 'ArrowRight') return
        if (händelse.altKey || händelse.ctrlKey || händelse.metaKey) return
        händelse.preventDefault()
        const steg = händelse.key === 'ArrowRight' ? 1 : -1
        if (händelse.shiftKey) {
          if (u.typ === 'milstolpe') return
          const nySlut = läggTillDagar(u.slut, steg)
          if (nySlut < u.start) return
          påÄndraDatum(u.id, { start: u.start, slut: nySlut })
        } else {
          påÄndraDatum(u.id, { start: läggTillDagar(u.start, steg), slut: läggTillDagar(u.slut, steg) })
        }
      })

      stapel.addEventListener('pointerdown', börja('flytta'))
      stapel.addEventListener('pointermove', pågår)
      stapel.addEventListener('pointerup', släpp)
      stapel.addEventListener('pointercancel', (händelse) => {
        if (!dragTyp || !händelse.isPrimary) return
        dragTyp = null
        stapel.classList.remove('dras')
        document.body.classList.remove('gantt-drar')
        stapel.style.left = `${ursprungligVänster}px`
        if (u.typ !== 'milstolpe') stapel.style.width = `${ursprungligBredd}px`
      })
      return { börja, pågår }
    }

    rader.forEach((rad, index) => {
      const y = index * radhöjd
      if (rad.typ === 'fas') {
        const header = document.createElement('div')
        header.className = 'gantt-faslinje'
        header.style.top = `${y}px`
        header.style.height = `${radhöjd}px`
        header.style.background = rad.färg
        kropp.append(header)
        return
      }

      const u = rad.uppgift
      const kritisk = kritiska.has(u.id)
      const sen = försenade.has(u.id)
      // Uppgifter som börjar efter den avkortade tidslinjens slut ritas inte.
      if (diffDagar(start, u.start) >= antalDagar) return
      const stapelrad = document.createElement('div')
      stapelrad.className = 'gantt-stapelrad'
      stapelrad.style.top = `${y}px`
      stapelrad.style.height = `${radhöjd}px`

      const ursprung = plan.get(u.id)
      if (ursprung) {
        const från = Math.max(0, diffDagar(start, ursprung.start))
        const till = Math.min(antalDagar, diffDagar(start, ursprung.slut) + 1)
        if (till > från) {
          const linje = document.createElement('span')
          linje.className = 'gantt-baslinje'
          linje.style.left = från * dagbredd + 'px'
          linje.style.width = (till - från) * dagbredd + 'px'
          linje.title = 'Baslinje ' + ursprung.start + ' – ' + ursprung.slut
          stapelrad.append(linje)
        }
      }
      stapelrad.style.setProperty('--stapel-farg', rad.färg)
      if (u.typ === 'milstolpe') {
        // En milstolpe har ingen varaktighet — ritas som en romb mitt i sin
        // dag i stället för en stapel. Beroendepilar ankras i rombens
        // centrum (bredd 0), inte i en kant som för vanliga uppgifter.
        const mitt = diffDagar(start, u.start) * dagbredd + dagbredd / 2
        barPositioner.set(u.id, { vänster: mitt, bredd: 0, mittY: y + radhöjd / 2 })

        const diamant = document.createElement('button')
        diamant.type = 'button'
        diamant.className = `gantt-milstolpe status-${u.status}${kritisk ? ' kritisk' : ''}${sen ? ' forsenad' : ''}`
        diamant.dataset.id = u.id
        diamant.style.left = `${mitt}px`
        if (u.farg) diamant.style.setProperty('--stapel-farg', u.farg)
        diamant.title = `${u.titel} (${u.start}${sen ? ', försenad' : ''})`
        diamant.setAttribute('aria-label', `${u.titel}, milstolpe ${u.start}${sen ? ', försenad' : ''}`)
        diamant.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight')

        // Etiketten är ett syskon, inte ett barn — annars ärver texten
        // rombens 45°-rotation.
        const text = document.createElement('span')
        text.className = 'gantt-milstolpetext'
        text.style.left = `${mitt + 12}px`
        text.textContent = u.titel

        kopplaDrag(diamant, u)

        stapelrad.append(diamant, text)
        kropp.append(stapelrad)
        return
      }

      const vänster = diffDagar(start, u.start) * dagbredd
      const bredd = Math.min(
        totalBredd - vänster,
        Math.max(dagbredd * 0.6, (diffDagar(u.start, u.slut) + 1) * dagbredd - 2),
      )
      barPositioner.set(u.id, { vänster, bredd, mittY: y + radhöjd / 2 })

      const stapel = document.createElement('button')
      stapel.type = 'button'
      stapel.className = `gantt-stapel status-${u.status}${kritisk ? ' kritisk' : ''}${sen ? ' forsenad' : ''}`
      stapel.dataset.id = u.id
      stapel.style.left = `${vänster}px`
      stapel.style.width = `${bredd}px`
      if (u.farg) stapel.style.setProperty('--stapel-farg', u.farg)
      stapel.title = `${u.titel} (${u.start} – ${u.slut}, ${u.framsteg}%${sen ? ', försenad' : ''})`
      stapel.setAttribute('aria-label', `${u.titel}, ${u.start} till ${u.slut}, ${u.framsteg} %${sen ? ', försenad' : ''}`)
      stapel.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight')

      const fyllning = document.createElement('span')
      fyllning.className = 'gantt-fyllning'
      fyllning.style.width = `${Math.max(0, Math.min(100, u.framsteg))}%`
      stapel.append(fyllning)

      const text = document.createElement('span')
      text.className = 'gantt-stapeltext'
      text.textContent = u.titel
      stapel.append(text)

      const handtagStart = document.createElement('span')
      handtagStart.className = 'gantt-handtag gantt-handtag-start'
      const handtagSlut = document.createElement('span')
      handtagSlut.className = 'gantt-handtag gantt-handtag-slut'
      stapel.append(handtagStart, handtagSlut)

      const drag = kopplaDrag(stapel, u)
      handtagStart.addEventListener('pointerdown', drag.börja('start'))
      handtagSlut.addEventListener('pointerdown', drag.börja('slut'))

      stapelrad.append(stapel)
      kropp.append(stapelrad)
    })

    // --- Beroendepilar (enkla räta linjer, ingen schemaläggning) ---
    const antalUppgifter = rader.filter((r) => r.typ === 'uppgift').length
    if (antalUppgifter) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.setAttribute('class', 'gantt-pilar')
      svg.setAttribute('width', String(totalBredd))
      svg.setAttribute('height', String(rader.length * radhöjd))
      const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs')
      defs.innerHTML = '<marker id="gnatt-pilhuvud" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 Z" /></marker>'
      svg.append(defs)
      for (const rad of rader) {
        if (rad.typ !== 'uppgift') continue
        for (const beroendeId of rad.uppgift.beroenden ?? []) {
          const från = barPositioner.get(beroendeId)
          const till = barPositioner.get(rad.uppgift.id)
          if (!från || !till) continue
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
          path.setAttribute('class', 'gantt-pil')
          path.setAttribute('d', beräknaPilväg(från, till, radhöjd))
          path.setAttribute('marker-end', 'url(#gnatt-pilhuvud)')
          svg.append(path)
        }
      }
      kropp.append(svg)
    }

    // --- Dagens datum ------------------------------------------------
    const todayOffset = diffDagar(start, iDag())
    idagVänster = null
    if (todayOffset >= 0 && todayOffset < antalDagar) {
      idagVänster = todayOffset * dagbredd + dagbredd / 2
      const linje = document.createElement('div')
      linje.className = 'gantt-idag'
      linje.style.left = `${todayOffset * dagbredd + dagbredd / 2}px`
      linje.style.height = `${rader.length * radhöjd}px`
      kropp.append(linje)
    }

    yta.append(huvud, kropp)
    element.append(yta)
    if (avkortad) {
      const not = document.createElement('p')
      not.className = 'gantt-avkortad'
      not.setAttribute('role', 'note')
      not.textContent = 'Tidslinjen visar tre år från första uppgiften. Kontrollera årtalen på de uppgifter som slutar senare.'
      element.append(not)
    }
    if (fokusId) {
      [...element.querySelectorAll('[data-id]')].find((nod) => nod.dataset.id === fokusId)?.focus({ preventScroll: true })
    }
  }

  return { rita, sättZoom, gåTillIdag }
}
