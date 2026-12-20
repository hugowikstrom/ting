// Kritisk linje: de längsta beroendekedjorna i projektet, mätt i
// dagar. De uppgifterna är de som direkt avgör projektets sluttid — en
// försening i någon av dem försenar hela projektet, till skillnad från en
// uppgift med slack (marginal) som kan förskjutas utan att påverka slutet.
//
// Algoritmen är "längsta väg i en riktad acyklisk graf" (DAG): topologisk
// sortering (Kahns algoritm) följt av en dynamisk-programmering-passning som
// bygger den längsta vägen som slutar i varje uppgift. Vid en cykel (som
// inte ska kunna uppstå via UI:t, men kan göra det via ett handredigerat
// AI-svar) ger funktionen tyst tillbaka en tom mängd i stället för att
// hänga sig i en oändlig loop.

function tillDatum(iso) {
  const [år, månad, dag] = iso.split('-').map(Number)
  return new Date(år, månad - 1, dag)
}

function dagarMellan(från, till) {
  return Math.round((tillDatum(till) - tillDatum(från)) / (24 * 60 * 60 * 1000))
}

// Marginal: hur många dagar en uppgift kan dra över sitt slutdatum innan
// projektets sista dag flyttar sig, räknat på planens verkliga datum.
// Den kritiska linjen ovan mäter varaktighet och ser därför inte glappen i
// planen; marginalen gör det, och svarar på den fråga en planerare ställer:
// "hur sent får den här bli?". En uppgift utan efterföljare har marginal
// fram till projektets sista dag. En uppgift med efterföljare har det minsta
// av glappet fram till varje efterföljare plus efterföljarens egen marginal.
// Vid en cykel ges en tom karta, precis som ovan.
export function beräknaMarginal(uppgifter) {
  const ut = new Map()
  if (!Array.isArray(uppgifter) || uppgifter.length === 0) return ut

  const byId = new Map(uppgifter.map((u) => [u.id, u]))
  const efter = new Map(uppgifter.map((u) => [u.id, []]))
  const kvar = new Map(uppgifter.map((u) => [u.id, 0]))
  for (const u of uppgifter) {
    for (const b of u.beroenden ?? []) {
      if (!byId.has(b) || b === u.id) continue
      efter.get(b).push(u.id)
      kvar.set(u.id, kvar.get(u.id) + 1)
    }
  }

  const kö = uppgifter.filter((u) => kvar.get(u.id) === 0).map((u) => u.id)
  const ordning = []
  while (kö.length) {
    const id = kö.shift()
    ordning.push(id)
    for (const barnId of efter.get(id) ?? []) {
      kvar.set(barnId, kvar.get(barnId) - 1)
      if (kvar.get(barnId) === 0) kö.push(barnId)
    }
  }
  if (ordning.length !== uppgifter.length) return ut

  const sista = uppgifter.reduce((bäst, u) => (u.slut > bäst ? u.slut : bäst), uppgifter[0].slut)
  for (const id of [...ordning].reverse()) {
    const u = byId.get(id)
    const barn = efter.get(id) ?? []
    if (barn.length === 0) {
      ut.set(id, Math.max(0, dagarMellan(u.slut, sista)))
      continue
    }
    // Efterföljaren startar dagen efter: ett glapp på noll dagar ger ingen
    // egen marginal, men efterföljarens marginal ärvs.
    const minsta = Math.min(...barn.map((barnId) => {
      const glapp = Math.max(0, dagarMellan(u.slut, byId.get(barnId).start) - 1)
      return glapp + (ut.get(barnId) ?? 0)
    }))
    ut.set(id, Math.max(0, minsta))
  }
  return ut
}

function varaktighetDagar(uppgift) {
  if (uppgift.typ === 'milstolpe') return 0
  const dagar = Math.round((tillDatum(uppgift.slut) - tillDatum(uppgift.start)) / (24 * 60 * 60 * 1000)) + 1
  return Math.max(1, dagar)
}

export function beräknaKritiskLinje(uppgifter) {
  if (!Array.isArray(uppgifter) || uppgifter.length === 0) return new Set()

  const byId = new Map(uppgifter.map((u) => [u.id, u]))
  const barn = new Map(uppgifter.map((u) => [u.id, []]))
  const kvarIndegree = new Map(uppgifter.map((u) => [u.id, 0]))

  for (const u of uppgifter) {
    for (const beroendeId of u.beroenden ?? []) {
      if (!byId.has(beroendeId)) continue
      barn.get(beroendeId).push(u.id)
      kvarIndegree.set(u.id, kvarIndegree.get(u.id) + 1)
    }
  }

  const kö = uppgifter.filter((u) => kvarIndegree.get(u.id) === 0).map((u) => u.id)
  const ordning = []
  while (kö.length) {
    const id = kö.shift()
    ordning.push(id)
    for (const barnId of barn.get(id) ?? []) {
      kvarIndegree.set(barnId, kvarIndegree.get(barnId) - 1)
      if (kvarIndegree.get(barnId) === 0) kö.push(barnId)
    }
  }
  if (ordning.length !== uppgifter.length) return new Set() // cykel — ge upp tyst

  const längstaVägHit = new Map()
  for (const id of ordning) {
    const u = byId.get(id)
    const längstaFöre = Math.max(0, ...(u.beroenden ?? []).map(b => längstaVägHit.get(b) ?? 0))
    längstaVägHit.set(id, längstaFöre + varaktighetDagar(u))
  }

  // Gå baklänges längs samtliga lika långa vägar, även genom milstolpar.
  const längsta = Math.max(...längstaVägHit.values())
  const kritiska = new Set()
  for (const id of ordning.reverse()) {
    if (!kritiska.has(id) && längstaVägHit.get(id) !== längsta) continue
    kritiska.add(id)
    const u = byId.get(id)
    const före = längstaVägHit.get(id) - varaktighetDagar(u)
    for (const b of u.beroenden ?? []) {
      if (längstaVägHit.get(b) === före) kritiska.add(b)
    }
  }
  return kritiska
}
