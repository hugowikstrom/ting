import { FEL, arFel, arTom, fel, platta, tillLogisk, tillTal, tillText } from '../varde.js'
import { arg, avrunda } from './hjalp.js'

// Textfunktioner som kompletterar text.js: sammanfogning, teckenkoder och
// talformatering. Samma princip: text in, text ut, fel vidare som felobjekt.

function textOchFel(varde) {
  const text = tillText(varde)
  return arFel(text) ? { text: null, fel: text } : { text, fel: null }
}

function heltalAv(varde, standard) {
  if (varde === undefined || varde === null) return standard
  const tal = tillTal(varde)
  return arFel(tal) ? tal : Math.trunc(tal)
}

// Formaterar ett icke-negativt tal med fasta decimaler och valfria
// tusentalsavgränsare. Avrundningen följer Excels "bort från noll".
function fastText(talv, decimaler, utanAvgransare) {
  const d = Math.max(0, Math.min(20, decimaler))
  const avrundat = avrunda(talv, decimaler, 'rund')
  if (avrundat === null) return null
  const text = Math.abs(avrundat).toFixed(d)
  if (utanAvgransare) return text
  const delar = text.split('.')
  delar[0] = delar[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return delar.join('.')
}

function textRiktning(args, efter) {
  const ut = textOchFel(arg(args, 0))
  const avgransare = textOchFel(arg(args, 1))
  if (ut.fel) return ut.fel
  if (avgransare.fel) return avgransare.fel
  if (avgransare.text === '') return fel(FEL.VARDEFEL)

  const instans = heltalAv(arg(args, 2), 1)
  const matchningslage = heltalAv(arg(args, 3), 0)
  const matchaSlut = heltalAv(arg(args, 4), 0)
  if (arFel(instans)) return instans
  if (arFel(matchningslage)) return matchningslage
  if (arFel(matchaSlut)) return matchaSlut
  if (instans === 0 || (matchningslage !== 0 && matchningslage !== 1)) {
    return fel(FEL.VARDEFEL)
  }

  const okanslig = matchningslage === 1
  const kallText = okanslig ? ut.text.toLowerCase() : ut.text
  const kallAvgransare = okanslig ? avgransare.text.toLowerCase() : avgransare.text

  const positioner = []
  let fran = 0
  while (fran <= kallText.length) {
    const traff = kallText.indexOf(kallAvgransare, fran)
    if (traff === -1) break
    positioner.push(traff)
    fran = traff + kallAvgransare.length
  }
  // matchaSlut = 1 låter textens slut fungera som en avgränsare.
  if (matchaSlut === 1 && kallText.endsWith(kallAvgransare)) {
    // Redan hittad; undvik dubblett.
  } else if (matchaSlut === 1) {
    positioner.push(kallText.length)
  }

  const index = instans > 0 ? positioner[instans - 1] : positioner[positioner.length + instans]
  if (index === undefined) {
    if (args[5] !== undefined) return args[5]
    return fel(FEL.NA)
  }

  if (efter) {
    return ut.text.slice(index + avgransare.text.length)
  }
  return ut.text.slice(0, index)
}

export const text2 = {
  TEXTJOIN: {
    min: 3,
    max: Infinity,
    fn: (args) => {
      const avgransare = textOchFel(arg(args, 0))
      if (avgransare.fel) return avgransare.fel
      const hoppaTomma = tillLogisk(arg(args, 1))
      if (arFel(hoppaTomma)) return hoppaTomma

      const delar = []
      for (const post of platta(args.slice(2))) {
        const text = textOchFel(post.varde)
        if (text.fel) return text.fel
        if (hoppaTomma && text.text === '') continue
        delar.push(text.text)
      }
      return delar.join(avgransare.text)
    },
  },

  CLEAN: {
    min: 1,
    max: 1,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      return ut.fel ?? ut.text.replace(/[\x00-\x1f]/g, '')
    },
  },

  CHAR: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = heltalAv(arg(args, 0), 0)
      if (arFel(n)) return n
      if (n < 1 || n > 255) return fel(FEL.VARDEFEL)
      return String.fromCharCode(n)
    },
  },

  CODE: {
    min: 1,
    max: 1,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      if (ut.fel) return ut.fel
      if (ut.text === '') return fel(FEL.VARDEFEL)
      return ut.text.charCodeAt(0)
    },
  },

  UNICHAR: {
    min: 1,
    max: 1,
    fn: (args) => {
      const n = heltalAv(arg(args, 0), 0)
      if (arFel(n)) return n
      if (n < 1 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) {
        return fel(FEL.VARDEFEL)
      }
      return String.fromCodePoint(n)
    },
  },

  UNICODE: {
    min: 1,
    max: 1,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      if (ut.fel) return ut.fel
      if (ut.text === '') return fel(FEL.VARDEFEL)
      return ut.text.codePointAt(0)
    },
  },

  FIXED: {
    min: 1,
    max: 3,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      const decimaler = heltalAv(arg(args, 1), 2)
      const utanAvgransare = arg(args, 2) === undefined
        ? false
        : tillLogisk(arg(args, 2))
      if (arFel(n)) return n
      if (arFel(decimaler)) return decimaler
      if (arFel(utanAvgransare)) return utanAvgransare

      const text = fastText(Math.abs(n), decimaler, utanAvgransare)
      if (text === null) return fel(FEL.TAL)
      return n < 0 ? `-${text}` : text
    },
  },

  DOLLAR: {
    min: 1,
    max: 2,
    fn: (args) => {
      const n = tillTal(arg(args, 0))
      const decimaler = heltalAv(arg(args, 1), 2)
      if (arFel(n)) return n
      if (arFel(decimaler)) return decimaler

      const text = fastText(Math.abs(n), decimaler, false)
      if (text === null) return fel(FEL.TAL)
      return n < 0 ? `($${text})` : `$${text}`
    },
  },

  NUMBERVALUE: {
    min: 1,
    max: 3,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      if (ut.fel) return ut.fel
      const decimal = textOchFel(arg(args, 1) ?? '.')
      const grupp = textOchFel(arg(args, 2) ?? ',')
      if (decimal.fel) return decimal.fel
      if (grupp.fel) return grupp.fel
      if (decimal.text !== '' && decimal.text === grupp.text) return fel(FEL.VARDEFEL)

      let text = ut.text.trim()
      if (text === '') return 0
      if (grupp.text !== '') text = text.split(grupp.text).join('')
      text = text.replace(/\s/g, '')
      if (decimal.text !== '') text = text.split(decimal.text).join('.')
      const tal = tillTal(text)
      return arFel(tal) ? tal : tal
    },
  },

  TEXTAFTER: {
    min: 2,
    max: 6,
    fn: (args) => textRiktning(args, true),
  },

  TEXTBEFORE: {
    min: 2,
    max: 6,
    fn: (args) => textRiktning(args, false),
  },

  VALUETOTEXT: {
    min: 1,
    max: 2,
    fn: (args) => {
      const varde = arg(args, 0)
      const format = heltalAv(arg(args, 1), 0)
      if (arFel(format)) return format
      if (arFel(varde)) return varde.e
      if (arTom(varde) && varde !== '') return ''
      if (format === 1 && typeof varde === 'string') return `"${varde}"`
      const text = tillText(varde)
      return arFel(text) ? text : text
    },
  },
}
