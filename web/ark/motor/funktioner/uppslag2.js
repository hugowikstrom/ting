import { FEL, arFel, fel, jamfor, lika } from '../varde.js'
import { arg, heltal, jokerteckenTillRegExp, matrisAv } from './hjalp.js'

// Moderna uppslagsfunktioner. Ingen spillning: XLOOKUP returnerar det första
// värdet i träffen, vilket räcker för skalära formler.

function vektorAv(matris) {
  if (matris.kolumner === 1) return matris.varden.map((rad) => rad[0])
  if (matris.rader === 1) return [...matris.varden[0]]
  return matris.varden.map((rad) => rad[0])
}

function jokertecken(sokt) {
  return typeof sokt === 'string' && (sokt.includes('*') || sokt.includes('?'))
}

function traffar(varde, sokt, lage) {
  if (arFel(varde)) return false
  if (lage === 2 && jokertecken(sokt)) {
    return typeof varde === 'string' && jokerteckenTillRegExp(sokt).test(varde)
  }
  return lika(varde, sokt)
}

// Returnerar nollbaserat index eller -1. Vid ungefärlig matchning väljer vi
// närmaste värde på rätt sida om sökvärdet.
function sokIndex(sokt, lista, lage, sokriktning) {
  const index = []
  for (let i = 0; i < lista.length; i += 1) index.push(i)
  if (sokriktning === -1) index.reverse()

  let basta = -1
  for (const i of index) {
    const varde = lista[i]
    if (arFel(varde)) continue
    if (traffar(varde, sokt, lage)) return i

    if (lage === -1 || lage === 1) {
      const ordning = jamfor(varde, sokt)
      if (arFel(ordning)) continue
      const duger = lage === -1 ? ordning < 0 : ordning > 0
      if (!duger) continue
      // Vi vill ha det värde som ligger närmast sökvärdet. jamfor ger bara
      // tecken, så avståndet mäts genom att jämföra kandidaterna med varandra.
      const narmast = basta === -1
        || (lage === -1
          ? jamfor(varde, lista[basta]) > 0
          : jamfor(varde, lista[basta]) < 0)
      if (narmast) basta = i
    }
  }
  return lage === 0 || lage === 2 ? -1 : basta
}

function resultatVarde(retur, index, lista) {
  if (retur.rader === 1 && retur.kolumner === lista.length) return retur.varden[0][index]
  if (retur.kolumner === 1 && retur.rader === lista.length) return retur.varden[index][0]
  if (retur.rader === lista.length) return retur.varden[index][0]
  if (retur.kolumner === lista.length) return retur.varden[0][index]
  return fel(FEL.VARDEFEL)
}

export const uppslag2 = {
  XLOOKUP: {
    min: 3,
    max: 6,
    fn: (args) => {
      const sokt = arg(args, 0)
      const sokMatris = matrisAv(arg(args, 1))
      const retur = matrisAv(arg(args, 2))
      const matchlage = heltal(arg(args, 4), 0)
      const soklage = heltal(arg(args, 5), 1)
      if (arFel(matchlage)) return matchlage
      if (arFel(soklage)) return soklage
      if (![-1, 0, 1, 2].includes(matchlage)) return fel(FEL.VARDEFEL)
      if (![1, -1, 2, -2].includes(soklage)) return fel(FEL.VARDEFEL)

      const lista = vektorAv(sokMatris)
      const index = sokIndex(sokt, lista, matchlage, soklage === -1 || soklage === -2 ? -1 : 1)
      if (index === -1) {
        if (args[3] !== undefined) return args[3]
        return fel(FEL.NA)
      }
      return resultatVarde(retur, index, lista)
    },
  },

  XMATCH: {
    min: 2,
    max: 4,
    fn: (args) => {
      const sokt = arg(args, 0)
      const lista = vektorAv(matrisAv(arg(args, 1)))
      const matchlage = heltal(arg(args, 2), 0)
      const soklage = heltal(arg(args, 3), 1)
      if (arFel(matchlage)) return matchlage
      if (arFel(soklage)) return soklage
      if (![-1, 0, 1, 2].includes(matchlage)) return fel(FEL.VARDEFEL)
      if (![1, -1, 2, -2].includes(soklage)) return fel(FEL.VARDEFEL)

      const index = sokIndex(sokt, lista, matchlage, soklage === -1 || soklage === -2 ? -1 : 1)
      return index === -1 ? fel(FEL.NA) : index + 1
    },
  },

  LOOKUP: {
    min: 2,
    max: 3,
    fn: (args) => {
      const sokt = arg(args, 0)
      const lista = vektorAv(matrisAv(arg(args, 1)))
      const retur = args[2] === undefined || args[2] === null
        ? lista
        : vektorAv(matrisAv(args[2]))
      if (retur.length !== lista.length) return fel(FEL.NA)
      if (!lista.length) return fel(FEL.NA)

      let basta = -1
      for (let i = 0; i < lista.length; i += 1) {
        if (arFel(lista[i])) continue
        const ordning = jamfor(lista[i], sokt)
        if (arFel(ordning) || ordning > 0) continue
        if (basta === -1 || jamfor(lista[i], lista[basta]) > 0) basta = i
      }
      return basta === -1 ? fel(FEL.NA) : retur[basta] ?? null
    },
  },
}
