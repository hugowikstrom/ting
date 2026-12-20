import { skapaModell } from './modell.js'
import { ordna, innehåll } from './sammanfoga.js'
import { tolkaReferens } from './motor/referens.js'

const id = blad => blad.bladId ?? 'namn:' + blad.namn
const lika = (a, b) => JSON.stringify(a, ordna) === JSON.stringify(b, ordna)
class Konflikt extends Error {}

function välj(före, egen, annan, fält) {
  if (lika(före, egen)) return annan
  if (lika(före, annan) || lika(egen, annan)) return egen
  throw new Konflikt('Olika ändringar i ' + fält + '.')
}

function nyaSteg(bas, blad) {
  const tidigare = bas.skift ?? []
  const steg = blad.skift ?? []
  const start = tidigare.length ? steg.findIndex(s => s.id === tidigare.at(-1).id) + 1 : 0
  if (tidigare.length ? !start || !lika(tidigare.slice(-start), steg.slice(0, start)) : steg.length >= 64) {
    throw new Konflikt('Rad- eller kolumnhistoriken för ' + blad.namn + ' går inte längre att följa.')
  }
  return steg.slice(start).map(s => ({ ...s }))
}

// Beräkna båda ordningsföljderna. Vid samma insättningspunkt kommer
// serverns rader först. Gissa aldrig hur en överlappande borttagning avsågs.
function flyttaSteg(lokala, andra) {
  for (const a of lokala) for (const b of andra) {
    if (a.axel !== b.axel) continue
    const [först, sist] = a.vid < b.vid || (a.vid === b.vid && b.bort) ? [a, b] : [b, a]
    if (först.bort && först.vid + först.antal > sist.vid) {
      throw new Konflikt('Överlappande borttagning vid ' + (a.axel === 'rad' ? 'rad ' : 'kolumn ') + sist.vid + '.')
    }
    sist.vid += först.bort ? -först.antal : först.antal
  }
}

function spela(modell, blad, steg, jämför) {
  if (!steg.length) return
  if (blad.skyddat) throw new Konflikt('Bladet ' + blad.namn + ' är skyddat.')
  modell.bytBlad(blad.namn)
  for (const { axel, vid, antal, bort } of steg) {
    if (bort && jämför) {
      const före = jämför.data.blad.find(b => id(b) === id(blad))
      for (const ref of Object.keys(blad.celler)) {
        const plats = tolkaReferens(ref)?.[axel]
        if (plats >= vid && plats < vid + antal && innehåll(blad.celler[ref]) !== innehåll(före.celler[ref])) {
          throw new Konflikt(blad.namn + '!' + ref + ' har både ändrats och tagits bort.')
        }
      }
    }
    if (axel === 'rad') {
      if (bort) modell.taBortRader(vid, antal)
      else modell.infogaRader(vid, antal)
    } else {
      if (bort) modell.taBortKolumner(vid, antal)
      else modell.infogaKolumner(vid, antal)
    }
    if (jämför) spela(jämför, jämför.data.blad.find(b => id(b) === id(blad)), [{ axel, vid, antal, bort }])
  }
}

function förena(bas, lokal, annan) {
  const [före, egen, ny, kontroll] = [bas, lokal, annan, bas].map(b => skapaModell(b))
  const aktivt = egen.aktuelltBlad()
  const hitta = (m, blad) => m.data.blad.find(b => id(b) === id(blad))
  for (const m of [före, egen, ny]) {
    if (new Set(m.data.blad.map(id)).size !== m.data.blad.length) throw new Konflikt('Två blad har samma ursprung.')
  }
  const kvar = []
  for (const blad of före.data.blad) {
    const a = hitta(egen, blad)
    const b = hitta(ny, blad)
    if (!a || !b) {
      if ((a || b) && !lika(blad, a || b)) throw new Konflikt('Bladet ' + blad.namn + ' har både ändrats och tagits bort.')
      continue
    }
    const namn = välj(blad.namn, a.namn, b.namn, 'namnet på ' + blad.namn)
    for (const m of [före, egen, ny, kontroll]) {
      const gammalt = hitta(m, blad).namn
      if (gammalt !== namn && !m.dopOmBlad(gammalt, namn)) throw new Konflikt('Bladnamnet ' + namn + ' används redan.')
    }
    const lokala = nyaSteg(blad, a)
    const andra = nyaSteg(blad, b)
    // Utgå från två kopior av basen så att varje borttagning jämförs
    // med värdena före samtidiga ändringar, på rätt adress.
    const extra = hitta(kontroll, blad)
    // Efter ett förlorat svar kan en del av den lokala ändringen redan
    // finnas på servern. Flytta då bara de båda baserna för gemensamma steg.
    while (lokala.length && lika(lokala[0], andra[0])) {
      spela(före, blad, [andra.shift()])
      spela(kontroll, extra, [lokala.shift()])
    }
    if (lokala.some(a => andra.some(b => a.id === b.id))) {
      throw new Konflikt('Samma rad- eller kolumnändring har flyttats på olika sätt.')
    }
    spela(före, blad, andra)
    spela(kontroll, extra, lokala)
    flyttaSteg(lokala, andra)
    const skift = [...(b.skift ?? []), ...lokala].slice(-64)
    spela(egen, a, andra, kontroll)
    spela(ny, b, lokala, före)
    if (skift.length) b.skift = skift
    kvar.push([blad, a, b])
  }
  const resultat = ny.data
  for (const fält of ['titel','namngivna','kommentarer','format','datum1904']) {
    resultat[fält] = välj(före.data[fält], egen.data[fält], ny.data[fält], fält)
  }
  resultat.blad = kvar.map(([blad, a, b]) => {
    for (const fält of new Set([...Object.keys(blad), ...Object.keys(a), ...Object.keys(b)])) {
      if (!['celler','skift','bladId'].includes(fält)) b[fält] = välj(blad[fält], a[fält], b[fält], blad.namn + ' (' + fält + ')')
    }
    for (const ref of new Set([...Object.keys(blad.celler), ...Object.keys(a.celler)])) {
      const eget = innehåll(a.celler[ref])
      const gammalt = innehåll(blad.celler[ref])
      if (eget === gammalt) continue
      const nytt = innehåll(b.celler[ref])
      if (nytt !== gammalt && nytt !== eget) throw new Konflikt('Två olika ändringar i ' + blad.namn + '!' + ref + '.')
      if (a.celler[ref]) b.celler[ref] = a.celler[ref]
      else delete b.celler[ref]
    }
    return b
  }).concat([...ny.data.blad, ...egen.data.blad].filter(b => !hitta(före, b)))
  const namn = new Set()
  for (const blad of resultat.blad) {
    if (namn.has(blad.namn)) throw new Konflikt('Två nya blad heter ' + blad.namn + '.')
    namn.add(blad.namn)
  }
  if (!namn.size) throw new Konflikt('Alla blad skulle försvinna.')
  resultat.aktivaBlad = namn.has(aktivt?.namn) ? aktivt.namn : resultat.blad[0].namn
  return skapaModell(resultat).data
}

export function förenaBöcker(bas, lokal, annan) {
  try {
    return { bok: förena(bas, lokal, annan) }
  } catch (fel) {
    if (fel instanceof Konflikt) return { konflikt: fel.message }
    throw fel
  }
}
