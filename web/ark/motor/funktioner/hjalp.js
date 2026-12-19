import {
  arFel,
  arMatris,
  forstaFel,
  platta,
  tillLogisk,
  tillTal,
  tillText,
} from '../varde.js'

export function arg(args, i) {
  return args[i] ?? null
}

export function tal(args, i, standard = 0) {
  if (args[i] === undefined || args[i] === null) return standard
  return tillTal(args[i])
}

export function text(args, i, standard = '') {
  if (args[i] === undefined || args[i] === null) return standard
  return tillText(args[i])
}

export function heltal(varde, standard = 0) {
  if (varde === undefined || varde === null) return standard
  const tal = tillTal(varde)
  return arFel(tal) ? tal : Math.trunc(tal)
}

export function logisk(args, i, standard = false) {
  if (args[i] === undefined || args[i] === null) return standard
  return tillLogisk(args[i])
}

// Alla numeriska värden i argumenten, med fel och direkt text hanterade.
// Matriser bidrar bara med tal; text inuti ett område ignoreras som i Excel.
export function talLista(args, { direktText = true } = {}) {
  const ut = []
  for (const post of platta(args)) {
    if (arFel(post.varde)) return post.varde
    if (typeof post.varde === 'number') {
      ut.push(post.varde)
    } else if (post.varde === null || post.varde === '') {
      continue
    } else if (typeof post.varde === 'boolean') {
      continue
    } else if (typeof post.varde === 'string' && direktText && !post.franOmrade) {
      const t = tillTal(post.varde)
      if (arFel(t)) continue
      ut.push(t)
    }
  }
  return ut
}

export function matrisAv(varde) {
  if (arMatris(varde)) return varde
  return { varden: [[varde]], rader: 1, kolumner: 1 }
}

export function felIPosterna(args) {
  return forstaFel(platta(args))
}

export function avrunda(talv, decimaler = 0, metod = 'rund') {
  if (!Number.isFinite(talv) || !Number.isFinite(decimaler)) return null
  const faktor = 10 ** Math.trunc(decimaler)
  const varde = talv * faktor
  const tecken = Math.sign(varde)
  const absolut = Math.abs(varde)
  let avrundat
  if (metod === 'upp') avrundat = tecken * Math.ceil(absolut - 1e-12)
  else if (metod === 'ner') avrundat = tecken * Math.floor(absolut + 1e-12)
  else avrundat = tecken * Math.round(absolut + 1e-12)
  return avrundat / faktor
}

// Gör om Excels jokertecken (* ? ~) till ett reguljärt uttryck.
export function jokerteckenKalla(text) {
  let ut = ''
  for (let i = 0; i < text.length; i += 1) {
    const tecken = text[i]
    if (tecken === '~' && (text[i + 1] === '*' || text[i + 1] === '?')) {
      ut += `\\${text[i + 1]}`
      i += 1
    } else if (tecken === '*') {
      ut += '.*'
    } else if (tecken === '?') {
      ut += '.'
    } else {
      ut += tecken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    }
  }
  return ut
}

export function jokerteckenTillRegExp(text) {
  return new RegExp(`^${jokerteckenKalla(text)}$`, 'i')
}
