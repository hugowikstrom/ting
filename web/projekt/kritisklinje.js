function tillDatum(iso) {
  const [år, månad, dag] = iso.split('-').map(Number)
  return new Date(år, månad - 1, dag)
}

function dagarMellan(från, till) {
  return Math.round((tillDatum(till) - tillDatum(från)) / (24 * 60 * 60 * 1000))
}

// Marginal: hur många dagar en uppgift kan dra över sitt slutdatum innan
// projektets sista dag flyttar sig, räknat på planens verkliga datum.
// En uppgift utan efterföljare har marginal
// fram till projektets sista dag. En uppgift med efterföljare har det minsta
// av glappet fram till varje efterföljare plus efterföljarens egen marginal.
// Vid en cykel ges en tom karta, eftersom marginalen då är okänd.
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
  for (const id of kö) {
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

// Även milstolpar räknas på sitt planerade datum. En okänd marginal
// vid en cykel ska aldrig markeras som noll.
export function beräknaKritiskLinje(uppgifter, marginaler = beräknaMarginal(uppgifter)) {
  const kritiska = new Set()
  for (const [id, dagar] of marginaler) {
    if (dagar === 0) kritiska.add(id)
  }
  return kritiska
}
