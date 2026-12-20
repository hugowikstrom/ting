import { beräknaMarginal } from './kritisklinje.js'

// Fasvalet är oberoende. Start/slut och status/framsteg/klardatum
// får exempelvis aldrig plockas från olika versioner av samma uppgift.
const indexera = lista => new Map(lista.map(post => [post.id, post]))
// Servern kan skicka tillbaka samma fält i en annan ordning.
export function lika(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' ||
      Array.isArray(a) !== Array.isArray(b)) return false
  const nycklar = Object.keys(a)
  return nycklar.length === Object.keys(b).length &&
    nycklar.every(k => Object.hasOwn(b, k) && lika(a[k], b[k]))
}

export function skillnad(före, efter, baraPlan = false) {
  const steg = []
  const fält = baraPlan ? ['baslinje'] : ['baslinje', 'titel', 'beskrivning']
  for (const namn of fält) {
    if (!lika(före[namn], efter[namn])) steg.push({ namn, från: före[namn], till: efter[namn] })
  }
  const listor = baraPlan ? ['uppgifter', 'faser'] : ['uppgifter', 'faser', 'kommentarer']
  for (const namn of listor) {
    const gamla = indexera(före[namn])
    const nya = indexera(efter[namn])
    for (const id of new Set([...gamla.keys(), ...nya.keys()])) {
      const från = gamla.get(id)
      const till = nya.get(id)
      if (!lika(från, till)) {
        const lista = från ? före[namn] : efter[namn]
        steg.push({ namn, id, från, till, plats: lista.indexOf(från ?? till) })
      }
    }
  }
  return structuredClone(steg)
}

// Tillämpa bara den egna ändringen ovanpå det som finns nu. Resultatet
// blir antingen en hel plan eller en förklaring utan några sidoeffekter.
export function tillämpa(plan, steg, bakåt = false) {
  const ny = structuredClone(plan)
  for (const { namn, id, från, till, plats } of steg) {
    const väntat = bakåt ? till : från
    const nytt = bakåt ? från : till
    const i = id ? ny[namn].findIndex(post => post.id === id) : -1
    const nu = id ? ny[namn][i] : ny[namn]
    if (lika(nu, nytt)) continue
    if (namn === 'uppgifter' && nu && nytt && väntat && !lika(nu, väntat)) {
      const { fas: bas, ...före } = väntat
      const { fas: min, ...eget } = nytt
      const { fas: deras, ...annat } = nu
      if (min !== bas && deras !== bas && min !== deras) {
        const fasnamn = id => ny.faser.find(f => f.id === id)?.namn ?? (id ? 'borttagen fas' : 'utan fas')
        return { fel: `Olika fasval för ”${nu.titel}”. Ditt val är ”${fasnamn(min)}” och den sparade fasen är ”${fasnamn(deras)}”.` }
      }
      if (lika(före, eget) || lika(före, annat) || lika(eget, annat)) {
        const resultat = structuredClone(lika(före, eget) ? annat : eget)
        const fas = min === bas ? deras : min
        if (fas !== undefined) resultat.fas = fas
        ny.uppgifter[i] = resultat
        continue
      }
    }
    if (!lika(nu, väntat)) {
      const vad = väntat?.titel || väntat?.namn || namn
      return { fel: 'Båda har ändrat ' + vad + '.' }
    }
    if (!id) ny[namn] = structuredClone(nytt)
    else if (!nytt) ny[namn].splice(i, 1)
    else if (i < 0) ny[namn].splice(plats, 0, structuredClone(nytt))
    else ny[namn][i] = structuredClone(nytt)
  }
  if (ny.kommentarer.length > 200) return { fel: 'Projektet rymmer högst 200 kommentarer.' }
  if (ny.faser.length > 50 || ny.uppgifter.length > 500) {
    return { fel: 'Projektet rymmer högst 50 faser och 500 uppgifter.' }
  }
  const faser = indexera(ny.faser)
  const uppgifter = indexera(ny.uppgifter)
  const kommentarer = indexera(ny.kommentarer)
  if (ny.uppgifter.some(u => (u.fas && !faser.has(u.fas)) ||
    u.beroenden?.some(id => !uppgifter.has(id)))) {
    return { fel: 'En fas eller uppgift som behövs har tagits bort.' }
  }
  if (beräknaMarginal(ny.uppgifter).size !== ny.uppgifter.length) {
    return { fel: 'Ändringarna skulle skapa en cirkel av beroenden.' }
  }
  if (ny.kommentarer.some(k => k.svarPa && !kommentarer.has(k.svarPa))) {
    return { fel: 'Kommentarens tråd har tagits bort.' }
  }
  return { plan: ny }
}
