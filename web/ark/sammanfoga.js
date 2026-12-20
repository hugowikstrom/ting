// Bara celländringar. Struktur, delade format och kommentarer måste vara
// oförändrade i båda flikarna för att koordinaterna ska betyda samma sak.
function struktur({ version, andrad, aktivaBlad, blad, kommentarer = [], ...bok }) {
  return JSON.stringify({
    ...bok, kommentarer,
    blad: blad.map(({ celler, doldaRader = [], doldaKolumner = [], autofilter = {},
      utskriftsomrade = null, skyddat = false, ...rest }) =>
      ({ ...rest, doldaRader, doldaKolumner, autofilter, utskriftsomrade, skyddat })),
  })
}

function innehåll(cell) {
  // Formelns beräknade värde beror på andra celler och räknas om efteråt.
  return JSON.stringify(cell?.f ? { ...cell, v: undefined } : cell)
}

export function sammanfogaCeller(bas, lokal, annan) {
  const mall = struktur(bas)
  if (mall !== struktur(lokal) || mall !== struktur(annan)) return null
  const resultat = structuredClone(lokal.blad)
  for (const [i, blad] of bas.blad.entries()) {
    const från = annan.blad[i].celler
    for (const ref of new Set([...Object.keys(blad.celler), ...Object.keys(från)])) {
      const före = innehåll(blad.celler[ref])
      const nytt = innehåll(från[ref])
      if (före === nytt) continue
      const eget = innehåll(lokal.blad[i].celler[ref])
      if (eget !== före && eget !== nytt) return null
      if (nytt === undefined) delete resultat[i].celler[ref]
      else resultat[i].celler[ref] = structuredClone(från[ref])
    }
  }
  return resultat
}
