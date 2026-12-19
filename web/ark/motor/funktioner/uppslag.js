import { FEL, arFel, fel, jamfor, lika } from '../varde.js'
import { arg, jokerteckenTillRegExp, logisk, matrisAv, tal } from './hjalp.js'

function soktText(sokt) {
  return typeof sokt === 'string' && (sokt.includes('*') || sokt.includes('?'))
}

function traffar(varde, sokt, { exakt = false } = {}) {
  if (arFel(varde)) return false
  if (exakt && soktText(sokt)) {
    return typeof varde === 'string' && jokerteckenTillRegExp(sokt).test(varde)
  }
  return lika(varde, sokt)
}

export const uppslag = {
  VLOOKUP: {
    min: 3,
    max: 4,
    fn: (args) => {
      const sokt = arg(args, 0)
      const m = matrisAv(arg(args, 1))
      const kol = tal(args, 2)
      const narmast = arg(args, 3) === undefined ? true : logisk(args, 3, true)
      if (arFel(kol)) return kol
      if (arFel(narmast)) return narmast
      const kolIndex = Math.trunc(kol)
      if (kolIndex < 1) return fel(FEL.VARDEFEL)
      if (kolIndex > m.kolumner) return fel(FEL.REF)

      if (!narmast) {
        for (const rad of m.varden) {
          if (traffar(rad[0], sokt, { exakt: true })) return rad[kolIndex - 1] ?? null
        }
        return fel(FEL.NA)
      }

      let basta = null
      for (const rad of m.varden) {
        if (arFel(rad[0])) continue
        const ordning = jamfor(rad[0], sokt)
        if (arFel(ordning)) continue
        if (ordning <= 0) basta = rad
      }
      return basta ? basta[kolIndex - 1] ?? null : fel(FEL.NA)
    },
  },

  HLOOKUP: {
    min: 3,
    max: 4,
    fn: (args) => {
      const sokt = arg(args, 0)
      const m = matrisAv(arg(args, 1))
      const rad = tal(args, 2)
      const narmast = arg(args, 3) === undefined ? true : logisk(args, 3, true)
      if (arFel(rad)) return rad
      if (arFel(narmast)) return narmast
      const radIndex = Math.trunc(rad)
      if (radIndex < 1) return fel(FEL.VARDEFEL)
      if (radIndex > m.rader) return fel(FEL.REF)

      if (!narmast) {
        for (let kol = 0; kol < m.kolumner; kol += 1) {
          if (traffar(m.varden[0][kol], sokt, { exakt: true })) {
            return m.varden[radIndex - 1][kol] ?? null
          }
        }
        return fel(FEL.NA)
      }

      let basta = -1
      for (let kol = 0; kol < m.kolumner; kol += 1) {
        const ordning = jamfor(m.varden[0][kol], sokt)
        if (!arFel(ordning) && ordning <= 0) basta = kol
      }
      return basta >= 0 ? m.varden[radIndex - 1][basta] ?? null : fel(FEL.NA)
    },
  },

  MATCH: {
    min: 2,
    max: 3,
    fn: (args) => {
      const sokt = arg(args, 0)
      const m = matrisAv(arg(args, 1))
      const typ = arg(args, 2) === undefined ? 1 : Math.trunc(tal(args, 2))
      if (arFel(typ)) return typ

      const lista = []
      if (m.kolumner === 1) for (const rad of m.varden) lista.push(rad[0])
      else if (m.rader === 1) for (const varde of m.varden[0]) lista.push(varde)
      else lista.push(...m.varden.map((rad) => rad[0]))

      if (typ === 0) {
        const index = lista.findIndex((varde) => traffar(varde, sokt, { exakt: true }))
        return index === -1 ? fel(FEL.NA) : index + 1
      }

      let basta = -1
      for (let i = 0; i < lista.length; i += 1) {
        const ordning = jamfor(lista[i], sokt)
        if (arFel(ordning)) continue
        if (typ > 0 && ordning <= 0) basta = i
        if (typ < 0 && ordning >= 0) basta = i
      }
      return basta === -1 ? fel(FEL.NA) : basta + 1
    },
  },

  INDEX: {
    min: 2,
    max: 3,
    fn: (args) => {
      const m = matrisAv(arg(args, 0))
      const radTal = tal(args, 1)
      const kolTal = args[2] === undefined ? 1 : tal(args, 2)
      if (arFel(radTal)) return radTal
      if (arFel(kolTal)) return kolTal
      const rad = Math.trunc(radTal)
      const kol = Math.trunc(kolTal)
      if (!Number.isFinite(rad) || !Number.isFinite(kol)) return fel(FEL.VARDEFEL)
      if (rad === 0 && kol === 0) return fel(FEL.VARDEFEL)
      if (rad < 1 || kol < 1) return fel(FEL.VARDEFEL)
      if (rad > m.rader || kol > m.kolumner) return fel(FEL.REF)
      return m.varden[rad - 1][kol - 1] ?? null
    },
  },

  CHOOSE: {
    min: 2,
    max: Infinity,
    fn: (args) => {
      const indexTal = tal(args, 0)
      if (arFel(indexTal)) return indexTal
      const index = Math.trunc(indexTal)
      if (!Number.isFinite(index) || index < 1 || index >= args.length) {
        return fel(FEL.VARDEFEL)
      }
      return args[index]
    },
  },
}
