import { FEL, arFel, arMatris, fel, platta, tillTal, tillText } from '../varde.js'
import { formateraVarde } from '../formatering.js'
import { arg, jokerteckenKalla } from './hjalp.js'

function textAv(varde) {
  if (varde === undefined || varde === null) return ''
  const text = tillText(varde)
  return arFel(text) ? text : text
}

function textOchFel(varde) {
  const text = textAv(varde)
  return arFel(text) ? { text: null, fel: text } : { text, fel: null }
}

function heltalAv(varde, standard) {
  if (varde === undefined || varde === null) return standard
  const tal = tillTal(varde)
  return arFel(tal) ? tal : Math.trunc(tal)
}

export const text = {
  LEN: {
    min: 1,
    max: 1,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      return ut.fel ?? ut.text.length
    },
  },

  LEFT: {
    min: 1,
    max: 2,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      if (ut.fel) return ut.fel
      const n = heltalAv(arg(args, 1), 1)
      if (arFel(n)) return n
      return n < 0 ? fel(FEL.VARDEFEL) : ut.text.slice(0, n)
    },
  },

  RIGHT: {
    min: 1,
    max: 2,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      if (ut.fel) return ut.fel
      const n = heltalAv(arg(args, 1), 1)
      if (arFel(n)) return n
      if (n < 0) return fel(FEL.VARDEFEL)
      return n === 0 ? '' : ut.text.slice(-n)
    },
  },

  MID: {
    min: 3,
    max: 3,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      if (ut.fel) return ut.fel
      const start = heltalAv(arg(args, 1), 1)
      const langd = heltalAv(arg(args, 2), 0)
      if (arFel(start)) return start
      if (arFel(langd)) return langd
      if (start < 1 || langd < 0) return fel(FEL.VARDEFEL)
      return ut.text.slice(start - 1, start - 1 + langd)
    },
  },

  FIND: {
    min: 2,
    max: 3,
    fn: (args) => {
      const sok = textOchFel(arg(args, 0))
      const inom = textOchFel(arg(args, 1))
      if (sok.fel) return sok.fel
      if (inom.fel) return inom.fel
      const start = heltalAv(arg(args, 2), 1)
      if (arFel(start)) return start
      if (start < 1 || start > inom.text.length + 1) return fel(FEL.VARDEFEL)
      const index = inom.text.indexOf(sok.text, start - 1)
      return index === -1 ? fel(FEL.VARDEFEL) : index + 1
    },
  },

  SEARCH: {
    min: 2,
    max: 3,
    fn: (args) => {
      const sok = textOchFel(arg(args, 0))
      const inom = textOchFel(arg(args, 1))
      if (sok.fel) return sok.fel
      if (inom.fel) return inom.fel
      const start = heltalAv(arg(args, 2), 1)
      if (arFel(start)) return start
      if (start < 1 || start > inom.text.length + 1) return fel(FEL.VARDEFEL)
      const monster = new RegExp(jokerteckenKalla(sok.text), 'i')
      const traff = monster.exec(inom.text.slice(start - 1))
      return traff ? start + traff.index : fel(FEL.VARDEFEL)
    },
  },

  SUBSTITUTE: {
    min: 3,
    max: 4,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      const gammal = textOchFel(arg(args, 1))
      const ny = textOchFel(arg(args, 2))
      if (ut.fel) return ut.fel
      if (gammal.fel) return gammal.fel
      if (ny.fel) return ny.fel
      if (gammal.text === '') return ut.text

      const vilken = heltalAv(arg(args, 3), 0)
      if (arFel(vilken)) return vilken
      if (vilken === 0) return ut.text.split(gammal.text).join(ny.text)

      let index = -1
      let funnen = 0
      while (funnen < vilken) {
        index = ut.text.indexOf(gammal.text, index + 1)
        if (index === -1) return ut.text
        funnen += 1
      }
      return ut.text.slice(0, index) + ny.text + ut.text.slice(index + gammal.text.length)
    },
  },

  REPLACE: {
    min: 4,
    max: 4,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      if (ut.fel) return ut.fel
      const start = heltalAv(arg(args, 1), 1)
      const langd = heltalAv(arg(args, 2), 0)
      const ny = textOchFel(arg(args, 3))
      if (arFel(start)) return start
      if (arFel(langd)) return langd
      if (ny.fel) return ny.fel
      if (start < 1 || langd < 0) return fel(FEL.VARDEFEL)
      return ut.text.slice(0, start - 1) + ny.text + ut.text.slice(start - 1 + langd)
    },
  },

  UPPER: {
    min: 1,
    max: 1,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      return ut.fel ?? ut.text.toLocaleUpperCase('sv-SE')
    },
  },

  LOWER: {
    min: 1,
    max: 1,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      return ut.fel ?? ut.text.toLocaleLowerCase('sv-SE')
    },
  },

  PROPER: {
    min: 1,
    max: 1,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      if (ut.fel) return ut.fel
      return ut.text.toLowerCase().replace(/(^|[\s\-])([a-zåäö])/g, (_, fore, bokstav) =>
        fore + bokstav.toLocaleUpperCase('sv-SE'),
      )
    },
  },

  TRIM: {
    min: 1,
    max: 1,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      return ut.fel ?? ut.text.trim().replace(/\s+/g, ' ')
    },
  },

  CONCAT: {
    min: 1,
    max: Infinity,
    fn: (args) => {
      let ut = ''
      for (const post of platta(args)) {
        const text = textAv(post.varde)
        if (arFel(text)) return text
        ut += text
      }
      return ut
    },
  },

  CONCATENATE: {
    min: 1,
    max: Infinity,
    fn: (args) => text.CONCAT.fn(args),
  },

  EXACT: {
    min: 2,
    max: 2,
    fn: (args) => {
      const a = textOchFel(arg(args, 0))
      const b = textOchFel(arg(args, 1))
      if (a.fel) return a.fel
      if (b.fel) return b.fel
      return a.text === b.text
    },
  },

  VALUE: {
    min: 1,
    max: 1,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      if (ut.fel) return ut.fel
      const tal = tillTal(ut.text)
      return arFel(tal) ? tal : tal
    },
  },

  TEXT: {
    min: 2,
    max: 2,
    fn: (args) => {
      const ut = textOchFel(arg(args, 1))
      if (ut.fel) return ut.fel
      return formateraVarde(arg(args, 0), ut.text)
    },
  },

  REPT: {
    min: 2,
    max: 2,
    fn: (args) => {
      const ut = textOchFel(arg(args, 0))
      const n = heltalAv(arg(args, 1), 0)
      if (ut.fel) return ut.fel
      if (arFel(n)) return n
      if (n < 0) return fel(FEL.VARDEFEL)
      return ut.text.repeat(Math.min(n, 10_000))
    },
  },
}

export function textAvMatris(varde) {
  return arMatris(varde) ? varde : { varden: [[varde]] }
}
