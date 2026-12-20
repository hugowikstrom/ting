// Samma koordinater måste betyda samma sak. Utelämna flikens eget bladval,
// serverns tidsstämpel och fält som äldre arbetsböcker kan sakna.
export function ordna(_, värde) {
  if (!värde || typeof värde !== 'object' || Array.isArray(värde)) return värde
  return Object.fromEntries(Object.keys(värde).sort().map(k => [k, värde[k]]))
}

function struktur({ version, andrad, aktivaBlad, blad, kommentarer = [], ...bok }) {
  return JSON.stringify({
    ...bok, kommentarer,
    blad: blad.map(({ celler, doldaRader = [], doldaKolumner = [], autofilter = {},
      utskriftsomrade = null, skyddat = false, ...rest }) =>
      ({ ...rest, doldaRader, doldaKolumner, autofilter, utskriftsomrade, skyddat })),
  }, ordna)
}

export function innehåll(cell) {
  // Formelns beräknade värde beror på andra celler och räknas om efteråt.
  return JSON.stringify(cell?.f ? { ...cell, v: undefined } : cell ?? null, ordna)
}

export function cellskillnader(bas, nästa, berörda = null) {
  if (struktur(bas) !== struktur(nästa)) return null
  if (berörda?.size) {
    const blad = new Map(nästa.blad.map(b => [b.namn, b.celler]))
    return Array.from(berörda.values(), ({ blad: namn, ref }) =>
      ({ blad: namn, ref, cell: blad.get(namn)[ref] ?? null }))
  }
  const byten = []
  for (const [i, blad] of bas.blad.entries()) {
    const från = blad.celler
    const till = nästa.blad[i].celler
    for (const ref of Object.keys(från)) {
      if (!Object.hasOwn(till, ref)) byten.push({ blad: blad.namn, ref, cell: null })
    }
    for (const ref of Object.keys(till)) {
      if (JSON.stringify(från[ref]) !== JSON.stringify(till[ref]) &&
          JSON.stringify(från[ref], ordna) !== JSON.stringify(till[ref], ordna)) {
        byten.push({ blad: blad.namn, ref, cell: till[ref] })
      }
    }
  }
  return byten
}

export function jämförCeller(bas, lokal, byten) {
  if (!byten || struktur(bas) !== struktur(lokal)) return { konflikt: 'Arbetsbokens upplägg har ändrats.' }
  const ändringar = []
  for (const byte of byten) {
    const { blad, ref, cell } = byte
    const före = innehåll(bas.blad.find(b => b.namn === blad).celler[ref])
    const nytt = innehåll(cell)
    if (före === nytt) continue
    const eget = innehåll(lokal.blad.find(b => b.namn === blad).celler[ref])
    if (eget !== före && eget !== nytt) return { konflikt: 'Två olika ändringar i ' + blad + '!' + ref + '.' }
    ändringar.push(byte)
  }
  return { ändringar }
}

export function uppdateraBlad(blad, byten) {
  const index = new Map(blad.map(b => [b.namn, b.celler]))
  for (const byte of byten) {
    const celler = index.get(byte.blad)
    if (byte.cell === null) delete celler[byte.ref]
    else celler[byte.ref] = structuredClone(byte.cell)
  }
}

export function sammanfogaCeller(bas, lokal, annan) {
  const { ändringar } = jämförCeller(bas, lokal, cellskillnader(bas, annan))
  if (!ändringar) return null
  const resultat = structuredClone(lokal.blad)
  uppdateraBlad(resultat, ändringar)
  return resultat
}
