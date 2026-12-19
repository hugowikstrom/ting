// Kritisk linje: den enskilt längsta beroendekedjan i projektet, mätt i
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

function varaktighetDagar(uppgift) {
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
  const föregångare = new Map()
  for (const id of ordning) {
    const u = byId.get(id)
    let bästFöregångare = null
    let bästVärde = 0
    for (const beroendeId of u.beroenden ?? []) {
      const värde = längstaVägHit.get(beroendeId)
      if (värde != null && värde > bästVärde) {
        bästVärde = värde
        bästFöregångare = beroendeId
      }
    }
    längstaVägHit.set(id, bästVärde + varaktighetDagar(u))
    föregångare.set(id, bästFöregångare)
  }

  let slutId = null
  let bästTotal = -1
  for (const [id, värde] of längstaVägHit) {
    if (värde > bästTotal) {
      bästTotal = värde
      slutId = id
    }
  }

  const kritiska = new Set()
  let steg = slutId
  while (steg != null) {
    kritiska.add(steg)
    steg = föregångare.get(steg)
  }
  return kritiska
}
